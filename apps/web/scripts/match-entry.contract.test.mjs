import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {test} from 'node:test';

const read=(file)=>readFileSync(new URL(file,import.meta.url),'utf8');
const app=read('../src/main.tsx');
const home=read('../src/pages/HomePage.tsx');
const auth=read('../src/pages/PhoneAuthPage.tsx');
const emailAuth=read('../src/pages/AuthPage.tsx');
const v5=read('../src/pages/V5TestPage.tsx');
const legacy=read('../src/pages/CandidateMatchPage.tsx');

test('both normal candidate match paths use the SAME durable V5 workspace before legacy account routing',()=>{
 const direct="if(route==='/candidate/v5-test'||route==='/candidate/match'||route==='/candidate/account/match')return <V5TestPage user={user}/>;";
 assert.equal(app.split(direct).length-1,1);
 assert.ok(app.indexOf(direct)<app.indexOf('const isCandidateWorkspaceRoute='));
 assert.match(app,/route==='\/candidate\/match-legacy'/);
 assert.match(v5,/\/api\/match-v5/);
 assert.match(v5,/\/start/);
 assert.match(v5,/archive/);
 assert.match(v5,/TargetedResumeOptimization/);
});

test('home CTA and both login variants keep the existing match destination',()=>{
 assert.match(home,/开始智能匹配/);
 assert.ok(home.includes("'/candidate/match'"));
 assert.ok(auth.includes("requested === '/candidate/match'"));
 assert.ok(auth.includes('navigate(safeNext)'));
 assert.ok(emailAuth.includes("next==='/candidate/match'"));
 assert.ok(emailAuth.includes('navigate(safeNext)'));
 assert.ok(app.includes("route==='/candidate/match'"));
});

test('existing private resume deep links and history survive migration',()=>{
 const vault=read('../src/components/PrivateResumeVault.tsx');
 const history=read('../src/components/CandidateMatchHistory.tsx');
 const center=read('../src/pages/PersonalCenterPage.tsx');
 assert.ok(vault.includes('/candidate/account/match?resume='));
 assert.ok(v5.includes("new URLSearchParams(window.location.search).get('resume')"));
 assert.ok(v5.includes('chooseSavedResume(fromVault)'));
 assert.ok(center.includes("path:'/candidate/account/match'"));
 assert.ok(history.includes('listPrivateV5Archives()'));
 assert.ok(v5.includes('listAllV5TemporaryHistory()'));
 assert.ok(v5.includes('listAllV5Archives()'));
});

test('previous V4 work is available ONLY through explicit legacy route',()=>{
 const host=read('../src/components/MatchWorkspaceHost.tsx');
 assert.ok(app.includes("route==='/candidate/match-legacy'"));
 assert.match(app,/workspace=\{<CandidateMatchPage user=\{user\} embedded=\{route!=='\/candidate\/match-legacy'\}/);
 assert.ok(host.includes("route==='/candidate/match-legacy'"));
 assert.ok(host.includes("route==='/candidate/account/match-legacy'"));
 assert.ok(!host.includes("route==='/candidate/match'||"));
 assert.match(legacy,/submitExtractedResumeText/);
 assert.match(host,/createPortal\(/);
});

test('V5 launch retains consent and automatically restores durable task after navigation',()=>{
 assert.ok(v5.includes('consent:true,recovery_consent:true'));
 assert.ok(v5.includes("('/active')"));
 assert.ok(v5.includes("('/task?id='+encodeURIComponent"));
 assert.ok(v5.includes('currentTaskIdRef.current'));
 assert.ok(v5.includes('getRealAuthToken()'));
});
