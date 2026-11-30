import {useId} from 'react';
import type {NativeMatchProgress} from '../services/resumeMatch';

/**
 * Original HHBA glass-light orb, visually informed by the supplied reference.
 * SVG and CSS are local: no Apple asset, video, external image, API or timer.
 * It stays mounted above the three tab panels while their content changes.
 */
export function ResearchGlassOrb({pending,failed,stage,message,stale}:{pending:boolean;failed:boolean;stage:NativeMatchProgress;message:string;stale:boolean}){
 const uid=useId().replace(/:/g,'');
 const id=(name:string)=>uid+'-'+name;
 const animated=pending&&!failed&&!stale;
 const title=failed?'研究已中断，已有成果保留':stale?'正在确认研究执行状态':pending?'正在为你研究职业机会':'本轮研究已结束';
 return <section className="hhba-rf-intelligence" aria-label="AI 研究状态" data-hhba-orb-state={animated?'active':failed||stale?'paused':'complete'} data-hhba-orb-present="true">
  <div className="hhba-rf-glass-stage" aria-hidden="true">
   <div className="hhba-rf-glass-aura"/>
   <svg className="hhba-rf-glass-orb" width="168" height="168" viewBox="0 0 200 200" aria-hidden="true" focusable="false">
    <defs>
     <radialGradient id={id('body')} cx="33%" cy="24%" r="83%">
      <stop offset="0" stopColor="#e6e9ff" stopOpacity=".82"/>
      <stop offset=".22" stopColor="#8f79c2" stopOpacity=".75"/>
      <stop offset=".52" stopColor="#2c427d" stopOpacity=".95"/>
      <stop offset=".83" stopColor="#122849"/>
      <stop offset="1" stopColor="#0b1537"/>
     </radialGradient>
     <linearGradient id={id('pink')} x1="0" x2=".8" y1="0" y2="1">
      <stop stopColor="#bc76e5"/><stop offset=".45" stopColor="#fb69bc"/><stop offset="1" stopColor="#fb85c9" stopOpacity=".2"/>
     </linearGradient>
     <linearGradient id={id('cyan')} x1="0" x2="1" y1="0" y2=".7">
      <stop stopColor="#268de7" stopOpacity=".4"/><stop offset=".5" stopColor="#6ff8ef"/><stop offset="1" stopColor="#91fae2" stopOpacity=".5"/>
     </linearGradient>
     <linearGradient id={id('lavender')} x1=".2" x2="1" y1="0" y2="1">
      <stop stopColor="#b9bbff" stopOpacity=".08"/><stop offset=".56" stopColor="#d79dff"/><stop offset="1" stopColor="#ed6fb4" stopOpacity=".7"/>
     </linearGradient>
     <linearGradient id={id('rim')} x1=".1" x2=".9" y1="0" y2="1">
      <stop stopColor="#e5a7f4"/><stop offset=".25" stopColor="#8dbafd"/><stop offset=".52" stopColor="#a7f9ef"/><stop offset=".75" stopColor="#bc75cf"/><stop offset="1" stopColor="#6377c2"/>
     </linearGradient>
     <radialGradient id={id('core')}>
      <stop stopColor="#fff"/><stop offset=".33" stopColor="#f9ffff" stopOpacity=".95"/><stop offset="1" stopColor="#a4f5ff" stopOpacity="0"/>
     </radialGradient>
     <radialGradient id={id('shine')} cx="27%" cy="20%" r="83%">
      <stop stopColor="#fff" stopOpacity=".64"/><stop offset=".33" stopColor="#fff" stopOpacity=".16"/><stop offset=".74" stopColor="#fff" stopOpacity="0"/><stop offset="1" stopColor="#77ecff" stopOpacity=".14"/>
     </radialGradient>
     <clipPath id={id('clip')}><circle cx="100" cy="100" r="85"/></clipPath>
     <filter id={id('soft')} x="-30%" y="-30%" width="160%" height="160%"><feGaussianBlur stdDeviation="5"/></filter>
    </defs>
    <circle cx="100" cy="100" r="85" fill={`url(#${id('body')})`}/>
    <g clipPath={`url(#${id('clip')})`}>
     <g className="hhba-rf-glass-ribbons">
      <path d="M23 78 C46 22 105 31 144 68 S181 121 166 132 C144 144 117 112 91 94 C68 79 44 78 23 93Z" fill={`url(#${id('pink')})`} opacity=".76"/>
      <path d="M1 132 C47 122 58 66 92 84 C114 96 132 137 185 104 L184 131 C153 164 131 143 105 131 C80 115 52 143 12 165Z" fill={`url(#${id('cyan')})`} opacity=".86"/>
      <path d="M54 158 C77 136 92 73 119 48 C139 27 147 43 130 86 C114 122 119 157 130 185" fill="none" stroke={`url(#${id('lavender')})`} strokeWidth="26" strokeLinecap="round" opacity=".78"/>
      <path d="M31 127 C68 109 93 75 124 84 C147 91 163 107 184 79" stroke="#bbfff5" strokeWidth="13" strokeLinecap="round" opacity=".62" fill="none"/>
      <path d="M45 140 C76 112 100 105 152 97" stroke="#e8ffff" strokeWidth="7" strokeLinecap="round" opacity=".85" fill="none"/>
     </g>
     <path d="M56 127 Q92 79 125 84 L164 102 Q126 110 104 108Z" fill={`url(#${id('core')})`} opacity=".95"/>
     <ellipse cx="101" cy="100" rx="39" ry="31" fill={`url(#${id('core')})`} opacity=".6" filter={`url(#${id('soft')})`}/>
     <circle cx="100" cy="100" r="84" fill={`url(#${id('shine')})`}/>
    </g>
    <circle cx="100" cy="100" r="84.5" fill="none" stroke={`url(#${id('rim')})`} strokeWidth="2.3" opacity=".88"/>
    <ellipse cx="73" cy="53" rx="46" ry="15" transform="rotate(-30 73 53)" fill="#fff" opacity=".14" filter={`url(#${id('soft')})`}/>
    <path d="M37 65 C55 31 97 19 125 28" fill="none" stroke="#fff" strokeWidth="2.2" strokeLinecap="round" opacity=".22"/>
   </svg>
  </div>
  <div className="hhba-rf-intelligence-copy">
   <span className="hhba-rf-intelligence-kicker">HHBA · AI CAREER INTELLIGENCE</span>
   <h2>{title}</h2>
   <p role="status" aria-live="polite">{message}</p>
   {pending&&!failed&&<span className="hhba-rf-intelligence-stage" data-research-stage={stage}>当前阶段：{stage==='parsing'?'简历理解':stage==='planning'?'职业方向研究':stage==='searching'?'招聘来源研究':stage==='reading'?'岗位信息整理':stage==='researching'?'企业岗位核验':stage==='writing'?'报告编写':stage==='scoring'?'匹配分析':stage==='waiting'?'研究接续':'任务准备'}</span>}
  </div>
 </section>;
}
