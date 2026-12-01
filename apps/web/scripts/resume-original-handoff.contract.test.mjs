import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {RESUME_PDF_LIMIT_BYTES,RESUME_WORD_LIMIT_BYTES,resumeLimitForName,
 validateResumeBytes,ResumeValidationError} from '../functions/_lib/private-resume-validation.js';

const read=p=>readFileSync(new URL(p,import.meta.url),'utf8');

test('private vault accepts type-aware sizes and still rejects invalid formats',()=>{
 assert.equal(RESUME_WORD_LIMIT_BYTES,12*1024*1024);
 assert.equal(RESUME_PDF_LIMIT_BYTES,64*1024*1024);
 assert.equal(resumeLimitForName('candidate.docx'),12*1024*1024);
 assert.equal(resumeLimitForName('candidate.pdf'),64*1024*1024);
 assert.equal(resumeLimitForName('candidate.doc'),0);
 assert.throws(()=>validateResumeBytes(new Uint8Array(12*1024*1024+1),'oversize.docx'),
  e=>e instanceof ResumeValidationError&&e.code==='INVALID_RESUME_SIZE');
 const client=read('../src/services/privateResumes.ts');
 const page=read('../src/pages/CandidateMatchPage.tsx');
 const vault=read('../src/components/PrivateResumeVault.tsx');
 assert.match(client,/privateResumeFileLimit\(file.name\)/);
 assert.match(page,/file.size>privateResumeFileLimit\(file.name\)/);
 assert.match(vault,/selected.size>privateResumeFileLimit\(selected.name\)/);
});
test('all private Word entrypoints share the new DOCX bound, including renderer',()=>{
 const patcher=read('../src/services/resumeDocxPreserve.mjs');
 const wordRoute=read('../functions/api/resume-word.js');
 const rendererClient=read('../functions/_lib/private-word-service.js');
 const renderer=read('../../../services/word-renderer/server.py');
 const api=read('../src/services/originalWordApi.ts');
 const fallback=read('../src/services/browserWordPreview.ts');
 assert.match(patcher,/MAX_DOCX=12\*1024\*1024/);
 assert.match(wordRoute,/row.size_bytes<=12\*1024\*1024/);
 assert.match(rendererClient,/WORD_MAX_BYTES=12\*1024\*1024/);
 assert.match(renderer,/MAX_FILE = 12 \* 1024 \* 1024/);
 assert.match(renderer,/MAX_REQUEST = 40 \* 1024 \* 1024/);
 assert.match(api,/bytes.length>12\*1024\*1024/);
 assert.match(fallback,/bytes.length>12\*1024\*1024/);
});
test('PDF archived jobs reopen with extracted text; textless pages require user confirmation',()=>{
 const reports=read('../src/components/PrivateResumeMatchReports.tsx');
 const dialog=read('../src/components/CandidateMatchNativeDialog.tsx');
 const pdf=read('../src/components/ArchivedPdfSourceReview.tsx');
 const history=read('../src/components/CandidateMatchHistory.tsx');
 assert.match(reports,/fetchPrivateResumeForLocalReview\(resume\)/);
 assert.match(reports,/<ArchivedPdfSourceReview/);
 assert.match(pdf,/inspectResumeTextLocally\(candidate\)/);
 assert.match(reports,/extracted.needsOcr/);
 assert.match(pdf,/原 PDF 完整简历文字/);
 assert.match(reports,/sourceText=\{\/\\.pdf\$\/i.test\(resume.name\)\?pdfSourceText:undefined\}/);
 assert.match(reports,/sourceResume=\{\/\\.docx\$\/i.test\(resume.name\)\?resume:undefined\}/);
 assert.match(dialog,/sourceText=\{sourceText\}/);
 assert.match(history,/<ArchivedPdfSourceReview/);
 assert.match(read('../src/components/TargetedResumeOptimization.tsx'),/const textDraft=requireVerifiedJd&&!sourceResume&&Boolean\(sourceText\?\.trim\(\)\)/);
});
test('D1 metadata migration keeps per-format check rather than a new global cap',()=>{
 const migrate=read('../d1/0104_private_resume_original_capacity.sql');
 assert.match(migrate,/67108864/);
 assert.match(migrate,/12582912/);
 assert.match(migrate,/INSERT INTO hhba_candidate_resumes_capacity_v2/);
 assert.match(migrate,/SELECT id,phone,storage_key,filename,media_type,size_bytes,sha256/);
});
