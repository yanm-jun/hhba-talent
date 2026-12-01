import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import {readV4ArchiveRecovery} from '../functions/_lib/v4-archive-recovery-metrics.js';

const schema=readFileSync(new URL('../d1/20261201_v4_saved_report_retry_backlog.sql',import.meta.url),'utf8');
const now=Date.parse('2026-12-01T12:00:00.000Z');
function fixture(){
 const raw=new DatabaseSync(':memory:');
 raw.exec('CREATE TABLE hhba_auth_users(phone TEXT PRIMARY KEY);');
 raw.prepare('INSERT INTO hhba_auth_users(phone) VALUES(?)').run('18800000001');
 raw.exec(schema);
 const db={prepare:sql=>({bind:(...args)=>({
  first:async()=>raw.prepare(sql).get(...args)
 })})};
 return {raw,db};
}
test('D1 backlog reports actual private aggregate counts, due/queued and retry reasons',async()=>{
 const {raw,db}=fixture(),sha=i=>i.toString(16).padStart(64,'0');
 const put=({run,job,reason,ageHours,due,attempts})=>raw.prepare(
  'INSERT INTO hhba_v4_saved_report_retry_backlog'+
  '(run_id,phone,job_key,revision,updated_at_ms,attempts,next_retry_at_ms,last_reason) '+
  'VALUES(?,?,?,?,?,?,?,?)'
 ).run(sha(run),'18800000001',sha(job),sha(job+10),now-ageHours*3600000,
  attempts,due?now-1000:now+300000,reason);
 put({run:1,job:1,reason:'SIDECAR_UNAVAILABLE',ageHours:5,due:true,attempts:3});
 put({run:1,job:2,reason:'ARCHIVE_WRITE_PENDING',ageHours:1,due:false,attempts:1});
 put({run:2,job:3,reason:'SIDECAR_INVALID',ageHours:2,due:true,attempts:2});
 const result=await readV4ArchiveRecovery(db,{now});
 assert.equal(result.quality,'collected');
 assert.equal(result.pendingSidecars,3);
 assert.equal(result.impactedRuns,2);
 assert.equal(result.dueNow,2);
 assert.equal(result.retryAttemptsRecorded,6);
 assert.equal(result.maxAttemptsForOneSidecar,3);
 assert.equal(result.missingSidecars,1);
 assert.equal(result.invalidSidecars,1);
 assert.equal(result.archiveWritePending,1);
 assert.equal(result.oldestPendingAgeHours,5);
 assert.doesNotMatch(JSON.stringify(result),/18800000001|job_key|run_id|revision/);
 raw.close();
});
test('no migration is unavailable, not zero pending; empty installed ledger returns explicit zero',async()=>{
 const {raw,db}=fixture();
 const empty=await readV4ArchiveRecovery(db,{now});
 assert.equal(empty.quality,'collected');
 assert.equal(empty.pendingSidecars,0);
 assert.equal(empty.oldestPendingAgeHours,null);
 assert.equal((await readV4ArchiveRecovery(null,{now})).quality,'unavailable');
 raw.exec('DROP TABLE hhba_v4_saved_report_retry_backlog');
 assert.equal((await readV4ArchiveRecovery(db,{now})).quality,'unavailable');
 raw.close();
});
test('authorized operations dashboard explicitly distinguishes pending sidecars from completed reports',()=>{
 const read=p=>readFileSync(new URL(p,import.meta.url),'utf8');
 const api=read('../functions/api/admin/metrics.js');
 const dash=read('../../../apps/admin-preview/dashboard.js');
 assert.match(api,/verifyAdmin\(request,env\)/);
 assert.match(api,/archiveRecovery:await readV4ArchiveRecovery\(env.HHBA_PNVS_AUTH_DB\)/);
 assert.match(dash,/growth\?\.archiveRecovery/);
 assert.match(dash,/待补存的加密报告/);
 assert.match(dash,/非独立任务数/);
 assert.match(dash,/不能用 0 份代替未知/);
});
