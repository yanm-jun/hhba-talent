import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {DatabaseSync} from 'node:sqlite';
import {v5TaskHistoryPage} from '../functions/_lib/v5-store.js';
const schema=readFileSync(new URL('../d1/20261129_v5_backend.sql',import.meta.url),'utf8');
test('V5 temporary history keyset returns all 121 owner-scoped unexpired tasks',async()=>{
 const db=new DatabaseSync(':memory:');db.exec(schema);
 const owner='a'.repeat(64),other='b'.repeat(64),now=Date.parse('2026-12-01T12:00:00Z');
 const insert=db.prepare('INSERT INTO hhba_v5_tasks(task_id,owner_hash,state,phase,input_digest,created_at_ms,updated_at_ms,expires_at_ms) VALUES(?,?,?,?,?,?,?,?)');
 for(let i=0;i<121;i++){
  const id='aaaaaaaa-0000-4000-8000-'+i.toString(16).padStart(12,'0');
  insert.run(id,owner,'CANCELLED','CANCELLED','c'.repeat(64),now-1000-(i%7),now-1000,now+50000);
 }
 const foreignId='bbbbbbbb-0000-4000-8000-111111111111';
 insert.run(foreignId,other,'CANCELLED','CANCELLED','c'.repeat(64),now+500,now,now+50000);
 const expiredId='aaaaaaaa-0000-4000-8000-ffffffffffff';
 insert.run(expiredId,owner,'CANCELLED','CANCELLED','c'.repeat(64),now+900,now,now-1000);
 const env={HHBA_PNVS_AUTH_DB:{prepare(sql){return {bind(...args){return {async all(){return {results:db.prepare(sql).all(...args)};}};}};}}};
 let cursor=null,pages=0;const seen=new Set();
 do{
  const page=await v5TaskHistoryPage(env,owner,{cursor,now});
  for(const row of page.tasks){assert.ok(!seen.has(row.task_id));seen.add(row.task_id);}
  cursor=page.next_cursor;pages++;
 }while(cursor);
 assert.equal(pages,3);assert.equal(seen.size,121);
 assert.equal(seen.has(foreignId),false);assert.equal(seen.has(expiredId),false);
 await assert.rejects(()=>v5TaskHistoryPage(env,owner,{cursor:'bad',now}),e=>e.code==='V5_HISTORY_CURSOR_INVALID');
 db.close();
});
test('V5 history front-end retrieves complete pages instead of static 12 limit',()=>{
 const ui=readFileSync(new URL('../src/pages/V5TestPage.tsx',import.meta.url),'utf8');
 const client=readFileSync(new URL('../src/services/v5TaskHistory.ts',import.meta.url),'utf8');
 assert.ok(ui.includes('listAllV5TemporaryHistory()'));
 assert.ok(client.includes('next_cursor'));
 assert.ok(client.includes('seen.has(next)'));
 assert.ok(client.includes("Authorization:'Bearer '+token"));
});
