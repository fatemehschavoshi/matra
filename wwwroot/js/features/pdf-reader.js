/**
 * pdf-reader.js — PDF Reader Workspace (P-28).
 * Requirement: FR-33 (view) · FR-34 (navigate/zoom 25–400% + fit) ·
 * FR-35 (search with per-hit jump) · FR-36 (private highlights) ·
 * FR-37 (bookmarks + lastReadPage resume) · FR-38 (anchored comments) ·
 * BR-06/BR-44 (access via controlled path, owner or active share only).
 *
 * Annotations use PAGE-NORMALIZED coordinates (0..1) so highlights never
 * move when zoom changes (spec 18). The original PDF file is never altered.
 */
(function () {
    'use strict';

    if (window.__pdfReaderBooted) return;
    window.__pdfReaderBooted = true;

    let pdfDoc = null, activeLoadingTask=null, activeRenderTask=null, fitMode=null;
    let failed=false;
    let currentPageNum = 1;
    let scale = 1.0;
    let baseViewport = null;      // viewport at scale 1 of the current page
    let currentStudy = null;
    let currentArticle = null;
    let myShareId = null;         // active ViewComment share (if recipient)
    let searchHits = [];          // [{page, itemIndex}]
    let searchHitIndex = -1;

    const canvas = document.getElementById('pdfCanvas');
    const ctx = canvas.getContext('2d');
    const container = document.getElementById('pdfContainer');
    const stage = document.getElementById('pdfStage') || container;
    let selectionAnchor = null;
    let readyForActions = false;
    let tool='select', inkColor='#F9DC55', inkOpacity=.45, inkWidth=.012, gesture=null, preview=null, toolBar=null;
    let undoStack=[],redoStack=[], rotation=0, thumbGeneration=0;
    let pageMode='single',pageStrip=null,stripObserver=null,stripGen=0,stripSlots=[],stripTimer=null,stripSignature='';
    const svgNS='http://www.w3.org/2000/svg';
    const pointRotate=(p,angle)=>angle===90?{x:1-p.y,y:p.x}:angle===180?{x:1-p.x,y:1-p.y}:angle===270?{x:p.y,y:1-p.x}:p;
    function transformRect(r,angle){const a=pointRotate({x:r.x,y:r.y},angle),b=pointRotate({x:r.x+r.width,y:r.y+r.height},angle);return {x:Math.min(a.x,b.x),y:Math.min(a.y,b.y),width:Math.abs(b.x-a.x),height:Math.abs(b.y-a.y)};}
    function selectedStyle(t=tool){return {tool:t,color:inkColor,opacity:inkOpacity,width:inkWidth};}
    function addMark(anchor,style,page=currentPageNum){
        if(!allowed()||!readyForActions||!currentStudy){toast('warning',bi('ابتدا مقاله را به فهرست مطالعه اضافه کنید.','Add the article to your study list first.'));return null;}
        try{const record=window.db.addPdfAnnotation({articleId:currentArticle.id,userStudyId:currentStudy.id,page,type:'Highlight',anchorJson:{...anchor,style}});if(!record)throw Error('denied');undoStack.push({action:'add',record:structuredClone(record)});redoStack=[];redrawMarks();return record;}catch(e){toast('danger',bi('نشانه ذخیره نشد؛ دسترسی یا نسخه داده را بررسی کنید.','Mark not saved; check access or data version.'));return null;}
    }
    function redrawMarks(){drawHighlightsForPage(currentPageNum);renderPanel();if(pageStrip)for(const slot of stripSlots){if(slot===stage.parentElement)continue;const c=slot.querySelector('canvas');slot.querySelector('.rc3-preview-overlay')?.remove();if(c)pagePreviewOverlay(slot,Number(slot.dataset.page),parseFloat(c.style.width),parseFloat(c.style.height));}}
    function removeMark(id){try{const rec=window.db.getStudyAnnotations(currentStudy?.id).find(x=>x.id===id&&x.type==='Highlight');if(!rec||!allowed()||!window.db.removePdfAnnotation(id))return false;undoStack.push({action:'remove',record:structuredClone(rec)});redoStack=[];redrawMarks();return true;}catch(e){toast('danger',bi('حذف انجام نشد.','Could not remove mark.'));return false;}}
    function historyStep(redo){const src=redo?redoStack:undoStack,dst=redo?undoStack:redoStack,op=src.at(-1);if(!op||!allowed())return;try{const erase=(op.action==='add')!==redo;if(erase){if(!window.db.removePdfAnnotation(op.record.id))throw Error('denied');}else{const r=window.db.addPdfAnnotation(op.record);if(!r)throw Error('denied');op.record=structuredClone(r);}src.pop();dst.push(op);redrawMarks();}catch(e){toast('warning',bi('تغییر با نسخه فعلی داده سازگار نیست.','Change conflicts with the current data.'));}}
    function downloadBlob(blob,name){const url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),1500);}
    function exportAnnotations(csv=false){if(!allowed())return;const marks=currentStudy?window.db.getStudyAnnotations(currentStudy.id):[];const comments=window.db.getSharedPdfComments(currentArticle.id,window.db.getCurrentUserId()).map(a=>({...a,comment:window.db.data.articleComments.find(c=>c.id===a.articleCommentId)?.content||''}));const records=[...marks,...comments];if(csv){const quote=v=>'"'+String(v??'').replace(/^[=+@-]/,"'$&").replace(/"/g,'""')+'"';const rows=[['page','type','text','comment','color','createdAt'],...records.map(r=>[r.page,r.anchorJson?.style?.tool||r.type,r.anchorJson?.style?.text||r.anchorJson?.selectedText,r.comment,r.anchorJson?.style?.color,r.createdAt])];downloadBlob(new Blob(['\ufeff'+rows.map(r=>r.map(quote).join(',')).join('\r\n')],{type:'text/csv;charset=utf-8'}),'matra-annotations.csv');}else downloadBlob(new Blob([JSON.stringify({schemaVersion:'1.0.0',articleId:currentArticle.id,pdfFileId:currentArticle.pdfFileId,annotations:records},null,2)],{type:'application/json'}),'matra-annotations.json');}
    async function exportOriginal(print=false){if(!allowed())return;try{const file=window.db.data.storedFiles.find(f=>f.id===currentArticle.pdfFileId);const bytes=await window.sasFiles.readPdfBytes(currentArticle,file);if(!allowed())return;const blob=new Blob([bytes],{type:'application/pdf'});if(print){const url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.target='_blank';a.rel='noopener';a.click();setTimeout(()=>URL.revokeObjectURL(url),60000);}else downloadBlob(blob,file.originalName||'article.pdf');}catch(e){toast('danger',bi('دریافت فایل انجام نشد.','PDF could not be downloaded.'));}}
    function makeButton(label,icon,fn){const b=document.createElement('button');b.type='button';b.className='btn btn-sm btn-outline-secondary';b.title=label;b.setAttribute('aria-label',label);const i=document.createElement('i');i.className='bi bi-'+icon;i.setAttribute('aria-hidden','true');b.append(i);const t=document.createElement('span');t.textContent=label;b.append(t);b.onclick=fn;return b;}
    function setTool(t){tool=t;stage.dataset.markTool=t;toolBar?.querySelectorAll('[data-tool]').forEach(b=>{b.classList.toggle('active',b.dataset.tool===t);b.setAttribute('aria-pressed',String(b.dataset.tool===t));});}
    function buildReaderTools(){if(toolBar)return;toolBar=document.createElement('div');toolBar.className='rc3-reader-tools';toolBar.setAttribute('role','group');toolBar.setAttribute('aria-label',bi('ابزار حاشیه‌نویسی','Annotation tools'));
        const tools=[['select','cursor',bi('انتخاب','Select')],['highlight','highlighter',bi('هایلایت','Highlight')],['underline','type-underline',bi('زیرخط','Underline')],['strike','type-strikethrough',bi('خط‌خورده','Strike')],['ink','pen',bi('قلم','Draw')],['marker','brush',bi('ماژیک آزاد','Free marker')],['text','fonts',bi('متن','Text')],['erase','eraser',bi('پاک‌کن','Eraser')],['comment','chat-left-text',bi('نظر','Comment')]];
        for(const [id,icon,label] of tools){const b=makeButton(label,icon,()=>{setTool(id);const a=selectionAnchor||captureSelection();if(a&&['highlight','underline','strike'].includes(id)){addMark(a,selectedStyle(id));window.getSelection()?.removeAllRanges();}else if(a&&id==='comment')openAnchoredComment(a);});b.dataset.tool=id;toolBar.append(b);}
        const options=document.createElement('details');options.className='rc3-ink-options';const sum=document.createElement('summary');sum.textContent=bi('رنگ و ضخامت','Color & width');options.append(sum);const body=document.createElement('div');body.className='rc3-ink-panel';const palette=document.createElement('div');palette.className='rc3-palette';const color=document.createElement('input');color.type='color';color.value=inkColor;color.setAttribute('aria-label',bi('رنگ سفارشی','Custom color'));color.oninput=()=>{inkColor=color.value;};for(const c of ['#F9DC55','#87DF75','#8AD8F0','#F29BCB','#EF6464','#B99CF5','#FFA94D']){const b=document.createElement('button');b.type='button';b.style.backgroundColor=c;b.title=c;b.setAttribute('aria-label',c);b.onclick=()=>{inkColor=c;color.value=c;};palette.append(b);}palette.append(color);body.append(palette);
        for(const [label,min,max,step,value,change] of [[bi('ضخامت','Width'),.001,.05,.001,inkWidth,v=>inkWidth=v],[bi('شفافیت','Opacity'),.1,1,.05,inkOpacity,v=>inkOpacity=v]]){const l=document.createElement('label');l.textContent=label;const input=document.createElement('input');input.type='range';input.min=min;input.max=max;input.step=step;input.value=value;input.oninput=()=>change(Number(input.value));l.append(input);body.append(l);}options.append(body);toolBar.append(options);
        toolBar.append(makeButton(bi('واگرد','Undo'),'arrow-counterclockwise',()=>historyStep(false)),makeButton(bi('تکرار','Redo'),'arrow-clockwise',()=>historyStep(true)),makeButton(bi('چرخش','Rotate'),'arrow-repeat',()=>{rotation=(rotation+90)%360;renderPage(currentPageNum);}),makeButton(bi('صفحات','Pages'),'grid-3x3-gap',()=>toggleThumbnails()));
        const modes=document.createElement('select');modes.id='rc3PageMode';modes.className='form-select form-select-sm rc3-page-mode';modes.setAttribute('aria-label',bi('حالت نمایش صفحات','Page layout'));for(const [value,label] of [['single',bi('تک‌صفحه','Single page')],['continuous',bi('پیوسته','Continuous')],['spread',bi('دوصفحه‌ای','Two pages')]]){const o=document.createElement('option');o.value=value;o.textContent=label;modes.append(o);}modes.onchange=()=>switchPageMode(modes.value);toolBar.append(modes);
        const exp=document.createElement('details');exp.className='rc3-ink-options';const e=document.createElement('summary');e.textContent=bi('خروجی','Export');const menu=document.createElement('div');menu.className='rc3-ink-panel';menu.append(makeButton(bi('PDF اصلی','Original PDF'),'download',()=>exportOriginal()),makeButton(bi('باز کردن برای چاپ','Open for printing'),'printer',()=>exportOriginal(true)),makeButton(bi('نشانه‌ها JSON','Annotations JSON'),'filetype-json',()=>exportAnnotations()),makeButton(bi('گزارش CSV','Annotations CSV'),'filetype-csv',()=>exportAnnotations(true)));exp.append(e,menu);toolBar.append(exp);
        document.querySelector('.reader-toolbar').append(toolBar);setTool('select');
        // Selection menu mirrors Edge; preserve the actual range when clicking a toolbar button.
        toolBar.addEventListener('pointerdown',e=>{if(e.target.closest('button[data-tool]'))e.preventDefault();});
        stage.addEventListener('contextmenu',e=>{const a=captureSelection();if(!a||!allowed())return;e.preventDefault();selectionAnchor=a;const tip=document.getElementById('selectionTip');tip.style.display='flex';const r=stage.getBoundingClientRect();tip.style.left=Math.max(0,e.clientX-r.left)+'px';tip.style.top=Math.max(0,e.clientY-r.top)+'px';});
        document.addEventListener('keydown',e=>{if(!readyForActions||!allowed()||e.target.closest('input,textarea,select,[contenteditable],dialog'))return;if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='z'){e.preventDefault();historyStep(e.shiftKey);}else if(e.key==='PageDown'||e.key==='PageUp'){e.preventDefault();goToPage(currentPageNum+(e.key==='PageDown'?1:-1));}});
        bindFreeDrawing();
        container.addEventListener('scroll',()=>{if(pageMode==='single'||!pageStrip||rendering||gesture||tool!=='select')return;clearTimeout(stripTimer);stripTimer=setTimeout(()=>{if(!pageStrip||rendering||gesture||tool!=='select'||!window.getSelection()?.isCollapsed)return;const bounds=container.getBoundingClientRect(),center=(bounds.top+bounds.bottom)/2;let best=null,dist=Infinity;for(const slot of stripSlots){const r=slot.getBoundingClientRect();if(r.bottom<bounds.top||r.top>bounds.bottom)continue;const d=Math.abs((r.top+r.bottom)/2-center);if(d<dist){dist=d;best=slot;}}if(best&&Number(best.dataset.page)!==currentPageNum)renderPage(Number(best.dataset.page));},350);},{passive:true});
    }
    function svgMark(parent,style,points,angle=rotation){const svg=document.createElementNS(svgNS,'svg');svg.setAttribute('viewBox','0 0 1000 1000');svg.setAttribute('preserveAspectRatio','none');svg.classList.add('rc3-ink-svg');const path=document.createElementNS(svgNS,'polyline');path.setAttribute('points',points.map(p=>{const q=pointRotate(p,angle);return `${q.x*1000},${q.y*1000}`;}).join(' '));path.setAttribute('fill','none');path.setAttribute('stroke',style.color);path.setAttribute('stroke-width',style.width*1000);path.setAttribute('stroke-opacity',style.opacity);path.setAttribute('stroke-linecap','round');path.setAttribute('stroke-linejoin','round');svg.append(path);parent.append(svg);return svg;}
    function bindFreeDrawing(){const clamp=v=>Math.min(.9999,Math.max(0,v));const pos=e=>{const b=canvas.getBoundingClientRect();return pointRotate({x:clamp((e.clientX-b.left)/b.width),y:clamp((e.clientY-b.top)/b.height)},(360-rotation)%360);};
        stage.addEventListener('pointerdown',e=>{if(!allowed()||!readyForActions||!['ink','marker','text','erase'].includes(tool)||e.button!==0||e.target.closest('button'))return;e.preventDefault();const p=pos(e);if(tool==='erase'){const hit=window.db.getStudyAnnotations(currentStudy?.id).filter(a=>a.type==='Highlight'&&a.page===currentPageNum).reverse().find(a=>a.anchorJson.rects.some(r=>p.x>=r.x-.015&&p.x<=r.x+r.width+.015&&p.y>=r.y-.015&&p.y<=r.y+r.height+.015));if(hit)removeMark(hit.id);return;}if(!currentStudy){toast('warning',bi('ابتدا مطالعه را اضافه کنید.','Add to studies first.'));return;}
            if(tool==='text'){const page=currentPageNum,style=selectedStyle('text');window.sasPrompt({title:bi('متن خصوصی روی صفحه','Private page text'),placeholder:bi('متن','Text')},v=>{if(v?.trim()&&v.length<=1000)addMark({selectedText:v,rects:[{x:p.x,y:p.y,width:Math.min(.3,1-p.x),height:Math.min(.045,1-p.y)}],coordinateSystem:'page-normalized-top-left-v1'},{...style,text:v},page);});return;}
            gesture={id:e.pointerId,points:[p],style:selectedStyle(),page:currentPageNum};stage.setPointerCapture(e.pointerId);});
        stage.addEventListener('pointermove',e=>{if(!gesture||gesture.id!==e.pointerId)return;const p=pos(e),last=gesture.points.at(-1);if(Math.hypot(p.x-last.x,p.y-last.y)<.001||gesture.points.length>=4000)return;gesture.points.push(p);preview?.remove();preview=svgMark(stage,gesture.style,gesture.points);});
        function finish(e,cancel=false){if(!gesture||gesture.id!==e.pointerId)return;const g=gesture;gesture=null;preview?.remove();preview=null;if(cancel||g.points.length<2)return;const xs=g.points.map(p=>p.x),ys=g.points.map(p=>p.y),pad=g.style.width/2;const x=Math.max(0,Math.min(...xs)-pad),y=Math.max(0,Math.min(...ys)-pad);const rect={x,y,width:Math.min(1-x,Math.max(...xs)-x+pad),height:Math.min(1-y,Math.max(...ys)-y+pad)};addMark({selectedText:g.style.tool==='ink'?'[Ink]':'[Marker]',rects:[rect],coordinateSystem:'page-normalized-top-left-v1'},{...g.style,points:g.points},g.page);}
        stage.addEventListener('pointerup',e=>finish(e));stage.addEventListener('pointercancel',e=>finish(e,true));
    }
    // FR-34: continuous/spread layout uses one full, editable PDF.js text/canvas layer.
    // Neighbor pages are lazy previews; activate any page to select text or edit its marks.
    function clearStrip(){clearTimeout(stripTimer);stripObserver?.disconnect();stripObserver=null;stripGen++;if(pageStrip){container.append(stage);pageStrip.remove();pageStrip=null;}stripSlots=[];stripSignature='';}
    function switchPageMode(mode){if(!allowed()||!readyForActions||!['single','continuous','spread'].includes(mode))return;clearStrip();pageMode=mode;const picker=document.getElementById('rc3PageMode');if(picker)picker.value=mode;if(mode!=='single'){buildStrip();activateSlot(currentPageNum,true);}else container.scrollTop=0;}
    function pagePreviewOverlay(slot,num,width,height){const overlay=document.createElement('div');overlay.className='rc3-preview-overlay';const marks=(currentStudy?window.db.getStudyAnnotations(currentStudy.id).filter(a=>a.type==='Highlight'&&a.page===num):[]).concat(window.db.getSharedPdfComments(currentArticle.id,window.db.getCurrentUserId()).filter(a=>a.page===num));for(const h of marks){const style=h.anchorJson?.style;if(style&&['ink','marker'].includes(style.tool)){svgMark(overlay,style,style.points);continue;}for(const raw of h.anchorJson?.rects||[]){const r=transformRect(raw,rotation),el=document.createElement('span');el.style.cssText=`position:absolute;left:${r.x*100}%;top:${r.y*100}%;width:${r.width*100}%;height:${r.height*100}%;`;const color=h.type==='CommentAnchor'?'#429FC866':style?style.color+Math.round(style.opacity*255).toString(16).padStart(2,'0'):'#D5A43C61';if(style?.tool==='text'){el.textContent=style.text;el.style.color=color;el.style.fontSize=Math.max(10,style.width*width*2)+'px';}else if(style?.tool==='underline'||style?.tool==='strike'){el.style.borderBottom=`${Math.max(1,style.width*width*.35)}px solid ${color}`;if(style.tool==='strike'){el.style.height='0';el.style.top=(r.y+r.height/2)*100+'%';}}else el.style.background=color;overlay.append(el);}}slot.append(overlay);}
    function buildStrip(){if(!pdfDoc||pageMode==='single')return;clearStrip();pageStrip=document.createElement('div');pageStrip.className='rc3-page-strip'+(pageMode==='spread'?' rc3-spread':'');pageStrip.setAttribute('aria-label',bi('پیمایش صفحات؛ برای ویرایش هر صفحه آن را انتخاب کنید.','Scroll pages; select a page to edit.'));container.append(pageStrip);const gen=++stripGen;stripSignature=`${scale}:${rotation}:${pageMode}`;const w=parseFloat(canvas.style.width)||600,h=parseFloat(canvas.style.height)||840;
        for(let i=1;i<=pdfDoc.numPages;i++){const slot=document.createElement('div');slot.className='rc3-page-slot';slot.dataset.page=i;slot.style.width=w+'px';slot.style.minHeight=h+'px';const b=document.createElement('button');b.type='button';b.className='rc3-page-preview';b.setAttribute('aria-label',bi('مطالعه و ویرایش صفحه ','Read and edit page ')+i);const cap=document.createElement('span');cap.className='rc3-page-preview-caption';cap.textContent=bi('صفحه ','Page ')+fn(i);b.append(cap);b.onclick=()=>goToPage(i);slot.append(b);pageStrip.append(slot);stripSlots.push(slot);}
        if('IntersectionObserver' in window){stripObserver=new IntersectionObserver(entries=>{for(const ent of entries){const slot=ent.target;if(!ent.isIntersecting){if(slot!==stage.parentElement){slot.querySelector('.rc3-page-preview canvas')?.remove();slot.querySelector('.rc3-preview-overlay')?.remove();}continue;}if(slot===stage.parentElement)continue;renderPreview(slot,gen);}}, {root:container,rootMargin:'450px 300px'});for(const slot of stripSlots)stripObserver.observe(slot);}else for(const slot of stripSlots.slice(Math.max(0,currentPageNum-3),currentPageNum+3))renderPreview(slot,gen);
    }
    async function renderPreview(slot,gen){if(slot.dataset.loading==='1'||slot.querySelector('canvas')||slot===stage.parentElement||!allowed())return;slot.dataset.loading='1';try{const num=Number(slot.dataset.page),p=await pdfDoc.getPage(num),v=p.getViewport({scale,rotation:(p.rotate+rotation)%360});const ratio=Math.min(1,Math.sqrt(1800000/(v.width*v.height)),2048/v.width,2048/v.height);const c=document.createElement('canvas');c.width=Math.ceil(v.width*ratio);c.height=Math.ceil(v.height*ratio);c.style.width=v.width+'px';c.style.height=v.height+'px';await p.render({canvas:c,canvasContext:c.getContext('2d'),viewport:v,transform:ratio!==1?[ratio,0,0,ratio,0,0]:null}).promise;if(gen!==stripGen||!allowed()||slot===stage.parentElement||!slot.isConnected)return;slot.style.width=v.width+'px';slot.style.minHeight=v.height+'px';slot.querySelector('.rc3-page-preview').prepend(c);pagePreviewOverlay(slot,num,v.width,v.height);}catch(e){/* label remains keyboard-accessible */}finally{delete slot.dataset.loading;}}
    function activateSlot(num,scroll=false){if(pageMode==='single'||!pageStrip)return;const slot=stripSlots[num-1];if(!slot)return;const old=stage.parentElement;if(old!==slot){if(old?.classList.contains('rc3-page-slot')){old.classList.remove('is-active');old.querySelector('.rc3-page-preview').hidden=false;old.querySelector('.rc3-preview-overlay')?.remove();}slot.querySelector('.rc3-page-preview').hidden=true;slot.querySelector('.rc3-preview-overlay')?.remove();slot.append(stage);slot.classList.add('is-active');if(old?.classList.contains('rc3-page-slot'))renderPreview(old,stripGen);}if(scroll)slot.scrollIntoView({block:'nearest',inline:'nearest',behavior:'instant'});}
    // On deliberate navigation use the existing permission-checked drawPage, not a second reader.
    async function toggleThumbnails(){if(!pdfDoc||!allowed())return;let panel=document.getElementById('rc3Thumbnails');if(panel){panel.remove();thumbGeneration++;return;}panel=document.createElement('section');panel.id='rc3Thumbnails';panel.className='rc3-thumbnails';panel.setAttribute('aria-label',bi('صفحات PDF','PDF pages'));document.querySelector('.reader-body').prepend(panel);const gen=++thumbGeneration;
        for(let i=1;i<=pdfDoc.numPages;i++){const b=document.createElement('button');b.type='button';b.className='btn btn-outline-secondary btn-sm';b.textContent=fn(i);b.onclick=()=>goToPage(i);b.setAttribute('aria-label',bi('صفحه ','Page ')+i);panel.append(b);}
        // Render previews only near the viewport, never every page of a large file.
        if('IntersectionObserver' in window){const obs=new IntersectionObserver(async entries=>{for(const ent of entries){if(!ent.isIntersecting)continue;obs.unobserve(ent.target);try{if(gen!==thumbGeneration||!allowed())return;const index=Array.from(panel.children).indexOf(ent.target)+1,p=await pdfDoc.getPage(index),v=p.getViewport({scale:.18}),c=document.createElement('canvas');c.width=Math.ceil(v.width);c.height=Math.ceil(v.height);await p.render({canvas:c,canvasContext:c.getContext('2d'),viewport:v}).promise;if(gen===thumbGeneration&&allowed())ent.target.prepend(c);}catch(e){/* page number remains usable */}}},{root:panel,rootMargin:'100px'});for(const b of panel.children)obs.observe(b);window.addEventListener('pagehide',()=>obs.disconnect(),{once:true});}}

    function allowed(){return !failed && currentArticle && window.sasFiles.canReadArticlePdf(currentArticle,window.db.data.storedFiles.find(f=>f.id===currentArticle.pdfFileId));}
    function setControls(enabled){readyForActions=enabled;if(toolBar)toolBar.querySelectorAll('button,input,select').forEach(el=>el.disabled=!enabled);document.querySelectorAll('#prevPage,#nextPage,#currentPage,#zoomIn,#zoomOut,#fitWidth,#fitPage,#bookmarkBtn,#searchText,#searchGo,#searchNext,#searchPrev').forEach(el=>el.disabled=!enabled);}
    setControls(false);

    function tr(k, fb) { return window.i18n ? window.i18n.t(k, fb) : (fb || k); }
    function fn(n) { return window.i18n && window.i18n.formatNumber ? window.i18n.formatNumber(n) : String(n); }
    function esc(s) {
        return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;')
            .replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
    }
    function toast(type, msg) { if (window.sasToast) window.sasToast({ type: type, message: msg }); }

    const diag=window.__matraPdfDiag ||= {stages:[]};
    const bi=(fa,en)=>document.documentElement.lang==='en'?en:fa;
    function fail(stage,error,message){
        const detail={stage:error?.matraStage||stage,message:String(error?.message||error),name:error?.name||'Error',code:error?.code||null};
        diag.failure=detail;console.error('[MATRA PDF]',detail,error);
        showError(message||(error?.name==='PasswordException'?bi('فایل PDF رمزگذاری شده است. نسخه بدون رمز را وارد کنید.','Password-protected PDF. Please use an unlocked copy.'):bi('فایل PDF باز نشد. جزئیات خطا را بررسی کنید.','PDF could not be opened. See error details.')),JSON.stringify(detail,null,2));
    }
    // FR-33: module failures remain visible in Console; the UI receives a localized error.
    async function getPdfModule(){
        if(window.pdfjsLib)return window.pdfjsLib;
        let lib;try{lib=await (window.matraPdfModule || import('/lib/pdfjs/reader.mjs?v=6.5.438-f11'));}catch(e){e.matraStage="module-import";throw e;}
        window.pdfjsLib=lib;return lib;
    }

    async function boot() {
        if(window.matchMedia('(max-width: 767.98px)').matches)document.querySelector('.reader-body')?.classList.add('panel-closed');
        try{await window.db.init();}catch(e){fail("db-init",e,bi("داده‌های سامانه بارگذاری نشدند؛ خطا مربوط به فایل PDF نیست.","Application data could not load; this is not a PDF error."));return;}
        const userId = window.db.getCurrentUserId();
        currentArticle = window.db.data.articles.find(a => a.id === window.articleId);
        if (!currentArticle) { showError(tr('reader.not_found', 'مقاله یافت نشد.')); return; }

        // ---- BR-44 / BUG-18: full access control ----
        // deleted article → never show; inactive owner → deny; only the
        // owner OR an ACTIVE share recipient may open the PDF. A review
        // grant alone (BR-32/33) never grants PDF access; admins don't either.
        if (currentArticle.isDeleted) {
            showError(tr('reader.article_deleted', 'این مقاله حذف شده است و فایل آن قابل نمایش نیست.'));
            return;
        }
        const owner = window.db.data.users.find(u => u.id === currentArticle.ownerUserId);
        if (!owner || !owner.isActive) {
            showError(tr('reader.owner_inactive', 'مالک این مقاله غیرفعال است؛ فایل در دسترس نیست.'));
            return;
        }
        const isOwner = currentArticle.ownerUserId === userId;
        const activeShare = (window.db.data.articleShares || []).find(s =>
            s.articleId === currentArticle.id && s.recipientUserId === userId && !s.revokedAt);
        if (!window.db._canViewArticle(currentArticle) || (!isOwner && !activeShare)) {
            showError(tr('error.forbidden', 'شما اجازه مشاهده این فایل را ندارید.'));
            return;
        }
        myShareId = activeShare && activeShare.permission === 'ViewComment' ? activeShare.id : null;

        // the study whose annotations/resume belong to the current user
        currentStudy = window.db.data.userStudies.find(s =>
            s.userId === userId && s.articleId === currentArticle.id) || null;

        document.getElementById('articleTitle').removeAttribute('data-i18n');
        document.getElementById('articleTitle').textContent = currentArticle.title;
        document.getElementById('articleInfo').textContent =
            (currentArticle.authors || tr('reader.no_authors', 'بدون نویسنده')) + ' · ' + (currentArticle.year || tr('reader.no_year', 'نامشخص'));
        document.getElementById('backLink').href = window.sasRoute('articleDetails', currentArticle.id);

        // ---- BUG-08: resolve the REAL file only — no misleading fallback ----
        // 1) IndexedDB blob (new uploads, persists across refresh)
        // 2) /samples/{originalName} for the seeded demo files
        // 3) honest "file not available / article has no PDF" message
        let storedFile = null;
        if (currentArticle.pdfFileId) {
            storedFile = (window.db.data.storedFiles || []).find(f => f.id === currentArticle.pdfFileId) || null;
        }
        if (!storedFile) {
            showError(currentArticle.sourceUrl
                ? tr('reader.no_pdf_has_link', 'این مقاله فایل PDF ندارد. از صفحه جزئیات می‌توانید لینک منبع را باز کنید.')
                : tr('reader.no_pdf', 'این مقاله فایل PDF ندارد.'));
            return;
        }
        try {
            await getPdfModule();
            if(!allowed()){showError(tr('error.forbidden','Access denied'));return;}
            bindToolbar();
            buildReaderTools();setControls(false);
            renderPanel();
            await loadPdf(storedFile);
        } catch(error){fail('module-or-ui-init',error);}
    }

    function showError(html,detail) {
        failed=true;clearStrip();document.getElementById('rc3Thumbnails')?.remove();thumbGeneration++; pendingRender=null; activeRenderTask?.cancel(); if(activeLoadingTask){activeLoadingTask.destroy().catch(()=>{});activeLoadingTask=null;} setControls(false);container.setAttribute('aria-busy','false');
        document.dispatchEvent(new Event('sas-pdf-error'));
        container.innerHTML = '<div class="text-center p-5 w-100"><i class="bi bi-file-earmark-x display-4 text-secondary d-block mb-3"></i><h5>' + esc(html) + '</h5></div>';
        if(detail){const details=document.createElement('details');details.className='m-3 text-start';const summary=document.createElement('summary');summary.textContent=bi('جزئیات فنی خطا','Technical error details');const pre=document.createElement('pre');pre.id='readerErrorDetail';pre.dir='ltr';pre.style.whiteSpace='pre-wrap';pre.textContent=detail;details.append(summary,pre);container.append(details);}
        document.getElementById('readerPanel').style.display = 'none';
        document.getElementById('panelToggle').style.display = 'none';
        const retry=document.createElement('button');retry.type='button';retry.className='btn btn-primary mt-3';retry.textContent=document.documentElement.lang==='en'?'Try again':'تلاش مجدد';retry.onclick=()=>location.reload();container.append(retry);
        document.querySelectorAll('.reader-toolbar button:not(#exitFocusBtn), .reader-toolbar input').forEach(e=>e.disabled=true);
    }

    // ===================== load & render =====================
    // renderPage keeps currentPageNum in sync with whatever is drawn (BUG-09:
    // previously the next/prev handlers passed num+1 but never committed it,
    // so "next" could re-render the same page and bookmarks anchored stale
    // numbers — BUG-11).
    // Concurrent-render guard: rapid zoom/navigate clicks cancel the prior
    // render instead of racing it.
    let renderSeq = 0;

    async function loadPdf(storedFile) {
        try {
            if(!allowed()){showError(tr('error.forbidden','Access denied'));return;}
            const controller=new AbortController();const timeout=setTimeout(()=>controller.abort(),15000);
            let bytes;
            try{bytes=await window.sasFiles.readPdfBytes(currentArticle,storedFile,controller.signal);}
            catch(error){error.matraStage='file-fetch';throw error;}finally{clearTimeout(timeout);}
            if(!allowed()){showError(tr('error.forbidden','Access denied'));return;}
            const loadingTask=await pdfjsLib.openMatraPdf(bytes);
            if(!allowed()){await loadingTask.destroy();showError(tr('error.forbidden','Access denied'));return;}
            activeLoadingTask=loadingTask;pdfDoc=loadingTask.doc;
            window.addEventListener('pagehide',()=>loadingTask.destroy().catch(()=>{}),{once:true});
            window.addEventListener('storage',e=>{if(e.key!==window.db.storageKey)return;try{
                const d=JSON.parse(e.newValue||'null');if(!d)throw Error('reset');
                const a=d.articles.find(x=>x.id===currentArticle.id),uid=window.db.getCurrentUserId();
                const u=d.users.find(x=>x.id===uid),owner=d.users.find(x=>x.id===a?.ownerUserId);
                const share=d.articleShares.find(x=>x.articleId===a?.id&&x.recipientUserId===uid&&!x.revokedAt);
                if(!a||a.isDeleted||a.pdfFileId!==currentArticle.pdfFileId||!u?.isActive||!u.roles.includes('Student')||!owner?.isActive||(a.ownerUserId!==uid&&!share))throw Error('access');
                window.db.data=d;window.db._lastStored=e.newValue;
                myShareId=share?.permission==='ViewComment'?share.id:null;renderPanel();drawHighlightsForPage(currentPageNum);
            }catch(err){showError(tr('error.forbidden','Access denied'));loadingTask.destroy().catch(()=>{});}});
            document.getElementById('totalPages').textContent = fn(pdfDoc.numPages);
            pageTextCache = {}; // new document → drop the old search cache

            // FR-37 — resume from the stored lastReadPage of this user's study
            let startPage = 1;
            if (currentStudy && currentStudy.lastReadPage && currentStudy.lastReadPage <= pdfDoc.numPages) {
                startPage = currentStudy.lastReadPage;
                toast('info', tr('reader.resumed', 'از آخرین صفحه مطالعه‌شده ادامه داده شد.') + ' (' + fn(startPage) + ')');
            }
            const state=window.sasLanguageState?.takeExtra('reader');
            if(state?.rotation)rotation=Number(state.rotation)%360;
            if(state && Number.isInteger(state.page) && state.page>0 && state.page<=pdfDoc.numPages){startPage=state.page;scale=Math.min(4,Math.max(.25,Number(state.scale)||1));}
            else if(window.matchMedia('(max-width: 767.98px)').matches){const first=await pdfDoc.getPage(startPage);const width=first.getViewport({scale:1}).width;scale=Math.max(.25,Math.min(1,(container.clientWidth-32)/width));}
            document.getElementById('zoomLevel').textContent=fn(Math.round(scale*100))+'%';
            await goToPage(startPage);
            if(state?.pageMode&&state.pageMode!=='single')switchPageMode(state.pageMode);
            if(state?.panelClosed)document.querySelector('.reader-body')?.classList.add('panel-closed');
            if(state?.search){document.getElementById('searchText').value=state.search;}
            window.sasLanguageState?.register('reader',()=>({page:currentPageNum,scale,rotation,pageMode,search:document.getElementById('searchText').value,panelClosed:document.querySelector('.reader-body').classList.contains('panel-closed')}));
        } catch (e) {
            fail('load',e,e.code==='forbidden'?tr('error.forbidden','Access denied'):e.code==='missing'?tr('reader.file_missing','File unavailable'):undefined);
        }
    }

    let pendingRender = null, rendering = false, renderPromise=null;
    async function renderPage(num) {
        if(failed)return;
        pendingRender = num;
        if (rendering) return renderPromise;
        rendering = true;
        renderPromise=(async()=>{try {
            while (pendingRender !== null) {
                const page = pendingRender; pendingRender = null;
                await drawPage(page);
            }
        } catch(e) { if(!failed)fail('render',e); }
        finally { rendering=false; }})();
        return renderPromise;
    }
    async function drawPage(num) {
        if (!pdfDoc || failed) return;
        if (!allowed()) {showError(tr('error.forbidden','Access denied'));return;}
        const seq = ++renderSeq;readyForActions=false;document.dispatchEvent(new Event('sas-pdf-render-start'));
        const page = await pdfDoc.getPage(num);
        if (failed || seq !== renderSeq) return; // a newer navigation superseded this render
        baseViewport = page.getViewport({ scale: 1,rotation:(page.rotate+rotation)%360 });
        if(fitMode){const width=(container.clientWidth-32)/baseViewport.width,height=(container.clientHeight-32)/baseViewport.height;scale=Math.max(.25,Math.min(4,fitMode==='width'?width:Math.min(width,height)));document.getElementById('zoomLevel').textContent=fn(Math.round(scale*100))+'%';}
        const viewport = page.getViewport({ scale: scale,rotation:(page.rotate+rotation)%360 });
        const rasterScale=Math.min(window.devicePixelRatio||1,Math.sqrt(16000000/(viewport.width*viewport.height)),8192/viewport.width,8192/viewport.height);
        selectionAnchor=null;document.getElementById('selectionTip')?.style.setProperty('display','none');
        removeOverlay('searchLayer');
        canvas.height = Math.max(1,Math.ceil(viewport.height*rasterScale));
        canvas.width = Math.max(1,Math.ceil(viewport.width*rasterScale));
        canvas.style.width=viewport.width+'px';canvas.style.height=viewport.height+'px';
        canvas.style.maxWidth='none';
        const renderTask=page.render({ canvas: canvas, canvasContext: ctx, viewport: viewport,transform:rasterScale!==1?[rasterScale,0,0,rasterScale,0,0]:null });activeRenderTask=renderTask;
        let deadline;
        try{await Promise.race([renderTask.promise,new Promise((_,reject)=>{deadline=setTimeout(()=>{renderTask.cancel();reject(new Error('PDF render timed out'));},20000);})]);}
        finally{clearTimeout(deadline);activeRenderTask=null;}
        if (failed || seq !== renderSeq) return;

        // BUG-09/11: the CURRENT page state is committed HERE, once, so every
        // consumer (page input, bookmark, zoom, resume, search jump) agrees.
        currentPageNum = num;
        document.getElementById('currentPage').value = num;
        document.getElementById('currentPage').max = pdfDoc.numPages;
        // BUG-10: draw the real PDF.js text layer so text is selectable,
        // copyable, screen-reader reachable and highlight-anchored to glyphs.
        await renderTextLayer(page, viewport, num);

        if(failed || seq !== renderSeq)return;
        drawHighlightsForPage(num);
        if(pageMode!=='single'){if(!pageStrip||stripSignature!==`${scale}:${rotation}:${pageMode}`)buildStrip();activateSlot(num,false);const slot=stripSlots[num-1];if(slot){slot.style.width=canvas.style.width;slot.style.minHeight=canvas.style.height;}}
        document.getElementById('readerLoading')?.remove();
        container.setAttribute('aria-busy','false');
        setControls(true);updateNavButtons();
        document.dispatchEvent(new Event("sas-pdf-rendered"));
        // FR-37 — persist the reading position
        if (currentStudy) { try { window.db.setLastReadPage(currentStudy.id, num); } catch(e) { console.warn("Reading position not saved",e); } }
    }

    /**
     * Central navigation (BUG-09 fix): validates, updates state, re-renders.
     * Every page change (buttons, input, search hits, bookmarks) goes through
     * here so the bookmark (BUG-11) and resume positions stay in sync.
     */
    async function goToPage(num) {
        const n = parseInt(num, 10);
        if (!pdfDoc || isNaN(n) || n < 1 || n > pdfDoc.numPages) {
            if (pdfDoc) toast('warning', tr('reader.page_invalid', 'شماره صفحه نامعتبر است.'));
            document.getElementById('currentPage').value = currentPageNum;
            return;
        }
        await renderPage(n);if(pageMode!=='single')activateSlot(n,true);
    }

    function updateNavButtons() {
        const prev = document.getElementById('prevPage');
        const next = document.getElementById('nextPage');
        if (prev) prev.disabled = currentPageNum <= 1;
        if (next) next.disabled = !pdfDoc || currentPageNum >= pdfDoc.numPages;
    }

    // ---- BUG-10: real PDF.js text layer ----
    // A transparent <span> per text item, positioned exactly over its glyphs.
    // This makes PDF text selectable (FR-36 highlights anchored to real
    // ranges), copyable, searchable and accessible. Falls back silently when
    // the page has no text (scanned PDF) — selection is then impossible and
    // the UI reports "no searchable text".
    async function renderTextLayer(page, viewport, pageNum) {
        const old = document.getElementById('pdfTextLayer');
        if (old) old.remove();

        let content;
        try { content = await page.getTextContent(); }
        catch (e) { console.error('[MATRA PDF] Text extraction',e);diag.textLayerError=String(e.message||e);toast('warning',bi('صفحه نمایش داده شد اما استخراج متن ممکن نیست.','Page rendered, but text extraction failed.'));return; }
        if (!content || !content.items.length) return;

        const layer = document.createElement('div');
        layer.id = 'pdfTextLayer';
        layer.className = 'pdf-text-layer';
        // sized to the canvas and scaled to the CURRENT zoom
        const scaleX = canvas.getBoundingClientRect().width / viewport.width;
        layer.style.setProperty('--scale-factor', String(viewport.scale));
        layer.style.setProperty('--total-scale-factor', String(viewport.scale));
        layer.style.setProperty('--user-unit', '1');
        layer.style.width = viewport.width + 'px';
        layer.style.height = viewport.height + 'px';
        layer.style.transform = 'scale(' + scaleX + ')';
        layer.style.transformOrigin = '0 0';

        // TextLayer helper (PDF.js ≥ 3.x): one span per item, perfect glyph fit
        try {
            if (pdfjsLib.TextLayer) {
                const tl = new pdfjsLib.TextLayer({
                    textContentSource: content,
                    container: layer,
                    viewport: viewport
                });
                await tl.render();
            } else {
                // minimal fallback for older builds: absolutely-positioned spans
                content.items.forEach(function (item) {
                    if (!item.transform || item.str == null) return;
                    const tx = pdfjsLib.Util.transform(viewport.transform, item.transform);
                    const h = Math.hypot(tx[2], tx[3]) || 10;
                    const span = document.createElement('span');
                    span.textContent = item.str;
                    span.style.cssText = 'position:absolute;left:' + tx[4] + 'px;top:' + (tx[5] - h) +
                        'px;font-size:' + h + 'px;white-space:pre;color:transparent;' +
                        'transform-origin:0 0;';
                    layer.appendChild(span);
                });
            }
        } catch (e) {
            console.warn('text layer render failed', e);diag.textLayerError=String(e.message||e);toast('warning',bi('انتخاب متن این صفحه در دسترس نیست.','Text selection is unavailable for this page.'));
            return;
        }
        positionLayer(layer);
        stage.appendChild(layer);
    }

    // ---- BUG-12: normalized, page-level full-text search ----
    // Persian/Arabic normalization (ي→ی, ك→ک, zero-width joins, Arabic vs
    // Latin digits), whitespace collapse, then PHRASE matching over the whole
    // page text — a phrase split across text items is still found. The hit
    // list stores {page, index} per occurrence (not per item).
    let pageTextCache = {};

    function normalizeText(s) {
        return String(s || '')
            .replace(/[\u200c\u200f\u200e\u202a-\u202e\ufeff]/g, ' ') // ZWNJ & marks → space
            .replace(/\u064a/g, '\u06cc') // Arabic ye → Persian ye
            .replace(/\u0643/g, '\u06a9') // Arabic kaf → Persian kaf
            .replace(/[\u0660-\u0669]/g, function (d) { return String(d.charCodeAt(0) - 0x0660); }) // ۰-۹
            .replace(/[\u06f0-\u06f9]/g, function (d) { return String(d.charCodeAt(0) - 0x06f0); }) // ٠-٩
            .replace(/[\u0640]/g, '') // tatweel
            .replace(/\s+/g, ' ')
            .toLowerCase()
            .trim();
    }

    async function getPageText(pageNum) {
        if (pageTextCache[pageNum] !== undefined) return pageTextCache[pageNum];
        const page = await pdfDoc.getPage(pageNum);
        const content = await page.getTextContent();
        const text = normalizeText(content.items.map(function (it) { return it.str || ''; }).join(' '));
        pageTextCache[pageNum] = text;
        return text;
    }

    // ===================== toolbar =====================
    function bindToolbar() {
        // BUG-09: ALL navigation goes through goToPage so currentPageNum,
        // the page input, bookmarks, zoom and resume stay in sync.
        document.getElementById('prevPage')?.addEventListener('click', () => goToPage(currentPageNum - 1));
        document.getElementById('nextPage')?.addEventListener('click', () => goToPage(currentPageNum + 1));
        document.getElementById('currentPage')?.addEventListener('change', (e) => goToPage(e.target.value));

        const zoomMin = 0.25, zoomMax = 4.0; // spec: 25%–400%
        function setScale(next) {
            scale = Math.min(zoomMax, Math.max(zoomMin, Math.round(next * 100) / 100));
            document.getElementById('zoomLevel').textContent = fn(Math.round(scale * 100)) + '%';
            renderPage(currentPageNum);
        }
        document.getElementById('zoomIn')?.addEventListener('click', () => {fitMode=null;setScale(scale + 0.25);});
        document.getElementById('zoomOut')?.addEventListener('click', () => {fitMode=null;setScale(scale - 0.25);});

        // fit width / fit page
        document.getElementById('fitWidth')?.addEventListener('click', () => {
            if (!baseViewport) return;
            fitMode="width";const pad = 32;
            setScale((container.clientWidth - pad) / baseViewport.width);
        });
        document.getElementById('fitPage')?.addEventListener('click', () => {
            if (!baseViewport) return;
            fitMode="page";const s1 = (container.clientWidth - 32) / baseViewport.width;
            const s2 = (container.clientHeight - 32) / baseViewport.height;
            setScale(Math.min(s1, s2));
        });

        if(typeof ResizeObserver==='function'){let timer;const obs=new ResizeObserver(()=>{if(!fitMode||failed||!pdfDoc)return;clearTimeout(timer);timer=setTimeout(()=>renderPage(currentPageNum),100);});obs.observe(container);window.addEventListener('pagehide',()=>{clearTimeout(timer);obs.disconnect();},{once:true});}
        // bookmark this page (FR-37)
        document.getElementById('bookmarkBtn')?.addEventListener('click', () => {
            if (!currentStudy) { toast('warning', tr('reader.need_study', 'برای نشانک‌گذاری ابتدا مطالعه را شروع کنید.')); return; }
            const existing = window.db.getStudyAnnotations(currentStudy.id).find(a => a.type === 'Bookmark' && a.page === currentPageNum);
            if (existing) {
                if(!window.db.removePdfAnnotation(existing.id)){toast('danger',tr('error.forbidden','Access denied'));return;}
                toast('info', tr('reader.bookmark_removed', 'نشانک این صفحه حذف شد.'));
            } else {
                if(!window.db.addPdfAnnotation({articleId:currentArticle.id,userStudyId:currentStudy.id,page:currentPageNum,type:'Bookmark'})){toast('danger',tr('error.forbidden','Access denied'));return;}
                toast('success', tr('reader.bookmark_added', 'نشانک ثبت شد.'));
            }
            renderPanel();
        });

        // panel toggle
        const body = document.querySelector('.reader-body');
        document.getElementById('panelCloseBtn')?.addEventListener('click', () => body.classList.add('panel-closed'));
        document.getElementById('panelToggle')?.addEventListener('click', () => body.classList.remove('panel-closed'));

        // search
        const doSearch = () => runSearch(document.getElementById('searchText').value).catch(error=>{console.error('[MATRA PDF] Search',error);document.getElementById('searchResults').textContent=tr('reader.load_error','Search failed.');});
        document.getElementById('searchGo')?.addEventListener('click', doSearch);
        document.getElementById('searchText')?.addEventListener('keypress', (e) => { if (e.key === 'Enter') doSearch(); });
        document.getElementById('searchNext')?.addEventListener('click', () => stepSearch(1));
        document.getElementById('searchPrev')?.addEventListener('click', () => stepSearch(-1));
    }

    // ===================== FR-35 search with per-hit jump =====================
    // BUG-12: phrase search over NORMALIZED page text (whole page joined),
    // so a phrase split across PDF text items still matches; the counter is
    // the number of real occurrences, not the number of matching items.
    let searchSeq=0;
    async function runSearch(query) {
        const seq=++searchSeq;
        const q = normalizeText(query);
        const box = document.getElementById('searchResults');
        if (!q || !pdfDoc || !allowed()) { searchHits=[];searchHitIndex=-1;box.innerHTML = ''; updateSearchCount();removeOverlay('searchLayer');return; }
        box.innerHTML = '<div class="text-secondary small py-2">' + esc(tr('common.loading', 'در حال بارگذاری...')) + '</div>';
        searchHits = []; searchHitIndex = -1;
        const hasAnyText = [];
        for (let p = 1; p <= pdfDoc.numPages; p++) {
            const text = await getPageText(p);
            if(seq!==searchSeq||!allowed())return;
            if (text) hasAnyText.push(p);
            let from = 0, idx;
            while ((idx = text.indexOf(q, from)) >= 0) {
                searchHits.push({ page: p, index: idx });
                from = idx + q.length;
            }
        }
        if(seq!==searchSeq)return;
        box.innerHTML = '';
        updateSearchCount();
        if (searchHits.length === 0) {
            box.innerHTML = '<div class="text-secondary small py-2">' +
                esc(hasAnyText.length === 0
                    ? tr('reader.no_searchable_text', 'این فایل متن قابل جستجو ندارد (احتمالاً اسکن‌شده است).')
                    : tr('reader.no_results', 'نتیجه‌ای یافت نشد.')) + '</div>';
            return;
        }
        // group hits per page (compact list)
        const byPage = {};
        searchHits.forEach(h => { (byPage[h.page] = byPage[h.page] || []).push(h); });
        Object.keys(byPage).map(Number).sort((a, b) => a - b).forEach(p => {
            const row = document.createElement('div');
            row.className = 'search-hit border rounded p-2 mb-1 small';
            row.innerHTML = '<i class="bi bi-file-text me-1"></i>' + esc(tr('reader.page_word', 'صفحه')) + ' ' + fn(p) +
                ' <span class="text-secondary">(' + fn(byPage[p].length) + ')</span>';
            row.tabIndex=0;row.setAttribute('role','button');const jump=async()=>{await goToPage(p);if(seq===searchSeq&&currentPageNum===p)highlightSearchHits(p,query);};row.addEventListener('click',jump);row.addEventListener('keydown',e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();jump();}});
            box.appendChild(row);
        });
        stepSearch(1);
    }

    function updateSearchCount() {
        const el = document.getElementById('searchCount');
        el.textContent = searchHits.length ? (fn(searchHits.length) + ' ' + tr('reader.hits', 'نتیجه')) : '';
    }

    function stepSearch(dir) {
        if (searchHits.length === 0) return;
        searchHitIndex = (searchHitIndex + dir + searchHits.length) % searchHits.length;
        const hit = searchHits[searchHitIndex];
        goToPage(hit.page).then(() => {
            const q = document.getElementById('searchText').value.trim();
            if(currentPageNum===hit.page && searchHits[searchHitIndex]===hit)highlightSearchHits(hit.page, q);
        });
        document.getElementById('searchCount').textContent =
            (fn(searchHitIndex + 1) + '/' + fn(searchHits.length));
    }

    // visual overlay of matched text on the CURRENT page — matches are
    // located in the NORMALIZED page text (BUG-12), then highlighted as a
    // full-width band at the matched line (the canvas is an image; precise
    // per-glyph boxes would need the text layer geometry per item).
    async function highlightSearchHits(pageNum, query) {
        if (!pdfDoc || failed || currentPageNum!==pageNum) return;
        const seq=searchSeq,renderId=renderSeq;
        const q = normalizeText(query);if(!q)return;
        removeOverlay('searchLayer');
        const pageText = await getPageText(pageNum);
        const matches = [];
        let from = 0, idx;
        while ((idx = pageText.indexOf(q, from)) >= 0) {
            matches.push(idx);
            from = idx + q.length;
        }
        if (!matches.length) return;
        const page = await pdfDoc.getPage(pageNum);
        const content = await page.getTextContent();
        if(failed||seq!==searchSeq||renderId!==renderSeq||currentPageNum!==pageNum)return;
        removeOverlay('searchLayer');
        const layer = document.createElement('div');
        layer.className = 'pdf-highlight-layer';
        layer.id = 'searchLayer';
        // map normalized-text offsets back to viewport-space item rects
        let cursor = 0;
        const items = [];
        content.items.forEach(function (item) {
            const s = normalizeText(item.str || '');
            items.push({ item: item, start: cursor, len: s.length });
            cursor += s.length + 1; // joined with a space
        });
        matches.forEach(function (m) {
            items.forEach(function (it) {
                if (m >= it.start && m < it.start + Math.max(it.len, 1)) {
                    if (!it.item.transform) return;
                    const tx = pdfjsLib.Util.transform(
                        page.getViewport({ scale: scale,rotation:(page.rotate+rotation)%360 }).transform, it.item.transform);
                    const h = Math.hypot(tx[2], tx[3]) || 10;
                    const w = (it.item.width || 80) * scale;
                    const rect = document.createElement('div');
                    rect.style.cssText = 'position:absolute;background:rgba(66,159,200,.35);border-radius:2px;' +
                        'left:' + tx[4] + 'px;top:' + (tx[5] - h) + 'px;width:' + w + 'px;height:' + h + 'px;';
                    layer.appendChild(rect);
                }
            });
        });
        positionLayer(layer);
        stage.appendChild(layer);
    }

    function removeOverlay(id) { document.getElementById(id)?.remove(); }

    function positionLayer(layer) {
        // align the overlay exactly on top of the canvas
        layer.style.left = stage===container ? canvas.offsetLeft+'px' : '0px';
        layer.style.top = stage===container ? canvas.offsetTop+'px' : '0px';
        layer.style.width = canvas.style.width;
        layer.style.height = canvas.style.height;
    }

    // ===================== FR-36 highlights =====================
    function drawHighlightsForPage(pageNum) {
        removeOverlay('hlLayer');
        const hls = (currentStudy ? window.db.getStudyAnnotations(currentStudy.id).filter(a=>a.type==='Highlight'&&a.page===pageNum) : []).concat(window.db.getSharedPdfComments(currentArticle.id,window.db.getCurrentUserId()).filter(a=>a.page===pageNum));
        if (hls.length === 0) return;
        const layer = document.createElement('div');
        layer.className = 'pdf-highlight-layer';
        layer.id = 'hlLayer';
        hls.forEach(h => {
            const style=h.anchorJson?.style;
            if(style&&['ink','marker'].includes(style.tool)){svgMark(layer,style,style.points);return;}
            (h.anchorJson && h.anchorJson.rects ? h.anchorJson.rects : []).forEach(raw => {
                const r=transformRect(raw,rotation);
                // normalized (0..1) → current canvas pixels (zoom independent)
                const rect = document.createElement('div');
                rect.className = 'hl-rect';
                rect.style.left = (r.x * parseFloat(canvas.style.width)) + 'px';
                rect.style.top = (r.y * parseFloat(canvas.style.height)) + 'px';
                rect.style.width = (r.width * parseFloat(canvas.style.width)) + 'px';
                rect.style.height = (r.height * parseFloat(canvas.style.height)) + 'px';
                if(h.type==='CommentAnchor'){rect.style.background='rgba(66,159,200,.24)';rect.style.borderBottom='2px solid #429fc8';layer.appendChild(rect);return;}
                if(style){const rgba=style.color+Math.round(style.opacity*255).toString(16).padStart(2,'0');if(style.tool==='underline'||style.tool==='strike'){rect.style.background='transparent';const line=document.createElement('div');line.style.cssText=`position:absolute;left:0;right:0;height:${Math.max(1,style.width*parseFloat(canvas.style.width)*.35)}px;background:${rgba};top:${style.tool==='strike'?'50%':'calc(100% - 2px)'}`;rect.append(line);}else if(style.tool==='text'){rect.style.background='transparent';rect.style.color=rgba;rect.style.fontSize=Math.max(10,style.width*parseFloat(canvas.style.width)*2)+'px';rect.style.whiteSpace='pre-wrap';rect.textContent=style.text;}else rect.style.background=rgba;}
                const del = document.createElement('button');
                del.className = 'hl-del';
                del.innerHTML = '&times;';
                del.setAttribute('aria-label', tr('common.delete', 'حذف'));
                del.addEventListener('click', (e) => {
                    e.stopPropagation();
                    window.sasConfirm({
                        title: tr('reader.remove_highlight', 'حذف هایلایت'),
                        message: tr('reader.confirm_remove_highlight', 'هایلایت حذف می‌شود.'),
                        danger: true, confirmText: tr('common.delete', 'حذف')
                    }, (ok) => {
                        if (ok) removeMark(h.id);
                    });
                });
                rect.appendChild(del);
                layer.appendChild(rect);
            });
        });
        positionLayer(layer);
        stage.appendChild(layer);
    }

    // text selection → normalized rect + selectedText (BUG-10: selections now
    // come from the REAL PDF.js text layer, so the captured text is exactly
    // what the reader selected — no canvas approximation needed anymore)
    function captureSelection() {
        const sel = window.getSelection();
        if (!sel || sel.isCollapsed || !sel.rangeCount) return null;
        const range = sel.getRangeAt(0);
        const node = range.commonAncestorContainer;
        const el = node.nodeType === 3 ? node.parentElement : node;
        if (!el || !container.contains(el)) return null;
        const layer = document.getElementById('pdfTextLayer');
        if (!layer || !layer.contains(el)) return null; // not a PDF text pick
        const bounds=canvas.getBoundingClientRect();
        const rects=Array.from(range.getClientRects()).map(r=>{
            const x=Math.max(0,(r.left-bounds.left)/bounds.width),y=Math.max(0,(r.top-bounds.top)/bounds.height);
            return {x,y,width:Math.min(1-x,r.width/bounds.width),height:Math.min(1-y,r.height/bounds.height)};
        }).filter(r=>r.width>0&&r.height>0);
        const text=sel.toString();if(!rects.length||!text.trim())return null;
        return {selectedText:text,rects:rects.map(r=>transformRect(r,(360-rotation)%360)),coordinateSystem:'page-normalized-top-left-v1'};
    }

    function bindSelectionTools() {
        const tip = document.getElementById('selectionTip');
        document.addEventListener('selectionchange', () => {
            const sel = window.getSelection();
            selectionAnchor = allowed() && readyForActions ? captureSelection() : null;
            if (selectionAnchor) {
                const r = sel.getRangeAt(0).getBoundingClientRect();
                const containerRect = stage.getBoundingClientRect();
                tip.style.display = 'flex';
                tip.style.top = Math.max(0,r.top-containerRect.top-44)+'px';
                tip.style.left = Math.max(0,r.left-containerRect.left)+'px';
            } else {
                tip.style.display = 'none';
            }
        });

        tip?.addEventListener('pointerdown',e=>e.preventDefault());
        document.getElementById('highlightSelBtn')?.addEventListener('click', () => {
            const anchor = selectionAnchor || captureSelection();
            if (!anchor) { toast('warning', tr('reader.select_first', 'ابتدا متنی را انتخاب کنید.')); return; }
            if (!currentStudy) { toast('warning', tr('reader.need_study', 'ابتدا مطالعه را شروع کنید.')); return; }
            const record=addMark(anchor,selectedStyle(['highlight','underline','strike'].includes(tool)?tool:'highlight'));
            if(!record)return;
            window.getSelection().removeAllRanges();tip.style.display='none';
            toast('success', tr('reader.highlight_added', 'هایلایت ثبت شد.'));
        });

        document.getElementById('commentSelBtn')?.addEventListener('click', () => {
            const anchor = selectionAnchor || captureSelection();
            if (!anchor) { toast('warning', tr('reader.select_first', 'ابتدا متنی را انتخاب کنید.')); return; }
            openAnchoredComment(anchor);
        });
    }

    // ===================== FR-38 anchored comments =====================
    function openAnchoredComment(anchor,scopeId=undefined) {
        if (!myShareId && currentArticle.ownerUserId !== window.db.getCurrentUserId()) {
            toast('warning', tr('reader.comment_needs_permission', 'ثبت نظر متصل به متن نیازمند مجوز «مشاهده و ثبت نظر» است.'));
            return;
        }
        // FR-38 / BR-27: an owner explicitly chooses a single conversation or private scope.
        const owner=currentArticle.ownerUserId===window.db.getCurrentUserId();
        if(owner&&scopeId===undefined){
            const shares=window.db.data.articleShares.filter(s=>s.articleId===currentArticle.id&&!s.revokedAt&&s.permission==='ViewComment'&&window.db.data.users.some(u=>u.id===s.recipientUserId&&u.isActive));
            if(shares.length){const d=document.createElement('dialog');d.className='sas-permission-dialog';const h=document.createElement('h5');h.textContent=tr('reader.anchor_comment_title','Comment on selected text');const sel=document.createElement('select');sel.className='form-select my-3';sel.setAttribute('aria-label',tr('reader.anchor_comment_title','Comment scope'));const privateOption=document.createElement('option');privateOption.value='';privateOption.textContent=tr('reader.private_badge','Private');sel.append(privateOption);shares.forEach(share=>{const o=document.createElement('option');o.value=String(share.id);o.textContent=window.db.getUserById(share.recipientUserId)?.displayName||String(share.id);sel.append(o);});const actions=document.createElement('div');actions.className='d-flex gap-2 justify-content-end';const cancel=document.createElement('button'),ok=document.createElement('button');cancel.className='btn btn-outline-secondary';ok.className='btn btn-primary';cancel.textContent=tr('common.cancel','Cancel');ok.textContent=tr('common.continue','Continue');cancel.onclick=()=>d.close();ok.onclick=()=>{const v=sel.value?Number(sel.value):null;d.close();openAnchoredComment(anchor,v);};actions.append(cancel,ok);d.append(h,sel,actions);d.addEventListener('close',()=>d.remove(),{once:true});document.body.append(d);d.showModal();return;}
        }
        const commentShareId=owner?(scopeId??null):myShareId;
        const targetPage=currentPageNum;
        window.sasPrompt({
            title: tr('reader.anchor_comment_title', 'نظر روی متن انتخابی'),
            placeholder: tr('discussion.composer_ph', 'متن نظر خود را وارد کنید...'),
            confirmText: tr('discussion.submit', 'ارسال نظر')
        }, (text) => {
            if (!text || !text.trim()) return;
            if(!allowed()){toast('danger',tr('error.forbidden','Access denied'));return;}
            const comment = window.db.addComment(currentArticle.id, commentShareId, text, null);
            if (!comment) { toast('danger', tr('discussion.post_failed', 'ثبت نظر انجام نشد.')); return; }
            const annotation=window.db.addPdfAnnotation({articleId:currentArticle.id,userStudyId:commentShareId?null:currentStudy?.id||null,articleShareId:commentShareId,page:targetPage,type:'CommentAnchor',anchorJson:anchor,articleCommentId:comment.id,visibility:commentShareId?'Shared':'Private'});
            if(!annotation){window.db.deleteComment(comment.id);toast('danger',tr('discussion.post_failed','Comment could not be saved.'));return;}
            window.getSelection().removeAllRanges();
            document.getElementById('selectionTip').style.display = 'none';
            renderPanel();
            drawHighlightsForPage(currentPageNum);
            toast('success', tr('reader.anchor_comment_saved', 'نظر روی متن ثبت شد.'));
        });
    }

    // ===================== side panel =====================
    function renderPanel() {
        // bookmarks + highlights (private, current study)
        const bmList = document.getElementById('bookmarksList');
        const hlList = document.getElementById('highlightsList');
        const cmList = document.getElementById('pdfCommentsList');
        bmList.innerHTML = ''; hlList.innerHTML = ''; cmList.innerHTML = '';

        const anns = currentStudy ? window.db.getStudyAnnotations(currentStudy.id) : [];
        const bookmarks = anns.filter(a => a.type === 'Bookmark').sort((a, b) => a.page - b.page);
        const highlights = anns.filter(a => a.type === 'Highlight');

        if (bookmarks.length === 0) {
            bmList.innerHTML = '<p class="text-secondary small text-center py-3 mb-0">' + esc(tr('reader.no_bookmarks', 'نشانکی ثبت نشده است.')) + '</p>';
        }
        bookmarks.forEach(b => {
            const row = document.createElement('div');
            row.className = 'd-flex align-items-center justify-content-between border rounded p-2 mb-1 small';
            row.innerHTML = '<a href="#" class="text-decoration-none"><i class="bi bi-bookmark me-1"></i>' +
                esc(tr('reader.page_word', 'صفحه')) + ' ' + fn(b.page) + '</a>' +
                '<button class="btn btn-sm btn-link text-danger p-0" aria-label="' + esc(tr('common.delete', 'حذف')) + '"><i class="bi bi-trash"></i></button>';
            row.querySelector('a').addEventListener('click', (e) => { e.preventDefault(); goToPage(b.page); });
            row.querySelector('button').addEventListener('click', () => {
                window.db.removePdfAnnotation(b.id); renderPanel();
            });
            bmList.appendChild(row);
        });

        if (highlights.length === 0) {
            hlList.innerHTML = '<p class="text-secondary small text-center py-3 mb-0">' + esc(tr('reader.no_highlights', 'هایلایتی ثبت نشده است. متنی را انتخاب و هایلایت کنید.')) + '</p>';
        }
        highlights.forEach(h => {
            const text = h.anchorJson && h.anchorJson.selectedText ? h.anchorJson.selectedText : '';
            const row = document.createElement('div');
            row.className = 'border rounded p-2 mb-1 small';
            row.innerHTML = '<div class="d-flex justify-content-between align-items-start gap-2">' +
                '<a href="#" class="text-decoration-none text-truncate"><i class="bi bi-highlighter me-1"></i>' +
                esc(text.length > 46 ? text.slice(0, 46) + '…' : (text || '—')) + '</a>' +
                '<button class="btn btn-sm btn-link text-danger p-0" aria-label="' + esc(tr('common.delete', 'حذف')) + '"><i class="bi bi-trash"></i></button></div>' +
                '<small class="text-secondary">' + esc(tr('reader.page_word', 'صفحه')) + ' ' + fn(h.page) + '</small>';
            row.querySelector('a').addEventListener('click', (e) => { e.preventDefault(); goToPage(h.page); });
            row.querySelector('button').addEventListener('click', () => {
                removeMark(h.id);
            });
            const edit=makeButton(bi('تغییر رنگ و ضخامت','Apply current style'),'palette',()=>{try{const existing=h.anchorJson.style||selectedStyle('highlight');if(window.db.updatePdfAnnotationStyle(h.id,{...existing,color:inkColor,opacity:inkOpacity,width:inkWidth},h.rowVersion))redrawMarks();else toast('warning',bi('نسخه تغییر کرده است.','Record has changed.'));}catch(e){toast('warning',bi('ذخیره نشد.','Not saved.'));}});row.append(edit);hlList.appendChild(row);
        });

        // anchored comments (own private + shared of visible periods)
        const uid = window.db.getCurrentUserId();
        const shared = window.db.getSharedPdfComments(currentArticle.id, uid);
        const all = shared;
        if (all.length === 0) {
            cmList.innerHTML = '<p class="text-secondary small text-center py-3 mb-0">' + esc(tr('reader.no_anchor_comments', 'نظری روی متن ثبت نشده است.')) + '</p>';
        }
        all.forEach(c => {
            const text = c.anchorJson && c.anchorJson.selectedText ? c.anchorJson.selectedText : '';
            const comment = window.db.data.articleComments.find(x => x.id === c.articleCommentId);
            const author = window.db.getUserById(c.authorId);
            const row = document.createElement('div');
            row.className = 'border rounded p-2 mb-1 small';
            row.innerHTML = '<div class="d-flex justify-content-between align-items-start gap-2 mb-1">' +
                '<a href="#" class="text-decoration-none"><i class="bi bi-chat-left-text me-1"></i>' +
                esc(text.length > 40 ? text.slice(0, 40) + '…' : (text || '—')) + '</a>' +
                '<span class="badge ' + (c.visibility === 'Shared' ? 'status-badge-primary' : 'status-badge-neutral') + '">' +
                esc(c.visibility === 'Shared' ? tr('reader.shared_badge', 'اشتراکی') : tr('reader.private_badge', 'خصوصی')) + '</span></div>' +
                (comment ? '<p class="mb-1">' + esc(comment.content) + '</p>' : '') +
                '<small class="text-secondary">' + (window.sasAvatarMarkup?.(c.authorId)||'') + esc(author ? author.displayName : '') + ' · ' + esc(tr('reader.page_word', 'صفحه')) + ' ' + fn(c.page) + '</small>';
            row.querySelector('a').addEventListener('click', (e) => { e.preventDefault(); goToPage(c.page); });
            if(comment?.authorId===uid && window.db._canWriteCommentScope(comment.articleId,comment.articleShareId)){row.append(makeButton(bi('ویرایش نظر','Edit comment'),'pencil',()=>window.sasPrompt({title:bi('ویرایش نظر','Edit comment'),value:comment.content,placeholder:comment.content},v=>{if(v?.trim()&&window.db.editComment(comment.id,v))redrawMarks();})),makeButton(bi('حذف نظر','Delete comment'),'trash',()=>window.sasConfirm({title:bi('حذف نظر','Delete comment'),message:bi('نظر حذف شود؟','Remove comment?'),danger:true},ok=>{if(ok&&window.db.deleteComment(comment.id))redrawMarks();})));}cmList.appendChild(row);
        });
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', () => { boot().catch(e=>{fail("boot",e);}); bindSelectionTools(); });
    } else {
        boot().catch(e=>{fail("boot",e);}); bindSelectionTools();
    }
})();
