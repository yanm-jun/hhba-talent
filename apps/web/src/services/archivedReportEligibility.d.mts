import type {MatchedJob} from './resumeMatch';
/** Returns only an account-owned completed, evidence-bearing archived report. */
export function reopenableArchivedReport(job:MatchedJob|null|undefined):MatchedJob|null;
