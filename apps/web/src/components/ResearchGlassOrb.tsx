import type {NativeMatchProgress} from '../services/resumeMatch';
import {HHBASiriReferenceOrb} from './HHBASiriReferenceOrb';

export function ResearchGlassOrb({pending,failed,stage,message,stale,taskId,completedReports,targetReports=20,persistenceConfirmed=false}:{
 pending:boolean;failed:boolean;stage:NativeMatchProgress;message:string;stale:boolean;
 taskId:string;completedReports:number;targetReports?:number;persistenceConfirmed?:boolean;
}){
 const goal=Number.isSafeInteger(targetReports)&&targetReports>0?targetReports:20;
 const done=Number.isFinite(completedReports)?Math.max(0,Math.trunc(completedReports)):0;
 const bonus=goal===20&&done===21;
 // Progress track caps visually at 100%, while the earned 21 / 20 remains
 // exact in text. Do not distort the underlying report count or fake 105%.
 const progress=Math.min(100,100*done/goal);
 const awaitingSave=bonus&&!pending&&!failed&&!persistenceConfirmed;
 const animated=pending&&!failed&&!stale;
 const phase=failed||stale?'paused':awaitingSave?'verifying':!pending?'completed':
   ['preparing','parsing','planning'].includes(stage)?'analyzing':
   ['reading','researching'].includes(stage)?'verifying':
   ['scoring','writing'].includes(stage)?'writing':'exploring';
 const title=failed?'研究已中断，已有成果保留':stale?'正在确认研究执行状态':awaitingSave?'正在核对 21 份报告的云端保存状态':pending?'正在为你研究职业机会':'本轮研究已结束';
 return <section className="hhba-rf-intelligence" aria-label="AI 研究状态"
   data-hhba-orb-state={awaitingSave?'saving':animated?'active':failed||stale?'paused':'complete'} data-hhba-orb-present="true">
   <div className="hhba-rf-glass-stage">
    <HHBASiriReferenceOrb taskId={taskId} completedReports={completedReports}
     phase={phase} active={animated}/>
   </div>
   <div className="hhba-rf-report-progress" aria-label="研究报告完成进度">
    <div className="hhba-rf-progress-caption"><span>已完成 {done} / {goal} 份报告</span>
     <strong>{bonus?<span className="hhba-rf-bonus-label">额外获得 1 份</span>:Math.round(progress)+'%'}</strong></div>
    <div className="hhba-rf-progress-track" role="progressbar" aria-label="已完成研究报告"
     aria-valuemin={0} aria-valuemax={goal} aria-valuenow={Math.min(done,goal)}
     aria-valuetext={bonus?`实际获得 ${done} 份报告，超过承诺的 ${goal} 份`:`已完成 ${done} 份，共 ${goal} 份`}>
     <span className="hhba-rf-progress-fill" style={{width:progress+'%'}}/>
    </div>
   </div>
   <div className="hhba-rf-intelligence-copy">
    <span className="hhba-rf-intelligence-kicker">HHBA · AI CAREER INTELLIGENCE</span>
    <h2>{title}</h2>
    <p role="status" aria-live="polite">{message}</p>
    {pending&&!failed&&<span className="hhba-rf-intelligence-stage" data-research-stage={stage}>当前阶段：{stage==='parsing'?'简历理解':stage==='planning'?'职业方向研究':stage==='searching'?'招聘来源研究':stage==='reading'?'岗位信息整理':stage==='researching'?'企业岗位核验':stage==='writing'?'报告编写':stage==='scoring'?'匹配分析':stage==='waiting'?'研究接续':'任务准备'}</span>}
   </div>
  </section>;
}
