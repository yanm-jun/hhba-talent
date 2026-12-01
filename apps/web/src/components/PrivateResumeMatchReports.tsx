import {useEffect,useState} from 'react';
import {ChevronDown,FileText,FolderOpen,Link2,ShieldCheck,Sparkles,ArrowRight} from 'lucide-react';
import {Link} from '../router';
import {getSavedV4Report,linkSavedV4Reports,rememberSavedV4ReportView,
 type SavedV4ReportDetail,type SavedV4ReportSummary,type MatchHistorySummary} from '../services/matchHistory';
import type {PrivateResume} from '../services/privateResumes';
import type {HistoryMatchedJob} from '../services/matchHistory';
import type {MatchedJob,MatchProfile} from '../services/resumeMatch';
import {CandidateMatchNativeDialog} from './CandidateMatchNativeDialog';
import {ArchivedPdfSourceReview} from './ArchivedPdfSourceReview';
import {reopenableArchivedReport} from '../services/archivedReportEligibility.mjs';

// The archive is account-owned and server-generated. It contains the original
// posting identity and may have only an explicitly AI-generated reference JD.
const archiveProfile:MatchProfile={
 education:null,education_evidence:null,experience_years:null,experience_evidence:null,
 skills:[],target_roles:[],warnings:[]
};
function archivedJob(job:HistoryMatchedJob,id:string):MatchedJob{
 return {...job,id,company:job.company,title:job.title,title_zh:job.title,
  location:job.location,official_url:job.official_url,source:'MATCH_HISTORY',
  platform:job.recruitment_source_kind||'UNVERIFIED',remote:false,
  recruitment_source_kind:job.recruitment_source_kind==='EMPLOYER_ATS'?'EMPLOYER_ATS':
   job.recruitment_source_kind==='EMPLOYER_DOMAIN_CANDIDATE'?'EMPLOYER_DOMAIN_CANDIDATE':'UNVERIFIED',
  jd_proof_method:job.jd_proof_method||undefined,
  reference_score:job.match_score??0,matched:job.matched||[],
  not_evidenced:job.not_evidenced||[],needs_verification:[],
  requirements_basis:job.requirements_basis||job.score_basis||''};
}
const completeArchivedJob=(job:MatchedJob)=>!!reopenableArchivedReport(job);
const sortSavedReports=(items:SavedV4ReportSummary[])=>
 [...items].sort((a,b)=>(Number(b.match_score)||0)-(Number(a.match_score)||0)||a.id.localeCompare(b.id));
const savedRunLabel=(n:number)=>n===21?'21 / 20 份 · 超额加赠 1 份':
 n>21?n+' 份已保存':n+' / 20 份';

