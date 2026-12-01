import test from 'node:test';
import assert from 'node:assert/strict';
import {sha256Hex} from '../functions/_lib/real-auth.js';
import {backfillCompletedV4Reports} from '../functions/_lib/v4-saved-report-backfill.js';
const taskKey='e'.repeat(64),phone='19900000001';
const makeJob=i=>({
 official_url:'https://careers.employer'+i+'.cn/jobs/'+i,
 research_candidate_url:'https://careers.employer'+i+'.cn/jobs/'+i,
 company:'企业'+i,title:'区域督导',location:'青岛',
 reference_jd_kind:'AI_GENERATED_REFERENCE',reference_jd:'可能负责地区门店的团队运营、数据分析。',
 reference_jd_basis:'岗位方向推断，不代表实际企业要求。',
 match_score:80,report_status:'COMPLETE',curated_suitable:true,
 research_detail:{score_explanation:'根据区域门店运营实际经验匹配。',
  comparisons:[{requirement:'门店运营',resume_evidence:'销售督导',analysis:'经验可迁移',status:'partial'}]},
 recommendation_reason:'实际销售督导经验。'
});
const savedKey=(jobKey,revision)=>sha256Hex(JSON.stringify([
 'HHBA_V4_INDEPENDENT_JOB_RESULT_V1',taskKey,0,'reporting',jobKey,revision]));
function fake(){
 const records=[1,2,3].map(i=>({job_key:i.toString(16).padStart(64,'0'),
  revision:(i+6).toString(16).padStart(64,'0'),updated_at_ms:1000+i}));
 const pointer=new Map(),archive=new Map(),sidecars=new Map(),retryRows=new Map();
 const env={HHBA_PRIVATE_RESUMES:{get:async()=>{}},HHBA_PNVS_AUTH_DB:{prepare(sql){
  return {bind(...args){return {
   async first(){
    if(sql.startsWith('SELECT cursor_ms,cursor_key FROM'))return pointer.get(args[0])||null;
    return null;
   },
   async all(){
    if(sql.includes('FROM hhba_v4_saved_report_retry_backlog'))
     return {results:[...retryRows.values()].filter(x=>x.run_id===args[0]&&
      x.phone===args[1]&&x.next_retry_at_ms<=args[2]).slice(0,args[3])};
    if(sql.includes('FROM hhba_v4_job_work_queue'))
     return {results:records.filter(x=>x.updated_at_ms>args[2]||
      x.updated_at_ms===args[2]&&x.job_key>args[4]).slice(0,args[5])};
    return {results:[]};
   },
   async run(){
    if(sql.startsWith('INSERT INTO hhba_v4_saved_match_reports')){
     const [run,hash,...rest]=args;
     archive.set(run+':'+hash,rest);
    }else if(sql.startsWith('INSERT INTO hhba_v4_saved_report_retry_backlog')){
     const [run_id,owner,job_key,revision,updated_at_ms,next_retry_at_ms,last_reason]=args;
     const key=run_id+':'+job_key+':'+revision,prior=retryRows.get(key);
     retryRows.set(key,{run_id,phone:owner,job_key,revision,updated_at_ms,
      next_retry_at_ms,last_reason,attempts:(prior?.attempts||0)+1});
    }else if(sql.startsWith('DELETE FROM hhba_v4_saved_report_retry_backlog')){
     retryRows.delete(args[0]+':'+args[2]+':'+args[3]);
    }else if(sql.startsWith('INSERT INTO hhba_v4_saved_report_scan_state')){
     const [run,,ms,key]=args,old=pointer.get(run);
     if(!old||ms>old.cursor_ms||ms===old.cursor_ms&&key>old.cursor_key)
      pointer.set(run,{cursor_ms:ms,cursor_key:key});
    }
    return {success:true,meta:{changes:1}};
   }
  }}};
 }}};
 return {env,records,pointer,archive,sidecars,retryRows};
}
test('background recovers previously completed reports without the browser, model, or full resume',async()=>{
 const v=fake();
 for(const [i,r] of v.records.entries()){
  const job=makeJob(i+1);
  if(i===1){job.report_status='DECLINED';job.curated_suitable=false;}
  const key=await savedKey(r.job_key,r.revision);
  v.sidecars.set(key,{kind:'V4_INDEPENDENT_JOB_V1',generation:0,lane:'reporting',
   complete:true,job_key:r.job_key,revision:r.revision,source_url:job.official_url,job});
 }
 const args={phone,taskKey,generation:0,maxPerPass:2,
  read:async(_env,key)=>v.sidecars.get(key)||null};
 const first=await backfillCompletedV4Reports(v.env,args);
 assert.deepEqual(first,{scanned:2,saved:1});
 assert.equal(v.archive.size,1);
 const second=await backfillCompletedV4Reports(v.env,args);
 assert.deepEqual(second,{scanned:1,saved:1});
 assert.equal(v.archive.size,2);
 const third=await backfillCompletedV4Reports(v.env,args);
 assert.deepEqual(third,{scanned:0,saved:0});
 assert.equal(v.archive.size,2);
 const ptr=[...v.pointer.values()][0];
 assert.equal(ptr.cursor_ms,1003,'cursor reaches final confirmed work row');
});
test('backfill rejects any sidecar with mismatched generation, lane or job source',async()=>{
 const v=fake(),r=v.records[0],j=makeJob(1),key=await savedKey(r.job_key,r.revision);
 v.sidecars.set(key,{kind:'V4_INDEPENDENT_JOB_V1',generation:999,lane:'reporting',
  complete:true,job_key:r.job_key,revision:r.revision,source_url:j.official_url,job:j});
 const result=await backfillCompletedV4Reports(v.env,{phone,taskKey,generation:0,
  read:async(_env,k)=>v.sidecars.get(k)||null,maxPerPass:1});
 assert.equal(result.saved,0);
 assert.equal(v.archive.size,0);
});

