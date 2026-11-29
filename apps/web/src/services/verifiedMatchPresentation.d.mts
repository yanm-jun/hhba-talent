import type {MatchedJob} from './resumeMatch';
export function isVerifiedMatchReport(job:MatchedJob|undefined|null):boolean;
export function verifiedMatchReports(jobs:MatchedJob[]):MatchedJob[];
// Readable AI-generated references are not independently verified vacancies.
export function readableMatchReport(job:MatchedJob|undefined|null):MatchedJob|null;
export function readableMatchReports(jobs:MatchedJob[]):MatchedJob[];

export function orderVerifiedMatchReports(jobs:MatchedJob[],mode?:'recommendation'|'score'):MatchedJob[];
