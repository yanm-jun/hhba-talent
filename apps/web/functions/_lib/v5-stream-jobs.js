// Incrementally accept only complete JSON objects inside the top-level jobs array.
// Every result remains UNVERIFIED until the provider finishes and the page is probed.
const findStringEnd=(s,start)=>{let escape=false;for(let i=start+1;i<s.length;i++){
 if(escape){escape=false;continue;}if(s[i]==='\\'){escape=true;continue;}if(s[i]==='"')return i;
}return -1;};
function rootJobsStart(s){
 let depth=0;
 for(let i=0;i<s.length;i++){
  const c=s[i];
  if(c==='"'){
   const end=findStringEnd(s,i);if(end<0)return -1;
   if(depth===1){
    let key;try{key=JSON.parse(s.slice(i,end+1))}catch{return -1;}
    if(key==='jobs'){
     let j=end+1;while(j<s.length&&/\s/.test(s[j]))j++;
     if(s[j]===':'){j++;while(j<s.length&&/\s/.test(s[j]))j++;if(s[j]==='[')return j+1;}
    }
   }
   i=end;continue;
  }
  if(c==='{')depth++;else if(c==='}')depth--;
  if(depth<0)return -1;
 }
 return -1;
}
function fullObjectEnd(s,start){
 let depth=0;
 for(let i=start;i<s.length;i++){
  if(s[i]==='"'){const end=findStringEnd(s,i);if(end<0)return -1;i=end;continue;}
  if(s[i]==='{')depth++;
  else if(s[i]==='}'){depth--;if(depth===0)return i;if(depth<0)return -1;}
 }
 return -1;
}
// Stateful cursor avoids rescanning every previously accepted job for each
// SSE delta. Partial objects are retried, not leaked to the client/UI.
export class V5DiscoveryCursor {
 constructor(){this.cursor=null;this.finished=false;}
 consume(text){
  if(this.finished||typeof text!=='string')return [];
  if(this.cursor===null){
   const begin=rootJobsStart(text);
   if(begin<0)return [];
   this.cursor=begin;
  }
  const jobs=[];let i=this.cursor;
  while(i<text.length){
   while(i<text.length&&/[\s,]/.test(text[i]))i++;
   if(i>=text.length)break;
   if(text[i]===']'){this.finished=true;i++;break;}
   if(text[i]!=='{')break;
   const end=fullObjectEnd(text,i);if(end<0)break;
   let value;try{value=JSON.parse(text.slice(i,end+1));}catch{break;}
   if(!value||typeof value!=='object'||Array.isArray(value))break;
   jobs.push(value);i=end+1;
  }
  this.cursor=i;
  return jobs;
 }
}
// Public pure helper for standalone validation and backwards compatibility.
export function v5CompleteDiscoveryJobs(text){
 return new V5DiscoveryCursor().consume(text);
}
