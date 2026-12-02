// Admission pressure is separate from executor slots. It protects purchasers
// from spending a match credit when the 23-hour encrypted task backlog is full.
// D1 atomically counts RUNNING persisted tasks + unexpired in-flight starts.
// A temporary start reservation is released once creation has been attempted.
// No CV, phone number, payment details, or model content enter this table.
const RESERVATION_TTL_MS=10*60*1000;
export const v5StartAdmissionEnabled=env=>env?.HHBA_V5_START_ADMISSION_ENABLED==='1';
export function v5StartAdmissionLimit(env){
 const value=String(env?.HHBA_V5_MAX_PENDING_TASKS??'24');
 if(!/^[1-9][0-9]{0,3}$/.test(value)||Number(value)>2000)
  throw Object.assign(Error('V5_START_ADMISSION_LIMIT_INVALID'),{code:'V5_START_ADMISSION_LIMIT_INVALID',status:503});
 return Number(value);
}
export async function v5StartAdmissionAcquire(env,taskId,owner,{now=Date.now()}={}){
 if(!v5StartAdmissionEnabled(env))return null;
 const limit=v5StartAdmissionLimit(env),db=env.HHBA_PNVS_AUTH_DB;
 if(!db?.prepare)throw Object.assign(Error('V5_START_ADMISSION_DB_MISSING'),{code:'V5_START_ADMISSION_DB_MISSING',status:503});
 // Only a prior uncommitted start by this same owner may be reclaimed here.
 // Other expired reservations are ignored by the atomic capacity count.
 await db.prepare('DELETE FROM hhba_v5_start_reservations WHERE owner_hash=? AND expires_at_ms<=?')
  .bind(owner,now).run();
 const result=await db.prepare(
  'INSERT INTO hhba_v5_start_reservations(task_id,owner_hash,expires_at_ms) '+
  'SELECT ?,?,? WHERE (SELECT COUNT(*) FROM hhba_v5_tasks WHERE state=\'RUNNING\' AND expires_at_ms>?) + '+
  '(SELECT COUNT(*) FROM hhba_v5_start_reservations WHERE expires_at_ms>?) < ? '+
  'ON CONFLICT DO NOTHING'
 ).bind(taskId,owner,now+RESERVATION_TTL_MS,now,now,limit).run();
 if(result?.meta?.changes===1)return {taskId,owner};
 // Recover a lost response from the same start; never take another owner's
 // reservation, nor evade the global pending-task capacity limit.
 const previous=await db.prepare(
  'SELECT task_id,owner_hash,expires_at_ms FROM hhba_v5_start_reservations WHERE task_id=?'
 ).bind(taskId).first();
 return previous?.owner_hash===owner&&Number(previous.expires_at_ms)>now?{taskId,owner,reused:true}:false;
}
export async function v5StartAdmissionRelease(env,permit){
 if(!permit||!v5StartAdmissionEnabled(env))return false;
 const result=await env.HHBA_PNVS_AUTH_DB.prepare(
  'DELETE FROM hhba_v5_start_reservations WHERE task_id=? AND owner_hash=?'
 ).bind(permit.taskId,permit.owner).run();
 return result?.meta?.changes===1;
}
