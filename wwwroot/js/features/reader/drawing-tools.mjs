/** FR-36: pointer-based ink, marker and eraser tools. */
import { bi, canvas, container, pointRotate, readerState, svgNS } from './state.mjs?v=1.4.2';
import { allowed } from './document-loader.mjs?v=1.4.2';
import { clearTextSelection, commitText, editPageText, syncTextSelection } from './text-editor.mjs?v=1.4.2';
import { addMark, removeMark } from './annotations.mjs?v=1.4.2';
import { toast } from './ui.mjs?v=1.4.2';
import { selectedStyle } from './toolbar.mjs?v=1.4.2';

export function svgMark(parent, style, points, angle = readerState.rotation) { const svg = document.createElementNS(svgNS, 'svg'); const w = parent.clientWidth || parseFloat(canvas.style.width) || 600, h = parent.clientHeight || parseFloat(canvas.style.height) || 800; svg.setAttribute('viewBox', `0 0 ${w} ${h}`); svg.setAttribute('preserveAspectRatio', 'none'); svg.classList.add('rc3-ink-svg'); const path = document.createElementNS(svgNS, 'polyline'); path.setAttribute('points', points.map(p => { const q = pointRotate(p, angle); return `${q.x * w},${q.y * h}`; }).join(' ')); path.setAttribute('fill', 'none'); path.setAttribute('stroke', style.color); path.setAttribute('stroke-width', style.width * (angle % 180 ? h : w)); path.setAttribute('stroke-opacity', style.opacity); path.setAttribute('stroke-linecap', 'round'); path.setAttribute('stroke-linejoin', 'round'); svg.append(path); parent.append(svg); return svg; }

export function markAt(e) { const host = e.target.closest('.pdf-stage,.rc3-page-preview') || e.target.closest('.rc3-page-slot')?.querySelector('.pdf-stage,.rc3-page-preview'), c = host?.querySelector('canvas'); if (!c || !readerState.currentStudy || !allowed())
        return null; const b = c.getBoundingClientRect(), p = pointRotate({ x: (e.clientX - b.left) / b.width, y: (e.clientY - b.top) / b.height }, (360 - readerState.rotation) % 360), page = Number(host.closest('.rc3-page-slot')?.dataset.page) || readerState.currentPageNum; const near = (a, b) => Math.hypot(a.x - b.x, a.y - b.y); return window.db.getStudyAnnotations(readerState.currentStudy.id).filter(a => a.type === 'Highlight' && a.page === page).reverse().find(a => { const st = a.anchorJson.style; if (st?.points)
        return st.points.some(q => near(q, p) < Math.max(.012, st.width * .8)); return a.anchorJson.rects.some(r => p.x >= r.x - .008 && p.x <= r.x + r.width + .008 && p.y >= r.y - .008 && p.y <= r.y + r.height + .008); }); }

