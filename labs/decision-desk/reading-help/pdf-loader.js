// Compressed, pinned Mozilla PDF.js modules are embedded at build time.
let pdfRuntime;
async function moduleURL(encoded){
 const packed=Uint8Array.from(atob(encoded),c=>c.charCodeAt(0));
 const code=await new Response(new Blob([packed]).stream().pipeThrough(new DecompressionStream('gzip'))).blob();
 return URL.createObjectURL(new Blob([code],{type:'text/javascript'}));
}
globalThis.nabuExtractPdf=async bytes=>{
 if(!pdfRuntime)pdfRuntime=(async()=>{
  const [core,worker]=await Promise.all([moduleURL(PDF_CORE),moduleURL(PDF_WORKER)]);
  const runtime=await import(core);runtime.GlobalWorkerOptions.workerSrc=worker;return runtime;
 })().catch(err=>{pdfRuntime=null;throw err;});
 const runtime=await pdfRuntime;
 const task=runtime.getDocument({data:bytes,useSystemFonts:true,isEvalSupported:false,useWorkerFetch:false});
 task.onPassword=()=>task.destroy();
 const doc=await task.promise;
 try{
  const pages=[];let size=0;
  for(let i=1;i<=doc.numPages;i++){const p=await doc.getPage(i),items=await p.getTextContent();
   const text=items.items.map(x=>x.str??'').join(' ');size+=text.length;
   if(size>4500000)throw Error('This book exceeds this local rehearsal’s text capacity.');
   pages.push(text);p.cleanup();
  }return pages;
 }finally{await doc.destroy();}
};
