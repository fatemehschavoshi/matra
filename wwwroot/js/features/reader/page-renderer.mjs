/** FR-33 / FR-34 / FR-36: canvas, text layer and visible annotations. */
import { bi, canvas, container, ctx, diag, readerState, stage } from './state.mjs?v=1.4.2';
import { allowed, fail, setControls, showError } from './document-loader.mjs?v=1.4.2';
import { fn, toast, tr } from './ui.mjs?v=1.4.2';
import { activateSlot, buildStrip } from './page-layout.mjs?v=1.4.2';
import { updateNavButtons } from './navigation.mjs?v=1.4.2';
import { syncBookmarkButton } from './bookmarks.mjs?v=1.4.2';
import { removeMark, syncHistoryButtons } from './annotations.mjs?v=1.4.2';
import { highlightSearchHits } from './search.mjs?v=1.4.2';
import { paintTextMark, syncTextSelection } from './text-editor.mjs?v=1.4.2';
import { svgMark } from './drawing-tools.mjs?v=1.4.2';
import { transformRect } from './geometry.mjs?v=1.4.2';
import { renderCommentPins } from './comments.mjs?v=1.4.2';

export async function renderPage(num) {
        if (readerState.failed)
            return;
        readerState.pendingRender = num;
        if (readerState.rendering)
            return readerState.renderPromise;
        readerState.rendering = true;
        readerState.renderPromise = (async () => {
            try {
                while (readerState.pendingRender !== null) {
                    const page = readerState.pendingRender;
                    readerState.pendingRender = null;
                    await drawPage(page);
                }
            }
            catch (e) {
                if (!readerState.failed)
                    fail('render', e);
            }
            finally {
                readerState.rendering = false;
            }
        })();
        return readerState.renderPromise;
    }

