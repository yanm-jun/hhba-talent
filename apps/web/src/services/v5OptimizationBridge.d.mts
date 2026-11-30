import type {CandidateProfile,JobMatch} from './resumeMatching';
export type V5OptimizationReport={
 company:string;title:string;location:string;source_url:string;
 reference_jd:string;match_score:number;
 comparisons:Array<{requirement:string;status:string}>;
};
export function v5OptimizationJob(report:V5OptimizationReport):JobMatch;
export function emptyV5OptimizationProfile(job:JobMatch):CandidateProfile;
