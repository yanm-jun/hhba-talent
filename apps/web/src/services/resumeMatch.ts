// HHBA same-origin Cloudflare AI matching. No provider key in the browser.
import {getRealAuthToken,realAuthReady} from './realAuth';
import {verifiedMatchReports,readableMatchReports} from './verifiedMatchPresentation.mjs';
import {createLiveCandidateReception} from './liveCandidateReception.mjs';
import {extractDocxText} from './docxProfile.mjs';
import {extractPdfText,PDFResumeError,recognizePdfPages,PDF_PAGE_OCR_MAX_BYTES} from './pdfProfile.mjs';

export type MatchProfile = {
  education:string|null;education_evidence:string|null;
  experience_years:number|null;experience_evidence:string|null;
  skills:{name:string;evidence:string}[];target_roles:string[];
  professional_credentials?:string[];warnings:string[];summary?:string;
  facts?:{id:string;kind:'work'|'project'|'skill'|'education'|'credential';quote:string}[];
};
export type MatchResearchDetail={comparisons:{requirement:string;resume_evidence:string|null;status:'supported'|'partial'|'missing';analysis:string}[];strengths:string;risks:string;career_development:string;optimization_advice:string;competition:string;score_explanation:string;extra_sections:{title:string;content:string}[]};
export type JobJdResearch={facts:{url:string;quote:string;context:'same_job'|'related_context'}[];inference:string;unknowns:string[];diagnostics:string[];checked_at?:string};
export type MatchedJob = {
  // Completed AI reference kept independently of later official JD research.
  // Reading it never authorizes formal recommendation or official apply claims.
  reference_report?:Partial<MatchedJob>;
  jd_research?:JobJdResearch;
  research_detail?:MatchResearchDetail;
  curated_suitable?:boolean;report_status?:'COMPLETE'|'DECLINED'|'UNAVAILABLE'|'RETRY_PENDING';
  excluded_closed?:boolean;excluded_board?:boolean;
  reference_jd?:string;reference_jd_basis?:string;reference_jd_kind?:'AI_GENERATED_REFERENCE';reference_vacancy_verified?:boolean;
  id:string;company:string;title:string;title_zh?:string|null;location:string;
  official_url:string;platform:string;source:string;remote:boolean;
  reference_score:number;matched:string[];not_evidenced:string[];
  needs_verification:string[];requirements_basis:string;
  source_type?:'HHBA站内岗位'|'站外官方招聘'|'站外招聘职位';
  recruitment_source_kind?:'EMPLOYER_DOMAIN_CANDIDATE'|'EMPLOYER_ATS'|'THIRD_PARTY_BOARD'|'UNVERIFIED';
  recruitment_source_note?:string;
  application_status?:'NEEDS_OFFICIAL_CONFIRMATION';checked_at?:string;
  salary?:string|null;experience_requirement?:string|null;
  required_skills?:string[];mandatory_skills?:string[];preferred_skills?:string[];unclassified_skills?:string[];
  min_experience_years?:number|null;minimum_education?:string|null;
  professional_credential_requirements?:string[];
  professional_credential_review?:{kind:string;likely_credential:string;warning:string}|null;
  score_breakdown?:{role:number;skills:number;experience:number;education:number;location:number};
  recommendation_reason?:string;source_status?:'MODEL_SEARCH_REPORTED'|'SOURCE_SEARCH_PREVIEW'|'OFFICIAL_JD_VERIFIED';
  jd_version_id?:string;jd_sha256?:string;jd_checked_at?:string;
  evidence_status?:'VERIFIED_FULL_JD'|'PARTIAL_SOURCE'|'SEARCH_SNIPPET_ONLY'|'INSUFFICIENT_EVIDENCE'|'RESEARCH_PENDING';
  evidence_excerpt?:string;
  evidence_sources?:{url:string;kind:string}[];
  evidence_score_status?:'AI_PARTIAL_SOURCE_SCORED'|'AI_DIRECTION_REFERENCE_SCORED'|'AI_REFERENCE_JD_SCORED';
  score_evidence_status?:'GROUNDED_JD_RESUME_QUOTES';
  jd_proof_method?:'DIRECT_EMPLOYER_HTML_V1'|'PUBLIC_EMPLOYER_ATS_V1'|'V4_STRUCTURED_JOBPOSTING'|'V4_EMPLOYER_HTML_JOB';
  jd_source_status?:'VERIFIED_JD';
  jd_employer_identity_status?:'ATS_TENANT_NOT_LEGAL_ENTITY_VERIFIED'|'DIRECT_EMPLOYER_SOURCE';
  jd_score_status?:'V2_JD_EVIDENCE_SCORED'|'AI_VERIFIED_JD_SCORED'|'INSUFFICIENT_RESUME_EVIDENCE';
  jd_comparisons?:{requirement:string;resume_evidence:string|null;status:'supported'|'partial'|'missing'}[];
  match_score?:number|null;score_basis?:string;
  availability_status?:'OPEN_LISTED'|'CLOSED_LISTED'|'POSSIBLY_CLOSED'|'UNKNOWN';
  availability_note?:string;availability_checked_at?:string|null;
  score_reasoning?:string;
  evidence_quality?:{skills:string;experience:string;education:string};
  ranking_version?:'HHBA_MATCH_RANKING_V2';
};
export type MatchResearchReport={profile:MatchProfile;rounds:{round:number;queries:string[];cited_count:number;candidates:number;added:number;excluded_count:number}[];excluded_count:number;discovered:number;search_source_count?:number;search_mode?:'source_pool'|'candidate_target';candidate_target?:number;final_target?:number;concrete_count?:number;research_goal?:'EMPLOYER_COVERAGE_V1';employer_target?:number;employer_count?:number;completion_reason?:string;unresolved_source_count?:number;diagnostics?:Record<string,number>;
  v5_metrics?:{jobs_reviewed?:number;search_rounds?:number;public_assets_reused?:number};
};
export type MatchResponse = {
  status:'COMPLETE';profile:MatchProfile;matches:MatchedJob[];
  research_report?:MatchResearchReport;research_leads?:MatchedJob[];
  matched_official_jobs:number;source:string;scoring:string;privacy:string;disclaimer:string;
  native_search?:{model:string;searches:number;page_reads:number;provider_items:number;visible_jobs:number;discarded:number;elapsed_ms:number;
   candidate_links?:number;explicit_city_sources?:number;selection_rounds?:number;
   underfilled_rechecks?:number;unscored_source_previews?:number;checkpoint_restored?:boolean;
   underfilled_expansion_queries?:number;underfilled_expansion_new?:number;
   search_failures?:number;rejected_links?:number;agent_exit_reason?:string;
   mode?:string;research_error?:string;search_result_links?:number;diagnostics?:Record<string,number>;
   opened_job_pages?:number;model_candidate_rows?:number;model_source_grounded?:number;
   jd_verification?:{eligible?:number;verified?:number;scored?:number;failed?:number;reference_scored?:number;reference_selected?:number};
   native_error?:string|null;native_mode?:string|null;
   version?:string;stage?:string;queries?:number;fetch_attempted?:number;
   fetch_failures?:number;city_evidence_count?:number;extracted_jobs?:number;
   provider_error_codes?:string[];fetch_error_codes?:string[];
   model_failures?:number;score_provider_error?:string|null;planning_error?:string|null;
   extraction_page_rejections?:{invalid_detail_url?:number;empty_page?:number;
    work_city_missing?:number;company_or_role_missing?:number;
    employer_identity_missing?:number;role_title_unverified?:number;
    duties_quote_unverified?:number;requirements_quote_unverified?:number;
    no_verbatim_jd_fields?:number};
   source_batches?:number;source_backfill_attempts?:number;source_exhausted?:boolean;
   search_raw_results?:number;search_empty_queries?:number;
   search_rejection_counts?:{no_url?:number;non_employer?:number;not_detail?:number;
    duplicate?:number;empty_metadata?:number;foreign_title?:number};
   hybrid_fallback?:{queries?:number;raw_results?:number;candidate_links?:number;
    source_previews?:number;source_preview_before_fetch?:number;
    fetch_attempted?:number;fetched_job_pages?:number;fetch_failures?:number;
    explicit_work_city_sources?:number;model_recovered?:number;
    native_source_salvage_attempted?:number;native_source_salvage_fetched?:number;
    native_source_salvage_jobs?:number;
    search_failures?:number;index_companies_considered?:number;error?:string|null}};
  history_id?:string|null;
  history_status?:'SAVED'|'EMPTY'|'UNAVAILABLE';
  new_job_count?:number;
  improved_job_count?:number;
  can_continue?:boolean;
  research_generation?:number;
  research_task_id?:string;
  preview_synthetic?:boolean;
};
export type MatchOptions = {country:string;remote_only:boolean;role_hint:string;limit:number;preferred_cities?:string[];exclude_urls?:string[];research_task_id?:string;research_generation?:number;managed_task?:boolean};
// V4 is the normal matching engine on the approved HHBA hosts.
const MATCH_V4_PREVIEW=typeof window!=='undefined'&&
 (window.location.hostname.endsWith('.hhba-talent.pages.dev')&&
  window.location.hostname!=='hhba-talent.pages.dev'||
  window.location.hostname==='hhba.work'||
  window.location.hostname==='www.hhba.work');
