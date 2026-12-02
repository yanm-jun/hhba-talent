import {Suspense,lazy,useEffect,useMemo,useRef,useState,type ChangeEvent,type CSSProperties} from 'react';
import {ArrowLeft,ArrowRight,FileText,FileUp,BriefcaseBusiness,LockKeyhole,ChevronDown,RefreshCw,ShieldCheck,ExternalLink,XCircle,CheckCircle2,BookmarkCheck,Sparkles,LoaderCircle} from 'lucide-react';
import {Shell} from '../components/Shell';
import {HHBASiriReferenceOrb} from '../components/HHBASiriReferenceOrb';
import {CandidateMatchNativeDialog} from '../components/CandidateMatchNativeDialog';
import {v5PresentationFromTask} from '../services/v5V4Presentation.mjs';
import type {User} from '../services/api';
import {getRealAuthToken} from '../services/realAuth';
import {getHHBAPaymentState,openHHBAPurchase,queryHHBAPaymentTransaction,type HHBAPaymentState} from '../services/opcpay';
import {extractResumeTextLocally,redactResumeTextLocally} from '../services/resumeMatch';
import {listPrivateResumes,fetchPrivateResumeForLocalReview,type PrivateResume} from '../services/privateResumes';
const TargetedResumeOptimization=lazy(()=>import('../components/TargetedResumeOptimization').then(mod=>({default:mod.TargetedResumeOptimization})));

import {v5OptimizationJob,emptyV5OptimizationProfile} from '../services/v5OptimizationBridge.mjs';
import {listAllV5Archives} from '../services/v5Archives';
import {listAllV5TemporaryHistory} from '../services/v5TaskHistory';
import {v5SelectedIndex,v5AdjacentJobUrl,v5StageText,v5EventText,v5WorkMilestones} from '../services/v5WorkspaceState.mjs';
import '../styles/v5-candidate-workspace.css';
import '../styles/v5-legacy-20261124.css';
import '../styles/consumer-v5.css';
import '../styles/v5-p1-experience.css';
import '../styles/resume-match.css';
import '../styles/consumer-match.css';
import '../styles/v5-v4-unified.css';

type V5Report={
 company:string;title:string;location:string;source_url:string;source_status:string;
 reference_jd:string;reference_disclaimer:string;resume_quote:string;match_score:number;
 reference_jd_kind?:'VERIFIED_OFFICIAL_JD'|'AI_GENERATED_REFERENCE';jd_version_id?:string;jd_sha256?:string;jd_verified_at?:string;
 evidence_tier?:'A_VERIFIED_OFFICIAL_JD'|'C_REACHABLE_SOURCE'|'D_UNVERIFIED_SOURCE';
 evidence_coverage_percent?:number;score_method?:string;
 reason:string;comparisons:{requirement:string;requirement_quote?:string;resume_evidence:string;analysis:string;status:string}[];
 strengths:string[];gaps:string[];advice:string[];
};
type V5Task={id:string;status:string;stage:string;target:number;archive_autosave_enabled?:boolean;resume_segments_done?:number;resume_segments_total?:number|null;candidates_found:number;
 jobs_reviewed:number;qualified_reports:number;search_rounds:number;reports:V5Report[];
 research_journal?:Array<{kind:string;at:number;added?:number;position?:string;company?:string;title?:string;location?:string}>;
 career_profile?:{career_summary?:string;role_directions?:string[];skills?:string[];industry_experience?:string[]}|null;
 research_candidates?:Array<{company:string;title:string;location:string;provisional:boolean}>;
 public_assets_reused?:number;model_usage?:{input_tokens:number;output_tokens:number;cached_input_tokens?:number;cache_usage_reported_calls?:number};
 timing?:{started_at_ms:number;first_report_elapsed_ms:number|null;total_elapsed_ms:number|null};
 recovery?:{recovered_steps:number;recovered_failures:number};
 stage_usage?:Record<string,{calls:number;total_latency_ms:number;last_latency_ms:number}>;
 last_event?:{kind:string;at:number;added?:number;completed?:number;total?:number};last_success_at_ms?:number|null;
 last_error_code?:string|null;failure_streak?:number;executing?:boolean;blocked_reason?:string|null};
type HistoryRow={task_id:string;state:string;phase:string;updated_at_ms:number;expires_at_ms:number};
type ArchiveRow={task_id:string;report_count:number;archived_at_ms:number};
type Status={enabled?:boolean;readiness?:{background_driver_ready?:boolean;provider?:boolean;database?:boolean;encrypted_private_storage?:boolean}};
const friendlyDuration=(milliseconds:number|null|undefined)=>{
 if(milliseconds==null||!Number.isFinite(milliseconds))return '待统计';
 const seconds=Math.floor(Math.max(0,milliseconds)/1000);
 if(seconds<60)return seconds+' 秒';
 return Math.floor(seconds/60)+' 分 '+seconds%60+' 秒';
};
const MAX_V5_RESUME_LENGTH=120000;
const friendlyError=(error:string)=>error==='V5_RESUME_TOO_LONG'?
 '这份简历超过当前安全单次上传上限（120,000 字），系统不会静默丢弃后半段经历。请先整理文件后重试。':
 /^(V5_|AI_V5_|INTERNAL_|STORAGE_|PROVIDER_)/.test(error)?'操作暂未完成，请检查网络后重试；如持续出现，请联系平台支持。':error;
