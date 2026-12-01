import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {DatabaseSync} from 'node:sqlite';
import {unifiedPublicJobHints} from '../functions/_lib/unified-public-job-hints.js';
import {v5SaveDiscoveredPublicHints,v5RecordPublicSourceProbe,v5CountPublicHintReuse} from '../functions/_lib/v5-public-assets.js';

const v4Sql=readFileSync(new URL('../d1/0090_v4_public_job_assets.sql',import.meta.url),'utf8');
const v5Sql=readFileSync(new URL('../d1/20261201_v5_public_source_hints.sql',import.meta.url),'utf8');
const profile={target_roles:['区域督导']};
const lead=(id)=>({company:'模拟企业',title:'区域督导',location:'济南',
 source_url:'https://careers.example.cn/jobs/'+id});
function setup(){
 const db=new DatabaseSync(':memory:');db.exec(v4Sql);db.exec(v5Sql);
 const api={prepare:sql=>({bind:(...args)=>({
  all:async()=>({results:db.prepare(sql).all(...args)}),
  first:async()=>db.prepare(sql).get(...args),
  run:async()=>{db.prepare(sql).run(...args);return {success:true};}
 })})};
 const env={HHBA_JOB_JD_DB:api,HHBA_V4_PUBLIC_ASSETS_ENABLED:'1',
  HHBA_V5_PUBLIC_ASSETS_ENABLED:'1',HHBA_JOB_JD_R2:{get:async()=>null,put:async()=>({})}};
 return {db,env};
}
test('production V4 consumes stale V4 official assets and V5 long-lived hints, but always requires live recheck',async()=>{
 const {db,env}=setup();
 db.prepare("INSERT INTO hhba_v4_public_job_assets(url,company,title,location,kind,jd_version_id,checked_at) VALUES(?,?,?,?,?,?,?)")
  .run(lead('prior').source_url,'模拟企业','区域督导','济南','OFFICIAL','jd_'+ 'a'.repeat(32),'2025-01-01T00:00:00.000Z');
 await v5SaveDiscoveredPublicHints(env,[lead('from-v5')],{now:Date.parse('2025-04-01')});
 const got=await unifiedPublicJobHints(env,profile,'区域督导');
 assert.equal(got.length,2);
 assert.ok(got.every(x=>x.requires_live_verification&&x.source_status==='HISTORICAL_RECHECK_REQUIRED'));
 assert.ok(got.every(x=>!('match_score' in x)&&!('resume_text' in x)));
 assert.ok(got.some(x=>x.url===lead('prior').source_url));
 await v5RecordPublicSourceProbe(env,lead('prior'),'SOURCE_CLOSED');
 const remaining=await unifiedPublicJobHints(env,profile,'区域督导');
 assert.ok(!remaining.some(x=>x.url===lead('prior').source_url));
 db.close();
});
test('recent V4 and V5 duplicate hints deduplicate without converting a historical clue into a verified vacancy',async()=>{
 const {db,env}=setup(),j=lead('same'),now=Date.now();
 db.prepare("INSERT INTO hhba_v4_public_job_assets(url,company,title,location,kind,jd_version_id,checked_at) VALUES(?,?,?,?,?,?,?)")
  .run(j.source_url,j.company,j.title,j.location,'OFFICIAL','jd_'+ 'b'.repeat(32),new Date(now).toISOString());
 await v5SaveDiscoveredPublicHints(env,[j],{now});
 const hints=await unifiedPublicJobHints(env,profile,'区域督导',{now});
 assert.equal(hints.length,1);
 assert.equal(hints[0].requires_live_verification,true);
 assert.equal(hints[0].material_kind,'OFFICIAL');
 db.close();
});
test('private URLs, job boards, applicants and unknown sources never enter unified prompt hints',async()=>{
 const {db,env}=setup();
 await v5SaveDiscoveredPublicHints(env,[
  {...lead('private'),source_url:'https://careers.example.cn/jobs/private?token=secret'},
  {...lead('board'),source_url:'https://www.linkedin.com/jobs/view/3'},
  lead('public')
 ]);
 const hints=await unifiedPublicJobHints(env,profile,'区域督导');
 assert.equal(hints.length,1);
 assert.doesNotMatch(JSON.stringify(hints),/token=|secret|linkedin|resume_text|private_score/);
 db.close();
});

test('V4 hint presentation counts only shared V5 public source use, with no applicant data',async()=>{
 const {db,env}=setup(),j=lead('reusable-'+Date.now());
 await v5SaveDiscoveredPublicHints(env,[j]);
 const hints=await unifiedPublicJobHints(env,profile,'区域督导');
 const v5=hints.filter(x=>x.material_kind==='PUBLIC_SOURCE_HINT');
 assert.ok(v5.length);
 const touched=await v5CountPublicHintReuse(env,v5.map(x=>({source_url:x.url,evidence_origin:'PUBLIC_SOURCE_HINT'})));
 assert.equal(touched,1);
 assert.equal(db.prepare('SELECT reuse_count FROM hhba_v5_public_source_hints WHERE url=?')
  .get(j.source_url).reuse_count,1);
 assert.equal(await v5CountPublicHintReuse(env,[{source_url:j.source_url,evidence_origin:'PERSONAL_MATCH_REPORT'}]),0);
 assert.equal(db.prepare('SELECT reuse_count FROM hhba_v5_public_source_hints WHERE url=?')
  .get(j.source_url).reuse_count,1);
 const route=readFileSync(new URL('../functions/api/match-v4/[[path]].js',import.meta.url),'utf8');
 const search=readFileSync(new URL('../functions/_lib/simple-match-v4.js',import.meta.url),'utf8');
 assert.match(route,/__v4TrackPublicHintViews=jobs=>/);
 assert.match(route,/waitUntil\(v5CountPublicHintReuse\(env,publicHints\)/);
 assert.match(search,/env.__v4TrackPublicHintViews\(catalogHints\)/);
 assert.doesNotMatch(JSON.stringify(v5),/resume_text|match_score|phone|user_id/);
 db.close();
});
