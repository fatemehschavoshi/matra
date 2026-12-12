/** FR-33 / BR-44: authorized file resolution, loading and error handling. */
import { bi, container, diag, readerState } from './state.mjs?v=1.4.2';
import { esc, fn, toast, tr } from './ui.mjs?v=1.4.2';
import { bindToolbar, goToPage } from './navigation.mjs?v=1.4.2';
import { buildReaderTools } from './toolbar.mjs?v=1.4.2';
import { renderPanel, setPanelClosed } from './study-panel.mjs?v=1.4.2';
import { clearTextSelection } from './text-editor.mjs?v=1.4.2';
import { clearSelection } from './selection.mjs?v=1.4.2';
import { clearStrip, switchPageMode } from './page-layout.mjs?v=1.4.2';
import { redrawMarks } from './annotations.mjs?v=1.4.2';
import { runSearch } from './search.mjs?v=1.4.2';

export function allowed() { return !readerState.failed && readerState.currentArticle && window.sasFiles.canReadArticlePdf(readerState.currentArticle, window.db.data.storedFiles.find(f => f.id === readerState.currentArticle.pdfFileId)); }

export function setControls(enabled) { readerState.readyForActions = enabled; if (readerState.toolBar)
        readerState.toolBar.querySelectorAll('button,input,select').forEach(el => el.disabled = !enabled || (el.id === 'rc4SavePdf' && readerState.exporting)); document.querySelectorAll('#prevPage,#nextPage,#currentPage,#zoomIn,#zoomOut,#fitWidth,#fitPage,#bookmarkBtn,#searchText,#searchGo,#searchNext,#searchPrev').forEach(el => el.disabled = !enabled); }

export function fail(stage, error, message) {
        const detail = { stage: error?.matraStage || stage, message: String(error?.message || error), name: error?.name || 'Error', code: error?.code || null };
        diag.failure = detail;
        console.error('[MATRA PDF]', detail, error);
        showError(message || (error?.name === 'PasswordException' ? bi('فایل PDF رمزگذاری شده است. نسخه بدون رمز را وارد کنید.', 'Password-protected PDF. Please use an unlocked copy.') : bi('فایل PDF باز نشد. جزئیات خطا را بررسی کنید.', 'PDF could not be opened. See error details.')), JSON.stringify(detail, null, 2));
    }

