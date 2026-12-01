import type {CandidateProfile,JobMatch} from './resumeMatching';
export type V5OptimizationReport={
 company:string;title:string;location:string;source_url:string;
 reference_jd:string;match_score:number;
 reference_jd_kind?:'AI_GENERATED_REFERENCE'|'VERIFIED_OFFICIAL_JD';
 jd_version_id?:string;jd_sha256?:string;jd_verified_at?:string;
 comparisons:Array<{requirement:string;status:string}>;
};
export function v5OptimizationJob(report:V5OptimizationReport):JobMatch;
export function emptyV5OptimizationProfile(job:JobMatch):CandidateProfile;
