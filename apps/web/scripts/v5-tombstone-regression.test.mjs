import test from 'node:test';
import assert from 'node:assert/strict';
import {v5PublicAssetHints} from '../functions/_lib/v5-public-assets.js';
const closedUrl='https://careers.example.cn/jobs/expired';
const liveUrl='https://careers.example.cn/jobs/open';
const row=url=>({url,company:'虚构公司',title:'区域督导',location:'济南'});
const envFor=({failTombstones=false}={})=>({
 HHBA_V5_PUBLIC_ASSETS_ENABLED:'1',
 HHBA_JOB_JD_DB:{
  prepare(sql) {
   return {
    bind(...args) {
     return {
      async all() {
       if(sql.includes("source_status='CLOSED' AND url IN")) {
        if(failTombstones)throw Error('D1_UNAVAILABLE');
        return {results:args.includes(closedUrl)?[{url:closedUrl}]:[]};
       }
       if(sql.includes('FROM hhba_v4_public_job_assets'))return {results:[row(closedUrl)]};
       if(sql.includes('FROM hhba_v5_public_source_hints'))
        return {results:[row(liveUrl),...Array.from({length:99},(_,i)=>row('https://careers.example.cn/jobs/new-'+i))]};
       return {results:[]};
      }
     };
    }
   };
  }
 }
});
test('closed tombstone older than last 100 observations overrides V4 cached hint',async()=>{
 const hints=await v5PublicAssetHints(envFor(),{role_directions:['区域督导']},'区域督导');
 assert.equal(hints.some(x=>x.source_url===closedUrl),false);
 assert.equal(hints.some(x=>x.source_url===liveUrl),true);
});
test('failed tombstone lookup disables V4 shortcuts but retains independent V5 discovery',async()=>{
 const hints=await v5PublicAssetHints(envFor({failTombstones:true}),{role_directions:['区域督导']},'区域督导');
 assert.equal(hints.some(x=>x.source_url===closedUrl),false);
 assert.equal(hints.some(x=>x.source_url===liveUrl),true);
});
