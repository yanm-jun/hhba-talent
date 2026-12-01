import {Component,useEffect,useMemo,useRef,useState,type ReactNode,type TouchEvent} from 'react';
import {ArrowLeft,ArrowRight,ArrowUpRight,BookOpen,BriefcaseBusiness,CheckCircle2,ChevronDown,ChevronRight,FileCheck2,Globe2,LoaderCircle,MapPin,ShieldCheck,Sparkles,UserRound} from 'lucide-react';
import {isVerifiedMatchReport,readableMatchReport} from '../services/verifiedMatchPresentation.mjs';
import {discoveryApplyDestination} from '../services/discoveryApplyDestination.mjs';
import {ResearchGlassOrb} from './ResearchGlassOrb';
import {hhbaLogoUrl} from './BrandMark';
import {CareerProfileView,OpportunityResearchView} from './LiveResearchViews';
import type {MatchProfile,MatchResearchReport,MatchedJob,NativeMatchActivity,NativeMatchProgress,MatchExecution} from '../services/resumeMatch';
import '../styles/report-first-experience.css';
import '../styles/consumer-match.css';
import '../styles/research-workspace-v2.css';

/** Contain unexpected report rendering errors without unmounting the
 * parent match dialog, cancelling the paid AI request or discarding polling.
 * Error messages and resume content are never sent to console telemetry. */
export class ReportFirstErrorBoundary extends Component<{children:ReactNode},{failed:boolean}>{
 state={failed:false};
 static getDerivedStateFromError(){return {failed:true};}
 componentDidCatch(){console.warn('HHBA_REPORT_VIEW_RENDER_RECOVERABLE');}
 render(){
  if(!this.state.failed)return this.props.children;
  return <section className="hhba-rf-fallback" role="alert">
   <h2>研究报告暂时无法展示</h2>
   <p>这是一处报告页面显示异常，不代表后台研究已停止。已有成果不会因关闭这个提示而被删除。</p>
   <button type="button" onClick={()=>this.setState({failed:false})}>重新尝试显示报告</button>
  </section>;
 }
}
type View='reports'|'explore'|'profile';
type Props={
 profile?:MatchProfile;report?:MatchResearchReport;jobs:MatchedJob[];officialJobs:MatchedJob[];researchTaskId?:string;
 pending?:boolean;failed?:boolean;persistenceConfirmed?:boolean;progressStage?:NativeMatchProgress;activity?:NativeMatchActivity|null;execution?:MatchExecution|null;
 elapsed?:number;initialSelectedUrl?:string;onOptimize?:(job:MatchedJob)=>void;optimizationAvailable?:boolean;preferredCities?:string[];
};
// Untrusted model data must never break rendering or cancel an active task.
const safeText=(v:unknown):string=>typeof v==='string'?v:'';
const safeList=(v:unknown):unknown[]=>Array.isArray(v)?v:[];
const safePlainText=(v:unknown)=>safeText(v).trim();
const safeScore=(job:MatchedJob)=>{const score=job.match_score;return typeof score==='number'&&Number.isInteger(score)&&score>=0&&score<=100?score:null;};
const fullReport=(job:MatchedJob)=>!!job&&job.report_status==='COMPLETE'&&
 !!safePlainText(job.research_detail?.score_explanation)&&Array.isArray(job.research_detail?.comparisons)&&
 !!readableMatchReport(job)&&
 !!(safePlainText(job.reference_jd)||safePlainText(job.evidence_excerpt))&&
 !job.excluded_board&&!job.excluded_closed&&!['CLOSED_LISTED','POSSIBLY_CLOSED'].includes(job.availability_status||'UNKNOWN');
