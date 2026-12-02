import test from 'node:test';
import assert from 'node:assert/strict';
import {v5ReportToV4,v5PresentationFromTask} from '../src/services/v5V4Presentation.mjs';
import {readableMatchReport,isVerifiedMatchReport} from '../src/services/verifiedMatchPresentation.mjs';
const sample={company:'企业A',title:'区域督导',location:'济南',source_url:'https://jobs.example.com/job/123',
 reference_jd:'职责：门店数据分析与区域巡检。',reference_disclaimer:'仅供参考',
 reference_jd_kind:'AI_GENERATED_REFERENCE',match_score:85,reason:'具备门店运营经验',
 comparisons:[{requirement:'零售运营',resume_evidence:'负责门店督导',analysis:'经历符合',status:'MATCH'}],
 strengths:['有门店经验'],gaps:['需补充英语'],advice:['突出运营成果']};
test('V5 AI reference uses exact V4 complete-card design without claiming official verification',()=>{
 const item=v5ReportToV4(sample);
 assert.ok(item);assert.equal(item.reference_jd_kind,'AI_GENERATED_REFERENCE');
 assert.equal(isVerifiedMatchReport(item),false);
 assert.equal(readableMatchReport(item)?.match_score,85);
 assert.equal(item.research_detail.comparisons[0].status,'supported');
});
test('independently verified official JD preserves proof and can display as verified',()=>{
 const item=v5ReportToV4({...sample,reference_jd_kind:'VERIFIED_OFFICIAL_JD',
  jd_version_id:'jd-1',jd_sha256:'ff'.repeat(32)});
 assert.ok(item);assert.equal(item.jd_version_id,'jd-1');
 assert.equal(item.evidence_status,'VERIFIED_FULL_JD');
 assert.equal(isVerifiedMatchReport(item),true);
 assert.equal(item.reference_jd_kind,undefined);
});
test('reject non-HTTPS sources, invalid scores and ungrounded incomplete reports',()=>{
 assert.equal(v5ReportToV4({...sample,source_url:'javascript:alert(1)'}),null);
 assert.equal(v5ReportToV4({...sample,match_score:200}),null);
 assert.equal(v5ReportToV4({...sample,comparisons:[]}),null);
 assert.equal(v5ReportToV4({...sample,reference_jd:''}),null);
});
test('only persistently completed V5 reports enter V4 cards, counts are not invented',()=>{
 const task=v5PresentationFromTask({status:'RUNNING',stage:'SEARCH',target:20,
  candidates_found:17,reports:[sample,{...sample,source_url:'http://unverified.example.com/job'}],
  career_profile:{career_summary:'运营背景',skills:['督导'],role_directions:['运营']}});
 assert.equal(task.jobs.length,1);assert.equal(task.omitted,1);
 assert.equal(task.researchReport.discovered,17);assert.equal(task.researchReport.final_target,20);
 assert.equal(task.progressStage,'searching');
 assert.equal(task.profile.summary,'运营背景');
});

test('a valid V5 report without career profile still allows original Word optimization safely',()=>{
 const result=v5PresentationFromTask({status:'COMPLETE',stage:'COMPLETE',reports:[sample],qualified_reports:1});
 assert.ok(result.profile);
 assert.deepEqual(result.profile.skills,[]);
 assert.equal(result.profile.experience_years,null);
 assert.deepEqual(result.profile.target_roles,['区域督导']);
});

test('V5 opportunity panel receives actual reviewed-job and round counters without invented source totals',()=>{
 const result=v5PresentationFromTask({status:'RUNNING',stage:'SEARCH',target:20,
  candidates_found:17,jobs_reviewed:8,search_rounds:3,public_assets_reused:2,reports:[sample]});
 assert.deepEqual(result.researchReport.v5_metrics,{jobs_reviewed:8,search_rounds:3,public_assets_reused:2});
 assert.equal(result.researchReport.search_source_count,undefined);
 assert.equal(result.researchReport.research_goal,undefined);
});
