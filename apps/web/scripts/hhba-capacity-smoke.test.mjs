import test from 'node:test';
import assert from 'node:assert/strict';
import {
 CAPACITY_TEST_BRANCH,SAFE_TARGETS,accessHeaders,parseOptions,validatePreviewUrl,
} from './hhba-capacity-smoke.mjs';

const preview='https://a1b2c3d4.hhba-talent.pages.dev';
const env={};

test('only the dedicated Pages preview host family is accepted',()=>{
 assert.equal(validatePreviewUrl(preview).hostname,'a1b2c3d4.hhba-talent.pages.dev');
 assert.equal(validatePreviewUrl('https://chore-hhba-capacity-smoke-20261208.hhba-talent.pages.dev').hostname,'chore-hhba-capacity-smoke-20261208.hhba-talent.pages.dev');
 for(const url of [
  'https://hhba.work',
  'https://www.hhba.work',
  'https://hhba-talent.pages.dev',
  'https://hhba.com.cn',
  'https://other-project.pages.dev',
  'http://a1b2c3d4.hhba-talent.pages.dev',
  'https://user:pass@a1b2c3d4.hhba-talent.pages.dev',
  'https://a1b2c3d4.hhba-talent.pages.dev/api',
  'https://a1b2c3d4.hhba-talent.pages.dev/?x=1',
 ])assert.throws(()=>validatePreviewUrl(url));
});

test('default test plan is read-only and excludes the 300-user stage',()=>{
 const options=parseOptions(['--url',preview],env);
 assert.deepEqual(options.stages,[10,50,100]);
 assert.equal(options.durationSeconds,5);
 assert.equal(options.plannedRequests,800);
 assert.deepEqual(options.headers,{});
});

test('300-user stage requires explicit confirmation',()=>{
 assert.throws(()=>parseOptions(['--url',preview,'--stages','10,50,100,300'],env),/confirm-300/);
 const options=parseOptions(['--url',preview,'--stages','10,50,100,300','--confirm-300'],env);
 assert.deepEqual(options.stages,[10,50,100,300]);
 assert.equal(options.plannedRequests,2300);
});

test('load plan rejects duplicate, descending, unsupported, and oversized stages',()=>{
 assert.throws(()=>parseOptions(['--url',preview,'--stages','10,10'],env));
 assert.throws(()=>parseOptions(['--url',preview,'--stages','50,10'],env));
 assert.throws(()=>parseOptions(['--url',preview,'--stages','500'],env));
 assert.throws(()=>parseOptions(['--url',preview,'--duration','16'],env));
 assert.throws(()=>parseOptions(['--url',preview,'--duration','2'],env));
});

test('Access service token must be supplied as a complete pair',()=>{
 assert.throws(()=>accessHeaders({CF_ACCESS_CLIENT_ID:'id'}),/required together/);
 assert.deepEqual(accessHeaders({CF_ACCESS_CLIENT_ID:'id',CF_ACCESS_CLIENT_SECRET:'secret'}),{
  'CF-Access-Client-Id':'id','CF-Access-Client-Secret':'secret',
 });
});

test('only fixed public GET targets are included; no paid or mutation endpoints',()=>{
 assert.deepEqual(SAFE_TARGETS.map(x=>x.path),['/','/api/public/homepage','/api/metrics/public']);
 assert.equal(CAPACITY_TEST_BRANCH,'chore/hhba-capacity-smoke-20261208');
 assert.ok(SAFE_TARGETS.every(x=>!/match|resume|payment|order|credit|admin|start|write|delete/i.test(x.path)));
});
