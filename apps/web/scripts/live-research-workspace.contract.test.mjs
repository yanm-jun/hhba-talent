import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

const read=path=>readFileSync(new URL(path,import.meta.url),'utf8');
const main=read('../src/components/ReportFirstMatchExperience.tsx');
const orb=read('../src/components/ResearchGlassOrb.tsx');
const views=read('../src/components/LiveResearchViews.tsx');
const css=read('../src/styles/research-workspace-v2.css');

test('top orb stays outside panels and three tabs are in requested order',()=>{
 assert.ok(main.includes("useState<View>('profile')"));
 assert.doesNotMatch(main,/firstDelivered|setView\('reports'\);\s*\}\s*,\[ready\.length\]/);
 assert.match(main,/<ResearchGlassOrb pending=\{pending\}/);
 assert.ok(main.indexOf('<ResearchGlassOrb')<main.indexOf('<div className="hhba-rf-tabs"'));
 assert.ok(main.indexOf("id:'profile',label:'职业画像'")<main.indexOf("id:'explore',label:'机会探索'"));
 assert.ok(main.indexOf("id:'explore',label:'机会探索'")<main.indexOf("id:'reports',label:'研究报告'"));
 assert.equal((main.match(/<ResearchGlassOrb /g)||[]).length,1);
 assert.match(main,/onOpenReport=\{url=>\{setSelectedUrl\(url\);setView\('reports'\)\}\}/);
});

test('approved reference orb ships vivid breathing without surrounding rainbow lamps',()=>{
 const component=read('../src/components/HHBASiriReferenceOrb.tsx');
 const shell=read('../src/components/ResearchGlassOrb.tsx');
 const orbCss=read('../src/components/hhba-siri-orb.css');
 const renderer=read('../src/components/siri-orb-engine.js');
 for(const item of ['data-energy="vivid"','data-glow="off"','completedReports','taskId','is-report-delivered','mountSiriOrb'])assert.ok(component.includes(item),item);
 assert.match(shell,/HHBASiriReferenceOrb/);
 assert.match(shell,/completedReports/);
 assert.match(orbCss,/hhba-siri-breathe/);
 assert.match(orbCss,/hhba-siri-report/);
 assert.match(orbCss,/prefers-reduced-motion:reduce/);
 assert.match(orbCss,/data-glow="off"/);
 assert.match(renderer,/visibilitychange/);
 assert.match(renderer,/IntersectionObserver/);
 assert.match(css,/hhba-match-modal\.hhba-report-first-dialog/);
 assert.match(css,/hhba-siri-dialog-edge/);
 assert.match(main,/taskId=\{researchTaskId/);
 assert.match(main,/hhbaLogoUrl/);
});

test('profile has evidence-backed editable-free drill-down, not guessed career history',()=>{
 assert.match(views,/profile\.skills/);
 assert.match(views,/skill\.evidence/);
 assert.match(views,/profile\.facts/);
 assert.match(views,/profile\.target_roles/);
 assert.match(views,/职业方向.*不代表|研究方向.*不代表/);
 assert.match(views,/暂未收到可以展示的工作经历证据/);
});

test('explore uses live backend data and click-to-open stages, company, JD and rounds',()=>{
 for(const x of ['report?.search_source_count','report?.rounds','jobs:MatchedJob[]','jobs.filter(verifiedJd)','setSelectedCompany','aria-expanded','onOpenReport','reference_jd_basis','jd_research?.facts','jd_research?.unknowns'])assert.ok(views.includes(x),x);
 for(const x of ['职业方向提取','招聘来源与企业研究','岗位 JD 核验','匹配报告交付','实际检索轮次'])assert.ok(views.includes(x),x);
 assert.match(views,/累计量不代表已经核验的企业数量/);
 assert.match(views,/不能将来源摘要当作正式岗位要求/);
 assert.doesNotMatch(views,/示例企业|虚构任务|模拟进度/);
});

test('original report flow and job optimizer remain available',()=>{
 for(const x of ['hhba-rf-report','data-hhba-swipe-report','hhba-rf-navigation','onOptimize(current)','discoveryApplyDestination(current)','reference_jd_kind','hhba-rf-research-receipt'])assert.ok(main.includes(x),x);
 assert.ok(main.includes("view==='reports'"));
});

test('Siri orb displays real report progress and preserves accessibility',()=>{
 assert.match(orb,/targetReports=20/);
 assert.match(orb,/role="progressbar"/);
 assert.match(orb,/aria-valuenow=\{Math\.min\(done,goal\)\}/);
 assert.match(orb,/aria-valuemax=\{goal\}/);
 assert.match(orb,/Math\.min\(100,100\*done\/goal\)/);
 assert.match(main,/completedReports=\{ready\.length\} targetReports=\{target\}/);
 assert.match(css,/hhba-rf-progress-track/);
 assert.match(css,/prefers-reduced-motion:reduce/);
});
test('reports are ordered by descending grounded score and open card is anchored by URL',()=>{
 assert.match(main,/const order=\[\.\.\.ready\]\.sort/);
 assert.match(main,/second-first/);
 assert.match(main,/arrivalIndex\.get/);
 assert.match(main,/if\(!selectedUrl&&order\[0\]\?\.official_url\)setSelectedUrl/);
 assert.match(main,/setSelectedUrl\(order\[0\]\.official_url\)/);
 assert.match(main,/匹配分从高到低/);
 assert.match(main,/ready=\{order\}/);
 assert.match(views,/已建档岗位/);
 assert.match(views,/已发现企业/);
 assert.match(views,/已接收检索来源/);
 assert.match(views,/检索网页数不是企业数/);
});

test('twenty different employers have a separate evidence-driven exploration goal, not a fake report completion percentage',()=>{
 const types=read('../src/services/resumeMatch.ts');
 assert.match(types,/employer_target\?:number/);
 assert.match(types,/employer_count\?:number/);
 assert.match(views,/report\?\.research_goal==='EMPLOYER_COVERAGE_V1'/);
 assert.match(views,/report\?\.employer_count/);
 assert.match(views,/aria-label="不同企业的具体岗位研究覆盖"/);
 assert.match(views,/role="progressbar"/);
 assert.match(views,/employerCount\} \/ \{employerGoal\} 家/);
 assert.match(views,/不代表所有招聘与官方 JD 均已核验/);
 assert.match(css,/hhba-rf-employer-progress-track/);
 assert.match(main,/completedReports=\{ready\.length\}/,
  'Siri orb continues to show actually completed reports, never the employer count');
});

