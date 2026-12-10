const TEST_BRANCH='chore/hhba-capacity-smoke-20261208';
const SAFE_PATHS=['/','/api/public/homepage','/api/metrics/public','/api/_ops/capacity-db-test','/api/_ops/capacity-jd-read'];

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
 return json({
  ok:true,
  environment:'preview',
  branch,
  readOnly:true,
  allowedPaths:SAFE_PATHS,
 });
}
