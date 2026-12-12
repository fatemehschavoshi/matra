/** FR-36: text marks, independent geometry, selection and resize. */
import { measureTextMark, textGeometry } from './text-layout.mjs?v=1.4.2';
import { bi, container, pointRotate, readerState } from './state.mjs?v=1.4.2';
import { transformRect } from './geometry.mjs?v=1.4.2';
import { makeButton, toast } from './ui.mjs?v=1.4.2';
import { addMark, redrawMarks, removeMark } from './annotations.mjs?v=1.4.2';
import { allowed } from './document-loader.mjs?v=1.4.2';
import { selectedStyle } from './toolbar.mjs?v=1.4.2';
import { localEditor } from './editor.mjs?v=1.4.2';

export function paintTextMark(el, style, raw, width, height) {
        const w = readerState.rotation % 180 ? height : width, h = readerState.rotation % 180 ? width : height;
        const layout = measureTextMark(style.text, style, raw, w, h);
        // Keep the unrotated text box and rotate it with the PDF around its centre.
        const r = transformRect(raw, readerState.rotation);
        el.style.left = ((r.x + r.width / 2) * width - raw.width * w / 2) + 'px';
        el.style.top = ((r.y + r.height / 2) * height - raw.height * h / 2) + 'px';
        el.style.width = raw.width * w + 'px';
        el.style.height = raw.height * h + 'px';
        el.style.transform = readerState.rotation ? `rotate(${readerState.rotation}deg)` : 'none';
        el.style.fontSize = layout.font + 'px';
        el.style.whiteSpace = 'pre';
        el.textContent = layout.lines.join('\n');
    }

export function commitText(record, style, rect) {
        const before = structuredClone(record), updated = window.db.updatePdfTextAnnotation(record.id, style, rect, record.rowVersion);
        if (!updated) {
            toast('warning', bi('تغییر ذخیره نشد؛ دوباره تلاش کنید.', 'Could not save the change. Try again.'));
            return false;
        }
        readerState.undoStack.push({ action: 'update', record: before, after: structuredClone(updated), version: updated.rowVersion });
        readerState.redoStack = [];
        redrawMarks();
        return true;
    }

export function textModeKey(record) { return 'matra_text_single:' + window.db.getCurrentUserId() + ':' + record.id + ':' + record.createdAt; }

export function isSingleLine(record) { try { return localStorage.getItem(textModeKey(record)) === '1'; } catch { return false; } }

export function setSingleLine(record, value) { try { localStorage.setItem(textModeKey(record),value?'1':'0'); } catch {} }

export function singleLineGeometry(style,rect,w,h,expand=false) {
        const text=style.text.replace(/\s*\n\s*/g,' '), next={...style,text};
        const max=1-rect.x, available=expand?max:Math.min(max,rect.width);
        let natural=measureTextMark(text,next,{...rect,width:available},w,h).naturalWidth;
        if(natural>available){next.width=Math.max(.001,next.width*(available/natural)*.985);natural=measureTextMark(text,next,{...rect,width:available},w,h).naturalWidth;}
        if(natural>available) return null;
        const geometry=textGeometry(next,{...rect,width:expand?Math.min(max,Math.max(rect.width,natural)):available},w,h);
        return geometry?{style:next,rect:geometry}:null;
    }

export function clearTextSelection() { readerState.selectedTextId = null; syncTextSelection(); }

