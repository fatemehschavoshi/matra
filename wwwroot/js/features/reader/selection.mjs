/** FR-35 / FR-36 / FR-38: text selection and clipboard interaction. */
import { bi, colors, container, readerState, stage, styles } from './state.mjs?v=1.4.2';
import { transformRect } from './geometry.mjs?v=1.4.2';
import { allowed } from './document-loader.mjs?v=1.4.2';
import { makeButton, swatch, toast } from './ui.mjs?v=1.4.2';
import { clearTextSelection } from './text-editor.mjs?v=1.4.2';
import { addMark } from './annotations.mjs?v=1.4.2';
import { selectedStyle, syncSettings } from './toolbar.mjs?v=1.4.2';
import { openAnchoredComment } from './comments.mjs?v=1.4.2';

export function captureSelection() {
        const sel = window.getSelection();
        if (!sel || sel.isCollapsed || !sel.rangeCount)
            return null;
        const range = sel.getRangeAt(0), element = n => n.nodeType === 3 ? n.parentElement : n;
        const layer = element(range.startContainer)?.closest('.pdf-text-layer');
        if (!layer || !container.contains(layer) || !layer.contains(element(range.endContainer)))
            return null;
        const host = layer.closest('.pdf-stage,.rc3-page-preview') || stage, c = host.querySelector('canvas');
        if (!c)
            return null;
        const bounds = c.getBoundingClientRect(), clamp = v => Math.min(1, Math.max(0, v));
        if (!bounds.width || !bounds.height)
            return null;
        const rects = Array.from(range.getClientRects()).filter(r => r.width > 0 && r.height > 0).map(r => { const x = clamp((r.left - bounds.left) / bounds.width), y = clamp((r.top - bounds.top) / bounds.height); return { x, y, width: clamp((r.right - bounds.left) / bounds.width) - x, height: clamp((r.bottom - bounds.top) / bounds.height) - y }; }).filter(r => r.width > .00001 && r.height > .00001);
        const text = sel.toString();
        if (!rects.length || !text.trim())
            return null;
        const result = { selectedText: text, rects: rects.map(r => transformRect(r, (360 - readerState.rotation) % 360)), coordinateSystem: 'page-normalized-top-left-v1' };
        Object.defineProperty(result, 'page', { value: Number(host.closest('.rc3-page-slot')?.dataset.page) || readerState.currentPageNum, enumerable: false });
        return result;
    }

export function clearSelection() { readerState.selectWholeDocument = false; readerState.selectionAnchor = null; document.getElementById('rc4MarkMenu')?.remove(); window.getSelection()?.removeAllRanges(); document.getElementById('selectionTip').style.display = 'none'; }

export function showTip(x, y, context = false) { const tip = document.getElementById('selectionTip'); tip.classList.toggle('rc101-context', context); tip.style.display = 'flex'; const w = tip.offsetWidth, h = tip.offsetHeight; tip.style.left = Math.max(8, Math.min(x, innerWidth - w - 8)) + 'px'; tip.style.top = Math.max(8, Math.min(context ? y : y - h - 9, innerHeight - h - 8)) + 'px'; }

export async function copySelection() { const a = captureSelection() || readerState.selectionAnchor; if (!a || !allowed())
        return; try {
        await navigator.clipboard.writeText(a.selectedText);
    }
    catch (e) {
        const field = document.createElement('textarea');
        field.value = a.selectedText;
        field.style.cssText = 'position:fixed;left:0;top:0;opacity:0';
        document.body.append(field);
        field.select();
        const ok = document.execCommand('copy');
        field.remove();
        if (!ok) {
            toast('warning', bi('برای کپی Ctrl+C را بزنید.', 'Press Ctrl+C to copy.'));
            return;
        }
    } toast('success', bi('متن کپی شد.', 'Text copied.')); clearSelection(); }

