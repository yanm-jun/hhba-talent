import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const read=p=>readFileSync(new URL(p,import.meta.url),'utf8');

test('saved report folders are score ordered and never label a legacy >21 run as one bonus',()=>{
 const ui=read('../src/components/PrivateResumeMatchReports.tsx');
 assert.match(ui,/sortSavedReports\(items\)/);
 assert.match(ui,/Number\(b.match_score\)/);
 assert.match(ui,/n===21\?'21 \/ 20 份 · 超额加赠 1 份'/);
 assert.match(ui,/n>21\?n\+' 份已保存'/);
 assert.match(ui,/items.find\(x=>x.last_viewed\)\?\.id/);
 assert.match(ui,/selectedByRun\[runId\]/);
 assert.match(ui,/onSelected=\{opened=>setSelectedByRun/);
 assert.match(ui,/selected=\{\(selectedByRun\[runId\]/);
 assert.match(ui,/if\(onSelected\)onSelected\(false\)/);
 assert.match(ui,/if\(onSelected\)onSelected\(true\)/);
 assert.match(ui,/role="alert"[^\n]+onClick=\{\(\)=>void load\(\)\}/);
 assert.match(ui,/summary.last_viewed!==true/);
 assert.match(ui,/rememberSavedV4ReportView\(summary.id\)/);
});
test('21/20 animation requires durable owner-confirmed persisted results',()=>{
 const ui=read('../src/components/ReportFirstMatchExperience.tsx');
 const orb=read('../src/components/ResearchGlassOrb.tsx');
 const dialog=read('../src/components/CandidateMatchNativeDialog.tsx');
 assert.match(ui,/bonusComplete=bonusDelivered&&!pending&&!failed&&persistenceConfirmed/);
 assert.match(orb,/awaitingSave=bonus&&!pending&&!failed&&!persistenceConfirmed/);
 assert.match(dialog,/readCurrentSavedV4ReportStatus\(\)/);
 assert.match(dialog,/status.task_id===researchTaskId&&status.saved_count>=21/);
});
test('last viewed history and saved dossiers are account scoped and D1-backed',()=>{
 const api=read('../functions/api/match-history/[[path]].js');
 const archive=read('../functions/_lib/v4-saved-match-reports.js');
 const history=read('../src/components/CandidateMatchHistory.tsx');
 const migration=read('../d1/20261201_v4_saved_report_view_state.sql');
 assert.match(api,/route==='\/saved-reports\/view'/);
 assert.match(api,/route==='\/saved-reports\/status'/);
 assert.match(api,/SELECT COUNT\(\*\) AS n FROM hhba_v4_saved_match_reports WHERE phone=\? AND run_id=\?/);
 assert.match(archive,/WHERE phone=\? AND run_id=\? AND job_hash=\?/);
 assert.match(migration,/PRIMARY KEY\(phone,run_id\)/);
 assert.match(migration,/PRIMARY KEY\(phone,history_id\)/);
 assert.match(history,/rememberMatchHistoryView\(selected.id,index\)/);
});
