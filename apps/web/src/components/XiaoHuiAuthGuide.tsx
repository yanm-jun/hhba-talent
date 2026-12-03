import {createPortal} from 'react-dom';
import {useCallback,useEffect,useRef,useState} from 'react';
import '../styles/xiaohui-auth-guide.css';

export type XiaoHuiPose={
 side:'left'|'right';hidden:boolean;dragging:boolean;dead:boolean;ready:boolean;
 x:number;y:number;size:number;viewportWidth:number;viewportHeight:number;
};
export type XiaoHuiPet={
 destroy:()=>void;
 subscribe:(listener:(pose:XiaoHuiPose)=>void)=>(()=>void);
 onActivate:(listener:()=>void)=>(()=>void);
 setGuideActive:(active:boolean)=>void;
 playGuide:(action:string)=>void;
};

const SEEN='hhba.xiaohui.auth-guide.seen.v1';
const steps=[
 {title:'欢迎来到汇方职场',body:'你好呀！我是小汇。让我用四个步骤，带你了解 HHBA 如何帮你认真寻找适合自己的职业机会。',action:'greeting'},
 {title:'01 · 全网深度探索',body:'以 1000–2000 条岗位线索为研究目标，优先追踪企业官方招聘信息，不再局限于简单关键词搜索。',action:'greeting'},
 {title:'02 · 精准筛选 500 个候选岗位',body:'结合你的学历、技能、工作经历与求职意向，筛选具有研究价值、与你职业方向相关的岗位机会。',action:'ear-right'},
 {title:'03 · 形成 20 份深度研究报告',body:'深入分析岗位要求、个人优势、能力差距与匹配理由，让你知道哪些机会更值得认真申请。',action:'ear-left'},
 {title:'04 · 根据岗位详情优化简历',body:'针对不同公司的具体岗位要求，生成相应的简历优化版本，帮助你更清晰地展示真实经历和职业优势。',action:'hug'}
] as const;

const authRoute=(route:string)=>route==='/auth'||/^\/candidate\/(?:login|register|email-login|email-register)$/.test(route);
const useMedia=(query:string)=>{
 const [matches,setMatches]=useState(()=>typeof window!=='undefined'&&window.matchMedia(query).matches);
 useEffect(()=>{
  const media=window.matchMedia(query);
  const update=()=>setMatches(media.matches);
  update();media.addEventListener('change',update);
  return()=>media.removeEventListener('change',update);
 },[query]);
 return matches;
};

