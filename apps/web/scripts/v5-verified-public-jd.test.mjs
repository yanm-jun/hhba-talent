import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {v5CollectVerifiedJobJd} from '../functions/_lib/v5-verified-public-jd.js';
const SOURCE_URL='https://zhaopin.meituan.com/web/position/detail?jobUnionId=4885239249';
const privateCandidate={source_url:SOURCE_URL,reference_jd:'AI_REFERENCE_SECRET_MUST_NOT_STORE',
 resume_text:'PRIVATE_CV_SECRET_MUST_NOT_STORE',match_score:95};
function fixture(){
 const rows=new Map(),objects=new Map(),sqls=[];
 const db={
  prepare(sql){sqls.push(sql);return {bind(...args){return {
   async first(){
    if(sql.includes('FROM hhba_job_jd_versions')&&sql.includes('WHERE canonical_url'))return [...rows.values()].find(x=>x.canonical_url===args[0])||null;
    if(sql.includes('FROM hhba_job_jd_versions')&&sql.includes('WHERE id=?'))return rows.get(args[0])||null;
    return null;
   },
   async all(){return {results:[]}},
   async run(){
    if(sql.startsWith('INSERT INTO hhba_job_jd_versions')){
     const [id,canonical_url,url_sha256,company,title,location,jd_sha256,object_key,text_bytes,
      proof_method,content_status,first_verified_at,last_verified_at]=args;
     rows.set(id,{id,canonical_url,url_sha256,company,title,location,jd_sha256,object_key,text_bytes,
      proof_method,content_status,first_verified_at,last_verified_at});
    }
    return {success:true,meta:{changes:1}};
   }
  };}}},
  async batch(items){return items.map(()=>({success:true}));}
 };
 const r2={async head(key){return objects.has(key)?{key}:null},
  async put(key,value){objects.set(key,String(value));},
  async get(key){return objects.has(key)?{text:async()=>objects.get(key)}:null}};
 const env={HHBA_JOB_JD_DB:db,HHBA_JOB_JD_R2:r2,HHBA_V4_PUBLIC_ASSETS_ENABLED:'0'};
 return {env,rows,objects,sqls};
}
function publicOfficialFetcher(){
 return async (url,opts)=>{
  assert.equal(url,'https://zhaopin.meituan.com/api/official/job/getJobDetail');
  assert.equal(opts.method,'POST');
  assert.equal(opts.headers.Authorization,undefined);
  assert.equal(opts.headers.Cookie,undefined);
  return Response.json({status:1,data:{
   jobUnionId:'4885239249',jobStatus:'000',name:'区域经营督导',
   cityList:[{name:'济南市'}],workYear:'3年',
   jobDuty:'负责区域门店运营质量监督与经营指标分析，制定一线人员培训方案并完成跨部门工作复盘。',
   jobRequirement:'具有门店运营管理经验；能够整理经营数据、沟通渠道团队并推动运营改进措施。'
  }});
 };
}
test('independent employer JD is archived in R2+D1 and linked to posting identity without CV data',async()=>{
 const {env,rows,objects,sqls}=fixture();
 const result=await v5CollectVerifiedJobJd(env,privateCandidate,{fetcher:publicOfficialFetcher()});
 assert.equal(result.status,'VERIFIED_JD_ARCHIVED');
 assert.match(result.jd_version_id,/^jd_[a-f0-9]{32}$/);
 assert.equal(rows.size,1);
 assert.equal([...rows.values()][0].canonical_url,SOURCE_URL);
 const r2Payload=[...objects.values()].join('\n');
 assert.match(r2Payload,/岗位职责/);
 assert.match(r2Payload,/任职要求/);
 assert.doesNotMatch(r2Payload,/AI_REFERENCE_SECRET|PRIVATE_CV_SECRET|match_score/);
 assert.equal(sqls.some(x=>x.includes('INSERT INTO hhba_public_posting_entities')),true);
 assert.equal(sqls.some(x=>x.includes('INSERT INTO hhba_public_posting_jd_versions')),true);
});
test('unknown unsupported and third-party search links never become verified official JDs',async()=>{
 const {env,rows,objects}=fixture();
 let fetched=0;
 for(const url of ['https://www.linkedin.com/jobs/123','https://careers.example.org/jobs/unknown']){
  const result=await v5CollectVerifiedJobJd(env,{source_url:url},{
   fetcher:async()=>{fetched++;throw Error('untrusted URL fetched');}
  });
  assert.notEqual(result.status,'VERIFIED_JD_ARCHIVED');
 }
 assert.equal(fetched,0);assert.equal(rows.size,0);assert.equal(objects.size,0);
});
test('collector only passes a public vacancy URL into independently fetched source',()=>{
 const source=readFileSync(new URL('../functions/_lib/v5-verified-public-jd.js',import.meta.url),'utf8');
 assert.match(source,/directOfficialJobEvidence|fetchPublicAtsJd/);
 assert.match(source,/indexVerifiedPublicPosting/);
 assert.doesNotMatch(source,/JSON\.stringify\(job\)|job\.resume_text|job\.reference_jd/);
});
