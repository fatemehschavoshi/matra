/** FR-38 / BR-27–31: anchored comments and permitted navigation. */
import { bi, container, readerState, stage } from './state.mjs?v=1.4.2';
import { toast, tr } from './ui.mjs?v=1.4.2';
import { transformRect } from './geometry.mjs?v=1.4.2';
import { localEditor } from './editor.mjs?v=1.4.2';
import { allowed } from './document-loader.mjs?v=1.4.2';
import { redrawMarks } from './annotations.mjs?v=1.4.2';
import { goToPage } from './navigation.mjs?v=1.4.2';

export function openAnchoredComment(anchor, scopeId = undefined) {
        if (!readerState.myShareId && readerState.currentArticle.ownerUserId !== window.db.getCurrentUserId()) {
            toast('warning', tr('reader.comment_needs_permission', 'ثبت نظر متصل به متن نیازمند مجوز «مشاهده و ثبت نظر» است.'));
            return;
        }
        // FR-38 / BR-27: an owner explicitly chooses a single conversation or private scope.
        const owner = readerState.currentArticle.ownerUserId === window.db.getCurrentUserId();
        if (owner && scopeId === undefined) {
            const shares = window.db.data.articleShares.filter(s => s.articleId === readerState.currentArticle.id && !s.revokedAt && s.permission === 'ViewComment' && window.db.data.users.some(u => u.id === s.recipientUserId && u.isActive));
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
        const commentShareId = owner ? (scopeId ?? null) : readerState.myShareId;
        const targetPage = anchor.page || readerState.currentPageNum;
        const host = targetPage === readerState.currentPageNum ? stage : readerState.stripSlots[targetPage - 1];
        const bounds = host?.getBoundingClientRect();
        const r = transformRect(anchor.rects[0], readerState.rotation);
        localEditor({ title: tr('reader.anchor_comment_title', 'Comment on selected text'), quote: anchor.selectedText, x: bounds ? bounds.left + (r.x + r.width) * bounds.width + 8 : undefined, y: bounds ? bounds.top + r.y * bounds.height : undefined, save: (text) => {
                if (!text || !text.trim())
                    return;
                if (!allowed()) {
                    toast('danger', tr('error.forbidden', 'Access denied'));
                    return false;
                }
                const comment = window.db.addComment(readerState.currentArticle.id, commentShareId, text, null);
                if (!comment) {
                    toast('danger', tr('discussion.post_failed', 'ثبت نظر انجام نشد.'));
                    return false;
                }
                const annotation = window.db.addPdfAnnotation({ articleId: readerState.currentArticle.id, userStudyId: commentShareId ? null : readerState.currentStudy?.id || null, articleShareId: commentShareId, page: targetPage, type: 'CommentAnchor', anchorJson: anchor, articleCommentId: comment.id, visibility: commentShareId ? 'Shared' : 'Private' });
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

export function renderCommentPins(host, num) { host.querySelector(':scope > .rc6-comment-pins')?.remove(); if (!allowed())
        return; const comments = window.db.getSharedPdfComments(readerState.currentArticle.id, window.db.getCurrentUserId()).filter(a => a.page === num); if (!comments.length)
        return; const layer = document.createElement('div'); layer.className = 'rc6-comment-pins'; const placed = []; for (const [index, a] of comments.entries()) {
        const raw = a.anchorJson?.rects?.[0];
        if (!raw)
            continue;
        const r = transformRect(raw, readerState.rotation), c = window.db.data.articleComments.find(x => x.id === a.articleCommentId);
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

export async function revealAnnotation(annotation) {
        if (!annotation || !allowed())
            return;
        readerState.anchorNavigating = true;
        clearTimeout(readerState.stripTimer);
        try {
            if (readerState.currentPageNum !== annotation.page)
                await goToPage(annotation.page);
            if (!allowed() || readerState.currentPageNum !== annotation.page)
                return;
            const raw = annotation.anchorJson?.rects?.[0];
            if (!raw)
                return;
            const r = transformRect(raw, readerState.rotation);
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
            requestAnimationFrame(() => { readerState.anchorNavigating = false; });
        }
    }
