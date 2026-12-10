// Shared V5 public-source catalog: keep every discovery as an unverified hint,
// promote only URL reachability after a live HEAD/GET probe. Neither an AI
// reference JD nor an applicant-specific report ever enters shared storage.
import {normalizeJob,jobUrl} from './v5-core.js';

const text=x=>typeof x==='string'?x.trim():'';
const nowIso=now=>new Date(now).toISOString();
export function v5PublicAssetsEnabled(env){
 return env?.HHBA_V5_PUBLIC_ASSETS_ENABLED==='1'&&typeof env?.HHBA_JOB_JD_DB?.prepare==='function';
}
// A source URL with applicant/session credentials is not public reusable data.
function publicIdentity(raw){
 const job=normalizeJob(raw);
 if(!job)return null;
 try{
  const u=new URL(job.source_url);
  if([...u.searchParams.keys()].some(k=>/^(?:token|access_token|auth|session|session_id|email|applicant|candidate|signature|sig|invite|authorization|secret|code|key)$/i.test(k)))return null;
  if(/(?:\b|\/)(?:my-application|private-resume|candidate-profile)(?:\b|\/)/i.test(decodeURIComponent(u.pathname)))return null;
  return {url:job.source_url,company:job.company,title:job.title,location:job.location};
 }catch{return null;}
}
const queryRows=async(db,sql,args)=> {
 try{return (await db.prepare(sql).bind(...args).all())?.results||[];}catch{return [];}
};
const updateOne=async(db,sql,args)=>{
 try{return (await db.prepare(sql).bind(...args).run())?.success===true;}catch{return false;}
};
// Discovery captures public title/company/place/URL only, including unverified
// leads. A repeated discovery refreshes the observation time but cannot
// override a CLOSED tombstone or assert an official recruitment claim.
export async function v5SaveDiscoveredPublicHints(env,rawJobs,{now=Date.now()}={}){
 if(!v5PublicAssetsEnabled(env)||!Array.isArray(rawJobs))return 0;
 const ids=new Map();
 for(const raw of rawJobs){const item=publicIdentity(raw);if(item)ids.set(item.url,item);}
 const sql=`INSERT INTO hhba_v5_public_source_hints
  (url,company,title,location,source_status,first_seen_at,last_seen_at,checked_at,observations,reuse_count)
  VALUES (?,?,?,?,'UNVERIFIED',?,?,NULL,1,0)
  ON CONFLICT(url) DO UPDATE SET
   company=excluded.company,title=excluded.title,location=excluded.location,
   last_seen_at=excluded.last_seen_at,observations=hhba_v5_public_source_hints.observations+1`;
 let saved=0;
 const db=env.HHBA_JOB_JD_DB,items=[...ids.values()];
 // Cloudflare D1 batch avoids one network round-trip per public lead. This
 // chunks transport only: no cap on AI research rounds or candidate volume.
 for(let i=0;i<items.length;i+=40){
  const group=items.slice(i,i+40);
  let batched=false;
  if(typeof db.batch==='function'){
   try{
    const rows=await db.batch(group.map(x=>db.prepare(sql).bind(
     x.url,x.company,x.title,x.location,nowIso(now),nowIso(now))));
    if(!Array.isArray(rows)||rows.some(r=>r?.success!==true))throw Error('V5_PUBLIC_BATCH');
    saved+=rows.length;batched=true;
   }catch{}
  }
  if(!batched){
   for(const x of group){
    if(await updateOne(db,sql,[x.url,x.company,x.title,x.location,nowIso(now),nowIso(now)]))saved++;
   }
  }
 }
 return saved;
}
// The HEAD/GET probe proves no more than current page reachability. Unknown
// preserves the source as unverified, while confirmed closed links are hidden
// from future read-side reuse (not deleted from historical metrics).
export async function v5RecordPublicSourceProbe(env,raw,status,{now=Date.now()}={}){
 if(!v5PublicAssetsEnabled(env)||status==='SOURCE_REJECTED')return false;
 const x=publicIdentity(raw);if(!x)return false;
 const value=status==='SOURCE_CLOSED'?'CLOSED':
  status==='SOURCE_PAGE_REACHABLE_JD_UNCONFIRMED'?'REACHABLE_UNVERIFIED_JD':'UNVERIFIED';
 const sql=`INSERT INTO hhba_v5_public_source_hints
  (url,company,title,location,source_status,first_seen_at,last_seen_at,checked_at,observations,reuse_count)
  VALUES (?,?,?,?,?,?,?,?,1,0)
  ON CONFLICT(url) DO UPDATE SET
   source_status=excluded.source_status,checked_at=excluded.checked_at,
   company=excluded.company,title=excluded.title,location=excluded.location`;
 return updateOne(env.HHBA_JOB_JD_DB,sql,[x.url,x.company,x.title,x.location,value,nowIso(now),nowIso(now),nowIso(now)]);
}
// Aggregate counts deliberately don't reveal the identity of any applicant.
export async function v5PublicAssetStats(env,{now=Date.now()}={}){
 const base={officialIndexed:0,observed:0,reachableUnverified:0,unverified:0,closed:0,
  observedLast24h:0,officialLast24h:0,reuseCount:0};
 if(!v5PublicAssetsEnabled(env))return {...base,enabled:false};
 const db=env.HHBA_JOB_JD_DB,cutoff=nowIso(now-86400000);
 try{
  const official=await db.prepare(`SELECT COUNT(*) AS n,
   COALESCE(SUM(CASE WHEN checked_at>=? THEN 1 ELSE 0 END),0) AS fresh
   FROM hhba_v4_public_job_assets WHERE kind='OFFICIAL'`).bind(cutoff).first();
  base.officialIndexed=Number(official?.n||0);
  base.officialLast24h=Number(official?.fresh||0);
 }catch{}
 try{
  const row=await db.prepare(`SELECT COUNT(*) AS n,
   COALESCE(SUM(CASE WHEN source_status='REACHABLE_UNVERIFIED_JD' THEN 1 ELSE 0 END),0) AS reachable,
   COALESCE(SUM(CASE WHEN source_status='UNVERIFIED' THEN 1 ELSE 0 END),0) AS pending,
   COALESCE(SUM(CASE WHEN source_status='CLOSED' THEN 1 ELSE 0 END),0) AS closed,
   COALESCE(SUM(CASE WHEN last_seen_at>=? THEN 1 ELSE 0 END),0) AS recent,
   COALESCE(SUM(reuse_count),0) AS reused
   FROM hhba_v5_public_source_hints`).bind(cutoff).first();
  base.observed=Number(row?.n||0);base.reachableUnverified=Number(row?.reachable||0);
  base.unverified=Number(row?.pending||0);base.closed=Number(row?.closed||0);
  base.observedLast24h=Number(row?.recent||0);base.reuseCount=Number(row?.reused||0);
 }catch{}
 return {...base,enabled:true,asOf:nowIso(now)};
}
export async function v5CountPublicHintReuse(env,jobs){
 if(!v5PublicAssetsEnabled(env))return 0;
 const items=new Set((Array.isArray(jobs)?jobs:[]).filter(j=>j?.evidence_origin==='PUBLIC_SOURCE_HINT').map(j=>jobUrl(j.source_url)).filter(Boolean));
 let touched=0;
 for(const url of items){
  try{
   const result=await env.HHBA_JOB_JD_DB.prepare(
    "UPDATE hhba_v5_public_source_hints SET reuse_count=reuse_count+1 "+
    "WHERE url=? AND source_status<>'CLOSED'"
   ).bind(url).run();
   // A successful SQL statement may have changed ZERO rows. Do not claim
   // that a deleted/missing/CLOSED public asset has been reused.
   if(result?.success===true&&Number.isSafeInteger(result?.meta?.changes)&&
      result.meta.changes>0)touched++;
  }catch{/* Optional telemetry cannot interrupt job discovery. */}
 }
 return touched;
}
// A CLOSED public-source tombstone takes precedence over a fresh V4 cache.
// V5 already excludes CLOSED on its own read path; V4 must check it too.
// A read error is "unknown", not "confirmed open": callers drop only
// the unvetted V4 shortcuts and leave live AI research unaffected.
export async function v5ClosedPublicSourceUrls(env,urls){
 if(!v5PublicAssetsEnabled(env))return {checked:true,closed:new Set()};
 const candidates=[...new Set((Array.isArray(urls)?urls:[]).filter(x=>
  typeof x==='string'&&x.startsWith('https://')&&x.length<=4096))];
 if(!candidates.length)return {checked:true,closed:new Set()};
 const closed=new Set(),db=env.HHBA_JOB_JD_DB;
 try{
  for(let i=0;i<candidates.length;i+=40){
   const chunk=candidates.slice(i,i+40),markers=chunk.map(()=>'?').join(',');
   const results=await db.prepare(
    `SELECT url FROM hhba_v5_public_source_hints WHERE source_status='CLOSED' AND url IN (${markers})`
   ).bind(...chunk).all();
   if(!Array.isArray(results?.results))return {checked:false,closed:new Set()};
   for(const row of results.results)if(typeof row?.url==='string')closed.add(row.url);
  }
  return {checked:true,closed};
 }catch{return {checked:false,closed:new Set()}}
}

