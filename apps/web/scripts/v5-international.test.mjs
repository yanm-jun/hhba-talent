import test from 'node:test';
import assert from 'node:assert/strict';
import {internationalMarket,internationalInstructions,internationalCandidateAllowed} from '../functions/_lib/v5-international.js';
import {internationalAssetDb,internationalAssetHints} from '../functions/_lib/v5-international-assets.js';
import {newV5State,addStreamedJob,addResearchBatch,putReport} from '../functions/_lib/v5-core.js';
import {profilePrompt,discoveryPrompt,reportPrompt} from '../functions/_lib/v5-provider.js';
const domestic=newV5State('test','Managed a team','Manager','London');
const intl={...domestic,edition:'international',market_code:'GB'};
const lead={company:'Test company',title:'Manager',location:'London, United Kingdom',source_url:'https://careers.example.com/job/123',market_code:'GB'};
test('domestic flow keeps existing prompt and candidate behavior',()=>{
 assert.equal(internationalInstructions(domestic,'profile'),null);
 assert.match(profilePrompt(domestic).instructions,/履历理解/);
 assert.equal(internationalCandidateAllowed(domestic,{}),true);
});
test('all three stages receive English and country-specific policy',()=>{
 for(const prompt of [profilePrompt(intl),discoveryPrompt(intl),reportPrompt(intl,lead)]){
  assert.match(prompt.instructions,/United Kingdom/);assert.match(prompt.instructions,/English/);
  assert.equal(JSON.parse(prompt.input).target_market.code,'GB');
 }
 assert.throws(()=>internationalMarket('CN'));
 assert.throws(()=>internationalMarket('XX'));
});
test('stream and batch reject cross-market or unlabelled jobs',()=>{
 const s={...intl,candidates:[],reports:[]};
 assert.equal(addStreamedJob(s,{...lead,market_code:'US'}),null);
 assert.equal(addStreamedJob(s,{...lead,market_code:undefined}),null);
 assert.equal(addResearchBatch(s,[{...lead,market_code:'US'},lead]).added,1);
 assert.equal(s.candidates[0].market_code,'GB');
 putReport(s,lead.source_url,{kind:'ACCEPT',report:{source_url:lead.source_url,reference_jd_kind:'AI_GENERATED_REFERENCE'}});
 assert.match(s.reports[0].reference_disclaimer,/AI-generated/);
});
test('independent asset binding fails closed without runtime or with domestic JD binding',async()=>{
 let bound;
 const db={prepare(sql){assert.match(sql,/global_jobs/);return {bind(m){bound=m;return {async all(){return {results:[{title:'Manager',city:'London',official_url:lead.source_url,company:'Test',market_code:'GB'}]}}}}}}};
 assert.throws(()=>internationalAssetDb({GLOBAL_JOB_ASSETS:db},intl),/ISOLATION/);
 assert.throws(()=>internationalAssetDb({HHBA_INTERNATIONAL_RUNTIME:'1',GLOBAL_JOB_ASSETS:db,HHBA_JOB_JD_DB:{}},intl),/ISOLATION/);
 const result=await internationalAssetHints({HHBA_INTERNATIONAL_RUNTIME:'1',GLOBAL_JOB_ASSETS:db},intl);
 assert.equal(bound,'GB');assert.equal(result[0].market_code,'GB');
});
