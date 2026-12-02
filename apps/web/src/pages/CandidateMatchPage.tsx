import {ChangeEvent,DragEvent,useEffect,useRef,useState} from 'react';
import {ArrowLeft,ArrowRight,BriefcaseBusiness,ChevronDown,FileText,FileUp,LockKeyhole,LoaderCircle,ShieldCheck,XCircle} from 'lucide-react';
import {Shell} from '../components/Shell';
import type {User} from '../services/api';
import {Link} from '../router';
import {listSavedWordVersions,wordSourceBytes,type SavedWordVersion} from '../services/originalWordApi';
import {CandidateMatchNativeDialog} from '../components/CandidateMatchNativeDialog';
import {listPrivateResumes,privateResumeAvailable,fetchPrivateResumeForLocalReview,uploadPrivateResume,checkPrivateResumeDuplicate,privateResumeFileLimit,type PrivateResume} from '../services/privateResumes';
import {linkMatchHistoryResume} from '../services/matchHistory';
import {getRealAuthToken} from '../services/realAuth';
import {getHHBAPaymentState,openHHBAPurchase,queryHHBAPaymentTransaction,type HHBAPaymentState} from '../services/opcpay';
import {matchServiceReady,submitExtractedResumeText,inspectResumeTextLocally,recognizeResumeDocument,resumeFileFormat,resumeMatchFileLimit,redactResumeTextLocally,type MatchResponse,type MatchResearchReport,type MatchedJob,type MatchOptions,type NativeMatchActivity,type NativeMatchProgress,type MatchExecution} from '../services/resumeMatch';
import {sessionMatchRecoveryAvailable,MATCH_TASK_SIGNAL,readSessionMatchTask,beginSessionMatchTask,advanceSessionMatchTask,closeSessionMatchTask,managedMatchOptions,type SessionMatchTask} from '../services/resumeMatch';
import '../styles/resume-match.css';
import '../styles/consumer-match.css';

const supportedTypes='.pdf,.docx,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document';

