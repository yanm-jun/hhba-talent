// Lossless segmentation used only inside the encrypted V5 applicant workflow.
// Never assume that the first 20k characters represent the whole resume.
export const V5_MAX_RESUME_LENGTH=120000;
export const V5_PROFILE_SEGMENT_CHARS=12000;
export function v5ResumeSegments(resume){
 if(typeof resume!=='string'||!resume)return [];
 const count=Math.ceil(resume.length/V5_PROFILE_SEGMENT_CHARS);
 const parts=[];let start=0;
 for(let index=0;index<count;index++){
  let end=index===count-1?resume.length:
   start+Math.ceil((resume.length-start)/(count-index));
  if(end<resume.length){
   const newline=resume.lastIndexOf('\n',end);
   if(newline>=start+Math.floor((end-start)*0.75))end=newline+1;
   const last=resume.charCodeAt(end-1);
   if(end<resume.length&&last>=0xd800&&last<=0xdbff)end++;
  }
  parts.push(resume.slice(start,end));start=end;
 }
 if(start!==resume.length||parts.join('')!==resume)throw Error('V5_RESUME_SEGMENT_INTEGRITY');
 return parts;
}
export function v5MergeProfileSegments(profiles){
 const merged={career_summary:profiles.map((x,i)=>'经历片段 '+(i+1)+'：'+x.career_summary).join('\n')};
 for(const key of ['role_directions','skills','industry_experience'])
  merged[key]=[...new Set(profiles.flatMap(x=>Array.isArray(x[key])?x[key]:[]))];
 return merged;
}
