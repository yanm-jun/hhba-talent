// HHBA V5 — pure, replayable business decisions. Share public URL safety
// rules with V4, but keep the private V5 executor and storage independent.
import {internationalCandidateAllowed,internationalContext,internationalDisclaimer} from './v5-international.js';
import {isCommercialRecruitmentBoard} from './match-employer-source.js';
// Standard visible promise is 20. New V5 tasks may deliver one additional
// genuinely scored report; legacy encrypted checkpoints keep their original 20.
export const V5_TARGET=20, V5_BONUS_TARGET=21;
export const v5ReportTarget=state=>state?.delivery_target===V5_BONUS_TARGET?V5_BONUS_TARGET:V5_TARGET;
const board=/^(?:www\.)?(?:linkedin\.com|indeed\.[a-z.]+|glassdoor\.[a-z.]+|zhipin\.com|bosszhipin\.com|liepin\.com|zhaopin\.com|51job\.com|lagou\.com|kanzhun\.com|jobui\.com|jobstreet\.[a-z.]+|reed\.co\.uk|seek\.com\.au|ziprecruiter\.com|jooble\.[a-z.]+|google\.com|bing\.com|baidu\.com)$/i;
export const plain=(x,n=500)=>typeof x==='string'?x.trim().slice(0,n):'';
export const validId=x=>typeof x==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(x);
export function jobUrl(input){
 try{
  const u=new URL(plain(input,1800));
  if(u.protocol!=='https:'||u.username||u.password||isCommercialRecruitmentBoard(u.href)||board.test(u.hostname)||u.hostname.endsWith('.linkedin.com')||
   u.hostname.endsWith('.indeed.com')||u.hostname.endsWith('.zhipin.com'))return null;
  if(!u.hostname.includes('.')||!u.pathname||
   /^(?:localhost|127\.|10\.|192\.168\.|169\.254\.|172\.(?:1[6-9]|2[0-9]|3[01])\.)/i.test(u.hostname)||
   /\.(?:local|internal|test)$/.test(u.hostname)||/^\d+\.\d+\.\d+\.\d+$/.test(u.hostname))return null;
  for(const k of [...u.searchParams.keys()])if(/^utm_|^(?:fbclid|gclid|ref|tracking)$/i.test(k))u.searchParams.delete(k);
  u.hash='';return u.toString();
 }catch{return null;}
}
export function normalizeJob(raw){
 const company=plain(raw?.company,120),title=plain(raw?.title,150),location=plain(raw?.location,120);
 const source_url=jobUrl(raw?.source_url||raw?.official_url||raw?.url);
 if(company.length<2||title.length<2||!location||!source_url)return null;
 return {id:source_url,company,title,location,source_url,
  source_status:'NOT_VERIFIED',reference_status:'PENDING',
  source_snippet:plain(raw?.source_snippet||raw?.description,1700),
  evidence_origin:plain(raw?.evidence_origin,100)||'AI_WEB_SEARCH',
  discovered_at:new Date().toISOString()};
}
export const eligibleJob=j=>j&&j.reference_status==='PENDING'&&!j.excluded;
// A complete streamed source object is provisional, not yet an accepted
// model-search result or a verified employer JD.
export function addStreamedJob(state,raw){
 const job=normalizeJob(raw);
 if(!internationalCandidateAllowed(state,raw)||!job||state.candidates.some(x=>x.id===job.id))return null;
 if(internationalContext(state))job.market_code=state.market_code;
 job.reference_status='STREAM_PENDING';
 state.candidates.push(job);
 state.last_event={kind:'CANDIDATES_FOUND',at:Date.now(),added:1};
 return job;
}
export function addResearchBatch(state,rawJobs,{previouslyStreamed=0}={}){
 // Two actual postings at the same employer can share title/city while
 // differing in requisition number, duties, or eligibility. Canonical URL is
 // the identity until a verified employer posting ID becomes available.
 const list=Array.isArray(rawJobs)?rawJobs:[],existing=new Set(state.candidates.map(x=>x.id));
 let added=0,rejected=0;
 for(const raw of list){
  const job=normalizeJob(raw);if(!job||!internationalCandidateAllowed(state,raw)){rejected++;continue;}
  if(internationalContext(state))job.market_code=state.market_code;
  if(existing.has(job.id)){rejected++;continue;}
  state.candidates.push(job);existing.add(job.id);added++;
 }
 state.search_rounds=(state.search_rounds||0)+1;
 state.last_batch={found:list.length,added,rejected,at:Date.now()};
 if(added+previouslyStreamed>0){state.empty_searches=0;state.stage='REPORT';}
 else{state.empty_searches=(state.empty_searches||0)+1;state.stage='SEARCH';}
 return {added,rejected};
}
export function acceptsReport(raw,resume,job,{officialJd=null}={}){
 // The official record is independently checked in D1/R2 before this function.
 // Its immutable text, not any model-generated claim, supplies the verified JD.
 const verified=officialJd?.fresh===true&&officialJd.canonical_url===job?.source_url&&
  typeof officialJd.full_jd==='string'&&officialJd.full_jd.length>=80&&
  typeof officialJd.id==='string'&&typeof officialJd.jd_sha256==='string';
 if(raw?.decision==='DECLINE'){
  return {kind:'DECLINE',reason:plain(raw.reason,1000)||'岗位与当前简历证据不适配'};
 }
 if(raw?.decision!=='RECOMMEND')return {kind:'INVALID',reason:'DECISION'};
 const quote=plain(raw.resume_quote,300),jd=verified?officialJd.full_jd:plain(raw.reference_jd,12000),jdQuote=plain(raw.jd_quote,400);
 const score=raw.match_score,comparisons=raw.comparisons;
 if(quote.length<5||!resume.includes(quote))return {kind:'INVALID',reason:'RESUME_EVIDENCE'};
 if(jd.length<(verified?80:100)||jdQuote.length<8||!jd.includes(jdQuote))
  return {kind:'INVALID',reason:verified?'OFFICIAL_JD_EVIDENCE':'REFERENCE_JD_EVIDENCE'};
 if(!Number.isInteger(score)||score<0||score>100)return {kind:'INVALID',reason:'SCORE'};
 if(!Array.isArray(comparisons)||comparisons.length<2)return {kind:'INVALID',reason:'COMPARISONS'};
 const findings=comparisons.map(x=>({
  requirement:plain(x?.requirement,500),
  requirement_quote:plain(x?.requirement_quote,450),resume_evidence:plain(x?.resume_evidence,350),
  analysis:plain(x?.analysis,1100),status:['MATCH','PARTIAL','GAP'].includes(x?.status)?x.status:'GAP'
 }));
 if(findings.some(x=>!x.requirement||!x.analysis||
  (x.resume_evidence&&!resume.includes(x.resume_evidence))||
  x.status==='MATCH'&&(!x.resume_evidence||!resume.includes(x.resume_evidence))))
  return {kind:'INVALID',reason:'COMPARISON_EVIDENCE'};
 // A verified JD is not merely a citation on top of model-invented rules.
 // Every evaluated requirement must have its OWN literal source excerpt.
 if(verified&&findings.some(x=>x.requirement_quote.length<8||
  !jd.includes(x.requirement_quote)))return {kind:'INVALID',reason:'OFFICIAL_REQUIREMENT_EVIDENCE'};
 const reason=plain(raw.reason,2000),strengths=Array.isArray(raw.strengths)?raw.strengths.map(x=>plain(x,500)).filter(Boolean):[],
  gaps=Array.isArray(raw.gaps)?raw.gaps.map(x=>plain(x,500)).filter(Boolean):[],
  advice=Array.isArray(raw.advice)?raw.advice.map(x=>plain(x,600)).filter(Boolean):[];
 if(!reason||!strengths.length||!advice.length)return {kind:'INVALID',reason:'REPORT_DETAIL'};
 // No invented uplift: evidence can lower an overconfident model score,
 // but can never increase it. This is a reference-JD comparison, not a real
 // employer requirement coverage or an interview probability.
 const evidencePoints=findings.reduce((sum,x)=>sum+(x.status==='MATCH'?1:x.status==='PARTIAL'?0.5:0),0);
 const coverage=Math.round(100*evidencePoints/findings.length);
 const calibrated=Math.min(score,Math.min(100,coverage+10));
 return {kind:'ACCEPT',report:{
  kind:verified?'V5_VERIFIED_OFFICIAL_REPORT':'V5_AI_REFERENCE_REPORT',source_status:job.source_status,source_url:job.source_url,
  model_proposed_score:score,match_score:calibrated,
  evidence_coverage_percent:coverage,
  score_method:verified?'RESUME_EVIDENCE_CEILING_ON_VERIFIED_JD':'RESUME_EVIDENCE_CEILING_ON_AI_REFERENCE_JD',
  company:verified?officialJd.company:job.company,
  title:verified?officialJd.title:job.title,location:verified?officialJd.location||job.location:job.location,
  reference_jd_kind:verified?'VERIFIED_OFFICIAL_JD':'AI_GENERATED_REFERENCE',
  evidence_tier:verified?'A_VERIFIED_OFFICIAL_JD':
   job.source_status==='SOURCE_PAGE_REACHABLE_JD_UNCONFIRMED'?'C_REACHABLE_SOURCE':'D_UNVERIFIED_SOURCE',
  reference_jd:jd,
  ...(verified?{jd_version_id:officialJd.id,jd_sha256:officialJd.jd_sha256,
   jd_verified_at:officialJd.checked_at}:{}),
  reference_disclaimer:verified?'岗位职责来自独立核验的官方 JD 存档，核验日期不代表此刻仍在招聘；请以企业官网实时信息为准。':'AI 根据岗位方向整理的参考 JD，不是企业核实的实际招聘要求。',
  jd_quote:jdQuote,resume_quote:quote,reason,
  comparisons:findings,strengths,gaps,advice,created_at:new Date().toISOString()
 }};
}
export function putReport(state,jobId,assessment){
 const job=state.candidates.find(x=>x.id===jobId);
 if(!job||job.reference_status!=='PENDING')return false;
 if(assessment.kind==='ACCEPT'){
  job.reference_status='COMPLETE';
  if(internationalContext(state)){
   assessment.report.market_code=state.market_code;
   assessment.report.reference_disclaimer=internationalDisclaimer(assessment.report.reference_jd_kind==='VERIFIED_OFFICIAL_JD');
  }
  if(!state.reports.some(x=>x.source_url===jobId)){
   state.reports.push(assessment.report);
   if(!state.first_report_at_ms)state.first_report_at_ms=Date.now();
  }
 }else if(assessment.kind==='DECLINE'){job.reference_status='DECLINED';job.reject_reason=assessment.reason;}
 else{job.attempts=(job.attempts||0)+1;job.last_error=assessment.reason;
  if(job.attempts>=2){job.reference_status='NEEDS_REVIEW';}
 }
 state.stage=state.reports.length>=v5ReportTarget(state)?'COMPLETE':
  state.candidates.some(eligibleJob)?'REPORT':'SEARCH';
 if(state.stage==='COMPLETE'){
  state.status='COMPLETE';
  state.completed_at_ms=state.completed_at_ms||Date.now();
 }
 return true;
}
// Evidence-tier precedence is shown separately from the unaltered match score.
export const v5RankReports=(a,b)=>{
 const tier=x=>x?.reference_jd_kind==='VERIFIED_OFFICIAL_JD'&&x?.jd_version_id&&x?.jd_sha256?2:
  x?.source_status==='SOURCE_PAGE_REACHABLE_JD_UNCONFIRMED'?1:0;
 return tier(b)-tier(a)||(Number(b.match_score)||0)-(Number(a.match_score)||0)||
  String(a.source_url||'').localeCompare(String(b.source_url||''));
};
// Journal only COMMITTED research facts in the same encrypted private R2
// checkpoint as the reports. Never persist model prompts, resume text or
// fabricated progress. The bounded ring is not a research/search cap.
export function v5RememberJournal(state){
 const raw=state?.last_event,allow=new Set([
  'PROFILE_READY','CANDIDATES_FOUND','PUBLIC_HINTS_REUSED','SEARCH_NO_NEW_JOBS',
  'REPORT_READY','ROLE_DECLINED','SOURCE_EXCLUDED','EVIDENCE_RETRY'
 ]);
 if(!raw||!allow.has(raw.kind)||!Number.isSafeInteger(raw.at))return false;
 const old=Array.isArray(state.research_journal)?state.research_journal:[];
 if(old.some(x=>x.at===raw.at&&x.kind===raw.kind&&x.position===raw.position))return false;
 const job=typeof raw.position==='string'?state.candidates.find(x=>x.id===raw.position):null;
 const entry={kind:raw.kind,at:raw.at,
  ...(Number.isSafeInteger(raw.added)&&raw.added>=0?{added:raw.added}:{}),
  ...(job?{position:job.source_url,company:plain(job.company,120),
   title:plain(job.title,150),location:plain(job.location,120)}:{})};
 state.research_journal=[...old,entry].slice(-240);
 return true;
}
export const publicSnapshot=state=>({
 id:state.id,status:state.status,stage:state.stage,target:V5_TARGET,
 delivery_target:v5ReportTarget(state),
 archive_autosave_enabled:state.auto_archive_consent===true,
  resume_segments_done:state.profile_segments_done||0,
  resume_segments_total:state.profile_segments_total||null,
 candidates_found:state.candidates.length,search_rounds:state.search_rounds,
 public_assets_reused:state.public_assets_reused||0,
 last_event:state.last_event||null,
 research_journal:Array.isArray(state.research_journal)?state.research_journal.slice(-240):[],
 career_profile:state.search_profile?{
  career_summary:plain(state.search_profile.career_summary,1600),
  role_directions:Array.isArray(state.search_profile.role_directions)?state.search_profile.role_directions.slice(0,30).map(x=>plain(x,150)):[],
  skills:Array.isArray(state.search_profile.skills)?state.search_profile.skills.slice(0,80).map(x=>plain(x,150)):[],
  industry_experience:Array.isArray(state.search_profile.industry_experience)?state.search_profile.industry_experience.slice(0,40).map(x=>plain(x,150)):[]
 }:null,
 model_usage:state.model_usage||{input_tokens:0,output_tokens:0},
 stage_usage:state.stage_usage||{},
 timing:{
  started_at_ms:state.created_at,
  first_report_at_ms:state.first_report_at_ms||null,
  first_report_elapsed_ms:state.first_report_at_ms?Math.max(0,state.first_report_at_ms-state.created_at):null,
  completed_at_ms:state.completed_at_ms||null,
  total_elapsed_ms:state.completed_at_ms?Math.max(0,state.completed_at_ms-state.created_at):null
 },
 recovery:{recovered_steps:state.recovered_steps||0,recovered_failures:state.recovered_failures||0},
 jobs_reviewed:state.candidates.filter(j=>['COMPLETE','DECLINED','NEEDS_REVIEW'].includes(j.reference_status)).length,
 qualified_reports:state.reports.length,excluded_jobs:state.candidates.filter(j=>j.reference_status==='DECLINED').length,
 reports:state.reports.slice().sort(v5RankReports).slice(0,v5ReportTarget(state)),
  // Only public discovery titles in progress, never full CV or provider output.
  research_candidates:state.candidates.filter(j=>['STREAM_PENDING','PENDING'].includes(j.reference_status))
   .slice(-5).map(j=>({company:j.company,title:j.title,location:j.location,
    provisional:j.reference_status==='STREAM_PENDING'})),
 updated_at:state.updated_at,blocked_reason:state.blocked_reason||null
});
export const newV5State=(id,resume,role,city)=>({
 version:5,id,status:'RUNNING',stage:'PROFILE',resume,role,city,
 delivery_target:V5_BONUS_TARGET,created_at:Date.now(),updated_at:Date.now(),
 search_rounds:0,empty_searches:0,candidates:[],reports:[],blocked_reason:null,
 first_report_at_ms:null,completed_at_ms:null,recovered_steps:0,recovered_failures:0
});
