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
 const db=env?.HHBA_PNVS_AUTH_DB;
 if(!db?.prepare)return json({ok:false,error:'PREVIEW_D1_BINDING_MISSING'},503);
 const started=Date.now();
 try{
  const row=await db.prepare('SELECT COUNT(*) AS slots FROM hhba_v5_admission_slots').first();
  const slots=Number(row?.slots);
  if(!Number.isSafeInteger(slots)||slots<0)return json({ok:false,error:'PREVIEW_D1_SCHEMA_UNAVAILABLE'},503);
  return json({
   ok:true,
   environment:'preview',
   branch,
   readOnly:true,
   database:'preview-staging',
   slots,
   durationMs:Date.now()-started,
  });
 }catch{
  return json({ok:false,error:'PREVIEW_D1_READ_FAILED'},503);
 }
}
