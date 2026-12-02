// V5 user-authorized recovery of a stalled paid task. The private task
// checkpoint and owner proof remain in the existing D1/R2 system. This table
// stores only an opaque task UUID and retry time; no CV or payment credentials.
// A compare-and-set prevents thousands of browser tabs from re-scheduling
// the same deterministic Workflow instance at once.
const WINDOW_MS=120000;
export const v5RecoveryEnabled=env=>env?.HHBA_V5_RECOVERY_ENABLED==='1';
export async function v5ClaimRecovery(env,taskId,{now=Date.now(),cooldownMs=WINDOW_MS}={}){
 if(!v5RecoveryEnabled(env))return false;
 if(!env?.HHBA_PNVS_AUTH_DB?.prepare)throw Object.assign(new Error('V5_RECOVERY_DB_MISSING'),{code:'V5_RECOVERY_DB_MISSING'});
 const result=await env.HHBA_PNVS_AUTH_DB.prepare(
  'INSERT INTO hhba_v5_recovery_claims(task_id,next_attempt_ms,attempts) VALUES(?,?,1) '+
  'ON CONFLICT(task_id) DO UPDATE SET next_attempt_ms=excluded.next_attempt_ms,attempts=attempts+1 '+
  'WHERE next_attempt_ms<=?'
 ).bind(taskId,now+cooldownMs,now).run();
 return result?.meta?.changes===1;
}
export async function v5ReleaseRecoveryClaim(env,taskId){
 if(!v5RecoveryEnabled(env))return;
 // Scheduling failure must be retryable after a short backoff; do not let
 // the full dedupe window strand the paid task. No more than one attempt/30s.
 const now=Date.now();
 await env.HHBA_PNVS_AUTH_DB.prepare(
  'UPDATE hhba_v5_recovery_claims SET next_attempt_ms=MIN(next_attempt_ms,?) WHERE task_id=?'
 ).bind(now+30000,taskId).run();
}
