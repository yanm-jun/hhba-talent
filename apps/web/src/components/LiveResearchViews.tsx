import {useMemo,useState} from 'react';
import {ArrowUpRight,BookOpen,BriefcaseBusiness,CheckCircle2,ChevronDown,ChevronRight,Clock3,FileCheck2,Globe2,Link2,SearchCheck,ShieldCheck,UserRound} from 'lucide-react';
import {discoveryApplyDestination} from '../services/discoveryApplyDestination.mjs';
import {v4EmployerIdentity} from '../../functions/_lib/v4-posting-identity.js';
import type {MatchedJob,MatchProfile,MatchResearchReport,NativeMatchActivity} from '../services/resumeMatch';

const plain=(value:unknown):string=>typeof value==='string'?value.trim():'';
const kindLabel:Record<string,string>={work:'工作经历',project:'项目经历',skill:'能力证据',education:'教育经历',credential:'资格证书'};
const jobTitle=(job:MatchedJob)=>plain(job.title_zh)||plain(job.title)||'岗位名称待确认';
const verifiedJd=(job:MatchedJob)=>job.reference_jd_kind!=='AI_GENERATED_REFERENCE'&&(
 job.jd_source_status==='VERIFIED_JD'||job.source_status==='OFFICIAL_JD_VERIFIED'||job.evidence_status==='VERIFIED_FULL_JD');
const stageLabel=(job:MatchedJob,hasReport:boolean,pending:boolean)=>{
 if(hasReport)return '完整报告已交付';
 if(verifiedJd(job))return 'JD 已核验 · 分析待完成';
 if(job.reference_jd_kind==='AI_GENERATED_REFERENCE')return 'AI 参考 JD · 待核验';
 if(job.evidence_status==='PARTIAL_SOURCE'||job.evidence_status==='SEARCH_SNIPPET_ONLY')return '资料不完整 · 待核验';
 return pending?'岗位研究中':'暂无完整核验';
};

export function CareerProfileView({profile,pending}:{profile?:MatchProfile;pending:boolean}){
 const skills=Array.isArray(profile?.skills)?profile.skills.filter(s=>s&&plain(s.name)):[];
 const directions=Array.isArray(profile?.target_roles)?profile.target_roles.filter(v=>plain(v)):[];
 const facts=Array.isArray(profile?.facts)?profile.facts.filter(f=>f&&plain(f.quote)):[];
 const notices=Array.isArray(profile?.warnings)?profile.warnings.filter(v=>plain(v)):[];
 return <div className="hhba-rf-live-page hhba-rf-profile-page" role="tabpanel" id="hhba-rf-panel-profile" aria-labelledby="hhba-rf-tab-profile">
  <div className="hhba-rf-live-page-header">
   <span className="hhba-rf-kicker">PERSONAL CAREER PROFILE</span>
   <h2>职业画像 · AI 如何理解你</h2>
   <p>简历里的真实经历与证据，逐项构成你的职业画像。已获得的信息会随着研究结果同步更新。</p>
  </div>
  {!profile?<div className="hhba-rf-live-empty" role="status"><UserRound size={22} aria-hidden="true"/><strong>{pending?'正在识别你的简历信息':'暂未收到职业画像'}</strong><p>尚未收到可展示的简历分析成果，不会用猜测补充学历、经历或技能。</p></div>:<>
   <div className="hhba-rf-profile-metrics" aria-label="已经获得的职业画像成果">
    <div><strong>{skills.length}</strong><span>已识别技能</span></div>
    <div><strong>{directions.length}</strong><span>探索方向</span></div>
    <div><strong>{facts.length}</strong><span>简历证据</span></div>
   </div>
   <section className="hhba-rf-research-panel"><h3><UserRound size={17}/> 职业概况</h3><p className="hhba-rf-research-copy">{plain(profile.summary)||'职业概况仍在分析中。'}</p></section>
   <div className="hhba-rf-profile-columns">
    <section className="hhba-rf-research-panel"><h3><BriefcaseBusiness size={17}/> 工作经历</h3><p className="hhba-rf-research-copy">{plain(profile.experience_evidence)||'暂未收到可以展示的工作经历证据。'}</p>{typeof profile.experience_years==='number'&&Number.isFinite(profile.experience_years)&&<span className="hhba-rf-soft-tag">简历识别工作年限：{profile.experience_years} 年</span>}</section>
    <section className="hhba-rf-research-panel"><h3><BookOpen size={17}/> 教育背景</h3><p className="hhba-rf-research-copy">{plain(profile.education_evidence)||plain(profile.education)||'简历中尚未确认具体教育经历。'}</p></section>
   </div>
   <section className="hhba-rf-research-panel">
    <h3><SearchCheck size={17}/> 适合探索的职业方向 <span className="hhba-rf-panel-count">{directions.length}</span></h3>
    {directions.length?<div className="hhba-rf-role-cloud">{directions.map((direction,i)=><span key={i}>{direction}</span>)}</div>:<p className="hhba-rf-research-copy">尚未得到确定的研究方向。</p>}
    <p className="hhba-rf-honest-note">这些是依据简历形成的研究方向，不代表已经找到对应招聘岗位；实际企业和 JD 证据请查看「机会探索」。</p>
   </section>
   <section className="hhba-rf-research-panel">
    <h3><CheckCircle2 size={17}/> 核心能力与原始依据 <span className="hhba-rf-panel-count">{skills.length}</span></h3>
    {skills.length?<div className="hhba-rf-evidence-items">{skills.map((skill,i)=><details key={i} className="hhba-rf-expand-item">
     <summary><span>{skill.name}</span><small>{plain(skill.evidence)?'查看简历证据':'暂无独立证据'}</small><ChevronDown size={16} aria-hidden="true"/></summary>
     <div className="hhba-rf-expand-content">{plain(skill.evidence)||'目前只收到技能名称，后台尚未提供对应的简历引用。'}</div>
    </details>)}</div>:<p className="hhba-rf-research-copy">尚未提取到可展示的技能信息。</p>}
   </section>
   {facts.length>0&&<section className="hhba-rf-research-panel">
    <h3><FileCheck2 size={17}/> 简历原文证据 <span className="hhba-rf-panel-count">{facts.length}</span></h3>
    <div className="hhba-rf-evidence-items">{facts.map((fact,i)=><details key={fact.id||i} className="hhba-rf-expand-item">
     <summary><span>{kindLabel[fact.kind]||'简历引用'} {i+1}</span><small>查看原文</small><ChevronDown size={16}/></summary>
     <div className="hhba-rf-expand-content">{fact.quote}</div>
    </details>)}</div>
   </section>}
   {Array.isArray(profile.professional_credentials)&&profile.professional_credentials.length>0&&<section className="hhba-rf-research-panel"><h3><ShieldCheck size={17}/> 专业资格</h3><div className="hhba-rf-role-cloud">{profile.professional_credentials.filter(Boolean).map((v,i)=><span key={i}>{v}</span>)}</div></section>}
   {notices.length>0&&<section className="hhba-rf-research-panel"><h3>信息缺口与注意事项</h3><ul className="hhba-rf-notices">{notices.map((v,i)=><li key={i}>{v}</li>)}</ul></section>}
  </>}
 </div>;
}

