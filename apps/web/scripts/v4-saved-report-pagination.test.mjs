import test from 'node:test';
import assert from 'node:assert/strict';
import {listSavedV4Reports} from '../functions/_lib/v4-saved-match-reports.js';
const owner='16600000001',other='16600000002',run='a'.repeat(64);
const records=Array.from({length:235},(_,i)=>({
 run_id:run,job_hash:i.toString(16).padStart(64,'0'),phone:owner,
 created_at:new Date(Date.UTC(2026,10,30,0,0,i)).toISOString(),
 updated_at:new Date(Date.UTC(2026,10,30,0,0,i)).toISOString(),
 resume_id:null,role_hint:'区域督导',report_rank:1,company:'测试公司',
 title:'区域督导',location:'济南',match_score:85
}));
function db() {
 return {
  prepare(sql) {
   return {
    bind(...args) {
     return {
      async all() {
       if(sql.includes('FROM hhba_v4_saved_report_view_state'))return {results:[]};
       if(!sql.includes('FROM hhba_v4_saved_match_reports WHERE phone=?'))throw Error('unknown SQL');
       let data=records.filter(x=>x.phone===args[0]);
       if(args.length>2) {
        const [,before,same,runId,sameRun,job]=args;
        data=data.filter(x=>x.created_at<before||x.created_at===same&&(
         x.run_id<runId||x.run_id===sameRun&&x.job_hash<job));
       }
       data.sort((a,b)=>b.created_at.localeCompare(a.created_at)||
        b.run_id.localeCompare(a.run_id)||b.job_hash.localeCompare(a.job_hash));
       return {results:data.slice(0,args.at(-1))};
      }
     };
    }
   };
  }
 };
}
test('keyset pagination reaches all old reports without cross-account history',async()=>{
 const database=db(),seen=new Set();let cursor=null,rounds=0;
 do{
  const page=await listSavedV4Reports(database,owner,{limit:100,cursor});
  assert.ok(page.length<=100);
  page.forEach(item=>{assert.equal(seen.has(item.id),false);seen.add(item.id);});
  const last=page.at(-1);
  cursor=page.length===100&&last?{created_at:last.created_at,run_id:last.run_id,job_hash:last.id.slice(65)}:null;
  rounds++;
 }while(cursor);
 assert.equal(rounds,3);assert.equal(seen.size,235);
 assert.deepEqual(await listSavedV4Reports(database,other,{limit:100}),[]);
});
