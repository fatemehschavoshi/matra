/** FR-34: continuous/spread layout, lazy previews and thumbnails. */
import { bi, canvas, container, readerState, stage } from './state.mjs?v=1.4.2';
import { allowed } from './document-loader.mjs?v=1.4.2';
import { svgMark } from './drawing-tools.mjs?v=1.4.2';
import { transformRect } from './geometry.mjs?v=1.4.2';
import { paintTextMark } from './text-editor.mjs?v=1.4.2';
import { renderCommentPins } from './comments.mjs?v=1.4.2';
import { fn } from './ui.mjs?v=1.4.2';
import { goToPage } from './navigation.mjs?v=1.4.2';
import { sizeTextLayer } from './page-renderer.mjs?v=1.4.2';

export function clearStrip() { clearTimeout(readerState.stripTimer); readerState.stripObserver?.disconnect(); readerState.stripObserver = null; readerState.stripGen++; if (readerState.pageStrip) {
        container.append(stage);
        readerState.pageStrip.remove();
        readerState.pageStrip = null;
    } readerState.stripSlots = []; readerState.stripSignature = ''; }

export function switchPageMode(mode) { if (!allowed() || !readerState.readyForActions || !['single', 'continuous', 'spread'].includes(mode))
        return; clearStrip(); readerState.pageMode = mode; const picker = document.getElementById('rc3PageMode'); if (picker)
        picker.value = mode; if (mode !== 'single') {
        buildStrip();
        activateSlot(readerState.currentPageNum, true);
    }
    else
        container.scrollTop = 0; }

export function pagePreviewOverlay(slot, num, width, height) { const overlay = document.createElement('div'); overlay.className = 'rc3-preview-overlay'; const marks = (readerState.currentStudy ? window.db.getStudyAnnotations(readerState.currentStudy.id).filter(a => a.type === 'Highlight' && a.page === num) : []).concat(window.db.getSharedPdfComments(readerState.currentArticle.id, window.db.getCurrentUserId()).filter(a => a.page === num)); for (const h of marks) {
        if (h.type === 'CommentAnchor')
            continue;
        const style = h.anchorJson?.style;
        if (style && ['ink', 'marker'].includes(style.tool)) {
            svgMark(overlay, style, style.points);
            continue;
        }
        for (const raw of h.anchorJson?.rects || []) {
            const r = transformRect(raw, readerState.rotation), el = document.createElement('span');
            el.style.cssText = `position:absolute;left:${r.x * 100}%;top:${r.y * 100}%;width:${r.width * 100}%;height:${r.height * 100}%;`;
            const color = h.type === 'CommentAnchor' ? '#429FC866' : style ? style.color + Math.round(style.opacity * 255).toString(16).padStart(2, '0') : '#D5A43C61';
            if (style?.tool === 'text') {
                el.classList.add('rc102-page-text');
                el.dataset.textMarkId = h.id;
                el.title = bi('برای جابه‌جایی بکشید؛ برای ویرایش دوبار کلیک کنید', 'Drag to move; double-click to edit');
                el.textContent = style.text;
                el.dir = 'auto';
                el.style.whiteSpace = 'pre-wrap';
                el.style.overflowWrap = 'anywhere';
                el.style.color = color;
                paintTextMark(el, style, raw, width, height);
            }
            else if (style?.tool === 'underline' || style?.tool === 'strike') {
                el.style.borderBottom = `${Math.max(1, style.width * width * .35)}px solid ${color}`;
                if (style.tool === 'strike') {
                    el.style.height = '0';
                    el.style.top = (r.y + r.height / 2) * 100 + '%';
                }
            }
            else
                el.style.background = color;
            overlay.append(el);
        }
    } slot.append(overlay); renderCommentPins(slot, num); }

