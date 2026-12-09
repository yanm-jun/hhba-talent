// Cross-account admission control for V5 paid research. Production remains on
// the D1 atomic-update path. Non-main Pages previews opt into the private
// Durable Object coordinator through the preview-only background service binding.
// These slots bound active executors, not AI search rounds or reports.
const SLOT_TTL_MS=150000;
export const v5AdmissionEnabled=env=>env?.HHBA_V5_ADMISSION_ENABLED==='1';
export function v5AdmissionLimit(env){
 const value=String(env?.HHBA_V5_GLOBAL_ACTIVE_LIMIT??'4');
 if(!/^[1-9][0-9]?$/.test(value)||Number(value)>64)
  throw Object.assign(new Error('V5_ADMISSION_LIMIT_INVALID'),{code:'V5_ADMISSION_LIMIT_INVALID',status:503});
 return Number(value);
}
function usePreviewCoordinator(env){
 const branch=typeof env?.CF_PAGES_BRANCH==='string'?env.CF_PAGES_BRANCH:'';
 return branch!==''&&branch!=='main'&&typeof env?.HHBA_V5_MATCH_BACKGROUND?.fetch==='function';
}
async function callPreviewCoordinator(env,body){
 const response=await env.HHBA_V5_MATCH_BACKGROUND.fetch(new Request('https://hhba-internal.invalid/v5/admission',{
  method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body),
 }));
 let data=null;try{data=await response.json();}catch{}
 if(!response.ok||data?.ok!==true)
  throw Object.assign(new Error(data?.error||'V5_ADMISSION_COORDINATOR_FAILED'),{
   code:String(data?.error||'V5_ADMISSION_COORDINATOR_FAILED'),status:response.status||503,
  });
 return data;
}
export async function v5AdmissionAcquire(env,taskId,lease,{now=Date.now(),ttl=SLOT_TTL_MS}={}){
 if(!v5AdmissionEnabled(env))return null;
 const limit=v5AdmissionLimit(env);
 if(usePreviewCoordinator(env)){
  const result=await callPreviewCoordinator(env,{action:'claim',task_id:taskId,lease,ttl_ms:ttl,limit});
  return result.outcome==='ADMITTED'?{taskId,lease,backend:'durable-object'}:null;
 }
 // Production keeps this single atomic D1 UPDATE until a separate production
 // rollout is approved. It prevents concurrent requests taking the same slot.
 const row=await env.HHBA_PNVS_AUTH_DB.prepare(
  'UPDATE hhba_v5_admission_slots SET task_id=?,lease_owner=?,lease_until_ms=? '+
  'WHERE slot_id=(SELECT slot_id FROM hhba_v5_admission_slots WHERE slot_id<=? '+
  'AND (lease_owner IS NULL OR lease_until_ms<=?) ORDER BY slot_id LIMIT 1) '+
  'AND (lease_owner IS NULL OR lease_until_ms<=?)'
 ).bind(taskId,lease,now+ttl,limit,now,now).run();
 return row.meta?.changes===1?{taskId,lease,backend:'d1'}:null;
}
export async function v5AdmissionRenew(env,permit,{now=Date.now(),ttl=SLOT_TTL_MS}={}){
 if(permit?.backend==='durable-object'||usePreviewCoordinator(env)){
  const result=await callPreviewCoordinator(env,{action:'renew',task_id:permit.taskId,lease:permit.lease,ttl_ms:ttl});
  return result.renewed===true;
 }
 const row=await env.HHBA_PNVS_AUTH_DB.prepare(
  'UPDATE hhba_v5_admission_slots SET lease_until_ms=? '+
  'WHERE task_id=? AND lease_owner=? AND lease_until_ms>?'
 ).bind(now+ttl,permit.taskId,permit.lease,now).run();
 return row.meta?.changes===1;
}
export async function v5AdmissionRelease(env,permit){
 if(permit?.backend==='durable-object'||usePreviewCoordinator(env)){
  const result=await callPreviewCoordinator(env,{action:'release',task_id:permit.taskId,lease:permit.lease});
  return result.released===true;
 }
 const row=await env.HHBA_PNVS_AUTH_DB.prepare(
  'UPDATE hhba_v5_admission_slots SET task_id=NULL,lease_owner=NULL,lease_until_ms=0 '+
  'WHERE task_id=? AND lease_owner=?'
 ).bind(permit.taskId,permit.lease).run();
 return row.meta?.changes===1;
}
