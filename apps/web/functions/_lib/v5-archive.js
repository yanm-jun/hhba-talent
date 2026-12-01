// User-controlled, long-term encrypted V5 report archive. Separate from
// 23-hour ephemeral task checkpoints. Never stores full resume text and
// archives only after a separate explicit request or pre-authorized opt-in.
import {v5Error,v5ReadState,v5TaskRow} from './v5-store.js';
import {validId} from './v5-core.js';
const enc=new TextEncoder(),dec=new TextDecoder();
const PREFIX='v5-report-archives/';
const TABLE='hhba_v5_report_archives_v2',LEGACY_TABLE='hhba_v5_report_archives';
const db=env=>env.HHBA_PNVS_AUTH_DB;
async function archiveKey(env){
 const raw=env?.HHBA_V5_STORAGE_SECRET;
 if(typeof raw!=='string'||raw.length<32)throw v5Error('V5_STORAGE_SECRET_MISSING');
 const digest=await crypto.subtle.digest('SHA-256',enc.encode('hhba-v5-report-archive-key:'+raw));
 return crypto.subtle.importKey('raw',digest,{name:'AES-GCM'},false,['encrypt','decrypt']);
}
async function find(env,id,owner){
 if(!validId(id))throw v5Error('V5_BAD_ID',400);
 const active=await db(env).prepare(
  'SELECT task_id,snapshot_key,report_count,archived_at_ms FROM '+TABLE+' WHERE task_id=? AND owner_hash=?'
 ).bind(id,owner).first();
 if(active)return {...active,storage_table:TABLE};
 const old=await db(env).prepare(
  'SELECT task_id,snapshot_key,report_count,archived_at_ms FROM '+LEGACY_TABLE+' WHERE task_id=? AND owner_hash=?'
 ).bind(id,owner).first();
 return old?{...old,storage_table:LEGACY_TABLE}:null;
}
export async function v5ArchiveList(env,owner){
 const q=await db(env).prepare(
  'SELECT task_id,report_count,archived_at_ms FROM ('+
  ' SELECT task_id,report_count,archived_at_ms FROM '+TABLE+' WHERE owner_hash=? '+
  ' UNION ALL SELECT old.task_id,old.report_count,old.archived_at_ms FROM '+LEGACY_TABLE+' old '+
  ' WHERE old.owner_hash=? AND NOT EXISTS (SELECT 1 FROM '+TABLE+' newer WHERE newer.task_id=old.task_id AND newer.owner_hash=?)'+
  ') ORDER BY archived_at_ms DESC,task_id DESC LIMIT 100'
 ).bind(owner,owner,owner).all();
 return q.results||[];
}

// Cursor-based archive history: no lifetime 100-item cap. Cursor is opaque
// to callers and ALWAYS scoped by the signed-in owner hash.
export async function v5ArchivePage(env,owner,{cursor=null}={}){
 let after=null;
 if(cursor!==null){
  const match=typeof cursor==='string'&&/^(\d{1,16})\.([a-f0-9-]{36})$/i.exec(cursor);
  if(!match||!validId(match[2]))throw v5Error('V5_ARCHIVE_CURSOR_INVALID',400);
  after={time:Number(match[1]),id:match[2]};
  if(!Number.isSafeInteger(after.time)||after.time<=0)throw v5Error('V5_ARCHIVE_CURSOR_INVALID',400);
 }
 const sql=
  'SELECT task_id,report_count,archived_at_ms FROM ('+
  ' SELECT task_id,report_count,archived_at_ms FROM '+TABLE+' WHERE owner_hash=? '+
  ' UNION ALL SELECT old.task_id,old.report_count,old.archived_at_ms FROM '+LEGACY_TABLE+' old '+
  ' WHERE old.owner_hash=? AND NOT EXISTS (SELECT 1 FROM '+TABLE+' newer WHERE newer.task_id=old.task_id AND newer.owner_hash=?)'+
  ') '+(after?'WHERE (archived_at_ms<? OR (archived_at_ms=? AND task_id<?)) ':'')+
  'ORDER BY archived_at_ms DESC,task_id DESC LIMIT 51';
 const args=after?[owner,owner,owner,after.time,after.time,after.id]:[owner,owner,owner];
 const rows=(await db(env).prepare(sql).bind(...args).all()).results||[];
 const archives=rows.slice(0,50);
 const last=archives.at(-1);
 return {archives,next_cursor:rows.length>50&&last?last.archived_at_ms+'.'+last.task_id:null};
}

