// Private AI recommendation history: account-bound D1, never a job application.
import type {MatchResearchReport,MatchResearchDetail,JobJdResearch} from './resumeMatch';
import {getRealAuthToken} from './realAuth';

export type MatchHistorySummary={
 id:string;resume_id:string|null;resume_label:string;role_hint:string;
 created_at:string;job_count:number;best_score:number|null;
 new_job_count:number;improved_job_count:number;
};
export type HistoryMatchedJob={
 id:string;company:string;title:string;location:string;official_url:string;
 match_score:number|null;score_basis:string;recommendation_reason:string;
 research_detail?:MatchResearchDetail;
 jd_research?:JobJdResearch;checked_at?:string;evidence_score_status?:'AI_PARTIAL_SOURCE_SCORED'|'AI_REFERENCE_JD_SCORED';
 official_jd?:string;resume_quote?:string;jd_quote?:string;
  reference_jd?:string;reference_jd_basis?:string;reference_jd_kind?:'AI_GENERATED_REFERENCE';reference_vacancy_verified?:boolean;curated_suitable?:boolean;report_status?:'COMPLETE'|'DECLINED'|'UNAVAILABLE'|'RETRY_PENDING';
 source_type?:'站外官方招聘'|'站外招聘职位';score_evidence_status?:'GROUNDED_JD_RESUME_QUOTES';
 availability_status:'OPEN_LISTED'|'UNKNOWN';
 recruitment_source_kind:string;recruitment_source_note:string;
 jd_version_id?:string;jd_sha256?:string;jd_checked_at?:string;
 evidence_status?:'VERIFIED_FULL_JD'|'PARTIAL_SOURCE'|'SEARCH_SNIPPET_ONLY'|'INSUFFICIENT_EVIDENCE';
 evidence_excerpt?:string;
 requirements_basis?:string;matched?:string[];not_evidenced?:string[];salary?:string|null;
 evidence_sources?:{url:string;kind:string}[];
 jd_source_status?:'VERIFIED_JD';jd_score_status?:'V2_JD_EVIDENCE_SCORED'|'AI_VERIFIED_JD_SCORED'|'INSUFFICIENT_RESUME_EVIDENCE';
 jd_proof_method?:'PUBLIC_EMPLOYER_ATS_V1'|'DIRECT_EMPLOYER_HTML_V1'|'V4_STRUCTURED_JOBPOSTING'|'V4_EMPLOYER_HTML_JOB'|null;
};
export type MatchHistoryDetail=MatchHistorySummary&{matches:HistoryMatchedJob[];research_report?:MatchResearchReport;research_leads?:HistoryMatchedJob[];last_viewed_index?:number|null};
const api='/api/match-history';
const errorText:Record<string,string>={
 SESSION_INVALID:'登录已失效，请重新登录。',
 FORBIDDEN:'仅限当前已登录的求职者查看匹配历史。',
 MATCH_HISTORY_NOT_FOUND:'记录不存在或你没有访问权限。',
 MATCH_HISTORY_DB_UNAVAILABLE:'匹配历史存储服务尚未配置。',
 MATCH_HISTORY_DB_NOT_READY:'匹配历史数据库尚未完成部署，请稍后重试。',
 RESUME_NOT_OWNED:'所选简历不属于当前登录账号。',
 INVALID_HISTORY_LINK:'保存的简历标识无效，无法关联历史记录。',
 INVALID_REPORT_VIEW:'所选岗位不属于这份历史记录。',
 MATCH_HISTORY_CURSOR_INVALID:'岗位报告分页标识失效，请刷新历史页面。'
};
async function request(path:string,method='GET',data?:unknown){
 const token=getRealAuthToken();
 if(!token)throw Error('请先登录求职者账户。');
 const res=await fetch(api+path,{
  method,credentials:'same-origin',cache:'no-store',
  headers:{Authorization:'Bearer '+token,...(data?{'Content-Type':'application/json'}:{})},
  ...(data?{body:JSON.stringify(data)}:{})
 });
 const json=await res.json().catch(()=>({})) as Record<string,unknown>;
 if(!res.ok)throw Error(errorText[String(json.error||'')]||'匹配历史暂时无法读取，请稍后再试。');
 if(json.ok!==true||json.kind&&json.kind!=='HHBA_ACCOUNT_MATCH_HISTORY_V1')
  throw Error('匹配历史接口返回异常。');
 return json;
}
export async function listMatchHistory():Promise<MatchHistorySummary[]>{
 const res=await request('');
 if(!Array.isArray(res.items))throw Error('匹配历史列表格式异常。');
 return res.items as MatchHistorySummary[];
}
export async function getMatchHistory(id:string):Promise<MatchHistoryDetail>{
 if(!/^[0-9a-f-]{36}$/i.test(id))throw Error('历史记录标识无效。');
 const res=await request('/'+id);
 if(!res.item||!Array.isArray((res.item as MatchHistoryDetail).matches))
  throw Error('匹配历史详情格式异常。');
 return res.item as MatchHistoryDetail;
}
export async function rememberMatchHistoryView(id:string,index:number):Promise<void>{
 if(!/^[0-9a-f-]{36}$/i.test(id)||!Number.isSafeInteger(index)||index<0)
  throw Error('历史岗位标识无效。');
 const result=await request('/'+id+'/view','POST',{job_index:index});
 if(result.remembered!==true)throw Error('历史浏览位置未能保存。');
}
export async function removeMatchHistory(id:string):Promise<void>{
 if(!/^[0-9a-f-]{36}$/i.test(id))throw Error('历史记录标识无效。');
 const result=await request('/'+id,'DELETE');
 if(result.deleted!==true)throw Error('删除匹配记录未完成，请重试。');
}
export async function linkMatchHistoryResume(historyId:string,resumeId:string):Promise<void>{
 if(!/^[0-9a-f-]{36}$/i.test(historyId)||!/^[0-9a-f-]{36}$/i.test(resumeId))
  throw Error('简历或历史记录标识无效。');
 await request('/'+historyId+'/link','POST',{resume_id:resumeId});
}

