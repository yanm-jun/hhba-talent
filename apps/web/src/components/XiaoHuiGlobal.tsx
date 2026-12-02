import {useEffect} from 'react';

type Pet={destroy:()=>void};
type SiteWindow=Window&{HHBASiteCompanion?:{mount:(options:{image:string})=>Pet|null};HHBAMascot?:unknown};
const base=import.meta.env.BASE_URL+'xiaohui/';
const interactionRevision='?v=20261202-mobile-hide-1';
let loading:Promise<void>|null=null;
function script(src:string){return new Promise<void>((resolve,reject)=>{const el=document.createElement('script');el.src=src;el.async=true;el.onload=()=>resolve();el.onerror=()=>{el.remove();reject(new Error('小汇资源加载失败'));};document.head.append(el);});}
function load(){
 if((window as SiteWindow).HHBASiteCompanion)return Promise.resolve();
 if(!loading)loading=(async()=>{if(!document.querySelector('link[data-hhba-pet-css]')){const link=document.createElement('link');link.rel='stylesheet';link.href=base+'companion.css'+interactionRevision;link.dataset.hhbaPetCss='true';await new Promise<void>((resolve,reject)=>{link.onload=()=>resolve();link.onerror=()=>{link.remove();reject(new Error('小汇样式加载失败'));};document.head.append(link);});}if(!(window as SiteWindow).HHBAMascot)await script(base+'mascot.js');await script(base+'companion.js'+interactionRevision);})().catch(error=>{loading=null;throw error;});return loading;
}
export function XiaoHuiGlobal(){
 useEffect(()=>{let disposed=false;let pet:Pet|null=null;try{if(JSON.parse(localStorage.getItem('hhba.xiaohui.preference.v1')||'{}')?.disabled===true)return;}catch{/* Storage may be blocked. */}
 // Defer secondary decoration until after initial site paint. Never block application rendering.
 const timer=window.setTimeout(()=>{load().then(()=>{if(!disposed)pet=(window as SiteWindow).HHBASiteCompanion?.mount({image:base+'original.png'})??null;}).catch(()=>{/* Decorative pet must not crash the site. */});},400);
 return()=>{disposed=true;window.clearTimeout(timer);pet?.destroy();};},[]);
 return null;
}