export function bindSelectionTools() {
        document.addEventListener('copy', e => { if (e.target?.closest?.('input,textarea,[contenteditable]'))
            return; if (!allowed())
            return; const sel = window.getSelection(); if (readerState.selectWholeDocument) {
            e.clipboardData.setData('text/plain', window.__matraAllPdfText || '');
            e.preventDefault();
        }
        else if (sel && !sel.isCollapsed && container.contains(sel.anchorNode) && container.contains(sel.focusNode)) {
            e.clipboardData.setData('text/plain', sel.toString());
            e.preventDefault();
        } });
        document.addEventListener('pointerdown', e => { if (!e.target.closest('#readerTextActions,.rc102-editor,.reader-text-resize')) {
            readerState.selectWholeDocument = false;
            if (!e.target.closest('[data-text-mark-id]'))
                clearTextSelection();
        } }, { capture: true });
        const tip = document.getElementById('selectionTip');
        document.body.append(tip);
        tip.classList.add('rc4-selection-menu');
        tip.setAttribute('role', 'group');
        tip.setAttribute('aria-label', bi('ابزار متن انتخاب‌شده', 'Selected text tools'));
        tip.replaceChildren();
        const copy = makeButton(bi('کپی', 'Copy'), 'copy', copySelection);
        copy.id = 'copySelBtn';
        tip.append(copy);
        const hl = makeButton(bi('هایلایت', 'Highlight'), 'highlighter', () => { const a = captureSelection() || readerState.selectionAnchor; if (a && addMark(a, selectedStyle('highlight')))
            clearSelection(); });
        hl.id = 'highlightSelBtn';
        tip.append(hl);
        const palette = document.createElement('div');
        palette.className = 'rc4-quick-palette';
        for (const c of colors.slice(0, 7)) {
            const b = swatch(c, () => { const a = captureSelection() || readerState.selectionAnchor; styles.highlight.color = c; syncSettings(); if (a && addMark(a, selectedStyle('highlight')))
                clearSelection(); });
            palette.append(b);
        }
        tip.append(palette);
        for (const [id, label, icon, action] of [['underlineSelBtn', bi('زیرخط', 'Underline'), 'type-underline', a => addMark(a, selectedStyle('underline'))], ['commentSelBtn', bi('افزودن نظر', 'Add comment'), 'chat-left-text', a => openAnchoredComment(a)]]) {
            const b = makeButton(label, icon, () => { const a = captureSelection() || readerState.selectionAnchor; if (a) {
                action(a);
                clearSelection();
            } });
            b.id = id;
            tip.append(b);
        }
        tip.addEventListener('pointerdown', e => e.preventDefault());
        container.addEventListener('pointerdown', e => { if (e.target.closest('.pdf-text-layer') && ['select', 'highlight', 'underline', 'strike', 'comment'].includes(readerState.tool)) {
            readerState.pointerSelecting = true;
            tip.style.display = 'none';
        } });
        document.addEventListener('pointerup', () => { if (!readerState.pointerSelecting)
            return; readerState.pointerSelecting = false; const a = captureSelection(); if (a && ['highlight', 'underline', 'strike'].includes(readerState.tool)) {
            if (addMark(a, selectedStyle()))
                clearSelection();
        }
        else if (a && readerState.tool === 'comment') {
            openAnchoredComment(a);
            clearSelection();
        }
        else if (a) {
            readerState.selectionAnchor = a;
            const r = window.getSelection().getRangeAt(0).getBoundingClientRect();
            showTip(r.left, r.top);
        } });
        document.addEventListener('selectionchange', () => { if (readerState.pointerSelecting)
            return; readerState.selectionAnchor = allowed() && readerState.readyForActions ? captureSelection() : null; if (!readerState.selectionAnchor) {
            tip.style.display = 'none';
            return;
        } const r = window.getSelection().getRangeAt(0).getBoundingClientRect(); showTip(r.left, r.top); });
        container.addEventListener('scroll', () => { tip.style.display = 'none'; }, { passive: true });
    }
