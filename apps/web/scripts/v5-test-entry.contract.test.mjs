import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const page=readFileSync(new URL('../src/pages/V5TestPage.tsx',import.meta.url),'utf8');
const app=readFileSync(new URL('../src/main.tsx',import.meta.url),'utf8');
test('V5 user pilot has separate authenticated route and does not silently replace V4 matching',()=>{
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
