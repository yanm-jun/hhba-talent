import test from 'node:test';
import assert from 'node:assert/strict';
import {v5CompleteDiscoveryJobs,V5DiscoveryCursor} from '../functions/_lib/v5-stream-jobs.js';
import {v5ReadResponseStream,v5Call} from '../functions/_lib/v5-provider.js';
import {addStreamedJob,addResearchBatch,eligibleJob,newV5State,publicSnapshot} from '../functions/_lib/v5-core.js';
const good={company:'企业官网公司',title:'区域督导',location:'济南',source_url:'https://careers.example.cn/jobs/director-123'};
const other={...good,title:'运营督导',source_url:'https://careers.example.cn/jobs/director-124'};
test('extract complete job objects without exposing incomplete JSON or nested fake jobs strings',()=>{
 const data=JSON.stringify({research_summary:'关于字符串 jobs 的例子，不是岗位',jobs:[good,other]});
 assert.deepEqual(v5CompleteDiscoveryJobs(data),[good,other]);
 const json='{"jobs":['+JSON.stringify(good)+','+JSON.stringify(other).slice(0,-4);
 assert.deepEqual(v5CompleteDiscoveryJobs(json),[good]);
 assert.deepEqual(v5CompleteDiscoveryJobs('{"jobs":[{"company":"仅半个'),[]);
 assert.deepEqual(v5CompleteDiscoveryJobs('{"outside":{"jobs":['+JSON.stringify(good)+']},"research_summary":"没有岗位"}'),[]);
});
test('streaming SSE dispatches each full source exactly once before model completion',async()=>{
 const body={status:'completed',output:[{type:'message',content:[{type:'output_text',text:JSON.stringify({jobs:[good,other]})}]}],
  usage:{input_tokens:14,output_tokens:31}};
 const text=JSON.stringify({jobs:[good,other]});
 const cut=text.indexOf('},')+2;
 const block=delta=>'event: response.output_text.delta\ndata: '+JSON.stringify({type:'response.output_text.delta',delta})+'\n\n';
 const events=block(text.slice(0,cut))+block(text.slice(cut))+
  'event: response.completed\ndata: '+JSON.stringify({type:'response.completed',response:body})+'\n\n';
 const received=[];
 const res=await v5ReadResponseStream(new Response(events,{headers:{'content-type':'text/event-stream'}}),{
  onDiscoveryJob:async job=>{received.push(job);}
 });
 assert.equal(received.length,2);assert.deepEqual(received,[good,other]);
 assert.deepEqual(res.json.jobs,[good,other]);
 const env={HHBA_MATCH_OPENAI_API_KEY:'test-streaming-key-is-long-enough',HHBA_V5_STREAM_ENABLED:'1'};
 const urls=[];
 const fetcher=async()=>new Response(events,{headers:{'content-type':'text/event-stream'}});
 const output=await v5Call(env,{input:'anonymous profile'},'job-discovery',{fetcher,onDiscoveryJob:async job=>urls.push(job.source_url)});
 assert.deepEqual(urls,[good.source_url,other.source_url]);
 assert.equal(output.usage.input_tokens,14);
});
test('streaming objects remain unverified and cannot count as reviewed/recommended report',()=>{
 const state=newV5State('77777777-7777-4777-8777-777777777777','完整履历','区域督导','山东');
 const added=addStreamedJob(state,good);
 assert.equal(added.reference_status,'STREAM_PENDING');
 assert.equal(eligibleJob(added),false);
 assert.equal(addStreamedJob(state,good),null);
 assert.equal(addStreamedJob(state,{...good,source_url:'https://www.linkedin.com/jobs/987'}),null);
 const snapshot=publicSnapshot(state);
 assert.equal(snapshot.candidates_found,1);assert.equal(snapshot.jobs_reviewed,0);
 assert.equal(snapshot.research_candidates[0].provisional,true);
 added.reference_status='PENDING';
 const batch=addResearchBatch(state,[good],{previouslyStreamed:1});
 assert.equal(batch.added,0);assert.equal(state.empty_searches,0);
 assert.equal(eligibleJob(added),true);assert.equal(state.search_rounds,1);
});

test('stateful streaming discovery cursor never reparses or reemits completed jobs',()=>{
 const jobs=Array.from({length:160},(_,i)=>({company:'官方公司'+i,title:'销售顾问'+i,
  location:'济南',source_url:'https://careers.example.cn/jobs/'+i}));
 const payload=JSON.stringify({research_summary:'先完成工作经历理解',jobs});
 const reader=new V5DiscoveryCursor();let feed='',received=[],lastCursor=0;
 for(let i=0;i<payload.length;i+=17){
  feed+=payload.slice(i,i+17);
  received.push(...reader.consume(feed));
  if(reader.cursor!==null){
   assert.ok(reader.cursor>=lastCursor,'cursor advances monotonically');
   lastCursor=reader.cursor;
  }
 }
 assert.deepEqual(received,jobs);
 assert.equal(reader.finished,true);
 assert.deepEqual(reader.consume(feed),[]);
});
test('stateful parser cannot turn partial source objects into verified postings',()=>{
 const reader=new V5DiscoveryCursor();
 const x=JSON.stringify({jobs:[good,other]});
 const at=x.indexOf('},')+2;
 assert.deepEqual(reader.consume(x.slice(0,at)),[good]);
 assert.deepEqual(reader.consume(x.slice(0,at)),[]);
 assert.deepEqual(reader.consume(x),[other]);
 assert.deepEqual(reader.consume(x),[]);
});
