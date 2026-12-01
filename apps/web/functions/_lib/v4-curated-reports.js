import {v4EmployerIdentity,uniquePostingEntries} from './v4-posting-identity.js';
// New tasks research job opportunities across at least twenty different
// employers, while delivering at most twenty evidence-grounded reports. Public
// source URLs are leads, not verified vacancies. Legacy paid source-pool
// checkpoints keep their pinned 20/27-candidate stop rule unchanged.
export const CANDIDATE_TARGET=null,FINAL_TARGET=20,SOURCE_STOP_TARGET=20;
export const EMPLOYER_COVERAGE_GOAL='EMPLOYER_COVERAGE_V1',EMPLOYER_COVERAGE_TARGET=20;
export const BONUS_REPORT_TARGET=21;
/** Strict opt-in for the NEW 21-report archive, never inferred from missing
 * completed-task checkpoints or a generic V4 session. */
export const v4ArchiveReportDeliveryLimit=checkpoint=>
 checkpoint?.search_mode===SOURCE_POOL_MODE&&
 checkpoint?.research_goal===EMPLOYER_COVERAGE_GOAL&&
 checkpoint?.final_target===FINAL_TARGET?BONUS_REPORT_TARGET:null;

// 20 is the advertised standard delivery. New employer-first sessions include
// one genuine additional report; historical paid checkpoints keep their
// original pinned quota and are never silently migrated.
export const v4ReportDeliveryLimit=checkpoint=>{
 const contract=v4TaskTargets(checkpoint);
 return contract.employerDriven===true?BONUS_REPORT_TARGET:contract.finalTarget;
};

