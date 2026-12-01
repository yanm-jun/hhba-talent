import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import {indexVerifiedPublicPosting,publicPostingIdentityRecords,publicJobIdentityStats}
 from '../functions/_lib/public-job-identity-registry.js';
const schema=readFileSync(new URL('../d1/20261201_public_job_identity_registry.sql',import.meta.url),'utf8');
function fixture(){
 const raw=new DatabaseSync(':memory:');raw.exec(schema);
 const db={
  prepare(sql){return {bind(...args){return {
   run:async()=>{const r=raw.prepare(sql).run(...args);return {success:true,meta:{changes:Number(r.changes)}}},
   first:async()=>raw.prepare(sql).get(...args)
  }},first:async()=>raw.prepare(sql).get()}},
  async batch(statements){
   raw.exec('BEGIN IMMEDIATE');
   try{
    const results=[];for(const s of statements)results.push(await s.run());
    raw.exec('COMMIT');return results;
   }catch(e){raw.exec('ROLLBACK');throw e}
  }
 };
 return {raw,env:{HHBA_JOB_JD_DB:db}};
}
const version='jd_'+ 'a'.repeat(32);
const record=(id='A',jd=version)=>({
 company:'真实雇主集团（中国）',title:'区域督导',location:'济南',
 canonical_url:'https://jobs.example.org/careers/requisition/'+id,
 jd_version_id:jd,source_confirmed:true,independently_read:true,
 // Never persist personal material. The registry receives only public keys.
 candidate_resume:'PRIVATE_CV_MUST_NOT_ENTER_SHARED_DATA',
 match_score:96,full_jd:'FULL_JD_NOT_STORED_IN_IDENTITY_TABLE'
});
test('same employer, independent same-title requisitions and distinct JD versions retain separate public identities',async()=>{
 const {raw,env}=fixture();
 assert.equal(await indexVerifiedPublicPosting(env,record('A')),true);
 assert.equal(await indexVerifiedPublicPosting(env,record('B')),true);
 assert.equal(await indexVerifiedPublicPosting(env,record('A','jd_'+ 'b'.repeat(32))),true);
 const stats=await publicJobIdentityStats(env);
 assert.equal(stats.quality,'collected');
 assert.equal(stats.employerLabels,1);
 assert.equal(stats.independentPostings,2);
 assert.equal(stats.verifiedJdVersions,3);
 const postingRows=raw.prepare('SELECT posting_id,canonical_url FROM hhba_public_posting_entities ORDER BY canonical_url').all();
 assert.notEqual(postingRows[0].posting_id,postingRows[1].posting_id);
 const body=JSON.stringify(raw.prepare('SELECT * FROM hhba_public_posting_entities').all());
 assert.doesNotMatch(body,/PRIVATE_CV|match_score|FULL_JD|candidate_resume/);
 assert.equal(raw.prepare('PRAGMA foreign_key_check').all().length,0);
 raw.close();
});
test('public identity uses source evidence and refuses unverified reference JDs and unsafe URLs',async()=>{
 const {raw,env}=fixture();
 for(const candidate of [
  {...record('C'),source_confirmed:false},
  {...record('D'),independently_read:false},
  {...record('E'),jd_version_id:'AI_REFERENCE'},
  {...record('F'),canonical_url:'http://jobs.example.org/job/F'},
  {...record('G'),canonical_url:'https://jobs.example.org/job/G?token=personal'},
  {...record('H'),company:''}
 ]){
  assert.equal(await publicPostingIdentityRecords(candidate),null);
  assert.equal(await indexVerifiedPublicPosting(env,candidate),false);
 }
 assert.equal(raw.prepare('SELECT COUNT(*) n FROM hhba_public_posting_entities').get().n,0);
 raw.close();
});
test('public stable IDs normalize punctuation but never guess conglomerate legal relationships',async()=>{
 const a=await publicPostingIdentityRecords(record('A'));
 const b=await publicPostingIdentityRecords({...record('A'),company:'真实雇主集团(中国)'});
 assert.equal(a.employer_id,b.employer_id);
 assert.equal(a.posting_id,b.posting_id);
 const independent=await publicPostingIdentityRecords({...record('A'),company:'真实雇主集团下属品牌'});
 assert.notEqual(a.employer_id,independent.employer_id);
});
test('official JD pathway schedules only privacy-safe public identity metadata after verified index succeeds',()=>{
 const read=p=>readFileSync(new URL(p,import.meta.url),'utf8');
 const api=read('../functions/api/match-v4/[[path]].js');
 const assets=read('../functions/_lib/v4-public-job-assets.js');
 assert.match(api,/researchEnv.__v4ScheduleVerifiedIdentity=record=>/);
 assert.match(api,/waitUntil\(indexVerifiedPublicPosting\(env,record\)/);
 assert.match(assets,/if\(indexed&&!reference&&typeof env.__v4ScheduleVerifiedIdentity==='function'\)/);
 assert.match(assets,/source_confirmed:true,independently_read:true,jd_version_id:versionId/);
 assert.doesNotMatch(assets,/__v4ScheduleVerifiedIdentity\(\{[^}]+(?:match_score|resume_text|candidate_resume)/);
});
