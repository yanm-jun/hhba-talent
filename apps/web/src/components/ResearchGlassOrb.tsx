import type {NativeMatchProgress} from '../services/resumeMatch';
import {HHBASiriReferenceOrb} from './HHBASiriReferenceOrb';

export function ResearchGlassOrb({pending,failed,stage,message,stale,taskId,completedReports}:{
 pending:boolean;failed:boolean;stage:NativeMatchProgress;message:string;stale:boolean;
 taskId:string;completedReports:number;
}){
 const animated=pending&&!failed&&!stale;
 const phase=failed||stale?'paused':!pending?'completed':
   ['preparing','parsing','planning'].includes(stage)?'analyzing':
   ['reading','researching'].includes(stage)?'verifying':
   ['scoring','writing'].includes(stage)?'writing':'exploring';
 const title=failed?'研究已中断，已有成果保留':stale?'正在确认研究执行状态':pending?'正在为你研究职业机会':'本轮研究已结束';
 return <section className="hhba-rf-intelligence" aria-label="AI 研究状态"
   data-hhba-orb-state={animated?'active':failed||stale?'paused':'complete'} data-hhba-orb-present="true">
   <div className="hhba-rf-glass-stage">
    <HHBASiriReferenceOrb taskId={taskId} completedReports={completedReports}
     phase={phase} active={animated}/>
   </div>
   <div className="hhba-rf-intelligence-copy">
    <span className="hhba-rf-intelligence-kicker">HHBA · AI CAREER INTELLIGENCE</span>
    <h2>{title}</h2>
    <p role="status" aria-live="polite">{message}</p>
    {pending&&!failed&&<span className="hhba-rf-intelligence-stage" data-research-stage={stage}>当前阶段：{stage==='parsing'?'简历理解':stage==='planning'?'职业方向研究':stage==='searching'?'招聘来源研究':stage==='reading'?'岗位信息整理':stage==='researching'?'企业岗位核验':stage==='writing'?'报告编写':stage==='scoring'?'匹配分析':stage==='waiting'?'研究接续':'任务准备'}</span>}
   </div>
  </section>;
}
