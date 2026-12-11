/**
 * article-form.js — SHARED create/edit article form (P-15/P-17).
 * Requirement: FR-06, FR-08, FR-10 (PDF upload ≤25MB), FR-12,
 * BR-01..BR-06, BR-08 (auto UserStudy), BR-09, BR-04 (DOI unique per owner).
 *
 * mode "create": register a new article (+ StoredFile when a PDF is picked).
 * mode "edit": only the OWNER may open (server + client gate); existing file
 * can be kept, replaced or removed; a fresh upload replaces the old record.
 */
document.addEventListener('DOMContentLoaded', async () => {
    if (!window.db) return;
    await window.db.init();

    const MODE = window.articleFormMode || 'create';
    const EDIT_ID = window.articleFormId || null;
    const userId = window.db.getCurrentUserId();

    function tr(k, fb) { return window.i18n ? window.i18n.t(k, fb) : (fb || k); }
    function fn(n) { return window.i18n && window.i18n.formatNumber ? window.i18n.formatNumber(n) : String(n); }
    function toast(type, msg) { if (window.sasToast) window.sasToast({ type: type, message: msg }); }
    function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }

    let currentPdfFile = null;     // newly picked File (not yet saved)
    let removedExistingPdf = false;
    let existingArticle = null;

    // ---------- edit-mode gating + hydration ----------
    if (MODE === 'edit') {
        existingArticle = window.db.data.articles.find(a => a.id === parseInt(EDIT_ID));
        if (!existingArticle || existingArticle.isDeleted) {
            window.location.href = '/researcher/articles'; return;
        }
        if (existingArticle.ownerUserId !== userId) {
            toast('danger', tr('form.owner_only', 'ویرایش فقط برای مالک مقاله امکان‌پذیر است.'));
            window.location.href = window.sasRoute('articleDetails', EDIT_ID); return;
        }
        document.getElementById('articleTitle').value = existingArticle.title || '';
        document.getElementById('articleAuthors').value = existingArticle.authors || '';
        document.getElementById('articleYear').value = existingArticle.year || '';
        document.getElementById('articleDoi').value = existingArticle.doi || '';
        document.getElementById('articleAbstract').value = existingArticle.abstract || '';
        document.getElementById('articleSourceUrl').value = existingArticle.sourceUrl || '';
        document.getElementById('submitArticleBtn').addEventListener('click', submit);

        // archive / delete (owner, with confirm — phase-1 interaction standard)
        const archiveBtn = document.getElementById('archiveArticleBtn');
        if (archiveBtn) {
            archiveBtn.addEventListener('click', () => {
                window.sasConfirm({
                    title: tr('btn.archive', 'بایگانی'),
                    message: tr('archive.confirm_archive', 'مقاله به آرشیو منتقل می‌شود؛ اشتراک‌های معتبر گیرندگان تغییری نمی‌کنند و مطالعه شخصی شما حفظ می‌شود.'),
                    confirmText: tr('btn.archive', 'بایگانی')
                }, (ok) => {
                    if (ok && window.db.archiveArticle(existingArticle.id)) {
                        toast('success', tr('toast.article_archived', 'مقاله بایگانی شد.'));
                        window.location.href = '/researcher/articles/archive';
                    }
                });
            });
        }
        const deleteBtn = document.getElementById('deleteArticleBtn');
        if (deleteBtn) {
            deleteBtn.addEventListener('click', () => {
                window.sasConfirm({
                    title: tr('common.delete', 'حذف مقاله'),
                    message: tr('form.confirm_delete_article', 'حذف منطقی انجام می‌شود؛ دسترسی عادی گیرندگان قطع می‌شود اما خلاصه و یادداشت‌های شخصی حفظ می‌شوند.'),
                    danger: true, confirmText: tr('common.delete', 'حذف')
                }, (ok) => {
                    if (ok && window.db.deleteArticle(existingArticle.id)) {
                        toast('success', tr('toast.article_deleted', 'مقاله حذف شد.'));
                        window.location.href = '/researcher/articles';
                    }
                });
            });
        }

        // existing file display
        refreshCurrentPdf();
    } else {
        document.getElementById('submitArticleBtn').addEventListener('click', submit);
        document.getElementById('pdfCurrentWrap').style.display = 'none';
    }

    function refreshCurrentPdf() {
        const wrap = document.getElementById('pdfCurrentWrap');
        const uploadWrap = document.getElementById('pdfUploadWrap');
        const hasFile = existingArticle && existingArticle.pdfFileId && !removedExistingPdf && !currentPdfFile;
        if (MODE === 'edit' && hasFile) {
            const stored = window.db.data.storedFiles.find(f => f.id === existingArticle.pdfFileId);
            document.getElementById('pdfCurrentName').textContent =
                (currentPdfFile ? currentPdfFile.name : (stored ? stored.originalName : 'PDF'));
            wrap.style.display = '';
            uploadWrap.style.display = 'none';
        } else {
            wrap.style.display = 'none';
            uploadWrap.style.display = '';
        }
        if (currentPdfFile) {
            document.getElementById('pdfFeedback').innerHTML =
                '<span class="text-success"><i class="bi bi-check-circle me-1"></i>' + esc(currentPdfFile.name) + ' (' +
                fn((currentPdfFile.size / 1048576).toFixed(1)) + ' MB)</span>';
        } else {
            document.getElementById('pdfFeedback').textContent = '';
        }
    }

    document.getElementById('removePdfBtn')?.addEventListener('click', () => {
        removedExistingPdf = true; currentPdfFile = null; window.sasArticleDraftDirty=true;
        refreshCurrentPdf();
    });

    // ---------- categories (active only — spec 5.2) ----------
    const catWrap = document.getElementById('categoryChecks');
    function fillCategories() {
        const selected = new Set(
            [...catWrap.querySelectorAll('input:checked')].map(i => i.value)
        );
        catWrap.innerHTML = '';
        window.db.data.categories.filter(c => c.isActive).forEach(c => {
            const id = 'cat-' + c.id;
            const div = document.createElement('div');
            div.className = 'form-check';
            div.innerHTML = '<input class="form-check-input" type="checkbox" value="' + c.id + '" id="' + id + '"' +
                (selected.has(String(c.id)) ? ' checked' : '') + '>' +
                '<label class="form-check-label" for="' + id + '">' + esc(window.sasCategoryLabel(c)) + '</label>';
            catWrap.appendChild(div);
        });
        if (MODE === 'edit' && existingArticle) {
            // preselect current relations (even if a category is now inactive,
            // keep it visible for honesty but mark it)
            const rels = window.db.data.articleCategories.filter(ac => ac.articleId === existingArticle.id);
            rels.forEach(rel => {
                let input = catWrap.querySelector('input[value="' + rel.categoryId + '"]');
                const cat = window.db.data.categories.find(c => c.id === rel.categoryId);
                if (!input && cat) { // inactive category with an existing relation
                    const id = 'cat-' + cat.id;
                    const div = document.createElement('div');
                    div.className = 'form-check';
                    div.innerHTML = '<input class="form-check-input" type="checkbox" value="' + cat.id + '" id="' + id + '" checked>' +
                        '<label class="form-check-label" for="' + id + '">' + esc(window.sasCategoryLabel(cat)) +
                        ' <span class="badge status-badge-warning">' + esc(tr('form.inactive_category', 'غیرفعال')) + '</span></label>';
                    catWrap.appendChild(div);
                } else if (input) { input.checked = true; }
            });
        }
    }
    fillCategories();

    // ---------- FR-10: PDF drag & drop upload ----------
    const dropZone = document.getElementById('pdfDropZone');
    const fileInput = document.getElementById('pdfFileInput');
    const feedback = document.getElementById('pdfFeedback');

    function handlePdfFile(file) {
        const isPdf = file.type === 'application/pdf' || (file.name || '').toLowerCase().endsWith('.pdf');
        if (!isPdf) {
            feedback.innerHTML = '<span class="text-danger"><i class="bi bi-x-circle me-1"></i>' + esc(tr('form.pdf_type_error', 'فقط فایل PDF پذیرفته می‌شود.')) + '</span>';
            currentPdfFile = null; return;
        }
        if (file.size > 25 * 1024 * 1024) {
            feedback.innerHTML = '<span class="text-danger"><i class="bi bi-x-circle me-1"></i>' +
                esc(tr('form.pdf_size_error', 'حجم فایل حداکثر ۲۵ مگابایت است.') + ' (' + fn((file.size / 1048576).toFixed(1)) + ' MB)') + '</span>';
            currentPdfFile = null; return;
        }
        if(!file.size){feedback.textContent=tr('form.pdf_invalid','Invalid PDF');currentPdfFile=null;return;}
        currentPdfFile = file; window.sasArticleDraftDirty=true;
        refreshCurrentPdf();
    }

    dropZone.addEventListener('click', (e) => { if (e.target.tagName !== 'BUTTON') fileInput.click(); });
    document.getElementById('browsePdfBtn').addEventListener('click', () => fileInput.click());
    ['dragenter', 'dragover'].forEach(ev => dropZone.addEventListener(ev, (e) => { e.preventDefault(); dropZone.classList.add('dragover'); }));
    ['dragleave', 'drop'].forEach(ev => dropZone.addEventListener(ev, (e) => { e.preventDefault(); dropZone.classList.remove('dragover'); }));
    dropZone.addEventListener('drop', (e) => { if (e.dataTransfer.files.length) handlePdfFile(e.dataTransfer.files[0]); });
    fileInput.addEventListener('change', () => { if (fileInput.files.length) handlePdfFile(fileInput.files[0]); fileInput.value = ''; });

    // Restore a language-switch draft after categories and current PDF have hydrated.
    const draft=window.sasLanguageState?.takeExtra('article');
    if(draft){
        for(const [id,value] of Object.entries(draft.fields||{})){const el=document.getElementById(id);if(el)el.value=value;}
        catWrap.querySelectorAll('input').forEach(el=>el.checked=(draft.categories||[]).includes(el.value));
        removedExistingPdf=!!draft.removed;
        if(draft.fileKey){try{const blob=await window.sasFiles.getFile(draft.fileKey);if(blob){currentPdfFile=new File([blob],draft.name,{type:'application/pdf'});await window.sasFiles.deleteFile(draft.fileKey);}else throw Error('Draft file missing');}catch(e){console.error('Draft restore failed',e);toast('warning',window.i18n.getLang()==='en'?'Select the PDF again before saving.':'قبل از ذخیره، فایل PDF را دوباره انتخاب کنید.');}}
        refreshCurrentPdf();
    }
    window.sasLanguageState?.register('article',async()=>{
        const fields={};['articleTitle','articleAuthors','articleYear','articleDoi','articleAbstract','articleSourceUrl'].forEach(id=>fields[id]=document.getElementById(id).value);
        const out={fields,categories:[...catWrap.querySelectorAll('input:checked')].map(el=>el.value),removed:removedExistingPdf};
        if(currentPdfFile){out.fileKey='language-draft:'+userId+':'+MODE+':'+(EDIT_ID||'new');out.name=currentPdfFile.name;if(!await window.sasFiles.putFile(out.fileKey,currentPdfFile))throw Error('Draft file storage unavailable');}
        return out;
    });

    // ---------- validation (spec 5.2) ----------
    function markInvalid(el, on) {
        el.classList.toggle('is-invalid', !!on);
    }

    function validate() {
        let ok = true;
        const title = document.getElementById('articleTitle');
        const year = document.getElementById('articleYear');
        const doi = document.getElementById('articleDoi');
        const url = document.getElementById('articleSourceUrl');

        if (!title.value.trim() || title.value.length > 500) { markInvalid(title, true); ok = false; } else markInvalid(title, false);

        const maxYear = new Date().getFullYear() + 1;
        if (year.value && (!Number.isInteger(Number(year.value)) || Number(year.value) < 1900 || Number(year.value) > maxYear)) { markInvalid(year, true); ok = false; } else markInvalid(year, false);

        // BR-04 — DOI unique per owner (another owner may reuse the same DOI)
        const doiVal = window.db.normalizeDoi(doi.value);
        let doiBad = false;
        doi.parentElement.querySelector('[data-i18n="form.doi_invalid"]').style.display = 'none';
        doi.parentElement.querySelector('[data-i18n="form.doi_taken"]').style.display = 'none';
        if (doiVal) {
            const formatOk = /^10\.\d{4,9}\/\S+$/.test(doiVal);
            const taken = window.db.isDoiTakenByOwner(doiVal, MODE === 'edit' ? EDIT_ID : null);
            doiBad = !formatOk || taken;
            doi.parentElement.querySelector('[data-i18n="form.doi_invalid"]').style.display = (!formatOk) ? '' : 'none';
            doi.parentElement.querySelector('[data-i18n="form.doi_taken"]').style.display = (formatOk && taken) ? '' : 'none';
        }
        markInvalid(doi, doiBad);
        if (doiBad) ok = false;

        const urlVal = url.value.trim();
        let urlBad=false;if(urlVal){try{const u=new URL(urlVal);urlBad=!['http:','https:'].includes(u.protocol)||!u.hostname||!!u.username||!!u.password||urlVal.length>2048;}catch(e){urlBad=true;}}
        markInvalid(url, urlBad);
        if (urlBad) ok = false;

        const cats = [...catWrap.querySelectorAll('input:checked')].map(i => parseInt(i.value, 10));
        const catsOk = cats.some(id=>window.db.data.categories.some(c=>c.id===id&&c.isActive));
        document.getElementById('categoriesError').style.display = catsOk ? 'none' : '';
        if (!catsOk) ok = false;

        return { ok: ok, data: {
            title: title.value.trim(),
            authors: document.getElementById('articleAuthors').value.trim() || null,
            year: year.value ? parseInt(year.value, 10) : null,
            doi: doiVal || null,
            abstract: document.getElementById('articleAbstract').value.trim() || null,
            sourceUrl: urlVal || null,
            categoryIds: cats
        } };
    }

    // Revalidate after the first attempted submission, not before user interaction.
    let attempted = false;
    document.querySelectorAll('#articleTitle,#articleYear,#articleDoi,#articleSourceUrl,#categoryChecks').forEach(el=>el.addEventListener('input',()=>{if(attempted)validate();}));
    // ---------- submit ----------
    let submitting = false; // prevent double-click duplicate creation (spec 5.4)
    async function submit() {
        return window.sasFiles.withWriteLock(submitCore);
    }
    async function submitCore() {
        if (submitting) return;
        if(window.db._lastStored!==undefined&&localStorage.getItem(window.db.storageKey)!==window.db._lastStored){toast('warning',window.i18n.getLang()==='en'?'Data changed in another tab. Reload before saving.':'داده در زبانه دیگری تغییر کرده است. پیش از ذخیره صفحه را بازخوانی کنید.');return;}
        attempted=true;
        const v=validate();
        if (!v.ok) { (document.querySelector('.is-invalid')||document.querySelector('#categoryChecks input'))?.focus(); toast('warning',tr('form.fix_errors','خطاهای فرم را اصلاح کنید.')); return; }
        submitting=true;
        const btn=document.getElementById('submitArticleBtn'); btn.disabled=true;
        const snapshot=JSON.stringify(window.db.data);
        const originalButton=btn.innerHTML;btn.innerHTML='<span class="spinner-border spinner-border-sm me-2" aria-hidden="true"></span>'+esc(tr('common.loading','Loading…'));btn.setAttribute('aria-busy','true');
        window.db._batching=true;
        let newFileId=null;
        try {
            let id=EDIT_ID;
            if(MODE==='create') { const created=window.db.createArticle(v.data); if(!created) throw new Error('generic'); id=created.id; }
            if(currentPdfFile) {
                const r=await window.db.storeArticlePdf(id,currentPdfFile);
                if(!r.ok) throw new Error(r.error || 'generic');
                if(!r.noop) newFileId=r.fileId;
            } else if(removedExistingPdf && !window.db.removeArticlePdf(id)) throw new Error('annotated_file');
            if(MODE!=='create') {
                if(!window.db.updateArticle(id,v.data)) throw new Error('generic');
                const active=new Set(window.db.data.categories.filter(c=>c.isActive).map(c=>c.id));
                const selected=new Set(v.data.categoryIds);
                const old=window.db.data.articleCategories.filter(ac=>ac.articleId===Number(id));
                window.db.data.articleCategories=window.db.data.articleCategories.filter(ac=>ac.articleId!==Number(id) || !active.has(ac.categoryId) || selected.has(ac.categoryId));
                selected.forEach(cid=>{if(!old.some(ac=>ac.categoryId===cid))window.db.data.articleCategories.push({articleId:Number(id),categoryId:cid});});
            }
            window.db._batching=false; window.db.save();
            window.location.href=window.sasRoute('articleDetails',id);
        } catch(e) {
            window.db._batching=false;
            if(e.message!=="storage_conflict")window.db.data=JSON.parse(snapshot);
            if(newFileId) await window.sasFiles.deleteFile(newFileId);
            const msg=e.message==='annotated_file'?tr('form.pdf_annotated_warning','فایل دارای حاشیه‌نویسی است؛ نسخه متفاوت را به‌عنوان مقاله جدا ثبت کنید.'):e.message==='storage'?tr('error.file_storage','ذخیره فایل ناموفق بود.'):e.message==='type'?tr('form.pdf_invalid','فایل PDF نامعتبر است.'):e.message==='pdf_password'?(window.i18n.getLang()==='en'?'Use an unlocked PDF.':'نسخه PDF بدون رمز را انتخاب کنید.'):e.message==='pdf_engine'?(window.i18n.getLang()==='en'?'PDF engine failed. Open /pdf-diagnostics.html for details.':'پردازش PDF ناموفق بود. برای تشخیص خطا صفحه /pdf-diagnostics.html را باز کنید.'):e.message==='size'?tr('form.pdf_size_error','PDF exceeds the size limit.'):window.i18n.getLang()==='en'?'The article could not be saved. Reload and try again.':'ذخیره مقاله انجام نشد. صفحه را بازخوانی و دوباره تلاش کنید.';
            toast('danger',msg); submitting=false;btn.disabled=false;btn.innerHTML=originalButton;btn.removeAttribute('aria-busy');
        }
    }

});
