/** FR-34 / FR-37: page navigation, zoom and control bindings. */
import { bi, container, readerState, stage } from './state.mjs?v=1.4.2';
import { fn, makeButton, toast, tr } from './ui.mjs?v=1.4.2';
import { removeOverlay, renderPage } from './page-renderer.mjs?v=1.4.2';
import { activateSlot } from './page-layout.mjs?v=1.4.2';
import { localEditor } from './editor.mjs?v=1.4.2';
import { bindPanelControls, openReaderPanel, renderPanel, setPanelClosed } from './study-panel.mjs?v=1.4.2';
import { bindBookmarkControl, syncBookmarkButton } from './bookmarks.mjs?v=1.4.2';
import { bindSearchControls, runSearch, stepSearch, updateSearchCount } from './search.mjs?v=1.4.2';

export async function goToPage(num) {
        const n = parseInt(num, 10);
        if (!readerState.pdfDoc || isNaN(n) || n < 1 || n > readerState.pdfDoc.numPages) {
            if (readerState.pdfDoc)
                toast('warning', tr('reader.page_invalid', 'شماره صفحه نامعتبر است.'));
            document.getElementById('currentPage').value = readerState.currentPageNum;
            return;
        }
        await renderPage(n);
        if (readerState.pageMode !== 'single')
            activateSlot(n, true);
    }

export function updateNavButtons() {
        const prev = document.getElementById('prevPage');
        const next = document.getElementById('nextPage');
        if (prev)
            prev.disabled = readerState.currentPageNum <= 1;
        if (next)
            next.disabled = !readerState.pdfDoc || readerState.currentPageNum >= readerState.pdfDoc.numPages;
        document.querySelectorAll('#rc3Thumbnails button[data-page]').forEach(b => b.setAttribute('aria-current', Number(b.dataset.page) === readerState.currentPageNum ? 'page' : 'false'));
    }

export function bindToolbar() {
        // BUG-09: ALL navigation goes through goToPage so currentPageNum,
        // the page input, bookmarks, zoom and resume stay in sync.
        document.getElementById('prevPage')?.addEventListener('click', () => goToPage(readerState.currentPageNum - 1));
        document.getElementById('nextPage')?.addEventListener('click', () => goToPage(readerState.currentPageNum + 1));
        document.getElementById('currentPage')?.addEventListener('change', (e) => goToPage(e.target.value));
        const zoomMin = 0.25, zoomMax = 4.0; // spec: 25%–400%
        let zoomRequest = 0;
        async function setScale(next) {
            const target = Math.min(zoomMax, Math.max(zoomMin, Math.round(next * 100) / 100));
            if (Math.abs(target - readerState.scale) < .005)
                return;
            const request = ++zoomRequest, page = readerState.currentPageNum, a = stage.getBoundingClientRect(), c = container.getBoundingClientRect();
            const clamp = n => Math.min(1, Math.max(0, n));
            const px = clamp((c.left + container.clientWidth / 2 - a.left) / Math.max(1, a.width)), py = clamp((c.top + container.clientHeight / 2 - a.top) / Math.max(1, a.height));
            const screenX = a.left + px * a.width - c.left, screenY = a.top + py * a.height - c.top;
            readerState.zoomSettling = true;
            clearTimeout(readerState.stripTimer);
            readerState.scale = target;
            document.getElementById('zoomLevel').textContent = fn(Math.round(readerState.scale * 100)) + '%';
            try {
                await renderPage(page);
                if (request !== zoomRequest || page !== readerState.currentPageNum || readerState.failed)
                    return;
                const b = stage.getBoundingClientRect(), v = container.getBoundingClientRect();
                container.scrollLeft += b.left + px * b.width - v.left - screenX;
                container.scrollTop += b.top + py * b.height - v.top - screenY;
            }
            finally {
                if (request === zoomRequest) {
                    clearTimeout(readerState.stripTimer);
                    requestAnimationFrame(() => { if (request === zoomRequest)
                        readerState.zoomSettling = false; });
                }
            }
        }
        const zl = document.getElementById('zoomLevel');
        zl.tabIndex = 0;
        zl.setAttribute('role', 'button');
        zl.title = bi('درصد بزرگ‌نمایی (۲۵ تا ۴۰۰)', 'Enter zoom (25–400%)');
        const enterZoom = () => { localEditor({ title: bi('درصد بزرگ‌نمایی', 'Zoom percentage'), value: String(Math.round(readerState.scale * 100)), x: zl.getBoundingClientRect().left, y: zl.getBoundingClientRect().bottom + 6, save: v => { const n = Number(v.replace('%', '').replace(/[۰-۹]/g, c => '۰۱۲۳۴۵۶۷۸۹'.indexOf(c))); if (!Number.isFinite(n) || n < 25 || n > 400)
                return false; readerState.fitMode = null; setScale(n / 100); return true; } }); };
        zl.addEventListener('click', enterZoom);
        zl.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            enterZoom();
        } });
        document.getElementById('zoomIn')?.addEventListener('click', () => { readerState.fitMode = null; setScale(readerState.scale + 0.25); });
        document.getElementById('zoomOut')?.addEventListener('click', () => { readerState.fitMode = null; setScale(readerState.scale - 0.25); });
        // fit width / fit page
        document.getElementById('fitWidth')?.addEventListener('click', () => {
            if (!readerState.baseViewport)
                return;
            readerState.fitMode = "width";
            const pad = 32;
            setScale((container.clientWidth - pad) / readerState.baseViewport.width);
        });
        document.getElementById('fitPage')?.addEventListener('click', () => {
            if (!readerState.baseViewport)
                return;
            readerState.fitMode = "page";
            const s1 = (container.clientWidth - 32) / readerState.baseViewport.width;
            const s2 = (container.clientHeight - 32) / readerState.baseViewport.height;
            setScale(Math.min(s1, s2));
        });
        if (typeof ResizeObserver === 'function') {
            let timer, lastW = 0, lastH = 0;
            const obs = new ResizeObserver(entries => { if (!readerState.fitMode || readerState.failed || !readerState.pdfDoc)
                return; const box = entries[0]?.contentRect || container.getBoundingClientRect(); const w = Math.round(box.width), h = Math.round(box.height); if (Math.abs(w - lastW) < 10 && Math.abs(h - lastH) < 10)
                return; lastW = w; lastH = h; clearTimeout(timer); timer = setTimeout(() => { if (!readerState.baseViewport || !readerState.fitMode)
                return; const w = (container.clientWidth - 32) / readerState.baseViewport.width, h = (container.clientHeight - 32) / readerState.baseViewport.height; setScale(readerState.fitMode === 'width' ? w : Math.min(w, h)); }, 180); });
            obs.observe(container);
            window.addEventListener('pagehide', () => { clearTimeout(timer); obs.disconnect(); }, { once: true });
        }
        bindBookmarkControl();
        bindPanelControls();
        bindSearchControls();
    }
