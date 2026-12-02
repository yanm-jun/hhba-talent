import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,existsSync} from 'node:fs';
const src=(p)=>readFileSync(new URL('../src/'+p,import.meta.url),'utf8');
const load=(p)=>JSON.parse(src(p));
const main=src('main.tsx'),shell=src('components/Shell.tsx');
const dropdown=src('components/CandidateAccountDropdown.tsx');
const homepage=src('pages/HomePage.tsx');
const join=src('pages/JoinUsPage.tsx'),vision=src('pages/VisionPage.tsx');
const css=src('styles/join-vision.css');
const companyList=load('data/domesticComplete200Target.json');
const original100=load('data/domesticComplete100Target.json');
const profiles=load('data/domesticCareerProfiles.json');
const newProfiles=load('data/domesticCompanyExpansion200Profiles.json');
const media1=load('data/domesticMediaBundle.json').companies;
const media2=load('data/domesticMedia200Bundle.json').companies;
const combined={...media1,...media2};
const existsAsset=(p)=>typeof p==='string' && !p.includes('..') && existsSync(new URL('../public/'+p.replace(/^\//,''),import.meta.url));
test('candidate navigation survives while retired employer administration stays unmounted',()=>{
 for(const x of ['CandidateAccountDropdown','加入我们'])assert.ok(shell.includes(x),'missing navigation '+x);
 for(const x of ['Company200PreviewPage','PersonalCenterPage','LegalAidLandingPage'])assert.ok(main.includes(x),'missing active feature '+x);
 for(const x of ['EmployerStartPage','EmployerOnboardingPreviewPage','EmployerAidApplicationPage','EmployerCommercialPage','AdminAidCommercialPage','EmployerEvidencePage','AdminEmployerEvidencePage','EmployerScoringPage','AdminEmployerScoringPage','EmployerAppealsPage','AdminAppealsReviewPage','EmployerImprovementsPage','AdminEmployerPublicationPage']){
  assert.ok(!main.includes('return <'+x),'retired route '+x);
  assert.ok(!main.includes('const '+x+'=lazy'),'retired bundle '+x);
 }
 assert.match(main,/Removed routes are indistinguishable/);
 assert.doesNotMatch(shell,/to="\/employer\/|to="\/recruiter\//);
 for(const x of ['求职与机会','劳动权益','UnifiedJobMarket compact'])assert.ok(homepage.includes(x),'missing homepage '+x);
});
test('exact 200 company identities, original 100 and complete profile references preserved',()=>{
 const names=companyList.companyNames;
 assert.equal(names.length,200);
 assert.equal(new Set(names).size,200);
 assert.deepEqual(names.slice(0,100),original100.companyNames);
 for(const name of names)assert.ok(profiles[name]||newProfiles[name],'missing company profile '+name);
});
test('every already approved domestic logo/photo still resolves to a real original asset; never substitute another company',()=>{
 let brands=0,companiesWithPhotos=0,photos=0;
 for(const name of companyList.companyNames){
   const m=combined[name];
   if(!m)continue;
   if(m.brand?.state==='ready'){
     brands++;
     assert.ok(existsAsset(m.brand.path),'missing logo for '+name+' '+m.brand.path);
   }
   let images=0;
   for(const p of m.photos||[]){
     if(p.state!=='ready')continue;
     assert.ok(existsAsset(p.path),'missing photo for '+name+' '+p.path);
     images++;photos++;
   }
   if(images)companiesWithPhotos++;
 }
 assert.ok(brands>=67,'unexpected loss of approved logos: '+brands);
 assert.ok(companiesWithPhotos>=137,'unexpected loss of company photos: '+companiesWithPhotos);
 assert.ok(photos>=214,'unexpected loss of local photos: '+photos);
});
test('all career and vision pages are linked, HHBA V5 roles visible on join page',()=>{
 assert.match(shell,/to="\/join"/);
 assert.ok(main.includes("route==='/join'"));
 assert.ok(main.includes("route==='/vision'"));
 assert.match(join,/to="\/vision">了解我们的理念/);
 assert.match(vision,/to="\/join"/);
 for(const text of ['为什么是 HHBA？','连接更广阔的机会','认真对待劳动者','让技术真正有用','与建设者分享成长'])
   assert.ok(join.includes(text),'four original cards not restored: '+text);
 assert.equal((vision.match(/number: '0[1-4]'/g)||[]).length,4);
 for(const text of ['FOR EVERY PERSON','FOR EVERY ORGANIZATION','FOR A BETTER MARKET','FOR THE FUTURE OF SOCIETY','THE WORLD WE ENVISION'])
   assert.ok(vision.includes(text),'missing vision '+text);
 for(const text of [
 '技术负责人 / 全栈架构工程师','AI Agent 与智能工作流工程师',
 '后端与云计算工程师','招聘数据与 AI 检索工程师',
 '新媒体与用户增长负责人','前端与交互体验工程师',
 '国际业务与本地化负责人','AI 简历解析与文档工程师',
 '支付与商业化工程师','浏览器网申自动化工程师（储备）',
 '劳动权益与合规顾问（储备）','其他专业 / 自荐加入'])
   assert.ok(join.includes(text),'missing recruitment role '+text);
 assert.match(css,/\.join-page\{/);
 assert.match(css,/\.join-vision-opening\{/);
 assert.match(css,/\.join-vision-navigation\{/);
});
test('founder manifesto retains original image assets and uses the current traced signature',()=>{
 for(const text of ['让劳动更有尊严，让商业更有温度','每一份简历背后，都是一个认真生活的人。','求职者可以不被录用，但不应该被欺骗；','让劳动获得尊严，让招聘回归诚信。'])
   assert.ok(join.includes(text),'founder letter missing '+text);
 for(const image of ['hhba-founder-signature.webp','hhba-join-team.webp']){
   const file=new URL('../public/images/'+image,import.meta.url);
   assert.ok(existsSync(file),image);
   const bytes=readFileSync(file);
   assert.equal(bytes.toString('ascii',0,4),'RIFF');
   assert.equal(bytes.toString('ascii',8,12),'WEBP');
   assert.ok(bytes.length>12000,image);
   if(image==='hhba-join-team.webp')assert.ok(join.includes(image),'join missing image '+image);
 }
 const signature='hhba-founder-signature-2026.svg';
 assert.ok(join.includes(signature),'current founder signature must be displayed');
 const traced=readFileSync(new URL('../public/images/'+signature,import.meta.url),'utf8');
 assert.match(traced,/<svg\b[^>]*viewBox="0 0 1301 691"/);
 assert.match(traced,/Vector traced from the original signature photograph/);
 assert.match(traced,/<path\s+d="M/);
 assert.doesNotMatch(traced,/<script\b|<foreignObject\b|<image\b/i);
 assert.ok(!vision.includes('每一份简历背后，都是一个认真生活的人。'));
});
test('early partner application never fakes success, handles API errors and discloses venture stage',()=>{
 const start=join.indexOf('const submitApplication = async () =>');
 const end=join.indexOf('const selectedRole',start);
 assert.ok(start>=0 && end>start,'Real application submit function missing');
 const submit=join.slice(start,end);
 assert.ok(submit.includes("fetch('/api/join-apply', { method: 'POST', body })"),'Submission must use the supported API, not a demo-only success');
 assert.ok(submit.includes('if (!res.ok || !data?.ok)'),'HTTP or JSON error must block success');
 assert.ok(submit.indexOf('if (!res.ok || !data?.ok)')<submit.indexOf('setSubmitted(true)'),'Success must only occur after server confirms');
 assert.ok(submit.includes('提交失败，请检查网络后重试。'),'Offline or missing API must display failure');
 assert.ok(submit.includes('form.acknowledged'),'Applicant must explicitly acknowledge stage disclosure');
 assert.ok(join.includes('仍在创业筹备阶段，公司尚未完成设立，目前也没有稳定的薪资预算'),'Business phase disclosure must be visible');
 assert.ok(join.includes('工作范围、知识产权与退出安排，将在合作前充分协商并依法书面落实'),'No implied guaranteed employment terms');
 assert.ok(join.includes('协议生效前并不代表已经取得股份'));
 assert.ok(join.includes('若实际形成劳动关系，我们仍会依法支付工资并履行法定保障'));
 assert.match(css,/prefers-reduced-motion/);
});