export async function v5ArchiveGet(env,id,owner){
 const row=await find(env,id,owner);
 if(!row)throw v5Error('V5_ARCHIVE_NOT_FOUND',404);
 const object=await env.HHBA_PRIVATE_RESUMES.get(row.snapshot_key);
 if(!object)throw v5Error('V5_ARCHIVE_MISSING',410);
 let archive;
 try{
  const packed=new Uint8Array(await object.arrayBuffer());
  const plain=await crypto.subtle.decrypt({name:'AES-GCM',iv:packed.slice(0,12),
   additionalData:enc.encode('v5-archive:'+id)},await archiveKey(env),packed.slice(12));
  archive=JSON.parse(dec.decode(plain));
 }catch{throw v5Error('V5_ARCHIVE_DECRYPT_FAILED');}
 if(archive?.task_id!==id||!Array.isArray(archive?.reports))throw v5Error('V5_ARCHIVE_INVALID');
 return {task_id:id,reports:archive.reports,
  research_journal:Array.isArray(archive.research_journal)?archive.research_journal:[],
  career_profile:archive.career_profile||null,archived_at_ms:row.archived_at_ms};
}
export async function v5ArchiveCreate(env,id,owner,{consent=false,now=Date.now()}={}){
 if(!consent)throw v5Error('V5_ARCHIVE_CONSENT_REQUIRED',403);
 const existing=await find(env,id,owner);
 if(existing)return {archived:true,already_saved:true,report_count:existing.report_count};
 const row=await v5TaskRow(env,id,owner);
 if(!['COMPLETE','CANCELLED'].includes(row.state))throw v5Error('V5_ARCHIVE_STOP_FIRST',409);
 const state=await v5ReadState(env,id);
 if(!Array.isArray(state.reports)||!state.reports.length)throw v5Error('V5_ARCHIVE_EMPTY',400);
 // Only user-facing reports, no complete resume, authentication or model prompts.
 // Save only owner-visible sanitized events and derived career profile when
 // long-term retention was explicitly authorized. Raw resume stays ephemeral.
 const archived={version:1,task_id:id,reports:state.reports,
  research_journal:Array.isArray(state.research_journal)?state.research_journal.slice(-240):[],
  career_profile:state.search_profile?{
   career_summary:state.search_profile.career_summary,
   role_directions:state.search_profile.role_directions,
   skills:state.search_profile.skills,
   industry_experience:state.search_profile.industry_experience}:null,
  archived_at_ms:now};
 const iv=crypto.getRandomValues(new Uint8Array(12));
 const ciphertext=await crypto.subtle.encrypt({name:'AES-GCM',iv,
  additionalData:enc.encode('v5-archive:'+id)},await archiveKey(env),enc.encode(JSON.stringify(archived)));
 const packed=new Uint8Array(iv.length+ciphertext.byteLength);
 packed.set(iv);packed.set(new Uint8Array(ciphertext),iv.length);
 const key=PREFIX+id+'/'+crypto.randomUUID();
 await env.HHBA_PRIVATE_RESUMES.put(key,packed,{httpMetadata:{contentType:'application/octet-stream'}});
 try{
  const written=await db(env).prepare(
   'INSERT OR IGNORE INTO '+TABLE+'(task_id,owner_hash,snapshot_key,report_count,archived_at_ms) VALUES(?,?,?,?,?)'
  ).bind(id,owner,key,state.reports.length,now).run();
  if(written.meta?.changes===1)return {archived:true,already_saved:false,report_count:state.reports.length};
 }catch(e){
  await env.HHBA_PRIVATE_RESUMES.delete(key).catch(()=>{});
  throw e;
 }
 await env.HHBA_PRIVATE_RESUMES.delete(key).catch(()=>{});
 const winner=await find(env,id,owner);
 if(!winner)throw v5Error('V5_ARCHIVE_WRITE_FAILED');
 return {archived:true,already_saved:true,report_count:winner.report_count};
}
export async function v5ArchiveDelete(env,id,owner){
 const row=await find(env,id,owner);
 if(!row)return false;
 await env.HHBA_PRIVATE_RESUMES.delete(row.snapshot_key);
 const removed=await db(env).prepare(
  'DELETE FROM '+(row.storage_table===TABLE?TABLE:LEGACY_TABLE)+' WHERE task_id=? AND owner_hash=? AND snapshot_key=?'
 ).bind(id,owner,row.snapshot_key).run();
 if(removed.meta?.changes!==1)throw v5Error('V5_ARCHIVE_DELETE_FAILED');
 return true;
}
