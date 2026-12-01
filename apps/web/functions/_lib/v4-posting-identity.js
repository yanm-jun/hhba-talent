// V4 posting and employer identity contracts. Job titles are labels, NOT IDs.
// Two postings with identical employer/title/city but separate authentic URLs
// remain separate research units because their actual JDs can be different.
const text=x=>typeof x==='string'?x.trim():'';
const tracking=/^(?:utm_.+|gclid|fbclid|msclkid|spm|referrer)$/i;
const blocked=/^(?:token|access_token|auth|session|session_id|email|applicant|candidate|signature|sig|invite|authorization|secret|code|key)$/i;
export function v4PostingIdentity(input){
 try{
  const parsed=new URL(text(input));
  if(parsed.protocol!=='https:'||!parsed.hostname||parsed.username||parsed.password)return null;
  // Retain jobId, requisitionId and other business query parameters even
  // when company, title or location happen to match another posting.
  if([...parsed.searchParams.keys()].some(key=>blocked.test(key)))return null;
  for(const key of [...parsed.searchParams.keys()])if(tracking.test(key))parsed.searchParams.delete(key);
  parsed.searchParams.sort();
  parsed.hash='';
  // /jobs/123 and /jobs/123/ are the same resource identity, but
  // /jobs/123 and /jobs/124 must NEVER be merged.
  if(parsed.pathname.length>1)parsed.pathname=parsed.pathname.replace(/\/+$/,'');
  return parsed.href;
 }catch{return null}
}
export function v4EmployerIdentity(job){
 const company=text(job?.company).normalize('NFKC').toLocaleLowerCase()
  .replace(/[\s·.()（）\-]/g,'');
 if(!company||/(?:待核实|待确认|未知|^unknown$|^n\/a$)/i.test(company))return null;
 // Public identity is a grouping hint, not a company registration verdict.
 // A verified employer registration ID can later supersede this label.
 return company;
}
/** Group only by a grounded source URL, never by a matching job title. */
export function uniquePostingEntries(rows=[]){
 const unique=[],ids=new Set();
 for(const row of rows){
  const job=Array.isArray(row)?row[1]:row;
  const url=Array.isArray(row)?row[0]:job?.url||job?.official_url||job?.source_url;
  const id=v4PostingIdentity(url);
  // Unknown/legacy URL forms remain available for the existing evidence gate.
  // This deduper must never silently discard a possibly distinct requisition.
  if(!id){unique.push(row);continue;}
  if(ids.has(id))continue;
  ids.add(id);
  unique.push(row);
 }
 return unique;
}
