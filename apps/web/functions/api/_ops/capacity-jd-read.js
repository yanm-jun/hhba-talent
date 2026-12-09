const TEST_BRANCH='chore/hhba-capacity-smoke-20261208';

const json=(value,status=200)=>new Response(JSON.stringify(value),{
 status,
 headers:{
  'Content-Type':'application/json; charset=utf-8',
  'Cache-Control':'no-store',
  'X-Content-Type-Options':'nosniff',
  'X-Robots-Tag':'noindex, nofollow',
 }
});

export async function onRequestGet({request,env}){
 const branch=typeof env?.CF_PAGES_BRANCH==='string'?env.CF_PAGES_BRANCH:'';
 const host=new URL(request.url).hostname.toLowerCase();
 if(branch!==TEST_BRANCH||host==='hhba-talent.pages.dev'||!host.endsWith('.hhba-talent.pages.dev')){
  return new Response(null,{status:404,headers:{'Cache-Control':'no-store'}});
 }
 const db=env?.HHBA_JOB_JD_DB;
 if(typeof db?.withSession!=='function')return json({ok:false,error:'PREVIEW_D1_SESSIONS_UNAVAILABLE'},503);
 const started=Date.now();
 try{
  const session=db.withSession('first-unconstrained');
  const result=await session.prepare(
   "SELECT enterprise,recruitment_url FROM hhba_industry_employer_links "+
   "WHERE source_kind IN ('official_public_careers_evidence','previously_reviewed_official','historical_employer_profile_official_portal') "+
   "AND recruitment_url LIKE 'https://%' ORDER BY enterprise,recruitment_url LIMIT 24"
  ).all();
  const rows=Array.isArray(result?.results)?result.results:[];
  const meta=result?.meta||{};
  return json({
   ok:true,
   environment:'preview',
   branch,
   readOnly:true,
   database:'preview-public-jd',
   rows:rows.length,
   servedByRegion:meta.served_by_region??null,
   servedByPrimary:meta.served_by_primary??null,
   sqlDurationMs:meta.timings?.sql_duration_ms??null,
   durationMs:Date.now()-started,
  });
 }catch{
  return json({ok:false,error:'PREVIEW_PUBLIC_JD_READ_FAILED'},503);
 }
}
