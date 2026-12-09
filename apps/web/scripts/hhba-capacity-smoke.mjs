import { performance } from 'node:perf_hooks';
import { setTimeout as sleep } from 'node:timers/promises';
import { pathToFileURL } from 'node:url';

export const CAPACITY_TEST_BRANCH='chore/hhba-capacity-smoke-20261208';
export const SAFE_TARGETS=Object.freeze([
 {path:'/',label:'static-site'},
 {path:'/api/public/homepage',label:'public-homepage'},
 {path:'/api/metrics/public',label:'public-metrics'},
 {path:'/api/_ops/capacity-db-test',label:'preview-pnvs-d1-read'},
 {path:'/api/_ops/capacity-jd-read',label:'preview-jd-sessions-read'},
]);
const ALLOWED_STAGES=[10,50,100,300];
const REQUEST_INTERVAL_MS=1000;
const REQUEST_TIMEOUT_MS=10000;
const MAX_TOTAL_REQUESTS=10000;

export function validatePreviewUrl(value){
 let url;
 try{url=new URL(value);}catch{throw new Error('A valid preview URL is required.');}
 if(url.protocol!=='https:')throw new Error('Only HTTPS preview URLs are allowed.');
 if(url.username||url.password||url.port)throw new Error('Credentials and custom ports are not allowed in the preview URL.');
 if(!/^(?:[a-f0-9]{8}|chore-hhba-capacity-smoke-20261208)\.hhba-talent\.pages\.dev$/i.test(url.hostname)){
  throw new Error('Target must be this dedicated HHBA Pages preview deployment, never a production or arbitrary host.');
 }
 if(url.pathname!=='/'||url.search||url.hash)throw new Error('Pass only the preview origin, without a path, query, or fragment.');
 return url;
}

export function accessHeaders(env={}){
 const id=String(env.CF_ACCESS_CLIENT_ID||'').trim();
 const secret=String(env.CF_ACCESS_CLIENT_SECRET||'').trim();
 if(Boolean(id)!==Boolean(secret))throw new Error('Both CF_ACCESS_CLIENT_ID and CF_ACCESS_CLIENT_SECRET are required together.');
 return id?{'CF-Access-Client-Id':id,'CF-Access-Client-Secret':secret}:{};
}

export function parseOptions(argv,env={}){
 const values={stages:'10,50,100',duration:'5',confirm300:false};
 for(let i=0;i<argv.length;i++){
  const arg=argv[i];
  if(arg==='--confirm-300'){values.confirm300=true;continue;}
  const pair=arg.match(/^--(url|stages|duration)=(.*)$/);
  if(pair){values[pair[1]]=pair[2];continue;}
  if(['--url','--stages','--duration'].includes(arg)){
   const key=arg.slice(2);
   if(!argv[i+1]||argv[i+1].startsWith('--'))throw new Error('Missing value for '+arg+'.');
   values[key]=argv[++i];
   continue;
  }
  throw new Error('Unknown option: '+arg);
 }
 if(!values.url)throw new Error('Usage: node hhba-capacity-smoke.mjs --url https://<preview-hash>.hhba-talent.pages.dev [--stages 10,50,100] [--duration 5] [--confirm-300]');
 const baseUrl=validatePreviewUrl(values.url);
 const stages=String(values.stages).split(',').map(x=>Number(x.trim()));
 if(!stages.length||stages.some(x=>!Number.isInteger(x)||!ALLOWED_STAGES.includes(x)))throw new Error('Stages must be selected from 10,50,100,300.');
 if(new Set(stages).size!==stages.length||stages.some((x,i)=>i>0&&x<=stages[i-1]))throw new Error('Stages must be unique and in ascending order.');
 if(stages.includes(300)&&!values.confirm300)throw new Error('The 300-user stage requires the explicit --confirm-300 flag.');
 if(values.confirm300&&!stages.includes(300))throw new Error('--confirm-300 was supplied but the 300-user stage is not selected.');
 const durationSeconds=Number(values.duration);
 if(!Number.isInteger(durationSeconds)||durationSeconds<3||durationSeconds>15)throw new Error('Duration must be an integer from 3 to 15 seconds.');
 const plannedRequests=stages.reduce((sum,n)=>sum+n*durationSeconds,0);
 if(plannedRequests>MAX_TOTAL_REQUESTS)throw new Error('The selected plan exceeds the 10,000-request safety budget.');
 return {baseUrl:baseUrl.origin,stages,durationSeconds,headers:accessHeaders(env),plannedRequests};
}

async function verifyPreview(baseUrl,headers,fetchImpl){
 const response=await fetchImpl(new URL('/api/_ops/capacity-test',baseUrl),{
  method:'GET',headers,redirect:'manual',signal:AbortSignal.timeout(REQUEST_TIMEOUT_MS),
 });
 if(response.status===302||response.status===401||response.status===403){
  throw new Error('Preview is protected by Cloudflare Access. Configure a preview-only Access service token before running the load test.');
 }
 if(!response.ok)throw new Error('Preview safety check failed with HTTP '+response.status+'. No load was generated.');
 let data;
 try{data=await response.json();}catch{throw new Error('Preview safety check did not return JSON. No load was generated.');}
 if(data?.ok!==true||data?.environment!=='preview'||data?.branch!==CAPACITY_TEST_BRANCH||data?.readOnly!==true){
  throw new Error('Target is not the dedicated read-only HHBA capacity-test preview. No load was generated.');
 }
 const paths=Array.isArray(data.allowedPaths)?data.allowedPaths:[];
 if(SAFE_TARGETS.some(x=>!paths.includes(x.path)))throw new Error('Preview does not advertise the complete read-only test route allowlist.');
 return {branch:data.branch,environment:data.environment,readOnly:true};
}