export async function drawPage(num) {
        if (!readerState.pdfDoc || readerState.failed)
            return;
        if (!allowed()) {
            showError(tr('error.forbidden', 'Access denied'));
            return;
        }
        const seq = ++readerState.renderSeq;
        readerState.readyForActions = false;
        document.dispatchEvent(new Event('sas-pdf-render-start'));
        const page = await readerState.pdfDoc.getPage(num);
        if (readerState.failed || seq !== readerState.renderSeq)
            return; // a newer navigation superseded this render
        readerState.baseViewport = page.getViewport({ scale: 1, rotation: (page.rotate + readerState.rotation) % 360 });
        if (readerState.fitMode) {
            const width = (container.clientWidth - 32) / readerState.baseViewport.width, height = (container.clientHeight - 32) / readerState.baseViewport.height;
            readerState.scale = Math.max(.25, Math.min(4, readerState.fitMode === 'width' ? width : Math.min(width, height)));
            document.getElementById('zoomLevel').textContent = fn(Math.round(readerState.scale * 100)) + '%';
        }
        const viewport = page.getViewport({ scale: readerState.scale, rotation: (page.rotate + readerState.rotation) % 360 });
        const rasterScale = Math.min(window.devicePixelRatio || 1, Math.sqrt(16000000 / (viewport.width * viewport.height)), 8192 / viewport.width, 8192 / viewport.height);
        readerState.selectionAnchor = null;
        document.getElementById('selectionTip')?.style.setProperty('display', 'none');
        removeOverlay('searchLayer');
        const nextCanvas = document.createElement('canvas');
        nextCanvas.height = Math.max(1, Math.ceil(viewport.height * rasterScale));
        nextCanvas.width = Math.max(1, Math.ceil(viewport.width * rasterScale));
        const renderTask = page.render({ canvas: nextCanvas, canvasContext: nextCanvas.getContext('2d'), viewport: viewport, transform: rasterScale !== 1 ? [rasterScale, 0, 0, rasterScale, 0, 0] : null });
        readerState.activeRenderTask = renderTask;
        let deadline;
        try {
            await Promise.race([renderTask.promise, new Promise((_, reject) => { deadline = setTimeout(() => { renderTask.cancel(); reject(new Error('PDF render timed out')); }, 20000); })]);
        }
        finally {
            clearTimeout(deadline);
            readerState.activeRenderTask = null;
        }
        if (readerState.failed || seq !== readerState.renderSeq)
            return;
        canvas.width = nextCanvas.width;
        canvas.height = nextCanvas.height;
        ctx.drawImage(nextCanvas, 0, 0);
        canvas.style.width = viewport.width + 'px';
        canvas.style.height = viewport.height + 'px';
        canvas.style.maxWidth = 'none';
        nextCanvas.width = nextCanvas.height = 0;
        // BUG-09/11: the CURRENT page state is committed HERE, once, so every
        // consumer (page input, bookmark, zoom, resume, search jump) agrees.
        readerState.currentPageNum = num;
        document.getElementById('currentPage').value = num;
        document.getElementById('currentPage').max = readerState.pdfDoc.numPages;
        // BUG-10: draw the real PDF.js text layer so text is selectable,
        // copyable, screen-reader reachable and highlight-anchored to glyphs.
        await renderTextLayer(page, viewport, num);
        if (readerState.failed || seq !== readerState.renderSeq)
            return;
        drawHighlightsForPage(num);
        if (readerState.pageMode !== 'single') {
            const rebuild = !readerState.pageStrip || readerState.stripSignature !== `${readerState.scale}:${readerState.rotation}:${readerState.pageMode}`;
            if (rebuild)
                buildStrip();
            activateSlot(num, rebuild && !readerState.zoomSettling);
            const slot = readerState.stripSlots[num - 1];
            if (slot) {
                slot.style.width = canvas.style.width;
                slot.style.minHeight = canvas.style.height;
            }
        }
        document.getElementById('readerLoading')?.remove();
        container.setAttribute('aria-busy', 'false');
        setControls(true);
        updateNavButtons();
        syncBookmarkButton();
        syncHistoryButtons();
        if (readerState.searchHits.length)
            highlightSearchHits(num, document.getElementById('searchText').value);
        syncTextSelection();
        document.dispatchEvent(new Event("sas-pdf-rendered"));
        // FR-37 — persist the reading position
        if (readerState.currentStudy) {
            try {
                window.db.setLastReadPage(readerState.currentStudy.id, num);
            }
            catch (e) {
                console.warn("Reading position not saved", e);
            }
        }
    }

