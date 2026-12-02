const headers = {'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'};
const respond=(body,status=200)=>new Response(JSON.stringify(body),{status,headers});
export async function onRequestGet({request,env}){
 if(!env.GLOBAL_JOB_ASSETS) return respond({error:'International job library is unavailable.'},503);
 const url=new URL(request.url);
 const market=(url.searchParams.get('market')||'').toUpperCase();
 if(!/^[A-Z]{2}$/.test(market)) return respond({error:'Select a supported country.'},400);
 try{
  const supported=await env.GLOBAL_JOB_ASSETS.prepare('SELECT code FROM global_markets WHERE code=?').bind(market).first();
  if(!supported)return respond({error:'Unsupported country.'},400);
  const result=await env.GLOBAL_JOB_ASSETS.prepare("SELECT j.id,j.title,j.city,j.official_url,j.checked_at,e.name AS employer FROM global_jobs j JOIN global_employers e ON e.id=j.employer_id AND e.market_code=j.market_code WHERE j.market_code=? AND j.status='active' AND j.jd_status='official_verified' AND j.checked_at IS NOT NULL AND e.verified_at IS NOT NULL AND (j.expires_at IS NULL OR datetime(j.expires_at)>datetime('now')) ORDER BY j.checked_at DESC LIMIT 50").bind(market).all();
  return respond({market,jobs:result.results.filter(j=>{try{return new URL(j.official_url).protocol==='https:'}catch{return false}})});
 }catch{return respond({error:'International job library is unavailable.'},503)}
}
