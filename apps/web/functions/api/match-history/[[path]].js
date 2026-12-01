// Private, user-scoped history of AI-recommended jobs. Not an application tracker.
// Creation is server-owned by /api/match-native; the client cannot upload results.
import {sessionOfBearer,getUserByPhone} from '../../_lib/real-auth.js';
import {listMatchHistory,getMatchHistory,deleteMatchHistory,linkSavedResumeToHistory} from '../../_lib/match-history.js';
import {listSavedV4Reports,getSavedV4Report,attachSavedV4Run,archiveAcceptedV4Report,rememberSavedV4ReportView,savedV4ReportRunId}
 from '../../_lib/v4-saved-match-reports.js';
import {getSessionTask,researchTaskKey} from '../../_lib/v4-session-match-task.js';
import {readMatchTask} from '../../_lib/v4-match-checkpoint-storage.js';
import {completedV4JobDeltas} from '../../_lib/v4-independent-job-delivery.js';
import {v4ArchiveReportDeliveryLimit} from '../../_lib/v4-curated-reports.js';
const KIND='HHBA_ACCOUNT_MATCH_HISTORY_V1';
const send=(body,status=200)=>new Response(JSON.stringify(body),{status,headers:{
 'Content-Type':'application/json; charset=utf-8','Cache-Control':'private, no-store',
 'X-Content-Type-Options':'nosniff','X-Robots-Tag':'noindex',
 'Referrer-Policy':'no-referrer'
}});
const error=(code,status)=>send({ok:false,error:code},status);
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
function sameSite(request){
 const u=new URL(request.url);
 return request.headers.get('Origin')===u.origin&&request.headers.get('Sec-Fetch-Site')!=='cross-site';
}
export async function onRequest({request,env}){
 const db=env.HHBA_PNVS_AUTH_DB;
 if(typeof db?.prepare!=='function')return error('MATCH_HISTORY_DB_UNAVAILABLE',503);
 const route=new URL(request.url).pathname.slice('/api/match-history'.length).replace(/\/$/,'');
 const method=request.method;
 if(['DELETE','POST'].includes(method)&&!sameSite(request))return error('ORIGIN_REQUIRED',403);
 let session;
 try{
  session=await sessionOfBearer(db,request,Date.now());
  if(!session)return error('SESSION_INVALID',401);
  const user=await getUserByPhone(db,session.phone);
  if(user?.role!=='candidate')return error('FORBIDDEN',403);
 }catch{return error('SESSION_INVALID',401);}
 const savedDetail=route.match(/^\/saved-reports\/([a-f0-9]{64}-[a-f0-9]{64})$/i)?.[1];
 const id=route.match(/^\/([0-9a-f-]{36})$/i)?.[1];
 const link=route.match(/^\/([0-9a-f-]{36})\/link$/i)?.[1];
 const historyView=route.match(/^\/([0-9a-f-]{36})\/view$/i)?.[1];
 try{
  if(route==='/saved-reports'&&method==='GET'){
   // Keyset pagination prevents old reports from becoming invisible over time.
   // Owner scope always comes from the authenticated session.
   const value=new URL(request.url).searchParams.get('cursor');
   let cursor=null;
   if(value){
    const parts=value.split('|');
    if(parts.length!==3||parts[0].length>40||!Number.isFinite(Date.parse(parts[0]))||
       !/^[a-f0-9]{64}$/.test(parts[1])||!/^[a-f0-9]{64}$/.test(parts[2]))
     return error('MATCH_HISTORY_CURSOR_INVALID',400);
    cursor={created_at:parts[0],run_id:parts[1],job_hash:parts[2]};
   }
   const limit=100,items=await listSavedV4Reports(db,session.phone,{cursor,limit});
   const last=items.at(-1);
   return send({ok:true,kind:KIND,items,
    next_cursor:items.length===limit&&last?
     [last.created_at,last.run_id,last.id.slice(65)].join('|'):null});
  }
  if(savedDetail&&method==='GET'){
   const report=await getSavedV4Report(db,session.phone,savedDetail.toLowerCase());
   return report?send({ok:true,kind:KIND,report}):error('MATCH_HISTORY_NOT_FOUND',404);
  }
  if(route==='/saved-reports/status'&&method==='GET'){
   // Read ONLY current authenticated session's research task; this is proof
   // that reports were written to account-owned D1, not an AI progress estimate.
   const task=await getSessionTask(env,session);
   if(!task)return send({ok:true,kind:KIND,task_id:null,saved_count:0,confirmed:false});
   const key=await researchTaskKey(env,session,task);
   const runId=await savedV4ReportRunId(key,task.generation);
   const row=await db.prepare(
    'SELECT COUNT(*) AS n FROM hhba_v4_saved_match_reports WHERE phone=? AND run_id=?'
   ).bind(session.phone,runId).first();
   return send({ok:true,kind:KIND,task_id:task.id,generation:task.generation,
    saved_count:Number(row?.n)||0,confirmed:true});
  }
  if(route==='/saved-reports/view'&&method==='POST'){
   let body;
   try{const raw=await request.text();if(raw.length>320)throw Error('size');body=JSON.parse(raw);}
   catch{return error('INVALID_REPORT_VIEW',400);}
   if(typeof body?.report_id!=='string'||!/^[a-f0-9]{64}-[a-f0-9]{64}$/.test(body.report_id))
    return error('INVALID_REPORT_VIEW',400);
   const remembered=await rememberSavedV4ReportView(db,session.phone,body.report_id);
   return remembered?send({ok:true,kind:KIND,remembered:true}):error('MATCH_HISTORY_NOT_FOUND',404);
  }
  if(route==='/saved-reports/link'&&method==='POST'){
   let body;
   try{const raw=await request.text();if(raw.length>320)throw Error('size');body=JSON.parse(raw);}
   catch{return error('INVALID_HISTORY_LINK',400);}
   if(typeof body?.run_id!=='string'||!/^[a-f0-9]{64}$/.test(body.run_id)||!uuid.test(body?.resume_id||''))
    return error('INVALID_HISTORY_LINK',400);
   try{
    const linked=await attachSavedV4Run(db,session.phone,body.run_id,body.resume_id);
    return linked?send({ok:true,kind:KIND,linked:true}):error('MATCH_HISTORY_NOT_FOUND',404);
   }catch(e){return error(e?.message==='RESUME_NOT_OWNED'?'RESUME_NOT_OWNED':
     e?.message==='MATCH_REPORT_ALREADY_LINKED'?'MATCH_REPORT_ALREADY_LINKED':'MATCH_HISTORY_DB_NOT_READY',409);}
  }
  if(route==='/saved-reports/sync'&&method==='POST'){
   // Import only already-completed, server-owned V4 research. No browser
   // can submit a job, score, report text, or a different account task.
   let body={};
   try{const raw=await request.text();if(raw.length>350)throw Error('size');if(raw)body=JSON.parse(raw);}
   catch{return error('INVALID_REQUEST',400);}
   const currentTask=await getSessionTask(env,session);
   if(!currentTask)return send({ok:true,kind:KIND,synced:0,more:false,task_active:false});
   const taskKey=await researchTaskKey(env,session,currentTask);
   const latest=await readMatchTask(env,taskKey);
   if(!latest||latest.generation!==currentTask.generation)
    return send({ok:true,kind:KIND,synced:0,more:false,task_active:false});
   const checkpoint=latest.checkpoint;
   const candidates=[...(checkpoint?.priorState?.matches||[]),...(checkpoint?.matches||[]),
    ...(latest.result?.matches||[])];
   const completed=latest.result?null:await completedV4JobDeltas(
    env,taskKey,currentTask.generation,body?.cursor,{pageSize:24});
   if(completed)candidates.push(...completed.jobs);
   const seen=new Set();let synced=0;
   for(const job of candidates){
    const url=job?.research_candidate_url||job?.official_url;
    if(!url||seen.has(url))continue;
    seen.add(url);
    const saved=await archiveAcceptedV4Report(db,{phone:session.phone,taskKey,
     generation:currentTask.generation,resumeId:currentTask.resume_id,
     roleHint:currentTask.role,job,
      deliveryLimit:v4ArchiveReportDeliveryLimit(checkpoint)});
    if(saved.saved)synced++;
   }
   return send({ok:true,kind:KIND,synced,
    more:completed?.more===true,blocked:completed?.blocked===true,
    ...(completed?{cursor:completed.cursor}:{}),task_active:true});
  }
  if((route===''||route==='/')&&method==='GET')
   return send({ok:true,kind:KIND,items:await listMatchHistory(db,session.phone)});
  if(id&&uuid.test(id)&&method==='GET'){
   const item=await getMatchHistory(db,session.phone,id);
   if(!item)return error('MATCH_HISTORY_NOT_FOUND',404);
   try{
    const view=await db.prepare('SELECT job_index FROM hhba_match_history_view_state WHERE phone=? AND history_id=?')
     .bind(session.phone,id).first();
    item.last_viewed_index=Number.isSafeInteger(view?.job_index)?view.job_index:null;
   }catch{item.last_viewed_index=null}
   return send({ok:true,kind:KIND,item});
  }
  if(id&&uuid.test(id)&&method==='DELETE'){
   const removed=await deleteMatchHistory(db,session.phone,id);
   return removed?send({ok:true,deleted:true,id}):error('MATCH_HISTORY_NOT_FOUND',404);
  }
  if(historyView&&uuid.test(historyView)&&method==='POST'){
   let body;
   try{const raw=await request.text();if(raw.length>120)throw Error('size');body=JSON.parse(raw);}
   catch{return error('INVALID_REPORT_VIEW',400);}
   const index=body?.job_index;
   if(!Number.isSafeInteger(index)||index<0)return error('INVALID_REPORT_VIEW',400);
   const detail=await getMatchHistory(db,session.phone,historyView);
   if(!detail)return error('MATCH_HISTORY_NOT_FOUND',404);
   const count=(detail.matches?.length||0)+(detail.research_leads?.length||0);
   if(index>=count)return error('INVALID_REPORT_VIEW',400);
   const saved=await db.prepare(
    'INSERT INTO hhba_match_history_view_state(phone,history_id,job_index,updated_at) VALUES(?,?,?,?) '+
    'ON CONFLICT(phone,history_id) DO UPDATE SET job_index=excluded.job_index,updated_at=excluded.updated_at'
   ).bind(session.phone,historyView,index,new Date().toISOString()).run();
   return saved?.success===true?send({ok:true,kind:KIND,remembered:true}):error('MATCH_HISTORY_DB_NOT_READY',503);
  }
  if(link&&uuid.test(link)&&method==='POST'){
   let body;
   try{const raw=await request.text();if(raw.length>320)throw Error('size');body=JSON.parse(raw);}
   catch{return error('INVALID_HISTORY_LINK',400);}
   if(typeof body?.resume_id!=='string'||!uuid.test(body.resume_id))
    return error('INVALID_HISTORY_LINK',400);
   try{
    const ok=await linkSavedResumeToHistory(db,session.phone,link,body.resume_id);
    return ok?send({ok:true,id:link,resume_id:body.resume_id}):error('MATCH_HISTORY_NOT_FOUND',404);
   }catch(e){return error(e?.message==='RESUME_NOT_OWNED'?'RESUME_NOT_OWNED':'INVALID_HISTORY_LINK',404);}
  }
  return error('NOT_FOUND',404);
 }catch(e){
  // Missing additive D1 migration must fail visibly, never masquerade as "0 history".
  console.warn('HHBA_MATCH_HISTORY_UNAVAILABLE',e?.name||'UnknownError');
  return error('MATCH_HISTORY_DB_NOT_READY',503);
 }
}
