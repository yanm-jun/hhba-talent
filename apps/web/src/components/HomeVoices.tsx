import {useEffect,useRef,useState} from 'react';
import type {TouchEvent} from 'react';
import {ChevronLeft,ChevronRight,HeartHandshake,Maximize2,Quote,X,ZoomIn,ZoomOut} from 'lucide-react';
import {homeVoiceAvatars} from '../data/homeVoiceAvatars';
import '../styles/home-voices.css';

type Voice={
 id:string;name:string;avatar:number;kind:'experience'|'observation';
 quote:string;offerIndex?:number;
};
// Five conversational marketing drafts are arranged by the supplied Offer order.
// Keep these as authorized edited feedback, not verbatim claims or HHBA placement claims.
const stories:Voice[]=[
 {id:'anonymous-1',name:'匿名求职者',avatar:1,kind:'experience',offerIndex:0,
  quote:'我之前找工作基本就是海投，看到差不多的岗位就投。后来认真把自己的经历捋了一遍，才发现简历里有些重点一直没写清楚。至少现在投之前，我知道该先看什么了。'},
 {id:'anonymous-2',name:'匿名求职者',avatar:2,kind:'experience',offerIndex:1,
  quote:'看着都叫 Agent 岗，点进去才发现要求差得还挺多。我以前根本没仔细看这些区别，现在会先把岗位要求看明白，再决定要不要投，省得瞎忙活。'},
 {id:'anonymous-3',name:'匿名求职者',avatar:3,kind:'experience',offerIndex:2,
  quote:'以前给每家公司投的都是同一版简历。后来把项目经历的顺序调了一下，和岗位更相关的放前面。其实没有添什么新东西，就是把自己做过的事讲明白了。'},
 {id:'anonymous-4',name:'匿名求职者',avatar:4,kind:'experience',offerIndex:3,
  quote:'刚开始找工作，我眼里只有工资和岗位名。后来才意识到试用期、合同这些也得提前弄清楚。工作要认真找，自己的权益也不能马虎。'},
 {id:'anonymous-5',name:'匿名求职者',avatar:5,kind:'experience',offerIndex:4,
  quote:'我之前总觉得自己的项目太普通，简历上写不出什么。重新梳理之后才发现，做过什么、解决过什么问题，其实还是有东西能好好讲清楚的。'},
 {id:'observation-1',name:'Steve Stanton',avatar:0,kind:'observation',
  quote:'身处奇点的开端，感觉真奇妙。我还是用老式方法刷牙，用普通卫生纸，仿佛还停留在20世纪80年代的聚集地。'}
];
const offerTitles=[
 'Agent 开发工程师 · 录用通知书',
 'Agent 应用开发 · 录取通知书',
 '小米 · Offer',
 '客服专员 · 入职通知书',
 '初级数据分析师 · 员工录用通知书'
];
// Immutable filenames reuse the *same* original uploaded bytes. A new path prevents
// old, cropped Offer responses from surviving in browser or CDN caches.
const originalOfferFiles=[
 'offer-1-original-e1747f93.webp',
 'offer-2-original-54e4ba73.webp',
 'offer-3-original-ec75c0ad.webp',
 'offer-4-original-7a8da1a0.webp',
 'offer-5-original-cee5ea82.webp'
] as const;
const imageUrl=(index:number)=>import.meta.env.BASE_URL+'home-voices/'+originalOfferFiles[index];

