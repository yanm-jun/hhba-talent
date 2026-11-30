// V5 consumes only public, recently checked OFFICIAL vacancy hints from the
// existing JD index. Nothing applicant-specific is ever written to this index.
// Every hint must still pass the V5 live source probe before any report.
import {jobUrl} from './v5-core.js';
const FRESH_MS=24*3600*1000;
const text=x=>typeof x==='string'?x.trim():'';
export function v5PublicAssetsEnabled(env){
 return env?.HHBA_V5_PUBLIC_ASSETS_ENABLED==='1'&&typeof env?.HHBA_JOB_JD_DB?.prepare==='function';
}
export async function v5PublicAssetHints(env,profile,role,{now=Date.now()}={}){
 if(!v5PublicAssetsEnabled(env))return [];
 const roleHints=[role,...(Array.isArray(profile?.role_directions)?profile.role_directions:[])];
 const terms=[...new Set(roleHints.map(text).filter(x=>x.length>=2).map(x=>x.slice(0,80)))].slice(0,8);
 if(!terms.length)return [];
 try{
  // Limited hint page is not an AI research cap; public hints are optional and
  // the search continues independently if they are missing or insufficient.
  const query='SELECT url,company,title,location,checked_at FROM hhba_v4_public_job_assets '+
   'WHERE kind=\'OFFICIAL\' AND checked_at>=? AND checked_at<=? AND ('+
   terms.map(()=>'instr(lower(title),lower(?))>0').join(' OR ')+
   ') ORDER BY checked_at DESC LIMIT 80';
  const rows=await env.HHBA_JOB_JD_DB.prepare(query)
   .bind(new Date(now-FRESH_MS).toISOString(),new Date(now).toISOString(),...terms).all();
  return (rows?.results||[]).flatMap(row=>{
   const url=jobUrl(row.url),company=text(row.company),title=text(row.title),location=text(row.location);
   if(!url||!company||!title||!location)return [];
   return [{company,title,location,source_url:url,evidence_origin:'PUBLIC_OFFICIAL_ASSET_HINT',
    source_snippet:'历史官方岗位索引线索，仍须重新检查当次招聘来源；不是已验证的当前 JD。'}];
  });
 }catch{
  // A missing V4 index or temporary DB error never blocks independent V5 AI research.
  return [];
 }
}
