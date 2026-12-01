import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {DatabaseSync} from 'node:sqlite';
import {archiveAcceptedV4Report,listSavedV4Reports} from '../functions/_lib/v4-saved-match-reports.js';
import {v4ArchiveReportDeliveryLimit,EMPLOYER_COVERAGE_GOAL} from '../functions/_lib/v4-curated-reports.js';

const schema=readFileSync(new URL('../d1/20261130_v4_saved_match_reports.sql',import.meta.url),'utf8');
const phone='16600000001',taskKey='f'.repeat(64);
function fixture(){
 const sql=new DatabaseSync(':memory:');
 sql.exec('CREATE TABLE hhba_auth_users(phone TEXT PRIMARY KEY);');
 sql.prepare('INSERT INTO hhba_auth_users(phone) VALUES(?)').run(phone);
 sql.exec('CREATE TABLE hhba_candidate_resumes(phone TEXT,id TEXT,PRIMARY KEY(phone,id));');
 sql.exec(schema);
 const db={prepare:statement=>({bind:(...args)=>({
  first:async()=>sql.prepare(statement).get(...args),
  all:async()=>({results:sql.prepare(statement).all(...args)}),
  run:async()=>{const result=sql.prepare(statement).run(...args);return {success:true,meta:{changes:Number(result.changes)}};}
 })})};
 return {sql,db};
}
const candidate=i=>({
 official_url:'https://careers.employer'+i+'.cn/jobs/'+i,
 company:'招聘企业'+i,title:'区域门店督导',location:'济南',match_score:82,
 curated_suitable:true,reference_jd_kind:'AI_GENERATED_REFERENCE',
 reference_jd:'可能负责区域门店督导、销售数据分析和人员培训。',
 reference_jd_basis:'根据公开职位方向整理的参考要求，不是官方 JD。',
 report_status:'COMPLETE',recommendation_reason:'与简历中的门店管理经验相关。',
 research_detail:{
  score_explanation:'简历中有门店督导管理经验，可迁移到当前岗位。',
  comparisons:[{requirement:'区域门店管理',resume_evidence:'区域销售督导',
   analysis:'过去的项目经验支持该职责',status:'partial'}],
  strengths:'运营经验',risks:'岗位要求需二次核验',
  career_development:'可向区域经理发展',
  optimization_advice:'用真实工作成果量化过往经历',
  competition:'岗位开放状态以企业官网为准',extra_sections:[]
 },
 v4_source:true
});
const save=(db,i,options={})=>archiveAcceptedV4Report(db,{
 phone,taskKey,generation:0,resumeId:null,roleHint:'门店督导',job:candidate(i),...options
});
test('21/20 employer-first contract atomically rejects report 22 and keeps all 21 original dossiers',async()=>{
 const {sql,db}=fixture();
 const output=await Promise.all(Array.from({length:22},(_,i)=>save(db,i,{deliveryLimit:21})));
 assert.equal(output.filter(x=>x.saved===true).length,21);
 assert.equal(output.filter(x=>x.limitReached===true).length,1);
 assert.equal(sql.prepare('SELECT COUNT(*) AS n FROM hhba_v4_saved_match_reports').get().n,21);
 assert.equal((await listSavedV4Reports(db,phone)).length,21);
 assert.equal((await save(db,0,{deliveryLimit:21})).saved,true,
  'same known report can be updated after delivery limit');
 assert.equal(sql.prepare('SELECT COUNT(*) AS n FROM hhba_v4_saved_match_reports').get().n,21);
 sql.close();
});
test('historical paid delivery contracts remain unmodified when no explicit 21 cap is supplied',async()=>{
 const {sql,db}=fixture();
 const rows=await Promise.all(Array.from({length:22},(_,i)=>
  save(db,i,{generation:1,deliveryLimit:null})));
 assert.equal(rows.filter(x=>x.saved).length,22);
 assert.equal(sql.prepare('SELECT COUNT(*) n FROM hhba_v4_saved_match_reports').get().n,22);
 sql.close();
});
test('the limit belongs to its authenticated run, not all account runs combined',async()=>{
 const {sql,db}=fixture();
 for(let i=0;i<21;i++)assert.equal((await save(db,i,{deliveryLimit:21})).saved,true);
 assert.equal((await save(db,99,{deliveryLimit:21})).limitReached,true);
 assert.equal((await save(db,99,{generation:3,deliveryLimit:21})).saved,true);
 assert.equal(sql.prepare('SELECT COUNT(*) n FROM hhba_v4_saved_match_reports').get().n,22);
 sql.close();
});
test('a missing or legacy completed checkpoint must never masquerade as a new 21-report task',()=>{
 const branded={search_mode:'source_pool',research_goal:EMPLOYER_COVERAGE_GOAL,final_target:20,
  phase:'reporting',round:3,rows:[]};
 assert.equal(v4ArchiveReportDeliveryLimit(branded),21);
 assert.equal(v4ArchiveReportDeliveryLimit(null),null);
 assert.equal(v4ArchiveReportDeliveryLimit(undefined),null);
 assert.equal(v4ArchiveReportDeliveryLimit({status:'COMPLETE',matches:[]}),null);
 assert.equal(v4ArchiveReportDeliveryLimit({...branded,research_goal:undefined}),null);
 assert.equal(v4ArchiveReportDeliveryLimit({...branded,final_target:30}),null);
 assert.equal(v4ArchiveReportDeliveryLimit({candidate_target:500,final_target:50}),null);
});
test('every route that archives completed reports applies the new cap only to employer-first tasks',()=>{
 const read=p=>readFileSync(new URL(p,import.meta.url),'utf8');
 for(const file of [
  '../functions/_lib/v4-job-executor.js',
  '../functions/_lib/v4-saved-report-backfill.js',
  '../functions/api/match-history/[[path]].js'
 ]){
  const code=read(file);
  assert.match(code,/deliveryLimit:v4ArchiveReportDeliveryLimit\(/);
 }
});
