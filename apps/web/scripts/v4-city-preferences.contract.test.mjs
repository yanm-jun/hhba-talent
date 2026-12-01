import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {normalizePreferredCities,searchPreferenceContext} from '../functions/_lib/v4-city-preferences.js';
const read=p=>readFileSync(new URL(p,import.meta.url),'utf8');

test('normalize priority cities as non-sensitive free-text with stable ordering',()=>{
 assert.deepEqual(normalizePreferredCities(['上海',' 上海 ','青岛','济南','青岛']),['上海','青岛','济南']);
 assert.deepEqual(normalizePreferredCities(['','x','北京;drop table','苏州']),['苏州']);
 assert.deepEqual(normalizePreferredCities(null),[]);
});
test('preferred cities only bias ordering; never exclude mainland-wide suitable roles',()=>{
 const text=searchPreferenceContext('区域督导',['济南','青岛']);
 assert.match(text,/优先城市：济南、青岛/);
 assert.match(text,/全国其他中国大陆城市/);
 assert.match(text,/不得将非优先城市排除/);
 assert.equal(searchPreferenceContext('区域督导',[]),'区域督导');
});
test('city selection persists through initial, managed and recovered V4 task',()=>{
 const api=read('../functions/api/match-v4/[[path]].js');
 const task=read('../functions/_lib/v4-session-match-task.js');
 const client=read('../src/services/resumeMatch.ts');
 const page=read('../src/pages/CandidateMatchPage.tsx');
 assert.match(api,/preferred_cities:normalizePreferredCities\(body.options.preferred_cities\)/);
 assert.match(api,/preferred_cities:task.preferred_cities\|\|\[\]/);
 assert.match(api,/searchPreferenceContext\(input.role_hint,input.preferred_cities\)/);
 assert.match(api,/JSON.stringify\(task.preferred_cities\|\|\[\]\)!==JSON.stringify\(input.preferred_cities\)/);
 assert.match(task,/task.preferred_cities\?\.length\?\{preferred_cities:task.preferred_cities\}:\{\}/);
 assert.match(client,/preferred_cities:opts.preferred_cities\|\|\[\]/);
 assert.match(client,/preferred_cities:task.preferred_cities\|\|\[\]/);
 assert.match(page,/setPreferredCityText\(e.target.value\)/);
 assert.match(page,/preferredCities=\{options.preferred_cities\|\|\[\]\}/);
});
test('job detail and exploration status distinguish regional match from official JD verification',()=>{
 const report=read('../src/components/ReportFirstMatchExperience.tsx');
 const explore=read('../src/components/LiveResearchViews.tsx');
 assert.match(report,/全国补充机会/);
 assert.match(report,/preferredCities.some\(city=>safeText\(current.location\).includes\(city\)\)/);
 assert.match(explore,/count:verified.length/);
 assert.match(explore,/AI 参考 \{aiReferences\}/);
 assert.match(explore,/待核验 \{awaitingVerification\}/);
});
