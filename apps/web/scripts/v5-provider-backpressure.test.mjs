import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import {v5ProviderCooldownMs,v5RegisterProvider429,v5RetryAfterMilliseconds}
 from '../functions/_lib/v5-provider-backpressure.js';
import {v5Call} from '../functions/_lib/v5-provider.js';

const migration=readFileSync(new URL('../d1/20261202_v5_provider_backpressure.sql',import.meta.url),'utf8');
const providerResponse=()=>Response.json({
 status:'completed',
 output:[{type:'message',content:[{type:'output_text',text:'{"jobs":[]}'}]}],
 usage:{input_tokens:100,output_tokens:10}
});
function fixture(){
 const sqlite=new DatabaseSync(':memory:');sqlite.exec(migration);
 const db={prepare(sql){const statement=sqlite.prepare(sql);return {
  async first(){return statement.get();},
  bind(...args){return {
   async run(){const result=statement.run(...args);return {success:true,meta:{changes:Number(result.changes)}};}
  };}
 };}};
 const env={HHBA_PNVS_AUTH_DB:db,
  HHBA_V5_PROVIDER_BACKPRESSURE_ENABLED:'1',
  HHBA_MATCH_OPENAI_API_KEY:'v5-test-key-of-sufficient-length'};
 return {sqlite,env};
}
test('provider cooldown is disabled by default, not a research-round cap',async()=>{
 assert.equal(await v5ProviderCooldownMs({}),0);
 assert.equal(await v5RegisterProvider429({},'60'),0);
});
test('Retry-After supports bounded seconds and HTTP dates without a stampede',()=>{
 const now=Date.parse('2026-12-02T10:00:00Z');
 assert.equal(v5RetryAfterMilliseconds('3',{now}),30000);
 assert.equal(v5RetryAfterMilliseconds('1000',{now}),600000);
 assert.equal(v5RetryAfterMilliseconds('120',{now}),120000);
 assert.equal(v5RetryAfterMilliseconds('Wed, 02 Dec 2026 10:02:00 GMT',{now}),120000);
 assert.equal(v5RetryAfterMilliseconds('unparseable',{now}),120000);
});
test('one applicant hitting 429 stops other V5 applicant calls until cooldown expires',async()=>{
 const {sqlite,env}=fixture();
 let calls=0;
 await assert.rejects(()=>v5Call(env,{input:'redacted profile'},'job-discovery',{
  fetcher:async()=>{calls++;return new Response('',{status:429,headers:{'retry-after':'90'}});}
 }),e=>e.code==='AI_V5_PROVIDER_RATE_LIMIT');
 assert.equal(calls,1);
 assert.ok(await v5ProviderCooldownMs(env)>30000);
 await assert.rejects(()=>v5Call(env,{input:'different applicant'},'reference-report',{
  fetcher:async()=>{calls++;return providerResponse();}
 }),e=>e.code==='AI_V5_PROVIDER_RATE_LIMIT');
 assert.equal(calls,1,'guard prevents an expensive upstream call for the second user');
 // Only global cooldown is retained: no user/candidate data goes into D1.
 assert.deepEqual(sqlite.prepare('SELECT * FROM hhba_v5_provider_backpressure').all()
  .map(row=>Object.keys(row)),[['id','blocked_until_ms','updated_at_ms']]);
 sqlite.prepare('UPDATE hhba_v5_provider_backpressure SET blocked_until_ms=0').run();
 const okay=await v5Call(env,{input:'redacted'},'job-discovery',{fetcher:async()=>{calls++;return providerResponse();}});
 assert.deepEqual(okay.json,{jobs:[]});
 assert.equal(calls,2);
 sqlite.close();
});
test('repeated rate limits can extend but never shorten the shared deadline',async()=>{
 const {sqlite,env}=fixture();
 const now=100000;
 await v5RegisterProvider429(env,'120',{now});
 const first=(await v5ProviderCooldownMs(env,{now}));assert.equal(first,120000);
 await v5RegisterProvider429(env,'30',{now:now+5000});
 assert.equal(await v5ProviderCooldownMs(env,{now}),120000);
 sqlite.close();
});
test('enabled guard fails closed if D1 migration was not applied',async()=>{
 const env={HHBA_V5_PROVIDER_BACKPRESSURE_ENABLED:'1',
  HHBA_PNVS_AUTH_DB:{prepare(){return {async first(){throw Error('missing table');}}}}};
 await assert.rejects(()=>v5ProviderCooldownMs(env),e=>e.code==='V5_PROVIDER_GUARD_UNAVAILABLE');
});
