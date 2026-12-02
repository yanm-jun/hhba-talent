import {json,bad,metricDb,isoDay} from '../../_lib/metric-utils.js';
import {readAiUsage} from '../../_lib/ai-token-usage.js';
import {v5PublicAssetStats} from '../../_lib/v5-public-assets.js';
import {publicJobIdentityStats} from '../../_lib/public-job-identity-registry.js';
import {readV4PhaseOps} from '../../_lib/v4-phase-ops-metrics.js';
import {readV4JobOps} from '../../_lib/v4-job-ops-metrics.js';
import {readV5TaskHealth} from '../../_lib/v5-task-health.js';
import {readV5CapacityHealth} from '../../_lib/v5-capacity-health.js';
import {readV5WorkloadHealth} from '../../_lib/v5-workload-health.js';
import {readV4QueueHealth} from '../../_lib/v4-queue-health.js';
import {readV5ProviderOps} from '../../_lib/v5-provider-metrics.js';
import {readV4MinuteOps} from '../../_lib/v4-minute-performance.js';
import {readV4SearchSpeed} from '../../_lib/v4-search-speed.js';
import {readV4SavedReportMetrics} from '../../_lib/v4-saved-report-metrics.js';
import {readV4ArchiveRecovery} from '../../_lib/v4-archive-recovery-metrics.js';
import {verifyAdmin} from '../../_lib/admin-access.js';
import {queryAccountGrowth} from '../../_lib/account-growth.js';
const validDays=new Set([1,7,30,90]);
export async function onRequestGet({request,env}){
 const actor=await verifyAdmin(request,env);
 if(!actor.ok)return bad(actor.code,actor.status);
 const db=metricDb(env);if(!db)return bad('METRICS_DATABASE_NOT_CONNECTED');
 const url=new URL(request.url),today=isoDay();
 let days=Number(url.searchParams.get('days')||30);
 let since=isoDay(new Date(Date.now()-(days-1)*86400000)),until=today;
 const from=url.searchParams.get('from'),to=url.searchParams.get('to');
 if(from!==null||to!==null){
  const valid=d=>typeof d==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(d)
    &&Number.isFinite(Date.parse(d+'T00:00:00Z'))
    &&new Date(d+'T00:00:00Z').toISOString().slice(0,10)===d;
  if(!valid(from)||!valid(to)||from>to||to>today)return bad('INVALID_CUSTOM_PERIOD',400);
  days=Math.round((Date.parse(to+'T00:00:00Z')-Date.parse(from+'T00:00:00Z'))/86400000)+1;
  if(days<1||days>90)return bad('INVALID_CUSTOM_PERIOD',400);
  since=from;until=to;
 }else if(!validDays.has(days))return bad('INVALID_PERIOD',400);
 try{
  const [daily,saved,installed,changes]=await Promise.all([
   db.prepare(`SELECT day,
    SUM(CASE WHEN event_type='page_view' THEN 1 ELSE 0 END) AS pv,
    SUM(CASE WHEN event_type='job_view' THEN 1 ELSE 0 END) AS job_views,
    SUM(CASE WHEN event_type='job_search' THEN 1 ELSE 0 END) AS searches,
    SUM(CASE WHEN event_type='official_apply_click' THEN 1 ELSE 0 END) AS outbound_clicks
    FROM hhba_traffic_events WHERE day>=? AND day<=? GROUP BY day ORDER BY day`).bind(since,until).all(),
   db.prepare('SELECT COUNT(*) AS n,COUNT(DISTINCT device_hash) AS devices FROM hhba_device_saved').first(),
   db.prepare("SELECT value FROM hhba_metrics_metadata WHERE key='installed_at'").first(),
   db.prepare("SELECT event_type, COUNT(*) AS n FROM hhba_device_save_events WHERE day>=? AND day<=? GROUP BY event_type").bind(since,until).all()
  ]);
  const series=Array.from({length:days},(_,i)=>{const d=isoDay(new Date(Date.parse(since+'T00:00:00.000Z')+i*86400000));const row=(daily.results||[]).find(r=>r.day===d);return {day:d,pv:Number(row?.pv||0),dailyUv:null,jobViews:Number(row?.job_views||0),searches:Number(row?.searches||0),outboundClicks:Number(row?.outbound_clicks||0)}})
  const sum=k=>series.reduce((a,x)=>a+x[k],0);
  const counts=Object.fromEntries((changes.results||[]).map(x=>[x.event_type,Number(x.n)]));
  const {accounts,activity}=await queryAccountGrowth({metricsDb:db,authDb:env.HHBA_PNVS_AUTH_DB,
   since,until,today,series,accountAnalyticsEnabled:false});
  const result={kind:'HHBA_CLOUDFLARE_PRIVATE_METRICS_V1',asOf:new Date().toISOString(),period:{start:since,end:until,days,timezone:'UTC'},collectorStartedAt:installed?.value||null,
   traffic:{quality:'collected',pv:sum('pv'),dailyUvSum:null,jobViews:sum('jobViews'),searches:sum('searches'),outboundClicks:sum('outboundClicks'),series,scope:'UNLINKED_AGGREGATE_EVENT_COUNTS_NO_UV'},
   devices:{quality:'collected',savedJobs:Number(saved?.n||0),devicesWithSavedJobs:Number(saved?.devices||0),added:counts.added||0,removed:counts.removed||0,scope:'CLOUDFLARE_DEVICE_COOKIE_ONLY_NOT_ACCOUNT_SAVES'},
   account:accounts,activity,aiUsage:await readAiUsage(env,since,until),v4Operations:await readV4PhaseOps(db,since,until),v4IndependentJobs:await readV4JobOps(db,since,until),v5TaskHealth:await readV5TaskHealth(env.HHBA_PNVS_AUTH_DB,since,until),v5CapacityHealth:await readV5CapacityHealth(env.HHBA_PNVS_AUTH_DB,env),v5WorkloadHealth:await readV5WorkloadHealth(env.HHBA_PNVS_AUTH_DB,env),v4QueueHealth:await readV4QueueHealth(env.HHBA_PNVS_AUTH_DB),v5ProviderOps:await readV5ProviderOps(db,since,until),v4MinuteOps:await readV4MinuteOps(db,since,until),v4SearchSpeed:await readV4SearchSpeed(db,since,until),savedMatchReports:await readV4SavedReportMetrics(env.HHBA_PNVS_AUTH_DB,since,until),archiveRecovery:await readV4ArchiveRecovery(env.HHBA_PNVS_AUTH_DB),publicJobAssets:await v5PublicAssetStats(env),publicJobIdentity:await publicJobIdentityStats(env)
  };
  return json(result);
 }catch(e){console.error('HHBA_METRICS_PRIVATE_QUERY_FAILED',e?.name||'error');return bad('PRIVATE_METRICS_QUERY_FAILED')}
}
