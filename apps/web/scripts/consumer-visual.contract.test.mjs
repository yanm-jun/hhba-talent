import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {resolve,dirname} from 'node:path';

const root=resolve(dirname(fileURLToPath(import.meta.url)),'..');
const text=(path)=>readFileSync(resolve(root,path),'utf8');
const screens=[
 ['src/components/Shell.tsx','consumer-shell.css'],
 ['src/pages/HomePage.tsx','consumer-home.css'],
 ['src/pages/CandidateMatchPage.tsx','consumer-match.css'],
 ['src/components/CandidateMatchNativeDialog.tsx','consumer-match.css'],
 ['src/components/ReportFirstMatchExperience.tsx','consumer-match.css'],
 ['src/pages/V5TestPage.tsx','consumer-v5.css'],
 ['src/pages/PersonalCenterPage.tsx','consumer-account.css'],
 ['src/components/TargetedResumeOptimization.tsx','consumer-word.css']
];
for(const [component,style] of screens){
 test(`${component} loads ${style}`,()=>{
  const source=text(component);
  assert.ok(source.includes(`import '../styles/${style}';`));
 });
}
for(const style of new Set(screens.map(([,name])=>name))){
 test(`${style} is a balanced scoped visual layer`,()=>{
  const css=text('src/styles/'+style);
  assert.ok(css.length>500);
  assert.equal((css.match(/\{/g)||[]).length,(css.match(/\}/g)||[]).length);
  assert.match(css,/prefers-reduced-motion/);
  assert.doesNotMatch(css,/display\s*:\s*none\s*!important/i);
 });
}
test('original classic research and real-time report contracts remain wired',()=>{
 const v5=text('src/pages/V5TestPage.tsx');
 assert.ok(v5.indexOf('v5-legacy-20261124.css')<v5.indexOf('consumer-v5.css'));
 for(const item of ['v5-classic-research-steps','v5-classic-research-now','v5-classic-research-rail','v5-report-summary','onCardTouchEnd','onKeyDown={keyboardNavigate}','aria-live="polite"']){
  assert.ok(v5.includes(item),item);
 }
 const native=text('src/components/ReportFirstMatchExperience.tsx');
 assert.ok(native.indexOf('report-first-experience.css')<native.indexOf('consumer-match.css'));
 assert.ok(native.includes('hhba-rf-navigation'));
 assert.ok(native.includes('hhba-rf-report'));
});
test('brand and Word paper are not replaced with an image recreation',()=>{
 const home=text('src/pages/HomePage.tsx');
 assert.ok(home.includes('<BrandMark'));
 const word=text('src/styles/consumer-word.css');
 assert.ok(!word.includes('.hhba-original-resume-paper{'));
 assert.ok(!word.includes('.hhba-browser-word-frame{'));
});

test('home headline and compact hero keep both original entry journeys',()=>{
 const home=text('src/pages/HomePage.tsx');
 const css=text('src/styles/consumer-home.css');
 assert.match(home,/<h1>你的未来，不止于此<\/h1>/);
 assert.doesNotMatch(home,/一份工作，值得认真选择。/);
 assert.doesNotMatch(home,/<h1>你的未来，不止于此。<\/h1>/);
 assert.match(css,/width:min\(100%,850px\);max-width:850px/);
 assert.match(css,/letter-spacing:\.03em/);
 assert.match(css,/font-weight:670/);
 for(const journey of ['title="求职与机会"','title="劳动权益"','<HomeOpenLetter','<UnifiedJobMarket']){
  assert.ok(home.includes(journey),journey);
 }
 assert.match(css,/margin:clamp\(25px,4\.2vw,58px\) auto 18px/);
 assert.match(css,/min-height:194px/);
 assert.match(css,/@media\(max-width:650px\)/);
 assert.match(css,/min-height:172px/);
 assert.match(css,/hhba-home-question\{margin-top:13px!important\}/);
});
