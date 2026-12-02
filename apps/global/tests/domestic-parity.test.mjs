import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,existsSync} from 'node:fs';
const read=p=>readFileSync(new URL(p,import.meta.url),'utf8');
const home=read('../public/index.html');
const match=read('../public/match.html');
const login=read('../public/signin.html');
const jobs=read('../public/jobs.html');
const resources=read('../public/resources.html');
const css=read('../public/mirror.css');
const domesticHome=read('../../web/src/pages/HomePage.tsx');
const domesticShell=read('../../web/src/components/Shell.tsx');
const nativeSources=[domesticHome,domesticShell,read('../../web/src/components/UnifiedJobMarket.tsx'),read('../../web/src/components/HomeWorkplacePromise.tsx'),read('../../web/src/components/HomeVoices.tsx'),read('../../web/src/components/HomeCompanyMarquee.tsx')];
test('international homepage mirrors actual domestic HHBA component names and content order',()=>{
 const classes=['hhba-experience-header','hhba-public-hero','hhba-home-entry-grid','home-match-promo','unified-market','hhba-home-workplace','home-talent-service-link','home-voices','home-company-marquee','hhba-site-footer'];
 for(const cls of classes){assert.ok(nativeSources.some(src=>src.includes(cls)),'domestic component missing: '+cls);assert.ok(home.includes(cls),'mirror missing: '+cls)}
 assert.ok(home.indexOf('hhba-public-hero')<home.indexOf('hhba-home-entry-grid'));
 assert.ok(home.indexOf('hhba-home-entry-grid')<home.indexOf('home-match-promo'));
 assert.ok(home.indexOf('home-match-promo')<home.indexOf('unified-market'));
 assert.ok(home.indexOf('unified-market')<home.indexOf('hhba-home-workplace'));
 assert.ok(home.indexOf('hhba-home-workplace')<home.indexOf('home-voices'));
 assert.ok(home.indexOf('home-voices')<home.indexOf('home-company-marquee'));
});
test('all published preview pages have English HTML and native HHBA shell',()=>{
 for(const [name,page] of Object.entries({home,match,login,jobs,resources})){
  assert.match(page,/<html lang="en">/);
  assert.doesNotMatch(page,/[\u3400-\u9fff]/,'Chinese copy is present in '+name);
  assert.match(page,/hhba-brand-lockup/,'brand missing from '+name);
  assert.match(page,/hhba-experience-header/,'domestic nav missing from '+name);
  assert.match(page,/hhba-site-footer/,'domestic footer missing from '+name);
  assert.match(page,/images\/hhba-logo.svg/);
 }
 assert.doesNotMatch(home,/HHBA Global/,'Do not create an international sub-brand');
});
test('native domestic HHBA CSS is copied byte-for-byte for design parity',()=>{
 const files=['base.css','demo-nav.css','experience-navigation.css','site-search.css','consumer-shell.css','hhba-brand.css','home-match-promo.css','home-workplace-promise.css','consumer-home.css','unified-jobs.css','home-voices.css','home-company-marquee.css','home-open-letter.css','v5-candidate-workspace.css','v5-legacy-20261124.css','consumer-v5.css','v5-p1-experience.css','resume-match.css','consumer-match.css','v5-v4-unified.css'];
 for(const name of files){
  assert.ok(existsSync(new URL('../public/domestic/'+name,import.meta.url)),name+' not copied');
  const source=name==='base.css'?'../../web/src/styles.css':'../../web/src/styles/'+name;
  assert.equal(read('../public/domestic/'+name),read(source),name+' differs from original domestic CSS');
 }
 for(const name of files.slice(0,13))assert.ok(css.includes('/domestic/'+name),'missing CSS import: '+name);
});
test('original HHBA mascot and Siri artwork are unchanged and reused',()=>{
 const files=[['../public/xiaohui/original.png','../../web/public/xiaohui/original.png'],['../public/images/hhba-siri-orb-reference.webp','../../web/public/images/hhba-siri-orb-reference.webp']];
 for(const [mirrored,source] of files)assert.deepEqual(readFileSync(new URL(mirrored,import.meta.url)),readFileSync(new URL(source,import.meta.url)));
 assert.match(match,/hhba-siri-orb/);
 assert.match(read('../public/match-preview.js'),/mountSiriOrb/);
 assert.match(read('../public/global.js'),/HHBASiteCompanion\.mount/);
});
test('visual preview is explicit, non-billable and cannot mix in domestic jobs',()=>{
 assert.match(match,/disabled[^>]*>[\s\S]*?Start AI Matching/);
 assert.match(match,/no AI matching task will be created/i);
 assert.doesNotMatch(home,/hhba\.work\/api|opcpay|creem|mock interview offers/i);
 const client=read('../public/global.js');
 assert.match(client,/fetch\('\/api\/jobs\?market='/);
 assert.doesNotMatch(client,/hhba\.work|\/api\/v1\/jobs/);
});
