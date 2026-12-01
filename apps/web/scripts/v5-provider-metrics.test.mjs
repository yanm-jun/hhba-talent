import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {DatabaseSync} from 'node:sqlite';
import {recordV5ProviderAttempt,readV5ProviderOps} from '../functions/_lib/v5-provider-metrics.js';
import {v5Call} from '../functions/_lib/v5-provider.js';
const sql=readFileSync(new URL('../d1/20261201_v5_provider_ops_daily.sql',import.meta.url),'utf8');
const bucketsSql=readFileSync(new URL('../d1/20261202_v5_provider_latency_buckets.sql',import.meta.url),'utf8');
const day='2026-12-01';
function fixture(){
 const db=new DatabaseSync(':memory:');db.exec(sql);db.exec(bucketsSql);
 return {db,env:{HHBA_METRICS_DB:{prepare(sql){return {bind(...args){return {
  async run(){const r=db.prepare(sql).run(...args);return {success:true,meta:{changes:r.changes}};},
  async all(){return {results:db.prepare(sql).all(...args)};}
 };}}}}}};
}
test('V5 model calls persist anonymous success and unknown-usage errors',async()=>{
 const {db,env}=fixture();
 const started=Date.parse('2026-12-01T00:00:10Z');
 assert.equal(await recordV5ProviderAttempt(env,{stage:'reference-report',outcome:'SUCCESS',started,finished:started+12000,usage:{input_tokens:123,output_tokens:45,input_tokens_details:{cached_tokens:60}}}),true);
 assert.equal(await recordV5ProviderAttempt(env,{stage:'reference-report',outcome:'ERROR',started,finished:started+3000,error:'AI_V5_PROVIDER_RATE_LIMIT'}),true);
 const stats=await readV5ProviderOps(env.HHBA_METRICS_DB,day,day);
 assert.equal(stats.quality,'collected');assert.equal(stats.summary.attempts,2);
 assert.equal(stats.summary.successful,1);assert.equal(stats.summary.failed,1);
 assert.equal(stats.summary.unknownUsageCalls,1);assert.equal(stats.summary.knownInputTokens,123);
 assert.equal(stats.errors[0].code,'AI_V5_PROVIDER_RATE_LIMIT');
 const stage=stats.stages.find(x=>x.stage==='reference-report');
 assert.equal(stage.approxP50UpperBoundMs,5000);
 assert.equal(stage.approxP95UpperBoundMs,15000);
 assert.equal(stage.knownCachedInputTokens,60);
 assert.equal(stage.cacheUsageReportedCalls,1);
 assert.ok(!JSON.stringify(stats).includes('task_id'));
 db.close();
});
test('actual V5 provider wrapper counts failures without logging request/private evidence',async()=>{
 const {db,env}=fixture();
 env.HHBA_AGENT_RELAY_API_KEY='test-relay-token-sufficiently-long';
 const profile={input:'SENSITIVE_PRIVATE_CV_DO_NOT_STORE',instructions:'test',tool_choice:'none'};
 const success=async()=>Response.json({status:'completed',output:[{type:'message',content:[{type:'output_text',text:'{}'}]}],usage:{input_tokens:11,output_tokens:5}});
 await v5Call(env,profile,'resume-profile',{fetcher:success});
 const failure=async()=>Response.json({error:'rate-limited'},{status:429});
 await assert.rejects(()=>v5Call(env,profile,'job-discovery',{fetcher:failure}),e=>e.code==='AI_V5_PROVIDER_RATE_LIMIT');
 const results=db.prepare('SELECT stage,outcome,attempts,usage_unknown_attempts FROM hhba_v5_provider_ops_daily ORDER BY stage').all();
 assert.equal(results.length,2);assert.equal(results.find(x=>x.stage==='job-discovery').usage_unknown_attempts,1);
 assert.ok(!JSON.stringify(results).includes('SENSITIVE_PRIVATE_CV'));
 db.close();
});
