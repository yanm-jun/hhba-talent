// A 429 from the configured OpenAI relay applies across all V5 applicants.
// Store only one anonymous cooldown timestamp: never CVs, task IDs, prompts
// or keys. Opt in after the D1 migration; missing schema fails closed.
export const v5ProviderBackpressureEnabled=env=>env?.HHBA_V5_PROVIDER_BACKPRESSURE_ENABLED==='1';
const failed=()=>Object.assign(new Error('V5_PROVIDER_GUARD_UNAVAILABLE'),{
 code:'V5_PROVIDER_GUARD_UNAVAILABLE',status:503
});
const db=env=>{
 if(!env?.HHBA_PNVS_AUTH_DB?.prepare)throw failed();
 return env.HHBA_PNVS_AUTH_DB;
};
export function v5RetryAfterMilliseconds(header,{now=Date.now()}={}){
 const text=typeof header==='string'?header.trim():'';
 let ms=120000;
 if(/^\d+(?:\.\d+)?$/.test(text))ms=Number(text)*1000;
 else if(text){
  const date=Date.parse(text);
  if(Number.isFinite(date))ms=date-now;
 }
 return Math.max(30000,Math.min(600000,Number.isFinite(ms)?ms:120000));
}
export async function v5ProviderCooldownMs(env,{now=Date.now()}={}){
 if(!v5ProviderBackpressureEnabled(env))return 0;
 try{
  const row=await db(env).prepare(
   'SELECT blocked_until_ms FROM hhba_v5_provider_backpressure WHERE id=1'
  ).first();
  if(!row||!Number.isSafeInteger(Number(row.blocked_until_ms)))throw failed();
  return Math.max(0,Number(row.blocked_until_ms)-now);
 }catch{throw failed();}
}
export async function v5RegisterProvider429(env,retryAfter,{now=Date.now()}={}){
 if(!v5ProviderBackpressureEnabled(env))return 0;
 const delay=v5RetryAfterMilliseconds(retryAfter,{now});
 try{
  const result=await db(env).prepare(
   'UPDATE hhba_v5_provider_backpressure SET blocked_until_ms=MAX(blocked_until_ms,?),updated_at_ms=? WHERE id=1'
  ).bind(now+delay,now).run();
  if(result?.success===false||result?.meta?.changes===0)throw failed();
 }catch{throw failed();}
 return delay;
}