// Normal matching never falls back to the retired CV engine, including unapproved hosts.
const EFFECTIVE_API='/api/match-v4';
export const sessionMatchRecoveryAvailable=MATCH_V4_PREVIEW;
export const MATCH_TASK_SIGNAL='hhba:v4:session-task-signal';
const LIMIT=12*1024*1024;
export const resumeMatchFileLimit=(format:string|null)=>MATCH_V4_PREVIEW&&format==='pdf'?PDF_PAGE_OCR_MAX_BYTES:LIMIT;
const errorMap:Record<string,string>={
  AI_BACKGROUND_SCHEDULE_UNAVAILABLE:'独立后台调度暂时不可用，已保留原研究任务。',
  AI_AGENT_CANCELLED:'该研究任务已经终止或当前会话已失效。',
  AI_TASK_USER_CANCELLED:'已按用户要求终止本次岗位匹配。',
  AI_AUTH_SESSION_EXPIRED:'登录状态已失效，后台已停止调用 AI；请重新登录。',
  AI_TASK_SUPERSEDED:'检测到不同研究任务版本，已拒绝旧任务继续执行。',
  AI_TASK_CLOSED:'该次岗位匹配已经正常关闭。',
  AI_TASK_NOT_ACTIVE:'当前登录会话中没有可继续的研究任务。',
  AI_CHECKPOINT_INVALID:'原研究任务状态已变化，请重新查看任务。',
  AI_CHECKPOINT_DB_UNAVAILABLE:'任务恢复存储暂时不可用，正在保留原任务。',
  MATCH_NOT_ENABLED:'智能匹配服务尚未开放，请稍后再试。',
  AI_NATIVE_DEEPSEARCH_DISABLED:'原生深度搜索试用暂时关闭，请选择常规搜索。',
  AI_NATIVE_DEEPSEARCH_TIMEOUT:'AI 原生深度搜索用时过长，本轮未完成，请尝试常规搜索。',
  AI_NATIVE_DEEPSEARCH_INCOMPLETE:'AI 原生深度搜索未完整结束，未使用不完整结果。',
  AI_NATIVE_DEEPSEARCH_FAILED:'AI 原生深度搜索执行失败，可切换常规搜索重试。',
  AI_NATIVE_DEEPSEARCH_INVALID_ANSWER:'AI 本轮未返回合格岗位结构，请改用常规搜索重试。',
  MATCH_DATABASE_NOT_READY:'智能匹配额度保护尚未配置，已停止分析以防产生费用。',
  SESSION_INVALID:'请登录 HHBA 求职账户后重试。',
  FORBIDDEN:'当前账户无权使用求职者匹配服务。',
  ORIGIN_REQUIRED:'请求来源不符合安全要求，请从 HHBA 网站进入。',
  RESUME_NOT_FOUND:'这份简历不在当前账户，请重新选择。',
  EXPLICIT_AI_SHARING_CONSENT_REQUIRED:'请先确认本次第三方 AI 分析授权。',
  INVALID_RESUME_TEXT:'简历中没有足够可复制的文字，请使用文字版 PDF 或 DOCX。',
  OFFICIAL_JOB_INDEX_UNAVAILABLE:'岗位官方审核数据暂时不可用，请稍后再试。',
  NO_VERIFIED_DOMESTIC_JOBS:'目前尚无通过最新审核的中国大陆岗位，本次没有调用 AI，也没有扣匹配次数。我们正在补充国内招聘来源。',
  AI_PROVIDER_UNAVAILABLE:'AI 接口出现异常，请稍后再试。',
  AI_PROVIDER_KEY_REJECTED:'AI 服务密钥未通过平台验证，请联系 HHBA 管理员检查配置。',
  AI_PROVIDER_BALANCE_INSUFFICIENT:'AI 平台账户余额不足，请联系 HHBA 管理员充值。',
  AI_PROVIDER_RATE_LIMITED:'AI 平台当前请求较多，请稍后再试。',
  AI_PROVIDER_REQUEST_REJECTED:'AI 服务请求配置有误，HHBA 正在检查接口兼容性。',
  AI_PROVIDER_UPSTREAM_ERROR:'AI 服务暂时异常，请稍后重试。',
  AI_PROVIDER_NETWORK_ERROR:'HHBA 暂时无法连接 AI 服务，请稍后重试。',
  AI_PROVIDER_REDIRECT_BLOCKED:'AI 接口发生异常重定向，为保护密钥，已安全终止请求。',
  AI_PROVIDER_TIMEOUT:'AI 接口等待超时，尚未取得完整结果。',
  AI_PROVIDER_SLOW:'AI 请求超时且没有发现可展示岗位。',
  AI_SEARCH_TIMEOUT:'AI 搜索 搜索服务超时。',
  AI_SEARCH_UNAVAILABLE:'AI 搜索 暂时不可用，未调用推荐模型。',
  AI_SEARCH_NO_DETAIL_JOBS:'搜索已完成，但未找到符合要求的具体岗位页面；没有编造职位。',
  AI_SEARCH_API_REJECTED:'AI 搜索接口 拒绝了请求，请检查账号权限或接口配置。',
  AI_SEARCH_RESPONSE_INVALID:'AI 搜索 返回格式异常，请检查接口兼容性。',
  AI_FETCH_TIMEOUT:'AI 网页读取服务响应超时，本次不视为岗位不存在。',
  AI_FETCH_API_REJECTED:'网页读取服务 接口拒绝请求，需检查网页读取权限或接口配置。',
  AI_FETCH_ACCESS_DENIED:'网页读取服务 的网页访问被安全策略限制，并非密钥一定失效。',
  AI_FETCH_RESPONSE_INVALID:'网页读取服务 未返回有效网页正文，服务健康检查未通过。',
  AI_MATCH_REASON_TIMEOUT:'候选岗位已检索，但推荐理由生成超时；请稍后再试。',
  AI_MATCH_NO_VALID_JOBS:'本轮 AI 候选名单没有通过岗位信息核验，这不代表你的简历不符合国内招聘要求。请尝试重新搜索或填写具体岗位方向。',
  AI_EMPLOYER_JOBS_NOT_FOUND:'本轮已尝试补充搜索，但仍未找到信息足够明确的企业招聘岗位链接；并非你的简历不适合。请稍后重试或填写更具体的岗位方向。',
  AI_PROFILE_INCOMPLETE:'AI 暂未生成有效的职业分析报告，本次已停止后续岗位搜索。',
   AI_BACKGROUND_EXECUTION_FAILED:'后台任务未能完成，已停止自动重试。已保存的研究成果不会因此删除。',
  AI_BACKGROUND_RECOVERING:'后台正在自动恢复原任务。',
  AI_BACKGROUND_WORKFLOW_ROLLOVER:'后台正在接续下一段研究流程。',
  AI_BACKGROUND_TASK_PAUSED:'后台任务已暂停。',
  AI_BACKGROUND_TICKET_INVALID:'后台任务的授权记录已失效，请重新登录或启动任务。',
  AI_CHECKPOINT_EXPIRED:'已保存的研究状态已过期，请重新启动匹配。',
  AI_EDGE_RESOURCE_EXHAUSTED:'Cloudflare 单次执行资源不足，后台已保存能够恢复的研究成果。',
  AI_EDGE_DAILY_LIMIT:'Cloudflare 当日执行额度暂时不足，后台研究已暂停。',
  AI_BACKGROUND_TRANSPORT_INTERRUPTED:'后台连接中断，自动恢复未能成功。',
  AI_BACKGROUND_RESPONSE_INCOMPLETE:'后台响应意外中断，已停止自动重试。',
  AI_BACKGROUND_RESPONSE_INVALID:'后台响应格式异常，已保存的研究成果将用于恢复。',
  AI_BACKGROUND_HTTP_503:'后台执行服务暂时不可用，已保存的研究成果将用于恢复。',
  AI_TASK_IN_PROGRESS:'原研究任务仍持有执行锁，暂时不能重复启动。',
   AI_PROVIDER_RESPONSE_INVALID:'AI 输出格式异常，未采用不完整推荐结果。',
  MATCH_PERSONAL_LIMIT:'今天的个人免费体验次数已达上限。',
  MATCH_GLOBAL_LIMIT:'平台今天的 AI 体验额度已用完。',
  BAD_RESPONSE:'匹配结果格式不完整，请稍后重试。',
  AI_WEB_SEARCH_NOT_USED:'AI 本轮未执行联网搜索，未展示未核实岗位。',
  AI_RESEARCH_COMPLETION_UNCONFIRMED:'AI 未明确完成研究，已保留已取得的结果，可继续搜索。',
  AI_RESPONSE_INVALID:'AI 返回结果格式异常，请重试。',
  AI_PROVIDER_INCOMPLETE:'AI 搜索未能完成，没有返回不完整的岗位结果。'
};
export class MatchError extends Error {
 constructor(public readonly status:number,message:string,public readonly retryable=false){super(message);this.name='MatchError'}
}
function session(){
 if(!realAuthReady)throw new MatchError(401,'请在 HHBA 正式站登录求职账户。');
 const token=getRealAuthToken();
 if(!token)throw new MatchError(401,'请先登录求职者账号，再使用 AI 匹配。');
 return token;
}
export async function matchServiceReady(signal?:AbortSignal):Promise<boolean>{
 if(!realAuthReady)return false;
 try{
  const response=await fetch(EFFECTIVE_API+'/status',{method:'GET',credentials:'same-origin',cache:'no-store',signal});
  if(!response.ok||!(response.headers.get('content-type')||'').includes('json'))return false;
  const data=await response.json() as {kind?:string;enabled?:boolean};
  return data.kind==='HHBA_NATIVE_WEB_MATCH_V1'&&data.enabled===true;
 }catch{return false}
}
/** Best-effort browser redaction before submitting text to HHBA's server. */
export function redactResumeTextLocally(text:string):string{
 return text
  .replace(/\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/gi,'[邮箱已隐藏]')
  .replace(/(?<!\d)1[3-9]\d{9}(?!\d)/g,'[手机号已隐藏]')
  .replace(/(?<![0-9A-Za-z])\d{17}[0-9Xx](?![0-9A-Za-z])/g,'[身份证号已隐藏]')
  .replace(/\bhttps?:\/\/[^\s<>]{3,200}/gi,'[个人网址已隐藏]')
  .replace(/(?:微信号|微信|QQ号|QQ)\s*[:：]\s*[A-Za-z0-9_-]{5,32}/gi,'[即时通讯账号已隐藏]')
  .trim();
}
export function resumeFileFormat(name:string){
 return /\.(pdf|docx)$/i.exec(name)?.[1].toLowerCase()??null;
}
export async function inspectResumeTextLocally(file:File,signal?:AbortSignal):Promise<{text:string;needsOcr:boolean}>{
 const format=resumeFileFormat(file.name);
 if(!format||file.size<30||file.size>resumeMatchFileLimit(format))
  throw new MatchError(413,'文件超过当前解析容量：Word 12 MB，V4 PDF 64 MB。');
 if(MATCH_V4_PREVIEW&&format==='pdf'&&file.size>LIMIT)return {text:'',needsOcr:true};
 try{
  const buffer=await file.arrayBuffer();
  if(signal?.aborted)throw new DOMException('Cancelled','AbortError');
  const pdf=format==='pdf'?await extractPdfText(buffer,{signal,unrestricted:MATCH_V4_PREVIEW}):null;
  const value=pdf?.text??await extractDocxText(buffer,{unrestricted:MATCH_V4_PREVIEW});
  if(signal?.aborted)throw new DOMException('Cancelled','AbortError');
  const text=redactResumeTextLocally(value);
  return {text,needsOcr:pdf?.hasTextlessPages===true||text.replace(/\s/g,'').length<30};
 }catch(e){
  if((e as Error)?.name==='AbortError'||e instanceof MatchError)throw e;
  if((e instanceof PDFResumeError&&['PDF_NO_TEXT','PDF_FAILED','PDF_TIMEOUT'].includes(e.code))||
   format==='docx')
   return {text:'',needsOcr:true};
  throw new MatchError(400,(e as Error)?.message||errorMap.INVALID_RESUME_TEXT);
 }
}
export async function extractResumeTextLocally(file:File,signal?:AbortSignal):Promise<string>{
 const {text}=await inspectResumeTextLocally(file,signal);
 if(text.replace(/\s/g,'').length<30)throw new MatchError(400,errorMap.INVALID_RESUME_TEXT);
 return text;
}