// Preserve a completed AI reference while a separate worker verifies the JD.
const readableReportJob=(job:MatchedJob):MatchedJob|null=>{
 if(fullReport(job))return job;
 const reference=job.reference_report;
 if(!reference||reference.reference_jd_kind!=='AI_GENERATED_REFERENCE')return null;
 const combined={...job,...reference,reference_report:reference} as MatchedJob;
 return fullReport(combined)?combined:null;
};
const completeness=(job:MatchedJob)=>(readableReportJob(job)?100:0)+(safePlainText(job.reference_jd)?20:0)+(job.research_detail?20:0)+(Array.isArray(job.jd_research?.facts)?job.jd_research.facts.length:0)+(Number.isInteger(job.match_score)?5:0);
const validJob=(job:MatchedJob)=>!!job&&typeof job==='object'&&typeof job.official_url==='string'&&!!job.official_url.trim()&&!job.excluded_board&&!job.excluded_closed&&!['CLOSED_LISTED','POSSIBLY_CLOSED'].includes(job.availability_status||'UNKNOWN');
// A new headline is shown only when the backend really advances stages.
const stageHeading:Record<NativeMatchProgress,string>={
 preparing:'更好的机会，从了解你开始。',
 parsing:'先读懂你，再寻找机会。',
 connected:'你的专属研究，即将开始。',
 planning:'为你的下一步，认真规划。',
 searching:'好机会，值得深入寻找。',
 reading:'每一份机会，都值得仔细研究。',
 researching:'正在发现值得你投入的机会。',
 writing:'你的专属研究报告，正在成形。',
 scoring:'让你的经历，与机会真正匹配。',
 waiting:'研究已保存，正在接续。'
};
const stageText:Record<NativeMatchProgress,string>={
 preparing:'正在准备职业研究',parsing:'正在理解你的简历',connected:'正在连接研究服务',
 planning:'正在规划职业方向',searching:'正在发现新的职业机会',reading:'正在整理岗位公开资料',
 researching:'正在研究岗位与企业',writing:'AI 正在编写岗位研究报告',
 scoring:'正在分析岗位与你的契合度',waiting:'正在接续职业研究'
};
function Section({title,children,collapsible=false}:{title:string;children:ReactNode;collapsible?:boolean}){
 if(!children)return null;
 if(collapsible)return <details className="hhba-rf-section hhba-rf-accordion">
  <summary>{title}<ChevronDown size={16} aria-hidden="true"/></summary>
  <div className="hhba-rf-text">{children}</div>
 </details>;
 return <section className="hhba-rf-section"><h3>{title}</h3><div className="hhba-rf-text">{children}</div></section>;
}
function EvidenceRows({job}:{job:MatchedJob}){
 const items=safeList(job.research_detail?.comparisons)
  .filter((entry):entry is Record<string,unknown>=>!!entry&&typeof entry==='object'&&!Array.isArray(entry))
  .map(entry=>({status:['supported','partial','missing'].includes(safeText(entry.status))?safeText(entry.status):'missing',
   requirement:safePlainText(entry.requirement),analysis:safePlainText(entry.analysis),resume_evidence:safePlainText(entry.resume_evidence)}))
  .filter(entry=>entry.requirement&&entry.analysis);
 if(!items.length)return null;
 return <div className="hhba-rf-comparisons">{items.map((item,i)=><article key={i} className="hhba-rf-comparison">
  <span className={'hhba-rf-evidence-kind hhba-rf-evidence-'+item.status}>{item.status==='supported'?'已有证据':item.status==='partial'?'部分相关':'需要补充'}</span>
  <strong>{item.requirement}</strong><p>{item.analysis}</p>
  {item.resume_evidence&&<small>简历依据：{item.resume_evidence}</small>}
 </article>)}</div>;
}
export function ReportFirstMatchExperience({profile,report,jobs,officialJobs,researchTaskId,pending=false,failed=false,persistenceConfirmed=false,progressStage='preparing',activity,execution,initialSelectedUrl,onOptimize,optimizationAvailable=false,preferredCities=[]}:Props){
 const [view,setView]=useState<View>('profile');
 const [arrival,setArrival]=useState<string[]>([]);
 const [selectedUrl,setSelectedUrl]=useState<string|null>(initialSelectedUrl||null);
 const touchStart=useRef<{x:number;y:number}|null>(null);
 // Prefer independently written research over a newer search-only preview.
 // A late poll must never erase an already completed report.
 const all=useMemo(()=>{
  const result=new Map<string,MatchedJob>();
  for(const incoming of [...(Array.isArray(jobs)?jobs:[]),...(Array.isArray(officialJobs)?officialJobs:[])]){
   if(!validJob(incoming))continue;
   const previous=result.get(incoming.official_url);
   if(!previous){result.set(incoming.official_url,incoming);continue;}
   const preferred=completeness(incoming)>=completeness(previous)?incoming:previous;
   const secondary=preferred===incoming?previous:incoming;
   result.set(incoming.official_url,{
    ...secondary,...preferred,
    research_detail:preferred.research_detail||secondary.research_detail,
    reference_jd:preferred.reference_jd||secondary.reference_jd,
    reference_jd_basis:preferred.reference_jd_basis||secondary.reference_jd_basis,
    jd_research:preferred.jd_research||secondary.jd_research,
    reference_report:preferred.reference_report||secondary.reference_report
   });
  }
  return [...result.values()];
 },[jobs,officialJobs]);
 const ready=useMemo(()=>all.map(readableReportJob).filter((job):job is MatchedJob=>job!==null),[all]);
 const firstMaterial=all.find(job=>job.reference_jd_kind==='AI_GENERATED_REFERENCE'&&
  safePlainText(job.reference_jd)&&safePlainText(job.reference_jd_basis)&&
  !readableReportJob(job)&&!job.excluded_board&&!job.excluded_closed);
 useEffect(()=>{
  setArrival(previous=>{
   const found=new Set(ready.map(j=>j.official_url)),kept=previous.filter(url=>found.has(url)),existing=new Set(kept);
   const next=[...kept,...ready.filter(j=>!existing.has(j.official_url)).map(j=>j.official_url)];
   return next.length===previous.length&&next.every((x,i)=>x===previous[i])?previous:next;
  });
 },[ready]);
 // Sort the delivered reports by the actual match score, never by arrival.
 // Stable arrival order breaks ties, while selectedUrl anchors the open card.
 const arrivalIndex=new Map(arrival.map((url,index)=>[url,index]));
 const order=[...ready].sort((a,b)=>{
  const first=safeScore(a),second=safeScore(b);
  if(first===null&&second!==null)return 1;
  if(first!==null&&second===null)return -1;
  if(first!==null&&second!==null&&first!==second)return second-first;
  return (arrivalIndex.get(a.official_url)??Number.MAX_SAFE_INTEGER)-
   (arrivalIndex.get(b.official_url)??Number.MAX_SAFE_INTEGER);
 });
 useEffect(()=>{
  if(!selectedUrl&&order[0]?.official_url)setSelectedUrl(order[0].official_url);
 },[selectedUrl,order[0]?.official_url]);
 const selectedIndex=Math.max(0,order.findIndex(j=>j.official_url===selectedUrl));
 const current=order[selectedIndex];
 const target=Number.isSafeInteger(report?.final_target)&&Number(report?.final_target)>0?Number(report?.final_target):20;
 const bonusDelivered=target===20&&ready.length===21;
 const bonusComplete=bonusDelivered&&!pending&&!failed&&persistenceConfirmed;
 const discovered=Math.max(report?.discovered||0,all.length);
 const profileData=report?.profile||profile;
 const sourceCount=report?.search_source_count||0;
 // Heartbeat = transport liveness, not proof of fresh job research.
 // A stale connection must not be presented as continuously researching.
 const now=Date.now();
 const independentSeenAt=execution?.independent_worker_seen_at||0;
 const independentActive=!!(pending&&independentSeenAt>0&&now-independentSeenAt<=150000);
 const lastRealHeartbeat=Math.max(execution?.worker_seen_at||0,independentSeenAt);
 const staleHeartbeat=!!(pending&&execution&&lastRealHeartbeat>0&&now-lastRealHeartbeat>150000);
 const evidenceAt=execution?.last_result_at||execution?.phase_started_at||0;
 const noNewEvidence=!!(pending&&!ready.length&&evidenceAt>0&&now-evidenceAt>300000);
 const activityLabel=failed?'本次研究已中断':!pending?'本轮研究已结束':
  staleHeartbeat?'后台心跳暂未确认':noNewEvidence?'暂无新的研究报告成果':
  independentActive?'独立岗位研究正在执行':
  execution?.state==='recovering'?'正在接续原研究':!execution?'正在确认后台执行状态':'研究任务正在执行';
 const progressMessage=staleHeartbeat?'主流程与独立研究执行器最近均没有新的心跳；原任务仍保留，正在恢复。':
  noNewEvidence?'已经超过 5 分钟没有新的完整报告成果，正在持续确认原任务状态。':
  safePlainText(activity?.message)||stageText[progressStage]||stageText.waiting;
 const choose=(index:number)=>{if(index<0||index>=order.length)return;setSelectedUrl(order[index].official_url);};
 const onReportTouchStart=(event:TouchEvent<HTMLElement>)=>{
  const touch=event.touches[0];
  if(touch)touchStart.current={x:touch.clientX,y:touch.clientY};
 };
 const onReportTouchEnd=(event:TouchEvent<HTMLElement>)=>{
  const start=touchStart.current;touchStart.current=null;
  const touch=event.changedTouches[0];if(!start||!touch||order.length<2)return;
  const deltaX=touch.clientX-start.x,deltaY=touch.clientY-start.y;
  // Do not hijack vertical page scrolling or ordinary text selection.
  if(Math.abs(deltaX)<80||Math.abs(deltaX)<Math.abs(deltaY)*1.5)return;
  choose(selectedIndex+(deltaX<0?1:-1));
 };
 const realRounds=Array.isArray(report?.rounds)?report.rounds.filter(r=>Number.isSafeInteger(r?.round)&&r.round>=0).slice(-4):[];
 return <div className="hhba-report-first" data-hhba-report-first="true">
  <div className="hhba-rf-topline">
   <div className="hhba-rf-brand">
    <span className="hhba-rf-brand-icon" aria-hidden="true"><img src={hhbaLogoUrl} width={30} height={30} alt="" decoding="async"/></span>
    <span><strong>HHBA</strong><small>AI CAREER INTELLIGENCE</small></span>
   </div>
   <div className={'hhba-rf-running'+(!pending?' hhba-rf-running-done':'')+(staleHeartbeat||failed?' hhba-rf-running-delayed':'')} role="status">
    {pending&&!staleHeartbeat&&!failed?<span className="hhba-rf-live-pulse" aria-hidden="true"/>:
     <span className="hhba-rf-live-static" aria-hidden="true"/>}
    <span>{activityLabel}</span>
   </div>
  </div>
  <ResearchGlassOrb pending={pending} failed={failed} stale={staleHeartbeat} stage={progressStage} message={progressMessage} taskId={researchTaskId||'match-session'} completedReports={ready.length} targetReports={target} persistenceConfirmed={persistenceConfirmed}/>
  <div className="hhba-rf-tabs" role="tablist" aria-label="职业研究工作区">
   {([{id:'profile',label:'职业画像',icon:UserRound},{id:'explore',label:'机会探索',icon:Globe2},{id:'reports',label:'研究报告',icon:FileCheck2}] as const).map(item=><button key={item.id} id={'hhba-rf-tab-'+item.id} type="button" role="tab" aria-controls={'hhba-rf-panel-'+item.id} aria-selected={view===item.id} className={view===item.id?'hhba-rf-tab-active':''} onClick={()=>setView(item.id)}>
    <item.icon size={16} aria-hidden="true"/>{item.label}{item.id==='reports'&&ready.length>0&&<span className="hhba-rf-tab-count">{ready.length}</span>}
   </button>)}
  </div>
  {view==='reports'&&<div className="hhba-rf-body" data-hhba-report-phase={!current?'waiting':'complete'} role="tabpanel" id="hhba-rf-panel-reports" aria-labelledby="hhba-rf-tab-reports" aria-label="研究报告">
   <div className={'hhba-rf-summary'+(bonusDelivered?' hhba-rf-summary-bonus':'')} aria-label="当前已完成的研究报告">
    <div><span>已交付完整报告</span><strong>{String(ready.length).padStart(2,'0')} <small>/ {target}</small></strong>
     {bonusDelivered&&<span className="hhba-rf-bonus-pill" aria-label="超出承诺多交付一份真实报告">超额加赠 · 1份</span>}</div>
    <p>{bonusComplete?'原定交付20份，实际完成21份。额外一份已一并保存，可随时查看。':
      bonusDelivered?'已收获额外1份完整报告，系统正在确认任务收尾与持久化状态。':
      ready.length>0?'每完成一份就立即交付，已完成成果会及时保存。':
      pending?'报告形成后，将自动出现在当前页面。':
      failed?'当前研究中断，已收到的资料仍可查阅。':'当前没有可交付的完整报告。'}</p>
   </div>
   {!current?<div className={'hhba-rf-first-wait'+(firstMaterial?' hhba-rf-has-material':'')} data-hhba-visual-phase={firstMaterial?'material':'research'}>
    <div className="hhba-rf-hero-intro" aria-live="polite">
     <span className="hhba-rf-hero-eyebrow">{firstMaterial?'FIRST RESEARCH MILESTONE':'YOUR NEXT POSSIBILITY'}</span>
     <h2>{firstMaterial?'第一份岗位详情，已经整理好了。':failed?'研究遇到中断，成果已保留。':pending?stageHeading[progressStage]:'本轮研究已结束。'}</h2>
     <p>{firstMaterial?'岗位研究已有可阅读的内容。AI 正在继续完成与你的简历匹配分析。':
      failed?'已保存的研究资料不会因为窗口关闭而删除，可返回任务继续查看。':
      pending?'HHBA 正在真实招聘来源中，寻找值得深入研究的职业机会。':'已收到的研究成果可在「机会探索」中查阅。'}</p>
     {(pending||failed)&&<div className="hhba-rf-wait-status" role="status">
      {pending&&!staleHeartbeat?<LoaderCircle className="hhba-rf-spin" size={14}/>:<BookOpen size={14}/>}
      <span>{progressMessage}</span>
     </div>}
     {(sourceCount>0||discovered>0)&&<div className="hhba-rf-live-facts" aria-label="实时研究成果">
      {sourceCount>0&&<span>已接收 <strong>{sourceCount}</strong> 条公开检索来源</span>}
      {discovered>0&&<span>已识别 <strong>{discovered}</strong> 个岗位线索</span>}
     </div>}
    </div>
    {firstMaterial&&<article className="hhba-rf-material-preview" data-hhba-material-ready="true">
     <div className="hhba-rf-material-head">
      <span><FileCheck2 size={15} aria-hidden="true"/> 岗位详情已整理</span>
      <small>AI 参考资料 · 完整匹配报告仍未完成</small>
     </div>
     <h3>{safeText(firstMaterial.title_zh)||safeText(firstMaterial.title)||'岗位研究'}</h3>
     <p className="hhba-rf-material-company">{safeText(firstMaterial.company)} · {safeText(firstMaterial.location)}</p>
     <Section title="岗位详情">{safeText(firstMaterial.reference_jd)}</Section>
     <Section title="资料整理依据与未知事项">{safeText(firstMaterial.reference_jd_basis)}</Section>
     <p className="hhba-rf-material-disclaimer">此处不是完整匹配报告或企业发布的官方任职要求。系统将继续生成匹配分析，不把未确认的信息当成事实。</p>
    </article>}
   </div>:<>
    <div className={'hhba-rf-ready-intro'+(bonusComplete?' hhba-rf-bonus-complete':'')} aria-live="polite">
     <div className="hhba-rf-ready-icon" aria-hidden="true"><CheckCircle2 size={25}/></div>
     <div><span className="hhba-rf-hero-eyebrow">PERSONALIZED CAREER INTELLIGENCE</span>
      <h2>{failed?'研究中断，已有报告已保留。':bonusComplete?'你的职业研究，超额完成。':
       pending?'正在持续交付职业研究报告。':'本轮职业研究已结束。'}</h2>
      <p>{bonusComplete?'20份标准报告，加赠1份真实独立研究。所有成果已完成并保留。':
       pending?'每完成一份就即时交付，研究完成后会自动更新状态。':'已完成的研究报告可以随时返回查看。'}</p></div>
    </div>
    <div className="hhba-rf-navigation">
     <span>完整报告 <b>{String(selectedIndex+1).padStart(2,'0')}</b> / {String(order.length).padStart(2,'0')} · 匹配分从高到低</span>
     <div><button className="hhba-rf-prev" type="button" aria-label="上一份报告" disabled={selectedIndex===0} onClick={()=>choose(selectedIndex-1)}><ArrowLeft size={17}/></button>
      <button className="hhba-rf-next" type="button" aria-label="下一份报告" disabled={selectedIndex>=order.length-1} onClick={()=>choose(selectedIndex+1)}><ArrowRight size={17}/></button></div>
    </div>
    <article key={current.official_url} className="hhba-rf-report" onTouchStart={onReportTouchStart} onTouchEnd={onReportTouchEnd} data-hhba-swipe-report="true">
     <div className="hhba-rf-report-head">
      <div className="hhba-rf-report-identity"><span className="hhba-rf-report-label">PERSONALIZED CAREER REPORT</span>
       <h2>{safeText(current.title_zh)||safeText(current.title)||'未命名岗位'}</h2><p><BriefcaseBusiness size={14}/>{safeText(current.company)}<span className="hhba-rf-mid-dot">·</span><MapPin size={14}/>{safeText(current.location)}</p>
       <span className={isVerifiedMatchReport(current)&&current.reference_jd_kind!=='AI_GENERATED_REFERENCE'?'hhba-rf-source-tag hhba-rf-source-official':'hhba-rf-source-tag'}>{current.reference_jd_kind==='AI_GENERATED_REFERENCE'?'AI 参考研究 · 招聘详情以来源为准':isVerifiedMatchReport(current)?'岗位资料已核实':'招聘信息待核实'}</span>
      </div>
      <div className="hhba-rf-score"><strong>{safeScore(current)??'—'}{safeScore(current)!==null&&<small>/100</small>}</strong><span>匹配参考分</span></div>
     </div>
     {preferredCities.length>0&&<p className="hhba-rf-region-fit" role="note">
      <MapPin size={14}/> 地域适配：{preferredCities.some(city=>safeText(current.location).includes(city))?
       '优先城市范围内 · 符合地域偏好':
       '全国补充机会 · 不在优先城市内，但岗位经历匹配值得关注'}。优先城市：{preferredCities.join('、')}。实际办公地点以招聘来源为准。
     </p>}
     <div className="hhba-rf-report-content">
      <Section title="岗位详情">{safeText(current.reference_jd)||safeText(current.evidence_excerpt)||'暂无可用的岗位详情。'}</Section>
      <Section title="岗位详情整理依据">{safeText(current.reference_jd_basis)||'所述岗位详情以本次实际获得的公开资料为依据。'}</Section>
      <Section title="匹配分析"><p>{safeText(current.research_detail?.score_explanation)}</p><EvidenceRows job={current}/></Section>
      <div className="hhba-rf-pair">
       <Section title="你的竞争优势" collapsible>{safeText(current.research_detail?.strengths)||'尚未形成可靠结论。'}</Section>
       <Section title="需要关注的差距" collapsible>{safeText(current.research_detail?.risks)||'尚未形成可靠结论。'}</Section>
      </div>
      <Section title="职业发展与竞争力" collapsible>{[safeText(current.research_detail?.career_development),safeText(current.research_detail?.competition)].filter(Boolean).join('\n\n')}</Section>
      <Section title="求职行动与简历优化" collapsible>{safeText(current.research_detail?.optimization_advice)||'尚未形成具体建议。'}</Section>
      {safeList(current.research_detail?.extra_sections)
       .filter((section):section is Record<string,unknown>=>!!section&&typeof section==='object'&&!Array.isArray(section))
       .map((section,i)=>safePlainText(section.title)&&safePlainText(section.content)?
        <Section key={i} title={safePlainText(section.title)}>{safePlainText(section.content)}</Section>:null)}
     </div>
     <div className="hhba-rf-report-footer">
      <div className="hhba-rf-trust"><ShieldCheck size={16}/><span>{current.reference_jd_kind==='AI_GENERATED_REFERENCE'?'岗位详情为 AI 编写的参考研究，并非企业发布的原文要求。':'以可核实的岗位资料为依据；申请条件以招聘页面为准。'} 匹配分不代表录用概率。</span></div>
      <div className="hhba-rf-actions">
       {discoveryApplyDestination(current)&&<a href={discoveryApplyDestination(current)||undefined} target="_blank" rel="noopener noreferrer" data-hhba-recruitment-outbound="true">{isVerifiedMatchReport(current)&&current.reference_jd_kind!=='AI_GENERATED_REFERENCE'?'投递官网':'查看岗位来源'}<ArrowUpRight size={15}/></a>}
      </div>
      {onOptimize&&<div className="hhba-rf-optimize-cta" data-hhba-report-optimize="true">
       <div className="hhba-rf-optimize-cta-copy">
        <strong><Sparkles size={16} aria-hidden="true"/> 针对这份报告优化简历</strong>
        <p>{current.reference_jd_kind==='AI_GENERATED_REFERENCE'?
         '依据本岗位 AI 参考 JD 和你的真实经历生成独立简历版本；参考要求尚未经企业核验。':
         '依据本岗位的 JD 和你的真实经历，优化专属简历版本，原始文件不受影响。'}</p>
       </div>
       <button className="hhba-rf-optimize-button" type="button"
        disabled={!optimizationAvailable}
        aria-label={'针对'+(current.title_zh||current.title)+'优化简历'}
        onClick={()=>onOptimize(current)}><Sparkles size={16} aria-hidden="true"/> 优化简历 <ArrowRight size={16} aria-hidden="true"/></button>
       {!optimizationAvailable&&<small role="status">请先完成简历识别，再使用岗位专属优化。</small>}
      </div>}
     </div>
    </article>
    {pending&&<div className="hhba-rf-continuing"><LoaderCircle size={16} className="hhba-rf-spin"/><span>其他岗位正在继续研究，新的完整报告将自动加入这里。</span></div>}
   </>}
  </div>}
  {view==='reports'&&<details className="hhba-rf-research-receipt" data-hhba-research-record="true">
   <summary>查看研究记录 <ChevronDown size={15} aria-hidden="true"/></summary>
   <div className="hhba-rf-receipt-body">
    <p>这里仅显示真实获得的研究证据和累计数量，不用虚构的进度百分比替代实际成果。</p>
    <div className="hhba-rf-receipt-facts">
     <span>公开检索来源：<strong>{sourceCount>0?sourceCount:'暂无记录'}</strong></span>
     <span>已识别岗位线索：<strong>{discovered}</strong></span>
     <span>完整研究报告：<strong>{ready.length}</strong></span>
    </div>
    <p>当前阶段：{progressMessage}</p>
    {realRounds.length>0&&<ol className="hhba-rf-receipt-rounds">
     {realRounds.map((round,i)=><li key={i}>第 {round.round} 轮 · 收到 {Number.isSafeInteger(round.cited_count)?round.cited_count:0} 条引用来源 · 新增 {Number.isSafeInteger(round.added)?round.added:0} 条候选</li>)}
    </ol>}
   </div>
  </details>}
  {view==='explore'&&<OpportunityResearchView profile={profileData} report={report} jobs={all} ready={order} pending={pending} progressMessage={progressMessage} activity={activity} onOpenReport={url=>{setSelectedUrl(url);setView('reports')}}/>}
  {view==='profile'&&<CareerProfileView profile={profileData} pending={pending}/>}

 </div>;
}