export const PREVIOUS_SOURCE_POOL_FINAL_TARGET=30;
export const PREVIOUS_CANDIDATE_TARGET=300,PREVIOUS_FINAL_TARGET=30;
export const LEGACY_CANDIDATE_TARGET=500,LEGACY_FINAL_TARGET=50;
export const SOURCE_POOL_MODE='source_pool';
// Preserve the original terms for already-running encrypted checkpoints:
// never silently change a paid 30-report / 50-report task during a deployment.
export function v4TaskTargets(checkpoint=null){
 if(checkpoint?.search_mode===SOURCE_POOL_MODE){
  // Only checkpoints explicitly created under the new search contract use
  // employer-count stopping. A missing marker means legacy source-pool.
  if(checkpoint.research_goal===EMPLOYER_COVERAGE_GOAL&&checkpoint.final_target===FINAL_TARGET){
   const searchGoal=Number.isSafeInteger(checkpoint.employer_search_goal)&&
    checkpoint.employer_search_goal>=EMPLOYER_COVERAGE_TARGET?
    checkpoint.employer_search_goal:EMPLOYER_COVERAGE_TARGET;
   return {candidateTarget:null,finalTarget:FINAL_TARGET,sourceDriven:true,
    sourceStopTarget:SOURCE_STOP_TARGET,employerDriven:true,
    employerTarget:EMPLOYER_COVERAGE_TARGET,employerSearchGoal:searchGoal};
  }
  const former=checkpoint.final_target===PREVIOUS_SOURCE_POOL_FINAL_TARGET&&checkpoint.source_stop_target!==SOURCE_STOP_TARGET;
  // The first discovery wave aims for 20 concrete roles. If some were
  // rejected, an explicitly persisted larger wave target lets the same task
  // find replacements without deleting previously validated reports.
  const adaptive=Number.isSafeInteger(checkpoint?.source_stop_target)&&checkpoint.source_stop_target>=SOURCE_STOP_TARGET
   ?checkpoint.source_stop_target:SOURCE_STOP_TARGET;
  return {candidateTarget:null,finalTarget:former?PREVIOUS_SOURCE_POOL_FINAL_TARGET:FINAL_TARGET,sourceDriven:true,sourceStopTarget:former?null:adaptive};
 }
 if(checkpoint?.candidate_target===PREVIOUS_CANDIDATE_TARGET&&checkpoint?.final_target===PREVIOUS_FINAL_TARGET)
  return {candidateTarget:PREVIOUS_CANDIDATE_TARGET,finalTarget:PREVIOUS_FINAL_TARGET,sourceDriven:false,sourceStopTarget:null};
 if(checkpoint&&(
  typeof checkpoint.phase==='string'||Number.isSafeInteger(checkpoint.round)||
  Array.isArray(checkpoint.rows)||checkpoint?.candidate_target===LEGACY_CANDIDATE_TARGET))
  return {candidateTarget:LEGACY_CANDIDATE_TARGET,finalTarget:LEGACY_FINAL_TARGET,sourceDriven:false,sourceStopTarget:null};
 return {candidateTarget:null,finalTarget:FINAL_TARGET,sourceDriven:true,
  sourceStopTarget:SOURCE_STOP_TARGET,employerDriven:true,
  employerTarget:EMPLOYER_COVERAGE_TARGET,employerSearchGoal:EMPLOYER_COVERAGE_TARGET};
}
// Do not mistake twenty researched vacancies for twenty suitable matches.
// A new wave is requested only after the previous candidate wave has been
// researched, and only for the deficit in completed, resume-grounded reports.
// No extra simultaneous jobs, fabricated vacancies, or new model limits.
export function v4AdaptiveSourceTarget({sourceDriven=false,sourceStopTarget=null,candidateCount=0,referenceCount=0,finalTarget=20}={}){
 if(!sourceDriven||!Number.isSafeInteger(sourceStopTarget)||sourceStopTarget<=0||
  !Number.isSafeInteger(candidateCount)||candidateCount<sourceStopTarget||
  !Number.isSafeInteger(referenceCount)||referenceCount>=finalTarget||
  !Number.isSafeInteger(finalTarget)||finalTarget<=0)return null;
 return candidateCount+Math.max(1,finalTarget-Math.max(0,referenceCount));
}
export function v4SourceStopReached({sourceDriven=false,sourceStopTarget=null,
 sourceCount=0,candidateCount=0,employerDriven=false,employerCount=0,
 employerSearchGoal=EMPLOYER_COVERAGE_TARGET}={}){
 if(!sourceDriven)return false;
 if(employerDriven)return Number.isSafeInteger(employerCount)&&
  Number.isSafeInteger(employerSearchGoal)&&employerSearchGoal>0&&
  employerCount>=employerSearchGoal;
 return Number.isSafeInteger(sourceStopTarget)&&sourceStopTarget>0&&
  candidateCount>=sourceStopTarget;
}
const str=v=>typeof v==='string'?v.trim():'';
const norm=v=>str(v).replace(/\s+/g,' ').trim();
const canonical=v=>norm(v).normalize('NFKC').toLowerCase();
// Prefer genuinely different employers within a single candidate wave, not
// twenty roles from the first company to return. All entries remain in the
// model result; this only determines which unverified leads enter first.
const employerKey=job=>v4EmployerIdentity(job);
export function v4EmployerCoverage(rows=[]){
 const jobs=uniquePostingEntries(rows).map(x=>Array.isArray(x)?x[1]:x).filter(j=>
  concreteCandidate(j)&&!j.excluded_closed&&!j.excluded_board&&j.availability_status!=='CLOSED_LISTED');
 const companyCounts=new Map();
 for(const job of jobs){
  const key=employerKey(job);if(!key)continue;
  companyCounts.set(key,(companyCounts.get(key)||0)+1);
 }
 return {candidates:jobs.length,companies:companyCounts.size,
  largestCompanyJobs:Math.max(0,...companyCounts.values())};
}
export function v4BalancedEmployerCandidates(entries=[],existing=[]){
 const counts=new Map();
 for(const raw of uniquePostingEntries(existing)){const job=Array.isArray(raw)?raw[1]:raw,key=employerKey(job);
  if(key)counts.set(key,(counts.get(key)||0)+1);
 }
 const groups=new Map();
 for(const row of uniquePostingEntries(entries)){const key=employerKey(Array.isArray(row)?row[1]:row)||'__unknown__';
  if(!groups.has(key))groups.set(key,[]);
  groups.get(key).push(row);
 }
 const ordered=[];
 while(groups.size){
  let nextKey=null,nextCount=Infinity;
  for(const [key,group] of groups){
   if(!group.length){groups.delete(key);continue;}
   const n=counts.get(key)||0;
   if(n<nextCount){nextKey=key;nextCount=n;}
  }
  if(nextKey===null)break;
  const group=groups.get(nextKey);
  ordered.push(group.shift());
  counts.set(nextKey,(counts.get(nextKey)||0)+1);
  if(!group.length)groups.delete(nextKey);
 }
 return ordered;
}
// One best-effort breadth recovery, not a fixed quota for distinct employers.
// It is specifically for an excessively concentrated first 20-candidate wave.
// After trying a new search direction, normal evidence/suitability rules decide
// completion; failure to find new companies must never produce fake employers.
export function v4EmployerBreadthRecovery(rows,{sourceStopTarget=20,finalTarget=20,alreadyTried=false}={}){
 if(alreadyTried||!Number.isSafeInteger(sourceStopTarget)||sourceStopTarget<FINAL_TARGET||
  !Number.isSafeInteger(finalTarget)||finalTarget!==FINAL_TARGET)return null;
 const coverage=v4EmployerCoverage(rows);
 if(coverage.candidates<sourceStopTarget||coverage.companies>=Math.ceil(finalTarget/2))return null;
 return {...coverage,nextTarget:sourceStopTarget+Math.max(4,Math.ceil(finalTarget/3))};
}