function ReadableReport({report,onOptimize,canOptimize,resumeFormat}:{report:SavedV4ReportDetail;
 onOptimize?:(report:SavedV4ReportDetail)=>void;canOptimize?:boolean;resumeFormat?:'pdf'|'docx'}){
 const job=report.job,detail=job.research_detail,reference=job.reference_jd_kind==='AI_GENERATED_REFERENCE';
 return <div className="hhba-saved-report-detail">
  <p className="hhba-saved-report-notice"><ShieldCheck size={15}/>
   {reference?'AI 参考 JD，尚未核实企业实际任职要求与在招状态。':'独立研究的岗位匹配报告。匹配分不是录用概率。'}</p>
  {job.score_basis&&<p><strong>评分依据：</strong>{job.score_basis}</p>}
  {job.recommendation_reason&&<section><h5>岗位匹配理由</h5><p>{job.recommendation_reason}</p></section>}
  {job.official_jd&&job.jd_source_status==='VERIFIED_JD'&&<section><h5>独立核验的企业官方 JD</h5><p className="hhba-saved-report-pre">{job.official_jd}</p></section>}
  {job.reference_jd&&<section><h5>参考岗位详情（非企业官方 JD）</h5>
   <p className="hhba-saved-report-pre">{job.reference_jd}</p>
   {job.reference_jd_basis&&<small>参考依据：{job.reference_jd_basis}</small>}</section>}
  {job.jd_research?.facts?.length?<section><h5>公开招聘研究证据</h5>
   {job.jd_research.facts.map((fact,i)=><p key={i}>“{fact.quote}” · {fact.url.startsWith('https://')?<a href={fact.url} target="_blank" rel="noopener noreferrer">来源</a>:null}</p>)}</section>:null}
  {job.resume_quote&&<p><strong>简历原文证据：</strong>{job.resume_quote}</p>}
  {detail?.score_explanation&&<section><h5>综合评分解释</h5><p>{detail.score_explanation}</p></section>}
  {detail?.comparisons?.length?<section><h5>经历与岗位逐项对照</h5>
   {detail.comparisons.map((compare,i)=><div key={i} className="hhba-saved-report-compare">
    <strong>{compare.requirement}</strong>
    <small>{compare.status==='supported'?'已有证据':compare.status==='partial'?'部分适配':'尚无对应证据'}</small>
    {compare.resume_evidence&&<p>简历原文：{compare.resume_evidence}</p>}
    <p>{compare.analysis}</p>
   </div>)}</section>:null}
  {[
   ['经历优势',detail?.strengths],['潜在不足与风险',detail?.risks],
   ['职业发展分析',detail?.career_development],['简历优化建议',detail?.optimization_advice],
   ['岗位竞争情况',detail?.competition]
  ].filter((row):row is [string,string]=>typeof row[1]==='string'&&!!row[1]).map(([title,value])=>
   <section key={title}><h5>{title}</h5><p>{value}</p></section>)}
  {(detail?.extra_sections||[]).map((row,i)=><section key={i}><h5>{row.title}</h5><p>{row.content}</p></section>)}
  {job.official_url?.startsWith('https://')&&<p><a href={job.official_url} target="_blank" rel="noopener noreferrer">
   查看岗位来源（投递前需确认在招与官方归属）</a></p>}
  {onOptimize&&completeArchivedJob(archivedJob(job,report.id))&&
   <div className="hhba-saved-report-optimize" data-hhba-archived-optimize="true">
    <strong><Sparkles size={15} aria-hidden="true"/> 针对这份报告优化简历</strong>
    <p>{reference?'以 AI 参考 JD 为优化依据，不会将推测的资格要求当作企业官方信息。':
     resumeFormat==='pdf'?'使用原 PDF 中的真实文字生成新的可编辑 Word，版式会重新排版。':'使用这份报告对应的岗位要求，在原 Word 上生成独立的优化版本。'}</p>
    {canOptimize?<button type="button" onClick={()=>onOptimize(report)}>
     <Sparkles size={15} aria-hidden="true"/> 优化简历 <ArrowRight size={15} aria-hidden="true"/></button>:
     <p>需要先关联匹配时使用的原 PDF 或 DOCX，再继续优化。<Link to="/candidate/account/resume">前往我的简历</Link></p>}
   </div>}
  <small>保存时间：{report.created_at.slice(0,16).replace('T',' ')} · 保存在当前账户，与浏览器是否开启无关。</small>
 </div>;
}
export function SavedMatchReportCard({summary,onOptimize,canOptimize,resumeFormat,selected,onSelected}:{
 summary:SavedV4ReportSummary;onOptimize?:(report:SavedV4ReportDetail)=>void;
 canOptimize?:boolean;resumeFormat?:'pdf'|'docx';
 selected?:boolean;onSelected?:(open:boolean)=>void;
}){
 const [localOpen,setLocalOpen]=useState(false),[detail,setDetail]=useState<SavedV4ReportDetail|null>(null),
  [error,setError]=useState(''),[busy,setBusy]=useState(false);
 const open=selected===undefined?localOpen:selected;
 const load=async()=>{
  if(busy||detail)return;
  setBusy(true);setError('');
  try{setDetail(await getSavedV4Report(summary.id));}
  catch(e){setError(e instanceof Error?e.message:'完整报告读取失败');}
  finally{setBusy(false);}
 };
 const toggle=async()=>{
  if(open){
   if(onSelected)onSelected(false);else setLocalOpen(false);
   return;
  }
  if(onSelected)onSelected(true);else setLocalOpen(true);
  // The last-viewed pointer is updated only after an explicit user action.
  // Automatic history restoration must never overwrite the saved selection.
  void rememberSavedV4ReportView(summary.id).catch(()=>{});
  if(selected===undefined)await load();
 };
 useEffect(()=>{
  if(selected!==undefined||summary.last_viewed!==true)return;
  setLocalOpen(true);
 },[selected,summary.id,summary.last_viewed]);
 useEffect(()=>{
  if(!open||detail||error||busy)return;
  void load();
 },[open,summary.id]);
 return <div className="hhba-saved-report-card">
  <button type="button" className="hhba-saved-report-toggle" onClick={()=>void toggle()}
   aria-expanded={open} aria-label={'查看 '+summary.company+' '+summary.title+' 岗位匹配报告'}>
   <FileText size={17}/><span><strong>{summary.company} · {summary.title}</strong>
    <small>{summary.location} · {summary.reference_only?'AI 参考 JD':'JD 研究报告'}</small></span>
   <b>{summary.match_score}/100</b><ChevronDown size={16} className={open?'is-open':''}/>
  </button>
  {open&&<div>{busy?<p className="hhba-saved-report-loading">正在读取已保存的完整报告…</p>:
    error?<p role="alert">{error} <button type="button" onClick={()=>void load()}>重新读取</button></p>:
    detail?<ReadableReport report={detail} onOptimize={onOptimize} canOptimize={canOptimize} resumeFormat={resumeFormat}/>:null}</div>}
 </div>;
}
export function SavedMatchReportFolder({resume,reports,histories,loading,error}:{
 resume:PrivateResume;reports:SavedV4ReportSummary[];histories:MatchHistorySummary[];
 loading?:boolean;error?:string;
}){
 const [editing,setEditing]=useState<SavedV4ReportDetail|null>(null);
 const [pdfPending,setPdfPending]=useState<SavedV4ReportDetail|null>(null);
 const [pdfSourceText,setPdfSourceText]=useState('');
 const [selectedByRun,setSelectedByRun]=useState<Record<string,string>>({});
 function optimizeArchived(report:SavedV4ReportDetail){
  if(/\.docx$/i.test(resume.name)){setEditing(report);return;}
  if(!/\.pdf$/i.test(resume.name))return;
  setPdfSourceText('');setPdfPending(report);
 }
 const runs=new Map<string,SavedV4ReportSummary[]>();
 for(const report of reports){const saved=runs.get(report.run_id)||[];saved.push(report);runs.set(report.run_id,saved);}
 for(const [runId,items] of runs)runs.set(runId,sortSavedReports(items));
 return <details className="hhba-private-match-reports">
  <summary><FolderOpen size={16}/><strong>岗位匹配报告</strong>
   <span className="hhba-private-match-count">{reports.length} 份已保存</span><ChevronDown size={15}/></summary>
  <div className="hhba-private-match-reports-content">
   {loading&&<p role="status">正在检查云端已保存的报告…</p>}
   {error&&<p role="alert">岗位报告读取暂不可用：{error}</p>}
   {!reports.length&&!histories.length&&!loading&&!error&&<p>这份简历下尚无已保存的匹配报告，完成的报告会自动出现在这里。</p>}
   {[...runs.entries()].map(([runId,items])=><div key={runId} className="hhba-private-match-run">
    <div className="hhba-private-match-run-title"><strong>岗位匹配任务 · {savedRunLabel(items.length)}</strong>
     <small>{items[0].role_hint||'AI 智能匹配'} · 首次保存 {items[0].created_at.slice(0,10)}</small></div>
    {items.map(report=><SavedMatchReportCard key={report.id} summary={report}
     selected={(selectedByRun[runId]??items.find(x=>x.last_viewed)?.id??'')===report.id}
     onSelected={opened=>setSelectedByRun(prev=>({...prev,[runId]:opened?report.id:''}))}
     canOptimize={/\.(?:pdf|docx)$/i.test(resume.name)} resumeFormat={/\.pdf$/i.test(resume.name)?'pdf':'docx'} onOptimize={report=>void optimizeArchived(report)}/>)}
   </div>)}
   {histories.length>0&&<div className="hhba-private-match-history">
    <strong>原有已完成匹配历史</strong>
    {histories.map(x=><div key={x.id}><span>{x.role_hint||'智能匹配'} · {x.job_count} 条推荐 · {x.created_at.slice(0,10)}</span>
     <Link to="/candidate/account/applications">查看历史</Link></div>)}
   </div>}
   <p className="hhba-private-match-footnote">报告属于你的账户；已保存的内容不会因关闭浏览器或重新登录丢失。不同匹配任务分别保留，原始简历不被覆盖。</p>
  </div>
  {pdfPending&&!editing&&<ArchivedPdfSourceReview resume={resume} jobKey={pdfPending.id}
    onReady={text=>{setPdfSourceText(text);setEditing(pdfPending);setPdfPending(null);}}
    onCancel={()=>setPdfPending(null)}/>}
   {editing&&
   <CandidateMatchNativeDialog key={editing.id}
    result={{matches:[archivedJob(editing.job,editing.id)],profile:archiveProfile}}
    initialOptimizationJob={archivedJob(editing.job,editing.id)}
    sourceResume={/\.docx$/i.test(resume.name)?resume:undefined}
     sourceText={/\.pdf$/i.test(resume.name)?pdfSourceText:undefined}
     accountScope={editing.id.slice(0,64)}
    onClose={()=>setEditing(null)}/>}
 </details>;
}
export function UnlinkedSavedMatchReports({reports,resumes,onLinked}:{
 reports:SavedV4ReportSummary[];resumes:PrivateResume[];onLinked:()=>void;
}){
 const runs=new Map<string,SavedV4ReportSummary[]>();
 for(const r of reports){const group=runs.get(r.run_id)||[];group.push(r);runs.set(r.run_id,group);}
 for(const [runId,items] of runs)runs.set(runId,sortSavedReports(items));
 const [selection,setSelection]=useState<Record<string,string>>({}),[busy,setBusy]=useState(false),[message,setMessage]=useState('');
 const [selectedByRun,setSelectedByRun]=useState<Record<string,string>>({});
 if(!runs.size)return null;
 const attach=async(runId:string)=>{
  const resumeId=selection[runId];
  if(!resumeId||!resumes.some(x=>x.id===resumeId))return;
  setBusy(true);setMessage('');
  try{await linkSavedV4Reports(runId,resumeId);onLinked();}
  catch(e){setMessage(e instanceof Error?e.message:'关联失败');}
  finally{setBusy(false);}
 };
 return <section className="hhba-private-unlinked-matches" aria-label="尚未关联原始简历的匹配报告">
  <h3>尚未关联简历的匹配报告</h3>
  <p>这些报告也已保存在你的账户，不会丢失。请选择当时使用的原始简历再归档；系统不会擅自猜测是哪一份。</p>
  {[...runs.entries()].map(([runId,items])=><div key={runId} className="hhba-private-match-run">
   <strong>{items[0].role_hint||'AI 智能匹配'} · {savedRunLabel(items.length)}</strong>
   {resumes.length>0?<div className="hhba-private-attach-reports">
    <select value={selection[runId]||''} aria-label="选择此次匹配使用的原始简历"
     onChange={e=>setSelection(x=>({...x,[runId]:e.target.value}))}>
     <option value="">选择原始简历</option>
     {resumes.map(r=><option key={r.id} value={r.id}>{r.name}</option>)}
    </select>
    <button type="button" disabled={!selection[runId]||busy} onClick={()=>void attach(runId)}><Link2 size={14}/> 关联到简历</button>
   </div>:null}
   {items.map(x=><SavedMatchReportCard key={x.id} summary={x}
    selected={(selectedByRun[runId]??items.find(item=>item.last_viewed)?.id??'')===x.id}
    onSelected={opened=>setSelectedByRun(prev=>({...prev,[runId]:opened?x.id:''}))}/>)}
  </div>)}
  {message&&<p role="alert">{message}</p>}
 </section>;
}
