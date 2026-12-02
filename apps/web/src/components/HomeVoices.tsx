import { useEffect, useRef, useState } from 'react';
import type { KeyboardEvent, PointerEvent } from 'react';
import { ArrowUpRight, FileCheck2, HeartHandshake, Pause, Play, X, ZoomIn, ZoomOut } from 'lucide-react';
import { homeVoiceAvatars } from '../data/homeVoiceAvatars';
import '../styles/home-voices.css';

type Voice = {
 id:string;name:string;avatar:number;kind:'experience'|'observation';
 quote:string; encouragement?:string; offerIndex?:number;
};
const voices:Voice[] = [
 {id:'observation-1',name:'Steve Stanton',avatar:0,kind:'observation',
  quote:'身处奇点的开端，感觉真奇妙。我还是用老式方法刷牙，用普通卫生纸，仿佛还停留在20世纪80年代的聚集地。'},
 {id:'anonymous-1',name:'匿名体验者 01',avatar:1,kind:'experience',offerIndex:0,
  quote:'过去看过不少招聘信息，却总不确定自己适合什么方向。把经历和岗位要求放在一起分析后，思路清晰了许多，准备简历也更有重点。',
  encouragement:'不要因为暂时没有回音，就低估自己的可能。'},
 {id:'anonymous-2',name:'匿名体验者 02',avatar:2,kind:'experience',offerIndex:1,
  quote:'我更喜欢先弄明白岗位究竟需要什么，再决定怎么准备。比起盲目海投，有依据地做选择，会让我觉得每一次投递都更踏实。',
  encouragement:'好机会值得耐心寻找，你的努力也值得被看见。'},
 {id:'anonymous-3',name:'匿名体验者 03',avatar:3,kind:'experience',offerIndex:2,
  quote:'一份简历其实可以有很多种表达方式。针对不同岗位梳理自己的经历和优势，让我重新发现了一些以前忽略的能力。',
  encouragement:'别把一次没通过，当作对自己全部的评价。'},
 {id:'anonymous-4',name:'匿名体验者 04',avatar:4,kind:'experience',offerIndex:3,
  quote:'找工作不只是看岗位名称和工资，我也开始认真了解合同、试用期和劳动权益。做好准备、保护好自己，同样是职业成长的一部分。',
  encouragement:'拿到机会很重要，保护自己的权益也很重要。'},
 {id:'anonymous-5',name:'匿名体验者 05',avatar:5,kind:'experience',offerIndex:4,
  quote:'我喜欢把职业方向、岗位信息和简历准备放到一起思考。与其面对一堆链接不知从哪里开始，不如把适合自己的下一步想清楚。',
  encouragement:'不必和别人比较速度，走稳自己的路就好。'}
];
const offerTitles=[
 'Agent 开发工程师 · 录用通知',
 'Agent 应用开发 · 录取通知',
 '小米 · Offer 通知',
 '客服专员 · 入职通知',
 '初级数据分析师 · 录用通知'
];
function VoiceCard({voice,onOpen,clone=false,wasDragged}:{voice:Voice;onOpen:(voice:Voice)=>void;clone?:boolean;wasDragged:()=>boolean}){
 const available=voice.offerIndex!==undefined;
 const open=()=>{if(available&&!wasDragged())onOpen(voice);};
 const keyOpen=(e:KeyboardEvent<HTMLElement>)=>{
  if(!available||clone)return;
  if(e.key==='Enter'||e.key===' '){e.preventDefault();open();}
 };
 return <article className={'home-voices-card'+(available?' home-voices-card--open':'')}
   role={available?'button':undefined} tabIndex={available&&!clone?0:undefined}
   aria-label={available?'查看'+voice.name+'的录用通知展示':undefined}
   onClick={open} onKeyDown={keyOpen}>
  <div className="home-voices-person">
   <img src={homeVoiceAvatars[voice.avatar]} alt="" width={54} height={54} decoding="async" loading="lazy"/>
   <div><h3>{voice.name}</h3><p>{voice.kind==='observation'?'职场观察 · 非 HHBA 评价':'匿名展示 · 体验者授权文案'}</p></div>
  </div>
  <p className="home-voices-quote">{voice.quote}</p>
  {voice.encouragement&&<div className="home-voices-personal-note">
   <span>想对正在求职的你说</span><p>{voice.encouragement}</p>
  </div>}
  {available&&<div className="home-voices-offer-action">
   <span><FileCheck2 size={15} aria-hidden="true"/> 查看 Offer 片段</span><ArrowUpRight size={15} aria-hidden="true"/>
  </div>}
 </article>;
}
export function HomeVoices(){
 const viewport=useRef<HTMLDivElement>(null);
 const run=useRef<HTMLDivElement>(null);
 const drag=useRef<{x:number;left:number}|null>(null);
 const dragged=useRef(false);
 const hover=useRef(false);
 const focus=useRef(false);
 const lastManual=useRef(0);
 const previousFocus=useRef<HTMLElement|null>(null);
 const closeButton=useRef<HTMLButtonElement|null>(null);
 const [paused,setPaused]=useState(false);
 const [selected,setSelected]=useState<Voice|null>(null);
 const [zoomed,setZoomed]=useState(false);
 useEffect(()=>{
  const el=viewport.current;
  if(!el)return;
  const motion=window.matchMedia('(prefers-reduced-motion: reduce)');
  let frame=0,last=0,carry=0;
  const tick=(now:number)=>{
   const dt=last?Math.min(now-last,50):0;
   last=now;
   const distance=run.current?.offsetWidth||0;
   if(!paused&&!selected&&!motion.matches&&!document.hidden&&!hover.current&&!focus.current&&!drag.current&&now-lastManual.current>2500&&distance>el.clientWidth){
    carry+=dt*.026;
    const whole=Math.floor(carry);
    if(whole){el.scrollLeft+=whole;carry-=whole;}
    if(el.scrollLeft>=distance)el.scrollLeft-=distance;
   }
   frame=requestAnimationFrame(tick);
  };
  frame=requestAnimationFrame(tick);
  return ()=>cancelAnimationFrame(frame);
 },[paused,selected]);
 useEffect(()=>{
  if(!selected)return;
  const before=document.body.style.overflow;
  document.body.style.overflow='hidden';
  const onKey=(e:globalThis.KeyboardEvent)=>{if(e.key==='Escape')setSelected(null);};
  window.addEventListener('keydown',onKey);
  closeButton.current?.focus();
  return ()=>{
   document.body.style.overflow=before;
   window.removeEventListener('keydown',onKey);
   previousFocus.current?.focus();
  };
 },[selected]);
 function startDrag(e:PointerEvent<HTMLDivElement>){
  if(e.pointerType!=='mouse'||e.button!==0)return;
  dragged.current=false;
  drag.current={x:e.clientX,left:e.currentTarget.scrollLeft};
 }
 function moveDrag(e:PointerEvent<HTMLDivElement>){
  if(!drag.current)return;
  if(Math.abs(e.clientX-drag.current.x)>6&&!dragged.current){
   dragged.current=true;
   e.currentTarget.setPointerCapture(e.pointerId);
  }
  if(dragged.current)e.currentTarget.scrollLeft=drag.current.left+drag.current.x-e.clientX;
 }
 function stopDrag(){
  drag.current=null;
  lastManual.current=performance.now();
 }
 function openOffer(voice:Voice){
  previousFocus.current=document.activeElement instanceof HTMLElement?document.activeElement:null;
  setZoomed(false);
  setSelected(voice);
 }
 return <section className="home-voices" aria-labelledby="home-voices-title">
  <div className="home-voices-heading">
   <p className="home-voices-kicker">HHBA · REAL STORIES</p>
   <h2 id="home-voices-title">每一份认可，都是我们前进的动力</h2>
   <p>每一次真实的体验，都让我们变得更好。</p>
   <button type="button" className="home-voices-toggle" aria-pressed={paused} onClick={()=>setPaused(v=>!v)}>
    {paused?<Play size={12} aria-hidden="true"/>:<Pause size={12} aria-hidden="true"/>}{paused?'继续播放':'暂停轮播'}
   </button>
  </div>
  <div className="home-voices-viewport" ref={viewport} tabIndex={0} aria-label="横向浏览体验者与职场观察"
   onPointerEnter={e=>{if(e.pointerType==='mouse')hover.current=true;}}
   onPointerLeave={()=>{hover.current=false;}}
   onPointerDown={startDrag} onPointerMove={moveDrag} onPointerUp={stopDrag} onPointerCancel={stopDrag} onLostPointerCapture={stopDrag}
   onTouchStart={()=>{lastManual.current=performance.now();hover.current=true;}}
   onTouchEnd={()=>{hover.current=false;lastManual.current=performance.now();}}
   onTouchCancel={()=>{hover.current=false;lastManual.current=performance.now();}}
   onWheel={()=>{lastManual.current=performance.now();}}
   onFocus={()=>{focus.current=true;}} onBlur={()=>{focus.current=false;}}>
   <div className="home-voices-track">
    <div className="home-voices-run" ref={run}>{voices.map(v=><VoiceCard key={v.id} voice={v} onOpen={openOffer} wasDragged={()=>dragged.current}/>)}</div>
    <div className="home-voices-run home-voices-copy" aria-hidden="true">{voices.map(v=><VoiceCard key={v.id} voice={v} clone onOpen={openOffer} wasDragged={()=>dragged.current}/>)}</div>
   </div>
  </div>
  <p className="home-voices-note">评价为获授权的展示文案，不代表逐字原话。录用通知片段由体验者提供并隐去部分信息，不能据此认定录用由 HHBA 促成；Steve Stanton 的职场观察不代表平台背书。</p>
  <div className="home-voices-message" aria-label="送给每一位正在求职的人">
   <HeartHandshake size={23} strokeWidth={1.6} aria-hidden="true"/>
   <p className="home-voices-message-kicker">TO EVERY DREAM CHASER · 致每一位追梦者</p>
   <h3>别因为暂时没有收到那封 Offer，就怀疑自己的价值。</h3>
   <p>你认真走过的每一步，都在让你离理想的未来更近一点。</p>
   <strong>下一封写着「恭喜录用」的通知，也许就属于你。</strong>
   <small>HHBA 汇方职场 · 让机会与人才，找到彼此。</small>
  </div>
  {selected?.offerIndex!==undefined&&<div className="home-voices-modal-backdrop" onMouseDown={e=>{if(e.target===e.currentTarget)setSelected(null);}}>
   <section className="home-voices-modal" role="dialog" aria-modal="true" aria-labelledby="home-voices-dialog-title" aria-describedby="home-voices-dialog-description">
    <div className="home-voices-modal-header">
     <div><span>OFFER · PRIVACY PREVIEW</span><h3 id="home-voices-dialog-title">{offerTitles[selected.offerIndex]}</h3></div>
     <button ref={closeButton} type="button" className="home-voices-modal-close" aria-label="关闭录用通知预览" onClick={()=>setSelected(null)}><X size={21}/></button>
    </div>
    <p id="home-voices-dialog-description" className="home-voices-modal-description">展示所提供通知书的局部原图。薪资、联系方式与其他个人信息未公开，不代表 HHBA 保证或促成录用。</p>
    <div className={'home-voices-image-wrap'+(zoomed?' is-zoomed':'')}>
     <img src={import.meta.env.BASE_URL+'home-voices/offer-'+(selected.offerIndex+1)+'.webp'}
      alt={offerTitles[selected.offerIndex]+'的隐私裁切原图'} decoding="async"/>
    </div>
    <button type="button" className="home-voices-zoom" onClick={()=>setZoomed(v=>!v)}>
     {zoomed?<ZoomOut size={15}/>:<ZoomIn size={15}/>} {zoomed?'恢复大小':'放大查看'}
    </button>
   </section>
  </div>}
 </section>;
}