export function XiaoHuiAuthGuide({pet,route}:{pet:XiaoHuiPet|null;route:string}){
 const eligible=authRoute(route);
 const compact=useMedia('(max-width:700px)');
 const reduced=useMedia('(prefers-reduced-motion: reduce)');
 const [pose,setPose]=useState<XiaoHuiPose|null>(null);
 const [step,setStep]=useState<number|null>(null);
 const [expanded,setExpanded]=useState(false);
 const [paused,setPaused]=useState(false);
 const [backgrounded,setBackgrounded]=useState(false);
 const stepRef=useRef(step);
 const hasBeenVisible=useRef(false);
 stepRef.current=step;
 const open=useCallback(()=>{
  if(!pet||!eligible)return;
  try{sessionStorage.setItem(SEEN,'1');}catch{/* Private browsing can block storage. */}
  hasBeenVisible.current=false;
  pet.setGuideActive(true);
  setExpanded(!compact);setPaused(false);setStep(0);
 },[pet,eligible,compact]);
 const close=useCallback(()=>{
  setStep(null);setPaused(false);pet?.setGuideActive(false);
 },[pet]);
 useEffect(()=>{
  if(!pet)return;
  const stop=pet.subscribe(next=>{
   setPose(previous=>previous&&Object.keys(next).every(key=>
    previous[key as keyof XiaoHuiPose]===next[key as keyof XiaoHuiPose])?previous:next);
   if(next.ready&&!next.hidden)hasBeenVisible.current=true;
   if((next.dead||(next.ready&&next.hidden&&hasBeenVisible.current))&&stepRef.current!==null){
    setStep(null);pet.setGuideActive(false);
   }
  });
  return stop;
 },[pet]);
 useEffect(()=>{
  if(!pet||!eligible){close();return;}
  const detach=pet.onActivate(open);
  const timer=window.setTimeout(()=>{
   let seen=false;try{seen=sessionStorage.getItem(SEEN)==='1';}catch{}
   if(!seen)open();
  },1200);
  return()=>{window.clearTimeout(timer);detach();};
 },[pet,eligible,open,close]);
 useEffect(()=>{
  if(!eligible||step===null||!pet)return;
  pet.setGuideActive(true);
  if(!compact||expanded)pet.playGuide(steps[step].action);
  return()=>{pet.setGuideActive(false);};
 },[eligible,step,pet,compact,expanded]);
 useEffect(()=>{
  if(step===null||paused||backgrounded||reduced||(compact&&!expanded))return;
  const timer=window.setTimeout(()=>setStep(current=>current===null?null:current<steps.length-1?current+1:null),
   step===0?4300:step===steps.length-1?8200:7400);
  return()=>window.clearTimeout(timer);
 },[step,paused,backgrounded,reduced,compact,expanded]);
 useEffect(()=>{
  const visibility=()=>setBackgrounded(document.hidden);
  document.addEventListener('visibilitychange',visibility);
  return()=>document.removeEventListener('visibilitychange',visibility);
 },[]);
 useEffect(()=>{
  if(!eligible||step===null)return;
  const onFocus=(event:FocusEvent)=>{
   const target=event.target;
   if(target instanceof Element&&target.closest('.hhba-phone-form,.auth-layout .form-card'))close();
  };
  document.addEventListener('focusin',onFocus,true);
  return()=>document.removeEventListener('focusin',onFocus,true);
 },[eligible,step,close]);
 if(!pet||!eligible||step===null||!pose||pose.hidden||pose.dead||!pose.ready)return null;
 const isBrief=compact&&!expanded;
 const width=Math.min(isBrief?214:compact?308:348,Math.max(175,pose.viewportWidth-24));
 const left=Math.max(12,Math.min(pose.viewportWidth-width-12,
  pose.side==='left'?pose.x+pose.size-12:pose.x-width+12));
 const desiredTop=isBrief?pose.y-118:compact?pose.y-276:pose.y-65;
 const top=Math.max(12,Math.min(pose.viewportHeight-(isBrief?130:compact?254:230),desiredTop));
 const entry=steps[step];
 const next=()=>{if(step===steps.length-1)close();else setStep(index=>index===null?null:index+1);};
 return createPortal(
  <section className="hhba-xiaohui-guide" data-side={pose.side} data-compact={String(compact)}
   data-brief={String(isBrief)} style={{left,top,width}} aria-label="小汇介绍汇方职场的求职服务"
   onMouseEnter={()=>setPaused(true)} onMouseLeave={()=>setPaused(false)}
   onFocusCapture={()=>setPaused(true)}
   onBlurCapture={event=>{if(!event.currentTarget.contains(event.relatedTarget as Node))setPaused(false);}}>
   <button type="button" className="hhba-xiaohui-guide-close" aria-label="关闭小汇介绍" onClick={close}>×</button>
   {isBrief?<>
    <span className="hhba-xiaohui-guide-eyebrow">小汇 · 为你介绍 HHBA</span>
    <p className="hhba-xiaohui-guide-brief">嗨！想看看我如何帮你寻找适合的工作吗？</p>
    <button type="button" className="hhba-xiaohui-guide-link" onClick={()=>{setExpanded(true);setStep(0);}}>
     了解更多 <span aria-hidden="true">→</span>
    </button>
   </>:<>
    <div className="hhba-xiaohui-guide-eyebrow">
     <span className="hhba-xiaohui-guide-live" aria-hidden="true"/>
     小汇说 · {step===0?'欢迎':'求职指南'}
     <span className="hhba-xiaohui-guide-count">{String(step).padStart(2,'0')} / 04</span>
    </div>
    <h3 aria-live="polite" aria-atomic="true">{entry.title}</h3>
    <p className="hhba-xiaohui-guide-body">{entry.body}</p>
    <div className="hhba-xiaohui-guide-footer">
     <div className="hhba-xiaohui-guide-progress" aria-label={`第 ${step} 段，共四段`}>
      {[1,2,3,4].map(n=><span key={n} className={step>=n?'is-active':''}/>)}
     </div>
     <button type="button" className="hhba-xiaohui-guide-link" onClick={next}>
      {step===0?'开始了解':step===4?'我知道了':'下一条'} <span aria-hidden="true">→</span>
     </button>
    </div>
   </>}
  </section>,document.body
 );
}
