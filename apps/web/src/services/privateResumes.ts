import {getRealAuthToken,realAuthReady} from './realAuth';

export const privateResumeAvailable=realAuthReady&&import.meta.env.BASE_URL!=='/hhba-talent/';
export const PRIVATE_RESUME_WORD_LIMIT=12*1024*1024;
export const PRIVATE_RESUME_PDF_LIMIT=64*1024*1024;
export const PRIVATE_RESUME_LIMIT=PRIVATE_RESUME_PDF_LIMIT;
export function privateResumeFileLimit(name:string){
 return /\.docx$/i.test(name)?PRIVATE_RESUME_WORD_LIMIT:/\.pdf$/i.test(name)?PRIVATE_RESUME_PDF_LIMIT:0;
}
export type PrivateResume={
 id:string;name:string;type:string;size:number;createdAt:string;
};
const API='/api/resumes';
const localFingerprints=new WeakMap<File,string>();
async function fileFingerprint(file:File){
 const cached=localFingerprints.get(file);
 if(cached)return cached;
 const bytes=await file.arrayBuffer();
 const digest=await crypto.subtle.digest('SHA-256',bytes);
 const value=Array.from(new Uint8Array(digest),b=>b.toString(16).padStart(2,'0')).join('');
 localFingerprints.set(file,value);
 return value;
}

const errors:Record<string,string>={
 SESSION_INVALID:'登录已失效，请重新登录。',
 PRIVATE_STORAGE_NOT_ENABLED:'简历服务暂未启用，请稍后再试。',
 ACCOUNT_DATABASE_NOT_CONNECTED:'账户数据库暂未连接。',
 STORAGE_CONSENT_REQUIRED:'请先确认本次简历私有存储授权。',
 INVALID_FILENAME:'文件名不符合要求，请使用名称正常的 PDF 或 DOCX。',
 INVALID_RESUME_SIZE:'Word 不超过 12 MB，PDF 不超过 64 MB。',
 INVALID_PDF_CONTAINER:'PDF 文件格式异常，请重新导出后上传。',
 INVALID_DOCX_CONTAINER:'DOCX 文件结构异常，请重新导出后上传。',
 UNSAFE_DOCX_CONTENT:'DOCX 包含宏、嵌入组件或不安全内容，请移除后重试。',
 DOCX_EXPANSION_LIMIT:'文档解压后内容过大，请精简后重试。',
 FILE_TYPE_MISMATCH:'文件格式与声明类型不一致。',
 RESUME_ALREADY_EXISTS:'这份简历已经保存在当前账户。',
 RESUME_ALREADY_EXISTS_OR_LIMIT:'这份文件已存在，或当前账户最多保存 3 份简历。',
 RESUME_LIMIT_REACHED:'当前账户最多保存 3 份简历，请先删除旧文件。',
 UPLOAD_RATE_LIMITED:'近 24 小时上传次数达到上限，请稍后重试。',
 RESUME_NOT_FOUND:'简历不存在或当前账户没有访问权限。',
 ORIGIN_REQUIRED:'请求来源不符合安全要求。',
};
function token(){
 if(!privateResumeAvailable)throw Error('该环境暂未开放真实简历功能。');
 const token=getRealAuthToken();
 if(!token)throw Error('请先登录真实求职者账户。');
 return token;
}
async function request(path:string,method:string,body?:File,consent=false,signal?:AbortSignal){
 const session=token();
 const headers:Record<string,string>={Authorization:'Bearer '+session};
 if(body){
  headers['Content-Type']=body.type||'application/octet-stream';
  headers['X-HHBA-Resume-Name']=encodeURIComponent(body.name);
  if(consent)headers['X-HHBA-Storage-Consent']='private-resume-storage-v1';
  // Cloudflare Workers keep 128 MiB memory even on paid plans. The server
  // streams large PDFs directly to R2 and R2 checks this SHA-256 checksum.
  if(method==='POST'&&/\.pdf$/i.test(body.name)&&body.size>12*1024*1024)
   {headers['X-HHBA-Resume-SHA256']=await fileFingerprint(body);
   headers['X-HHBA-Resume-Size']=String(body.size);} 
 }
 const res=await fetch(API+path,{
  method,headers,body:body||undefined,credentials:'same-origin',cache:'no-store',signal,
 });
 if(!res.ok){
  const error=await res.json().catch(()=>null) as {error?:string}|null;
  throw Error(errors[error?.error||'']||(res.status===401?
   '登录已失效，请重新登录。':'私有简历服务暂时不可用，请稍后重试。'));
 }
 return res;
}
export async function listPrivateResumes():Promise<PrivateResume[]>{
 const res=await request('','GET');
 const data=await res.json() as {kind?:string;items?:PrivateResume[]};
 if(data.kind!=='HHBA_PRIVATE_RESUME_VAULT_V1'||!Array.isArray(data.items))
  throw Error('简历列表响应异常。');
 return data.items;
}
/**
 * Compare a locally computed fingerprint with originals in THIS authenticated
 * account. This sends no resume bytes, does not save a file, and does not
 * authorize AI analysis. SHA-256 is scoped to the user's private-vault lookup.
 */
