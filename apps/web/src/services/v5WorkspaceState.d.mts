export type V5JobIdentity={source_url:string};
export type V5TaskPhase={
 status?:string;
 stage?:string;
 candidates_found?:number;
 jobs_reviewed?:number;
 qualified_reports?:number;
};
export type V5Activity={kind?:string;added?:number;at?:number};
export function v5SelectedIndex<T extends V5JobIdentity>(reports:T[],selectedUrl:string|null):number;
export function v5AdjacentJobUrl<T extends V5JobIdentity>(reports:T[],selectedUrl:string|null,delta:number):string|null;
export function v5StageText(task:V5TaskPhase|null):string;
export function v5EventText(event:V5Activity|undefined):string;
export function v5WorkMilestones(task:V5TaskPhase|null):{label:string;done:boolean;active:boolean}[];
