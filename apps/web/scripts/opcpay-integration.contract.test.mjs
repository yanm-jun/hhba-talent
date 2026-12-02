import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {paymentEnabled,paymentProfile,requirePaidMatch,markPaidMatchStarted,assertPaidMatchStarted,reserveResumeEdit,finishResumeEdit} from '../functions/_lib/opcpay-bridge.js';

const uuid=n=>`11111111-1111-4111-8111-${String(n).padStart(12,'0')}`;
function fakeDb(){
 const matches=new Map(),edits=new Map();
 return {matches,edits,prepare(sql){
  return {bind(...a){return {
   async first(){
    if(sql.startsWith('SELECT * FROM hhba_opcpay_matches'))return matches.get(a[0])||null;
    if(sql.startsWith('SELECT status FROM hhba_opcpay_matches')){
     const x=matches.get(a[0]);return x?.user_id===a[1]?{status:x.status}:null;
    }
    if(sql.startsWith('SELECT id,status')){
     const x=Array.from(edits.values()).find(x=>x.user_id===a[0]&&x.job_key===a[1]);
     return x?{id:x.id,status:x.status,updated_at:x.updated_at}:null;
    }
    throw Error('Unexpected D1 first: '+sql);
   },
   async run(){
    if(sql.startsWith('INSERT OR IGNORE INTO hhba_opcpay_matches')){
     const [task_id,user_id,consumption_id,status,created_at,updated_at]=a;
     if(!matches.has(task_id))matches.set(task_id,{task_id,user_id,consumption_id,status,created_at,updated_at});
     return {meta:{changes:1}};
    }
    if(sql.startsWith('UPDATE hhba_opcpay_matches SET status=')){
     const id=sql.includes("status='STARTED'")?a[1]:a[1],m=matches.get(id);
     if(m&&(!sql.includes("status='STARTED'")||m.user_id===a[2]))
      m.status=sql.includes("status='STARTED'")?'STARTED':
       sql.includes("status='CONFIRMED'")?'CONFIRMED':
       sql.includes("status='UNKNOWN'")?'UNKNOWN':'FAILED';
     return {meta:{changes:m?1:0}};
    }
    if(sql.startsWith('INSERT OR IGNORE INTO hhba_opcpay_edits')){
     const [id,user_id,job_key,created_at,updated_at]=a;
     const limit=Array.from(matches.values()).filter(x=>x.user_id===user_id&&x.status==='STARTED').length*3;
     const count=Array.from(edits.values()).filter(x=>x.user_id===user_id&&['IN_PROGRESS','COMPLETED'].includes(x.status)).length;
     if(count<limit&&!Array.from(edits.values()).some(x=>x.user_id===user_id&&x.job_key===job_key))
      edits.set(id,{id,user_id,job_key,status:'IN_PROGRESS',created_at,updated_at});
     return {meta:{changes:count<limit?1:0}};
    }
    if(sql.startsWith("UPDATE hhba_opcpay_edits SET status='IN_PROGRESS'")){
     const x=edits.get(a[1]);if(x&&x.status==='FAILED')x.status='IN_PROGRESS';
     return {meta:{changes:x?1:0}};
    }
    if(sql.startsWith('UPDATE hhba_opcpay_edits SET status=?')){
     const x=edits.get(a[2]);if(x&&x.status==='IN_PROGRESS')x.status=a[0];
     return {meta:{changes:x?1:0}};
    }
    throw Error('Unexpected D1 run: '+sql);
   }
  }}};
 }};
}
function provider(){
 const store=new Map(),calls=[];
 let remaining=1,loseResponse=false,price='19.90';
 return {
  calls,store,
  setRemaining(v){remaining=v;},getRemaining(){return remaining;},
  loseNextResponse(){loseResponse=true;},setPrice(v){price=v;},
  async fetch(url,opts){
   const path=new URL(url).pathname,body=opts.body?JSON.parse(opts.body):{};
   calls.push({path,body});
   let status=200,value={};
   if(path.endsWith('/capabilities'))value={provider_configured:true,capabilities:{entitlement_query:true,purchase_entry:true,consumption:true,transaction_query:true}};
   else if(path.endsWith('/product'))value={product_name:'HHBA',capability_status:'ENABLED',billing_mode:'QUANTITY',quota_unit:'COUNT',
    charging_options:[{sku_id:'real-plan',price,currency:'CNY',quota_unit:'COUNT',quota_amount:1}]};
   else if(path.endsWith('/access'))value={access_granted:remaining>0,requires_consumption:true,remaining,quota_unit:'COUNT'};
   else if(path.endsWith('/consume')){
    if(!store.has(body.idempotency_key)){
     if(remaining<=0)value={status:'FAILED',confirmed:false};
     else{remaining--;store.set(body.idempotency_key,{status:'SUCCEEDED',confirmed:true,
      idempotency_key:body.idempotency_key,consumed:1,quota_unit:'COUNT'});}
    }
    value=store.get(body.idempotency_key)||value;
    if(loseResponse){loseResponse=false;throw Error('network disconnected after provider committed');}
   }else if(path.endsWith('/consumption')){
    value=store.get(body.idempotency_key);
    if(!value){status=404;value={error:'not found'};}
   }else throw Error('Unknown provider route: '+path);
   return new Response(JSON.stringify(value),{status,headers:{'content-type':'application/json'}});
  }
 };
}
const env=db=>({HHBA_OPCPAY_ENABLED:'1',opcpay_api_key:'test-key-not-a-real-merchant-secret',HHBA_PNVS_AUTH_DB:db});
async function withProvider(provider,callback){
 const previous=globalThis.fetch;globalThis.fetch=provider.fetch.bind(provider);
 try{return await callback();}finally{globalThis.fetch=previous;}
}
test('payment integration is opt-in and is disabled by default',()=>{
 assert.equal(paymentEnabled({}),false);
 assert.equal(paymentEnabled({HHBA_OPCPAY_ENABLED:'1'}),true);
});
test('only actual 19.90 COUNT x1 merchant SKU is accepted',async()=>{
 const p=provider(),db=fakeDb();
 await withProvider(p,async()=>{
  const ready=await paymentProfile(env(db));assert.equal(ready.sku.sku_id,'real-plan');
  p.setPrice('29.90');
  await assert.rejects(paymentProfile(env(db)),{code:'PAYMENT_SKU_NOT_READY'});
 });
});
test('same task cannot double-consume, a different task needs a new paid quota',async()=>{
 const p=provider(),db=fakeDb();
 await withProvider(p,async()=>{
  const id=uuid(1);
  await requirePaidMatch(env(db),'usr-1',id);
  await requirePaidMatch(env(db),'usr-1',id);
  assert.equal(p.getRemaining(),0);
  assert.equal(p.calls.filter(x=>x.path.endsWith('/consume')).length,1);
  await assert.rejects(requirePaidMatch(env(db),'usr-1',uuid(2)),{code:'PAYMENT_PURCHASE_REQUIRED'});
  await assert.rejects(requirePaidMatch(env(db),'usr-2',id),{code:'PAYMENT_TASK_OWNER_MISMATCH'});
  await markPaidMatchStarted(env(db),'usr-1',id);
  await assertPaidMatchStarted(env(db),'usr-1',id);
 });
});
test('lost consume response resumes the ORIGINAL provider operation after restart',async()=>{
 const p=provider(),db=fakeDb();
 await withProvider(p,async()=>{
  p.loseNextResponse();
  await assert.rejects(requirePaidMatch(env(db),'usr-1',uuid(4)),{code:'PAYMENT_CONSUMPTION_PENDING'});
  assert.equal(db.matches.get(uuid(4)).status,'UNKNOWN');
  const originalId=db.matches.get(uuid(4)).consumption_id;
  await requirePaidMatch(env(db),'usr-1',uuid(4));
  assert.equal(db.matches.get(uuid(4)).consumption_id,originalId);
  assert.equal(p.getRemaining(),0);
  assert.equal(p.calls.filter(x=>x.path.endsWith('/consume')).length,1);
 });
});
test('one confirmed deep match permits three distinct job-scoped optimizations',async()=>{
 const p=provider(),db=fakeDb();
 await withProvider(p,async()=>{
  await requirePaidMatch(env(db),'usr-1',uuid(5));
  await markPaidMatchStarted(env(db),'usr-1',uuid(5));
  for(let i=0;i<3;i++){
   const credit=await reserveResumeEdit(env(db),'usr-1','job-'+i);
   assert.ok(credit.startsWith('hhba-edit-'));
   await finishResumeEdit(env(db),credit,true);
  }
  await assert.rejects(reserveResumeEdit(env(db),'usr-1','job-4'),{code:'PAYMENT_RESUME_EDITS_EXHAUSTED'});
  assert.equal(db.edits.size,3);
 });
});
test('V4 backend enforces quota both at task creation and direct resume execution',()=>{
 const v4=fs.readFileSync(new URL('../functions/api/match-v4/[[path]].js',import.meta.url),'utf8');
 assert.match(v4,/await requirePaidMatch\(/);
 assert.match(v4,/await assertPaidMatchStarted\(/);
 assert.match(v4,/PAYMENT_MANAGED_TASK_REQUIRED/);
});

test('19.90 merchant SKU accepts numeric provider price as well as formatted text',async()=>{
 const p=provider(),db=fakeDb();p.setPrice(19.9);
 await withProvider(p,async()=>{
  const catalog=await paymentProfile(env(db));
  assert.equal(catalog.sku.sku_id,'real-plan');
 });
});
test('paid matching preflight does not ignore a previously confirmed but not started task',()=>{
 const page=fs.readFileSync(new URL('../src/pages/CandidateMatchPage.tsx',import.meta.url),'utf8');
 assert.match(page,/state\.recovery_task_id\|\|\(state\.access\?\.allowed/);
});

test('Workers use manual redirects and never follow credential-bearing responses',()=>{
 const source=fs.readFileSync(new URL('../functions/_lib/opcpay-bridge.js',import.meta.url),'utf8');
 assert.match(source,/redirect:'manual'/);
 assert.match(source,/request\.status>=300&&request\.status<400/);
 assert.doesNotMatch(source,/fetch\\(API\\+path,\\{method:[^\\n]*redirect:'error'/);
});
