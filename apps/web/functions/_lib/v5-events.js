// Authenticated near-real-time server-sent events for one owner's V5 task.
// No resume text, report content, provider keys or other PII in event frames.
// Polling a committed D1 revision avoids showing data before encrypted R2
// snapshots are durable. A modest interval prevents each idle browser from
// issuing 50 D1 reads/minute when a campaign brings thousands of viewers. No public EventSource cookie-based authentication.
import {v5TaskRow} from './v5-store.js';
const encoder=new TextEncoder();
const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));
export function v5EventStream(env,id,owner,{
 since=-1,priorState='',priorPhase='',read=v5TaskRow,wait=sleep,maxChecks=10
}={}){
 let closed=false;
 const stream=new ReadableStream({
  start(controller){
   const emit=payload=>{if(!closed)controller.enqueue(encoder.encode(payload));};
   void(async()=>{
    try{
     emit('retry: 1600\n\n');
     for(let attempt=0;attempt<maxChecks&&!closed;attempt++){
      const row=await read(env,id,owner);
      if(row.revision>since||row.state!==priorState||row.phase!==priorPhase){
       emit('event: progress\ndata: '+JSON.stringify({
        revision:row.revision,state:row.state,phase:row.phase
       })+'\n\n');
       break;
      }
      await wait(2400);
     }
    }catch{
     emit('event: reconnect\ndata: {}\n\n');
    }finally{
     if(!closed){closed=true;controller.close();}
    }
   })();
  },
  cancel(){closed=true;}
 });
 return new Response(stream,{headers:{
  'content-type':'text/event-stream; charset=utf-8',
  'cache-control':'no-store, no-transform',
  'x-content-type-options':'nosniff','x-accel-buffering':'no'
 }});
}