const ocrErrors:Record<string,string>={
 SESSION_INVALID:'请先登录求职账号，再识别简历文档。',
 OCR_CONSENT_REQUIRED:'请先明确授权 AI 服务处理这份原文件。',
  OCR_FILE_PROVIDER_UNSUPPORTED:'当前模型接口不支持此文件识别方式，请尝试文字版 PDF 或粘贴简历原文。',
 OCR_INVALID_FILE:'这份文件无法读取。请在 Word 中另存为 DOCX，或重新导出 PDF。',
 OCR_UNSUPPORTED_FORMAT:'请选择 Word（DOCX）或 PDF 简历。',
 OCR_FILE_TOO_LARGE:'单次文件识别超过传输容量；PDF 可按页识别，Word 可另存为较小的 DOCX。',
 OCR_TOO_MANY_PAGES:'文档识别暂未完成，请尝试按页识别。',
 OCR_NO_TEXT:'暂时无法从文档中识别文字。请重新导出简历，或粘贴简历文字。',
 OCR_BUSY:'文档识别服务繁忙，请稍后重试。',
 OCR_TIMEOUT:'文档识别超时，请重试。'
};
export async function recognizeResumeDocument(file:File,signal?:AbortSignal):Promise<{text:string;partial:boolean}>{
 const token=session();
 const format=resumeFileFormat(file.name);
 if(!format||file.size<30||file.size>resumeMatchFileLimit(format))throw new MatchError(400,ocrErrors.OCR_INVALID_FILE);
 const submit=async(body:Blob,kind:string)=>{
 const response=await fetch(EFFECTIVE_API+'/ocr',{
  method:'POST',credentials:'same-origin',cache:'no-store',signal,
  headers:{'Content-Type':'application/octet-stream',Authorization:'Bearer '+token,
   'X-HHBA-Resume-Format':kind,'X-HHBA-OCR-Consent':'openai-relay-resume-ocr-v4'},
  body
 }).catch(error=>{
  if(error?.name==='AbortError')throw error;
  throw new MatchError(503,'暂时连不上文档识别服务，请重试。');
 });
 const data=await response.json().catch(()=>null) as {ok?:boolean;error?:string;text?:string;partial?:boolean}|null;
 if(!response.ok||data?.ok!==true||typeof data.text!=='string')
  throw new MatchError(response.status,ocrErrors[data?.error||'']||'文档识别暂未完成，可以重试或粘贴简历文字。');
 return {text:redactResumeTextLocally(data.text),partial:data.partial===true};
 };
 if(MATCH_V4_PREVIEW&&format==='pdf'&&file.size>LIMIT)return recognizePdfPages(await file.arrayBuffer(),{signal,recognize:blob=>submit(blob,'page-jpeg')});
 const whole=await submit(file,format);
 if(MATCH_V4_PREVIEW&&format==='pdf'&&whole.partial){
  try{return await recognizePdfPages(await file.arrayBuffer(),{signal,recognize:blob=>submit(blob,'page-jpeg')});}catch(error){if(signal?.aborted)throw signal.reason;return whole;}
 }
 return whole;
}
export type NativeMatchProgress='preparing'|'parsing'|'connected'|'planning'|'searching'|'reading'|'researching'|'writing'|'scoring'|'waiting';
export type NativeMatchActivity={
 stage:NativeMatchProgress;message:string;searches?:number;raw_results?:number;
 candidate_links?:number;rejected_links?:number;pages_read?:number;decisions?:number;
 search_failures?:number;elapsed_ms?:number
};
export type SessionMatchTask={id:string;text:string;role:string;excludeUrls:string[];preferred_cities?:string[];resume_id:string|null;generation:number;started_at:number};
export function managedMatchOptions(task:SessionMatchTask):MatchOptions{
 return {country:'CN',remote_only:false,role_hint:task.role,limit:10,exclude_urls:task.excludeUrls,preferred_cities:task.preferred_cities||[],
  research_task_id:task.id,research_generation:task.generation,managed_task:true};
}
function announceMatchTask(){try{localStorage.setItem(MATCH_TASK_SIGNAL,crypto.randomUUID());}catch{}}
async function sessionTaskRequest(body?:Record<string,unknown>,signal?:AbortSignal):Promise<SessionMatchTask|null>{
 if(!MATCH_V4_PREVIEW)return null;
 const token=session();
 for(;;){
  if(signal?.aborted)throw signal.reason;
  let response:Response;
  try{
   response=await fetch('/api/match-v4/active-task',{method:body?'POST':'GET',credentials:'same-origin',cache:'no-store',
    signal,headers:{Authorization:'Bearer '+token,...(body?{'Content-Type':'application/json'}:{})},...(body?{body:JSON.stringify(body)}:{})});
  }catch(e){if(signal?.aborted)throw e;throw new MatchError(503,'暂时无法连接原任务，请恢复网络后重试。',true);}
  const data=await response.json().catch(()=>null) as {ok?:boolean;task?:SessionMatchTask|null;error?:string}|null;
  if(response.ok&&data?.ok)return data.task??null;
  if(response.status===409&&data?.error==='AI_TASK_IN_PROGRESS'){
   await new Promise<void>((resolve,reject)=>{const stop=()=>{clearTimeout(timer);reject(signal?.reason)};const timer=setTimeout(()=>{signal?.removeEventListener('abort',stop);resolve()},1000);signal?.addEventListener('abort',stop,{once:true});});
   continue;
  }
  throw new MatchError(response.status,errorMap[data?.error||'']||'暂时无法读取或更新原任务。',response.status>=500||response.status===429);
 }
}
export const readSessionMatchTask=(signal?:AbortSignal)=>sessionTaskRequest(undefined,signal);
export async function beginSessionMatchTask(text:string,opts:MatchOptions,resumeId:string|undefined,signal:AbortSignal,id:string=crypto.randomUUID()){
 if(!MATCH_V4_PREVIEW)return null;
 const task=await sessionTaskRequest({action:'start',task_id:id,text:redactResumeTextLocally(text),
  options:{country:'CN',role_hint:opts.role_hint,preferred_cities:opts.preferred_cities||[]},resume_id:resumeId||null,consent:true,recovery_consent:true},signal);
 if(!task)throw new MatchError(503,'无法建立可恢复的研究任务。');
 announceMatchTask();return {task,attached:task.id!==id};
}
export async function advanceSessionMatchTask(task:SessionMatchTask,signal:AbortSignal){
 const next=await sessionTaskRequest({action:'continue',task_id:task.id,generation:task.generation},signal);
 if(!next)throw new MatchError(409,'当前研究任务已结束。');
 announceMatchTask();return next;
}
export async function closeSessionMatchTask(task:Pick<SessionMatchTask,'id'|'generation'>,terminate=false,signal?:AbortSignal){
 await sessionTaskRequest({action:terminate?'cancel':'close',task_id:task.id,generation:task.generation},signal);
 announceMatchTask();
}
type MatchContinuation={status:'CONTINUE';continuation:{state:unknown;token:string}};
type MatchStreamResponse=MatchResponse|MatchContinuation;
type DeliveryStamp={version:number;phase_started_at:number;prepared_at:number;candidates:number;reports:number};
export type MatchExecution={state:'processing'|'awaiting_ai'|'recovering';worker_seen_at:number;last_result_at:number;phase_started_at:number;independent_worker_seen_at?:number};
export function matchExecutionFromServer(value:unknown):MatchExecution|null{
 if(!value||typeof value!=='object')return null;
 const x=value as Partial<MatchExecution>;
 if(!['processing','awaiting_ai','recovering'].includes(x.state||'')||
    ![x.worker_seen_at,x.last_result_at,x.phase_started_at].every(n=>Number.isSafeInteger(n)&&Number(n)>=0))return null;
 return x as MatchExecution;
}
type CompletedJobCursor={ms:number;lane:''|'verification'|'reporting';key:string};
type PendingManagedMatch={status:'PENDING'|'FAILED'|'CHECK_DRIVER';progress?:{stage?:NativeMatchProgress;activity?:NativeMatchActivity;execution?:MatchExecution;report?:MatchResearchReport;jobs?:MatchedJob[];job_events?:{seq:number;kind:'candidate'|'jd'|'score'|'report';url:string;at:number}[];delivery_stamp?:DeliveryStamp}|null;completed_jobs?:{cursor:CompletedJobCursor;jobs:MatchedJob[];materials?:MatchedJob[];more:boolean;blocked?:boolean};job_runtime?:{outstanding:number;active:number;refreshed_at:number;recovery_lane?:'verification'|'reporting'|null};failure?:{error:string;retryable?:boolean}|null};
// Only an opaque ID and expiry are persisted locally; no raw CV, access
// token, signed continuation or model output is written to localStorage.
async function matchTaskReference(text:string,opts:MatchOptions,resumeId?:string){
 const fingerprint=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify([text,opts.role_hint,opts.exclude_urls||[],resumeId||null])));
 const key='hhba:v4:pending:'+Array.from(new Uint8Array(fingerprint),v=>v.toString(16).padStart(2,'0')).join('');
 let taskId:string=crypto.randomUUID();
 try{
  const saved=JSON.parse(localStorage.getItem(key)||'null');
  if(saved?.until>Date.now()&&/^[a-f0-9-]{36}$/.test(saved.id))taskId=saved.id;
  localStorage.setItem(key,JSON.stringify({id:taskId,until:Date.now()+23*3600000}));
 }catch{}
 return {id:taskId,touch(){try{localStorage.setItem(key,JSON.stringify({id:taskId,until:Date.now()+23*3600000}))}catch{}},clear(){try{const saved=JSON.parse(localStorage.getItem(key)||'null');if(saved?.id===taskId)localStorage.removeItem(key)}catch{}}};
}

