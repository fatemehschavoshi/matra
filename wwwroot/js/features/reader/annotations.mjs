/** FR-36 / BR-18: private marks and undo/redo history. */
import { bi, colors, readerState, stage } from './state.mjs?v=1.4.2';
import { allowed } from './document-loader.mjs?v=1.4.2';
import { makeButton, swatch, toast } from './ui.mjs?v=1.4.2';
import { drawHighlightsForPage } from './page-renderer.mjs?v=1.4.2';
import { renderPanel } from './study-panel.mjs?v=1.4.2';
import { pagePreviewOverlay } from './page-layout.mjs?v=1.4.2';
import { syncTextSelection } from './text-editor.mjs?v=1.4.2';
import { selectedStyle } from './toolbar.mjs?v=1.4.2';

export function addMark(anchor, style, page = anchor.page || readerState.currentPageNum) {
        if (!allowed() || !readerState.readyForActions || !readerState.currentStudy) {
            toast('warning', bi('ابتدا مقاله را به فهرست مطالعه اضافه کنید.', 'Add the article to your study list first.'));
            return null;
        }
        try {
            const record = window.db.addPdfAnnotation({ articleId: readerState.currentArticle.id, userStudyId: readerState.currentStudy.id, page, type: 'Highlight', anchorJson: { ...anchor, style } });
            if (!record)
                throw Error('denied');
            readerState.undoStack.push({ action: 'add', record: structuredClone(record) });
            readerState.redoStack = [];
            redrawMarks();
            return record;
        }
        catch (e) {
            toast('danger', bi('نشانه ذخیره نشد؛ دسترسی یا نسخه داده را بررسی کنید.', 'Mark not saved; check access or data version.'));
            return null;
        }
    }

export function redrawMarks() { syncHistoryButtons(); drawHighlightsForPage(readerState.currentPageNum); renderPanel(); if (readerState.pageStrip)
        for (const slot of readerState.stripSlots) {
            if (slot === stage.parentElement)
                continue;
            const c = slot.querySelector('canvas');
            slot.querySelector('.rc3-preview-overlay')?.remove();
            slot.querySelector('.rc6-comment-pins')?.remove();
            if (c)
                pagePreviewOverlay(slot, Number(slot.dataset.page), parseFloat(c.style.width), parseFloat(c.style.height));
        } syncTextSelection(); }

export function removeMark(id) { try {
        const rec = window.db.getStudyAnnotations(readerState.currentStudy?.id).find(x => x.id === id && x.type === 'Highlight');
        if (!rec || !allowed() || !window.db.removePdfAnnotation(id))
            return false;
        readerState.undoStack.push({ action: 'remove', record: structuredClone(rec) });
        readerState.redoStack = [];
        redrawMarks();
        return true;
    }
    catch (e) {
        toast('danger', bi('حذف انجام نشد.', 'Could not remove mark.'));
        return false;
    } }

export function syncHistoryButtons() { if (!readerState.toolBar)
        return; for (const [id, stack] of [['undo', readerState.undoStack], ['redo', readerState.redoStack]]) {
        const b = readerState.toolBar.querySelector('[data-history=' + id + ']');
        if (b)
            b.disabled = !readerState.readyForActions || !stack.length;
    } }

export function historyStep(redo) {
        const src = redo ? readerState.redoStack : readerState.undoStack, dst = redo ? readerState.undoStack : readerState.redoStack, op = src.at(-1);
        if (!op || !allowed())
            return;
        try {
            if (op.action === 'update') {
                const current = window.db.getStudyAnnotations(readerState.currentStudy.id).find(a => a.id === op.record.id);
                const desired = redo ? op.after : op.record;
                const expected = redo ? op.record : op.after;
                if (!current || JSON.stringify(current.anchorJson) !== JSON.stringify(expected.anchorJson))
                    throw Error('conflict');
                const updated = desired.anchorJson.style.tool === 'text' ? window.db.updatePdfTextAnnotation(current.id, desired.anchorJson.style, desired.anchorJson.rects[0], current.rowVersion) : window.db.updatePdfAnnotationStyle(current.id, desired.anchorJson.style, current.rowVersion);
                if (!updated)
                    throw Error('denied');
                op.version = updated.rowVersion;
                src.pop();
                dst.push(op);
                redrawMarks();
                return;
            }
            const erase = (op.action === 'add') !== redo;
            if (erase) {
                if (!window.db.removePdfAnnotation(op.record.id))
                    throw Error('denied');
            }
            else {
                const r = window.db.addPdfAnnotation(op.record);
                if (!r)
                    throw Error('denied');
                const previousId = op.record.id;
                op.record = structuredClone(r);
                if (previousId !== r.id) {
                    for (const h of [...readerState.undoStack, ...readerState.redoStack]) {
                        if (h.record?.id === previousId)
                            h.record.id = r.id;
                        if (h.after?.id === previousId)
                            h.after.id = r.id;
                    }
                    if (readerState.selectedTextId === previousId)
                        readerState.selectedTextId = r.id;
                }
            }
            src.pop();
            dst.push(op);
            redrawMarks();
        }
        catch (e) {
            toast('warning', bi('تغییر با نسخه فعلی داده سازگار نیست.', 'Change conflicts with the current data.'));
        }
    }

