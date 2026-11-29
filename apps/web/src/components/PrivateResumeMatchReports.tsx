import {useState} from 'react';
import {ChevronDown,FileText,FolderOpen,Link2,ShieldCheck} from 'lucide-react';
import {Link} from '../router';
import {getSavedV4Report,linkSavedV4Reports,
 type SavedV4ReportDetail,type SavedV4ReportSummary,type MatchHistorySummary} from '../services/matchHistory';
import type {PrivateResume} from '../services/privateResumes';

function ReadableReport({report}:{report:SavedV4ReportDetail}){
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
  <small>保存时间：{report.created_at.slice(0,16).replace('T',' ')} · 保存在当前账户，与浏览器是否开启无关。</small>
 </div>;
}
export function SavedMatchReportCard({summary}:{summary:SavedV4ReportSummary}){
 const [open,setOpen]=useState(false),[detail,setDetail]=useState<SavedV4ReportDetail|null>(null),
  [error,setError]=useState(''),[busy,setBusy]=useState(false);
 const toggle=async()=>{
  if(open){setOpen(false);return;}
  setOpen(true);
  if(detail||busy)return;
  setBusy(true);setError('');
  try{setDetail(await getSavedV4Report(summary.id));}
  catch(e){setError(e instanceof Error?e.message:'完整报告读取失败');}
  finally{setBusy(false);}
 };
 return <div className="hhba-saved-report-card">
  <button type="button" className="hhba-saved-report-toggle" onClick={()=>void toggle()}
   aria-expanded={open} aria-label={'查看 '+summary.company+' '+summary.title+' 岗位匹配报告'}>
   <FileText size={17}/><span><strong>{summary.company} · {summary.title}</strong>
    <small>{summary.location} · {summary.reference_only?'AI 参考 JD':'JD 研究报告'}</small></span>
   <b>{summary.match_score}/100</b><ChevronDown size={16} className={open?'is-open':''}/>
  </button>
  {open&&<div>{busy?<p className="hhba-saved-report-loading">正在读取已保存的完整报告…</p>:
    error?<p role="alert">{error} <button type="button" onClick={()=>{setOpen(false);setDetail(null);}}>重试</button></p>:
    detail?<ReadableReport report={detail}/>:null}</div>}
 </div>;
}
export function SavedMatchReportFolder({reports,histories,loading,error}:{
 resumeId:string;reports:SavedV4ReportSummary[];histories:MatchHistorySummary[];
 loading?:boolean;error?:string;
}){
 const runs=new Map<string,SavedV4ReportSummary[]>();
 for(const report of reports){const saved=runs.get(report.run_id)||[];saved.push(report);runs.set(report.run_id,saved);}
 return <details className="hhba-private-match-reports">
  <summary><FolderOpen size={16}/><strong>岗位匹配报告</strong>
   <span className="hhba-private-match-count">{reports.length} 份已保存</span><ChevronDown size={15}/></summary>
  <div className="hhba-private-match-reports-content">
   {loading&&<p role="status">正在检查云端已保存的报告…</p>}
   {error&&<p role="alert">岗位报告读取暂不可用：{error}</p>}
   {!reports.length&&!histories.length&&!loading&&!error&&<p>这份简历下尚无已保存的匹配报告，完成的报告会自动出现在这里。</p>}
   {[...runs.entries()].map(([runId,items])=><div key={runId} className="hhba-private-match-run">
    <div className="hhba-private-match-run-title"><strong>岗位匹配任务 · {items.length} / 20 份</strong>
     <small>{items[0].role_hint||'AI 智能匹配'} · 首次保存 {items[0].created_at.slice(0,10)}</small></div>
    {items.map(report=><SavedMatchReportCard key={report.id} summary={report}/>)}
   </div>)}
   {histories.length>0&&<div className="hhba-private-match-history">
    <strong>原有已完成匹配历史</strong>
    {histories.map(x=><div key={x.id}><span>{x.role_hint||'智能匹配'} · {x.job_count} 条推荐 · {x.created_at.slice(0,10)}</span>
     <Link to="/candidate/account/applications">查看历史</Link></div>)}
   </div>}
   <p className="hhba-private-match-footnote">报告属于你的账户；已保存的内容不会因关闭浏览器或重新登录丢失。不同匹配任务分别保留，原始简历不被覆盖。</p>
  </div>
 </details>;
}
export function UnlinkedSavedMatchReports({reports,resumes,onLinked}:{
 reports:SavedV4ReportSummary[];resumes:PrivateResume[];onLinked:()=>void;
}){
 const runs=new Map<string,SavedV4ReportSummary[]>();
 for(const r of reports){const group=runs.get(r.run_id)||[];group.push(r);runs.set(r.run_id,group);}
 const [selection,setSelection]=useState<Record<string,string>>({}),[busy,setBusy]=useState(false),[message,setMessage]=useState('');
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
   <strong>{items[0].role_hint||'AI 智能匹配'} · {items.length} / 20 份</strong>
   {resumes.length>0?<div className="hhba-private-attach-reports">
    <select value={selection[runId]||''} aria-label="选择此次匹配使用的原始简历"
     onChange={e=>setSelection(x=>({...x,[runId]:e.target.value}))}>
     <option value="">选择原始简历</option>
     {resumes.map(r=><option key={r.id} value={r.id}>{r.name}</option>)}
    </select>
    <button type="button" disabled={!selection[runId]||busy} onClick={()=>void attach(runId)}><Link2 size={14}/> 关联到简历</button>
   </div>:null}
   {items.map(x=><SavedMatchReportCard key={x.id} summary={x}/>)}
  </div>)}
  {message&&<p role="alert">{message}</p>}
 </section>;
}
