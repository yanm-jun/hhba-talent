// Durable report delivery evidence, not search estimates or stage invocations.
// Only aggregates from the authenticated candidate archive. No applicant
// identifiers, resume text, employer names, URLs or per-run IDs leave D1.
const unavailable=()=>({quality:'unavailable',scope:'ACCOUNT_OWNED_D1_ARCHIVE_AGGREGATE_ONLY'});
export async function readV4SavedReportMetrics(db,since,until){
 if(typeof db?.prepare!=='function')return unavailable();
 if(!/^\d{4}-\d{2}-\d{2}$/.test(since)||!/^\d{4}-\d{2}-\d{2}$/.test(until)||since>until)
  return unavailable();
 const from=since+'T00:00:00.000Z',
  to=new Date(Date.parse(until+'T00:00:00.000Z')+86400000).toISOString();
 try{
  const [reports,runs,timing]=await Promise.all([
   db.prepare(`SELECT COUNT(*) AS saved_reports,
    COALESCE(SUM(CASE WHEN report_rank=2 THEN 1 ELSE 0 END),0) AS official_jd_reports,
    COALESCE(SUM(CASE WHEN report_rank=1 THEN 1 ELSE 0 END),0) AS ai_reference_reports
    FROM hhba_v4_saved_match_reports WHERE created_at>=? AND created_at<?`).bind(from,to).first(),
   db.prepare(`SELECT COUNT(*) AS runs,
    COALESCE(SUM(CASE WHEN n>=20 THEN 1 ELSE 0 END),0) AS reached20,
    COALESCE(SUM(CASE WHEN n>=21 THEN 1 ELSE 0 END),0) AS reached21,
    COALESCE(SUM(CASE WHEN any_linked=1 THEN 1 ELSE 0 END),0) AS runs_with_original,
    COALESCE(MAX(n),0) AS largest_run
    FROM (SELECT r.run_id,COUNT(*) AS n,
      MAX(CASE WHEN r.resume_id IS NOT NULL THEN 1 ELSE 0 END) AS any_linked
     FROM hhba_v4_saved_match_reports r
     JOIN (SELECT DISTINCT run_id FROM hhba_v4_saved_match_reports
      WHERE created_at>=? AND created_at<?) touched ON touched.run_id=r.run_id
     GROUP BY r.run_id)`).bind(from,to).first(),
   // Exact 21st durable report time, not token completion or a guessed
   // research-start timestamp. Report IDs and applicant data stay server-side.
   db.prepare(`SELECT run_id,MIN(CASE WHEN row_no=1 THEN created_at END) AS first_saved_at,
    MAX(CASE WHEN row_no=21 THEN created_at END) AS twenty_first_saved_at
    FROM (
     SELECT r.run_id,r.created_at,
      ROW_NUMBER() OVER (PARTITION BY r.run_id ORDER BY r.created_at,r.job_hash) AS row_no
     FROM hhba_v4_saved_match_reports r
     JOIN (SELECT DISTINCT run_id FROM hhba_v4_saved_match_reports
      WHERE created_at>=? AND created_at<?) touched ON touched.run_id=r.run_id
    ) GROUP BY run_id HAVING COUNT(*)>=21`).bind(from,to).all()
  ]);
  const number=value=>Number.isSafeInteger(Number(value))&&Number(value)>=0?Number(value):0;
  const total=number(reports?.saved_reports);
  const intervals=(timing?.results||[]).flatMap(row=>{
   const start=Date.parse(row.first_saved_at),end=Date.parse(row.twenty_first_saved_at);
   return Number.isFinite(start)&&Number.isFinite(end)&&end>=start&&end-start<=30*86400000?[end-start]:[];
  }).sort((a,b)=>a-b);
  const percentile=p=>intervals.length?intervals[Math.ceil(intervals.length*p)-1]:null;
  const reportDeliverySpan={
   metric:'FIRST_TO_21ST_DURABLE_REPORT_NOT_TOTAL_TASK_DURATION',
   samples:intervals.length,
   meanMs:intervals.length?Math.round(intervals.reduce((a,b)=>a+b,0)/intervals.length):null,
   medianMs:percentile(.5),
   p95Ms:percentile(.95)
  };
  return {
   quality:total?'collected':'no_records',
   scope:'DURABLE_D1_REPORTS_PERIOD_RUNS_TOUCHED_AND_CURRENT_CUMULATIVE_COUNTS_NO_TASK_SUCCESS_DENOMINATOR',
   period:{start:since,end:until,timezone:'UTC'},
   savedReports:total,
   reportDeliverySpan,
   officialJdReports:number(reports?.official_jd_reports),
   aiReferenceReports:number(reports?.ai_reference_reports),
   savedRuns:number(runs?.runs),
   runsReached20:number(runs?.reached20),
   runsReached21:number(runs?.reached21),
   runsWithAnyOriginal:number(runs?.runs_with_original),
   largestSavedRun:number(runs?.largest_run)
  };
 }catch{
  // Missing migration or database outage is NOT zero completed reports.
  return unavailable();
 }
}