export function curatedUrl(raw){
 try{const u=new URL(raw);for(const k of [...u.searchParams.keys()])if(/^(utm_.+|gclid|fbclid|msclkid|spm|referrer)$/i.test(k))u.searchParams.delete(k);u.searchParams.sort();return u.href;}catch{return raw;}
}
export function candidateSummary(job,url){
 return {url,company:str(job.company),title:str(job.title||job.role),location:str(job.location||job.city),salary:str(job.salary)||null,
  source_kind:str(job.source_kind),site_name:str(job.site_name),employer_proof_url:str(job.employer_proof_url),employer_proof_urls:Array.isArray(job.employer_proof_urls)?job.employer_proof_urls.filter(v=>typeof v==='string'&&v.trim()):[],
  preliminary_score:Number.isInteger(job.score)&&job.score>=0&&job.score<=100?job.score:null,
  fit_summary:str(job.fit_summary||job.reason||job.recommendation_reason),requirements:str(job.requirements),jd_quote:str(job.jd_quote)};
}
export function candidateKey(job){
 return [job.company,job.title||job.role,job.location||job.city].map(canonical).join('\n');
}
export function concreteCandidate(job){
 return [job.company,job.title||job.role,job.location||job.city].every(x=>str(x)&&!/(?:待核实|待确认|未知|招聘来源|职位详情待|^unknown$|^n\/a$)/i.test(x));
}
// Exact independent quotations on both sides are required for supported claims.
// Missing requirements are allowed and must never be represented as experience.
export function validateCuratedReport(value,resume,jd){
 const errors=[];
 if(value?.suitable!==true) return {ok:false,declined:value?.suitable===false,errors:['suitable']};
 if(!str(value.reason))errors.push('reason');
 const comparisons=Array.isArray(value.comparisons)?value.comparisons:[];
 // Optional report structure is not an eligibility gate; validate any supplied claims.
 const has=(source,quote)=>!!str(quote)&&norm(source).includes(norm(quote));
 const compared=new Map();

 for(const c of comparisons){
  if(!['supported','partial','missing'].includes(c?.status)||!has(jd,c?.jd_quote)||!str(c?.analysis)){errors.push('comparison_jd_or_analysis');continue;}
  const requirement=norm(c.jd_quote),prior=compared.get(requirement);
  if(prior&&prior!==c.status)errors.push('comparison_conflicting_status');
  compared.set(requirement,c.status);
  if(c.status!=='missing'){if(!has(resume,c.resume_quote))errors.push('comparison_resume');}
  else if(str(c.resume_quote)&&!has(resume,c.resume_quote))errors.push('comparison_resume');
 }

 if(!Number.isInteger(value.score)||value.score<0||value.score>100)errors.push('score');
 if(!has(resume,value.resume_quote)||!has(jd,value.jd_quote))errors.push('score_quotes');
 if(errors.length)return {ok:false,errors:[...new Set(errors)]};
 return {ok:true,report:{comparisons:comparisons.map(c=>({requirement:str(c.jd_quote),resume_evidence:str(c.resume_quote)||null,status:c.status,analysis:str(c.analysis)})),
  strengths:str(value.strengths),risks:str(value.risks),career_development:str(value.career_development),optimization_advice:str(value.optimization_advice),competition:str(value.competition),score_explanation:str(value.reason),
  extra_sections:Array.isArray(value.extra_sections)?value.extra_sections.filter(x=>str(x?.title)&&str(x?.content)).map(x=>({title:str(x.title),content:str(x.content)})):[]}};
}
// Completeness is about meaningful coverage, not a word count or a fixed
// number of bullets. The model reviews its own output against the full input;
// evidence validation remains independent of that self-assessment.
export function reportCoverageErrors(value,jd,{reference=false}={}){
 if(value?.suitable!==true)return [];
 const errors=[],review=value.quality_review;
 if(!review||review.status!=='complete'||!str(review.explanation)||!Array.isArray(review.missing)||review.missing.length)errors.push('quality_review_incomplete');
 if(!Array.isArray(value.comparisons)||!value.comparisons.length)errors.push('missing_requirement_comparisons');
 if(reference){
  const coverage=value.reference_coverage;
  const duties=norm(coverage?.duties_quote),capabilities=norm(coverage?.capabilities_quote),original=norm(jd);
  if(!duties||!capabilities||duties===capabilities||duties.includes(capabilities)||capabilities.includes(duties)||!original.includes(duties)||!original.includes(capabilities))errors.push('reference_duties_and_capabilities_coverage');
 }
 return errors;
}

