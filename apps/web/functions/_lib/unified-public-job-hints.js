/**
 * Shared read-only, public-only discovery hints for the production V4 search
 * and the V5 research engine. These are NEVER current verified vacancies:
 * a stale URL always requires independent live employer/ATS verification.
 * No resume content, user identity, private score or applicant metadata enters
 * public assets. A cached hint must never replace unrestricted live AI research.
 */
import {publicAssetHints,publicAssetsEnabled} from './v4-public-job-assets.js';
import {v5PublicAssetHints,v5PublicAssetsEnabled,v5ClosedPublicSourceUrls} from './v5-public-assets.js';
import {v4PublicJobUrl} from './v4-open-job-evidence.js';
import {isCommercialRecruitmentBoard} from './match-employer-source.js';

const plain=x=>typeof x==='string'?x.trim():'';
function safePublicUrl(raw){
 const url=v4PublicJobUrl(raw);
 if(!url||isCommercialRecruitmentBoard(url))return null;
 try{
  const u=new URL(url);
  if(u.protocol!=='https:'||u.username||u.password)return null;
  if([...u.searchParams.keys()].some(x=>/^(?:token|access_token|auth|session|session_id|email|applicant|candidate|signature|sig|invite|authorization|secret|code|key)$/i.test(x)))return null;
  if(/(?:my-application|private-resume|candidate-profile)/i.test(decodeURIComponent(u.pathname)))return null;
  return url;
 }catch{return null}
}
export async function unifiedPublicJobHints(env,profile,roleHint,{now=Date.now(),limit=40}={}){
 const roles=Array.isArray(profile?.target_roles)?profile.target_roles:[];
 if(!roles.length&&!plain(roleHint))return [];
 // V4: only 24-hour public reference hints. V5: long-lived official
 // employer URLs and recorded unverified leads, all rechecked before use.
 const [recent,longLived]=await Promise.all([
  publicAssetsEnabled(env)?publicAssetHints(env,profile,{now,limit}):[],
  v5PublicAssetsEnabled(env)?
   v5PublicAssetHints(env,{role_directions:roles},roleHint,{now}):[]
 ]);
 // Some V5 read paths also include historical V4 sources as fallbacks.
 // If the CLOSED tombstone read fails, disable ALL public-cache shortcuts
 // for this invocation; independent live AI research continues normally.
 // Otherwise a V4 URL could slip back through the V5 fallback branch.
 const checked=await v5ClosedPublicSourceUrls(env,recent.map(x=>x?.url||x?.source_url));
 if(!checked.checked)return [];
 const publicRecent=recent.filter(x=>!checked.closed.has(x?.url||x?.source_url));
 const found=new Map();
 for(const raw of [...publicRecent,...longLived]){
  const url=safePublicUrl(raw?.url||raw?.source_url);
  const company=plain(raw?.company),title=plain(raw?.title),location=plain(raw?.location);
  if(!url||!company||!title||!location||found.has(url))continue;
  found.set(url,{url,company,title,location,
   material_kind:raw.material_kind||raw.evidence_origin||'PUBLIC_UNVERIFIED_HINT',
   requires_live_verification:true,
   // The date is evidence of historical observation, NOT current vacancy.
   checked_at:plain(raw.checked_at),source_status:'HISTORICAL_RECHECK_REQUIRED'});
  if(found.size>=limit)break; // bounded prompt context; never bounds model research
 }
 return [...found.values()];
}
