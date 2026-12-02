// V5 paid admission. Task creation uses the same durable opcpay ledger as V4,
// but execution, private R2 checkpoints and recovery remain fully V5-owned.
import {paymentEnabled,paymentUserId,requirePaidMatch,markPaidMatchStarted,failPay} from './opcpay-bridge.js';
import {validId} from './v5-core.js';

export function paidCutover(env){
 if(!paymentEnabled(env))return 0;
 const n=Number(env?.HHBA_OPCPAY_ACTIVATION_AT_MS);
 if(!Number.isSafeInteger(n)||n<1700000000000||n>Date.now())
  throw failPay('PAYMENT_ACTIVATION_NOT_READY',503);
 return n;
}
// A task genuinely created before the paid cutover must remain readable,
// recoverable and executable. A new one must have one confirmed consumption.
export async function assertV5PaidTask(env,row){
 const cutover=paidCutover(env);
 if(!cutover)return;
 if(!row||!validId(row.task_id))throw failPay('PAYMENT_TASK_ID_INVALID',400);
 if(Number(row.created_at_ms)>0&&Number(row.created_at_ms)<cutover)return;
 const record=await env.HHBA_PNVS_AUTH_DB.prepare(
  "SELECT status FROM hhba_opcpay_matches WHERE task_id=?"
 ).bind(row.task_id).first();
 if(record?.status!=='STARTED')throw failPay('PAYMENT_MATCH_NOT_AUTHORIZED',402);
}
export async function reserveV5PaidMatch(env,phone,taskId){
 if(!paymentEnabled(env))return;
 paidCutover(env);
 if(!validId(taskId))throw failPay('PAYMENT_TASK_ID_INVALID',400);
 const userId=await paymentUserId(env,phone);
 // A confirmed consume with no V5 task means the prior response/storage may
 // have been lost. Reuse the same task ID rather than charging again.
 const pending=await env.HHBA_PNVS_AUTH_DB.prepare(
  "SELECT task_id FROM hhba_opcpay_matches WHERE user_id=? AND status IN ('NEW','UNKNOWN','CONFIRMED') ORDER BY created_at DESC LIMIT 1"
 ).bind(userId).first();
 if(pending&&pending.task_id!==taskId)
  throw failPay('PAYMENT_MATCH_RECOVERY_REQUIRED',409);
 await requirePaidMatch(env,userId,taskId);
}
export async function activateV5PaidMatch(env,phone,row){
 if(!paymentEnabled(env))return;
 paidCutover(env);
 const cutover=Number(env.HHBA_OPCPAY_ACTIVATION_AT_MS);
 if(Number(row.created_at_ms)<cutover)return; // earlier free task
 const userId=await paymentUserId(env,phone);
 await markPaidMatchStarted(env,userId,row.task_id);
 await assertV5PaidTask(env,row);
}
