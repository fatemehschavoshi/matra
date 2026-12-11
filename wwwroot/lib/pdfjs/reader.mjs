// FR-33..38: one version-matched entry point for display and text extraction.
import './compat.mjs';
import * as pdfjs from './pdf.min.mjs';
pdfjs.GlobalWorkerOptions.workerSrc = new URL('./worker.mjs',import.meta.url).href;
export * from './pdf.min.mjs';

function withDeadline(promise,ms,message){let timer;return Promise.race([promise,new Promise((_,reject)=>{timer=setTimeout(()=>reject(new Error(message)),ms);})]).finally(()=>clearTimeout(timer));}
// Use the native module worker normally. PDF.js supports a main-thread
// LoopbackPort when workers are unavailable. Retry only worker startup,
// not invalid/password-protected documents or access failures.
export async function openMatraPdf(bytes){
    const data=bytes instanceof Uint8Array?bytes:new Uint8Array(bytes);
    let worker=new pdfjs.PDFWorker();
    try {await withDeadline(worker.promise,6000,'PDF worker startup timed out');}
    catch(error){
        console.warn('PDF worker unavailable; using PDF.js compatibility mode',error);
        worker.destroy();
        await import('./worker.mjs');
        worker=new pdfjs.PDFWorker();
        await withDeadline(worker.promise,6000,'PDF fallback startup timed out');
    }
    const task=pdfjs.getDocument({data,worker});
    let destroyed=false;
    const destroy=async()=>{if(destroyed)return;destroyed=true;try{await withDeadline(task.destroy(),1500,'PDF cleanup timeout');}catch(e){console.warn(e);}finally{worker.destroy();}};
    try {const doc=await withDeadline(task.promise,30000,'PDF document load timed out');return {doc,destroy};}
    catch(error){await destroy();throw error;}
}