// Reference duties/capability advice must point to actual inputs, not to
// self-generated text. An exact role title is usable only as direction
// evidence, never as proof of a specific employer requirement.
export function referenceSourceErrors(value,job){
 const facts=Array.isArray(job?.jd_research?.facts)?job.jd_research.facts:[];
 const anchors=value?.reference_source_anchors;
 const errors=[];
 for(const field of ['duties','capabilities']){
  const a=anchors?.[field],quote=norm(a?.quote);
  const source=typeof a?.url==='string'?a.url:'';
  const validFact=!!quote&&facts.some(f=>f.url===source&&norm(f.quote).includes(quote));
  const validTitle=!!quote&&a?.kind==='title_direction'&&!source&&quote===norm(job?.title);
  if(!((a?.kind==='public_excerpt'&&validFact)||validTitle))errors.push('reference_source_'+field);
 }
 // Where real excerpts are available, at least one must actually inform the
 // output; title alone is a fallback, not a replacement for public material.
 if(facts.length&&!['duties','capabilities'].some(k=>anchors?.[k]?.kind==='public_excerpt'&&!errors.includes('reference_source_'+k)))errors.push('reference_public_material_unused');
 return errors;
}

// Evaluate the material independently of the candidate's assessment. A good
// public-source reference does not become invalid just because scoring failed.
export function referenceMaterialErrors(value,job){
 const reference=str(value?.reference_jd),basis=str(value?.reference_basis);
 if(!reference||!basis)return ['reference_material_missing'];
 const review=value.reference_material_review||value.quality_review;
 // Reuse the existing exact duties/capabilities span and self-review checks;
 // comparison evidence belongs to the separate score/report gate.
 return [...reportCoverageErrors({...value,suitable:true,quality_review:review,comparisons:[{}]},reference,{reference:true}),...referenceSourceErrors(value,job)];
}

// Resume a *previously audited* public reference dossier without asking
// OpenAI to regenerate it on each failed personalized score attempt. Both
// the independent job's encrypted sidecar and its source revision are fenced
// by the caller. Revalidate the original source quotes/role-title evidence
// against the same job before passing anything into a new prompt.
export function reviewedReferenceMaterial(job){
 if(job?.reference_material_reviewed!==true||
  job?.reference_jd_kind!=='AI_GENERATED_REFERENCE')return null;
 const value={
  reference_jd:job.reference_jd,
  reference_basis:job.reference_jd_basis,
  reference_coverage:job.reference_coverage,
  reference_source_anchors:job.reference_source_anchors,
  reference_material_review:job.reference_material_review
 };
 return referenceMaterialErrors(value,job).length===0?value:null;
}