async function consumeNativeMatchStream(
 response:Response,onProgress?:(stage:NativeMatchProgress)=>void,
 onPartial?:(jobs:MatchedJob[])=>void,
 onActivity?:(activity:NativeMatchActivity)=>void,onReceive?:()=>void,
 onResearch?:(report:MatchResearchReport)=>void,onResearchJobs?:(jobs:MatchedJob[])=>void,onDiscoveryCandidate?:(event:unknown)=>void,
 onExecution?:(execution:MatchExecution|null)=>void
):Promise<MatchStreamResponse>{
 if(!response.body)throw new MatchError(502,'智能匹配连接没有返回可读取的结果。',true);
 const decoder=new TextDecoder(),reader=response.body.getReader();
 let buffer='',complete:MatchStreamResponse|null=null;
 let eventPieces:{type:string;total:number;parts:string[]}|null=null;
 let partialJobs:MatchedJob[]=[],finalJobs:MatchedJob[]=[],researchJobs:MatchedJob[]=[];
 let researchReport:MatchResearchReport|undefined;
 function parseEvent(chunk:string){
  const event=chunk.split('\n').find(line=>line.startsWith('event:'))?.slice(6).trim();
  const data=chunk.split('\n').filter(line=>line.startsWith('data:'))
   .map(line=>line.slice(5).trimStart()).join('\n');
  if(!event||!data)return;
  let value:any;try{value=JSON.parse(data)}catch{return}
  if(event==='hhba_event_piece'){
   if(typeof value?.type!=='string'||value.type==='hhba_event_piece'||!Number.isSafeInteger(value.total)||value.total<1||!Number.isSafeInteger(value.index)||typeof value.text!=='string')throw new MatchError(502,'研究结果分段格式异常。',true);
   if(value.index===0)eventPieces={type:value.type,total:value.total,parts:[]};
   if(!eventPieces||eventPieces.type!==value.type||eventPieces.total!==value.total||value.index!==eventPieces.parts.length||value.index>=value.total)throw new MatchError(502,'研究结果分段顺序异常，可重试。',true);
   eventPieces.parts.push(value.text);onReceive?.();
   if(eventPieces.parts.length===eventPieces.total){const assembled=eventPieces;eventPieces=null;parseEvent('event: '+assembled.type+'\ndata: '+assembled.parts.join(''));}
   return;
  }
  onReceive?.();
  if(event==='heartbeat'){
   onExecution?.(matchExecutionFromServer(value?.execution));
  }else if(event==='progress'){
   const stage=value?.stage;
   if(['preparing','parsing','connected','planning','searching','reading','researching','writing','scoring','waiting'].includes(stage))
    onProgress?.(stage as NativeMatchProgress);
  }else if(event==='activity'){
   const stage=value?.stage;
   if(typeof value?.message==='string'&&value.message.length<=340&&
      ['preparing','parsing','connected','planning','searching','reading','researching','writing','scoring'].includes(stage)){
    const number=(v:unknown)=>typeof v==='number'&&Number.isFinite(v)&&v>=0?
     Math.floor(v):undefined;
    onActivity?.({stage:stage as NativeMatchProgress,message:value.message,
     searches:number(value.searches),raw_results:number(value.raw_results),
     candidate_links:number(value.candidate_links),rejected_links:number(value.rejected_links),
     pages_read:number(value.pages_read),decisions:number(value.decisions),
     search_failures:number(value.search_failures),elapsed_ms:number(value.elapsed_ms)});
   }
  }else if(event==='research_report'){
   if(value?.profile&&Array.isArray(value.rounds)){researchReport=value as MatchResearchReport;onResearch?.(researchReport);}
  }else if(event==='discovery_candidate'){
    onDiscoveryCandidate?.(value);
   }else if(event==='research_begin'){
   researchJobs=[];
  }else if(event==='research_job'){
   if(value?.job)researchJobs.push(value.job as MatchedJob);
  }else if(event==='research_end'){
   onResearchJobs?.([...researchJobs]);
  }else if(event==='partial_begin'){
    partialJobs=[];
   }else if(event==='partial_job'){
    if(value?.job)partialJobs.push(value.job as MatchedJob);
   }else if(event==='partial_end'){
    onPartial?.([...partialJobs]);
   }else if(event==='final_begin'){
    finalJobs=[];
   }else if(event==='final_job'){
    if(value?.job)finalJobs.push(value.job as MatchedJob);
   }else if(event==='partial'){
   if(Array.isArray(value?.matches))
    onPartial?.(value.matches as MatchedJob[]);
  }else if(event==='failure'){
   const code=String(value?.error||'AI_PROVIDER_UNAVAILABLE');
   const stage=String(value?.phase||'preparing');
   const elapsed=Number(value?.elapsed_ms||0);
   const names:Record<string,string>={
    preparing:'准备匹配',parsing:'识别简历',connected:'准备搜索',planning:'分析求职方向',searching:'搜索企业岗位',reading:'核验岗位 JD',researching:'核对招聘资料',writing:'整理岗位',scoring:'对照简历和岗位 JD'
   };
   const elapsedNote=Number.isFinite(elapsed)&&elapsed>=1000?
    '（'+Math.round(elapsed/1000)+'秒，阶段：'+(names[stage]||'模型处理')+'）':'';
   throw new MatchError(502,(errorMap[code]||'智能匹配服务暂时不可用。')+elapsedNote,value?.retryable===true);
  }else if(event==='complete'){
   if(value?.matches_streamed===true){
     if(finalJobs.length!==value.match_count)throw new MatchError(502,'岗位结果传输不完整，可重试。',true);
     if(value.research_leads_streamed===true&&researchJobs.length!==value.research_lead_count)throw new MatchError(502,'研究报告传输不完整，可重试。',true);
     complete={...value,matches:finalJobs,...(value.research_leads_streamed?{research_leads:researchJobs}:{}),research_report:value.research_report||researchReport} as MatchResponse;
    }else complete=value as MatchStreamResponse;
  }
 }
 try{
  while(true){
   const {value,done}=await reader.read();
   if(done)break;
   buffer+=decoder.decode(value,{stream:true}).replace(/\r/g,'');
   let stop;
   while((stop=buffer.indexOf('\n\n'))>=0){
    const event=buffer.slice(0,stop);buffer=buffer.slice(stop+2);
    parseEvent(event);
    if(complete)return complete;
   }
   // Bound a malformed single event, not the number of streamed jobs.
   if(buffer.length>8000000)throw new MatchError(502,'单条结果传输异常，已停止处理。');
  }
  if(buffer.trim())parseEvent(buffer);
 }catch(e){
  if(e instanceof MatchError||(e as Error)?.name==='AbortError')throw e;
  throw new MatchError(503,'智能匹配连接中断，未收到完整推荐。',true);
 }finally{
  void reader.cancel().catch(()=>{});
  reader.releaseLock();
 }
 if(!complete)throw new MatchError(502,'智能匹配未返回完整结果，请稍后重试。',true);
 return complete;
}

