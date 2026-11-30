// V5 source existence probe. Verifies only public URL reachability, NEVER an
// employer's actual JD/requirements or an available vacancy. No private CV,
// headers, cookies, model keys, or user identity are sent to the source URL.
import {jobUrl} from './v5-core.js';
export async function v5ProbeJobSource(url,{fetcher=fetch}={}){
 if(!jobUrl(url))return 'SOURCE_REJECTED';
 const probe=async method=>{
  const response=await fetcher(url,{method,redirect:'manual',
   headers:{accept:'text/html,application/xhtml+xml',...(method==='GET'?{range:'bytes=0-1024'}:{})},
   signal:AbortSignal.timeout(method==='HEAD'?4500:6500)});
  const status=response.status;
  await response.body?.cancel().catch(()=>{});
  return status;
 };
 let status;
 try{status=await probe('HEAD');}catch{
  // Some official ATS hosts block HEAD entirely. A GET can still confirm
  // reachability, but a single failed/404 GET must never mark a job closed.
  try{
   const getStatus=await probe('GET');
   return getStatus>=200&&getStatus<300?'SOURCE_PAGE_REACHABLE_JD_UNCONFIRMED':'SOURCE_NOT_VERIFIED';
  }catch{return 'SOURCE_NOT_VERIFIED';}
 }
 if(status>=200&&status<300)return 'SOURCE_PAGE_REACHABLE_JD_UNCONFIRMED';
 // A surprising number of employer ATS sites reject HEAD with 404 or 405.
 // Require the REAL GET to also return 404/410 before excluding the vacancy.
 if([404,405,410].includes(status)){
  try{status=await probe('GET');}catch{return 'SOURCE_NOT_VERIFIED';}
  if(status>=200&&status<300)return 'SOURCE_PAGE_REACHABLE_JD_UNCONFIRMED';
  if(status===404||status===410)return 'SOURCE_CLOSED';
 }
 // 403, 429, JS shell and cross-domain redirect are UNKNOWN, not closed.
 return 'SOURCE_NOT_VERIFIED';
}
