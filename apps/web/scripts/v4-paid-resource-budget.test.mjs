import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {
 phaseResourceBudget,v4PaidResourcesEnabled,v4ManagedResourceBudget,
 v4IndependentJobBudget,PHASE_YIELD
} from '../functions/_lib/v4-phase-budget.js';

test('Paid hosting mode is explicit opt-in, never inferred from AI settings or API keys',()=>{
 assert.equal(v4PaidResourcesEnabled({}),false);
 assert.equal(v4PaidResourcesEnabled({HHBA_V4_PAID_RESOURCES:'0'}),false);
 assert.equal(v4PaidResourcesEnabled({HHBA_V4_PAID_RESOURCES:'true'}),false);
 assert.equal(v4PaidResourcesEnabled({HHBA_V4_PAID_RESOURCES:'1'}),true);
});
test('Free compatibility mode keeps original per-invocation safety margins',()=>{
 const main=v4ManagedResourceBudget({background:true});
 assert.equal(main.snapshot().soft,36);assert.equal(main.snapshot().hard,44);
 assert.equal(main.snapshot().external_subrequests.ceiling,46);
 assert.equal(main.snapshot().service_subrequests.ceiling,900);
 assert.equal(main.snapshot().progress_reserve,4);
 const recovered=v4ManagedResourceBudget({background:true,recovering:true});
 assert.equal(recovered.snapshot().soft,29);
 assert.equal(recovered.snapshot().hard,38);
 const independent=v4IndependentJobBudget();
 assert.equal(independent.snapshot().soft,36);
 assert.equal(independent.snapshot().hard,44);
});
test('Paid main research gets longer CPU-safe phases with reserved report checkpoint capacity',()=>{
 const main=v4ManagedResourceBudget({background:true,paid:true});
 assert.equal(main.snapshot().soft,64);
 assert.equal(main.snapshot().hard,80);
 assert.equal(main.snapshot().external_subrequests.ceiling,9800);
 assert.equal(main.snapshot().service_subrequests.ceiling,950);
 assert.equal(main.snapshot().progress_reserve,4);
 for(let i=0;i<46;i++)main.take('fetch');
 assert.equal(main.snapshot().external_subrequests.used,46,
  'Free-era 46 fetch cap must no longer end an otherwise safe Paid invocation');
 assert.equal(main.canStart(),true);
 for(let i=0;i<10;i++)main.take('fetch');
 assert.equal(main.canStart(),false,
  'phase-specific CPU admission still yields and preserves checkpoint capacity');
 assert.ok(main.snapshot().remaining_by_class.network>=0);
});
test('Paid recovered research still yields earlier than healthy research; independent scoring is larger without model concurrency change',()=>{
 const healthy=v4ManagedResourceBudget({paid:true});
 const recovering=v4ManagedResourceBudget({paid:true,recovering:true});
 const scored=v4IndependentJobBudget({paid:true});
 assert.equal(healthy.snapshot().soft,64);
 assert.equal(recovering.snapshot().soft,48);
 assert.equal(scored.snapshot().soft,68);
 assert.ok(scored.remainingResearch()>recovering.remainingResearch());
 assert.equal(scored.snapshot().progress_reserve,4);
 for(let i=0;i<72;i++)scored.take('fetch');
 assert.throws(()=>{for(let i=0;i<12;i++)scored.take('fetch')},
  error=>error.code===PHASE_YIELD);
});
test('Paid budget is enabled only in authenticated managed main task and existing independent queue worker',()=>{
 const route=readFileSync(new URL('../functions/api/match-v4/[[path]].js',import.meta.url),'utf8');
 const worker=readFileSync(new URL('../functions/_lib/v4-job-executor.js',import.meta.url),'utf8');
 assert.match(route,/input\.managed\?v4ManagedResourceBudget\(\{background:input\.background,recovering:input\.resourceRecovery,paid:v4PaidResourcesEnabled\(env\)\}\)/);
 assert.match(worker,/v4IndependentJobBudget\(\{paid:v4PaidResourcesEnabled\(env\)\}\)/);
 assert.match(worker,/claimV4JobWork\(/,'Paid CPU budget does not bypass D1 fenced lease');
 assert.doesNotMatch(route,/HHBA_V4_PAID_RESOURCES\s*=\s*'1'/,
  'the Paid mode must be explicitly deployed, not silently enabled for Free accounts');
});
