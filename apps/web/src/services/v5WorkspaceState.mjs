// Pure presentation decisions for the V5 candidate workspace.
// Keep the selected job anchored to its stable source URL, not the score rank.
export function v5SelectedIndex(reports,selectedUrl){
 if(!Array.isArray(reports)||reports.length===0)return 0;
 if(!selectedUrl)return 0;
 const found=reports.findIndex(x=>x?.source_url===selectedUrl);
 return found>=0?found:0;
}
export function v5AdjacentJobUrl(reports,selectedUrl,delta){
 if(!Array.isArray(reports)||!reports.length||!Number.isInteger(delta))return null;
 const index=v5SelectedIndex(reports,selectedUrl);
 return reports[Math.max(0,Math.min(reports.length-1,index+delta))]?.source_url||null;
}
export function v5StageText(task){
 if(!task)return '正在连接研究任务';
 if(task.status==='ARCHIVED')return '已保存的长期报告';
 if(task.status==='CANCELLED')return '研究已停止，已有报告已保存';
 if(task.status==='COMPLETE')return '本次岗位研究已完成';
 switch(task.stage){
  case 'PROFILE':return (task.resume_segments_total||0)>1?'正在完整理解简历 · '+(task.resume_segments_done||0)+'/'+task.resume_segments_total+' 段':'正在理解你的职业经历';
  case 'SEARCH':return '正在搜索企业岗位';
  case 'REPORT':return '正在形成岗位匹配报告';
  default:return '正在继续研究';
 }
}
export function v5EventText(event){
 switch(event?.kind){
  case 'PROFILE_READY':return '职业经历分析已完成';
   case 'PROFILE_SEGMENT_READY':return '已分析原文第 '+event.completed+' / '+event.total+' 段，正在保留全部经历继续研究';
  case 'CANDIDATES_FOUND':return event.added>0?'新发现 '+event.added+' 条岗位线索':'岗位线索已更新';
  case 'PUBLIC_HINTS_REUSED':
  case 'OFFICIAL_HINTS_REUSED':return event.added>0?'复用了 '+event.added+' 条公开岗位线索':'已复用公开岗位线索';
  case 'REPORT_READY':return '新增一份完整岗位报告';
  case 'EVIDENCE_RETRY':return '正在补充核对匹配依据';
  case 'SOURCE_EXCLUDED':return '已排除不可用的岗位来源';
  case 'ROLE_DECLINED':return '已筛除与简历不适配的岗位';
  case 'SEARCH_NO_NEW_JOBS':return '本轮尚未发现新的岗位线索';
  default:return '最近有新的研究进展';
 }
}
export function v5WorkMilestones(task){
 const started=Boolean(task);
 const discovered=(task?.candidates_found||0)>0;
 const reviewed=(task?.jobs_reviewed||0)>0;
 const delivered=(task?.qualified_reports||0)>0;
 return [
  {label:'简历理解',done:started&&task?.stage!=='PROFILE',active:task?.status==='RUNNING'&&task?.stage==='PROFILE'},
  {label:'岗位发现',done:discovered,active:task?.status==='RUNNING'&&task?.stage==='SEARCH'},
  {label:'深度研究',done:reviewed,active:task?.status==='RUNNING'&&task?.stage==='REPORT'},
  {label:'成果交付',done:task?.status==='COMPLETE',active:delivered&&task?.status==='RUNNING'}
 ];
}
