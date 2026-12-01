import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import {saveVerifiedJobJd,readJobJdById} from '../functions/_lib/job-jd-archive.js';
import {indexVerifiedPublicPosting} from '../functions/_lib/public-job-identity-registry.js';
import {v5BackfillPublicJdIdentities} from '../functions/_lib/v5-jd-backfill.js';
const schemas=['0027_job_jd_archive.sql','0028_public_ats_jd_versions.sql','20261201_public_job_identity_registry.sql'];
const SOURCE_URL='https://zhaopin.meituan.com/web/position/detail?jobUnionId=4885239249';
function fixture(){
 const sqlite=new DatabaseSync(':memory:');
 sqlite.exec('PRAGMA foreign_keys=ON;');
 for(const f of schemas)sqlite.exec(readFileSync(new URL('../d1/'+f,import.meta.url),'utf8'));
 const bucket=new Map();
 const db={prepare(sql){
  const stmt=sqlite.prepare(sql);
  const op=args=>({
   async first(){return stmt.get(...args)||null},
   async all(){return {results:stmt.all(...args)}},
   async run(){const r=stmt.run(...args);return {success:true,meta:{changes:Number(r.changes)}}}
  });
  return {bind(...args){return op(args)},first:()=>op([]).first(),all:()=>op([]).all()};
 },async batch(queries){
  sqlite.exec('BEGIN IMMEDIATE');
  try{const result=[];for(const query of queries)result.push(await query.run());sqlite.exec('COMMIT');return result}
  catch(e){sqlite.exec('ROLLBACK');throw e}
 }};
 const r2={async head(key){return bucket.has(key)?{key}:null},
  async put(key,value){bucket.set(key,String(value))},
  async get(key){return bucket.has(key)?{text:async()=>bucket.get(key)}:null}};
 return {env:{HHBA_JOB_JD_DB:db,HHBA_JOB_JD_R2:r2},sqlite,bucket};
}
function source(extra=''){
 const text=['岗位职责','负责连锁门店运营、销售指标分析与团队管理。',
  '推动一线员工培训、客户服务及跨部门协调。'+extra,'任职要求',
  '有门店管理及经营数据分析经验。','能够沟通区域渠道与门店负责人。'];
 return {canonical_url:SOURCE_URL,company:'美团',title:'区域运营督导',location:'济南',
  proof_method:'DIRECT_EMPLOYER_HTML_V1',content_status:'VERIFIED_SECTIONS',
  full_jd:text.join('\n'),sections:text.map((line,i)=>({
   id:'JD-'+String(i+1).padStart(3,'0'),kind:i<3?'responsibilities':'requirements',text:line}))};
}
test('historical immutable R2 JD is indexed at its REAL original verified date without claiming a live posting',async()=>{
 const {env,sqlite,bucket}=fixture();
 const then=new Date(Date.now()-8*86400000);
 const archived=await saveVerifiedJobJd(env,source(),{now:then});
 assert.equal(archived.fresh,false,'old JD cannot masquerade as current recruitment');
 assert.equal(sqlite.prepare('SELECT COUNT(*) n FROM hhba_public_posting_jd_versions').get().n,0);
 const result=await v5BackfillPublicJdIdentities(env,{limit:4});
 assert.deepEqual({scanned:result.scanned,indexed:result.indexed},{scanned:1,indexed:1});
 const posting=sqlite.prepare('SELECT * FROM hhba_public_posting_entities').get();
 const version=sqlite.prepare('SELECT * FROM hhba_public_posting_jd_versions').get();
 assert.equal(version.jd_version_id,archived.id);
 assert.equal(posting.last_verified_at,then.toISOString());
 assert.equal(version.last_verified_at,then.toISOString());
 assert.equal((await readJobJdById(env,archived.id)).fresh,false);
 assert.equal((await v5BackfillPublicJdIdentities(env,{limit:4})).scanned,0);
 assert.equal([...bucket.values()].some(value=>value.includes('PRIVATE_CV')),false);
 sqlite.close();
});
test('historical older version cannot overwrite a newer verified posting timestamp/title',async()=>{
 const {env,sqlite}=fixture();
 const before=new Date(Date.now()-8*86400000),after=new Date(Date.now()-2*86400000);
 const old=await saveVerifiedJobJd(env,source('旧政策'),{now:before});
 const fresh=await saveVerifiedJobJd(env,source('后来加入的职责'),{now:after});
 assert.notEqual(old.id,fresh.id);
 const identity=(version)=>({canonical_url:version.canonical_url,company:version.company,title:version.title,
  location:version.location,jd_version_id:version.id,source_confirmed:true,independently_read:true});
 assert.equal(await indexVerifiedPublicPosting(env,identity(fresh),{now:after.getTime()}),true);
 const backfill=await v5BackfillPublicJdIdentities(env,{limit:4});
 assert.equal(backfill.indexed,1);
 const posting=sqlite.prepare('SELECT * FROM hhba_public_posting_entities').get();
 assert.equal(posting.last_verified_at,after.toISOString());
 const oldRecord=sqlite.prepare('SELECT * FROM hhba_public_posting_jd_versions WHERE jd_version_id=?').get(old.id);
 assert.equal(oldRecord.last_verified_at,before.toISOString());
 assert.equal(sqlite.prepare('PRAGMA foreign_key_check').all().length,0);
 sqlite.close();
});
test('corrupted historical R2 archive must not acquire verified identity',async()=>{
 const {env,sqlite,bucket}=fixture();
 const archived=await saveVerifiedJobJd(env,source(),{now:new Date(Date.now()-5*86400000)});
 const row=sqlite.prepare('SELECT object_key FROM hhba_job_jd_versions WHERE id=?').get(archived.id);
 bucket.set(row.object_key,bucket.get(row.object_key).replace('门店运营','伪造运营'));
 const result=await v5BackfillPublicJdIdentities(env,{limit:2});
 assert.deepEqual({scanned:result.scanned,indexed:result.indexed},{scanned:1,indexed:0});
 assert.equal(sqlite.prepare('SELECT COUNT(*) n FROM hhba_public_posting_entities').get().n,0);
 sqlite.close();
});
