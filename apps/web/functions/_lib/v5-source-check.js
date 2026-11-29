// V5 source existence probe. Verifies only public URL reachability, NEVER an
// employer's actual JD/requirements or an available vacancy. No private CV,
// headers, cookies, model keys, or user identity are sent to the source URL.
import {jobUrl} from './v5-core.js';
export async function v5ProbeJobSource(url,{fetcher=fetch}={}){
 if(!jobUrl(url))return 'SOURCE_REJECTED';
 let response;
 try{
  response=await fetcher(url,{method:'HEAD',redirect:'manual',
   headers:{accept:'text/html,application/xhtml+xml'},
   signal:AbortSignal.timeout(8000)});
 }catch{return 'SOURCE_NOT_VERIFIED';}
 if(response.status===404||response.status===410)return 'SOURCE_CLOSED';
 if(response.status>=200&&response.status<300)return 'SOURCE_PAGE_REACHABLE_JD_UNCONFIRMED';
 // Some enterprise ATS services reject HEAD or use JavaScript, which is not
 // evidence of closure. Do not lose real opportunities on a network failure.
 return 'SOURCE_NOT_VERIFIED';
}
