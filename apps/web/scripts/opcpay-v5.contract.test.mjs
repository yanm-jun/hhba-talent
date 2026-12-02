import test from 'node:test';
import assert from 'node:assert/strict';
import {paidCutover,assertV5PaidTask,reserveV5PaidMatch,activateV5PaidMatch} from '../functions/_lib/opcpay-v5.js';
import {paymentUserId} from '../functions/_lib/opcpay-bridge.js';
import {readFileSync} from 'node:fs';
const ID='11111111-1111-4111-8111-111111111111';
const OTHER='22222222-2222-4222-8222-222222222222';
const cutover=Date.now()-60000;
const env=(db)=>({
 HHBA_OPCPAY_ENABLED:'1',HHBA_OPCPAY_ACTIVATION_AT_MS:String(cutover),
 HHBA_OPCPAY_IDENTITY_SECRET:'dedicated-merchant-identity-secret-for-tests-long-enough',
 opcpay_api_key:'non-secret-merchant-test-key-only',
 HHBA_PNVS_AUTH_DB:db
});
function ledger(){
 const records=new Map();
 const prepare=(sql)=>({bind(...a){return {
  async first(){
   if(sql.startsWith('SELECT status FROM hhba_opcpay_matches')){
    const r=records.get(a[0]);return r?{status:r.status}:null;
   }
   if(sql.startsWith('SELECT task_id FROM hhba_opcpay_matches')){
    const r=[...records.values()].find(x=>x.user_id===a[0]&&['NEW','UNKNOWN','CONFIRMED'].includes(x.status));
    return r?{task_id:r.task_id}:null;
   }
   if(sql.startsWith('SELECT * FROM hhba_opcpay_matches'))return records.get(a[0])||null;
   throw Error('UNEXPECTED_SELECT '+sql);
  },
  async run(){
   if(sql.startsWith('INSERT OR IGNORE INTO hhba_opcpay_matches')){
    const [task_id,user_id,consumption_id,status,created_at,updated_at]=a;
    if([...records.values()].some(r=>r.user_id===user_id&&['NEW','UNKNOWN','CONFIRMED'].includes(r.status)))return {meta:{changes:0}};
    records.set(task_id,{task_id,user_id,consumption_id,status,created_at,updated_at});
    return {meta:{changes:1}};
   }
   if(sql.startsWith('UPDATE hhba_opcpay_matches SET status=')){
    const id=a[1],r=records.get(id);if(!r)return {meta:{changes:0}};
    if(sql.includes("status='STARTED'")){if(r.user_id!==a[2])return {meta:{changes:0}};r.status='STARTED';}
    else if(sql.includes("status='CONFIRMED'"))r.status='CONFIRMED';
    else if(sql.includes("status='UNKNOWN'"))r.status='UNKNOWN';
    else r.status='FAILED';
    return {meta:{changes:1}};
   }
   throw Error('UNEXPECTED_WRITE '+sql);
  }
 }}})
 return {records,prepare};
}
function merchant(){
 let remaining=1,consumed=0;const replies=new Map();
 return {get remaining(){return remaining;},get consumed(){return consumed;},
 async fetch(url,opts){
  const path=new URL(url).pathname,body=opts.body?JSON.parse(opts.body):{},all={};
  if(path.endsWith('/capabilities'))Object.assign(all,{provider_configured:true,capabilities:{entitlement_query:true,purchase_entry:true,consumption:true,transaction_query:true}});
  else if(path.endsWith('/product'))Object.assign(all,{product_name:'HHBA',capability_status:'ENABLED',billing_mode:'QUANTITY',quota_unit:'COUNT',
   charging_options:[{sku_id:'test',price:'19.90',currency:'CNY',quota_unit:'COUNT',quota_amount:1}]});
  else if(path.endsWith('/access'))Object.assign(all,{access_granted:remaining>=1,requires_consumption:true,quota_unit:'COUNT',remaining});
  else if(path.endsWith('/consume')||path.endsWith('/consumption')){
   if(path.endsWith('/consume')&&!replies.has(body.idempotency_key)&&remaining>=1){
    remaining--;consumed++;
    replies.set(body.idempotency_key,{status:'SUCCEEDED',confirmed:true,idempotency_key:body.idempotency_key,consumed:1,quota_unit:'COUNT'});
   }
   Object.assign(all,replies.get(body.idempotency_key)||{status:'FAILED'});
  }else throw Error('UNEXPECTED_PROVIDER '+path);
  return new Response(JSON.stringify(all),{headers:{'Content-Type':'application/json'}});
 }};
}
test('paid activation requires a durable cutover time; pre-cutover tasks continue to run',async()=>{
 const db=ledger(),e=env(db);
 assert.equal(paidCutover({...e,HHBA_OPCPAY_ENABLED:'0'}),0);
 assert.throws(()=>paidCutover({...e,HHBA_OPCPAY_ACTIVATION_AT_MS:''}),{code:'PAYMENT_ACTIVATION_NOT_READY'});
 await assertV5PaidTask(e,{task_id:ID,created_at_ms:cutover-1000});
 await assert.rejects(assertV5PaidTask(e,{task_id:ID,created_at_ms:cutover+1000}),{code:'PAYMENT_MATCH_NOT_AUTHORIZED'});
 db.records.set(ID,{task_id:ID,status:'CONFIRMED'});
 await assert.rejects(assertV5PaidTask(e,{task_id:ID,created_at_ms:cutover+1000}),{code:'PAYMENT_MATCH_NOT_AUTHORIZED'});
 db.records.get(ID).status='STARTED';
 await assertV5PaidTask(e,{task_id:ID,created_at_ms:cutover+1000});
});
test('same V5 intent consumes only once and activates three Word credits',async()=>{
 const db=ledger(),m=merchant(),e=env(db),old=globalThis.fetch;
 globalThis.fetch=m.fetch;
 try{
  await reserveV5PaidMatch(e,'13900000000',ID);
  await reserveV5PaidMatch(e,'13900000000',ID);
  assert.equal(m.consumed,1);
  const uid=await paymentUserId(e,'13900000000');
  assert.equal(db.records.get(ID).user_id,uid);
  await assert.rejects(reserveV5PaidMatch(e,'13900000000',OTHER),{code:'PAYMENT_MATCH_RECOVERY_REQUIRED'});
  await activateV5PaidMatch(e,'13900000000',{task_id:ID,created_at_ms:cutover+500});
  await assertV5PaidTask(e,{task_id:ID,created_at_ms:cutover+500});
  assert.equal(db.records.get(ID).status,'STARTED');
  await assert.rejects(reserveV5PaidMatch(e,'13900000000',OTHER),{code:'PAYMENT_PURCHASE_REQUIRED'});
  assert.equal(m.consumed,1);
 }finally{globalThis.fetch=old;}
});
test('paid V5 start cannot bypass merchant and accepts no arbitrary task ID',()=>{
 const source=readFileSync(new URL('../functions/api/match-v5/[[path]].js',import.meta.url),'utf8');
 assert.match(source,/const taskId=paymentEnabled\(env\)\?body.match_intent_id:crypto.randomUUID\(\)/);
 assert.match(source,/await reserveV5PaidMatch\(env,session.phone,taskId\)/);
 assert.ok(source.indexOf('await v5StartAdmissionAcquire(env,taskId,owner)')<
  source.indexOf('await reserveV5PaidMatch(env,session.phone,taskId)'),
  'queue reservation must happen before merchant credit consumption');
 assert.match(source,/await activateV5PaidMatch\(env,session.phone,row\)/);
 assert.match(source,/await assertV5PaidTask\(env,row\)/);
 assert.match(source,/if\(!validId\(body\?\.match_intent_id\)\)/);
 assert.doesNotMatch(source,/PAYMENT_V5_NOT_OPEN/);
});
test('V5 UI shows a 19.90 payment entry and retries original durable match intent',()=>{
 const source=readFileSync(new URL('../src/pages/V5TestPage.tsx',import.meta.url),'utf8');
 for(const token of ['getHHBAPaymentState','openHHBAPurchase','queryHHBAPaymentTransaction',
 'match_intent_id','hhba:v5:paid-start','hhba-opcpay-dialog','支付 ¥','恢复','resume_edits_remaining'])
  assert.ok(source.includes(token),'missing '+token);
 assert.match(source,/entitlement\.access\?\.allowed/);
 assert.match(source,/sourceResume=\{classicWord\}/);
});
