import {useEffect,useMemo,useRef,useState,type ChangeEvent,type CSSProperties} from 'react';
import {ArrowLeft,ArrowRight,FileText,UploadCloud,RefreshCw,ShieldCheck,ExternalLink,XCircle,CheckCircle2,BookmarkCheck,Sparkles} from 'lucide-react';
import {Shell} from '../components/Shell';
import type {User} from '../services/api';
import {getRealAuthToken} from '../services/realAuth';
import {extractResumeTextLocally,redactResumeTextLocally} from '../services/resumeMatch';
import {listPrivateResumes,fetchPrivateResumeForLocalReview,type PrivateResume} from '../services/privateResumes';
import {TargetedResumeOptimization} from '../components/TargetedResumeOptimization';
import {v5OptimizationJob,emptyV5OptimizationProfile} from '../services/v5OptimizationBridge.mjs';
import {v5SelectedIndex,v5AdjacentJobUrl,v5StageText,v5EventText,v5WorkMilestones} from '../services/v5WorkspaceState.mjs';
import '../styles/v5-candidate-workspace.css';

type V5Report={
 company:string;title:string;location:string;source_url:string;source_status:string;
 reference_jd:string;reference_disclaimer:string;resume_quote:string;match_score:number;
 evidence_coverage_percent?:number;score_method?:string;
 reason:string;comparisons:{requirement:string;resume_evidence:string;analysis:string;status:string}[];
 strengths:string[];gaps:string[];advice:string[];
};
type V5Task={id:string;status:string;stage:string;target:number;candidates_found:number;
 jobs_reviewed:number;qualified_reports:number;search_rounds:number;reports:V5Report[];
 public_assets_reused?:number;model_usage?:{input_tokens:number;output_tokens:number};
 timing?:{started_at_ms:number;first_report_elapsed_ms:number|null;total_elapsed_ms:number|null};
 recovery?:{recovered_steps:number;recovered_failures:number};
 stage_usage?:Record<string,{calls:number;total_latency_ms:number;last_latency_ms:number}>;
 last_event?:{kind:string;at:number;added?:number};last_success_at_ms?:number|null;
 last_error_code?:string|null;failure_streak?:number;blocked_reason?:string|null};
