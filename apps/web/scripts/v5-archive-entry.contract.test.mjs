import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const history=readFileSync(new URL('../src/components/CandidateMatchHistory.tsx',import.meta.url),'utf8');
const v5=readFileSync(new URL('../src/pages/V5TestPage.tsx',import.meta.url),'utf8');
test('V5 history archive list requires bearer and cannot block V4 archive',()=>{
 const service=readFileSync(new URL('../src/services/v5Archives.ts',import.meta.url),'utf8');
 assert.ok(service.includes("'/api/match-v5/archives'"));
 assert.ok(service.includes("Authorization:'Bearer '+token"));
 assert.ok(history.includes("Promise.allSettled([listMatchHistory(),listPrivateV5Archives(),listAllV5TemporaryHistory()])"));
 assert.ok(history.includes("candidate/account/match?task="));
 assert.ok(history.includes("candidate/account/match?archive="));
 assert.ok(service.includes('next_cursor'));
 assert.ok(service.includes('seen.has(next)'));
 assert.ok(service.includes('encodeURIComponent(cursor)'));
 assert.ok(history.includes("encodeURIComponent(row.task_id)"));
});
test('V5 archive link requires the archive id be in owner-visible index',()=>{
 assert.ok(v5.includes("requestedArchive=new URLSearchParams"));
 assert.ok(v5.includes(".some(a=>a.task_id===requestedArchive)"));
 assert.ok(v5.includes("if(!known)"));
 assert.ok(v5.includes("status:'ARCHIVED'"));
});

test('auto-archive consent is not misrepresented for a reused active task',()=>{
 const api=readFileSync(new URL('../functions/api/match-v5/[[path]].js',import.meta.url),'utf8');
 const core=readFileSync(new URL('../functions/_lib/v5-core.js',import.meta.url),'utf8');
 assert.ok(api.includes('auto_archive_authorized:saved.auto_archive_consent===true'));
 assert.ok(api.includes('auto_archive_authorized:state.auto_archive_consent===true'));
 assert.ok(core.includes('archive_autosave_enabled:state.auto_archive_consent===true'));
 // The current page explicitly sends archive_consent:false on /start and
 // reflects only backend-confirmed authorization; it never infers consent locally.
 assert.ok(v5.includes('archive_consent:false'));
 assert.ok(v5.includes('auto_archive_authorized?:boolean'));
 assert.ok(v5.includes('if(stopped.auto_archive_saved)'));
 assert.ok(v5.includes("task?.archive_autosave_enabled&&task?.status==='COMPLETE'"));
 assert.ok(v5.includes("!['COMPLETE','CANCELLED'].includes(task?.status||'')"));
 assert.ok(v5.includes("window.setTimeout(()=>{void sync();},6000)"));
});
