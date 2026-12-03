import {useEffect,useState} from 'react';
import {useRoute} from '../router';
import {XiaoHuiAuthGuide,type XiaoHuiPet} from './XiaoHuiAuthGuide';

type Pet=XiaoHuiPet;
type SiteWindow=Window&{HHBASiteCompanion?:{mount:(options:{image:string})=>Pet|null};HHBAMascot?:unknown};
const base=import.meta.env.BASE_URL+'xiaohui/';
const interactionRevision='?v=20261203-auth-guide-v1';
let loading:Promise<void>|null=null;
function script(src:string){return new Promise<void>((resolve,reject)=>{const el=document.createElement('script');el.src=src;el.async=true;el.onload=()=>resolve();el.onerror=()=>{el.remove();reject(new Error('小汇资源加载失败'));};document.head.append(el);});}
function load(){
 if((window as SiteWindow).HHBASiteCompanion)return Promise.resolve();
 if(!loading)loading=(async()=>{if(!document.querySelector('link[data-hhba-pet-css]')){const link=document.createElement('link');link.rel='stylesheet';link.href=base+'companion.css'+interactionRevision;link.dataset.hhbaPetCss='true';await new Promise<void>((resolve,reject)=>{link.onload=()=>resolve();link.onerror=()=>{link.remove();reject(new Error('小汇样式加载失败'));};document.head.append(link);});}if(!(window as SiteWindow).HHBAMascot)await script(base+'mascot.js');await script(base+'companion.js'+interactionRevision);})().catch(error=>{loading=null;throw error;});return loading;
}
export function XiaoHuiGlobal(){
 const route=useRoute();
 const [pet,setPet]=useState<Pet|null>(null);
 useEffect(()=>{
  let disposed=false;
  let instance:Pet|null=null;
  try{if(JSON.parse(localStorage.getItem('hhba.xiaohui.preference.v1')||'{}')?.disabled===true)return;}catch{/* Private storage may be blocked. */}
  // Load only after the initial paint; a companion failure cannot affect authentication.
  const timer=window.setTimeout(()=>{
   load().then(()=>{
    if(disposed)return;
    instance=(window as SiteWindow).HHBASiteCompanion?.mount({image:base+'original.png'})??null;
    if(instance)setPet(instance);
   }).catch(()=>{/* Decorative assets are optional. */});
  },400);
  return()=>{
   disposed=true;window.clearTimeout(timer);
   instance?.destroy();
  };
 },[]);
 return <XiaoHuiAuthGuide pet={pet} route={route}/>;
}
