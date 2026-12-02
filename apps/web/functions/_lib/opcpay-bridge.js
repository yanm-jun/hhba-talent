// HHBA Pages Functions adapter for the opcpay v0.3.5 HTTP contract.
// The npm SDK uses node:fs/node:url and runs on Node 18+; Cloudflare Pages
// Functions use this server-only fetch adapter without shipping the SDK or key.
import {sessionOfBearer,getUserByPhone,sha256Hex} from './real-auth.js';
const API='https://ai6666.com/opcpay/api/pay/v1';
export const paymentEnabled=env=>env?.HHBA_OPCPAY_ENABLED==='1';
export const paymentCredentialsConfigured=env=>
 typeof env?.opcpay_api_key==='string'&&env.opcpay_api_key.trim().length>15&&
 typeof env?.HHBA_PNVS_AUTH_DB?.prepare==='function';
export const paymentConfigured=env=>paymentEnabled(env)&&paymentCredentialsConfigured(env);
export const failPay=(code,status=409)=>Object.assign(new Error(code),{code,status});
export const jsonPay=(data,status=200)=>new Response(JSON.stringify(data),{status,headers:{
 'Content-Type':'application/json; charset=utf-8','Cache-Control':'private, no-store',
 'X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer'}});
export async function payApi(env,path,body){
 if(!paymentCredentialsConfigured(env))throw failPay('PAYMENT_NOT_CONFIGURED',503);
 let request;try{
  // Pages compatibility_date=2026-11-01 does not support redirect:'error'.
  // 'manual' does not follow redirects or forward our Authorization header;
  // every 3xx is rejected immediately below.
  request=await fetch(API+path,{method:body===undefined?'GET':'POST',redirect:'manual',
   headers:{Authorization:'Bearer '+env.opcpay_api_key.trim(),'Content-Type':'application/json'},
   ...(body===undefined?{}:{body:JSON.stringify(body)}),signal:AbortSignal.timeout(20000)});

 }catch{throw failPay('PAYMENT_PROVIDER_NETWORK_ERROR',502);}
 if(request.status>=300&&request.status<400)
  throw failPay('PAYMENT_PROVIDER_UNEXPECTED_REDIRECT',502);
 let payload;try{payload=await request.json();}
 catch{throw failPay('PAYMENT_PROVIDER_INVALID_RESPONSE',502);}
 if(!request.ok){
  // Only stable status categories may reach diagnostics. Never expose raw
  // provider bodies, request headers, API key, or user identity.
  const category=request.status===401||request.status===403?'PAYMENT_PROVIDER_KEY_REJECTED':
   request.status===404?'PAYMENT_PROVIDER_ENDPOINT_NOT_FOUND':
   request.status===429?'PAYMENT_PROVIDER_RATE_LIMITED':
   request.status>=500?'PAYMENT_PROVIDER_UPSTREAM_FAILURE':'PAYMENT_PROVIDER_REJECTED';
  throw failPay(category,502);
 }
 if(!payload||typeof payload!=='object'||Array.isArray(payload))
  throw failPay('PAYMENT_PROVIDER_INVALID_RESPONSE',502);
 return payload;
}
export async function paymentUserId(env,phone){
 const secret=env?.HHBA_MATCH_LIMIT_PEPPER;
 if(typeof secret!=='string'||secret.length<24)throw failPay('PAYMENT_IDENTITY_SECRET_MISSING',503);
 // HHBA's auth_users uses phone as primary key; never forward phone numbers
 // to the payment merchant as user identifiers.
 return sha256Hex(secret+':hhba-opcpay-user-v1:'+phone);
}
export async function paymentIdentity(env,request){
 const session=await sessionOfBearer(env.HHBA_PNVS_AUTH_DB,request,Date.now());
 if(!session)throw failPay('PAYMENT_LOGIN_REQUIRED',401);
 const user=await getUserByPhone(env.HHBA_PNVS_AUTH_DB,session.phone);
 if(user?.role!=='candidate')throw failPay('PAYMENT_LOGIN_REQUIRED',401);
 return {id:await paymentUserId(env,session.phone),session};
}
export const findMatchSku=product=>Array.isArray(product?.charging_options)?
 product.charging_options.find(x=>x&&Number.isFinite(Number(x.price))&&
  Math.round(Number(x.price)*100)===1990&&x.currency==='CNY'&&
  x.quota_unit==='COUNT'&&Number(x.quota_amount)===1):null;
