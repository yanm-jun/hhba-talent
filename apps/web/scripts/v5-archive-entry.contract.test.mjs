import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const history=readFileSync(new URL('../src/components/CandidateMatchHistory.tsx',import.meta.url),'utf8');
const v5=readFileSync(new URL('../src/pages/V5TestPage.tsx',import.meta.url),'utf8');
test('V5 history archive list requires bearer and cannot block V4 archive',()=>{
 assert.ok(history.includes("fetch('/api/match-v5/archives'"));
 assert.ok(history.includes("Authorization:'Bearer '+token"));
 assert.ok(history.includes("Promise.allSettled([listMatchHistory(),listPrivateV5Archives()])"));
 assert.ok(history.includes("encodeURIComponent(row.task_id)"));
});
test('V5 archive link requires the archive id be in owner-visible index',()=>{
 assert.ok(v5.includes("requestedArchive=new URLSearchParams"));
 assert.ok(v5.includes(".some(a=>a.task_id===requestedArchive)"));
 assert.ok(v5.includes("if(!known)"));
 assert.ok(v5.includes("status:'ARCHIVED'"));
});