test('missing encrypted sidecar is queued for durable recovery and never lost by cursor advance',async()=>{
 const v=fake();
 const [missing,...available]=v.records;
 for(let i=0;i<available.length;i++){
  const job=makeJob(i+2),r=available[i],key=await savedKey(r.job_key,r.revision);
  v.sidecars.set(key,{kind:'V4_INDEPENDENT_JOB_V1',generation:0,lane:'reporting',
   complete:true,job_key:r.job_key,revision:r.revision,source_url:job.official_url,job});
 }
 const args={phone,taskKey,generation:0,maxPerPass:4,now:()=>10000,
  read:async(_env,key)=>v.sidecars.get(key)||null};
 const first=await backfillCompletedV4Reports(v.env,args);
 assert.deepEqual(first,{scanned:3,saved:2},'later completed reports are not blocked');
 assert.equal(v.archive.size,2);
 assert.equal(v.retryRows.size,1,'missing original is recorded before cursor moves');
 assert.equal([...v.pointer.values()][0].cursor_ms,1003);
 const job=makeJob(1),key=await savedKey(missing.job_key,missing.revision);
 v.sidecars.set(key,{kind:'V4_INDEPENDENT_JOB_V1',generation:0,lane:'reporting',
  complete:true,job_key:missing.job_key,revision:missing.revision,source_url:job.official_url,job});
 const tooSoon=await backfillCompletedV4Reports(v.env,{...args,now:()=>30000});
 assert.deepEqual(tooSoon,{scanned:0,saved:0},'due time throttles repeated R2 reads');
 const recovered=await backfillCompletedV4Reports(v.env,{...args,now:()=>71000});
 assert.deepEqual(recovered,{scanned:1,saved:1},'existing AI sidecar recovers without a new AI call');
 assert.equal(v.archive.size,3);
 assert.equal(v.retryRows.size,0);
 assert.equal([...v.pointer.values()][0].cursor_ms,1003);
});
test('a deployment without retry migration cannot advance past an unreadable paid report',async()=>{
 const v=fake(),original=v.env.HHBA_PNVS_AUTH_DB.prepare;
 v.env.HHBA_PNVS_AUTH_DB.prepare=sql=>{
  if(sql.includes('hhba_v4_saved_report_retry_backlog'))throw Error('NO_MIGRATION');
  return original(sql);
 };
 await assert.rejects(backfillCompletedV4Reports(v.env,{phone,taskKey,generation:0,maxPerPass:1,
  read:async()=>null,now:()=>10000}),/MATCH_REPORT_SCAN_RETRY_LEDGER_NOT_READY/);
 assert.equal(v.pointer.size,0,'missing retry table must not silently drop a report');
});
