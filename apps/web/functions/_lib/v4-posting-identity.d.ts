/** Employer grouping is a normalized label only, not proof of a shared legal entity. */
export function v4EmployerIdentity(job:{company?:string|null}):string|null;
/** Canonical public posting URL; never merges distinct employer requisition IDs. */
export function v4PostingIdentity(input:string|null|undefined):string|null;
export function uniquePostingEntries<T extends {url?:string;official_url?:string;source_url?:string}>(
 rows:(T|[string,T])[]
):(T|[string,T])[];
