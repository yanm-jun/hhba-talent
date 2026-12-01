import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const page=readFileSync(new URL('../src/pages/V5TestPage.tsx',import.meta.url),'utf8');
const app=readFileSync(new URL('../src/main.tsx',import.meta.url),'utf8');
test('V5 is the main authenticated match route while old V4 remains available separately',()=>{
 assert.match(app,/route==='\/candidate\/v5-test'/);
 assert.match(app,/V5TestPage user=\{user\}/);
 assert.match(app,/route==='\/candidate\/match'/);
 assert.match(page,/getRealAuthToken\(\)/);
 assert.match(page,/!loggedIn/);
 assert.match(page,/\/api\/match-v5/);
 assert.match(page,/testsReady/);
 assert.match(page,/background_driver_ready/);
});
test('V5 test page uses consented resume processing and backend verified report counts, never mock numbers',()=>{
 assert.match(page,/consent:true,recovery_consent:true/);
 assert.match(page,/extractResumeTextLocally\(file\)/);
 assert.match(page,/redactResumeTextLocally\(text\)/);
 assert.match(page,/\/task\?id=/);
 assert.match(page,/qualified_reports/);
 assert.match(page,/reference_jd_kind|AI 参考 JD/);
 assert.match(page,/source_status/);
 assert.match(page,/source_url/);
 assert.match(page,/后台持续执行/);
 assert.match(page,/\/cancel/);
 assert.doesNotMatch(page,/Math\.random\(/);
});


test('V5 UI isolates a single navigable report, defers heavy analysis and retains consent',()=>{
 assert.match(page,/v5SelectedIndex\(reports,selectedReportId\)/);
 assert.match(page,/v5AdjacentJobUrl\(reports/);
 assert.match(page,/onTouchStart=/);
 assert.match(page,/onTouchEnd=\{onCardTouchEnd\}/);
 assert.match(page,/onKeyDown=\{keyboardNavigate\}/);
 assert.match(page,/openPanel==='research'/);
 assert.match(page,/openPanel==='optimize'/);
 assert.match(page,/fetchPrivateResumeForLocalReview\(item\)/);
 assert.match(page,/href="\/privacy"/);
 assert.match(page,/v5-candidate-workspace\.css/);
 assert.doesNotMatch(page,/setPosition\(/);
 assert.doesNotMatch(page,/Math\.random\(/);
});

test('V5 service degradation does not gate saved reports behind provider readiness',()=>{
 assert.match(page,/!loggedIn\?<section/);
 assert.match(page,/!testsReady\?<section className="v5-service-banner"/);
 assert.doesNotMatch(page,/!testsReady\?<section className="v5-panel v5-upload-panel"/);
 assert.match(page,/Promise\.allSettled\(/);
 assert.match(page,/setArchives\(archiveResult.value\|\|\[\]\)/);
  assert.match(page,/listAllV5Archives\(\)/);
  const loader=readFileSync(new URL('../src/services/v5Archives.ts',import.meta.url),'utf8');
  assert.match(loader,/next_cursor/);
 assert.match(page,/disabled=\{busy\|\|!testsReady\|\|!consent/);
});
test('V5 protects Word drafts and async task switching and keeps editor lazy',()=>{
 assert.match(page,/const canLeaveWord=/);
 assert.match(page,/onDraftDirtyChange=\{setWordDirty\}/);
 assert.match(page,/if\(!canLeaveWord\(\)\)return/);
 assert.match(page,/currentTaskIdRef.current!==id/);
 assert.match(page,/activateTask\(row.task_id\)/);
 assert.match(page,/lazy\(\(\)=>import\('/);
 assert.match(page,/<Suspense fallback=/);
 assert.match(page,/v5-report-focus-title/);
});
test('V5 gives candidates readable reports, truthful saved status and visible progress',()=>{
 assert.match(page,/rawReports\.length>1/);
 assert.match(page,/按岗位、企业或城市筛选/);
 assert.match(page,/newReportCount>0/);
 assert.match(page,/journal\.length>0/);
 assert.match(page,/task\?\.research_journal/);
 assert.match(page,/已临时保存/);
 assert.match(page,/已长期归档/);
 assert.match(page,/核对本次识别到的简历内容/);
 assert.match(page,/role="alert"/);
 assert.doesNotMatch(page,/Math\.random\(/);
});

const restoredCss=readFileSync(new URL('../src/styles/v5-legacy-20261124.css',import.meta.url),'utf8');
test('V5 restores the user-confirmed 2026-11-24 HHBA candidate matching visual layout',()=>{
 assert.match(page,/上传简历，寻找合适岗位。/);
 assert.match(page,/汇方职场 · HHBA · AI JOB MATCH/);
 assert.match(page,/1\. 上传简历/);
 assert.match(page,/只需三步/);
 assert.match(page,/从「我的简历」中选择/);
 assert.match(page,/点击选择文件，或将简历拖到这里/);
 assert.ok(page.indexOf('v5-saved-resume')<page.indexOf('v5-dropzone'),'saved resume chooser must precede upload');
 assert.match(page,/v5-legacy-20261124\.css/);
 assert.match(restoredCss,/#102A5A/);
 assert.match(restoredCss,/#125EBC/);
 assert.match(restoredCss,/#F7F9FD/);
 assert.match(restoredCss,/270px/);
 assert.match(restoredCss,/@media\(max-width:800px\)/);
 assert.match(page,/const loadFile=async\(file:File\)/);
 assert.match(page,/onDrop=\{event=>/);
});
test('V5 historical style restoration must not rewrite backend contracts or remove protections',()=>{
 assert.match(page,/\/api\/match-v5/);
 assert.match(page,/consent:true,recovery_consent:true/);
 assert.match(page,/archive/);
 assert.match(page,/onDraftDirtyChange=\{setWordDirty\}/);
 assert.match(page,/currentTaskIdRef.current!==id/);
 assert.match(page,/v5SelectedIndex\(reports,selectedReportId\)/);
});

test('V5 active research restores the Nov 24 quiet progress panel and accurate stage reporting',()=>{
 assert.match(page,/v5-classic-research-heading/);
 assert.match(page,/v5-classic-research-steps/);
 assert.match(page,/v5-classic-research-now/);
 assert.match(page,/v5-classic-research-output/);
 assert.match(page,/v5-classic-research-footer/);
 assert.match(page,/milestones\.map/);
 assert.match(page,/v5EventText\(task\.last_event\)/);
 assert.match(page,/aria-valuenow=\{task\?count:undefined\}/);
 assert.match(page,/width:completion\+'%'/);
 assert.match(page,/已发现岗位 <strong>\{task\?\.candidates_found\|\|0\}/);
 assert.match(page,/onClick=\{\(\)=>\{void cancel\(\);\}\}/);
 assert.match(page,/onClick=\{\(\)=>\{void remove\(\);\}\}/);
 assert.doesNotMatch(page,/className="v5-progress-head"/);
 assert.match(restoredCss,/v5-classic-research-steps/);
 assert.match(restoredCss,/v5-classic-research-now/);
 assert.match(restoredCss,/#eef5ff/);
 assert.match(restoredCss,/@media\(max-width:600px\)/);
});

test('V5 default workspace reuses the confirmed Siri orb and three honest study stages',()=>{
 const orb=readFileSync(new URL('../src/components/HHBASiriReferenceOrb.tsx',import.meta.url),'utf8');
 assert.match(page,/HHBASiriReferenceOrb/);
 for(const label of ['职业画像','机会探索','研究报告'])assert.ok(page.includes(label));
 assert.match(page,/career_profile/);
 assert.match(page,/research_journal/);
 assert.match(page,/setV5View\('reports'\)/);
 assert.match(orb,/data-glow="off"/);
 assert.match(orb,/is-report-delivered/);
 assert.match(page,/v5-p1-experience\.css/);
});
test('history deep links restore same V5 task or permanent archive without new AI request',()=>{
 const history=readFileSync(new URL('../src/components/CandidateMatchHistory.tsx',import.meta.url),'utf8');
 assert.match(history,/listAllV5TemporaryHistory/);
 assert.match(history,/candidate\/account\/match\?task=/);
 assert.match(history,/candidate\/account\/match\?archive=/);
 assert.match(page,/get\('task'\)/);
 assert.match(page,/get\('archive'\)/);
});
