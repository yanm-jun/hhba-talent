import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import {v4JobMetricSample,recordV4JobOps,readV4JobOps} from '../functions/_lib/v4-job-ops-metrics.js';
const schema=readFileSync(new URL('../d1/20261127_v4_job_ops_daily.sql',import.meta.url),'utf8');
const referenceMigration=readFileSync(new URL('../d1/20261129_v4_reference_reports_metrics.sql',import.meta.url),'utf8');
function fixture(){
 const db=new DatabaseSync(':memory:');db.exec(schema);db.exec(referenceMigration);
 const cloud={prepare(sql){return {bind(...params){return {
  async run(){const r=db.prepare(sql).run(...params);return {success:true,meta:{changes:Number(r.changes)}};},
  async all(){return {results:db.prepare(sql).all(...params)};}
 }}}}};
 return {db,cloud};
}
test('independent JD and report execution metrics contain no candidate or account data',async()=>{
 const {db,cloud}=fixture(),started=Date.parse('2026-11-27T04:00:00.000Z');
 const success=v4JobMetricSample({started,finished:started+45000,lane:'verification',status:'DONE',
  evidence:{verified_jd:true,scored:true,report:false},
  task_key:'private-task-key',url:'https://private-company.example/test',resume:'personal cv'});
 assert.equal(success.verified_jds,1);assert.equal(success.scored_jobs,1);assert.equal(success.completed_reports,0);
 assert.equal(success.elapsed_ms_total,45000);
 assert.ok(!JSON.stringify(success).includes('private-company'));
 assert.ok(!JSON.stringify(success).includes('personal cv'));
 assert.equal(await recordV4JobOps(cloud,success),true);
 assert.equal(await recordV4JobOps(cloud,success),true);
 const cached=v4JobMetricSample({started,finished:started+10,lane:'verification',status:'DONE',cached:true,evidence:{verified_jd:true,scored:true}});
 assert.equal(cached.outcome,'CACHED');assert.equal(cached.verified_jds,0);
 assert.equal(await recordV4JobOps(cloud,cached),true);
 const failure=v4JobMetricSample({started,finished:started+5000,lane:'verification',status:'RETRY',error:'AI_PROVIDER_UPSTREAM_ERROR'});
 assert.equal(await recordV4JobOps(cloud,failure),true);
 assert.equal(await recordV4JobOps(cloud,v4JobMetricSample({started,finished:started+1000,lane:'reporting',status:'DONE',evidence:{report:true}})),true);
 assert.equal(await recordV4JobOps(cloud,v4JobMetricSample({started,finished:started+1200,lane:'reporting',status:'DONE',evidence:{reference_report:true}})),true);
 const results=await readV4JobOps(cloud,'2026-11-27','2026-11-27');
 assert.equal(results.quality,'collected');
 assert.equal(results.summary.attempts,6);
 assert.equal(results.summary.done,4);
 assert.equal(results.summary.cached,1);
 assert.equal(results.summary.retries,1);
 assert.equal(results.summary.verifiedJds,2);
 assert.equal(results.summary.scoredJobs,2);
 assert.equal(results.summary.completedReports,1);
 assert.equal(results.summary.referenceReports,1,'AI reference reports are not miscounted as employer-verified formal reports');
 assert.equal(results.stages.find(x=>x.lane==='verification').done,2);
 assert.deepEqual(results.errors,[{lane:'verification',code:'AI_PROVIDER_UPSTREAM_ERROR',count:1}]);
 assert.equal(db.prepare('SELECT COUNT(*) AS n FROM hhba_v4_job_ops_daily').get().n,4);
});
test('missing migration, empty scope and unsupported job statuses never create invented metrics',async()=>{
 const {cloud}=fixture();
 assert.equal((await readV4JobOps(cloud,'2026-11-27','2026-11-27')).quality,'no_records');
 assert.equal(v4JobMetricSample({lane:'verification',status:'EMPTY',started:1,finished:2}),null);
 assert.equal(v4JobMetricSample({lane:'unknown',status:'DONE',started:1,finished:2}),null);
 assert.equal(await recordV4JobOps(cloud,null),false);
 assert.equal(await recordV4JobOps({prepare(){throw Error('migration missing')}},v4JobMetricSample({lane:'verification',status:'DONE',started:1,finished:2})),false);
 assert.deepEqual(await readV4JobOps({},'2026-11-27','2026-11-27'),{quality:'unavailable'});
});
test('the authenticated administrator sees an independent job panel, separate from phase metrics',()=>{
 const route=readFileSync(new URL('../functions/api/match-v4/[[path]].js',import.meta.url),'utf8');
 const api=readFileSync(new URL('../functions/api/admin/metrics.js',import.meta.url),'utf8');
 const dash=readFileSync(new URL('../../admin-preview/dashboard.js',import.meta.url),'utf8');
 const html=readFileSync(new URL('../../admin-preview/index.html',import.meta.url),'utf8');
 assert.ok(route.includes('await recordV4JobOps(env.HHBA_METRICS_DB,observed)'));
 assert.ok(route.includes('const {evidence,cached,...publicStatus}=result'));
 assert.ok(api.includes('v4IndependentJobs:await readV4JobOps(db,since,until)'));
 assert.ok(api.includes('await verifyAdmin(request,env)'));
 assert.ok(dash.includes('renderV4JobOperations()'));
 assert.ok(dash.includes("growth?.v4IndependentJobs"));
 assert.ok(html.includes('id="v4-job-ops-details"'));
});

