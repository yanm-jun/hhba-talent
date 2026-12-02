// Convert ONLY persisted V5 research into the V4 report-first presentation.
// Never turn a search lead into a completed report or claim an AI reference JD
// has been independently verified by a company.
const str=value=>typeof value==='string'?value.trim():'';
const textList=value=>Array.isArray(value)?value.map(str).filter(Boolean):[];
const validUrl=value=>{
 try{const url=new URL(value);return url.protocol==='https:'&&!!url.hostname.includes('.')&&!url.username&&!url.password?url.toString():null;}
 catch{return null;}
};
const toScore=value=>Number.isInteger(value)&&value>=0&&value<=100?value:null;
const statuses={MATCH:'supported',PARTIAL:'partial',GAP:'missing'};
export function v5ReportToV4(report){
 if(!report||typeof report!=='object')return null;
 const official_url=validUrl(report.source_url),match_score=toScore(report.match_score),
  reference_jd=str(report.reference_jd),reason=str(report.reason);
 if(!official_url||!str(report.company)||!str(report.title)||!str(report.location)||
  !reference_jd||!reason||match_score===null)return null;
 const comparisons=(Array.isArray(report.comparisons)?report.comparisons:[])
  .filter(x=>x&&typeof x==='object'&&str(x.requirement)&&str(x.analysis)&&statuses[x.status])
  .map(x=>({requirement:str(x.requirement),resume_evidence:str(x.resume_evidence)||null,
   status:statuses[x.status],analysis:str(x.analysis)}));
 if(!comparisons.length)return null;
 const official=report.reference_jd_kind==='VERIFIED_OFFICIAL_JD'&&
  str(report.jd_version_id)&&str(report.jd_sha256);
 const referenceBasis=official?
  '已核验的企业官方 JD 存档；当前是否仍在招聘请以招聘来源为准。':
  str(report.reference_disclaimer)||'AI 参考岗位职责，仅用于职业研究和优化真实经历；不是企业发布的官方 JD。';
 const result={
  id:'v5-'+official_url,company:str(report.company),title:str(report.title),
  title_zh:str(report.title),location:str(report.location),official_url,
  platform:official?'官方招聘资料核验':'AI 参考岗位研究',source:'HHBA V5 加密研究',
  source_type:official?'站外官方招聘':'站外招聘职位',
  remote:false,reference_score:match_score,match_score,
  matched:comparisons.filter(x=>x.status==='supported').map(x=>x.requirement),
  not_evidenced:comparisons.filter(x=>x.status==='missing').map(x=>x.requirement),
  needs_verification:comparisons.filter(x=>x.status==='partial').map(x=>x.requirement),
  requirements_basis:referenceBasis,
  reference_jd,reference_jd_basis:referenceBasis,
  report_status:'COMPLETE',curated_suitable:true,
  availability_status:'UNKNOWN',
  reference_vacancy_verified:false,
  evidence_status:official?'VERIFIED_FULL_JD':'INSUFFICIENT_EVIDENCE',
  evidence_excerpt:official?reference_jd:undefined,
  evidence_score_status:official?undefined:'AI_REFERENCE_JD_SCORED',
  source_status:official?'OFFICIAL_JD_VERIFIED':'MODEL_SEARCH_REPORTED',
  research_detail:{
   comparisons,strengths:textList(report.strengths).join('\n'),
   risks:textList(report.gaps).join('\n'),
   career_development:'',competition:'',
   optimization_advice:textList(report.advice).join('\n'),
   score_explanation:reason,extra_sections:[],
  },
 };
 if(official){
  return {...result,jd_version_id:report.jd_version_id,jd_sha256:report.jd_sha256,
   jd_source_status:'VERIFIED_JD',score_evidence_status:'GROUNDED_JD_RESUME_QUOTES',
   jd_checked_at:str(report.jd_verified_at)||undefined};
 }
 return {...result,reference_jd_kind:'AI_GENERATED_REFERENCE'};
}
export function v5ProfileToV4(value){
 if(!value||typeof value!=='object')return undefined;
 return {education:null,education_evidence:null,experience_years:null,experience_evidence:null,
  skills:textList(value.skills).map(name=>({name,evidence:'V5 职业画像提取'})),
  target_roles:textList(value.role_directions),professional_credentials:[],
  summary:str(value.career_summary),warnings:[]};
}
export function v5PresentationFromTask(task){
 if(!task||typeof task!=='object')return {jobs:[],profile:undefined,researchReport:undefined,progressStage:'preparing',omitted:0,pending:false,failed:false};
 // Some valid V5 report snapshots predate stored career-profile support.
 // They can still open the existing Word editor using the user's ORIGINAL
 // source document. Only derive target-role labels from reported job titles;
 // never fabricate skills, employment years or qualifications.
 const profile=v5ProfileToV4(task.career_profile)||
  (Array.isArray(task.reports)&&task.reports.length?
   v5ProfileToV4({role_directions:task.reports.map(x=>x?.title).filter(Boolean)}):undefined);
 // Preserve actual committed order. Do not synthesize partial reports or JD evidence.
 const jobs=(Array.isArray(task.reports)?task.reports:[]).map(v5ReportToV4).filter(Boolean);
 const phase=task.stage||task.phase||'';
 const progressStage=phase==='PROFILE'?'parsing':phase==='SEARCH'?'searching':
  phase==='REPORT'?'writing':phase==='COMPLETE'?'scoring':'waiting';
 const validCount=value=>Number.isSafeInteger(value)&&value>=0?value:undefined;
 const researchReport={profile:profile||v5ProfileToV4({}),
  rounds:[],excluded_count:0,
  discovered:validCount(task.candidates_found)??jobs.length,
  concrete_count:jobs.length,final_target:Math.max(1,validCount(task.target)||20),
  v5_metrics:{jobs_reviewed:validCount(task.jobs_reviewed),
   search_rounds:validCount(task.search_rounds),
   public_assets_reused:validCount(task.public_assets_reused)}};
 return {jobs,profile,researchReport,progressStage,
  pending:task.status==='RUNNING',failed:!!task.last_error_code&&task.status==='RUNNING',
  omitted:(Array.isArray(task.reports)?task.reports.length:0)-jobs.length};
}
