/** FR-35: indexed text, search hits and exact glyph-range highlighting. */
import { normalizeText, searchIndex } from './search-index.mjs?v=1.4.2';
import { bi, canvas, container, readerState, stage } from './state.mjs?v=1.4.2';
import { allowed } from './document-loader.mjs?v=1.4.2';
import { positionLayer, removeOverlay } from './page-renderer.mjs?v=1.4.2';
import { esc, fn, tr } from './ui.mjs?v=1.4.2';
import { goToPage } from './navigation.mjs?v=1.4.2';

export async function getPageText(pageNum) {
        if (readerState.pageTextCache[pageNum] !== undefined)
            return readerState.pageTextCache[pageNum];
        const content = await (await readerState.pdfDoc.getPage(pageNum)).getTextContent();
        return readerState.pageTextCache[pageNum] = searchIndex(content.items.filter(it => typeof it.str === 'string' && it.str.length).map(it => it.str)).text;
    }

export async function runSearch(query) {
        const seq = ++readerState.searchSeq;
        const q = normalizeText(query);
        const box = document.getElementById('searchResults');
        if (!q || !readerState.pdfDoc || !allowed()) {
            readerState.searchHits = [];
            readerState.searchHitIndex = -1;
            box.innerHTML = '';
            updateSearchCount();
            removeOverlay('searchLayer');
            return;
        }
        box.innerHTML = '<div class="text-secondary small py-2">' + esc(tr('common.loading', 'در حال بارگذاری...')) + '</div>';
        readerState.searchHits = [];
        readerState.searchHitIndex = -1;
        removeOverlay('searchLayer');
        const hasAnyText = [];
        for (let p = 1; p <= readerState.pdfDoc.numPages; p++) {
            const text = await getPageText(p);
            if (seq !== readerState.searchSeq || !allowed())
                return;
            if (text)
                hasAnyText.push(p);
            let from = 0, idx;
            while ((idx = text.indexOf(q, from)) >= 0) {
                readerState.searchHits.push({ page: p, index: idx });
                from = idx + q.length;
            }
        }
        if (seq !== readerState.searchSeq)
            return;
        box.innerHTML = '';
        updateSearchCount();
        if (readerState.searchHits.length === 0) {
            box.innerHTML = '<div class="text-secondary small py-2">' +
                esc(hasAnyText.length === 0
                    ? tr('reader.no_searchable_text', 'این فایل متن قابل جستجو ندارد (احتمالاً اسکن‌شده است).')
                    : tr('reader.no_results', 'نتیجه‌ای یافت نشد.')) + '</div>';
            return;
        }
        // A separate row for each match, with a readable snippet and active indicator.
        for (const [i, hit] of readerState.searchHits.entries()) {
            const row = document.createElement('button');
            row.type = 'button';
            row.className = 'search-hit rc103-search-hit';
            row.dataset.hit = String(i);
            const heading = document.createElement('strong');
            heading.textContent = bi('صفحه ', 'Page ') + fn(hit.page) + ' · ' + fn(i + 1);
            const text = await getPageText(hit.page);
            if (seq !== readerState.searchSeq)
                return;
            const snippet = document.createElement('span');
            snippet.dir = 'auto';
            const start = Math.max(0, hit.index - 35), end = Math.min(text.length, hit.index + q.length + 35);
            snippet.append(document.createTextNode((start ? '…' : '') + text.slice(start, hit.index)));
            const match = document.createElement('mark');
            match.textContent = text.slice(hit.index, hit.index + q.length);
            snippet.append(match, document.createTextNode(text.slice(hit.index + q.length, end) + (end < text.length ? '…' : '')));
            row.append(heading, snippet);
            row.onclick = () => selectSearchHit(i);
            box.append(row);
        }
        stepSearch(1);
    }

export function updateSearchCount() { const el = document.getElementById('searchCount'); el.textContent = readerState.searchHits.length ? fn(readerState.searchHits.length) + ' ' + tr('reader.hits', 'نتیجه') : ''; }

export async function selectSearchHit(index) {
        if (!readerState.searchHits.length)
            return;
        readerState.searchHitIndex = index;
        const hit = readerState.searchHits[index], request = ++readerState.searchJump;
        document.getElementById('searchCount').textContent = fn(index + 1) + ' / ' + fn(readerState.searchHits.length);
        document.querySelectorAll('.rc103-search-hit').forEach(row => { const active = Number(row.dataset.hit) === index; row.classList.toggle('is-current', active); row.setAttribute('aria-current', String(active)); });
        if (readerState.currentPageNum !== hit.page || readerState.rendering)
            await goToPage(hit.page);
        if (request === readerState.searchJump && readerState.searchHits[index] === hit && readerState.currentPageNum === hit.page)
            highlightSearchHits(hit.page, document.getElementById('searchText').value, true);
    }