export async function paymentProfile(env){
 const [capabilities,product]=await Promise.all([payApi(env,'/capabilities'),payApi(env,'/product')]);
 if(!capabilities.provider_configured||!capabilities.capabilities?.entitlement_query)
  throw failPay('PAYMENT_MERCHANT_NOT_READY',503);
 const sku=findMatchSku(product);
 if(product.capability_status!=='ENABLED'||product.billing_mode!=='QUANTITY'||
  product.quota_unit!=='COUNT'||!sku)throw failPay('PAYMENT_SKU_NOT_READY',503);
 return {product,capabilities,sku};
}
export async function paymentAccess(env,userId){
 return payApi(env,'/access',{user_id:userId,amount:1});
}
const at=()=>new Date().toISOString();
export async function requirePaidMatch(env,userId,taskId){
 if(!paymentEnabled(env))return {enabled:false};
 if(!paymentConfigured(env))throw failPay('PAYMENT_NOT_CONFIGURED',503);
 if(!/^[a-f\d-]{36}$/i.test(String(taskId||'')))throw failPay('PAYMENT_TASK_ID_INVALID',400);
 const db=env.HHBA_PNVS_AUTH_DB;
 let row=await db.prepare('SELECT * FROM hhba_opcpay_matches WHERE task_id=?').bind(taskId).first();
 if(row&&row.user_id!==userId)throw failPay('PAYMENT_TASK_OWNER_MISMATCH',403);
 if(row&&['CONFIRMED','STARTED'].includes(row.status))return {enabled:true,confirmed:true};
 if(!row){
  const {capabilities}=await paymentProfile(env);
  if(!capabilities.capabilities?.consumption)throw failPay('PAYMENT_CONSUMPTION_NOT_OPEN',503);
  const access=await paymentAccess(env,userId);
  if(!(access.access_granted===true&&access.requires_consumption===true&&
   access.quota_unit==='COUNT'&&Number(access.remaining)>=1))
   throw failPay('PAYMENT_PURCHASE_REQUIRED',402);
  const id='hhba-match-'+crypto.randomUUID(),time=at();
  await db.prepare('INSERT OR IGNORE INTO hhba_opcpay_matches (task_id,user_id,consumption_id,status,created_at,updated_at) VALUES (?,?,?,?,?,?)')
   .bind(taskId,userId,id,'NEW',time,time).run();
  row=await db.prepare('SELECT * FROM hhba_opcpay_matches WHERE task_id=?').bind(taskId).first();
  if(!row||row.user_id!==userId)throw failPay('PAYMENT_TASK_OWNER_MISMATCH',403);
  if(['CONFIRMED','STARTED'].includes(row.status))return {enabled:true,confirmed:true};
 }
 if(row.status==='FAILED')throw failPay('PAYMENT_PURCHASE_REQUIRED',402);
 // Preserve exactly the original consumption_id across UNKNOWN, timeout and restarts.
 let result;
 if(row.status!=='NEW'){
  try{result=await payApi(env,'/consumption',{user_id:userId,idempotency_key:row.consumption_id});}
  catch{/* Same original consume below safely resumes an unknown result. */}
 }
 const confirmed=value=>value?.status==='SUCCEEDED'&&value.confirmed===true&&
  value.idempotency_key===row.consumption_id&&value.consumed===1&&value.quota_unit==='COUNT';
 if(!confirmed(result)){
  try{result=await payApi(env,'/consume',{user_id:userId,idempotency_key:row.consumption_id,
    amount:1,reason:'HHBA一次AI深度岗位匹配'});}
  catch{
   await db.prepare("UPDATE hhba_opcpay_matches SET status='UNKNOWN',updated_at=? WHERE task_id=? AND status NOT IN ('CONFIRMED','STARTED')").bind(at(),taskId).run();
   throw failPay('PAYMENT_CONSUMPTION_PENDING',503);
  }
 }
 if(confirmed(result)){
  await db.prepare("UPDATE hhba_opcpay_matches SET status='CONFIRMED',updated_at=? WHERE task_id=? AND status IN ('NEW','UNKNOWN')").bind(at(),taskId).run();
  return {enabled:true,confirmed:true};
 }
 if(result?.status==='FAILED'){
  await db.prepare("UPDATE hhba_opcpay_matches SET status='FAILED',updated_at=? WHERE task_id=? AND status NOT IN ('CONFIRMED','STARTED')").bind(at(),taskId).run();
  throw failPay('PAYMENT_PURCHASE_REQUIRED',402);
 }
 await db.prepare("UPDATE hhba_opcpay_matches SET status='UNKNOWN',updated_at=? WHERE task_id=? AND status NOT IN ('CONFIRMED','STARTED')").bind(at(),taskId).run();
 throw failPay('PAYMENT_CONSUMPTION_PENDING',503);
}
export async function markPaidMatchStarted(env,userId,taskId){
 if(!paymentEnabled(env))return;
 await env.HHBA_PNVS_AUTH_DB.prepare("UPDATE hhba_opcpay_matches SET status='STARTED',updated_at=? WHERE task_id=? AND user_id=? AND status IN ('CONFIRMED','STARTED')")
  .bind(at(),taskId,userId).run();
}
export async function assertPaidMatchStarted(env,userId,taskId){
 if(!paymentEnabled(env))return;
 if(!paymentConfigured(env))throw failPay('PAYMENT_NOT_CONFIGURED',503);
 const row=await env.HHBA_PNVS_AUTH_DB.prepare("SELECT status FROM hhba_opcpay_matches WHERE task_id=? AND user_id=?")
  .bind(taskId,userId).first();
 if(!row||row.status!=='STARTED')throw failPay('PAYMENT_MATCH_NOT_AUTHORIZED',402);
}
export async function paidResumeJobKey(job){
 const url=String(job?.official_url||'');
 if(!url.startsWith('https://'))throw failPay('PAYMENT_RESUME_JOB_INVALID',400);
 return sha256Hex('hhba-opcpay-resume-job-v1:'+url);
}
export async function assertResumeEditStarted(env,userId,jobKey){
 if(!paymentEnabled(env))return;
 const row=await env.HHBA_PNVS_AUTH_DB.prepare("SELECT status FROM hhba_opcpay_edits WHERE user_id=? AND job_key=?")
  .bind(userId,jobKey).first();
 if(!row||row.status!=='COMPLETED')throw failPay('PAYMENT_RESUME_EDITS_EXHAUSTED',402);
}
export async function reserveResumeEdit(env,userId,jobKey){
 if(!paymentEnabled(env))return false;
 if(!paymentConfigured(env))throw failPay('PAYMENT_NOT_CONFIGURED',503);
 const db=env.HHBA_PNVS_AUTH_DB;
 // One optimization operation per distinct user-directed document/job digest.
 // The conditional INSERT is one atomic D1 statement; concurrent requests
 // cannot exceed 3 completed or in-progress edits per paid matching session.
 const now=at(),id='hhba-edit-'+crypto.randomUUID();
 await db.prepare(`INSERT OR IGNORE INTO hhba_opcpay_edits (id,user_id,job_key,status,created_at,updated_at)
 SELECT ?,?,?,'IN_PROGRESS',?,?
 WHERE (SELECT COUNT(*) FROM hhba_opcpay_edits WHERE user_id=? AND status IN ('IN_PROGRESS','COMPLETED'))
 < 3*(SELECT COUNT(*) FROM hhba_opcpay_matches WHERE user_id=? AND status='STARTED')`)
 .bind(id,userId,jobKey,now,now,userId,userId).run();
 let row=await db.prepare('SELECT id,status,updated_at FROM hhba_opcpay_edits WHERE user_id=? AND job_key=?')
  .bind(userId,jobKey).first();
 if(row?.status==='FAILED'){
  await db.prepare(`UPDATE hhba_opcpay_edits SET status='IN_PROGRESS',updated_at=?
   WHERE id=? AND status='FAILED'
   AND (SELECT COUNT(*) FROM hhba_opcpay_edits WHERE user_id=? AND status IN ('IN_PROGRESS','COMPLETED'))
   < 3*(SELECT COUNT(*) FROM hhba_opcpay_matches WHERE user_id=? AND status='STARTED')`)
   .bind(now,row.id,userId,userId).run();
  row=await db.prepare('SELECT id,status,updated_at FROM hhba_opcpay_edits WHERE user_id=? AND job_key=?').bind(userId,jobKey).first();
 }
 if(!row||row.status==='FAILED')throw failPay('PAYMENT_RESUME_EDITS_EXHAUSTED',402);
 if(row.status==='IN_PROGRESS'&&row.id!==id){
  // After a Worker died mid-request, recover the original job slot instead
  // of spending another credit. CAS prevents concurrent retry ownership.
  const stale=Date.now()-Date.parse(row.updated_at)>30*60*1000;
  if(!stale)throw failPay('PAYMENT_RESUME_EDIT_IN_PROGRESS',409);
  const reclaimed=await db.prepare("UPDATE hhba_opcpay_edits SET updated_at=? WHERE id=? AND status='IN_PROGRESS' AND updated_at=?")
   .bind(now,row.id,row.updated_at).run();
  if(reclaimed.meta?.changes!==1)throw failPay('PAYMENT_RESUME_EDIT_IN_PROGRESS',409);
 }
 return row.id;
}
export async function finishResumeEdit(env,id,ok){
 if(!id||!paymentEnabled(env))return;
 await env.HHBA_PNVS_AUTH_DB.prepare("UPDATE hhba_opcpay_edits SET status=?,updated_at=? WHERE id=? AND status='IN_PROGRESS'")
 .bind(ok?'COMPLETED':'FAILED',at(),id).run();
}