export function buildStrip() {
        if (!readerState.pdfDoc || readerState.pageMode === 'single')
            return;
        clearStrip();
        readerState.pageStrip = document.createElement('div');
        readerState.pageStrip.className = 'rc3-page-strip' + (readerState.pageMode === 'spread' ? ' rc3-spread' : '');
        readerState.pageStrip.setAttribute('aria-label', bi('پیمایش صفحات؛ برای ویرایش هر صفحه آن را انتخاب کنید.', 'Scroll pages; select a page to edit.'));
        container.append(readerState.pageStrip);
        const gen = ++readerState.stripGen;
        readerState.stripSignature = `${readerState.scale}:${readerState.rotation}:${readerState.pageMode}`;
        const w = parseFloat(canvas.style.width) || 600, h = parseFloat(canvas.style.height) || 840;
        for (let i = 1; i <= readerState.pdfDoc.numPages; i++) {
            const slot = document.createElement('div');
            slot.className = 'rc3-page-slot';
            slot.dataset.page = i;
            slot.style.width = w + 'px';
            slot.style.minHeight = h + 'px';
            const b = document.createElement('div');
            b.className = 'rc3-page-preview';
            b.setAttribute('aria-label', bi('مطالعه و ویرایش صفحه ', 'Read and edit page ') + i);
            const cap = document.createElement('button');
            cap.type = 'button';
            cap.className = 'rc3-page-preview-caption';
            cap.textContent = bi('صفحه ', 'Page ') + fn(i);
            b.append(cap);
            cap.onclick = () => goToPage(i);
            slot.append(b);
            readerState.pageStrip.append(slot);
            readerState.stripSlots.push(slot);
        }
        if ('IntersectionObserver' in window) {
            readerState.stripObserver = new IntersectionObserver(entries => { for (const ent of entries) {
                const slot = ent.target;
                if (!ent.isIntersecting) {
                    if (slot !== stage.parentElement) {
                        slot.querySelector('.rc3-page-preview canvas')?.remove();
                        slot.querySelector('.rc3-page-preview .pdf-text-layer')?.remove();
                        slot.querySelector('.rc3-preview-overlay')?.remove();
                        slot.querySelector('.rc6-comment-pins')?.remove();
                    }
                    continue;
                }
                if (slot === stage.parentElement)
                    continue;
                renderPreview(slot, gen);
            } }, { root: container, rootMargin: '450px 300px' });
            for (const slot of readerState.stripSlots)
                readerState.stripObserver.observe(slot);
        }
        else
            for (const slot of readerState.stripSlots.slice(Math.max(0, readerState.currentPageNum - 3), readerState.currentPageNum + 3))
                renderPreview(slot, gen);
    }

export async function renderPreview(slot, gen) { if (slot.dataset.loading === '1' || slot.querySelector('canvas') || slot === stage.parentElement || !allowed())
        return; slot.dataset.loading = '1'; try {
        const num = Number(slot.dataset.page), p = await readerState.pdfDoc.getPage(num), v = p.getViewport({ scale: readerState.scale, rotation: (p.rotate + readerState.rotation) % 360 });
        const ratio = Math.min(1, Math.sqrt(1800000 / (v.width * v.height)), 2048 / v.width, 2048 / v.height);
        const c = document.createElement('canvas');
        c.width = Math.ceil(v.width * ratio);
        c.height = Math.ceil(v.height * ratio);
        c.style.width = v.width + 'px';
        c.style.height = v.height + 'px';
        await p.render({ canvas: c, canvasContext: c.getContext('2d'), viewport: v, transform: ratio !== 1 ? [ratio, 0, 0, ratio, 0, 0] : null }).promise;
        if (gen !== readerState.stripGen || !allowed() || slot === stage.parentElement || !slot.isConnected)
            return;
        slot.style.width = v.width + 'px';
        slot.style.minHeight = v.height + 'px';
        const host = slot.querySelector('.rc3-page-preview');
        host.prepend(c);
        const text = await p.getTextContent();
        if (gen !== readerState.stripGen || !allowed() || slot === stage.parentElement || !c.isConnected)
            return;
        if (text.items.length) {
            const layer = document.createElement('div');
            layer.className = 'pdf-text-layer';
            layer.style.setProperty('--total-scale-factor', String(v.scale));
            layer.style.setProperty('--scale-round-x', '1px');
            layer.style.setProperty('--scale-round-y', '1px');
            await new pdfjsLib.TextLayer({ textContentSource: text, container: layer, viewport: v }).render();
            if (gen !== readerState.stripGen || !allowed() || slot === stage.parentElement || !c.isConnected)
                return;
            sizeTextLayer(layer, v);
            host.append(layer);
        }
        pagePreviewOverlay(slot, num, v.width, v.height);
    }
    catch (e) { /* label remains keyboard-accessible */ }
    finally {
        delete slot.dataset.loading;
    } }

