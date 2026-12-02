import { useEffect, useRef, useState } from 'react';
import type { PointerEvent } from 'react';
import { homeVoiceAvatars } from '../data/homeVoiceAvatars';
import '../styles/home-voices.css';

type Voice = { id:string; name:string; avatar:number; kind:'experience'|'observation'; quote?:string };
const voices:Voice[] = [
 {id:'observation-1',name:'Steve Stanton',avatar:0,kind:'observation',quote:'身处奇点的开端，感觉真奇妙。我还是用老式方法刷牙，用普通卫生纸，仿佛还停留在20世纪80年代的聚集地。'},
 ...homeVoiceAvatars.slice(1).map((_,index):Voice=>({id:'anonymous-'+(index+1),name:'匿名体验者',avatar:index+1,kind:'experience'}))
];
// Only publish individual endorsements after receiving their actual approved wording.
// The supplied observation is explicitly not a product testimonial.
function VoiceCard({voice}:{voice:Voice}){
 return <article className="home-voices-card">
  <div className="home-voices-person">
   <img src={homeVoiceAvatars[voice.avatar]} alt="" width={56} height={56} decoding="async" loading="lazy"/>
   <div><h3>{voice.name}</h3><p>{voice.kind==='observation'?'职场观察 · 非平台评价':'匿名展示 · HHBA 体验者'}</p></div>
  </div>
  {voice.quote?<blockquote>{voice.quote}</blockquote>:<p className="home-voices-unpublished">个人评价暂未公开</p>}
 </article>;
}
export function HomeVoices(){
 const viewport=useRef<HTMLDivElement>(null);
 const run=useRef<HTMLDivElement>(null);
 const drag=useRef<{x:number;left:number}|null>(null);
 const hover=useRef(false);
 const focus=useRef(false);
 const lastManual=useRef(0);
 const [paused,setPaused]=useState(false);
 useEffect(()=>{
  const el=viewport.current;
  if(!el)return;
  const motion=window.matchMedia('(prefers-reduced-motion: reduce)');
  let frame=0, last=0, carry=0;
  const tick=(now:number)=>{
   const dt=last?Math.min(now-last,50):0;
   last=now;
   const distance=run.current?.offsetWidth||0;
   if(!paused&&!motion.matches&&!document.hidden&&!hover.current&&!focus.current&&!drag.current&&now-lastManual.current>2500&&distance>el.clientWidth){
    carry+=dt*.026;
    const whole=Math.floor(carry);
    if(whole){el.scrollLeft+=whole;carry-=whole;}
    if(el.scrollLeft>=distance)el.scrollLeft-=distance;
   }
   frame=requestAnimationFrame(tick);
  };
  frame=requestAnimationFrame(tick);
  return ()=>cancelAnimationFrame(frame);
 },[paused]);
 function startDrag(e:PointerEvent<HTMLDivElement>){
  if(e.pointerType!=='mouse'||e.button!==0)return;
  drag.current={x:e.clientX,left:e.currentTarget.scrollLeft};
  e.currentTarget.setPointerCapture(e.pointerId);
 }
 function moveDrag(e:PointerEvent<HTMLDivElement>){
  if(!drag.current)return;
  e.currentTarget.scrollLeft=drag.current.left+drag.current.x-e.clientX;
 }
 function stopDrag(){
  drag.current=null;
  lastManual.current=performance.now();
 }
 return <section className="home-voices" aria-labelledby="home-voices-title">
  <div className="home-voices-heading">
   <p className="home-voices-kicker">HHBA · REAL STORIES</p>
   <h2 id="home-voices-title">真实的人，真实的声音</h2>
   <p>首批体验朋友反馈良好。我们珍视每一次真实的体验，也尊重每一位体验者的隐私。</p>
   <button type="button" className="home-voices-toggle" aria-pressed={paused} onClick={()=>setPaused(v=>!v)}>{paused?'播放轮播':'暂停轮播'}</button>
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
    <div className="home-voices-run" ref={run}>{voices.map(v=><VoiceCard key={v.id} voice={v}/>)}</div>
    <div className="home-voices-run home-voices-copy" aria-hidden="true">{voices.map(v=><VoiceCard key={v.id} voice={v}/>)}</div>
   </div>
  </div>
  <p className="home-voices-note">体验反馈为汇方职场整理，匿名头像不代表公开个人评价；职场观察不代表对 HHBA 的推荐或背书。</p>
 </section>;
}
