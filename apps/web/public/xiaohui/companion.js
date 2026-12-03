/* HHBA full-site companion. No network calls, demo panels, or task subscriptions. */
(function(global){
'use strict';
const KEY='hhba.xiaohui.preference.v1';
const IDLE=30000, PEEK=0.60, MARGIN=8, DRAG=7;
const clamp=(n,a,b)=>Math.max(a,Math.min(b,n));
function read(){try{return JSON.parse(localStorage.getItem(KEY)||'{}')||{};}catch{return {};}}
function save(v){try{localStorage.setItem(KEY,JSON.stringify(v));}catch{}}
function mount(options={}){
 if(document.querySelector('[data-hhba-pet-layer]'))return null;
 const pref=read(); if(pref.disabled===true)return null;
 const root=document.createElement('div');root.className='hhba-pet-layer';root.dataset.hhbaPetLayer='true';
 root.innerHTML='<div class="hhba-pet" data-instant="true"><div class="hhba-pet-pose"><div class="hhba-pet-stage"><img class="hhba-pet-photo" alt="" draggable="false" decoding="async"><canvas aria-hidden="true"></canvas><button type="button" class="hhba-pet-hit" aria-label="小汇：点击互动，方向键移动，Escape 隐藏，Delete 关闭"></button></div></div><button type="button" class="hhba-pet-close" aria-label="关闭小汇" title="关闭小汇" hidden>×</button></div>';
 const pet=root.firstElementChild,stage=root.querySelector('.hhba-pet-stage'),hit=root.querySelector('.hhba-pet-hit'),close=root.querySelector('.hhba-pet-close'),image=root.querySelector('img'),canvas=root.querySelector('canvas');
 document.body.append(root);
 let side=pref.side==='left'?'left':'right',ratio=Number.isFinite(pref.ratio)?clamp(pref.ratio,0,1):.79;
 let hidden=true,drag=null,rig=null,dead=false,idleTimer=0,closeTimer=0,entryTimer=0,entryFrame=0,frame2=0,hover=false,ready=false,guideActive=false;
 let pos={x:0,y:0},lastMouse=null,lastPet=0;
 const clean=[];const watchers=new Set(),activations=new Set();
 const listen=(target,name,fn,opt)=>{target.addEventListener(name,fn,opt);clean.push(()=>target.removeEventListener(name,fn,opt));};
 function snapshot(){return {side,hidden,dragging:!!drag,dead,ready,x:pos.x,y:pos.y,size:size(),viewportWidth:root.clientWidth,viewportHeight:root.clientHeight};}
 function notify(){const state=snapshot();for(const fn of watchers){try{fn(state);}catch{/* A guide subscriber must not break the pet. */}}}
 const reduced=()=>matchMedia('(prefers-reduced-motion: reduce)').matches;
 const mouseHover=e=>e.pointerType==='mouse'&&matchMedia('(any-hover: hover)').matches;
 function edgeRelease(b,x,type){const distance=type==='touch'||type==='pen'?Math.max(24,b.s*.72):Math.max(16,b.s*.38);return side==='left'?(x<=distance||pos.x<=MARGIN+8):(x>=b.w-distance||pos.x+b.s>=b.w-MARGIN-8);}
 const size=()=>pet.offsetWidth||156;
 function bounds(){const s=size(),w=root.clientWidth,h=root.clientHeight;return {s,w,h,top:MARGIN+Math.min(36,h*.07),bottom:Math.max(MARGIN, h-s-MARGIN)};}
 function yRange(b){return Math.max(0,b.bottom-b.top);}
 function yFromRatio(b){return Math.min(b.bottom,b.top)+yRange(b)*ratio;}
 function remember(){save({side,ratio,disabled:false});}
 function place(x,y){pos={x,y};pet.style.transform=`translate3d(${x.toFixed(2)}px,${y.toFixed(2)}px,0)`;notify();}
 function syncPose(){pet.dataset.side=side;pet.dataset.hidden=String(hidden);pet.dataset.peeking=String(hidden&&hover);rig?.setDockPose?.(hidden?(side==='left'?1:-1):0,0);}
 function dock(){const b=bounds();syncPose();const x=hidden?(side==='left'?-b.s*PEEK:b.w-b.s*(1-PEEK)):(side==='left'?MARGIN:Math.max(MARGIN,b.w-b.s-MARGIN));place(x,yFromRatio(b));}
 function hideClose(){clearTimeout(closeTimer);close.hidden=true;}
 function showClose(){if(hidden||drag)return;close.hidden=false;clearTimeout(closeTimer);closeTimer=setTimeout(()=>{if(!close.matches(':focus'))hideClose();},6500);}
 function hide(){if(dead||drag)return;cancelEntry();clearTimeout(idleTimer);hideClose();hover=false;hidden=true;dock();}
 function armIdle(){clearTimeout(idleTimer);if(dead||hidden||drag||hover||guideActive||document.hidden)return;idleTimer=setTimeout(()=>{if(!drag&&!hover)hide();},IDLE);}
 function reveal(greet=true){hidden=false;hover=false;dock();if(greet){rig?.play('greeting');}armIdle();}
 function cancelEntry(){clearTimeout(entryTimer);cancelAnimationFrame(entryFrame);cancelAnimationFrame(frame2);}
 function enter(){if(dead||ready)return;ready=true;dock();entryFrame=requestAnimationFrame(()=>{frame2=requestAnimationFrame(()=>{if(dead||drag)return;pet.dataset.instant='false';entryTimer=setTimeout(()=>{if(dead||drag)return;reveal(false);rig?.play('jump');setTimeout(()=>{if(!dead&&!hidden&&!drag)rig?.play('greeting');},950);},reduced()?0:300);});});}
 function activate(px,py){cancelEntry();if(hidden){reveal();showClose();}else{const b=hit.getBoundingClientRect(),x=(px-b.left)/b.width,y=(py-b.top)/b.height; if(y>.20&&y<.60&&x<.27)rig?.play('ear-left');else if(y>.20&&y<.60&&x>.73)rig?.play('ear-right');else rig?.play('greeting');showClose();armIdle();}for(const fn of activations){try{fn();}catch{/* Keep direct mascot interactions independent. */}}}
 function endDrag(e,cancel=false){const g=drag;if(!g||g.id!==e.pointerId)return;clearTimeout(g.hugTimer);drag=null;pet.dataset.dragging='false';pet.style.setProperty('--drag-lean','0deg');pet.style.setProperty('--lift','0px');if(g.moved){const b=bounds();side=pos.x+b.s/2<b.w/2?'left':'right';ratio=yRange(b)?clamp((pos.y-Math.min(b.top,b.bottom))/yRange(b),0,1):0;hidden=false;remember();if(!cancel&&edgeRelease(b,e.clientX,g.type))hide();else dock();}else if(!cancel&&!g.hug){activate(e.clientX,e.clientY);}else if(g.hug&&!cancel){showClose();}else{dock();} try{if(hit.hasPointerCapture(e.pointerId))hit.releasePointerCapture(e.pointerId);}catch{}hover=!hidden&&mouseHover(e)&&!cancel&&hit.matches(':hover');armIdle();}
 listen(hit,'pointerdown',e=>{if(dead||!e.isPrimary||e.button!==0||drag)return;cancelEntry();pet.dataset.instant='false';clearTimeout(idleTimer);if(!mouseHover(e)){hover=false;syncPose();}const rendered=pet.getBoundingClientRect();drag={id:e.pointerId,type:e.pointerType,x:e.clientX,y:e.clientY,ox:rendered.left-root.getBoundingClientRect().left,oy:rendered.top-root.getBoundingClientRect().top,moved:false,hug:false,lastX:e.clientX,hugTimer:0};const g=drag;g.hugTimer=setTimeout(()=>{if(drag===g&&!g.moved&&!hidden){g.hug=true;rig?.play('hug');}},550);try{hit.setPointerCapture(e.pointerId);}catch{/* Window release listeners recover capture failures. */}});
 listen(hit,'pointermove',e=>{const g=drag;if(!g||g.id!==e.pointerId){if(!hidden&&e.pointerType==='mouse'){const b=hit.getBoundingClientRect();const x=(e.clientX-b.left)/b.width,y=(e.clientY-b.top)/b.height;if(lastMouse&&y>.12&&y<.38&&x>.28&&x<.72&&Math.abs(e.clientX-lastMouse.x)>3&&Math.abs(e.clientY-lastMouse.y)<8&&performance.now()-lastPet>160){rig?.play('pet',clamp((x-.5)*5,-1,1));lastPet=performance.now();}lastMouse={x:e.clientX,y:e.clientY};}return;}
 const dx=e.clientX-g.x,dy=e.clientY-g.y;if(!g.moved&&Math.hypot(dx,dy)<DRAG)return;if(!g.moved){g.moved=true;clearTimeout(g.hugTimer);hideClose();hidden=false;hover=false;pet.dataset.dragging='true';syncPose();}const b=bounds();place(clamp(g.ox+dx,-b.s*.60,b.w-b.s*.40),clamp(g.oy+dy,Math.min(b.top,b.bottom),b.bottom));const lean=clamp((e.clientX-g.lastX)*.65,-14,14);g.lastX=e.clientX;pet.style.setProperty('--drag-lean',`${lean}deg`);pet.style.setProperty('--lift','-3px');rig?.setDockPose?.(0,lean/14);});
 listen(hit,'pointerup',e=>endDrag(e));listen(hit,'pointercancel',e=>endDrag(e,true));listen(hit,'lostpointercapture',e=>endDrag(e,true));
 listen(global,'pointerup',e=>endDrag(e));listen(global,'pointercancel',e=>endDrag(e,true));
 listen(hit,'pointerenter',e=>{if(!mouseHover(e)||drag)return;hover=true;clearTimeout(idleTimer);syncPose();});
 listen(hit,'pointerleave',e=>{if(drag||!mouseHover(e))return;hover=false;lastMouse=null;syncPose();armIdle();});
 listen(hit,'click',e=>{if(e.detail===0)activate(e.clientX,e.clientY);});
 listen(hit,'keydown',e=>{const b=bounds();if(e.key==='Delete'){e.preventDefault();disable();return;}if(e.key==='Escape'){e.preventDefault();hide();return;}if(['ArrowLeft','ArrowRight','ArrowUp','ArrowDown'].includes(e.key)){e.preventDefault();cancelEntry();hidden=false;if(e.key==='ArrowLeft'||e.key==='ArrowRight')side=e.key==='ArrowLeft'?'left':'right';else ratio=clamp(ratio+(e.key==='ArrowUp'?-1:1)*32/Math.max(1,yRange(b)),0,1);remember();dock();armIdle();}});
 listen(close,'click',disable);listen(close,'pointerenter',e=>{if(!mouseHover(e))return;hover=true;clearTimeout(idleTimer);});listen(close,'pointerleave',e=>{if(!mouseHover(e))return;hover=false;armIdle();});listen(close,'focus',()=>clearTimeout(closeTimer));listen(close,'blur',()=>{closeTimer=setTimeout(hideClose,6500);});
 listen(document,'pointerdown',e=>{if(pet.contains(e.target)||e.target?.closest?.('.hhba-xiaohui-guide')||drag)return;hideClose();if(e.pointerType==='touch'||e.pointerType==='pen'){hover=false;if(ready&&!hidden)hide();else armIdle();}},{capture:true,passive:true});
 listen(global,'resize',()=>{if(!drag)dock();},{passive:true});listen(document,'visibilitychange',()=>{if(document.hidden){clearTimeout(idleTimer);hideClose();}else{if(!matchMedia('(any-hover: hover)').matches)hover=false;armIdle();}});
 function destroy(){if(dead)return;dead=true;guideActive=false;notify();cancelEntry();clearTimeout(idleTimer);clearTimeout(closeTimer);if(drag)clearTimeout(drag.hugTimer);clean.forEach(fn=>fn());watchers.clear();activations.clear();rig?.destroy();root.remove();}
 function disable(){save({side,ratio,disabled:true});destroy();}
 image.src=options.image||new URL('original.png',options.base||document.baseURI).href;
 function loaded(){if(dead||ready)return;try{rig=global.HHBAMascot?.mount(canvas,{image,fallback:image,stage});}catch{}enter();}
 listen(image,'load',loaded,{once:true});listen(image,'error',()=>destroy(),{once:true});if(image.complete&&image.naturalWidth)loaded();
 dock();return {
  destroy,disable,
  subscribe(fn){watchers.add(fn);fn(snapshot());return ()=>watchers.delete(fn);},
  onActivate(fn){activations.add(fn);return ()=>activations.delete(fn);},
  setGuideActive(active){
   guideActive=!!active&&!dead;
   pet.dataset.speaking=String(guideActive);
   if(guideActive){clearTimeout(idleTimer);if(ready&&hidden)reveal(false);}
   else armIdle();
  },
  playGuide(action){if(!dead&&!reduced())rig?.play(action);}
 };
}
global.HHBASiteCompanion=Object.freeze({mount});
})(window);
