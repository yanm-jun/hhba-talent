// Admin-only, anonymous V5 workload pressure and expiry signals.
// These are D1 metadata totals, NOT a FIFO queue or proof of AI throughput.
// Never return task IDs, owner hashes, CVs, payment records or provider keys.
import {v5StartAdmissionEnabled,v5StartAdmissionLimit} from './v5-start-admission.js';
const missing={quality:'unavailable',runningTasks:null,leasedTasks:null,
 unleasedTasks:null,expiredRunningTasks:null,atRiskWithin2h:null,
 oldestRunningAgeMs:null,earliestExpiryInMs:null,pendingStartReservations:null,
 providerCooldownMs:null,admissionEnabled:false,maxPendingTasks:null};
const num=value=>Number.isFinite(Number(value))?Math.max(0,Number(value)):0;

export async function readV5WorkloadHealth(db,env,{now=Date.now()}={}){
 const admissionEnabled=v5StartAdmissionEnabled(env);
 let maxPendingTasks=null;
 try{if(admissionEnabled)maxPendingTasks=v5StartAdmissionLimit(env);}
 catch{return {...missing,quality:'invalid_configuration',admissionEnabled};}
 if(!db?.prepare||!Number.isSafeInteger(now)||now<0)
  return {...missing,admissionEnabled,maxPendingTasks};
 try{
  const [tasks,reservations,provider]=await Promise.all([
   db.prepare(
    'SELECT COUNT(*) AS all_running,'+
    'SUM(CASE WHEN expires_at_ms>? THEN 1 ELSE 0 END) AS live_running,'+
    'SUM(CASE WHEN expires_at_ms>? AND lease_owner IS NOT NULL AND lease_until_ms>? THEN 1 ELSE 0 END) AS leased,'+
    'SUM(CASE WHEN expires_at_ms>? AND (lease_owner IS NULL OR lease_until_ms<=?) THEN 1 ELSE 0 END) AS unleased,'+
    'SUM(CASE WHEN expires_at_ms<=? THEN 1 ELSE 0 END) AS expired,'+
    'SUM(CASE WHEN expires_at_ms>? AND expires_at_ms<=? THEN 1 ELSE 0 END) AS at_risk,'+
    'MIN(CASE WHEN expires_at_ms>? THEN created_at_ms END) AS oldest_created,'+
    'MIN(CASE WHEN expires_at_ms>? THEN expires_at_ms END) AS earliest_expiry '+
    "FROM hhba_v5_tasks WHERE state='RUNNING'"
   ).bind(now,now,now,now,now,now,now,now+2*3600000,now,now).first(),
   db.prepare(
    'SELECT COUNT(*) AS in_flight FROM hhba_v5_start_reservations WHERE expires_at_ms>?'
   ).bind(now).first(),
   db.prepare(
    'SELECT blocked_until_ms FROM hhba_v5_provider_backpressure WHERE id=1'
   ).first()
  ]);
  if(!tasks||!reservations||!provider)throw Error('V5_METRIC_SCHEMA_MISSING');
  const age=tasks.oldest_created===null?null:Math.max(0,now-Number(tasks.oldest_created));
  const expiry=tasks.earliest_expiry===null?null:Math.max(0,Number(tasks.earliest_expiry)-now);
  return {quality:'collected',admissionEnabled,maxPendingTasks,
   runningTasks:num(tasks.live_running),
   leasedTasks:num(tasks.leased),unleasedTasks:num(tasks.unleased),
   expiredRunningTasks:num(tasks.expired),atRiskWithin2h:num(tasks.at_risk),
   oldestRunningAgeMs:age,earliestExpiryInMs:expiry,
   pendingStartReservations:num(reservations.in_flight),
   providerCooldownMs:Math.max(0,num(provider.blocked_until_ms)-now),
   scope:'LIVE_D1_TASKS_AND_LEASES_NOT_FIFO_QUEUE_OR_MODEL_THROUGHPUT'};
 }catch{return {...missing,admissionEnabled,maxPendingTasks};}
}
