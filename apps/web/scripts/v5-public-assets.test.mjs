import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {DatabaseSync} from 'node:sqlite';
import {v5SaveDiscoveredPublicHints,v5RecordPublicSourceProbe,v5PublicAssetHints,
 v5PublicAssetStats,v5CountPublicHintReuse} from '../functions/_lib/v5-public-assets.js';
const v5Sql=readFileSync(new URL('../d1/20261201_v5_public_source_hints.sql',import.meta.url),'utf8');
const v4Sql=readFileSync(new URL('../d1/0090_v4_public_job_assets.sql',import.meta.url),'utf8');
function fixture(){
 const sqlite=new DatabaseSync(':memory:');
 sqlite.exec(v5Sql);sqlite.exec(v4Sql);
 const db={prepare:sql=>({bind:(...args)=>({
  all:async()=>({results:sqlite.prepare(sql).all(...args)}),
  first:async()=>sqlite.prepare(sql).get(...args),
  run:async()=>{const r=sqlite.prepare(sql).run(...args);return {success:true,meta:{changes:r.changes}};}
 })})};
 return {sqlite,env:{HHBA_V5_PUBLIC_ASSETS_ENABLED:'1',HHBA_JOB_JD_DB:db}};
}
const lead=(slug='one')=>({company:'模拟公开企业',title:'区域督导',location:'济南',
 source_url:'https://careers.example.cn/jobs/'+slug,
 source_snippet:'私密简历不得进入公共库，私人匹配分数95分'});
test('V5 public observations store ONLY canonical public job metadata, never CV or JD or private score',async()=>{
 const {sqlite,env}=fixture();
 const jobs=[lead(),lead(),{...lead('other'),source_url:'https://careers.example.cn/jobs/other?utm_source=ad'},
  {...lead('private'),source_url:'https://careers.example.cn/jobs/private?token=sensitive'},
  {...lead('board'),source_url:'https://www.linkedin.com/jobs/view/123'}];
 assert.equal(await v5SaveDiscoveredPublicHints(env,jobs),2);
 const rows=sqlite.prepare('SELECT * FROM hhba_v5_public_source_hints ORDER BY url').all();
 assert.equal(rows.length,2);
 assert.equal(rows[1].source_status,'UNVERIFIED');
 assert.equal(rows[1].checked_at,null);
 assert.equal(rows[1].observations,1);
 const serialized=JSON.stringify(rows);
 assert.doesNotMatch(serialized,/私密简历|私人匹配|utm_source|sensitive|linkedin|95分/);
 assert.equal(await v5SaveDiscoveredPublicHints(env,[lead()]),1);
 assert.equal(sqlite.prepare('SELECT observations FROM hhba_v5_public_source_hints WHERE url=?')
  .get(lead().source_url).observations,2);
 sqlite.close();
});
test('historical source hints are retained and retried; CLOSED cannot be silently reused',async()=>{
 const {sqlite,env}=fixture();
 const old=Date.parse('2025-01-01T00:00:00.000Z');
 await v5SaveDiscoveredPublicHints(env,[lead()],{now:old});
 let hits=await v5PublicAssetHints(env,{role_directions:['区域督导']},'区域督导');
 assert.equal(hits.length,1,'stale leads remain as candidates for a new live source probe');
 assert.equal(hits[0].evidence_origin,'PUBLIC_SOURCE_HINT');
 assert.match(hits[0].source_snippet,/重新核验/);
 assert.equal(await v5CountPublicHintReuse(env,hits),1);
 assert.equal(sqlite.prepare('SELECT reuse_count FROM hhba_v5_public_source_hints').get().reuse_count,1);
 await v5RecordPublicSourceProbe(env,lead(),'SOURCE_CLOSED');
 assert.deepEqual(await v5PublicAssetHints(env,null,'区域督导'),[]);
 await v5RecordPublicSourceProbe(env,lead(),'SOURCE_PAGE_REACHABLE_JD_UNCONFIRMED');
 hits=await v5PublicAssetHints(env,null,'区域督导');
 assert.equal(hits.length,1);
 assert.equal(sqlite.prepare('SELECT source_status FROM hhba_v5_public_source_hints').get().source_status,
  'REACHABLE_UNVERIFIED_JD','URL availability does not establish official job requirements');
 const stats=await v5PublicAssetStats(env);
 assert.equal(stats.observed,1);assert.equal(stats.reachableUnverified,1);
 assert.equal(stats.reuseCount,1);
 sqlite.close();
});
test('previously verified V4 official index is reusable after 24h, but V5 closure tombstones it',async()=>{
 const {sqlite,env}=fixture(),old='2026-10-01T00:00:00.000Z',j=lead('old-official');
 sqlite.prepare(`INSERT INTO hhba_v4_public_job_assets
  (url,company,title,location,kind,jd_version_id,checked_at) VALUES(?,?,?,?,'OFFICIAL',?,?)`)
  .run(j.source_url,j.company,j.title,j.location,'jd_'+('a'.repeat(32)),old);
 let hints=await v5PublicAssetHints(env,null,'区域督导');
 assert.equal(hints.length,1);assert.equal(hints[0].evidence_origin,'PUBLIC_OFFICIAL_ASSET_HINT');
 await v5RecordPublicSourceProbe(env,j,'SOURCE_CLOSED');
 hints=await v5PublicAssetHints(env,null,'区域督导');
 assert.equal(hints.length,0,'closed observations suppress old V4 official hints');
 const stats=await v5PublicAssetStats(env);
 assert.equal(stats.officialIndexed,1);assert.equal(stats.closed,1);
 sqlite.close();
});
test('public library is best effort when schema is missing or flag disabled',async()=>{
 const {sqlite,env}=fixture();
 sqlite.exec('DROP TABLE hhba_v5_public_source_hints;');
 assert.equal(await v5SaveDiscoveredPublicHints(env,[lead()]),0);
 assert.equal(await v5RecordPublicSourceProbe(env,lead(),'SOURCE_CLOSED'),false);
 assert.deepEqual(await v5PublicAssetHints(env,null,'区域督导'),[]);
 assert.equal((await v5PublicAssetStats(env)).observed,0);
 assert.equal(await v5SaveDiscoveredPublicHints({...env,HHBA_V5_PUBLIC_ASSETS_ENABLED:'0'},[lead()]),0);
 sqlite.close();
});


