import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import {v5RecoveryEnabled,v5ClaimRecovery,v5ReleaseRecoveryClaim}
 from '../functions/_lib/v5-recovery.js';
const migration=readFileSync(new URL('../d1/20261202_v5_recovery_claims.sql',import.meta.url),'utf8');
const id='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
function fixture(){
 const sqlite=new DatabaseSync(':memory:');
 sqlite.exec(migration);
 const db={prepare(sql){return {bind(...args){return {
  async run(){const r=sqlite.prepare(sql).run(...args);return {success:true,meta:{changes:Number(r.changes)}};}
 }}}}};
 return {sqlite,env:{HHBA_PNVS_AUTH_DB:db,HHBA_V5_RECOVERY_ENABLED:'1'}};
}
test('recovery is opt-in, never silently schedules when disabled',async()=>{
 assert.equal(v5RecoveryEnabled({}),false);
 assert.equal(await v5ClaimRecovery({},id),false);
});
test('100 simultaneous owner-authenticated recoveries claim a single dispatch window',async()=>{
 const {sqlite,env}=fixture();
 const granted=await Promise.all(Array.from({length:100},()=>v5ClaimRecovery(env,id,{now:100000})));
 assert.equal(granted.filter(Boolean).length,1);
 assert.equal(sqlite.prepare('SELECT COUNT(*) AS n FROM hhba_v5_recovery_claims').get().n,1);
 assert.equal(sqlite.prepare('SELECT attempts FROM hhba_v5_recovery_claims WHERE task_id=?').get(id).attempts,1);
 assert.equal(await v5ClaimRecovery(env,id,{now:219999}),false);
 assert.equal(await v5ClaimRecovery(env,id,{now:220000}),true);
 assert.equal(sqlite.prepare('SELECT attempts FROM hhba_v5_recovery_claims WHERE task_id=?').get(id).attempts,2);
 sqlite.close();
});
test('recovery failed scheduling has a bounded retry instead of 2-minute lost work',async()=>{
 const {sqlite,env}=fixture();
 assert.equal(await v5ClaimRecovery(env,id),true);
 await v5ReleaseRecoveryClaim(env,id);
 const row=sqlite.prepare('SELECT next_attempt_ms FROM hhba_v5_recovery_claims WHERE task_id=?').get(id);
 assert.ok(row.next_attempt_ms>Date.now());
 assert.ok(row.next_attempt_ms<=Date.now()+31000);
 sqlite.close();
});
test('V5 recovery route validates ownership and payment before any re-dispatch',()=>{
 const api=readFileSync(new URL('../functions/api/match-v5/[[path]].js',import.meta.url),'utf8');
 const section=api.slice(api.indexOf("if(route==='/recover')"),api.indexOf("if(route==='/cancel')"));
 assert.match(section,/v5TaskRow\(env,body.task_id,owner\)/);
 assert.match(section,/assertV5PaidTask\(env,row\)/);
 assert.match(section,/v5ClaimRecovery\(env,row.task_id\)/);
 assert.match(section,/schedule\(env,row\)/);
 assert.equal(section.includes('reserveV5PaidMatch'),false);
 assert.equal(section.includes('activateV5PaidMatch'),false);
 assert.equal(section.includes('markPaidMatchStarted'),false);
});
test('the client retries only stale nonexecuting tasks and does not re-consume a purchase',()=>{
 const source=readFileSync(new URL('../src/pages/V5TestPage.tsx',import.meta.url),'utf8');
 assert.match(source,/data.status!=='RUNNING'\|\|data.executing/);
 assert.match(source,/now-lastDurableWork>=180000/);
 assert.match(source,/api\('\/recover','POST',\{task_id:taskId\}\)/);
});
test('a successful rollover predecessor is not restarted when the original workflow ID is reused',()=>{
 const worker=readFileSync(new URL('../../../services/match-background/worker.mjs',import.meta.url),'utf8');
 assert.match(worker,/status\?\.output\?\.status==='ROLLED_OVER'/);
 assert.match(worker,/rolled_over:true/);
});
