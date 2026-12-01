// Anonymous daily V5 model-call observations; supports success AND failures.
// Errors often have no upstream usage header: mark usage UNKNOWN rather than 0.
// No resume content, user/task/account IDs, URLs, model prompts or request text.
const stages=new Set(['resume-profile','job-discovery','reference-report']);
const code=x=>typeof x==='string'&&/^(?:AI_V5_|V5_)[A-Z0-9_]{3,70}$/.test(x)?x:'AI_V5_UNEXPECTED';
const positive=x=>Number.isSafeInteger(Number(x))&&Number(x)>=0?Number(x):0;
const latencyLimits=[5000,15000,30000,60000,120000,300000,900000,3600000];
const percentileCeiling=(values,p)=>{
 const entries=values.slice().sort((a,b)=>a.ceiling_ms-b.ceiling_ms),total=entries.reduce((s,x)=>s+positive(x.attempts),0);
 if(!total)return null;
 const threshold=Math.ceil(total*p);let observed=0;
 for(const item of entries){observed+=positive(item.attempts);if(observed>=threshold)return item.ceiling_ms;}
 return entries.at(-1)?.ceiling_ms??null;
};
const noData=quality=>({quality,scope:'V5_MODEL_CALL_AGGREGATES_NO_PRIVATE_CONTENT',summary:null,stages:[]});
export async function recordV5ProviderAttempt(env,{stage,outcome,error,started,finished=Date.now(),usage=null}={}){
 if(!stages.has(stage)||!['SUCCESS','ERROR'].includes(outcome)||!env?.HHBA_METRICS_DB?.prepare)return false;
 if(!Number.isFinite(started)||!Number.isFinite(finished)||finished<started)return false;
 const elapsed=Math.max(0,Math.min(3600000,Math.round(finished-started)));
 const day=new Date(finished).toISOString().slice(0,10);
 const input=positive(usage?.input_tokens),output=positive(usage?.output_tokens);
 const unknown=usage?.input_tokens==null||usage?.output_tokens==null?1:0;
 try{
  const db=env.HHBA_METRICS_DB;
  const result=await db.prepare(`INSERT INTO hhba_v5_provider_ops_daily
   (day,stage,outcome,error_code,attempts,total_elapsed_ms,max_elapsed_ms,
    known_input_tokens,known_output_tokens,usage_unknown_attempts)
   VALUES(?,?,?,?,1,?,?,?,?,?)
   ON CONFLICT(day,stage,outcome,error_code) DO UPDATE SET
    attempts=attempts+1,
    total_elapsed_ms=total_elapsed_ms+excluded.total_elapsed_ms,
    max_elapsed_ms=MAX(max_elapsed_ms,excluded.max_elapsed_ms),
    known_input_tokens=known_input_tokens+excluded.known_input_tokens,
    known_output_tokens=known_output_tokens+excluded.known_output_tokens,
    usage_unknown_attempts=usage_unknown_attempts+excluded.usage_unknown_attempts`)
    .bind(day,stage,outcome,outcome==='ERROR'?code(error):'-',
     elapsed,elapsed,input,output,unknown).run();
  // A second privacy-preserving aggregate enables approximate P50/P95 and
  // actual provider-reported cache savings; never attach task identity.
  const rawCached=usage?.input_tokens_details?.cached_tokens;
  const cacheKnown=Number.isSafeInteger(rawCached)&&rawCached>=0;
  const ceiling=latencyLimits.find(x=>x>=elapsed)||3600000;
  try{
   await db.prepare(`INSERT INTO hhba_v5_provider_latency_buckets
    (day,stage,outcome,ceiling_ms,attempts,known_cached_input_tokens,cache_usage_reported_calls)
    VALUES(?,?,?,?,1,?,?) ON CONFLICT(day,stage,outcome,ceiling_ms) DO UPDATE SET
    attempts=attempts+1,known_cached_input_tokens=known_cached_input_tokens+excluded.known_cached_input_tokens,
    cache_usage_reported_calls=cache_usage_reported_calls+excluded.cache_usage_reported_calls`)
    .bind(day,stage,outcome,ceiling,cacheKnown?positive(rawCached):0,cacheKnown?1:0).run();
  }catch{/* An optional telemetry table can never block a paid user request. */}
  return result?.success!==false;
 }catch{return false;}
}
export async function readV5ProviderOps(db,since,until){
 if(!db?.prepare||!/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(since||'')||
    !/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(until||'')||since>until)
  return noData('unavailable');
 try{
  const q=await db.prepare(`SELECT stage,outcome,error_code,
    SUM(attempts) AS attempts,SUM(total_elapsed_ms) AS total_elapsed_ms,
    SUM(known_input_tokens) AS input_tokens,SUM(known_output_tokens) AS output_tokens,
    SUM(usage_unknown_attempts) AS unknown_usage
    FROM hhba_v5_provider_ops_daily WHERE day>=? AND day<=?
    GROUP BY stage,outcome,error_code`).bind(since,until).all();
  const rows=Array.isArray(q?.results)?q.results:[];
  if(!rows.length)return noData('no_records');
  let buckets=null;
  try{
   const r=await db.prepare(`SELECT stage,outcome,ceiling_ms,SUM(attempts) attempts,
    SUM(known_cached_input_tokens) cached_input_tokens,
    SUM(cache_usage_reported_calls) cache_usage_reported_calls
    FROM hhba_v5_provider_latency_buckets WHERE day>=? AND day<=?
    GROUP BY stage,outcome,ceiling_ms`).bind(since,until).all();
   buckets=Array.isArray(r?.results)?r.results:[];
  }catch{/* Older deployments report legacy aggregates with honest unknown percentiles. */}
  const sum=(items,key)=>items.reduce((v,x)=>v+positive(x[key]),0);
  const succeeded=rows.filter(x=>x.outcome==='SUCCESS'),
   failed=rows.filter(x=>x.outcome==='ERROR');
  const summary={attempts:sum(rows,'attempts'),successful:sum(succeeded,'attempts'),
   failed:sum(failed,'attempts'),unknownUsageCalls:sum(rows,'unknown_usage'),
   knownInputTokens:sum(rows,'input_tokens'),knownOutputTokens:sum(rows,'output_tokens')};
  return {quality:'collected',scope:'V5_MODEL_CALL_AGGREGATES_NO_PRIVATE_CONTENT',
   period:{start:since,end:until,timezone:'UTC'},summary,
   stages:[...stages].map(stage=>{
    const values=rows.filter(x=>x.stage===stage),calls=sum(values,'attempts');
    return {stage,attempts:calls,successful:sum(values.filter(x=>x.outcome==='SUCCESS'),'attempts'),
     failed:sum(values.filter(x=>x.outcome==='ERROR'),'attempts'),
     averageElapsedMs:calls?Math.round(sum(values,'total_elapsed_ms')/calls):null,
     unknownUsageCalls:sum(values,'unknown_usage'),
     knownInputTokens:sum(values,'input_tokens'),knownOutputTokens:sum(values,'output_tokens'),
    approxP50UpperBoundMs:buckets?percentileCeiling(buckets.filter(x=>x.stage===stage),0.5):null,
    approxP95UpperBoundMs:buckets?percentileCeiling(buckets.filter(x=>x.stage===stage),0.95):null,
    knownCachedInputTokens:buckets?sum(buckets.filter(x=>x.stage===stage),'cached_input_tokens'):null,
    cacheUsageReportedCalls:buckets?sum(buckets.filter(x=>x.stage===stage),'cache_usage_reported_calls'):null};
   }),
   errors:failed.map(x=>({stage:x.stage,code:code(x.error_code),attempts:positive(x.attempts)}))
    .sort((a,b)=>b.attempts-a.attempts).slice(0,10)};
 }catch{return noData('unavailable');}
}
