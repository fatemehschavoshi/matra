// FR-33..38: one version-matched entry point for display and text extraction.
import './compat.mjs?v=6.5.438-f11';
import * as pdfjs from './pdf.min.mjs?v=6.5.438-f11';
pdfjs.GlobalWorkerOptions.workerSrc = new URL('./worker.mjs?v=6.5.438-f11',import.meta.url).href;
export * from './pdf.min.mjs?v=6.5.438-f11';

const diag=globalThis.__matraPdfDiag ||= {stages:[]};
function mark(stage,info={}){diag.stages.push({stage,...info});if(diag.stages.length>100)diag.stages.shift();}
function tag(error,stage){if(error&&typeof error==='object'&&!error.matraStage)error.matraStage=stage;return error;}
export function matraPdfPreflight(){const missing=[];for(const k of ['structuredClone','ReadableStream','HTMLCanvasElement'])if(typeof globalThis[k]!=='function')missing.push(k);return {ok:!missing.length,missing,version:pdfjs.version,polyfilled:globalThis.__matraCompat?.applied||[]};}
function withDeadline(promise,ms,message){let timer;return Promise.race([promise,new Promise((_,reject)=>{timer=setTimeout(()=>reject(new Error(message)),ms);})]).finally(()=>clearTimeout(timer));}
// Use the native module worker normally. PDF.js supports a main-thread
// LoopbackPort when workers are unavailable. Retry only worker startup,
// not invalid/password-protected documents or access failures.
let assetOptionsPromise;
function optionalAssets(){
    if(!assetOptionsPromise)assetOptionsPromise=(async()=>{
        if(!/^https?:/.test(import.meta.url))return {};
        try{
            const r=await fetch(new URL('./assets-config.json',import.meta.url),{cache:'no-store'});
            if(!r.ok)return {};
            const a=await r.json();
            if(a.version!==pdfjs.version||a.installed!==true)return {};
            return {cMapUrl:new URL('./cmaps/',import.meta.url).href,cMapPacked:true,standardFontDataUrl:new URL('./standard_fonts/',import.meta.url).href,wasmUrl:new URL('./wasm/',import.meta.url).href,iccUrl:new URL('./iccs/',import.meta.url).href};
        }catch(e){console.warn('Optional PDF assets unavailable',e);return {};}
    })();
    return assetOptionsPromise;
}
export async function openMatraPdf(bytes){
    const pre=matraPdfPreflight();if(!pre.ok)throw tag(new Error("Missing browser APIs: "+pre.missing.join(", ")),"preflight");
    const data=bytes instanceof Uint8Array?bytes:new Uint8Array(bytes);
    let worker=new pdfjs.PDFWorker();
    try {await withDeadline(worker.promise,6000,'PDF worker startup timed out');mark('worker-ready');}
    catch(error){
        console.warn('PDF worker unavailable; using PDF.js compatibility mode',error);
        worker.destroy();
        try{await import('./worker.mjs?v=6.5.438-f11');worker=new pdfjs.PDFWorker();await withDeadline(worker.promise,6000,'PDF fallback startup timed out');mark('fallback-ready');}catch(e){worker.destroy();throw tag(e,'worker');}
    }
    diag.mode=typeof Worker==='function' && worker.port instanceof Worker?'worker':'main-thread';
    const task=pdfjs.getDocument({data,worker,...await optionalAssets()});
    let destroyed=false;
    const destroy=async()=>{if(destroyed)return;destroyed=true;try{await withDeadline(task.destroy(),1500,'PDF cleanup timeout');}catch(e){console.warn(e);}finally{worker.destroy();}};
    try {const doc=await withDeadline(task.promise,30000,'PDF document load timed out');mark("document-open",{pages:doc.numPages});return {doc,destroy,mode:diag.mode};}
    catch(error){await destroy();throw tag(error,"document");}
}
