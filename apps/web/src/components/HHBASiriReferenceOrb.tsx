import {useEffect,useRef,useState} from 'react';
import {mountSiriOrb} from './siri-orb-engine.js';
import './hhba-siri-orb.css';

type SiriPhase='analyzing'|'exploring'|'verifying'|'writing'|'paused'|'completed';
type Props={taskId:string;completedReports:number;phase:SiriPhase;active:boolean};
/** HHBA reference-faithful liquid glass orb. The supplied image is a user reference;
 * it is not Apple's animation code. The host supplies only real report count. */
export function HHBASiriReferenceOrb({taskId,completedReports,phase,active}:Props){
 const canvas=useRef<HTMLCanvasElement>(null);
 const engine=useRef<ReturnType<typeof mountSiriOrb>|null>(null);
 const last=useRef({taskId,completedReports});
 const timer=useRef<ReturnType<typeof setTimeout>|null>(null);
 const [beat,setBeat]=useState(false);
 useEffect(()=>{
  if(!canvas.current)return;
  const imageSrc=`${import.meta.env.BASE_URL}images/hhba-siri-orb-reference.webp`;
  const instance=mountSiriOrb(canvas.current,{imageSrc,phase});
  engine.current=instance;
  return ()=>{instance.destroy();engine.current=null;};
 // Mount exactly once: never dispose WebGL when the research phase changes.
 },[]);
 useEffect(()=>{engine.current?.setPhase(phase);},[phase]);
 useEffect(()=>{
  const before=last.current;
  last.current={taskId,completedReports};
  // Avoid false pulses on task switch, initial mount, and recovery of old results.
  if(before.taskId!==taskId||!active||completedReports<=before.completedReports)return;
  if(timer.current)clearTimeout(timer.current);
  setBeat(false);
  const frame=requestAnimationFrame(()=>setBeat(true));
  timer.current=setTimeout(()=>setBeat(false),1000);
  return ()=>cancelAnimationFrame(frame);
 },[taskId,completedReports,active]);
 useEffect(()=>()=>{if(timer.current)clearTimeout(timer.current);},[]);
 return <div className={'hhba-siri-orb'+(beat?' is-report-delivered':'')}
  data-phase={phase} data-completed-reports={completedReports}
  data-energy="vivid" data-glow="off"
  role="img" aria-label={phase==='paused'?'AI 研究状态待确认':phase==='completed'?'AI 研究已结束':'AI 正在研究职业机会'}>
   <span className="hhba-siri-orb__aura" aria-hidden="true"/>
   <span className="hhba-siri-orb__ripple" aria-hidden="true"/>
   <span className="hhba-siri-orb__body" aria-hidden="true">
    <canvas className="hhba-siri-orb__canvas" ref={canvas}/>
   </span>
 </div>;
}
