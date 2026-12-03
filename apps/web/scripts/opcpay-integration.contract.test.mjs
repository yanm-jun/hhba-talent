import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {PAYMENT_JSON_MAX_BYTES,readPaymentJson} from '../functions/api/opcpay/[[path]].js';
import {payApi,paymentEnabled,paymentProfile,requirePaidMatch,markPaidMatchStarted,assertPaidMatchStarted,paidResumeJobKey,reserveResumeEdit,finishResumeEdit} from '../functions/_lib/opcpay-bridge.js';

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
    if(sql.startsWith('SELECT id,status,lease_id,updated_at FROM hhba_opcpay_edit_operations')){
     const x=[...edits.values()].find(x=>x.user_id===a[0]&&x.operation_key===a[1]);
     return x?{...x}:null;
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
     const id=a[1],m=matches.get(id);
     if(m&&(!sql.includes("status='STARTED'")||m.user_id===a[2]))
      m.status=sql.includes("status='STARTED'")?'STARTED':
       sql.includes("status='CONFIRMED'")?'CONFIRMED':
       sql.includes("status='UNKNOWN'")?'UNKNOWN':'FAILED';
     return {meta:{changes:m?1:0}};
    }
    if(sql.startsWith('INSERT OR IGNORE INTO hhba_opcpay_edit_operations')){
     const [id,user_id,operation_key,lease_id,created_at,updated_at]=a;
     const limit=[...matches.values()].filter(x=>x.user_id===user_id&&x.status==='STARTED').length*3;
     const count=[...edits.values()].filter(x=>x.user_id===user_id&&['IN_PROGRESS','PARTIAL','COMPLETED'].includes(x.status)).length;
     if(count>=limit||[...edits.values()].some(x=>x.user_id===user_id&&x.operation_key===operation_key))
      return {meta:{changes:0}};
     edits.set(id,{id,user_id,operation_key,lease_id,status:'IN_PROGRESS',created_at,updated_at});
     return {meta:{changes:1}};
    }
    if(sql.startsWith("UPDATE hhba_opcpay_edit_operations SET status='IN_PROGRESS'")){
     const [lease_id,updated_at,id]=a,x=edits.get(id);
     if(!x)return {meta:{changes:0}};
     if(sql.includes("status='FAILED'")){
      const limit=[...matches.values()].filter(m=>m.user_id===a[5]&&m.status==='STARTED').length*3;
      const count=[...edits.values()].filter(e=>e.user_id===a[5]&&['IN_PROGRESS','PARTIAL','COMPLETED'].includes(e.status)).length;
      if(x.status!=='FAILED'||x.lease_id!==a[3]||x.updated_at!==a[4]||count>=limit)return {meta:{changes:0}};
     }else if(x.status!==a[3]||x.lease_id!==a[4]||x.updated_at!==a[5])return {meta:{changes:0}};
     x.status='IN_PROGRESS';x.lease_id=lease_id;x.updated_at=updated_at;
     return {meta:{changes:1}};
    }
    if(sql.startsWith('UPDATE hhba_opcpay_edit_operations SET status=?')){
     const [status,updated_at,id,lease_id]=a,x=edits.get(id);
     if(!x||x.status!=='IN_PROGRESS'||x.lease_id!==lease_id)return {meta:{changes:0}};
     x.status=status;x.updated_at=updated_at;return {meta:{changes:1}};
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
test('three separate edits on the SAME job consume all 3 credits',async()=>{
 const p=provider(),db=fakeDb();
 await withProvider(p,async()=>{
  await requirePaidMatch(env(db),'usr-1',uuid(5));
  await markPaidMatchStarted(env(db),'usr-1',uuid(5));
  const job={official_url:'https://company.example/jobs/123'};
  const operationKeys=await Promise.all([1,2,3].map(i=>paidResumeJobKey(job,uuid(i+10))));
  for(let i=0;i<3;i++){
   const credit=await reserveResumeEdit(env(db),'usr-1',operationKeys[i]);
   assert.ok(credit.id.startsWith('hhba-edit-'));
   assert.ok(credit.leaseId);
   await finishResumeEdit(env(db),credit,'COMPLETED');
   await assert.rejects(reserveResumeEdit(env(db),'usr-1',operationKeys[i]),{code:'PAYMENT_RESUME_EDIT_ALREADY_COMPLETED'});
  }
  await assert.rejects(reserveResumeEdit(env(db),'usr-1',await paidResumeJobKey(job,uuid(15))),{code:'PAYMENT_RESUME_EDITS_EXHAUSTED'});
  assert.equal(db.edits.size,3);
 });
});
test('partial edits can continue using same credit with old worker fenced out',async()=>{
 const p=provider(),db=fakeDb();
 await withProvider(p,async()=>{
  await requirePaidMatch(env(db),'usr-1',uuid(26));
  await markPaidMatchStarted(env(db),'usr-1',uuid(26));
  const key=await paidResumeJobKey({official_url:'https://company.example/jobs/123'},uuid(20));
  const first=await reserveResumeEdit(env(db),'usr-1',key);
  await assert.rejects(reserveResumeEdit(env(db),'usr-1',key),{code:'PAYMENT_RESUME_EDIT_IN_PROGRESS'});
  await finishResumeEdit(env(db),first,'PARTIAL');
  const second=await reserveResumeEdit(env(db),'usr-1',key);
  assert.equal(second.id,first.id);assert.notEqual(second.leaseId,first.leaseId);
  await assert.rejects(finishResumeEdit(env(db),first,'COMPLETED'),{code:'PAYMENT_RESUME_EDIT_LEASE_LOST'});
  await finishResumeEdit(env(db),second,'COMPLETED');
  assert.equal(db.edits.size,1);
 });
});
test('failed optimization can retry original operation ID without double charge',async()=>{
 const p=provider(),db=fakeDb();
 await withProvider(p,async()=>{
  await requirePaidMatch(env(db),'usr-1',uuid(35));await markPaidMatchStarted(env(db),'usr-1',uuid(35));
  const key=await paidResumeJobKey({official_url:'https://company.example/jobs/456'},uuid(36));
  const one=await reserveResumeEdit(env(db),'usr-1',key);
  await finishResumeEdit(env(db),one,'FAILED');
  const two=await reserveResumeEdit(env(db),'usr-1',key);
  assert.equal(two.id,one.id);
  await finishResumeEdit(env(db),two,'COMPLETED');
  assert.equal(db.edits.size,1);
 });
});
test('forged or missing operation identifiers are rejected',async()=>{
 await assert.rejects(paidResumeJobKey({official_url:'https://company.example/jobs/1'},'not-a-uuid'),{code:'PAYMENT_RESUME_OPERATION_INVALID'});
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
 assert.equal(source.includes("redirect:'error',"),false);
});

test('client issues one operation ID per initiated rewrite and reuses it across continuations',()=>{
 const source=fs.readFileSync(new URL('../src/services/resumeOptimizationApi.ts',import.meta.url),'utf8');
 const whole=fs.readFileSync(new URL('../src/services/resumeWholeRewriteApi.ts',import.meta.url),'utf8');
 assert.match(source,/billingOperationId=document\?\.billingOperationId\|\|crypto\.randomUUID/);
 assert.match(whole,/billing_operation_id:crypto\.randomUUID/);
 const step=fs.readFileSync(new URL('../functions/api/resume-rewrite-step.js',import.meta.url),'utf8');
 assert.match(step,/body\.draft\?\.billing_operation_id/);
});

test('without any paid match no edit operation can start',async()=>{
 const db=fakeDb();
 await assert.rejects(reserveResumeEdit(env(db),'usr-free','one-op'),{code:'PAYMENT_RESUME_EDITS_EXHAUSTED'});
});
test('vendor redirects are not followed and expose no paid service readiness',async()=>{
 const db=fakeDb(),previous=globalThis.fetch;
 let calls=0;
 globalThis.fetch=async()=>{calls++;return new Response('',{status:302,headers:{Location:'https://untrusted.example/pay'}});};
 try{
  await assert.rejects(payApi(env(db),'/product'),{code:'PAYMENT_PROVIDER_UNEXPECTED_REDIRECT'});
  assert.equal(calls,1);
 }finally{globalThis.fetch=previous;}
});
test('the provider rejects wrong credentials without revealing raw response details',async()=>{
 const db=fakeDb(),previous=globalThis.fetch;
 globalThis.fetch=async()=>new Response(JSON.stringify({error:'secret data',error_code:'INVALID_API_KEY'}),{status:401});
 try{
  await assert.rejects(payApi(env(db),'/product'),{code:'PAYMENT_PROVIDER_KEY_REJECTED'});
 }finally{globalThis.fetch=previous;}
});
test('personal center reads only signed in entitlement and account-owned order history',()=>{
 const source=fs.readFileSync(new URL('../functions/api/opcpay/[[path]].js',import.meta.url),'utf8');
 assert.match(source,/paymentIdentity\(env,request\)/);
 assert.match(source,/WHERE user_id=\? ORDER BY created_at DESC LIMIT 8/);
});

test('payment preflight releases its spinner before handing off a long-running match',()=>{
 const code=fs.readFileSync(new URL('../src/pages/CandidateMatchPage.tsx',import.meta.url),'utf8');
 assert.match(code,/setPaymentBusy\(false\);void run\(\);return;/);
 assert.doesNotMatch(code,/setPaymentOpen\(false\);await run\(\)/);
});

test('a verified PAID or REFUNDED checkout cannot stay in pending purchase when customer buys again',()=>{
 const route=fs.readFileSync(new URL('../functions/api/opcpay/[[path]].js',import.meta.url),'utf8');
 assert.match(route,/let pending=latest;/);
 assert.match(route,/pending=null;/);
 assert.match(route,/observed\.status==='PAID'\|\|observed\.status==='REFUNDED'/);
 assert.match(route,/PAYMENT_ORDER_COMPLETED/);
});

test('provider access diagnostic is read only and never uses a real user identifier',()=>{
 const route=fs.readFileSync(new URL('../functions/api/opcpay/[[path]].js',import.meta.url),'utf8');
 const client=fs.readFileSync(new URL('../src/services/opcpay.ts',import.meta.url),'utf8');
 assert.match(route,/probe_access/);
 assert.match(route,/paymentAccess\(env,'0{64}'\)/);
 assert.match(route,/HHBA_OPCPAY_STATE_CHECK_FAILED/);
 assert.match(client,/PAYMENT_PROVIDER_REJECTED/);
 assert.match(client,/PAYMENT_LOGIN_REQUIRED/);
 assert.match(client,/PAYMENT_IDENTITY_SECRET_MISSING/);
 assert.doesNotMatch(route,/console\.(?:warn|log)\([^\n]*(?:session\.phone|userId|opcpay_api_key)/);
});

test('payment state distinguishes server identity secret misconfiguration from user login',()=>{
 const route=fs.readFileSync(new URL('../functions/api/opcpay/[[path]].js',import.meta.url),'utf8');
 assert.match(route,/identity_secret_ready:typeof env\?\.HHBA_OPCPAY_IDENTITY_SECRET/);
 assert.match(route,/if\(e\?\.code==='PAYMENT_IDENTITY_SECRET_MISSING'\)/);
 assert.match(route,/return jsonPay\(\{ok:false,error:'PAYMENT_IDENTITY_SECRET_MISSING'\},503\)/);
 assert.match(route,/return jsonPay\(\{ok:false,error:'PAYMENT_LOGIN_REQUIRED'\},401\)/);
});

test('payment purchase/transaction parse only bounded streaming JSON, never a full unbounded read',async()=>{
 const base='https://hhba.work/api/opcpay/purchase';
 const req=(body,headers={})=>new Request(base,{method:'POST',headers:{'Content-Type':'application/json',...headers},body});
 const action_id='1234567890abcdef';
 assert.deepEqual(await readPaymentJson(req(JSON.stringify({action_id}))),{action_id});
 assert.deepEqual(await readPaymentJson(req(JSON.stringify({action_id}),{'Content-Length':'32'})),{action_id});
 for(const value of [
   ' '.repeat(PAYMENT_JSON_MAX_BYTES+1),
   JSON.stringify({padding:'a'.repeat(PAYMENT_JSON_MAX_BYTES)}),
 ])await assert.rejects(readPaymentJson(req(value)),/PAYMENT_BODY_TOO_LARGE/);
 await assert.rejects(readPaymentJson(req('{}',{'Content-Length':String(PAYMENT_JSON_MAX_BYTES+1)})),/PAYMENT_BODY_TOO_LARGE/);
 await assert.rejects(readPaymentJson(req('{}',{'Content-Length':'abc'})),/PAYMENT_BODY_TOO_LARGE/);
 await assert.rejects(readPaymentJson(req('not-json')),SyntaxError);
 await assert.rejects(readPaymentJson(req('[]')),/PAYMENT_BODY_INVALID/);
});
