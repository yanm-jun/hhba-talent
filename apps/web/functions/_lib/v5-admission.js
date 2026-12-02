// Cross-account admission control for V5 paid research. D1 serializes the
// single UPDATE used to claim one of the pre-provisioned capacity slots.
// Opt-in only: deploy the D1 migration before enabling the feature flag.
// These slots bound active *executors*, not AI search rounds or reports.
const SLOT_TTL_MS=150000;
export const v5AdmissionEnabled=env=>env?.HHBA_V5_ADMISSION_ENABLED==='1';
export function v5AdmissionLimit(env){
 const value=String(env?.HHBA_V5_GLOBAL_ACTIVE_LIMIT??'4');
 if(!/^[1-9][0-9]?$/.test(value)||Number(value)>64)
  throw Object.assign(new Error('V5_ADMISSION_LIMIT_INVALID'),{code:'V5_ADMISSION_LIMIT_INVALID',status:503});
 return Number(value);
}
export async function v5AdmissionAcquire(env,taskId,lease,{now=Date.now(),ttl=SLOT_TTL_MS}={}){
 if(!v5AdmissionEnabled(env))return null;
 const limit=v5AdmissionLimit(env);
 // This one atomic UPDATE prevents two concurrent requests taking the same
 // slot, even when both initially observe it free.
 const row=await env.HHBA_PNVS_AUTH_DB.prepare(
  'UPDATE hhba_v5_admission_slots SET task_id=?,lease_owner=?,lease_until_ms=? '+
  'WHERE slot_id=(SELECT slot_id FROM hhba_v5_admission_slots WHERE slot_id<=? '+
  'AND (lease_owner IS NULL OR lease_until_ms<=?) ORDER BY slot_id LIMIT 1) '+
  'AND (lease_owner IS NULL OR lease_until_ms<=?)'
 ).bind(taskId,lease,now+ttl,limit,now,now).run();
 return row.meta?.changes===1?{taskId,lease}:null;
}
export async function v5AdmissionRenew(env,permit,{now=Date.now(),ttl=SLOT_TTL_MS}={}){
 const row=await env.HHBA_PNVS_AUTH_DB.prepare(
  'UPDATE hhba_v5_admission_slots SET lease_until_ms=? '+
  'WHERE task_id=? AND lease_owner=? AND lease_until_ms>?'
 ).bind(now+ttl,permit.taskId,permit.lease,now).run();
 return row.meta?.changes===1;
}
export async function v5AdmissionRelease(env,permit){
 const row=await env.HHBA_PNVS_AUTH_DB.prepare(
  'UPDATE hhba_v5_admission_slots SET task_id=NULL,lease_owner=NULL,lease_until_ms=0 '+
  'WHERE task_id=? AND lease_owner=?'
 ).bind(permit.taskId,permit.lease).run();
 return row.meta?.changes===1;
}