export async function checkPrivateResumeDuplicate(file:File,signal?:AbortSignal):Promise<PrivateResume|null>{
 if(!privateResumeAvailable)throw Error('简历服务暂未启用，请稍后再试。');
 if(!/\.(?:pdf|docx)$/i.test(file.name)||file.size<30||file.size>privateResumeFileLimit(file.name))return null;
 if(signal?.aborted)throw new DOMException('Cancelled','AbortError');
 const sha256=await fileFingerprint(file);
 if(signal?.aborted)throw new DOMException('Cancelled','AbortError');
 const response=await fetch(API+'/check',{
  method:'POST',
  headers:{Authorization:'Bearer '+token(),'Content-Type':'application/json'},
  body:JSON.stringify({sha256,size:file.size}),
  credentials:'same-origin',cache:'no-store',signal,
 });
 if(!response.ok){
  const payload=await response.json().catch(()=>null) as {error?:string}|null;
  throw Error(errors[payload?.error||'']||'暂时无法检查重复简历，请重试或仅用于本次匹配。');
 }
 const data=await response.json().catch(()=>null) as {kind?:string;existing?:PrivateResume|null}|null;
 if(data?.kind!=='HHBA_PRIVATE_RESUME_DUPLICATE_CHECK_V1'||
  !Object.prototype.hasOwnProperty.call(data,'existing')||
  (data.existing!==null&&
   (typeof data.existing?.id!=='string'||
    !/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(data.existing.id))))
  throw Error('重复简历检查响应异常，请重试或仅用于本次匹配。');
 return data.existing||null;
}

export async function uploadPrivateResume(file:File,consent:boolean):Promise<PrivateResume>{
 if(!consent)throw Error('请先确认本次简历私有存储授权。');
 if(!/\.(pdf|docx)$/i.test(file.name)||file.size<30||file.size>privateResumeFileLimit(file.name))
  throw Error('请使用 12 MB 以内的 DOCX 或 64 MB 以内的 PDF 简历。');
 const res=await request('','POST',file,true);
 const body=await res.json() as {kind?:string;item?:PrivateResume};
 if(body.kind!=='HHBA_PRIVATE_RESUME_VAULT_V1'||!body.item?.id)
  throw Error('简历已提交，但没有收到有效保存凭证；请在「我的简历」中核对。');
 return body.item;
}
export async function deletePrivateResume(id:string):Promise<void>{
 if(!/^[0-9a-f-]{36}$/.test(id))throw Error('简历标识无效。');
 await request('/'+id,'DELETE');
}
export async function downloadPrivateResume(resume:PrivateResume):Promise<void>{
 if(!/^[0-9a-f-]{36}$/.test(resume.id))throw Error('简历标识无效。');
 const res=await request('/'+resume.id+'/download','GET');
 const blob=await res.blob();
 const temp=URL.createObjectURL(blob);
 try{
  const a=document.createElement('a');
  a.href=temp;a.download=resume.name;a.style.display='none';
  document.body.appendChild(a);a.click();a.remove();
 }finally{window.setTimeout(()=>URL.revokeObjectURL(temp),10000);}
}

/** Read this account's private resume when selected for text review.
 * The raw PDF/DOCX stays inside the browser until local text extraction.
 * Never persist the blob, expose it in URLs, or forward it to an AI service.
 */
export async function fetchPrivateResumeForLocalReview(resume:PrivateResume,signal?:AbortSignal):Promise<ArrayBuffer>{
 if(!/^[0-9a-f-]{36}$/.test(resume.id))throw Error('简历标识无效。');
 if(!/\.(?:pdf|docx)$/i.test(resume.name)||resume.size<30||resume.size>privateResumeFileLimit(resume.name))
  throw Error('这份简历不符合读取要求，请重新上传。');
 const res=await request('/'+resume.id+'/download','GET',undefined,false,signal);
 const claimed=Number(res.headers.get('Content-Length')||0);
 if(!Number.isFinite(claimed)||claimed<30||claimed>privateResumeFileLimit(resume.name))
  throw Error('私有简历文件大小异常。');
 const blob=await res.blob();
 if(blob.size<30||blob.size>privateResumeFileLimit(resume.name)||blob.size!==claimed)
  throw Error('简历下载不完整，请重试。');
 return blob.arrayBuffer();
}
