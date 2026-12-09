import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import {onRequest} from '../functions/api/_ops/capacity-v5-admission.js';

const branch='chore/hhba-capacity-smoke-20261208';
const host='https://a1b2c3d4.hhba-talent.pages.dev';
const globalMigration=readFileSync(new URL('../d1/20261202_v5_global_admission.sql',import.meta.url),'utf8');
const smokeMigration=readFileSync(new URL('../d1/20261209_capacity_v5_smoke.sql',import.meta.url),'utf8');

function fixture(){
 const sqlite=new DatabaseSync(':memory:');
 sqlite.exec(globalMigration);
 sqlite.exec(smokeMigration);
 const db={prepare(sql){
  const statement=sqlite.prepare(sql);
  const bound=args=>({
   async run(){const r=statement.run(...args);return {meta:{changes:Number(r.changes)}};},
   async first(){return statement.get(...args)||null;},
   async all(){return {results:statement.all(...args)};},
  });
  return {
   bind(...args){return bound(args);},
   async run(...args){const r=statement.run(...args);return {meta:{changes:Number(r.changes)}};},
   async first(...args){return statement.get(...args)||null;},
   async all(...args){return {results:statement.all(...args)};},
  };
 }};
 return {sqlite,env:{CF_PAGES_BRANCH:branch,HHBA_V5_ADMISSION_ENABLED:'1',HHBA_PNVS_AUTH_DB:db}};
}
const post=(body,env)=>onRequest({request:new Request(host+'/api/_ops/capacity-v5-admission',{
 method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(body),
}),env});

test('the synthetic write route is invisible outside its dedicated preview branch and host',async()=>{
 const {sqlite,env}=fixture();
 const wrongBranch=await onRequest({request:new Request(host+'/api/_ops/capacity-v5-admission'),env:{...env,CF_PAGES_BRANCH:'main'}});
 const wrongHost=await onRequest({request:new Request('https://hhba.work/api/_ops/capacity-v5-admission'),env});
 assert.equal(wrongBranch.status,404);
 assert.equal(wrongHost.status,404);
 sqlite.close();
});

test('preflight requires all 64 preview admission slots to be empty',async()=>{
 const {sqlite,env}=fixture();
 const response=await onRequest({request:new Request(host+'/api/_ops/capacity-v5-admission'),env});
 assert.equal(response.status,200);
 const payload=await response.json();
 assert.equal(payload.globalActiveLimit,4);
 assert.equal(payload.occupiedSlots,0);
 sqlite.prepare('UPDATE hhba_v5_admission_slots SET task_id=?,lease_owner=?,lease_until_ms=? WHERE slot_id=1')
  .run('held-task','held-lease',Date.now()+60000);
 const busy=await onRequest({request:new Request(host+'/api/_ops/capacity-v5-admission'),env});
 assert.equal(busy.status,409);
 sqlite.close();
});

test('300 concurrent synthetic requests admit exactly four and cleanup releases every test lease',async()=>{
 const {sqlite,env}=fixture();
 const run_id='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
 const responses=await Promise.all(Array.from({length:300},(_,i)=>post({
  action:'claim',run_id,request_id:String(i+1).padStart(8,'0')+'-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
 },env)));
 assert.ok(responses.every(r=>r.status===200));
 const payloads=await Promise.all(responses.map(r=>r.json()));
 assert.equal(payloads.filter(x=>x.outcome==='ADMITTED').length,4);
 assert.equal(payloads.filter(x=>x.outcome==='CAPACITY').length,296);
 assert.equal(sqlite.prepare('SELECT COUNT(*) AS n FROM hhba_v5_admission_slots WHERE lease_owner IS NOT NULL').get().n,4);
 assert.equal(sqlite.prepare('SELECT COUNT(*) AS n FROM hhba_capacity_v5_smoke_events WHERE run_id=?').get(run_id).n,300);
 const cleanup=await post({action:'cleanup',run_id},env);
 assert.equal(cleanup.status,200);
 const result=await cleanup.json();
 assert.deepEqual(result.summary,{total:300,admitted:4,capacity_rejected:296});
 assert.equal(result.released,4);
 assert.equal(result.deleted_events,300);
 assert.equal(result.remaining_occupied,0);
 assert.equal(sqlite.prepare('SELECT COUNT(*) AS n FROM hhba_capacity_v5_smoke_events').get().n,0);
 sqlite.close();
});

test('cleanup is scoped to its run id and invalid requests fail closed',async()=>{
 const {sqlite,env}=fixture();
 const runA='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
 const runB='bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
 const a=await post({action:'claim',run_id:runA,request_id:'11111111-1111-4111-8111-111111111111'},env);
 const b=await post({action:'claim',run_id:runB,request_id:'22222222-2222-4222-8222-222222222222'},env);
 assert.equal(a.status,200);
 assert.equal(b.status,200);
 const cleanup=await post({action:'cleanup',run_id:runA},env);
 const result=await cleanup.json();
 assert.equal(result.released,1);
 assert.equal(result.remaining_occupied,1,'the other run lease must remain untouched');
 const cleanupB=await post({action:'cleanup',run_id:runB},env);
 const resultB=await cleanupB.json();
 assert.equal(resultB.released,1);
 assert.equal(resultB.remaining_occupied,0);
 const invalid=await post({action:'claim',run_id:'not-a-uuid',request_id:'33333333-3333-4333-8333-333333333333'},env);
 assert.equal(invalid.status,400);
 sqlite.close();
});