test('metrics remain a no-op without the additive reference-report migration',async()=>{
 const old=new DatabaseSync(':memory:');old.exec(schema);
 const legacy={prepare(q){return {bind(...args){return {async run(){return {success:true,...old.prepare(q).run(...args)}}}}}}};
 const observation=v4JobMetricSample({started:1,finished:2,lane:'reporting',status:'DONE',evidence:{reference_report:true}});
 assert.equal(await recordV4JobOps(legacy,observation),false,'old table must fail closed without claiming a saved metric');
 const values=old.prepare('PRAGMA table_info(hhba_v4_job_ops_daily)').all();
 assert.equal(values.some(v=>v.name==='reference_reports'),false);
 old.exec(referenceMigration);
 assert.equal(old.prepare('PRAGMA table_info(hhba_v4_job_ops_daily)').all().some(v=>v.name==='reference_reports'),true);
});

test('independent report write failures keep the real archival retry code visible to operators',async()=>{
 const {db,cloud}=fixture(),started=Date.parse('2026-12-01T10:00:00Z');
 const observation=v4JobMetricSample({started,finished:started+3000,lane:'reporting',
  status:'RETRY',error:'MATCH_REPORT_ARCHIVE_PENDING'});
 assert.equal(observation.error_code,'MATCH_REPORT_ARCHIVE_PENDING');
 assert.equal(await recordV4JobOps(cloud,observation),true);
 const invalid=v4JobMetricSample({started,finished:started+3000,lane:'reporting',
  status:'RETRY',error:'PRIVATE_RESUME_18800000001'});
 assert.equal(invalid.error_code,'-','do not leak arbitrary private failure descriptions');
 const summary=await readV4JobOps(cloud,'2026-12-01','2026-12-01');
 assert.equal(summary.summary.archiveSaveRetries,1);
 assert.equal(summary.summary.retries,1);
 assert.equal(summary.errors[0].code,'MATCH_REPORT_ARCHIVE_PENDING');
 assert.equal(summary.errors[0].count,1);
 db.close();
});

test('lease contention becomes normal WAIT; legacy RETRY observations remain separate from provider errors',async()=>{
 const {db,cloud}=fixture(),started=Date.parse('2026-12-01T12:00:00Z');
 const wait=v4JobMetricSample({started,finished:started+1200,lane:'verification',status:'WAIT',error:'AI_JOB_CLAIM_UNAVAILABLE'});
 const oldWire=v4JobMetricSample({started,finished:started+1200,lane:'verification',status:'RETRY',error:'AI_JOB_CLAIM_UNAVAILABLE'});
 assert.equal(oldWire.outcome,'CONTINUE','old Worker RETRY+lease reason must also be normalized');
 assert.equal(oldWire.error_code,'AI_JOB_CLAIM_UNAVAILABLE');
 assert.equal(wait.outcome,'CONTINUE'); assert.equal(wait.error_code,'AI_JOB_CLAIM_UNAVAILABLE');
 assert.equal(await recordV4JobOps(cloud,wait),true);
 const oldRecord={...v4JobMetricSample({started,finished:started+1300,lane:'reporting',status:'WAIT',error:'AI_JOB_LEASE_WAIT'}),outcome:'RETRY'};
 assert.equal(await recordV4JobOps(cloud,oldRecord),true,'simulate an actual legacy D1 row written before the fix');
 assert.equal(await recordV4JobOps(cloud,v4JobMetricSample({started,finished:started+4000,lane:'reporting',status:'RETRY',error:'AI_PROVIDER_UPSTREAM_ERROR'})),true);
 const result=await readV4JobOps(cloud,'2026-12-01','2026-12-01');
 assert.equal(result.summary.waiting,1); assert.equal(result.summary.historicalLeaseRetries,1);
 assert.equal(result.summary.contentionWaits,2); assert.equal(result.summary.retries,1);
 assert.equal(result.summary.continued,0);
 assert.deepEqual(result.errors,[{lane:'reporting',code:'AI_PROVIDER_UPSTREAM_ERROR',count:1}]);
 db.close();
});

test('lease WAIT wire protocol remains opt-in until background Worker is deployed',()=>{
 const source=readFileSync(new URL('../functions/_lib/v4-job-executor.js',import.meta.url),'utf8');
 assert.ok(source.includes("status:env?.HHBA_V4_JOB_WAIT_PROTOCOL_V2==='1'?'WAIT':'RETRY'"));
});
