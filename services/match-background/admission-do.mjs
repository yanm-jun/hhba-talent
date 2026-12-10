const UUID=/^[a-f0-9]{8}-[a-f0-9]{4}-[1-8][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i;
const LEASE=/^[A-Za-z0-9:_-]{8,180}$/;
const json=(value,status=200)=>new Response(JSON.stringify(value),{status,headers:{
 'Content-Type':'application/json; charset=utf-8',
 'Cache-Control':'no-store',
 'X-Content-Type-Options':'nosniff',
}});
const clampTtl=value=>Number.isSafeInteger(value)?Math.min(150000,Math.max(30000,value)):150000;

// A single narrowly-scoped coordinator owns only the four global V5 executor
// permits. Rejected requests are answered from in-memory state and do not
// touch D1 or durable storage. Only permit acquire/renew/release transitions
// are persisted through the DO's local, strongly-consistent SQLite KV API.
export class V5AdmissionCoordinator{
 constructor(ctx,env){
  this.ctx=ctx;
  this.env=env;
  const saved=ctx.storage.kv.get('leases');
  this.leases=saved&&typeof saved==='object'&&!Array.isArray(saved)?saved:{};
 }
 limit(){
  const value=String(this.env?.HHBA_V5_GLOBAL_ACTIVE_LIMIT??'4');
  if(!/^[1-9][0-9]?$/.test(value)||Number(value)>64)throw Error('V5_ADMISSION_LIMIT_INVALID');
  return Number(value);
 }
 persist(next){
  this.ctx.storage.kv.put('leases',next);
  this.leases=next;
 }
 prune(now){
  const current=this.leases||{},next={};
  for(const [slot,lease] of Object.entries(current)){
   if(lease&&Number.isSafeInteger(lease.expires_at_ms)&&lease.expires_at_ms>now)
    next[slot]=lease;
  }
  if(Object.keys(next).length!==Object.keys(current).length)this.persist(next);
  return next;
 }
 async fetch(request){
  if(request.method!=='POST')return json({ok:false,error:'METHOD_NOT_ALLOWED'},405);
  if(!(request.headers.get('Content-Type')||'').toLowerCase().startsWith('application/json'))
   return json({ok:false,error:'JSON_REQUIRED'},415);
  let raw,body;
  try{raw=await request.text();if(raw.length>2048)return json({ok:false,error:'REQUEST_TOO_LARGE'},413);body=JSON.parse(raw);}
  catch{return json({ok:false,error:'BAD_JSON'},400);}
  if(!body||typeof body!=='object'||Array.isArray(body))return json({ok:false,error:'BAD_REQUEST'},400);
  let limit;try{limit=this.limit();}catch{return json({ok:false,error:'V5_ADMISSION_LIMIT_INVALID'},503);}
  const now=Date.now(),leases=this.prune(now),action=body.action;
  const occupied=Object.keys(leases).length;
  if(action==='status')return json({ok:true,totalSlots:limit,occupiedSlots:occupied,globalActiveLimit:limit});
  if(action==='claim'){
   if(body.limit!==undefined&&Number(body.limit)!==limit)return json({ok:false,error:'V5_ADMISSION_LIMIT_MISMATCH'},409);
   const taskId=body.task_id,lease=body.lease;
   if(!UUID.test(taskId||'')||!LEASE.test(lease||''))return json({ok:false,error:'BAD_LEASE'},400);
   const existing=Object.entries(leases).find(([,item])=>item.task_id===taskId);
   if(existing){
    if(existing[1].lease===lease)return json({ok:true,outcome:'ADMITTED',slot_id:Number(existing[0]),idempotent:true});
    return json({ok:true,outcome:'CAPACITY',reason:'TASK_ALREADY_LEASED'});
   }
   // Fast path: the full-pool rejection does not read or write persistent
   // storage. This is the hot path under bursts and paid-queue saturation.
   if(occupied>=limit)return json({ok:true,outcome:'CAPACITY'});
   let slot=1;while(slot<=limit&&leases[String(slot)])slot++;
   if(slot>limit)return json({ok:true,outcome:'CAPACITY'});
   const expires=now+clampTtl(body.ttl_ms);
   this.persist({...leases,[String(slot)]:{task_id:taskId,lease,expires_at_ms:expires}});
   return json({ok:true,outcome:'ADMITTED',slot_id:slot,expires_at_ms:expires});
  }
  if(action==='renew'){
   const taskId=body.task_id,lease=body.lease;
   if(!UUID.test(taskId||'')||!LEASE.test(lease||''))return json({ok:false,error:'BAD_LEASE'},400);
   const found=Object.entries(leases).find(([,item])=>item.task_id===taskId&&item.lease===lease);
   if(!found)return json({ok:true,renewed:false});
   const expires=now+clampTtl(body.ttl_ms);
   this.persist({...leases,[found[0]]:{...found[1],expires_at_ms:expires}});
   return json({ok:true,renewed:true,expires_at_ms:expires});
  }
  if(action==='release'){
   const taskId=body.task_id,lease=body.lease;
   if(!UUID.test(taskId||'')||!LEASE.test(lease||''))return json({ok:false,error:'BAD_LEASE'},400);
   const found=Object.entries(leases).find(([,item])=>item.task_id===taskId&&item.lease===lease);
   if(!found)return json({ok:true,released:false,remaining_occupied:occupied});
   const next={...leases};delete next[found[0]];this.persist(next);
   return json({ok:true,released:true,remaining_occupied:Object.keys(next).length});
  }
  if(action==='cleanup'){
   const prefix=body.lease_prefix;
   if(typeof prefix!=='string'||!/^capacity-test:[a-f0-9-]{36}:$/i.test(prefix))
    return json({ok:false,error:'BAD_CLEANUP_SCOPE'},400);
   const next={};let released=0;
   for(const [slot,item] of Object.entries(leases)){
    if(item.lease.startsWith(prefix))released++;else next[slot]=item;
   }
   if(released)this.persist(next);
   return json({ok:true,released,remaining_occupied:Object.keys(next).length});
  }
  return json({ok:false,error:'UNKNOWN_ACTION'},400);
 }
}
