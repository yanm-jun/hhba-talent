import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {test} from 'node:test';
const read=path=>readFileSync(new URL('../'+path,import.meta.url),'utf8');
const react=read('src/components/XiaoHuiAuthGuide.tsx');
const wrapper=read('src/components/XiaoHuiGlobal.tsx');
const companion=read('public/xiaohui/companion.js');
const css=read('src/styles/xiaohui-auth-guide.css');
const login=read('src/pages/PhoneAuthPage.tsx');
const app=read('src/main.tsx');

test('four concrete stages retain the original HHBA user copy and avoid a fabricated result guarantee',()=>{
 for(const phrase of [
  '全网深度探索','1000–2000 条岗位线索为研究目标','优先追踪企业官方招聘信息',
  '精准筛选 500 个候选岗位','学历、技能、工作经历与求职意向',
  '形成 20 份深度研究报告','个人优势、能力差距与匹配理由',
  '根据岗位详情优化简历','针对不同公司的具体岗位要求'
 ])assert.ok(react.includes(phrase),phrase);
 assert.equal((react.match(/title:'0[1-4] ·/g)||[]).length,4);
 assert.match(react,/欢迎来到汇方职场/);
 assert.doesNotMatch(react,/保证录用|必得 Offer|100% 录用/);
});
test('current original pet remains on every page, with a route-limited speech guide',()=>{
 assert.match(wrapper,/XiaoHuiAuthGuide pet=\{pet\} route=\{route\}/);
 assert.match(wrapper,/const base=import\.meta\.env\.BASE_URL\+'xiaohui\/';/);
 assert.match(wrapper,/image:base\+'original\.png'/);
 assert.match(app,/<XiaoHuiGlobal\/>/);
 assert.match(react,/authRoute/);
 assert.match(react,/candidate\\\/\(\?:login\|register\|email-login\|email-register\)/);
 assert.match(login,/hhba-phone-card/);
});
test('guide is dismissible, replayable and manually navigable without interfering with fields',()=>{
 for(const phrase of [
  'pet.onActivate(open)','setStep(0)','onClick={close}','关闭小汇介绍',
  'onClick={next}','下一条','我知道了','setPaused(true)','setPaused(false)',
  'sessionStorage.setItem(SEEN','sessionStorage.getItem(SEEN)',
  "target.closest('.hhba-phone-form,.auth-layout .form-card')"
 ])assert.ok(react.includes(phrase),phrase);
 assert.match(react,/prefers-reduced-motion: reduce/);
 assert.match(react,/max-width:700px/);
 assert.match(react,/了解更多/);
 assert.match(css,/prefers-reduced-motion:reduce/);
 assert.match(css,/pointer-events:auto/);
});
test('mascot gestures are reused, original drag and hide stay functional',()=>{
 for(const phrase of [
  'subscribe(fn)','onActivate(fn)','setGuideActive(active)','playGuide(action)',
  "e.target?.closest?.('.hhba-xiaohui-guide')","if(guideActive)"
 ])assert.ok(companion.includes(phrase),phrase);
 assert.match(companion,/function endDrag\(/);
 assert.match(companion,/function disable\(/);
 assert.match(companion,/function edgeRelease\(/);
 assert.match(css,/hhba-pet\[data-speaking=true\]/);
 assert.match(css,/hhba-xiaohui-talking/);
});
