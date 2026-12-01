// Authenticated, resumable temporary V5 task-history pagination.
// Does not fetch or store the private encrypted CV or report contents.
import {getRealAuthToken} from './realAuth';
export type V5TemporaryTask={
 task_id:string;state:string;phase:string;created_at_ms:number;
 updated_at_ms:number;expires_at_ms:number;
};
export async function listAllV5TemporaryHistory():Promise<V5TemporaryTask[]>{
 const token=getRealAuthToken();if(!token)return [];
 const result:V5TemporaryTask[]=[],ids=new Set<string>(),seen=new Set<string>();
 let cursor:string|null=null;
 while(true){
  const url='/api/match-v5/history'+(cursor?'?cursor='+encodeURIComponent(cursor):'');
  const response=await fetch(url,{headers:{Authorization:'Bearer '+token},cache:'no-store'});
  if(!response.ok)throw Error('V5_HISTORY_UNAVAILABLE');
  const data=await response.json();
  if(data?.ok!==true||!Array.isArray(data.tasks))throw Error('V5_HISTORY_INVALID');
  for(const task of data.tasks){
   if(!task||typeof task.task_id!=='string'||
    !/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(task.task_id)||
    !Number.isSafeInteger(task.created_at_ms)||!Number.isSafeInteger(task.expires_at_ms)||ids.has(task.task_id))continue;
   ids.add(task.task_id);
   result.push({task_id:task.task_id,state:task.state,phase:task.phase,
    created_at_ms:task.created_at_ms,updated_at_ms:task.updated_at_ms,expires_at_ms:task.expires_at_ms});
  }
  const next=data.next_cursor;
  if(next==null)return result;
  if(typeof next!=='string'||!next||seen.has(next))throw Error('V5_HISTORY_CURSOR_INVALID');
  seen.add(next);cursor=next;
 }
}