export async function submitExtractedResumeText(
 text:string,opts:MatchOptions,consent:boolean,signal?:AbortSignal,resumeId?:string,
 onProgress?:(stage:NativeMatchProgress)=>void,
 onPartial?:(jobs:MatchedJob[])=>void,
 onActivity?:(activity:NativeMatchActivity)=>void,
 onResearch?:(report:MatchResearchReport)=>void,onResearchJobs?:(jobs:MatchedJob[])=>void,
 onExecution?:(execution:MatchExecution|null)=>void
):Promise<MatchResponse>{
 if(!consent)throw new MatchError(400,errorMap.EXPLICIT_AI_SHARING_CONSENT_REQUIRED);
 const token=session();
 const cleaned=redactResumeTextLocally(text);
 if(cleaned.replace(/\s/g,'').length<30)throw new MatchError(400,errorMap.INVALID_RESUME_TEXT);
 // V4 uses explicit cancellation and durable recovery, not the retired V2 client deadline.
 const requestSignal=signal??new AbortController().signal;
 let continuation:MatchContinuation['continuation']|undefined;
 let task:Awaited<ReturnType<typeof matchTaskReference>>|undefined;
 if(MATCH_V4_PREVIEW){try{task=opts.research_task_id?{id:opts.research_task_id,touch(){},clear(){}}:await matchTaskReference(cleaned,opts,resumeId)}catch{}}
 const liveCandidates=createLiveCandidateReception(onResearchJobs);
 let lastDeliveryStamp='';
 let completedCursor:CompletedJobCursor|null=null;
 let lastMaterialProbeAt=0;
 let lastJobRuntimeProbeAt=0,lastIndependentSeenAt=0;
 let recoveryInFlight=false,lastRecoveryAt=0;
 // First registration/recovery stays on /resume. Routine reads use the
 // authenticated CV-free endpoint with periodic original-driver checks.
 let progressOnly=false,checkDriverAt=0;
 let reconnectDelay=1000;
 const reconnect=async()=>{
  if(requestSignal.aborted)throw requestSignal.reason;
  onActivity?.({stage:'waiting',message:'连接暂时异常，正在恢复原任务进度。'});
  onExecution?.(null); // Client reconnect is not evidence of server liveness.
  await new Promise<void>((resolve,reject)=>{const stop=()=>{clearTimeout(timer);reject(requestSignal.reason)};const timer=setTimeout(()=>{requestSignal.removeEventListener('abort',stop);resolve()},reconnectDelay);requestSignal.addEventListener('abort',stop,{once:true});});
  reconnectDelay=Math.min(reconnectDelay*2,30000);
 };
 try{
  for(;;){
  if(requestSignal.aborted)throw requestSignal.reason;
  try{
  const readOnly:boolean=!!(opts.managed_task&&task&&progressOnly&&Date.now()<checkDriverAt);
  const route=readOnly?'/progress':'/resume';
  // Throttle the optional *read-only* material probe separately from normal
  // completion deltas. This does not initiate model calls or alter research.
  const hasFirstMaterial=liveCandidates.jobs().some(job=>job?.reference_jd_kind==='AI_GENERATED_REFERENCE'&&
   typeof job.reference_jd==='string'&&job.reference_jd.trim().length>0);
  const materialProbe=!!opts.managed_task&&!hasFirstMaterial&&Date.now()-lastMaterialProbeAt>=15000;
  if(materialProbe)lastMaterialProbeAt=Date.now();
  // One index-backed D1 read at most once per 15 seconds, rather than
  // falsely interpreting a sleeping master Workflow as a stalled worker.
  const jobRuntimeProbe=!!opts.managed_task&&Date.now()-lastJobRuntimeProbeAt>=15000;
  if(jobRuntimeProbe)lastJobRuntimeProbeAt=Date.now();
  const requestBody=readOnly?
   {task_id:task?.id,generation:opts.research_generation??0,job_delta:true,
    job_cursor:completedCursor,progress_stamp:lastDeliveryStamp,material_probe:materialProbe,job_runtime_probe:jobRuntimeProbe}:
   {resume_id:resumeId||null,text:cleaned,consent:true,...(task?{task_id:task.id,research_generation:opts.research_generation??0}:{}),
    ...(opts.managed_task?{task_managed:true,job_delta:true,job_cursor:completedCursor,progress_stamp:lastDeliveryStamp,material_probe:materialProbe,job_runtime_probe:jobRuntimeProbe}:{}),
    options:{country:'CN',remote_only:false,role_hint:opts.role_hint,exclude_urls:opts.exclude_urls,preferred_cities:opts.preferred_cities||[]},
    ...(continuation?{continuation}:{})};
  const response:Response=await fetch(EFFECTIVE_API+route,{
   method:'POST',credentials:'same-origin',cache:'no-store',signal:requestSignal,
   headers:{'Content-Type':'application/json','Authorization':'Bearer '+token,'Accept':readOnly?'application/json':'text/event-stream'},
   body:JSON.stringify(requestBody)
  }).catch(e=>{if(requestSignal.aborted)throw requestSignal.reason;
   if((e as Error)?.name==='AbortError')throw e;
   throw new MatchError(503,'暂时无法连接 HHBA 智能匹配服务。',true);});
  if(readOnly&&!response.ok){
   // Read-only endpoint unavailable: reuse the established driver rather
   // than fail or launch a fresh search.
   progressOnly=false;checkDriverAt=0;continue;
  }
  const isStream:boolean=(response.headers.get('content-type')||'').includes('text/event-stream');
  if(isStream&&!response.ok)throw new MatchError(response.status,'智能匹配流式连接失败。',response.status===429||response.status>=500);
  const data:(Partial<MatchResponse>|MatchContinuation|PendingManagedMatch)&{error?:string}=isStream?await consumeNativeMatchStream(response,onProgress,onPartial,onActivity,undefined,onResearch,jobs=>{liveCandidates.snapshot(jobs);},event=>{liveCandidates.receive(event);},onExecution):
   await response.json().catch(()=>({})) as (Partial<MatchResponse>|MatchContinuation|PendingManagedMatch)&{error?:string};
  if(readOnly&&data.status==='CHECK_DRIVER'){
   progressOnly=false;checkDriverAt=0;continue;
  }
  if(!response.ok){
   const code=(data as {error?:string}).error||'';
   if(code==='AI_TASK_IN_PROGRESS')throw new MatchError(409,'上次任务正在处理当前阶段，正在等待原任务恢复。',true);
   if(code==='AI_CHECKPOINT_EXPIRED'){task?.clear();throw new MatchError(409,'已保存的研究状态已过期，请重新启动匹配。');}
   throw new MatchError(response.status,errorMap[code]||'智能匹配服务暂时不可用。',['AI_CHECKPOINT_DB_UNAVAILABLE','AI_CHECKPOINT_LEASE_LOST','AI_CHECKPOINT_STORAGE_UNAVAILABLE','AI_BACKGROUND_SCHEDULE_UNAVAILABLE','AI_EDGE_RESOURCE_EXHAUSTED','AI_EDGE_DAILY_LIMIT'].includes(code)||(!code&&(response.status===429||response.status>=500)));
  }
  if(data.status==='PENDING'||data.status==='FAILED'){
   if(data.job_runtime&&Number.isSafeInteger(data.job_runtime.active)&&
    Number.isSafeInteger(data.job_runtime.refreshed_at)){
    lastIndependentSeenAt=data.job_runtime.active>0&&data.job_runtime.refreshed_at<=Date.now()
     ?data.job_runtime.refreshed_at:0;
   }
   // A separate same-origin request can resume one genuinely abandoned job.
   // The server rechecks eligibility and uses the original atomic lease.
   if(data.status==='PENDING'&&opts.managed_task&&task&&
    (data.job_runtime?.recovery_lane==='reporting'||data.job_runtime?.recovery_lane==='verification')&&
    !recoveryInFlight&&Date.now()-lastRecoveryAt>=60000&&!requestSignal.aborted){
    recoveryInFlight=true;lastRecoveryAt=Date.now();
    const recover=async()=>{
     try{
      const r=await fetch(EFFECTIVE_API+'/recover-job',{method:'POST',credentials:'same-origin',cache:'no-store',signal:requestSignal,
       headers:{'Content-Type':'application/json','Authorization':'Bearer '+token,'Accept':'text/event-stream'},
       body:JSON.stringify({task_id:task!.id,generation:opts.research_generation??0})});
      // Drain control-only heartbeats without publishing invented progress.
      const reader=r.body?.getReader();if(reader){try{while(!(await reader.read()).done){/* control frames */}}finally{reader.releaseLock()}}
     }catch{/* ordinary polling remains the source of delivery and recovery */}
     finally{recoveryInFlight=false;}
    };
    void recover();
   }
   const masterExecution=matchExecutionFromServer(data.progress?.execution);
   onExecution?.(masterExecution?{...masterExecution,
    independent_worker_seen_at:lastIndependentSeenAt}:null);
   if(!opts.managed_task)throw new MatchError(502,'任务恢复状态异常。');
   if(data.progress?.stage)onProgress?.(data.progress.stage);
   if(data.progress?.activity)onActivity?.(data.progress.activity);
   if(data.progress?.report)onResearch?.(data.progress.report);
   let addedCandidates=0;
    if(Array.isArray(data.progress?.jobs)){
    const receivedAt=Date.now(),applyStarted=performance.now();
    addedCandidates=liveCandidates.snapshot(data.progress.jobs);
    // Managed polling and direct SSE must deliver the same validated reports.
    const reports=readableMatchReports(liveCandidates.jobs());
    onPartial?.(reports);
    const stamp=data.progress.delivery_stamp;
    if(stamp&&[stamp.version,stamp.phase_started_at,stamp.prepared_at,stamp.candidates,stamp.reports].every(Number.isSafeInteger)){
     const key=stamp.phase_started_at+':'+stamp.version;
     if(key!==lastDeliveryStamp){lastDeliveryStamp=key;
      // Separate server and device clocks: no claim that subtracting them
      // measures network latency. This records callback delivery, not paint.
      console.info('HHBA_V4_DELIVERY_CLIENT_APPLIED',{version:stamp.version,phase_started_at:stamp.phase_started_at,prepared_at:stamp.prepared_at,received_at:receivedAt,callback_ms:Math.round(performance.now()-applyStarted),candidates:data.progress.jobs.length,reports:reports.length,added_candidates:addedCandidates});
     }
    }
   }
   const completed:PendingManagedMatch['completed_jobs']=data.completed_jobs;
   let deliveredJobs=0;
   if(opts.managed_task&&Array.isArray(completed?.materials)&&completed.materials.length){
    // Reviewed material becomes readable without being counted as a FULL
    // report or entering employer-verified recommendations.
    addedCandidates+=liveCandidates.snapshot(completed.materials);
   }
   if(opts.managed_task&&Array.isArray(completed?.jobs)&&completed?.cursor){
    const c:CompletedJobCursor=completed.cursor;
    if(Number.isSafeInteger(c.ms)&&c.ms>=0&&['','verification','reporting'].includes(c.lane)&&
      typeof c.key==='string'&&(c.key===''||/^[a-f0-9]{64}$/.test(c.key))){
     if(completed.jobs.length){
      deliveredJobs=completed.jobs.length;
      addedCandidates+=liveCandidates.snapshot(completed.jobs);
      onPartial?.(readableMatchReports(liveCandidates.jobs()));
      console.info('HHBA_V4_INDEPENDENT_DELTAS_APPLIED',{jobs:deliveredJobs,added_candidates:addedCandidates});
     }
     completedCursor={ms:c.ms,lane:c.lane,key:c.key};
    }
   }
   if(data.status==='FAILED')throw new MatchError(502,errorMap[data.failure?.error||'']||errorMap.AI_BACKGROUND_EXECUTION_FAILED,false);
   if(opts.managed_task&&task&&data.progress){
    progressOnly=true;
    if(!readOnly)checkDriverAt=Date.now()+30000;
   }else progressOnly=false;
   if(data.failure?.retryable)onActivity?.({stage:'waiting',message:(data.failure.error==='AI_EDGE_DAILY_LIMIT'?'Cloudflare 当日额度暂时不足，将在额度允许后继续。':data.failure.error==='AI_PROVIDER_RATE_LIMITED'?'AI 接口暂时限流，等待恢复。':data.failure.error==='AI_TASK_IN_PROGRESS'?'原任务仍在执行或释放任务锁。':data.failure.error==='AI_BACKGROUND_WORKFLOW_ROLLOVER'?'正在接续下一段后台工作。':'后台暂时等待或正在恢复。')+' 已保存的研究成果会保留，无需重新开始。'});
   else if(!data.progress)onActivity?.({stage:'preparing',message:'后台任务已登记，正在等待实际执行状态。'});
   await new Promise<void>((resolve,reject)=>{const stop=()=>{clearTimeout(timer);reject(requestSignal.reason)};const timer=setTimeout(()=>{requestSignal.removeEventListener('abort',stop);resolve()},data.failure?.retryable?15000:completed?.blocked?10000:completed?.more?1000:addedCandidates>0||deliveredJobs>0?2000:3000);requestSignal.addEventListener('abort',stop,{once:true});});
   continue;
  }
  if(data.status==='CONTINUE'){
   if(!data.continuation||typeof data.continuation.token!=='string'||!data.continuation.state)throw new MatchError(502,'AI 续接状态异常。');
   continuation=data.continuation;task?.touch();reconnectDelay=1000;
   continue;
  }
  if(data.status!=='COMPLETE'||!data.profile||!Array.isArray(data.matches))
   throw new MatchError(502,errorMap.BAD_RESPONSE);
  task?.clear();
  if(task&&data.can_continue&&typeof data.research_generation==='number')data.research_task_id=task.id;
  if(data.research_report)onResearch?.(data.research_report);
  if(data.research_leads)liveCandidates.snapshot(data.research_leads,{final:true});
  return data as MatchResponse;
  }catch(error){if(!MATCH_V4_PREVIEW||!task||!(error instanceof MatchError)||!error.retryable||requestSignal.aborted)throw error;progressOnly=false;checkDriverAt=0;await reconnect();}
  }
 }catch(error){
  if(requestSignal.aborted)throw requestSignal.reason;
  throw error;
 }
}