const safeJobUrl=(u:string)=>{
 try{const x=new URL(u);return x.protocol==='https:'?x.toString():null;}catch{return null;}
};
function auth(){const token=getRealAuthToken();if(!token)throw Error('登录已失效，请重新登录求职者账号。');return token;}
async function api<T>(route:string,method:'GET'|'POST'='GET',payload?:unknown):Promise<T>{
 const response=await fetch('/api/match-v5'+route,{method,cache:'no-store',credentials:'same-origin',
  headers:{'Authorization':'Bearer '+auth(),...(method==='POST'?{'Content-Type':'application/json'}:{})},
  ...(method==='POST'?{body:JSON.stringify(payload||{})}:{})});
 const data=await response.json() as T&{error?:string};
 if(!response.ok)throw Error(data.error||'V5 请求失败，请查看后台状态。');
 return data;
}
export function V5TestPage({user}:{user:User|null}){
 const [classicDialogOpen,setClassicDialogOpen]=useState(true);
 const [paymentOpen,setPaymentOpen]=useState(false);
 const [paymentBusy,setPaymentBusy]=useState(false);
 const [paymentState,setPaymentState]=useState<HHBAPaymentState|null>(null);
 const [paymentUrl,setPaymentUrl]=useState('');
 const [paymentAction,setPaymentAction]=useState('');
 const [paymentNotice,setPaymentNotice]=useState('');
 // A UUID is stored per signed-in candidate, never the resume or payment API
 // key. A lost start response retries this exact business operation.
 const paidIntentKey='hhba:v5:paid-start:'+String(user?.id||'guest');
 const paidPurchaseKey='hhba:v5:purchase:'+String(user?.id||'guest');
 const stableId=(key:string,preferred?:string|null)=>{
  const valid=/^[a-f\d]{8}-[a-f\d]{4}-[1-8][a-f\d]{3}-[89ab][a-f\d]{3}-[a-f\d]{12}$/i;
  let previous=preferred||'';
  try{previous=previous||sessionStorage.getItem(key)||'';}catch{}
  const id=valid.test(previous)?previous:crypto.randomUUID();
  try{sessionStorage.setItem(key,id);}catch{}
  return id;
 };
 const [dragging,setDragging]=useState(false),[ready,setReady]=useState<Status|null>(null),[readinessError,setReadinessError]=useState(''),[readinessChecking,setReadinessChecking]=useState(true),[taskId,setTaskId]=useState<string|null>(null),
  [task,setTask]=useState<V5Task|null>(null),[fileName,setFileName]=useState(''),
  [resume,setResume]=useState(''),[role,setRole]=useState(''),[city,setCity]=useState(''),
  [consent,setConsent]=useState(false),[archiveConsent,setArchiveConsent]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState(''),
  [selectedReportId,setSelectedReportId]=useState<string|null>(null),[openPanel,setOpenPanel]=useState<'research'|'optimize'|null>(null),[history,setHistory]=useState<HistoryRow[]>([]),
  [archives,setArchives]=useState<ArchiveRow[]>([]),
  [savedResumes,setSavedResumes]=useState<PrivateResume[]>([]),[wordResumes,setWordResumes]=useState<PrivateResume[]>([]),
  [selectedWordId,setSelectedWordId]=useState(''),[selectedResumeId,setSelectedResumeId]=useState<string|null>(null),[wordDirty,setWordDirty]=useState(false),
  [connection,setConnection]=useState<'connecting'|'live'|'retrying'>('connecting'),
  [newReportCount,setNewReportCount]=useState(0),[activityLog,setActivityLog]=useState<Array<{kind:string;at:number;added?:number;company?:string;title?:string;position?:string}>>([]),
  [v5View,setV5View]=useState<'portrait'|'explore'|'reports'>('explore'),
  [sortMode,setSortMode]=useState<'quality'|'score'|'name'>('quality'),[reportFilter,setReportFilter]=useState('');
 const swipeStart=useRef<{x:number;y:number}|null>(null);
 const currentTaskIdRef=useRef<string|null>(null),reportHeadingRef=useRef<HTMLHeadingElement|null>(null),focusAfterMoveRef=useRef(false);
 const lastQualifiedRef=useRef<{taskId:string;count:number}|null>(null);
 const manuallySelectedView=useRef(false);
 const loggedIn=!!user?.account_types?.includes('candidate')&&!!getRealAuthToken();
 const classicSkin=typeof window!=='undefined'&&window.location.pathname!=='/candidate/v5-test';
 const classicPresentation=useMemo(()=>v5PresentationFromTask(task),[task]);
 const classicWord=wordResumes.find(item=>item.id===selectedWordId&&/\.docx$/i.test(item.name));
 const rawReports=task?.reports||[];
 const reports=useMemo(()=>{
  const query=reportFilter.trim().toLocaleLowerCase();
  const filtered=query?rawReports.filter(r=>(r.title+' '+r.company+' '+r.location).toLocaleLowerCase().includes(query)):rawReports;
  return sortMode==='name'?[...filtered].sort((a,b)=>(a.company+a.title).localeCompare(b.company+b.title,'zh-CN')):
   sortMode==='score'?[...filtered].sort((a,b)=>b.match_score-a.match_score):filtered;
 },[rawReports,reportFilter,sortMode]);
 const position=v5SelectedIndex(reports,selectedReportId),report=reports[position]||null;
 useEffect(()=>{if(!selectedReportId&&report?.source_url)setSelectedReportId(report.source_url);},[selectedReportId,report?.source_url]);
 useEffect(()=>{setOpenPanel(null);setWordDirty(false);},[report?.source_url,taskId]);
 useEffect(()=>{
  if(!focusAfterMoveRef.current||!report?.source_url)return;
  focusAfterMoveRef.current=false;
  reportHeadingRef.current?.scrollIntoView({behavior:'auto',block:'start'});
  reportHeadingRef.current?.focus({preventScroll:true});
 },[report?.source_url]);
 const targetJob=useMemo(()=>{
  if(!report)return null;
  try{return v5OptimizationJob(report);}catch{return null;}
 },[report]);
 const targetProfile=useMemo(()=>targetJob?emptyV5OptimizationProfile(targetJob):null,[targetJob]);
 const selectedWord=wordResumes.find(x=>x.id===selectedWordId);
 const isActive=!!taskId&&task?.status!=='COMPLETE'&&task?.status!=='CANCELLED'&&task?.status!=='ARCHIVED';
 const count=task?.qualified_reports||0;
 const journal=task?.research_journal?.length?task.research_journal:activityLog;
 const siriPhase=task?.status==='COMPLETE'||task?.status==='CANCELLED'||task?.status==='ARCHIVED'?'completed':
  connection==='retrying'?'paused':task?.stage==='PROFILE'?'analyzing':
  task?.stage==='SEARCH'?'exploring':'writing';
 const stage=v5StageText(task),milestones=v5WorkMilestones(task);
 const visibleActiveStep=milestones.findIndex(item=>item.active); // historic stepper highlights one dominant phase; reporting can overlap
 const canLeaveWord=()=>!(classicSkin?wordDirty:openPanel==='optimize'&&wordDirty)||window.confirm('当前 Word 优化中存在未保存的修改。继续切换将放弃本次未保存内容，确定继续吗？');
 const navigate=(delta:number)=>{
  const next=v5AdjacentJobUrl(reports,report?.source_url||null,delta);
  if(!next||next===report?.source_url||!canLeaveWord())return;
  focusAfterMoveRef.current=true;setSelectedReportId(next);setNewReportCount(0);
 };
 const onCardTouchEnd=(event:React.TouchEvent)=>{
  const start=swipeStart.current;swipeStart.current=null;
  if(!start||event.changedTouches.length!==1)return;
  const dx=event.changedTouches[0].clientX-start.x,dy=event.changedTouches[0].clientY-start.y;
  if(Math.abs(dx)<65||Math.abs(dy)>Math.abs(dx)*.7)return;
  navigate(dx<0?1:-1);
 };
 const keyboardNavigate=(event:React.KeyboardEvent)=>{
  if(event.key!=='ArrowLeft'&&event.key!=='ArrowRight')return;
  if((event.target as HTMLElement)?.closest('input,select,textarea,button,a,[contenteditable="true"]'))return;
  event.preventDefault();navigate(event.key==='ArrowRight'?1:-1);
 };
 const testsReady=ready?.enabled===true&&ready.readiness?.database===true&&
  ready.readiness?.provider===true&&ready.readiness?.encrypted_private_storage===true&&
  ready.readiness?.background_driver_ready===true;
 const refresh=async(id:string)=>{
  const data=await api<V5Task>('/task?id='+encodeURIComponent(id));
  if(currentTaskIdRef.current!==id)return data; // ignore responses from a previously selected task
  setTask(data);setConnection('live');
  if(data.qualified_reports>0&&!manuallySelectedView.current)setV5View('reports');
  setError(previous=>previous==='网络连接不稳定，正在重新获取已保存的进度。'?'':previous);
  const last=lastQualifiedRef.current;
  if(last?.taskId===id&&data.qualified_reports>last.count){
   setNewReportCount(v=>v+data.qualified_reports-last.count);
  }
  lastQualifiedRef.current={taskId:id,count:data.qualified_reports};
  if(data.last_event?.kind&&data.last_event.at){
   setActivityLog(prev=>prev.some(x=>x.at===data.last_event?.at&&x.kind===data.last_event?.kind)?prev:[data.last_event!,...prev].slice(0,6));
  }
  return data;
 };
 const checkReadiness=async()=>{
  setReadinessChecking(true);
  try{const response=await fetch('/api/match-v5/status',{cache:'no-store'});
   if(!response.ok)throw Error('暂时无法连接岗位匹配服务');
   setReady(await response.json() as Status);setReadinessError('');
  }catch(e){setReady(null);setReadinessError(e instanceof Error?e.message:'服务状态读取失败');}
  finally{setReadinessChecking(false);}
 };
 const activateTask=(id:string)=>{
  setClassicDialogOpen(true);
  currentTaskIdRef.current=id;lastQualifiedRef.current=null;
  setTaskId(id);setTask(null);setSelectedReportId(null);setOpenPanel(null);
  setReportFilter('');setSortMode('quality');setError('');
  setNewReportCount(0);setActivityLog([]);setConnection('connecting');
  manuallySelectedView.current=false;setV5View('explore');
 };
 useEffect(()=>{
  let closed=false;
  // Report history must stay available when paid AI or background workers are unavailable.
  void(async()=>{
   setReadinessChecking(true);
   try{
    const response=await fetch('/api/match-v5/status',{cache:'no-store'});
    if(!response.ok)throw Error('匹配服务暂时不可用');
    const status=await response.json() as Status;
    if(!closed){setReady(status);setReadinessError('');}
   }catch(e){
    if(!closed){setReady(null);setReadinessError(e instanceof Error?e.message:'服务状态读取失败');}
   }finally{if(!closed)setReadinessChecking(false);}
  })();
  if(!loggedIn)return()=>{closed=true;};
  void(async()=>{
   const [historyResult,archiveResult]=await Promise.allSettled([
    listAllV5TemporaryHistory(),
    listAllV5Archives()
   ]);
   if(closed)return;
   if(historyResult.status==='fulfilled')setHistory(historyResult.value||[]);
   if(archiveResult.status==='fulfilled')setArchives(archiveResult.value||[]);
   if(historyResult.status==='rejected'&&archiveResult.status==='rejected')
    setError('历史报告暂时无法读取，请检查网络连接后重试。');
   if(currentTaskIdRef.current)return;
   const requestedArchive=new URLSearchParams(window.location.search).get('archive');
   if(requestedArchive!==null){
    const known=archiveResult.status==='fulfilled'&&
     (archiveResult.value||[]).some(a=>a.task_id===requestedArchive);
    if(!known){setError('长期报告不存在、已删除或暂时无权访问。');return;}
    currentTaskIdRef.current=requestedArchive;setTaskId(requestedArchive);
    try{
     const saved=await api<{task_id:string;reports:V5Report[];research_journal?:V5Task['research_journal'];career_profile?:V5Task['career_profile']}>('/archive?id='+encodeURIComponent(requestedArchive));
     if(!closed&&currentTaskIdRef.current===requestedArchive){
      setTask({id:requestedArchive,status:'ARCHIVED',stage:'COMPLETE',target:20,
       candidates_found:saved.reports.length,jobs_reviewed:saved.reports.length,
       qualified_reports:saved.reports.length,search_rounds:0,reports:saved.reports,
       research_journal:saved.research_journal||[],career_profile:saved.career_profile||null});
      setV5View('reports');
     }
    }catch{
     if(!closed&&currentTaskIdRef.current===requestedArchive){
      currentTaskIdRef.current=null;setTaskId(null);
      setError('长期报告读取失败，请从“历史查找”重新打开。');
     }
    }
    return;
   }
   const requestedTask=new URLSearchParams(window.location.search).get('task');
   const knownTask=requestedTask&&historyResult.status==='fulfilled'&&
    (historyResult.value||[]).some(h=>h.task_id===requestedTask);
   const cached=knownTask?requestedTask:sessionStorage.getItem('hhba:v5-test-task-id');
   if(cached){
    currentTaskIdRef.current=cached;setTaskId(cached);
    try{
     const old=await api<V5Task>('/task?id='+encodeURIComponent(cached));
     if(!closed&&currentTaskIdRef.current===cached){
      setTask(old);lastQualifiedRef.current={taskId:cached,count:old.qualified_reports};
     }
     return;
    }catch{
     sessionStorage.removeItem('hhba:v5-test-task-id');
     if(currentTaskIdRef.current===cached){currentTaskIdRef.current=null;setTaskId(null);}
    }
   }
   const recent=historyResult.status==='fulfilled'?historyResult.value||[]:[];
   try{
    const active=await api<{task_id:string|null}>('/active');
    if(closed||currentTaskIdRef.current)return;
    const chosen=active.task_id||recent[0]?.task_id;
    if(!chosen)return;
    currentTaskIdRef.current=chosen;setTaskId(chosen);
    sessionStorage.setItem('hhba:v5-test-task-id',chosen);
    const old=await api<V5Task>('/task?id='+encodeURIComponent(chosen));
    if(!closed&&currentTaskIdRef.current===chosen){
     setTask(old);lastQualifiedRef.current={taskId:chosen,count:old.qualified_reports};
    }
   }catch{ /* Keep the history list available for manual retry. */ }
  })();
  return()=>{closed=true;};
 },[loggedIn]);
  useEffect(()=>{
   if(!loggedIn||!taskId||!['COMPLETE','CANCELLED'].includes(task?.status||''))return;
   let closed=false;
   const sync=async()=>{
    try{const value=await listAllV5Archives();if(!closed)setArchives(value||[]);}
    catch{/* Keep the existing report visible and manual save available. */}
   };
   void sync();const timer=window.setTimeout(()=>{void sync();},6000);
   return()=>{closed=true;window.clearTimeout(timer);};
  },[loggedIn,taskId,task?.status]);
  useEffect(()=>{
   if(!loggedIn||!isActive||!taskId)return;
  let closed=false,revision=-1,lastState='',lastPhase='',lastRecoveryAt=0;
  const controller=new AbortController();
  const tick=()=>{
   void refresh(taskId).then(data=>{
    if(closed||currentTaskIdRef.current!==taskId||data.status!=='RUNNING'||data.executing)return;
    // Only a truly idle, stale task is eligible. Recovery uses the same
    // paid task UUID and server-side D1 deduplication; never repay or restart
    // research in this browser. Failed recovery leaves normal polling intact.
    const lastDurableWork=Math.max(data.last_success_at_ms||0,data.timing?.started_at_ms||0);
    const now=Date.now();
    if(lastDurableWork>0&&now-lastDurableWork>=180000&&now-lastRecoveryAt>=180000){
     lastRecoveryAt=now;
     void api('/recover','POST',{task_id:taskId}).catch(()=>{});
    }
   }).catch(()=>{if(!closed&&currentTaskIdRef.current===taskId){setConnection('retrying');setError('网络连接不稳定，正在重新获取已保存的进度。');}});
  };
  const watch=async()=>{
   while(!closed){
    try{
     const cursor=new URLSearchParams({id:taskId,since:String(revision),state:lastState,phase:lastPhase});
     const response=await fetch('/api/match-v5/events?'+cursor.toString(),{
      method:'GET',cache:'no-store',signal:controller.signal,
      headers:{Authorization:'Bearer '+auth(),Accept:'text/event-stream'}
     });
     if(!response.ok||!response.body)throw Error('V5_EVENTS_UNAVAILABLE');
     if(!closed)setConnection('live');
     const reader=response.body.getReader(),decoder=new TextDecoder();
     let buffer='';
     while(!closed){
      const chunk=await reader.read();if(chunk.done)break;
      buffer+=decoder.decode(chunk.value,{stream:true});
      let index;
      while((index=buffer.indexOf('\n\n'))>=0){
       const frame=buffer.slice(0,index);buffer=buffer.slice(index+2);
       const dataLine=frame.split('\n').find(x=>x.startsWith('data: '));
       if(!dataLine||!frame.includes('event: progress'))continue;
       const event=JSON.parse(dataLine.slice(6)) as {revision:number;state:string;phase:string};
       if(!Number.isSafeInteger(event.revision))continue;
       revision=event.revision;lastState=event.state;lastPhase=event.phase;
       tick(); // the full report is retrieved only after its encrypted commit
      }
     }
    }catch{
     if(!closed){setConnection('retrying');tick();} // safe fallback
     if(!closed)await new Promise(resolve=>window.setTimeout(resolve,4000));
    }
   }
  };
  tick();void watch();
  const safety=window.setInterval(tick,30000);
  return()=>{closed=true;controller.abort();window.clearInterval(safety);};
 },[loggedIn,isActive,taskId]);
 useEffect(()=>{
  if(!loggedIn)return;
  let closed=false;
  void listPrivateResumes().then(items=>{
   if(closed)return;
   setSavedResumes(items);
   const docs=items.filter(x=>/\.docx$/i.test(x.name));
   setWordResumes(docs);
   setSelectedWordId(old=>docs.some(x=>x.id===old)?old:docs[0]?.id||'');
   // Existing links from the private resume vault keep their selected source.
   const requested=new URLSearchParams(window.location.search).get('resume');
   const fromVault=requested&&items.find(item=>item.id===requested);
   if(fromVault)void chooseSavedResume(fromVault);
  }).catch(()=>{if(!closed)setWordResumes([]);});
  return()=>{closed=true;};
 },[loggedIn]);

 const chooseSavedResume=async(item:PrivateResume)=>{
  setBusy(true);setError('');
  try{
   const contents=await fetchPrivateResumeForLocalReview(item);
   const mime=/\.pdf$/i.test(item.name)?'application/pdf':'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
   const file=new File([contents],item.name,{type:mime});
   const text=await extractResumeTextLocally(file);
   setResume(redactResumeTextLocally(text));setFileName(item.name);setSelectedResumeId(item.id);
   if(/\.docx$/i.test(item.name))setSelectedWordId(item.id);
  }catch(e){setError(e instanceof Error?e.message:'读取已保存简历失败');}
  finally{setBusy(false);}
 };
 const loadFile=async(file:File)=>{
  setBusy(true);setError('');
  try{
   if(!/\.(pdf|docx)$/i.test(file.name))throw Error('请选择 PDF 或 DOCX 简历。');
   const text=await extractResumeTextLocally(file);
   setResume(redactResumeTextLocally(text));setFileName(file.name);setSelectedResumeId(null);
  }catch(x){setError(x instanceof Error?x.message:'文件解析失败，可以直接粘贴简历文字');}
  finally{setBusy(false);}
 };
 const selectFile=async(e:ChangeEvent<HTMLInputElement>)=>{
  const file=e.target.files?.[0];e.target.value='';
  if(file)await loadFile(file);
 };
 useEffect(()=>{
  if(!loggedIn||new URLSearchParams(window.location.search).get('opcpay_return')!=='1')return;
  let cancelled=false;
  setPaymentOpen(true);setPaymentNotice('已返回 HHBA。付款以服务端查询到的权益为准，请点击核验。');
  void getHHBAPaymentState().then(state=>{
   if(cancelled)return;
   setPaymentState(state);
   const action=state.pending_purchase?.action_id||stableId(paidPurchaseKey);
   setPaymentAction(action);setPaymentUrl(state.pending_purchase?.purchase_url||'');
  }).catch(()=>{});
  return()=>{cancelled=true;};
 },[loggedIn,paidPurchaseKey]);
 const beginPurchase=async()=>{
  if(paymentBusy)return;
  setPaymentBusy(true);setPaymentNotice('');
  const id=paymentAction||stableId(paidPurchaseKey);
  setPaymentAction(id);
  try{
   const r=await openHHBAPurchase(id);
   if(r.status==='READY'&&r.purchase_url){
    setPaymentUrl(r.purchase_url);
    setPaymentNotice('已生成支付宝入口。请点击下方按钮，在新窗口完成付款。');
   }else setPaymentNotice('订单恢复中，请不要重复下单。');
  }catch(e){
   setPaymentNotice(e instanceof Error?e.message:'创建支付入口失败。');
   // Recover a previous payment intent rather than issuing another order.
   try{
    const state=await getHHBAPaymentState();setPaymentState(state);
    if(state.pending_purchase?.action_id){
     setPaymentAction(state.pending_purchase.action_id);
     setPaymentUrl(state.pending_purchase.purchase_url||'');
    }
   }catch{}
  }finally{setPaymentBusy(false);}
 };
 const recheckPayment=async()=>{
  if(paymentBusy)return;
  setPaymentBusy(true);setPaymentNotice('');
  try{
   if(paymentAction)await queryHHBAPaymentTransaction(paymentAction).catch(()=>null);
   const state=await getHHBAPaymentState();setPaymentState(state);
   if(state.recovery_task_id||(state.access?.allowed&&state.access.remaining>=1)){
    if(state.recovery_task_id)stableId(paidIntentKey,state.recovery_task_id);
    setPaymentOpen(false);setPaymentBusy(false);
    void start();return;
   }
   setPaymentNotice('目前尚未查询到可用匹配额度。如已完成支付宝付款，请稍后再核验，不需要重复付款。');
  }catch(e){setPaymentNotice(e instanceof Error?e.message:'权益查询暂不可用。');}
  finally{setPaymentBusy(false);}
 };
 const start=async()=>{
  if(!loggedIn||!testsReady)return;
  if(!consent){setError('请先同意 AI 简历分析和岗位匹配。');return;}
  if(resume.replace(/\s/g,'').length<40){setError('请先上传可读取的简历，或粘贴至少40字的经历内容。');return;}
   if(resume.length>MAX_V5_RESUME_LENGTH){setError('V5_RESUME_TOO_LONG');return;}
  setBusy(true);setError('');
  try{
   const entitlement=await getHHBAPaymentState();
   setPaymentState(entitlement);
   if(entitlement.enabled&&!entitlement.recovery_task_id&&
      !(entitlement.access?.allowed&&entitlement.access.remaining>=1)){
    setPaymentAction(entitlement.pending_purchase?.action_id||stableId(paidPurchaseKey));
    setPaymentUrl(entitlement.pending_purchase?.purchase_url||'');
    setPaymentNotice('');
    setPaymentOpen(true);
    return;
   }
   // Never consume at the client. The V5 backend confirms the same single
   // provider quota before creating any executable background task.
   const matchIntent=entitlement.enabled?
    stableId(paidIntentKey,entitlement.recovery_task_id):undefined;
   const result=await api<{task_id:string;background_scheduled:boolean;auto_archive_authorized?:boolean}>('/start','POST',{
    resume_text:resume,role,city,consent:true,recovery_consent:true,archive_consent:archiveConsent,
    ...(matchIntent?{match_intent_id:matchIntent}:{})
   });
   // A new purchase must use a fresh action ID once the previous paid
   // match has started; otherwise repeat buyers hit PAYMENT_ORDER_COMPLETED.
   try{sessionStorage.removeItem(paidIntentKey);sessionStorage.removeItem(paidPurchaseKey);}catch{}
   setPaymentAction('');setPaymentUrl('');
   sessionStorage.setItem('hhba:v5-test-task-id',result.task_id);
   activateTask(result.task_id);
   if(!result.background_scheduled)setError('任务已保存，但后台执行器没有确认启动，请检查当前任务状态。');
   else if(archiveConsent&&!result.auto_archive_authorized)setError('已恢复原先正在运行的任务，但原任务未授权自动归档；完成后请手动点击“保存到我的报告”。');
   void refresh(result.task_id).catch(()=>{});
   void listAllV5TemporaryHistory().then(x=>setHistory(x||[])).catch(()=>{});
  }catch(e){
   const code=e instanceof Error?e.message:'';
   if(code==='PAYMENT_PURCHASE_REQUIRED'||code==='PAYMENT_MATCH_RECOVERY_REQUIRED'){
    if(code==='PAYMENT_PURCHASE_REQUIRED')try{sessionStorage.removeItem(paidIntentKey);}catch{}
    try{
     const state=await getHHBAPaymentState();setPaymentState(state);
     if(state.recovery_task_id)stableId(paidIntentKey,state.recovery_task_id);
     setPaymentAction(state.pending_purchase?.action_id||stableId(paidPurchaseKey));
     setPaymentUrl(state.pending_purchase?.purchase_url||'');setPaymentOpen(true);
    }catch{setError('付款权益暂未确认，请恢复网络后重试。');}
   }else setError(code==='PAYMENT_CONSUMPTION_PENDING'?
    '额度核销正在确认中。重试时会继续使用同一次任务，不会额外扣费。':
    code==='PAYMENT_ACTIVATION_NOT_READY'?'收款系统正在启用，请稍后再试。':
    code==='V5_QUEUE_BUSY'?'目前正在研究的任务较多，请稍后重试。本次没有扣除您的匹配额度。':
    code||'启动失败');
  }finally{setBusy(false);}
 };
 const cancel=async(confirmFirst=true)=>{
  if(!taskId||busy||(confirmFirst&&!window.confirm('停止当前后台研究？已完成的匹配报告将加密保留，在保存期限内仍可查看。')))return;
  setBusy(true);setError('');
  try{
   const stopped=await api<{warning?:string;auto_archive_saved?:boolean}>('/cancel','POST',{task_id:taskId});
    await refresh(taskId);
    if(stopped.warning==='V5_ARCHIVE_RETRY')setError('任务已停止，但长期报告保存暂未完成，请点击“保存到我的报告”重试。');
    else if(stopped.auto_archive_saved)void listAllV5Archives().then(x=>setArchives(x||[])).catch(()=>{});
  }catch(e){setError(e instanceof Error?e.message:'终止失败');}
  finally{setBusy(false);}
 };
 const viewArchive=async(id:string)=>{
  if(!canLeaveWord())return;
  sessionStorage.removeItem('hhba:v5-test-task-id');
  activateTask(id);setBusy(true);setError('');
  try{
   const saved=await api<{task_id:string;reports:V5Report[];research_journal?:V5Task['research_journal'];career_profile?:V5Task['career_profile']}>('/archive?id='+encodeURIComponent(id));
   if(currentTaskIdRef.current!==id)return;
   setTask({id,status:'ARCHIVED',stage:'COMPLETE',target:20,
    candidates_found:saved.reports.length,jobs_reviewed:saved.reports.length,
    qualified_reports:saved.reports.length,search_rounds:0,reports:saved.reports,
    research_journal:saved.research_journal||[],career_profile:saved.career_profile||null});
   setV5View('reports');
  }catch(e){setError(e instanceof Error?e.message:'归档报告读取失败');}
  finally{setBusy(false);}
 };
 const saveArchive=async()=>{
  if(!taskId||busy||!task?.reports?.length||isActive||
   !window.confirm('单独授权将本次已完成的岗位报告、职业画像、真实研究动态和简历经历引文加密保存到个人账户，直到你主动删除；不保存原简历全文。确定归档？'))return;
  setBusy(true);setError('');
  try{
   await api('/archive','POST',{task_id:taskId,archive_consent:true});
   const stored=await listAllV5Archives();
   setArchives(stored||[]);
  }catch(e){setError(e instanceof Error?e.message:'加密归档失败');}
  finally{setBusy(false);}
 };
 const remove=async()=>{
  if(!taskId||busy||!canLeaveWord()||!window.confirm('永久删除本次简历、岗位报告和研究状态？此操作无法恢复。'))return;
  setBusy(true);setError('');
  try{
   if(task?.status==='ARCHIVED')await api('/archive/delete','POST',{task_id:taskId});
   else await api('/delete','POST',{task_id:taskId});
   const remaining=history.filter(x=>x.task_id!==taskId);setHistory(remaining);
   setArchives(old=>old.filter(x=>x.task_id!==taskId));
   currentTaskIdRef.current=null;lastQualifiedRef.current=null;sessionStorage.removeItem('hhba:v5-test-task-id');setTask(null);setTaskId(null);setSelectedReportId(null);setOpenPanel(null);
  }catch(e){const code=e instanceof Error?e.message:'';setError(code==='V5_TASK_BUSY'?'后台请求还在结束中，请稍后再试永久删除。':code||'永久删除失败');}
  finally{setBusy(false);}
 };
 const completion=useMemo(()=>Math.min(100,Math.round(count/20*100)),[count]);
 // The public candidate route uses V4's existing design and report/Word
 // components, while all task ownership, background SSE and archival still
 // come from this V5 controller. Internal /candidate/v5-test keeps the
 // original V5 diagnostic workspace until compatibility QA is complete.
 if(classicSkin&&taskId){
  const reportSnapshot={
   matches:classicPresentation.jobs,
   profile:classicPresentation.profile,
   disclaimer:'岗位研究与匹配分仅供参考；投递条件以招聘来源为准。'
  };
  const active=task?.status==='RUNNING'||!task;
  const saved=task?.status==='ARCHIVED'||archives.some(x=>x.task_id===taskId);
  const availableToArchive=!!task?.reports?.length&&!active&&!saved;
  const canNew=task&&task.status!=='RUNNING';
  const label=task?.status==='ARCHIVED'?'已长期保存':task?.status==='COMPLETE'?'研究已完成':
   task?.status==='CANCELLED'?'研究已停止':'后台研究正在进行';
  return <Shell user={user}>
   <main className="hhba-ai-page hhba-v5-v4-surface hhba-v5-resume-workspace">
    <nav className="hhba-ai-breadcrumb"><a href="/candidate/account"><ArrowLeft size={15}/> 工作台</a>
     <span>/</span><strong>简历智能匹配</strong></nav>
    <div className="hhba-ai-hero">
     <div className="hhba-ai-kicker"><BriefcaseBusiness size={16}/> 汇方职场 · HHBA · AI JOB MATCH</div>
     <h1>你的未来，不止于此</h1>
     <p>你的职业研究已经保留在个人账户中。可以随时打开研究窗口，查看 V5 已完成的报告。</p>
    </div>
    {error&&<p className="hhba-ai-error" role="alert"><XCircle size={17}/>{friendlyError(error)}</p>}
    <section className="hhba-v5-classic-status" aria-label="岗位研究任务">
     <div className="hhba-v5-classic-status-top">
      <div><span className={'hhba-v5-classic-status-bullet'+(active?' is-running':'')}/>
       <strong>{label}</strong></div>
      <span>完整报告 <b>{task?.qualified_reports??'—'}</b> / 20</span>
     </div>
     <div className="hhba-v5-classic-meter" role="progressbar" aria-label="已完成报告"
      aria-valuenow={Math.min(20,task?.qualified_reports||0)} aria-valuemin={0} aria-valuemax={20}>
      <span style={{width:Math.min(100,(task?.qualified_reports||0)*5)+'%'}}/>
     </div>
     <p>{task?.last_event?.kind?v5EventText(task.last_event):
      active?'后台持续执行。关闭研究窗口不会终止任务，重新进入后可恢复进度。':'研究记录已经保存。'}</p>
     <div className="hhba-v5-classic-actions">
      <button type="button" className="hhba-v5-classic-primary" onClick={()=>setClassicDialogOpen(true)}>
       <FileText size={17}/> {classicDialogOpen?'正在查看研究窗口':'打开研究报告'} <ArrowRight size={16}/>
      </button>
      {availableToArchive&&<button type="button" disabled={busy} onClick={()=>{void saveArchive();}}>
       <BookmarkCheck size={16}/> 保存到我的报告
      </button>}
      {canNew&&<button type="button" disabled={busy} onClick={()=>{
       if(!canLeaveWord())return;
       currentTaskIdRef.current=null;lastQualifiedRef.current=null;
       sessionStorage.removeItem('hhba:v5-test-task-id');setTaskId(null);
       setTask(null);setClassicDialogOpen(true);setResume('');setFileName('');
       setSelectedResumeId(null);
      }}>开始新匹配</button>}
      {!active&&<button type="button" disabled={busy} onClick={()=>{void remove();}}>
       永久删除本次研究
      </button>}
     </div>
     {classicPresentation.omitted>0&&<p role="status" className="hhba-v5-classic-warning">
      {classicPresentation.omitted} 份保存的报告信息还不满足完整卡片展示条件，系统不会补造缺失的职位证据。
     </p>}
     <div className="hhba-v5-classic-word-selector">
      <label htmlFor="hhba-v5-classic-word">优化简历使用的原 Word</label>
      {wordResumes.some(x=>/\.docx$/i.test(x.name))?
       <select id="hhba-v5-classic-word" value={selectedWordId} onChange={e=>{
        if(canLeaveWord())setSelectedWordId(e.target.value);
       }}>
        <option value="">请选择已保存的 DOCX</option>
        {wordResumes.filter(x=>/\.docx$/i.test(x.name)).map(x=>
         <option key={x.id} value={x.id}>{x.name}</option>)}
       </select>:
       <p>请先在<a href="/candidate/account/resume">我的简历</a>中保存原 DOCX，再针对岗位进行保留格式的优化。</p>}
     </div>
    </section>
    {history.length>0&&<details className="hhba-v5-classic-history">
     <summary>最近研究任务 · {history.length}</summary>
     {history.map(row=><button key={row.task_id} type="button" disabled={busy}
      onClick={()=>{
       if(!canLeaveWord())return;
       activateTask(row.task_id);
       sessionStorage.setItem('hhba:v5-test-task-id',row.task_id);
       void refresh(row.task_id).catch(e=>setError(e instanceof Error?e.message:'读取历史失败'));
      }}>{new Date(row.updated_at_ms).toLocaleDateString('zh-CN')} · {row.state==='RUNNING'?'研究中':row.state==='COMPLETE'?'已完成':'已停止'}</button>)}
    </details>}
    {archives.length>0&&<details className="hhba-v5-classic-history">
     <summary>长期保存的报告 · {archives.length}</summary>
     {archives.map(row=><button key={row.task_id} type="button" disabled={busy}
      onClick={()=>{void viewArchive(row.task_id);}}>查看 {row.report_count} 份已存报告</button>)}
    </details>}
    {classicDialogOpen&&<CandidateMatchNativeDialog
     result={reportSnapshot}
     researchReport={classicPresentation.researchReport}
     researchJobs={classicPresentation.jobs}
     pending={active}
     taskFailed={!!task?.last_error_code&&active}
     progressStage={classicPresentation.progressStage}
     progressActivity={task?.last_event?.kind?{
      stage:classicPresentation.progressStage,
      message:v5EventText(task.last_event),
      candidate_links:task?.candidates_found||0
     }:undefined}
     sourceText={resume||undefined}
     sourceResume={classicWord}
     onOptimizationDirtyChange={setWordDirty}
     accountScope={String(user?.id||'')}
     initialMinimized={false}
     onClose={()=>setClassicDialogOpen(false)}
     onTerminate={()=>{void cancel(false);}}
     onRetryFailedTask={task?.status==='RUNNING'&&task.last_error_code?()=>{
      void api('/step','POST',{task_id:taskId}).then(()=>refresh(taskId))
       .catch(e=>setError(e instanceof Error?e.message:'任务恢复失败'));
     }:undefined}/>}
   </main>
  </Shell>;
 }
 return <Shell user={user}>
  <main className={'v5-page'+(classicSkin?' hhba-ai-page hhba-v5-v4-surface':'')}>
   <nav className="v5-topline" aria-label="页面导航">
    <a className="v5-back" href="/candidate/account"><ArrowLeft size={15}/> 工作台</a>
    <span className="v5-crumb-separator">/</span>
    <strong>简历智能匹配</strong>
   </nav>
   <header className={'v5-hero'+(taskId?' v5-hero-compact':'')}>
    <div className="v5-hero-kicker"><BriefcaseBusiness size={16}/> 汇方职场 · HHBA · AI JOB MATCH</div>
    <h1>{taskId?'我的岗位研究工作台':'上传简历，寻找合适岗位。'}</h1>
    {!taskId?<p>HHBA 将结合你的简历与公开岗位，为你生成个性化推荐。</p>:null}
   </header>
   {!loggedIn?<section className="v5-panel v5-upload-panel">
    <h2 className="v5-field-heading">先登录求职者账号</h2>
    <p className="v5-field-help">研究任务、已保存报告和简历文件仅对当前账号开放。</p>
    <a className="v5-primary" href="/candidate/login?next=%2Fcandidate%2Fmatch">前往登录 <ArrowRight size={16}/></a>
   </section>:<div className="v5-workspace">
    {!testsReady?<section className="v5-service-banner" role="status">
     <LockKeyhole size={19} aria-hidden="true"/>
     <div className="v5-service-body">
      <strong>{readinessChecking?'正在检查岗位智能匹配服务…':'岗位智能匹配服务暂未就绪。'}</strong>
      <p>新匹配暂时无法开始；已保存的报告和个人简历仍可查看，不会因此被清空。</p>
      {readinessError&&!readinessChecking?<p className="v5-service-detail">{readinessError}</p>:null}
      <button type="button" className="v5-secondary" disabled={readinessChecking} onClick={()=>{void checkReadiness();}}>
       <RefreshCw size={14}/> 重新检测服务状态
      </button>
      {!readinessChecking?<a className="v5-secondary" href="/candidate/match-legacy">旧版匹配应急入口</a>:null}
     </div>
    </section>:null}
    {error?<p className="v5-error" role="alert">{friendlyError(error)}</p>:null}
    {taskId?<section className="v5-intelligence-stage" aria-label="HHBA 职业研究工作区">
     <HHBASiriReferenceOrb taskId={taskId} completedReports={count}
      phase={siriPhase} active={isActive&&connection!=='retrying'}/>
     <div className="v5-intelligence-caption">
      <span>HHBA · AI CAREER INTELLIGENCE</span>
      <h2>{stage}</h2>
      <p>真实完成报告 {count} / 20 {count===21?'· 多交付一份完整报告':''}</p>
      <div className="v5-intelligence-meter" role="progressbar" aria-label="报告交付进度"
       aria-valuemin={0} aria-valuemax={20} aria-valuenow={Math.min(20,count)}>
       <span style={{width:Math.min(100,count*5)+'%'}}/>
      </div>
     </div>
     <nav className="v5-research-tabs" role="tablist" aria-label="职业研究阶段">
      {([{id:'portrait',label:'职业画像'},{id:'explore',label:'机会探索'},
       {id:'reports',label:'研究报告'}] as const).map(item=>
       <button key={item.id} type="button" role="tab"
        aria-selected={v5View===item.id}
        className={v5View===item.id?'is-selected':''}
        onClick={()=>{if(!canLeaveWord())return;manuallySelectedView.current=true;setV5View(item.id);}}>
        {item.label}{item.id==='reports'&&count>0?<span>{count}</span>:null}
       </button>)}
     </nav>
     {isActive&&v5View!=='explore'?<button type="button" className="v5-secondary v5-intelligence-stop" disabled={busy}
      onClick={()=>{void cancel();}}><XCircle size={14}/> 停止并保留当前报告</button>:null}
    </section>:null}
    {taskId&&v5View==='portrait'?<section className="v5-panel v5-portrait-panel" aria-label="职业画像">
     <h2>职业画像 · 依据你的真实简历</h2>
     {task?.career_profile?<div className="v5-portrait-content">
      <p>{task.career_profile.career_summary||'职业画像正在完善。'}</p>
      <h3>可迁移的专业技能</h3>
      <div className="v5-portrait-pills">{(task.career_profile.skills||[]).map((x,i)=><span key={i}>{x}</span>)}</div>
      <h3>重点职业方向</h3>
      <div className="v5-portrait-pills">{(task.career_profile.role_directions||[]).map((x,i)=><span key={i}>{x}</span>)}</div>
      <h3>已识别的行业经历</h3>
      <p>{(task.career_profile.industry_experience||[]).join(' · ')||'未形成可核实的行业总结'}</p>
     </div>:<p role="status">正在依据完整简历提取职业画像；仅展示已保存的分析结果。</p>}
    </section>:null}
    {!taskId?<div className="v5-onboarding hhba-ai-layout">
     <section className="v5-panel v5-upload-panel hhba-ai-upload" aria-label="开始匹配">
      <header className="v5-upload-heading">
       <h2 className="v5-field-heading"><FileUp size={20}/> 1. 上传简历</h2>
       <p className="v5-field-help">支持 Word（DOCX）和 PDF 文件。</p>
      </header>
      {savedResumes.length>0?<details className="v5-saved-resume">
       <summary className="v5-saved-summary">
        <FileText size={18} aria-hidden="true"/>
        <span><strong>从「我的简历」中选择</strong>
         <small>{selectedResumeId&&savedResumes.some(item=>item.id===selectedResumeId)
          ?'已选择：'+savedResumes.find(item=>item.id===selectedResumeId)!.name
          :'已保存 '+savedResumes.length+' 份简历 · 点击展开'}</small>
        </span>
        <ChevronDown size={18} className="v5-saved-chevron" aria-hidden="true"/>
       </summary>
       <div className="v5-saved-list">
        {savedResumes.map(item=><button className={'v5-saved-item'+(selectedResumeId===item.id?' is-selected':'')}
         type="button" key={item.id} disabled={busy} onClick={()=>{void chooseSavedResume(item);}}>
         <FileText size={15} aria-hidden="true"/>{item.name}
        </button>)}
       </div>
      </details>:null}
      <label className={'v5-dropzone hhba-ai-drop'+(dragging?' is-dragging':'')}
       onDragOver={event=>{event.preventDefault();if(!busy)setDragging(true);}}
       onDragLeave={event=>{event.preventDefault();setDragging(false);}}
       onDrop={event=>{
        event.preventDefault();setDragging(false);
        if(!busy&&event.dataTransfer.files?.[0])void loadFile(event.dataTransfer.files[0]);
       }}>
       <FileText size={26} aria-hidden="true"/>
       <strong>{fileName||'点击选择文件，或将简历拖到这里'}</strong>
       <small>{resume?'已读取简历文字 · 可核对后开始':'PDF 或 DOCX'}</small>
       <input className="v5-hidden-input" type="file" accept=".pdf,.docx" disabled={busy}
        onChange={e=>{void selectFile(e);}}/>
      </label>
      <details className="v5-secondary-details">
       <summary>{resume?'核对本次识别到的简历内容（'+resume.length+' 字，可修改）':'没有文件？也可以粘贴简历文字'}</summary>
       <textarea className="v5-textarea" aria-label="简历文字" value={resume}
        onChange={e=>{setResume(e.target.value);if(fileName)setFileName('');setSelectedResumeId(null);}}
        placeholder="粘贴完整工作经历、项目经历和技能信息"/>
       {resume.length>MAX_V5_RESUME_LENGTH?<p className="v5-error" role="alert">已识别 {resume.length.toLocaleString('zh-CN')} 字，超过当前 120,000 字完整分析容量。系统不会静默舍弃后半段内容，请先核对或精简。</p>:null}
      </details>
      <header className="v5-section-title">
       <h2>2. 选择工作方向</h2>
       <p>可选填目标方向；不填写时，AI 会根据简历为你研究岗位。</p>
      </header>
      <div className="v5-field-grid">
       <label className="v5-field">意向岗位（可选）
        <input value={role} onChange={e=>setRole(e.target.value)} placeholder="如：区域督导"/>
       </label>
       <label className="v5-field">意向城市（可选）
        <input value={city} onChange={e=>setCity(e.target.value)} placeholder="如：济南 / 全国"/>
       </label>
      </div>
      <header className="v5-section-title">
       <h2>3. 确认 AI 分析与隐私</h2>
      </header>
      <label className="v5-consent">
       <input type="checkbox" checked={consent} onChange={e=>setConsent(e.target.checked)}/>
       <span>我已阅读并同意 <a href="/privacy" target="_blank" rel="noopener noreferrer">《隐私政策》</a>，授权 AI 简历分析、岗位匹配和加密保存执行状态以恢复任务。</span>
      </label>
       <label className="v5-consent">
        <input type="checkbox" checked={archiveConsent} onChange={e=>setArchiveConsent(e.target.checked)}/>
        <span>可选：我单独授权本次匹配结束或主动停止后，将已完成报告、职业画像、真实研究记录及简历经历引文加密长期保存至个人账户，直到主动删除；不包含原简历全文。不勾选仅临时保存约 23 小时。</span>
       </label>
      <button className="v5-primary v5-primary-wide hhba-ai-submit" type="button" disabled={busy||!testsReady||!consent||resume.replace(/\s/g,'').length<40||resume.length>MAX_V5_RESUME_LENGTH}
       onClick={()=>{void start();}}>
       {busy?'正在读取或启动任务…':!testsReady?'匹配服务暂未就绪':'开始智能匹配'} <ArrowRight size={17}/>
      </button>
     </section>
     <aside className="v5-aside hhba-ai-aside" aria-label="服务说明">
      <div className="v5-panel v5-aside-card hhba-ai-aside-card">
       <h2>只需三步</h2>
       <ol className="v5-legacy-steps">
        <li>上传简历</li>
        <li>智能匹配为你寻找岗位</li>
        <li>查看岗位链接和匹配依据</li>
       </ol>
      </div>
      <p className="v5-aside-footnote">AI 参考岗位要求均会注明，实际招聘条件请以来源网页为准。</p>
     </aside>
    </div>:v5View==='explore'?<section className="v5-panel v5-task-summary v5-classic-research" aria-label="当前研究进度">
     <header className="v5-classic-research-heading">
      <span className="v5-classic-research-symbol"><BriefcaseBusiness size={21} aria-hidden="true"/></span>
      <div className="v5-classic-research-heading-copy">
       <span className="v5-kicker">汇方职场 · HHBA · AI JOB MATCH</span>
       <h2 aria-live="polite">{stage}</h2>
       <p className="v5-task-sub">{task?.status==='COMPLETE'?'岗位匹配研究已完成，报告可以逐份查看。':
        task?.status==='ARCHIVED'?'这里是你已长期保存的岗位研究报告。':
        task?.status==='CANCELLED'?'研究已停止，已经完成的报告仍可查看。':
        '正在依据你的真实简历研究岗位。后台持续执行，离开页面不会停止研究。'}</p>
      </div>
      {isActive?<button className="v5-secondary v5-classic-research-stop" type="button" disabled={busy}
       onClick={()=>{void cancel();}}><XCircle size={15}/> 停止并保留报告</button>:
       <div className="v5-classic-research-actions">
        {count>0&&task?.status!=='ARCHIVED'&&!archives.some(a=>a.task_id===taskId)?
         <button className="v5-secondary" type="button" disabled={busy} onClick={()=>{void saveArchive();}}>
          <BookmarkCheck size={15}/> 保存到我的报告
         </button>:null}
        <button className="v5-secondary" type="button" disabled={busy} onClick={()=>{
         if(!canLeaveWord())return;
         currentTaskIdRef.current=null;lastQualifiedRef.current=null;
         sessionStorage.removeItem('hhba:v5-test-task-id');
         setTaskId(null);setTask(null);setSelectedReportId(null);setOpenPanel(null);
        }}>开始新任务</button>
       </div>}
     </header>
     <ol className="v5-classic-research-steps" aria-label="匹配进度">
      {milestones.map((item,index)=><li key={item.label} className={'v5-classic-research-step'+(item.done?' is-done':'')+(index===visibleActiveStep?' is-active':'')}
       aria-current={index===visibleActiveStep?'step':undefined}>
       <span className="v5-classic-research-step-number">{item.done?<CheckCircle2 size={15}/>:index+1}</span>
       <strong>{item.label}</strong>
      </li>)}
     </ol>
     <div className="v5-classic-research-now" role="status" aria-live="polite">
      <span className="v5-classic-research-now-icon">
       {isActive?<LoaderCircle size={20} className="v5-classic-research-spinner" aria-hidden="true"/>:
        <CheckCircle2 size={20} aria-hidden="true"/>}
      </span>
      <div className="v5-classic-research-now-copy">
       <strong>{stage}</strong>
       <p>{task?.last_event?.kind?v5EventText(task.last_event):
        task?.status==='COMPLETE'?'已完成的报告都保留在当前任务中。':
        task?.status==='CANCELLED'?'任务已经停止，可以查看历史报告。':
        '正在等待后台记录下一条研究进展。'}</p>
       {task?.last_event?.at?<small>最近进展 · {new Date(task.last_event.at).toLocaleTimeString('zh-CN')}</small>:null}
      </div>
      {isActive?<span className={'v5-classic-research-connection'+(connection==='retrying'?' is-retrying':'')}>
       {connection==='retrying'?'连接恢复中…':connection==='live'?'已同步':'连接中…'}
      </span>:null}
     </div>
     <div className="v5-classic-research-output">
      <div className="v5-classic-research-output-heading">
       <span>已完成的岗位匹配报告</span>
       <strong><span aria-live="polite">{task?count:'—'}</span><small> / 20</small></strong>
      </div>
      <div className="v5-classic-research-rail" role="progressbar" aria-label="完整匹配报告进度"
       aria-valuenow={task?count:undefined} aria-valuemin={0} aria-valuemax={Math.max(20,count)}>
       <span style={{width:completion+'%'}}/>
      </div>
      <div className="v5-classic-research-facts">
       <span>已发现岗位 <strong>{task?.candidates_found||0}</strong></span>
       <span>已研究 <strong>{task?.jobs_reviewed||0}</strong></span>
       <span>研究轮次 <strong>{task?.search_rounds||0}</strong></span>
       {task?.timing?.first_report_elapsed_ms!=null?<span>首份报告 <strong>{friendlyDuration(task.timing.first_report_elapsed_ms)}</strong></span>:null}
      </div>
     </div>
     {isActive&&(task?.research_candidates||[]).length>0?<div className="v5-live-leads" aria-label="实时发现的未核实岗位线索">
      <strong className="v5-live-leads-title">正在逐条研究的岗位线索</strong>
      <ul>{task!.research_candidates!.map((lead,index)=><li key={lead.company+lead.title+index}>
       <span>{lead.company} · {lead.title}</span>
       <small>{lead.location} · {lead.provisional?'等待本轮研究确认':'已发现，正在生成报告'}</small>
      </li>)}</ul>
      <p>仅为来源线索，不代表已核实企业招聘要求；完整报告完成后才纳入正式结果。</p>
     </div>:null}
     {journal.length>0?<details className="v5-activity-history v5-classic-research-journal" open>
      <summary>已保存的真实研究动态（{journal.length} 条，重新打开仍可查看）</summary>
      <ol>{journal.slice().reverse().map((event,index)=><li key={event.kind+':'+event.at+':'+index}>
       <time>{new Date(event.at).toLocaleString('zh-CN')}</time> · {v5EventText(event)}
       {event.company?<small> · {event.company} · {event.title||''}</small>:null}
      </li>)}</ol>
     </details>:null}
     {task?.last_error_code?<div className="v5-state-alert" role="status">
      岗位研究曾遇到异常，已保存的报告仍可查看。
      {task.failure_streak?' 已记录重试 '+task.failure_streak+' 次。':''}
     </div>:null}
     <div className="v5-classic-research-footer">
      <p>仅显示实际保存的研究进展；网络中断后可重新打开任务。临时保存与长期归档是两种不同的保存状态。</p>
      <details className="v5-task-tools">
       <summary>任务管理与技术指标</summary>
       <div className="v5-task-tools-inner">
        <span className="v5-task-sub">公开线索复用 {task?.public_assets_reused||0}</span>
        <span className="v5-task-sub">模型 Token {((task?.model_usage?.input_tokens||0)+(task?.model_usage?.output_tokens||0)).toLocaleString('zh-CN')}</span>
        <span className="v5-task-sub">可复用缓存输入 Token {task?.model_usage?.cache_usage_reported_calls?(task?.model_usage?.cached_input_tokens||0).toLocaleString('zh-CN'):'中转服务尚未提供明细'}</span>
        <span className="v5-task-sub">已恢复异常 {task?.recovery?.recovered_steps||0} 次</span>
        {task?.timing?.total_elapsed_ms!=null?<span className="v5-task-sub">完成耗时 {friendlyDuration(task.timing.total_elapsed_ms)}</span>:null}
        <button className="v5-secondary v5-danger-link" type="button" disabled={busy} onClick={()=>{void remove();}}>永久删除资料</button>
       </div>
      </details>
     </div>
    </section>:null}
    {archives.length>0?<details className="v5-panel v5-history">
     <summary>我的长期匹配报告 · {archives.length} 项</summary>
     <div className="v5-history-body">
      {archives.map(row=><button key={row.task_id} type="button" className="v5-saved-item" disabled={busy}
       onClick={()=>{void viewArchive(row.task_id);}}>
       {new Date(row.archived_at_ms).toLocaleDateString('zh-CN')} · {row.report_count} 份报告
      </button>)}
     </div>
    </details>:null}
    {history.length>0?<details className="v5-panel v5-history">
     <summary>最近研究记录 · {history.length} 项</summary>
     <div className="v5-history-body">
      {history.map(row=><button key={row.task_id} type="button" className={'v5-saved-item'+(row.task_id===taskId?' is-selected':'')}
       onClick={()=>{
        if(!canLeaveWord())return;
        activateTask(row.task_id);
        sessionStorage.setItem('hhba:v5-test-task-id',row.task_id);
        void refresh(row.task_id).catch(e=>{
         if(currentTaskIdRef.current===row.task_id)setError(e instanceof Error?e.message:'读取历史报告失败');
        });
       }}>
       {new Date(row.updated_at_ms).toLocaleDateString('zh-CN')} · {row.state==='RUNNING'?'进行中':row.state==='COMPLETE'?'已完成':'已停止'}
      </button>)}
     </div>
    </details>:null}
    {v5View==='reports'&&rawReports.length>1?<div className="v5-report-toolbar" role="search" aria-label="筛选已保存的岗位报告">
     <label>快速找岗位
      <input aria-label="按岗位、企业或城市筛选" value={reportFilter} disabled={wordDirty&&openPanel==='optimize'}
       onChange={event=>{setReportFilter(event.target.value);setSelectedReportId(null);}} placeholder="岗位 / 企业 / 城市"/>
     </label>
     <label>排列方式
      <select aria-label="岗位排序" value={sortMode} disabled={wordDirty&&openPanel==='optimize'}
       onChange={event=>setSortMode(event.target.value as 'quality'|'score'|'name')}>
       <option value="quality">证据质量优先</option>
       <option value="score">仅按匹配分数</option>
       <option value="name">企业名称</option>
      </select>
     </label>
     <span className="v5-filter-count">{reports.length} / {rawReports.length} 份报告</span>
    </div>:null}
    {newReportCount>0&&report&&v5View==='reports'?<div className="v5-new-report" role="status">
     <CheckCircle2 size={17}/> 有 {newReportCount} 份新报告已保存，当前阅读位置不会改变。
     <button type="button" className="v5-secondary" onClick={()=>{
      setNewReportCount(0);reportHeadingRef.current?.scrollIntoView({behavior:'smooth',block:'start'});
     }}>继续查看</button>
    </div>:null}
    {v5View==='reports'&&report?<article className="v5-panel v5-report" aria-label={'岗位匹配报告：'+report.title}>
     <div className="v5-report-summary" role="region" tabIndex={0}
      aria-label="岗位卡片，支持左右方向键和左右滑动"
      onTouchStart={event=>{
       if(event.touches.length===1)swipeStart.current={x:event.touches[0].clientX,y:event.touches[0].clientY};
      }}
      onTouchCancel={()=>{swipeStart.current=null;}}
      onTouchEnd={onCardTouchEnd} onKeyDown={keyboardNavigate}>
      <div className="v5-report-top">
       <span className="v5-report-index">岗位报告 · {String(position+1).padStart(2,'0')} / {String(reports.length).padStart(2,'0')}</span>
       <span className="v5-report-state"><CheckCircle2 size={14}/> {task?.status==='ARCHIVED'||archives.some(a=>a.task_id===taskId)?'已长期归档':task?.archive_autosave_enabled&&task?.status==='COMPLETE'?'自动归档待确认，可手动保存':'已临时保存'}</span>
      </div>
      <div className="v5-report-body">
       <div className="v5-report-heading">
        <h2 ref={reportHeadingRef} tabIndex={-1} className="v5-report-focus-title">{report.title}</h2>
        <p className="v5-company">{report.company} · {report.location}</p>
       </div>
       <div className="v5-score" style={{'--v5-score':Math.min(100,Math.max(0,report.match_score))+'%'} as CSSProperties} aria-label={'匹配参考分 '+report.match_score+' 分'}>
        <div className="v5-score-inner"><strong>{report.match_score}</strong><small>匹配参考分</small></div>
       </div>
      </div>
      <p className="v5-report-reason">{report.reason}</p>
      <div className="v5-evidence-chips">
       <span className="v5-chip is-good">有证据匹配 {report.comparisons?.filter(item=>item.status==='MATCH').length||0} 项</span>
       <span className="v5-chip">部分适配 {report.comparisons?.filter(item=>item.status==='PARTIAL').length||0} 项</span>
       <span className="v5-chip is-gap">尚需补足 {report.comparisons?.filter(item=>item.status==='GAP').length||0} 项</span>
       <span className="v5-chip">{report.reference_jd_kind==='VERIFIED_OFFICIAL_JD'?'A · 官方 JD 原文':report.source_status==='SOURCE_PAGE_REACHABLE_JD_UNCONFIRMED'?'C · 来源可访问 / JD 未核验':'D · 招聘来源待核实'}</span>
      </div>
      <div className="v5-source-caveat"><ShieldCheck size={17} style={{flex:'none',marginTop:1}}/>
       <span>{report.reference_jd_kind==='VERIFIED_OFFICIAL_JD'&&report.jd_version_id?
        '本报告使用独立核验的企业官方 JD 存档'+(report.jd_verified_at?'（核验于 '+report.jd_verified_at.slice(0,10)+'）':'')+'；企业当前是否仍在招聘请以官网为准。分数不是录用概率。':
        '岗位要求来自明确标注的 AI 参考 JD，尚未核实为企业官方要求。分数是简历证据参考分，不是录用概率。'}</span>
      </div>
      <div className="v5-actionbar">
       <button className="v5-primary" type="button" aria-expanded={openPanel==='research'}
        onClick={()=>{if(openPanel==='optimize'&&!canLeaveWord())return;setOpenPanel(v=>v==='research'?null:'research');}}>
        <FileText size={15}/>{openPanel==='research'?'收起完整研究':'查看完整研究'}
       </button>
       <button className="v5-secondary" type="button" aria-expanded={openPanel==='optimize'}
        onClick={()=>{if(openPanel==='optimize'&&!canLeaveWord())return;setOpenPanel(v=>v==='optimize'?null:'optimize');}}>
        <Sparkles size={15}/> 优化我的原 Word
       </button>
       {safeJobUrl(report.source_url)?<a href={safeJobUrl(report.source_url)||'#'} target="_blank" rel="noopener noreferrer">
        <ExternalLink size={14}/> 查看岗位来源
       </a>:null}
      </div>
     </div>
     <nav className="v5-navigation" aria-label="切换岗位">
      <button className="v5-secondary" type="button" onClick={()=>navigate(-1)} disabled={position===0} aria-label="上一份岗位报告"><ArrowLeft size={16}/> 上一份</button>
      <div className="v5-nav-center"><strong>{String(position+1).padStart(2,'0')} / {String(reports.length).padStart(2,'0')}</strong><span>可左右滑动切换</span></div>
      <button className="v5-secondary" type="button" onClick={()=>navigate(1)} disabled={position>=reports.length-1} aria-label="下一份岗位报告">下一份 <ArrowRight size={16}/></button>
     </nav>
     {openPanel==='research'?<section className="v5-report-details" aria-label="完整研究报告">
      <div className="v5-detail-section">
       <h3>匹配依据与简历证据</h3>
       <p>{report.reason}</p>
       <div className="v5-quote">简历原文：{report.resume_quote}</div>
       {typeof report.evidence_coverage_percent==='number'?<p style={{marginTop:12}}>
        已分析的参考要求中，经历证据覆盖率为 {report.evidence_coverage_percent}%。此比例不是企业录用概率。
       </p>:null}
      </div>
      <div className="v5-detail-section">
       <h3>逐项经历对照</h3>
       {(report.comparisons||[]).map((item,i)=><div className="v5-evidence-row" key={i}>
        <strong>{item.requirement}</strong>
        <span className={'v5-evidence-tag'+(item.status==='GAP'?' is-gap':'')}>
         {item.status==='MATCH'?'经历吻合':item.status==='PARTIAL'?'部分适配':'需要补足'}
        </span>
        <p>{item.analysis}</p>
        {report.reference_jd_kind==='VERIFIED_OFFICIAL_JD'&&item.requirement_quote?<small>官方 JD 原文依据：{item.requirement_quote}</small>:null}
        {item.resume_evidence?<small>简历依据：{item.resume_evidence}</small>:null}
       </div>)}
      </div>
      <div className="v5-detail-section"><h3>{report.reference_jd_kind==='VERIFIED_OFFICIAL_JD'?'企业官方 JD（已独立核验）':'AI 参考岗位职责'}</h3>
       <p>{report.reference_jd}</p>
      </div>
      <div className="v5-detail-section"><h3>简历调整建议</h3>
       <ul className="v5-recommendations">{(report.advice||[]).map((item,i)=><li key={i}>{item}</li>)}</ul>
      </div>
     </section>:null}
     {openPanel==='optimize'?<section className="v5-optimization" aria-label="针对岗位优化简历">
      <div className="v5-optimization-head">
       <div><h3>针对这个岗位，优化你的原 Word</h3>
        <p>以你本人已保存的 DOCX 为基础，逐项审核建议并导出独立 Word / PDF 版本。{report.reference_jd_kind==='VERIFIED_OFFICIAL_JD'?'本次依据已存档的官方 JD；岗位时效请以企业官网为准。':'AI 参考 JD 不作为企业真实招聘要求。'}</p>
       </div>
       <button className="v5-secondary" type="button" onClick={()=>{if(canLeaveWord())setOpenPanel(null);}}>关闭工作区</button>
      </div>
      {!wordResumes.length?<p className="v5-field-help">尚未找到当前账号保存的 DOCX 简历。请先到 <a href="/candidate/account/resume">我的简历</a> 保存原 Word，以保留原有排版。</p>:
      <div className="v5-word-selector">
       <label className="v5-field" htmlFor="v5-source-word">选择原 Word</label>
       <select id="v5-source-word" value={selectedWordId} onChange={e=>{if(canLeaveWord())setSelectedWordId(e.target.value);}}>
        {wordResumes.map(item=><option key={item.id} value={item.id}>{item.name}</option>)}
       </select>
      </div>}
      {targetJob&&targetProfile&&selectedWord?
       <Suspense fallback={<p role="status" className="v5-editor-loading">正在安全加载原 Word 优化工作区…</p>}>
        <TargetedResumeOptimization key={selectedWord.id+':'+report.source_url} profile={targetProfile}
         job={targetJob} sourceResume={selectedWord}
         requireVerifiedJd={Boolean(report.jd_version_id&&report.jd_sha256)}
         skipOfficialVerification={!(report.jd_version_id&&report.jd_sha256)}
         onDraftDirtyChange={setWordDirty}/>
       </Suspense>:null}
     </section>:null}
    </article>:taskId&&v5View==='reports'?<section className="v5-panel v5-empty" aria-label="等待匹配报告">
     <FileText size={25}/>
     <h3>{rawReports.length>0?'没有符合当前条件的岗位':task?.status==='CANCELLED'?'本次研究没有形成合格报告':'正在等待第一份完整报告'}</h3>
     <p>{rawReports.length>0?'已完成的报告仍然保存着，调整搜索内容即可查看。':task?.status==='CANCELLED'?'任务已停止，你可以查看历史记录或开始新任务。':
      '后台会继续研究岗位。找到的候选尚不等于合格报告，第一份经过简历证据校验并保存成功后才会展示。'}</p>
     {rawReports.length>0?<button type="button" className="v5-secondary" onClick={()=>{setReportFilter('');setSelectedReportId(null);}}>清除筛选</button>:null}
    </section>:null}
   </div>}
  </main>
  {paymentOpen&&<div className="hhba-opcpay-overlay" role="presentation"
    onMouseDown={e=>{if(e.target===e.currentTarget&&!paymentBusy)setPaymentOpen(false);}}>
   <div className="hhba-opcpay-dialog" role="dialog" aria-modal="true" aria-labelledby="hhba-v5-opcpay-title">
    <button type="button" className="hhba-opcpay-close" aria-label="关闭购买窗口"
     disabled={paymentBusy} onClick={()=>setPaymentOpen(false)}>×</button>
    <div className="hhba-opcpay-eyebrow">HHBA · 汇方职场</div>
    <h2 id="hhba-v5-opcpay-title">你的未来，不止于此</h2>
    <p className="hhba-opcpay-intro">一份完整的深度职业研究，为下一步认真准备。</p>
    <div className="hhba-opcpay-price"><strong>¥{paymentState?.product?.price||'19.90'}</strong>
     <small>单次购买 · 不自动续费</small></div>
    <div className="hhba-opcpay-includes">
     <div><span>AI 深度岗位研究与匹配</span><b>1 次</b></div>
     <div><span>岗位研究报告</span><b>完整研究</b></div>
     <div><span>针对目标岗位优化简历</span><b>3 次</b></div>
     <div><span>保存研究成果与导出简历</span><b>包含</b></div>
    </div>
    {paymentState?.resume_edits_remaining? <p className="hhba-opcpay-remaining">
     账户另有 {paymentState.resume_edits_remaining} 次简历优化额度。</p>:null}
    {paymentUrl?<a className="hhba-opcpay-primary" href={paymentUrl}
      target="_blank" rel="noopener noreferrer">打开支付宝完成付款 <ArrowRight size={17}/></a>:
      <button type="button" className="hhba-opcpay-primary" disabled={paymentBusy||paymentState?.purchase_ready!==true}
       onClick={()=>{void beginPurchase();}}>{paymentBusy?'正在生成订单…':'支付宝支付 ¥'+(paymentState?.product?.price||'19.90')}</button>}
    <button type="button" className="hhba-opcpay-verify" disabled={paymentBusy}
     onClick={()=>{void recheckPayment();}}>{paymentBusy?'核验中…':'我已付款 · 核验权益并开始匹配'}</button>
    {paymentNotice&&<p className="hhba-opcpay-notice" role="status">{paymentNotice}</p>}
   </div>
  </div>}
 </Shell>;
}
