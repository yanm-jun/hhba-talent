import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const home=fs.readFileSync('src/pages/HomePage.tsx','utf8');
const voices=fs.readFileSync('src/components/HomeVoices.tsx','utf8');
const css=fs.readFileSync('src/styles/home-voices.css','utf8');

test('testimonial strip stays between talent services and company discovery',()=>{
 const talent=home.indexOf('className="home-talent-service-link"');
 const testimonials=home.indexOf('<HomeVoices/>');
 const companies=home.indexOf('<HomeCompanyMarquee/>');
 assert(talent>=0&&testimonials>talent&&companies>testimonials);
 assert.match(css,/max-width:1100px/);
 assert.match(css,/@media\(max-width:720px\)/);
});
test('five authorized-draft testimonial cards keep separate, meaningful messages',()=>{
 assert.match(voices,/每一份认可，都是我们前进的动力/);
 assert.match(voices,/别因为暂时没有收到那封 Offer，就怀疑自己的价值/);
 for(let n=1;n<=5;n++)assert(voices.includes("id:'anonymous-"+n+"'"));
 assert.doesNotMatch(voices,/个人评价暂未公开/);
 assert.match(voices,/授权的展示文案/);
 assert.match(voices,/不能据此认定录用由 HHBA 促成/);
});
test('Steve remains a non-testimonial observation without an offer',()=>{
 assert.match(voices,/id:'observation-1',name:'Steve Stanton',avatar:0,kind:'observation'/);
 assert.match(voices,/职场观察 · 非 HHBA 评价/);
});
test('five separately saved privacy-cropped offer images are present and recognized',()=>{
 for(let i=1;i<=5;i++){
  const image=fs.readFileSync('public/home-voices/offer-'+i+'.webp');
  assert.equal(image.subarray(0,4).toString(),'RIFF');
  assert.equal(image.subarray(8,12).toString(),'WEBP');
  assert(image.length>500);
 }
 assert.match(voices,/role="dialog"/);
 assert.match(voices,/aria-modal="true"/);
 assert.match(voices,/e.key==='Escape'/);
 assert.match(voices,/setZoomed/);
});