function JobEvidence({job,ready,pending,onOpenReport}:{job:MatchedJob;ready:boolean;pending:boolean;onOpenReport:(url:string)=>void}){
 const officialLink=discoveryApplyDestination(job);
 const facts=Array.isArray(job.jd_research?.facts)?job.jd_research.facts.filter(f=>f&&plain(f.quote)):[];
 const checks=[job.checked_at,job.jd_checked_at,job.jd_research?.checked_at].filter((v):v is string=>!!plain(v));
 return <div className="hhba-rf-job-evidence">
  <div className="hhba-rf-job-status">
   <span className={verifiedJd(job)?'hhba-rf-status-confirmed':'hhba-rf-status-open'}>{stageLabel(job,ready,pending)}</span>
   {plain(job.location)&&<span>{job.location}</span>}
  </div>
  {plain(job.recruitment_source_note)&&<p className="hhba-rf-research-copy">来源说明：{job.recruitment_source_note}</p>}
  {checks.length>0&&<p className="hhba-rf-honest-note"><Clock3 size={13} aria-hidden="true"/> 数据记录时间：{checks[checks.length-1]}</p>}
  {plain(job.reference_jd)?<details className="hhba-rf-expand-item"><summary><span>{job.reference_jd_kind==='AI_GENERATED_REFERENCE'?'AI 参考 JD（非企业原文）':'已取得的岗位详情'}</span><ChevronDown size={15}/></summary><p className="hhba-rf-expand-content">{job.reference_jd}</p></details>:<p className="hhba-rf-honest-note">当前尚无可阅读的完整 JD，不能将来源摘要当作正式岗位要求。</p>}
  {plain(job.reference_jd_basis)&&<details className="hhba-rf-expand-item"><summary><span>研究依据与待核实信息</span><ChevronDown size={15}/></summary><p className="hhba-rf-expand-content">{job.reference_jd_basis}</p></details>}
  {facts.length>0&&<details className="hhba-rf-expand-item"><summary><span>JD 核验引用 · {facts.length} 条</span><ChevronDown size={15}/></summary><div className="hhba-rf-expand-content"><ul>{facts.map((f,i)=><li key={i}>{f.quote}{f.context==='related_context'?'（关联背景，不等于本岗位要求）':''}</li>)}</ul></div></details>}
  {Array.isArray(job.jd_research?.unknowns)&&job.jd_research.unknowns.length>0&&<details className="hhba-rf-expand-item"><summary><span>尚待确认的事项</span><ChevronDown size={15}/></summary><div className="hhba-rf-expand-content"><ul>{job.jd_research.unknowns.filter(Boolean).map((item,i)=><li key={i}>{item}</li>)}</ul></div></details>}
  <div className="hhba-rf-job-links">
   {ready&&<button type="button" onClick={()=>onOpenReport(job.official_url)}><FileCheck2 size={15}/> 查看完整匹配报告</button>}
   {officialLink&&<a href={officialLink} target="_blank" rel="noopener noreferrer" data-hhba-recruitment-outbound="true"><Link2 size={15}/> {verifiedJd(job)?'查看招聘来源':'查看已记录来源'} <ArrowUpRight size={14}/></a>}
  </div>
 </div>;
}

