// Cloudflare Browser Run is a constrained fallback ONLY for independently
// allowlisted official employer vacancy URLs. No applicant data enters browser
// sessions or shared JD assets; rendered HTML is NOT proof by itself.
import {safeOfficialJobLocator} from './domestic-search-fetch.js';
import {directOfficialJobEvidence} from './official-job-evidence.js';
export async function v5BrowserOfficialJd(env,url,{fetcher=fetch,now=new Date()}={}){
 const locator=safeOfficialJobLocator(url);
 if(!locator||locator.url!==url||typeof env?.BROWSER?.quickAction!=='function'||
  env?.HHBA_V5_BROWSER_JD_ENABLED==='0')return null;
 // Exact allowlisted company host only. Browser navigation / subresource
 // egress must not reach arbitrary third-party or applicant-selected hosts.
 const host=locator.domain.replace(/[.*+?^{}()|[\]\\]/g,'\\$&');
 const allowed='/^https:\\/\\/'+host+'(?:[\\/\\?#]|$)/';
 const identifier=locator.id.slice(locator.id.indexOf(':')+1);
 try{
  const rendered=await env.BROWSER.quickAction('content',{
   url:locator.url,allowRequestPattern:[allowed],
   rejectResourceTypes:['image','media','font'],
   gotoOptions:{waitUntil:'domcontentloaded',timeout:12000},
   waitForTimeout:600,actionTimeout:8000
  });
  if(!rendered?.ok)return null;
  const html=await rendered.text();
  // A random employer landing page after redirect must never be mistaken
  // for the requested vacancy: require the exact requisition ID in the DOM.
  if(typeof html!=='string'||html.length<200||html.length>220000||
   !html.toLowerCase().includes(identifier.toLowerCase()))return null;
  // Reuse the strict HTML duty+requirement and source identity verifier.
  // Only the original exact vacancy request uses rendered content; safe
  // employer-controlled ATS API fallbacks still use ordinary fetch.
  return await directOfficialJobEvidence(url,{now,fetcher:(target,opts)=>
   target===url?Promise.resolve(new Response(html,{status:200,
    headers:{'content-type':'text/html'}})):fetcher(target,opts)});
 }catch{return null;}
}
