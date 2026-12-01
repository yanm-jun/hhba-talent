import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {DatabaseSync} from 'node:sqlite';
import {readV4SavedReportMetrics} from '../functions/_lib/v4-saved-report-metrics.js';

const schema=readFileSync(new URL('../d1/20261130_v4_saved_match_reports.sql',import.meta.url),'utf8');
function fixture(){
 const sql=new DatabaseSync(':memory:');
 sql.exec('CREATE TABLE hhba_auth_users(phone TEXT PRIMARY KEY);');
 sql.prepare('INSERT INTO hhba_auth_users(phone) VALUES(?)').run('15500000000');
 sql.exec(schema);
 const authDb={prepare:query=>({bind:(...args)=>({
  first:async()=>sql.prepare(query).get(...args),
  all:async()=>({results:sql.prepare(query).all(...args)})
 })})};
 const save=(run,seq,{date='2026-12-01',rank=1,linked=false}={})=>{
  const id=run.repeat(64),hash=seq.toString(16).padStart(64,'0');
  sql.prepare(`INSERT INTO hhba_v4_saved_match_reports
   (run_id,job_hash,phone,resume_id,role_hint,report_rank,job_json,created_at,updated_at)
   VALUES(?,?,?,?,?,?,?,?,?)`).run(id,hash,'15500000000',linked?'11111111-2222-4333-8444-555555555555':null,
    'synthetic',rank,JSON.stringify({company:'PRIVATE_SYNTHETIC_DO_NOT_RETURN',match_score:78}),
    date+'T12:00:00.000Z',date+'T12:00:00.000Z');
 };
 return {sql,authDb,save};
}
test('actual private D1 rows count 21/20 only for real saved reports, across UTC days',async()=>{
 const {sql,authDb,save}=fixture();
 // Only one of the 21 saved documents was created during the requested day.
 for(let i=0;i<20;i++)save('a',i,{date:'2026-11-30',linked:i===0});
 save('a',20,{date:'2026-12-01',rank:2});
 for(let i=0;i<19;i++)save('b',i,{date:'2026-12-01'});
 const summary=await readV4SavedReportMetrics(authDb,'2026-12-01','2026-12-01');
 assert.equal(summary.quality,'collected');
 assert.equal(summary.savedReports,20,'the period has 20 durable D1 report rows');
 assert.equal(summary.savedRuns,2,'only two runs were active in the period');
 assert.equal(summary.runsReached20,1,'run A has 21 cumulative reports');
 assert.equal(summary.runsReached21,1,'the bonus is not fabricated');
 assert.equal(summary.largestSavedRun,21);
 assert.equal(summary.runsWithAnyOriginal,1);
 assert.equal(summary.officialJdReports,1);
 assert.equal(summary.reportDeliverySpan.samples,1);
 assert.equal(summary.reportDeliverySpan.medianMs,86400000);
 assert.equal(summary.reportDeliverySpan.p95Ms,86400000);
 assert.equal(summary.reportDeliverySpan.metric,'FIRST_TO_21ST_DURABLE_REPORT_NOT_TOTAL_TASK_DURATION');
 assert.equal(summary.aiReferenceReports,19);
 assert.doesNotMatch(JSON.stringify(summary),/PRIVATE_SYNTHETIC|15500000000|11111111/);
 sql.close();
});
test('old data, schema outage and zero rows are never misrepresented as task failure rates',async()=>{
 const {sql,authDb}=fixture();
 const empty=await readV4SavedReportMetrics(authDb,'2026-12-01','2026-12-01');
 assert.equal(empty.quality,'no_records');assert.equal(empty.savedRuns,0);
 assert.equal(empty.reportDeliverySpan.samples,0);
 assert.equal(empty.reportDeliverySpan.medianMs,null);
 assert.equal((await readV4SavedReportMetrics(null,'2026-12-01','2026-12-01')).quality,'unavailable');
 assert.equal((await readV4SavedReportMetrics(authDb,'invalid','2026-12-01')).quality,'unavailable');
 sql.exec('DROP TABLE hhba_v4_saved_match_reports;');
 assert.equal((await readV4SavedReportMetrics(authDb,'2026-12-01','2026-12-01')).quality,'unavailable');
 sql.close();
});
test('only authorized admin endpoint exposes aggregates, dashboards do not interpolate failure/success rates',()=>{
 const read=p=>readFileSync(new URL(p,import.meta.url),'utf8');
 const endpoint=read('../functions/api/admin/metrics.js');
 const html=read('../../../apps/admin-preview/index.html');
 const client=read('../../../apps/admin-preview/dashboard.js');
 assert.match(endpoint,/verifyAdmin\(request,env\)/);
 assert.match(endpoint,/savedMatchReports:await readV4SavedReportMetrics\(env.HHBA_PNVS_AUTH_DB,since,until\)/);
 assert.match(html,/id="v4-saved-report-count"/);
 assert.match(html,/id="v4-saved-runs21"/);
 assert.match(client,/renderV4SavedReports\(\)/);
 assert.match(client,/不代表端到端任务完成率/);
});