export function syncTextSelection() {
        document.getElementById('readerTextActions')?.remove();
        container.querySelectorAll('.rc103-text-selected').forEach(n => n.classList.remove('rc103-text-selected'));
        document.querySelectorAll('.reader-text-resize').forEach(n=>n.remove());
        if (!readerState.selectedTextId || !allowed() || !readerState.currentStudy)
            return;
        const record = window.db.getStudyAnnotations(readerState.currentStudy.id).find(a => a.id === readerState.selectedTextId && a.anchorJson?.style?.tool === 'text');
        const node = container.querySelector('[data-text-mark-id="' + readerState.selectedTextId + '"]');
        if (!record || !node)
            return;
        node.classList.add('rc103-text-selected');
        const host = node.closest('.pdf-stage,.rc3-page-slot'), c = host?.querySelector('canvas');
        if (!c)
            return;
        const bar = document.createElement('div');
        bar.id = 'readerTextActions';
        bar.className = 'reader-text-actions';
        bar.setAttribute('role', 'group');
        bar.setAttribute('aria-label', bi('ویرایش متن انتخابی', 'Selected text tools'));
        const st = record.anchorJson.style, rect = record.anchorJson.rects[0];
        const box = c.getBoundingClientRect();
        const w = readerState.rotation % 180 ? box.height : box.width, h = readerState.rotation % 180 ? box.width : box.height;
        const pageWidth = w / readerState.scale;
        const alter = (patch, newRect = rect) => {
            const next = { ...st, ...patch };
            if(isSingleLine(record)){const result=singleLineGeometry(next,newRect,w,h,patch.width!==undefined);if(!result){toast('warning',bi('متن در یک خط جا نمی‌شود.','Text cannot fit on one line.'));return false;}return commitText(record,result.style,result.rect);}
            const geometry = textGeometry(next, newRect, w, h);
            if (!geometry) { toast('warning', bi('متن در صفحه جا نمی‌شود.', 'Text does not fit on the page.')); return false; }
            return commitText(record, next, geometry);
        };
        const setPoints = value => alter({ width: Math.max(.001, Math.min(.05, value / (2 * pageWidth))) });
        const points = st.width * pageWidth * 2;
        const resize = factor => setPoints(points * factor);
        const font = document.createElement('input');
        font.type = 'number'; font.step = '.5'; font.min = Math.ceil(.002 * pageWidth * 10) / 10;
        font.max = Math.floor(.1 * pageWidth * 10) / 10;
        font.value = Number(points.toFixed(1)); font.className = 'reader-text-size';
        font.title = bi('اندازه فونت (pt)', 'Font size (pt)'); font.setAttribute('aria-label', font.title);
        font.onchange = () => { if (Number.isFinite(font.valueAsNumber) && font.valueAsNumber > 0) setPoints(font.valueAsNumber); else font.value = Number(points.toFixed(1)); };
        const unit = document.createElement('span'); unit.textContent = 'pt';
        const widthControl = makeButton(bi('عرض کادر متن', 'Text box width'), 'arrows-expand', () => {
            const d = document.createElement('dialog'); d.className = 'rc103-style-dialog';
            const heading = document.createElement('h3'); heading.textContent = bi('عرض کادر متن', 'Text box width');
            const label = document.createElement('label'); label.textContent = bi('درصد عرض صفحه', 'Percent of page width');
            const range = document.createElement('input'); range.type = 'range'; range.min = '1'; range.max = String(Math.floor((1-rect.x)*100)); range.value = String(rect.width*100); range.step = '1'; label.append(range);
            const save = makeButton(bi('ذخیره', 'Save'), 'check', () => { if (alter({}, {...rect, width:Number(range.value)/100})) d.close(); });
            const cancel = makeButton(bi('انصراف', 'Cancel'), 'x', () => d.close());
            d.append(heading,label,save,cancel); document.body.append(d); d.addEventListener('close',()=>d.remove()); d.showModal();
        });
        const fitLine = makeButton(bi('حالت تک‌خطی / چندخطی', 'Fit on one line'), 'text-paragraph', () => {
            if(isSingleLine(record)){setSingleLine(record,false);syncTextSelection();return;}
            const result=singleLineGeometry(st,rect,w,h,true);
            if(!result){toast('warning',bi('متن در یک خط جا نمی‌شود.','Text cannot fit on one line.'));return;}
            setSingleLine(record,true);if(!commitText(record,result.style,result.rect))setSingleLine(record,false);
        });
        fitLine.setAttribute('aria-pressed',String(isSingleLine(record)));
        for(const edge of ['start','end']){
            const handle=document.createElement('span');handle.className='reader-text-resize';handle.dataset.edge=edge;handle.setAttribute('aria-hidden','true');document.body.append(handle);
            const markBox=node.getBoundingClientRect(),start=edge==='start',reverse=readerState.rotation===180||readerState.rotation===270;
            handle.style.left=((readerState.rotation%180?markBox.left+markBox.width/2:((start!==reverse)?markBox.left:markBox.right)))+'px';
            handle.style.top=((readerState.rotation%180?((start!==reverse)?markBox.top:markBox.bottom):markBox.top+markBox.height/2))+'px';
            handle.style.cursor=readerState.rotation%180?'ns-resize':'ew-resize';
            handle.addEventListener('pointerdown',e=>{
                if(e.button!==0)return;e.preventDefault();e.stopPropagation();handle.setPointerCapture(e.pointerId);
                const initial={x:e.clientX,y:e.clientY};let nextRect={...rect};
                const move=ev=>{const dx=ev.clientX-initial.x,dy=ev.clientY-initial.y;const delta=(readerState.rotation===90?dy:readerState.rotation===180?-dx:readerState.rotation===270?-dy:dx)/w;
                    if(edge==='end')nextRect={...rect,width:Math.max(.01,Math.min(1-rect.x,rect.width+delta))};
                    else {const x=Math.max(0,Math.min(rect.x+rect.width-.01,rect.x+delta));nextRect={...rect,x,width:rect.x+rect.width-x};}
                    node.style.width=nextRect.width*w+'px';};
                const cleanup=()=>{handle.removeEventListener('pointermove',move);handle.removeEventListener('pointerup',finish);handle.removeEventListener('pointercancel',cancel);};
                const cancel=()=>{cleanup();redrawMarks();};const finish=()=>{cleanup();if(!alter({},nextRect))redrawMarks();};
                handle.addEventListener('pointermove',move);handle.addEventListener('pointerup',finish);handle.addEventListener('pointercancel',cancel);
            });
        }
        const color = document.createElement('input');
        color.type = 'color';
        color.value = st.color;
        color.title = bi('رنگ متن', 'Text color');
        color.setAttribute('aria-label', color.title);
        color.onchange = () => alter({ color: color.value });
        const minus = makeButton(bi('کوچک کردن متن', 'Decrease text size'), 'dash', () => resize(.85));
        const plus = makeButton(bi('بزرگ کردن متن', 'Increase text size'), 'plus', () => resize(1.18));
        const edit = makeButton(bi('ویرایش متن', 'Edit text'), 'pencil', () => { const b = node.getBoundingClientRect(); editPageText(host, c, rect, record.page, b.left, b.top, record); });
        const remove = makeButton(bi('حذف متن', 'Delete text'), 'trash', () => { if (removeMark(record.id))
            clearTextSelection(); });
        bar.append(minus, font, unit, plus, color, widthControl, fitLine, edit, remove);
        document.body.append(bar);
        const b = node.getBoundingClientRect();
        bar.style.left = Math.max(8, Math.min(b.left, innerWidth - bar.offsetWidth - 8)) + 'px';
        bar.style.top = Math.max(8, Math.min(b.top - bar.offsetHeight - 8, innerHeight - bar.offsetHeight - 8)) + 'px';
    }