export function CandidateMatchPage({user,embedded=false,hosted=false,hostRoute}:{user:User|null;embedded?:boolean;hosted?:boolean;hostRoute?:string}){
 const [file,setFile]=useState<File|null>(null);
 const [savedFiles,setSavedFiles]=useState<PrivateResume[]>([]);
 const [savedId,setSavedId]=useState('');
 const [wordVersions,setWordVersions]=useState<Array<{resume:PrivateResume;version:SavedWordVersion}>>([]);
 const [wordVersionBusy,setWordVersionBusy]=useState(false);
 const [wordVersionNotice,setWordVersionNotice]=useState('');
 const wordVersionRequest=useRef<AbortController|null>(null);
 const [savedPickerOpen,setSavedPickerOpen]=useState(false);
 const deepLinkPending=useRef<string|null>(new URLSearchParams(window.location.search).get('resume'));
 const wordDeepLink=useRef(new URLSearchParams(window.location.search));
 const [previewText,setPreviewText]=useState('');
 const [previewLoaded,setPreviewLoaded]=useState(false);
 const [previewBusy,setPreviewBusy]=useState(false);
 const [previewError,setPreviewError]=useState('');
 const [ocrFile,setOcrFile]=useState<File|null>(null);
 const [ocrBusy,setOcrBusy]=useState(false);
 const [previewNote,setPreviewNote]=useState('');
 const previewController=useRef<AbortController|null>(null);
 const [vaultError,setVaultError]=useState('');
 const [saveConsent,setSaveConsent]=useState(false);
 const [saveBusy,setSaveBusy]=useState(false);
 const [saveNotice,setSaveNotice]=useState('');
 // The user chooses whether the ORIGINAL binary should be retained.
 const [storageChoice,setStorageChoice]=useState<'undecided'|'save'|'once'>('undecided');
 const [duplicateChecking,setDuplicateChecking]=useState(false);
 const [duplicateReview,setDuplicateReview]=useState<{candidate:File;existing:PrivateResume}|null>(null);
 const [duplicateCheckError,setDuplicateCheckError]=useState('');
 const duplicateCheckController=useRef<AbortController|null>(null);
 const duplicateCancelRef=useRef<HTMLButtonElement|null>(null);
 const [drag,setDrag]=useState(false);
 const [consent,setConsent]=useState(false);
 const [availability,setAvailability]=useState<'loading'|'ready'|'disabled'>('loading');
 const [options,setOptions]=useState<MatchOptions>({country:'CN',remote_only:false,role_hint:'',limit:10});
 const [preferredCityText,setPreferredCityText]=useState('');
 const [working,setWorking]=useState(false);
 const [partialJobs,setPartialJobs]=useState<MatchedJob[]>([]);
 const [researchReport,setResearchReport]=useState<MatchResearchReport>();
 const [researchJobs,setResearchJobs]=useState<MatchedJob[]>([]);
 const [stage,setStage]=useState<NativeMatchProgress>('preparing');
 const [activity,setActivity]=useState<NativeMatchActivity|null>(null);
 const [execution,setExecution]=useState<MatchExecution|null>(null);
 const progress=(next:NativeMatchProgress)=>setStage(previous=>next==='waiting'?previous:next);
 const [error,setError]=useState('');
 const [paymentOpen,setPaymentOpen]=useState(false);
 const [paymentBusy,setPaymentBusy]=useState(false);
 const [paymentState,setPaymentState]=useState<HHBAPaymentState|null>(null);
 const [paymentAction,setPaymentAction]=useState('');
 const [paymentUrl,setPaymentUrl]=useState('');
 const [paymentNotice,setPaymentNotice]=useState('');

 const [result,setResult]=useState<MatchResponse|null>(null);
 const [taskFailure,setTaskFailure]=useState(false);
 const taskOpen=useRef(false);
 const sessionTask=useRef<SessionMatchTask|null>(null);
 const [restoringTask,setRestoringTask]=useState(false);
 const [checkingTask,setCheckingTask]=useState(sessionMatchRecoveryAvailable&&!!user&&!!getRealAuthToken());
 const closingTask=useRef(false);
 const pendingStart=useRef<string|null>(null);
 const [optimizationSource,setOptimizationSource]=useState('');
 const controller=useRef<AbortController|null>(null);
 const lastSearch=useRef<{text:string;options:MatchOptions;resumeId?:string}|null>(null);
 const identifiedCharacters=redactResumeTextLocally(previewText).replace(/\s/g,'').length;
 useEffect(()=>{if(duplicateReview)duplicateCancelRef.current?.focus();},[duplicateReview]);
 useEffect(()=>()=>{duplicateCheckController.current?.abort();},[]);
 useEffect(()=>{
  const abort=new AbortController();
  void matchServiceReady(abort.signal).then(ok=>{if(!abort.signal.aborted)setAvailability(ok?'ready':'disabled')});
  return()=>{abort.abort();controller.current?.abort();previewController.current?.abort();wordVersionRequest.current?.abort()};
 },[]);
 useEffect(()=>{
  let active=true;let generation=0;
  const reload=()=>{
   const current=++generation;
   if(!privateResumeAvailable||!user||!getRealAuthToken()){
    previewController.current?.abort();
    if(active){setPreviewText('');setPreviewLoaded(false);setPreviewError('');setConsent(false);setOcrFile(null);setPreviewNote('');}
    wordVersionRequest.current?.abort();wordVersionRequest.current=null;
    if(active){setSavedFiles([]);setSavedId('');setWordVersions([]);setWordVersionBusy(false);setWordVersionNotice('');}return;
   }
   void listPrivateResumes().then(rows=>{if(active&&current===generation){
    setSavedFiles(rows);setVaultError('');
    const versionGroups=Promise.all(rows.filter(item=>/\.docx$/i.test(item.name)).map(async resume=>{
     try{return {items:(await listSavedWordVersions(resume.id)).map(version=>({resume,version})),failed:false};}
     catch{return {items:[],failed:true};}
    }));
    void versionGroups.then(groups=>{if(active&&current===generation){setWordVersions(groups.flatMap(group=>group.items));setWordVersionNotice(groups.some(group=>group.failed)?'部分岗位版本暂无法读取，可继续选择原始简历。':'');}});
    if(!taskOpen.current)setSavedId(previous=>previous&&rows.some(item=>item.id===previous)?previous:'');
    const requested=deepLinkPending.current;
    if(requested){
     deepLinkPending.current=null;
     if(taskOpen.current||controller.current){setVaultError('当前匹配任务仍保留，请先查看或结束本次任务，再选择其他简历。');return;}
     const entry=rows.find(item=>item.id===requested);
     if(/^[0-9a-f-]{36}$/.test(requested)&&entry){
      const scope=wordDeepLink.current.get('word_scope'),revision=Number(wordDeepLink.current.get('word_revision'));
      if(scope&&/^vault-scope-v1-[a-f0-9]{64}$/.test(scope)&&Number.isInteger(revision)&&revision>0){
       void versionGroups.then(groups=>{if(active&&current===generation){
        const selected=groups.flatMap(group=>group.items).find(item=>item.resume.id===entry.id&&item.version.scope===scope&&item.version.revision===revision);
        if(taskOpen.current||controller.current)return;
        if(selected)void selectWordVersion(selected.resume,selected.version);else setVaultError('岗位简历版本已变化或不可用，请重新选择。');
       }});
      }else if(!scope){setSavedId(requested);void preview(entry);}
      else setVaultError('岗位简历版本标识无效。');
     }else setVaultError('指定的简历不在当前账号，请从列表中选择。');
    }
   }})
    .catch(e=>{if(active){setSavedFiles([]);setVaultError(e instanceof Error?e.message:'私有简历暂时无法读取。');}});
  };
  const routeSelection=()=>{if(!/\/candidate\/(?:account\/)?match\/?$/.test(window.location.pathname))return;
   const query=new URLSearchParams(window.location.search);if(query.has('resume')){wordDeepLink.current=query;deepLinkPending.current=query.get('resume');reload();}};
  reload();
  window.addEventListener('popstate',routeSelection);
  window.addEventListener('hhba:word-versions-changed',reload);
  window.addEventListener('hhba:private-resumes-changed',reload);
  window.addEventListener('hhba:real-auth-changed',reload);
  return()=>{active=false;window.removeEventListener('popstate',routeSelection);window.removeEventListener('hhba:word-versions-changed',reload);window.removeEventListener('hhba:private-resumes-changed',reload);
   window.removeEventListener('hhba:real-auth-changed',reload);};
 },[user?.id]);
 async function selectWordVersion(resume:PrivateResume,version:SavedWordVersion){
  if(working||saveBusy||controller.current||taskOpen.current)return;
  wordVersionRequest.current?.abort();const abort=new AbortController();wordVersionRequest.current=abort;
  setWordVersionBusy(true);setVaultError('');
  try{
   const bytes=await wordSourceBytes(resume.id,version.revision,version.scope,abort.signal);
   if(abort.signal.aborted||controller.current||taskOpen.current)return;
   const name=version.jobLabel.replace(/[<>:"/\\|?*]/g,'').slice(0,80)||'岗位专属简历';
   // A new input uses the exact optimized bytes, never the original file ID.
   // The user may match once or explicitly save a new independent source.
   choose(new File([new Uint8Array(bytes).buffer],name+'-已优化.docx',{type:resume.type}));
  }catch(e){if(!abort.signal.aborted)setVaultError(e instanceof Error?e.message:'无法读取优化版本，请重新选择。');}
  finally{if(wordVersionRequest.current===abort){wordVersionRequest.current=null;setWordVersionBusy(false);}}
 }
 function selectSavedResume(id:string,known?:PrivateResume){
  if(working||saveBusy||taskOpen.current)return;
  wordVersionRequest.current?.abort();wordVersionRequest.current=null;setWordVersionBusy(false);
  duplicateCheckController.current?.abort();duplicateCheckController.current=null;
  setDuplicateChecking(false);setDuplicateCheckError('');setDuplicateReview(null);
  deepLinkPending.current=null;
  previewController.current?.abort();
  setPreviewText('');setPreviewLoaded(false);setPreviewError('');setConsent(false);
  setOcrFile(null);setOcrBusy(false);setPreviewNote('');
  setSavedId(id);setFile(null);setResult(null);setPartialJobs([]);setResearchReport(undefined);setResearchJobs([]);setOptimizationSource('');
  setError('');setSaveConsent(false);setSaveNotice('');
  setStorageChoice('undecided');setSavedPickerOpen(false);
  const entry=known||savedFiles.find(item=>item.id===id);
  if(entry)void preview(entry);
 }
 function choose(candidate:File|null){
  if(working||saveBusy||taskOpen.current)return;
  wordVersionRequest.current?.abort();wordVersionRequest.current=null;setWordVersionBusy(false);
  duplicateCheckController.current?.abort();duplicateCheckController.current=null;
  setDuplicateReview(null);setDuplicateChecking(false);setDuplicateCheckError('');
  deepLinkPending.current=null;
  setSavedPickerOpen(false);
  previewController.current?.abort();setPreviewText('');setPreviewLoaded(false);setPreviewError('');setConsent(false);
  setOcrFile(null);setOcrBusy(false);setPreviewNote('');
  setError('');setResult(null);setPartialJobs([]);setResearchReport(undefined);setResearchJobs([]);setOptimizationSource('');setSaveConsent(false);setSaveNotice('');
  setSavedId('');
  setStorageChoice('undecided');
  if(!candidate){setFile(null);return}
  const format=resumeFileFormat(candidate.name);
  if(!format||candidate.size<30||candidate.size>resumeMatchFileLimit(format)){
   setFile(null);setError('文件超过当前解析容量：Word 12 MB，V4 PDF 64 MB。');return;
  }
  setFile(candidate);
  // A file is not accepted for private storage until the user resolves a
  // duplicate decision. The server sees only the local SHA-256 and size.
  // Documents too large for the private vault cannot be duplicates there.
  if(privateResumeAvailable&&!!getRealAuthToken()&&candidate.size<=privateResumeFileLimit(candidate.name)){
   const abort=new AbortController();duplicateCheckController.current=abort;
   setDuplicateChecking(true);
   void checkPrivateResumeDuplicate(candidate,abort.signal).then(existing=>{
    if(abort.signal.aborted)return;
    if(existing){setDuplicateReview({candidate,existing});return;}
    void preview(candidate);
   }).catch(e=>{
    if(abort.signal.aborted)return;
    setDuplicateCheckError('重复简历检查暂时不可用，请重新检测，或选择「仅用于本次匹配」继续。');
    void preview(candidate);
   }).finally(()=>{
    if(duplicateCheckController.current===abort){
     duplicateCheckController.current=null;setDuplicateChecking(false);
    }
   });
   return;
  }
  void preview(candidate);
 }
 function useAlreadySavedResume(){
  const match=duplicateReview?.existing;
  if(!match)return;
  setSavedFiles(all=>all.some(item=>item.id===match.id)?all:[match,...all]);
  selectSavedResume(match.id,match);
  setSaveNotice('已选择账户中保存的「'+match.name+'」，无需重复保存。你仍可以正常进行 AI 岗位匹配。');
 }
 function cancelDuplicateUpload(){
  if(!duplicateReview)return;
  choose(null);
  setSaveNotice('已取消本次重复上传。原来保存的简历没有修改或删除。');
 }
 async function preview(source:File|PrivateResume){
  previewController.current?.abort();
  setPreviewBusy(true);setPreviewError('');setPreviewText('');setPreviewLoaded(false);
  setOcrFile(null);setOcrBusy(false);setPreviewNote('');
  const abort=new AbortController();previewController.current=abort;
  try{
   let selected:File;
   if(source instanceof File)selected=source;
   else{
    const bytes=await fetchPrivateResumeForLocalReview(source,abort.signal);
    if(abort.signal.aborted)return;
    selected=new File([bytes],source.name,{type:source.type});
   }
   const {text,needsOcr}=await inspectResumeTextLocally(selected,abort.signal);
   if(!abort.signal.aborted){
    setPreviewText(text);
    if(needsOcr)setOcrFile(selected);
   }
  }catch(e){
   if(!abort.signal.aborted)setPreviewError(e instanceof Error?e.message:'无法读取简历文字。');
  }finally{
   if(previewController.current===abort){
    setPreviewBusy(false);
    if(!abort.signal.aborted)setPreviewLoaded(true);
    previewController.current=null;
   }
  }
 }
 async function runOcr(){
  if(!ocrFile||previewController.current||previewBusy||ocrBusy||working||saveBusy||!getRealAuthToken())return;
  const abort=new AbortController();previewController.current=abort;
  setOcrBusy(true);setPreviewError('');setPreviewNote('');setConsent(false);
  try{
   const recognized=await recognizeResumeDocument(ocrFile,abort.signal);
   if(abort.signal.aborted)return;
   const enough=recognized.text.replace(/\s/g,'').length>=30;
   if(!previewText.trim()||enough)setPreviewText(recognized.text);
   setPreviewNote(recognized.partial||!enough?'已保留可用文字，请核对原件并补全。':
    '文档识别已完成，请核对经历和技能。');
   if(!recognized.partial&&enough)setOcrFile(null);
  }catch(error){
   if(!abort.signal.aborted)setPreviewError(error instanceof Error?error.message:'文档识别暂未完成，请重试。');
  }finally{
   if(previewController.current===abort){setOcrBusy(false);previewController.current=null;}
  }
 }
 async function saveResume(){
  if(!file||savedId||!saveConsent||saveBusy||duplicateChecking||duplicateReview||duplicateCheckError||!user||!getRealAuthToken())return;
  setSaveBusy(true);setSaveNotice('');
  try{
   const item=await uploadPrivateResume(file,true);
   setSavedId(item.id);setSavedFiles(all=>all.some(x=>x.id===item.id)?all:[item,...all]);
   window.dispatchEvent(new Event('hhba:private-resumes-changed'));
   setSaveConsent(false);
   if(result?.history_id){
    try{
     await linkMatchHistoryResume(result.history_id,item.id);
     setSaveNotice('简历已保存到「我的简历」，并关联到本次 AI 匹配历史。');
    }catch{
     setSaveNotice('简历已保存到「我的简历」，但与匹配历史的关联暂未完成；历史推荐内容仍可单独查看。');
    }
   }else setSaveNotice('简历已保存到「我的简历」，下次可以直接选择使用，不必重复上传。');
  }catch(e){setSaveNotice(e instanceof Error?e.message:'简历保存失败，请稍后重试。')}
  finally{setSaveBusy(false)}
 }
 async function restoreTask(task:SessionMatchTask){
  if(controller.current||closingTask.current)return;
  const abort=new AbortController();controller.current=abort;
  taskOpen.current=true;sessionTask.current=task;pendingStart.current=null;setRestoringTask(true);setTaskFailure(false);
  setWorking(true);setStage('preparing');setActivity(null);setExecution(null);setError('');setResult(null);setPartialJobs([]);setResearchReport(undefined);setResearchJobs([]);
  previewController.current?.abort();wordVersionRequest.current?.abort();setFile(null);setSavedId(task.resume_id||'');setPreviewText(task.text);setPreviewLoaded(true);setConsent(false);
  const opts=managedMatchOptions(task);setOptions(opts);setPreferredCityText(opts.preferred_cities?.join('、')||'');setOptimizationSource(redactResumeTextLocally(task.text));
  lastSearch.current={text:task.text,options:opts,resumeId:task.resume_id||undefined};
  try{
   const matched=await submitExtractedResumeText(task.text,opts,true,abort.signal,task.resume_id||undefined,
    stage=>{if(!abort.signal.aborted)progress(stage);},jobs=>{if(!abort.signal.aborted)setPartialJobs(jobs);},
    detail=>{if(!abort.signal.aborted)setActivity(detail);},report=>{if(!abort.signal.aborted)setResearchReport(report);},
    jobs=>{if(!abort.signal.aborted)setResearchJobs(jobs);},
    state=>{if(!abort.signal.aborted)setExecution(state);});
   if(!abort.signal.aborted){setResult(matched);setPartialJobs([]);}
  }catch(e){if(!abort.signal.aborted){setTaskFailure(true);setError(e instanceof Error?e.message:'原研究任务暂未恢复。');}}
  finally{if(controller.current===abort){controller.current=null;setWorking(false);}}
 }
 function clearTaskLocally(){
  controller.current?.abort();controller.current=null;taskOpen.current=false;sessionTask.current=null;pendingStart.current=null;
  setTaskFailure(false);setRestoringTask(false);setPartialJobs([]);setResearchReport(undefined);setResearchJobs([]);setResult(null);setExecution(null);setWorking(false);
 }
 // Initial reload and other tabs only discover an authorized server task.
 // They never re-submit a new CV or create a new task automatically.
 useEffect(()=>{
  if(!sessionMatchRecoveryAvailable||!user||!getRealAuthToken()){setCheckingTask(false);return;}
  let disposed=false;const lookup=new AbortController();let timer:ReturnType<typeof setTimeout>|undefined;let generation=0;
  const check=async()=>{
   const current=++generation;
   try{
    const found=await readSessionMatchTask(lookup.signal);
    if(disposed||current!==generation||closingTask.current)return;
    setCheckingTask(false);
    const local=sessionTask.current;
    if(!found){if(local)clearTaskLocally();return;}
    if(controller.current&&!local)return; // initial authorized start is in flight
    if(local?.id===found.id&&local.generation===found.generation&&taskOpen.current)return;
    if(local)clearTaskLocally();
    if(!controller.current)void restoreTask(found);
   }catch(e){if(!disposed&&current===generation){
    if(e instanceof Error&&'status' in e&&(e.status===401||e.status===403)){setCheckingTask(false);return;}
    timer=setTimeout(()=>void check(),5000);
   }}
  };
  const sync=(e:StorageEvent)=>{if(e.key===MATCH_TASK_SIGNAL){clearTimeout(timer);void check();}};
  const online=()=>{clearTimeout(timer);void check();};
  void check();window.addEventListener('storage',sync);window.addEventListener('online',online);
  return()=>{disposed=true;lookup.abort();clearTimeout(timer);window.removeEventListener('storage',sync);window.removeEventListener('online',online);};
 },[user?.id]);
 async function closeMatch(explicitTerminate=false){
  if(closingTask.current)return;
  const task=sessionTask.current||(pendingStart.current?{id:pendingStart.current,generation:0}:null);
  if(!task){clearTaskLocally();return;}
  closingTask.current=true;
  try{await closeSessionMatchTask(task,explicitTerminate||working||!!pendingStart.current);clearTaskLocally();}
  catch(e){setError(e instanceof Error?e.message:'未确认服务器终止，请恢复网络后重试。');window.alert('服务器尚未确认结束任务，请恢复网络后再试。');}
  finally{closingTask.current=false;}
 }
 async function checkPaymentThenRun(){
  if(paymentBusy||working)return;
  setPaymentBusy(true);setPaymentNotice('');
  try{
   const state=await getHHBAPaymentState();setPaymentState(state);
   if(!state.enabled){setPaymentBusy(false);void run();return;}
   if(state.recovery_task_id||(state.access?.allowed&&state.access.remaining>=1)){
    // Same paid operation is recovered if registration failed after confirmed consumption.
    if(state.recovery_task_id)pendingStart.current=state.recovery_task_id;
    setPaymentOpen(false);setPaymentBusy(false);void run();return;
   }
   setPaymentAction(state.pending_purchase?.action_id||crypto.randomUUID());
   setPaymentUrl(state.pending_purchase?.purchase_url||'');
   setPaymentOpen(true);
  }catch(e){setError(e instanceof Error?e.message:'支付权益暂无法查询，请稍后再试。');}
  finally{setPaymentBusy(false);}
 }
 async function beginPaymentPurchase(){
  if(paymentBusy)return;
  setPaymentBusy(true);setPaymentNotice('');
  const action=paymentAction||crypto.randomUUID();
  setPaymentAction(action);
  try{
   const result=await openHHBAPurchase(action);
   if(result.status==='READY'&&result.purchase_url){
    setPaymentUrl(result.purchase_url);
    setPaymentNotice('已生成支付宝付款入口。请通过下面的按钮打开支付宝支付。');
   }else setPaymentNotice('订单正在确认中，请使用原订单重试，不要重复下单。');
  }catch(e){setPaymentNotice(e instanceof Error?e.message:'创建购买入口失败，请恢复原订单。');}
  finally{setPaymentBusy(false);}
 }
 async function recheckPaymentAfterReturn(){
  if(paymentBusy)return;
  setPaymentBusy(true);setPaymentNotice('');
  try{
   // Order status is informational. Only the fresh entitlement query below
   // can authorize the AI; UNKNOWN and callback redirects never can.
   if(paymentAction)await queryHHBAPaymentTransaction(paymentAction).catch(()=>null);
   const state=await getHHBAPaymentState();setPaymentState(state);
   if(state.recovery_task_id||(state.access?.allowed&&state.access.remaining>=1)){
    setPaymentOpen(false);if(state.recovery_task_id)pendingStart.current=state.recovery_task_id;
    setPaymentBusy(false);void run();return;
   }
   setPaymentNotice('尚未查询到可用匹配额度。支付页面返回不等于到账；如已付款，请稍后再次核验。');
  }catch(e){setPaymentNotice(e instanceof Error?e.message:'权益查询暂不可用，请稍后重试。');}
  finally{setPaymentBusy(false);}
 }
 async function run(){
  if((!file&&!savedId)||!consent||working||saveBusy||checkingTask||wordVersionBusy||duplicateChecking||duplicateReview||taskOpen.current||controller.current||previewBusy||ocrBusy||!previewLoaded||
   identifiedCharacters<30||availability!=='ready'||!getRealAuthToken()||
   (file&&!savedId&&(storageChoice==='undecided'||(storageChoice==='save'&&!!duplicateCheckError))))return;
  taskOpen.current=true;setTaskFailure(false);setRestoringTask(false);
  setWorking(true);setStage('preparing');setActivity(null);setExecution(null);setError('');setResult(null);setOptimizationSource('');setPartialJobs([]);setResearchReport(undefined);setResearchJobs([]);
  const abort=new AbortController();
  controller.current=abort;
  let researchStarted=false;
  try{
   // A new upload is never silently stored: save only after explicit choice,
   // and only after its private vault confirms a valid file ID.
   let matchResumeId=savedId;
   const selectedFile=file;
   if(selectedFile&&!matchResumeId&&storageChoice==='save'){
    if(!privateResumeAvailable)throw new Error('当前环境无法私有保存，请选择仅用于本次匹配。');
    setSaveBusy(true);setSaveNotice('正在私有保存原文件…');
    try{
     const stored=await uploadPrivateResume(selectedFile,true);
     matchResumeId=stored.id;
     setSavedId(stored.id);setFile(null);
     setSavedFiles(all=>all.some(item=>item.id===stored.id)?all:[stored,...all]);
     setSaveNotice('原文件已保存到「我的简历」，本次匹配将自动关联该文件。');
     window.dispatchEvent(new Event('hhba:private-resumes-changed'));
    }catch(e){
     setSaveNotice('原文件尚未保存，本次 AI 匹配未启动。可重试，或明确选择「仅用于本次匹配」。');
     throw e;
    }finally{setSaveBusy(false);}
    // A cancellation during upload may still leave an authorized file saved;
    // in that case do not start the AI request.
    if(abort.signal.aborted)throw new DOMException('Cancelled','AbortError');
   }
   // Consent includes encrypted temporary input recovery, not original-file retention.
   if(sessionMatchRecoveryAvailable)pendingStart.current=pendingStart.current||crypto.randomUUID();
   const registration=await beginSessionMatchTask(previewText,options,matchResumeId||undefined,abort.signal,pendingStart.current||undefined);
   if(abort.signal.aborted)return;
   if(registration)sessionTask.current=registration.task;
   pendingStart.current=null;
   const task=registration?.task;
   const searchText=task?.text??previewText,searchOptions=task?managedMatchOptions(task):options;
   setOptimizationSource(redactResumeTextLocally(searchText));
   if(task){matchResumeId=task.resume_id||'';if(registration?.attached){setFile(null);setSavedId(matchResumeId);setPreviewText(task.text);setOptions(searchOptions);setPreferredCityText(searchOptions.preferred_cities?.join('、')||'');}}
   // The non-managed compatibility path has no session-task record, but a
   // submitted AI request is still real work and must retain its failure UI.
   researchStarted=true;
   const matched=await submitExtractedResumeText(searchText,searchOptions,consent,abort.signal,matchResumeId||undefined,
    stage=>{if(!abort.signal.aborted)progress(stage);},
    jobs=>{if(!abort.signal.aborted)setPartialJobs(jobs);},
    detail=>{if(!abort.signal.aborted)setActivity(detail);},
    report=>{if(!abort.signal.aborted)setResearchReport(report);},
    jobs=>{if(!abort.signal.aborted)setResearchJobs(jobs);},
    state=>{if(!abort.signal.aborted)setExecution(state);});
   if(abort.signal.aborted)return;
   setOptimizationSource(redactResumeTextLocally(searchText));
   lastSearch.current={text:searchText,options:searchOptions,resumeId:matchResumeId||undefined};
   setResult(matched);setPartialJobs([]);
   // Keep selected file for return-to-edit. No automatic re-analysis.
   setConsent(false);
  }catch(e){
   if(!abort.signal.aborted){
    // File storage or local preparation can fail BEFORE a server-side match
    // task exists. Do not strand the user behind an imaginary broken task.
    // A pending registration is different: the server may have accepted it
    // before transport failed, so keep its ID and allow safe recovery.
    const registered=researchStarted||!!sessionTask.current||!!pendingStart.current;
    if(!registered){taskOpen.current=false;setTaskFailure(false);}
    else setTaskFailure(true);
    setError(e instanceof Error?e.message:'智能匹配暂时失败，请稍后再试。');
   }
  }finally{if(controller.current===abort){setWorking(false);controller.current=null;}}
 }
 async function retryFailedTask(){
  if(!taskFailure||controller.current||closingTask.current||checkingTask)return;
  setCheckingTask(true);
  try{
   // Check the authoritative current session task before reconnecting. Never
   // start a second task or resubmit the resume as a fresh paid request.
   const task=await readSessionMatchTask();
   if(!task){
    clearTaskLocally();
    setError('服务器没有可恢复的原任务，请重新开始本次匹配。');
    return;
   }
   sessionTask.current=task;taskOpen.current=true;setTaskFailure(false);setError('');
   void restoreTask(task);
  }catch(e){
   setTaskFailure(true);
   setError(e instanceof Error?e.message:'原研究任务暂无法恢复，请稍后重试。');
  }finally{setCheckingTask(false);}
 }
 async function continueSearch(){
  const previous=result,search=lastSearch.current;
  if(!previous?.can_continue||!search||controller.current||!getRealAuthToken())return;
  const abort=new AbortController();controller.current=abort;
  const combine=(jobs:MatchedJob[])=>Array.from(new Map(
   [...previous.matches,...jobs].map(job=>[job.official_url,job])
  ).values());
  let collected=previous.matches;
  setWorking(true);setStage('preparing');setActivity(null);setExecution(null);setError('');setResult(null);setPartialJobs(collected);
  try{
   const durable=!!previous.research_task_id&&typeof previous.research_generation==='number';
   const registered=sessionTask.current?await advanceSessionMatchTask(sessionTask.current,abort.signal):null;
   if(registered){sessionTask.current=registered;lastSearch.current={text:registered.text,options:managedMatchOptions(registered),resumeId:registered.resume_id||undefined};}
   const next=await submitExtractedResumeText(search.text,registered?managedMatchOptions(registered):{...search.options,
    ...(durable?{research_task_id:previous.research_task_id,research_generation:previous.research_generation!+1}:{exclude_urls:previous.matches.map(job=>job.official_url)})},true,abort.signal,search.resumeId,
    stage=>{if(!abort.signal.aborted)progress(stage);},
    jobs=>{if(!abort.signal.aborted){collected=durable?jobs:combine(jobs);setPartialJobs(collected);}},
    detail=>{if(!abort.signal.aborted)setActivity(detail);},
    report=>{if(!abort.signal.aborted)setResearchReport(report);},
    jobs=>{if(!abort.signal.aborted)setResearchJobs(jobs);},
    state=>{if(!abort.signal.aborted)setExecution(state);});
   if(abort.signal.aborted)return;
   setResult(durable?next:{...next,matches:combine(next.matches)});
   setPartialJobs([]);
  }catch(error){
   if(!abort.signal.aborted){
    setResult(previous.research_task_id?previous:{...previous,matches:collected});
    setPartialJobs([]);
    setError(error instanceof Error?error.message:'继续搜索暂未完成，请重试。');
   }
  }finally{if(controller.current===abort){setWorking(false);controller.current=null;}}
 }
 return <Shell user={user} embedded={embedded||hosted}>
  <section className={embedded?'hhba-ai-page hhba-ai-page-embedded':'hhba-ai-page'}>
    {!embedded&&<nav className="hhba-ai-breadcrumb"><Link to="/candidate/account"><ArrowLeft size={15}/> 工作台</Link>
     <span>/</span><strong>简历智能匹配</strong></nav>}
    <div className="hhba-ai-hero">
      <div className="hhba-ai-kicker"><BriefcaseBusiness size={16}/> 汇方职场 · HHBA · AI JOB MATCH</div>
      <h1>上传简历，寻找合适岗位。</h1>
      <p>HHBA 将结合你的简历与公开岗位，为你生成个性化推荐。</p>
    </div>
    {availability==='loading'&&<p className="hhba-ai-service-check"><LoaderCircle size={17} className="spin"/>正在检查平台智能匹配服务…</p>}
    {availability==='disabled'&&<div className="hhba-ai-admin-note" role="status">
       <LockKeyhole size={19}/><div><strong>岗位智能匹配暂时不可用。</strong>
       <p>V4 智能匹配暂未就绪，请检查服务连接。你的个人简历和账户资料不会因此被清空。</p>
       <button type="button" onClick={()=>{setAvailability('loading');void matchServiceReady().then(ok=>setAvailability(ok?'ready':'disabled'))}}>重新检测服务状态</button>
       </div></div>}
    <div className="hhba-ai-layout">
      <section className="hhba-ai-upload">
        <header><h2><FileUp size={20}/> 1. 上传简历</h2><p>支持 Word（DOCX，12 MB 内）和 PDF（64 MB 内）；授权保存原文件后，完成匹配还可继续优化简历。</p></header>
        {user&&privateResumeAvailable&&savedFiles.length>0&&<div className="hhba-ai-saved-picker">
          <button type="button" className="hhba-ai-saved-picker-trigger"
           aria-expanded={savedPickerOpen} aria-controls="hhba-ai-existing-options"
           disabled={working} onClick={()=>setSavedPickerOpen(open=>!open)}>
           <span className="hhba-ai-saved-picker-heading"><FileText size={18}/>
            <span><strong>从「我的简历」中选择</strong>
             <small>{savedId&&savedFiles.some(item=>item.id===savedId)
              ?'已选择：'+savedFiles.find(item=>item.id===savedId)!.name
              :'已保存 '+savedFiles.length+' 份简历 · 点击展开'}</small></span>
           </span>
           <ChevronDown size={18} className={'hhba-ai-saved-picker-chevron'+(savedPickerOpen?' is-open':'')}/>
          </button>
          <div id="hhba-ai-existing-options" className="hhba-ai-saved-picker-content" hidden={!savedPickerOpen}>
           <div role="radiogroup" aria-label="选择用于本次智能匹配的已保存简历" className="hhba-ai-saved-picker-options">
            {savedFiles.map(item=><label key={item.id}
              className={'hhba-ai-saved-picker-option'+(savedId===item.id?' is-selected':'')}>
             <input type="radio" name="hhba-ai-existing" value={item.id} checked={savedId===item.id}
              disabled={working} onChange={()=>selectSavedResume(item.id)}/>
             <span className="hhba-ai-saved-picker-option-text">
              <strong>{item.name}</strong>
              <small>{(item.size/1024/1024).toFixed(2)} MB · {item.createdAt.slice(0,10)} 保存</small>
             </span>
            </label>)}
           </div>
           {wordVersions.length>0&&<div className="hhba-ai-saved-word-options"><strong>已优化的岗位简历</strong>
            {wordVersions.map(({resume,version})=><button type="button" className="hhba-ai-saved-picker-option" key={resume.id+':'+version.scope} disabled={working||saveBusy||wordVersionBusy} onClick={()=>void selectWordVersion(resume,version)}>
             <FileText size={16}/><span className="hhba-ai-saved-picker-option-text"><strong>{version.jobLabel}</strong><small>来源：{resume.name} · 第 {version.revision} 版</small></span>
            </button>)}</div>}
           {wordVersionBusy&&<p role="status">正在读取岗位专属 Word…</p>}
           {wordVersionNotice&&<p role="status">{wordVersionNotice}</p>}
           <button type="button" className="hhba-ai-saved-picker-clear" disabled={working}
            onClick={()=>selectSavedResume('')}>不使用已保存简历，改为上传新文件</button>
          </div>
        </div>}
        {user&&privateResumeAvailable&&vaultError&&<p className="hhba-ai-vault-error" role="status">{vaultError}</p>}
        {!getRealAuthToken()&&<p className="hhba-ai-service-check">AI 简历匹配需要先 <Link to="/candidate/login?next=%2Fcandidate%2Fmatch">登录 HHBA 求职账号</Link>。</p>}
        <input id="hhba-ai-resume" className="sr-only" type="file" accept={supportedTypes} disabled={working||saveBusy||duplicateChecking}
          onChange={(e:ChangeEvent<HTMLInputElement>)=>{choose(e.target.files?.[0]||null);e.target.value='';}}/>
        <label htmlFor="hhba-ai-resume" className={'hhba-ai-drop '+(drag?'dragging':'')}
          onDragOver={(e:DragEvent<HTMLLabelElement>)=>{e.preventDefault();setDrag(true)}}
          onDragLeave={()=>setDrag(false)}
          onDrop={(e:DragEvent<HTMLLabelElement>)=>{e.preventDefault();setDrag(false);choose(e.dataTransfer.files?.[0]||null)}}>
          <FileText size={26}/>
          <strong>{file?file.name:savedId?'或上传一份新简历，替换当前选择':'点击选择文件，或将简历拖到这里'}</strong>
          <span>{file?(file.size/1024/1024).toFixed(2)+' MB':'PDF 或 DOCX'}</span>
        </label>
        {duplicateChecking&&<p className="hhba-ai-service-check" role="status"><LoaderCircle size={16} className="spin"/>正在检查这份简历是否已保存，不会上传文件或启动 AI。</p>}
        {duplicateCheckError&&file&&<div className="hhba-ai-duplicate-check-error" role="status">
         <span>{duplicateCheckError} 检测未完成时，暂不允许选择「保存到我的简历」。</span>
         <button type="button" onClick={()=>choose(file)}>重新检测</button>
        </div>}
        {(file||savedId)&&<div className="hhba-ai-review-tools">
         {previewBusy&&<p role="status">正在读取简历文字…</p>}
         {ocrBusy&&<p role="status"><LoaderCircle className="spin" size={15}/> 正在识别文档文字…</p>}
         {ocrFile&&!ocrBusy&&<div className="hhba-ai-text-review">
          <strong>{previewText?'部分页面需要进一步识别':'改用 AI 读取文档'}</strong>
          <p>点击下方按钮即同意将这份原文件（可能含联系方式等个人信息）发送给当前配置的第三方 AI 中转服务识别文字。识别完成后，你可以核对和修改结果。</p>
          <button type="button" disabled={working||saveBusy||!getRealAuthToken()} onClick={()=>void runOcr()}>
           {previewError?'同意并重试识别':'同意并识别'}
          </button>
         </div>}
         {previewLoaded&&<div className="hhba-ai-text-review">
          <label htmlFor="hhba-ai-text-preview">用于匹配的简历文字</label>
          {!previewError&&identifiedCharacters>0&&<small role="status">已识别 {identifiedCharacters} 个非空白字符，请核对工作经历、技能和求职方向。</small>}
          {previewNote&&<small role="status">{previewNote}</small>}
          {previewError&&<p className="hhba-ai-error" role="alert">{previewError} 你可以在下方粘贴或补全简历文字。</p>}
          <textarea id="hhba-ai-text-preview" rows={6} maxLength={250000} value={previewText}
           disabled={working||saveBusy||ocrBusy} onChange={e=>{setPreviewText(e.target.value);setConsent(false);}}/>
          <small>{identifiedCharacters<30?'请输入至少 30 个非空白字符。':'可直接修改，最多 250,000 字，超过时建议分段处理。'}</small>
         </div>}
         {!previewBusy&&!ocrBusy&&!ocrFile&&(!previewLoaded||previewError)&&<button type="button" disabled={working||saveBusy}
          onClick={()=>{const source=file||savedFiles.find(item=>item.id===savedId);if(source)void preview(source);}}>
           重新读取简历
         </button>}
        </div>}
        {file&&!savedId&&<fieldset className="hhba-ai-storage-choice" disabled={working||saveBusy||duplicateChecking||!!duplicateReview}>
         <legend>这份简历，是否保存到「我的简历」？</legend>
         <label className={storageChoice==='save'?'is-selected':''}>
          <input type="radio" name="hhba-resume-storage" value="save"
           checked={storageChoice==='save'} disabled={file.size>privateResumeFileLimit(file.name)||!!duplicateCheckError} onChange={()=>setStorageChoice('save')}/>
          <span><strong>保存到我的简历</strong><small>匹配前保存原始 DOCX（12 MB 内）或 PDF（64 MB 内），最多 3 份；后续可在报告中继续优化。</small></span>
         </label>
         <label className={storageChoice==='once'?'is-selected':''}>
          <input type="radio" name="hhba-resume-storage" value="once"
           checked={storageChoice==='once'} onChange={()=>setStorageChoice('once')}/>
          <span><strong>仅用于本次匹配</strong><small>不保存原文件；匹配结果仍可保留在账户历史中。</small></span>
         </label>
         <p>请先选择一种方式。保存文件和 AI 分析是两项独立授权；预览文字的编辑不会覆盖原文件。</p>
        </fieldset>}
        {saveNotice&&<p className="hhba-ai-storage-status" role="status">{saveNotice}</p>}
        <header className="hhba-ai-section-title"><h2>2. 选择工作方向</h2>
          <p>可选填目标方向；不填写时，AI 会根据简历为你推荐。</p></header>
        <div className="hhba-ai-mainland-only"><span>工作区域</span><strong>中国大陆</strong><small>不推荐港澳台或境外岗位</small></div>
        <div className="hhba-ai-fields hhba-ai-fields-one">
         <label>意向城市（优先研究，全国其他城市继续补充）
          <input value={preferredCityText} maxLength={160}
           placeholder="例如：济南、青岛、上海；留空即全国"
           disabled={working||checkingTask}
           onChange={e=>{setPreferredCityText(e.target.value);setOptions(x=>({...x,preferred_cities:e.target.value.split(/[、,，;；\n]+/).map(c=>c.trim()).filter(Boolean)}));}}/>
         </label>
         <p className="hhba-ai-notice">填写的城市是优先顺序，不会排除其他中国大陆的真实适配岗位。</p>
        </div>
        <div className="hhba-ai-fields hhba-ai-fields-one">
         <label>目标岗位方向<input value={options.role_hint} placeholder="例如：软件开发、数据分析、销售、视觉设计"
          onChange={e=>setOptions(x=>({...x,role_hint:e.target.value}))}/></label>
        </div>
        <p className="hhba-ai-notice" role="status">
         <ShieldCheck size={15}/>AI 将根据简历检索国内企业职位，打开招聘详情并核对实际工作地点和任职要求。结果不足时会说明哪个环节缺少证据。
        </p>
        <header className="hhba-ai-section-title"><h2>3. 确认 AI 分析与隐私</h2></header>
        <label className="hhba-ai-consent"><input type="checkbox" checked={consent}
          onChange={e=>setConsent(e.target.checked)}/>
          <span>我已阅读并同意 <a href={import.meta.env.BASE_URL+'privacy'} target="_blank" rel="noopener noreferrer" aria-label="隐私政策（新标签页打开）">《隐私政策》</a>，授权进行 AI 简历分析与岗位匹配。</span>
        </label>
        {error&&<p className="hhba-ai-error" role="alert"><XCircle size={17}/>{error}</p>}
        <button className="hhba-ai-submit" type="button" onClick={()=>void checkPaymentThenRun()}
          disabled={(!file&&!savedId)||!consent||working||paymentBusy||saveBusy||checkingTask||wordVersionBusy||duplicateChecking||!!duplicateReview||taskOpen.current||previewBusy||ocrBusy||!previewLoaded||
           (file&&!savedId&&(storageChoice==='undecided'||(storageChoice==='save'&&!!duplicateCheckError)))||
           identifiedCharacters<30||availability!=='ready'||!getRealAuthToken()}>
          {working||paymentBusy?<><LoaderCircle className="spin" size={18}/> {saveBusy?'正在保存简历…':paymentBusy?'正在核验权益…':'正在匹配岗位…'}</>:
           <><BriefcaseBusiness size={17}/> 开始智能匹配 <ArrowRight size={17}/></>}
        </button>
        {checkingTask&&<p role="status">正在检查是否存在需要恢复的原研究任务…</p>}
        {!working&&taskOpen.current&&<p role="status">本次研究结果仍在任务窗口中，请通过悬浮入口查看或关闭后再开始新匹配。</p>}
        {working&&<p className="hhba-ai-processing" role="status">智能研究正在进行。可通过研究窗口或右下角任务入口查看进度；收起窗口或切换站内页面不会取消搜索。</p>}
      </section>
      <aside className="hhba-ai-aside">
        <div className="hhba-ai-aside-card"><h3>只需三步</h3>
           <ol><li>上传简历</li><li>智能匹配为你寻找岗位</li>
             <li>查看岗位链接和匹配依据</li></ol>
         </div>
         <p className="hhba-ai-aside-footnote">工作地点仅限中国大陆；招聘状态请以岗位原始网页为准。</p>
      </aside>
    </div>
    {((result||partialJobs.length>0)||working||researchJobs.length>0||taskFailure)&&<CandidateMatchNativeDialog
      hostRoute={hostRoute} taskStartedAt={sessionTask.current?.started_at} taskFailed={taskFailure} initialMinimized={restoringTask||!!hostRoute&&!/\/candidate\/(?:account\/)?match$/.test(hostRoute)}
      result={result||{matches:partialJobs,profile:researchReport?.profile}}
      researchReport={result?.research_report||researchReport} researchJobs={[...researchJobs,...(result?.research_leads||[])]}
      pending={working&&!result} progressStage={stage} progressActivity={activity} execution={execution}
      onContinue={result?.can_continue?()=>void continueSearch():undefined}
      onRetryFailedTask={taskFailure?()=>void retryFailedTask():undefined}
      notice={working?'':error}
      sourceText={optimizationSource||undefined}
      sourceResume={savedId?savedFiles.find(item=>item.id===savedId&&/\.docx$/i.test(item.name)):undefined}
      preferredCities={options.preferred_cities||[]}
      accountScope={String(user?.id||'')}
      resumeStorage={result&&file&&!savedId&&!duplicateCheckError&&!duplicateChecking&&!duplicateReview&&/\.(?:docx|pdf)$/i.test(file.name)?{
        available:true,saved:false,consent:saveConsent,saving:saveBusy,
        notice:saveNotice,onConsent:setSaveConsent,onSave:()=>void saveResume()
       }:result&&savedId?{available:false,saved:true,consent:false,saving:false,
        notice:saveNotice,onConsent:()=>{},onSave:()=>{}}:undefined}
      onClose={()=>void closeMatch()}
       onTerminate={()=>void closeMatch(true)}/>}
    {duplicateReview&&<div className="hhba-ai-duplicate-overlay" role="presentation">
     <div className="hhba-ai-duplicate-dialog" role="alertdialog" aria-modal="true"
      aria-labelledby="hhba-duplicate-title" aria-describedby="hhba-duplicate-description"
      onKeyDown={event=>{if(event.key==='Escape'){event.preventDefault();cancelDuplicateUpload();}}}>
      <div className="hhba-ai-duplicate-icon"><FileText size={22} aria-hidden="true"/></div>
      <h2 id="hhba-duplicate-title">检测到重复简历</h2>
      <p id="hhba-duplicate-description">你上传的文件与当前账户已保存的一份简历内容完全相同，无需再次保存。请选择如何处理本次上传。</p>
      <div className="hhba-ai-duplicate-files">
       <div><span>本次上传</span><strong>{duplicateReview.candidate.name}</strong></div>
       <div><span>已保存的简历</span><strong>{duplicateReview.existing.name}</strong>
        <small>{duplicateReview.existing.createdAt.slice(0,10)} 保存</small></div>
      </div>
      <div className="hhba-ai-duplicate-actions">
       <button type="button" className="hhba-ai-duplicate-use" onClick={useAlreadySavedResume}>使用已保存的简历</button>
       <button ref={duplicateCancelRef} type="button" className="hhba-ai-duplicate-cancel" onClick={cancelDuplicateUpload}>取消本次上传</button>
      </div>
      <p className="hhba-ai-duplicate-footnote">无论选择哪一项，都不会删除原简历，也不会自动启动 AI 匹配。</p>
     </div>
    </div>}

    {paymentOpen&&<div className="hhba-opcpay-overlay" role="presentation" onMouseDown={e=>{if(e.target===e.currentTarget&&!paymentBusy)setPaymentOpen(false);}}>
      <div className="hhba-opcpay-dialog" role="dialog" aria-modal="true" aria-labelledby="hhba-opcpay-title">
        <button type="button" className="hhba-opcpay-close" aria-label="关闭购买窗口" disabled={paymentBusy} onClick={()=>setPaymentOpen(false)}>×</button>
        <div className="hhba-opcpay-eyebrow">HHBA · 汇方职场</div>
        <h2 id="hhba-opcpay-title">你的未来，不止于此</h2>
        <p className="hhba-opcpay-intro">为你的职业方向，进行一次深入探索。</p>
        <div className="hhba-opcpay-price"><strong>¥{paymentState?.product?.price||'19.90'}</strong><small>单次购买 · 不自动续费</small></div>
        <div className="hhba-opcpay-includes">
          <div><span>AI 深度岗位研究与匹配</span><b>1 次</b></div>
          <div><span>专属岗位研究报告</span><b>完整研究</b></div>
          <div><span>针对目标岗位优化简历</span><b>3 次</b></div>
          <div><span>保存研究成果与导出简历</span><b>包含</b></div>
        </div>
        {paymentState?.resume_edits_remaining? <p className="hhba-opcpay-remaining">你还有 {paymentState.resume_edits_remaining} 次历史简历优化额度，购买后继续累计。</p>:null}
        {paymentUrl?<a className="hhba-opcpay-primary" href={paymentUrl} target="_blank" rel="noopener noreferrer">打开支付宝完成付款 <ArrowRight size={17}/></a>:
          <button className="hhba-opcpay-primary" type="button" disabled={paymentBusy||paymentState?.purchase_ready!==true} onClick={()=>void beginPaymentPurchase()}>
            {paymentBusy?'正在生成订单…':'支付宝支付 ¥'+(paymentState?.product?.price||'19.90')}
          </button>}
        <button className="hhba-opcpay-verify" type="button" disabled={paymentBusy} onClick={()=>void recheckPaymentAfterReturn()}>
          {paymentBusy?'核验中…':'我已完成支付 · 核验权益并开始匹配'}
        </button>
        {paymentNotice&&<p className="hhba-opcpay-notice" role="status">{paymentNotice}</p>}
        <p className="hhba-opcpay-footnote">仅在服务端核实剩余权益与核销成功后开始 AI 研究；关闭页面不会重复扣费。</p>
      </div>
    </div>}
     <div className="hhba-ai-footer"><Link to="/candidate/jobs">不上传简历，直接搜索公开岗位 <ArrowRight size={15}/></Link></div>
  </section>
 </Shell>;
}