test('21 of 20 is earned extra value, not a fake 105-percent progress or premature success',()=>{
 const reportStyle=read('../src/styles/report-first-experience.css');
 assert.match(orb,/const bonus=goal===20&&done===21/);
 assert.match(orb,/已完成 \{done\} \/ \{goal\} 份报告/);
 assert.match(orb,/额外获得 1 份/);
 assert.match(orb,/Math\.min\(done,goal\)/);
 assert.match(main,/const bonusDelivered=target===20&&ready\.length===21/);
 assert.match(main,/const bonusComplete=bonusDelivered&&!pending&&!failed/);
 assert.match(main,/超额加赠 · 1份/);
 assert.match(main,/原定交付20份，实际完成21份/);
 assert.match(main,/bonusComplete\?'你的职业研究，超额完成/);
 assert.match(main,/正在持续交付职业研究报告/);
 assert.match(reportStyle,/hhba-rf-bonus-complete/);
 assert.match(reportStyle,/prefers-reduced-motion:reduce/);
});

test('each complete report has an accessible job-scoped optimization CTA even when JD is only a labelled reference',async()=>{
 const dialog=read('../src/components/CandidateMatchNativeDialog.tsx');
 const editor=read('../src/components/TargetedResumeOptimization.tsx');
 const archive=read('../src/services/jobJdArchive.ts');
 const visual=read('../src/styles/report-first-experience.css');
 assert.match(main,/className="hhba-rf-optimize-cta"/);
 assert.match(main,/data-hhba-report-optimize="true"/);
 assert.match(main,/onOptimize&&<div/);
 assert.match(main,/onClick=\{\(\)=>onOptimize\(current\)\}/);
 assert.match(main,/> 优化简历 <ArrowRight/);
 assert.match(main,/参考要求尚未经企业核验/);
 assert.doesNotMatch(main,/onOptimize&&isVerifiedMatchReport\(current\)/);
 assert.match(visual,/hhba-rf-optimize-button/);
 assert.match(visual,/@media\(max-width:640px\)/);
 assert.match(dialog,/const selected=readableMatchReport\(job\)/);
 assert.match(dialog,/setOptimizationJob\(selected\)/);
 assert.match(dialog,/optimizationJob\?\.official_url===optimizedJobUrl\?optimizationJob:null/);
 assert.match(dialog,/initialSelectedUrl=\{selectedJobUrl\|\|undefined\}/);
 assert.match(dialog,/当前岗位使用 AI 参考 JD，并非企业发布的官方任职要求/);
 assert.match(dialog,/reference_jd:job\.reference_jd,reference_jd_basis:job\.reference_jd_basis/);
 assert.match(dialog,/onDraftDirtyChange=\{setOptimizationDirty\}/);
 assert.match(editor,/if\(job\.reference_jd_kind==='AI_GENERATED_REFERENCE'&&job\.reference_jd\?\.trim\(\)/);
 assert.match(editor,/stablePostingScope\(job\.official_url\)/);
 assert.match(archive,/capturePriorMatchAnalysis/);
 const {readableMatchReport}=await import('../src/services/verifiedMatchPresentation.mjs');
 const testJob=(url)=>({
  official_url:url,company:'测试企业',title:'区域督导',location:'上海',
  source_type:'站外官方招聘',reference_jd_kind:'AI_GENERATED_REFERENCE',
  reference_jd:'工作内容：区域巡店',reference_jd_basis:'独立公开岗位线索，非官网原文',
  evidence_score_status:'AI_REFERENCE_JD_SCORED',report_status:'COMPLETE',
  curated_suitable:true,match_score:87,
  research_detail:{score_explanation:'独立岗位匹配分析',comparisons:[{requirement:'区域巡店',resume_evidence:'真实经历',status:'supported',analysis:'相关'}]}
 });
 const first=testJob('https://careers.example.cn/jobs/one');
 const second=testJob('https://careers.example.cn/jobs/two');
 assert.equal(readableMatchReport(first)?.official_url,first.official_url);
 assert.equal(readableMatchReport(second)?.official_url,second.official_url);
 assert.equal(readableMatchReport({...first,report_status:'RETRY_PENDING'}),null,'only completed reports may unlock optimization');
});