export function bindFreeDrawing() {
        const clamp = v => Math.min(.9999, Math.max(0, v));
        const pos = (e, c) => { const b = c.getBoundingClientRect(); return pointRotate({ x: clamp((e.clientX - b.left) / b.width), y: clamp((e.clientY - b.top) / b.height) }, (360 - readerState.rotation) % 360); };
        container.addEventListener('pointerdown', e => {
            if (!allowed() || !readerState.readyForActions || e.button !== 0 || e.target.closest('button'))
                return;
            const annotationTarget = e.target.closest('[data-text-mark-id]');
            if (!annotationTarget)
                clearTextSelection();
            if (!['ink', 'marker', 'text', 'erase'].includes(readerState.tool) && !(readerState.tool === 'select' && annotationTarget))
                return;
            const host = e.target.closest('.pdf-stage,.rc3-page-preview') || e.target.closest('.rc3-page-slot')?.querySelector('.pdf-stage,.rc3-page-preview');
            const c = host?.querySelector('canvas');
            if (!c)
                return;
            e.preventDefault();
            const page = Number(host.closest('.rc3-page-slot')?.dataset.page) || readerState.currentPageNum, p = pos(e, c);
            if (readerState.tool === 'erase') {
                const hit = markAt(e);
                if (hit)
                    removeMark(hit.id);
                return;
            }
            if (!readerState.currentStudy) {
                toast('warning', bi('ابتدا مطالعه را اضافه کنید.', 'Add to studies first.'));
                return;
            }
            if (readerState.tool === 'text' || annotationTarget) {
                const existing = annotationTarget ? window.db.getStudyAnnotations(readerState.currentStudy.id).find(a => a.id === Number(annotationTarget.dataset.textMarkId)) : markAt(e);
                if (existing?.anchorJson?.style?.tool === 'text') {
                    const node = annotationTarget || host.parentElement.querySelector('[data-text-mark-id="' + existing.id + '"]') || host.querySelector('[data-text-mark-id="' + existing.id + '"]');
                    node?.classList.add('rc103-text-selected');
                    readerState.gesture = { id: e.pointerId, textRecord: existing, start: p, clientX: e.clientX, clientY: e.clientY, page, host, c, node };
                    container.setPointerCapture(e.pointerId);
                }
                else
                    editPageText(host, c, p, page, e.clientX, e.clientY);
                return;
            }
            readerState.gesture = { id: e.pointerId, points: [p], style: selectedStyle(), page, host, c };
            container.setPointerCapture(e.pointerId);
        });
        container.addEventListener('pointermove', e => { if (readerState.tool === 'erase' && e.buttons === 1 && allowed()) {
            const hit = markAt(e);
            if (hit)
                removeMark(hit.id);
            return;
        } if (!readerState.gesture || readerState.gesture.id !== e.pointerId)
            return; const p = pos(e, readerState.gesture.c); if (readerState.gesture.textRecord) {
            readerState.gesture.end = p;
            if (readerState.gesture.node)
                readerState.gesture.node.style.setProperty('translate', `${e.clientX - readerState.gesture.clientX}px ${e.clientY - readerState.gesture.clientY}px`);
            return;
        } const last = readerState.gesture.points.at(-1); if (Math.hypot(p.x - last.x, p.y - last.y) < .001 || readerState.gesture.points.length >= 4000)
            return; readerState.gesture.points.push(p); readerState.preview?.remove(); readerState.preview = svgMark(readerState.gesture.host, readerState.gesture.style, readerState.gesture.points); });
        function finish(e, cancel = false) { if (!readerState.gesture || readerState.gesture.id !== e.pointerId)
            return; const g = readerState.gesture; readerState.gesture = null; readerState.preview?.remove(); readerState.preview = null; if (g.node) {
            g.node.style.removeProperty('translate');
            g.node.classList.remove('rc103-text-selected');
        } if (cancel)
            return; if (g.textRecord) {
            const old = g.textRecord.anchorJson.rects[0], end = g.end || g.start, dx = end.x - g.start.x, dy = end.y - g.start.y;
            readerState.selectedTextId = g.textRecord.id;
            if (Math.hypot(dx, dy) < .004) {
                syncTextSelection();
                return;
            }
            const rect = { ...old, x: Math.max(0, Math.min(1 - old.width, old.x + dx)), y: Math.max(0, Math.min(1 - old.height, old.y + dy)) };
            commitText(g.textRecord, g.textRecord.anchorJson.style, rect);
            return;
        } if (g.points.length < 2) {
            const p = g.points[0];
            g.points.push({ x: Math.min(1, p.x + .001), y: p.y });
        } const xs = g.points.map(p => p.x), ys = g.points.map(p => p.y), pad = g.style.width / 2; const x = Math.max(0, Math.min(...xs) - pad), y = Math.max(0, Math.min(...ys) - pad); const rect = { x, y, width: Math.min(1 - x, Math.max(...xs) - x + pad), height: Math.min(1 - y, Math.max(...ys) - y + pad) }; addMark({ selectedText: g.style.tool === 'ink' ? '[Ink]' : '[Marker]', rects: [rect], coordinateSystem: 'page-normalized-top-left-v1' }, { ...g.style, points: g.points }, g.page); }
        container.addEventListener('dblclick', e => { const n = e.target.closest('[data-text-mark-id]'); if (!n || !allowed())
            return; const record = window.db.getStudyAnnotations(readerState.currentStudy.id).find(a => a.id === Number(n.dataset.textMarkId)); const host = n.closest('.pdf-stage,.rc3-page-slot'), c = host?.querySelector('canvas'); if (record && c) {
            e.preventDefault();
            editPageText(host, c, record.anchorJson.rects[0], record.page, e.clientX, e.clientY, record);
        } });
        container.addEventListener('scroll', () => { document.getElementById('readerTextActions')?.remove();document.querySelectorAll('.reader-text-resize').forEach(n=>n.remove()); }, { passive: true });
        container.addEventListener('pointerup', e => finish(e));
        container.addEventListener('pointercancel', e => finish(e, true));
    }