export function stepSearch(dir) { if (readerState.searchHits.length)
        selectSearchHit((readerState.searchHitIndex + dir + readerState.searchHits.length) % readerState.searchHits.length); }

export function highlightSearchHits(pageNum, query, scroll = false) {
        if (!readerState.pdfDoc || readerState.failed || readerState.currentPageNum !== pageNum || !allowed())
            return;
        removeOverlay('searchLayer');
        const q = normalizeText(query);
        if (!q)
            return;
        const tl = stage.querySelector('.pdf-text-layer');
        if (!tl)
            return;
        const walker = document.createTreeWalker(tl, NodeFilter.SHOW_TEXT);
        const nodes = [];
        while (walker.nextNode()) {
            const n = walker.currentNode;
            if (n.data.length)
                nodes.push(n);
        }
        const idx = searchIndex(nodes.map(n => n.data));
        const box = canvas.getBoundingClientRect();
        const layer = document.createElement('div');
        layer.className = 'pdf-highlight-layer rc103-search-layer';
        layer.id = 'searchLayer';
        let activeRect = null;
        const current = readerState.searchHits[readerState.searchHitIndex];
        let from = 0, m;
        while ((m = idx.text.indexOf(q, from)) >= 0) {
            from = m + q.length;
            const active = current?.page === pageNum && current.index === m;
            const groups = new Map();
            for (const p of idx.map.slice(m, m + q.length)) {
                if (p.part < 0)
                    continue;
                const g = groups.get(p.part);
                if (g) {
                    g.start = Math.min(g.start, p.start);
                    g.end = Math.max(g.end, p.end);
                }
                else
                    groups.set(p.part, { start: p.start, end: p.end });
            }
            for (const [part, g] of groups) {
                const range = document.createRange();
                range.setStart(nodes[part], g.start);
                range.setEnd(nodes[part], g.end);
                for (const r of range.getClientRects()) {
                    if (r.width < .1 || r.height < .1)
                        continue;
                    const el = document.createElement('div');
                    el.className = 'rc103-search-match' + (active ? ' is-current' : '');
                    el.style.cssText = `left:${r.left - box.left}px;top:${r.top - box.top}px;width:${r.width}px;height:${r.height}px`;
                    layer.append(el);
                    if (active && !activeRect)
                        activeRect = r;
                }
            }
        }
        positionLayer(layer);
        stage.append(layer);
        if (scroll && activeRect) {
            const v = container.getBoundingClientRect();
            container.scrollBy({ top: activeRect.top - v.top - container.clientHeight * .35, left: activeRect.left - v.left < 24 ? activeRect.left - v.left - 24 : activeRect.right > v.right - 24 ? activeRect.right - v.right + 24 : 0, behavior: 'instant' });
        }
    }

export function bindSearchControls() {
        // search
        let searchDelay;
        const doSearch = () => { clearTimeout(searchDelay); return runSearch(document.getElementById('searchText').value).catch(error => { console.error('[MATRA PDF] Search', error); document.getElementById('searchResults').textContent = tr('reader.load_error', 'Search failed.'); }); };
        document.getElementById('searchGo')?.addEventListener('click', doSearch);
        const searchInput = document.getElementById('searchText');
        searchInput?.addEventListener('input', () => { clearTimeout(searchDelay); ++readerState.searchSeq; readerState.searchHits = []; readerState.searchHitIndex = -1; removeOverlay('searchLayer'); document.getElementById('searchResults').replaceChildren(); updateSearchCount(); searchDelay = setTimeout(doSearch, 300); });
        searchInput?.addEventListener('keydown', e => { if (e.key === 'Enter') {
            e.preventDefault();
            clearTimeout(searchDelay);
            if (readerState.searchHits.length)
                stepSearch(e.shiftKey ? -1 : 1);
            else
                doSearch();
        } });
        document.getElementById('searchNext')?.addEventListener('click', () => stepSearch(1));
        document.getElementById('searchPrev')?.addEventListener('click', () => stepSearch(-1));
}
