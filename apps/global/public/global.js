// English visual mirror of the existing domestic HHBA homepage.
// Only the independent international jobs API is queried; no domestic endpoints.
const byId=id=>document.getElementById(id);
const markets=[['US','United States'],['GB','United Kingdom'],['CA','Canada'],['AU','Australia'],['NZ','New Zealand'],['SG','Singapore'],['DE','Germany'],['JP','Japan'],['IE','Ireland'],['NL','Netherlands'],['DK','Denmark'],['FR','France']];
function icon(name,size=16){
 const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');
 svg.setAttribute('class','icon');svg.setAttribute('width',size);svg.setAttribute('height',size);
 const use=document.createElementNS('http://www.w3.org/2000/svg','use');
 use.setAttribute('href','/icons.svg#'+name);svg.appendChild(use);return svg;
}
function createJobCard(job){
 const article=document.createElement('article');article.className='unified-job-card';
 const head=document.createElement('div');head.className='unified-job-head';
 const brand=document.createElement('span');brand.className='unified-company-brand';
 const company=document.createElement('strong');company.textContent=job.employer;brand.appendChild(company);
 const badge=document.createElement('span');badge.className='mirror-job-tag';badge.textContent='Official JD archived';
 head.append(brand,badge);
 const title=document.createElement('h3');title.textContent=job.title;
 const city=document.createElement('p');city.className='mirror-job-location';city.textContent=job.city||'Location listed on employer site';
 const actions=document.createElement('div');actions.className='unified-job-actions';
 const link=document.createElement('a');
 link.href=job.official_url;link.target='_blank';link.rel='noopener noreferrer';
 link.textContent='View on employer website ';link.append(icon('arrow-up-right',14));
 actions.appendChild(link);article.append(head,title,city,actions);return article;
}
function initJobMarket(){
 const market=byId('market'),status=byId('status'),grid=byId('jobs'),form=byId('market-filters'),input=byId('job-query');
 if(!market||!status||!grid)return;
 const params=new URLSearchParams(location.search);if(markets.some(x=>x[0]===params.get('market')))market.value=params.get('market');
 if(input)input.value=(params.get('q')||'').slice(0,100);
 let active=null,jobs=[];
 const render=()=>{
  grid.replaceChildren();const needle=(input?.value||'').trim().toLowerCase();
  const matches=jobs.filter(j=>!needle||[j.title,j.employer,j.city].some(s=>String(s||'').toLowerCase().includes(needle)));
  for(const job of matches)grid.appendChild(createJobCard(job));
  if(!jobs.length)status.textContent='No independently verified job listings are available for this country yet. HHBA never publishes invented vacancies.';
  else if(!matches.length)status.textContent='No verified listings match your search. Try another role or country.';
  else status.textContent=matches.length+' verified '+(matches.length===1?'opportunity':'opportunities')+' from employer sources.';
 };
 async function load(){
  if(active)active.abort();active=new AbortController();const current=active;
  jobs=[];grid.replaceChildren();status.textContent='Checking independently verified employer opportunities…';
  try{
   const response=await fetch('/api/jobs?market='+encodeURIComponent(market.value),{signal:current.signal,cache:'no-store'});
   if(!response.ok)throw Error('unavailable');
   const payload=await response.json();
   if(active!==current)return;
   jobs=Array.isArray(payload.jobs)?payload.jobs.filter(j=>{
    try{const link=new URL(j.official_url);return link.protocol==='https:'}catch{return false}
   }):[];
   render();
  }catch(error){if(error.name==='AbortError'||active!==current)return;
   status.textContent='The international job library is temporarily unavailable. Please try again later.';
  }
 }
 form?.addEventListener('submit',event=>{event.preventDefault();render()});
 market.addEventListener('change',()=>{const url=new URL(location.href);url.searchParams.set('market',market.value);history.replaceState(null,'',url);load()});
 input?.addEventListener('input',()=>render());
 void load();
}
function initReviews(){
 const feedback=[
  'I used to send applications everywhere without much thought. After reviewing my experience carefully, I realized some important strengths were missing from my resume. Now I know what to check before applying.',
  'Several roles had almost the same title, but their requirements were quite different. I used to overlook those differences. Now I read the job requirements carefully before deciding where to apply.',
  'I used to send the same resume to every company. I changed the order of my project experience to put the most relevant work first. Nothing was invented; I simply explained my experience more clearly.',
  'At first I focused only on salary and job titles. Later I realized that probation terms and employment contracts mattered too. A good job search also means protecting your own interests.',
  'I once felt that my projects were too ordinary to write about. After reviewing them properly, I found clearer ways to explain what I had done and which problems I had solved.'
 ];
 const quote=byId('voice-quote'),count=byId('voice-count'),prev=byId('voice-prev'),next=byId('voice-next');
 if(!quote||!count||!prev||!next)return;
 let current=0;
 function show(nextIndex){current=(nextIndex+feedback.length)%feedback.length;quote.textContent='“'+feedback[current]+'”';count.textContent=String(current+1).padStart(2,'0')+' / 05';}
 prev.addEventListener('click',()=>show(current-1));next.addEventListener('click',()=>show(current+1));
 let touchX=null;const stage=document.querySelector('.home-voices-feature');
 stage?.addEventListener('touchstart',e=>{touchX=e.touches[0]?.clientX??null},{passive:true});
 stage?.addEventListener('touchend',e=>{if(touchX===null)return;const end=e.changedTouches[0]?.clientX??touchX;const delta=end-touchX;touchX=null;if(Math.abs(delta)>48)show(current+(delta<0?1:-1))},{passive:true});
 show(0);
}
function initLetter(){
 const dialog=byId('letter-dialog'),open=byId('read-letter'),close=byId('close-letter');
 if(!dialog||!open||!close)return;
 open.addEventListener('click',()=>dialog.showModal());
 close.addEventListener('click',()=>dialog.close());
 dialog.addEventListener('click',event=>{if(event.target===dialog)dialog.close()});
}
function initMarkets(){
 const track=byId('market-marquee'),run=track?.querySelector('.home-company-marquee-run');
 if(!track||!run)return;
 for(const [code,name] of markets.slice(6)){
  const li=document.createElement('li');li.className='home-company-marquee-item';
  const a=document.createElement('a');a.className='home-company-marquee-link';a.href='/jobs.html?market='+code;
  const span=document.createElement('span');span.className='home-company-marquee-icon';span.append(icon('globe',25));
  const title=document.createElement('span');title.className='home-company-marquee-name';title.textContent=name;
  a.append(span,title);li.appendChild(a);run.appendChild(li);
 }
 const duplicate=run.cloneNode(true);duplicate.classList.add('is-copy');duplicate.setAttribute('aria-hidden','true');duplicate.querySelectorAll('a').forEach(a=>a.tabIndex=-1);track.appendChild(duplicate);
}
function initMascot(){
 if(!window.HHBASiteCompanion)return;
 const existing=document.querySelector('[data-hhba-pet-layer]');
 if(existing)return;
 try{if(JSON.parse(localStorage.getItem('hhba.xiaohui.preference.v1')||'{}')?.disabled===true)return}catch{}
 window.HHBASiteCompanion.mount({image:'/xiaohui/original.png'});
}
document.addEventListener('DOMContentLoaded',()=>{initJobMarket();initReviews();initLetter();initMarkets()});
window.addEventListener('load',initMascot);
