const market=document.querySelector('#market'),status=document.querySelector('#status'),jobs=document.querySelector('#jobs');
let requestId=0;
async function load(){
 const id=++requestId; jobs.replaceChildren();status.textContent='Checking the international job library…';
 try{
  const response=await fetch('/api/jobs?market='+encodeURIComponent(market.value),{cache:'no-store'});
  if(!response.ok)throw Error('unavailable');
  const result=await response.json();if(id!==requestId)return;
  status.textContent=result.jobs.length?result.jobs.length+' verified opportunities':'No verified opportunities are available in this market yet.';
  for(const job of result.jobs){const li=document.createElement('li'),a=document.createElement('a'),p=document.createElement('div');a.href=job.official_url;a.target='_blank';a.rel='noopener noreferrer';a.textContent=job.title;p.textContent=[job.employer,job.city].filter(Boolean).join(' · ');li.append(a,p);jobs.append(li)}
 }catch{if(id===requestId)status.textContent='The international job library is temporarily unavailable.'}
}
market.addEventListener('change',load);load();