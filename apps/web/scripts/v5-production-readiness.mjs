// Non-destructive production V5 probe: no login, resume, provider key or paid AI calls.
// GitHub Actions checks deployed reality separately from in-memory contract tests.
const base=process.env.HHBA_PROBE_BASE||'https://hhba.work';
async function get(route){
 const response=await fetch(new URL(route,base),{method:'GET',redirect:'manual',
  headers:{accept:'application/json'},signal:AbortSignal.timeout(20000)});
 const body=await response.text();
 let json=null;try{json=JSON.parse(body);}catch{}
 return {status:response.status,json};
}
const assert=(ok,reason)=>{if(!ok)throw Error('V5_LIVE_READINESS_'+reason);};
const status=await get('/api/match-v5/status');
console.log('HHBA_V5_LIVE_SAFE_DIAGNOSTIC='+JSON.stringify({
 http_status:status.status,engine:status.json?.engine||null,
 enabled:status.json?.enabled===true,readiness:status.json?.readiness||null
}));
assert(status.status===200&&status.json?.engine==='HHBA_V5','STATUS_API');
assert(status.json?.enabled===true,'NOT_ENABLED');
const ready=status.json?.readiness||{};
for(const key of ['database','encrypted_private_storage','provider','background_binding','background_driver_ready'])
 assert(ready[key]===true,'NOT_READY_'+key.toUpperCase());
for(const route of ['/api/match-v5/active','/api/match-v5/history',
 '/api/match-v5/task?id=11111111-1111-4111-8111-111111111111']){
 const result=await get(route);
 assert(result.status===401,'UNAUTHENTICATED_'+route.split('/').pop().split('?')[0].toUpperCase());
}
console.log('HHBA_V5_LIVE_READINESS='+JSON.stringify({
 status:'READY',engine:status.json.engine,enabled:true,
 ready_checks:Object.keys(ready).filter(k=>ready[k]===true).length,
 unauthenticated_access:'DENIED'
}));
