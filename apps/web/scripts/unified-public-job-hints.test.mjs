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
  run:async()=>{const result=db.prepare(sql).run(...args);return {success:true,meta:{changes:Number(result.changes)}};}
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

test('backfill older verified V4 URLs as unverified V5 hints without overriding CLOSED tombstones',async()=>{
 const {db,env}=setup();
 const historical='2025-01-01T00:00:00.000Z',old=lead('historical-public'),closed=lead('closed-public');
 for(const x of [old,closed]){
  db.prepare("INSERT INTO hhba_v4_public_job_assets(url,company,title,location,kind,jd_version_id,checked_at) VALUES(?,?,?,?,?,?,?)")
   .run(x.source_url,x.company,x.title,x.location,'OFFICIAL','jd_'+ 'a'.repeat(32),historical);
 }
 const reference=lead('reference-only');
 db.prepare("INSERT INTO hhba_v4_public_job_assets(url,company,title,location,kind,jd_version_id,checked_at) VALUES(?,?,?,?,?,?,?)")
  .run(reference.source_url,reference.company,reference.title,reference.location,'REFERENCE',null,historical);
 await v5RecordPublicSourceProbe(env,closed,'SOURCE_CLOSED',{now:Date.parse(historical)});
 const migration=readFileSync(new URL('../d1/20261201_v4_official_to_v5_public_hints.sql',import.meta.url),'utf8');
 db.exec(migration);
 const first=db.prepare('SELECT url,source_status,first_seen_at,observations FROM hhba_v5_public_source_hints ORDER BY url').all();
 assert.equal(first.length,2,'only verified official URL sources are imported');
 assert.equal(first.find(x=>x.url===old.source_url).source_status,'UNVERIFIED');
 assert.equal(first.find(x=>x.url===old.source_url).first_seen_at,historical,
  'historical citations cannot be presented as freshly observed in 2026');
 assert.equal(first.find(x=>x.url===closed.source_url).source_status,'CLOSED',
  'a closed posting must never be revived by migration');
 db.exec(migration);
 assert.deepEqual(db.prepare('SELECT url,source_status,first_seen_at,observations FROM hhba_v5_public_source_hints ORDER BY url').all(),first);
 const hints=await unifiedPublicJobHints(env,profile,'区域督导',{now:Date.parse('2026-12-01T00:00:00Z')});
 assert.ok(hints.some(x=>x.url===old.source_url),'long-term V5 reuse is available even after V4 24-hour TTL');
 assert.equal(hints.some(x=>x.url===closed.source_url),false);
 assert.equal(hints.some(x=>x.url===reference.source_url),false);
 db.close();
});

test('recent V4 official source cannot revive a V5-closed posting in shared V4 discovery',async()=>{
 const {db,env}=setup(),now=Date.now(),job=lead('closed-v4-recent');
 db.prepare("INSERT INTO hhba_v4_public_job_assets(url,company,title,location,kind,jd_version_id,checked_at) VALUES(?,?,?,?,?,?,?)")
  .run(job.source_url,job.company,job.title,job.location,'OFFICIAL','jd_'+ 'c'.repeat(32),new Date(now).toISOString());
 assert.ok((await unifiedPublicJobHints(env,profile,'区域督导',{now})).some(x=>x.url===job.source_url),
  'the V4 source exists prior to closure');
 await v5RecordPublicSourceProbe(env,job,'SOURCE_CLOSED',{now});
 const hidden=await unifiedPublicJobHints(env,profile,'区域督导',{now});
 assert.ok(!hidden.some(x=>x.url===job.source_url),'V5 CLOSED overrides a recently verified V4 cache');
 assert.equal(hidden.some(x=>x.source_status==='VERIFIED_JD'),false);
 db.close();
});
test('a failing tombstone lookup drops only unverified V4 shortcuts instead of aborting live discovery',async()=>{
 const {db,env}=setup(),job=lead('on-v4-but-db-error');
 db.prepare("INSERT INTO hhba_v4_public_job_assets(url,company,title,location,kind,jd_version_id,checked_at) VALUES(?,?,?,?,?,?,?)")
  .run(job.source_url,job.company,job.title,job.location,'OFFICIAL','jd_'+ 'e'.repeat(32),new Date().toISOString());
 const original=env.HHBA_JOB_JD_DB;
 env.HHBA_JOB_JD_DB={...original,prepare:sql=>{
  if(sql.includes("source_status='CLOSED' AND url IN"))throw Error('TOMBSTONE_READ_FAILED');
  return original.prepare(sql);
 }};
 const hints=await unifiedPublicJobHints(env,profile,'区域督导');
 assert.ok(!hints.some(x=>x.url===job.source_url));
 db.close();
});

test('reuse exposure count is zero for a missing or CLOSED public URL, even when UPDATE itself succeeds',async()=>{
 const {db,env}=setup(),j=lead('reuse-true'),missing=lead('not-in-public-catalog');
 await v5SaveDiscoveredPublicHints(env,[j]);
 const input=x=>[{source_url:x.source_url,evidence_origin:'PUBLIC_SOURCE_HINT'}];
 assert.equal(await v5CountPublicHintReuse(env,input(missing)),0,
  'successful SQL execution that updated zero rows is not reuse');
 assert.equal(await v5CountPublicHintReuse(env,input(j)),1);
 await v5RecordPublicSourceProbe(env,j,'SOURCE_CLOSED');
 assert.equal(await v5CountPublicHintReuse(env,input(j)),0,
  'a CLOSED URL cannot count as a new successful reuse');
 assert.equal(db.prepare('SELECT reuse_count FROM hhba_v5_public_source_hints WHERE url=?')
  .get(j.source_url).reuse_count,1);
 db.close();
});