export type SavedV4ReportSummary={
 id:string;run_id:string;resume_id:string|null;role_hint:string;
 created_at:string;updated_at:string;company:string;title:string;
 location:string;match_score:number;reference_only:boolean;last_viewed?:boolean;
};
export type SavedV4ReportDetail={
 id:string;resume_id:string|null;created_at:string;updated_at:string;job:HistoryMatchedJob;
};
export async function listSavedV4Reports():Promise<SavedV4ReportSummary[]>{
 const reports:SavedV4ReportSummary[]=[],seen=new Set<string>(),seenCursors=new Set<string>();
 let cursor:string|null=null;
 for(;;){
  const result=await request('/saved-reports'+(cursor?'?'+new URLSearchParams({cursor}).toString():''));
  if(!Array.isArray(result.items))throw Error('岗位报告列表尚未准备好。');
  for(const item of result.items as SavedV4ReportSummary[]){
   if(typeof item?.id!=='string'||seen.has(item.id))continue;
   reports.push(item);seen.add(item.id);
  }
  const next=result.next_cursor;
  if(next==null)return reports;
  if(typeof next!=='string'||!/^[^|]{1,40}\\|[a-f0-9]{64}\\|[a-f0-9]{64}$/.test(next)||
     seenCursors.has(next)||result.items.length===0)throw Error('岗位报告分页状态异常，请重新刷新。');
  seenCursors.add(next);cursor=next;
 }
}
export async function rememberSavedV4ReportView(id:string):Promise<void>{
 if(!/^[a-f0-9]{64}-[a-f0-9]{64}$/.test(id))
  throw Error('岗位报告标识无效。');
 const result=await request('/saved-reports/view','POST',{report_id:id});
 if(result.remembered!==true)throw Error('浏览位置暂时无法保存。');
}
export async function getSavedV4Report(id:string):Promise<SavedV4ReportDetail>{
 if(!/^[a-f0-9]{64}-[a-f0-9]{64}$/.test(id))throw Error('报告标识无效。');
 const result=await request('/saved-reports/'+id);
 if(!result.report||!(result.report as SavedV4ReportDetail).job)
  throw Error('报告详情尚未准备好。');
 return result.report as SavedV4ReportDetail;
}
export async function linkSavedV4Reports(runId:string,resumeId:string):Promise<void>{
 if(!/^[a-f0-9]{64}$/.test(runId)||!/^[a-f0-9-]{36}$/i.test(resumeId))
  throw Error('岗位匹配任务或原简历标识无效。');
 const result=await request('/saved-reports/link','POST',{run_id:runId,resume_id:resumeId});
 if(result.linked!==true)throw Error('未能关联原始简历。');
}
export async function readCurrentSavedV4ReportStatus():Promise<{
 task_id:string|null;generation?:number;saved_count:number;confirmed:boolean;
}>{
 const result=await request('/saved-reports/status');
 if(!Number.isSafeInteger(result.saved_count)||Number(result.saved_count)<0)
  throw Error('报告持久化状态暂时无法确认。');
 return {
  task_id:typeof result.task_id==='string'?result.task_id:null,
  generation:Number.isSafeInteger(result.generation)?Number(result.generation):undefined,
  saved_count:Number(result.saved_count),
  confirmed:result.confirmed===true
 };
}
export type SavedV4ReportSync={synced:number;more:boolean;blocked?:boolean;task_active:boolean;
 cursor?:{ms:number;lane:''|'verification'|'reporting';key:string}};
export async function syncSavedV4Reports(cursor?:SavedV4ReportSync['cursor']):Promise<SavedV4ReportSync>{
 const result=await request('/saved-reports/sync','POST',{...(cursor?{cursor}:{})});
 if(!Number.isSafeInteger(result.synced)||typeof result.more!=='boolean')
  throw Error('报告保存状态不可确认。');
 return result as SavedV4ReportSync;
}
