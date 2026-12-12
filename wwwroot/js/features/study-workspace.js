/**
 * study-workspace.js — Study Workspace (P-20) with SIX tabs.
 * Requirement: FR-20 (summary + versions, BR-14/15/45), FR-21 (attachments,
 * BR-16/17), FR-22 (notes, BR-18), FR-28 (review grants, BR-32..38),
 * FR-31 (feedback view, BR-34..37).
 *
 * Modes:
 *  - owner (active)      full editing
 *  - supervisor reviews use the separate grant-scoped review screen.
 *  - historical          read-only: deleted article or revoked share
 *                        (spec 10: same page, no duplicate screens)
 *
 * Tab routing: ?tab=summary|attachments|notes|revisions|feedback|review-grants
 * BR-45: optimistic concurrency — a stale rowVersion REJECTS the save and
 * shows a conflict notice instead of silently overwriting.
 */
document.addEventListener('DOMContentLoaded', async () => {
    await window.db.init();
    const studyId = window.currentStudyId;
    const userId = window.db.getCurrentUserId();

    function tr(key, fallback) {
        return window.i18n ? window.i18n.t(key, fallback) : (fallback || key);
    }
    function fd(d) { return window.i18n ? window.i18n.formatDate(d) : new Date(d).toLocaleDateString(); }
    function fdt(d) { return window.i18n ? window.i18n.formatDateTime(d) : new Date(d).toLocaleString(); }
    function fn(n) { return window.i18n && window.i18n.formatNumber ? window.i18n.formatNumber(n) : String(n); }
    function esc(text) {
        const div = document.createElement('div');
        div.textContent = text == null ? '' : String(text);
        return div.innerHTML;
    }
    function fmtBytes(b) {
        if (b == null) return '—';
        if (b < 1024) return fn(b) + ' B';
        if (b < 1048576) return fn((b / 1024).toFixed(0)) + ' KB';
        return fn((b / 1048576).toFixed(1)) + ' MB';
    }
    function toast(type, msg) { if (window.sasToast) window.sasToast({ type: type, message: msg }); }

    const study = window.db.data.userStudies.find(s => s.id === studyId);
    if (!study) { window.location.href = '/researcher/studies'; return; }

    const article = window.db.data.articles.find(a => a.id === study.articleId);
    const isOwner = study.userId === userId;

    // FR-19 / BR-13 / BR-43: personal workspace belongs only to its owner.
    // Supervisors use the dedicated review screen, with independent grants.
    if (!isOwner || !window.db.getCurrentUser()?.isActive) {
        toast('danger',tr('error.forbidden','Access denied.'));
        window.location.replace('/researcher/studies');return;
    }
    const historicalMode = window.db.studyAccessState(study) === 'historical';
    const readOnly = !window.db._canViewArticle(article);

    // ================= Header =================
    document.getElementById('articleTitle').textContent = article ? article.title : tr('workspace.unknown_article', 'مقاله نامشخص');
    document.getElementById('articleAuthors').textContent = article ? (article.authors || tr('reader.no_authors', 'بدون نویسنده')) : '';
    document.getElementById('studyStarted').innerHTML = '<i class="bi bi-play-circle me-1"></i>' + esc(tr('workspace.started_at', 'شروع')) + ': ' + (study.startedAt ? esc(fdt(study.startedAt)) : '—');
    document.getElementById('studyCompleted').innerHTML = '<i class="bi bi-check-circle me-1"></i>' + esc(tr('workspace.completed_at2', 'تکمیل')) + ': ' + (study.completedAt ? esc(fdt(study.completedAt)) : '—');

    const pdfLink = document.getElementById('pdfReaderLink');
    if (pdfLink && article && article.pdfFileId && !readOnly) pdfLink.href = window.sasRoute('reader', article.id);
    else if (pdfLink) pdfLink.style.display = 'none';
    const detailsLink = document.getElementById('articleDetailsLink');
    if (detailsLink && article && !readOnly) detailsLink.href = window.sasRoute('articleDetails', article.id);
    else if (detailsLink) detailsLink.hidden = true;

    // status control
    const statusSelect = document.getElementById('studyStatusSelect');
    if (readOnly) {
        const badge = document.createElement('span');
        badge.className = 'badge status-badge-' + study.status;
        badge.id = 'studyStatusBadge';
        statusSelect.replaceWith(badge);
    } else {
        statusSelect.value = study.status;
        statusSelect.addEventListener('change', (e) => {
            let result; try { result = window.db.updateStudyStatus(studyId, e.target.value); } catch(e) { result = {ok:false}; }
            if (result && result.ok) {
                // BUG-25 (BR-11): re-selecting the same status is a no-op —
                // report it honestly instead of claiming an update
                toast(result.noop ? 'info' : 'success',
                    result.noop
                        ? tr('workspace.status_noop', 'وضعیت مطالعه از قبل همین بود؛ چیزی تغییر نکرد.')
                        : tr('toast.status_updated', 'وضعیت مطالعه به‌روزرسانی شد.'));
                paintStatus();
            } else {
                toast('warning', tr('workspace.status_invalid', 'تغییر وضعیت مجاز نیست.'));
                e.target.value = window.db.data.userStudies.find(s => s.id === studyId)?.status || study.status;
            }
        });
    }
    function paintStatus() {
        const current = window.db.data.userStudies.find(s => s.id === studyId) || study;
        document.getElementById('studyStarted').innerHTML = '<i class="bi bi-play-circle me-1"></i>' + esc(tr('workspace.started_at','شروع')) + ': ' + (current.startedAt ? esc(fdt(current.startedAt)) : '—');
        document.getElementById('studyCompleted').innerHTML = '<i class="bi bi-check-circle me-1"></i>' + esc(tr('workspace.completed_at2','تکمیل')) + ': ' + (current.completedAt ? esc(fdt(current.completedAt)) : '—');
        const b = document.getElementById('studyStatusBadge');
        if (b) { b.textContent = tr('study.status.' + study.status, study.status); b.className = 'badge status-badge-' + study.status; }
    }
    paintStatus();

    if (historicalMode) document.getElementById('historicalBadge').style.display = '';
    if (readOnly) {
        // read-only banner on top of content
        const info = document.createElement('div');
        info.className = 'alert alert-info d-flex align-items-center gap-2';
        info.innerHTML = '<i class="bi bi-info-circle"></i><span>' + esc(historicalMode
            ? tr('workspace.historical_note', 'این مطالعه در حالت تاریخی است؛ مشاهده اطلاعات شخصی مجاز است اما ویرایش، تغییر وضعیت و دریافت PDF اصلی ممکن نیست.')
            : tr('workspace.historical_locked', 'این مطالعه فقط خواندنی است.')) + '</span>';
        document.getElementById('studyTabsContent').prepend(info);
    }

    // ================= Tab routing (?tab=) =================
    const VALID_TABS = ['summary', 'attachments', 'notes', 'revisions', 'feedback', 'review-grants'];
    function activateTab(name) {
        if (VALID_TABS.indexOf(name) < 0) name = 'summary';
        const btn = document.querySelector('#studyTabs [data-tab="' + name + '"]');
        if (btn) bootstrap.Tab.getOrCreateInstance(btn).show();
    }
    function currentTab() {
        const active = document.querySelector('#studyTabs .nav-link.active');
        return active ? active.getAttribute('data-tab') : 'summary';
    }
    const params = new URLSearchParams(window.location.search);
    activateTab(params.get('tab'));
    document.querySelectorAll('#studyTabs [data-bs-toggle="tab"]').forEach(btn => {
        btn.addEventListener('shown.bs.tab', () => {
            const name = btn.getAttribute('data-tab');
            const p = new URLSearchParams(window.location.search);
            p.set('tab', name);
            history.replaceState(null, '', window.location.pathname + '?' + p.toString());
        });
    });

    // ================= Summary (FR-20, BR-45) =================
    let summaryObj = null;
    let loadedRowVersion = null;
    let savedText = '';
    let savedAt = null;
    let dirty = false, conflict = false;
    const draftKey = 'matra_summary_draft_' + userId + '_' + studyId;
    const summaryArea = document.getElementById('summaryContent');
    const charCount = document.getElementById('summaryCharCount');
    const saveBtn = document.getElementById('saveSummaryBtn');
    const cancelBtn = document.getElementById('cancelSummaryBtn');
    const lastSavedEl = document.getElementById('lastSaved');
    const unsavedWarning = document.getElementById('unsavedWarning');
    const conflictNotice = document.getElementById('conflictNotice');
    lastSavedEl.removeAttribute('data-i18n');

    function storeDraft() {
        try { sessionStorage.setItem(draftKey, JSON.stringify({value: summaryArea.value, version: loadedRowVersion})); } catch(e) {}
    }
    function clearDraft() { try { sessionStorage.removeItem(draftKey); } catch(e) {} }
    function refreshSummaryHeader() {
        document.getElementById('currentVersion').textContent = summaryObj ? fn(summaryObj.currentVersion) : '—';
        document.getElementById('studyVersion').innerHTML = '<i class="bi bi-git me-1"></i>' + esc(tr('workspace.version_word', 'نسخه')) + ': ' + (summaryObj ? fn(summaryObj.currentVersion) : '—');
        lastSavedEl.textContent = savedAt ? tr('workspace.last_saved', 'آخرین ذخیره:') + ' ' + fdt(savedAt) : tr('workspace.not_saved', 'ذخیره نشده');
    }
    function loadSummaryText() {
        summaryObj = window.db.data.summaries.find(s => s.userStudyId === studyId) || null;
        const latest = summaryObj ? window.db.getSummaryRevisions(studyId)[0] : null;
        savedText = latest ? latest.content : '';
        savedAt = latest ? latest.savedAt : null;
        loadedRowVersion = summaryObj ? summaryObj.rowVersion : null;
        summaryArea.value = savedText;
        conflict = false;
        refreshSummaryHeader();
        updateEditorState();
    }
    function updateEditorState() {
        dirty = summaryArea.value !== savedText;
        charCount.textContent = fn(summaryArea.value.length);
        conflictNotice.hidden = !conflict;
        unsavedWarning.hidden = !dirty || conflict || readOnly;
        cancelBtn.disabled = !dirty && !conflict;
        saveBtn.disabled = readOnly || conflict || !dirty || !summaryArea.value.trim();
    }
    function reloadLatest() {
        try { window.db.refreshSummarySnapshot(); }
        catch (e) { toast('danger', tr('error.generic', 'خطا')); return; }
        // Access may have been revoked in another tab. Reload the complete workspace.
        if (window.db._editableStudy(studyId).error) { clearDraft(); dirty = false; window.location.reload(); return; }
        clearDraft(); loadSummaryText(); renderVersions(); renderAttachments(); renderFeedbacks();
        toast('info', tr('workspace.conflict_reloaded', 'نسخه جدید بارگذاری شد.'));
    }
    function confirmReload() {
        if (!dirty) { reloadLatest(); return; }
        window.sasConfirm({
            title: tr('workspace.conflict_reload', 'بارگذاری نسخه جدید'),
            message: tr('workspace.reload_discard', 'متن ذخیره‌نشده شما جایگزین خواهد شد. اگر به آن نیاز دارید ابتدا متن را کپی کنید. ادامه می‌دهید؟'),
            confirmText: tr('workspace.conflict_reload', 'بارگذاری نسخه جدید')
        }, ok => { if (ok) reloadLatest(); });
    }
    if (readOnly) {
        summaryArea.readOnly = true;
        saveBtn.hidden = true; cancelBtn.hidden = true;
    } else {
        summaryArea.addEventListener('input', () => {
            updateEditorState();
            if (dirty) storeDraft(); else if (!conflict) clearDraft();
        });
        cancelBtn.addEventListener('click', () => {
            if (conflict) { confirmReload(); return; }
            if (!dirty) return;
            window.sasConfirm({
                title: tr('common.cancel', 'انصراف'),
                message: tr('workspace.discard_changes', 'تغییرات ذخیره‌نشده بازگردانی می‌شوند. ادامه می‌دهید؟'),
                confirmText: tr('common.confirm', 'تأیید')
            }, ok => { if (ok) { summaryArea.value = savedText; clearDraft(); updateEditorState(); toast('info', tr('workspace.changes_discarded', 'تغییرات بازگردانی شد.')); } });
        });
        saveBtn.addEventListener('click', () => {
            if (conflict || !dirty || !summaryArea.value.trim()) return;
            let result;
            try { result = window.db.saveSummary(studyId, summaryArea.value, loadedRowVersion); }
            catch(e) { result = {error: 'storage'}; }
            if (result.error === 'conflict') {
                conflict = true; storeDraft(); updateEditorState();
                return;
            }
            if (result.error) {
                toast('warning', result.error === 'historical' ? tr('workspace.historical_locked', 'این مطالعه تاریخی است.') : result.error === 'forbidden' ? tr('error.forbidden','دسترسی مجاز نیست.') : tr('error.generic', 'خطا'));
                return;
            }
            clearDraft(); loadSummaryText(); renderVersions(); renderAttachments(); renderFeedbacks();
            toast(result.noop ? 'info' : 'success', result.noop ? tr('workspace.summary_unchanged','متن خلاصه تغییری نکرده است.') : tr('toast.summary_saved', 'خلاصه با موفقیت ذخیره و نسخه‌بندی شد.'));
        });
        window.addEventListener('beforeunload', e => {
            if (dirty) { e.preventDefault(); e.returnValue = ''; }
        });
        // BR-45: a clean editor may stay open; warn only when a stale save is
        // attempted or a recovered draft is based on an older version.
        document.getElementById('conflictReloadBtn').addEventListener('click', confirmReload);
    }
    loadSummaryText();
    if (!readOnly) {
        try {
            const draft = JSON.parse(sessionStorage.getItem(draftKey) || 'null');
            if (draft && typeof draft.value === 'string' && draft.value !== savedText) {
                summaryArea.value = draft.value;
                conflict = draft.version !== loadedRowVersion;
                // Keep the original token for a recovered stale draft.
                if (conflict) loadedRowVersion = draft.version;
                updateEditorState();
            }
        } catch(e) {}
    }

    // ================= Attachments (FR-21, BR-16/17) =================
    // BUG-15: download sources are (1) IndexedDB via the file provider
    // (new uploads — survive refresh), (2) /samples for seeded demo files.
    // No in-memory-only fallback: if the blob is gone we say so honestly.

    function renderAttachments() {
        const list = document.getElementById('attachmentsList');
        const cap = document.getElementById('attachmentCapacity');
        const items = window.db.getSummaryAttachments(studyId);
        cap.textContent = fn(items.length) + '/' + fn(3);
        const browse = document.getElementById('browseAttachmentBtn');
        browse.disabled = readOnly || !summaryObj || items.length >= 3;
        document.getElementById('attachmentInput').disabled = browse.disabled;

        // capacity visual (3 slots — spec 10.4)
        list.innerHTML = '';
        if (!summaryObj) {
            document.getElementById('noSummaryAttachmentNote').style.display = '';
            list.innerHTML = '<p class="text-secondary text-center py-3 mb-0">' + esc(tr('workspace.attachment_needs_summary', 'ابتدا خلاصه را ذخیره کنید.')) + '</p>';
            return;
        }
        document.getElementById('noSummaryAttachmentNote').style.display = 'none';

        if (items.length === 0) {
            list.innerHTML = '<p class="text-secondary text-center py-3 mb-0">' + esc(tr('empty.attachments', 'پیوستی ثبت نشده است.')) + '</p>';
            return;
        }
        items.forEach(at => {
            const icon = at.fileType === 'image/png' ? 'bi-file-earmark-image' : (at.fileType && at.fileType.indexOf('word') >= 0 ? 'bi-file-earmark-word' : 'bi-file-earmark-pdf');
            const row = document.createElement('div');
            row.className = 'd-flex align-items-center gap-3 border-bottom pb-3 mb-3 flex-wrap';
            row.innerHTML =
                '<i class="bi ' + icon + ' fs-4 text-brand-primary"></i>' +
                '<div class="flex-grow-1 min-w-0">' +
                    '<div class="fw-bold text-break">' + esc(at.fileName) + '</div>' +
                    '<small class="text-secondary">' + esc(fmtBytes(at.fileSize)) + ' · ' + esc(fd(at.createdAt)) + '</small>' +
                '</div>' +
                '<div class="d-flex gap-2">';
            // Build the download link from the BEST available source
            const actionsCell = row.querySelector('div.d-flex');
            const download=document.createElement('button');download.type='button';download.className='btn btn-sm btn-outline-primary';download.innerHTML='<i class="bi bi-download"></i>';download.setAttribute('aria-label',tr('workspace.download_attachment','دریافت پیوست'));
            download.onclick=async()=>{download.disabled=true;try{const blob=await window.sasFiles.resolveAttachmentBlob(at.id);if(!blob)throw Error('Attachment unavailable');const url=URL.createObjectURL(blob);const a=document.createElement('a');a.href=url;a.download=at.fileName;a.click();setTimeout(()=>URL.revokeObjectURL(url),30000);}catch(e){console.error('Attachment download',e);toast('danger',tr('workspace.download_unavailable','محتوای فایل در دسترس نیست.'));}finally{download.disabled=false;}};actionsCell.appendChild(download);
            if (!readOnly) {
                const del = document.createElement('button');
                del.className = 'btn btn-sm btn-outline-danger';
                del.innerHTML = '<i class="bi bi-trash"></i>';
                del.setAttribute('aria-label', tr('common.delete', 'حذف'));
                del.addEventListener('click', () => {
                    window.sasConfirm({
                        title: tr('workspace.remove_attachment', 'حذف پیوست'),
                        message: tr('workspace.confirm_remove_attachment', 'پیوست حذف می‌شود. این عمل ظرفیت پیوست را آزاد می‌کند.'),
                        danger: true,
                        confirmText: tr('common.delete', 'حذف')
                    }, (ok) => {
                        if (ok && window.db.removeSummaryAttachment(at.id)) {
                            // BR-17: logical removal only; preserve bytes for other references.
                            renderAttachments();
                            toast('success', tr('workspace.attachment_removed', 'پیوست حذف شد.'));
                        }
                    });
                });
                actionsCell.appendChild(del);
            }
            list.appendChild(row);
        });
    }

    // upload wiring (owner only)
    if (!readOnly) {
        const dropZone = document.getElementById('dropZone');
        const input = document.getElementById('attachmentInput');
        const feedback = document.getElementById('attachmentFeedback');

        dropZone.addEventListener('click', (e) => { if (!input.disabled && !e.target.closest('button,input')) input.click(); });
        document.getElementById('browseAttachmentBtn').addEventListener('click', () => input.click());
        ['dragenter', 'dragover'].forEach(ev => dropZone.addEventListener(ev, (e) => { e.preventDefault(); dropZone.classList.add('dragover'); }));
        ['dragleave', 'drop'].forEach(ev => dropZone.addEventListener(ev, (e) => { e.preventDefault(); dropZone.classList.remove('dragover'); }));
        dropZone.addEventListener('drop', (e) => {
            if (e.dataTransfer.files.length) handleAttachmentFile(e.dataTransfer.files[0]);
        });
        input.addEventListener('change', () => {
            if (input.files.length) handleAttachmentFile(input.files[0]);
            input.value = '';
        });

        let attachmentBusy = false;
        async function handleAttachmentFile(file) {
            if (attachmentBusy || input.disabled) return;
            attachmentBusy = true;
            feedback.className = 'small mt-2 text-secondary';
            feedback.textContent = tr('workspace.validating_file', 'بررسی فایل...');
            const result = await window.db.storeSummaryAttachment(studyId, file).catch(()=>({error:"storage"}));
            attachmentBusy = false;
            const msgs = {
                'storage_conflict': [window.i18n.getLang()==='en'?'Data changed in another tab. Reload before saving.':'داده در زبانه دیگری تغییر کرده است؛ صفحه را بازخوانی کنید.', 'warning'],
                'storage': [tr('error.file_storage','ذخیره فایل ناموفق بود.'), 'danger'],
                'type': [tr('workspace.attach_type_error', 'فقط فایل‌های PDF، DOCX و PNG پذیرفته می‌شوند.'), 'danger'],
                'size': [tr('workspace.attach_size_error', 'حجم هر پیوست حداکثر ۱۰ مگابایت است.'), 'danger'],
                'capacity': [tr('workspace.attach_capacity_error', 'سقف ۳ پیوست فعال پر است؛ ابتدا یکی را حذف کنید.'), 'danger'],
                'no_summary': [tr('workspace.attachment_needs_summary', 'ابتدا باید خلاصه‌ای ذخیره شده باشد.'), 'warning'],
                'forbidden': [tr('error.forbidden', 'شما اجازه انجام این عملیات را ندارید.'), 'danger'],
                'historical': [tr('workspace.historical_locked', 'این مطالعه تاریخی است و امکان افزودن پیوست ندارد.'), 'warning']
            };
            if (result.ok) {
                // the Blob is persisted by MockDataService via window.sasFiles
                feedback.className = 'small mt-2 text-success';
                feedback.textContent = tr('workspace.attach_ok', 'پیوست با موفقیت افزوده شد.');
                renderAttachments();
            } else {
                const m = msgs[result.error] || [tr('error.generic', 'خطا'), 'danger'];
                feedback.className = 'small mt-2 text-' + m[1];
                feedback.textContent = m[0];
            }
            setTimeout(() => { feedback.textContent = ''; }, 4000);
        }
    } else {
        document.getElementById('uploadCard').style.display = 'none';
    }
    renderAttachments();

    // ================= Notes (FR-22) =================
    if (!readOnly) {
        function renderNotes() {
            const notes = window.db.getNotes(studyId);
            const list = document.getElementById('notesList');
            list.innerHTML = '';
            if (notes.length === 0) {
                list.innerHTML = '<div class="col-12 text-center text-muted py-4">' + esc(tr('empty.notes', 'یادداشتی ثبت نشده است.')) + '</div>';
                return;
            }
            notes.forEach(note => {
                const col = document.createElement('div');
                col.className = 'col-md-6';
                col.innerHTML =
                    '<div class="feature-card feature-accent p-3 h-100" style="border-inline-start: 3px solid var(--brand-accent);">' +
                        '<p class="mb-2 note-text" dir="auto">' + esc(note.content) + '</p>' +
                        '<small class="text-muted">' + esc(fd(note.createdAt)) +
                            (note.updatedAt ? ' · <i class="bi bi-pencil"></i> ' + esc(tr('discussion.edited', 'ویرایش‌شده')) : '') + '</small>' +
                        '<div class="mt-2 d-flex gap-2 note-ops"></div>' +
                    '</div>';
                const ops = col.querySelector('.note-ops');

                const editBtn = document.createElement('button');
                editBtn.className = 'btn btn-sm btn-link p-0 text-warning';
                editBtn.innerHTML = '<i class="bi bi-pencil me-1"></i>' + tr('common.edit', 'ویرایش');
                editBtn.addEventListener('click', () => startEditNote(note, col));
                ops.appendChild(editBtn);

                const delBtn = document.createElement('button');
                delBtn.className = 'btn btn-sm btn-link p-0 text-danger';
                delBtn.innerHTML = '<i class="bi bi-trash me-1"></i>' + tr('common.delete', 'حذف');
                delBtn.addEventListener('click', () => {
                    window.sasConfirm({
                        title: tr('common.delete', 'حذف یادداشت'),
                        message: tr('workspace.confirm_delete_note', 'یادداشت حذف منطقی می‌شود.'),
                        danger: true, confirmText: tr('common.delete', 'حذف')
                    }, (ok) => {
                        if (ok && window.db.deleteNote(note.id)) {
                            renderNotes();
                            toast('success', tr('workspace.note_deleted', 'یادداشت حذف شد.'));
                        }
                    });
                });
                ops.appendChild(delBtn);
                list.appendChild(col);
            });
        }

        function startEditNote(note, col) {
            const card = col.querySelector('.feature-card');
            const ta = document.createElement('textarea');
            ta.className = 'form-control mb-2';
            ta.rows = 3;
            ta.dir = 'auto';
            ta.value = note.content;
            const save = document.createElement('button');
            save.className = 'btn btn-sm btn-primary me-2';
            save.textContent = tr('common.save', 'ذخیره');
            const cancel = document.createElement('button');
            cancel.className = 'btn btn-sm btn-outline-secondary';
            cancel.textContent = tr('common.cancel', 'انصراف');
            card.replaceChildren(ta, save, cancel);
            save.addEventListener('click', () => {
                if (window.db.updateNote(note.id, ta.value)) {
                    renderNotes();
                    toast('success', tr('workspace.note_updated', 'یادداشت ویرایش شد.'));
                } else { toast('warning', tr('workspace.note_empty', 'یادداشت خالی است.')); }
            });
            cancel.addEventListener('click', renderNotes);
            ta.focus();
        }

        renderNotes();
        document.getElementById('addNoteBtn')?.addEventListener('click', () => {
            const ta = document.getElementById('newNoteContent');
            const content = ta.value.trim();
            if (!content) { toast('warning', tr('workspace.note_empty', 'یادداشت خالی است.')); return; }
            if (window.db.addNote(studyId, content)) {
                ta.value = '';
                renderNotes();
                toast('success', tr('toast.note_added', 'یادداشت افزوده شد.'));
            }
        });
        window.__rerenderNotes = renderNotes;
    } else {
        // read-only notes view (owner sees own notes in historical mode too)
        document.getElementById('noteComposerCard').style.display = 'none';
        function renderHistoricalNotes() {
        const list = document.getElementById('notesList');
        const notes = window.db.getNotes(studyId);
        list.innerHTML = notes.length === 0
            ? '<div class="col-12 text-center text-muted py-4">' + esc(tr('empty.notes', 'یادداشتی ثبت نشده است.')) + '</div>'
            : notes.map(n =>
                '<div class="col-md-6"><div class="feature-card feature-accent p-3 h-100" style="border-inline-start: 3px solid var(--brand-accent);">' +
                '<p class="mb-2 note-text" dir="auto">' + esc(n.content) + '</p>' +
                '<small class="text-muted">' + esc(fd(n.createdAt)) + '</small></div></div>').join('');
        }
        renderHistoricalNotes();
        window.__rerenderNotes = renderHistoricalNotes;
    }

    // ================= Revisions (FR-20/31) =================
    function renderVersions() {
        const list = document.getElementById('versionsList');
        list.innerHTML = '';
        if (!summaryObj) {
            list.innerHTML = '<div class="text-center py-3 text-secondary">' + esc(tr('empty.versions', 'هنوز نسخه‌ای ثبت نشده است.')) + '</div>';
            return;
        }
        const revisions = window.db.data.summaryRevisions
            .filter(r => r.summaryId === summaryObj.id)
            .sort((a, b) => b.versionNo - a.versionNo);
        if (revisions.length === 0) {
            list.innerHTML = '<div class="text-center py-3 text-secondary">' + esc(tr('empty.versions', 'هنوز نسخه‌ای ثبت نشده است.')) + '</div>';
            return;
        }
        // feedbacks grouped per revision (spec 10.6: ارتباط با بازخوردهای ثبت‌شده)
        const allFeedbacks = window.db.getFeedbacksForStudy(studyId);
        revisions.forEach(rev => {
            const isCurrent = rev.versionNo === summaryObj.currentVersion;
            const revFeedbacks = allFeedbacks.filter(fb => fb.summaryRevisionId === rev.id);
            const item = document.createElement('div');
            item.className = 'border rounded p-3 mb-3 workspace-revision';
            item.id = 'revision-' + rev.id;
            item.tabIndex = -1;
            item.innerHTML =
                '<div class="d-flex justify-content-between align-items-center flex-wrap gap-2 mb-2">' +
                    '<span class="fw-bold">' + esc(tr('workspace.version', 'نسخه')) + ' ' + fn(rev.versionNo) +
                        (isCurrent ? ' <span class="badge status-badge-success ms-1">' + esc(tr('workspace.current_version', 'نسخه جاری')) + '</span>'
                                   : ' <span class="badge status-badge-neutral ms-1">' + esc(tr('misc.readonly', 'فقط خواندنی')) + '</span>') + '</span>' +
                    '<small class="text-secondary">' + esc(fdt(rev.savedAt)) + '</small>' +
                '</div>' +
                '<div class="revision-text mb-2" dir="auto">' + esc(rev.content) + '</div>' +
                (revFeedbacks.length
                    ? '<div class="small"><i class="bi bi-chat-left-text me-1"></i>' + esc(tr('workspace.related_feedbacks', 'بازخوردهای مرتبط')) + ': ' + fn(revFeedbacks.length) + '</div>'
                    : '');
            list.appendChild(item);
        });
    }
    renderVersions();
    window.__rerenderVersions = renderVersions;

    // ================= Feedback (FR-31) =================
    function renderFeedbacks() {
        const feedbacks = window.db.getFeedbacksForStudy(studyId);
        const list = document.getElementById('feedbackList');
        if (feedbacks.length === 0) {
            list.innerHTML = '<div class="app-card p-5 text-center text-secondary">' + esc(tr('empty.feedback', 'هنوز بازخوردی ثبت نشده است.')) + '</div>';
            return;
        }
        list.innerHTML = '';
        feedbacks.forEach(fb => {
            const grantRow = window.db.data.studyReviewGrants.find(g => g.id === fb.studyReviewGrantId);
            const supervisor = grantRow ? window.db.data.users.find(u => u.id === grantRow.supervisorUserId) : null;
            const revision = window.db.data.summaryRevisions.find(r => r.id === fb.summaryRevisionId);
            const versionLabel = revision ? tr('workspace.version', 'نسخه') + ' ' + fn(revision.versionNo) : tr('workspace.unknown_version', 'نسخه نامشخص');
            const retracted = fb.isRetracted ? '<span class="badge status-badge-neutral me-2">' + esc(tr('workspace.retracted', 'پس‌گرفته‌شده')) + '</span>' : '';
            const score = (fb.score !== null && fb.score !== undefined) ? '<span class="badge status-badge-warning">' + esc(tr('workspace.score', 'امتیاز')) + ': ' + fn(fb.score) + '/' + fn(5) + '</span>' : '';
            const card = document.createElement('div');
            card.className = 'app-card p-4 mb-3 hover-lift';
            card.innerHTML =
                '<div class="d-flex justify-content-between mb-2 flex-wrap gap-2">' +
                    '<h6 class="fw-bold text-brand-primary mb-0">' + (window.sasAvatarMarkup?.(supervisor?.id)||'') + esc(tr('workspace.feedback_from', 'بازخورد از')) + ' ' + esc(supervisor ? supervisor.displayName : tr('role.Supervisor', 'استاد')) + '</h6>' +
                    '<div><span class="badge status-badge-info me-2">' + esc(versionLabel) + '</span>' + retracted + score + '</div>' +
                '</div>' +
                '<p dir="auto" class="feedback-text mb-2' + (fb.isRetracted ? ' text-secondary text-decoration-line-through' : '') + '">' + esc(fb.text || '') + '</p>' +
                '<small class="text-muted">' + esc(tr('workspace.created_at', 'تاریخ ثبت')) + ': ' + esc(fd(fb.createdAt)) +
                    (fb.updatedAt ? ' · <i class="bi bi-pencil"></i> ' + esc(tr('discussion.edited', 'ویرایش‌شده')) : '') + '</small>';
            if (revision) {
                const link = document.createElement('button');
                link.type = 'button'; link.className = 'btn btn-sm btn-outline-primary mt-2 d-block';
                link.textContent = tr('workspace.view_revision', 'مشاهده متن نسخه مربوط');
                link.addEventListener('click', () => {
                    const tab = document.querySelector('#studyTabs [data-tab="revisions"]');
                    const target = document.getElementById('revision-' + revision.id);
                    if (!target) return;
                    const focusRevision = () => { target.focus({preventScroll:true}); target.scrollIntoView({block:'nearest'}); };
                    if (tab.classList.contains('active')) focusRevision();
                    else { tab.addEventListener('shown.bs.tab', focusRevision, {once:true}); activateTab('revisions'); }
                });
                card.appendChild(link);
            }
            list.appendChild(card);
        });
    }
    renderFeedbacks();
    window.__rerenderFeedbacks = renderFeedbacks;

    // ================= Review Grants (FR-28, owner only) =================
    if (isOwner) {
        const supervisorSel = document.getElementById('grantSupervisorSelect');
        const statusChk = document.getElementById('grantCanViewStatus');
        const summaryChk = document.getElementById('grantCanViewSummary');
        const scopeBody = document.getElementById('scopeMatrixBody');
        if (readOnly) { document.getElementById('grantComposerCard').hidden = true; document.getElementById('grantScopeCard').hidden = true; }

        function fillSupervisors() {
            supervisorSel.innerHTML = '';
            const supervisors = window.db.getSupervisors().filter(u => u.id !== userId);
            if (supervisors.length === 0) {
                const opt = document.createElement('option');
                opt.textContent = tr('workspace.no_supervisors', 'استاد فعالی موجود نیست');
                opt.value = '';
                supervisorSel.appendChild(opt);
                return;
            }
            supervisors.forEach(u => {
                const opt = document.createElement('option');
                opt.value = u.id;
                opt.textContent = u.displayName;
                supervisorSel.appendChild(opt);
            });
        }

        // scope preview matrix (spec 10.8)
        function renderScopeMatrix() {
            const s = summaryChk.checked, st = statusChk.checked;
            const rows = [
                ['workspace.scope_summary', 'متن خلاصه', s],
                ['workspace.scope_attachments', 'پیوست‌های مجاز خلاصه', s],
                ['workspace.scope_feedback', 'ثبت بازخورد در شرایط معتبر', s],
                ['workspace.scope_status', 'وضعیت مطالعه', st],
                ['workspace.scope_completed', 'زمان تکمیل', st],
                ['workspace.scope_notes', 'یادداشت خصوصی', false],
                ['workspace.scope_pdf', 'فایل اصلی PDF از طریق این مجوز', false],
                ['workspace.scope_highlights', 'هایلایت و نشانک شخصی', false]
            ];
            scopeBody.innerHTML = rows.map(r =>
                '<tr><td class="text-secondary">' + esc(tr(r[0], r[1])) + '</td><td class="text-center">' +
                (r[2] ? '<i class="bi bi-check-lg text-success"></i>' : '<i class="bi bi-x-lg text-secondary"></i>') +
                '</td></tr>').join('');
        }
        statusChk.addEventListener('change', renderScopeMatrix);
        summaryChk.addEventListener('change', renderScopeMatrix);
        renderScopeMatrix();

        document.getElementById('issueGrantBtn').addEventListener('click', () => {
            const errEl = document.getElementById('grantFormError');
            const supId = supervisorSel.value;
            const canSum = summaryChk.checked, canSt = statusChk.checked;
            if (readOnly || !supId || (!canSum && !canSt)) { errEl.style.display = ''; return; }
            errEl.style.display = 'none';
            const result = window.db.createReviewGrant(studyId, supId, canSum, canSt);
            if (result) {
                toast('success', tr('workspace.grant_issued', 'مجوز بررسی صادر شد.'));
                renderStudyGrants();
                fillSupervisors(); // re-issue revokes previous grant → same list
            } else {
                toast('danger', tr('error.generic', 'خطا در صدور مجوز.'));
            }
        });

        function renderStudyGrants() {
            const list = document.getElementById('studyGrantsList');
            const grants = (window.db.data.studyReviewGrants || []).filter(g => g.userStudyId === studyId);
            list.innerHTML = '';
            if (grants.length === 0) {
                list.innerHTML = '<p class="text-secondary text-center py-3 mb-0">' + esc(tr('workspace.no_grants_yet', 'هنوز مجوزی برای این مطالعه صادر نشده است.')) + '</p>';
                return;
            }
            grants.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt)).forEach(g => {
                const sup = window.db.data.users.find(u => u.id === g.supervisorUserId);
                const row = document.createElement('div');
                row.className = 'border-bottom pb-3 mb-3';
                row.innerHTML =
                    '<div class="d-flex justify-content-between align-items-start flex-wrap gap-2">' +
                        '<div>' +
                            '<strong>' + (window.sasAvatarMarkup?.(g.supervisorUserId)||'') + esc(sup ? sup.displayName : '—') + '</strong> ' +
                            '<span class="badge ' + (g.revokedAt ? 'status-badge-neutral' : 'status-badge-success') + ' ms-1">' +
                                (g.revokedAt ? esc(tr('sharing.revoked', 'لغوشده')) : esc(tr('sharing.active', 'فعال'))) + '</span>' +
                            '<div class="small text-secondary">' + esc(fd(g.createdAt)) + '</div>' +
                        '</div>' +
                        '<div class="d-flex gap-1 flex-wrap">' +
                            (g.canViewSummary ? '<span class="badge status-badge-success">' + esc(tr('review.perm_summary', 'مشاهده خلاصه')) + '</span>' : '') +
                            (g.canViewStatus ? '<span class="badge status-badge-info">' + esc(tr('review.perm_status', 'مشاهده وضعیت')) + '</span>' : '') +
                            '<span class="badge status-badge-' + (window.db.getGrantPdfAccess(g.id) ? 'success' : 'neutral') + '">' + esc(window.db.getGrantPdfAccess(g.id) ? tr('workspace.pdf_access','دسترسی مستقل PDF') : tr('workspace.no_pdf_access','بدون دسترسی PDF')) + '</span>' +
                        '</div>' +
                    '</div>';
                if (!g.revokedAt) {
                    const ops = document.createElement('div');
                    ops.className = 'mt-2 d-flex gap-2';
                    const revokeBtn = document.createElement('button');
                    revokeBtn.className = 'btn btn-sm btn-outline-danger';
                    revokeBtn.innerHTML = '<i class="bi bi-x-circle me-1"></i>' + tr('btn.revoke', 'لغو مجوز');
                    revokeBtn.addEventListener('click', () => {
                        window.sasConfirm({
                            title: tr('btn.revoke', 'لغو مجوز'),
                            message: tr('workspace.confirm_revoke_grant', 'پس از لغو، استاد به اطلاعات این مطالعه دسترسی تازه ندارد؛ بازخوردهای قبلی حفظ می‌شوند.'),
                            danger: true, confirmText: tr('btn.revoke', 'لغو مجوز')
                        }, (ok) => {
                            if (ok && window.db.revokeReviewGrant(g.id)) {
                                renderStudyGrants();
                                fillSupervisors();
                                toast('success', tr('workspace.grant_revoked', 'مجوز لغو شد.'));
                            }
                        });
                    });
                    ops.appendChild(revokeBtn);
                    row.appendChild(ops);
                }
                list.appendChild(row);
            });
        }
        fillSupervisors();
        renderStudyGrants();
        window.i18n?.onLangChange(() => { const selected = supervisorSel.value; fillSupervisors(); if (Array.from(supervisorSel.options).some(o => o.value === selected)) supervisorSel.value = selected; renderScopeMatrix(); renderStudyGrants(); });
    } else {
        document.getElementById('tabItem-grants').style.display = 'none';
        const gpane = document.getElementById('tab-grants');
        if (gpane) gpane.remove();
        if (currentTab() === 'review-grants') activateTab('summary');
    }

    // ================= Re-render on language switch =================
    if (window.i18n) {
        window.i18n.onLangChange(function () {
            paintStatus();
            renderVersions();
            renderFeedbacks();
            renderAttachments();
            if (window.__rerenderNotes) window.__rerenderNotes();
            refreshSummaryHeader();
            updateEditorState();
        });
    }
});
