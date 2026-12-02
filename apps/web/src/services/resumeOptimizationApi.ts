import {getRealAuthToken,realAuthReady} from './realAuth';
import type {JdAwareJob} from './jobJdArchive';
import type {ResumeBlock,ResumeSuggestion} from './targetedResumeOptimization';
import {continueDocumentOptimization,type OptimizationCheckpoint} from './resumeOptimizationContinuation.mjs';

export type ResumeOptimizationStatus={
 kind:'HHBA_RESUME_OPTIMIZATION_V1';enabled:boolean;configured:boolean;
 per_account_daily_limit:number|null;global_daily_limit:number|null;
 per_account_daily_attempt_limit?:number|null;global_daily_attempt_limit?:number|null;
 full_document_enabled?:boolean;
};
const OPTIMIZATION_ERRORS:Record<string,string>={
  SESSION_INVALID:'当前登录已失效，请重新登录。',
  FORBIDDEN:'当前账户无权使用求职者简历优化。',
  PAYMENT_RESUME_EDITS_EXHAUSTED:'本次求职权益中的3次AI简历优化已用完，购买新的服务后可以继续。',
  PAYMENT_RESUME_EDIT_ALREADY_COMPLETED:'本次AI优化已完成，建议查看已生成的结果；重新优化会使用另一项权益。',
  PAYMENT_RESUME_EDIT_IN_PROGRESS:'同一次AI优化仍在处理或恢复中，请继续使用原任务。',
  PAYMENT_RESUME_EDIT_LEASE_LOST:'此操作已由新的恢复请求接管，请查看最新进度。',
  PAYMENT_RESUME_OPERATION_INVALID:'简历优化任务编号已失效，请重新发起本次修改。',

  RESUME_OPTIMIZATION_NOT_ENABLED:'简历 AI 润色服务尚未启用。',
  RESUME_OPTIMIZATION_DB_NOT_READY:'平台简历优化额度服务尚未准备好。',
  RESUME_OPTIMIZATION_LIMIT:'今天成功生成简历建议的次数已达上限。',
  RESUME_OPTIMIZATION_ATTEMPT_LIMIT:'今天的 AI 润色尝试次数已达安全上限，请明天再试。',
  RESUME_OPTIMIZATION_TASK_DB_NOT_READY:'整份简历优化任务暂未就绪，请稍后重试。',
  RESUME_OPTIMIZATION_IN_PROGRESS:'这份简历已在处理同一岗位，可以回到已开始优化的窗口。',
  RESUME_OPTIMIZATION_QUEUED:'当前正在排队处理简历优化，请稍后重试。',
  AI_PROVIDER_NOT_CONFIGURED:'后台尚未配置简历润色 AI 模型。',
  OPTIMIZATION_PAYLOAD_TOO_LARGE:'本次材料超过传输容量，未截断简历或岗位报告，也未执行修改。',
  INVALID_OPTIMIZATION_INPUT:'简历证据不完整，请先完成简历解析。',
  JD_VERIFIED_VERSION_REQUIRED:'当前岗位尚未取得核验过的完整 JD，不能进行严格定向优化。',
  JD_VERSION_NOT_AVAILABLE:'岗位 JD 档案读取失败，请重新获取该岗位的官方 JD。',
  JD_VERSION_STALE:'岗位 JD 需要重新核验，未按过期资料改写简历。',
  JD_JOB_IDENTITY_MISMATCH:'岗位和 JD 版本不一致，已阻止错误的改写。',

  AI_OPTIMIZATION_UNAVAILABLE:'AI 润色暂时失败，未修改简历。',
  AI_PROVIDER_KEY_REJECTED:'AI 服务密钥未通过平台验证，请管理员核对 Preview 配置。',
  AI_PROVIDER_BALANCE_INSUFFICIENT:'AI 服务账户余额不足，尚未取得润色建议。',
  AI_PROVIDER_RATE_LIMITED:'AI 服务当前触发限速，请稍后再试。',
  AI_PROVIDER_REQUEST_REJECTED:'AI 模型拒绝了请求格式，请管理员检查接口兼容性。',
  AI_PROVIDER_UPSTREAM_ERROR:'AI 模型服务器暂时异常，未修改简历。',
  AI_PROVIDER_UNEXPECTED_REDIRECT:'AI 模型返回了不安全的跳转地址，已阻止请求。',
  AI_PROVIDER_NETWORK_ERROR:'服务器暂时无法连接 AI 模型，未修改简历。',
  AI_PROVIDER_TIMEOUT:'AI 润色等待超时，未修改简历。',
  AI_PROVIDER_RESPONSE_INVALID:'AI 返回内容格式不符合要求，未修改简历。',
  AI_PROVIDER_RESPONSE_HTTP_INVALID:'AI 服务返回非标准数据，未修改简历。',
  AI_PROVIDER_RESPONSE_TRUNCATED:'本批 AI 建议未完整返回，可继续处理尚未完成的段落。',
  NETWORK_ERROR:'网络连接中断，请继续处理尚未确认完成的段落。',
  AI_PROVIDER_RESPONSE_EMPTY:'AI 没有生成可用文字，请稍后重试。',
  AI_PROVIDER_RESPONSE_JSON_INVALID:'AI 返回的 JSON 不完整，请稍后重试。',
  AI_PROVIDER_SUGGESTION_SCHEMA_INVALID:'AI 的建议格式不符合安全要求，请稍后重试。'
};
export class ResumeOptimizationError extends Error{
 constructor(readonly code:string,readonly status:number,readonly retryAfterMs?:number){super(OPTIMIZATION_ERRORS[code]||'简历润色请求失败，请稍后再试。')}
}
const PATH='/api/resume-optimize';
export async function getResumeOptimizationStatus(signal?:AbortSignal):Promise<ResumeOptimizationStatus|null>{
 if(!realAuthReady)return null;
 try{
  const response=await fetch(PATH,{method:'GET',cache:'no-store',credentials:'omit',signal});
  if(!response.ok)return null;
  const value=await response.json() as Partial<ResumeOptimizationStatus>;
  return value.kind==='HHBA_RESUME_OPTIMIZATION_V1'&&typeof value.enabled==='boolean'
   ?value as ResumeOptimizationStatus:null;
 }catch{return null;}
}
type DocumentOptimization={
 text:string;wanted?:string[];feedback?:string;reviewFeedback?:Record<string,string>;onPending?:(ids:string[])=>void;onQueued?:()=>void;
 billingOperationId?:string;
 onCheckpoint?:(checkpoint:OptimizationCheckpoint)=>void;onPaused?:(error:unknown)=>void;
};
function waitForOptimizationSlot(signal?:AbortSignal,delay=2500){
 return new Promise<void>((resolve,reject)=>{
  if(signal?.aborted){reject(signal.reason);return;}
  const cancel=()=>{clearTimeout(timer);reject(signal?.reason);};
  const timer=setTimeout(()=>{
   signal?.removeEventListener('abort',cancel);resolve();
  },delay);
  signal?.addEventListener('abort',cancel,{once:true});
 });
}
export async function requestResumeOptimization(blocks:ResumeBlock[],
 job:JdAwareJob,signal?:AbortSignal,document?:DocumentOptimization):Promise<ResumeSuggestion[]>{
 if(!realAuthReady)throw new ResumeOptimizationError('RESUME_OPTIMIZATION_NOT_ENABLED',503);
 const token=getRealAuthToken();
 if(!token)throw new ResumeOptimizationError('SESSION_INVALID',401);
 const billingOperationId=document?.billingOperationId||crypto.randomUUID();
 const submit=async(batch:ResumeBlock[],wanted?:string[],reviewFeedback?:Record<string,string>,final=false)=>{
  let response:Response;
  try{
   response=await fetch(PATH,{method:'POST',cache:'no-store',credentials:'omit',signal,
    headers:{'Content-Type':'application/json',Authorization:'Bearer '+token},
    body:JSON.stringify({consent_ai:true,billing_operation_id:billingOperationId,
     billing_operation_final:final,blocks:batch,job:document&&job.jd_version_id&&job.jd_sha256?{...job,requirements:''}:job,
     // job includes the selected prior match analysis; never reduce it to a JD summary.
     ...(document?{full_document:{text:document.text,wanted,feedback:document.feedback,review_feedback:reviewFeedback}}:{})})});
  }catch(error){
   if(signal?.aborted)throw signal.reason;
   throw new ResumeOptimizationError('NETWORK_ERROR',503);
  }
  const data=await response.json().catch(()=>({})) as {
   ok?:boolean;error?:string;suggestions?:ResumeSuggestion[];pending_block_ids?:string[];review_feedback?:Record<string,string>;pause_reason?:string;
  };
  if(document&&data.error==='RESUME_OPTIMIZATION_QUEUED')return {queued:true};
  const retryHeader=response.headers.get('Retry-After');
  const retryAfterMs=retryHeader===null?undefined:/^\d+$/.test(retryHeader)?Number(retryHeader)*1000:Math.max(0,Date.parse(retryHeader)-Date.now());
  const retryDelay=Number.isFinite(retryAfterMs)?retryAfterMs:undefined;
  if(!response.ok||data.ok!==true||!Array.isArray(data.suggestions))
   throw new ResumeOptimizationError(data.error||'INVALID_RESPONSE',response.status,retryDelay);
  return {suggestions:data.suggestions,pending:data.pending_block_ids,reviewFeedback:data.review_feedback,
   pauseError:data.pause_reason?new ResumeOptimizationError(data.pause_reason,response.status,retryDelay):undefined,
   invalidError:new ResumeOptimizationError('INVALID_RESPONSE',502)};
 };
 if(document)return continueDocumentOptimization({
  blockIds:blocks.map(block=>block.id),wanted:document.wanted,reviewFeedback:document.reviewFeedback,signal,
  request:(wanted,directions)=>submit(blocks,wanted,directions),wait:waitForOptimizationSlot,
  onCheckpoint:checkpoint=>{document.onPending?.(checkpoint.pending);document.onCheckpoint?.(checkpoint);},
  onQueued:document.onQueued,onPaused:document.onPaused
 });
 // Legacy endpoint processes every batch rather than truncating the resume.
 const suggestions=new Map<string,ResumeSuggestion>();
 for(let i=0;i<blocks.length;i+=12){
  if(signal?.aborted)throw signal.reason;
  const result=await submit(blocks.slice(i,i+12),undefined,undefined,i+12>=blocks.length);
  for(const item of result.suggestions||[])suggestions.set(item.blockId,item);
 }
 return [...suggestions.values()];
}