export function rankCandidateUrls(payload,rows){
 const ordered=Array.isArray(payload?.ordered_urls)?payload.ordered_urls:[];
 const keys=new Set(rows.map(([url])=>url)),seen=new Set();
 const valid=ordered.filter(u=>keys.has(u)&&!seen.has(u)&&(seen.add(u),true));
 return valid.length===keys.size?valid:null;
}
// The 20-report source-pool keeps its reference-first execution mode while
// its concrete candidate threshold grows to replace unsuitable vacancies.
// Do not silently switch expanded 22/30+ candidate waves back into expensive
// official-JD-first work. Previously pinned 30/50-report tasks are unchanged.
export const v4ReportFirstTask=checkpoint=>checkpoint?.search_mode==='source_pool'&&
 Number.isSafeInteger(checkpoint?.source_stop_target)&&checkpoint.source_stop_target>=SOURCE_STOP_TARGET&&
 checkpoint?.final_target===FINAL_TARGET;
// A reference research report is readable, but it is NOT a verified vacancy,
// NOT a qualified final recommendation and NOT proof of an employer's JD.
export function completedReferenceReport(job){
 return job?.reference_jd_kind==='AI_GENERATED_REFERENCE'&&job?.report_status==='COMPLETE'&&
  job?.curated_suitable===true&&Number.isInteger(job?.match_score)&&job.match_score>=0&&job.match_score<=100&&
  !!str(job.reference_jd)&&!!str(job.reference_jd_basis)&&
  !!str(job.research_detail?.score_explanation)&&Array.isArray(job.research_detail?.comparisons)&&
  !job.excluded_board&&!job.excluded_closed&&
  !['CLOSED_LISTED','POSSIBLY_CLOSED'].includes(job.availability_status);
}
// Independent reference-first reports must not wait for unrelated official-JD
// verification once every admitted report has reached a terminal outcome.
// Only the original authorized checkpoint can start this next discovery wave.
// This is deliberately a pure planner: D1 queue status is supplied separately,
// with exact task/generation checks in the owning route.
// Select at most one bonus-bearing set of authentic postings for the
// independent reference-report workers. Keep completed work first, then fill
// unused slots with other candidates. Failed/declined work does not consume a
// delivery slot. The returned URLs are task-scoped; no private data is shared.
export function v4ReferenceReportSelection(checkpoint){
 if(!v4TaskTargets(checkpoint).employerDriven||!Array.isArray(checkpoint?.rows))return null;
 const total=v4ReportDeliveryLimit(checkpoint);
 const all=[...(checkpoint.priorState?.matches||[]),...(checkpoint.matches||[])];
 const byUrl=new Map(all.filter(j=>typeof (j?.research_candidate_url||j?.official_url)==='string')
  .map(j=>[j.research_candidate_url||j.official_url,j]));
 const valid=([url,j])=>typeof url==='string'&&concreteCandidate(j)&&
  !j.excluded_closed&&!j.excluded_board&&!['CLOSED_LISTED','POSSIBLY_CLOSED'].includes(j.availability_status);
 const completed=[],pending=[];
 let encounter=0;
 const validScore=value=>Number.isInteger(value)&&value>=0&&value<=100?value:null;
 for(const row of checkpoint.rows){
  if(!valid(row))continue;
  const [url,source]=row,score=byUrl.get(url);
  if(score?.curated_suitable===false||['DECLINED','UNAVAILABLE'].includes(score?.report_status))continue;
  const complete=completedReferenceReport(score)||completedReferenceReport(score?.reference_report)||qualifiedReport(score);
  const priority=complete?
   validScore(score?.match_score)??validScore(score?.reference_report?.match_score):
   validScore(score?.match_score)??validScore(source?.preliminary_score)??validScore(source?.score);
  (complete?completed:pending).push({url,priority,index:encounter++});
 }
 // Reports with completed evidence reserve their slot; among pending leads,
 // prefer a grounded preliminary score when one exists. Ties keep discovery
 // order, which avoids queue churn and keeps the first report streaming.
 const byPriority=(a,b)=>(b.priority??-1)-(a.priority??-1)||a.index-b.index;
 completed.sort(byPriority);pending.sort(byPriority);
 return new Set([...completed.slice(0,total),...pending.slice(0,Math.max(0,total-completed.length))]
  .map(x=>x.url));
}
export function v4PlanReferenceReplenishment(checkpoint,{pendingReports,completedReports}={}){
 if(!checkpoint||!['verification','reporting'].includes(checkpoint.phase)||
  checkpoint.search_mode!==SOURCE_POOL_MODE||
  !Array.isArray(checkpoint.rows)||!checkpoint.rows.length||
  !Number.isSafeInteger(pendingReports)||pendingReports!==0||
  !Number.isSafeInteger(completedReports)||completedReports<=0)return null;
 const {sourceDriven,sourceStopTarget,finalTarget,employerDriven,
  employerSearchGoal}=v4TaskTargets(checkpoint);
 if(!sourceDriven||finalTarget!==FINAL_TARGET||
  !Number.isSafeInteger(sourceStopTarget)||sourceStopTarget<SOURCE_STOP_TARGET)return null;
 const pairs=checkpoint.rows.filter(([u,j])=>typeof u==='string'&&concreteCandidate(j)&&
  !j.excluded_closed&&!j.excluded_board&&j.availability_status!=='CLOSED_LISTED');
 if(!pairs.length)return null;
 const allowed=new Set(pairs.map(([url])=>url));
 const seen=new Map();
 for(const j of [...(checkpoint.priorState?.matches||[]),...(checkpoint.matches||[])]){
  const url=j?.research_candidate_url||j?.official_url;
  if(!allowed.has(url))continue;
  const previous=seen.get(url);
  if(!previous||completedReferenceReport(j)||qualifiedReport(j)||
   !completedReferenceReport(previous)&&!qualifiedReport(previous))seen.set(url,j);
 }
 const referenceCount=[...seen.values()].filter(j=>completedReferenceReport(j)||
  completedReferenceReport(j?.reference_report)||qualifiedReport(j)).length;
 const deliveryLimit=v4ReportDeliveryLimit(checkpoint);
 if(referenceCount>=deliveryLimit)return null;
 if(employerDriven){
  // If a discovered but not yet assessed posting can fill the bonus slot,
  // let the existing durable work queue schedule it first. Avoid buying
  // another discovery round merely because the queue hasn't reconciled yet.
  const slots=v4ReferenceReportSelection(checkpoint);
  if([...slots].some(url=>{
   const state=seen.get(url);
   return !completedReferenceReport(state)&&!completedReferenceReport(state?.reference_report)&&
    !qualifiedReport(state)&&state?.curated_suitable!==false&&
    !['DECLINED','UNAVAILABLE'].includes(state?.report_status);
  }))return null;
 }
 // One new wave for each distinct set of researched candidates + accepted
 // results. A model call that produces no new evidence must never hot-loop.
 const signature=JSON.stringify([[...allowed].sort(),referenceCount,completedReports]);
 if(checkpoint.reference_backfill_signature===signature)return null;
 const deficit=Math.max(1,deliveryLimit-referenceCount);
 // New workflows expand the number of distinct employers to research when
 // completed suitable reports still fall short. Legacy jobs keep their
 // original per-candidate replenishment. No finished report is discarded.
 const nextTarget=employerDriven?sourceStopTarget:Math.max(sourceStopTarget,pairs.length+deficit);
 const nextEmployerGoal=employerDriven?Math.max(employerSearchGoal,
  v4EmployerCoverage(pairs).companies+deficit):null;
 return {...checkpoint,phase:'research',source_stop_target:nextTarget,
  ...(employerDriven?{employer_search_goal:nextEmployerGoal}:{}),
  reference_backfill_signature:signature,
  priorState:{...(checkpoint.priorState||{}),matches:[...seen.values()]},
  // Preserve old candidates, already completed job evidence and originals.
  // A future, separate official verification can still upgrade references.
  researchError:null,researchToolResult:null,lastSignature:'',
  stalledStrategy:'',stalledSearches:[],reviewedStalls:[],
  recoveryHint:'已完成当前一批岗位匹配，但合格经历匹配报告尚不足20份；保留原报告并继续搜索真实岗位，官方JD核验独立进行。'};
}
export function qualifiedReport(job){return eligibleCuratedScore(job)&&job.report_status==='COMPLETE'&&!!str(job.research_detail?.score_explanation)&&Array.isArray(job.research_detail?.comparisons)&&!job.excluded_closed&&!job.excluded_board&&job.availability_status!=='CLOSED_LISTED'&&job.availability_status!=='POSSIBLY_CLOSED';}

