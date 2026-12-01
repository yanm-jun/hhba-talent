// Durable links between verified public employer labels, independent
// requisition URLs, and official JD version IDs. No applicant-specific fields.
import {sha256Hex} from './real-auth.js';
import {v4EmployerIdentity,v4PostingIdentity} from './v4-posting-identity.js';
import {isCommercialRecruitmentBoard} from './match-employer-source.js';

const plain=x=>typeof x==='string'?x.trim():'';
export async function publicPostingIdentityRecords(value){
 if(value?.source_confirmed!==true||value?.independently_read!==true||
    !/^jd_[a-f0-9]{32}$/.test(value?.jd_version_id||''))return null;
 const canonical=v4PostingIdentity(value.canonical_url);
 const company=plain(value.company),title=plain(value.title),location=plain(value.location);
 const label=v4EmployerIdentity({company});
 if(!canonical||isCommercialRecruitmentBoard(canonical)||!label||
    !company||company.length>160||!title||title.length>200||!location||location.length>200)
  return null;
 return {
  employer_id:'emp_'+await sha256Hex('hhba:public:employer-label:v1:'+label),
  posting_id:'post_'+await sha256Hex('hhba:public:posting:v1:'+canonical),
  label,company,title,location,canonical_url:canonical,
  jd_version_id:value.jd_version_id
 };
}
export async function indexVerifiedPublicPosting(env,value,{now=Date.now()}={}){
 const db=env?.HHBA_JOB_JD_DB;
 if(typeof db?.prepare!=='function')return false;
 const identity=await publicPostingIdentityRecords(value);
 if(!identity)return false;
 const stamp=new Date(now).toISOString();
 const queries=[
  db.prepare(`INSERT INTO hhba_public_employer_entities
   (employer_id,canonical_label,display_name,evidence_class,first_seen_at,updated_at)
   VALUES(?,?,?,'VERIFIED_POSTING_EMPLOYER_LABEL',?,?)
   ON CONFLICT(employer_id) DO UPDATE SET
   display_name=excluded.display_name,updated_at=MAX(hhba_public_employer_entities.updated_at,excluded.updated_at),first_seen_at=MIN(hhba_public_employer_entities.first_seen_at,excluded.first_seen_at)`)
   .bind(identity.employer_id,identity.label,identity.company,stamp,stamp),
  db.prepare(`INSERT INTO hhba_public_posting_entities
   (posting_id,employer_id,canonical_url,title,location,first_seen_at,last_verified_at)
   VALUES(?,?,?,?,?,?,?)
   ON CONFLICT(posting_id) DO UPDATE SET
   title=CASE WHEN excluded.last_verified_at>=hhba_public_posting_entities.last_verified_at THEN excluded.title ELSE hhba_public_posting_entities.title END,
   location=CASE WHEN excluded.last_verified_at>=hhba_public_posting_entities.last_verified_at THEN excluded.location ELSE hhba_public_posting_entities.location END,
   first_seen_at=MIN(hhba_public_posting_entities.first_seen_at,excluded.first_seen_at),
   last_verified_at=MAX(hhba_public_posting_entities.last_verified_at,excluded.last_verified_at)`)
   .bind(identity.posting_id,identity.employer_id,identity.canonical_url,
    identity.title,identity.location,stamp,stamp),
  db.prepare(`INSERT INTO hhba_public_posting_jd_versions
   (posting_id,jd_version_id,first_verified_at,last_verified_at)
   VALUES(?,?,?,?)
   ON CONFLICT(posting_id,jd_version_id) DO UPDATE SET
   last_verified_at=MAX(hhba_public_posting_jd_versions.last_verified_at,excluded.last_verified_at),
   first_verified_at=MIN(hhba_public_posting_jd_versions.first_verified_at,excluded.first_verified_at)`)
   .bind(identity.posting_id,identity.jd_version_id,stamp,stamp)
 ];
 try{
  // D1 batches run as an atomic transaction. Do not expose half-created
  // employer or posting relations as authoritative shared assets.
  if(typeof db.batch!=='function')return false;
  const results=await db.batch(queries);
  return Array.isArray(results)&&results.length===3&&results.every(x=>x?.success===true);
 }catch{
  console.warn('HHBA_PUBLIC_POSTING_IDENTITY_INDEX_DEFERRED');
  return false; // It must never fail the user's independent match task.
 }
}
export async function publicJobIdentityStats(env){
 const db=env?.HHBA_JOB_JD_DB;
 if(typeof db?.prepare!=='function')return {quality:'unavailable'};
 try{
  const [employers,postings,versions]=await Promise.all([
   db.prepare('SELECT COUNT(*) AS n FROM hhba_public_employer_entities').first(),
   db.prepare('SELECT COUNT(*) AS n FROM hhba_public_posting_entities').first(),
   db.prepare('SELECT COUNT(*) AS n FROM hhba_public_posting_jd_versions').first()
  ]);
  return {quality:'collected',employerLabels:Number(employers?.n)||0,
   independentPostings:Number(postings?.n)||0,verifiedJdVersions:Number(versions?.n)||0,
   note:'EMPLOYER_LABEL_IS_NOT_A_VERIFIED_LEGAL_ENTITY'};
 }catch{return {quality:'unavailable'}}
}