test('V4 public asset shortlist uses a read session while V5 closure state and tombstones stay on primary',async()=>{
 const sessionBookmarks=[],primaryQueries=[];
 const v4Row={url:'https://careers.example.cn/jobs/from-v4',company:'模拟公开企业',title:'区域督导',location:'济南',checked_at:'2026-12-08T00:00:00.000Z'};
 const v5Row={url:'https://careers.example.cn/jobs/from-v5',company:'另一家企业',title:'区域督导',location:'上海',source_status:'UNVERIFIED',last_seen_at:'2026-12-08T00:00:00.000Z'};
 const db={
  withSession(bookmark){
   sessionBookmarks.push(bookmark);
   return {prepare(sql){
    assert.match(sql,/FROM hhba_v4_public_job_assets/);
    return {bind(){return {async all(){return {results:[v4Row]};}};}};
   }};
  },
  prepare(sql){
   primaryQueries.push(sql);
   return {bind(){
    if(sql.includes('FROM hhba_v5_public_source_hints')&&sql.includes('source_status,checked_at,last_seen_at')){
     return {async all(){return {results:[v5Row]};}};
    }
    if(sql.includes("source_status='CLOSED' AND url IN")){
     return {async all(){return {results:[]};}};
    }
    throw Error('Unexpected primary query');
   }};
  }
 };
 const hints=await v5PublicAssetHints({HHBA_V5_PUBLIC_ASSETS_ENABLED:'1',HHBA_JOB_JD_DB:db},
  {role_directions:['区域督导']},'区域督导');
 assert.deepEqual(sessionBookmarks,['first-unconstrained']);
 assert.ok(primaryQueries.some(sql=>sql.includes('FROM hhba_v5_public_source_hints')));
 assert.ok(primaryQueries.some(sql=>sql.includes("source_status='CLOSED' AND url IN")));
 assert.ok(hints.some(x=>x.source_url===v4Row.url));
 assert.ok(hints.some(x=>x.source_url===v5Row.url));
});