function percentile(values,p){
 if(!values.length)return null;
 const sorted=[...values].sort((a,b)=>a-b);
 return Number(sorted[Math.min(sorted.length-1,Math.ceil(p*sorted.length)-1)].toFixed(1));
}

async function runStage({baseUrl,headers,concurrency,durationSeconds,fetchImpl}){
 const endAt=performance.now()+durationSeconds*1000;
 const latencies=[];
 const statusCounts={};
 const cacheCounts={};
 const routeStats=Object.fromEntries(SAFE_TARGETS.map(x=>[x.label,{requests:0,success:0,failures:0,latencies:[],cache:{}}]));
 const errors={};
 let requests=0,success=0,failures=0,responseBytes=0;
 const workers=Array.from({length:concurrency},(_,virtualUser)=>(async()=>{
  let sequence=0,nextStart=performance.now();
  while(performance.now()<endAt){
   const target=SAFE_TARGETS[(virtualUser+sequence)%SAFE_TARGETS.length];
   const started=performance.now();
   try{
    const response=await fetchImpl(new URL(target.path,baseUrl),{
     method:'GET',headers,redirect:'manual',signal:AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
    const body=await response.arrayBuffer();
    const elapsed=performance.now()-started;
    requests++;
    responseBytes+=body.byteLength;
    latencies.push(elapsed);
    statusCounts[response.status]=(statusCounts[response.status]||0)+1;
    const cache=response.headers.get('cf-cache-status')||'unknown';
    cacheCounts[cache]=(cacheCounts[cache]||0)+1;
    const route=routeStats[target.label];
    route.requests++;
    route.latencies.push(elapsed);
    route.cache[cache]=(route.cache[cache]||0)+1;
    if(response.status>=200&&response.status<300){success++;route.success++;}
    else{failures++;route.failures++;}
   }catch(error){
    const elapsed=performance.now()-started;
    requests++;failures++;
    latencies.push(elapsed);
    const code=String(error?.name||'network_error').slice(0,80);
    errors[code]=(errors[code]||0)+1;
    const route=routeStats[target.label];
    route.requests++;route.failures++;route.latencies.push(elapsed);
   }
   sequence++;
   nextStart+=REQUEST_INTERVAL_MS;
   const wait=nextStart-performance.now();
   if(wait>0)await sleep(wait);
   else nextStart=performance.now();
  }
 })());
 await Promise.all(workers);
 const p50Ms=percentile(latencies,.50),p95Ms=percentile(latencies,.95),p99Ms=percentile(latencies,.99);
 return {
  concurrency,durationSeconds,requests,success,failures,
  failureRate:requests?Number((failures/requests).toFixed(4)):0,
  achievedRequestsPerSecond:Number((requests/(durationSeconds||1)).toFixed(1)),
  latencyMs:{p50:p50Ms,p95:p95Ms,p99:p99Ms},
  responseBytes,statusCounts,cacheCounts,errors,
  routes:Object.fromEntries(Object.entries(routeStats).map(([label,x])=>[label,{
   requests:x.requests,success:x.success,failures:x.failures,
   p95Ms:percentile(x.latencies,.95),cache:x.cache,
  }])),
 };
}

export async function runCapacityTest(options,{fetchImpl=fetch,log=console.log}={}){
 const preview=await verifyPreview(options.baseUrl,options.headers,fetchImpl);
 log('Preview verified: '+preview.branch+' (read-only; no production traffic).');
 const results=[];
 for(const concurrency of options.stages){
  const result=await runStage({
   baseUrl:options.baseUrl,headers:options.headers,concurrency,
   durationSeconds:options.durationSeconds,fetchImpl,
  });
  results.push(result);
  log(JSON.stringify(result,null,2));
  const upstreamFailure=Object.entries(result.statusCounts).some(([status,count])=>count>0&&(Number(status)===429||Number(status)>=500));
  if(result.failures>0||upstreamFailure||(result.latencyMs.p95!==null&&result.latencyMs.p95>5000)){
   log('Safety stop: higher concurrency stages were skipped after errors, overload responses, or P95 latency above 5 seconds.');
   break;
  }
 }
 return {preview,results};
}

async function main(){
 try{
  const options=parseOptions(process.argv.slice(2),process.env);
  console.log(JSON.stringify({target:options.baseUrl,stages:options.stages,durationSeconds:options.durationSeconds,plannedRequests:options.plannedRequests,methods:['GET'],writes:false,aiCalls:false},null,2));
  await runCapacityTest(options);
 }catch(error){
  console.error('HHBA capacity smoke failed:',error?.message||String(error));
  process.exitCode=1;
 }
}

if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)await main();
