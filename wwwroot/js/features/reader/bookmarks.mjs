/** FR-37: bookmark state. */
import { renderPanel } from './study-panel.mjs?v=1.4.2';
import { toast, tr } from './ui.mjs?v=1.4.2';
import { bi, readerState } from './state.mjs?v=1.4.2';

export function syncBookmarkButton() { const btn = document.getElementById('bookmarkBtn'); if (!btn)
        return; const icon = btn.querySelector('i'); const marked = !!(readerState.currentStudy && window.db.getStudyAnnotations(readerState.currentStudy.id).some(a => a.type === 'Bookmark' && a.page === readerState.currentPageNum)); btn.classList.toggle('active', marked); btn.classList.toggle('btn-outline-secondary', !marked); btn.classList.toggle('btn-primary', marked); btn.setAttribute('aria-pressed', String(marked)); btn.title = marked ? bi('حذف نشانک این صفحه', 'Remove page bookmark') : bi('نشانک این صفحه', 'Bookmark this page'); btn.setAttribute('aria-label', btn.title); if (icon)
        icon.className = 'bi ' + (marked ? 'bi-bookmark-check-fill' : 'bi-bookmark-plus'); }

export function bindBookmarkControl() {
        // bookmark this page (FR-37)
        document.getElementById('bookmarkBtn')?.addEventListener('click', () => {
            if (!readerState.currentStudy) {
                toast('warning', tr('reader.need_study', 'برای نشانک‌گذاری ابتدا مطالعه را شروع کنید.'));
                return;
            }
            const existing = window.db.getStudyAnnotations(readerState.currentStudy.id).find(a => a.type === 'Bookmark' && a.page === readerState.currentPageNum);
            if (existing) {
                if (!window.db.removePdfAnnotation(existing.id)) {
                    toast('danger', tr('error.forbidden', 'Access denied'));
                    return;
                }
                toast('info', tr('reader.bookmark_removed', 'نشانک این صفحه حذف شد.'));
            }
            else {
                if (!window.db.addPdfAnnotation({ articleId: readerState.currentArticle.id, userStudyId: readerState.currentStudy.id, page: readerState.currentPageNum, type: 'Bookmark' })) {
                    toast('danger', tr('error.forbidden', 'Access denied'));
                    return;
                }
                toast('success', tr('reader.bookmark_added', 'نشانک ثبت شد.'));
            }
            renderPanel();
            syncBookmarkButton();
        });
}
