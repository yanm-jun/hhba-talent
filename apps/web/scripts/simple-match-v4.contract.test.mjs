import test from 'node:test';
import './v4-shared-capabilities.test.mjs';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {v4Provider,v4Call,v4ParseJson,v4GroundProfile,v4ToolSources,v4Sources,
 v4Match,v4ReadProviderResponse} from '../functions/_lib/simple-match-v4.js';
import {v4PublicJobUrl,v4ReadEmployerJob} from '../functions/_lib/v4-open-job-evidence.js';
import {onRequest} from '../functions/api/match-v4/[[path]].js';

const key='TEST_ONLY_FAKE_KEY_0123456789';
const provider=v4Provider({HHBA_AGENT_RELAY_API_KEY:key});
const model=(json,sources=[])=>Response.json({status:'completed',output:[
 {type:'web_search_call',action:{sources:sources.map(url=>({url}))}},
 {type:'message',content:[{type:'output_text',text:JSON.stringify(json)}]}
]});
const resume='我负责汽车经销商渠道运营和门店销售流程管理。负责销售人员培训和运营数据分析。';
const url='https://careers.other-motors.cn/recruitment/positions/9988';
const row={company:'其他汽车企业',title:'区域渠道运营',location:'上海',url,
 score:84,reason:'适合渠道运营与门店销售管理经验',resume_quote:'汽车经销商渠道运营',
 jd_quote:'渠道运营和经销商业务流程',matched:['有渠道运营经验'],gaps:['岗位具体要求待进一步核对']};

test('V4 uses only configured server Secret, not Agent/Skill setup',()=>{
 assert.equal(v4Provider({}),null);
 assert.equal(provider.key,key);
 assert.equal(provider.model,'gpt-6.2-sol');
});
test('V4 holds model requests server-side, refuses redirects, sets store=false',async()=>{
 let captured;
 await v4Call(async(u,options)=>{captured={u,options};return model({ok:true})},
  provider,{store:true,input:'synthetic'});
 assert.equal(captured.u,'https://api-c.reqtoken.com/v1/responses');
 assert.equal(captured.options.headers.authorization,'Bearer '+key);
 assert.equal(JSON.parse(captured.options.body).store,false);
 assert.equal(captured.options.redirect,'manual');
 await assert.rejects(()=>v4Call(async()=>new Response(null,{status:302}),
  provider,{input:'synthetic'}),/AI_PROVIDER_REDIRECT_BLOCKED/);
});
test('V4 detects silent provider SSE, preserving earlier live events for checkpoint recovery',async()=>{
 let eventCount=0,idleCount=0,cancelled=false;
 const payload='data: '+JSON.stringify({type:'response.web_search_call.searching'})+'\n\n';
 const body=new ReadableStream({
  start(controller){controller.enqueue(new TextEncoder().encode(payload));},
  cancel(){cancelled=true;}
 });
 const response=new Response(body,{headers:{'content-type':'text/event-stream'}});
 await assert.rejects(
  v4ReadProviderResponse(response,{
   streamIdleMs:40,onEvent:()=>eventCount++,onStreamIdle:()=>idleCount++
  }),
  error=>error?.code==='AI_PROVIDER_TIMEOUT'
 );
 assert.equal(eventCount,1);
 assert.equal(idleCount,1);
 // The reader must be cancelled (or cancellation queued), not block forever.
 await Promise.resolve();
 assert.equal(cancelled,true);
});

test('V4 active streamed research can exceed the idle window across multiple chunks',async()=>{
 const emit=(type,response)=>'data: '+JSON.stringify({type,...(response?{response}:{})})+'\n\n';
 const events=[
  emit('response.web_search_call.searching'),
  emit('response.web_search_call.completed'),
  emit('response.completed',{status:'completed',output:[]})
 ];
 const body=new ReadableStream({
  async start(controller){
   for(const event of events){controller.enqueue(new TextEncoder().encode(event));await new Promise(r=>setTimeout(r,45));}
   try{controller.close()}catch{}
  }
 });
 const response=new Response(body,{headers:{'content-type':'text/event-stream'}});
 let timedOut=false;
 const completed=await v4ReadProviderResponse(response,{streamIdleMs:80,onStreamIdle:()=>{timedOut=true;}});
 assert.equal(completed.status,'completed');
 assert.equal(timedOut,false);
});

test('V4 reports real AI request lifecycle without changing the request',async()=>{
 const states=[],tracked={...provider,onCallState:(state,stage)=>states.push([state,stage])};
 await v4Call(async()=>model({ok:true}),tracked,{input:'synthetic'},{stage:'discovery'});
 assert.deepEqual(states,[['start','discovery'],['end','discovery']]);
 states.length=0;
 await assert.rejects(()=>v4Call(async()=>new Response(null,{status:503}),tracked,{input:'synthetic'},{stage:'discovery'}),/AI_PROVIDER_UPSTREAM_ERROR/);
 assert.deepEqual(states,[['start','discovery'],['end','discovery']]);
});

test('V4 upstream diagnostics distinguish HTTP status from streamed failure without changing retry code',async()=>{
 for(const status of [500,502,503,504]){
  await assert.rejects(()=>v4Call(async()=>new Response(null,{status}),provider,{input:'synthetic'},{stage:'discovery'}),
   e=>e?.code==='AI_PROVIDER_UPSTREAM_ERROR'&&e?.upstreamKind==='HTTP_'+status);
 }
 const failedFrame='data: '+JSON.stringify({type:'response.failed',response:{status:'failed'}})+'\n\n';
 await assert.rejects(()=>v4Call(async()=>new Response(failedFrame,{headers:{'content-type':'text/event-stream'}}),
  {...provider,stream:true},{input:'synthetic'},{stage:'discovery'}),
  e=>e?.code==='AI_PROVIDER_UPSTREAM_ERROR'&&e?.upstreamKind==='SSE_FAILED');
 const {readFile}=await import('node:fs/promises');
 const route=await readFile(new URL('../functions/api/match-v4/[[path]].js',import.meta.url),'utf8');
 assert.match(route,/metricError=code==='AI_PROVIDER_UPSTREAM_ERROR'/);
 assert.match(route,/upstream_kind:metricError!==code\?upstreamKind:null/);
});

test('V4 resumes explicit relay SSE failures with a durable JSON transport preference',async()=>{
 const {v4RecoveredTransportMode,v4StampTransport}=await import('../functions/_lib/v4-task-failure-policy.js');
 const failure={error:'AI_PROVIDER_UPSTREAM_ERROR',retryable:true,upstream_kind:'SSE_FAILED'};
 assert.equal(v4RecoveredTransportMode(null,failure),'json');
 assert.equal(v4RecoveredTransportMode(null,{...failure,upstream_kind:'HTTP_503'}),'sse');
 assert.equal(v4RecoveredTransportMode(null,{error:'AI_PROVIDER_NETWORK_ERROR'}),'sse');
 assert.equal(v4RecoveredTransportMode(null,{error:'AI_PROVIDER_UPSTREAM_ERROR'},'AI_PROVIDER_UPSTREAM_ERROR'),'json','legacy in-flight upstream failures can try JSON on recovery');
 assert.equal(v4RecoveredTransportMode(null,{error:'AI_PROVIDER_UPSTREAM_ERROR'},'AI_PROVIDER_NETWORK_ERROR'),'sse','mismatched recovery hints do not select fallback');
 const saved=v4StampTransport({phase:'research',round:11,rows:[['https://careers.example.com/jobs/7',{title:'实习岗位'}]]},'json');
 assert.equal(saved.transport_mode,'json');
 assert.equal(saved.round,11);
 assert.equal(saved.rows.length,1);
 assert.equal(v4RecoveredTransportMode(saved,{error:'AI_PROVIDER_UPSTREAM_ERROR',upstream_kind:'HTTP_502'}),'json','JSON preference survives later failures');
 assert.equal(v4StampTransport(saved,'sse'),saved,'original checkpoint is left intact without JSON preference');
 assert.equal(v4StampTransport(null,'json'),null);
 const {readFile}=await import('node:fs/promises');
 const route=await readFile(new URL('../functions/api/match-v4/[[path]].js',import.meta.url),'utf8');
 assert.ok(route.includes("input.transportMode=v4RecoveredTransportMode(saved.checkpoint,saved.failure,recoveryHint)"));
 assert.ok(route.includes("provider.stream=input.transportMode==='json'?false:"));
 assert.ok(route.includes("result.checkpoint=stampTransport(result.checkpoint)"));
 assert.ok(route.includes("checkpoint:stampTransport(input.recoveryState?.()||input.checkpoint||null)"));
 assert.match(route,/upstream_kind:'SSE_FAILED'/);
});

