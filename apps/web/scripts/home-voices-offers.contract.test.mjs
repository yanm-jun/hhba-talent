import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {createHash} from 'node:crypto';

const home=fs.readFileSync('src/pages/HomePage.tsx','utf8');
const voices=fs.readFileSync('src/components/HomeVoices.tsx','utf8');
const css=fs.readFileSync('src/styles/home-voices.css','utf8');

test('editorial story lives between talent service and company discovery',()=>{
 const talent=home.indexOf('className="home-talent-service-link"');
 const showcase=home.indexOf('<HomeVoices/>');
 const companies=home.indexOf('<HomeCompanyMarquee/>');
 assert(talent>=0&&showcase>talent&&companies>showcase);
 assert.match(css,/max-width:1100px/);
 assert.match(css,/grid-template-columns:minmax\(0,\.9fr\) minmax\(0,1\.1fr\)/);
 assert.match(css,/@media\(max-width:780px\)/);
 assert.match(css,/grid-template-columns:1fr/);
});
test('five concise, individually worded testimonials and one collective encouragement remain',()=>{
 assert.match(voices,/每一份认可，都是我们前进的动力/);
 assert.match(voices,/别因为暂时没有收到那封 Offer，就怀疑自己的价值/);
 for(let n=1;n<=5;n++)assert(voices.includes("id:'anonymous-"+n+"'"));
 assert.doesNotMatch(voices,/个人评价暂未公开/);
 assert.doesNotMatch(voices,/经授权整理的使用感受/);
 assert.doesNotMatch(voices,/匿名评价为获授权的展示文案，并非逐字原话/);
 assert.match(voices,/不代表 HHBA 促成录用/);
 assert.doesNotMatch(voices,/★★★★★|5\/5/);
 assert.doesNotMatch(voices,/想对正在求职的你说|home-voices-personal-note|home-voices-topic/);
 assert.doesNotMatch(voices,/匿名体验者 0[1-5]/);
 assert.match(voices,/name:'匿名求职者'/);
 assert.match(voices,/我之前找工作基本就是海投/);
 assert.match(voices,/看着都叫 Agent 岗/);
 assert.match(voices,/以前给每家公司投的都是同一版简历/);
 assert.match(voices,/刚开始找工作，我眼里只有工资和岗位名/);
 assert.match(voices,/我之前总觉得自己的项目太普通/);
 assert.match(voices,/录用材料 ·/);
 assert.match(voices,/查看这份 Offer/);
 assert.match(css,/\.home-voices-offer-image img\{[^}]*box-shadow:/);
 assert.doesNotMatch(css,/home-voices-personal-note|home-voices-topic/);
});
test('exactly five offer stories are present and the entire sixth observation is absent',()=>{
 const avatarSource=fs.readFileSync('src/data/homeVoiceAvatars.ts','utf8');
 assert.equal((voices.match(/id:'anonymous-/g)||[]).length,5);
 assert.equal((voices.match(/offerIndex:[0-4]/g)||[]).length,5);
 assert.equal((avatarSource.match(/data:image\/webp;base64,/g)||[]).length,5);
 assert.doesNotMatch(voices,/Steve Stanton|observation-1|kind:'observation'|职场观察|home-voices-observation/);
 assert.doesNotMatch(css,/home-voices-observation/);
 assert.match(voices,/String\(stories.length\)\.padStart\(2,'0'\)/);
 assert.match(voices,/setActive\(v=>\(v\+delta\+stories.length\)%stories.length\)/);
});
test('original five user uploads are preserved byte-for-byte, not cropped excerpts',()=>{
 const originalSizes=[202034,133294,173164,160102,142774];
 for(let i=1;i<=5;i++){
  const image=fs.readFileSync('public/home-voices/offer-'+i+'.webp');
  assert.equal(image.subarray(0,4).toString(),'RIFF');
  assert.equal(image.subarray(8,12).toString(),'WEBP');
  assert.equal(image.length,originalSizes[i-1], 'Offer '+i+' original byte length');
 }
 const originalShas=[
  'e1747f93a4ad84801245c2eee25caf849c9dc37a',
  '54e4ba7367ef47d2e9a9e93618f62f82a3bd5e0b',
  'ec75c0ad10533ef0dd6fc200cb9886b1da48fbc0',
  '7a8da1a07ba08c326953e25a6cbd9a21304ee427',
  'cee5ea82cf37b3b7cc9c99c6cf329d6ed8aec8f0'
 ];
 for(let i=1;i<=5;i++){
  const original=fs.readFileSync('public/home-voices/offer-'+i+'.webp');
  const exactPath='public/home-voices/offer-'+i+'-original-'+originalShas[i-1].slice(0,8)+'.webp';
  const unchanged=fs.readFileSync(exactPath);
  assert.deepEqual(unchanged,original,'Offer '+i+' must have exactly the original user-uploaded bytes');
  const hash=createHash('sha1').update(Buffer.from('blob '+unchanged.length+'\0')).update(unchanged).digest('hex');
  assert.equal(hash,originalShas[i-1],'Offer '+i+' must match the uploaded original Git blob hash');
  assert(voices.includes('offer-'+i+'-original-'+originalShas[i-1].slice(0,8)+'.webp'));
 }
 assert.match(css,/object-fit:contain/);
 assert.match(css,/\.home-voices-offer-image img\{[^}]*object-fit:contain/);
 assert.match(voices,/完整原图/);
 assert.match(voices,/aria-modal="true"/);
 assert.match(voices,/event.key==='Escape'/);
 assert.match(voices,/setZoomed/);
});
test('manual side arrows and touch gestures change only the active story',()=>{
 assert.match(voices,/setActive\(v=>\(v\+delta\+stories.length\)%stories.length\)/);
 assert.match(voices,/Math.abs\(delta\)>=55/);
 assert.match(voices,/className="home-voices-stage"/);
 assert.match(voices,/home-voices-arrow--previous/);
 assert.match(voices,/home-voices-arrow--next/);
 assert.doesNotMatch(voices,/setPlaying|setInterval|自动播放|暂停自动切换|home-voices-note/);
 assert.doesNotMatch(css,/home-voices-autoplay|home-voices-note/);
 assert.match(css,/\.home-voices-arrow--previous\{left:-26px\}/);
 assert.match(css,/\.home-voices-arrow--next\{right:-26px\}/);
 assert.match(css,/\.home-voices-message>svg\{color:#FF3B30\}/);
 assert.match(voices,/aria-label="上一位体验者"/);
 assert.match(voices,/aria-label="下一位体验者"/);
 assert.match(voices,/offerIndex:4/);
 assert.doesNotMatch(voices,/offerIndex:5/);
});
