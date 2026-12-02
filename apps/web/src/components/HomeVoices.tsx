import {useEffect,useRef,useState} from 'react';
import type {TouchEvent} from 'react';
import {ArrowLeft,ArrowRight,HeartHandshake,Maximize2,Pause,Play,Quote,X,ZoomIn,ZoomOut} from 'lucide-react';
import {homeVoiceAvatars} from '../data/homeVoiceAvatars';
import '../styles/home-voices.css';

type Voice={
 id:string;name:string;avatar:number;kind:'experience'|'observation';
 quote:string;encouragement?:string;offerIndex?:number;topic:string;
};
const stories:Voice[]=[
 {id:'anonymous-1',name:'匿名体验者 01',avatar:1,kind:'experience',offerIndex:0,topic:'求职方向 · 个人经历梳理',
  quote:'过去看过不少招聘信息，却总不确定自己适合什么方向。把经历和岗位要求放在一起分析后，思路清晰了许多，准备简历也更有重点。',
  encouragement:'不要因为暂时没有回音，就低估自己的可能。'},
 {id:'anonymous-2',name:'匿名体验者 02',avatar:2,kind:'experience',offerIndex:1,topic:'岗位研究 · 投递准备',
  quote:'我更喜欢先弄明白岗位究竟需要什么，再决定怎么准备。比起盲目海投，有依据地做选择，会让我觉得每一次投递都更踏实。',
  encouragement:'好机会值得耐心寻找，你的努力也值得被看见。'},
 {id:'anonymous-3',name:'匿名体验者 03',avatar:3,kind:'experience',offerIndex:2,topic:'简历优化 · 能力表达',
  quote:'一份简历其实可以有很多种表达方式。针对不同岗位梳理自己的经历和优势，让我重新发现了一些以前忽略的能力。',
  encouragement:'别把一次没通过，当作对自己全部的评价。'},
 {id:'anonymous-4',name:'匿名体验者 04',avatar:4,kind:'experience',offerIndex:3,topic:'劳动权益 · 求职保障',
  quote:'找工作不只是看岗位名称和工资，我也开始认真了解合同、试用期和劳动权益。做好准备、保护好自己，同样是职业成长的一部分。',
  encouragement:'拿到机会很重要，保护自己的权益也很重要。'},
 {id:'anonymous-5',name:'匿名体验者 05',avatar:5,kind:'experience',offerIndex:4,topic:'职业探索 · 机会判断',
  quote:'我喜欢把职业方向、岗位信息和简历准备放到一起思考。与其面对一堆链接不知从哪里开始，不如把适合自己的下一步想清楚。',
  encouragement:'不必和别人比较速度，走稳自己的路就好。'},
 {id:'observation-1',name:'Steve Stanton',avatar:0,kind:'observation',topic:'职场观察 · 不代表 HHBA 推荐',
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
 const [playing,setPlaying]=useState(false);
 const [preview,setPreview]=useState<number|null>(null);
 const [zoomed,setZoomed]=useState(false);
 const [imageError,setImageError]=useState(false);
 const section=useRef<HTMLElement>(null);
 const startX=useRef<number|null>(null);
 const modal=useRef<HTMLDivElement>(null);
 const returnFocus=useRef<HTMLElement|null>(null);
 const closeButton=useRef<HTMLButtonElement>(null);
 const voice=stories[active];
 const hasOffer=voice.offerIndex!==undefined;

 useEffect(()=>{
  if(!playing||preview!==null)return;
  const reduce=window.matchMedia('(prefers-reduced-motion: reduce)');
  const handle=window.setInterval(()=>{
   if(!document.hidden&&!reduce.matches&&!section.current?.matches(':hover')&&!section.current?.contains(document.activeElement)){
    setActive(v=>(v+1)%stories.length);
   }
  },12000);
  return ()=>window.clearInterval(handle);
 },[playing,preview]);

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
  setPlaying(false);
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

 return <section className="home-voices" ref={section} aria-labelledby="home-voices-title">
  <header className="home-voices-heading">
   <p className="home-voices-kicker">HHBA · REAL STORIES</p>
   <h2 id="home-voices-title">每一份认可，都是我们前进的动力</h2>
   <p>每一次真实的体验，都让我们变得更好。</p>
  </header>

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

   <article className="home-voices-story" key={'story-'+voice.id} aria-live={playing?'off':'polite'}>
    <div className="home-voices-person">
     <img src={homeVoiceAvatars[voice.avatar]} alt="" width={58} height={58} decoding="async"/>
     <div className="home-voices-person-copy">
      <h3>{voice.name}</h3>
      <p>{voice.kind==='observation'?'职场观察 · 非平台评价':'匿名体验者 · 授权整理文案'}</p>
     </div>
    </div>
    <p className="home-voices-topic">{voice.topic}</p>
    <blockquote>“{voice.quote}”</blockquote>
    {voice.encouragement&&<div className="home-voices-personal-note">
      <span>想对正在求职的你说</span>
      <p>{voice.encouragement}</p>
    </div>}
    {hasOffer?<div className="home-voices-story-result">
      <span className="home-voices-result-label">对应展示的录用材料</span>
      <strong>{offerTitles[voice.offerIndex!]}</strong>
      <button type="button" onClick={()=>openOffer(voice.offerIndex!)}>
       查看完整 Offer <Maximize2 size={15} aria-hidden="true"/>
      </button>
     </div>:<p className="home-voices-observation-note">这段内容属于职场观察，不关联 Offer，也不代表对 HHBA 的评价或背书。</p>}
   </article>
  </div>

  <nav className="home-voices-controls" aria-label="切换职业故事">
   <button type="button" className="home-voices-arrow" aria-label="上一位体验者" onClick={()=>navigate(-1)}><ArrowLeft size={19}/></button>
   <span className="home-voices-counter" aria-label={'当前第'+(active+1)+'项，共'+stories.length+'项'}>{count}</span>
   <button type="button" className="home-voices-arrow" aria-label="下一位体验者" onClick={()=>navigate(1)}><ArrowRight size={19}/></button>
   <button type="button" className="home-voices-autoplay" aria-pressed={playing} onClick={()=>setPlaying(v=>!v)}>
    {playing?<Pause size={13} aria-hidden="true"/>:<Play size={13} aria-hidden="true"/>}{playing?'暂停自动切换':'自动播放'}
   </button>
  </nav>

  <p className="home-voices-note">匿名评价为获授权的展示文案，并非逐字原话。录用通知由提供方预先打码并以原图比例完整展示；材料本身不证明录用由 HHBA 促成。五份材料目前按上传顺序关联头像。</p>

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
