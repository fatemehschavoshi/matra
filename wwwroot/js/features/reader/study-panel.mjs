/** FR-35–38: search, marks, bookmarks and comments panel. */
import { syncBookmarkButton } from './bookmarks.mjs?v=1.4.2';
import { bi, readerState } from './state.mjs?v=1.4.2';
import { esc, fn, makeButton, tr } from './ui.mjs?v=1.4.2';
import { goToPage } from './navigation.mjs?v=1.4.2';
import { revealAnnotation } from './comments.mjs?v=1.4.2';
import { editMarkAppearance, redrawMarks, removeMark } from './annotations.mjs?v=1.4.2';
import { selectedStyle } from './toolbar.mjs?v=1.4.2';
import { localEditor } from './editor.mjs?v=1.4.2';

export function setPanelClosed(closed) { const body = document.querySelector('.reader-body'); body?.classList.toggle('panel-closed', closed); document.getElementById('rc6PanelBtn')?.setAttribute('aria-expanded', String(!closed)); }

export function openReaderPanel(tab) { setPanelClosed(false); if (tab)
        document.querySelector('[data-bs-target="#panel-' + tab + '"]')?.click(); }

export function renderPanel() {
        // bookmarks + highlights (private, current study)
        const bmList = document.getElementById('bookmarksList');
        const hlList = document.getElementById('highlightsList');
        const cmList = document.getElementById('pdfCommentsList');
        bmList.innerHTML = '';
        hlList.innerHTML = '';
        cmList.innerHTML = '';
        syncBookmarkButton();
        const anns = readerState.currentStudy ? window.db.getStudyAnnotations(readerState.currentStudy.id) : [];
        const bookmarks = anns.filter(a => a.type === 'Bookmark').sort((a, b) => a.page - b.page);
        const highlights = anns.filter(a => a.type === 'Highlight');
        for (const [id, fa, en, count] of [['search', 'جستجو', 'Search', null], ['bookmarks', 'نشانک', 'Bookmarks', bookmarks.length], ['highlights', 'نشانه‌ها', 'Marks', highlights.length], ['comments', 'نظرات', 'Comments', window.db.getSharedPdfComments(readerState.currentArticle.id, window.db.getCurrentUserId()).length]]) {
            const b = document.querySelector('[data-bs-target="#panel-' + id + '"]');
            if (!b)
                continue;
            let label = b.querySelector('.rc102-tab-label');
            if (!label) {
                label = document.createElement('span');
                label.className = 'rc102-tab-label';
                b.append(label);
            }
            label.textContent = bi(fa, en);
            let counter = b.querySelector('.reader-tab-count');
            if (!counter) { counter = document.createElement('span'); counter.className = 'reader-tab-count'; b.append(counter); }
            counter.textContent = count === null ? '' : fn(count); counter.hidden = count === null;
            b.setAttribute('aria-label', label.textContent + (count === null ? '' : ' ' + fn(count)));
        }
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
                window.db.removePdfAnnotation(b.id);
                renderPanel();
                syncBookmarkButton();
            });
            bmList.appendChild(row);
        });
        if (highlights.length === 0) {
            hlList.innerHTML = '<p class="text-secondary small text-center py-3 mb-0">' + esc(tr('reader.no_highlights', 'هایلایتی ثبت نشده است. متنی را انتخاب و هایلایت کنید.')) + '</p>';
        }
        if (!document.getElementById('rc102MarkFilter')) {
            const wrap = document.createElement('div');
            wrap.className = 'rc102-mark-filters';
            const type = document.createElement('select');
            type.id = 'rc102MarkFilter';
            type.className = 'form-select form-select-sm';
            type.setAttribute('aria-label', bi('نوع نشانه', 'Mark type'));
            for (const [v, fa, en] of [['all', 'همه انواع', 'All types'], ['highlight', 'هایلایت', 'Highlight'], ['ink', 'قلم', 'Draw'], ['marker', 'ماژیک آزاد', 'Free marker'], ['text', 'متن', 'Text'], ['underline', 'زیرخط', 'Underline'], ['strike', 'خط خورده', 'Strike']]) {
                const o = document.createElement('option');
                o.value = v;
                o.textContent = bi(fa, en);
                type.append(o);
            }
            const color = document.createElement('select');
            color.id = 'rc102MarkColor';
            color.className = 'form-select form-select-sm';
            color.setAttribute('aria-label', bi('رنگ نشانه', 'Mark color'));
            const all = document.createElement('option');
            all.value = 'all';
            all.textContent = bi('همه رنگ‌ها', 'All colors');
            color.append(all);
            const filter = () => { for (const r of hlList.querySelectorAll('[data-mark-kind]'))
                r.hidden = (type.value !== 'all' && r.dataset.markKind !== type.value) || (color.value !== 'all' && r.dataset.markColor !== color.value); };
            type.onchange = color.onchange = filter;
            wrap.append(type, color);
            hlList.before(wrap);
        }
        const colorSelect = document.getElementById('rc102MarkColor'), oldColor = colorSelect.value;
        while (colorSelect.options.length > 1)
            colorSelect.remove(1);
        for (const c of [...new Set(highlights.map(h => h.anchorJson?.style?.color || '#F9DC55'))]) {
            const o = document.createElement('option');
            o.value = c;
            o.textContent = c;
            colorSelect.append(o);
        }
        colorSelect.value = [...colorSelect.options].some(o => o.value === oldColor) ? oldColor : 'all';
        highlights.forEach(h => {
            const text = h.anchorJson && h.anchorJson.selectedText ? h.anchorJson.selectedText : '';
            const row = document.createElement('div');
            row.className = 'border rounded p-2 mb-1 small';
            row.dataset.markKind = h.anchorJson?.style?.tool || 'highlight';
            row.dataset.markColor = h.anchorJson?.style?.color || '#F9DC55';
            row.innerHTML = '<div class="d-flex justify-content-between align-items-start gap-2">' +
                '<a href="#" class="text-decoration-none text-truncate"><i class="bi bi-highlighter me-1"></i>' +
                esc(text.length > 46 ? text.slice(0, 46) + '…' : (text || '—')) + '</a>' +
                '<button class="btn btn-sm btn-link text-danger p-0" aria-label="' + esc(tr('common.delete', 'حذف')) + '"><i class="bi bi-trash"></i></button></div>' +
                '<small class="text-secondary">' + esc(tr('reader.page_word', 'صفحه')) + ' ' + fn(h.page) + '</small>';
            row.querySelector('a').addEventListener('click', (e) => { e.preventDefault(); revealAnnotation(h); });
            row.querySelector('button').addEventListener('click', () => {
                removeMark(h.id);
            });
            const style = h.anchorJson?.style || selectedStyle('highlight');
            const names = { highlight: bi('هایلایت', 'Highlight'), ink: bi('قلم', 'Drawing'), marker: bi('ماژیک آزاد', 'Free marker'), text: bi('متن', 'Text'), underline: bi('زیرخط', 'Underline'), strike: bi('خط‌خورده', 'Strikethrough') };
            row.className = 'rc103-mark-card';
            row.replaceChildren();
            const head = document.createElement('div');
            head.className = 'rc103-mark-head';
            const dot = document.createElement('span');
            dot.className = 'rc103-mark-swatch';
            dot.style.background = style.color;
            const label = document.createElement('strong');
            label.textContent = names[style.tool] || names.highlight;
            const deleteBtn = makeButton(bi('حذف نشانه', 'Delete mark'), 'trash', () => window.sasConfirm({ title: bi('حذف نشانه', 'Delete mark'), message: bi('این نشانه حذف شود؟', 'Remove this mark?'), danger: true }, ok => { if (ok)
                removeMark(h.id); }));
            deleteBtn.classList.add('rc103-icon-action', 'text-danger');
            head.append(dot, label, deleteBtn);
            const quote = document.createElement('button');
            quote.type = 'button';
            quote.className = 'rc103-mark-quote';
            quote.dir = 'auto';
            quote.textContent = style.tool === 'ink' || style.tool === 'marker' ? label.textContent : text || label.textContent;
            quote.onclick = () => revealAnnotation(h);
            const foot = document.createElement('div');
            foot.className = 'rc103-mark-foot';
            const pg = document.createElement('small');
            pg.textContent = bi('صفحه ', 'Page ') + fn(h.page);
            const jump = makeButton(bi('نمایش در سند', 'Go to mark'), 'box-arrow-up-right', () => revealAnnotation(h));
            const edit = makeButton(bi('ویرایش ظاهر', 'Edit appearance'), 'palette', () => editMarkAppearance(h, edit));
            foot.append(pg, jump, edit);
            row.append(head, quote, foot);
            hlList.appendChild(row);
        });
        document.getElementById('rc102MarkFilter')?.onchange();
        // anchored comments (own private + shared of visible periods)
        const uid = window.db.getCurrentUserId();
        const shared = window.db.getSharedPdfComments(readerState.currentArticle.id, uid);
        const all = shared.slice().sort((a, b) => a.page - b.page || a.id - b.id);
        if (!document.getElementById('rc102CommentSearch')) {
            const input = document.createElement('input');
            input.id = 'rc102CommentSearch';
            input.className = 'form-control form-control-sm mb-2';
            input.placeholder = bi('جستجوی نظرها', 'Search comments');
            input.setAttribute('aria-label', input.placeholder);
            input.oninput = () => { for (const row of cmList.querySelectorAll('[data-anchor-id]'))
                row.hidden = !row.textContent.toLocaleLowerCase().includes(input.value.toLocaleLowerCase()); };
            cmList.before(input);
        }
        if (all.length === 0) {
            cmList.innerHTML = '<p class="text-secondary small text-center py-3 mb-0">' + esc(tr('reader.no_anchor_comments', 'نظری روی متن ثبت نشده است.')) + '</p>';
        }
        all.forEach((c, index) => {
            const text = c.anchorJson && c.anchorJson.selectedText ? c.anchorJson.selectedText : '';
            const comment = window.db.data.articleComments.find(x => x.id === c.articleCommentId);
            const author = window.db.getUserById(c.authorId);
            const row = document.createElement('div');
            row.dataset.anchorId = c.id;
            row.className = 'rc6-comment-row rc102-note';
            row.innerHTML = '<div class="d-flex justify-content-between align-items-start gap-2 mb-1">' +
                '<a href="#" class="text-decoration-none"><i class="bi bi-chat-left-text me-1"></i>' +
                esc(bi('نظر ', 'Comment ') + fn(index + 1)) + '</a>' +
                '<span class="badge ' + (c.visibility === 'Shared' ? 'status-badge-primary' : 'status-badge-neutral') + '">' +
                esc(c.visibility === 'Shared' ? tr('reader.shared_badge', 'اشتراکی') : tr('reader.private_badge', 'خصوصی')) + '</span></div>' +
                '<blockquote class="rc102-quote">' + esc(text.slice(0, 160)) + '</blockquote>' + (comment ? '<p dir="auto" class="rc102-note-content">' + esc(comment.content) + '</p>' : '') +
                '<small class="text-secondary">' + (window.sasAvatarMarkup?.(c.authorId) || '') + esc(author ? author.displayName : '') + ' · ' + esc(tr('reader.page_word', 'صفحه')) + ' ' + fn(c.page) + '</small>';
            row.querySelector('a').addEventListener('click', (e) => { e.preventDefault(); revealAnnotation(c); });
            const jump = makeButton(bi('رفتن به متن', 'Go to text'), 'box-arrow-up-right', () => revealAnnotation(c));
            jump.classList.add('rc102-jump');
            const footer = document.createElement('div');
            footer.className = 'rc102-note-footer';
            footer.append(row.querySelector('small'), jump);
            row.append(footer);
            if (comment?.authorId === uid && window.db._canWriteCommentScope(comment.articleId, comment.articleShareId)) {
                const options = document.createElement('details');
                options.className = 'rc102-note-menu';
                const summary = document.createElement('summary');
                summary.textContent = '⋯';
                summary.title = bi('عملیات نظر', 'Comment actions');
                options.append(summary);
                options.append(makeButton(bi('ویرایش نظر', 'Edit comment'), 'pencil', () => { const bounds = row.getBoundingClientRect(); localEditor({ title: bi('ویرایش نظر', 'Edit comment'), quote: text, value: comment.content, x: bounds.left, y: bounds.top, save: v => { if (!window.db.editComment(comment.id, v))
                        return false; redrawMarks(); return true; } }); }), makeButton(bi('حذف نظر', 'Delete comment'), 'trash', () => window.sasConfirm({ title: bi('حذف نظر', 'Delete comment'), message: bi('نظر حذف شود؟', 'Remove comment?'), danger: true }, ok => { if (ok && window.db.deleteComment(comment.id))
                    redrawMarks(); })));
                row.append(options);
            }
            cmList.appendChild(row);
        });
        const filter = document.getElementById('rc102CommentSearch');
        if (filter)
            filter.oninput();
    }