export async function getPdfModule() {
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

export async function boot() {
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
        readerState.currentArticle = window.db.data.articles.find(a => a.id === window.articleId);
        if (!readerState.currentArticle) {
            showError(tr('reader.not_found', 'مقاله یافت نشد.'));
            return;
        }
        // ---- BR-44 / BUG-18: full access control ----
        // deleted article → never show; inactive owner → deny; only the
        // owner OR an ACTIVE share recipient may open the PDF. A review
        // grant alone (BR-32/33) never grants PDF access; admins don't either.
        if (readerState.currentArticle.isDeleted) {
            showError(tr('reader.article_deleted', 'این مقاله حذف شده است و فایل آن قابل نمایش نیست.'));
            return;
        }
        const owner = window.db.data.users.find(u => u.id === readerState.currentArticle.ownerUserId);
        if (!owner || !owner.isActive) {
            showError(tr('reader.owner_inactive', 'مالک این مقاله غیرفعال است؛ فایل در دسترس نیست.'));
            return;
        }
        const isOwner = readerState.currentArticle.ownerUserId === userId;
        const activeShare = (window.db.data.articleShares || []).find(s => s.articleId === readerState.currentArticle.id && s.recipientUserId === userId && !s.revokedAt);
        if (!window.db._canViewArticle(readerState.currentArticle) || (!isOwner && !activeShare)) {
            showError(tr('error.forbidden', 'شما اجازه مشاهده این فایل را ندارید.'));
            return;
        }
        readerState.myShareId = activeShare && activeShare.permission === 'ViewComment' ? activeShare.id : null;
        // the study whose annotations/resume belong to the current user
        readerState.currentStudy = window.db.data.userStudies.find(s => s.userId === userId && s.articleId === readerState.currentArticle.id) || null;
        document.getElementById('articleTitle').removeAttribute('data-i18n');
        document.getElementById('articleTitle').textContent = readerState.currentArticle.title;
        document.getElementById('articleInfo').textContent =
            (readerState.currentArticle.authors || tr('reader.no_authors', 'بدون نویسنده')) + ' · ' + (readerState.currentArticle.year || tr('reader.no_year', 'نامشخص'));
        document.getElementById('backLink').href = window.sasRoute('articleDetails', readerState.currentArticle.id);
        // ---- BUG-08: resolve the REAL file only — no misleading fallback ----
        // 1) IndexedDB blob (new uploads, persists across refresh)
        // 2) /samples/{originalName} for the seeded demo files
        // 3) honest "file not available / article has no PDF" message
        let storedFile = null;
        if (readerState.currentArticle.pdfFileId) {
            storedFile = (window.db.data.storedFiles || []).find(f => f.id === readerState.currentArticle.pdfFileId) || null;
        }
        if (!storedFile) {
            showError(readerState.currentArticle.sourceUrl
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

export function showError(html, detail) {
        clearTextSelection();
        clearSelection();
        readerState.failed = true;
        clearStrip();
        document.getElementById('rc3Thumbnails')?.remove();
        readerState.thumbGeneration++;
        readerState.pendingRender = null;
        readerState.activeRenderTask?.cancel();
        if (readerState.activeLoadingTask) {
            readerState.activeLoadingTask.destroy().catch(() => { });
            readerState.activeLoadingTask = null;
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

export async function loadPdf(storedFile) {
        try {
            if (!allowed()) {
                showError(tr('error.forbidden', 'Access denied'));
                return;
            }
            const controller = new AbortController();
            const timeout = setTimeout(() => controller.abort(), 15000);
            let bytes;
            try {
                bytes = await window.sasFiles.readPdfBytes(readerState.currentArticle, storedFile, controller.signal);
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
            readerState.activeLoadingTask = loadingTask;
            readerState.pdfDoc = loadingTask.doc;
            window.addEventListener('pagehide', e => { if (!e.persisted) loadingTask.destroy().catch(() => { }); });
            window.addEventListener('storage', e => {
                if (e.key !== window.db.storageKey)
                    return;
                try {
                    const d = JSON.parse(e.newValue || 'null');
                    if (!d)
                        throw Error('reset');
                    const a = d.articles.find(x => x.id === readerState.currentArticle.id), uid = window.db.getCurrentUserId();
                    const u = d.users.find(x => x.id === uid), owner = d.users.find(x => x.id === a?.ownerUserId);
                    const share = d.articleShares.find(x => x.articleId === a?.id && x.recipientUserId === uid && !x.revokedAt);
                    if (!a || a.isDeleted || a.pdfFileId !== readerState.currentArticle.pdfFileId || !u?.isActive || !u.roles.includes('Student') || !owner?.isActive || (a.ownerUserId !== uid && !share))
                        throw Error('access');
                    window.db.data = d;
                    window.db._lastStored = e.newValue;
                    readerState.myShareId = share?.permission === 'ViewComment' ? share.id : null;
                    redrawMarks();
                }
                catch (err) {
                    showError(tr('error.forbidden', 'Access denied'));
                    loadingTask.destroy().catch(() => { });
                }
            });
            document.getElementById('totalPages').textContent = fn(readerState.pdfDoc.numPages);
            readerState.pageTextCache = {}; // new document → drop the old search cache
            // FR-37 — resume from the stored lastReadPage of this user's study
            let startPage = 1;
            if (readerState.currentStudy && readerState.currentStudy.lastReadPage && readerState.currentStudy.lastReadPage <= readerState.pdfDoc.numPages) {
                startPage = readerState.currentStudy.lastReadPage;
                toast('info', tr('reader.resumed', 'از آخرین صفحه مطالعه‌شده ادامه داده شد.') + ' (' + fn(startPage) + ')');
            }
            const state = window.sasLanguageState?.takeExtra('reader');
            if (state?.rotation)
                readerState.rotation = Number(state.rotation) % 360;
            if (state && Number.isInteger(state.page) && state.page > 0 && state.page <= readerState.pdfDoc.numPages) {
                startPage = state.page;
                readerState.scale = Math.min(4, Math.max(.25, Number(state.scale) || 1));
            }
            else {
                setPanelClosed(innerWidth <= 1024);
                readerState.fitMode = 'width';
                const first = await readerState.pdfDoc.getPage(startPage);
                const width = first.getViewport({ scale: 1 }).width;
                readerState.scale = Math.max(.25, Math.min(1.35, (container.clientWidth - 24) / width));
            }
            document.getElementById('zoomLevel').textContent = fn(Math.round(readerState.scale * 100)) + '%';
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
            window.sasLanguageState?.register('reader', () => ({ page: readerState.currentPageNum, scale: readerState.scale, rotation: readerState.rotation, pageMode: readerState.pageMode, search: document.getElementById('searchText').value, panelClosed: document.querySelector('.reader-body').classList.contains('panel-closed') }));
        }
        catch (e) {
            fail('load', e, e.code === 'forbidden' ? tr('error.forbidden', 'Access denied') : e.code === 'missing' ? tr('reader.file_missing', 'File unavailable') : undefined);
        }
    }