export function HomeVoices(){
 const [active,setActive]=useState(0);
 const [preview,setPreview]=useState<number|null>(null);
 const [zoomed,setZoomed]=useState(false);
 const [imageError,setImageError]=useState(false);
 const startX=useRef<number|null>(null);
 const modal=useRef<HTMLDivElement>(null);
 const returnFocus=useRef<HTMLElement|null>(null);
 const closeButton=useRef<HTMLButtonElement>(null);
 const voice=stories[active];
 const hasOffer=voice.offerIndex!==undefined;

 useEffect(()=>{
  if(preview===null)return;
  const oldOverflow=document.body.style.overflow;
  document.body.style.overflow='hidden';
  closeButton.current?.focus();
  function onKeyDown(event:globalThis.KeyboardEvent){
   if(event.key==='Escape'){event.preventDefault();setPreview(null);return;}
   if(event.key!=='Tab'||!modal.current)return;
   const controls=Array.from(modal.current.querySelectorAll<HTMLButtonElement>('button:not(:disabled)'));
   const first=controls[0],last=controls[controls.length-1];
   if(!first||!last)return;
   if(event.shiftKey&&document.activeElement===first){event.preventDefault();last.focus();}
   if(!event.shiftKey&&document.activeElement===last){event.preventDefault();first.focus();}
  }
  window.addEventListener('keydown',onKeyDown);
  return ()=>{
   document.body.style.overflow=oldOverflow;
   window.removeEventListener('keydown',onKeyDown);
   returnFocus.current?.focus();
  };
 },[preview]);

 function navigate(delta:number){
  setImageError(false);
  setActive(v=>(v+delta+stories.length)%stories.length);
 }
 function onTouchStart(event:TouchEvent<HTMLDivElement>){
  startX.current=event.touches[0]?.clientX??null;
 }
 function onTouchEnd(event:TouchEvent<HTMLDivElement>){
  if(startX.current===null)return;
  const delta=(event.changedTouches[0]?.clientX??startX.current)-startX.current;
  startX.current=null;
  if(Math.abs(delta)>=55)navigate(delta<0?1:-1);
 }
 function openOffer(index:number){
  returnFocus.current=document.activeElement instanceof HTMLElement?document.activeElement:null;
  setZoomed(false);
  setPreview(index);
 }
 const count=String(active+1).padStart(2,'0')+' / '+String(stories.length).padStart(2,'0');

 return <section className="home-voices" aria-labelledby="home-voices-title">
  <header className="home-voices-heading">
   <p className="home-voices-kicker">HHBA · REAL STORIES</p>
   <h2 id="home-voices-title">每一份认可，都是我们前进的动力</h2>
   <p>每一次真实的体验，都让我们变得更好。</p>
  </header>

  <div className="home-voices-stage">
   <button type="button" className="home-voices-arrow home-voices-arrow--previous" aria-label="上一位体验者" onClick={()=>navigate(-1)}><ChevronLeft size={26} aria-hidden="true"/></button>
   <div className="home-voices-feature" onTouchStart={onTouchStart} onTouchEnd={onTouchEnd}
   aria-roledescription="轮播" aria-label="职业体验与录用成果展示">
   <div className="home-voices-media" key={'media-'+voice.id}>
    {hasOffer?<button type="button" className="home-voices-offer-image"
      onClick={()=>openOffer(voice.offerIndex!)} aria-label={'放大查看'+offerTitles[voice.offerIndex!]+'完整原图'}>
      <img src={imageUrl(voice.offerIndex!)} alt={offerTitles[voice.offerIndex!]+'完整原图，个人信息由提供者打码'}
       decoding="async" loading="lazy" onError={()=>setImageError(true)}/>
      {imageError&&<span className="home-voices-image-fallback">图片暂无法显示，请刷新重试</span>}
      <span className="home-voices-image-hint"><Maximize2 size={14} aria-hidden="true"/> 点击查看完整原图</span>
     </button>:
     <div className="home-voices-observation-image">
      <img src={homeVoiceAvatars[voice.avatar]} alt="" decoding="async"/>
      <span><Quote size={18} aria-hidden="true"/> 职场观察</span>
     </div>}
   </div>

   <article className="home-voices-story" key={'story-'+voice.id} aria-live="polite">
    <div className="home-voices-person">
     <img src={homeVoiceAvatars[voice.avatar]} alt="" width={58} height={58} decoding="async"/>
     <div className="home-voices-person-copy">
      <h3>{voice.name}</h3>
      <p>{voice.kind==='observation'?'职场观察 · 非平台评价':'经授权整理的使用感受'}</p>
     </div>
    </div>
    <blockquote>“{voice.quote}”</blockquote>
    {hasOffer?<div className="home-voices-story-result">
      <span className="home-voices-result-label">录用材料 · {offerTitles[voice.offerIndex!]}</span>
      <button type="button" onClick={()=>openOffer(voice.offerIndex!)}>
       查看这份 Offer <Maximize2 size={15} aria-hidden="true"/>
      </button>
     </div>:<p className="home-voices-observation-note">这段内容属于职场观察，不关联 Offer，也不代表对 HHBA 的评价或背书。</p>}
   </article>
  </div>

   <button type="button" className="home-voices-arrow home-voices-arrow--next" aria-label="下一位体验者" onClick={()=>navigate(1)}><ChevronRight size={26} aria-hidden="true"/></button>
  </div>
  <div className="home-voices-controls" aria-label="当前展示序号">
   <span className="home-voices-counter" aria-label={'当前第'+(active+1)+'项，共'+stories.length+'项'}>{count}</span>
  </div>

  <aside className="home-voices-message" aria-label="送给每一位正在求职的人">
   <HeartHandshake size={23} strokeWidth={1.6} aria-hidden="true"/>
   <p className="home-voices-message-kicker">TO EVERY DREAM CHASER · 致每一位追梦者</p>
   <h3>别因为暂时没有收到那封 Offer，就怀疑自己的价值。</h3>
   <p>你认真走过的每一步，都在让你离理想的未来更近一点。</p>
   <strong>下一封写着「恭喜录用」的通知，也许就属于你。</strong>
   <small>HHBA 汇方职场 · 让机会与人才，找到彼此。</small>
  </aside>

  {preview!==null&&<div className="home-voices-modal-backdrop" onMouseDown={e=>{if(e.target===e.currentTarget)setPreview(null);}}>
   <div ref={modal} className="home-voices-modal" role="dialog" aria-modal="true" aria-labelledby="home-voices-dialog-title" aria-describedby="home-voices-dialog-description">
    <header className="home-voices-modal-header">
     <div><span>OFFER · ORIGINAL VIEW</span><h3 id="home-voices-dialog-title">{offerTitles[preview]}</h3></div>
     <button ref={closeButton} type="button" className="home-voices-modal-close" aria-label="关闭录用通知" onClick={()=>setPreview(null)}><X size={21}/></button>
    </header>
    <p id="home-voices-dialog-description" className="home-voices-modal-description">完整展示提供者事先打码的原始文件，不裁剪；支持放大查看。材料仅作个人经历展示，不代表 HHBA 促成录用。</p>
    <div className={'home-voices-image-wrap'+(zoomed?' is-zoomed':'')}>
     <img src={imageUrl(preview)} alt={offerTitles[preview]+'完整的已打码原始图片'} decoding="async"/>
    </div>
    <button type="button" className="home-voices-zoom" onClick={()=>setZoomed(v=>!v)}>
     {zoomed?<ZoomOut size={15}/>:<ZoomIn size={15}/>} {zoomed?'恢复大小':'放大查看'}
    </button>
   </div>
  </div>}
 </section>;
}
