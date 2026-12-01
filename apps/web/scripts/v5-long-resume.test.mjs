import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {DatabaseSync} from 'node:sqlite';
import {v5ResumeSegments,v5MergeProfileSegments,V5_MAX_RESUME_LENGTH} from '../functions/_lib/v5-resume-segments.js';
import {newV5State} from '../functions/_lib/v5-core.js';
import {discoveryPrompt,reportPrompt} from '../functions/_lib/v5-provider.js';
import {v5Owner,v5InputDigest,v5Create,v5ReadState} from '../functions/_lib/v5-store.js';
import {v5Execute} from '../functions/_lib/v5-executor.js';
const sql=readFileSync(new URL('../d1/20261129_v5_backend.sql',import.meta.url),'utf8');
const id='88888888-8888-4888-8888-888888888888';
const full=('门店渠道组织经验🙌；跨部门协作、训练和运营决策复盘。'.repeat(2200))+'\n尾部学历信息与海外工作经历。';
function fixture(){
 const sqlite=new DatabaseSync(':memory:');sqlite.exec(sql);
 const db={prepare(statement){return {bind(...args){return {
  async first(){return sqlite.prepare(statement).get(...args)},
  async all(){return {results:sqlite.prepare(statement).all(...args)}},
  async run(){const x=sqlite.prepare(statement).run(...args);return {success:true,meta:{changes:Number(x.changes)}};}
 }}}}};
 const blobs=new Map();
 const store={async put(key,data){blobs.set(key,new Uint8Array(data))},
  async get(key){const bytes=blobs.get(key);return bytes?{arrayBuffer:async()=>bytes.slice().buffer}:null},
  async delete(key){blobs.delete(key)}};
 const env={HHBA_PNVS_AUTH_DB:db,HHBA_PRIVATE_RESUMES:store,
  HHBA_V5_STORAGE_SECRET:'lengthy-private-resume-test-secret-hhba-2026-12-01',
  HHBA_AGENT_RELAY_API_KEY:'test-v5-segment-profile-token-value'};
 return {sqlite,env,blobs};
}
test('splitting 20k+ Unicode resumes is lossless, including the final work/education evidence',()=>{
 assert.equal(V5_MAX_RESUME_LENGTH,120000);
 assert.ok(full.length>20000&&full.length<=120000);
 const chunks=v5ResumeSegments(full);
 assert.equal(chunks.join(''),full);
 assert.equal(chunks.length,Math.ceil(full.length/12000));
 assert.ok(chunks.length>=2&&chunks.every(x=>x.length<=13000&&x.length>0));
 assert.ok(chunks.at(-1).includes('尾部学历信息与海外工作经历'));
 assert.deepEqual(v5ResumeSegments('短简历'),['短简历']);
});
test('every private resume segment becomes one recoverable, encrypted profile checkpoint',async()=>{
 const {sqlite,env,blobs}=fixture();
 const owner=await v5Owner(env,'13100000000'),state=newV5State(id,full,'零售督导','全国');
 await v5Create(env,owner,await v5InputDigest(env,full,'零售督导','全国'),state);
 const chunks=v5ResumeSegments(full),requests=[];
 const fetcher=async(url,options)=>{
  const payload=JSON.parse(options.body);
  assert.match(payload.instructions,/履历理解顾问/);
  const data=JSON.parse(payload.input);requests.push(data);
  return Response.json({status:'completed',output:[{type:'message',content:[{type:'output_text',
   text:JSON.stringify({career_summary:'这个片段包含不同真实的区域运营及渠道工作经历和跨职能协作。',
    role_directions:['区域督导'],skills:['渠道运营'],industry_experience:['零售运营']})}]}],usage:{input_tokens:14,output_tokens:7}});
 };
 for(let step=0;step<chunks.length;step++){
  const result=await v5Execute(env,id,{owner,fetcher});
  assert.equal(result.status,'CONTINUE');
  const progress=await v5ReadState(env,id);
  assert.equal(progress.profile_segments_done,step+1);
  assert.equal(progress.stage,step===chunks.length-1?'SEARCH':'PROFILE');
 }
 assert.equal(requests.map(x=>x.resume_text).join(''),full);
 const completed=await v5ReadState(env,id);
 assert.equal(completed.search_profile.career_summary.includes('经历片段 '+chunks.length),true);
 assert.equal(discoveryPrompt(completed).input.includes('尾部学历信息与海外工作经历'),false);
 assert.equal(reportPrompt(completed,{company:'测试',title:'督导',location:'济南',source_url:'https://careers.example.cn/jobs/1'}).input.includes('尾部学历信息与海外工作经历'),true);
 assert.equal([...blobs.values()].some(b=>new TextDecoder().decode(b).includes('尾部学历信息')),false);
 sqlite.close();
});
test('all segment summaries and unique skills remain in the merged private career profile',()=>{
 const combined=v5MergeProfileSegments([{career_summary:'早年门店',skills:['CRM']},
  {career_summary:'后期海外项目',skills:['CRM','跨国团队']}]);
 assert.match(combined.career_summary,/后期海外项目/);
 assert.deepEqual(combined.skills,['CRM','跨国团队']);
});
