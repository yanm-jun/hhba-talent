// Administrator-only aggregate of V5 execution admission leases.
// No user IDs, task IDs, source URLs, CV data, scores or model content returned.
import {v5AdmissionEnabled,v5AdmissionLimit} from './v5-admission.js';
const unavailable={quality:'unavailable',enabled:false,configuredLimit:null,capacitySlots:null,
 activeSlots:null,expiredSlots:null,remainingSlots:null,saturated:null};
export async function readV5CapacityHealth(db,env,{now=Date.now()}={}){
 if(!db?.prepare||!Number.isSafeInteger(now)||now<0)return unavailable;
 const enabled=v5AdmissionEnabled(env);
 let limit=null;
 try{if(enabled)limit=v5AdmissionLimit(env);}catch{return {...unavailable,quality:'invalid_configuration',enabled};}
 try{
  const result=await db.prepare(
   'SELECT COUNT(*) AS total, '+
   'SUM(CASE WHEN lease_owner IS NOT NULL AND lease_until_ms>? THEN 1 ELSE 0 END) AS active, '+
   'SUM(CASE WHEN lease_owner IS NOT NULL AND lease_until_ms<=? THEN 1 ELSE 0 END) AS expired, '+
   'SUM(CASE WHEN slot_id<=? AND (lease_owner IS NULL OR lease_until_ms<=?) THEN 1 ELSE 0 END) AS available '+
   'FROM hhba_v5_admission_slots'
  ).bind(now,now,limit||0,now).first();
  const slots=Number(result?.total||0),active=Number(result?.active||0),expired=Number(result?.expired||0);
  const available=Number(result?.available||0);
  if(slots<64)return {...unavailable,quality:'migration_incomplete',enabled,configuredLimit:limit,
   capacitySlots:slots};
  return {quality:'collected',enabled,configuredLimit:limit,capacitySlots:slots,
   activeSlots:active,expiredSlots:expired,remainingSlots:enabled?available:null,
   saturated:enabled?available===0:null,
   scope:'D1_GLOBAL_EXECUTOR_LEASES_NOT_OPENAI_QUOTA_OR_WORKFLOW_QUEUE_DEPTH'};
 }catch{return {...unavailable,enabled,configuredLimit:limit};}
}
