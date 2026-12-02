import type {MatchedJob,MatchProfile,MatchResearchReport,NativeMatchProgress} from './resumeMatch';
export function v5ReportToV4(report:unknown):MatchedJob|null;
export function v5ProfileToV4(value:unknown):MatchProfile|undefined;
export function v5PresentationFromTask(task:unknown):{
 jobs:MatchedJob[];profile?:MatchProfile;researchReport?:MatchResearchReport;
 progressStage:NativeMatchProgress;pending?:boolean;failed?:boolean;omitted?:number;
};
