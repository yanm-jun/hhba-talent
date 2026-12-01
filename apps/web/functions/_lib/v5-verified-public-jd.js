// Public-only, source-backed V5 JD archival: no personal CV or AI reference
// JD can enter this code path or the shared D1/R2 public library.
import {safeJDSourceLocator,readFreshJobJdByUrl,saveVerifiedJobJd,jdArchiveConfigured} from './job-jd-archive.js';
import {directOfficialJobEvidence} from './official-job-evidence.js';
import {v5BrowserOfficialJd} from './v5-browser-official-jd.js';
import {fetchPublicAtsJd} from './public-ats-jd.js';
import {indexVerifiedPublicPosting} from './public-job-identity-registry.js';
import {indexPublicJobAsset} from './v4-public-job-assets.js';
export async function v5CollectVerifiedJobJd(env,job,{fetcher=fetch,now=new Date()}={}){
 if(!jdArchiveConfigured(env))return {status:'DISABLED'};
 const url=typeof job?.source_url==='string'?job.source_url:null;
 const locator=safeJDSourceLocator(url);
 if(!locator||locator.url!==url)return {status:'NOT_SUPPORTED'};
 try{
  const cached=await readFreshJobJdByUrl(env,url);
  // Independently read exact employer vacancy or employer-controlled ATS API.
  // Unsupported, blocked or partially extracted pages never become official.
  // Prefer cheaper public API/direct HTML. Browser Run is a paid fallback,
  // never used for arbitrary URLs or after definitive HTTP 404/410.
  const original=cached||(locator.kind?
   await fetchPublicAtsJd(url,{fetcher,now}):
   await directOfficialJobEvidence(url,{fetcher,now,signal:AbortSignal.timeout(12000)})
    .catch(async error=>{
     if(error?.httpStatus===404||error?.httpStatus===410)throw error;
     return await v5BrowserOfficialJd(env,url,{fetcher,now});
    }));
  if(!original?.full_jd||!Array.isArray(original.sections)||original.sections.length<2)
   return {status:'NO_VERIFIABLE_JD'};
  const saved=cached||await saveVerifiedJobJd(env,original,{now});
  if(!saved?.id||saved.fresh!==true)return {status:'NOT_FRESH'};
  const identity={canonical_url:saved.canonical_url,company:saved.company,title:saved.title,
   location:saved.location,jd_version_id:saved.id,
   source_confirmed:true,independently_read:true};
  const indexed=await indexVerifiedPublicPosting(env,identity).catch(()=>false);
  // Optional V4 shared hints; failure cannot affect owner-private research.
  await indexPublicJobAsset(env,{...identity,full_jd:saved.full_jd},
   {versionId:saved.id,reference:false}).catch(()=>false);
  return {status:'VERIFIED_JD_ARCHIVED',jd_version_id:saved.id,indexed};
 }catch{return {status:'NOT_VERIFIED'};}
}