export function openMarkMenu(mark, x, y) { document.getElementById('rc4MarkMenu')?.remove(); const d = document.createElement('div'); d.id = 'rc4MarkMenu'; d.className = 'reader-selection-tip rc4-selection-menu'; const old = mark.anchorJson.style || selectedStyle('highlight'); const update = color => { try {
        if (allowed() && window.db.updatePdfAnnotationStyle(mark.id, { ...old, color }, mark.rowVersion))
            redrawMarks();
        else
            toast('warning', bi('نشانه تغییر کرده است.', 'Mark has changed.'));
    }
    finally {
        d.remove();
    } }; const palette = document.createElement('div'); palette.className = 'rc4-quick-palette'; for (const color of colors.slice(0, 7))
        palette.append(swatch(color, () => update(color))); d.append(palette, makeButton(bi('حذف', 'Remove'), 'trash', () => { removeMark(mark.id); d.remove(); })); document.body.append(d); d.style.left = Math.max(8, Math.min(x, innerWidth - d.offsetWidth - 8)) + 'px'; d.style.top = Math.max(8, Math.min(y, innerHeight - d.offsetHeight - 8)) + 'px'; }

export function editMarkAppearance(mark, trigger) {
        const old = mark.anchorJson.style || selectedStyle('highlight'), d = document.createElement('dialog');
        d.className = 'rc103-style-dialog';
        d.setAttribute('aria-label', bi('ویرایش ظاهر نشانه', 'Edit mark appearance'));
        const title = document.createElement('h3');
        title.textContent = bi('ویرایش ظاهر نشانه', 'Edit mark appearance');
        const color = document.createElement('input');
        color.type = 'color';
        color.value = old.color;
        const c = document.createElement('label');
        c.textContent = bi('رنگ', 'Color');
        c.append(color);
        const fields = [c];
        const draft = { ...old };
        for (const [key, fa, en, min, max, step] of [['opacity', 'شفافیت', 'Opacity', .1, 1, .05], ['width', 'اندازه / ضخامت', 'Size / thickness', .001, .05, .001]]) {
            const l = document.createElement('label');
            l.textContent = bi(fa, en);
            const inp = document.createElement('input');
            inp.type = 'range';
            inp.min = min;
            inp.max = max;
            inp.step = step;
            inp.value = old[key];
            inp.oninput = () => draft[key] = Number(inp.value);
            l.append(inp);
            fields.push(l);
        }
        const actions = document.createElement('div');
        actions.className = 'rc102-editor-actions';
        const cancel = makeButton(bi('انصراف', 'Cancel'), 'x', () => d.close());
        const ok = makeButton(bi('ذخیره', 'Save'), 'check', () => { draft.color = color.value; const before = structuredClone(mark), updated = window.db.updatePdfAnnotationStyle(mark.id, draft, mark.rowVersion); if (updated) {
            readerState.undoStack.push({ action: 'update', record: before, after: structuredClone(updated), version: updated.rowVersion });
            readerState.redoStack = [];
            d.close();
            redrawMarks();
        }
        else
            toast('warning', bi('ذخیره نشد؛ دوباره تلاش کنید.', 'Could not save; try again.')); });
        ok.classList.add('btn-primary');
        actions.append(cancel, ok);
        d.append(title, ...fields, actions);
        d.addEventListener('close', () => { d.remove(); trigger?.focus(); }, { once: true });
        document.body.append(d);
        d.showModal();
    }
