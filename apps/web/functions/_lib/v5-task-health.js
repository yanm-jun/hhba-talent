// Aggregate V5 reliability observations from anonymous D1 metadata ONLY.
// Never read R2 private resumes, prompts, employer URLs, task IDs, owner IDs,
// session hashes or individual report scores for this administrator panel.
const SCOPE='V5_D1_TASK_METADATA_SNAPSHOT_NOT_REPORT_DELIVERY_OR_AI_LATENCY';
const count=value=>Number.isSafeInteger(Number(value))&&Number(value)>=0?Number(value):0;
const validDay=d=>typeof d==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(d)&&
 Number.isFinite(Date.parse(d+'T00:00:00Z'))&&new Date(d+'T00:00:00Z').toISOString().slice(0,10)===d;
const safeCode=v=>typeof v==='string'&&/^(?:AI_V5_|V5_)[A-Z0-9_]{3,70}$/.test(v)?v:'-';
const noData=quality=>({quality,scope:SCOPE,summary:null,phases:[],lastErrors:[]});
export async function readV5TaskHealth(db,since,until,{now=Date.now()}={}){
 if(!db?.prepare||!validDay(since)||!validDay(until)||since>until||
  !Number.isSafeInteger(now)||now<0)return noData('unavailable');
 const start=Date.parse(since+'T00:00:00Z'),end=Date.parse(until+'T00:00:00Z')+86400000;
 if(!Number.isSafeInteger(end))return noData('unavailable');
 try{
  // State groups are non-identifying. A 15-minute gap is an investigation
  // signal, not proof the provider or Cloudflare has failed: AI requests may
  // legitimately remain active without D1 checkpoint changes.
  const r=await db.prepare(`SELECT state,phase,COALESCE(last_error_code,'-') AS last_error_code,
   COUNT(*) AS n,
   SUM(CASE WHEN state='RUNNING' AND expires_at_ms>? THEN 1 ELSE 0 END) AS active,
   SUM(CASE WHEN state='RUNNING' AND expires_at_ms<=? THEN 1 ELSE 0 END) AS expired,
   SUM(CASE WHEN state='RUNNING' AND expires_at_ms>? AND updated_at_ms<? THEN 1 ELSE 0 END) AS no_progress_15m,
   SUM(CASE WHEN state='RUNNING' AND lease_owner IS NOT NULL AND lease_until_ms<=? AND expires_at_ms>? THEN 1 ELSE 0 END) AS expired_lease,
   SUM(CASE WHEN state='RUNNING' AND failure_streak>0 AND expires_at_ms>? THEN 1 ELSE 0 END) AS recovery_pending,
   SUM(CASE WHEN state='COMPLETE' THEN MAX(0,updated_at_ms-created_at_ms) ELSE 0 END) AS completed_elapsed_ms,
   SUM(CASE WHEN state='COMPLETE' AND delivery.qualified_reports>=21 THEN 1 ELSE 0 END) AS completed_21,
   SUM(CASE WHEN delivery.qualified_reports>0 THEN 1 ELSE 0 END) AS tasks_with_reports,
   SUM(CASE WHEN state='CANCELLED' AND delivery.qualified_reports>0 THEN 1 ELSE 0 END) AS cancelled_with_reports,
   SUM(CASE WHEN state='COMPLETE' AND delivery.task_id IS NULL THEN 1 ELSE 0 END) AS completed_without_delivery_telemetry
   FROM hhba_v5_tasks AS tasks
   LEFT JOIN hhba_v5_delivery_observability AS delivery ON delivery.task_id=tasks.task_id
   WHERE created_at_ms>=? AND created_at_ms<?
   GROUP BY state,phase,COALESCE(last_error_code,'-')`).bind(now,now,now,now-15*60000,now,now,now,start,end).all();
  const rows=Array.isArray(r?.results)?r.results:[];
  if(!rows.length)return noData('no_records');
  const sum=k=>rows.reduce((v,x)=>v+count(x[k]),0);
  const completed=rows.filter(x=>x.state==='COMPLETE').reduce((v,x)=>v+count(x.n),0);
  const phases=[...new Set(rows.map(x=>x.phase))].filter(x=>['PROFILE','SEARCH','REPORT','COMPLETE','CANCELLED'].includes(x)).map(phase=>({
   phase,tasks:rows.filter(x=>x.phase===phase).reduce((v,x)=>v+count(x.n),0)
  }));
  const lastErrors=rows.filter(x=>safeCode(x.last_error_code)!=='-').reduce((map,x)=>{
   const code=safeCode(x.last_error_code);map.set(code,(map.get(code)||0)+count(x.n));return map;
  },new Map());
  return {quality:'collected',scope:SCOPE,period:{start:since,end:until,timezone:'UTC'},
   summary:{observedTasks:sum('n'),activeTasks:sum('active'),completedTasks:completed,
    cancelledTasks:rows.filter(x=>x.state==='CANCELLED').reduce((v,x)=>v+count(x.n),0),
    expiredRunningTasks:sum('expired'),noProgress15m:sum('no_progress_15m'),
    expiredLeases:sum('expired_lease'),recoveringTasks:sum('recovery_pending'),
    completed21Tasks:sum('completed_21'),tasksWithReports:sum('tasks_with_reports'),
    cancelledWithReports:sum('cancelled_with_reports'),
    completedWithoutDeliveryTelemetry:sum('completed_without_delivery_telemetry'),
    averageCompletedMs:completed?Math.round(sum('completed_elapsed_ms')/completed):null},
   phases,lastErrors:[...lastErrors].sort((a,b)=>b[1]-a[1]).slice(0,10).map(([code,tasks])=>({code,tasks}))};
 }catch{return noData('unavailable');}
}
