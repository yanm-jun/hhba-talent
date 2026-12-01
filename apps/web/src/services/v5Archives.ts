// One owner-scoped private archive index across V4/V5 account screens.
// Keyset pagination preserves all saved reports, not just the first 100.
// Never store bearer tokens, resume text, report bodies or archive details.
import {getRealAuthToken} from './realAuth';
export type V5ArchiveSummary={task_id:string;report_count:number;archived_at_ms:number};
export async function listAllV5Archives():Promise<V5ArchiveSummary[]>{
 const token=getRealAuthToken();
 if(!token)return [];
 const rows:V5ArchiveSummary[]=[],ids=new Set<string>(),seen=new Set<string>();
 let cursor:string|null=null;
 while(true){
  const url='/api/match-v5/archives'+(cursor?'?cursor='+encodeURIComponent(cursor):'');
  const response=await fetch(url,{headers:{Authorization:'Bearer '+token},cache:'no-store'});
  if(!response.ok)throw Error('V5_REPORT_HISTORY_UNAVAILABLE');
  const data=await response.json();
  if(data?.ok!==true||!Array.isArray(data.archives))throw Error('V5_REPORT_HISTORY_INVALID');
  for(const row of data.archives){
   if(!row||typeof row.task_id!=='string'||!/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(row.task_id)||
    !Number.isSafeInteger(row.report_count)||row.report_count<1||
    !Number.isFinite(row.archived_at_ms)||row.archived_at_ms<=0)continue;
   if(ids.has(row.task_id))continue;
   ids.add(row.task_id);rows.push({task_id:row.task_id,report_count:row.report_count,archived_at_ms:row.archived_at_ms});
  }
  const next=data.next_cursor;
  if(next==null)return rows; // also supports older API responses
  if(typeof next!=='string'||!next||seen.has(next))throw Error('V5_REPORT_HISTORY_CURSOR_INVALID');
  seen.add(next);cursor=next;
 }
}
