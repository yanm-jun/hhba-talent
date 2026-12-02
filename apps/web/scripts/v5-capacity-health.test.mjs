import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import {readV5CapacityHealth} from '../functions/_lib/v5-capacity-health.js';
const sql=readFileSync(new URL('../d1/20261202_v5_global_admission.sql',import.meta.url),'utf8');
function fixture(){
 const sqlite=new DatabaseSync(':memory:');sqlite.exec(sql);
 const db={prepare(q){return {bind(...args){return {async first(){return sqlite.prepare(q).get(...args)}}}}}};
 const env={HHBA_V5_ADMISSION_ENABLED:'1',HHBA_V5_GLOBAL_ACTIVE_LIMIT:'2'};
 return {sqlite,db,env};
}
test('admin observes real capacity without exposing user or task identities',async()=>{
 const {sqlite,db,env}=fixture();
 sqlite.prepare('UPDATE hhba_v5_admission_slots SET task_id=?,lease_owner=?,lease_until_ms=? WHERE slot_id=1')
  .run('private-task','private-lease',2000);
 sqlite.prepare('UPDATE hhba_v5_admission_slots SET task_id=?,lease_owner=?,lease_until_ms=? WHERE slot_id=3')
  .run('old-task','old-lease',500);
 const r=await readV5CapacityHealth(db,env,{now:1000});
 assert.equal(r.quality,'collected');
 assert.equal(r.configuredLimit,2);
 assert.equal(r.activeSlots,1);
 assert.equal(r.expiredSlots,1);
 assert.equal(r.remainingSlots,1);
 assert.equal(r.saturated,false);
 assert.equal(JSON.stringify(r).includes('private-task'),false);
 sqlite.close();
});
test('disabled flags do not pretend an admission cap is active',async()=>{
 const {sqlite,db,env}=fixture();delete env.HHBA_V5_ADMISSION_ENABLED;
 const r=await readV5CapacityHealth(db,env,{now:1000});
 assert.equal(r.quality,'collected');
 assert.equal(r.enabled,false);
 assert.equal(r.configuredLimit,null);
 assert.equal(r.saturated,null);
 sqlite.close();
});
test('missing D1 schema and bad configuration are visible, not invented zeroes',async()=>{
 const {sqlite,db,env}=fixture();env.HHBA_V5_GLOBAL_ACTIVE_LIMIT='bad';
 assert.equal((await readV5CapacityHealth(db,env,{now:1000})).quality,'invalid_configuration');
 assert.equal((await readV5CapacityHealth(null,env)).quality,'unavailable');
 sqlite.close();
});
