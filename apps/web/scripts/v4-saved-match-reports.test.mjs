import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {archiveAcceptedV4Report,acceptedV4Report,listSavedV4Reports,
 getSavedV4Report,attachSavedV4Run,rememberSavedV4ReportView} from '../functions/_lib/v4-saved-match-reports.js';
const phone='16600000001',other='16600000002';
const resume='11111111-2222-4333-8444-555555555555';
const runKey='f'.repeat(64);
function report(i=1){
 const jd='可能负责汽车经销商门店管理、销售数据分析与服务流程优化。';
 return {official_url:'https://careers.employer'+i+'.cn/jobs/'+i,company:'招聘企业'+i,
  title:'区域门店督导',location:'济南',match_score:82,curated_suitable:true,
  reference_jd_kind:'AI_GENERATED_REFERENCE',reference_jd:jd,
  reference_jd_basis:'依据公开岗位方向推断，尚未核验企业实际岗位JD。',
  report_status:'COMPLETE',recommendation_reason:'有相关门店督导经历。',
  research_detail:{score_explanation:'简历显示相关门店督导经历。',
   comparisons:[{requirement:'门店销售数据分析',resume_evidence:'区域销售督导',
    analysis:'具有可迁移的渠道运营经验。',status:'partial'}],
   strengths:'数据运营经验',risks:'行业迁移需要时间',
   career_development:'可发展区域运营',optimization_advice:'量化门店管理成果',
   competition:'岗位要求依企业而异',extra_sections:[]},
  v4_source:true};
}
function db(){
 const rows=new Map(),lastViewed=new Map();const resumeOwners=new Map([[resume,phone]]);
 const keyed=(run,job)=>run+':'+job;
 return {rows,prepare(sql){return {bind(...args){
  return {
   async first(){
    if(sql.startsWith('SELECT job_hash FROM hhba_v4_saved_match_reports')){
      const owned=rows.get(keyed(args[1],args[2]));
      return owned?.phone===args[0]?{job_hash:owned.job_hash}:null;
     }
     if(sql.startsWith('SELECT id FROM hhba_candidate_resumes'))
     return resumeOwners.get(args[1])===args[0]?{id:args[1]}:null;
    if(sql.startsWith('SELECT COUNT(*) n,MAX(')){
     const selected=[...rows.values()].filter(x=>x.phone===args[1]&&x.run_id===args[2]);
     return {n:selected.length,other:selected.some(x=>x.resume_id&&x.resume_id!==args[0])?1:0};
    }
    if(sql.startsWith('SELECT job_json,resume_id,created_at,updated_at FROM')){
     return rows.get(keyed(args[1],args[2]))?.phone===args[0]?rows.get(keyed(args[1],args[2])):null;
    }
    return null;
   },
   async all(){
    if(sql.startsWith('SELECT run_id,job_hash FROM hhba_v4_saved_report_view_state')){
      return {results:[...lastViewed.values()].filter(v=>v.phone===args[0])};
     }
     if(sql.includes('FROM hhba_v4_saved_match_reports WHERE phone=? ORDER BY')){
     return {results:[...rows.values()].filter(x=>x.phone===args[0]).map(x=>({
      ...x,...(()=>{const j=JSON.parse(x.job_json);return {
       company:j.company,title:j.title,location:j.location,
       match_score:j.match_score,reference_jd_kind:j.reference_jd_kind}})()
     }))};
    }
    return {results:[]};
   },
   async run(){
    if(sql.startsWith('INSERT INTO hhba_v4_saved_report_view_state')){
      const [phone,run_id,job_hash]=args;
      lastViewed.set(phone+':'+run_id,{phone,run_id,job_hash});
      return {success:true};
     }
     if(sql.startsWith('INSERT INTO hhba_v4_saved_match_reports')){
     const [run_id,job_hash,phone,resume_id,role_hint,report_rank,job_json,created_at,updated_at]=args;
     const key=keyed(run_id,job_hash),old=rows.get(key);
     if(!old||old.phone===phone&&report_rank>=old.report_rank){
      rows.set(key,{run_id,job_hash,phone,resume_id:old?.resume_id||resume_id,
       role_hint:old?.role_hint||role_hint,report_rank,job_json,created_at:old?.created_at||created_at,updated_at});
     }
     return {success:true,meta:{changes:1}};
    }
    if(sql.startsWith('UPDATE hhba_v4_saved_match_reports SET resume_id=')){
     for(const x of rows.values())if(x.phone===args[1]&&x.run_id===args[2]&&!x.resume_id)x.resume_id=args[0];
     return {success:true};
    }
    return {success:true};
   }
  };
 }};},owner:resumeOwners,lastViewed};
}
test('an already validated report survives a new request and cannot be viewed by another account',async()=>{
 const d=db();const j=report();
 assert.equal(acceptedV4Report(j),true);
 const saved=await archiveAcceptedV4Report(d,{phone,taskKey:runKey,generation:0,resumeId:resume,
  roleHint:'门店督导',job:j});
 assert.equal(saved.saved,true);
 const summaries=await listSavedV4Reports(d,phone);
 assert.equal(summaries.length,1);
 assert.equal(summaries[0].resume_id,resume);
 assert.equal(summaries[0].match_score,82);
 const detail=await getSavedV4Report(d,phone,summaries[0].id);
 assert.equal(detail.job.reference_jd,j.reference_jd);
 assert.equal(detail.job.research_detail.comparisons.length,1);
 assert.equal(detail.job.research_detail.comparisons[0].resume_evidence,'区域销售督导');
 assert.equal(await getSavedV4Report(d,other,summaries[0].id),null);
 assert.deepEqual(await listSavedV4Reports(d,other),[]);
});
test('repeated complete report is idempotent and never overwrites a linked resume',async()=>{
 const d=db();
 await archiveAcceptedV4Report(d,{phone,taskKey:runKey,generation:0,resumeId:resume,job:report()});
 await archiveAcceptedV4Report(d,{phone,taskKey:runKey,generation:0,resumeId:null,job:report()});
 assert.equal(d.rows.size,1);
 assert.equal((await listSavedV4Reports(d,phone))[0].resume_id,resume);
});
test('unsuitable, unfinished, ungrounded, unsafe or duplicate sources are not persisted',async()=>{
 const d=db();
 for(const row of [
  {...report(),report_status:'RETRY_PENDING'},
  {...report(),curated_suitable:false},
  {...report(),research_detail:undefined},
  {...report(),official_url:'https://www.linkedin.com/jobs/view/12'},
  {...report(),reference_jd:''}
 ]){
  const r=await archiveAcceptedV4Report(d,{phone,taskKey:runKey,generation:0,job:row});
  assert.equal(r.saved,false);
 }
 assert.equal(d.rows.size,0);
});
test('unlinked report can be attached only to an owned original CV, never silently cross-linked',async()=>{
 const d=db();
 const saved=await archiveAcceptedV4Report(d,{phone,taskKey:runKey,generation:0,job:report()});
 assert.equal(saved.saved,true);
 assert.equal((await listSavedV4Reports(d,phone))[0].resume_id,null);
 await assert.rejects(attachSavedV4Run(d,phone,saved.run_id,
  'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee'),/RESUME_NOT_OWNED/);
 assert.equal(await attachSavedV4Run(d,phone,saved.run_id,resume),true);
 assert.equal((await listSavedV4Reports(d,phone))[0].resume_id,resume);
 await assert.rejects(attachSavedV4Run(d,other,saved.run_id,resume),/RESUME_NOT_OWNED|^$/);
});
test('report selection is owner-scoped and restored across page reloads',async()=>{
 const d=db();
 const first=await archiveAcceptedV4Report(d,{phone,taskKey:runKey,generation:0,job:report(1)});
 await archiveAcceptedV4Report(d,{phone,taskKey:runKey,generation:0,job:report(2)});
 const list=await listSavedV4Reports(d,phone);
 assert.equal(list.length,2);
 assert.ok(list.every(item=>item.last_viewed===false));
 const chosen=list.find(x=>x.id.endsWith(first.job_hash));
 assert.equal(await rememberSavedV4ReportView(d,phone,chosen.id),true);
 assert.equal((await listSavedV4Reports(d,phone)).filter(x=>x.last_viewed).length,1);
 assert.equal((await listSavedV4Reports(d,phone)).find(x=>x.last_viewed)?.id,chosen.id);
 assert.equal(await rememberSavedV4ReportView(d,other,chosen.id),false);
 assert.deepEqual(await listSavedV4Reports(d,other),[]);
});
test('the CV vault embeds saved report folder below word versions; archive sync reads server evidence only',()=>{
 const vault=readFileSync(new URL('../src/components/PrivateResumeVault.tsx',import.meta.url),'utf8');
 const ui=readFileSync(new URL('../src/components/PrivateResumeMatchReports.tsx',import.meta.url),'utf8');
 const api=readFileSync(new URL('../functions/api/match-history/[[path]].js',import.meta.url),'utf8');
 const worker=readFileSync(new URL('../functions/_lib/v4-job-executor.js',import.meta.url),'utf8');
 assert.match(vault,/<SavedMatchReportFolder resume=\{item\}/);
 assert.match(vault,/<UnlinkedSavedMatchReports/);
 assert.ok(vault.indexOf('<SavedMatchReportFolder')>vault.indexOf('hhba-private-word-versions'));
 assert.match(vault,/syncSavedV4Reports/);
 assert.match(ui,/getSavedV4Report\(summary\.id\)/);
 assert.match(api,/route==='\/saved-reports\/sync'/);
 assert.match(api,/getSessionTask\(env,session\)/);
 assert.match(api,/completedV4JobDeltas\(/);
 assert.match(api,/archiveAcceptedV4Report\(db/);
 assert.match(worker,/const result=await save\(env\.HHBA_PNVS_AUTH_DB/);
 assert.match(worker,/await persistCompletedReport\(env,/);
 assert.match(worker,/phone:session\.phone/);
 assert.doesNotMatch(api,/body\?.(?:jobs|matches|match_score|resume_text)/);
});

test('completed account-owned reference dossiers reopen the exact Word editor; no fresh search or invented JD',()=>{
 const archived=readFileSync(new URL('../src/components/PrivateResumeMatchReports.tsx',import.meta.url),'utf8');
 const history=readFileSync(new URL('../src/components/CandidateMatchHistory.tsx',import.meta.url),'utf8');
 const panels=readFileSync(new URL('../src/components/MatchResearchPanels.tsx',import.meta.url),'utf8');
 const dialog=readFileSync(new URL('../src/components/CandidateMatchNativeDialog.tsx',import.meta.url),'utf8');
 const pdf=readFileSync(new URL('../src/components/ArchivedPdfSourceReview.tsx',import.meta.url),'utf8');
 const eligibility=readFileSync(new URL('../src/services/archivedReportEligibility.mjs',import.meta.url),'utf8');
 const css=readFileSync(new URL('../src/styles/private-resumes.css',import.meta.url),'utf8');
 assert.match(archived,/data-hhba-archived-optimize="true"/);
 assert.match(archived,/completeArchivedJob\(archivedJob\(job,report.id\)\)/);
 assert.match(archived,/onClick=\{\(\)=>onOptimize\(report\)\}/);
 assert.match(archived,/canOptimize=\{\/\\.\(\?:pdf\|docx\)\$\/i\.test\(resume\.name\)\}/);
 assert.match(archived,/completeArchivedJob=\(job:MatchedJob\)=>!!reopenableArchivedReport\(job\)/);
 assert.match(archived,/sourceResume=\{\/\\.docx\$\/i\.test\(resume\.name\)\?resume:undefined\}/);
 assert.match(archived,/sourceText=\{\/\\.pdf\$\/i\.test\(resume\.name\)\?pdfSourceText:undefined\}/);
 assert.match(archived,/<ArchivedPdfSourceReview/);
 assert.match(pdf,/inspectResumeTextLocally\(candidate\)/);
 assert.match(pdf,/extracted\.needsOcr/);
 assert.match(pdf,/redactResumeTextLocally\(manualText\)/);
 assert.match(archived,/initialOptimizationJob=\{archivedJob\(editing.job,editing.id\)\}/);
 assert.match(archived,/accountScope=\{editing.id.slice\(0,64\)\}/);
 assert.match(archived,/reference_jd_basis/);
 assert.match(eligibility,/curated_suitable===false/);
 assert.match(history,/setRequestedOptimizationJobId\(job.id\)/);
 assert.match(history,/<ArchivedPdfSourceReview/);
 assert.match(history,/reopenableArchivedReport\(requested\)/);
 assert.match(history,/sourceText=\{\/\\.pdf\$\/i\.test\(original.name\)\?pdfSourceText:undefined\}/);
 assert.match(history,/setRequestedOptimizationJobId\(historyJobId\(selected.id,i\)\)/);
 assert.match(history,/initialOptimizationJob=\{selectedOptimizationJob\}/);
 assert.match(panels,/allowArchivedOptimization\?reopenableArchivedReport\(jdJob\):readableMatchReport\(jdJob\)/);
 assert.doesNotMatch(panels,/onOptimize&&isVerifiedMatchReport\(jdJob\)/);
 assert.match(dialog,/const \[optimizationJob,setOptimizationJob\]=useState<MatchedJob\|null>\(\(\)=>initialArchivedJob\)/);
 assert.match(dialog,/reopenableArchivedReport\(initialOptimizationJob\)/);
 assert.match(eligibility,/export function reopenableArchivedReport\(job\)/);
 assert.match(css,/hhba-saved-report-optimize/);
 assert.doesNotMatch(archived,/submitExtractedResumeText|beginSessionMatchTask/);
});
