from playwright.sync_api import sync_playwright
from pathlib import Path
import json,base64
r=Path.cwd()/'wwwroot'; lib=r/'lib/pdfjs'; compat=(lib/'compat.mjs').read_text(); main=(lib/'pdf.min.mjs').read_text(); worker=(lib/'pdf.worker.min.mjs').read_text(); files=[{'name':p.name,'data':base64.b64encode(p.read_bytes()).decode()} for p in sorted((r/'samples').glob('*.pdf'))]
with sync_playwright() as pw:
 b=pw.chromium.launch(executable_path='/usr/bin/chromium',args=['--no-sandbox','--disable-dev-shm-usage']); page=b.new_page();page.set_content('<div id="textLayer"></div><canvas id="pdfCanvas"></canvas>');page.on('console',lambda m:print('console',m.type,m.text[:180],flush=True) if m.type in ['error','warning'] else None)
 print('browser',b.version,flush=True)
 result=page.evaluate('''async ({compat,main,worker,files})=>{
 const url=(s)=>URL.createObjectURL(new Blob([s],{type:'text/javascript'}));
 const mainUrl=url(compat+'\\n'+main); const workerUrl=url(compat+'\\n'+worker);const pdf=await import(mainUrl);
 pdf.GlobalWorkerOptions.workerSrc=workerUrl;await import(workerUrl);
 const results=[];for(const file of files){let task;try{const data=Uint8Array.from(atob(file.data),c=>c.charCodeAt(0));task=pdf.getDocument({data});const doc=await task.promise;const pages=[];for(let i=1;i<=doc.numPages;i++){const p=await doc.getPage(i),canvas=document.querySelector('canvas'),viewport=p.getViewport({scale:i===2?1.25:1});canvas.width=viewport.width;canvas.height=viewport.height;await p.render({canvas,canvasContext:canvas.getContext('2d'),viewport}).promise;const text=await p.getTextContent();const layer=document.querySelector('#textLayer');layer.replaceChildren();const tl=new pdf.TextLayer({textContentSource:text,container:layer,viewport});await tl.render();pages.push({page:i,items:text.items.length,spans:layer.querySelectorAll('span').length});}results.push({name:file.name,ok:true,pages});await task.destroy();}catch(e){results.push({name:file.name,ok:false,error:String(e)});try{await task?.destroy();}catch{}}};return {version:pdf.version,mode:'PDF.js main-thread fallback (actual canvas and text layer, not real worker)',results};}''',dict(compat=compat,main=main,worker=worker,files=files));print(json.dumps(result,ensure_ascii=False,indent=2));(Path.cwd()/'docs/FIX8-PDF-FALLBACK-TESTS.json').write_text(json.dumps(result,indent=2));b.close()
