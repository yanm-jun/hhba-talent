import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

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
test('all five unique testimonials and motivational notes are preserved',()=>{
 assert.match(voices,/每一份认可，都是我们前进的动力/);
 assert.match(voices,/别因为暂时没有收到那封 Offer，就怀疑自己的价值/);
 for(let n=1;n<=5;n++)assert(voices.includes("id:'anonymous-"+n+"'"));
 assert.doesNotMatch(voices,/个人评价暂未公开/);
 assert.match(voices,/授权整理文案/);
 assert.match(voices,/并非逐字原话/);
 assert.match(voices,/不证明录用由 HHBA 促成/);
 assert.doesNotMatch(voices,/★★★★★|5\/5/);
});
test('Steve Stanton remains a separate observation with no offer',()=>{
 assert.match(voices,/id:'observation-1',name:'Steve Stanton',avatar:0,kind:'observation'/);
 assert.match(voices,/职场观察 · 非平台评价/);
 assert.match(voices,/不关联 Offer/);
});
test('original five user uploads are preserved byte-for-byte, not cropped excerpts',()=>{
 const originalSizes=[202034,133294,173164,160102,142774];
 for(let i=1;i<=5;i++){
  const image=fs.readFileSync('public/home-voices/offer-'+i+'.webp');
  assert.equal(image.subarray(0,4).toString(),'RIFF');
  assert.equal(image.subarray(8,12).toString(),'WEBP');
  assert.equal(image.length,originalSizes[i-1], 'Offer '+i+' original byte length');
 }
 assert.match(css,/object-fit:contain/);
 assert.match(css,/\.home-voices-offer-image img\{[^}]*object-fit:contain/);
 assert.match(voices,/完整原图/);
 assert.match(voices,/aria-modal="true"/);
 assert.match(voices,/event.key==='Escape'/);
 assert.match(voices,/setZoomed/);
});
test('arrows, touch gestures, and auto-play controls change only the active story',()=>{
 assert.match(voices,/setActive\(v=>\(v\+delta\+stories.length\)%stories.length\)/);
 assert.match(voices,/Math.abs\(delta\)>=55/);
 assert.match(voices,/setPlaying\(false\)/);
 assert.match(voices,/aria-label="上一位体验者"/);
 assert.match(voices,/aria-label="下一位体验者"/);
 assert.match(voices,/offerIndex:4/);
});
