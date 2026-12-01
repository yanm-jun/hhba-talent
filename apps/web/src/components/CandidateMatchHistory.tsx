import {RecruitmentSourceLinks,recruitmentText} from './RecruitmentSourceLinks';
import {MatchResearchPanels} from './MatchResearchPanels';
import {useEffect,useRef,useState,type KeyboardEvent} from 'react';
import {createPortal} from 'react-dom';
import {ArrowRight,BriefcaseBusiness,Clock3,FileText,History,LoaderCircle,Search,Sparkles,Trash2,X} from 'lucide-react';
import {Link} from '../router';
import {CandidateMatchNativeDialog} from './CandidateMatchNativeDialog';
import {ArchivedPdfSourceReview} from './ArchivedPdfSourceReview';
import {getMatchHistory,listMatchHistory,removeMatchHistory,linkMatchHistoryResume,rememberMatchHistoryView,
 type HistoryMatchedJob,type MatchHistoryDetail,type MatchHistorySummary} from '../services/matchHistory';
import {listPrivateResumes,type PrivateResume} from '../services/privateResumes';
import {listAllV5Archives,type V5ArchiveSummary} from '../services/v5Archives';
import {listAllV5TemporaryHistory,type V5TemporaryTask} from '../services/v5TaskHistory';
import type {MatchedJob,MatchProfile} from '../services/resumeMatch';
import {reopenableArchivedReport} from '../services/archivedReportEligibility.mjs';
import '../styles/match-history.css';

const dateLabel=(raw:string)=>{
 const timestamp=Date.parse(raw);
 return Number.isFinite(timestamp)?new Date(timestamp).toLocaleString('zh-CN',{
  year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit'
 }):'时间待确认';
};
const safeJobUrl=(raw:string)=>{
 try{const u=new URL(raw);return u.protocol==='https:'&&!u.username&&!u.password&&!u.port&&!u.hash?u.href:null}
 catch{return null}
};
// Historical snapshots contain recommendation reasoning, NOT the original
// resume profile or a currently verified JD. Never synthesize qualifications.
const historyProfile:MatchProfile={
 education:null,education_evidence:null,experience_years:null,experience_evidence:null,
 skills:[],target_roles:[],warnings:[]
};
const historyJobId=(historyId:string,index:number)=>'history-'+historyId+'-'+index;
function toOptimizerJob(job:HistoryMatchedJob,historyId:string,index:number):MatchedJob{
 return {
  id:historyJobId(historyId,index),company:job.company,title:job.title,title_zh:job.title,
  location:job.location,official_url:job.official_url,
  platform:job.recruitment_source_kind||'UNVERIFIED',source:'MATCH_HISTORY',remote:false,source_type:job.source_type,score_evidence_status:job.score_evidence_status,research_detail:job.research_detail,jd_research:job.jd_research,checked_at:job.checked_at,evidence_score_status:job.evidence_score_status,
  reference_score:job.match_score??0,match_score:job.match_score,
  reference_jd:job.reference_jd,reference_jd_basis:job.reference_jd_basis,reference_jd_kind:job.reference_jd_kind,reference_vacancy_verified:job.reference_vacancy_verified,curated_suitable:job.curated_suitable,report_status:job.report_status,
  matched:job.matched||[],not_evidenced:job.not_evidenced||[],needs_verification:[],salary:job.salary,
  // These are the *saved* reasons, not a freshly fetched job description.
  requirements_basis:job.requirements_basis||(job.evidence_status==='PARTIAL_SOURCE'&&job.evidence_excerpt?job.evidence_excerpt:''),
  evidence_status:job.evidence_status,evidence_excerpt:job.evidence_excerpt,evidence_sources:job.evidence_sources,
  score_basis:job.score_basis,recommendation_reason:job.recommendation_reason,
  recruitment_source_note:job.recruitment_source_note,
  recruitment_source_kind:job.recruitment_source_kind==='EMPLOYER_ATS'?'EMPLOYER_ATS':
   job.recruitment_source_kind==='EMPLOYER_DOMAIN_CANDIDATE'?'EMPLOYER_DOMAIN_CANDIDATE':'UNVERIFIED',
  availability_status:job.availability_status,
  jd_version_id:job.jd_version_id,
  jd_sha256:job.jd_sha256,jd_checked_at:job.jd_checked_at,
  jd_source_status:job.jd_source_status,
  jd_score_status:job.jd_score_status,
  jd_proof_method:job.jd_proof_method||undefined
 };
}
async function listPrivateV5Archives():Promise<V5ArchiveSummary[]>{
 return listAllV5Archives();
}
type HistoryView='details'|'optimize';

