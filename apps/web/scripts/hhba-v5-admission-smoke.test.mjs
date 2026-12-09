import test from 'node:test';
import assert from 'node:assert/strict';
import {parseOptions,validatePreviewUrl,accessHeaders,runV5AdmissionTest} from './hhba-v5-admission-smoke.mjs';

const url='https://a1b2c3d4.hhba-talent.pages.dev';
test('only the dedicated preview deployment or stable branch alias is accepted',()=>{
 assert.equal(validatePreviewUrl(url),'https://a1b2c3d4.hhba-talent.pages.dev');
 assert.equal(validatePreviewUrl('https://chore-hhba-capacity-smoke-20261208.hhba-talent.pages.dev'),
  'https://chore-hhba-capacity-smoke-20261208.hhba-talent.pages.dev');
 for(const bad of ['https://hhba.work','https://hhba-talent.pages.dev','http://a1b2c3d4.hhba-talent.pages.dev',
  'https://other.pages.dev','https://a1b2c3d4.hhba-talent.pages.dev/path'])assert.throws(()=>validatePreviewUrl(bad));
});
test('300 VU requires explicit confirmation and request budget stays bounded',()=>{
 assert.throws(()=>parseOptions(['--url',url,'--stages','10,50,100,300']));
 const options=parseOptions(['--url',url,'--stages','10,50,100,300','--duration','5','--confirm-300']);
 assert.deepEqual(options.stages,[10,50,100,300]);
 assert.equal(options.plannedRequests,2300);
 assert.throws(()=>parseOptions(['--url',url,'--stages','10,10']));
 assert.throws(()=>parseOptions(['--url',url,'--duration','16']));
});
test('Cloudflare Access headers must be configured as a pair',()=>{
 assert.throws(()=>accessHeaders({CF_ACCESS_CLIENT_ID:'id'}));
 assert.deepEqual(accessHeaders({CF_ACCESS_CLIENT_ID:'id',CF_ACCESS_CLIENT_SECRET:'secret'}),{
  'CF-Access-Client-Id':'id','CF-Access-Client-Secret':'secret'});
});
test('each stage cleans up its four permits and every synthetic event',async()=>{
 const calls=[];
 const fakeFetch=async(input,init={})=>{
  const path=new URL(input).pathname;
  if(init.method==='GET')return Response.json({ok:true,environment:'preview',
   branch:'chore/hhba-capacity-smoke-20261208',mode:'v5-admission-write-smoke',
   readOnly:false,totalSlots:64,occupiedSlots:0,globalActiveLimit:4,expectedAdmissions:4});
  const body=JSON.parse(init.body);
  if(body.action==='claim'){
   calls.push(body);
   const admitted=calls.filter(x=>x.run_id===body.run_id).length<=4;
   return Response.json({ok:true,outcome:admitted?'ADMITTED':'CAPACITY',admitted});
  }
  const stageCalls=calls.filter(x=>x.run_id===body.run_id).length;
  return Response.json({ok:true,summary:{total:stageCalls,admitted:4,capacity_rejected:stageCalls-4},
   released:4,deleted_events:stageCalls,remaining_occupied:0});
 };
 const options={baseUrl:url,headers:{},stages:[10],durationSeconds:3,plannedRequests:30};
 const result=await runV5AdmissionTest(options,{fetchImpl:fakeFetch,log:()=>{},settleMs:0});
 assert.equal(result.results.length,1);
 assert.ok(result.results[0].requests>=30&&result.results[0].requests<=40);
 assert.equal(result.results[0].admitted,4);
 assert.equal(result.results[0].capacityRejected,result.results[0].requests-4);
 assert.equal(result.results[0].invariantOk,true);
});
