// Rebuild missing public posting/verified-JD identity links from older
// immutable R2 archives. A D1 "VERIFIED" row alone is insufficient: the R2
// original source must pass the existing hash, URL, section and lifecycle checks.
// Reuse original verified_at, NEVER pretend a stale JD is live today.
import {jdArchiveConfigured,readJobJdById} from './job-jd-archive.js';
import {indexVerifiedPublicPosting} from './public-job-identity-registry.js';
const sources=['hhba_job_jd_versions','hhba_job_ats_jd_versions'];
export async function v5BackfillPublicJdIdentities(env,{limit=4}={}){
 if(!jdArchiveConfigured(env))return {scanned:0,indexed:0,reason:'DISABLED'};
 const batch=Number.isSafeInteger(limit)?Math.max(1,Math.min(10,limit)):4;
 const db=env.HHBA_JOB_JD_DB,records=[];
 for(const table of sources){
  if(records.length>=batch)break;
  try{
   const results=await db.prepare(
    'SELECT j.id,j.last_verified_at FROM '+table+' j '+
    'WHERE j.content_status=? AND NOT EXISTS '+
    '(SELECT 1 FROM hhba_public_posting_jd_versions a WHERE a.jd_version_id=j.id) '+
    'ORDER BY j.last_verified_at ASC LIMIT ?'
   ).bind('VERIFIED_SECTIONS',batch-records.length).all();
   if(Array.isArray(results?.results))records.push(...results.results);
  }catch{/* Legacy deployments may not yet have ATS/identity tables. */}
 }
 let indexed=0;
 for(const row of records){
  try{
   const when=Date.parse(row.last_verified_at||'');
   if(!Number.isFinite(when)||when<0||when>Date.now()+300000)continue;
   const verified=await readJobJdById(env,row.id);
   if(!verified||verified.checked_at!==row.last_verified_at||verified.posting_status==='CLOSED')
    continue;
   const success=await indexVerifiedPublicPosting(env,{
    canonical_url:verified.canonical_url,company:verified.company,title:verified.title,
    location:verified.location,jd_version_id:verified.id,
    source_confirmed:true,independently_read:true
   },{now:when});
   if(success)indexed++;
  }catch{/* Public asset backfill can never stop a private matching task. */}
 }
 return {scanned:records.length,indexed,scope:'HISTORICAL_VERIFIED_JD_VERSIONS_NOT_LIVE_VACANCIES'};
}