export function CandidateMatchHistory({active=true}:{active?:boolean}){
 const [items,setItems]=useState<MatchHistorySummary[]>([]);
  const [v5Archives,setV5Archives]=useState<V5ArchiveSummary[]>([]);
  const [v5Temporary,setV5Temporary]=useState<V5TemporaryTask[]>([]);
  const [v5TemporaryUnavailable,setV5TemporaryUnavailable]=useState(false);
  const [v5Unavailable,setV5Unavailable]=useState(false);
 const [selected,setSelected]=useState<MatchHistoryDetail|null>(null);
 const [view,setView]=useState<HistoryView>('details');
 const [openingView,setOpeningView]=useState<HistoryView|null>(null);
 const modalRef=useRef<HTMLDivElement|null>(null);
 const openerRef=useRef<HTMLElement|null>(null);
 const openVersion=useRef(0);
 const modalOpen=active&&Boolean(selected||openingView);
 const [original,setOriginal]=useState<PrivateResume|null>(null);
 const [wordFiles,setWordFiles]=useState<PrivateResume[]>([]);
 const [chosenWordId,setChosenWordId]=useState('');
 const [wordNotice,setWordNotice]=useState('');
 const [editingJobId,setEditingJobId]=useState<string|null>(null);
 const [requestedOptimizationJobId,setRequestedOptimizationJobId]=useState<string|null>(null);
 const [pendingPdfJobId,setPendingPdfJobId]=useState<string|null>(null);
 const [pdfSourceText,setPdfSourceText]=useState('');
 const [selectedJobUrl,setSelectedJobUrl]=useState<string|null>(null);
 const [loading,setLoading]=useState(true),[busy,setBusy]=useState(false);
 const [error,setError]=useState(''),[notice,setNotice]=useState('');
 // The history list remains in place while only the dialog scrolls.
 useEffect(()=>{
  if(!modalOpen)return;
  const overflow=document.body.style.overflow;
  document.body.style.overflow='hidden';
  const frame=requestAnimationFrame(()=>modalRef.current?.focus());
  return()=>{
   cancelAnimationFrame(frame);
   document.body.style.overflow=overflow;
   if(openerRef.current?.isConnected)openerRef.current.focus({preventScroll:true});
  };
 },[modalOpen]);
 function closeModal(){
  openVersion.current++;
  setOpeningView(null);setSelected(null);
  setEditingJobId(null);setRequestedOptimizationJobId(null);setPendingPdfJobId(null);setPdfSourceText('');setOriginal(null);setWordNotice('');setBusy(false);
 }
 function handleModalKey(event:KeyboardEvent<HTMLDivElement>){
  // The existing Word editor is a separately stacked top-level dialog.
  if(editingJobId)return;
  if(event.key==='Escape'){
   event.preventDefault();event.stopPropagation();closeModal();return;
  }
  if(event.key!=='Tab'||!modalRef.current)return;
  const controls=[...modalRef.current.querySelectorAll<HTMLElement>(
   'button:not([disabled]),a[href],input:not([disabled]),textarea:not([disabled]),select:not([disabled])'
  )].filter(node=>node.getClientRects().length>0);
  if(!controls.length)return;
  const first=controls[0],last=controls[controls.length-1];
  if(event.shiftKey&&(document.activeElement===first||document.activeElement===modalRef.current)){
   event.preventDefault();last.focus();
  }else if(!event.shiftKey&&document.activeElement===last){
   event.preventDefault();first.focus();
  }
 }
 useEffect(()=>{
  if(!active){closeModal();return;}
  let mounted=true;setLoading(true);setError('');
  void Promise.allSettled([listMatchHistory(),listPrivateV5Archives(),listAllV5TemporaryHistory()]).then(([v4,v5,temp])=>{
   if(!mounted)return;
   if(v4.status==='fulfilled')setItems(v4.value);
   else setError(v4.reason instanceof Error?v4.reason.message:'历史记录读取失败');
   if(v5.status==='fulfilled'){setV5Archives(v5.value);setV5Unavailable(false);}
   else{setV5Archives([]);setV5Unavailable(true);}
   if(temp.status==='fulfilled'){setV5Temporary(temp.value);setV5TemporaryUnavailable(false);}
   else{setV5Temporary([]);setV5TemporaryUnavailable(true);}
  }).finally(()=>{if(mounted)setLoading(false)});
  return()=>{mounted=false};
 },[active]);
 async function open(id:string,nextView:HistoryView='details'){
  if(busy)return;
  if(!modalOpen&&document.activeElement instanceof HTMLElement)openerRef.current=document.activeElement;
  const request=++openVersion.current;
  if(selected?.id!==id)setSelectedJobUrl(null);
  if(!selected)setOpeningView(nextView);
  setBusy(true);setError('');setNotice('');setWordNotice('');setEditingJobId(null);
  setOriginal(null);setChosenWordId('');setWordFiles([]);setPendingPdfJobId(null);setPdfSourceText('');
  try{
   // Switching modes reuses the saved historical snapshot; no new job search.
   const detail=selected?.id===id?selected:await getMatchHistory(id);
   if(request!==openVersion.current)return;
   const allJobs=[...detail.matches,...(detail.research_leads||[])];
   if(selected?.id!==id||!selectedJobUrl){
    const viewed=detail.last_viewed_index;
    if(Number.isSafeInteger(viewed)&&viewed!==null&&viewed!==undefined&&
       viewed>=0&&viewed<allJobs.length)setSelectedJobUrl(allJobs[viewed].official_url);
   }
   setSelected(detail);setView(nextView);setOpeningView(null);
   if(nextView==='optimize'){
    try{
     const originals=(await listPrivateResumes()).filter(item=>/\.(?:docx|pdf)$/i.test(item.name));
     if(request!==openVersion.current)return;
     setWordFiles(originals);
     const linked=originals.find(item=>item.id===detail.resume_id)||null;
     setOriginal(linked);
     if(!linked)setWordNotice(detail.resume_id?
      '这份历史记录关联的原始简历已不存在。请重新上传并手动关联本次匹配使用的 DOCX 或 PDF。':
      '本次历史没有保存原始简历。请从已保存的 DOCX/PDF 中选择当时的原件；如果没有，请先上传。');
    }catch(e){
     if(request===openVersion.current)
      setWordNotice(e instanceof Error?e.message:'私有简历暂时无法读取，请稍后再试。');
    }
   }
  }catch(e){
   if(request===openVersion.current){
    setSelected(null);setError(e instanceof Error?e.message:'历史记录读取失败');
   }
  }finally{
   if(request===openVersion.current){setOpeningView(null);setBusy(false)}
  }
 }
 async function attachOriginal(){
  if(!selected||busy||!chosenWordId)return;
  const chosen=wordFiles.find(file=>file.id===chosenWordId);
  if(!chosen)return;
  if(!window.confirm('请确认这是当时用于匹配的原始简历。关联后仅用于对应的历史岗位优化，不会重新计算历史匹配分；PDF 将生成新排版的 Word。'))return;
  setBusy(true);setError('');setWordNotice('');
  try{
   await linkMatchHistoryResume(selected.id,chosen.id);
   const checked=await getMatchHistory(selected.id);
   if(checked.resume_id!==chosen.id)throw Error('原文件关联未通过账户校验，请重试。');
   setSelected(checked);setOriginal(chosen);
   setItems(rows=>rows.map(item=>item.id===checked.id?{...item,resume_id:chosen.id,resume_label:chosen.name}:item));
   setWordNotice('原始简历已关联。请选择下方一个岗位继续优化；不会重新搜索或修改历史分数。');
  }catch(e){setWordNotice(e instanceof Error?e.message:'关联原 Word 失败，请重试。')}
  finally{setBusy(false)}
 }
 async function erase(id:string){
  if(busy||!window.confirm('确定删除这次 AI 匹配历史及全部推荐岗位记录吗？不会删除你的原始简历。'))return;
  setBusy(true);setError('');setNotice('');
  try{
   await removeMatchHistory(id);
   setItems(rows=>rows.filter(item=>item.id!==id));
   setSelected(null);setOriginal(null);setEditingJobId(null);
   setNotice('匹配历史已删除；已保存的原始简历未受影响。');
   window.dispatchEvent(new Event('hhba:match-history-changed'));
  }catch(e){setError(e instanceof Error?e.message:'删除失败')}
  finally{setBusy(false)}
 }
 const historyJobs=selected?.matches.map((job,index)=>toOptimizerJob(job,selected.id,index))||[];
 const historyLeads=selected?.research_leads?.map((job,index)=>toOptimizerJob(job,selected.id,selected.matches.length+index))||[];
 const selectedOptimizationJob=[...historyJobs,...historyLeads].find(job=>job.id===editingJobId);
 useEffect(()=>{
  if(view!=='optimize'||!selected||!original||busy||!requestedOptimizationJobId)return;
  const requested=[...historyJobs,...historyLeads].find(job=>job.id===requestedOptimizationJobId);
  if(!requested)return;
  if(!reopenableArchivedReport(requested)){
   setRequestedOptimizationJobId(null);return;
  }
  if(/\.pdf$/i.test(original.name)){
   setPdfSourceText('');setPendingPdfJobId(requested.id);
  }else setEditingJobId(requested.id);
  setRequestedOptimizationJobId(null);
 },[view,selected?.id,original?.id,original?.name,busy,requestedOptimizationJobId]);
 return <section className="hhba-account-panel hhba-match-history" aria-label="AI 匹配历史">
  <div className="hhba-account-section-heading">
   <div><h2><History size={21}/> AI 匹配历史</h2>
    <p>记录每次 AI 推荐的企业、岗位、适配分和理由；这里不是已投递申请。</p>
   </div>
   <Link to="/candidate/account/match">使用简历找新岗位 <ArrowRight size={15}/></Link>
  </div>
  {error&&<p className="hhba-personal-error" role="alert">{error}</p>}
  {notice&&<p className="hhba-account-notice" role="status">{notice}</p>}
  {loading?<p role="status"><LoaderCircle size={16} className="spin"/> 正在读取你的专属匹配历史…</p>:
   items.length===0&&v5Archives.length===0&&v5Temporary.length===0?<div className="hhba-account-empty">
    <Search size={29}/><strong>还没有 AI 匹配历史</strong>
    <p>上传简历并完成一次 AI 推荐后，真实的岗位结果会自动保存到你的账户。历史记录不会被算作投递。</p>
    <Link to="/candidate/account/match">上传简历开始匹配</Link>
   </div>:<>
    {items.length>0?<p className="hhba-match-history-explain">你可以随时查看上一次为什么推荐这些岗位，或使用同一份已保存的简历再次查找。只有重新完成匹配，才会产生新岗位对比；目前不会在后台自动搜索或发送通知。</p>:null}
    {v5Temporary.length>0?<section aria-label="V5 临时研究任务">
     <h3>最近研究与暂存报告</h3>
     <p>正在运行、已完成和已停止的 V5 任务统一在这里。临时成果在期限内可恢复，超过期限后不能保证继续读取；长期保存需另外授权。</p>
     <div className="hhba-match-history-list">
      {v5Temporary.filter(row=>!v5Archives.some(x=>x.task_id===row.task_id)).map(row=><article key={row.task_id}>
       <div className="hhba-match-history-icon"><History size={20}/></div>
       <div className="hhba-match-history-copy">
        <strong>V5 · {row.state==='RUNNING'?'正在研究':row.state==='COMPLETE'?'已完成研究':'已停止研究'}</strong>
        <small><Clock3 size={13}/>{new Date(row.updated_at_ms).toLocaleString('zh-CN')}</small>
        <span>临时加密保存至 {new Date(row.expires_at_ms).toLocaleString('zh-CN')}；若存在完整报告，可返回查看及优化原 Word</span>
       </div>
       <div className="hhba-match-history-row-actions">
        <Link to={'/candidate/account/match?task='+encodeURIComponent(row.task_id)}>继续查看研究 <ArrowRight size={15}/></Link>
       </div>
      </article>)}
     </div>
    </section>:null}
    {v5TemporaryUnavailable?<p role="status">V5 临时研究记录暂时不可读；长期归档和旧版历史仍可查看。</p>:null}
    {v5Archives.length>0?<section aria-label="V5 长期加密报告">
     <h3>已长期保存的岗位报告</h3>
     <p>已授权加密归档，可返回 V5 报告及原 Word 优化；打开报告不会重新调用 AI。</p>
     <div className="hhba-match-history-list">
      {v5Archives.map(row=><article key={row.task_id}>
       <div className="hhba-match-history-icon"><FileText size={20}/></div>
       <div className="hhba-match-history-copy">
        <strong>V5 · 长期岗位研究报告</strong>
        <small><Clock3 size={13}/>{new Date(row.archived_at_ms).toLocaleString('zh-CN')}</small>
        <span>已保存 {row.report_count} 份报告 · AI 参考 JD 不代表企业已核实岗位要求</span>
       </div>
       <div className="hhba-match-history-row-actions">
        <Link to={'/candidate/account/match?archive='+encodeURIComponent(row.task_id)}>打开报告与 Word 优化 <ArrowRight size={15}/></Link>
       </div>
      </article>)}
     </div>
    </section>:null}
    {v5Unavailable?<p role="status">V5 长期归档暂不可读，V4 历史仍可查看。</p>:null}
    {modalOpen&&createPortal(
     <div className="hhba-match-history-overlay" role="presentation"
      onMouseDown={event=>{if(event.target===event.currentTarget&&!editingJobId)closeModal()}}>
      <div className="hhba-match-history-dialog" role="dialog" aria-modal="true"
       aria-labelledby="hhba-history-modal-title" tabIndex={-1} ref={modalRef}
       onKeyDown={handleModalKey}>
       <header className="hhba-match-history-detail-heading hhba-match-history-modal-heading">
        <div><strong id="hhba-history-modal-title">
         {(openingView||view)==='optimize'?'选择要优化的历史岗位':'本次匹配详情'}
        </strong>
         <small>{selected?dateLabel(selected.created_at)+' · '+selected.resume_label:'正在读取匹配历史…'}</small>
        </div>
        <button type="button" className="hhba-match-history-modal-close"
         aria-label="关闭匹配历史弹窗" onClick={closeModal}><X size={18}/></button>
       </header>
       <div className="hhba-match-history-modal-body">
       {selected?<div className="hhba-match-history-detail">
     {view==='optimize'&&<div className="hhba-match-history-optimizer-state">
      {original?<p><FileText size={16}/> 当前原始简历：<strong>{original.name}</strong></p>:
       <div className="hhba-match-history-attach">
        <p role="status">{wordNotice||'需要先关联本次匹配所用的原始简历。DOCX 保留原格式，PDF 生成新排版 Word。'}</p>
        {wordFiles.length>0&&<div className="hhba-match-history-attach-controls">
         <label htmlFor="hhba-history-original-word">选择本次匹配的原始简历</label>
         <select id="hhba-history-original-word" value={chosenWordId} disabled={busy}
          onChange={event=>setChosenWordId(event.target.value)}>
          <option value="">请选择已保存的 DOCX 或 PDF</option>
          {wordFiles.map(file=><option key={file.id} value={file.id}>{file.name}</option>)}
         </select>
         <button type="button" disabled={busy||!chosenWordId} onClick={()=>void attachOriginal()}>
          {busy?'正在关联…':'关联并继续'}</button>
        </div>}
        <Link to="/candidate/account/resume">去「我的简历」上传原文件 <ArrowRight size={14}/></Link>
       </div>}
      {original&&wordNotice&&<small role="status">{wordNotice}</small>}
      <small>已完成的 AI 参考 JD 报告也可用于定向优化，须注明非企业官方任职要求；未完成、已排除的岗位不能直接优化。原始文件由你确认关联；PDF 优化会重新排版，岗位是否仍在招以官方页面为准。</small>
     </div>}
     {pendingPdfJobId&&original&&<ArchivedPdfSourceReview resume={original} jobKey={pendingPdfJobId}
      onReady={text=>{setPdfSourceText(text);setEditingJobId(pendingPdfJobId);setPendingPdfJobId(null);}}
      onCancel={()=>setPendingPdfJobId(null)}/>}
     {selected.research_report&&<MatchResearchPanels key={selected.id} allowArchivedOptimization report={selected.research_report} jobs={historyLeads} officialJobs={historyJobs} selectedJobUrl={selectedJobUrl} onJobChange={url=>{
      setSelectedJobUrl(url);
      const index=[...historyJobs,...historyLeads].findIndex(job=>job.official_url===url);
      if(index>=0)void rememberMatchHistoryView(selected.id,index).catch(()=>{});
     }} onOptimize={job=>{const complete=reopenableArchivedReport(job);if(!complete)return;setSelectedJobUrl(complete.official_url);
      const index=[...historyJobs,...historyLeads].findIndex(item=>item.id===job.id);
      if(index>=0)void rememberMatchHistoryView(selected.id,index).catch(()=>{});
      setRequestedOptimizationJobId(job.id);if(view==='details')void open(selected.id,'optimize')}} optimizationAvailable={!busy}/>}
     {selected.new_job_count>0&&<p className="hhba-match-history-new">{'相较之前已保存的记录，本次新发现 '+selected.new_job_count+' 个未推荐过的岗位。'}</p>}
     {(selected.research_report?[]:selected.matches).map((job,i)=>{
      const href=safeJobUrl(job.official_url);
      return <article key={job.official_url} className="hhba-match-history-job">
       <div className="hhba-match-history-job-top">
        <span>{String(i+1).padStart(2,'0')}</span>
        <div><strong>{job.company}</strong><h3>{job.title}</h3><small>{job.location} · {recruitmentText(job.recruitment_source_note||'企业招聘入口待核验')}</small></div>
        <b>{job.match_score===null?'—':job.match_score+'/100'}</b>
       </div>
       {job.score_basis&&<p><strong>评分依据：</strong>{recruitmentText(job.score_basis)}</p>}
       <p><strong>推荐理由：</strong>{recruitmentText(job.recommendation_reason||'暂无补充理由，请核对岗位详情。')}</p>
       {job.requirements_basis&&<details><summary>保存的岗位要求</summary><p style={{whiteSpace:'pre-wrap'}}>{recruitmentText(job.requirements_basis)}</p></details>}
       {job.evidence_excerpt&&<details><summary>保存的岗位原文依据</summary><p style={{whiteSpace:'pre-wrap'}}>{recruitmentText(job.evidence_excerpt)}</p></details>}
       <RecruitmentSourceLinks job={job}/>
       <div className="hhba-match-history-job-actions">
        {href&&<a href={href} target="_blank" rel="noopener noreferrer">查看原招聘页面（仍需确认在招） <ArrowRight size={14}/></a>}
        {view==='optimize'&&<button type="button" disabled={busy||!reopenableArchivedReport(historyJobs[i])}
         title={!original?'请先关联原 Word；系统会保留当前选择，完成关联后进入优化':job.reference_jd_kind==='AI_GENERATED_REFERENCE'?'依据已完成的 AI 参考 JD 优化，非企业官方要求':'针对已完成的岗位资料优化原 Word'}
         onClick={()=>{
          setSelectedJobUrl(job.official_url);
          void rememberMatchHistoryView(selected.id,i).catch(()=>{});
          setRequestedOptimizationJobId(historyJobId(selected.id,i));
         }}>
          <Sparkles size={15}/> 优化这个岗位的简历
         </button>}
       </div>
      </article>;
     })}
     <div className="hhba-match-history-actions">
      {selected.resume_id?<Link to={'/candidate/account/match?resume='+encodeURIComponent(selected.resume_id)}>用这份简历重新匹配</Link>:
       <Link to="/candidate/account/match">上传简历重新匹配</Link>}
      {view==='details'&&<button type="button" className="hhba-match-history-optimize-secondary"
       disabled={busy} onClick={()=>void open(selected.id,'optimize')}><Sparkles size={15}/> 优化历史岗位简历</button>}
      <button type="button" disabled={busy} onClick={()=>void erase(selected.id)}><Trash2 size={15}/> 删除本次历史</button>
     </div>
    </div>:<p className="hhba-match-history-modal-loading" role="status">
     <LoaderCircle size={18} className="spin"/> 正在读取历史岗位…</p>}
       </div>
      </div>
     </div>,document.body)}
    <div className="hhba-match-history-list">
     {items.map(item=><article key={item.id}>
      <div className="hhba-match-history-icon"><FileText size={20}/></div>
      <div className="hhba-match-history-copy">
       <strong>{item.role_hint?item.role_hint+' · AI 岗位匹配':'AI 智能岗位匹配'}</strong>
       <small><Clock3 size={13}/>{dateLabel(item.created_at)} · {item.resume_label}</small>
       <span>匹配 {item.job_count} 个岗位{item.best_score===null?'':' · 最高适配分 '+item.best_score}</span>
       {item.new_job_count>0&&<em>本次新发现 {item.new_job_count} 个之前未推荐的岗位</em>}
      </div>
      <div className="hhba-match-history-row-actions">
       <button type="button" disabled={busy} onClick={()=>void open(item.id)}>查看岗位与理由 <ArrowRight size={15}/></button>
       <button type="button" className="hhba-match-history-row-optimize" disabled={busy}
        onClick={()=>void open(item.id,'optimize')}><Sparkles size={14}/> 优化简历</button>
       <button type="button" disabled={busy} title="删除记录" aria-label="删除本次匹配历史"
        onClick={()=>void erase(item.id)}><Trash2 size={14}/></button>
      </div>
     </article>)}
    </div>
   </>}
  <p className="hhba-match-history-footer"><BriefcaseBusiness size={15}/> 所有记录仅对当前登录账户开放。职位可能下线，历史评分不代表录用概率。未启用自动推送。</p>
  {active&&selected&&original&&editingJobId&&selectedOptimizationJob&&
   <CandidateMatchNativeDialog key={selected.id+':'+editingJobId}
    result={{profile:historyProfile,matches:historyJobs}}
    researchReport={selected.research_report} researchJobs={historyLeads}
    initialOptimizationJob={selectedOptimizationJob}
    sourceResume={/\.docx$/i.test(original.name)?original:undefined}
     sourceText={/\.pdf$/i.test(original.name)?pdfSourceText:undefined}
     accountScope={selected.id}
    onClose={()=>setEditingJobId(null)}/>}
 </section>;
}
