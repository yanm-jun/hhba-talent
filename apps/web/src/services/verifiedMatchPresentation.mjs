// Only backend-delivered formal recommendations may enter the report pager.
const hasText=value=>typeof value==='string'&&value.trim().length>0;
export function isVerifiedMatchReport(job){
 const score=job?.match_score;
 const original=job?.jd_source_status==='VERIFIED_JD'&&job.evidence_status==='VERIFIED_FULL_JD'&&typeof job.evidence_excerpt==='string'&&!!job.evidence_excerpt.trim()&&job.score_evidence_status==='GROUNDED_JD_RESUME_QUOTES';
 const reference=job?.reference_vacancy_verified===true&&job.reference_jd_kind==='AI_GENERATED_REFERENCE'&&job.evidence_score_status==='AI_REFERENCE_JD_SCORED'&&hasText(job.reference_jd)&&hasText(job.reference_jd_basis);
 return !!job&&job.source_type==='站外官方招聘'&&(original||reference)&&Number.isInteger(score)&&score>=0&&score<=100&&job.curated_suitable!==false&&(!job.report_status||job.report_status==='COMPLETE')&&hasText(job.research_detail?.score_explanation)&&Array.isArray(job.research_detail.comparisons)&&job.availability_status!=='CLOSED_LISTED'&&job.availability_status!=='POSSIBLY_CLOSED'&&job.excluded_closed!==true&&job.excluded_board!==true;
}
export function verifiedMatchReports(jobs){
 const seen=new Set();
 return (Array.isArray(jobs)?jobs:[]).filter(j=>{
  if(!isVerifiedMatchReport(j)||seen.has(j.official_url))return false;
  seen.add(j.official_url);return true;
 });
}


// A first-look report is useful to the applicant before the employer's
// official JD has been independently verified. It is NEVER a verified vacancy
// and must not be fed into official-application or Word-optimization gates.
const safeCandidate=job=>{
 if(!job||job.excluded_board||job.excluded_closed||
  ['CLOSED_LISTED','POSSIBLY_CLOSED'].includes(job.availability_status))return false;
 if(![job.company,job.title,job.location].every(hasText))return false;
 try{const u=new URL(job.official_url);return u.protocol==='https:'&&!u.username&&!u.password;}catch{return false;}
};
export function readableMatchReport(job){
 if(isVerifiedMatchReport(job))return job;
 if(!safeCandidate(job))return null;
 const reference=job.reference_report?.reference_jd_kind==='AI_GENERATED_REFERENCE'?
  {...job,...job.reference_report,official_url:job.official_url,reference_report:job.reference_report}:job;
 if(reference?.reference_jd_kind!=='AI_GENERATED_REFERENCE'||
  reference.report_status!=='COMPLETE'||reference.curated_suitable!==true||
  reference.evidence_score_status!=='AI_REFERENCE_JD_SCORED'||
  !Number.isInteger(reference.match_score)||reference.match_score<0||reference.match_score>100||
  !hasText(reference.reference_jd)||!hasText(reference.reference_jd_basis)||
  !hasText(reference.research_detail?.score_explanation)||
  !Array.isArray(reference.research_detail?.comparisons)||
  reference.research_detail.comparisons.length===0)return null;
 return reference;
}
export function readableMatchReports(jobs){
 const seen=new Set(),reports=[];
 for(const job of Array.isArray(jobs)?jobs:[]){
  const ready=readableMatchReport(job);
  if(!ready||seen.has(ready.official_url))continue;
  seen.add(ready.official_url);reports.push(ready);
 }
 return reports;
}

// Optional view ordering only; the backend's selected recommendation set is unchanged.
export function orderVerifiedMatchReports(jobs,mode='recommendation'){
 const selected=verifiedMatchReports(jobs);
 return mode==='score'?[...selected].sort((a,b)=>b.match_score-a.match_score):selected;
}