test('V4 backend heartbeat reaches frontend without inventing new candidate counts',async()=>{
 const {readFile}=await import('node:fs/promises');
 const api=await readFile(new URL('../functions/api/match-v4/[[path]].js',import.meta.url),'utf8');
 const service=await readFile(new URL('../src/services/resumeMatch.ts',import.meta.url),'utf8');
 const page=await readFile(new URL('../src/pages/CandidateMatchPage.tsx',import.meta.url),'utf8');
 const dialog=await readFile(new URL('../src/components/CandidateMatchNativeDialog.tsx',import.meta.url),'utf8');
 const panel=await readFile(new URL('../src/components/MatchResearchPanels.tsx',import.meta.url),'utf8');
 assert.match(api,/worker_seen_at:lastWorkerSeenAt,last_result_at:lastEvidenceAt/);
 assert.match(api,/send\('heartbeat',\{stage:phase,elapsed_ms:.*execution:workerSnapshot\(\)/);
 assert.match(api,/if\(input.background\)queueProgress\('routine'\)/);
 assert.match(service,/const masterExecution=matchExecutionFromServer\(data\.progress\?\.execution\)/);
 assert.match(service,/onExecution\?\.\(masterExecution\?/);
 assert.match(service,/independent_worker_seen_at:lastIndependentSeenAt/);
 assert.match(service,/if\(event==='heartbeat'\)/);
 assert.match(page,/execution=\{execution\}/);
 assert.match(dialog,/activity=\{progressActivity\}/);
 assert.match(panel,/workerAge>90/);
 assert.match(panel,/最近新增研究成果/);
 assert.doesNotMatch(panel,/execution\?\.state==='processing'\?'已发现/);
});

test('V4 can parse JSON and extract only resume-quoted profile facts',()=>{
 const d=model({profile:{roles:['区域运营','渠道管理'],
  education:'博士',education_evidence:'博士毕业',
  facts:[{kind:'work',quote:'汽车经销商渠道运营'},{kind:'credential',quote:'硕士毕业'}],
  skills:[{name:'培训',evidence:'销售人员培训'}] }});
 return d.json().then(x=>{
  const j=v4ParseJson(x),p=v4GroundProfile(j,resume);
  assert.equal(p.education,null);
  assert.equal(p.facts.length,1);
  assert.equal(p.skills.length,1);
  assert.deepEqual(p.target_roles,['区域运营','渠道管理']);
 });
});
test('V4 no company/industry/path allowlist and public HTTPS safety unchanged',()=>{
 const other='https://recruitment.unknown-automotive.cn/vacancies/region/2026-889';
 assert.equal(v4PublicJobUrl(other),other);
 assert.equal(v4PublicJobUrl('https://www.zhipin.com/job_detail/12345.html'),
  'https://www.zhipin.com/job_detail/12345.html');
 assert.equal(v4PublicJobUrl('https://careers.other-motors.cn/'),
  'https://careers.other-motors.cn/');
 for(const x of ['http://127.0.0.1/private','https://localhost/admin',
   'https://metadata.google.internal/computeMetadata/v1',
   'https://user:pass@careers.other-motors.cn/positions/8',
   'http://careers.other-motors.cn/jobs/8','https://192.168.1.1/private'])
  assert.equal(v4PublicJobUrl(x),null,x);
});
test('V4 gathers tool citations and model-provided job links without dropping unfamiliar domains',()=>{
 const d={output:[
  {type:'web_search_call',action:{sources:[{url}]}},
  {type:'message',content:[{type:'output_text',text:JSON.stringify({
   jobs:[row,{...row,url:'https://careers.another-co.cn/positions/9'}]
  })}]}
 ]};
 assert.deepEqual(v4ToolSources(d),[url]);
 assert.equal(v4Sources(d).length,2);
});
test('V4 sends résumé directly to AI web search and preserves credible job lead when JD is unreadable',async()=>{
 let calls=0;
 const fetcher=async(u,options)=>{
  if(u.endsWith('/responses')){
   calls++;
   const payload=JSON.parse(options.body);
   assert.equal(payload.tools[0].type,'web_search');
   assert.ok(payload.input.includes('汽车经销商渠道运营'));
   assert.ok(payload.instructions.includes('不要限制企业'));
   return model({research_complete:true,profile:{summary:'适合区域渠道运营',roles:['渠道运营']},jobs:[row]},[url]);
  }
  return new Response('blocked',{status:403});
 };
 const progress=[];
 const r=await v4Match(fetcher,provider,resume,'上海',{onProgress:s=>progress.push(s)});
 assert.equal(calls,1);
 assert.equal(r.status,'COMPLETE');
 assert.equal(r.matches.length,1);
 assert.equal(r.matches[0].title,'区域渠道运营');
 assert.equal(r.matches[0].official_url,url);
 assert.equal(r.matches[0].match_score,84);
 assert.equal(r.matches[0].jd_source_status,undefined);
 assert.equal(r.matches[0].evidence_status,'SEARCH_SNIPPET_ONLY');
 assert.equal(r.matches[0].availability_status,'UNKNOWN');
 assert.equal(r.matches[0].recruitment_source_kind,'UNVERIFIED');
 assert.deepEqual(progress,['parsing','searching','reading','scoring']);
});
test('V4 does not silently cap recommendations at 10 or 20',async()=>{
 const rows=Array.from({length:25},(_,i)=>({...row,
  url:'https://recruitment.company'+i+'.cn/vacancies/'+i}));
 let modelCalls=0;
 const fetcher=async(u)=>{
  if(u.endsWith('/responses')){modelCalls++;return model({research_complete:true,profile:{roles:['区域督导']},jobs:rows});}
  return new Response('not accessible',{status:403});
 };
 const r=await v4Match(fetcher,provider,resume,'全国');
 assert.equal(modelCalls,1);
 assert.equal(r.matches.length,25);
 assert.equal(r.native_search.candidate_links,25);
 assert.equal(r.native_search.jd_verification.verified,0);
});
test('V4 independently confirms structured employer JD, when available, without requiring a known company',async()=>{
 const html='<html><head><script type="application/ld+json">'+JSON.stringify({
  '@context':'https://schema.org','@type':'JobPosting',title:'区域渠道运营',
  hiringOrganization:{name:'其他汽车企业',url:'https://careers.other-motors.cn'},
  jobLocation:{address:{addressLocality:'上海'}},
  description:'<p>岗位职责</p><p>负责区域渠道运营和经销商业务流程的标准化管理和优化。</p>'+
   '<p>负责区域销售人员培训和业务数据管理。</p>'+
   '<p>任职要求</p><p>熟悉渠道运营和经销商业务流程，能够提供门店运营管理改善建议。</p>'+
   '<p>具备项目沟通能力和业务数据分析能力。</p>'
 })+'</script></head><body><h1>区域渠道运营</h1></body></html>';
 const job=await v4ReadEmployerJob(url,{fetcher:async()=>new Response(html,{headers:{
  'content-type':'text/html'}})});
 assert.equal(job.title,'区域渠道运营');
 assert.equal(job.company,'其他汽车企业');
 assert.equal(job.location,'上海');
 assert.ok(job.full_jd.includes('任职要求'));
 assert.equal(job.source_confirmed,true);
});
test('V4 does not send a résumé if not authorized, cross-origin or unauthenticated',async()=>{
 const env={HHBA_AGENT_RELAY_API_KEY:key,HHBA_MATCH_V4_READY:'1',
  HHBA_PNVS_AUTH_DB:{prepare:()=>({first:async()=>null})}};
 const disabled=await onRequest({request:new Request('https://hhba.work/api/match-v4/status'),
  env:{...env,HHBA_MATCH_V4_READY:'0'}});
 assert.equal((await disabled.json()).enabled,false);
 const enabled=await onRequest({request:new Request('https://hhba.work/api/match-v4/status'),env});
 assert.equal((await enabled.json()).enabled,true);
 const input={consent:true,text:resume,options:{country:'CN'}};
 const noAuth=await onRequest({request:new Request('https://hhba.work/api/match-v4/resume',{
  method:'POST',headers:{Origin:'https://hhba.work','Content-Type':'application/json'},
  body:JSON.stringify(input)
 }),env});
 assert.equal(noAuth.status,401);
 const cross=await onRequest({request:new Request('https://hhba.work/api/match-v4/resume',{
  method:'POST',headers:{Origin:'https://other.test','Content-Type':'application/json'},
  body:JSON.stringify(input)
 }),env});
 assert.equal(cross.status,403);
});

test('V4 recovers only the same-relay historical OpenAI credential',()=>{
 const historical='synthetic-historical-openai-secret';
 assert.equal(v4Provider({HHBA_MATCH_OPENAI_API_KEY:historical}).key,historical);
 assert.equal(v4Provider({HHBA_AGENT_RELAY_API_KEY:'',HHBA_MATCH_OPENAI_API_KEY:historical,HHBA_AGENT_RELAY_BASE_URL:'https://api-c.reqtoken.com/v1'}).key,historical);
 assert.equal(v4Provider({HHBA_MATCH_OPENAI_API_KEY:historical,HHBA_AGENT_RELAY_BASE_URL:'https://different.example/v1'}),null);
 assert.equal(v4Provider({HHBA_AGENT_RELAY_API_KEY:key,HHBA_MATCH_OPENAI_API_KEY:historical}).key,key);
 assert.equal(v4Provider({HHBA_MATCH_OPENAI_API_KEY:'short'}),null);
});

test('V4 checkpoint recovery prefers a valid existing key and does not rotate either binding',async()=>{
 const {v4CheckpointSecret,checkpointStorageReady}=await import('../functions/_lib/v4-match-checkpoint-storage.js');
 const legacy='synthetic-existing-resume-checkpoint-secret';
 const primary='synthetic-existing-match-checkpoint-secret';
 assert.equal(v4CheckpointSecret({HHBA_MATCH_V4_CHECKPOINT_SECRET:'invalid',HHBA_RESUME_AGENT_CHECKPOINT_SECRET:legacy}),legacy);
 assert.equal(v4CheckpointSecret({HHBA_MATCH_V4_CHECKPOINT_SECRET:primary,HHBA_RESUME_AGENT_CHECKPOINT_SECRET:legacy}),primary);
 assert.equal(v4CheckpointSecret({HHBA_MATCH_V4_CHECKPOINT_SECRET:'short'}),undefined);
 assert.equal(checkpointStorageReady({HHBA_MATCH_V4_CHECKPOINT_SECRET:'short',HHBA_RESUME_AGENT_CHECKPOINT_SECRET:legacy,HHBA_V4_MATCH_CHECKPOINT_STORAGE:'1',HHBA_PRIVATE_RESUMES:{get(){},put(){}}}),true);
});

test('V4 readiness distinguishes runtime configuration failures without exposing secrets',async()=>{
 const env={HHBA_AGENT_RELAY_API_KEY:key,HHBA_MATCH_V4_READY:'1',HHBA_MATCH_V4_CHECKPOINT_SECRET:'synthetic-key-for-readiness-tests-only',HHBA_V4_MATCH_CHECKPOINT_STORAGE:'1',HHBA_PNVS_AUTH_DB:{prepare(){}},HHBA_PRIVATE_RESUMES:{get(){},put(){}}};
 const read=async e=>(await onRequest({request:new Request('https://hhba.work/api/match-v4/status'),env:e})).json();
 const ok=await read(env);
 assert.equal(ok.enabled,true);
 assert.ok(Object.values(ok.readiness).every(Boolean));
 assert.ok(!JSON.stringify(ok).includes(key));
 assert.ok(!JSON.stringify(ok).includes(env.HHBA_MATCH_V4_CHECKPOINT_SECRET));
 const broken=await read({...env,HHBA_AGENT_RELAY_API_KEY:'',HHBA_MATCH_V4_CHECKPOINT_SECRET:''});
 assert.equal(broken.enabled,false);
 assert.equal(broken.readiness.provider,false);
 assert.equal(broken.readiness.job_provider,false);
 assert.equal(broken.readiness.checkpoint_key,false);
 assert.equal(broken.readiness.database,true);
 assert.equal(broken.readiness.checkpoint_storage,false);
});

test('V4 lets the model continue across independent web-search rounds with no fixed round count',async()=>{
 const makeLead=i=>({...row,company:'雇主'+i,
  url:'https://careers.industry'+i+'.cn/roles/'+i});
 let rounds=0;const partials=[],progress=[];
 const fetcher=async(u)=>{
  if(u.endsWith('/responses')){
   rounds++;
   const jobs=rounds===1?[makeLead(1)]:[makeLead(2),makeLead(3)];
   return model({research_complete:rounds>=2,
    profile:{roles:['区域渠道管理'],summary:'相关汽车渠道经验'},
    jobs},jobs.map(x=>x.url));
  }
  return new Response('not readable',{status:403});
 };
 const result=await v4Match(fetcher,provider,resume,'全国',{
  onPartial:jobs=>partials.push(jobs.length),onProgress:p=>progress.push(p)
 });
 assert.equal(rounds,2,'AI returned the explicit stop decision, not a numeric cap');
 assert.deepEqual(partials,[1,3]);
 assert.equal(result.matches.length,3);
 assert.equal(result.native_search.searches,2);
 assert.deepEqual(progress,['parsing','searching','reading','scoring']);
});
test('V4 has no per-model-call timeout and respects explicit cancellation',async()=>{
 const controller=new AbortController();let options;
 const fetcher=async(u,opts)=>{options=opts;return model({ok:true})};
 await v4Call(fetcher,provider,{input:'test'},{signal:controller.signal});
 assert.ok(options.signal instanceof AbortSignal);
 assert.equal(options.signal.aborted,false);
 controller.abort();
 assert.equal(options.signal.aborted,true,'caller cancellation reaches the composed transport signal');
 const direct=async(u,opts)=>{options=opts;return model({ok:true})};
 await v4Call(direct,provider,{input:'test'});
 assert.ok(options.signal instanceof AbortSignal);
 assert.equal(options.signal.aborted,false,'transport owns its recovery signal without a wall-clock deadline');
});
test('V4 frontend never rejects more than ten posts or cancels at the legacy five-minute deadline',async()=>{
 const {readFile}=await import('node:fs/promises');
 const service=await readFile(new URL('../src/services/resumeMatch.ts',import.meta.url),'utf8');
 assert.match(service,/const EFFECTIVE_API='\/api\/match-v4'/);
 assert.doesNotMatch(service, /matches\.length\s*(?:<=|>)\s*10|MATCH_V4_PREVIEW\?undefined:setTimeout|!MATCH_V4_PREVIEW\?\{limit:/);
 assert.doesNotMatch(service, /\/api\/match-next|deepseek-resume-ocr-v1|300000|35000/);
 assert.match(service,/const requestSignal=signal\?\?new AbortController\(\)\.signal/);
});

test('V4 missing completion decision preserves leads and offers continuation, without claiming research is done',async()=>{
 const r=await v4Match(async u=>u.endsWith('/responses')?model({jobs:[row]},[url]):new Response('blocked',{status:403}),provider,resume,'全国');
 assert.equal(r.matches.length,1);
 assert.equal(r.can_continue,true);
 assert.equal(r.native_search.research_error,'AI_RESEARCH_COMPLETION_UNCONFIRMED');
});
test('V4 later round replaces placeholder and keeps prior profile evidence; excluded results do not reappear',async()=>{
 const omitted='https://careers.omitted.cn/jobs/1';
 let rounds=0;
 const fetcher=async(u,options)=>{
  if(!u.endsWith('/responses'))return new Response('blocked',{status:403});
  rounds++;
  const payload=JSON.parse(options.body);
  assert.ok(payload.input.includes(omitted));
  if(rounds===1)return model({research_complete:false,profile:{facts:[{kind:'work',quote:'汽车经销商渠道运营'}]},jobs:[{...row,url:omitted}]},[url,omitted]);
  assert.ok(payload.input.includes('汽车经销商渠道运营'));
  return model({research_complete:true,profile:{roles:['区域运营']},jobs:[row]},[url]);
 };
 const r=await v4Match(fetcher,provider,resume,'全国',{excludeUrls:[omitted]});
 assert.equal(rounds,2);
 assert.equal(r.matches.length,1);
 assert.equal(r.matches[0].title,row.title);
 assert.equal(r.matches[0].match_score,84);
 assert.equal(r.profile.facts.length,1);
});
test('V4 production host uses V4 without a query parameter; final result can be streamed in parts',async()=>{
 const {readFile}=await import('node:fs/promises');
 const service=await readFile(new URL('../src/services/resumeMatch.ts',import.meta.url),'utf8');
 const route=await readFile(new URL('../functions/api/match-v4/[[path]].js',import.meta.url),'utf8');
 assert.doesNotMatch(service,/new URLSearchParams\(window\.location\.search\)\.get\('v4'\)==='1'/);
 assert.match(service,/event==='final_job'/);
 assert.match(service,/finalJobs\.length!==value\.match_count/);
 assert.match(route,/sendJobs\('final',matches\)/);
 assert.match(route,/officialOnly:true/);
 assert.match(service,/event==='research_report'/);
});
test('V4 repeats scoring after reading an independently obtained full JD',async()=>{
 const html='<html><head><script type="application/ld+json">'+JSON.stringify({
  '@context':'https://schema.org','@type':'JobPosting',title:'区域渠道运营',
  hiringOrganization:{name:'其他汽车企业',url:'https://careers.other-motors.cn'},
  jobLocation:{address:{addressLocality:'上海'}},
  description:'<p>岗位职责</p><p>负责区域渠道运营和经销商业务流程的标准化管理和优化。</p>'+
   '<p>负责区域销售人员培训和业务数据管理。</p>'+
   '<p>任职要求</p><p>熟悉渠道运营和经销商业务流程，能够提供门店运营管理改善建议。</p>'+
   '<p>具备项目沟通能力和业务数据分析能力。</p>'
 })+'</script></head><body><h1>区域渠道运营</h1></body></html>';
 let scoreCalls=0;
 const r=await v4Match(async(u,options)=>{
  if(!u.endsWith('/responses'))return new Response(html,{headers:{'content-type':'text/html'}});
  const payload=JSON.parse(options.body);
  if(payload.tools)return model({research_complete:true,jobs:[row]},[url]);
  scoreCalls++;
  assert.ok(payload.input.includes('具备项目沟通能力'));
  return model({score:91,reason:'有明确渠道运营经验',resume_quote:'汽车经销商渠道运营',jd_quote:'渠道运营和经销商业务流程',matched:['渠道管理'],gaps:[]});
 },provider,resume,'上海');
 assert.equal(scoreCalls,1);
 assert.equal(r.matches[0].match_score,91);
 assert.equal(r.native_search.jd_verification.scored,1);
 assert.equal(r.matches[0].score_evidence_status,'GROUNDED_JD_RESUME_QUOTES');
});

test('V4 independent public JD archive supports an unfamiliar employer without asserting official ownership',async()=>{
 const {saveV4PublicJobJd,readJobJdById,readV4PublicJdByContent,hydrateVerifiedJobRequirements}=await import('../functions/_lib/job-jd-archive.js');
 const {extractOfficialJdSections}=await import('../functions/_lib/official-job-evidence.js');
 const jd=extractOfficialJdSections('岗位职责\n负责区域渠道运营和经销商业务流程的标准化管理和优化。\n负责区域销售人员培训和业务数据管理。\n任职要求\n熟悉渠道运营和经销商业务流程，能够提供门店运营管理改善建议。\n具备项目沟通能力和业务数据分析能力。');
 const objects=new Map();
 const env={HHBA_JOB_JD_DB:{prepare(){return {bind(){return this},async first(){return null}}}},
  HHBA_JOB_JD_R2:{async put(k,v){objects.set(k,v)},async get(k){return objects.has(k)?{text:async()=>objects.get(k)}:null}}};
 const raw={...jd,canonical_url:url,company:row.company,title:row.title,location:'上海',proof_method:'V4_STRUCTURED_JOBPOSTING',source_confirmed:true};
 const saved=await saveV4PublicJobJd(env,raw);
 assert.ok(saved.fresh);
 const found=await readJobJdById(env,saved.id);
 assert.equal(found.full_jd,jd.full_jd);
 const recovered=await readV4PublicJdByContent(env,url,saved.jd_sha256);
 assert.equal(recovered.id,saved.id);
 assert.equal(await readV4PublicJdByContent(env,url,'0'.repeat(64)),null);
 assert.equal(await readV4PublicJdByContent(env,'https://example.org/jobs/other',saved.jd_sha256),null);
 assert.equal(await readV4PublicJdByContent(env,'https://www.zhipin.com/job_detail/12345.html',saved.jd_sha256),null);
 const trusted=await hydrateVerifiedJobRequirements(env,{jd_version_id:saved.id,jd_sha256:saved.jd_sha256,official_url:url});
 assert.equal(trusted.source_status,'VERIFIED_PUBLIC_JD');
 assert.equal(trusted.requirements,jd.full_jd);
 await assert.rejects(saveV4PublicJobJd(env,{...raw,source_confirmed:false}),/JD_NOT_VERIFIED/);
 await assert.rejects(saveV4PublicJobJd(env,{...raw,canonical_url:'https://www.zhipin.com/job_detail/12345.html'}),/JD_NOT_VERIFIED/);
 const objectKey=[...objects.keys()][0];
 objects.set(objectKey,JSON.stringify({...JSON.parse(objects.get(objectKey)),jd_sha256:'0'.repeat(64)}));
 assert.equal(await readJobJdById(env,saved.id),null);
});
test('V4 history keeps more than ten independently labelled public recommendations',async()=>{
 const {safeHistoryJobs}=await import('../functions/_lib/match-history.js');
 const rows=Array.from({length:37},(_,i)=>({...row,id:'v4-'+i,v4_source:true,official_url:'https://careers.company'+i+'.cn/roles/'+i,match_score:84}));
 assert.equal(safeHistoryJobs(rows).length,37);
 assert.equal(safeHistoryJobs([...rows,{...rows[0],official_url:'http://localhost/a'}]).length,37);
});
test('V4 OCR requires specific explicit original-file authorization and redacts transcription',async()=>{
 const {recognizeV4Resume,V4_OCR_CONSENT}=await import('../functions/_lib/v4-resume-ocr.js');
 let calls=0;
 const req=consent=>new Request('https://hhba.work/api/match-v4/ocr',{method:'POST',headers:{'Content-Type':'application/octet-stream','X-HHBA-Resume-Format':'pdf','X-HHBA-OCR-Consent':consent},body:'%PDF-1.7\nsynthetic resume test document\n%%EOF'});
 const fetcher=async(u,options)=>{
  calls++;
  const payload=JSON.parse(options.body);
  assert.equal(payload.input[0].content[0].type,'input_file');
  assert.ok(payload.input[0].content[0].file_data.startsWith('data:application/pdf;base64,'));
  return Response.json({status:'completed',output:[{type:'message',content:[{type:'output_text',text:'负责门店运营和数据分析 synthetic@example.com'}]}]});
 };
 await assert.rejects(recognizeV4Resume(req(''),provider,fetcher),/OCR_CONSENT_REQUIRED/);
 assert.equal(calls,0);
 const result=await recognizeV4Resume(req(V4_OCR_CONSENT),provider,fetcher);
 assert.equal(calls,1);
 assert.equal(result.text,'负责门店运营和数据分析 [邮箱已隐藏]');
 assert.equal(result.partial,false);
});
test('V4 automatically resumes after a missing completion flag when it has made progress',async()=>{
 let rounds=0;
 const fetcher=async(u,options)=>{
  if(!u.endsWith('/responses'))return new Response('blocked',{status:403});
  rounds++;
  if(rounds===1)return model({jobs:[row]},[url]);
  assert.ok(JSON.parse(options.body).input.includes('上轮未明确研究是否完成'));
  return model({research_complete:true,jobs:[row]},[url]);
 };
 const r=await v4Match(fetcher,provider,resume,'上海');
 assert.equal(rounds,2);
 assert.equal(r.matches.length,1);
 assert.equal(r.native_search.research_error,undefined);
});

test('V4 checkpoint continues across separate invocations without reducing the number of jobs',async()=>{
 const jobs=Array.from({length:37},(_,i)=>({...row,url:'https://careers.v4-company'+i+'.cn/roles/'+i}));
 let modelCalls=0,pageCalls=0;
 const fetcher=async(u,opts)=>{
  if(u.endsWith('/responses')){
   modelCalls++;
   return model({research_complete:modelCalls===2,jobs:modelCalls===1?jobs.slice(0,20):jobs.slice(20)});
  }
  pageCalls++;
  return new Response('unavailable',{status:403});
 };
 let checkpoint=null,result,requests=0;
 do{
  const before=pageCalls;
  result=await v4Match(fetcher,provider,resume,'全国',{stepMode:true,checkpoint});
  requests++;
  assert.ok(pageCalls-before<=2,'at most two distinct unfamiliar pages read per invocation');
  checkpoint=result.checkpoint;
 }while(result.status==='CONTINUE'&&requests<60);
 assert.equal(result.status,'COMPLETE');
 assert.equal(modelCalls,2);
 assert.equal(result.matches.length,37);
 assert.equal(new Set(result.matches.map(j=>j.official_url)).size,37);
 assert.equal(result.native_search.candidate_links,37);
 assert.equal(pageCalls,37);
 assert.ok(requests>10);
});
test('V4 checkpoint signatures reject other accounts, changed resume, or modified state',async()=>{
 const {issueCheckpoint,verifyCheckpoint}=await import('../functions/_lib/resume-rewrite-checkpoint.js');
 const args={env:{HHBA_RESUME_AGENT_CHECKPOINT_SECRET:'synthetic-v4-checkpoint-secret-only-for-tests'},
  account:'candidate-a',blocks:[resume],job:{role:'上海'},draft:{phase:'research',rows:[[url,row]]}};
 const token=await issueCheckpoint(args);
 assert.equal(await verifyCheckpoint({...args,token}),true);
 await assert.rejects(verifyCheckpoint({...args,token,account:'candidate-b'}));
 await assert.rejects(verifyCheckpoint({...args,token,blocks:['不同简历']}));
 await assert.rejects(verifyCheckpoint({...args,token,draft:{phase:'verification',rows:[]}}));
});

test('V4 segments large match histories without losing order or Unicode',async()=>{
 const {historySegments}=await import('../functions/_lib/match-history.js');
 const jobs=Array.from({length:1000},(_,i)=>({id:'job-'+i,reason:'岗位匹配依据'.repeat(100)}));
 const chunks=historySegments(jobs);
 assert.ok(chunks.length>1);
 assert.ok(chunks.every(x=>new TextEncoder().encode(x).byteLength<=500000));
 assert.deepEqual(chunks.flatMap(x=>JSON.parse(x)),jobs);
});
test('V4 continuation claim is one-time and a failed step can release the claim',async()=>{
 const {claimAiCheckpoint}=await import('../functions/_lib/ai-checkpoint-claim.js');
 const held=new Map();
 const db={prepare(sql){return {bind(...args){return {async run(){
  if(sql.startsWith('INSERT OR IGNORE')){
   if(held.has(args[0]))return {success:true,meta:{changes:0}};
   held.set(args[0],args[1]);return {success:true,meta:{changes:1}};
  }
  if(sql.includes('token_hash=?'))held.delete(args[0]);
  return {success:true,meta:{changes:1}};
 }}}}}};
 const token='synthetic-signed-checkpoint';
 const first=await claimAiCheckpoint(db,token);
 assert.ok(first);
 assert.equal(await claimAiCheckpoint(db,token),null);
 assert.equal([...held.keys()][0].length,64);
 assert.notEqual([...held.keys()][0],token);
 await first.release();
 assert.ok(await claimAiCheckpoint(db,token));
});
test('V4 entire-document optimization advances across multiple invocation budgets',async()=>{
 const {optimizeResumeDocument}=await import('../functions/_lib/resume-optimization-task.js');
 const blocks=Array.from({length:77},(_,i)=>({id:'word-'+i,section:'experience',text:'负责真实项目'+i}));
 const input={env:{HHBA_MATCH_V4_READY:'1'},blocks,context:blocks.map(b=>b.text).join('\n'),
  job:{title:'项目管理',requirements:'真实项目经验'},signal:new AbortController().signal};
 const deps={plan:async({blocks})=>{assert.equal(blocks.length,77);return {focus:['真实经历']}},
  generate:async({blocks})=>({provider:'synthetic',suggestions:blocks.map(b=>({blockId:b.id}))}),
  audit:async({suggestions})=>suggestions};
 const ids=[];let wanted;
 do{
  const result=await optimizeResumeDocument({...input,wanted},deps);
  ids.push(...result.suggestions.map(x=>x.blockId));
  wanted=result.pendingIds;
 }while(wanted.length);
 assert.deepEqual([...ids].sort(),blocks.map(b=>b.id).sort());
});

test('V4 native Responses streaming consumes verified final response and forwards only event types',async()=>{
 const eventTypes=[];const data={status:'completed',output:[{type:'message',content:[{type:'output_text',text:'{"ok":true}'}]}]};
 const events=[{type:'response.web_search_call.searching',private_text:'not forwarded'},
  {type:'response.output_text.delta',delta:'private model output'},
  {type:'response.completed',response:data}];
 const streamed=await v4Call(async(_url,options)=>{
  assert.equal(JSON.parse(options.body).stream,true);
  assert.equal(options.headers.accept,'text/event-stream');
  return new Response(events.map(e=>'data: '+JSON.stringify(e)+'\n\n').join(''),{headers:{'content-type':'text/event-stream'}});
 },{...provider,stream:true},{input:'synthetic'}, {onEvent:event=>eventTypes.push(event)});
 assert.deepEqual(streamed,data);
 assert.deepEqual(eventTypes,['response.web_search_call.searching','response.output_text.delta']);
 await assert.rejects(v4Call(async()=>new Response('data: '+JSON.stringify(events[0])+'\n\n',{headers:{'content-type':'text/event-stream'}}),
  {...provider,stream:true},{input:'synthetic'}),/AI_PROVIDER_RESPONSE_INVALID/);
});

test('V4 reassessment accepts complete document evidence beyond legacy limits',async()=>{
 const {validReassessmentInput}=await import('../functions/_lib/resume-reassessment.js');
 const blocks=Array.from({length:35},(_,i)=>({id:'block-'+i,section:'experience',text:'真实经历'+i+'甲'.repeat(1700)}));
 const input={job_id:'jd_'+'a'.repeat(32),consent_reassessment:true,confirm_real:true,
  profile:{education:null,experience_years:5,target_roles:Array.from({length:12},(_,i)=>'岗位'+i),
   skills:Array.from({length:40},(_,i)=>({name:'技能'+i}))},before_blocks:blocks,after_blocks:blocks};
 assert.equal(validReassessmentInput(input),false);
 assert.equal(validReassessmentInput(input,{v4:true}),true);
 assert.equal(validReassessmentInput({...input,after_blocks:blocks.slice(1)},{v4:true}),false);
});
test('V4 Word score replay accepts more than eight verified revisions',async()=>{
 const {checkedWordScoreBlocks}=await import('../src/services/resumeWordScoreBridge.mjs');
 const original=[{id:'one',section:'experience',text:'真实项目第0阶段'}];
 const history=Array.from({length:15},(_,i)=>({revision:i+1,original:'真实项目第'+i+'阶段',text:'真实项目第'+(i+1)+'阶段'}));
 assert.equal(checkedWordScoreBlocks(original,history,15).ok,false);
 const result=checkedWordScoreBlocks(original,history,15,true);
 assert.equal(result.ok,true);assert.equal(result.blocks[0].text,'真实项目第15阶段');
});

test('streaming request rejection falls back to JSON without repeating completed requests',async()=>{
 const attempts=[];
 const result=await v4Call(async(url,opts)=>{
  attempts.push(JSON.parse(opts.body).stream);
  if(attempts.length===1)return new Response('stream not supported',{status:400});
  return model({ok:true});
 },{...provider,stream:true},{input:'synthetic'});
 assert.deepEqual(attempts,[true,false]);
 assert.equal(v4ParseJson(result).ok,true);
});

test('V4 changes search strategy after duplicate discoveries and finds further jobs',async()=>{
 let rounds=0;const fresh={...row,url:'https://careers.further-employer.cn/vacancies/22'};
 const result=await v4Match(async(u,options)=>{
  if(!u.endsWith('/responses'))return new Response('unavailable',{status:403});
  rounds++;
  if(rounds===3)assert.ok(JSON.parse(options.body).input.includes('换搜索策略'));
  return model({research_complete:rounds===3,jobs:rounds===3?[fresh]:[row]},[rounds===3?fresh.url:url]);
 },provider,resume,'全国');
 assert.equal(rounds,3);assert.equal(result.matches.length,2);
});
test('V4 recovers a temporary network failure before any job has been discovered',async()=>{
 let attempts=0;
 const result=await v4Match(async(u)=>{
  if(!u.endsWith('/responses'))return new Response('unavailable',{status:403});
  if(++attempts===1)throw Error('synthetic network failure');
  return model({research_complete:true,jobs:[row]},[url]);
 },provider,resume,'全国');
 assert.equal(attempts,2);assert.equal(result.matches.length,1);
});

test('V4 encrypted R2 checkpoint removes growing research state from browser request',async()=>{
 const {storeMatchCheckpoint,loadMatchCheckpoint,deleteMatchCheckpoint}=await import('../functions/_lib/v4-match-checkpoint-storage.js');
 const objects=new Map(),bucket={async put(k,v){objects.set(k,v.slice())},async get(k){const v=objects.get(k);return v?{arrayBuffer:async()=>v.buffer}:null},async delete(k){objects.delete(k)}};
 const env={HHBA_V4_MATCH_CHECKPOINT_STORAGE:'1',HHBA_MATCH_V4_CHECKPOINT_SECRET:'synthetic-key-for-encrypted-test-only',HHBA_PRIVATE_RESUMES:bucket};
 const state={rows:Array.from({length:500},(_,i)=>['https://jobs.co.cn/'+i,{reason:'测试研究资料'.repeat(200)}])};
 const now=Date.now(),pointer=await storeMatchCheckpoint(env,state,now);
 assert.ok(JSON.stringify(pointer).length<100);
 assert.deepEqual(await loadMatchCheckpoint(env,pointer,now),state);
 const bytes=[...objects.values()][0];
 assert.ok(!new TextDecoder().decode(bytes).includes('测试研究资料'));
 await assert.rejects(loadMatchCheckpoint(env,pointer,now+3600001),/AI_CHECKPOINT_EXPIRED/);
 await assert.rejects(loadMatchCheckpoint({...env,HHBA_MATCH_V4_CHECKPOINT_SECRET:'another-synthetic-key-not-authorized'},pointer,now),/AI_CHECKPOINT_INVALID/);
 await deleteMatchCheckpoint(env,pointer);
 assert.equal(objects.size,0);
});

test('V4 retains a long original job title and employer name after a transient page error',async()=>{
 const title='高级区域运营与渠道发展综合管理岗位'.repeat(10),company='跨区域综合产业发展企业集团'.repeat(12);
 const html='<script type="application/ld+json">'+JSON.stringify({'@type':'JobPosting',title,hiringOrganization:{name:company,url:'https://careers.other-motors.cn'},jobLocation:{address:{addressLocality:'上海'}},description:'<p>岗位职责</p><p>负责渠道运营与区域管理，完善门店运营业务流程并开展销售数据分析。</p><p>持续协调跨部门业务并提供管理支持。</p><p>任职要求</p><p>具有相关业务运营经验、沟通能力和项目管理经验。</p><p>具备独立分析和组织协调能力。</p>'})+'</script><h1>'+title+'</h1>';
 let calls=0,secondSignal;
 const jd=await v4ReadEmployerJob(url,{fetcher:async(u,options)=>{
  calls++;if(calls===1)return new Response('temporary',{status:503});
  secondSignal=options.signal;return new Response(html,{headers:{'content-type':'text/html'}});
 }});
 assert.equal(calls,2);assert.equal(secondSignal,undefined);
 assert.equal(jd.title,title);assert.equal(jd.company,company);
});
test('V4 history retains all sources and complete long content',async()=>{
 const {safeHistoryJobs,historyTextSegments}=await import('../functions/_lib/match-history.js');
 const sources=Array.from({length:12},(_,i)=>({url:'https://careers.other-motors.cn/details/'+i,kind:'EMPLOYER_PAGE_CANDIDATE'}));
 const long='公开岗位要求与评分依据'.repeat(30000);
 const job={...row,id:'v4-history',v4_source:true,official_url:url,title:'原始岗位名称'.repeat(35),company:'原始企业名称'.repeat(35),score_basis:long,recommendation_reason:long,evidence_excerpt:long,requirements_basis:long,evidence_sources:sources};
 const [saved]=safeHistoryJobs([job]);
 assert.equal(saved.title,job.title);assert.equal(saved.company,job.company);assert.equal(saved.evidence_sources.length,12);
 for(const field of ['score_basis','recommendation_reason','evidence_excerpt','requirements_basis'])assert.equal(saved[field],long);
 const serialized=JSON.stringify([saved]),segments=historyTextSegments(serialized);
 assert.ok(segments.length>1);assert.equal(segments.map(x=>JSON.parse(x)).join(''),serialized);
});
test('V4 interrupted task records are encrypted, isolated by owner and exact input, and recoverable',async()=>{
 const {matchTaskKey,saveMatchTask,readMatchTask}=await import('../functions/_lib/v4-match-checkpoint-storage.js');
 const objects=new Map(),bucket={async put(k,v){objects.set(k,v.slice())},async get(k){const v=objects.get(k);return v?{arrayBuffer:async()=>v.buffer}:null}};
 const env={HHBA_V4_MATCH_CHECKPOINT_STORAGE:'1',HHBA_MATCH_V4_CHECKPOINT_SECRET:'synthetic-key-for-recovery-testing-only',HHBA_PRIVATE_RESUMES:bucket};
 const id=crypto.randomUUID(),input={text:'synthetic resume',role:'全国'};
 const a=await matchTaskKey(env,'candidate-a',id,input),b=await matchTaskKey(env,'candidate-b',id,input),c=await matchTaskKey(env,'candidate-a',id,{...input,role:'上海'});
 assert.notEqual(a,b);assert.notEqual(a,c);
 const now=Date.now(),checkpoint={checkpoint:{phase:'research',rows:[[url,{title:'公开研究状态'}]]}};
 await saveMatchTask(env,a,checkpoint,now);
 assert.deepEqual(await readMatchTask(env,a,now),checkpoint);
 assert.equal(await readMatchTask(env,b,now),null);assert.equal(await readMatchTask(env,c,now),null);
 assert.ok(!new TextDecoder().decode([...objects.values()][0]).includes('公开研究状态'));
 await saveMatchTask(env,a,{result:{status:'COMPLETE',matches:[row]}},now);
 assert.equal((await readMatchTask(env,a,now)).result.status,'COMPLETE');
 assert.equal(await readMatchTask(env,a,now+23*3600000+1),null);
});

test('V4 official-only research excludes known and newly identified commercial platforms and preserves unfamiliar employer',async()=>{
 const board='https://www.zhipin.com/job_detail/123.html',unknownBoard='https://new-market.cn/roles/55',unconfirmed='https://unknown-employer.cn/roles/77',official=url;
 const html='<script type="application/ld+json">'+JSON.stringify({'@type':'JobPosting',title:row.title,hiringOrganization:{name:row.company,url:'https://careers.other-motors.cn'},jobLocation:{address:{addressLocality:'上海'}},description:'<p>岗位职责</p><p>负责渠道运营和经销商业务流程管理及销售数据分析。</p><p>负责业务沟通和门店管理。</p><p>任职要求</p><p>熟悉渠道运营和经销商业务流程，具备项目沟通能力。</p><p>具备独立分析和组织协调能力。</p>'})+'</script>';
 const reports=[],partials=[],reads=[];let queries=0;
 const result=await v4Match(async(u,opts)=>{
  if(!u.endsWith('/responses')){reads.push(u);return u===official?new Response(html,{headers:{'content-type':'text/html'}}):new Response('unavailable',{status:403});}
  const payload=JSON.parse(opts.body);
  if(payload.tools){queries++;assert.ok(payload.input.includes('zhipin.com'));assert.match(payload.instructions,/排除商业第三方招聘平台/);
   return model({research_complete:true,jobs:[{...row,url:board},{...row,url:unknownBoard,source_kind:'third_party_board'},{...row,url:unconfirmed},{...row,url:official}]},[board,unknownBoard,unconfirmed,official,'https://careers.other-motors.cn/about']);
  }
  if(payload.instructions.includes('职业画像'))return model({profile:{summary:'区域运营经验',roles:['渠道运营'],skills:[{name:'渠道管理',evidence:'汽车经销商渠道运营'}]}});
  return model({score:92,reason:'渠道经验匹配',resume_quote:'汽车经销商渠道运营',jd_quote:'渠道运营和经销商业务流程',matched:['渠道运营'],gaps:[]});
 },provider,resume,'全国',{officialOnly:true,onResearch:r=>reports.push(r),onPartial:j=>partials.push(j)});
 assert.equal(queries,1);assert.equal(result.matches.length,1);assert.equal(result.matches[0].official_url,official);
 assert.equal(result.matches[0].match_score,92);assert.equal(result.research_leads.length,1);assert.equal(result.research_leads[0].official_url,unconfirmed);
 assert.ok(!reads.includes(board)&&!reads.includes(unknownBoard));
 assert.ok(partials.flat().every(j=>![board,unknownBoard].includes(j.official_url)));
 assert.equal(result.research_report.excluded_count,2);assert.equal(result.research_report.discovered,2);
 assert.ok(reports.some(r=>r.profile.skills.some(s=>s.name==='渠道管理')));
});
test('commercial board exclusion is not an enterprise or industry whitelist',async()=>{
 const {isCommercialRecruitmentBoard}=await import('../functions/_lib/match-employer-source.js');
 assert.equal(isCommercialRecruitmentBoard('https://m.liepin.com/job/123'),true);
 assert.equal(isCommercialRecruitmentBoard('https://unknown-market.cn/jobs/123',{source_kind:'third_party_board'}),true);
 assert.equal(isCommercialRecruitmentBoard('https://careers.new-employer.cn/posting/123'),false);
 assert.equal(isCommercialRecruitmentBoard('https://university.edu.cn/hr/positions/123'),false);
 assert.equal(isCommercialRecruitmentBoard('https://company.myworkdayjobs.com/External/job/123'),false);
});
test('history research profile retains derived outcomes but not original resume quotations',async()=>{
 const {safeResearchReport}=await import('../functions/_lib/match-history.js');
 const report=safeResearchReport({profile:{summary:'渠道运营',skills:[{name:'渠道管理',evidence:'ORIGINAL_RESUME_QUOTE'}],facts:[{quote:'ORIGINAL_RESUME_QUOTE'}],target_roles:['运营']},rounds:[{round:1,queries:['企业官网 区域运营'],added:3}],excluded_count:2,discovered:3,search_source_count:435,search_mode:'source_pool',final_target:30});
 assert.equal(report.profile.skills[0].name,'渠道管理');
 assert.ok(!JSON.stringify(report).includes('ORIGINAL_RESUME_QUOTE'));assert.equal(report.rounds[0].added,3);
 assert.equal(report.search_source_count,435);assert.equal(report.search_mode,'source_pool');assert.equal(report.final_target,30);assert.equal(report.candidate_target,undefined);
});
test('new report-first workspace is independent of old stage panels and model execution',async()=>{
 const {readFile}=await import('node:fs/promises');
 const experience=await readFile(new URL('../src/components/ReportFirstMatchExperience.tsx',import.meta.url),'utf8');
 const dialog=await readFile(new URL('../src/components/CandidateMatchNativeDialog.tsx',import.meta.url),'utf8');
 assert.match(dialog,/!optimizedJobUrl&&<ReportFirstErrorBoundary>/,'report view faults must be contained by an error boundary');
 assert.match(dialog,/<ReportFirstMatchExperience/);
 assert.match(experience,/role="tablist"/);
 for(const name of ['研究报告','机会探索','职业画像','岗位详情'])assert.ok(experience.includes(name));
 assert.match(experience,/useState<View>\('profile'\)/);
  assert.match(experience,/<ResearchGlassOrb pending=\{pending\}/);
  assert.match(experience,/onOpenReport=\{url=>\{setSelectedUrl\(url\);setView\('reports'\)\}\}/);
  assert.doesNotMatch(experience,/firstDelivered/);
 assert.match(experience,/const fullReport=/);
 assert.doesNotMatch(experience,/AbortController|fetch\(/);
});

test('V4 accepts a separate authorized recruitment system with independently read employer link',async()=>{
 const {v4EmployerAuthorization}=await import('../functions/_lib/v4-open-job-evidence.js');
 const target='https://new-ats.cn/tenant/roles/112',proof='https://brand-new-employer.cn/recruitment';
 const html='<html><head><meta property="og:site_name" content="新企业集团"><title>新企业集团官方招聘</title></head><body><a href="'+target+'">查看岗位</a></body></html>';
 const fetcher=async()=>new Response(html,{headers:{'content-type':'text/html'}});
 assert.equal(await v4EmployerAuthorization(target,'新企业集团',proof,{fetcher}),true);
 assert.equal(await v4EmployerAuthorization(target,'其他企业',proof,{fetcher}),false);
 assert.equal(await v4EmployerAuthorization(target,'新企业集团','https://www.zhipin.com/job/112',{fetcher}),false);
});
test('V4 excludes an unfamiliar commercial board discovered from the actual page identity',async()=>{
 const u='https://unknown-market.cn/jobs/32';
 const html='<meta property="og:site_name" content="全国商业招聘平台"><h1>职位招聘</h1>';
 await assert.rejects(v4ReadEmployerJob(u,{fetcher:async()=>new Response(html,{headers:{'content-type':'text/html'}})}),/V4_COMMERCIAL_BOARD_EXCLUDED/);
});

test('legacy source-pool checkpoints still admit twenty concrete jobs even with hundreds of search sources',async()=>{
 const jobs=Array.from({length:502},(_,i)=>({...row,company:'新企业'+(i+1),title:'区域运营岗位'+(i+1),url:'https://careers.new-employer.cn/roles/'+(i+1),fit_summary:'适合区域运营经验',requirements:'渠道运营和经销商业务流程'}));
 const board={...jobs[0],url:'https://www.zhipin.com/job_detail/123.html'},duplicate={...jobs[0],url:jobs[0].url+'?utm_source=search'},generic={company:'待核实',title:'职位详情待核实',location:'上海',url:'https://careers.new-employer.cn/'};
 let searches=0,deep=0,parsed=0;const readIds=new Set(),scoreIds=new Set(),reportIds=[];
 const report={suitable:true,score:92,reason:'真实区域渠道经验与岗位需求对应，评分来自职责与实际简历逐项比较。',resume_quote:'汽车经销商渠道运营',jd_quote:'渠道运营和经销商业务流程',matched:['渠道运营'],gaps:['具体产品经验待核实'],comparisons:[{jd_quote:'渠道运营和经销商业务流程',resume_quote:'汽车经销商渠道运营',status:'supported',analysis:'有真实渠道运营经历，与招聘职责直接相关。'}],strengths:'具备实际渠道管理能力。',risks:'没有具体产品经验的证据。',career_development:'可迁移到区域运营方向。',optimization_advice:'突出原有的渠道管理经历。',competition:'已有直接相关经历，但不能推断录用概率。',extra_sections:[{title:'补充研究',content:'岗位具体业务以官网为准。'}]};
 const fetcher=async(u,opts)=>{
  if(!u.endsWith('/responses')){
   const id=Number(new URL(u).pathname.split('/').pop());readIds.add(id);
   if(id===500)return new Response('职位已关闭',{headers:{'content-type':'text/html'}});
   const html='<script type="application/ld+json">'+JSON.stringify({'@type':'JobPosting',title:'区域运营岗位'+id,hiringOrganization:{name:'新企业'+id,url:'https://careers.new-employer.cn'},jobLocation:{address:{addressLocality:'上海'}},description:'<p>岗位职责</p><p>负责渠道运营和经销商业务流程管理及销售数据分析。</p><p>负责业务沟通和门店管理。</p><p>任职要求</p><p>熟悉渠道运营和经销商业务流程，具备项目沟通能力。</p><p>具备独立分析和组织协调能力。</p>'})+'</script>';
   return new Response(html,{headers:{'content-type':'text/html'}});
  }
  const payload=JSON.parse(opts.body),input=JSON.parse(payload.input);
  if(payload.instructions.includes('公开招聘来源研究员'))return model({sources:[],research_complete:true,completion_reason:'无其他可靠来源'});
  if(payload.instructions.includes('专业求职研究 AI')){searches++;const inspected=input.unclassified_public_sources?.includes(generic.url);return model({research_complete:true,completion_reason:'已充分覆盖',jobs:[board,generic,jobs[0],duplicate,...jobs.slice(1)],reviewed_sources:inspected?[{url:generic.url,status:'official_entry',reason:'企业招聘入口，不是具体岗位'}]:[]},[...jobs.map(j=>j.url),...(inspected?[generic.url]:[])]);}
  if(payload.instructions.includes('自主整理个人职业画像')){parsed++;return model({profile:{summary:'渠道运营经历',roles:['渠道运营'],facts:[{kind:'work',quote:'汽车经销商渠道运营'}]}});}
  const id=Number(input.job.title.replace('区域运营岗位',''));
  const score=id===498?99:id===497?98:70;
  if(input.established_score!==undefined){
   assert.equal(readIds.size,20,'only the first 20 admitted candidates are verified');assert.equal(scoreIds.size,20,'all admitted official JDs are scored');
   deep++;reportIds.push(id);assert.equal(input.established_score,score);
   return model(id===497?{suitable:false,reason:'深度核验发现硬性差距'}:{...report,score});
  }
  scoreIds.add(id);return model({suitable:id!==499,score:id===499?40:score,reason:report.reason,resume_quote:report.resume_quote,jd_quote:report.jd_quote,matched:report.matched,gaps:report.gaps});
 };
 const legacyCheckpoint={phase:'research',search_mode:'source_pool',source_stop_target:20,
  final_target:20,round:0,rows:[],toolUrls:[],profile:{summary:'渠道运营经历',
   target_roles:['渠道运营'],skills:[],facts:[{kind:'work',quote:'汽车经销商渠道运营'}]}};
 const result=await v4Match(fetcher,provider,resume,'全国',{
  officialOnly:true,curated:true,checkpoint:legacyCheckpoint});
 assert.equal(parsed,0,'historical checkpoint reuses its already-saved profile');
 assert.equal(searches,1,'existing legacy 20-candidate task keeps its pinned stop rule');
 assert.equal(result.research_report.discovered,20);
 assert.equal(result.research_report.search_mode,'source_pool');
 assert.equal(result.research_report.candidate_target,undefined);
 assert.equal(result.research_report.search_source_count,502,'all actual search citations are retained independently from admitted job count');
 assert.equal(result.research_report.final_target,20);assert.equal(result.matches.length,20);
 assert.equal(readIds.size,20);assert.equal(scoreIds.size,20);assert.equal(deep,20);
 assert.equal(reportIds.length,20);
 assert.equal(result.native_search.jd_verification.scored,20);
 assert.equal(result.native_search.jd_verification.eligible,20);
 assert.ok(result.matches.every(j=>!j.excluded_board));
 assert.ok(result.matches.every(j=>j.research_detail?.comparisons?.length&&j.score_evidence_status==='GROUNDED_JD_RESUME_QUOTES'));
 assert.equal(result.can_continue,false);
 assert.equal(result.research_leads.length,0,'unadmitted candidates must not leak into the final report');
 assert.ok(!result.matches.some(j=>j.title==='区域运营岗位499'),'concrete job cap must prevent tail admissions');
});
test('curated report rejects invented CV quotes but accepts flexible evidence-backed structure',async()=>{
 const {validateCuratedReport,curatedUrl,candidateKey,concreteCandidate}=await import('../functions/_lib/v4-curated-reports.js');
 const jd='负责渠道运营和经销商业务流程管理。';
 const v={suitable:true,score:88,reason:'依据原文',strengths:'优势',risks:'差距',career_development:'发展',optimization_advice:'建议',competition:'竞争力',resume_quote:'汽车经销商渠道运营',jd_quote:'渠道运营和经销商业务流程',comparisons:[{jd_quote:'渠道运营和经销商业务流程',resume_quote:'汽车经销商渠道运营',status:'supported',analysis:'对照原文'}]};
 assert.equal(validateCuratedReport(v,resume,jd).ok,true);
 assert.equal(validateCuratedReport({...v,comparisons:[{...v.comparisons[0],resume_quote:'虚构管理一百家企业'}]},resume,jd).ok,false);
 assert.equal(validateCuratedReport({...v,risks:''},resume,jd).ok,true);
 assert.equal(validateCuratedReport({suitable:false},resume,jd).declined,true);
 assert.equal(curatedUrl(url+'?utm_source=test'),url);
 assert.equal(candidateKey(row),candidateKey({...row,url:url+'?utm_source=x'}));
 assert.equal(concreteCandidate({company:'待核实',title:'职位详情待核实',location:'上海'}),false);
});
test('curated modal keeps a single swipeable job dossier and the complete verified report below it',async()=>{
 const {readFile}=await import('node:fs/promises');
 const ui=await readFile(new URL('../src/components/MatchResearchPanels.tsx',import.meta.url),'utf8');
 assert.match(ui,/const jdJob=browseItems\[currentJdIndex\]/);
 assert.match(ui,/const browseItems=\[\.\.\.jdItems,\.\.\.all\.filter/);
 assert.match(ui,/onTouchEnd=/);assert.match(ui,/onWheel=/);
 assert.match(ui,/<ReportPager count=\{browseItems.length\}/);
 assert.match(ui,/<JobResearchDossier job=\{jdJob\}\/>/);
 assert.match(ui,/<JdResearchContent job=\{jdJob\}/);
 assert.match(ui,/<CuratedJobReport detail=\{jdJob\.research_detail\}/);
 const report=await readFile(new URL('../src/components/CuratedJobReport.tsx',import.meta.url),'utf8');
 assert.match(report,/岗位要求与简历经历逐项对照/);assert.match(report,/detail\.comparisons\.map/);
 assert.doesNotMatch(report,/\.slice\(/);
});

test('research overview is driven by observed evidence, not animated provider-call theater',async()=>{
 const {readFile}=await import('node:fs/promises');
 const panels=await readFile(new URL('../src/components/MatchResearchPanels.tsx',import.meta.url),'utf8');
 const dialog=await readFile(new URL('../src/components/CandidateMatchNativeDialog.tsx',import.meta.url),'utf8');
 const css=await readFile(new URL('../src/styles/job-research-dossier.css',import.meta.url),'utf8');
 assert.match(panels,/const sourceCount=report\?\.search_source_count\?\?0/);
 assert.match(panels,/const completedReports=all\.filter/);
 assert.match(panels,/const verified=all\.filter\(confirmed\)/);
 assert.match(panels,/已收到检索来源/);
 assert.match(panels,/已收录具体岗位/);
 assert.match(panels,/完整研究报告/);
 assert.doesNotMatch(panels,/数量不设上限/);
 assert.doesNotMatch(panels,/key=\{mainCount\}|hhba-search-progress-unbounded/);
 assert.match(panels,/activity\?\.message/);
 assert.match(panels,/setArrival\(old=>/);
 assert.doesNotMatch(panels,/setInterval|setTimeout|Math\.random|fetch\(/);
 const experience=await readFile(new URL('../src/components/ReportFirstMatchExperience.tsx',import.meta.url),'utf8');
 assert.match(dialog,/<ReportFirstMatchExperience/);
 assert.match(experience,/const sourceCount=report\?\.search_source_count\|\|0/);
 assert.match(experience,/const ready=useMemo\(\(\)=>all\.map\(readableReportJob\)/);
 assert.match(experience,/useState<View>\('profile'\)/);
  assert.match(experience,/<ResearchGlassOrb pending=\{pending\}/);
  assert.match(experience,/onOpenReport=\{url=>\{setSelectedUrl\(url\);setView\('reports'\)\}\}/);
  assert.doesNotMatch(experience,/firstDelivered/);
 assert.match(panels,/全部已收到候选岗位/);
 assert.match(css,/max-width:640px/);
 assert.match(css,/hhba-job-dossier-milestones/);
});


test('curated V4 recovers an inaccessible official lead and expands insufficient results without re-scoring previous jobs',async()=>{
 const original='https://careers.recovery-employer.cn/jobs/one',alternate='https://careers.recovery-employer.cn/jobs/one-detail',second='https://careers.recovery-employer.cn/jobs/two';
 const make=(url,title)=>({company:'恢复企业',title,location:'上海',url,source_kind:'employer_official'});
 const one=make(original,'渠道运营一'),two=make(second,'渠道运营二');
 const jd='负责渠道运营和经销商业务流程管理。具有渠道运营经验，能够分析数据及协调业务。';
 let searches=0,recovered=0;const scored=[],reported=[];
 const fetcher=async(u,opts)=>{
  if(!u.endsWith('/responses')){
   if(u===original)return new Response('unavailable',{status:403});
   if(u!==alternate&&u!==second)return new Response('not found',{status:404});
   const html='<script type="application/ld+json">'+JSON.stringify({'@type':'JobPosting',title:u===alternate?one.title:two.title,hiringOrganization:{name:one.company,url:'https://careers.recovery-employer.cn'},jobLocation:{address:{addressLocality:'上海'}},description:jd})+'</script>';
   return new Response(html,{headers:{'content-type':'text/html'}});
  }
  const p=JSON.parse(opts.body),i=JSON.parse(p.input);
  if(p.instructions.includes('自主整理个人职业画像'))return model({profile:{summary:'渠道运营经历',roles:['渠道运营'],facts:[{kind:'work',quote:'汽车经销商渠道运营'}]}});
  if(p.instructions.includes('公开招聘来源研究员')){recovered++;return model({sources:[{url:alternate}],research_complete:true,completion_reason:'找到同一岗位的官方详情'},[alternate]);}
  if(p.instructions.includes('专业求职研究 AI')){
   searches++;
   const expanded=String(i.recovery_hint).includes('正式推荐')||String(i.recovery_hint).includes('最终仅有')||searches>=3;
   return model({research_complete:true,completion_reason:'已探索其他官方来源',jobs:expanded?[two]:[one]},[expanded?second:original]);
  }
  const assessment={suitable:true,score:i.job.title===two.title?97:85,reason:'原文支持渠道运营',resume_quote:'汽车经销商渠道运营',jd_quote:'渠道运营和经销商业务流程'};
  if(i.established_score!==undefined){reported.push(i.job.title);return model(assessment);}
  scored.push(i.job.title);return model(assessment);
 };
 const result=await v4Match(fetcher,provider,resume,'全国',{officialOnly:true,curated:true});
 assert.ok(searches>=3);assert.equal(recovered,1);
 assert.equal(scored.filter(t=>t===one.title).length,1);
 assert.equal(scored.filter(t=>t===two.title).length,1);
 assert.equal(reported.length,2);
 assert.equal(result.matches.length,2);
 assert.equal(result.matches[0].title,two.title);
 assert.ok(result.matches.some(j=>j.official_url===alternate));
 assert.equal(result.native_search.stage,'partial');
 assert.ok(result.native_search.diagnostics.UNDERFILLED_EXPANSION>=1);
});


test('V4 curated provider interruption does not mark the current research as finished',async()=>{
 const {isV4RetryableProviderError}=await import('../functions/_lib/simple-match-v4.js');
 assert.equal(isV4RetryableProviderError('AI_PROVIDER_RATE_LIMITED'),true);
 assert.equal(isV4RetryableProviderError('AI_PROVIDER_KEY_REJECTED'),false);
 await assert.rejects(()=>v4Match(async()=>new Response(null,{status:429}),provider,resume,'全国',{curated:true,officialOnly:true,stepMode:true}),/AI_PROVIDER_RATE_LIMITED/);
});


test('V4 independently verifies deeply nested public JSON and a multi-page employer authorization chain',async()=>{
 const {v4EmployerAuthorization}=await import('../functions/_lib/v4-open-job-evidence.js');
 const root='https://example-employer.cn/',portal='https://jobs.example-employer.cn/openings',detail='https://jobs.example-employer.cn/post/123';
 let nested={'@type':'JobPosting',title:'运营岗位',hiringOrganization:{name:'示例企业',url:'https://example-employer.cn'},jobLocation:{address:{addressLocality:'上海'}},description:'负责运营管理，具备沟通协调能力。'};
 for(let i=0;i<15;i++)nested={nested};
 const fetcher=async u=>u===root?new Response('<title>示例企业官网</title><a href="'+portal+'">招聘</a>',{headers:{'content-type':'text/html'}}):u===portal?new Response('<a href="'+detail+'">岗位详情</a>',{headers:{'content-type':'text/html'}}):Response.json(nested);
 const jd=await v4ReadEmployerJob(detail,{fetcher});
 assert.equal(jd.title,'运营岗位');assert.equal(jd.full_jd,'负责运营管理，具备沟通协调能力。');
 assert.equal(await v4EmployerAuthorization(detail,'示例企业',[root,portal],{fetcher}),true);
 assert.equal(await v4EmployerAuthorization(detail,'示例企业',root,{fetcher}),false);
});


test('curated V4 performs final AI review even when initial search finds zero candidates',async()=>{
 let searches=0,profileCalls=0;const fixture={...row};
 const jd='<script type="application/ld+json">'+JSON.stringify({'@type':'JobPosting',title:fixture.title,hiringOrganization:{name:fixture.company,url:'https://careers.other-motors.cn'},jobLocation:{address:{addressLocality:'上海'}},description:'负责渠道运营和经销商业务流程管理，具备沟通协调能力。'})+'</script>';
 const fetcher=async(u,opts)=>{
  if(!u.endsWith('/responses'))return new Response(jd,{headers:{'content-type':'text/html'}});
  const p=JSON.parse(opts.body),input=JSON.parse(p.input);
  if(p.instructions.includes('自主整理个人职业画像')){profileCalls++;return model({profile:{summary:'渠道运营经历',roles:['渠道运营'],facts:[{kind:'work',quote:'汽车经销商渠道运营'}]}});}
  if(p.instructions.includes('专业求职研究 AI')){
   searches++;
   const review=input.review_context!==null;
   return model({research_complete:true,completion_reason:'已复查官方招聘来源',jobs:review?[fixture]:[]},review?[url]:[]);
  }
  return model({suitable:true,score:85,reason:'原文支持',resume_quote:'汽车经销商渠道运营',jd_quote:'渠道运营和经销商业务流程'});
 };
 const result=await v4Match(fetcher,provider,resume,'全国',{officialOnly:true,curated:true});
 assert.equal(profileCalls,1);
 assert.ok(searches>=2);
 assert.equal(result.matches.length,1);
 assert.ok(result.native_search.diagnostics.AI_FINAL_REVIEW>=1);
 assert.equal(result.native_search.stage,'partial');
});


test('V4 dynamic page reading uses a public-origin-scoped, read-only browser action',async()=>{
 const {v4RenderPublicJobDocument}=await import('../functions/_lib/v4-open-job-evidence.js');
 let captured;
 const browser={quickAction:async(action,args)=>{captured={action,args};return new Response('<title>区域运营岗位</title><p>负责渠道运营及门店管理。</p>',{headers:{'content-type':'text/html'}})}};
 const result=await v4RenderPublicJobDocument(url,{browser});
 assert.equal(captured.action,'content');
 assert.equal(captured.args.url,url);
 assert.ok(new RegExp(captured.args.allowRequestPattern[0]).test(url));
 assert.ok(!new RegExp(captured.args.allowRequestPattern[0]).test('https://careers.other-motors.cn.evil.cn/'));
 assert.equal(result.rendered,true);
 assert.match(result.plain,/负责渠道运营/);
 await assert.rejects(()=>v4RenderPublicJobDocument('https://127.0.0.1/',{browser}),/V4_UNSAFE_URL/);
 await assert.rejects(()=>v4RenderPublicJobDocument(url,{browser:{quickAction:async()=>new Response(null,{status:429})}}),/V4_BROWSER_QUOTA_OR_RATE_LIMIT/);
});


test('research memory pages preserve every candidate without a hard count limit',async()=>{
 const {v4ResearchMemoryPage}=await import('../functions/_lib/v4-research-tools.js');
 const data=Array.from({length:730},(_,i)=>({id:i,text:'candidate '.repeat(50)}));
 const collected=[];let cursor=0;
 do{const page=v4ResearchMemoryPage(data,cursor,4000);collected.push(...page.items);cursor=page.next_cursor;}while(cursor!==null);
 assert.deepEqual(collected,data);
});
test('AI-selected tools can read public source windows and reject unrelated URLs',async()=>{
 const {v4RunResearchAction}=await import('../functions/_lib/v4-research-tools.js');
 const content='A'.repeat(3000000);
 const opts={collections:{candidates:[],sources:[url],unresolved:[]},knownUrls:new Set([url]),fetcher:async()=>new Response(content,{headers:{'content-type':'text/plain'}})};
 const first=await v4RunResearchAction({type:'read_page',mode:'window',url,offset:0},opts);
 assert.equal(first.ok,true);assert.equal(first.complete_document,false);assert.equal(first.next_offset,262144);
 const next=await v4RunResearchAction({type:'read_page',mode:'window',url,offset:first.next_offset},opts);
 assert.equal(next.offset,262144);assert.equal(next.text.length,262144);
 const rejected=await v4RunResearchAction({type:'read_page',url:'https://private.invalid/'},opts);
 assert.equal(rejected.ok,false);
});


test('V4 recognizes explicit upstream context overflow without claiming completion',async()=>{
 await assert.rejects(()=>v4Call(async()=>Response.json({error:{code:'context_length_exceeded'}},{status:400}),provider,{input:'synthetic'}),/AI_PROVIDER_CONTEXT_TOO_LARGE/);
});


test('V4 model-selected batches retain multiple candidate groups and support scoring/report research',async()=>{
 const second={...row,title:'区域运营支持',url:url+'-second'};
 const jd='负责渠道运营和经销商业务流程管理，要求具备渠道运营经验及销售人员培训能力。';
 let search=0,toolBatch=false,profileTools=false,scoreCount=0,reportCount=0;
 const fetcher=async(u,opts)=>{
  if(!u.endsWith('/responses'))return new Response('<script type="application/ld+json">'+JSON.stringify({'@type':'JobPosting',title:u===second.url?second.title:row.title,hiringOrganization:{name:row.company,url:'https://careers.other-motors.cn'},jobLocation:{address:{addressLocality:'上海'}},description:jd})+'</script>',{headers:{'content-type':'text/html'}});
  const p=JSON.parse(opts.body),i=JSON.parse(p.input);
  if(p.instructions.includes('自主整理个人职业画像')){
   if(!i.research_tool_results)return model({research_actions:[{type:'text_page',collection:'resume',offset:0}]});
   profileTools=i.research_tool_results[0].text===resume;return model({profile:{summary:'渠道运营经验',roles:['渠道运营'],facts:[{kind:'work',quote:'汽车经销商渠道运营'}]}});
  }
  if(p.instructions.includes('专业求职研究 AI')){
   search++;
   if(search===1)return model({research_complete:false,jobs:[row],positions:[second],research_actions:[{type:'memory',collection:'candidates',cursor:0},{type:'memory',collection:'sources',cursor:0}]},[url,second.url]);
   if(search===2)toolBatch=i.research_tool_result?.results?.length===2&&i.research_tool_result.results[0].items.length===2;
   return model({research_complete:true,completion_reason:'已充分复查',jobs:[]});
  }
  if(!i.research_tool_results)return model({research_actions:[{type:'text_page',collection:'resume',offset:0},{type:'text_page',collection:'jd',offset:0}]});
  assert.equal(i.research_tool_results.length,2);assert.equal(i.research_tool_results[0].text,resume);assert.equal(i.research_tool_results[1].text,jd);
  if(i.established_score!==undefined)reportCount++;else scoreCount++;
  return model({suitable:true,score:85,reason:'原文支持',resume_quote:'汽车经销商渠道运营',jd_quote:'渠道运营和经销商业务流程'});
 };
 const result=await v4Match(fetcher,provider,resume,'全国',{curated:true,officialOnly:true});
 assert.equal(result.matches.length,2);assert.equal(scoreCount,2);assert.equal(reportCount,2);assert.ok(toolBatch&&profileTools);
});
test('V4 stage pagination delivers all original pages before accepting a final assessment',async()=>{
 const {v4StageResearchCall}=await import('../functions/_lib/v4-research-tools.js');
 const longResume='简历原文'.repeat(30000),longJd='岗位要求'.repeat(30000),seen={resume:[],jd:[]};
 const r=await v4StageResearchCall(async p=>{
  const i=JSON.parse(p.input);
  if(!i.original_text_pages)throw Object.assign(Error('context'),{code:'AI_PROVIDER_CONTEXT_TOO_LARGE'});
  for(const page of i.research_tool_results||[])seen[page.collection].push(page.offset);
  return {status:'completed',output:[],value:{score:85}};
 },{instructions:'test',input:JSON.stringify({resume_text:longResume,job:{full_jd:longJd}})},{parse:r=>r.value,resume:longResume,jd:longJd});
 assert.equal(r.value.score,85);assert.ok(seen.resume.length>=2&&seen.jd.length>=2);
});


test('V4 public evidence ledger retains old tool pages and exposes exact text by record index',async()=>{
 const {v4RememberPublicResult,v4EvidencePage,v4EvidenceIndex}=await import('../functions/_lib/v4-research-tools.js');
 const ledger=[];
 const first={type:'read_page',ok:true,url,mode:'static',text:'第一轮招聘原文',offset:0};
 v4RememberPublicResult(ledger,first);v4RememberPublicResult(ledger,first);
 v4RememberPublicResult(ledger,{...first,text:'更新后的招聘原文'});
 assert.equal(ledger.length,2);assert.equal(v4EvidenceIndex(ledger).length,2);
 assert.equal(v4EvidencePage(ledger,{index:0,offset:0},1000).text,first.text);
 assert.equal(v4EvidencePage(ledger,{index:1,offset:0},1000).text,'更新后的招聘原文');
 v4RememberPublicResult(ledger,{type:'text_page',ok:true,collection:'resume',text:'私有原文'});
 assert.equal(ledger.length,2);
});


test('V4 stage retains earlier public evidence while later tool results arrive',async()=>{
 const {v4StageResearchCall}=await import('../functions/_lib/v4-research-tools.js');
 const ledger=[];let calls=0;
 const result=await v4StageResearchCall(async p=>{
  const i=JSON.parse(p.input);calls++;
  if(calls===1)return {value:{research_action:{type:'read_page',url,mode:'static'}}};
  if(calls===2)return {value:{research_action:{type:'text_page',collection:'resume',offset:0}}};
  if(calls===3){assert.equal(i.research_evidence.total,2);return {value:{research_action:{type:'evidence',index:0,offset:0}}};}
  assert.equal(i.research_tool_results[0].text,'官方岗位原文');return {value:{score:85}};
 },{instructions:'test',input:JSON.stringify({resume_text:resume})},{parse:r=>r.value,sourceUrls:[url],resume,ledger,fetcher:async()=>new Response('官方岗位原文',{headers:{'content-type':'text/plain'}})});
 assert.equal(result.value.score,85);assert.equal(ledger.length,1);assert.equal(ledger[0].text,'官方岗位原文');
});


test('V4 stage can independently refresh a public source retained by an earlier stage',async()=>{
 const {v4StageResearchCall}=await import('../functions/_lib/v4-research-tools.js');
 const ledger=[{type:'read_page',mode:'static',url,offset:0,text:'older JD'}];let calls=0;
 await v4StageResearchCall(async p=>{
  const i=JSON.parse(p.input);calls++;
  if(calls===1)return {value:{research_action:{type:'read_page',url,mode:'static'}}};
  assert.equal(i.research_tool_results[0].ok,true);
  assert.equal(i.research_tool_results[0].text,'updated JD');return {value:{score:85}};
 },{instructions:'test',input:'{}'},{parse:r=>r.value,ledger,fetcher:async()=>new Response('updated JD',{headers:{'content-type':'text/plain'}})});
 assert.equal(calls,2);assert.equal(ledger.length,2);
});
test('V4 preserves candidate groups both inside and outside a result wrapper',async()=>{
 const extra={...row,title:'区域运营支持',url:url+'-extra'};let calls=0;
 const result=await v4Match(async(u,options)=>{
  if(!u.endsWith('/responses'))return new Response('blocked',{status:403});
  calls++;return model({research_complete:true,jobs:[row],result:{positions:[extra]}},[url,extra.url]);
 },provider,resume,'全国');
 assert.equal(calls,1);assert.equal(result.matches.length,2);
});

test('curated V4 completed research can resume the same candidate pool and re-rank globally',async()=>{
 const second={...row,title:'渠道运营支持',url:url+'-next'};
 const jd='负责渠道运营和经销商业务流程管理，具备渠道运营经验和销售人员培训能力。';
 const scored=[],reported=[];let expanded=false,profiles=0;
 const fetcher=async(u,opts)=>{
  if(!u.endsWith('/responses'))return new Response('<script type="application/ld+json">'+JSON.stringify({'@type':'JobPosting',title:u===second.url?second.title:row.title,hiringOrganization:{name:row.company,url:'https://careers.other-motors.cn'},jobLocation:{address:{addressLocality:'上海'}},description:jd})+'</script>',{headers:{'content-type':'text/html'}});
  const p=JSON.parse(opts.body),i=JSON.parse(p.input);
  if(p.instructions.includes('自主整理个人职业画像')){profiles++;return model({profile:{summary:'渠道运营经验',roles:['渠道运营'],facts:[{kind:'work',quote:'汽车经销商渠道运营'}]}});}
  if(p.instructions.includes('专业求职研究 AI'))return model({research_complete:true,completion_reason:'已完成覆盖',jobs:expanded?[second]:[row]},[expanded?second.url:url]);
  const assessment={suitable:true,score:i.job.title===second.title?98:85,reason:'原文支持',resume_quote:'汽车经销商渠道运营',jd_quote:'渠道运营和经销商业务流程'};
  if(i.established_score!==undefined)reported.push(i.job.title);else scored.push(i.job.title);
  return model(assessment);
 };
 const first=await v4Match(fetcher,provider,resume,'全国',{curated:true,allowContinue:true});
 assert.equal(first.can_continue,true);assert.equal(first.matches.length,1);assert.ok(first.resume_checkpoint);
 expanded=true;
 const next=await v4Match(fetcher,provider,resume,'全国',{curated:true,allowContinue:true,checkpoint:first.resume_checkpoint});
 assert.equal(profiles,1);assert.deepEqual(scored,[row.title,second.title]);assert.equal(reported.length,2);assert.equal(next.matches.length,2);assert.equal(next.matches[0].title,second.title);
});


test('fallback JD research keeps only independently read quotes, never promotes AI inference',async()=>{
 const {groundJdResearch,mergeJobEvidence,nextVerificationBatch}=await import('../functions/_lib/v4-jd-research.js');
 const {qualifiedReport}=await import('../functions/_lib/v4-curated-reports.js');
 const {safeHistoryJobs}=await import('../functions/_lib/match-history.js');
 const u='https://careers.new-employer.cn/roles/123';
 const facts=[{url:u,quote:'负责门店运营与数据分析',context:'same_job'},{url:u,quote:'必须具备十年经验',context:'same_job'},{url:'https://www.zhipin.com/job_detail/123.html',quote:'负责门店运营与数据分析',context:'same_job'}];
 const research=groundJdResearch({facts,inference:'可能需要沟通能力，具体要求尚待核实',unknowns:['学历未确认']},[{url:u,text:'岗位简介：负责门店运营与数据分析。'}],['JD_NOT_READ']);
 assert.equal(research.facts.length,1);
 const preview={...row,id:'preview',official_url:u,research_candidate_url:u,evidence_status:'SEARCH_SNIPPET_ONLY',match_score:null};
 const partial={...preview,company:row.company,title:row.title,location:row.location,evidence_status:'PARTIAL_SOURCE',match_score:72,evidence_score_status:'AI_PARTIAL_SOURCE_SCORED',jd_research:research};
 assert.equal(qualifiedReport(partial),false);
 assert.equal(mergeJobEvidence([partial],[preview])[0].match_score,72);
 const official={...partial,source_type:'站外官方招聘',jd_source_status:'VERIFIED_JD',evidence_status:'VERIFIED_FULL_JD',evidence_excerpt:'真实完整岗位原文',match_score:85};
 assert.equal(mergeJobEvidence([official],[preview])[0].evidence_excerpt,official.evidence_excerpt);
 assert.equal(mergeJobEvidence([official],[{...preview,excluded_closed:true}]).length,0);
 const [saved]=safeHistoryJobs([{...partial,v4_source:true}]);
 assert.deepEqual(saved.jd_research,research);
 assert.equal(saved.evidence_score_status,'AI_PARTIAL_SOURCE_SCORED');
 const [full]=safeHistoryJobs([{...official,v4_source:true}]);
 assert.equal(full.jd_source_status,'VERIFIED_JD');
 assert.equal(full.evidence_excerpt,official.evidence_excerpt);
 assert.equal(nextVerificationBatch(1,false,50),2);
 assert.equal(nextVerificationBatch(4,true,50),2);
});
test('JD report UI separates employer originals, public excerpts and inferred references',async()=>{
 const {readFile}=await import('node:fs/promises');
 const ui=await readFile(new URL('../src/components/MatchResearchPanels.tsx',import.meta.url),'utf8');
 assert.ok(ui.includes('完整 JD 原文'));
 assert.doesNotMatch(ui,/岗位要求线索（尚未确认）|AI 职业方向分析（非企业已确认要求）|待进一步确认/);
 assert.match(ui,/JdResearchContent job=\{jdJob\}/);
});


test('job report source presentation extracts citations and does not falsely verify additional links',async()=>{
 const {recruitmentText,collectRecruitmentSources}=await import('../src/services/recruitmentSourcePresentation.ts');
 const primary='https://www.dflzm.com.cn/index.php/recruit?utm_source=openai';
 const alternate='https://careers.example.cn/job/2';
 const body='要求2年以上汽车行业驻外销售经验。官网招聘公告链接到该岗位专属申请表。 ([dflzm.com.cn]('+primary+'))';
 assert.equal(recruitmentText(body),'要求2年以上汽车行业驻外销售经验。官网招聘公告链接到该岗位专属申请表。');
 assert.equal(recruitmentText('查看[招聘公告]('+alternate+')。'),'查看招聘公告。');
 assert.equal(recruitmentText('来源：'+alternate+'，具体条件待核验。'),'来源：见下方来源，具体条件待核验。');
 const job={company:'示例企业',official_url:primary,source_type:'站外官方招聘',jd_source_status:'VERIFIED_JD',requirements_basis:body,recommendation_reason:'参考 '+alternate,evidence_sources:[{url:alternate},{url:'https://www.dflzm.com.cn/index.php/recruit'}],research_detail:{extra_sections:[{title:'补充',content:'参考 https://careers.example.cn/job/(3)'}]},jd_research:{facts:[{url:alternate,quote:'岗位资料'}]}};
 const links=collectRecruitmentSources(job);
 assert.equal(links.length,3);
 assert.equal(links[0].url,primary);
 assert.equal(links[0].verified,true);
 assert.equal(links[1].verified,false);
 assert.equal(links[2].url,'https://careers.example.cn/job/(3)');
 assert.equal(job.requirements_basis,body);
 assert.equal(collectRecruitmentSources({...job,jd_source_status:undefined})[0].verified,false);
 assert.equal(collectRecruitmentSources({requirements_basis:'https://user:pass@careers.example.cn/job/2 http://careers.example.cn/jobs'}).length,0);
});

test('the report separates verified JD from all candidate records even when formal recommendations are zero',async()=>{
 const {readFile}=await import('node:fs/promises');
 const panels=await readFile(new URL('../src/components/MatchResearchPanels.tsx',import.meta.url),'utf8');
 const dialog=await readFile(new URL('../src/components/CandidateMatchNativeDialog.tsx',import.meta.url),'utf8');
 assert.match(panels,/for\(const job of \[\.\.\.jobs,\.\.\.officialJobs\]\)/);
 assert.match(panels,/const recommended=verifiedMatchReports\(officialJobs\)/);
 assert.match(panels,/orderVerifiedMatchReports\(officialJobs,'score'\)/);
 assert.match(panels,/尚未进入正式推荐/);
 assert.doesNotMatch(panels,/all\.filter\(j=>!confirmed\(j\)\)\.map/);
 assert.match(panels,/reportScore\(jdJob\)\?\?'—'/);
 assert.match(panels,/readableMatchReport\(jdJob\)/);
 assert.match(panels,/if\(complete\)onOptimize\(complete\)/);
 assert.match(dialog,/<ReportFirstMatchExperience/);
 assert.doesNotMatch(dialog,/result\.matches\.map\(\(job,i\)/);
 assert.match(dialog,/onOptimize=\{optimizeJob\}/);
});

test('only complete grounded official reports enter the formal UI and preserve server rank order',async()=>{
 const {verifiedMatchReports,orderVerifiedMatchReports}=await import('../src/services/verifiedMatchPresentation.mjs');
 const {qualifiedReport}=await import('../functions/_lib/v4-curated-reports.js');
 const good={...row,official_url:url,source_type:'站外官方招聘',jd_source_status:'VERIFIED_JD',evidence_status:'VERIFIED_FULL_JD',evidence_excerpt:'完整岗位原文',score_evidence_status:'GROUNDED_JD_RESUME_QUOTES',match_score:88,curated_suitable:true,report_status:'COMPLETE',research_detail:{score_explanation:'依据原文的理由',comparisons:[]}};
 const second={...good,official_url:'https://careers.other-motors.cn/recruitment/positions/9989',match_score:99};
 const bad=[{...good,evidence_excerpt:''},{...good,match_score:null},{...good,score_evidence_status:undefined},{...good,research_detail:undefined},{...good,report_status:'RETRY_PENDING'},{...good,curated_suitable:false},{...good,availability_status:'CLOSED_LISTED'},{...good,source_type:'站外招聘职位'}];
 assert.ok(qualifiedReport(good));
 for(const item of bad){assert.equal(qualifiedReport(item),false);assert.deepEqual(verifiedMatchReports([item]),[]);}
 assert.deepEqual(verifiedMatchReports([...bad,good,second,good]),[good,second]);
 assert.deepEqual(orderVerifiedMatchReports([...bad,good,second,good],'score'),[second,good]);
 assert.deepEqual(orderVerifiedMatchReports([good,second]),[good,second]);
});

test('V4 private Word context overflow pages the exact complete JSON without public reads',async()=>{
 const {v4PrivateJsonCall}=await import('../functions/_lib/v4-research-tools.js');
 const doc=JSON.stringify({job:{title:'岗位',requirements:'参考要求'},context:'A'.repeat(120000)+'LAST-ORIGINAL-FACT'});
 let calls=0,sawEnd=false;
 const response=await v4PrivateJsonCall(async payload=>{
  calls++;const input=JSON.parse(payload.input);
  if(!input.original_text_pages)throw Object.assign(Error('context'),{code:'AI_PROVIDER_CONTEXT_TOO_LARGE'});
  assert.equal(payload.tools.length,0);
  if((input.research_tool_results||[]).some(x=>x.text?.includes('LAST-ORIGINAL-FACT')))sawEnd=true;
  return {status:'completed',data:{answer:sawEnd?'complete':'premature'}};
 },{instructions:'test',input:doc},{parse:r=>r.data});
 assert.ok(calls>=3);assert.ok(sawEnd);assert.equal(response.data.answer,'complete');
});
test('V4 Word extraction keeps full text beyond legacy 250k guard',async()=>{
 const {wordXmlToText}=await import('../src/services/docxProfile.mjs');
 const body='原'.repeat(250001);
 const xml='<w:document><w:body><w:p><w:r><w:t>'+body+'</w:t></w:r></w:p></w:body></w:document>';
 assert.throws(()=>wordXmlToText(xml),/提取上限/);
 assert.equal(wordXmlToText(xml,{unrestricted:true}),body);
});

test('V4 recognition retains line-wrapped source evidence and rejects fabricated credentials',()=>{
 const profile=v4GroundProfile({facts:[{kind:'work',quote:'负责门店 运营与数据整理'},{kind:'credential',quote:'持有从未写过的高级执照'}]},'真实工作经历：负责门店\n运营与数据整理');
 assert.equal(profile.facts.length,1);
 assert.match(profile.facts[0].quote,/负责门店\s+运营与数据整理/);
});


test('empty career profile gets one targeted repair and never starts paid discovery if still invalid',async()=>{
 let calls=0;await assert.rejects(v4Match(async()=>{calls++;return model({profile:{}});},provider,resume,'全国',{officialOnly:true,curated:true,stepMode:true}),/AI_PROFILE_INCOMPLETE/);assert.equal(calls,2);
});
test('permanent profile provider rejection does not fall through to discovery',async()=>{
 for(const [status,code] of [[401,'AI_PROVIDER_KEY_REJECTED'],[402,'AI_PROVIDER_BALANCE_INSUFFICIENT'],[400,'AI_PROVIDER_REQUEST_REJECTED']]){
  let calls=0;await assert.rejects(v4Match(async()=>{calls++;return new Response(null,{status});},provider,resume,'全国',{officialOnly:true,curated:true,stepMode:true}),new RegExp(code));assert.equal(calls,1);
 }
});

test('employer proof page coalesces concurrent reads but verifies each link and identity independently',async()=>{
 const {v4EmployerAuthorization,createEmployerProofCache}=await import('../functions/_lib/v4-open-job-evidence.js');
 const proof='https://brand-new-employer.cn/recruitment',a='https://new-ats.cn/roles/1',b='https://new-ats.cn/roles/2',c='https://new-ats.cn/roles/3';
 let reads=0,clock=1000;
 const proofCache=createEmployerProofCache({now:()=>clock});
 const fetcher=async()=>{reads++;return new Response('<title>新企业集团</title><a href="'+a+'">a</a><a href="'+b+'">b</a>',{headers:{'content-type':'text/html'}});};
 const check=(url,company='新企业集团')=>v4EmployerAuthorization(url,company,proof,{fetcher,proofCache});
 assert.deepEqual(await Promise.all([check(a),check(b),check(c),check(a,'其他企业')]),[true,true,false,false]);
 assert.equal(reads,1);clock+=61000;assert.equal(await check(a),true);assert.equal(reads,2);
});
test('nonpublic or failed employer proof reads are not retained',async()=>{
 const {v4EmployerAuthorization,createEmployerProofCache}=await import('../functions/_lib/v4-open-job-evidence.js');
 const proof='https://brand-new-employer.cn/recruitment',target='https://new-ats.cn/roles/1';let reads=0;
 const proofCache=createEmployerProofCache();
 const fetcher=async()=>{reads++;if(reads===1)throw Error('temporary');return new Response('<title>新企业集团</title><a href="'+target+'">a</a>',{headers:{'content-type':'text/html','cache-control':'private'}});};
 const check=()=>v4EmployerAuthorization(target,'新企业集团',proof,{fetcher,proofCache});
 assert.equal(await check(),false);assert.equal(await check(),true);assert.equal(await check(),true);assert.equal(reads,3);
});


test('V4 incremental discovery parses only complete direct job objects, across arbitrary JSON splits',async()=>{
 const {createV4JobArrayParser,normalizeV4StreamCandidate}=await import('../functions/_lib/v4-stream-job-parser.js');
 const first={...row,title:'区域运营「{门店}」"负责人"\\渠道',requirements:'岗位说明包含 }、[、"jobs": [，不应误判',meta:{nested:[{x:'}"\\'}]}};
 const second={...row,title:'区域运营二',url:'https://careers.other-motors.cn/jobs/002'};
 const found=[];
 const p=createV4JobArrayParser(x=>found.push(x));
 const prefix='   '+'{"notes":'+JSON.stringify('伪造的 "jobs": [{...}]')+',"irrelevant":{"jobs":['+JSON.stringify(second)+']},"data":{"jobs":[';
 for(const c of prefix+JSON.stringify(first).slice(0,-1))p.push(c);
 assert.equal(found.length,0);
 p.push('}');
 assert.deepEqual(found,[first]);
 for(const c of ','+JSON.stringify(second)+']},"more":true}')p.push(c);
 assert.deepEqual(found,[first,second]);
 const normalized=normalizeV4StreamCandidate(first);
 assert.equal(normalized.title,first.title);
 assert.equal(normalized.url,first.url);
 for(const name of ['score','preliminary_score','fit_summary','reason','resume_quote','jd_quote','matched','meta'])assert.equal(Object.hasOwn(normalized,name),false,name);
 assert.equal(normalizeV4StreamCandidate({...first,location:''}),null);
 assert.equal(normalizeV4StreamCandidate({...first,url:'https://localhost/jobs/1'}),null);
 assert.equal(normalizeV4StreamCandidate({...first,url:'https://www.zhipin.com/job_detail/12345.html'}),null);
});

test('V4 incremental JSON grammar ignores nested and incomplete records and rejects malformed objects',async()=>{
 const {createV4JobArrayParser}=await import('../functions/_lib/v4-stream-job-parser.js');
 const found=[];
 const p=createV4JobArrayParser(x=>found.push(x));
 p.push('{"jobs":[null,42,["ignore",'+JSON.stringify(row)+'],{"company":"bad",}]');
 assert.deepEqual(found,[]);
 const q=createV4JobArrayParser(x=>found.push(x));
 q.push('{"jobs":['+JSON.stringify(row)+',{"company":"incomplete');
 assert.deepEqual(found,[row]);
 const r=createV4JobArrayParser(x=>found.push(x));
 r.push('{"result":{"job_list":['+JSON.stringify(row)+']}}');
 assert.deepEqual(found,[row,row]);
});

test('V4 discovery observer isolates output channels and deduplicates terminal reconciliation',async()=>{
 const {createV4DiscoveryJobObserver}=await import('../functions/_lib/v4-stream-job-parser.js');
 const received=[],observer=createV4DiscoveryJobObserver(job=>received.push(job));
 const other={...row,title:'岗位二',url:'https://careers.other-motors.cn/jobs/002'};
 const a='{"jobs":['+JSON.stringify(row)+']}';
 const b='{"jobs":['+JSON.stringify(other)+']}';
 const delta=(output_index,content_index,text)=>observer.event({type:'response.output_text.delta',output_index,content_index,delta:text});
 delta(0,0,a.slice(0,20));delta(1,0,b.slice(0,12));
 observer.event({type:'response.reasoning_text.delta',delta:a});
 delta(0,0,a.slice(20));
 assert.deepEqual(received.map(j=>j.url),[url]);
 delta(1,0,b.slice(12));
 assert.deepEqual(received.map(j=>j.url),[url,other.url]);
 observer.event({type:'response.output_text.done',output_index:0,content_index:0,text:a});
 observer.response({output:[{type:'reasoning',content:[{type:'output_text',text:'{"jobs":['+JSON.stringify({...other,url:'https://careers.other-motors.cn/jobs/ignored'})+']}'}]},
  {type:'message',content:[{type:'output_text',text:JSON.stringify({jobs:[{...row,url:url+'?utm_source=duplicate'},other]})}]}]});
 assert.equal(received.length,2);
});

test('V4 discovery transport emits complete candidates before terminal SSE, with UTF-8 and CRLF split at every byte', {timeout:4000},async()=>{
 const received=[],eventTypes=[];
 const other={...row,title:'第二个岗位',url:'https://careers.other-motors.cn/jobs/002'};
 const raw=JSON.stringify({jobs:[row,other]});
 const firstEnd='{"jobs":['.length+JSON.stringify(row).length;
 const final={status:'completed',output:[{type:'message',content:[{type:'output_text',text:raw}]}]};
 const enc=new TextEncoder();
 let controller;
 const stream=new ReadableStream({start(c){controller=c;}});
 const send=event=>{
  const bytes=enc.encode('data: '+JSON.stringify(event)+'\r\n\r\n');
  for(const byte of bytes)controller.enqueue(Uint8Array.of(byte));
 };
 let notifyFirst;const first=new Promise(resolve=>{notifyFirst=resolve;});
 const pending=v4Call(async()=>new Response(stream,{headers:{'content-type':'text/event-stream'}}),
  {...provider,stream:true},{input:'synthetic'},{stage:'discovery',onEvent:e=>eventTypes.push(e),onDiscoveryJob:j=>{received.push(j);if(received.length===1)notifyFirst();}});
 let timer;
 try{
  send({type:'response.output_text.delta',output_index:0,content_index:0,delta:raw.slice(0,firstEnd-1)});
  send({type:'response.output_text.delta',output_index:0,content_index:0,delta:raw.slice(firstEnd-1,firstEnd)});
  await Promise.race([first,new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('first job did not arrive before terminal event')),1500);})]);
  assert.deepEqual(received.map(j=>j.url),[url]);
  send({type:'response.output_text.delta',output_index:0,content_index:0,delta:raw.slice(firstEnd)});
  send({type:'response.output_text.done',output_index:0,content_index:0,text:raw});
  send({type:'response.completed',response:final});
  assert.deepEqual(await pending,final);
  assert.deepEqual(received.map(j=>j.url),[url,other.url]);
  assert.ok(eventTypes.every(e=>typeof e==='string'));
 }finally{clearTimeout(timer);try{controller.close();}catch{}await pending.catch(()=>{});}
});

test('V4 discovery transport reconciles JSON fallback and replay but does not emit other model stages',async()=>{
 const received=[],attempts=[];
 const p={...provider,stream:true};
 const payload={input:'synthetic'};
 const fallback=await v4Call(async(_u,opts)=>{
  attempts.push(JSON.parse(opts.body).stream);
  return attempts.length===1?new Response('stream not supported',{status:400}):model({jobs:[row,row]});
 },p,payload,{stage:'discovery',onDiscoveryJob:j=>received.push(j)});
 assert.deepEqual(attempts,[true,false]);assert.equal(received.length,1);
 let replayCalls=0;
 await v4Call(async()=>{replayCalls++;throw Error('replay should not call provider');},
  {...p,phaseReplay:{take:()=>fallback}},payload,{stage:'discovery',onDiscoveryJob:j=>received.push(j)});
 assert.equal(replayCalls,0);assert.equal(received.length,2);
 await v4Call(async()=>model({jobs:[row]}),p,payload,{stage:'profile',onDiscoveryJob:j=>received.push(j)});
 assert.equal(received.length,2);
});

test('V4 stream interruption retains emitted lead without accepting a truncated response as completed',async()=>{
 const received=[];
 const partial='{"jobs":['+JSON.stringify(row)+',{"company":"half';
 const event='data: '+JSON.stringify({type:'response.output_text.delta',delta:partial})+'\n\n';
 await assert.rejects(v4Call(async()=>new Response(event,{headers:{'content-type':'text/event-stream'}}),
  {...provider,stream:true},{input:'synthetic'},{stage:'discovery',onDiscoveryJob:j=>received.push(j)}),/AI_PROVIDER_RESPONSE_INVALID/);
 assert.deepEqual(received.map(j=>j.url),[url]);
 const full={status:'completed',output:[{type:'message',content:[{type:'output_text',text:JSON.stringify({jobs:[row]})}]}]};
 const result=await v4Call(async()=>Response.json(full),provider,{input:'synthetic'},{stage:'discovery',onDiscoveryJob:()=>{throw Error('observer failure');}});
 assert.deepEqual(result,full);
});


test('V4 no-cost acceptance: SSE error -> encrypted durable checkpoint -> JSON resume -> finished matching',async()=>{
 // This exercises the real model adapter and V4 research checkpoint logic with
 // a deterministic synthetic relay, never a real AI key or network request.
 const {saveMatchTask,readMatchTask}=await import('../functions/_lib/v4-match-checkpoint-storage.js');
 const {v4RecoveredTransportMode,v4StampTransport}=await import('../functions/_lib/v4-task-failure-policy.js');
 const objects=new Map();
 const bucket={
  async put(key,bytes){objects.set(key,new Uint8Array(bytes).slice());},
  async get(key){const bytes=objects.get(key);return bytes?{arrayBuffer:async()=>bytes.slice().buffer}:null;}
 };
 const env={HHBA_V4_MATCH_CHECKPOINT_STORAGE:'1',
  HHBA_MATCH_V4_CHECKPOINT_SECRET:'synthetic-acceptance-test-secret-never-production',
  HHBA_PRIVATE_RESUMES:bucket};
 const taskKey='e'.repeat(64);
 const jobs=[1,2,3].map(i=>({...row,company:'自动验收汽车企业',title:'区域渠道岗位 '+i,
  url:'https://careers.synthetic-auto.cn/openings/'+i}));
 let requests=0,htmlReads=0,seedRequest;
 const seedFetch=async(u,opts)=>{
  if(!u.endsWith('/responses')){htmlReads++;return new Response('not found',{status:404});}
  requests++;seedRequest=JSON.parse(opts.body);
  return model({research_complete:false,jobs:jobs.slice(0,2)},jobs.slice(0,2).map(x=>x.url));
 };
 const seed=await v4Match(seedFetch,provider,resume,'全国',{stepMode:true,checkpoint:null});
 assert.equal(seed.status,'CONTINUE','first phase persists candidates, not a false completion');
 assert.ok(seed.checkpoint.rows.length>=2,'synthetic first wave has real checkpointed leads');
 assert.equal(seedRequest.store,false);
 await saveMatchTask(env,taskKey,{generation:0,checkpoint:seed.checkpoint});
 const before=await readMatchTask(env,taskKey);
 assert.ok(before.checkpoint.rows.length>=2);
 const hasRawContent=[...objects.values()].some(bytes=>new TextDecoder().decode(bytes).includes(jobs[0].url));
 assert.equal(hasRawContent,false,'research checkpoint remains AES-GCM encrypted in R2');
 let failedTransport;
 const failSse=async(u,opts)=>{
  assert.ok(u.endsWith('/responses'),'provider requests only the expected model endpoint');
  failedTransport=JSON.parse(opts.body).stream;
  return new Response('data: '+JSON.stringify({type:'response.failed',response:{status:'failed'}})+'\n\n',
   {headers:{'content-type':'text/event-stream'}});
 };
 let observedFailure;
 try{await v4Call(failSse,{...provider,stream:true},{input:'synthetic-resume'},{stage:'discovery'});}
 catch(e){observedFailure=e;}
 assert.equal(failedTransport,true);
 assert.equal(observedFailure?.code,'AI_PROVIDER_UPSTREAM_ERROR');
 assert.equal(observedFailure?.upstreamKind,'SSE_FAILED');
 await saveMatchTask(env,taskKey,{generation:0,checkpoint:before.checkpoint,
  failure:{error:observedFailure.code,upstream_kind:observedFailure.upstreamKind,retryable:true}});
 const recovery=await readMatchTask(env,taskKey);
 const transport=v4RecoveredTransportMode(recovery.checkpoint,recovery.failure);
 assert.equal(transport,'json');
 let checkpoint=v4StampTransport(recovery.checkpoint,transport);
 assert.deepEqual(checkpoint.rows,recovery.checkpoint.rows,'failed transport cannot delete discovered jobs');
 assert.equal(checkpoint.transport_mode,'json');
 let resumedRequests=0,completed;
 const resumedFetch=async(u,opts)=>{
  if(!u.endsWith('/responses')){htmlReads++;return new Response('unavailable',{status:403});}
  const body=JSON.parse(opts.body);resumedRequests++;
  assert.equal(body.stream,false,'every resumed request uses the alternate JSON transport');
  assert.equal(body.model,provider.model,'same model after failover');
  assert.equal(body.store,false,'never enable provider data retention');
  return model({research_complete:true,jobs:jobs.slice(2)},jobs.slice(2).map(x=>x.url));
 };
 for(let attempt=0;attempt<20;attempt++){
  completed=await v4Match(resumedFetch,{...provider,stream:false},resume,'全国',{stepMode:true,checkpoint});
  if(completed.status==='COMPLETE')break;
  assert.equal(completed.status,'CONTINUE');
  checkpoint=v4StampTransport(completed.checkpoint,transport);
  await saveMatchTask(env,taskKey,{generation:0,checkpoint});
  assert.equal((await readMatchTask(env,taskKey)).checkpoint.transport_mode,'json',
   'transport mode persists through further model and evidence phases');
 }
 assert.equal(completed?.status,'COMPLETE','mocked recovery must reach real V4 terminal result');
 const found=new Set(completed.matches.map(job=>job.official_url));
 for(const job of jobs)assert.ok(found.has(job.url),'preserves earlier jobs and newly researched results');
 assert.ok(resumedRequests>=1);
 assert.equal(requests,1,'no restart or repetition of completed first-phase model call');
 assert.ok(htmlReads>=0);
});


test('an incomplete Cloudflare background stream resumes the same checkpoint using JSON transport',async()=>{
 const {v4RecoveredTransportMode}=await import('../functions/_lib/v4-task-failure-policy.js');
 assert.equal(v4RecoveredTransportMode({phase:'research',round:2},null,'AI_BACKGROUND_RESPONSE_INCOMPLETE'),'json');
 assert.equal(v4RecoveredTransportMode({phase:'research',round:2},null,'AI_BACKGROUND_TRANSPORT_INTERRUPTED'),'json');
 assert.equal(v4RecoveredTransportMode({phase:'research',round:2},null,'AI_EDGE_RESOURCE_EXHAUSTED'),'sse');
 assert.equal(v4RecoveredTransportMode({phase:'research',transport_mode:'json'},null),'json');
});


test('new V4 research targets 20 distinct employers while legacy candidate goals stay pinned',async()=>{
 const {CANDIDATE_TARGET,FINAL_TARGET,SOURCE_STOP_TARGET,PREVIOUS_CANDIDATE_TARGET,PREVIOUS_FINAL_TARGET,LEGACY_CANDIDATE_TARGET,LEGACY_FINAL_TARGET,v4TaskTargets,v4SourceStopReached}=await import('../functions/_lib/v4-curated-reports.js');
 assert.deepEqual([CANDIDATE_TARGET,FINAL_TARGET,SOURCE_STOP_TARGET],[null,20,20]);
 assert.deepEqual([PREVIOUS_CANDIDATE_TARGET,PREVIOUS_FINAL_TARGET],[300,30]);
 assert.deepEqual([LEGACY_CANDIDATE_TARGET,LEGACY_FINAL_TARGET],[500,50]);
 assert.deepEqual(v4TaskTargets(null),{candidateTarget:null,finalTarget:20,sourceDriven:true,
  sourceStopTarget:20,employerDriven:true,employerTarget:20,employerSearchGoal:20});
 for(const [sourceCount,candidateCount,expected] of [[19,19,false],[20,0,false],[500,19,false],[0,20,true],[21,25,true]])assert.equal(v4SourceStopReached({sourceDriven:true,sourceStopTarget:20,sourceCount,candidateCount}),expected);
 assert.equal(v4SourceStopReached({sourceDriven:true,sourceStopTarget:null,sourceCount:500,candidateCount:500}),false);
 assert.equal(v4SourceStopReached({sourceDriven:false,sourceStopTarget:20,sourceCount:50,candidateCount:50}),false);
 const newPool={phase:'research',round:1,search_mode:'source_pool',final_target:20,source_stop_target:20};
 for(const phase of ['research','verification','reporting'])assert.deepEqual(v4TaskTargets({...newPool,phase}),{candidateTarget:null,finalTarget:20,sourceDriven:true,sourceStopTarget:20});
 const pool={phase:'research',round:2,rows:[],search_mode:'source_pool',candidate_target:null,final_target:30};
 for(const phase of ['research','verification','reporting'])
  assert.deepEqual(v4TaskTargets({...pool,phase}),{candidateTarget:null,finalTarget:30,sourceDriven:true,sourceStopTarget:null});
 assert.deepEqual(v4TaskTargets({phase:'research',round:5,rows:[],candidate_target:300,final_target:30}),{candidateTarget:300,finalTarget:30,sourceDriven:false,sourceStopTarget:null});
 for(const phase of ['research','verification','reporting']){
  assert.deepEqual(v4TaskTargets({phase,round:15,rows:[['https://employer.test/job/1',{}]]}),{candidateTarget:500,finalTarget:50,sourceDriven:false,sourceStopTarget:null},'older jobs must retain the original candidate and report targets');
 }
 assert.deepEqual(v4TaskTargets({phase:'reporting',candidate_target:500,final_target:50}),{candidateTarget:500,finalTarget:50,sourceDriven:false,sourceStopTarget:null});
 const source=readFileSync(new URL('../functions/_lib/simple-match-v4.js',import.meta.url),'utf8');
 assert.match(source,/checkpoint:\{phase,search_mode:sourceDriven\?'source_pool':'candidate_target',candidate_target:candidateTarget,final_target:finalTarget,source_stop_target:sourceStopTarget,/);
 assert.match(source,/search_mode:sourceDriven\?'source_pool':'candidate_target'/);
 assert.match(source,/search_source_count:observedSearchSources.size/);
 assert.match(source,/已找到20个具体岗位候选/);
 assert.match(source,/if\(sourceStopReached\(\)\)/);
 assert.match(source,/const needsReview=!deliverySatisfied&&\(!sourceStopReached\(\)\|\|adaptiveSourceTarget!==null\|\|employerReplenishGoal!==null\)/);
 assert.match(source,/can_continue:allowContinue&&\(!sourceStopReached\(\)\|\|\(employerDriven&&!deliverySatisfied&&final.length<deliveryLimit\)\)/);
 assert.match(source,/生成最多'\+deliveryLimit\+'份真实独立的详细报告/);
 assert.match(source,/final.length<deliveryLimit/);
 assert.doesNotMatch(source,/目标为500个去重/);
});


test('multi-step Word append creates independent paragraphs only on a real paragraph anchor',async()=>{
 const {parseSuggestions,normalizeDocumentSuggestions}=await import('../functions/_lib/resume-ai-provider.js');
 const block={id:'word-0',text:'负责渠道运营',section:'experience',paragraphEditable:true};
 const input={suggestions:[
  {id:'first',blockId:block.id,action:'append',original:block.text,proposed:'维护客户关系',paragraphBreak:true,rationale:'依据经历',jobRequirement:'客户管理'},
  {id:'second',blockId:block.id,action:'insert_paragraph',original:block.text,proposed:'参与门店培训',rationale:'真实培训经历',jobRequirement:'培训'},
 ]};
 const parsed=parseSuggestions(input,[block.id],{fullDocument:true});
 const merged=normalizeDocumentSuggestions([block],parsed);
 assert.equal(merged.length,1);
 assert.equal(merged[0].proposed,'负责渠道运营\n维护客户关系\n参与门店培训');
 assert.equal(merged[0].changeCount,2);
 assert.deepEqual(normalizeDocumentSuggestions([{...block,paragraphEditable:false}],parsed),[]);
});
test('a formal report cannot claim the same requirement both supported and missing',async()=>{
 const {validateCuratedReport}=await import('../functions/_lib/v4-curated-reports.js');
 const req='渠道运营',cv='拥有渠道运营经历';
 const value={suitable:true,score:85,reason:'证据相关',resume_quote:cv,jd_quote:req,comparisons:[
  {jd_quote:req,resume_quote:cv,status:'supported',analysis:'有对应经历'},
  {jd_quote:req,status:'missing',analysis:'无对应经历'}
 ]};
 assert.ok(validateCuratedReport(value,cv,req).errors.includes('comparison_conflicting_status'));
});


test('malformed model score and reference fields never crash formal match presentation outside React error boundary',async()=>{
 const {isVerifiedMatchReport,verifiedMatchReports}=await import('../src/services/verifiedMatchPresentation.mjs');
 const malformed={official_url:'https://careers.example.test/job',company:'测试企业',title:'顾问',
  source_type:'站外官方招聘',curated_suitable:true,reference_vacancy_verified:true,
  jd_source_status:'MISSING',reference_jd_kind:'AI_GENERATED_REFERENCE',
  evidence_score_status:'AI_REFERENCE_JD_SCORED',match_score:87,
  report_status:'COMPLETE',reference_jd:{malformed:'object'},reference_jd_basis:['not a string'],
  research_detail:{score_explanation:{bad:'object'},comparisons:[null]}};
 assert.doesNotThrow(()=>isVerifiedMatchReport(malformed));
 assert.equal(isVerifiedMatchReport(malformed),false);
 assert.deepEqual(verifiedMatchReports([malformed,null,{}]),[]);
 assert.equal(isVerifiedMatchReport({...malformed,reference_jd:'参考详情',
  reference_jd_basis:'岗位方向参考',research_detail:{score_explanation:'简历证据分析',comparisons:[]}}),true);
});


test('20-job experience-first report delivers one honest readable reference in one model call',async()=>{
 const {applyExperienceFirstReport}=await import('../functions/_lib/simple-match-v4.js');
 const cv='负责汽车经销商渠道运营和门店销售流程管理。负责销售人员培训和运营数据分析。';
 const ref='参考职责：渠道运营和经销商业务流程管理。参考能力：门店培训和销售数据分析。';
 const raw={reference_jd:ref,reference_basis:'依据岗位名称和求职方向推导，企业实际要求未确认。',
  suitable:true,score:88,reason:'简历中的门店和渠道经验与该方向相关。',
  resume_quote:'汽车经销商渠道运营',jd_quote:'渠道运营和经销商业务流程管理',
  comparisons:[{status:'supported',resume_quote:'汽车经销商渠道运营',jd_quote:'渠道运营和经销商业务流程管理',analysis:'有渠道运营经验，可迁移到相似岗位。'}],
  strengths:'有渠道经验和门店培训经验',risks:'对具体企业系统尚无证据',optimization_advice:'突出销售数据分析案例'};
 const candidate={company:'其他汽车企业',title:'区域渠道运营',location:'上海',official_url:url,source_type:'站外招聘职位'};
 const result=applyExperienceFirstReport(candidate,cv,raw);
 assert.equal(result.report_status,'COMPLETE');
 assert.equal(result.match_score,88);
 assert.equal(result.reference_jd_kind,'AI_GENERATED_REFERENCE');
 assert.notEqual(result.reference_vacancy_verified,true,'experience-only report cannot invent a verified employer vacancy');
 assert.match(result.reference_jd_basis,/未确认企业实际 JD/);
 assert.equal(result.research_detail.comparisons.length,1);
 const forged=applyExperienceFirstReport(candidate,cv,{...raw,resume_quote:'捏造的十年外企高管经历'});
 assert.equal(forged.report_status,'UNAVAILABLE');
 assert.equal(forged.match_score,null,'unverified CV assertions must never be assigned a score');
 const unsupported=applyExperienceFirstReport(candidate,cv,{...raw,comparisons:[]});
 assert.equal(unsupported.report_status,'UNAVAILABLE','a bare score without any experience comparison is not a delivered report');
});
test('20-job reference phase uses one direct experience match, not employer JD completeness research',async()=>{
 let calls=0,payload=null;
 const cv='负责汽车经销商渠道运营和门店销售流程管理。负责销售人员培训和运营数据分析。';
 const answer={reference_jd:'岗位参考方向包括渠道运营、门店销售管理和团队培训。',reference_basis:'仅依据职位方向推断',
  suitable:true,score:86,reason:'简历真实包含门店渠道运营和培训经历',
  resume_quote:'汽车经销商渠道运营',jd_quote:'渠道运营',
  comparisons:[{status:'supported',jd_quote:'渠道运营',resume_quote:'汽车经销商渠道运营',analysis:'具备直接相关经验'}],
  strengths:'渠道销售管理经验',risks:'企业具体学历要求未核实',optimization_advice:'写清区域管理成果'};
 const result=await v4Match(async(_url,opts)=>{calls++;payload=JSON.parse(opts.body);
  return Response.json({status:'completed',output:[{type:'message',content:[{type:'output_text',text:JSON.stringify(answer)}]}]});
 },provider,cv,'区域督导',{curated:true,env:{HHBA_MATCH_V4_READY:'1'},
  checkpoint:{phase:'reference',search_mode:'source_pool',source_stop_target:20,final_target:20,round:1,
   rows:[[url,{company:'其他汽车企业',title:'区域渠道运营',location:'上海'}]],matches:[]},stepMode:true});
 assert.equal(calls,1,'one focused model call is enough for the first genuine reference');
 assert.equal(result.checkpoint.matches[0].report_status,'COMPLETE');
 assert.equal(result.checkpoint.matches[0].match_score,86);
 assert.ok(!payload.tools?.some(x=>x.type==='web_search'),'first match must not burn extra web-research calls');
 assert.match(payload.instructions,/个人经历与岗位方向匹配报告/);
});


test('source-pool only expands after evaluating real suitability, never to pad web-source counts',async()=>{
 const {v4TaskTargets,v4AdaptiveSourceTarget,v4SourceStopReached}=await import('../functions/_lib/v4-curated-reports.js');
 const first={phase:'reporting',search_mode:'source_pool',source_stop_target:20,final_target:20};
 assert.equal(v4TaskTargets(first).sourceStopTarget,20);
 assert.equal(v4AdaptiveSourceTarget({sourceDriven:true,sourceStopTarget:20,candidateCount:19,referenceCount:0,finalTarget:20}),null,
  'do not backfill before the first candidate wave is finished');
 assert.equal(v4AdaptiveSourceTarget({sourceDriven:true,sourceStopTarget:20,candidateCount:20,referenceCount:3,finalTarget:20}),37,
  '17 rejected/unfinished reports require a next wave of 17 concrete candidates');
 assert.equal(v4AdaptiveSourceTarget({sourceDriven:true,sourceStopTarget:20,candidateCount:20,referenceCount:20,finalTarget:20}),null);
 assert.equal(v4AdaptiveSourceTarget({sourceDriven:false,sourceStopTarget:null,candidateCount:500,referenceCount:1,finalTarget:50}),null);
 const next={...first,source_stop_target:37};
 assert.equal(v4TaskTargets(next).sourceStopTarget,37,'next research phase must preserve the expanded threshold');
 assert.equal(v4TaskTargets({...next,phase:'verification'}).sourceStopTarget,37,'verification handoff must not erase it');
 assert.equal(v4SourceStopReached({sourceDriven:true,sourceStopTarget:37,candidateCount:20,sourceCount:800}),false,
  'hundreds of web citations still do not end a new actual-position wave');
 assert.equal(v4SourceStopReached({sourceDriven:true,sourceStopTarget:37,candidateCount:37}),true);
 assert.equal(v4TaskTargets({phase:'research',search_mode:'source_pool',final_target:30,source_stop_target:30}).finalTarget,30,
  'old 30-target session remains pinned to its own compatibility contract');
 const source=readFileSync(new URL('../functions/_lib/simple-match-v4.js',import.meta.url),'utf8');
 assert.match(source,/const referenceReady=combined\.filter\(j=>completedReferenceReport/);
 assert.match(source,/const adaptiveSourceTarget=fullResearch&&independentExecutor&&!pipelineChild&&!employerDriven\?/);
 assert.match(source,/adaptiveSourceTarget!==null/);
 assert.match(source,/source_stop_target:adaptiveSourceTarget/);
});

test('V4 expands a concentrated 20-candidate pool by one evidence-based employer breadth wave',async()=>{
 const {v4EmployerCoverage,v4EmployerBreadthRecovery,v4BalancedEmployerCandidates}=await import('../functions/_lib/v4-curated-reports.js');
 const entries=Array.from({length:20},(_,i)=>[
  'https://careers.example.cn/jobs/breadth-'+i,
  {company:'真实测试企业'+Math.floor(i/5),title:'区域督导'+i,location:'济南'}
 ]);
 assert.deepEqual(v4EmployerCoverage(entries),{candidates:20,companies:4,largestCompanyJobs:5});
 const plan=v4EmployerBreadthRecovery(entries,{sourceStopTarget:20,finalTarget:20});
 assert.equal(plan.nextTarget,27);
 assert.equal(v4EmployerBreadthRecovery(entries,{sourceStopTarget:20,finalTarget:20,alreadyTried:true}),null);
 assert.equal(v4EmployerBreadthRecovery(entries.slice(0,19),{sourceStopTarget:20,finalTarget:20}),null);
 const broader=Array.from({length:20},(_,i)=>[entries[i][0],{...entries[i][1],company:'真实测试企业'+i}]);
 assert.equal(v4EmployerBreadthRecovery(broader,{sourceStopTarget:20,finalTarget:20}),null);
 const mixed=[...entries.slice(0,6),...broader.slice(6,10)];
 const balanced=v4BalancedEmployerCandidates(mixed,[]);
 assert.equal(new Set(balanced.slice(0,4).map(([,job])=>job.company)).size,4,
  'real different employers are sampled before a company repeats');
 const checkpoint={phase:'research',search_mode:'source_pool',source_stop_target:20,
  final_target:20,round:1,rows:entries,profile:{summary:'区域督导与渠道业务',skills:[],facts:[],target_roles:[]}};
 const result=await v4Match(async()=>{throw Error('breadth check must checkpoint before paid provider calls');},
  provider,'负责汽车销售区域督导和门店培训。','区域督导',{
   curated:true,officialOnly:true,stepMode:true,env:{HHBA_MATCH_V4_READY:'1'},checkpoint});
 assert.equal(result.status,'CONTINUE');
 assert.equal(result.checkpoint.phase,'research');
 assert.equal(result.checkpoint.source_stop_target,27);
 assert.equal(result.checkpoint.diversityExpanded,true);
 assert.equal(result.checkpoint.rows.length,20,'all prior paid work is retained');
 assert.match(result.checkpoint.recoveryHint,/其他雇主|尚未覆盖的企业/);
 assert.match(result.checkpoint.diagnostics.EMPLOYER_BREADTH_EXPANSION?'expanded':'',/expanded/);
});