// V4 already contains independently confirmed official JD index records.
// V5 observations are only suggestions. Both sources must be probed AGAIN
// before the current user gets a report. Stale entries stay as hints; nothing
// is relabeled as a current confirmed vacancy merely because it was cached.
// Broaden title lookup for multilingual role variants while ALWAYS probing
// each reused source afresh. This is a D1 shortlist, not an AI search cap.
export function v5PublicRoleTerms(profile,role){
 const roles=[role,...(Array.isArray(profile?.role_directions)?profile.role_directions:[])];
 const keywords=['运营','督导','销售','经理','管理','培训','数据','设计','财务','会计','工程师',
  '渠道','供应链','技术','营销','客服','行政','产品','市场','农业','农场','厨师','物流','安全'];
 const terms=new Set();
 for(const raw of roles){
  const title=text(raw).slice(0,100);
  if(title.length<2)continue;
  terms.add(title);
  for(const word of title.split(/[\s,，、\/／|·]+/u)){
   if(word.length>=2)terms.add(word.slice(0,60));
  }
  for(const key of keywords)if(title.includes(key))terms.add(key);
 }
 return [...terms].slice(0,24);
}
export async function v5PublicAssetHints(env,profile,role,{now=Date.now()}={}){
 if(!v5PublicAssetsEnabled(env))return [];
 const terms=v5PublicRoleTerms(profile,role);
 if(!terms.length)return [];
 const db=env.HHBA_JOB_JD_DB;
 const where=terms.map(()=>'instr(lower(title),lower(?))>0').join(' OR ');
 // V4 official assets are historical hints: replica lag is acceptable because
 // every result is rechecked and the CLOSED tombstone lookup below runs on primary.
 // V5 source_status is safety-sensitive, so keep that read on the primary.
 const v4ReadDb=typeof db.withSession==='function'?db.withSession('first-unconstrained'):db;
 const [v4,v5]=await Promise.all([
  queryRows(v4ReadDb,`SELECT url,company,title,location,checked_at FROM hhba_v4_public_job_assets
    WHERE kind='OFFICIAL' AND (${where}) ORDER BY checked_at DESC LIMIT 180`,terms),
  queryRows(db,`SELECT url,company,title,location,source_status,checked_at,last_seen_at
    FROM hhba_v5_public_source_hints WHERE (${where})
    ORDER BY COALESCE(checked_at,last_seen_at) DESC LIMIT 180`,terms)
 ]);
 // A CLOSED tombstone can be older than the newest 100 observations and
 // therefore absent from the shortlist. Check EVERY V4 fallback URL directly
 // against the persistent tombstone table, not merely the recent V5 page.
 const tombstones=await v5ClosedPublicSourceUrls(env,v4.map(x=>x?.url));
 const closed=new Set([
  ...v5.filter(j=>j.source_status==='CLOSED').map(j=>jobUrl(j.url)).filter(Boolean),
  ...tombstones.closed
 ]);
 const items=new Map();
 const add=(rows,origin)=>{
  for(const row of rows){
   const x=publicIdentity(row);if(!x||closed.has(x.url)||items.has(x.url))continue;
   items.set(x.url,{company:x.company,title:x.title,location:x.location,
    source_url:x.url,evidence_origin:origin,
    source_snippet:origin==='PUBLIC_OFFICIAL_ASSET_HINT'?
     '历史官方来源索引，仍须重新核验岗位；未确认本次实际招聘要求。':
     '共享公开招聘线索，来源和招聘要求均须本次重新核验；非官方 JD。'});
  }
 };
 // If the tombstone lookup failed, do not return unchecked V4 cache hints.
 // Independent live research can continue without the stale shortcut.
 add(tombstones.checked?v4:[],'PUBLIC_OFFICIAL_ASSET_HINT');
 add(v5.filter(x=>x.source_status!=='CLOSED'),'PUBLIC_SOURCE_HINT');
 return [...items.values()];
}
