import {internationalContext} from './v5-international.js';
// Explicit independent binding; never use HHBA_JOB_JD_DB or domestic cache.
export function internationalAssetDb(env,state){
 if(!internationalContext(state))throw Object.assign(Error('V5_INVALID_INTERNATIONAL_MARKET'),{code:'V5_INVALID_INTERNATIONAL_MARKET'});
 if(env?.HHBA_INTERNATIONAL_RUNTIME!=='1'||!env.GLOBAL_JOB_ASSETS||env.HHBA_JOB_JD_DB)
  throw Object.assign(Error('V5_INTERNATIONAL_ISOLATION_REQUIRED'),{code:'V5_INTERNATIONAL_ISOLATION_REQUIRED'});
 return env.GLOBAL_JOB_ASSETS;
}
export async function internationalAssetHints(env,state){
 const db=internationalAssetDb(env,state);
 const result=await db.prepare("SELECT j.title,j.city,j.official_url,e.name AS company,j.market_code FROM global_jobs j JOIN global_employers e ON e.id=j.employer_id AND e.market_code=j.market_code WHERE j.market_code=? AND j.status='active' AND j.jd_status='official_verified' AND datetime(j.checked_at)>=datetime('now','-1 day') AND e.verified_at IS NOT NULL AND (j.expires_at IS NULL OR datetime(j.expires_at)>datetime('now')) ORDER BY j.checked_at DESC LIMIT 50").bind(state.market_code).all();
 return (result.results||[]).map(r=>({company:r.company,title:r.title,location:[r.city,internationalContext(state).name].filter(Boolean).join(', '),source_url:r.official_url,market_code:r.market_code,evidence_origin:'INTERNATIONAL_PUBLIC_HINT'}));
}
