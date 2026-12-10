import {performance} from 'node:perf_hooks';
import {setTimeout as sleep} from 'node:timers/promises';
import {pathToFileURL} from 'node:url';

const TEST_BRANCH='chore/hhba-capacity-smoke-20261208';
const PATH='/api/_ops/capacity-v5-admission';
const ALLOWED_STAGES=[10,50,100,300,500,600,750,1000];
const UUID=/^[a-f0-9]{8}-[a-f0-9]{4}-[1-8][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i;

export function validatePreviewUrl(value){
 let url;try{url=new URL(value);}catch{throw Error('A valid preview URL is required.');}
 if(url.protocol!=='https:'||url.username||url.password||url.port||url.pathname!=='/'||url.search||url.hash)
  throw Error('Only a clean HTTPS HHBA preview origin is allowed.');
 if(!/^(?:[a-f0-9]{8}|chore-hhba-capacity-smoke-20)\.hhba-talent\.pages\.dev$/i.test(url.hostname))
  throw Error('Target must be the dedicated HHBA capacity-test Pages preview.');
 return url.origin;
}
export function accessHeaders(env={}){
 const id=String(env.CF_ACCESS_CLIENT_ID||'').trim(),secret=String(env.CF_ACCESS_CLIENT_SECRET||'').trim();
 if(Boolean(id)!==Boolean(secret))throw Error('Both Cloudflare Access service-token secrets are required together.');
 return id?{'CF-Access-Client-Id':id,'CF-Access-Client-Secret':secret}:{};
}
export function isStageAccepted(result){
 const p95=result?.latencyMs?.p95;
 return Boolean(result?.invariantOk&&result?.failures===0&&typeof p95==='number'&&p95<=5000);
}
export function parseOptions(argv,env={}){
 const values={stages:'10,50,100',duration:'5',confirm300:false,confirm500:false,confirm600:false,confirm750:false,confirm1000:false};
 for(let i=0;i<argv.length;i++){
  const arg=argv[i];
  if(arg==='--confirm-300'){values.confirm300=true;continue;}
  if(arg==='--confirm-500'){values.confirm500=true;continue;}
  if(arg==='--confirm-600'){values.confirm600=true;continue;}
  if(arg==='--confirm-750'){values.confirm750=true;continue;}
  if(arg==='--confirm-1000'){values.confirm1000=true;continue;}
  const pair=arg.match(/^--(url|stages|duration)=(.*)$/);
  if(pair){values[pair[1]]=pair[2];continue;}
  if(['--url','--stages','--duration'].includes(arg)){
   const key=arg.slice(2);
   if(!argv[i+1]||argv[i+1].startsWith('--'))throw Error('Missing value for '+arg+'.');
   values[key]=argv[++i];continue;
  }
  throw Error('Unknown option: '+arg);
 }
 if(!values.url)throw Error('Usage: node hhba-v5-admission-smoke.mjs --url <preview-origin> --stages 10,50,100,300,500,600,750,1000 --duration 5 --confirm-300 --confirm-500 --confirm-600 --confirm-750 --confirm-1000');
 const baseUrl=validatePreviewUrl(values.url);
 const stages=String(values.stages).split(',').map(x=>Number(x.trim()));
 if(!stages.length||stages.some(x=>!Number.isInteger(x)||!ALLOWED_STAGES.includes(x))||
  new Set(stages).size!==stages.length||stages.some((x,i)=>i>0&&x<=stages[i-1]))
  throw Error('Stages must be unique, ascending values from 10,50,100,300,500,600,750,1000.');
 if(stages.includes(300)&&!values.confirm300)throw Error('The 300-user stage requires explicit --confirm-300.');
 if(values.confirm300&&!stages.includes(300))throw Error('--confirm-300 requires the 300-user stage.');
 if(stages.includes(500)&&!values.confirm500)throw Error('The 500-user stage requires explicit --confirm-500.');
 if(values.confirm500&&!stages.includes(500))throw Error('--confirm-500 requires the 500-user stage.');
 if(stages.includes(600)&&!values.confirm600)throw Error('The 600-user stage requires explicit --confirm-600.');
 if(values.confirm600&&!stages.includes(600))throw Error('--confirm-600 requires the 600-user stage.');
 if(stages.includes(750)&&!values.confirm750)throw Error('The 750-user stage requires explicit --confirm-750.');
 if(values.confirm750&&!stages.includes(750))throw Error('--confirm-750 requires the 750-user stage.');
 if(stages.includes(1000)&&!values.confirm1000)throw Error('The 1000-user stage requires explicit --confirm-1000.');
 if(values.confirm1000&&!stages.includes(1000))throw Error('--confirm-1000 requires the 1000-user stage.');
 const durationSeconds=Number(values.duration);
 if(!Number.isInteger(durationSeconds)||durationSeconds<3||durationSeconds>15)throw Error('Duration must be 3–15 seconds.');
 const plannedRequests=stages.reduce((sum,n)=>sum+n*durationSeconds,0);
 if(plannedRequests>10000)throw Error('The plan exceeds the 10,000-request safety budget.');
 const requestIntervalMs=Number(env.HHBA_SMOKE_INTERVAL_MS||1000);
 if(!Number.isInteger(requestIntervalMs)||requestIntervalMs<500||requestIntervalMs>5000)
  throw Error('HHBA_SMOKE_INTERVAL_MS must be an integer from 500 to 5000.');
 const expectedCommitValue=env.HHBA_PREVIEW_COMMIT_SHA||env.GITHUB_SHA;
 const expectedCommitSha=/^[a-f0-9]{40}$/i.test(String(expectedCommitValue||''))?String(expectedCommitValue).toLowerCase():null;
 return {baseUrl,stages,durationSeconds,plannedRequests,requestIntervalMs,headers:accessHeaders(env),expectedCommitSha};
}
function percentile(values,p){
 if(!values.length)return null;
 const sorted=[...values].sort((a,b)=>a-b);
 return Number(sorted[Math.min(sorted.length-1,Math.ceil(p*sorted.length)-1)].toFixed(1));
}
async function fetchJson(fetchImpl,url,options={}){
 const response=await fetchImpl(url,{...options,redirect:'manual',signal:AbortSignal.timeout(10000)});
 let data=null,body='';
 if(response.ok){try{data=await response.json();}catch{}}
 else{
  try{body=(await response.text()).slice(0,2400);data=body?JSON.parse(body):null;}catch{}
 }
 return {response,data,body};
}
async function preflight(baseUrl,headers,fetchImpl,{waitForDeployment=false,expectedCommitSha=null,sleepImpl=sleep}={}){
 const url=new URL(PATH,baseUrl);
 const deadline=Date.now()+(waitForDeployment?600000:0);
 while(true){
  const {response,data}=await fetchJson(fetchImpl,url,{method:'GET',headers});
  if(response.status===404&&Date.now()<deadline){await sleepImpl(3000);continue;}
  if(response.status===302||response.status===401||response.status===403)
   throw Error('Cloudflare Access rejected the preview service token; no test traffic was sent.');
  if(!response.ok)throw Error('V5 admission preflight failed with HTTP '+response.status+' ('+(data?.error||'unknown')+').');
  if(expectedCommitSha&&String(data?.commitSha||'').toLowerCase()!==expectedCommitSha){
   if(Date.now()<deadline){await sleepImpl(3000);continue;}
   throw Error('Preview deployment commit SHA mismatch; refusing to test a stale Pages deployment.');
  }
  if(data?.ok!==true||data?.environment!=='preview'||data?.branch!==TEST_BRANCH||
   data?.mode!=='v5-admission-do-smoke'||data?.readOnly!==false||
   data?.globalActiveLimit!==4||data?.totalSlots!==4||data?.occupiedSlots!==0)
   throw Error('Preview admission preflight did not match the expected isolated four-permit DO coordinator.');
  return data;
 }
}
async function runStage({baseUrl,headers,concurrency,durationSeconds,requestIntervalMs=1000,fetchImpl}){
 const runId=crypto.randomUUID(),endAt=performance.now()+durationSeconds*1000;
 const latencies=[],serverLatencies=[],clientOutsideEdge=[],requestStartLag=[],statusCounts={},cfColoCounts={},cacheStatusCounts={},errors={},errorSamples=[];
 let requests=0,admitted=0,capacityRejected=0,failures=0,inFlight=0,maxInFlight=0,missingServerTiming=0;
 const workers=Array.from({length:concurrency},()=> (async()=>{
  let nextStart=performance.now();
  while(performance.now()<endAt){
   const requestId=crypto.randomUUID(),started=performance.now();
   requestStartLag.push(Math.max(0,started-nextStart));
   inFlight++;maxInFlight=Math.max(maxInFlight,inFlight);
   try{
    const {response,data,body}=await fetchJson(fetchImpl,new URL(PATH,baseUrl),{
     method:'POST',headers:{...headers,'content-type':'application/json'},
     body:JSON.stringify({action:'claim',run_id:runId,request_id:requestId}),
    });
    const elapsed=performance.now()-started;
    const serverTiming=response.headers.get('server-timing')||'';
    const edgeTiming=serverTiming.match(/(?:^|,)\s*hhba-edge;dur=([0-9.]+)/i);
    if(edgeTiming){const edgeMs=Number(edgeTiming[1]);serverLatencies.push(edgeMs);clientOutsideEdge.push(Math.max(0,elapsed-edgeMs));}
    else missingServerTiming++;
    const ray=response.headers.get('cf-ray')||'';
    const colo=ray.includes('-')?ray.slice(ray.lastIndexOf('-')+1):'unknown';
    cfColoCounts[colo]=(cfColoCounts[colo]||0)+1;
    const cacheStatus=response.headers.get('cf-cache-status')||'unknown';
    cacheStatusCounts[cacheStatus]=(cacheStatusCounts[cacheStatus]||0)+1;
    requests++;latencies.push(elapsed);
    statusCounts[response.status]=(statusCounts[response.status]||0)+1;
    if(!response.ok||data?.ok!==true){
     failures++;const key='HTTP_'+response.status;errors[key]=(errors[key]||0)+1;
     if(errorSamples.length<10)errorSamples.push({requestId,status:response.status,
      contentType:response.headers.get('content-type'),cfRay:response.headers.get('cf-ray'),
      cfErrorType:response.headers.get('cf-error-type'),cfErrorOrigin:response.headers.get('cf-error-origin'),
      cfCacheStatus:response.headers.get('cf-cache-status'),cfMitigated:response.headers.get('cf-mitigated'),
      server:response.headers.get('server'),serverTiming:response.headers.get('server-timing'),body:(body||'').slice(0,2400)});
    }
    else if(data.outcome==='ADMITTED')admitted++;
    else if(data.outcome==='CAPACITY')capacityRejected++;
    else{failures++;errors.BAD_OUTCOME=(errors.BAD_OUTCOME||0)+1;}
   }catch(error){
    requests++;failures++;latencies.push(performance.now()-started);
    const name=String(error?.name||'network_error').slice(0,80);
    const code=String(error?.cause?.code||error?.code||'').slice(0,80);
    const key=code?name+':'+code:name;errors[key]=(errors[key]||0)+1;
    if(errorSamples.length<20)errorSamples.push({requestId,name,message:String(error?.message||error).slice(0,500),
     causeMessage:String(error?.cause?.message||'').slice(0,500),causeCode:code,
     stack:String(error?.stack||'').slice(0,1200),elapsedMs:Number((performance.now()-started).toFixed(1))});
   }finally{inFlight--;}
   nextStart+=requestIntervalMs;
   const wait=nextStart-performance.now();
   if(wait>0)await sleep(wait);else nextStart=performance.now();
  }
 })());
 await Promise.all(workers);
 const latencyMs={p50:percentile(latencies,.5),p95:percentile(latencies,.95),p99:percentile(latencies,.99)};
 const serverLatencyMs={samples:serverLatencies.length,missingSamples:missingServerTiming,
  p50:percentile(serverLatencies,.5),p95:percentile(serverLatencies,.95),p99:percentile(serverLatencies,.99)};
 const clientOutsideEdgeMs={samples:clientOutsideEdge.length,p50:percentile(clientOutsideEdge,.5),
  p95:percentile(clientOutsideEdge,.95),p99:percentile(clientOutsideEdge,.99)};
 const requestStartLagMs={samples:requestStartLag.length,p50:percentile(requestStartLag,.5),
  p95:percentile(requestStartLag,.95),p99:percentile(requestStartLag,.99)};
 let cleanup={ok:false};
 try{
  let lastError=null;
  for(let attempt=0;attempt<3;attempt++){
   try{
    const {response,data}=await fetchJson(fetchImpl,new URL(PATH,baseUrl),{
     method:'POST',headers:{...headers,'content-type':'application/json'},
     body:JSON.stringify({action:'cleanup',run_id:runId}),
    });
    if(!response.ok||data?.ok!==true)throw Error('Cleanup HTTP '+response.status);
    cleanup={ok:true,...data};
    break;
   }catch(error){lastError=error;await sleep(1000);}
  }
  if(!cleanup.ok)cleanup={ok:false,error:String(lastError||'cleanup_failed')};
 }catch(error){cleanup={ok:false,error:String(error)};}
 const expectedAdmitted=4,expectedCapacity=Math.max(0,requests-admitted-failures);
 const invariantOk=cleanup.ok&&admitted===expectedAdmitted&&capacityRejected===expectedCapacity&&
  cleanup.released===admitted&&cleanup.remaining_occupied===0;
 return {concurrency,durationSeconds,requestIntervalMs,runId,requests,admitted,capacityRejected,failures,
  failureRate:requests?Number((failures/requests).toFixed(4)):0,
  achievedRequestsPerSecond:Number((requests/durationSeconds).toFixed(1)),
  maxInFlight,latencyMs,serverLatencyMs,clientOutsideEdgeMs,requestStartLagMs,cfColoCounts,cacheStatusCounts,statusCounts,errors,errorSamples,cleanup,invariantOk,
  acceptanceOk:isStageAccepted({invariantOk,failures,latencyMs})};
}
export async function runV5AdmissionTest(options,{fetchImpl=fetch,log=console.log,settleMs=30000,waitForDeployment=true,sleepImpl=sleep}={}){
 const initial=await preflight(options.baseUrl,options.headers,fetchImpl,{waitForDeployment,expectedCommitSha:options.expectedCommitSha,sleepImpl});
 log('Preview verified: '+initial.branch+'; synthetic V5 admission only; no payment, resume, AI, task, or R2 access.');
 if(settleMs>0){
  log('Waiting '+settleMs+'ms for Pages edge propagation before write pressure.');
  await sleepImpl(settleMs);
 }
 // Require repeated clean preflights after deployment propagation. A transient
 // Pages 404 must stop the run before any load traffic is sent.
 for(let probe=0;probe<3;probe++){
  await preflight(options.baseUrl,options.headers,fetchImpl,{waitForDeployment,expectedCommitSha:options.expectedCommitSha,sleepImpl});
  if(probe<2)await sleepImpl(1500);
 }
 const results=[];
 for(const concurrency of options.stages){
  const ready=await preflight(options.baseUrl,options.headers,fetchImpl,{waitForDeployment,expectedCommitSha:options.expectedCommitSha,sleepImpl});
  const result=await runStage({baseUrl:options.baseUrl,headers:options.headers,
   concurrency,durationSeconds:options.durationSeconds,requestIntervalMs:options.requestIntervalMs||1000,fetchImpl});
  results.push(result);log(JSON.stringify(result,null,2));
  if(!result.acceptanceOk){
   log('Safety stop: higher stages skipped after write errors, admission invariant mismatch, or P95 above 5 seconds.');
   break;
  }
 }
 return {preview:initial,results};
}
async function main(){
 try{
  const options=parseOptions(process.argv.slice(2),process.env);
  console.log(JSON.stringify({target:options.baseUrl,stages:options.stages,durationSeconds:options.durationSeconds,
   plannedRequests:options.plannedRequests,requestIntervalMs:options.requestIntervalMs,methods:['GET preflight','POST synthetic admission claim','POST scoped cleanup'],
   productionTraffic:false,paymentCalls:false,aiCalls:false,resumeData:false},null,2));
  const result=await runV5AdmissionTest(options);
  if(result.results.length!==options.stages.length||result.results.some(x=>!x.acceptanceOk))
   process.exitCode=1;
 }catch(error){console.error('HHBA V5 admission smoke failed:',error?.message||String(error));process.exitCode=1;}
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)await main();
