import {mountSiriOrb} from '/domestic/siri-orb-engine.js';
const canvas=document.getElementById('mirror-siri-canvas');
let orb=null;
if(canvas){
 try{orb=mountSiriOrb(canvas,{imageSrc:'/images/hhba-siri-orb-reference.webp',phase:'exploring'});}catch{canvas.style.backgroundImage="url('/images/hhba-siri-orb-reference.webp')";canvas.style.backgroundSize='contain';}
 window.addEventListener('pagehide',()=>orb?.destroy(),{once:true});
}
const file=document.getElementById('resume-file'),drop=document.getElementById('resume-drop'),name=document.getElementById('resume-file-name'),status=document.getElementById('resume-file-status');
function selectFile(item){
 if(!item)return;
 if(!/\.(pdf|docx)$/i.test(item.name)||item.size>12*1024*1024){
  status.textContent='Please choose a PDF or DOCX file under 12 MB for this preview.';
  return;
 }
 name.textContent=item.name;
 status.textContent='Selected locally · File contents have not been read, saved or uploaded.';
}
file?.addEventListener('change',()=>selectFile(file.files?.[0]));
drop?.addEventListener('dragover',e=>{e.preventDefault();drop.classList.add('is-dragging')});
drop?.addEventListener('dragleave',()=>drop.classList.remove('is-dragging'));
drop?.addEventListener('drop',e=>{e.preventDefault();drop.classList.remove('is-dragging');selectFile(e.dataTransfer.files?.[0])});
const messages={
 portrait:'Career Profile: resume evidence and transferable experience will appear here after real analysis.',
 explore:'Opportunity Research: verified employer sources and live research activity will appear here after integration.',
 reports:'Research Reports: completed evidence-based reports will appear here. No sample reports are presented as real results.'
};
const tabs=document.querySelectorAll('#research-tabs [role="tab"]'),message=document.getElementById('research-stage-message');
tabs.forEach(tab=>tab.addEventListener('click',()=>{
 tabs.forEach(item=>{const active=item===tab;item.setAttribute('aria-selected',String(active));item.classList.toggle('is-selected',active)});
 message.textContent=messages[tab.dataset.stage]||'This feature is not active yet.';
}));
document.getElementById('preview-consent')?.addEventListener('change',event=>{
 document.getElementById('match-availability').textContent=event.target.checked?'Acknowledged. This remains a visual preview; AI matching is not yet connected.':'AI matching is not available in this visual preview. No payment or research will be initiated.';
});
