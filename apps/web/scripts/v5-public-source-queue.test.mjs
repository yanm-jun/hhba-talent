import test from 'node:test';
import assert from 'node:assert/strict';
import {v5PublicSourceQueue} from '../functions/_lib/v5-executor.js';
test('public source verification begins after enqueue, overlaps tasks and never exceeds configured width',async()=>{
 const gate=new Map(),started=[],finished=[];let active=0,peak=0;
 const q=v5PublicSourceQueue(async name=>{
  active++;peak=Math.max(peak,active);started.push(name);
  await new Promise(resolve=>gate.set(name,resolve));
  active--;finished.push(name);
 },{parallel:2});
 q.enqueue('a');q.enqueue('b');q.enqueue('c');q.enqueue('d');
 await new Promise(resolve=>setImmediate(resolve));
 assert.deepEqual(started,['a','b']);
 assert.equal(peak,2);
 gate.get('a')();
 await new Promise(resolve=>setImmediate(resolve));
 assert.equal(started.includes('c'),true);
 assert.equal(started.includes('d'),false);
 gate.get('b')();gate.get('c')();
 await new Promise(resolve=>setImmediate(resolve));
 assert.equal(started.includes('d'),true);
 gate.get('d')();
 assert.equal(await q.drain(),4);
 assert.equal(peak,2);assert.equal(finished.length,4);assert.equal(active,0);
});
test('public JD failures do not abort personal AI research or leave any hanging work',async()=>{
 const q=v5PublicSourceQueue(async value=>{
  if(value===1)throw Error('source blocked');
  return value;
 },{parallel:1});
 q.enqueue(1);q.enqueue(2);
 assert.equal(await q.drain(),2);
});
