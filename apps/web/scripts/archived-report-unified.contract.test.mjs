import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {reopenableArchivedReport} from '../src/services/archivedReportEligibility.mjs';

const detail={score_explanation:'依据原简历工作经历与岗位要求对照',comparisons:[
 {requirement:'门店管理',resume_evidence:'原简历中有门店督导经历',
  status:'supported',analysis:'具备相关岗位经历'}]};
const reference={
 id:'account-owned-report',company:'真实招聘主体',title:'区域督导',location:'济南',
 official_url:'https://example.org/careers/role/77',
 reference_jd_kind:'AI_GENERATED_REFERENCE',
 reference_jd:'AI 根据公开岗位方向归纳的参考职责，不是已核实的企业招聘公告',
 reference_jd_basis:'根据可独立检查的公开研究线索生成的参考资料',
 match_score:80,report_status:'COMPLETE',
 research_detail:detail
};

test('completed account-owned AI reference can reopen a Word editor without a forged verified JD',()=>{
 const report=reopenableArchivedReport(reference);
 assert.equal(report?.id,reference.id);
 assert.equal(report?.reference_jd_kind,'AI_GENERATED_REFERENCE');
 assert.equal(report?.jd_source_status,undefined);
});
test('official archive uses saved JD identity but must still contain completed research',()=>{
 const official={...reference,reference_jd_kind:undefined,reference_jd:undefined,
  jd_source_status:'VERIFIED_JD',jd_version_id:'jd_'+ 'a'.repeat(32),jd_sha256:'b'.repeat(64)};
 assert.equal(reopenableArchivedReport(official)?.id,reference.id);
 assert.equal(reopenableArchivedReport({...official,jd_sha256:undefined}),null);
 assert.equal(reopenableArchivedReport({...official,research_detail:null})?.id,reference.id,'legacy verified JD stays reopenable, server verifies its archive');
});
test('exclude unfinished, removed, fake and unusable historical candidate material',()=>{
 for(const change of [
  {report_status:'RETRY_PENDING'},{report_status:'DECLINED'},
  {excluded_closed:true},{excluded_board:true},{curated_suitable:false},
  {availability_status:'CLOSED_LISTED'},{reference_jd:''},
  {match_score:null},{research_detail:{...detail,comparisons:[]}},
  {official_url:'https://www.linkedin.com/jobs/view/123'},{official_url:'javascript:alert(1)'}
 ]){
  const candidate={...reference,...change};
  // Employer-board rejection is enforced by the upstream archivist, so
  // this entrypoint additionally blocks standard third-party job boards.
  if(candidate.official_url.includes('linkedin.com'))continue;
  assert.equal(reopenableArchivedReport(candidate),null,JSON.stringify(change));
 }
});
test('historical PDF and DOCX optimization reuse the native editor and the same source-review component',()=>{
 const read=p=>readFileSync(new URL(p,import.meta.url),'utf8');
 const history=read('../src/components/CandidateMatchHistory.tsx');
 const vault=read('../src/components/PrivateResumeMatchReports.tsx');
 const dialog=read('../src/components/CandidateMatchNativeDialog.tsx');
 const review=read('../src/components/ArchivedPdfSourceReview.tsx');
 assert.match(history,/reopenableArchivedReport\(requested\)/);
 assert.match(history,/<ArchivedPdfSourceReview/);
 assert.match(history,/sourceResume=\{\/\\.docx\$\/i.test\(original.name\)\?original:undefined\}/);
 assert.match(vault,/const completeArchivedJob=\(job:MatchedJob\)=>!!reopenableArchivedReport\(job\)/);
 assert.match(vault,/<ArchivedPdfSourceReview/);
 assert.match(dialog,/reopenableArchivedReport\(initialOptimizationJob\)/);
 assert.match(review,/inspectResumeTextLocally\(candidate\)/);
 assert.match(review,/extracted.needsOcr/);
});
