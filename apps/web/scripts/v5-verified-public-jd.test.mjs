import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {v5CollectVerifiedJobJd} from '../functions/_lib/v5-verified-public-jd.js';
import {v5BrowserOfficialJd} from '../functions/_lib/v5-browser-official-jd.js';
import {researchOne} from '../functions/_lib/v5-executor.js';
import {newV5State,normalizeJob} from '../functions/_lib/v5-core.js';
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

test('first encounter verifies source JD BEFORE paid scoring and quotes each actual rule',async()=>{
 const {env}=fixture();
 env.HHBA_AGENT_RELAY_API_KEY='p0-mock-provider-key-with-sufficient-length';
 const resume='曾参与门店运营管理和培训，并负责渠道团队沟通、销售数据整理和区域经营复盘。';
 const state=newV5State('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',resume,'区域督导','济南');
 const job=normalizeJob({source_url:SOURCE_URL,company:'美团',title:'区域经营督导',location:'济南'});
 let verifiedRequested=false,paidCalls=0;
 const employer=publicOfficialFetcher();
 const fetcher=async(url,opts)=>{
  if(!url.endsWith('/responses')){
   verifiedRequested=true;
   return employer(url,opts);
  }
  paidCalls++;
  assert.equal(verifiedRequested,true,'official employer content must precede paid report request');
  const input=JSON.parse(JSON.parse(opts.body).input);
  assert.ok(input.verified_official_jd?.full_jd.includes('负责区域门店运营质量监督'));
  assert.equal(input.resume_text,resume,'do not silently truncate candidate resume');
  const body={decision:'RECOMMEND',match_score:87,resume_quote:'门店运营管理和培训',
   jd_quote:'负责区域门店运营质量监督',reason:'有部分真实门店管理和沟通经历',
   comparisons:[{requirement:'区域门店运营监督',requirement_quote:'负责区域门店运营质量监督',
    resume_evidence:'门店运营管理',status:'MATCH',analysis:'具备相应基础'},
    {requirement:'渠道团队沟通',requirement_quote:'沟通渠道团队并推动运营改进措施',
     resume_evidence:'渠道团队沟通',status:'MATCH',analysis:'有实际沟通经验'}],
   strengths:['门店运营经验'],gaps:['尚需明确指标'],advice:['补充真实业绩范围']};
  return Response.json({status:'completed',output:[{type:'message',
   content:[{type:'output_text',text:JSON.stringify(body)}]}],
   usage:{input_tokens:120,output_tokens:60,input_tokens_details:{cached_tokens:20}}});
 };
 const result=await researchOne(env,state,job,{fetcher,probeSource:async()=> 'SOURCE_PAGE_REACHABLE_JD_UNCONFIRMED'});
 assert.equal(paidCalls,1);
 assert.equal(result.assessment.kind,'ACCEPT');
 assert.equal(result.assessment.report.reference_jd_kind,'VERIFIED_OFFICIAL_JD');
 assert.ok(result.assessment.report.jd_version_id);
 assert.equal(result.assessment.report.comparisons.length,2);
 assert.equal(result.assessment.report.evidence_tier,'A_VERIFIED_OFFICIAL_JD');
});

test('browser fallback only visits a strict supported employer URL and does not promote an unverified page',async()=>{
 const source='https://jobs.bytedance.com/experienced/position/123456789012345/detail';
 const seen=[],env={BROWSER:{quickAction:async(action,options)=>{
  seen.push({action,options});
  // A generic employer page with an ID but NO independent duties and
  // requirement sections must never become an official JD version.
  return new Response('<html><body>职位已过期 123456789012345</body></html>'+'.'.repeat(230),{
   status:200,headers:{'content-type':'text/html'}});
 }}};
 assert.equal(await v5BrowserOfficialJd(env,'https://www.linkedin.com/jobs/123'),null);
 assert.equal(seen.length,0);
 assert.equal(await v5BrowserOfficialJd({...env,HHBA_V5_BROWSER_JD_ENABLED:'0'},source),null);
 assert.equal(seen.length,0);
 assert.equal(await v5BrowserOfficialJd(env,source,{fetcher:async()=>{throw Error('direct unavailable');}}),null);
 assert.equal(seen.length,1);
 assert.equal(seen[0].action,'content');
 assert.equal(seen[0].options.url,source);
 assert.match(seen[0].options.allowRequestPattern[0],/jobs/);
 assert.deepEqual(seen[0].options.rejectResourceTypes,['image','media','font']);
 assert.ok(!JSON.stringify(seen).includes('PRIVATE_CV'));
});
test('JD collector invokes browser fallback only after direct official detail failure',async()=>{
 const source='https://jobs.bytedance.com/experienced/position/123456789012345/detail';
 const {env}=fixture();
 let rendered=0;
 env.BROWSER={quickAction:async()=>{rendered++;return new Response('unverified', {status:200});}};
 const out=await v5CollectVerifiedJobJd(env,{source_url:source},{
  fetcher:async()=>{throw Error('direct blocked');}});
 assert.equal(out.status,'NO_VERIFIABLE_JD');
 assert.equal(rendered,1);
});
