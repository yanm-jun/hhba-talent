import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
const page=fs.readFileSync(new URL('../src/pages/V5TestPage.tsx',import.meta.url),'utf8');
const classic=fs.readFileSync(new URL('../src/components/CandidateMatchNativeDialog.tsx',import.meta.url),'utf8');
test('public V5 is presented through actual V4 report-first dialog and original Word workflow',()=>{
 assert.match(page,/classicSkin&&taskId/);
 assert.match(page,/<CandidateMatchNativeDialog/);
 assert.match(page,/v5PresentationFromTask\(task\)/);
 assert.match(page,/sourceResume=\{classicWord\}/);
 assert.match(page,/onTerminate=\{\(\)=>\{void cancel\(false\);\}\}/);
 assert.match(classic,/<ReportFirstMatchExperience/);
 assert.match(classic,/<TargetedResumeOptimization/);
});
test('internal V5 diagnostics keeps old interface and public V5 retains backend SSE, archive and restore',()=>{
 assert.match(page,/window\.location\.pathname!=='\/candidate\/v5-test'/);
 for(const path of ["'/active'","'/archive'","'/start'","'/task?id='","'/cancel'"]){
  assert.ok(page.includes(path)||page.includes(path.slice(1,-1)),path);
 }
 assert.match(page,/\/api\/match-v5\/events/);
 assert.match(page,/listAllV5TemporaryHistory\(\)/);
 assert.match(page,/listAllV5Archives\(\)/);
});
test('V4 styled uploader preserves consent, task recovery and manual archive without extra checkbox',()=>{
 for(const item of ['hhba-v5-v4-surface','hhba-ai-drop','hhba-ai-submit','v5-saved-resume',
  'archive_consent:false','consent:true,recovery_consent:true']){
  assert.ok(page.includes(item),item);
 }
 assert.equal((page.match(/<label className="v5-consent">/g)||[]).length,1);
 assert.doesNotMatch(page,/archiveConsent|setArchiveConsent|可选：我单独授权/);
 assert.match(page, /\/archive','POST',\{task_id:taskId,archive_consent:true\}/);
 assert.doesNotMatch(page,/Math\.random\(/);
});

test('V5 classic report keeps deletion rights and unsaved Word draft navigation safeguards',()=>{
 assert.match(page,/onOptimizationDirtyChange=\{setWordDirty\}/);
 assert.match(page,/永久删除本次研究/);
 assert.match(page,/classicSkin\?wordDirty:openPanel==='optimize'&&wordDirty/);
 assert.match(page,/if\(!canLeaveWord\(\)\)return;\s*activateTask\(row.task_id\)/);
 assert.match(classic,/onOptimizationDirtyChange\?\.\(optimizationDirty\)/);
});
