import test from 'node:test';
import assert from 'node:assert/strict';
import {v5CheckpointEncode,v5CheckpointDecode} from '../functions/_lib/v5-checkpoint-codec.js';

test('small legacy JSON checkpoints roundtrip without a format migration',async()=>{
 const json=JSON.stringify({version:5,id:'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',resume:'履历保留原文'});
 const encoded=await v5CheckpointEncode(json);
 assert.equal(new TextDecoder().decode(encoded),json,'small checkpoints remain raw UTF-8');
 assert.equal(await v5CheckpointDecode(encoded),json);
});

test('21 detailed reports and hundreds of candidate URLs compress before authenticated encryption',async()=>{
 const resume='真实用户授权简历的专业工作经历与项目业绩。'.repeat(250);
 const state={version:5,id:'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',resume,
  reports:Array.from({length:21},(_,i)=>({
   company:'示例官方企业'+i,source_url:'https://careers.example.cn/jobs/'+i,
   reference_jd:'这是针对岗位的完整参考职责与任职要求文本，不等于企业官方职位说明。'.repeat(110),
   reason:'根据真实简历证据进行匹配分析，强调岗位差异。'.repeat(25),
   comparisons:[{requirement:'管理项目',resume_evidence:'工作经历',analysis:'示例差异分析内容'.repeat(40)}]
  })),
  candidates:Array.from({length:350},(_,i)=>({id:'https://careers.example.cn/jobs/'+i,
   source_url:'https://careers.example.cn/jobs/'+i,title:'渠道督导',location:'北京',company:'示例招聘企业'}))};
 const json=JSON.stringify(state);
 const encoded=await v5CheckpointEncode(json);
 assert.ok(encoded.length<new TextEncoder().encode(json).length*0.65,
  'compress repeated resume and report structure rather than writing a full uncompressed R2 document');
 assert.match(new TextDecoder().decode(encoded.subarray(0,20)),/^HHBA-V5-GZIP-1/);
 const restored=JSON.parse(await v5CheckpointDecode(encoded));
 assert.deepEqual(restored,state);
 assert.equal(restored.reports.length,21,'never limit report deliverables');
 assert.equal(restored.candidates.length,350,'never limit candidate research');
});

test('incompressible and small snapshots remain valid legacy raw format',async()=>{
 const small='{"version":5,"reports":[]}';
 const bytes=await v5CheckpointEncode(small,{minBytes:1e6});
 assert.equal(new TextDecoder().decode(bytes),small);
});

test('truncated compressed checkpoint never turns into a silent empty CV or report',async()=>{
 const json=JSON.stringify({version:5,data:'重复信息需要验证故障后安全失败'.repeat(1000)});
 const bytes=await v5CheckpointEncode(json);
 assert.ok(bytes.length<json.length);
 await assert.rejects(()=>v5CheckpointDecode(bytes.subarray(0,bytes.length-8)));
});
