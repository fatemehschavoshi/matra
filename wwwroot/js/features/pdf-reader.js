/**
 * pdf-reader.js — PDF Reader Workspace (P-28).
 * Requirement: FR-33 (view) · FR-34 (navigate/zoom 25–400% + fit) ·
 * FR-35 (search with per-hit jump) · FR-36 (private highlights) ·
 * FR-37 (bookmarks + lastReadPage resume) · FR-38 (anchored comments) ·
 * BR-06/BR-44 (access via controlled path, owner or active share only).
 *
 * Annotations use PAGE-NORMALIZED coordinates (0..1) so highlights never
 * move when zoom changes (spec 18). The original PDF file is never altered.
 */
(function () {
    'use strict';
    if (window.__pdfReaderBooted)
        return;
    window.__pdfReaderBooted = true;
    let pdfDoc = null, activeLoadingTask = null, activeRenderTask = null, fitMode = null;
    let failed = false;
    let currentPageNum = 1;
    let scale = 1.0;
    let baseViewport = null; // viewport at scale 1 of the current page
    let currentStudy = null;
    let currentArticle = null;
    let myShareId = null; // active ViewComment share (if recipient)
    let searchHits = []; // [{page, itemIndex}]
    let searchHitIndex = -1;
    // FR-33/35: prevent a browser-wide Select All while the authorized PDF is loading.
    document.addEventListener('keydown', e => {
        if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'a' && !e.target?.closest?.('input,textarea,select,[contenteditable],dialog') && !readyForActions)
            e.preventDefault();
    }, true);
    const canvas = document.getElementById('pdfCanvas');
    const ctx = canvas.getContext('2d');
    const container = document.getElementById('pdfContainer');
    const stage = document.getElementById('pdfStage') || container;
    let selectedTextId = null;
    let selectionAnchor = null;
    let selectWholeDocument = false, allTextPromise = null;
    let readyForActions = false;
    let tool = 'select', inkColor = '#F9DC55', inkOpacity = .45, inkWidth = .012, gesture = null, preview = null, toolBar = null;
    let textOnly = true, pointerSelecting = false, activeSettings = null;
    const colors = ['#F9DC55', '#87DF75', '#8AD8F0', '#F29BCB', '#EF6464', '#B99CF5', '#FFA94D', '#FFFFFF', '#111111', '#1D4ED8', '#16803D', '#C026D3', '#0D9488', '#8B4513', '#64748B'];
    const styles = { highlight: { color: '#F9DC55', opacity: .4, width: .018 }, ink: { color: '#1D4ED8', opacity: 1, width: .004 }, text: { color: '#111111', opacity: 1, width: .012 }, underline: { color: '#1D4ED8', opacity: 1, width: .004 }, strike: { color: '#EF6464', opacity: 1, width: .004 } };
    let undoStack = [], redoStack = [], rotation = 0, thumbGeneration = 0;
    let zoomSettling = false, anchorNavigating = false;
    let pageMode = 'single', pageStrip = null, stripObserver = null, stripGen = 0, stripSlots = [], stripTimer = null, stripSignature = '';
    const svgNS = 'http://www.w3.org/2000/svg';
    const pointRotate = (p, angle) => angle === 90 ? { x: 1 - p.y, y: p.x } : angle === 180 ? { x: 1 - p.x, y: 1 - p.y } : angle === 270 ? { x: p.y, y: 1 - p.x } : p;
    function transformRect(r, angle) { const a = pointRotate({ x: r.x, y: r.y }, angle), b = pointRotate({ x: r.x + r.width, y: r.y + r.height }, angle); return { x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), width: Math.abs(b.x - a.x), height: Math.abs(b.y - a.y) }; }
    function styleKey(t) { return t === 'marker' ? 'highlight' : t === 'select' || t === 'comment' || t === 'erase' ? 'highlight' : t; }
    function selectedStyle(t = tool) { return { tool: t, ...styles[styleKey(t)] }; }
    function addMark(anchor, style, page = anchor.page || currentPageNum) {
        if (!allowed() || !readyForActions || !currentStudy) {
            toast('warning', bi('ابتدا مقاله را به فهرست مطالعه اضافه کنید.', 'Add the article to your study list first.'));
            return null;
        }
        try {
            const record = window.db.addPdfAnnotation({ articleId: currentArticle.id, userStudyId: currentStudy.id, page, type: 'Highlight', anchorJson: { ...anchor, style } });
            if (!record)
                throw Error('denied');
            undoStack.push({ action: 'add', record: structuredClone(record) });
            redoStack = [];
            redrawMarks();
            return record;
        }
        catch (e) {
            toast('danger', bi('نشانه ذخیره نشد؛ دسترسی یا نسخه داده را بررسی کنید.', 'Mark not saved; check access or data version.'));
            return null;
        }
    }
    function redrawMarks() { syncHistoryButtons(); drawHighlightsForPage(currentPageNum); renderPanel(); if (pageStrip)
        for (const slot of stripSlots) {
            if (slot === stage.parentElement)
                continue;
            const c = slot.querySelector('canvas');
            slot.querySelector('.rc3-preview-overlay')?.remove();
            slot.querySelector('.rc6-comment-pins')?.remove();
            if (c)
                pagePreviewOverlay(slot, Number(slot.dataset.page), parseFloat(c.style.width), parseFloat(c.style.height));
        } syncTextSelection(); }
    function removeMark(id) { try {
        const rec = window.db.getStudyAnnotations(currentStudy?.id).find(x => x.id === id && x.type === 'Highlight');
        if (!rec || !allowed() || !window.db.removePdfAnnotation(id))
            return false;
        undoStack.push({ action: 'remove', record: structuredClone(rec) });
        redoStack = [];
        redrawMarks();
        return true;
    }
    catch (e) {
        toast('danger', bi('حذف انجام نشد.', 'Could not remove mark.'));
        return false;
    } }
    function syncHistoryButtons() { if (!toolBar)
        return; for (const [id, stack] of [['undo', undoStack], ['redo', redoStack]]) {
        const b = toolBar.querySelector('[data-history=' + id + ']');
        if (b)
            b.disabled = !readyForActions || !stack.length;
    } }
    function historyStep(redo) {
        const src = redo ? redoStack : undoStack, dst = redo ? undoStack : redoStack, op = src.at(-1);
        if (!op || !allowed())
            return;
        try {
            if (op.action === 'update') {
                const current = window.db.getStudyAnnotations(currentStudy.id).find(a => a.id === op.record.id);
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
                    for (const h of [...undoStack, ...redoStack]) {
                        if (h.record?.id === previousId)
                            h.record.id = r.id;
                        if (h.after?.id === previousId)
                            h.after.id = r.id;
                    }
                    if (selectedTextId === previousId)
                        selectedTextId = r.id;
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
    function downloadBlob(blob, name) { const url = URL.createObjectURL(blob), a = document.createElement('a'); a.href = url; a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(url), 1500); }
    function exportAnnotations(csv = false) { if (!allowed())
        return; const marks = currentStudy ? window.db.getStudyAnnotations(currentStudy.id) : []; const comments = window.db.getSharedPdfComments(currentArticle.id, window.db.getCurrentUserId()).map(a => ({ ...a, comment: window.db.data.articleComments.find(c => c.id === a.articleCommentId)?.content || '' })); const records = [...marks, ...comments]; if (csv) {
        const quote = v => '"' + String(v ?? '').replace(/^[=+@-]/, "'$&").replace(/"/g, '""') + '"';
        const rows = [['page', 'type', 'text', 'comment', 'color', 'createdAt'], ...records.map(r => [r.page, r.anchorJson?.style?.tool || r.type, r.anchorJson?.style?.text || r.anchorJson?.selectedText, r.comment, r.anchorJson?.style?.color, r.createdAt])];
        downloadBlob(new Blob(['\ufeff' + rows.map(r => r.map(quote).join(',')).join('\r\n')], { type: 'text/csv;charset=utf-8' }), 'matra-annotations.csv');
    }
    else
        downloadBlob(new Blob([JSON.stringify({ schemaVersion: '1.0.0', articleId: currentArticle.id, pdfFileId: currentArticle.pdfFileId, annotations: records }, null, 2)], { type: 'application/json' }), 'matra-annotations.json'); }
    async function exportOriginal(print = false) { if (!allowed())
        return; try {
        const file = window.db.data.storedFiles.find(f => f.id === currentArticle.pdfFileId);
        const bytes = await window.sasFiles.readPdfBytes(currentArticle, file);
        if (!allowed())
            return;
        const blob = new Blob([bytes], { type: 'application/pdf' });
        if (print) {
            const url = URL.createObjectURL(blob), a = document.createElement('a');
            a.href = url;
            a.target = '_blank';
            a.rel = 'noopener';
            a.click();
            setTimeout(() => URL.revokeObjectURL(url), 60000);
        }
        else
            downloadBlob(blob, file.originalName || 'article.pdf');
    }
    catch (e) {
        toast('danger', bi('دریافت فایل انجام نشد.', 'PDF could not be downloaded.'));
    } }
    // Optional personal export, explicitly requested after Phase 1. Original and contract stay unchanged.
    let exporting = false;
    async function exportMarked() {
        if (exporting || !allowed() || !readyForActions)
            return;
        exporting = true;
        const save = document.getElementById('rc4SavePdf');
        if (save)
            save.disabled = true;
        let task;
        try {
            const file = window.db.data.storedFiles.find(f => f.id === currentArticle.pdfFileId);
            const bytes = await window.sasFiles.readPdfBytes(currentArticle, file);
            if (!allowed())
                return;
            const privateMarks = (currentStudy ? window.db.getStudyAnnotations(currentStudy.id) : []).filter(a => a.type === 'Highlight');
            const comments = window.db.getSharedPdfComments(currentArticle.id, window.db.getCurrentUserId()).filter(a => a.authorId === window.db.getCurrentUserId());
            const records = [...privateMarks, ...comments];
            const name = (file.originalName || 'article.pdf').replace(/\.pdf$/i, '') + '-annotated.pdf';
            if (!records.length) {
                downloadBlob(new Blob([bytes], { type: 'application/pdf' }), name);
                return;
            }
            toast('info', bi('در حال ساخت نسخه مستقل PDF…', 'Preparing a separate annotated PDF…'));
            task = await pdfjsLib.openMatraPdf(new Uint8Array(bytes));
            const doc = task.doc, storage = doc.annotationStorage;
            let index = 0;
            for (const a of records) {
                if (!allowed())
                    return;
                if (a.page < 1 || a.page > doc.numPages)
                    throw Error('Invalid annotation page');
                const page = await doc.getPage(a.page), v = page.getViewport({ scale: 1 });
                const anchor = a.anchorJson, st = anchor.style || { tool: 'highlight', color: a.type === 'CommentAnchor' ? '#8AD8F0' : '#F9DC55', opacity: .4, width: .012 };
                const color = st.color.slice(1).match(/../g).map(x => parseInt(x, 16));
                const xy = p => v.convertToPdfPoint(p.x * v.width, p.y * v.height);
                const bounds = points => [Math.min(...points.map(p => p[0])), Math.min(...points.map(p => p[1])), Math.max(...points.map(p => p[0])), Math.max(...points.map(p => p[1]))];
                const rs = anchor.rects.map(r => ({ r, pts: [xy({ x: r.x, y: r.y }), xy({ x: r.x + r.width, y: r.y }), xy({ x: r.x, y: r.y + r.height }), xy({ x: r.x + r.width, y: r.y + r.height })] }));
                const rect = bounds(rs.flatMap(r => r.pts));
                const base = { pageIndex: a.page - 1, rect, rotation: 0, color, opacity: st.opacity, user: window.db.getUserById(a.authorId)?.displayName || 'MATRA' };
                const put = val => storage.setValue('pdfjs_internal_editor_matra_' + (++index), val);
                const line = pts => [NaN, NaN, NaN, NaN, ...pts[0], ...pts.slice(1).flatMap(p => [NaN, NaN, NaN, NaN, ...p])];
                if (['ink', 'marker', 'underline', 'strike'].includes(st.tool)) {
                    const paths = st.points ? [st.points.map(xy)] : rs.map(({ r }) => { const y = r.y + r.height * (st.tool === 'strike' ? .5 : .94); return [xy({ x: r.x, y }), xy({ x: r.x + r.width, y })]; });
                    const thickness = Math.max(.5, st.width * v.width * (st.points ? 1 : .35));
                    const box = bounds(paths.flat());
                    const pad = thickness / 2;
                    put({ ...base, annotationType: 15, rect: [box[0] - pad, box[1] - pad, box[2] + pad, box[3] + pad], thickness, paths: { points: paths.map(p => p.flat()), lines: paths.map(line) } });
                }
                else if (st.tool === 'text') {
                    const r = rs[0].r, c = document.createElement('canvas'), factor = 3, font = st.width * v.width * 2;
                    c.width = Math.max(1, Math.ceil(r.width * v.width * factor));
                    c.height = Math.max(1, Math.ceil(r.height * v.height * factor));
                    const g = c.getContext('2d');
                    g.scale(factor, factor);
                    g.fillStyle = st.color;
                    g.globalAlpha = st.opacity;
                    g.font = font + 'px Arial, sans-serif';
                    g.textBaseline = 'top';
                    g.direction = /[\u0600-\u06ff]/.test(st.text) ? 'rtl' : 'ltr';
                    g.textAlign = 'left';
                    const layout = measureTextMark(st.text, st, r, v.width, v.height);
                    for (const [i, row] of layout.lines.entries()) {
                        g.direction = /[\u0600-\u06ff]/.test(row) ? 'rtl' : 'ltr';
                        g.fillText(row, 0, i * font * 1.35);
                    }
                    const bitmap = await createImageBitmap(c);
                    put({ ...base, annotationType: 13, rotation: page.rotate, bitmapId: 'matra-text-' + index, bitmap, isSvg: false, popup: { contents: st.text, rect: [rect[2], rect[3] - 100, rect[2] + 180, rect[3]] } });
                }
                else {
                    const value = { ...base, annotationType: 9, quadPoints: rs.flatMap(r => r.pts.flat()), outlines: rs.map(({ pts: p }) => [...p[0], ...p[1], ...p[3], ...p[2]]) };
                    if (a.type === 'CommentAnchor') {
                        const comment = window.db.data.articleComments.find(c => c.id === a.articleCommentId);
                        if (!comment)
                            continue;
                        value.opacity = 0;
                        value.popup = { contents: comment.content, rect: [rect[2], rect[3] - 100, rect[2] + 180, rect[3]] };
                    }
                    put(value);
                }
            }
            const out = await doc.saveDocument();
            if (!allowed())
                return;
            if (out.length <= bytes.length)
                throw Error('PDF export did not write annotations');
            downloadBlob(new Blob([out], { type: 'application/pdf' }), name);
            toast('success', bi('نسخه PDF همراه نشانه‌های شما ذخیره شد.', 'Annotated copy saved.'));
        }
        catch (e) {
            console.error('MATRA annotated export', e);
            toast('danger', bi('ساخت PDF نشانه‌گذاری‌شده ناموفق بود. فایل اصلی محفوظ است.', 'Annotated PDF export failed. The original is unchanged.'));
        }
        finally {
            if (task)
                await task.destroy().catch(() => { });
            exporting = false;
            if (save)
                save.disabled = !readyForActions;
        }
    }
    function makeButton(label, icon, fn) { const b = document.createElement('button'); b.type = 'button'; b.className = 'btn btn-sm btn-outline-secondary'; b.title = label; b.setAttribute('aria-label', label); const i = document.createElement('i'); i.className = 'bi bi-' + icon; i.setAttribute('aria-hidden', 'true'); b.append(i); const t = document.createElement('span'); t.textContent = label; b.append(t); b.onclick = fn; return b; }
    function setPanelClosed(closed) { const body = document.querySelector('.reader-body'); body?.classList.toggle('panel-closed', closed); document.getElementById('rc6PanelBtn')?.setAttribute('aria-expanded', String(!closed)); }
    function openReaderPanel(tab) { setPanelClosed(false); if (tab)
        document.querySelector('[data-bs-target="#panel-' + tab + '"]')?.click(); }
    function makeGroup(cls, ...items) { const g = document.createElement('div'); g.className = 'rc5-tool-group' + (cls ? ' ' + cls : ''); for (const item of items) {
        if (item)
            g.append(item);
    } return g; }
    function setTool(t) { if (t !== 'select' && t !== 'text')
        clearTextSelection(); tool = t; stage.dataset.markTool = t; container.dataset.markTool = t; const st = styles[styleKey(t)]; inkColor = st.color; inkOpacity = st.opacity; inkWidth = st.width; syncSettings(); toolBar?.querySelectorAll('[data-tool]').forEach(b => { b.classList.toggle('active', b.dataset.tool === t || (t === 'marker' && b.dataset.tool === 'highlight')); b.setAttribute('aria-pressed', String(b.dataset.tool === t || (t === 'marker' && b.dataset.tool === 'highlight'))); }); }
    function swatch(c, fn) { const b = document.createElement('button'); b.type = 'button'; b.className = 'rc4-swatch'; b.style.background = c; b.title = c; b.setAttribute('aria-label', c); b.onclick = fn; return b; }
    function syncSettings() { if (!toolBar)
        return; for (const d of toolBar.querySelectorAll('[data-settings]')) {
        const st = styles[d.dataset.settings];
        d.querySelectorAll('.rc4-swatch').forEach(b => b.setAttribute('aria-pressed', String(b.title.toLowerCase() === st.color.toLowerCase())));
        const c = d.querySelector('input[type=color]');
        if (c)
            c.value = st.color;
        const ranges = d.querySelectorAll('input[type=range]');
        if (ranges.length) {
            ranges[0].value = st.width;
            ranges[1].value = st.opacity;
        }
        d.querySelector('.rc4-stroke-preview')?.style.setProperty('--ink', st.color);
        d.querySelector('.rc4-stroke-preview')?.style.setProperty('--thickness', Math.max(2, st.width * 600) + 'px');
        d.querySelector('.rc4-stroke-preview')?.style.setProperty('--opacity', st.opacity);
        d.querySelector('summary')?.style.setProperty('--ink', st.color);
    } }
    function makeSettings(id) { const d = document.createElement('details'); d.className = 'rc3-ink-options rc4-settings'; d.dataset.settings = id; const sum = document.createElement('summary'); sum.title = bi('تنظیمات ابزار', 'Tool settings'); sum.setAttribute('aria-label', bi('تنظیمات ', 'Settings: ') + id); sum.innerHTML = '<i class="bi bi-chevron-down" aria-hidden="true"></i>'; const panel = document.createElement('div'); panel.className = 'rc3-ink-panel'; const label = document.createElement('strong'); label.textContent = bi('رنگ‌ها', 'Colors'); panel.append(label); const palette = document.createElement('div'); palette.className = 'rc3-palette'; const st = styles[id]; const update = () => { if (styleKey(tool) === id) {
        inkColor = st.color;
        inkOpacity = st.opacity;
        inkWidth = st.width;
    } syncSettings(); }; for (const c of colors)
        palette.append(swatch(c, () => { st.color = c; update(); })); const color = document.createElement('input'); color.type = 'color'; color.value = st.color; color.setAttribute('aria-label', bi('رنگ دلخواه', 'Custom color')); color.oninput = () => { st.color = color.value; update(); }; palette.append(color); panel.append(palette); const preview = document.createElement('div'); preview.className = 'rc4-stroke-preview'; preview.append(document.createElement('span')); panel.append(preview); for (const [name, key, min, max, step] of [[bi('ضخامت', 'Thickness'), 'width', .001, .05, .001], [bi('شفافیت', 'Opacity'), 'opacity', .1, 1, .05]]) {
        const l = document.createElement('label');
        l.textContent = name;
        const input = document.createElement('input');
        input.type = 'range';
        input.min = min;
        input.max = max;
        input.step = step;
        input.value = st[key];
        input.oninput = () => { st[key] = Number(input.value); update(); };
        l.append(input);
        panel.append(l);
    } if (id === 'highlight') {
        const l = document.createElement('label');
        l.className = 'rc4-check';
        const check = document.createElement('input');
        check.type = 'checkbox';
        check.checked = textOnly;
        check.onchange = () => { textOnly = check.checked; setTool(textOnly ? 'highlight' : 'marker'); };
        l.append(check, bi('فقط متن', 'Text only highlight'));
        panel.append(l);
    } d.append(sum, panel); d.addEventListener('toggle', () => { if (d.open) {
        for (const other of toolBar.querySelectorAll('details[open]'))
            if (other !== d)
                other.open = false;
        setTool(id === 'highlight' && !textOnly ? 'marker' : id);
    } }); return d; }
    function buildReaderTools() {
        if (toolBar)
            return;
        toolBar = document.createElement('div');
        toolBar.className = 'rc3-reader-tools rc5-reader-tools';
        toolBar.setAttribute('role', 'group');
        toolBar.setAttribute('aria-label', bi('ابزار حاشیه‌نویسی', 'Annotation tools'));
        const pick = (id) => { const a = captureSelection() || selectionAnchor; setTool(id === 'highlight' && !textOnly ? 'marker' : id); if (a && ['highlight', 'underline', 'strike'].includes(id)) {
            addMark(a, selectedStyle(id));
            clearSelection();
        }
        else if (a && id === 'comment') {
            openAnchoredComment(a);
            clearSelection();
        } };
        const selectBtn = makeButton(bi('انتخاب', 'Select'), 'cursor', () => pick('select'));
        selectBtn.dataset.tool = 'select';
        const highlightBtn = makeButton(bi('هایلایت', 'Highlight'), 'highlighter', () => pick('highlight'));
        highlightBtn.dataset.tool = 'highlight';
        const commentBtn = makeButton(bi('نظر', 'Comment'), 'chat-left-text', () => pick('comment'));
        commentBtn.dataset.tool = 'comment';
        const drawBtn = makeButton(bi('قلم', 'Draw'), 'pen', () => pick('ink'));
        drawBtn.dataset.tool = 'ink';
        const textBtn = makeButton(bi('متن', 'Text'), 'fonts', () => pick('text'));
        textBtn.dataset.tool = 'text';
        const eraseBtn = makeButton(bi('پاک‌کن', 'Eraser'), 'eraser', () => pick('erase'));
        eraseBtn.dataset.tool = 'erase';
        const selectGroup = makeGroup('rc5-tool-group--primary', selectBtn, highlightBtn, makeSettings('highlight'), commentBtn);
        const drawGroup = makeGroup('rc5-tool-group--primary', drawBtn, makeSettings('ink'), textBtn, makeSettings('text'), eraseBtn);
        const more = document.createElement('details');
        more.className = 'rc3-ink-options rc4-more';
        const moreTitle = document.createElement('summary');
        moreTitle.innerHTML = '<i class="bi bi-three-dots" aria-hidden="true"></i>';
        moreTitle.title = bi('ابزارهای بیشتر', 'More tools');
        moreTitle.setAttribute('aria-label', bi('ابزارهای بیشتر', 'More tools'));
        const morePanel = document.createElement('div');
        morePanel.className = 'rc3-ink-panel';
        for (const [id, icon, label] of [['underline', 'type-underline', bi('زیرخط', 'Underline')], ['strike', 'type-strikethrough', bi('خط‌خورده', 'Strike')], ['marker', 'brush', bi('ماژیک آزاد', 'Free marker')]]) {
            const b = makeButton(label, icon, () => { pick(id); more.open = false; });
            b.dataset.tool = id;
            morePanel.append(b);
        }
        morePanel.append(makeButton(bi('چرخش', 'Rotate'), 'arrow-repeat', () => { rotation = (rotation + 90) % 360; renderPage(currentPageNum); }));
        morePanel.append(makeButton(bi('نمایش بندانگشتی', 'Show pages'), 'grid-3x3-gap', () => toggleThumbnails()));
        const modesWrap = document.createElement('label');
        modesWrap.className = 'small';
        modesWrap.textContent = bi('چیدمان صفحه', 'Page layout');
        const modes = document.createElement('select');
        modes.id = 'rc3PageMode';
        modes.className = 'form-select form-select-sm rc3-page-mode';
        modes.setAttribute('aria-label', bi('حالت نمایش صفحات', 'Page layout'));
        for (const [value, label] of [['single', bi('تک‌صفحه', 'Single page')], ['continuous', bi('پیوسته', 'Continuous')], ['spread', bi('دوصفحه‌ای', 'Two pages')]]) {
            const o = document.createElement('option');
            o.value = value;
            o.textContent = label;
            modes.append(o);
        }
        modes.onchange = () => switchPageMode(modes.value);
        modesWrap.append(modes);
        morePanel.append(modesWrap);
        const exp = document.createElement('details');
        exp.className = 'rc3-ink-options';
        const e = document.createElement('summary');
        e.textContent = bi('خروجی', 'Export');
        const menu = document.createElement('div');
        menu.className = 'rc3-ink-panel';
        menu.append(makeButton(bi('PDF همراه نشانه‌ها', 'Annotated PDF'), 'file-earmark-pdf', () => exportMarked()), makeButton(bi('PDF اصلی', 'Original PDF'), 'download', () => exportOriginal()), makeButton(bi('باز کردن برای چاپ', 'Open for printing'), 'printer', () => exportOriginal(true)), makeButton(bi('نشانه‌ها JSON', 'Annotations JSON'), 'filetype-json', () => exportAnnotations()), makeButton(bi('گزارش CSV', 'Annotations CSV'), 'filetype-csv', () => exportAnnotations(true)));
        exp.append(e, menu);
        e.innerHTML = '<i class="bi bi-download" aria-hidden="true"></i>';
        e.title = bi('خروجی‌های دیگر', 'Other exports');
        e.setAttribute('aria-label', e.title);
        const tone = document.getElementById('readingThemeGroup');
        if (tone) {
            const label = document.createElement('span');
            label.className = 'rc101-menu-label';
            label.textContent = bi('رنگ کاغذ', 'Paper appearance');
            morePanel.append(label, tone);
        }
        if (window.settings?.setTheme) {
            const label = document.createElement('label');
            label.className = 'rc101-menu-label';
            label.textContent = bi('تم سامانه', 'Interface theme');
            const picker = document.createElement('select');
            picker.className = 'form-select form-select-sm';
            picker.id = 'rc101Theme';
            picker.setAttribute('aria-label', bi('تم سامانه', 'Interface theme'));
            for (const [v, fa, en] of [['classic', 'کلاسیک', 'Classic'], ['lavender', 'بنفش ملایم', 'Lavender'], ['ivory', 'عاجی', 'Ivory'], ['midnight', 'نیمه‌شب', 'Midnight'], ['graphite', 'گرافیت', 'Graphite'], ['ocean', 'اقیانوس', 'Ocean'], ['violet', 'بنفش تیره', 'Violet'], ['amoled', 'مشکی', 'AMOLED']]) {
                const opt = document.createElement('option');
                opt.value = v;
                opt.textContent = bi(fa, en);
                picker.append(opt);
            }
            picker.value = document.documentElement.dataset.theme || 'classic';
            picker.onchange = () => window.settings.setTheme(picker.value);
            label.append(picker);
            morePanel.append(label);
        }
        const focus = document.getElementById('focusModeBtn');
        if (focus) {
            const label = document.createElement('span');
            label.textContent = bi('مطالعه متمرکز', 'Focus mode');
            focus.append(label);
            morePanel.append(focus);
            focus.addEventListener('click', () => more.open = false);
        }
        more.append(moreTitle, morePanel);
        const undo = makeButton(bi('واگرد', 'Undo'), 'arrow-counterclockwise', () => historyStep(false)), redo = makeButton(bi('تکرار', 'Redo'), 'arrow-clockwise', () => historyStep(true));
        undo.dataset.history = 'undo';
        redo.dataset.history = 'redo';
        const historyGroup = makeGroup('rc5-tool-group--compact', undo, redo, more);
        const save = makeButton(bi('ذخیره PDF همراه نشانه‌ها', 'Save annotated PDF'), 'floppy', () => exportMarked());
        save.id = 'rc4SavePdf';
        save.classList.add('rc5-save-btn');
        const panelBtn = makeButton(bi('ابزارهای مطالعه', 'Study tools'), 'layout-sidebar-inset', () => { const body = document.querySelector('.reader-body'); setPanelClosed(!body.classList.contains('panel-closed')); });
        panelBtn.id = 'rc6PanelBtn';
        panelBtn.setAttribute('aria-controls', 'readerPanel');
        const searchBtn = makeButton(bi('جستجو در PDF', 'Search PDF'), 'search', () => { openReaderPanel('search'); document.getElementById('searchText').focus(); });
        searchBtn.id = 'rc101Search';
        const pages = makeButton(bi('بندانگشتی صفحات', 'Page thumbnails'), 'grid-3x3-gap', () => toggleThumbnails());
        pages.id = 'rc101Pages';
        pages.setAttribute('aria-controls', 'rc3Thumbnails');
        pages.setAttribute('aria-expanded', 'false');
        const settingsBtn = makeButton(bi('تنظیمات سامانه', 'Settings'), 'gear', () => document.getElementById('sasSettingsGear')?.click());
        settingsBtn.id = 'rc103Settings';
        const langBtn = makeButton(bi('تغییر زبان به انگلیسی', 'Switch language to Persian'), 'globe2', () => window.i18n.setLang(document.documentElement.lang === 'fa' ? 'en' : 'fa'));
        langBtn.id = 'rc103Language';
        const actions = makeGroup('rc101-actions', pages, searchBtn, panelBtn, settingsBtn, langBtn, save, exp);
        const editGroup = makeGroup('reader-edit-group', selectGroup, drawGroup, historyGroup);
        const nav = document.querySelector('.reader-navigation');
        // Small screens: reveal only the tool group the reader needs.
        editGroup.id = 'readerEditGroup';
        actions.id = 'readerFileGroup';
        const compact = document.createElement('div');
        compact.className = 'reader-mobile-controls';
        const mobileEdit = makeButton(bi('نشانه‌گذاری','Mark up'), 'highlighter', () => toggleMobile('edit'));
        const mobileFile = makeButton(bi('فایل و تنظیمات','File & settings'), 'three-dots', () => toggleMobile('file'));
        mobileEdit.setAttribute('aria-controls', editGroup.id);
        mobileFile.setAttribute('aria-controls', actions.id);
        mobileEdit.setAttribute('aria-expanded', 'false');
        mobileFile.setAttribute('aria-expanded', 'false');
        function toggleMobile(group) {
            toolBar.dataset.mobileGroup = toolBar.dataset.mobileGroup === group ? '' : group;
            mobileEdit.setAttribute('aria-expanded', String(toolBar.dataset.mobileGroup === 'edit'));
            mobileFile.setAttribute('aria-expanded', String(toolBar.dataset.mobileGroup === 'file'));
        }
        const mobileSearch = makeButton(bi('جستجو','Search'), 'search', () => searchBtn.click());
        const mobilePanel = makeButton(bi('ابزار مطالعه','Study tools'), 'layout-sidebar-inset', () => panelBtn.click());
        compact.append(mobileEdit, mobileSearch, mobilePanel, mobileFile);
        toolBar.append(editGroup, nav, actions, compact);
        (document.getElementById('readerControls') || document.querySelector('.reader-toolbar')).append(toolBar);
        setTool('select');
        // Selection menu mirrors Edge; preserve the actual range when clicking a toolbar button.
        toolBar.addEventListener('click', e => { if (innerWidth <= 1024 && e.target.closest('button[data-tool]')) { toolBar.dataset.mobileGroup = ''; mobileEdit.setAttribute('aria-expanded','false'); mobileFile.setAttribute('aria-expanded','false'); } });
        toolBar.addEventListener('pointerdown', e => { if (e.target.closest('button[data-tool]'))
            e.preventDefault(); });
        container.addEventListener('contextmenu', e => { const a = captureSelection(); if (!allowed())
            return; if (a) {
            e.preventDefault();
            selectionAnchor = a;
            showTip(e.clientX, e.clientY, true);
        }
        else {
            const hit = markAt(e);
            if (hit) {
                e.preventDefault();
                openMarkMenu(hit, e.clientX, e.clientY);
            }
        } });
        document.addEventListener('pointerdown', e => { if (!e.target.closest('#rc4MarkMenu'))
            document.getElementById('rc4MarkMenu')?.remove(); for (const d of toolBar.querySelectorAll('details[open]'))
            if (!d.contains(e.target))
                d.open = false; });
        document.addEventListener('keydown', e => {
            const editing = e.target?.closest?.('input,textarea,select,[contenteditable],dialog,.rc102-editor');
            if (editing)
                return;
            if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'a') {
                e.preventDefault();
                if (!readyForActions || !allowed())
                    return;
                clearTextSelection();
                setTool('select');
                const layer = stage.querySelector('.pdf-text-layer');
                if (layer) {
                    const r = document.createRange();
                    r.selectNodeContents(layer);
                    getSelection().removeAllRanges();
                    getSelection().addRange(r);
                }
                selectWholeDocument = true;
                window.__matraAllPdfText = '';
                const doc = pdfDoc;
                allTextPromise = (async () => { const parts = []; for (let i = 1; i <= doc.numPages; i++) {
                    if (!allowed() || !selectWholeDocument)
                        return;
                    const content = await (await doc.getPage(i)).getTextContent();
                    parts.push(content.items.map(x => x.str + (x.hasEOL ? '\n' : ' ')).join(''));
                } if (selectWholeDocument)
                    window.__matraAllPdfText = parts.join('\n\n'); return parts.join('\n\n'); })().catch(e => { console.warn('PDF text extraction', e); return ''; });
            }
            else if (!readyForActions || !allowed())
                return;
            else if (e.key === 'Delete' && selectedTextId) {
                e.preventDefault();
                if (removeMark(selectedTextId))
                    clearTextSelection();
            }
            else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'c' && selectWholeDocument) {
                if (!window.__matraAllPdfText) {
                    e.preventDefault();
                    toast('info', bi('متن همه صفحات در حال آماده‌سازی است. پس از آماده شدن دوباره کپی کنید.', 'Preparing all pages. Copy again when ready.'));
                    allTextPromise?.then(t => { if (t && selectWholeDocument)
                        toast('success', bi('متن آماده کپی است.', 'Document text is ready to copy.')); });
                }
            }
            else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'p') {
                e.preventDefault();
                exportOriginal(true);
            }
            else if ((e.ctrlKey || e.metaKey) && ['+', '=', '-', '0'].includes(e.key)) {
                e.preventDefault();
                if (e.key === '0') {
                    fitMode = null;
                    scale = 1;
                    renderPage(currentPageNum);
                }
                else
                    document.getElementById(e.key === '-' ? 'zoomOut' : 'zoomIn').click();
            }
            else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') {
                e.preventDefault();
                historyStep(true);
            }
            else if (e.key === 'Home' || e.key === 'End') {
                e.preventDefault();
                goToPage(e.key === 'Home' ? 1 : pdfDoc.numPages);
            }
            else if (e.key === 'Escape') {
                setTool('select');
                clearTextSelection();
                clearSelection();
                toolBar.querySelectorAll('details[open]').forEach(d => d.open = false);
            }
            else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
                e.preventDefault();
                exportMarked();
            }
            else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'f') {
                e.preventDefault();
                openReaderPanel('search');
                document.getElementById('searchText').focus();
            }
            else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
                e.preventDefault();
                historyStep(e.shiftKey);
            }
            else if ((e.ctrlKey || e.metaKey) && e.key === '\\') {
                e.preventDefault();
                document.getElementById(fitMode === 'width' ? 'fitPage' : 'fitWidth').click();
            }
            else if ((e.ctrlKey || e.metaKey) && ['[', ']'].includes(e.key)) {
                e.preventDefault();
                rotation = (rotation + (e.key === ']' ? 90 : 270)) % 360;
                renderPage(currentPageNum);
            }
            else if (e.key === 'PageDown' || e.key === 'PageUp') {
                e.preventDefault();
                goToPage(currentPageNum + (e.key === 'PageDown' ? 1 : -1));
            }
        }, true);
        bindFreeDrawing();
        container.addEventListener('scroll', () => { if (anchorNavigating || zoomSettling || pageMode === 'single' || !pageStrip || rendering || gesture || pointerSelecting || tool !== 'select')
            return; clearTimeout(stripTimer); stripTimer = setTimeout(() => { if (anchorNavigating || zoomSettling || !pageStrip || rendering || gesture || pointerSelecting || tool !== 'select' || !window.getSelection()?.isCollapsed)
            return; const bounds = container.getBoundingClientRect(), center = (bounds.top + bounds.bottom) / 2; let best = null, dist = Infinity; for (const slot of stripSlots) {
            const r = slot.getBoundingClientRect();
            if (r.bottom < bounds.top || r.top > bounds.bottom)
                continue;
            const d = Math.abs((r.top + r.bottom) / 2 - center);
            if (d < dist) {
                dist = d;
                best = slot;
            }
        } if (best && Number(best.dataset.page) !== currentPageNum)
            renderPage(Number(best.dataset.page)); }, 350); }, { passive: true });
    }
    function svgMark(parent, style, points, angle = rotation) { const svg = document.createElementNS(svgNS, 'svg'); const w = parent.clientWidth || parseFloat(canvas.style.width) || 600, h = parent.clientHeight || parseFloat(canvas.style.height) || 800; svg.setAttribute('viewBox', `0 0 ${w} ${h}`); svg.setAttribute('preserveAspectRatio', 'none'); svg.classList.add('rc3-ink-svg'); const path = document.createElementNS(svgNS, 'polyline'); path.setAttribute('points', points.map(p => { const q = pointRotate(p, angle); return `${q.x * w},${q.y * h}`; }).join(' ')); path.setAttribute('fill', 'none'); path.setAttribute('stroke', style.color); path.setAttribute('stroke-width', style.width * (angle % 180 ? h : w)); path.setAttribute('stroke-opacity', style.opacity); path.setAttribute('stroke-linecap', 'round'); path.setAttribute('stroke-linejoin', 'round'); svg.append(path); parent.append(svg); return svg; }
    function markAt(e) { const host = e.target.closest('.pdf-stage,.rc3-page-preview') || e.target.closest('.rc3-page-slot')?.querySelector('.pdf-stage,.rc3-page-preview'), c = host?.querySelector('canvas'); if (!c || !currentStudy || !allowed())
        return null; const b = c.getBoundingClientRect(), p = pointRotate({ x: (e.clientX - b.left) / b.width, y: (e.clientY - b.top) / b.height }, (360 - rotation) % 360), page = Number(host.closest('.rc3-page-slot')?.dataset.page) || currentPageNum; const near = (a, b) => Math.hypot(a.x - b.x, a.y - b.y); return window.db.getStudyAnnotations(currentStudy.id).filter(a => a.type === 'Highlight' && a.page === page).reverse().find(a => { const st = a.anchorJson.style; if (st?.points)
        return st.points.some(q => near(q, p) < Math.max(.012, st.width * .8)); return a.anchorJson.rects.some(r => p.x >= r.x - .008 && p.x <= r.x + r.width + .008 && p.y >= r.y - .008 && p.y <= r.y + r.height + .008); }); }
    function openMarkMenu(mark, x, y) { document.getElementById('rc4MarkMenu')?.remove(); const d = document.createElement('div'); d.id = 'rc4MarkMenu'; d.className = 'reader-selection-tip rc4-selection-menu'; const old = mark.anchorJson.style || selectedStyle('highlight'); const update = color => { try {
        if (allowed() && window.db.updatePdfAnnotationStyle(mark.id, { ...old, color }, mark.rowVersion))
            redrawMarks();
        else
            toast('warning', bi('نشانه تغییر کرده است.', 'Mark has changed.'));
    }
    finally {
        d.remove();
    } }; const palette = document.createElement('div'); palette.className = 'rc4-quick-palette'; for (const color of colors.slice(0, 7))
        palette.append(swatch(color, () => update(color))); d.append(palette, makeButton(bi('حذف', 'Remove'), 'trash', () => { removeMark(mark.id); d.remove(); })); document.body.append(d); d.style.left = Math.max(8, Math.min(x, innerWidth - d.offsetWidth - 8)) + 'px'; d.style.top = Math.max(8, Math.min(y, innerHeight - d.offsetHeight - 8)) + 'px'; }
    // FR-36/38: compact local editor; coordinates are relative to the actual PDF canvas.
    function localEditor({ title, quote = '', value = '', x, y, inline = false, style, save }) {
        document.querySelector('.rc102-editor')?.remove();
        const prior = document.activeElement;
        const d = document.createElement('form');
        d.className = 'rc102-editor' + (inline ? ' rc102-inline' : '');
        d.setAttribute('role', 'dialog');
        d.setAttribute('aria-label', title);
        const h = document.createElement('strong');
        h.textContent = title;
        d.append(h);
        if (quote) {
            const q = document.createElement('blockquote');
            q.textContent = quote.slice(0, 240);
            d.append(q);
        }
        const input = document.createElement('textarea');
        input.className = 'form-control';
        input.rows = inline ? 1 : 3;
        input.maxLength = 1000;
        input.value = value;
        input.dir = 'auto';
        input.setAttribute('aria-label', title);
        if (style) {
            input.style.color = style.color;
            // Keep the editor legible; the saved text uses the actual PDF point size.
            input.style.fontSize = '16px';
        }
        d.append(input);
        const actions = document.createElement('div');
        actions.className = 'rc102-editor-actions';
        const cancel = makeButton(bi('انصراف', 'Cancel'), 'x', () => close());
        const ok = document.createElement('button');
        ok.type = 'submit';
        ok.className = 'btn btn-primary btn-sm';
        ok.textContent = bi('ثبت', 'Save');
        actions.append(cancel, ok);
        d.append(actions);
        if (inline) {
            d.prepend(input);
            h.classList.add('visually-hidden');
            input.style.textAlign = 'left';
        }
        const close = () => { d.remove(); prior?.focus?.({ preventScroll: true }); };
        d.addEventListener('submit', e => { e.preventDefault(); if (input.value.trim() && save(input.value.trim()) !== false)
            close(); });
        d.addEventListener('keydown', e => { if (e.key === 'Escape') {
            e.preventDefault();
            e.stopPropagation();
            close();
        } if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
            e.preventDefault();
            d.requestSubmit();
        } });
        input.addEventListener('input', () => { input.style.height = 'auto'; input.style.height = Math.min(180, input.scrollHeight + 4) + 'px'; });
        document.body.append(d);
        const place = () => { d.style.left = Math.max(8, Math.min(x ?? innerWidth / 2 - d.offsetWidth / 2, innerWidth - d.offsetWidth - 8)) + 'px'; d.style.top = Math.max(8, Math.min(y ?? innerHeight / 2 - d.offsetHeight / 2, innerHeight - d.offsetHeight - 8)) + 'px'; };
        place();
        input.focus({ preventScroll: true });
        return d;
    }
    // FR-36 / BR-31 / BR-45: text is a private mark. Font ratio and box geometry
    // are independent fields in the frozen Phase 2 contract. Canvas and DOM use
    // the same measured lines, including Persian shaping and explicit newlines.
    const {measureTextMark,textGeometry} = window.matraTextLayout;
    function paintTextMark(el, style, raw, width, height) {
        const w = rotation % 180 ? height : width, h = rotation % 180 ? width : height;
        const layout = measureTextMark(style.text, style, raw, w, h);
        // Keep the unrotated text box and rotate it with the PDF around its centre.
        const r = transformRect(raw, rotation);
        el.style.left = ((r.x + r.width / 2) * width - raw.width * w / 2) + 'px';
        el.style.top = ((r.y + r.height / 2) * height - raw.height * h / 2) + 'px';
        el.style.width = raw.width * w + 'px';
        el.style.height = raw.height * h + 'px';
        el.style.transform = rotation ? `rotate(${rotation}deg)` : 'none';
        el.style.fontSize = layout.font + 'px';
        el.style.whiteSpace = 'pre';
        el.textContent = layout.lines.join('\n');
    }
    // FR-36 / BR-31 / BR-45: private text marks, versioned edits and normalized geometry.
    function commitText(record, style, rect) {
        const before = structuredClone(record), updated = window.db.updatePdfTextAnnotation(record.id, style, rect, record.rowVersion);
        if (!updated) {
            toast('warning', bi('تغییر ذخیره نشد؛ دوباره تلاش کنید.', 'Could not save the change. Try again.'));
            return false;
        }
        undoStack.push({ action: 'update', record: before, after: structuredClone(updated), version: updated.rowVersion });
        redoStack = [];
        redrawMarks();
        return true;
    }
    function textModeKey(record) { return 'matra_text_single:' + window.db.getCurrentUserId() + ':' + record.id + ':' + record.createdAt; }
    function isSingleLine(record) { try { return localStorage.getItem(textModeKey(record)) === '1'; } catch { return false; } }
    function setSingleLine(record, value) { try { localStorage.setItem(textModeKey(record),value?'1':'0'); } catch {} }
    function singleLineGeometry(style,rect,w,h,expand=false) {
        const text=style.text.replace(/\s*\n\s*/g,' '), next={...style,text};
        const max=1-rect.x, available=expand?max:Math.min(max,rect.width);
        let natural=measureTextMark(text,next,{...rect,width:available},w,h).naturalWidth;
        if(natural>available){next.width=Math.max(.001,next.width*(available/natural)*.985);natural=measureTextMark(text,next,{...rect,width:available},w,h).naturalWidth;}
        if(natural>available) return null;
        const geometry=textGeometry(next,{...rect,width:expand?Math.min(max,Math.max(rect.width,natural)):available},w,h);
        return geometry?{style:next,rect:geometry}:null;
    }
    function clearTextSelection() { selectedTextId = null; syncTextSelection(); }
    function syncTextSelection() {
        document.getElementById('readerTextActions')?.remove();
        container.querySelectorAll('.rc103-text-selected').forEach(n => n.classList.remove('rc103-text-selected'));
        document.querySelectorAll('.reader-text-resize').forEach(n=>n.remove());
        if (!selectedTextId || !allowed() || !currentStudy)
            return;
        const record = window.db.getStudyAnnotations(currentStudy.id).find(a => a.id === selectedTextId && a.anchorJson?.style?.tool === 'text');
        const node = container.querySelector('[data-text-mark-id="' + selectedTextId + '"]');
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
        const w = rotation % 180 ? box.height : box.width, h = rotation % 180 ? box.width : box.height;
        const pageWidth = w / scale;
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
            const markBox=node.getBoundingClientRect(),start=edge==='start',reverse=rotation===180||rotation===270;
            handle.style.left=((rotation%180?markBox.left+markBox.width/2:((start!==reverse)?markBox.left:markBox.right)))+'px';
            handle.style.top=((rotation%180?((start!==reverse)?markBox.top:markBox.bottom):markBox.top+markBox.height/2))+'px';
            handle.style.cursor=rotation%180?'ns-resize':'ew-resize';
            handle.addEventListener('pointerdown',e=>{
                if(e.button!==0)return;e.preventDefault();e.stopPropagation();handle.setPointerCapture(e.pointerId);
                const initial={x:e.clientX,y:e.clientY};let nextRect={...rect};
                const move=ev=>{const dx=ev.clientX-initial.x,dy=ev.clientY-initial.y;const delta=(rotation===90?dy:rotation===180?-dx:rotation===270?-dy:dx)/w;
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
    function editPageText(host, c, p, page, clientX, clientY, record = null) {
        const style = record?.anchorJson.style || selectedStyle('text');
        const b = c.getBoundingClientRect(), display = pointRotate(p, rotation);
        localEditor({ title: bi('متن روی صفحه', 'Page text'), value: style.text || '', inline: true, x: b.left + display.x * b.width, y: b.top + display.y * b.height, style, save: v => {
                const originalW = rotation % 180 ? b.height : b.width, originalH = rotation % 180 ? b.width : b.height;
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
    function bindFreeDrawing() {
        const clamp = v => Math.min(.9999, Math.max(0, v));
        const pos = (e, c) => { const b = c.getBoundingClientRect(); return pointRotate({ x: clamp((e.clientX - b.left) / b.width), y: clamp((e.clientY - b.top) / b.height) }, (360 - rotation) % 360); };
        container.addEventListener('pointerdown', e => {
            if (!allowed() || !readyForActions || e.button !== 0 || e.target.closest('button'))
                return;
            const annotationTarget = e.target.closest('[data-text-mark-id]');
            if (!annotationTarget)
                clearTextSelection();
            if (!['ink', 'marker', 'text', 'erase'].includes(tool) && !(tool === 'select' && annotationTarget))
                return;
            const host = e.target.closest('.pdf-stage,.rc3-page-preview') || e.target.closest('.rc3-page-slot')?.querySelector('.pdf-stage,.rc3-page-preview');
            const c = host?.querySelector('canvas');
            if (!c)
                return;
            e.preventDefault();
            const page = Number(host.closest('.rc3-page-slot')?.dataset.page) || currentPageNum, p = pos(e, c);
            if (tool === 'erase') {
                const hit = markAt(e);
                if (hit)
                    removeMark(hit.id);
                return;
            }
            if (!currentStudy) {
                toast('warning', bi('ابتدا مطالعه را اضافه کنید.', 'Add to studies first.'));
                return;
            }
            if (tool === 'text' || annotationTarget) {
                const existing = annotationTarget ? window.db.getStudyAnnotations(currentStudy.id).find(a => a.id === Number(annotationTarget.dataset.textMarkId)) : markAt(e);
                if (existing?.anchorJson?.style?.tool === 'text') {
                    const node = annotationTarget || host.parentElement.querySelector('[data-text-mark-id="' + existing.id + '"]') || host.querySelector('[data-text-mark-id="' + existing.id + '"]');
                    node?.classList.add('rc103-text-selected');
                    gesture = { id: e.pointerId, textRecord: existing, start: p, clientX: e.clientX, clientY: e.clientY, page, host, c, node };
                    container.setPointerCapture(e.pointerId);
                }
                else
                    editPageText(host, c, p, page, e.clientX, e.clientY);
                return;
            }
            gesture = { id: e.pointerId, points: [p], style: selectedStyle(), page, host, c };
            container.setPointerCapture(e.pointerId);
        });
        container.addEventListener('pointermove', e => { if (tool === 'erase' && e.buttons === 1 && allowed()) {
            const hit = markAt(e);
            if (hit)
                removeMark(hit.id);
            return;
        } if (!gesture || gesture.id !== e.pointerId)
            return; const p = pos(e, gesture.c); if (gesture.textRecord) {
            gesture.end = p;
            if (gesture.node)
                gesture.node.style.setProperty('translate', `${e.clientX - gesture.clientX}px ${e.clientY - gesture.clientY}px`);
            return;
        } const last = gesture.points.at(-1); if (Math.hypot(p.x - last.x, p.y - last.y) < .001 || gesture.points.length >= 4000)
            return; gesture.points.push(p); preview?.remove(); preview = svgMark(gesture.host, gesture.style, gesture.points); });
        function finish(e, cancel = false) { if (!gesture || gesture.id !== e.pointerId)
            return; const g = gesture; gesture = null; preview?.remove(); preview = null; if (g.node) {
            g.node.style.removeProperty('translate');
            g.node.classList.remove('rc103-text-selected');
        } if (cancel)
            return; if (g.textRecord) {
            const old = g.textRecord.anchorJson.rects[0], end = g.end || g.start, dx = end.x - g.start.x, dy = end.y - g.start.y;
            selectedTextId = g.textRecord.id;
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
            return; const record = window.db.getStudyAnnotations(currentStudy.id).find(a => a.id === Number(n.dataset.textMarkId)); const host = n.closest('.pdf-stage,.rc3-page-slot'), c = host?.querySelector('canvas'); if (record && c) {
            e.preventDefault();
            editPageText(host, c, record.anchorJson.rects[0], record.page, e.clientX, e.clientY, record);
        } });
        container.addEventListener('scroll', () => { document.getElementById('readerTextActions')?.remove();document.querySelectorAll('.reader-text-resize').forEach(n=>n.remove()); }, { passive: true });
        container.addEventListener('pointerup', e => finish(e));
        container.addEventListener('pointercancel', e => finish(e, true));
    }
    // FR-34: continuous/spread layout uses one full, editable PDF.js text/canvas layer.
    // Neighbor pages are lazy previews; activate any page to select text or edit its marks.
    function clearStrip() { clearTimeout(stripTimer); stripObserver?.disconnect(); stripObserver = null; stripGen++; if (pageStrip) {
        container.append(stage);
        pageStrip.remove();
        pageStrip = null;
    } stripSlots = []; stripSignature = ''; }
    function switchPageMode(mode) { if (!allowed() || !readyForActions || !['single', 'continuous', 'spread'].includes(mode))
        return; clearStrip(); pageMode = mode; const picker = document.getElementById('rc3PageMode'); if (picker)
        picker.value = mode; if (mode !== 'single') {
        buildStrip();
        activateSlot(currentPageNum, true);
    }
    else
        container.scrollTop = 0; }
    function pagePreviewOverlay(slot, num, width, height) { const overlay = document.createElement('div'); overlay.className = 'rc3-preview-overlay'; const marks = (currentStudy ? window.db.getStudyAnnotations(currentStudy.id).filter(a => a.type === 'Highlight' && a.page === num) : []).concat(window.db.getSharedPdfComments(currentArticle.id, window.db.getCurrentUserId()).filter(a => a.page === num)); for (const h of marks) {
        if (h.type === 'CommentAnchor')
            continue;
        const style = h.anchorJson?.style;
        if (style && ['ink', 'marker'].includes(style.tool)) {
            svgMark(overlay, style, style.points);
            continue;
        }
        for (const raw of h.anchorJson?.rects || []) {
            const r = transformRect(raw, rotation), el = document.createElement('span');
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
    function buildStrip() {
        if (!pdfDoc || pageMode === 'single')
            return;
        clearStrip();
        pageStrip = document.createElement('div');
        pageStrip.className = 'rc3-page-strip' + (pageMode === 'spread' ? ' rc3-spread' : '');
        pageStrip.setAttribute('aria-label', bi('پیمایش صفحات؛ برای ویرایش هر صفحه آن را انتخاب کنید.', 'Scroll pages; select a page to edit.'));
        container.append(pageStrip);
        const gen = ++stripGen;
        stripSignature = `${scale}:${rotation}:${pageMode}`;
        const w = parseFloat(canvas.style.width) || 600, h = parseFloat(canvas.style.height) || 840;
        for (let i = 1; i <= pdfDoc.numPages; i++) {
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
            pageStrip.append(slot);
            stripSlots.push(slot);
        }
        if ('IntersectionObserver' in window) {
            stripObserver = new IntersectionObserver(entries => { for (const ent of entries) {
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
            for (const slot of stripSlots)
                stripObserver.observe(slot);
        }
        else
            for (const slot of stripSlots.slice(Math.max(0, currentPageNum - 3), currentPageNum + 3))
                renderPreview(slot, gen);
    }
    async function renderPreview(slot, gen) { if (slot.dataset.loading === '1' || slot.querySelector('canvas') || slot === stage.parentElement || !allowed())
        return; slot.dataset.loading = '1'; try {
        const num = Number(slot.dataset.page), p = await pdfDoc.getPage(num), v = p.getViewport({ scale, rotation: (p.rotate + rotation) % 360 });
        const ratio = Math.min(1, Math.sqrt(1800000 / (v.width * v.height)), 2048 / v.width, 2048 / v.height);
        const c = document.createElement('canvas');
        c.width = Math.ceil(v.width * ratio);
        c.height = Math.ceil(v.height * ratio);
        c.style.width = v.width + 'px';
        c.style.height = v.height + 'px';
        await p.render({ canvas: c, canvasContext: c.getContext('2d'), viewport: v, transform: ratio !== 1 ? [ratio, 0, 0, ratio, 0, 0] : null }).promise;
        if (gen !== stripGen || !allowed() || slot === stage.parentElement || !slot.isConnected)
            return;
        slot.style.width = v.width + 'px';
        slot.style.minHeight = v.height + 'px';
        const host = slot.querySelector('.rc3-page-preview');
        host.prepend(c);
        const text = await p.getTextContent();
        if (gen !== stripGen || !allowed() || slot === stage.parentElement || !c.isConnected)
            return;
        if (text.items.length) {
            const layer = document.createElement('div');
            layer.className = 'pdf-text-layer';
            layer.style.setProperty('--total-scale-factor', String(v.scale));
            layer.style.setProperty('--scale-round-x', '1px');
            layer.style.setProperty('--scale-round-y', '1px');
            await new pdfjsLib.TextLayer({ textContentSource: text, container: layer, viewport: v }).render();
            if (gen !== stripGen || !allowed() || slot === stage.parentElement || !c.isConnected)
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
    function activateSlot(num, scroll = false) { if (pageMode === 'single' || !pageStrip)
        return; const slot = stripSlots[num - 1]; if (!slot)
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
            renderPreview(old, stripGen);
    } if (scroll)
        slot.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'instant' }); }
    // On deliberate navigation use the existing permission-checked drawPage, not a second reader.
    async function toggleThumbnails() {
        if (!pdfDoc || !allowed())
            return;
        let panel = document.getElementById('rc3Thumbnails');
        if (panel) {
            panel.remove();
            thumbGeneration++;
            document.getElementById('rc101Pages')?.setAttribute('aria-expanded', 'false');
            return;
        }
        document.getElementById('rc101Pages')?.setAttribute('aria-expanded', 'true');
        panel = document.createElement('section');
        panel.id = 'rc3Thumbnails';
        panel.className = 'rc3-thumbnails';
        panel.setAttribute('aria-label', bi('صفحات PDF', 'PDF pages'));
        document.querySelector('.reader-body').prepend(panel);
        const gen = ++thumbGeneration;
        for (let i = 1; i <= pdfDoc.numPages; i++) {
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
            b.setAttribute('aria-current', i === currentPageNum ? 'page' : 'false');
            panel.append(b);
        }
        // Render previews only near the viewport, never every page of a large file.
        if ('IntersectionObserver' in window) {
            const obs = new IntersectionObserver(async (entries) => { for (const ent of entries) {
                if (!ent.isIntersecting)
                    continue;
                obs.unobserve(ent.target);
                try {
                    if (gen !== thumbGeneration || !allowed())
                        return;
                    const index = Array.from(panel.children).indexOf(ent.target) + 1, p = await pdfDoc.getPage(index), v = p.getViewport({ scale: .18 }), c = document.createElement('canvas');
                    c.width = Math.ceil(v.width);
                    c.height = Math.ceil(v.height);
                    await p.render({ canvas: c, canvasContext: c.getContext('2d'), viewport: v }).promise;
                    if (gen === thumbGeneration && allowed())
                        ent.target.prepend(c);
                }
                catch (e) { /* page number remains usable */ }
            } }, { root: panel, rootMargin: '100px' });
            for (const b of panel.children)
                obs.observe(b);
            window.addEventListener('pagehide', () => obs.disconnect(), { once: true });
        }
    }
    function allowed() { return !failed && currentArticle && window.sasFiles.canReadArticlePdf(currentArticle, window.db.data.storedFiles.find(f => f.id === currentArticle.pdfFileId)); }
    function setControls(enabled) { readyForActions = enabled; if (toolBar)
        toolBar.querySelectorAll('button,input,select').forEach(el => el.disabled = !enabled || (el.id === 'rc4SavePdf' && exporting)); document.querySelectorAll('#prevPage,#nextPage,#currentPage,#zoomIn,#zoomOut,#fitWidth,#fitPage,#bookmarkBtn,#searchText,#searchGo,#searchNext,#searchPrev').forEach(el => el.disabled = !enabled); }
    setControls(false);
    function tr(k, fb) { return window.i18n ? window.i18n.t(k, fb) : (fb || k); }
    function fn(n) { return window.i18n && window.i18n.formatNumber ? window.i18n.formatNumber(n) : String(n); }
    function esc(s) {
        return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;')
            .replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
    }
    function toast(type, msg) { if (window.sasToast)
        window.sasToast({ type: type, message: msg }); }
    const diag = window.__matraPdfDiag ||= { stages: [] };
    const bi = (fa, en) => document.documentElement.lang === 'en' ? en : fa;
    function fail(stage, error, message) {
        const detail = { stage: error?.matraStage || stage, message: String(error?.message || error), name: error?.name || 'Error', code: error?.code || null };
        diag.failure = detail;
        console.error('[MATRA PDF]', detail, error);
        showError(message || (error?.name === 'PasswordException' ? bi('فایل PDF رمزگذاری شده است. نسخه بدون رمز را وارد کنید.', 'Password-protected PDF. Please use an unlocked copy.') : bi('فایل PDF باز نشد. جزئیات خطا را بررسی کنید.', 'PDF could not be opened. See error details.')), JSON.stringify(detail, null, 2));
    }
    // FR-33: module failures remain visible in Console; the UI receives a localized error.
    async function getPdfModule() {
        if (window.pdfjsLib)
            return window.pdfjsLib;
        let lib;
        try {
            lib = await (window.matraPdfModule || import('/lib/pdfjs/reader.mjs?v=6.5.438-f11'));
        }
        catch (e) {
            e.matraStage = "module-import";
            throw e;
        }
        window.pdfjsLib = lib;
        return lib;
    }
    async function boot() {
        if (window.matchMedia('(max-width: 767.98px)').matches)
            document.querySelector('.reader-body')?.classList.add('panel-closed');
        try {
            await window.db.init();
        }
        catch (e) {
            fail("db-init", e, bi("داده‌های سامانه بارگذاری نشدند؛ خطا مربوط به فایل PDF نیست.", "Application data could not load; this is not a PDF error."));
            return;
        }
        const userId = window.db.getCurrentUserId();
        currentArticle = window.db.data.articles.find(a => a.id === window.articleId);
        if (!currentArticle) {
            showError(tr('reader.not_found', 'مقاله یافت نشد.'));
            return;
        }
        // ---- BR-44 / BUG-18: full access control ----
        // deleted article → never show; inactive owner → deny; only the
        // owner OR an ACTIVE share recipient may open the PDF. A review
        // grant alone (BR-32/33) never grants PDF access; admins don't either.
        if (currentArticle.isDeleted) {
            showError(tr('reader.article_deleted', 'این مقاله حذف شده است و فایل آن قابل نمایش نیست.'));
            return;
        }
        const owner = window.db.data.users.find(u => u.id === currentArticle.ownerUserId);
        if (!owner || !owner.isActive) {
            showError(tr('reader.owner_inactive', 'مالک این مقاله غیرفعال است؛ فایل در دسترس نیست.'));
            return;
        }
        const isOwner = currentArticle.ownerUserId === userId;
        const activeShare = (window.db.data.articleShares || []).find(s => s.articleId === currentArticle.id && s.recipientUserId === userId && !s.revokedAt);
        if (!window.db._canViewArticle(currentArticle) || (!isOwner && !activeShare)) {
            showError(tr('error.forbidden', 'شما اجازه مشاهده این فایل را ندارید.'));
            return;
        }
        myShareId = activeShare && activeShare.permission === 'ViewComment' ? activeShare.id : null;
        // the study whose annotations/resume belong to the current user
        currentStudy = window.db.data.userStudies.find(s => s.userId === userId && s.articleId === currentArticle.id) || null;
        document.getElementById('articleTitle').removeAttribute('data-i18n');
        document.getElementById('articleTitle').textContent = currentArticle.title;
        document.getElementById('articleInfo').textContent =
            (currentArticle.authors || tr('reader.no_authors', 'بدون نویسنده')) + ' · ' + (currentArticle.year || tr('reader.no_year', 'نامشخص'));
        document.getElementById('backLink').href = window.sasRoute('articleDetails', currentArticle.id);
        // ---- BUG-08: resolve the REAL file only — no misleading fallback ----
        // 1) IndexedDB blob (new uploads, persists across refresh)
        // 2) /samples/{originalName} for the seeded demo files
        // 3) honest "file not available / article has no PDF" message
        let storedFile = null;
        if (currentArticle.pdfFileId) {
            storedFile = (window.db.data.storedFiles || []).find(f => f.id === currentArticle.pdfFileId) || null;
        }
        if (!storedFile) {
            showError(currentArticle.sourceUrl
                ? tr('reader.no_pdf_has_link', 'این مقاله فایل PDF ندارد. از صفحه جزئیات می‌توانید لینک منبع را باز کنید.')
                : tr('reader.no_pdf', 'این مقاله فایل PDF ندارد.'));
            return;
        }
        try {
            await getPdfModule();
            if (!allowed()) {
                showError(tr('error.forbidden', 'Access denied'));
                return;
            }
            bindToolbar();
            buildReaderTools();
            setControls(false);
            renderPanel();
            await loadPdf(storedFile);
        }
        catch (error) {
            fail('module-or-ui-init', error);
        }
    }
    function showError(html, detail) {
        clearTextSelection();
        clearSelection();
        failed = true;
        clearStrip();
        document.getElementById('rc3Thumbnails')?.remove();
        thumbGeneration++;
        pendingRender = null;
        activeRenderTask?.cancel();
        if (activeLoadingTask) {
            activeLoadingTask.destroy().catch(() => { });
            activeLoadingTask = null;
        }
        setControls(false);
        container.setAttribute('aria-busy', 'false');
        document.dispatchEvent(new Event('sas-pdf-error'));
        container.innerHTML = '<div class="text-center p-5 w-100"><i class="bi bi-file-earmark-x display-4 text-secondary d-block mb-3"></i><h5>' + esc(html) + '</h5></div>';
        if (detail) {
            const details = document.createElement('details');
            details.className = 'm-3 text-start';
            const summary = document.createElement('summary');
            summary.textContent = bi('جزئیات فنی خطا', 'Technical error details');
            const pre = document.createElement('pre');
            pre.id = 'readerErrorDetail';
            pre.dir = 'ltr';
            pre.style.whiteSpace = 'pre-wrap';
            pre.textContent = detail;
            details.append(summary, pre);
            container.append(details);
        }
        document.getElementById('readerPanel').style.display = 'none';
        document.getElementById('panelToggle').style.display = 'none';
        const retry = document.createElement('button');
        retry.type = 'button';
        retry.className = 'btn btn-primary mt-3';
        retry.textContent = document.documentElement.lang === 'en' ? 'Try again' : 'تلاش مجدد';
        retry.onclick = () => location.reload();
        container.append(retry);
        document.querySelectorAll('.reader-toolbar button:not(#exitFocusBtn), .reader-toolbar input').forEach(e => e.disabled = true);
    }
    // ===================== load & render =====================
    // renderPage keeps currentPageNum in sync with whatever is drawn (BUG-09:
    // previously the next/prev handlers passed num+1 but never committed it,
    // so "next" could re-render the same page and bookmarks anchored stale
    // numbers — BUG-11).
    // Concurrent-render guard: rapid zoom/navigate clicks cancel the prior
    // render instead of racing it.
    let renderSeq = 0;
    async function loadPdf(storedFile) {
        try {
            if (!allowed()) {
                showError(tr('error.forbidden', 'Access denied'));
                return;
            }
            const controller = new AbortController();
            const timeout = setTimeout(() => controller.abort(), 15000);
            let bytes;
            try {
                bytes = await window.sasFiles.readPdfBytes(currentArticle, storedFile, controller.signal);
            }
            catch (error) {
                error.matraStage = 'file-fetch';
                throw error;
            }
            finally {
                clearTimeout(timeout);
            }
            if (!allowed()) {
                showError(tr('error.forbidden', 'Access denied'));
                return;
            }
            const loadingTask = await pdfjsLib.openMatraPdf(bytes);
            if (!allowed()) {
                await loadingTask.destroy();
                showError(tr('error.forbidden', 'Access denied'));
                return;
            }
            activeLoadingTask = loadingTask;
            pdfDoc = loadingTask.doc;
            window.addEventListener('pagehide', e => { if (!e.persisted) loadingTask.destroy().catch(() => { }); });
            window.addEventListener('storage', e => {
                if (e.key !== window.db.storageKey)
                    return;
                try {
                    const d = JSON.parse(e.newValue || 'null');
                    if (!d)
                        throw Error('reset');
                    const a = d.articles.find(x => x.id === currentArticle.id), uid = window.db.getCurrentUserId();
                    const u = d.users.find(x => x.id === uid), owner = d.users.find(x => x.id === a?.ownerUserId);
                    const share = d.articleShares.find(x => x.articleId === a?.id && x.recipientUserId === uid && !x.revokedAt);
                    if (!a || a.isDeleted || a.pdfFileId !== currentArticle.pdfFileId || !u?.isActive || !u.roles.includes('Student') || !owner?.isActive || (a.ownerUserId !== uid && !share))
                        throw Error('access');
                    window.db.data = d;
                    window.db._lastStored = e.newValue;
                    myShareId = share?.permission === 'ViewComment' ? share.id : null;
                    redrawMarks();
                }
                catch (err) {
                    showError(tr('error.forbidden', 'Access denied'));
                    loadingTask.destroy().catch(() => { });
                }
            });
            document.getElementById('totalPages').textContent = fn(pdfDoc.numPages);
            pageTextCache = {}; // new document → drop the old search cache
            // FR-37 — resume from the stored lastReadPage of this user's study
            let startPage = 1;
            if (currentStudy && currentStudy.lastReadPage && currentStudy.lastReadPage <= pdfDoc.numPages) {
                startPage = currentStudy.lastReadPage;
                toast('info', tr('reader.resumed', 'از آخرین صفحه مطالعه‌شده ادامه داده شد.') + ' (' + fn(startPage) + ')');
            }
            const state = window.sasLanguageState?.takeExtra('reader');
            if (state?.rotation)
                rotation = Number(state.rotation) % 360;
            if (state && Number.isInteger(state.page) && state.page > 0 && state.page <= pdfDoc.numPages) {
                startPage = state.page;
                scale = Math.min(4, Math.max(.25, Number(state.scale) || 1));
            }
            else {
                setPanelClosed(innerWidth <= 1024);
                fitMode = 'width';
                const first = await pdfDoc.getPage(startPage);
                const width = first.getViewport({ scale: 1 }).width;
                scale = Math.max(.25, Math.min(1.35, (container.clientWidth - 24) / width));
            }
            document.getElementById('zoomLevel').textContent = fn(Math.round(scale * 100)) + '%';
            await goToPage(startPage);
            if (state?.pageMode && state.pageMode !== 'single')
                switchPageMode(state.pageMode);
            else if (!state?.pageMode)
                switchPageMode('continuous');
            setPanelClosed(state?.panelClosed ?? innerWidth <= 1024);
            if (state?.search) {
                document.getElementById('searchText').value = state.search;
                runSearch(state.search).catch(console.warn);
            }
            window.sasLanguageState?.register('reader', () => ({ page: currentPageNum, scale, rotation, pageMode, search: document.getElementById('searchText').value, panelClosed: document.querySelector('.reader-body').classList.contains('panel-closed') }));
        }
        catch (e) {
            fail('load', e, e.code === 'forbidden' ? tr('error.forbidden', 'Access denied') : e.code === 'missing' ? tr('reader.file_missing', 'File unavailable') : undefined);
        }
    }
    let pendingRender = null, rendering = false, renderPromise = null;
    async function renderPage(num) {
        if (failed)
            return;
        pendingRender = num;
        if (rendering)
            return renderPromise;
        rendering = true;
        renderPromise = (async () => {
            try {
                while (pendingRender !== null) {
                    const page = pendingRender;
                    pendingRender = null;
                    await drawPage(page);
                }
            }
            catch (e) {
                if (!failed)
                    fail('render', e);
            }
            finally {
                rendering = false;
            }
        })();
        return renderPromise;
    }
    async function drawPage(num) {
        if (!pdfDoc || failed)
            return;
        if (!allowed()) {
            showError(tr('error.forbidden', 'Access denied'));
            return;
        }
        const seq = ++renderSeq;
        readyForActions = false;
        document.dispatchEvent(new Event('sas-pdf-render-start'));
        const page = await pdfDoc.getPage(num);
        if (failed || seq !== renderSeq)
            return; // a newer navigation superseded this render
        baseViewport = page.getViewport({ scale: 1, rotation: (page.rotate + rotation) % 360 });
        if (fitMode) {
            const width = (container.clientWidth - 32) / baseViewport.width, height = (container.clientHeight - 32) / baseViewport.height;
            scale = Math.max(.25, Math.min(4, fitMode === 'width' ? width : Math.min(width, height)));
            document.getElementById('zoomLevel').textContent = fn(Math.round(scale * 100)) + '%';
        }
        const viewport = page.getViewport({ scale: scale, rotation: (page.rotate + rotation) % 360 });
        const rasterScale = Math.min(window.devicePixelRatio || 1, Math.sqrt(16000000 / (viewport.width * viewport.height)), 8192 / viewport.width, 8192 / viewport.height);
        selectionAnchor = null;
        document.getElementById('selectionTip')?.style.setProperty('display', 'none');
        removeOverlay('searchLayer');
        const nextCanvas = document.createElement('canvas');
        nextCanvas.height = Math.max(1, Math.ceil(viewport.height * rasterScale));
        nextCanvas.width = Math.max(1, Math.ceil(viewport.width * rasterScale));
        const renderTask = page.render({ canvas: nextCanvas, canvasContext: nextCanvas.getContext('2d'), viewport: viewport, transform: rasterScale !== 1 ? [rasterScale, 0, 0, rasterScale, 0, 0] : null });
        activeRenderTask = renderTask;
        let deadline;
        try {
            await Promise.race([renderTask.promise, new Promise((_, reject) => { deadline = setTimeout(() => { renderTask.cancel(); reject(new Error('PDF render timed out')); }, 20000); })]);
        }
        finally {
            clearTimeout(deadline);
            activeRenderTask = null;
        }
        if (failed || seq !== renderSeq)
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
        currentPageNum = num;
        document.getElementById('currentPage').value = num;
        document.getElementById('currentPage').max = pdfDoc.numPages;
        // BUG-10: draw the real PDF.js text layer so text is selectable,
        // copyable, screen-reader reachable and highlight-anchored to glyphs.
        await renderTextLayer(page, viewport, num);
        if (failed || seq !== renderSeq)
            return;
        drawHighlightsForPage(num);
        if (pageMode !== 'single') {
            const rebuild = !pageStrip || stripSignature !== `${scale}:${rotation}:${pageMode}`;
            if (rebuild)
                buildStrip();
            activateSlot(num, rebuild && !zoomSettling);
            const slot = stripSlots[num - 1];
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
        if (searchHits.length)
            highlightSearchHits(num, document.getElementById('searchText').value);
        syncTextSelection();
        document.dispatchEvent(new Event("sas-pdf-rendered"));
        // FR-37 — persist the reading position
        if (currentStudy) {
            try {
                window.db.setLastReadPage(currentStudy.id, num);
            }
            catch (e) {
                console.warn("Reading position not saved", e);
            }
        }
    }
    /**
     * Central navigation (BUG-09 fix): validates, updates state, re-renders.
     * Every page change (buttons, input, search hits, bookmarks) goes through
     * here so the bookmark (BUG-11) and resume positions stay in sync.
     */
    async function goToPage(num) {
        const n = parseInt(num, 10);
        if (!pdfDoc || isNaN(n) || n < 1 || n > pdfDoc.numPages) {
            if (pdfDoc)
                toast('warning', tr('reader.page_invalid', 'شماره صفحه نامعتبر است.'));
            document.getElementById('currentPage').value = currentPageNum;
            return;
        }
        await renderPage(n);
        if (pageMode !== 'single')
            activateSlot(n, true);
    }
    function updateNavButtons() {
        const prev = document.getElementById('prevPage');
        const next = document.getElementById('nextPage');
        if (prev)
            prev.disabled = currentPageNum <= 1;
        if (next)
            next.disabled = !pdfDoc || currentPageNum >= pdfDoc.numPages;
        document.querySelectorAll('#rc3Thumbnails button[data-page]').forEach(b => b.setAttribute('aria-current', Number(b.dataset.page) === currentPageNum ? 'page' : 'false'));
    }
    // ---- BUG-10: real PDF.js text layer ----
    // A transparent <span> per text item, positioned exactly over its glyphs.
    // This makes PDF text selectable (FR-36 highlights anchored to real
    // ranges), copyable, searchable and accessible. Falls back silently when
    // the page has no text (scanned PDF) — selection is then impossible and
    // the UI reports "no searchable text".
    async function renderTextLayer(page, viewport, pageNum) {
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
    // ---- BUG-12: normalized, page-level full-text search ----
    // Persian/Arabic normalization (ي→ی, ك→ک, zero-width joins, Arabic vs
    // Latin digits), whitespace collapse, then PHRASE matching over the whole
    // page text — a phrase split across text items is still found. The hit
    // list stores {page, index} per occurrence (not per item).
    let pageTextCache = {};
    // FR-35: shared reversible normalization for matching and exact text-layer ranges.
    const {searchIndex,normalizeText}=window.matraSearchIndex;
    async function getPageText(pageNum) {
        if (pageTextCache[pageNum] !== undefined)
            return pageTextCache[pageNum];
        const content = await (await pdfDoc.getPage(pageNum)).getTextContent();
        return pageTextCache[pageNum] = searchIndex(content.items.filter(it => typeof it.str === 'string' && it.str.length).map(it => it.str)).text;
    }
    // ===================== toolbar =====================
    function bindToolbar() {
        // BUG-09: ALL navigation goes through goToPage so currentPageNum,
        // the page input, bookmarks, zoom and resume stay in sync.
        document.getElementById('prevPage')?.addEventListener('click', () => goToPage(currentPageNum - 1));
        document.getElementById('nextPage')?.addEventListener('click', () => goToPage(currentPageNum + 1));
        document.getElementById('currentPage')?.addEventListener('change', (e) => goToPage(e.target.value));
        const zoomMin = 0.25, zoomMax = 4.0; // spec: 25%–400%
        let zoomRequest = 0;
        async function setScale(next) {
            const target = Math.min(zoomMax, Math.max(zoomMin, Math.round(next * 100) / 100));
            if (Math.abs(target - scale) < .005)
                return;
            const request = ++zoomRequest, page = currentPageNum, a = stage.getBoundingClientRect(), c = container.getBoundingClientRect();
            const clamp = n => Math.min(1, Math.max(0, n));
            const px = clamp((c.left + container.clientWidth / 2 - a.left) / Math.max(1, a.width)), py = clamp((c.top + container.clientHeight / 2 - a.top) / Math.max(1, a.height));
            const screenX = a.left + px * a.width - c.left, screenY = a.top + py * a.height - c.top;
            zoomSettling = true;
            clearTimeout(stripTimer);
            scale = target;
            document.getElementById('zoomLevel').textContent = fn(Math.round(scale * 100)) + '%';
            try {
                await renderPage(page);
                if (request !== zoomRequest || page !== currentPageNum || failed)
                    return;
                const b = stage.getBoundingClientRect(), v = container.getBoundingClientRect();
                container.scrollLeft += b.left + px * b.width - v.left - screenX;
                container.scrollTop += b.top + py * b.height - v.top - screenY;
            }
            finally {
                if (request === zoomRequest) {
                    clearTimeout(stripTimer);
                    requestAnimationFrame(() => { if (request === zoomRequest)
                        zoomSettling = false; });
                }
            }
        }
        const zl = document.getElementById('zoomLevel');
        zl.tabIndex = 0;
        zl.setAttribute('role', 'button');
        zl.title = bi('درصد بزرگ‌نمایی (۲۵ تا ۴۰۰)', 'Enter zoom (25–400%)');
        const enterZoom = () => { localEditor({ title: bi('درصد بزرگ‌نمایی', 'Zoom percentage'), value: String(Math.round(scale * 100)), x: zl.getBoundingClientRect().left, y: zl.getBoundingClientRect().bottom + 6, save: v => { const n = Number(v.replace('%', '').replace(/[۰-۹]/g, c => '۰۱۲۳۴۵۶۷۸۹'.indexOf(c))); if (!Number.isFinite(n) || n < 25 || n > 400)
                return false; fitMode = null; setScale(n / 100); return true; } }); };
        zl.addEventListener('click', enterZoom);
        zl.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            enterZoom();
        } });
        document.getElementById('zoomIn')?.addEventListener('click', () => { fitMode = null; setScale(scale + 0.25); });
        document.getElementById('zoomOut')?.addEventListener('click', () => { fitMode = null; setScale(scale - 0.25); });
        // fit width / fit page
        document.getElementById('fitWidth')?.addEventListener('click', () => {
            if (!baseViewport)
                return;
            fitMode = "width";
            const pad = 32;
            setScale((container.clientWidth - pad) / baseViewport.width);
        });
        document.getElementById('fitPage')?.addEventListener('click', () => {
            if (!baseViewport)
                return;
            fitMode = "page";
            const s1 = (container.clientWidth - 32) / baseViewport.width;
            const s2 = (container.clientHeight - 32) / baseViewport.height;
            setScale(Math.min(s1, s2));
        });
        if (typeof ResizeObserver === 'function') {
            let timer, lastW = 0, lastH = 0;
            const obs = new ResizeObserver(entries => { if (!fitMode || failed || !pdfDoc)
                return; const box = entries[0]?.contentRect || container.getBoundingClientRect(); const w = Math.round(box.width), h = Math.round(box.height); if (Math.abs(w - lastW) < 10 && Math.abs(h - lastH) < 10)
                return; lastW = w; lastH = h; clearTimeout(timer); timer = setTimeout(() => { if (!baseViewport || !fitMode)
                return; const w = (container.clientWidth - 32) / baseViewport.width, h = (container.clientHeight - 32) / baseViewport.height; setScale(fitMode === 'width' ? w : Math.min(w, h)); }, 180); });
            obs.observe(container);
            window.addEventListener('pagehide', () => { clearTimeout(timer); obs.disconnect(); }, { once: true });
        }
        // bookmark this page (FR-37)
        document.getElementById('bookmarkBtn')?.addEventListener('click', () => {
            if (!currentStudy) {
                toast('warning', tr('reader.need_study', 'برای نشانک‌گذاری ابتدا مطالعه را شروع کنید.'));
                return;
            }
            const existing = window.db.getStudyAnnotations(currentStudy.id).find(a => a.type === 'Bookmark' && a.page === currentPageNum);
            if (existing) {
                if (!window.db.removePdfAnnotation(existing.id)) {
                    toast('danger', tr('error.forbidden', 'Access denied'));
                    return;
                }
                toast('info', tr('reader.bookmark_removed', 'نشانک این صفحه حذف شد.'));
            }
            else {
                if (!window.db.addPdfAnnotation({ articleId: currentArticle.id, userStudyId: currentStudy.id, page: currentPageNum, type: 'Bookmark' })) {
                    toast('danger', tr('error.forbidden', 'Access denied'));
                    return;
                }
                toast('success', tr('reader.bookmark_added', 'نشانک ثبت شد.'));
            }
            renderPanel();
            syncBookmarkButton();
        });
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
        // search
        let searchDelay;
        const doSearch = () => { clearTimeout(searchDelay); return runSearch(document.getElementById('searchText').value).catch(error => { console.error('[MATRA PDF] Search', error); document.getElementById('searchResults').textContent = tr('reader.load_error', 'Search failed.'); }); };
        document.getElementById('searchGo')?.addEventListener('click', doSearch);
        const searchInput = document.getElementById('searchText');
        searchInput?.addEventListener('input', () => { clearTimeout(searchDelay); ++searchSeq; searchHits = []; searchHitIndex = -1; removeOverlay('searchLayer'); document.getElementById('searchResults').replaceChildren(); updateSearchCount(); searchDelay = setTimeout(doSearch, 300); });
        searchInput?.addEventListener('keydown', e => { if (e.key === 'Enter') {
            e.preventDefault();
            clearTimeout(searchDelay);
            if (searchHits.length)
                stepSearch(e.shiftKey ? -1 : 1);
            else
                doSearch();
        } });
        document.getElementById('searchNext')?.addEventListener('click', () => stepSearch(1));
        document.getElementById('searchPrev')?.addEventListener('click', () => stepSearch(-1));
    }
    // ===================== FR-35 search with per-hit jump =====================
    // BUG-12: phrase search over NORMALIZED page text (whole page joined),
    // so a phrase split across PDF text items still matches; the counter is
    // the number of real occurrences, not the number of matching items.
    let searchSeq = 0;
    async function runSearch(query) {
        const seq = ++searchSeq;
        const q = normalizeText(query);
        const box = document.getElementById('searchResults');
        if (!q || !pdfDoc || !allowed()) {
            searchHits = [];
            searchHitIndex = -1;
            box.innerHTML = '';
            updateSearchCount();
            removeOverlay('searchLayer');
            return;
        }
        box.innerHTML = '<div class="text-secondary small py-2">' + esc(tr('common.loading', 'در حال بارگذاری...')) + '</div>';
        searchHits = [];
        searchHitIndex = -1;
        removeOverlay('searchLayer');
        const hasAnyText = [];
        for (let p = 1; p <= pdfDoc.numPages; p++) {
            const text = await getPageText(p);
            if (seq !== searchSeq || !allowed())
                return;
            if (text)
                hasAnyText.push(p);
            let from = 0, idx;
            while ((idx = text.indexOf(q, from)) >= 0) {
                searchHits.push({ page: p, index: idx });
                from = idx + q.length;
            }
        }
        if (seq !== searchSeq)
            return;
        box.innerHTML = '';
        updateSearchCount();
        if (searchHits.length === 0) {
            box.innerHTML = '<div class="text-secondary small py-2">' +
                esc(hasAnyText.length === 0
                    ? tr('reader.no_searchable_text', 'این فایل متن قابل جستجو ندارد (احتمالاً اسکن‌شده است).')
                    : tr('reader.no_results', 'نتیجه‌ای یافت نشد.')) + '</div>';
            return;
        }
        // A separate row for each match, with a readable snippet and active indicator.
        for (const [i, hit] of searchHits.entries()) {
            const row = document.createElement('button');
            row.type = 'button';
            row.className = 'search-hit rc103-search-hit';
            row.dataset.hit = String(i);
            const heading = document.createElement('strong');
            heading.textContent = bi('صفحه ', 'Page ') + fn(hit.page) + ' · ' + fn(i + 1);
            const text = await getPageText(hit.page);
            if (seq !== searchSeq)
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
    function updateSearchCount() { const el = document.getElementById('searchCount'); el.textContent = searchHits.length ? fn(searchHits.length) + ' ' + tr('reader.hits', 'نتیجه') : ''; }
    let searchJump = 0;
    async function selectSearchHit(index) {
        if (!searchHits.length)
            return;
        searchHitIndex = index;
        const hit = searchHits[index], request = ++searchJump;
        document.getElementById('searchCount').textContent = fn(index + 1) + ' / ' + fn(searchHits.length);
        document.querySelectorAll('.rc103-search-hit').forEach(row => { const active = Number(row.dataset.hit) === index; row.classList.toggle('is-current', active); row.setAttribute('aria-current', String(active)); });
        if (currentPageNum !== hit.page || rendering)
            await goToPage(hit.page);
        if (request === searchJump && searchHits[index] === hit && currentPageNum === hit.page)
            highlightSearchHits(hit.page, document.getElementById('searchText').value, true);
    }
    function stepSearch(dir) { if (searchHits.length)
        selectSearchHit((searchHitIndex + dir + searchHits.length) % searchHits.length); }
    function highlightSearchHits(pageNum, query, scroll = false) {
        if (!pdfDoc || failed || currentPageNum !== pageNum || !allowed())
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
        const current = searchHits[searchHitIndex];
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
    function removeOverlay(id) { document.getElementById(id)?.remove(); }
    function positionLayer(layer) {
        // align the overlay exactly on top of the canvas
        layer.style.left = canvas.offsetLeft + 'px';
        layer.style.top = canvas.offsetTop + 'px';
        layer.style.width = canvas.style.width;
        layer.style.height = canvas.style.height;
    }
    // ===================== FR-36 highlights =====================
    function drawHighlightsForPage(pageNum) {
        removeOverlay('hlLayer');
        stage.querySelector('.rc6-comment-pins')?.remove();
        const hls = (currentStudy ? window.db.getStudyAnnotations(currentStudy.id).filter(a => a.type === 'Highlight' && a.page === pageNum) : []).concat(window.db.getSharedPdfComments(currentArticle.id, window.db.getCurrentUserId()).filter(a => a.page === pageNum));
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
                const r = transformRect(raw, rotation);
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
    // text selection → normalized rect + selectedText (BUG-10: selections now
    // come from the REAL PDF.js text layer, so the captured text is exactly
    // what the reader selected — no canvas approximation needed anymore)
    function sizeTextLayer(layer, viewport) { const angle = viewport.rotation % 360; layer.style.width = (angle % 180 ? viewport.height : viewport.width) + 'px'; layer.style.height = (angle % 180 ? viewport.width : viewport.height) + 'px'; layer.style.left = '0'; layer.style.top = '0'; layer.style.transform = angle === 90 ? 'translateX(' + viewport.width + 'px) rotate(90deg)' : angle === 180 ? 'translate(' + viewport.width + 'px,' + viewport.height + 'px) rotate(180deg)' : angle === 270 ? 'translateY(' + viewport.height + 'px) rotate(270deg)' : 'none'; }
    function captureSelection() {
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
        const result = { selectedText: text, rects: rects.map(r => transformRect(r, (360 - rotation) % 360)), coordinateSystem: 'page-normalized-top-left-v1' };
        Object.defineProperty(result, 'page', { value: Number(host.closest('.rc3-page-slot')?.dataset.page) || currentPageNum, enumerable: false });
        return result;
    }
    function clearSelection() { selectWholeDocument = false; selectionAnchor = null; document.getElementById('rc4MarkMenu')?.remove(); window.getSelection()?.removeAllRanges(); document.getElementById('selectionTip').style.display = 'none'; }
    function showTip(x, y, context = false) { const tip = document.getElementById('selectionTip'); tip.classList.toggle('rc101-context', context); tip.style.display = 'flex'; const w = tip.offsetWidth, h = tip.offsetHeight; tip.style.left = Math.max(8, Math.min(x, innerWidth - w - 8)) + 'px'; tip.style.top = Math.max(8, Math.min(context ? y : y - h - 9, innerHeight - h - 8)) + 'px'; }
    async function copySelection() { const a = captureSelection() || selectionAnchor; if (!a || !allowed())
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
    function bindSelectionTools() {
        document.addEventListener('copy', e => { if (e.target?.closest?.('input,textarea,[contenteditable]'))
            return; if (!allowed())
            return; const sel = window.getSelection(); if (selectWholeDocument) {
            e.clipboardData.setData('text/plain', window.__matraAllPdfText || '');
            e.preventDefault();
        }
        else if (sel && !sel.isCollapsed && container.contains(sel.anchorNode) && container.contains(sel.focusNode)) {
            e.clipboardData.setData('text/plain', sel.toString());
            e.preventDefault();
        } });
        document.addEventListener('pointerdown', e => { if (!e.target.closest('#readerTextActions,.rc102-editor,.reader-text-resize')) {
            selectWholeDocument = false;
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
        const hl = makeButton(bi('هایلایت', 'Highlight'), 'highlighter', () => { const a = captureSelection() || selectionAnchor; if (a && addMark(a, selectedStyle('highlight')))
            clearSelection(); });
        hl.id = 'highlightSelBtn';
        tip.append(hl);
        const palette = document.createElement('div');
        palette.className = 'rc4-quick-palette';
        for (const c of colors.slice(0, 7)) {
            const b = swatch(c, () => { const a = captureSelection() || selectionAnchor; styles.highlight.color = c; syncSettings(); if (a && addMark(a, selectedStyle('highlight')))
                clearSelection(); });
            palette.append(b);
        }
        tip.append(palette);
        for (const [id, label, icon, action] of [['underlineSelBtn', bi('زیرخط', 'Underline'), 'type-underline', a => addMark(a, selectedStyle('underline'))], ['commentSelBtn', bi('افزودن نظر', 'Add comment'), 'chat-left-text', a => openAnchoredComment(a)]]) {
            const b = makeButton(label, icon, () => { const a = captureSelection() || selectionAnchor; if (a) {
                action(a);
                clearSelection();
            } });
            b.id = id;
            tip.append(b);
        }
        tip.addEventListener('pointerdown', e => e.preventDefault());
        container.addEventListener('pointerdown', e => { if (e.target.closest('.pdf-text-layer') && ['select', 'highlight', 'underline', 'strike', 'comment'].includes(tool)) {
            pointerSelecting = true;
            tip.style.display = 'none';
        } });
        document.addEventListener('pointerup', () => { if (!pointerSelecting)
            return; pointerSelecting = false; const a = captureSelection(); if (a && ['highlight', 'underline', 'strike'].includes(tool)) {
            if (addMark(a, selectedStyle()))
                clearSelection();
        }
        else if (a && tool === 'comment') {
            openAnchoredComment(a);
            clearSelection();
        }
        else if (a) {
            selectionAnchor = a;
            const r = window.getSelection().getRangeAt(0).getBoundingClientRect();
            showTip(r.left, r.top);
        } });
        document.addEventListener('selectionchange', () => { if (pointerSelecting)
            return; selectionAnchor = allowed() && readyForActions ? captureSelection() : null; if (!selectionAnchor) {
            tip.style.display = 'none';
            return;
        } const r = window.getSelection().getRangeAt(0).getBoundingClientRect(); showTip(r.left, r.top); });
        container.addEventListener('scroll', () => { tip.style.display = 'none'; }, { passive: true });
    }
    // ===================== FR-38 anchored comments =====================
    function openAnchoredComment(anchor, scopeId = undefined) {
        if (!myShareId && currentArticle.ownerUserId !== window.db.getCurrentUserId()) {
            toast('warning', tr('reader.comment_needs_permission', 'ثبت نظر متصل به متن نیازمند مجوز «مشاهده و ثبت نظر» است.'));
            return;
        }
        // FR-38 / BR-27: an owner explicitly chooses a single conversation or private scope.
        const owner = currentArticle.ownerUserId === window.db.getCurrentUserId();
        if (owner && scopeId === undefined) {
            const shares = window.db.data.articleShares.filter(s => s.articleId === currentArticle.id && !s.revokedAt && s.permission === 'ViewComment' && window.db.data.users.some(u => u.id === s.recipientUserId && u.isActive));
            if (shares.length) {
                const d = document.createElement('dialog');
                d.className = 'sas-permission-dialog';
                const h = document.createElement('h5');
                h.textContent = tr('reader.anchor_comment_title', 'Comment on selected text');
                const sel = document.createElement('select');
                sel.className = 'form-select my-3';
                sel.setAttribute('aria-label', tr('reader.anchor_comment_title', 'Comment scope'));
                const privateOption = document.createElement('option');
                privateOption.value = '';
                privateOption.textContent = tr('reader.private_badge', 'Private');
                sel.append(privateOption);
                shares.forEach(share => { const o = document.createElement('option'); o.value = String(share.id); o.textContent = window.db.getUserById(share.recipientUserId)?.displayName || String(share.id); sel.append(o); });
                const actions = document.createElement('div');
                actions.className = 'd-flex gap-2 justify-content-end';
                const cancel = document.createElement('button'), ok = document.createElement('button');
                cancel.className = 'btn btn-outline-secondary';
                ok.className = 'btn btn-primary';
                cancel.textContent = tr('common.cancel', 'Cancel');
                ok.textContent = tr('common.continue', 'Continue');
                cancel.onclick = () => d.close();
                ok.onclick = () => { const v = sel.value ? Number(sel.value) : null; d.close(); openAnchoredComment(anchor, v); };
                actions.append(cancel, ok);
                d.append(h, sel, actions);
                d.addEventListener('close', () => d.remove(), { once: true });
                document.body.append(d);
                d.showModal();
                return;
            }
        }
        const commentShareId = owner ? (scopeId ?? null) : myShareId;
        const targetPage = anchor.page || currentPageNum;
        const host = targetPage === currentPageNum ? stage : stripSlots[targetPage - 1];
        const bounds = host?.getBoundingClientRect();
        const r = transformRect(anchor.rects[0], rotation);
        localEditor({ title: tr('reader.anchor_comment_title', 'Comment on selected text'), quote: anchor.selectedText, x: bounds ? bounds.left + (r.x + r.width) * bounds.width + 8 : undefined, y: bounds ? bounds.top + r.y * bounds.height : undefined, save: (text) => {
                if (!text || !text.trim())
                    return;
                if (!allowed()) {
                    toast('danger', tr('error.forbidden', 'Access denied'));
                    return false;
                }
                const comment = window.db.addComment(currentArticle.id, commentShareId, text, null);
                if (!comment) {
                    toast('danger', tr('discussion.post_failed', 'ثبت نظر انجام نشد.'));
                    return false;
                }
                const annotation = window.db.addPdfAnnotation({ articleId: currentArticle.id, userStudyId: commentShareId ? null : currentStudy?.id || null, articleShareId: commentShareId, page: targetPage, type: 'CommentAnchor', anchorJson: anchor, articleCommentId: comment.id, visibility: commentShareId ? 'Shared' : 'Private' });
                if (!annotation) {
                    window.db.deleteComment(comment.id);
                    toast('danger', tr('discussion.post_failed', 'Comment could not be saved.'));
                    return false;
                }
                window.getSelection().removeAllRanges();
                document.getElementById('selectionTip').style.display = 'none';
                redrawMarks();
                toast('success', tr('reader.anchor_comment_saved', 'نظر روی متن ثبت شد.'));
                return true;
            } });
    }
    function renderCommentPins(host, num) { host.querySelector(':scope > .rc6-comment-pins')?.remove(); if (!allowed())
        return; const comments = window.db.getSharedPdfComments(currentArticle.id, window.db.getCurrentUserId()).filter(a => a.page === num); if (!comments.length)
        return; const layer = document.createElement('div'); layer.className = 'rc6-comment-pins'; const placed = []; for (const [index, a] of comments.entries()) {
        const raw = a.anchorJson?.rects?.[0];
        if (!raw)
            continue;
        const r = transformRect(raw, rotation), c = window.db.data.articleComments.find(x => x.id === a.articleCommentId);
        if (!c)
            continue;
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'rc6-comment-pin';
        let x = Math.max(0, Math.min(96, r.x * 100 + r.width * 100)), y = Math.max(0, Math.min(96, r.y * 100));
        const dy = 28 / Math.max(1, host.clientHeight) * 100, dx = 28 / Math.max(1, host.clientWidth) * 100;
        for (let k = 0; k < comments.length && placed.some(p => Math.abs(p.x - x) < dx && Math.abs(p.y - y) < dy); k++) {
            y += dy;
            if (y > 96) {
                y = 2;
                x = Math.max(0, x - dx);
            }
        }
        placed.push({ x, y });
        b.style.left = x + '%';
        b.style.top = y + '%';
        b.innerHTML = '<i class="bi bi-chat-left-text" aria-hidden="true"></i>';
        b.title = c.content;
        b.setAttribute('aria-label', bi('مشاهده نظر: ', 'View comment: ') + c.content);
        b.onclick = () => { const box = b.getBoundingClientRect(); localEditor({ title: bi('نظر', 'Comment'), quote: a.anchorJson.selectedText, value: c.content, x: box.right + 6, y: box.top, save: v => { if (c.authorId !== window.db.getCurrentUserId() || !window.db.editComment(c.id, v))
                return false; redrawMarks(); return true; } }); const editor = document.querySelector('.rc102-editor'); if (c.authorId !== window.db.getCurrentUserId() || !window.db._canWriteCommentScope(c.articleId, c.articleShareId)) {
            editor.querySelector('textarea').readOnly = true;
            editor.querySelector('[type=submit]').hidden = true;
        } };
        layer.append(b);
    } host.append(layer); }
    function syncBookmarkButton() { const btn = document.getElementById('bookmarkBtn'); if (!btn)
        return; const icon = btn.querySelector('i'); const marked = !!(currentStudy && window.db.getStudyAnnotations(currentStudy.id).some(a => a.type === 'Bookmark' && a.page === currentPageNum)); btn.classList.toggle('active', marked); btn.classList.toggle('btn-outline-secondary', !marked); btn.classList.toggle('btn-primary', marked); btn.setAttribute('aria-pressed', String(marked)); btn.title = marked ? bi('حذف نشانک این صفحه', 'Remove page bookmark') : bi('نشانک این صفحه', 'Bookmark this page'); btn.setAttribute('aria-label', btn.title); if (icon)
        icon.className = 'bi ' + (marked ? 'bi-bookmark-check-fill' : 'bi-bookmark-plus'); }
    async function revealAnnotation(annotation) {
        if (!annotation || !allowed())
            return;
        anchorNavigating = true;
        clearTimeout(stripTimer);
        try {
            if (currentPageNum !== annotation.page)
                await goToPage(annotation.page);
            if (!allowed() || currentPageNum !== annotation.page)
                return;
            const raw = annotation.anchorJson?.rects?.[0];
            if (!raw)
                return;
            const r = transformRect(raw, rotation);
            stage.querySelectorAll('.rc5-anchor-focus').forEach(el => el.remove());
            const flash = document.createElement('div');
            flash.className = 'rc5-anchor-focus';
            flash.style.left = (r.x * 100) + '%';
            flash.style.top = (r.y * 100) + '%';
            flash.style.width = (Math.max(r.width, .025) * 100) + '%';
            flash.style.height = (Math.max(r.height, .025) * 100) + '%';
            stage.append(flash);
            const a = stage.getBoundingClientRect(), c = container.getBoundingClientRect();
            const top = container.scrollTop + a.top - c.top + r.y * a.height - container.clientHeight * .25;
            const x = a.left + r.x * a.width;
            const right = x + r.width * a.width;
            const left = x < c.left + 12 || right > c.right - 12 ? container.scrollLeft + x - c.left - 24 : container.scrollLeft;
            container.scrollTo({ top: Math.max(0, top), left: Math.max(0, left), behavior: 'instant' });
            document.querySelectorAll('.rc6-current-comment').forEach(el => el.classList.remove('rc6-current-comment'));
            if (annotation.type === 'CommentAnchor')
                document.querySelector('[data-anchor-id="' + annotation.id + '"]')?.classList.add('rc6-current-comment');
            setTimeout(() => flash.remove(), 2200);
        }
        finally {
            requestAnimationFrame(() => { anchorNavigating = false; });
        }
    }
    // ===================== side panel =====================
    function editMarkAppearance(mark, trigger) {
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
            undoStack.push({ action: 'update', record: before, after: structuredClone(updated), version: updated.rowVersion });
            redoStack = [];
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
    function renderPanel() {
        // bookmarks + highlights (private, current study)
        const bmList = document.getElementById('bookmarksList');
        const hlList = document.getElementById('highlightsList');
        const cmList = document.getElementById('pdfCommentsList');
        bmList.innerHTML = '';
        hlList.innerHTML = '';
        cmList.innerHTML = '';
        syncBookmarkButton();
        const anns = currentStudy ? window.db.getStudyAnnotations(currentStudy.id) : [];
        const bookmarks = anns.filter(a => a.type === 'Bookmark').sort((a, b) => a.page - b.page);
        const highlights = anns.filter(a => a.type === 'Highlight');
        for (const [id, fa, en, count] of [['search', 'جستجو', 'Search', null], ['bookmarks', 'نشانک', 'Bookmarks', bookmarks.length], ['highlights', 'نشانه‌ها', 'Marks', highlights.length], ['comments', 'نظرات', 'Comments', window.db.getSharedPdfComments(currentArticle.id, window.db.getCurrentUserId()).length]]) {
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
        const shared = window.db.getSharedPdfComments(currentArticle.id, uid);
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
    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', () => { boot().catch(e => { fail("boot", e); }); bindSelectionTools(); });
    }
    else {
        boot().catch(e => { fail("boot", e); });
        bindSelectionTools();
    }
})();
