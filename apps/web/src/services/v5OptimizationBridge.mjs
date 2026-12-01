// V5 preserves the exact independently verified employer JD when evidence exists;
// otherwise it uses an explicitly labelled AI reference JD.
// Bridge only to the existing private-Word revision workflow; no scraping,
// invented JD evidence or score-uplift claims.
export function v5OptimizationJob(report){
 const url=new URL(report.source_url);
 if(url.protocol!=='https:'||!url.hostname.includes('.'))throw Error('V5_JOB_SOURCE_INVALID');
 const official=report.reference_jd_kind==='VERIFIED_OFFICIAL_JD'&&
  typeof report.jd_version_id==='string'&&typeof report.jd_sha256==='string';
 const comparisons=Array.isArray(report.comparisons)?report.comparisons:[];
 const req=status=>comparisons.filter(x=>x?.status===status)
  .map(x=>String(x.requirement||'').trim()).filter(Boolean);
 return {
  id:'v5-'+url.hostname+url.pathname,company:report.company,title:report.title,
  title_zh:report.title,location:report.location,official_url:url.href,
  platform:official?'独立核验企业岗位 JD':'独立岗位研究（官方要求未核验）',remote:false,
  reference_score:report.match_score,
  matched:req('MATCH'),not_evidenced:req('GAP'),
  needs_verification:req('PARTIAL'),
  requirements_basis:official?'企业官方 JD（独立核验存档；当前招聘状态以官网为准）':'AI 参考 JD：不是企业核实的岗位要求。',
  reference_jd:report.reference_jd,
  reference_jd_basis:official?'通过独立校验的官方 JD 原文，仅限优化真实经历，禁止虚构资格；具体投递条件应以官网当前内容为准。':'用户授权的 V5 匹配报告，仅用于本人核对并优化简历表达；不得把 AI 参考 JD 冒充企业招聘要求，也不得新增虚构经历。',
  reference_jd_kind:official?'VERIFIED_OFFICIAL_JD':'AI_GENERATED_REFERENCE',
  ...(official?{jd_version_id:report.jd_version_id,jd_sha256:report.jd_sha256}:{}),
  evidence_status:'INSUFFICIENT_EVIDENCE'
 };
}
export function emptyV5OptimizationProfile(job){
 return {education:null,education_evidence:null,experience_years:null,
  experience_evidence:null,skills:[],target_roles:[job.title],
  experiences:[],warnings:['使用当前本人保存的原 Word 作为修改依据，不能新增未经确认的经历。']};
}
