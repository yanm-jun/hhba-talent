import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import {v5ArchivePage} from '../functions/_lib/v5-archive.js';
const v1=readFileSync(new URL('../d1/20261130_v5_report_archive.sql',import.meta.url),'utf8'),
 v2=readFileSync(new URL('../d1/20261201_v5_archive_unlimited_count.sql',import.meta.url),'utf8');
test('keyset archived report pagination returns all 121 rows and cannot leak another owner',async()=>{
 const db=new DatabaseSync(':memory:');db.exec(v1);db.exec(v2);
 const owner='a'.repeat(64),other='b'.repeat(64);
 const insert=db.prepare('INSERT INTO hhba_v5_report_archives_v2(task_id,owner_hash,snapshot_key,report_count,archived_at_ms) VALUES(?,?,?,?,?)');
 for(let i=0;i<121;i++){
  const id='12345678-1111-4111-8111-'+i.toString(16).padStart(12,'0');
  insert.run(id,owner,'v5-report-archives/'+id,21,1764600000000+(i%7));
 }
 const extra='12345678-1111-4111-8111-ffffffffffff';
 insert.run(extra,other,'v5-report-archives/'+extra,1,1764600000009);
 const cloud={HHBA_PNVS_AUTH_DB:{prepare(sql){return {bind(...params){return {async all(){return {results:db.prepare(sql).all(...params)}}}}}}}};
 const all=[],seen=new Set();let cursor=null,pages=0;
 do{
  const result=await v5ArchivePage(cloud,owner,{cursor});
  for(const row of result.archives){assert.ok(!seen.has(row.task_id));seen.add(row.task_id);all.push(row);}
  pages++;cursor=result.next_cursor;
 }while(cursor);
 assert.equal(all.length,121);assert.equal(pages,3);assert.equal(all.every(x=>x.report_count===21),true);
 assert.equal(all.some(x=>x.task_id===extra),false);
 await assert.rejects(()=>v5ArchivePage(cloud,owner,{cursor:'bad'}),e=>e.code==='V5_ARCHIVE_CURSOR_INVALID');
 db.close();
});