export async function submitResumeForMatching(
 file:File,opts:MatchOptions,consent:boolean,signal?:AbortSignal,resumeId?:string,
 onProgress?:(stage:NativeMatchProgress)=>void,
 onPartial?:(jobs:MatchedJob[])=>void,
 onExtracted?:(text:string)=>void,
 onActivity?:(activity:NativeMatchActivity)=>void
):Promise<MatchResponse>{
 if(!consent)throw new MatchError(400,errorMap.EXPLICIT_AI_SHARING_CONSENT_REQUIRED);
 const extracted=await extractResumeTextLocally(file,signal);
 if(signal?.aborted)throw new DOMException('Cancelled','AbortError');
 onExtracted?.(extracted); // same locally-redacted text, not a second model request
 return submitExtractedResumeText(extracted,opts,consent,signal,resumeId,onProgress,onPartial,onActivity);
}

/** Preview-only free balance/key check, authenticated candidate, no resume content. */
/** Safe outbound detail URL for a fetched and independently reviewed mainland
 * enterprise posting. The frontend never trusts arbitrary URLs from AI.
 */
export function safeExternalJobApplicationUrl(job:MatchedJob):string|null{
 if(job?.source_type!=='站外官方招聘'||job.application_status!=='NEEDS_OFFICIAL_CONFIRMATION')return null;
 try{
  const u=new URL(job.official_url);
  if(u.protocol!=='https:'||u.username||u.password||u.port||u.hash)return null;
  const specs:Record<string,{company:string;path:string;param:string;pattern:RegExp}>={
   'careers.tencent.com':{company:'腾讯',path:'/jobdesc.html',param:'postId',pattern:/^\d{12,22}$/},
   'career.huawei.com':{company:'华为',path:'/cn/job-details',param:'advertisementId',pattern:/^\d{1,12}$/},
   'zhaopin.meituan.com':{company:'美团',path:'/web/position/detail',param:'jobUnionId',pattern:/^\d{8,14}$/},
   'zhaopin.jd.com':{company:'京东',path:'/web/job-info-detail',param:'requementId',pattern:/^\d{3,12}$/}
  };
  if(u.hostname==='jobs.bytedance.com'){
   const id=u.pathname.match(/^\/experienced\/position\/([0-9]{13,22})\/detail$/)?.[1];
   return u.searchParams.size===0&&id&&job.company==='字节跳动'&&
    job.source==='jobs.bytedance.com'&&job.id==='external-jobs-bytedance-com-'+id?
    'https://jobs.bytedance.com/experienced/position/'+id+'/detail':null;
  }
  if(u.hostname==='talent.baidu.com'){
   const id=u.pathname.match(/^\/jobs\/detail\/SOCIAL\/([0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12})$/i)?.[1]?.toLowerCase();
   return id&&u.searchParams.size===0&&job.company==='百度'&&
    job.source==='talent.baidu.com'&&job.id==='external-talent-baidu-com-'+id?
    'https://talent.baidu.com/jobs/detail/SOCIAL/'+id:null;
  }
  if(u.searchParams.size!==1)return null;
  const expected=specs[u.hostname];
  if(!expected||u.pathname!==expected.path||job.company!==expected.company||
   job.source!==u.hostname||!u.searchParams.has(expected.param))return null;
  const native=u.searchParams.get(expected.param)||'';
  if(!expected.pattern.test(native)||job.id!=='external-'+u.hostname.replace(/[^a-zA-Z0-9_-]/g,'-')+'-'+native)
   return null;
  return 'https://'+u.hostname+expected.path+'?'+expected.param+'='+native;
 }catch{return null;}
}