export function OpportunityResearchView({profile,report,jobs,ready,progressMessage,pending,onOpenReport,activity}:{
 profile?:MatchProfile;report?:MatchResearchReport;jobs:MatchedJob[];ready:MatchedJob[];
 progressMessage:string;pending:boolean;onOpenReport:(url:string)=>void;activity?:NativeMatchActivity|null;
}){
 const [openedStage,setOpenedStage]=useState<string|null>('sources');
 const [selectedCompany,setSelectedCompany]=useState<string|null>(null);
 const companies=useMemo(()=>{
  const byCompany=new Map<string,{name:string;jobs:MatchedJob[]}>();
  for(const job of jobs){
   const name=plain(job.company);
   if(!name)continue;
   const key=v4EmployerIdentity({company:name})||name.toLocaleLowerCase();
   const existing=byCompany.get(key);
   if(existing)existing.jobs.push(job);else byCompany.set(key,{name,jobs:[job]});
  }
  return [...byCompany.entries()].map(([key,value])=>({...value,key}));
 },[jobs]);
 const directions=Array.isArray(profile?.target_roles)?profile.target_roles.filter(v=>plain(v)):[];
 const rounds=Array.isArray(report?.rounds)?report.rounds.filter(r=>Number.isFinite(r?.round)&&r.round>=0):[];
 const verified=jobs.filter(verifiedJd);
 const aiReferences=jobs.filter(job=>!verifiedJd(job)&&job.reference_jd_kind==='AI_GENERATED_REFERENCE').length;
 const verifying=jobs.filter(job=>!verifiedJd(job)&&job.reference_jd_kind!=='AI_GENERATED_REFERENCE'&&
  (job.evidence_status==='RESEARCH_PENDING'||job.report_status==='RETRY_PENDING')).length;
 const awaitingVerification=Math.max(0,jobs.length-verified.length-aiReferences-verifying);
 const sourceCount=Number.isFinite(report?.search_source_count)&&Number(report?.search_source_count)>0?Number(report?.search_source_count):0;
 const v5Metrics=report?.v5_metrics;
 const v5Reviewed=Number.isSafeInteger(v5Metrics?.jobs_reviewed)?v5Metrics!.jobs_reviewed:'—';
 const v5Rounds=Number.isSafeInteger(v5Metrics?.search_rounds)?v5Metrics!.search_rounds:'—';
 const discovered=Math.max(Number.isFinite(report?.discovered)?Number(report?.discovered):0,jobs.length);
 const employerGoal=report?.research_goal==='EMPLOYER_COVERAGE_V1'&&
  Number.isSafeInteger(report?.employer_target)&&Number(report?.employer_target)>0?
  Number(report?.employer_target):0;
 const employerCount=Number.isSafeInteger(report?.employer_count)&&Number(report?.employer_count)>=0?
  Number(report?.employer_count):companies.length;
 const employerPercent=employerGoal?Math.min(100,100*employerCount/employerGoal):0;
 const hasReport=(job:MatchedJob)=>ready.some(r=>r.official_url===job.official_url);
 const stages=[
  {id:'profile',name:'职业方向提取',detail:'简历分析得到的实际研究方向',count:directions.length},
  {id:'sources',name:'招聘来源与企业研究',detail:'真实接收的来源数量、已识别的企业和岗位',count:employerCount},
  {id:'jd',name:'岗位 JD 核验',detail:'已确认官方 JD 的真实数量；其他仍标注待核验或 AI 参考',count:verified.length},
  {id:'reports',name:'匹配报告交付',detail:'查看已经完成的独立岗位报告',count:ready.length}
 ] as const;
 const openStage=(id:string)=>setOpenedStage(prev=>prev===id?null:id);
 return <div className="hhba-rf-live-page hhba-rf-explore-page" role="tabpanel" id="hhba-rf-panel-explore" aria-labelledby="hhba-rf-tab-explore">
  <div className="hhba-rf-live-page-header">
   <span className="hhba-rf-kicker">LIVE OPPORTUNITY RESEARCH</span>
   <h2>机会探索 · 实时研究档案</h2>
   <p>点击每个研究阶段、企业和岗位，查看已经收到的真实资料。研究任务会在后台继续运行。</p>
  </div>
  <div className="hhba-rf-research-metrics" aria-label="真实研究成果统计">
   <div><span>{v5Metrics?'已实际研究岗位':'已接收检索来源'}</span><strong>{v5Metrics?v5Reviewed:sourceCount}</strong></div>
   <div><span>{v5Metrics?'已发现岗位线索':'已建档岗位'}</span><strong>{v5Metrics?discovered:jobs.length}</strong></div>
   <div><span>{v5Metrics?'已有报告企业':'已发现企业'}</span><strong>{employerCount}</strong></div>
   <div><span>已交付报告</span><strong>{ready.length}</strong></div>
  </div>
  <p className="hhba-rf-coverage-hint">{v5Metrics?
   <>V5 已记录 {discovered} 条候选岗位线索、研究轮次 {v5Rounds}，其中有 {companies.length} 家企业的完整报告可展开。独立检索来源总数未提供，不将其显示为零。</>:
   <>已记录 {employerCount} 家有具体岗位线索的企业，其中 {companies.length} 家有当前可展开的档案。企业名称和招聘详情仍需独立核验；检索网页数不是企业数，新增报告按匹配分从高到低展示。</>}</p>
  {employerGoal>0&&<section className="hhba-rf-employer-progress" aria-label="企业研究覆盖进度">
   <div className="hhba-rf-employer-progress-title"><strong>企业研究覆盖</strong><span>{employerCount} / {employerGoal} 家</span></div>
   <div className="hhba-rf-employer-progress-track" role="progressbar" aria-label="不同企业的具体岗位研究覆盖"
    aria-valuemin={0} aria-valuemax={employerGoal} aria-valuenow={Math.min(employerGoal,employerCount)}
    aria-valuetext={`已发现 ${employerCount} 家不同企业的岗位线索，研究目标 ${employerGoal} 家`}>
    <span style={{width:employerPercent+'%'}}/>
   </div>
   <small>此处统计有具体岗位线索的不同企业，不代表所有招聘与官方 JD 均已核验；不足时如实显示。</small>
  </section>}
  <div className="hhba-rf-current-activity" role="status">
   <span className={pending?'hhba-rf-live-indicator':'hhba-rf-idle-indicator'} aria-hidden="true"/>
   <div><strong>{pending?'当前真实研究动态':'最近研究状态'}</strong><p>{progressMessage}</p>
    {Number.isFinite(activity?.raw_results)&&<small>本次活动已记录检索结果：{activity?.raw_results}</small>}
   </div>
  </div>
  <h3 className="hhba-rf-section-label">可查看的研究阶段</h3>
  <div className="hhba-rf-stage-list">
   {stages.map((stage,index)=><section className="hhba-rf-stage-item" key={stage.id}>
    <button type="button" className="hhba-rf-stage-trigger" aria-expanded={openedStage===stage.id} aria-controls={'hhba-rf-stage-'+stage.id} onClick={()=>openStage(stage.id)}>
     <span className="hhba-rf-stage-number">0{index+1}</span>
     <span className="hhba-rf-stage-title"><strong>{stage.name}</strong><small>{stage.detail}</small></span>
     <span className="hhba-rf-stage-count">{stage.count} {stage.id==='profile'?'方向':stage.id==='sources'?'企业':stage.id==='jd'?'岗位':'份'}</span>
     <ChevronDown size={17} className={openedStage===stage.id?'hhba-rf-chevron-open':''} aria-hidden="true"/>
    </button>
    {openedStage===stage.id&&<div className="hhba-rf-stage-details" id={'hhba-rf-stage-'+stage.id}>
     {stage.id==='profile'&&(directions.length?<div className="hhba-rf-role-cloud">{directions.map((direction,i)=><span key={i}>{direction}</span>)}</div>:<p className="hhba-rf-research-copy">目前还没有可展示的职业方向，请在「职业画像」中查看简历分析状态。</p>)}
     {stage.id==='sources'&&<>
      <p className="hhba-rf-honest-note">{v5Metrics?
       <>V5 已记录研究轮次 {v5Rounds}、已实际研究岗位 {v5Reviewed}、候选线索 {discovered}；当前 {companies.length} 家企业具备完整报告。没有来源总量时不会虚构检索条数。</>:
       <>后台累计记录 {sourceCount} 条公开检索来源、{discovered} 条候选岗位线索；当前有 {companies.length} 家企业具备可查看的岗位档案。来源累计量不代表已经核验的企业数量。</>}</p>
      {companies.length?<div className="hhba-rf-company-list">{companies.map(company=><div key={company.key} className="hhba-rf-company-item">
       <button type="button" className="hhba-rf-company-trigger" aria-expanded={selectedCompany===company.key} onClick={()=>setSelectedCompany(current=>current===company.key?null:company.key)}>
        <span className="hhba-rf-company-icon"><BriefcaseBusiness size={17}/></span>
        <span><strong>{company.name}</strong><small>{company.jobs.length} 条已记录岗位 · {company.jobs.filter(hasReport).length} 份完整报告</small></span>
        <ChevronRight size={17} className={selectedCompany===company.key?'hhba-rf-chevron-open':''}/>
       </button>
       {selectedCompany===company.key&&<div className="hhba-rf-company-jobs">{company.jobs.map((job,i)=><details key={job.official_url||job.id||i} className="hhba-rf-job-item"><summary><span>{jobTitle(job)}</span><small>{stageLabel(job,hasReport(job),pending)}</small><ChevronDown size={15}/></summary><JobEvidence job={job} ready={hasReport(job)} pending={pending} onOpenReport={onOpenReport}/></details>)}</div>}
      </div>)}</div>:<p className="hhba-rf-research-copy">目前只有累计来源数字，后台尚未提供可展开的具体企业与岗位资料。</p>}
     </>}
     {stage.id==='jd'&&(jobs.length?<div className="hhba-rf-job-list"><p className="hhba-rf-honest-note">已确认 {verified.length} · 核验中 {verifying} · 待核验 {awaitingVerification} · AI 参考 {aiReferences}。AI 参考不等于官方 JD；不同状态不重复计数。</p>{jobs.map((job,i)=><details key={job.official_url||job.id||i} className="hhba-rf-job-item"><summary><span>{jobTitle(job)} · {plain(job.company)||'企业待确认'}</span><small>{stageLabel(job,hasReport(job),pending)}</small><ChevronDown size={15}/></summary><JobEvidence job={job} ready={hasReport(job)} pending={pending} onOpenReport={onOpenReport}/></details>)}</div>:<p className="hhba-rf-research-copy">尚未收到可以展开的岗位资料，系统不会自行编造 JD 内容。</p>)}
     {stage.id==='reports'&&(ready.length?<div className="hhba-rf-completed-reports">{ready.map(job=><button key={job.official_url} type="button" onClick={()=>onOpenReport(job.official_url)}><FileCheck2 size={16}/><span>{jobTitle(job)} · {plain(job.company)}</span><ArrowUpRight size={15}/></button>)}</div>:<p className="hhba-rf-research-copy">当前还没有完整匹配报告。后续每产生一份，就会自动加入「研究报告」页面。</p>)}
    </div>}
   </section>)}
  </div>
  <section className="hhba-rf-rounds-panel">
   <h3><Globe2 size={17}/> 实际检索轮次</h3>
   {rounds.length?<div className="hhba-rf-evidence-items">{rounds.map((round,i)=><details key={round.round+'-'+i} className="hhba-rf-expand-item">
    <summary><span>第 {round.round} 轮 · {Number.isFinite(round.cited_count)?round.cited_count:0} 条引用来源</span><small>新增候选 {Number.isFinite(round.added)?round.added:0}</small><ChevronDown size={16}/></summary>
    <div className="hhba-rf-expand-content">
     {Array.isArray(round.queries)&&round.queries.length?<><strong>实际研究检索词</strong><ul>{round.queries.filter(v=>plain(v)).map((q,j)=><li key={j}>{q}</li>)}</ul></>:<p>后台未提供本轮的逐条检索词。</p>}
     <p>本轮候选：{Number.isFinite(round.candidates)?round.candidates:0}；排除：{Number.isFinite(round.excluded_count)?round.excluded_count:0}。</p>
    </div>
   </details>)}</div>:<p className="hhba-rf-research-copy">暂未收到逐轮检索记录。研究进度以后台实际传回的数据为准。</p>}
  </section>
 </div>;
}