export function bindPanelControls() {
        // panel toggle
        const body = document.querySelector('.reader-body');
        const panel = document.getElementById('readerPanel');
        const resize = document.createElement('input');
        resize.type = 'range';
        resize.min = '280';
        resize.max = '480';
        resize.value = '330';
        resize.className = 'rc102-panel-size';
        resize.title = bi('عرض پنل', 'Panel width');
        resize.setAttribute('aria-label', resize.title);
        const panelKey = 'matra-reader-panel:' + window.db.getCurrentUserId();
        let prefs = { side: document.documentElement.dir === 'rtl' ? 'left' : 'right', width: 330 };
        try {
            prefs = { ...prefs, ...JSON.parse(localStorage.getItem(panelKey) || '{}') };
        }
        catch { }
        prefs.side = prefs.side === 'left' ? 'left' : 'right';
        prefs.width = Math.min(480, Math.max(280, Number(prefs.width) || 330));
        resize.value = String(prefs.width);
        const applyPanel = () => { document.querySelector('.reader-body').dataset.panelSide = prefs.side; panel.style.setProperty('--reader-panel-width', prefs.width + 'px'); try {
            localStorage.setItem(panelKey, JSON.stringify(prefs));
        }
        catch { } };
        applyPanel();
        resize.oninput = () => { prefs.width = Number(resize.value); applyPanel(); };
        const side = makeButton(bi('تغییر سمت پنل', 'Move panel to other side'), 'arrow-left-right', () => { prefs.side = prefs.side === 'left' ? 'right' : 'left'; applyPanel(); });
        side.id = 'readerPanelSide';
        panel.querySelector('.reader-panel-head')?.insertBefore(side, document.getElementById('panelCloseBtn'));
        const sizeControl = document.createElement('details');
        sizeControl.className = 'rc103-panel-width';
        const summary = document.createElement('summary');
        summary.title = resize.title;
        summary.setAttribute('aria-label', resize.title);
        summary.innerHTML = '<i class="bi bi-arrows-expand-vertical" aria-hidden="true"></i>';
        sizeControl.append(summary, resize);
        panel.querySelector('.reader-panel-head')?.insertBefore(sizeControl, document.getElementById('panelCloseBtn'));
        document.getElementById('panelCloseBtn')?.addEventListener('click', () => setPanelClosed(true));
        matchMedia('(max-width:1024px)').addEventListener('change', e => setPanelClosed(e.matches));
        document.getElementById('panelToggle')?.addEventListener('click', () => openReaderPanel());
}