export async function renderTextLayer(page, viewport, pageNum) {
        const old = document.getElementById('pdfTextLayer');
        if (old)
            old.remove();
        let content;
        try {
            content = await page.getTextContent();
        }
        catch (e) {
            console.error('[MATRA PDF] Text extraction', e);
            diag.textLayerError = String(e.message || e);
            toast('warning', bi('صفحه نمایش داده شد اما استخراج متن ممکن نیست.', 'Page rendered, but text extraction failed.'));
            return;
        }
        if (!content || !content.items.length)
            return;
        const layer = document.createElement('div');
        layer.id = 'pdfTextLayer';
        layer.className = 'pdf-text-layer';
        // sized to the canvas and scaled to the CURRENT zoom
        const scaleX = 1;
        layer.style.setProperty('--scale-factor', String(viewport.scale));
        layer.style.setProperty('--total-scale-factor', String(viewport.scale));
        layer.style.setProperty('--user-unit', '1');
        layer.style.setProperty('--scale-round-x', '1px');
        layer.style.setProperty('--scale-round-y', '1px');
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
            }
            else {
                // minimal fallback for older builds: absolutely-positioned spans
                content.items.forEach(function (item) {
                    if (!item.transform || item.str == null)
                        return;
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
        }
        catch (e) {
            console.warn('text layer render failed', e);
            diag.textLayerError = String(e.message || e);
            toast('warning', bi('انتخاب متن این صفحه در دسترس نیست.', 'Text selection is unavailable for this page.'));
            return;
        }
        sizeTextLayer(layer, viewport);
        stage.appendChild(layer);
    }

export function removeOverlay(id) { document.getElementById(id)?.remove(); }

export function positionLayer(layer) {
        // align the overlay exactly on top of the canvas
        layer.style.left = canvas.offsetLeft + 'px';
        layer.style.top = canvas.offsetTop + 'px';
        layer.style.width = canvas.style.width;
        layer.style.height = canvas.style.height;
    }

export function drawHighlightsForPage(pageNum) {
        removeOverlay('hlLayer');
        stage.querySelector('.rc6-comment-pins')?.remove();
        const hls = (readerState.currentStudy ? window.db.getStudyAnnotations(readerState.currentStudy.id).filter(a => a.type === 'Highlight' && a.page === pageNum) : []).concat(window.db.getSharedPdfComments(readerState.currentArticle.id, window.db.getCurrentUserId()).filter(a => a.page === pageNum));
        if (hls.length === 0)
            return;
        const layer = document.createElement('div');
        layer.className = 'pdf-highlight-layer';
        layer.id = 'hlLayer';
        hls.forEach(h => {
            const style = h.anchorJson?.style;
            if (style && ['ink', 'marker'].includes(style.tool)) {
                svgMark(layer, style, style.points);
                return;
            }
            (h.anchorJson && h.anchorJson.rects ? h.anchorJson.rects : []).forEach(raw => {
                const r = transformRect(raw, readerState.rotation);
                // normalized (0..1) → current canvas pixels (zoom independent)
                const rect = document.createElement('div');
                rect.className = 'hl-rect';
                rect.style.left = (r.x * parseFloat(canvas.style.width)) + 'px';
                rect.style.top = (r.y * parseFloat(canvas.style.height)) + 'px';
                rect.style.width = (r.width * parseFloat(canvas.style.width)) + 'px';
                rect.style.height = (r.height * parseFloat(canvas.style.height)) + 'px';
                if (h.type === 'CommentAnchor')
                    return;
                if (style) {
                    const rgba = style.color + Math.round(style.opacity * 255).toString(16).padStart(2, '0');
                    if (style.tool === 'underline' || style.tool === 'strike') {
                        rect.style.background = 'transparent';
                        const line = document.createElement('div');
                        line.style.cssText = `position:absolute;left:0;right:0;height:${Math.max(1, style.width * parseFloat(canvas.style.width) * .35)}px;background:${rgba};top:${style.tool === 'strike' ? '50%' : 'calc(100% - 2px)'}`;
                        rect.append(line);
                    }
                    else if (style.tool === 'text') {
                        rect.classList.add('rc102-page-text');
                        rect.dataset.textMarkId = h.id;
                        rect.title = bi('برای جابه‌جایی بکشید؛ برای ویرایش دوبار کلیک کنید', 'Drag to move; double-click to edit');
                        rect.style.background = 'transparent';
                        rect.style.color = rgba;
                        rect.dir = 'auto';
                        paintTextMark(rect, style, raw, parseFloat(canvas.style.width), parseFloat(canvas.style.height));
                    }
                    else
                        rect.style.background = rgba;
                }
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
                        if (ok)
                            removeMark(h.id);
                    });
                });
                // Deletion is available from eraser or the side panel, not on selectable text.
                layer.appendChild(rect);
            });
        });
        positionLayer(layer);
        stage.appendChild(layer);
        renderCommentPins(stage, pageNum);
    }

export function sizeTextLayer(layer, viewport) { const angle = viewport.rotation % 360; layer.style.width = (angle % 180 ? viewport.height : viewport.width) + 'px'; layer.style.height = (angle % 180 ? viewport.width : viewport.height) + 'px'; layer.style.left = '0'; layer.style.top = '0'; layer.style.transform = angle === 90 ? 'translateX(' + viewport.width + 'px) rotate(90deg)' : angle === 180 ? 'translate(' + viewport.width + 'px,' + viewport.height + 'px) rotate(180deg)' : angle === 270 ? 'translateY(' + viewport.height + 'px) rotate(270deg)' : 'none'; }