type HistoryRow={task_id:string;state:string;phase:string;updated_at_ms:number;expires_at_ms:number};
type ArchiveRow={task_id:string;report_count:number;archived_at_ms:number};
type Status={enabled?:boolean;readiness?:{background_driver_ready?:boolean;provider?:boolean;database?:boolean;encrypted_private_storage?:boolean}};
const BOX:CSSProperties={border:'1px solid #e7eaed',borderRadius:18,background:'#fff',padding:'clamp(18px,3vw,30px)',boxShadow:'0 7px 24px rgba(32,47,64,.035)'};
const BTN:CSSProperties={border:'1px solid #e0e5e9',borderRadius:12,background:'#fff',padding:'10px 15px',cursor:'pointer',fontSize:14};
const friendlyDuration=(milliseconds:number|null|undefined)=>{
 if(milliseconds==null||!Number.isFinite(milliseconds))return '待统计';
 const seconds=Math.floor(Math.max(0,milliseconds)/1000);
 if(seconds<60)return seconds+' 秒';
 return Math.floor(seconds/60)+' 分 '+seconds%60+' 秒';
};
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
 const [ready,setReady]=useState<Status|null>(null),[taskId,setTaskId]=useState<string|null>(null),
  [task,setTask]=useState<V5Task|null>(null),[fileName,setFileName]=useState(''),
  [resume,setResume]=useState(''),[role,setRole]=useState(''),[city,setCity]=useState(''),
  [consent,setConsent]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState(''),
  [selectedReportId,setSelectedReportId]=useState<string|null>(null),[openPanel,setOpenPanel]=useState<'research'|'optimize'|null>(null),[history,setHistory]=useState<HistoryRow[]>([]),
  [archives,setArchives]=useState<ArchiveRow[]>([]),
  [savedResumes,setSavedResumes]=useState<PrivateResume[]>([]),[wordResumes,setWordResumes]=useState<PrivateResume[]>([]),
  [selectedWordId,setSelectedWordId]=useState('');
 const swipeStart=useRef<{x:number;y:number}|null>(null);
 const loggedIn=!!user?.account_types?.includes('candidate')&&!!getRealAuthToken();
 const reports=task?.reports||[];
 const position=v5SelectedIndex(reports,selectedReportId),report=reports[position]||null;
 useEffect(()=>{if(!selectedReportId&&report?.source_url)setSelectedReportId(report.source_url);},[selectedReportId,report?.source_url]);
 useEffect(()=>{setOpenPanel(null);},[report?.source_url,taskId]);
 const targetJob=useMemo(()=>{
  if(!report)return null;
  try{return v5OptimizationJob(report);}catch{return null;}
 },[report]);
 const targetProfile=useMemo(()=>targetJob?emptyV5OptimizationProfile(targetJob):null,[targetJob]);
 const selectedWord=wordResumes.find(x=>x.id===selectedWordId);
 const isActive=!!taskId&&task?.status!=='COMPLETE'&&task?.status!=='CANCELLED'&&task?.status!=='ARCHIVED';
 const count=task?.qualified_reports||0;
 const stage=v5StageText(task),milestones=v5WorkMilestones(task);
 const navigate=(delta:number)=>setSelectedReportId(v5AdjacentJobUrl(reports,report?.source_url||null,delta));
 const onCardTouchEnd=(event:React.TouchEvent)=>{
  const start=swipeStart.current;swipeStart.current=null;
  if(!start||event.changedTouches.length!==1)return;
  const dx=event.changedTouches[0].clientX-start.x,dy=event.changedTouches[0].clientY-start.y;
  if(Math.abs(dx)<65||Math.abs(dy)>Math.abs(dx)*.7)return;
  navigate(dx<0?1:-1);
 };
 const keyboardNavigate=(event:React.KeyboardEvent)=>{
  if(event.key!=='ArrowLeft'&&event.key!=='ArrowRight')return;
  const tag=(event.target as HTMLElement)?.tagName;
  if(['INPUT','SELECT','TEXTAREA','BUTTON','A'].includes(tag))return;
  event.preventDefault();navigate(event.key==='ArrowRight'?1:-1);
 };
 const testsReady=ready?.enabled===true&&ready.readiness?.database===true&&
  ready.readiness?.provider===true&&ready.readiness?.encrypted_private_storage===true&&
  ready.readiness?.background_driver_ready===true;
 const refresh=async(id:string)=>{
  const data=await api<V5Task>('/task?id='+encodeURIComponent(id));
  setTask(data);return data;
 };
 useEffect(()=>{
  let closed=false;
  const init=async()=>{
   try{
    const response=await fetch('/api/match-v5/status',{cache:'no-store'});
    if(!response.ok)throw Error('V5 服务状态暂不可读取');
    const data=await response.json() as Status;if(!closed)setReady(data);
    if(!loggedIn||data.enabled!==true)return;
    const recent=await api<{tasks:HistoryRow[]}>('/history');
    if(!closed)setHistory(recent.tasks||[]);
    const stored=await api<{archives:ArchiveRow[]}>('/archives');
    if(!closed)setArchives(stored.archives||[]);
    const cached=sessionStorage.getItem('hhba:v5-test-task-id');
    if(cached){
     try{const old=await api<V5Task>('/task?id='+encodeURIComponent(cached));
      if(!closed){setTaskId(cached);setTask(old);}return;
     }catch{sessionStorage.removeItem('hhba:v5-test-task-id');}
    }
    const active=await api<{task_id:string|null}>('/active');
    const chosen=active.task_id||recent.tasks?.[0]?.task_id;
    if(!closed&&chosen){
     setTaskId(chosen);sessionStorage.setItem('hhba:v5-test-task-id',chosen);
     try{setTask(await api<V5Task>('/task?id='+encodeURIComponent(chosen)));}catch{}
    }
   }catch(e){if(!closed)setError(e instanceof Error?e.message:'初始化失败');}
  };
  void init();return()=>{closed=true;};
 },[loggedIn]);
 useEffect(()=>{
  if(!loggedIn||!isActive||!taskId)return;
  let closed=false,revision=-1,lastState='',lastPhase='';
  const controller=new AbortController();
  const tick=()=>{
   void refresh(taskId).catch(e=>{if(!closed)setError(e instanceof Error?e.message:'进度读取失败');});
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
     if(!closed)tick(); // fall back to a safe read when the event stream drops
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
  }).catch(()=>{if(!closed)setWordResumes([]);});
  return()=>{closed=true;};
 },[loggedIn]);

 const selectFile=async(e:ChangeEvent<HTMLInputElement>)=>{
  const file=e.target.files?.[0];if(!file)return;
  setBusy(true);setError('');
  try{
   if(!/\.(pdf|docx)$/i.test(file.name))throw Error('请选择 PDF 或 DOCX 简历。');
   const text=await extractResumeTextLocally(file);
   setResume(redactResumeTextLocally(text));setFileName(file.name);
  }catch(x){setError(x instanceof Error?x.message:'文件解析失败，可以直接粘贴简历文字');}
  finally{setBusy(false);}
 };
 const start=async()=>{
  if(!loggedIn||!testsReady)return;
  if(!consent){setError('请先同意 AI 简历分析和岗位匹配。');return;}
  if(resume.replace(/\s/g,'').length<40){setError('请先上传可读取的简历，或粘贴至少40字的经历内容。');return;}
  setBusy(true);setError('');
  try{
   const result=await api<{task_id:string;background_scheduled:boolean}>('/start','POST',{
    resume_text:resume,role,city,consent:true,recovery_consent:true
   });
   sessionStorage.setItem('hhba:v5-test-task-id',result.task_id);
   setTaskId(result.task_id);setTask(null);setSelectedReportId(null);setOpenPanel(null);
   if(!result.background_scheduled)setError('任务已保存，但后台执行器没有确认启动，请检查当前任务状态。');
   void refresh(result.task_id).catch(()=>{});
   void api<{tasks:HistoryRow[]}>('/history').then(x=>setHistory(x.tasks||[])).catch(()=>{});
  }catch(e){setError(e instanceof Error?e.message:'启动失败');}
  finally{setBusy(false);}
 };
 const cancel=async()=>{
  if(!taskId||busy||!window.confirm('停止当前后台研究？已完成的匹配报告将加密保留，在保存期限内仍可查看。'))return;
  setBusy(true);setError('');
  try{
   await api('/cancel','POST',{task_id:taskId});
   await refresh(taskId);
  }catch(e){setError(e instanceof Error?e.message:'终止失败');}
  finally{setBusy(false);}
 };
 const viewArchive=async(id:string)=>{
  setBusy(true);setError('');
  try{
   const saved=await api<{task_id:string;reports:V5Report[]}>('/archive?id='+encodeURIComponent(id));
   sessionStorage.removeItem('hhba:v5-test-task-id');
   setTaskId(id);setSelectedReportId(null);setOpenPanel(null);
   setTask({id,status:'ARCHIVED',stage:'COMPLETE',target:20,
    candidates_found:saved.reports.length,jobs_reviewed:saved.reports.length,
    qualified_reports:saved.reports.length,search_rounds:0,reports:saved.reports});
  }catch(e){setError(e instanceof Error?e.message:'归档报告读取失败');}
  finally{setBusy(false);}
 };
 const saveArchive=async()=>{
  if(!taskId||busy||!task?.reports?.length||isActive||
   !window.confirm('单独授权将本次已完成的岗位匹配报告和其中的简历经历引文加密保存到个人账户，直到你主动删除；不保存原简历全文。确定归档？'))return;
  setBusy(true);setError('');
  try{
   await api('/archive','POST',{task_id:taskId,archive_consent:true});
   const stored=await api<{archives:ArchiveRow[]}>('/archives');
   setArchives(stored.archives||[]);
  }catch(e){setError(e instanceof Error?e.message:'加密归档失败');}
  finally{setBusy(false);}
 };
 const remove=async()=>{
  if(!taskId||busy||!window.confirm('永久删除本次简历、岗位报告和研究状态？此操作无法恢复。'))return;
  setBusy(true);setError('');
  try{
   if(task?.status==='ARCHIVED')await api('/archive/delete','POST',{task_id:taskId});
   else await api('/delete','POST',{task_id:taskId});
   const remaining=history.filter(x=>x.task_id!==taskId);setHistory(remaining);
   setArchives(old=>old.filter(x=>x.task_id!==taskId));
   sessionStorage.removeItem('hhba:v5-test-task-id');setTask(null);setTaskId(null);setSelectedReportId(null);setOpenPanel(null);
  }catch(e){const code=e instanceof Error?e.message:'';setError(code==='V5_TASK_BUSY'?'后台请求还在结束中，请稍后再试永久删除。':code||'永久删除失败');}
  finally{setBusy(false);}
 };
 const completion=useMemo(()=>Math.min(100,Math.round(count/20*100)),[count]);
 return <Shell user={user}>
  <main style={{maxWidth:900,margin:'32px auto 90px',padding:'0 16px',color:'#222d38'}}>
   <div style={{display:'flex',alignItems:'center',justifyContent:'space-between',gap:10,marginBottom:20}}>
    <a href="/candidate/match" style={{display:'flex',gap:6,alignItems:'center',fontSize:13,color:'#657280',textDecoration:'none'}}><ArrowLeft size={15}/> 返回匹配主页</a>
    <span style={{fontSize:12,padding:'6px 10px',background:'#e8f2fe',borderRadius:20,color:'#2368af'}}>V5 独立测试通道</span>
   </div>
   <h1 style={{fontSize:'clamp(25px,4vw,34px)',letterSpacing:'-0.035em',margin:'0 0 8px'}}>更专注的岗位匹配</h1>
   <p style={{fontSize:14,color:'#697787',lineHeight:1.8,margin:'0 0 25px'}}>真实岗位研究、简历依据对照、匹配报告逐份交付。先产生可读的 AI 参考报告，企业官方 JD 尚未核实时会明确标注，不将参考要求冒充企业要求。</p>
   {!loggedIn?<section style={BOX}>
    <h2 style={{fontSize:18}}>请先登录求职者账号</h2>
    <p style={{color:'#697787'}}>V5 使用同一账号，测试报告只对本人开放。</p>
    <a href="/candidate/login" style={{display:'inline-block',background:'#111f33',color:'#fff',padding:'11px 17px',borderRadius:12,textDecoration:'none'}}>前往登录</a>
   </section>:!testsReady?<section style={BOX}>
    <h2 style={{fontSize:18}}>V5 正在进行上线检查</h2>
    <p style={{color:'#68788a',lineHeight:1.8}}>目前尚未确认数据库、AI 模型和后台执行器全部可用，不会创建无法运行的空任务。</p>
    <button style={BTN} onClick={()=>window.location.reload()}><RefreshCw size={14}/> 刷新状态</button>
   </section>:<div style={{display:'grid',gap:18}}>
    {!taskId?<section style={BOX}>
     <h2 style={{fontSize:18,margin:'0 0 14px'}}>上传简历</h2>
     <label style={{display:'block',border:'1.5px dashed #c8d4e1',borderRadius:14,padding:'24px 18px',textAlign:'center',cursor:'pointer',background:'#f9fbfd'}}>
      <UploadCloud size={24} style={{display:'block',margin:'0 auto 8px',color:'#3d7dbb'}}/>
      <strong style={{fontSize:14}}>{fileName||'选择 PDF / DOCX 简历'}</strong>
      <input type="file" accept=".pdf,.docx" onChange={e=>{void selectFile(e);}} style={{display:'none'}} disabled={busy}/>
     </label>
     <label style={{display:'block',fontSize:13,color:'#556270',marginTop:15}}>或直接粘贴简历文字</label>
     <textarea aria-label="简历文字" value={resume} onChange={e=>setResume(e.target.value)}
      placeholder="支持粘贴完整工作经历与项目经历" style={{width:'100%',boxSizing:'border-box',marginTop:8,minHeight:120,border:'1px solid #e1e6eb',borderRadius:12,padding:13,fontSize:13,resize:'vertical'}}/>
     <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(180px,1fr))',gap:12,marginTop:12}}>
      <label style={{fontSize:13}}>意向岗位（选填）<input value={role} onChange={e=>setRole(e.target.value)} placeholder="如：区域督导" style={{display:'block',width:'100%',boxSizing:'border-box',padding:11,marginTop:6,border:'1px solid #e1e6eb',borderRadius:10}}/></label>
      <label style={{fontSize:13}}>意向城市（选填）<input value={city} onChange={e=>setCity(e.target.value)} placeholder="如：全国 / 济南" style={{display:'block',width:'100%',boxSizing:'border-box',padding:11,marginTop:6,border:'1px solid #e1e6eb',borderRadius:10}}/></label>
     </div>
     <label style={{display:'flex',alignItems:'flex-start',gap:8,fontSize:13,lineHeight:1.7,marginTop:18,color:'#586574'}}>
      <input type="checkbox" checked={consent} onChange={e=>setConsent(e.target.checked)} style={{marginTop:5}}/>
      我已阅读并同意《隐私政策》，授权进行 AI 简历分析与岗位匹配，并允许加密保存执行状态以恢复任务。
     </label>
     <button onClick={()=>{void start();}} disabled={busy||!consent} style={{...BTN,background:'#173451',color:'#fff',border:0,padding:'13px 22px',marginTop:17,opacity:(busy||!consent)?0.5:1}}>
      {busy?'正在处理…':'开始 V5 岗位研究'}
     </button>
    </section>:<section style={BOX}>
     <div style={{display:'flex',justifyContent:'space-between',alignItems:'center',gap:10,flexWrap:'wrap'}}>
      <div><div style={{fontSize:12,color:'#7a8997'}}>本次 V5 任务 · {task?.status==='COMPLETE'?'已完成':task?.status==='ARCHIVED'?'长期归档':'后台持续执行'}</div>
      <h2 style={{fontSize:20,margin:'6px 0'}}>{stage}</h2></div>
      {isActive?<button type="button" onClick={()=>{void cancel();}} disabled={busy} style={{...BTN,color:'#9c4844'}}><XCircle size={14}/> 停止并保留报告</button>:
       <div style={{display:'flex',gap:8,flexWrap:'wrap'}}>
        {count>0&&task?.status!=='ARCHIVED'&&!archives.some(a=>a.task_id===taskId)?
         <button type="button" disabled={busy} style={BTN} onClick={()=>{void saveArchive();}}>加密保存到我的匹配报告</button>:null}
        <button type="button" disabled={busy} style={BTN} onClick={()=>{sessionStorage.removeItem('hhba:v5-test-task-id');setTaskId(null);setTask(null);setPosition(0);}}>开始新任务</button>
        <button type="button" disabled={busy} style={{...BTN,color:'#9c4844'}} onClick={()=>{void remove();}}>永久删除资料</button>
       </div>}
     </div>
     <div style={{display:'flex',alignItems:'baseline',gap:8,marginTop:16}}><strong style={{fontSize:30}}>{count}</strong><span style={{fontSize:14,color:'#7b8793'}}>/ 20 份合格报告</span></div>
     <div style={{height:7,background:'#edf1f5',borderRadius:8,margin:'12px 0 14px',overflow:'hidden'}}><div style={{width:completion+'%',height:'100%',background:'#306eaf',transition:'width .3s'}}/></div>
     <div style={{display:'flex',gap:16,flexWrap:'wrap',color:'#788595',fontSize:12}}>
      <span>已发现候选 {task?.candidates_found||0}</span><span>已研究岗位 {task?.jobs_reviewed||0}</span>
      <span>搜索轮次 {task?.search_rounds||0}</span>
      <span>复用公开线索 {task?.public_assets_reused||0}</span>
      <span>模型 Token {((task?.model_usage?.input_tokens||0)+(task?.model_usage?.output_tokens||0)).toLocaleString('zh-CN')}</span>
      <span>首份报告 {friendlyDuration(task?.timing?.first_report_elapsed_ms)}</span>
      {task?.timing?.total_elapsed_ms!=null?<span>总耗时 {friendlyDuration(task.timing.total_elapsed_ms)}</span>:null}
      <span>已恢复异常 {task?.recovery?.recovered_steps||0} 次</span>
     </div>
     {task?.last_event?.kind?<p style={{fontSize:12,color:'#6b8292',margin:'12px 0 0'}}>
      最近成果：{task.last_event.kind==='REPORT_READY'?'新增完整匹配报告':
       task.last_event.kind==='CANDIDATES_FOUND'?'发现更多候选':
       task.last_event.kind==='OFFICIAL_HINTS_REUSED'?'找到可复核的官方岗位线索':
       task.last_event.kind==='PROFILE_READY'?'完成简历理解':'完成一次研究步骤'}
      {task.last_event.at?' · '+new Date(task.last_event.at).toLocaleTimeString('zh-CN'):''}
     </p>:null}
     {task?.last_error_code?<p role="status" style={{color:'#956044',fontSize:12}}>最近一次后台重试：{task.last_error_code}（不会把失败任务算作完成）</p>:null}
     <p style={{color:'#8b96a1',fontSize:12,margin:'15px 0 0'}}>离开页面后后台任务继续；重新打开此页面可读取已保存的真实进度。每份合格报告写入加密存储后，通过事件流通知前端；网络异常时保留定期刷新。</p>
    </section>}
    {!!archives.length?<section style={{...BOX,padding:16}}>
     <div style={{fontSize:13,fontWeight:600,marginBottom:10}}>我的长期匹配报告（独立授权、加密保存）</div>
     <div style={{display:'flex',gap:8,flexWrap:'wrap'}}>
      {archives.map(row=><button key={row.task_id} type="button" disabled={busy} style={{...BTN,fontSize:12}} onClick={()=>{void viewArchive(row.task_id);}}>
       {new Date(row.archived_at_ms).toLocaleDateString('zh-CN')} · {row.report_count} 份报告
      </button>)}
     </div>
    </section>:null}
    {!!history.length&&taskId?<section style={{...BOX,padding:16}}>
     <div style={{fontSize:13,fontWeight:600,marginBottom:10}}>我的匹配记录（保存期内）</div>
     <div style={{display:'flex',gap:8,flexWrap:'wrap'}}>
      {history.map(row=><button key={row.task_id} type="button" style={{...BTN,background:row.task_id===taskId?'#edf5ff':'#fff',fontSize:12}} onClick={()=>{
       setTaskId(row.task_id);setTask(null);setPosition(0);
       sessionStorage.setItem('hhba:v5-test-task-id',row.task_id);
       void refresh(row.task_id).catch(e=>setError(e instanceof Error?e.message:'记录读取失败'));
      }}>{new Date(row.updated_at_ms).toLocaleDateString('zh-CN')} · {row.state==='RUNNING'?'进行中':row.state==='COMPLETE'?'已完成':'已停止'}</button>)}
     </div>
    </section>:null}
    {report?<section style={BOX}>
     <div style={{display:'flex',justifyContent:'space-between',alignItems:'center',gap:10,fontSize:12,color:'#718292'}}>
      <span>岗位匹配报告 · {String(position+1).padStart(2,'0')} / {String(reports.length).padStart(2,'0')}</span>
      <strong style={{fontSize:26,color:'#356faa'}}>{report.match_score}<span style={{fontSize:12}}> / 100</span></strong>
     </div>
     <h2 style={{fontSize:23,margin:'4px 0'}}>{report.title}</h2>
     <p style={{fontSize:14,color:'#71818f',margin:'5px 0 12px'}}>{report.company} · {report.location}</p>
     <div style={{padding:12,background:'#f1f6fc',borderRadius:12,fontSize:12,color:'#52687e',lineHeight:1.7}}>
      <ShieldCheck size={15} style={{verticalAlign:'middle',marginRight:5}}/>
      AI 参考 JD · 尚未核实为企业官方招聘要求。评分是与真实简历经历的参考适配度，不是录用概率。
     </div>
     <h3 style={{fontSize:15,marginTop:21}}>匹配依据</h3>
     <p style={{fontSize:14,lineHeight:1.8}}>{report.reason}</p>
     {typeof report.evidence_coverage_percent==='number'?<p style={{fontSize:12,color:'#768697'}}>已分析要求的经历证据覆盖率：{report.evidence_coverage_percent}% · 参考分只依据已提交的简历证据校准，并非实际企业要求或录用概率。</p>:null}
     <blockquote style={{margin:'14px 0',padding:'13px 17px',borderLeft:'3px solid #4079b3',background:'#f9fbfe',color:'#556979',fontSize:13}}>简历原文：{report.resume_quote}</blockquote>
     <h3 style={{fontSize:15,marginTop:24}}>逐项经历对照</h3>
     {(report.comparisons||[]).map((row,i)=><div key={i} style={{padding:'13px 0',borderBottom:'1px solid #edf0f2',fontSize:13,lineHeight:1.65}}>
      <strong>{row.requirement}</strong><span style={{color:'#7d8b97',marginLeft:8}}>{row.status==='MATCH'?'经历吻合':row.status==='PARTIAL'?'部分适配':'需要补足'}</span>
      <div style={{color:'#556776',marginTop:4}}>{row.analysis}</div>
      {row.resume_evidence?<div style={{fontSize:12,color:'#8793a0'}}>简历依据：{row.resume_evidence}</div>:null}
     </div>)}
     <h3 style={{fontSize:15,marginTop:24}}>AI 参考岗位职责</h3>
     <p style={{fontSize:13,lineHeight:1.9,color:'#526374',whiteSpace:'pre-wrap'}}>{report.reference_jd}</p>
     <h3 style={{fontSize:15,marginTop:24}}>简历调整建议</h3>
     <ul style={{paddingLeft:20,color:'#516373',fontSize:13,lineHeight:1.9}}>{(report.advice||[]).map((x,i)=><li key={i}>{x}</li>)}</ul>
     <section style={{marginTop:22,padding:16,border:'1px solid #e3eaf2',borderRadius:14,background:'#fbfcfe'}}>
      <h3 style={{fontSize:15,margin:'0 0 7px'}}>针对这一岗位优化原 Word</h3>
      <p style={{fontSize:12,color:'#667a8a',lineHeight:1.8,margin:'0 0 12px'}}>
       采用上面的 AI 参考 JD 作为写作方向，不将其视为企业官方要求。原始 Word 仍由本人逐项确认修改，并保留独立岗位版本及 Word/PDF 导出能力。
      </p>
      {!wordResumes.length?<p style={{fontSize:13,color:'#617589'}}>尚未找到当前账号保存的 DOCX 简历。请先到 <a href="/candidate/account/resume">我的简历</a> 上传并保存原 Word，才能保留原格式优化。</p>:
      <div style={{display:'flex',gap:10,alignItems:'center',flexWrap:'wrap'}}>
       <select aria-label="选择本人原 Word 简历" value={selectedWordId} onChange={e=>{setSelectedWordId(e.target.value);setOptimizationOpen(false);}}
        style={{padding:9,border:'1px solid #dbe3ec',borderRadius:9,maxWidth:'100%'}}>
        {wordResumes.map(x=><option value={x.id} key={x.id}>{x.name}</option>)}
       </select>
       <button type="button" disabled={!targetJob||!selectedWord} style={BTN} onClick={()=>setOptimizationOpen(v=>!v)}>
        {optimizationOpen?'收起原 Word 优化':'打开 Word/PDF 定向优化'}
       </button>
      </div>}
      {optimizationOpen&&targetJob&&targetProfile&&selectedWord?
       <TargetedResumeOptimization key={selectedWord.id+':'+report.source_url}
        profile={targetProfile} job={targetJob} sourceResume={selectedWord}
        requireVerifiedJd={false} skipOfficialVerification={true}/>:null}
     </section>
     {safeJobUrl(report.source_url)?<a href={safeJobUrl(report.source_url)||'#'} target="_blank" rel="noopener noreferrer" style={{display:'inline-flex',gap:6,alignItems:'center',fontSize:13,color:'#2769ab',marginTop:12}}><ExternalLink size={14}/> 查看岗位来源（尚未核实为官方在招）</a>:null}
     <div style={{display:'flex',justifyContent:'space-between',alignItems:'center',marginTop:24}}>
      <button style={BTN} onClick={()=>setPosition(x=>Math.max(0,x-1))} disabled={position===0}><ArrowLeft size={14}/> 上一份</button>
      <button style={BTN} onClick={()=>setPosition(x=>Math.min(reports.length-1,x+1))} disabled={position>=reports.length-1}>下一份 <ArrowRight size={14}/></button>
     </div>
    </section>:taskId?<section style={{...BOX,textAlign:'center',color:'#758493',fontSize:13,padding:24}}>
     <FileText size={23} style={{margin:'0 auto 9px'}}/>
     第一份有简历依据的合格报告生成后将自动展示，当前尚无可以交付的报告。
    </section>:null}
   </div>}
   {error?<p role="alert" style={{background:'#fff5f3',border:'1px solid #f4dfdc',color:'#a64e45',padding:13,borderRadius:12,marginTop:16,fontSize:13}}>{error}</p>:null}
  </main>
 </Shell>;
}
