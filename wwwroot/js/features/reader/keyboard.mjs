/** FR-34–38: document-scoped keyboard shortcuts and select-all. */
import { readerState, stage, bi } from './state.mjs?v=1.4.2';
import { allowed } from './document-loader.mjs?v=1.4.2';
import { clearTextSelection } from './text-editor.mjs?v=1.4.2';
import { setTool } from './toolbar.mjs?v=1.4.2';
import { removeMark, historyStep } from './annotations.mjs?v=1.4.2';
import { toast } from './ui.mjs?v=1.4.2';
import { exportOriginal, exportMarked } from './export.mjs?v=1.4.2';
import { renderPage } from './page-renderer.mjs?v=1.4.2';
import { goToPage } from './navigation.mjs?v=1.4.2';
import { clearSelection } from './selection.mjs?v=1.4.2';
import { openReaderPanel } from './study-panel.mjs?v=1.4.2';

export function bindKeyboard() {
        document.addEventListener('keydown', e => {
            const editing = e.target?.closest?.('input,textarea,select,[contenteditable],dialog,.rc102-editor');
            if (editing)
                return;
            if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'a') {
                e.preventDefault();
                if (!readerState.readyForActions || !allowed())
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
                readerState.selectWholeDocument = true;
                window.__matraAllPdfText = '';
                const doc = readerState.pdfDoc;
                readerState.allTextPromise = (async () => { const parts = []; for (let i = 1; i <= doc.numPages; i++) {
                    if (!allowed() || !readerState.selectWholeDocument)
                        return;
                    const content = await (await doc.getPage(i)).getTextContent();
                    parts.push(content.items.map(x => x.str + (x.hasEOL ? '\n' : ' ')).join(''));
                } if (readerState.selectWholeDocument)
                    window.__matraAllPdfText = parts.join('\n\n'); return parts.join('\n\n'); })().catch(e => { console.warn('PDF text extraction', e); return ''; });
            }
            else if (!readerState.readyForActions || !allowed())
                return;
            else if (e.key === 'Delete' && readerState.selectedTextId) {
                e.preventDefault();
                if (removeMark(readerState.selectedTextId))
                    clearTextSelection();
            }
            else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'c' && readerState.selectWholeDocument) {
                if (!window.__matraAllPdfText) {
                    e.preventDefault();
                    toast('info', bi('متن همه صفحات در حال آماده‌سازی است. پس از آماده شدن دوباره کپی کنید.', 'Preparing all pages. Copy again when ready.'));
                    readerState.allTextPromise?.then(t => { if (t && readerState.selectWholeDocument)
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
                    readerState.fitMode = null;
                    readerState.scale = 1;
                    renderPage(readerState.currentPageNum);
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
                goToPage(e.key === 'Home' ? 1 : readerState.pdfDoc.numPages);
            }
            else if (e.key === 'Escape') {
                setTool('select');
                clearTextSelection();
                clearSelection();
                readerState.toolBar.querySelectorAll('details[open]').forEach(d => d.open = false);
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
                document.getElementById(readerState.fitMode === 'width' ? 'fitPage' : 'fitWidth').click();
            }
            else if ((e.ctrlKey || e.metaKey) && ['[', ']'].includes(e.key)) {
                e.preventDefault();
                readerState.rotation = (readerState.rotation + (e.key === ']' ? 90 : 270)) % 360;
                renderPage(readerState.currentPageNum);
            }
            else if (e.key === 'PageDown' || e.key === 'PageUp') {
                e.preventDefault();
                goToPage(readerState.currentPageNum + (e.key === 'PageDown' ? 1 : -1));
            }
        }, true);
}