// Only independently verified, evidence-scored and suitable jobs enter the global report ranking.
export function eligibleCuratedScore(job){
 if(job?.curated_suitable!==true||job.source_type!=='站外官方招聘'||!Number.isInteger(job.match_score)||job.match_score<0||job.match_score>100||job.excluded_closed||job.excluded_board||['CLOSED_LISTED','POSSIBLY_CLOSED'].includes(job.availability_status))return false;
 const original=job.jd_source_status==='VERIFIED_JD'&&job.evidence_status==='VERIFIED_FULL_JD'&&job.score_evidence_status==='GROUNDED_JD_RESUME_QUOTES'&&!!str(job.evidence_excerpt);
 const reference=job.reference_vacancy_verified===true&&job.reference_jd_kind==='AI_GENERATED_REFERENCE'&&job.evidence_score_status==='AI_REFERENCE_JD_SCORED'&&!!str(job.reference_jd)&&!!str(job.reference_jd_basis)&&job.report_status==='COMPLETE'&&!!str(job.research_detail?.score_explanation)&&Array.isArray(job.research_detail?.comparisons);
 return original||reference;
}

// The model must order every eligible candidate exactly once. No model-created
// job or unverified candidate can enter the recommendation list.
export function validateGlobalOrder(value,jobs){
 const ids=new Set(jobs.map(j=>j.official_url));
 const urls=value?.ordered_urls;
 if(!Array.isArray(urls)||urls.length!==ids.size||new Set(urls).size!==ids.size||urls.some(u=>!ids.has(u)))return null;
 return urls;
}
export function applyGlobalOrder(jobs,order){
 const positions=new Map((order||[]).map((u,i)=>[u,i]));
 return [...jobs].sort((a,b)=>(positions.get(a.official_url)??Infinity)-(positions.get(b.official_url)??Infinity)||(b.match_score??-1)-(a.match_score??-1)||a.official_url.localeCompare(b.official_url));
}

