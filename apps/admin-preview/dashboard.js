// HHBA ORIGINAL admin-preview console — existing GitHub Pages dashboard, Cloudflare data adapter.
// All remote content is restricted to the server's validated aggregate metrics.
const byId=id=>document.getElementById(id);
const fmt=new Intl.NumberFormat('zh-CN');
const formatTime=value=>{
 try{return new Date(value).toLocaleString('zh-CN',{
   timeZone:'Asia/Shanghai',year:'numeric',month:'2-digit',day:'2-digit',
   hour:'2-digit',minute:'2-digit',hour12:false
 })+'（北京时间）'}catch{return '—'}
};
const cloudflareMode=location.hostname==='hhba-talent.pages.dev'||location.hostname.endsWith('.hhba-talent.pages.dev')||location.hostname==='hhba.work';
let snapshot=null,growth=null,growthError=null,selectedPeriod='30d',customRange=null,activeView='overview',growthRequestId=0;
function normalizeCloudflarePublic(raw){
 if(raw?.kind!=='HHBA_CLOUDFLARE_PUBLIC_METRICS_V1'||!raw.counts)throw Error('INVALID_CLOUDFLARE_JOB_DATA');
 return {kind:'HHBA_PUBLIC_RECRUITMENT_OVERVIEW_V2',quality:raw.quality,asOf:raw.sourceTime,
  auditCheckedAt:raw.auditCheckedAt,counts:raw.counts,
  definitions:{
   indexedJobs:'公开 ATS 索引总记录数，不等于有效在招',
   displayableJobs:raw.definitions?.displayableJobs||'已剔除撤下和失效后的展示记录',
   auditedJobRequirements:raw.definitions?.auditedJobRequirements||'官网完整岗位要求经核验',
   distinctIndexedCompanies:'去重后的索引企业数，非签约企业',
   checkedAtsSources:'官方来源审计数，非签约企业',
   failedAtsSources:'本次审计不成功的官方招聘来源数量'
  }};
}
function integer(x){return Number.isSafeInteger(x)&&x>=0?x:null}
function setMetric(id,n){const e=byId(id);if(e)e.textContent=integer(n)===null?'—':fmt.format(n)}
function renderTraffic(target,items){
 const root=byId(target);if(!root)return;
 if(!Array.isArray(items)){root.textContent='私有统计未授权或尚未采集';return}
 root.replaceChildren();
 const chart=document.createElement('div');chart.className='hhba-real-bars';const max=Math.max(1,...items.map(x=>x.pv||0));
 for(const item of items){
  const bar=document.createElement('span');
  bar.style.height=(item.pv?Math.max(5,Math.round(item.pv/max*100)):2)+'%';
  bar.title=item.day+'：'+item.pv+' 次';
  bar.setAttribute('aria-label',bar.title);chart.append(bar);
 }
 root.append(chart);
}
function percent(value){return typeof value==='number'&&Number.isFinite(value)?value.toFixed(1)+'%':'—'}
function accountValue(n){return integer(n)===null?'—':fmt.format(n)}
function showRealDataStatus(){
 const liveHost=location.hostname==='hhba.work'||location.hostname==='hhba-talent.pages.dev';
 const source=liveHost?'正式网站数据':'独立预览数据库';
 byId('workspace-mode').textContent=liveHost?'正式管理后台':'开发预览';
 byId('sidebar-environment').textContent=source;
 const state=growth?.account?.quality==='collected'?'管理员已验证 · 真实账号已接通':growth?'管理员已验证 · 部分指标待接入':growthError==='AUTH_REQUIRED'?'管理员尚未授权':growthError==='SERVICE_ERROR'?'私有统计服务不可用':'等待私有数据连接';
 byId('sidebar-account-state').textContent=state;
 byId('sidebar-data-state').textContent=state+'；仅展示汇总数据，不读取个人浏览记录';
 byId('top-access-state').textContent=state;
}
// Source-backed daily rows. A day before installation is unknown, not zero.
function buildDailyOperationsRows(report){
 const series=report?.traffic?.quality==='collected'&&Array.isArray(report.traffic.series)?report.traffic.series:null;
 const account=report?.account?.quality==='collected'?report.account:null;
 const signup=Array.isArray(account?.signupSeries)?account.signupSeries:null;
 if(!series||!report?.period)return null;
 const validDay=v=>typeof v==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(v);
 const installed=report.collectorStartedAt;
 const earliest=typeof installed==='string'&&Number.isFinite(Date.parse(installed))?installed.slice(0,10):null;
 const signupMap=signup?new Map(signup.filter(x=>validDay(x.day)).map(x=>[x.day,integer(x.count)])):null;
 return series.filter(x=>validDay(x.day)).map(x=>{
  const collected=earliest!==null&&x.day>=earliest;
  const count=k=>collected?integer(x[k]):null;
  return {day:x.day,signup:signupMap?.has(x.day)?signupMap.get(x.day):null,
   pv:count('pv'),jobViews:count('jobViews'),searches:count('searches'),
   outboundClicks:count('outboundClicks'),collected};
 });
}
function renderDailyOperations(report){
 const root=byId('users-daily-rows'),status=byId('users-daily-status');
 if(!root||!status)return;
 const rows=buildDailyOperationsRows(report);
 root.replaceChildren();
 if(!rows){
  const tr=document.createElement('tr'),td=document.createElement('td');td.colSpan=6;
  td.textContent='私有汇总数据不可用或未授权，不能显示真实明细';
  tr.append(td);root.append(tr);status.textContent='数据不可用';return;
 }
 const display=n=>integer(n)===null?'—':fmt.format(n);
 for(const item of [...rows].reverse()){
  const tr=document.createElement('tr');
  for(const value of [item.day,display(item.signup),item.collected?display(item.pv):'未采集',
   item.collected?display(item.jobViews):'未采集',item.collected?display(item.searches):'未采集',
   item.collected?display(item.outboundClicks):'未采集']){
   const td=document.createElement('td');td.textContent=value;tr.append(td);
  }
  root.append(tr);
 }
 status.textContent=rows.length+' 天 · '+(report.collectorStartedAt?'运营事件起始于 '+report.collectorStartedAt.slice(0,10):'运营事件采集时间尚未核实');
}
function updateGrowth(){
 renderAiUsage();renderV4Operations();renderV4JobOperations();renderV4QueueHealth();renderV5TaskHealth();renderV5CapacityHealth();renderV5ProviderOps();renderV4SavedReports();renderV4MinuteOps();renderV4SearchSpeed();
 renderV5PublicAssets();
 showRealDataStatus();
 const t=growth?.traffic,b=growth?.devices,a=growth?.account,q=growth?.activity;
 setMetric('ov-pv',t?.quality==='collected'?t.pv:null);
 setMetric('growth-pv',t?.quality==='collected'?t.pv:null);
 setMetric('ov-saves',b?.quality==='collected'?b.savedJobs:null);
 setMetric('growth-uv',t?.quality==='collected'?t.dailyUvSum:null);
 setMetric('growth-saves',b?.quality==='collected'?b.savedJobs:null);
 setMetric('growth-devices',b?.quality==='collected'?b.devicesWithSavedJobs:null);
 setMetric('growth-views',t?.quality==='collected'?t.jobViews:null);
 setMetric('growth-search',t?.quality==='collected'?t.searches:null);
 setMetric('growth-click',t?.quality==='collected'?t.outboundClicks:null);
 const changes=byId('growth-changes');
 if(changes)changes.textContent=b?.quality==='collected'&&integer(b.added)!==null&&integer(b.removed)!==null?fmt.format(b.added)+' / '+fmt.format(b.removed):'—';
 setMetric('registered-users',a?.quality==='collected'?a.registeredUsers:null);
 byId('active-users').textContent=a?.quality==='collected'&&integer(a.dau)!==null&&integer(a.mau)!==null?fmt.format(a.dau)+' / '+fmt.format(a.mau):'— / —';
 byId('users-interval').textContent=growth?.period?growth.period.start+' 至 '+growth.period.end+' · UTC':'私有数据需要 Cloudflare Access 管理员授权';
 byId('users-data-quality').textContent=a?.quality==='collected'?'注册用户来自 PNVS 身份库；匿名访客和历史设备收藏单独统计，不混同账号人数。':growth?'Cloudflare D1 已接入匿名访问；真实注册库未连接。':growthError==='AUTH_REQUIRED'?'管理员验证未通过；请在受保护的 HHBA 管理域名完成 Cloudflare Access 登录。':growthError==='SERVICE_ERROR'?'统计服务暂不可用，请检查受保护 API、D1 绑定和管理员权限。':'私有数据等待连接；未接入不等于零。';
  setMetric('users-new-registrations',a?.quality==='collected'?a.newRegistered:null);
  byId('users-dau-wau').textContent=q?.quality==='collected'?accountValue(q.dau)+' / '+accountValue(q.wau):'— / —';
  setMetric('users-mau',q?.quality==='collected'?q.mau:null);
  const r=q?.quality==='collected'?q.firstSeenRetention:null;
  byId('users-d1').textContent=percent(r?.d1?.rate)+(r?.d1?.eligible?'（'+r.d1.returned+'/'+r.d1.eligible+'）':'');
  byId('users-d7').textContent=percent(r?.d7?.rate);
  for(const name of ['jobs','companies','policies','tools','job_save']){
   setMetric('users-area-'+name.replace('_','-'),q?.quality==='collected'?(q.areaUsers?.[name]||0):null);
  }
  setMetric('users-account-saves',a?.quality==='collected'?a.savedJobs:null);
 setMetric('users-total-accounts',a?.quality==='collected'?a.registeredUsers:null);
 setMetric('users-total-saves',a?.quality==='collected'?a.savedJobs:null);
 setMetric('users-accounts-with-saves',a?.quality==='collected'?a.accountsWithSavedJobs:null);
 const sourceStatus=byId('accounts-source-status');if(sourceStatus){sourceStatus.textContent=a?.quality==='collected'?'已核验':'未接通';sourceStatus.className='table-status '+(a?.quality==='collected'?'good':'waiting')}
 renderDailyOperations(growth);
  byId('users-account-start').textContent=q?.collectedFrom?formatTime(q.collectedFrom):'账号活动统计已停用或尚未配置';
  byId('users-account-quality').textContent=q?.quality==='collected'
   ?'账号 DAU/WAU/MAU 与首次活跃回访仅覆盖已同意统计的登录账号，不等于所有注册用户；留存以首次记录活跃日为起点。'
   :q?.quality==='not_collected'?'账号级活动采集已停用；不计算 DAU/WAU/MAU 或回访率，匿名访问量不能代替账号活跃。':'账号级活跃尚无可信记录，不显示模拟数据。';
  if(a?.quality==='collected'&&Array.isArray(a.signupSeries))renderTraffic('users-account-chart',a.signupSeries.map(x=>({day:x.day,pv:integer(x.count)||0})));
  else byId('users-account-chart').textContent='注册时间序列尚未连接，不显示虚假趋势';
  setMetric('investor-users',a?.quality==='collected'?a.registeredUsers:null);
 const actualDays=buildDailyOperationsRows(growth);
 const actualSeries=Array.isArray(actualDays)?actualDays.filter(x=>x.collected).map(x=>({day:x.day,pv:x.pv||0})):null;
 renderTraffic('users-chart',actualSeries);
 if(t?.quality==='collected'){
  const trend=byId('trend-chart');if(trend){trend.className='chart-empty hhba-live-trend';renderTraffic('trend-chart',actualSeries)}
 }
}
async function refreshGrowth(){
 if(!cloudflareMode){growth=null;growthError='UNAVAILABLE';updateGrowth();return}
 const params=new URLSearchParams();
 if(selectedPeriod==='custom'){
  if(!customRange)return;
  params.set('from',customRange.from);params.set('to',customRange.to);
 }else params.set('days',selectedPeriod==='today'?'1':selectedPeriod.slice(0,-1));
 const requestId=++growthRequestId;
 try{
  const r=await fetch('/admin-preview/api/metrics?'+params,{cache:'no-store',credentials:'same-origin'});
  if(requestId!==growthRequestId)return;
  if(!r.ok||!(r.headers.get('content-type')||'').includes('application/json')){
   growthError=[401,403].includes(r.status)?'AUTH_REQUIRED':'SERVICE_ERROR';
   throw Error('PRIVATE_METRICS_REQUIRE_AUTH');
  }
  const v=await r.json();
  if(requestId!==growthRequestId)return;
  if(v.kind!=='HHBA_CLOUDFLARE_PRIVATE_METRICS_V1'||!v.traffic||!v.devices||!v.account){growthError='SERVICE_ERROR';throw Error('INVALID_PRIVATE_METRICS')}
  growth=v;growthError=null;
 }catch{if(requestId!==growthRequestId)return;growth=null;if(!growthError)growthError='SERVICE_ERROR'}
 if(requestId===growthRequestId)updateGrowth();
}

