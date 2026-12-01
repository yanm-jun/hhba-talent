// One archive eligibility contract shared by historical, saved and live editor handoffs.
// Archived evidence is private to an authenticated account. An AI reference is never
// promoted to an independently verified employer JD merely to enable an edit.
import {readableMatchReport} from './verifiedMatchPresentation.mjs';

export function reopenableArchivedReport(job){
 const readable=readableMatchReport(job);
 if(readable)return readable;
 if(!job||job.excluded_board===true||job.excluded_closed===true||
    ['CLOSED_LISTED','POSSIBLY_CLOSED'].includes(job.availability_status)||
    job.curated_suitable===false||
    (job.report_status&&job.report_status!=='COMPLETE'))return null;
 if(![job.company,job.title,job.location].every(x=>typeof x==='string'&&x.trim()))return null;
 try{
  const url=new URL(job.official_url);
  if(url.protocol!=='https:'||url.username||url.password)return null;
 }catch{return null}
 const explanation=typeof job.research_detail?.score_explanation==='string'&&
  !!job.research_detail.score_explanation.trim()&&
  Array.isArray(job.research_detail.comparisons)&&job.research_detail.comparisons.length>0;
 if(!Number.isInteger(job.match_score)||job.match_score<0||job.match_score>100||!explanation)return null;
 const reference=job.reference_jd_kind==='AI_GENERATED_REFERENCE'&&
  job.report_status==='COMPLETE'&&
  typeof job.reference_jd==='string'&&!!job.reference_jd.trim()&&
  typeof job.reference_jd_basis==='string'&&!!job.reference_jd_basis.trim();
 const official=job.jd_source_status==='VERIFIED_JD'&&
  job.reference_jd_kind!=='AI_GENERATED_REFERENCE'&&
  /^jd_[a-f0-9]{32}$/.test(job.jd_version_id||'')&&
  /^[a-f0-9]{64}$/.test(job.jd_sha256||'');
 return reference||official?job:null;
}
