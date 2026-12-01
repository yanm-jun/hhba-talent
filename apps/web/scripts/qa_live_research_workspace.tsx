/* Synthetic inputs strictly for browser QA of the REAL React research component.
 * Not part of production pages, not an AI data source.
 */
import {useState} from 'react';
import {createRoot} from 'react-dom/client';
import {ReportFirstMatchExperience} from '../src/components/ReportFirstMatchExperience';
import type {MatchProfile,MatchedJob,MatchResearchReport} from '../src/services/resumeMatch';
import '../src/styles.css';

const profile:MatchProfile={
 education:'本科',education_evidence:'简历：本科，工商管理专业',
 experience_years:3,experience_evidence:'简历：负责区域门店运营、团队协同和销售管理。',
 skills:[{name:'区域运营',evidence:'简历原文：完成多家门店经营复盘。'},{name:'数据分析',evidence:'简历原文：分析线索转化数据。'}],
 target_roles:['区域运营','门店管理'],warnings:[],summary:'简历记录区域运营及管理经历。',
 facts:[{id:'fact-1',kind:'work',quote:'负责门店经营管理，分析销售线索转化。'}]
};
const source=(index:number):MatchedJob=>({
 id:'qa-source-'+index,company:index===1?'QA汽车研究企业':'QA零售研究企业',
 title:index===1?'区域运营':'门店运营',title_zh:index===1?'区域运营专员':'门店运营主管',
 location:index===1?'济南':'青岛',
 official_url:'https://careers.qa-example.test/jobs/research-'+index,platform:'QA employer website',source:'QA synthetic UI fixture',
 remote:false,reference_score:0,matched:[],not_evidenced:[],needs_verification:[],requirements_basis:'QA 验收用例',
 reference_jd:'QA 岗位职责：执行区域业务运营管理，分析经营指标。',
 reference_jd_basis:'QA：由测试夹具直接提供，并非实际企业资料。',
 reference_jd_kind:'AI_GENERATED_REFERENCE',
 evidence_status:'PARTIAL_SOURCE',report_status:'RETRY_PENDING'
});
const complete=(job:MatchedJob):MatchedJob=>({
 ...job,source_type:'站外官方招聘',reference_jd_kind:undefined,
 jd_source_status:'VERIFIED_JD',source_status:'OFFICIAL_JD_VERIFIED',
 evidence_status:'VERIFIED_FULL_JD',evidence_excerpt:'QA 独立引用：负责门店业务管理。',
 score_evidence_status:'GROUNDED_JD_RESUME_QUOTES',
 curated_suitable:true,report_status:'COMPLETE',match_score:87,
 research_detail:{
  comparisons:[{requirement:'门店管理',resume_evidence:'经历包括多家门店复盘',status:'supported',analysis:'岗位职责与运营经历一致。'}],
  strengths:'执行能力',risks:'资历需核实',career_development:'可发展为区域经理',
  optimization_advice:'突出区域成果',competition:'岗位竞争待确认',score_explanation:'依据真实经历及可核验 JD 匹配。',
  extra_sections:[]
 }
});
function completeReference(job:MatchedJob):MatchedJob{
 return {...job,source_type:'站外官方招聘',curated_suitable:true,
  report_status:'COMPLETE',evidence_score_status:'AI_REFERENCE_JD_SCORED',match_score:82,
  research_detail:{
   comparisons:[{requirement:'门店运营',resume_evidence:'管理经营数据',status:'supported',analysis:'依据本人经历匹配。'}],
   strengths:'可迁移运营能力',risks:'需核实企业任职要求',career_development:'区域业务方向',
   optimization_advice:'突出真实的门店运营经历',competition:'待核实',
   score_explanation:'使用独立的参考 JD 和简历证据形成参考匹配分。',extra_sections:[]
  }};
}
function App(){
 const [step,setStep]=useState(0);
 const [openedOptimizer,setOpenedOptimizer]=useState('');
 const jobs=[source(1),...(step>0?[source(2)]:[])];
 const final=step>1?[complete(source(1)),completeReference(source(2))]:[];
 const report:MatchResearchReport={profile,rounds:[
  {round:1,queries:['QA 区域运营 官方岗位'],cited_count:7,candidates:1,added:1,excluded_count:0},
  ...(step>0?[{round:2,queries:['QA 门店运营 官网'],cited_count:17,candidates:2,added:1,excluded_count:1}]:[])
 ],excluded_count:step>0?1:0,discovered:jobs.length,search_source_count:step===0?7:24,final_target:2};
 return <main style={{maxWidth:1000,margin:'0 auto',padding:18,background:'#f7f8fb'}}>
  <button type="button" data-test-next onClick={()=>setStep(n=>Math.min(n+1,2))}>模拟后台提供新的研究成果（仅测试）</button>
  <span data-test-step style={{marginLeft:10}}>{step}</span>
  <span data-test-optimizer style={{marginLeft:10}}>{openedOptimizer}</span>
  <ReportFirstMatchExperience profile={profile} report={report} jobs={jobs} officialJobs={final}
   pending={step<2} progressStage={step<2?'researching':'writing'}
   activity={{stage:'researching',message:step>0?'QA 后台发现第二家企业':'QA 后台核验岗位来源',raw_results:step===0?7:24}}
   onOptimize={job=>setOpenedOptimizer(job.official_url+'|'+job.reference_jd_kind)}
   optimizationAvailable={true}/>
 </main>;
}
createRoot(document.getElementById('root')!).render(<App/>);