const titles={overview:'数据总览',users:'用户分析',market:'岗位与企业',operations:'运营监控',
 finance:'财务成本','ai-usage':'AI Token 消耗',investor:'融资展示',settings:'系统设置'};
const details={
 users:['真实用户注册与业务操作','账号级行为追踪已停止；注册和收藏来自真实数据库，页面事件仅计次数。'],
 market:['企业和岗位质量分析','未来接入岗位状态、ATS 来源及招聘质量报表；当前公开索引汇总在数据总览。'],
 operations:['AI匹配阶段运行数据','仅显示具备管理员权限的 D1 汇总指标。'],
 finance:['成本、收入与经营效率','未来接入经核对的收支台账和 API 成本；无记录时不生成模拟营收。'],
 settings:['后台权限和统计配置','接入登录系统后，启用管理员 RBAC、投资人只读访问及指标口径管理。']
};
function setView(view){
 if(!Object.hasOwn(titles,view))view='overview';
 activeView=view;
 for(const node of document.querySelectorAll('.page-view'))node.hidden=true;
 byId('view-'+(['investor','overview','users','ai-usage','operations'].includes(view)?view:'placeholder')).hidden=false;
 byId('breadcrumb').textContent=titles[view];
 document.title=titles[view]+' · HHBA 管理中心';
 document.body.classList.toggle('investor-mode',view==='investor');
 for(const node of document.querySelectorAll('.nav-link')){
  const selected=node.dataset.view===view;
  node.classList.toggle('is-active',selected);
  if(selected)node.setAttribute('aria-current','page');else node.removeAttribute('aria-current');
 }
 if(details[view]){
  byId('placeholder-heading').textContent=titles[view];
  byId('placeholder-subtitle').textContent=details[view][0];
  byId('placeholder-description').textContent=details[view][1];
 }
 if(view==='ai-usage'){byId('ai-usage-period').value=['today','7d','30d'].includes(selectedPeriod)?selectedPeriod:'30d';choosePeriod(byId('ai-usage-period').value);renderAiUsage();}
 closeMenu();
 window.scrollTo(0,0);
}
function closeMenu(){
 byId('sidebar').classList.remove('mobile-open');
 byId('mobile-dim').hidden=true;
 byId('mobile-menu').setAttribute('aria-expanded','false');
}
function choosePeriod(value){
 if(!['today','7d','30d','custom'].includes(value))return;
 selectedPeriod=value;
 for(const node of document.querySelectorAll('[data-period]')){
  const chosen=node.dataset.period===value;
  node.classList.toggle('selected',chosen);
  node.setAttribute('aria-pressed',String(chosen));
 }
 byId('custom-range').hidden=value!=='custom';
 byId('users-custom-range').hidden=value!=='custom';
 const text={today:'今日', '7d':'近 7 天','30d':'近 30 天',custom:customRange?'自定义时间':'自定义时间'};
 const periodText=value==='custom'&&customRange?customRange.from+' 至 '+customRange.to:text[value];
 byId('trend-range-label').textContent=periodText;
 byId('users-period-label').textContent=periodText+'（UTC）';
 byId('period-notice').querySelector('span').textContent='当前岗位指标为最新索引快照，与所选'+text[value]+
  '范围无关；注册新增和无身份运营事件按所选日期查询，账号 DAU/WAU/MAU 已停采。';
 if(value!=='custom'||customRange)void refreshGrowth();
}
function qualityText(data){
 if(!data)return '暂不可用';
 if(data.quality==='stale')return '快照已过期';
 if(data.quality==='partial')return '同步不完整';
 if(data.quality==='unavailable')return '真实数据暂不可用';
 return '来源与审计快照已核对';
}
function updateOverview(){
 const data=snapshot,valid=['current','partial'].includes(data?.quality)&&data?.kind==='HHBA_PUBLIC_RECRUITMENT_OVERVIEW_V2'&&Number.isSafeInteger(data?.counts?.displayableJobs),counts=data?.counts;
 byId('jobs-count').textContent=valid?fmt.format(counts.displayableJobs):'—';
 byId('indexed-count').textContent=valid?fmt.format(counts.indexedJobs):'—';
 byId('requirements-count').textContent=valid?fmt.format(counts.auditedJobRequirements):'—';
 byId('companies-count').textContent=valid?fmt.format(counts.distinctIndexedCompanies):'—';
 byId('boards-count').textContent=valid&&counts.checkedAtsSources!==null?fmt.format(counts.checkedAtsSources):'—';
 byId('jobs-sub').textContent=valid?'排除明确异常 · 不保证当前可申请':data?'快照不完整，暂不展示总数':'真实索引暂不可用';
 byId('boards-sub').textContent=valid?'本次审计的 ATS 来源，非合作企业数':'来源尚待核验';
 byId('top-source-date').textContent=data?'公开索引 · '+formatTime(data.asOf):'数据源：暂不可用';
 byId('feed-health').textContent=qualityText(data);
 byId('feed-detail').textContent=data?
   '来源时间：'+formatTime(data.asOf):'无法获取公开岗位快照，请稍后刷新。';
 byId('feed-dot').className='source-status-dot'+(valid&&data.quality==='current'?' good':data?' bad':'');
 byId('failed-boards').textContent=Number.isInteger(counts?.failedAtsSources)?fmt.format(counts.failedAtsSources):'—';
 byId('snapshot-time').textContent=data?.asOf?formatTime(data.asOf):'—';
 byId('audit-time').textContent=data?.auditCheckedAt?formatTime(data.auditCheckedAt):'—';
 const status=byId('jobs-status');
 status.textContent=valid?(data.quality==='partial'?'部分核验':'已核验'):data?'不完整 / 过期':'暂不可用';
 status.className='table-status '+(valid&&data.quality==='current'?'good':data?'bad':'waiting');
 byId('investor-jobs').textContent=valid?fmt.format(counts.displayableJobs):'—';
 byId('investor-boards').textContent=valid?fmt.format(counts.distinctIndexedCompanies):'—';
 byId('investor-jobs-label').textContent=valid?'经排除异常的展示记录，非实时在招认证':'尚无完整有效快照';
 byId('investor-asof').textContent=data?formatTime(data.asOf):'—';
 byId('investor-quality').textContent=qualityText(data);
 byId('export-csv').disabled=!valid;
}
async function refresh(){
 const btn=byId('refresh');
 btn.disabled=true;
 btn.setAttribute('aria-busy','true');
 btn.lastChild.textContent=' 正在核对…';
 try{
  const response=cloudflareMode
   ?await fetch('/api/metrics/public',{method:'GET',cache:'no-store',credentials:'omit',headers:{Accept:'application/json'}})
   :await fetch('/api/overview',{method:'GET',cache:'no-store',credentials:'omit',headers:{Accept:'application/json'}});
  if(!response.ok)throw Error('index_not_available');
  const raw=await response.json();const body=cloudflareMode?normalizeCloudflarePublic(raw):raw;
  if(body.kind!=='HHBA_PUBLIC_RECRUITMENT_OVERVIEW_V2'||
     !['current','partial','stale','unavailable'].includes(body.quality)||
     !body.counts||!(body.counts.displayableJobs===null||Number.isSafeInteger(body.counts.displayableJobs)))
   throw Error('invalid_public_index_response');
  snapshot=body;
 }catch{
  snapshot=null;
 }finally{
  updateOverview();
  btn.disabled=false;
  btn.removeAttribute('aria-busy');
  btn.lastChild.textContent=' 刷新数据';
 }
}
// Investor exports must reconcile with the protected aggregation API, not stale placeholders.
// Every row is aggregate-only; absent authorization or missing fields remain unavailable.
function buildVerifiedInvestorRows(data,report){
 const whole=n=>Number.isSafeInteger(n)&&n>=0;
 const value=n=>whole(n)?String(n):'未采集或未授权';
 const sourceTime=t=>typeof t==='string'&&Number.isFinite(Date.parse(t))?t:'';
 const account=report?.account?.quality==='collected'?report.account:null;
 const activity=report?.activity?.quality==='collected'?report.activity:null;
 const traffic=report?.traffic?.quality==='collected'?report.traffic:null;
 const devices=report?.devices?.quality==='collected'?report.devices:null;
 const privateTime=sourceTime(report?.asOf);
 const range=report?.period&&/^\d{4}-\d{2}-\d{2}$/.test(report.period.start||'')&&
   /^\d{4}-\d{2}-\d{2}$/.test(report.period.end||'')
   ?report.period.start+' 至 '+report.period.end+'（UTC）':'所选时间范围';
 const retention=entry=>{
  if(!activity||!entry||!whole(entry.eligible)||!whole(entry.returned))return '未采集或未授权';
  if(entry.eligible===0)return '样本不足';
  if(typeof entry.rate!=='number'||!Number.isFinite(entry.rate)||entry.returned>entry.eligible)return '未采集或未授权';
  return entry.rate.toFixed(2)+'%（'+entry.returned+'/'+entry.eligible+'）';
 };
 return [
  ['HHBA 融资只读数据快照','指标值','统计口径','来源时间（ISO 8601）'],
  ['公开索引记录',value(data.counts.indexedJobs),data.definitions.indexedJobs,sourceTime(data.asOf)],
  ['可展示记录',value(data.counts.displayableJobs),data.definitions.displayableJobs,sourceTime(data.asOf)],
  ['已核验官网任职要求',value(data.counts.auditedJobRequirements),data.definitions.auditedJobRequirements,sourceTime(data.auditCheckedAt)],
  ['去重收录企业',value(data.counts.distinctIndexedCompanies),data.definitions.distinctIndexedCompanies,sourceTime(data.asOf)],
  ['已审计 ATS 来源',value(data.counts.checkedAtsSources),data.definitions.checkedAtsSources,sourceTime(data.auditCheckedAt)],
  ['失败 ATS 来源',value(data.counts.failedAtsSources),data.definitions.failedAtsSources,sourceTime(data.auditCheckedAt)],
  ['累计真实求职者账号',value(account?.registeredUsers),'Cloudflare PNVS 真实 candidate 账户总数；不等于活跃人数',account?privateTime:''],
  ['区间新增求职者',value(account?.newRegistered),'PNVS 真实注册时间，'+range,account?privateTime:''],
  ['账号当前收藏岗位数',value(account?.savedJobs),'Cloudflare PNVS 真实账号收藏关系总数；当前快照，与日期筛选无关',account?privateTime:''],
  ['有账号收藏的求职者',value(account?.accountsWithSavedJobs),'具有至少一条真实账号收藏关系的去重求职者数',account?privateTime:''],
  ['账号 DAU',value(activity?.dau),'UTC 今日去重活跃；旧版经同意的账号活动；已停采新记录',activity?privateTime:''],
  ['账号 WAU',value(activity?.wau),'截至 UTC 今日，最近 7 天去重活跃；旧版经同意的账号活动；已停采新记录',activity?privateTime:''],
  ['账号 MAU',value(activity?.mau),'截至 UTC 今日，最近 30 天去重活跃；仅已同意统计账号',activity?privateTime:''],
  ['区间授权活跃账号',value(activity?.periodActive),'旧版经同意的账号功能使用去重（已停采），'+range,activity?privateTime:''],
  ['首次活跃次日回访率',retention(activity?.firstSeenRetention?.d1),'以首次记录的同意活跃日为基准，不是注册次日留存；括号为回访/成熟样本',activity?privateTime:''],
  ['首次活跃第七日回访率',retention(activity?.firstSeenRetention?.d7),'以首次记录的同意活跃日为基准，不是注册七日留存；括号为回访/成熟样本',activity?privateTime:''],
  ['页面访问事件 PV',value(traffic?.pv),'Cloudflare D1 不关联账号或访客标识的事件次数，不等于 UV，'+range,traffic?privateTime:''],
  ['岗位详情浏览事件',value(traffic?.jobViews),'Cloudflare D1 无身份岗位详情事件次数，'+range,traffic?privateTime:''],
  ['岗位搜索事件',value(traffic?.searches),'Cloudflare D1 无身份岗位搜索操作次数，不含搜索词，'+range,traffic?privateTime:''],
  ['官网招聘链接点击事件',value(traffic?.outboundClicks),'Cloudflare D1 无身份官网跳转点击次数，不代表已投递，'+range,traffic?privateTime:''],
  ['设备有效收藏',value(devices?.savedJobs),'Cloudflare D1 设备级收藏；不是登录账号收藏，不应相加',devices?privateTime:''],
  ['真实收入','未接入','未接入可核验财务台账，不以岗位、访问或收藏估算收入','']
 ];
}
function exportCSV(){
 const data=snapshot;
 if(!data||!['current','partial'].includes(data.quality)||data.kind!=='HHBA_PUBLIC_RECRUITMENT_OVERVIEW_V2')return;
 const rows=buildVerifiedInvestorRows(data,growth);
 // Prevent spreadsheet formula injection from a compromised upstream description.
 const csv='\uFEFF'+rows.map(row=>row.map(cell=>{
  const raw=String(cell??'');
  const safe=/^\s*[=+\-@]/.test(raw)?"'"+raw:raw;
  return '"'+safe.replaceAll('"','""')+'"';
 }).join(',')).join('\r\n');
 const url=URL.createObjectURL(new Blob([csv],{type:'text/csv;charset=utf-8'}));
 const a=document.createElement('a');a.href=url;a.download='HHBA-verified-overview.csv';
 document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);
}
for(const node of document.querySelectorAll('.nav-link'))node.addEventListener('click',()=>{
 setView(node.dataset.view);
});
for(const node of document.querySelectorAll('[data-period]'))node.addEventListener('click',()=>{
 choosePeriod(node.dataset.period);
});
function applyCustomDateRange(prefix){
 const from=byId(prefix+'date-from').value,to=byId(prefix+'date-to').value;
 const alert=byId(prefix+'date-error');
 const valid=d=>/^\d{4}-\d{2}-\d{2}$/.test(d||'')&&Number.isFinite(Date.parse(d+'T00:00:00Z'))&&
  new Date(d+'T00:00:00Z').toISOString().slice(0,10)===d;
 if(!valid(from)||!valid(to)||from>to){alert.textContent='请选择有效的起止日期';return}
 if(to>new Date().toISOString().slice(0,10)){alert.textContent='结束日期不能晚于今天（UTC）';return}
 const diff=(Date.parse(to+'T00:00:00Z')-Date.parse(from+'T00:00:00Z'))/86400000;
 if(!Number.isInteger(diff)||diff>89){alert.textContent='自定义范围最多 90 天';return}
 alert.textContent='';
 customRange={from,to};
 byId('date-from').value=from;byId('date-to').value=to;
 byId('users-date-from').value=from;byId('users-date-to').value=to;
 choosePeriod('custom');
}
byId('apply-custom').addEventListener('click',()=>applyCustomDateRange(''));
byId('users-apply-custom').addEventListener('click',()=>applyCustomDateRange('users-'));
byId('refresh').addEventListener('click',()=>{void refresh();void refreshGrowth()});
byId('top-investor').addEventListener('click',()=>setView('investor'));
byId('show-investor').addEventListener('click',()=>setView('investor'));
byId('leave-investor').addEventListener('click',()=>setView('overview'));
byId('back-overview').addEventListener('click',()=>setView('overview'));
byId('export-csv').addEventListener('click',exportCSV);
byId('mobile-menu').addEventListener('click',()=>{
 const open=!byId('sidebar').classList.contains('mobile-open');
 byId('sidebar').classList.toggle('mobile-open',open);
 byId('mobile-dim').hidden=!open;
 byId('mobile-menu').setAttribute('aria-expanded',String(open));
});
byId('mobile-dim').addEventListener('click',closeMenu);
document.addEventListener('keydown',e=>{if(e.key==='Escape')closeMenu()});
function renderV5PublicAssets(){
 const data=growth?.publicJobAssets,ready=data?.enabled===true&&typeof data?.asOf==='string';
 const fmtCount=value=>ready&&Number.isInteger(value)&&value>=0?fmt.format(value):'—';
 const set=(id,v)=>{const e=byId(id);if(e)e.textContent=v;};
 set('v5-asset-official',fmtCount(data?.officialIndexed));
 set('v5-asset-observed',fmtCount(data?.observed));
 set('v5-asset-reachable',fmtCount(data?.reachableUnverified));
 set('v5-asset-reuses',fmtCount(data?.reuseCount));
 const state=byId('v5-public-assets-state'),root=byId('v5-public-assets-details');
 if(state)state.textContent=ready?'已连接生产环境公开索引（UTC '+data.asOf+'）。过期线索保留，但新任务必须重新核验来源。':
  '尚未取得受保护的公共资产汇总数据；未接入不等于资产为零。';
 if(!root)return;
 root.replaceChildren();
 if(!ready)return;
 for(const [label,value] of [
  ['V5 待核实岗位来源',data.unverified],
  ['历史失效链接',data.closed],
  ['近 24 小时新增或更新的 V5 线索',data.observedLast24h],
  ['近 24 小时更新的官方来源索引',data.officialLast24h],
  ...(growth?.publicJobIdentity?.quality==='collected'?[
   ['已核验企业名称分组（非法律主体）',growth.publicJobIdentity.employerLabels],
   ['独立招聘职位 ID',growth.publicJobIdentity.independentPostings],
   ['已核验 JD 版本记录',growth.publicJobIdentity.verifiedJdVersions]
  ]:[])
 ]){
  const item=document.createElement('div'),name=document.createElement('span'),count=document.createElement('strong');
  name.textContent=label;count.textContent=fmtCount(value);item.append(name,count);root.append(item);
 }
}
function renderV4Operations(){
 const s=growth?.v4Operations,valid=s?.quality==='collected'&&s.summary;
 const set=(id,v)=>{const e=byId(id);if(e)e.textContent=v;};
 const total=s?.summary,fmtms=v=>integer(v)===null?'—':v>=60000?(v/60000).toFixed(1)+' 分钟':(v/1000).toFixed(1)+' 秒';
 const ratio=v=>typeof v==='number'&&Number.isFinite(v)?v.toFixed(1)+'%':'—';
 set('v4-ops-state',valid?'实际采集阶段：'+growth.period.start+' 至 '+growth.period.end+'（UTC）':s?.quality==='no_records'?'还没有采集记录，不等于零失败或零耗时':'数据暂不可用或未通过管理员验证');
 set('v4-ops-attempts',valid?fmt.format(total.attempts):'—');
 set('v4-ops-failure-rate',valid?ratio(total.failureRate):'—');
 set('v4-ops-recovery',valid?ratio(total.recoveryCompletionRate):'—');
 set('v4-ops-latency',valid?fmtms(total.averageElapsedMs):'—');
 for(const id of ['v4-ops-stages','v4-ops-details'])byId(id)?.replaceChildren();
 if(!valid)return;
 const add=(id,name,value)=>{const root=byId(id),item=document.createElement('div'),a=document.createElement('span'),b=document.createElement('strong');a.textContent=name;b.textContent=value;item.append(a,b);root?.append(item);};
 const labels={discovery:'岗位搜索',verification:'JD 核验与评分',reporting:'报告生成',mixed:'交错执行（未拆分阶段）'};
 for(const stage of s.stages||[]){
  add('v4-ops-stages',labels[stage.lane]||stage.lane,'阶段 '+fmt.format(stage.attempts)+' 次 · 失败 '+ratio(stage.failureRate)+' · 恢复完成 '+ratio(stage.recoveryCompletionRate)+' · 平均 '+fmtms(stage.averageElapsedMs));
 }
 add('v4-ops-details','首次候选 / 首次 JD / 首份报告（单阶段观察）',[total.firstCandidateMs,total.firstJdMs,total.firstReportMs].map(fmtms).join(' / '));
 add('v4-ops-details','已接收真实成果','候选 '+fmt.format(total.candidates)+' · JD '+fmt.format(total.jds)+' · 评分 '+fmt.format(total.scores)+' · 报告 '+fmt.format(total.reports));
 if(total.resourceSamples>0){
  add('v4-ops-details','研究阶段外部请求 / Cloudflare 服务绑定','外部 '+fmt.format(total.externalCalls)+' · 服务 '+fmt.format(total.serviceCalls)+'（已观测阶段）');
  add('v4-ops-details','D1 / R2 / 浏览器调用','D1 '+fmt.format(total.d1Calls)+' · R2 '+fmt.format(total.r2Calls)+' · 浏览器 '+fmt.format(total.browserCalls));
  add('v4-ops-details','D1 批次内 SQL 语句',fmt.format(total.d1Statements)+' 条（绑定调用与 SQL 语句分别统计）');
  add('v4-ops-details','分类资源采样覆盖',fmt.format(total.resourceSamples)+' 个执行阶段；程序代理计数，非 Cloudflare 账单');
 }else add('v4-ops-details','分类资源调用','尚未采集到支持分类计量的执行阶段，不按 0 次展示');
 for(const e of s.errors||[])add('v4-ops-details',(labels[e.lane]||e.lane)+' · '+e.code,fmt.format(e.count)+' 次');
}
function renderV4SavedReports(){
 const data=growth?.savedMatchReports,valid=data?.quality==='collected';
 const stat=(id,value)=>{
  const el=byId(id);if(el)el.textContent=valid&&integer(value)!==null?fmt.format(value):'—';
 };
 stat('v4-saved-report-count',data?.savedReports);
 stat('v4-saved-runs20',data?.runsReached20);
 stat('v4-saved-runs21',data?.runsReached21);
 stat('v4-saved-run-linked',data?.runsWithAnyOriginal);
 const state=byId('v4-saved-report-state'),root=byId('v4-saved-report-details');
 if(state)state.textContent=valid?
  '已验证实际 D1 报告落库；任务数为统计周期内有新增报告的任务，目标达成为该任务截至目前累计已保存数量。':
  data?.quality==='no_records'?'所选周期内没有已保存报告记录；不推断 AI 搜索失败或成功。':
  '当前无法读取用户私有 D1 归档表（可能未部署或尚缺数据库迁移），不显示推算值。';
 if(!root)return;
 root.replaceChildren();
 const add=(label,value)=>{
  const row=document.createElement('div'),a=document.createElement('span'),b=document.createElement('strong');
  a.textContent=label;b.textContent=value;row.append(a,b);root.append(row);
 };
 const recovery=growth?.archiveRecovery;
 if(recovery?.quality==='collected'){
  add('待补存的加密报告（当前 D1 快照）',
   fmt.format(recovery.pendingSidecars)+' 份 · '+fmt.format(recovery.impactedRuns)+' 轮任务');
  add('到期需要重试',fmt.format(recovery.dueNow)+' 份 · 累计已登记重试 '+fmt.format(recovery.retryAttemptsRecorded)+' 次');
  if(recovery.pendingSidecars>0){
   add('补存障碍分类','源文件暂不可读 '+fmt.format(recovery.missingSidecars)+
    ' · 源文件校验失败 '+fmt.format(recovery.invalidSidecars)+
    ' · D1 写入待恢复 '+fmt.format(recovery.archiveWritePending));
   add('最长待补存时间',
    typeof recovery.oldestPendingAgeHours==='number'?
     fmt.format(recovery.oldestPendingAgeHours)+' 小时':'时间戳不可用');
  }
 }else add('报告补存队列','无法读取当前 D1 补存表；不能用 0 份代替未知。');
 if(!valid)return;
 add('本周期新增归档的不同任务',fmt.format(data.savedRuns));
 add('已保存岗位报告类型','历史官方 JD '+fmt.format(data.officialJdReports)+' · 独立 AI 参考研究 '+fmt.format(data.aiReferenceReports));
 add('单任务累计最多保存',fmt.format(data.largestSavedRun)+' 份');
 const span=data.reportDeliverySpan;
 if(span?.samples>0){
  const minutes=ms=>typeof ms==='number'&&Number.isFinite(ms)?
   (ms/60000).toFixed(1)+' 分钟':'—';
  add('第1份→第21份真实落库耗时（样本数）',
   '样本 '+fmt.format(span.samples)+' 轮 · 中位数 '+minutes(span.medianMs)+
   ' · P95 '+minutes(span.p95Ms)+' · 平均 '+minutes(span.meanMs));
 }else add('第1份→第21份真实落库耗时','暂无完成 21 份且具备有效时间戳的样本');

 add('统计限制','首份至第21份落库耗时不包含简历解析与首份报告前的时间；不代表端到端任务完成率、AI Token 成本或企业当前在招数量。');
}
function renderV4JobOperations(){
 const data=growth?.v4IndependentJobs,state=byId('v4-job-ops-state'),root=byId('v4-job-ops-details');
 if(!state||!root)return;
 root.replaceChildren();
 const valid=data?.quality==='collected'&&data.summary;
 state.textContent=valid?'已采集独立岗位核验调用（UTC）；按执行次数统计，不代表不重复的岗位总数':data?.quality==='no_records'?'独立核验暂无真实记录，不能解释为零失败或零 JD':'独立核验统计尚不可用（请检查数据库迁移）';
 if(!valid)return;
 const add=(name,value)=>{const item=document.createElement('div'),a=document.createElement('span'),b=document.createElement('strong');a.textContent=name;b.textContent=value;item.append(a,b);root.append(item);};
 const t=data.summary;
 add('独立任务执行','完成 '+fmt.format(t.done)+' · 继续 '+fmt.format(t.continued)+' · 真实重试 '+fmt.format(t.retries)+' · 缓存命中 '+fmt.format(t.cached));
 add('执行权等待（非 AI 故障）','正常等待 '+fmt.format(t.waiting||0)+' · 历史误记重试 '+fmt.format(t.historicalLeaseRetries||0)+' · 合计 '+fmt.format(t.contentionWaits||0));
 add('确认成果','已验证官网 JD '+fmt.format(t.verifiedJds)+' · 完成评分 '+fmt.format(t.scoredJobs)+' · AI参考报告 '+fmt.format(t.referenceReports||0)+' · 正式完整报告 '+fmt.format(t.completedReports));
 add('状态异常','失效 '+fmt.format(t.stale)+' · 执行失败 '+fmt.format(t.failed)+' · 单次平均 '+(t.averageMs===null?'—':(t.averageMs/1000).toFixed(1)+' 秒'));
 add('因 D1 归档未确认而冷却重试',fmt.format(t.archiveSaveRetries||0)+' 次独立执行（非独立任务数）');
 for(const x of data.stages||[])add(x.lane==='verification'?'JD 核验独立执行':'报告独立执行','成功 '+fmt.format(x.done)+' · 真实重试 '+fmt.format(x.retries)+' · 执行权等待 '+fmt.format(x.contentionWaits||0)+' · 继续 '+fmt.format(x.continued));
 for(const x of data.errors||[])add((x.lane==='verification'?'JD 核验':'报告生成')+' · '+x.code,fmt.format(x.count)+' 次');
}
function renderV4QueueHealth(){
 const data=growth?.v4QueueHealth,state=byId('v4-queue-health-state'),root=byId('v4-queue-health-details');
 if(!state||!root)return;root.replaceChildren();
 const ready=data?.quality==='collected'&&data.summary;
 state.textContent=ready?'匿名 D1 队列状态快照；旧租约到期不代表岗位已失败，也不自动删除用户成果':
  data?.quality==='no_records'?'当前没有未完成的独立执行行':'V4 队列无法查询，请检查 D1 授权';
 if(!ready)return;
 const add=(title,content)=>{const row=document.createElement('div'),label=document.createElement('span'),value=document.createElement('strong');
 label.textContent=title;value.textContent=content;row.append(label,value);root.append(row);};
 const s=data.summary;
 add('队列总览','尚未标记完成 '+fmt.format(s.unfinished)+' · 当前有效租约 '+fmt.format(s.activeLeases));
 add('需要排查','等待可领 '+fmt.format(s.duePending)+' · 租约到期 '+fmt.format(s.expiredLeases));
 add('旧记录','超过24小时未更新 '+fmt.format(s.older24Hours)+' · 超过48小时 '+fmt.format(s.older48Hours));
 for(const x of data.lanes||[])add(x.lane==='verification'?'JD 核验':'报告生成',
  '待处理 '+fmt.format(x.pending)+' · 租约未完 '+fmt.format(x.leased)+
  ' · 租约过期 '+fmt.format(x.expiredLeases));
}
function renderV5TaskHealth(){
 const data=growth?.v5TaskHealth,state=byId('v5-task-health-state'),root=byId('v5-task-health-details');
 if(!state||!root)return;
 root.replaceChildren();
 const ready=data?.quality==='collected'&&data.summary;
 state.textContent=ready?'已读取 V5 加密任务的匿名 D1 状态（UTC）；不包含简历、岗位或任务身份':
  data?.quality==='no_records'?'所选期间暂无 V5 任务记录；不等于所有系统均正常':'V5 任务统计不可用（请检查授权或数据库结构）';
 if(!ready)return;
 const add=(title,detail)=>{const box=document.createElement('div'),label=document.createElement('span'),value=document.createElement('strong');
  label.textContent=title;value.textContent=detail;box.append(label,value);root.append(box);};
 const s=data.summary;
 add('任务状态','已观察 '+fmt.format(s.observedTasks)+' · 运行中 '+fmt.format(s.activeTasks)+' · 已完成 '+fmt.format(s.completedTasks)+' · 已停止 '+fmt.format(s.cancelledTasks));
 add('排查信号','可能无进度超过15分钟 '+fmt.format(s.noProgress15m)+' · 租约过期 '+fmt.format(s.expiredLeases)+' · 有失败后恢复状态 '+fmt.format(s.recoveringTasks));
 add('过期但未关闭的任务',fmt.format(s.expiredRunningTasks)+' · 仅监测，不自动改写或删除用户记录');
 add('实际保存成果的任务',fmt.format(s.tasksWithReports)+' · 停止后仍留有报告 '+fmt.format(s.cancelledWithReports));
 add('21份完整报告的真实完成记录',fmt.format(s.completed21Tasks)+' · 没有样本时不等于已验证生产稳定性');
 if(s.completedWithoutDeliveryTelemetry)add('旧任务缺少交付计数',fmt.format(s.completedWithoutDeliveryTelemetry)+' · 不将未知计为0份');
 add('已完成任务状态时间跨度',Number.isFinite(s.averageCompletedMs)?(s.averageCompletedMs/60000).toFixed(1)+' 分钟（创建到最后状态更新，非 AI 纯耗时）':'—');
 for(const x of data.phases||[])add('当前阶段 '+x.phase,fmt.format(x.tasks)+' 份任务');
 for(const x of data.lastErrors||[])add('最近记录的错误码 '+x.code,fmt.format(x.tasks)+' 份任务（不是错误发生次数）');
}
function renderV5CapacityHealth(){
 const data=growth?.v5CapacityHealth,state=byId('v5-capacity-state'),root=byId('v5-capacity-details');
 if(!state||!root)return;root.replaceChildren();
 const add=(label,value)=>{const row=document.createElement('div'),title=document.createElement('span'),text=document.createElement('strong');
  title.textContent=label;text.textContent=value;row.append(title,text);root.append(row);};
 if(data?.quality!=='collected'){
  state.textContent=data?.quality==='migration_incomplete'?'D1 准入槽位尚未完整初始化':
   data?.quality==='invalid_configuration'?'并发保护配置无效，需立即排查':
   '承载数据暂不可用；不表示当前没有负载';return;
 }
 state.textContent=data.enabled?'V5 全局执行保护已开启；仅反映 D1 执行租约，不代表 OpenAI API 可用配额':
  'V5 全局执行保护尚未开启；下面显示的是已部署的准入槽位结构';
 add('保护状态',data.enabled?'已开启（同时执行上限 '+fmt.format(data.configuredLimit)+'）':'未开启');
 add('当前活跃执行租约',fmt.format(data.activeSlots)+' · 已过期待回收 '+fmt.format(data.expiredSlots));
 if(data.enabled){
  add('目前可申请名额',fmt.format(data.remainingSlots));
  add('是否达到上限',data.saturated?'是，新的研究步骤将等待':'否');
 }
 add('底层准入槽位',fmt.format(data.capacitySlots)+' 个 · 不代表同时启动全部槽位');
 // Backlog and expiry are separate from the active executor slot counter:
 // a sleeping Workflow is not an actively leased Worker.
 const backlog=growth?.v5WorkloadHealth;
 if(backlog?.quality!=='collected'){
  add('研究积压与过期风险','暂不可用；不是零任务');
  return;
 }
 const number=value=>Number.isFinite(value)?fmt.format(value):'未知';
 const minutes=value=>value===null||!Number.isFinite(value)?'暂无':number(Math.ceil(value/60000))+' 分钟';
 add('未完成研究任务',number(backlog.runningTasks)+' · 正在持有执行租约 '+number(backlog.leasedTasks));
 add('未持有租约（含等待与退避）',number(backlog.unleasedTasks)+' · 不等于 FIFO 排队人数');
 add('新研究任务准入',backlog.admissionEnabled?'已开启 · 未完成任务上限 '+number(backlog.maxPendingTasks):'未启用容量闸门');
 add('启动中预留名额',number(backlog.pendingStartReservations));
 add('最老未完成任务已存在',minutes(backlog.oldestRunningAgeMs));
 add('最近任务到期剩余',minutes(backlog.earliestExpiryInMs));
 add('2小时内将到期 / 已过期未清理',number(backlog.atRiskWithin2h)+' / '+number(backlog.expiredRunningTasks));
 add('模型429全局冷却剩余',minutes(backlog.providerCooldownMs));
}
function renderV5ProviderOps(){
 const data=growth?.v5ProviderOps,state=byId('v5-provider-ops-state'),root=byId('v5-provider-ops-details');
 if(!state||!root)return;root.replaceChildren();
 if(data?.quality!=='collected'){
  state.textContent=data?.quality==='no_records'?'所选日期尚无 V5 AI 请求指标，不等于零成本':'V5 AI 调用统计暂不可用（请确认 D1 表已部署）';return;
 }
 const add=(k,v)=>{const row=document.createElement('div'),key=document.createElement('span'),value=document.createElement('strong');
  key.textContent=k;value.textContent=v;row.append(key,value);root.append(row);};
 const s=data.summary||{};
 state.textContent='匿名调用统计（UTC）；失败调用没有完整 Token 返回时标记为未知，不会计作零成本。';
 add('整体模型调用','总请求 '+fmt.format(s.attempts)+' · 成功 '+fmt.format(s.successful)+' · 失败 '+fmt.format(s.failed)+' · 用量未知 '+fmt.format(s.unknownUsageCalls));
 add('已知 Token（不是总费用）','输入 '+fmt.format(s.knownInputTokens)+' · 输出 '+fmt.format(s.knownOutputTokens));
 for(const x of data.stages||[])add(x.stage,'请求 '+fmt.format(x.attempts)+' · 失败 '+fmt.format(x.failed)+
  ' · 平均墙钟 '+(Number.isFinite(x.averageElapsedMs)?(x.averageElapsedMs/1000).toFixed(1)+' 秒':'—')+
  ' · 用量未知 '+fmt.format(x.unknownUsageCalls)+
  ' · P50 ≤'+(Number.isFinite(x.approxP50UpperBoundMs)?(x.approxP50UpperBoundMs/1000).toFixed(0)+'秒':'未知')+
  ' · P95 ≤'+(Number.isFinite(x.approxP95UpperBoundMs)?(x.approxP95UpperBoundMs/1000).toFixed(0)+'秒':'未知')+
  ' · 缓存输入 '+(Number.isFinite(x.knownCachedInputTokens)?fmt.format(x.knownCachedInputTokens)+' Token（已有上游报告 '+fmt.format(x.cacheUsageReportedCalls)+' 次）':'上游未提供') );
 for(const x of data.errors||[])add('上游错误 '+x.code,x.stage+' · '+fmt.format(x.attempts)+' 次');
}
function renderV4MinuteOps(){
 const data=growth?.v4MinuteOps,state=byId('v4-minute-ops-state'),root=byId('v4-minute-ops-details');
 if(!state||!root)return;
 root.replaceChildren();
 if(data?.quality!=='collected'){
  state.textContent=data?.quality==='no_records'?'没有真实的逐分钟成果；不以零代替未知。':'逐分钟统计暂不可用（可能尚未执行数据库迁移）';
  return;
 }
 state.textContent='真实 UTC 分钟观测；主流程与独立核验分列，不能直接相加成去重岗位。Token 用量见「AI Token 消耗」，人民币费用需账单核对。';
 for(const item of (data.rows||[]).slice(0,32)){
  const line=document.createElement('div'),label=document.createElement('span'),value=document.createElement('strong');
  label.textContent=item.minute_utc+' · '+(item.source==='independent'?'独立 JD/报告核验':'搜索与主流程');
  value.textContent='候选 '+fmt.format(Number(item.candidates)||0)+' · JD '+fmt.format(Number(item.jds)||0)+' · 评分 '+fmt.format(Number(item.scores)||0)+' · 报告（参考+正式） '+fmt.format(Number(item.reports)||0);
  line.append(label,value);root.append(line);
 }
}
function renderV4SearchSpeed(){
 const data=growth?.v4SearchSpeed,root=byId('v4-search-speed-milestones'),state=byId('v4-search-speed-state');
 if(!root||!state)return;
 root.replaceChildren();
 const valid=data?.quality==='collected';
 state.textContent=valid?'已观察 '+fmt.format(data.runs)+' 个匿名研究任务，完成 '+fmt.format(data.completed)+' 个；最多实际发现 '+fmt.format(data.maxObservedCandidates)+' 个候选。未达到的里程碑不计入耗时均值。':data?.quality==='no_records'?'暂无真实任务测速记录；不能推算当前任务候选目标所需时间。':'测速数据暂不可用（或尚未完成数据库迁移）';
 if(!valid)return;
 const duration=ms=>typeof ms==='number'&&Number.isFinite(ms)?(ms>=60000?(ms/60000).toFixed(1)+' 分钟':(ms/1000).toFixed(1)+' 秒'):'—';
 for(const m of data.milestones||[]){
  const item=document.createElement('div'),label=document.createElement('span'),value=document.createElement('strong');
  label.textContent='发现第 '+m.target+' 个岗位（'+fmt.format(m.samples)+' 个实际样本）';
  value.textContent='平均 '+duration(m.averageMs)+' · P95 '+duration(m.p95Ms)+' · 达到率 '+(typeof m.reachRatePct==='number'?m.reachRatePct.toFixed(1)+'%':'—');
  item.append(label,value);root.append(item);
 }
}
function renderAiUsage(){
 const root=byId('ai-usage-stages'),daily=byId('ai-usage-days');
 if(!root||!daily)return;
 root.replaceChildren();daily.replaceChildren();
 const data=growth?.aiUsage,rows=Array.isArray(data?.rows)?data.rows:[];
 const sum=(items,key)=>items.reduce((a,r)=>a+(integer(r[key])??0),0);
 const n=(v)=>fmt.format(v);
 const set=(id,v)=>{byId(id).textContent=v};
 const add=(target,label,value)=>{const row=document.createElement('div'),name=document.createElement('span'),stat=document.createElement('strong');name.textContent=label;stat.textContent=value;row.append(name,stat);target.append(row)};
 const valid=data?.quality==='collected'&&rows.length>0;
 const calls=sum(rows,'calls'),known=sum(rows,'usage_calls'),cacheKnown=sum(rows,'cache_known_calls'),input=sum(rows,'input_tokens');
 set('ai-usage-state',valid?'统计区间：'+growth.period.start+' 至 '+growth.period.end+'（UTC）；仅已观察的 OpenAI Responses 请求。':data?.quality==='no_records'?'该区间尚无采集记录，不代表零消耗。':'数据未连接或未获管理员授权。');
 set('ai-usage-total',valid&&known?n(sum(rows,'total_tokens'))+(known<calls?'（部分）':''):'—');
 set('ai-usage-calls',valid?n(calls):'—');
 set('ai-usage-coverage',valid?'完整用量 '+n(known)+' / '+n(calls):'用量完整度待核验');
 set('ai-usage-cache',valid&&known===calls&&cacheKnown===calls&&input>0?(100*sum(rows,'cached_tokens')/input).toFixed(1)+'%':'—');
 if(!valid)return;
 const groups=new Map(),days=new Map();
 for(const row of rows){const key=[row.stage,row.model,row.effort].join(' · ');if(!groups.has(key))groups.set(key,[]);groups.get(key).push(row);if(!days.has(row.day))days.set(row.day,[]);days.get(row.day).push(row)}
 for(const [key,items] of [...groups].sort((a,b)=>sum(b[1],'total_tokens')-sum(a[1],'total_tokens'))){
  const total=sum(items,'calls'),reported=sum(items,'usage_calls'),rk=sum(items,'reasoning_known_calls'),ck=sum(items,'cache_known_calls');
  add(root,key,'请求 '+n(total)+' / 已知 '+n(reported)+' · 输入 '+(reported?n(sum(items,'input_tokens')):'—')+' · 输出 '+(reported?n(sum(items,'output_tokens')):'—')+' · 推理 '+(rk?n(sum(items,'reasoning_tokens'))+(rk<total?'（部分）':''):'—')+' · 缓存 '+(ck?n(sum(items,'cached_tokens'))+(ck<total?'（部分）':''):'—')+' · 未完成/失败 '+n(items.filter(r=>r.status!=='completed').reduce((a,r)=>a+(integer(r.calls)??0),0)));
 }
 for(const [day,items] of [...days].sort((a,b)=>b[0].localeCompare(a[0]))){const observed=sum(items,'usage_calls'),all=sum(items,'calls');add(daily,day,(observed?n(sum(items,'total_tokens')):'—')+' Token · '+n(observed)+' / '+n(all)+' 次返回完整用量')}
}
byId('ai-usage-period')?.addEventListener('change',e=>choosePeriod(e.target.value));
choosePeriod('30d');updateOverview();updateGrowth();void refresh();