export function activateSlot(num, scroll = false) { if (readerState.pageMode === 'single' || !readerState.pageStrip)
        return; const slot = readerState.stripSlots[num - 1]; if (!slot)
        return; const old = stage.parentElement; if (old !== slot) {
        if (old?.classList.contains('rc3-page-slot')) {
            old.classList.remove('is-active');
            old.querySelector('.rc3-page-preview').hidden = false;
            old.querySelector('.rc3-preview-overlay')?.remove();
            old.querySelector('.rc6-comment-pins')?.remove();
        }
        slot.querySelector('.rc3-page-preview').hidden = true;
        slot.querySelector('.rc3-page-preview canvas')?.remove();
        slot.querySelector('.rc3-page-preview .pdf-text-layer')?.remove();
        slot.querySelector('.rc3-preview-overlay')?.remove();
        slot.querySelector('.rc6-comment-pins')?.remove();
        slot.append(stage);
        slot.classList.add('is-active');
        if (old?.classList.contains('rc3-page-slot'))
            renderPreview(old, readerState.stripGen);
    } if (scroll)
        slot.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'instant' }); }

export async function toggleThumbnails() {
        if (!readerState.pdfDoc || !allowed())
            return;
        let panel = document.getElementById('rc3Thumbnails');
        if (panel) {
            panel.remove();
            readerState.thumbGeneration++;
            document.getElementById('rc101Pages')?.setAttribute('aria-expanded', 'false');
            return;
        }
        document.getElementById('rc101Pages')?.setAttribute('aria-expanded', 'true');
        panel = document.createElement('section');
        panel.id = 'rc3Thumbnails';
        panel.className = 'rc3-thumbnails';
        panel.setAttribute('aria-label', bi('صفحات PDF', 'PDF pages'));
        document.querySelector('.reader-body').prepend(panel);
        const gen = ++readerState.thumbGeneration;
        for (let i = 1; i <= readerState.pdfDoc.numPages; i++) {
            const b = document.createElement('button');
            b.type = 'button';
            b.className = 'btn btn-outline-secondary btn-sm';
            const label = document.createElement('span');
            label.className = 'rc6-thumb-number';
            label.textContent = fn(i);
            b.append(label);
            b.onclick = () => goToPage(i);
            b.dataset.page = i;
            b.setAttribute('aria-label', bi('صفحه ', 'Page ') + i);
            b.setAttribute('aria-current', i === readerState.currentPageNum ? 'page' : 'false');
            panel.append(b);
        }
        // Render previews only near the viewport, never every page of a large file.
        if ('IntersectionObserver' in window) {
            const obs = new IntersectionObserver(async (entries) => { for (const ent of entries) {
                if (!ent.isIntersecting)
                    continue;
                obs.unobserve(ent.target);
                try {
                    if (gen !== readerState.thumbGeneration || !allowed())
                        return;
                    const index = Array.from(panel.children).indexOf(ent.target) + 1, p = await readerState.pdfDoc.getPage(index), v = p.getViewport({ scale: .18 }), c = document.createElement('canvas');
                    c.width = Math.ceil(v.width);
                    c.height = Math.ceil(v.height);
                    await p.render({ canvas: c, canvasContext: c.getContext('2d'), viewport: v }).promise;
                    if (gen === readerState.thumbGeneration && allowed())
                        ent.target.prepend(c);
                }
                catch (e) { /* page number remains usable */ }
            } }, { root: panel, rootMargin: '100px' });
            for (const b of panel.children)
                obs.observe(b);
            window.addEventListener('pagehide', () => obs.disconnect(), { once: true });
        }
    }
