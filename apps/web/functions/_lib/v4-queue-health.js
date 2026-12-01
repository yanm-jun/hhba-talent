// V4 queue health: private D1 execution metadata summarized anonymously.
// Never expose job hashes, owner hashes, URLs, private resume, or lease IDs.
// Age alone does not establish a genuine failed task or safe deletion.
const quality=x=>({quality:x,scope:'V4_QUEUE_METADATA_ONLY_NO_AUTOMATIC_DELETION',summary:null,lanes:[]});
const count=x=>Number.isSafeInteger(Number(x))&&Number(x)>=0?Number(x):0;
export async function readV4QueueHealth(db,{now=Date.now()}={}){
 if(!db?.prepare||!Number.isSafeInteger(now)||now<=0)return quality('unavailable');
 try{
  const q=await db.prepare(`SELECT lane,state,COUNT(*) AS n,
    SUM(CASE WHEN state='PENDING' AND lease_until_ms<=? THEN 1 ELSE 0 END) AS due_pending,
    SUM(CASE WHEN state='LEASED' AND lease_until_ms<=? THEN 1 ELSE 0 END) AS expired_leases,
    SUM(CASE WHEN state='LEASED' AND lease_until_ms>? THEN 1 ELSE 0 END) AS active_leases,
    SUM(CASE WHEN updated_at_ms<? THEN 1 ELSE 0 END) AS older_24h,
    SUM(CASE WHEN updated_at_ms<? THEN 1 ELSE 0 END) AS older_48h,
    MIN(updated_at_ms) AS earliest_update
    FROM hhba_v4_job_work_queue WHERE state IN ('PENDING','LEASED')
    GROUP BY lane,state`).bind(now,now,now,now-86400000,now-172800000).all();
  const rows=(q?.results||[]).filter(x=>['verification','reporting'].includes(x.lane)&&['PENDING','LEASED'].includes(x.state));
  if(!rows.length)return quality('no_records');
  const sum=k=>rows.reduce((v,x)=>v+count(x[k]),0);
  return {quality:'collected',scope:'V4_QUEUE_METADATA_ONLY_NO_AUTOMATIC_DELETION',
   checkedAtMs:now,summary:{unfinished:sum('n'),duePending:sum('due_pending'),
    expiredLeases:sum('expired_leases'),activeLeases:sum('active_leases'),
    older24Hours:sum('older_24h'),older48Hours:sum('older_48h')},
   lanes:['verification','reporting'].map(lane=>{
    const current=rows.filter(x=>x.lane===lane),total=k=>current.reduce((v,x)=>v+count(x[k]),0);
    return {lane,unfinished:total('n'),pending:current.filter(x=>x.state==='PENDING').reduce((v,x)=>v+count(x.n),0),
     leased:current.filter(x=>x.state==='LEASED').reduce((v,x)=>v+count(x.n),0),
     duePending:total('due_pending'),expiredLeases:total('expired_leases'),
     older48Hours:total('older_48h')};
   })};
 }catch{return quality('unavailable');}
}