export function editPageText(host, c, p, page, clientX, clientY, record = null) {
        const style = record?.anchorJson.style || selectedStyle('text');
        const b = c.getBoundingClientRect(), display = pointRotate(p, readerState.rotation);
        localEditor({ title: bi('متن روی صفحه', 'Page text'), value: style.text || '', inline: true, x: b.left + display.x * b.width, y: b.top + display.y * b.height, style, save: v => {
                const originalW = readerState.rotation % 180 ? b.height : b.width, originalH = readerState.rotation % 180 ? b.width : b.height;
                const next = { ...style, text: v };
                const maxW = Math.max(.001, 1 - p.x);
                const natural = measureTextMark(v, next, {width:maxW}, originalW, originalH).naturalWidth;
                const w = record ? Math.min(maxW, Math.max(record.anchorJson.rects[0].width, natural)) : Math.min(maxW, Math.max(.015,natural));
                const rect = textGeometry(next, { x:p.x, y:p.y, width:w }, originalW, originalH);
                if (!rect) { toast('warning', bi('متن بیش از فضای صفحه است.', 'Text exceeds the available page space.')); return false; }
                if (record) {
                    if(isSingleLine(record)){const result=singleLineGeometry(next,rect,originalW,originalH,true);return !!result&&commitText(record,result.style,result.rect);}
                    return commitText(record, next, rect);
                }
                return !!addMark({ selectedText: v, rects: [rect], coordinateSystem: 'page-normalized-top-left-v1' }, { ...style, text: v }, page);
            } });
    }
