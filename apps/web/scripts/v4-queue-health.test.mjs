import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {DatabaseSync} from 'node:sqlite';
import {readV4QueueHealth} from '../functions/_lib/v4-queue-health.js';
const sql=readFileSync(new URL('../d1/20261126_v4_job_work_queue.sql',import.meta.url),'utf8');
const now=Date.parse('2026-12-01T18:00:00Z');
test('V4 queue health distinguishes pending work, expired leases and stale rows without identifiers',async()=>{
 const db=new DatabaseSync(':memory:');db.exec(sql);
 const put=db.prepare('INSERT INTO hhba_v4_job_work_queue(task_key,generation,lane,job_key,revision,state,lease_owner,lease_until_ms,attempts,created_at_ms,updated_at_ms) VALUES(?,?,?,?,?,?,?,?,?,?,?)');
 const task='a'.repeat(64),revision='c'.repeat(64),job=i=>String(i).repeat(64);
 put.run(task,0,'verification',job(1),revision,'PENDING',null,0,0,now-200000000,now-200000000);
 put.run(task,0,'verification',job(2),revision,'LEASED','test-owner',now-1,1,now-200000000,now-100000000);
 put.run(task,0,'reporting',job(3),revision,'LEASED','test-owner',now+150000,1,now-10000000,now-10000);
 const cloud={
  prepare(statement){
   return {
    bind(...args){
     return {async all(){return {results:db.prepare(statement).all(...args)};}};
    }
   };
  }
 };
 const result=await readV4QueueHealth(cloud,{now});
 assert.equal(result.quality,'collected');
 assert.deepEqual(result.summary,{unfinished:3,duePending:1,expiredLeases:1,activeLeases:1,older24Hours:2,older48Hours:1});
 assert.equal(result.lanes[0].pending,1);
 assert.ok(!JSON.stringify(result).includes(task));
 assert.ok(!JSON.stringify(result).includes('test-owner'));
 assert.equal((await readV4QueueHealth(null,{now})).quality,'unavailable');
 db.close();
});
