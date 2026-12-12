/** Export the original or authorized annotated copy; never mutate the source PDF. */
import { measureTextMark } from './text-layout.mjs?v=1.4.2';
import { allowed } from './document-loader.mjs?v=1.4.2';
import { bi, readerState } from './state.mjs?v=1.4.2';
import { toast } from './ui.mjs?v=1.4.2';

export function downloadBlob(blob, name) { const url = URL.createObjectURL(blob), a = document.createElement('a'); a.href = url; a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(url), 1500); }

export function exportAnnotations(csv = false) { if (!allowed())
        return; const marks = readerState.currentStudy ? window.db.getStudyAnnotations(readerState.currentStudy.id) : []; const comments = window.db.getSharedPdfComments(readerState.currentArticle.id, window.db.getCurrentUserId()).map(a => ({ ...a, comment: window.db.data.articleComments.find(c => c.id === a.articleCommentId)?.content || '' })); const records = [...marks, ...comments]; if (csv) {
        const quote = v => '"' + String(v ?? '').replace(/^[=+@-]/, "'$&").replace(/"/g, '""') + '"';
        const rows = [['page', 'type', 'text', 'comment', 'color', 'createdAt'], ...records.map(r => [r.page, r.anchorJson?.style?.tool || r.type, r.anchorJson?.style?.text || r.anchorJson?.selectedText, r.comment, r.anchorJson?.style?.color, r.createdAt])];
        downloadBlob(new Blob(['\ufeff' + rows.map(r => r.map(quote).join(',')).join('\r\n')], { type: 'text/csv;charset=utf-8' }), 'matra-annotations.csv');
    }
    else
        downloadBlob(new Blob([JSON.stringify({ schemaVersion: '1.0.0', articleId: readerState.currentArticle.id, pdfFileId: readerState.currentArticle.pdfFileId, annotations: records }, null, 2)], { type: 'application/json' }), 'matra-annotations.json'); }

export async function exportOriginal(print = false) { if (!allowed())
        return; try {
        const file = window.db.data.storedFiles.find(f => f.id === readerState.currentArticle.pdfFileId);
        const bytes = await window.sasFiles.readPdfBytes(readerState.currentArticle, file);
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

export async function exportMarked() {
        if (readerState.exporting || !allowed() || !readerState.readyForActions)
            return;
        readerState.exporting = true;
        const save = document.getElementById('rc4SavePdf');
        if (save)
            save.disabled = true;
        let task;
        try {
            const file = window.db.data.storedFiles.find(f => f.id === readerState.currentArticle.pdfFileId);
            const bytes = await window.sasFiles.readPdfBytes(readerState.currentArticle, file);
            if (!allowed())
                return;
            const privateMarks = (readerState.currentStudy ? window.db.getStudyAnnotations(readerState.currentStudy.id) : []).filter(a => a.type === 'Highlight');
            const comments = window.db.getSharedPdfComments(readerState.currentArticle.id, window.db.getCurrentUserId()).filter(a => a.authorId === window.db.getCurrentUserId());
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
            readerState.exporting = false;
            if (save)
                save.disabled = !readerState.readyForActions;
        }
    }
