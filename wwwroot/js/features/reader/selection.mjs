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
        // FR-36 / FR-38: explicit annotation mode supports finger and pen drags.
        // Native mobile selection is asynchronous and pointerup alone is insufficient.
        const markTools = ['highlight', 'underline', 'strike', 'comment'];
        let touchRange = null;
        function caretAt(x, y, layer) {
            const caret = document.caretPositionFromPoint?.(x, y);
            const r = caret ? null : document.caretRangeFromPoint?.(x, y);
            const node = caret?.offsetNode || r?.startContainer;
            const offset = caret?.offset ?? r?.startOffset;
            if (node?.nodeType === Node.TEXT_NODE && layer.contains(node)) return { node, offset };
            // Some engines return the layer rather than its transparent PDF.js span.
            // Resolve the nearest actual glyph boundary on this same page.
            let best = null, distance = Infinity;
            for (const span of layer.querySelectorAll('span')) {
                if (span.firstChild?.nodeType !== Node.TEXT_NODE || !span.firstChild.length) continue;
                const b = span.getBoundingClientRect();
                if (!b.width || !b.height) continue;
                const dx = Math.max(b.left - x, 0, x - b.right), dy = Math.max(b.top - y, 0, y - b.bottom);
                const d = Math.hypot(dx, dy * 2);
                if (d < distance) { distance = d; best = span; }
            }
            if (!best || distance > 28) return null;
            const n = best.firstChild, glyph = document.createRange();
            let closest = 0, gap = Infinity;
            for (let i = 0; i <= n.length; i++) {
                glyph.setStart(n, i); glyph.collapse(true);
                const b = glyph.getBoundingClientRect();
                const d = Math.hypot(b.left - x, Math.max(b.top - y, 0, y - b.bottom) * 2);
                if (d < gap) { gap = d; closest = i; }
            }
            return { node: n, offset: closest };
        }
        function updateTouchRange(e) {
            const g = touchRange;
            if (!g || g.id !== e.pointerId) return;
            if (Math.hypot(e.clientX - g.x, e.clientY - g.y) > 5) g.moved = true;
            if (!g.moved) return;
            const end = caretAt(e.clientX, e.clientY, g.layer);
            if (!end) return;
            const sel = window.getSelection();
            if (!sel) return;
            if (sel.setBaseAndExtent) sel.setBaseAndExtent(g.start.node, g.start.offset, end.node, end.offset);
            else {
                const a = document.createRange(), b = document.createRange();
                a.setStart(g.start.node, g.start.offset); a.collapse(true);
                b.setStart(end.node, end.offset); b.collapse(true);
                const range = document.createRange(), forward = a.compareBoundaryPoints(Range.START_TO_START, b) <= 0;
                const first = forward ? g.start : end, last = forward ? end : g.start;
                range.setStart(first.node, first.offset); range.setEnd(last.node, last.offset);
                sel.removeAllRanges(); sel.addRange(range);
            }
        }
        function finishSelection(a, tool) {
            if (a && ['highlight', 'underline', 'strike'].includes(tool)) {
                if (addMark(a, selectedStyle(tool))) clearSelection();
            } else if (a && tool === 'comment') {
                openAnchoredComment(a); clearSelection();
            } else if (a) {
                readerState.selectionAnchor = a;
                const r = window.getSelection().getRangeAt(0).getBoundingClientRect();
                showTip(r.left, r.top);
            }
        }
        container.addEventListener('pointerdown', e => {
            const layer = e.target.closest('.pdf-text-layer');
            if (!layer || !['select', ...markTools].includes(readerState.tool) || !allowed() || !readerState.readyForActions) return;
            if (e.pointerType !== 'mouse') {
                if (!markTools.includes(readerState.tool) || !e.isPrimary) return; // Select keeps native scrolling/long-press.
                const start = caretAt(e.clientX, e.clientY, layer);
                if (!start) return;
                e.preventDefault(); clearSelection();
                touchRange = { id: e.pointerId, layer, start, x: e.clientX, y: e.clientY, tool: readerState.tool, moved: false };
                container.setPointerCapture(e.pointerId);
            }
            readerState.pointerSelecting = true;
            tip.style.display = 'none';
        });
        container.addEventListener('pointermove', e => {
            if (touchRange?.id !== e.pointerId) return;
            e.preventDefault(); updateTouchRange(e);
        });
        document.addEventListener('pointerup', e => {
            if (touchRange) {
                if (touchRange.id !== e.pointerId) return;
                updateTouchRange(e);
                const g = touchRange; touchRange = null; readerState.pointerSelecting = false;
                const a = g.moved ? captureSelection() : null;
                if (allowed() && g.tool === readerState.tool && a) finishSelection(a, g.tool);
                else clearSelection();
                return;
            }
            if (!readerState.pointerSelecting) return;
            readerState.pointerSelecting = false;
            finishSelection(captureSelection(), readerState.tool);
        });
        function cancelSelection(e) {
            if (touchRange && touchRange.id !== e.pointerId) return;
            if (touchRange) { touchRange = null; clearSelection(); }
            readerState.pointerSelecting = false;
        }
        document.addEventListener('pointercancel', cancelSelection);
        container.addEventListener('lostpointercapture', e => { if (touchRange) cancelSelection(e); });
        document.addEventListener('selectionchange', () => {
            if (readerState.pointerSelecting) return;
            readerState.selectionAnchor = allowed() && readerState.readyForActions ? captureSelection() : null;
            if (!readerState.selectionAnchor) { tip.style.display = 'none'; return; }
            const r = window.getSelection().getRangeAt(0).getBoundingClientRect(); showTip(r.left, r.top);
        });
        container.addEventListener('scroll', () => { tip.style.display = 'none'; }, { passive: true });
    }