// Accept durable rank progress without inventing IDs or losing earlier work.
// Compact IDs are scoped to the exact pool snapshot, never used as public URLs.
export function mergeGlobalRankProgress(value,prior,ids){
 const allowed=new Set(ids),old=new Set(prior);
 const proposed=value?.ordered_ids;
 if(Array.isArray(proposed)&&proposed.length===new Set(proposed).size&&proposed.every(id=>allowed.has(id))&&prior.every(id=>proposed.includes(id))&&proposed.length>prior.length)return proposed;
 const insertions=value?.insertions;
 if(!Array.isArray(insertions)||!insertions.length)return null;
 const next=[...prior],seen=new Set(old);
 for(const item of insertions){
  if(!item||!allowed.has(item.id)||seen.has(item.id)||(item.after_id!==null&&!seen.has(item.after_id)))return null;
  next.splice(item.after_id===null?0:next.indexOf(item.after_id)+1,0,item.id);seen.add(item.id);
 }
 return next;
}

export function carryGlobalRankProgress(order,oldRevisions,pool,revisions){
 const old=new Map(oldRevisions||[]),current=new Map(revisions),ids=new Map(pool.map(j=>[j.url,j.id]));
 return [...new Set(order||[])].filter(url=>ids.has(url)&&old.has(url)&&old.get(url)===current.get(url)).map(url=>ids.get(url));
}
