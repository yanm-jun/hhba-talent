import {useEffect,useRef,useState} from 'react';
import type {PrivateResume} from '../services/privateResumes';
import {fetchPrivateResumeForLocalReview} from '../services/privateResumes';
import {inspectResumeTextLocally,redactResumeTextLocally} from '../services/resumeMatch';

// Both saved dossiers and old match-history records reuse this exact source
// confirmation step. PDFs produce a newly laid out Word document, never a
// claim of byte-for-byte preservation of the PDF's original page layout.
export function ArchivedPdfSourceReview({resume,jobKey,onReady,onCancel}:{
 resume:PrivateResume;jobKey:string;onReady:(text:string)=>void;onCancel:()=>void;
}){
 const [loading,setLoading]=useState(true),[notice,setNotice]=useState('');
 const [manualText,setManualText]=useState('');
 const readyRef=useRef(onReady);
 readyRef.current=onReady;
 useEffect(()=>{
  let active=true;
  setLoading(true);setNotice('');setManualText('');
  void (async()=>{
   try{
    const bytes=await fetchPrivateResumeForLocalReview(resume);
    const candidate=new File([bytes],resume.name,{type:resume.type});
    const extracted=await inspectResumeTextLocally(candidate);
    if(!active)return;
    setManualText(extracted.text);
    if(extracted.text.replace(/\s/g,'').length>=30&&!extracted.needsOcr){
     readyRef.current(redactResumeTextLocally(extracted.text));return;
    }
    setNotice('这份 PDF 包含扫描页或无法确认的文字。请对照原件核对、补全简历内容，再进入 Word 编辑；历史岗位报告无需重新匹配。');
   }catch{
    if(active)setNotice('原 PDF 暂时无法完整提取，请在下方粘贴真实简历文字，避免遗漏原有经历。');
   }finally{if(active)setLoading(false)}
  })();
  return()=>{active=false};
 },[resume.id,jobKey]);
 return <section className="hhba-saved-report-pdf-source" aria-label="核对 PDF 原文">
  <h4>核对原 PDF 简历文字</h4>
  {loading?<p role="status">正在从账户私有原件提取文字…</p>:<>
   <p role="status">{notice||'请核对提取内容后继续。PDF 将生成新排版的可编辑 Word，无法承诺保留原 PDF 版式。'}</p>
   <textarea aria-label="原 PDF 完整简历文字" rows={8} value={manualText}
    onChange={e=>setManualText(e.target.value)} placeholder="请粘贴原 PDF 中的完整真实经历"/>
   <button type="button" disabled={manualText.replace(/\s/g,'').length<30}
    onClick={()=>readyRef.current(redactResumeTextLocally(manualText))}>确认原文并进入简历优化</button>
   <button type="button" onClick={onCancel}>取消</button>
  </>}
 </section>;
}
