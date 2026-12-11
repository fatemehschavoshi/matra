/**
 * article-library.js — Article Library (P-14).
 * Requirement: FR-07, FR-13, FR-14 (PDF full-text search), FR-16 · BR-01..09.
 * Tabs (all/owned/received) + filters (category, study status incl. the
 * COMPUTED "بدون مطالعه" filter — not a real status) + sort (title /
 * createdAt / updatedAt × asc/desc) + card/table view + page size 10/20/50
 * + pagination + reset. Deleted articles never show in any tab; an owner's
 * archive does NOT remove the article from a valid recipient's library.
 */
document.addEventListener('DOMContentLoaded', async () => {
    if (!window.db) return;
    await window.db.init();
    var userId = window.db.getCurrentUserId();

    function tr(key, fallback) { return window.i18n ? window.i18n.t(key, fallback) : (fallback || key); }
    function fn(n) { return window.i18n && window.i18n.formatNumber ? window.i18n.formatNumber(n) : String(n); }
    function fd(d) { return window.i18n && window.i18n.formatDate ? window.i18n.formatDate(d) : new Date(d).toLocaleDateString(); }
    function esc(s) {
        return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;')
            .replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
    }
    function toast(type, msg) { if (window.sasToast) window.sasToast({ type: type, message: msg }); }

    var state = {
        tab: 'all', search: '', pdfSearch: false, category: 'all', status: 'all',
        sortBy: 'createdAt', sortDir: 'desc', view: 'card', page: 1, pageSize: 20
    };
    // restore view preference
    try {
        var saved = localStorage.getItem('sas_library_view');
        if (['table','card','folder'].includes(saved)) state.view = saved;
    } catch (e) { /* ignore */ }

    // ---------- data assembly ----------
    function baseArticles() {
        var owned = window.db.data.articles.filter(a => a.ownerUserId === userId && !a.isDeleted && !a.isArchived);
        var receivedIds = (window.db.data.articleShares || [])
            .filter(s => s.recipientUserId === userId && !s.revokedAt)
            .map(s => s.articleId);
        var received = window.db.data.articles.filter(a =>
            receivedIds.indexOf(a.id) >= 0 && !a.isDeleted && a.ownerUserId !== userId && window.db._canViewArticle(a));
        if (state.tab === 'owned') return owned;
        if (state.tab === 'received') return received;
        // "all": merge, unique
        var seen = {}, out = [];
        owned.concat(received).forEach(function (a) { if (!seen[a.id]) { seen[a.id] = 1; out.push(a); } });
        return out;
    }

    function enrich(article) {
        var catIds = window.db.data.articleCategories
            .filter(ac => ac.articleId === article.id)
            .map(ac => ac.categoryId);
        var cats = window.db.data.categories.filter(c => catIds.indexOf(c.id) >= 0);
        var study = window.db.data.userStudies.find(s => s.userId === userId && s.articleId === article.id && window.db.studyAccessState(s)!=='historical');
        var share = (window.db.data.articleShares || []).find(s =>
            s.articleId === article.id && s.recipientUserId === userId && !s.revokedAt);
        return {
            a: article,
            categories: cats,
            study: study || null,
            isOwner: article.ownerUserId === userId,
            permission: share ? share.permission : null,
            hasPdf: !!article.pdfFileId,
            hasLink: !!article.sourceUrl
        };
    }

    function applyFilters(items) {
        var normalize = s=>String(s).toLowerCase().replace(/ي/g,'ی').replace(/ك/g,'ک').replace(/[\u200c\s]+/g,' ').trim();
        var q = normalize(state.search);
        var pdfMatches = null;
        if (q && state.pdfSearch) {
            var res = window.db.searchPdfText(items.map(x => x.a.id), q);
            pdfMatches = res.matches;
        }
        return items.filter(function (x) {
            if (state.category !== 'all') {
                var ids = x.categories.map(c => String(c.id));
                if (ids.indexOf(String(state.category)) < 0) return false;
            }
            if (state.status !== 'all') {
                if (state.status === 'none') { if (x.study) return false; }
                else if (!x.study || x.study.status !== state.status) return false;
            }
            if (!q) return true;
            var meta = normalize((x.a.title || '') + ' ' + (x.a.authors || '') + ' ' + (x.a.doi || '') + ' ' + (x.a.abstract || ''));
            if (meta.indexOf(q) >= 0) return true;
            if (pdfMatches && pdfMatches.indexOf(x.a.id) >= 0) return true;
            return false;
        });
    }

    function sortItems(items) {
        var dir = state.sortDir === 'asc' ? 1 : -1;
        return items.slice().sort(function (x, y) {
            var av, bv;
            if (state.sortBy === 'title') { av = (x.a.title || '').toLowerCase(); bv = (y.a.title || '').toLowerCase(); return av < bv ? -dir : av > bv ? dir : 0; }
            if (state.sortBy === 'updatedAt') {
                av = x.a.updatedAt || x.a.createdAt || ''; bv = y.a.updatedAt || y.a.createdAt || '';
                return av < bv ? -dir : av > bv ? dir : 0;
            }
            av = x.a.createdAt || ''; bv = y.a.createdAt || '';
            return av < bv ? -dir : av > bv ? dir : 0;
        });
    }

    // ---------- rendering ----------
    function statusBadge(x) {
        if (!x.study) return '<span class="badge status-badge-neutral">' + esc(tr('library.not_studied', 'هنوز به مطالعه اضافه نشده')) + '</span>';
        return '<span class="badge status-badge-' + x.study.status + '">' + esc(tr('study.status.' + x.study.status, x.study.status)) + '</span>';
    }
    function ownershipBadge(x) {
        if (x.isOwner) return '<span class="badge status-badge-primary"><i class="bi bi-person me-1"></i>' + esc(tr('library.mine', 'مقاله شخصی')) + '</span>';
        return '<span class="badge status-badge-secondary"><i class="bi bi-inbox me-1"></i>' + esc(tr('share.permission.' + (x.permission || 'View'), x.permission || '')) + '</span>';
    }

    function actionButtons(x) {
        var id = x.a.id;
        var btns = '';
        btns += '<a class="btn btn-sm btn-outline-secondary" href="' + window.sasRoute('articleDetails', id) + '" title="' + esc(tr('library.view_details', 'مشاهده جزئیات')) + '"><i class="bi bi-eye"></i></a> ';
        if (x.hasPdf) btns += '<a class="btn btn-sm btn-outline-danger" href="/reader/' + id + '" title="' + esc(tr('btn.open_reader', 'مطالعه PDF')) + '"><i class="bi bi-file-earmark-pdf"></i></a> ';
        if (x.study) btns += '<a class="btn btn-sm btn-primary" href="' + window.sasRoute('studyDetails', x.study.id) + '" title="' + esc(tr('library.continue_study', 'ادامه مطالعه')) + '"><i class="bi bi-book-half"></i></a> ';
        else btns += '<button type="button" class="btn btn-sm btn-outline-primary addStudyBtn" data-id="' + id + '" title="' + esc(tr('library.add_to_study', 'افزودن به مطالعه')) + '"><i class="bi bi-plus"></i></button> ';
        if (x.isOwner) {
            btns += '<a class="btn btn-sm btn-outline-secondary" href="' + window.sasRoute('articleEdit', id) + '" title="' + esc(tr('common.edit', 'ویرایش')) + '"><i class="bi bi-pencil"></i></a> ';
            btns += '<a class="btn btn-sm btn-outline-primary" href="' + window.sasRoute('articleSharing', id) + '" title="' + esc(tr('sharing.manage', 'مدیریت اشتراک')) + '"><i class="bi bi-share"></i></a> ';
        }
        return btns;
    }

    function renderCard(x) {
        var col = document.createElement('div');
        col.className = 'col-md-6 col-xl-4';
        var cats = x.categories.map(function (c) { return '<span class="badge status-badge-neutral">' + esc(window.sasCategoryLabel(c)) + '</span>'; }).join(' ');
        col.innerHTML =
            '<div class="app-card h-100 d-flex flex-column hover-lift">' +
                '<div class="p-4 d-flex flex-column flex-grow-1">' +
                    '<div class="d-flex justify-content-between align-items-start mb-2 gap-2 flex-wrap">' + ownershipBadge(x) + statusBadge(x) + '</div>' +
                    '<h5 class="fw-bold mb-1 article-card-title">' + esc(x.a.title) + '</h5>' +
                    '<p class="text-secondary small mb-2">' + esc(x.a.authors || '—') + '</p>' +
                    '<p class="small text-secondary mb-2">' + (x.a.year ? fn(x.a.year) : '—') + ' · DOI: <span dir="ltr">' + esc(x.a.doi || '—') + '</span></p>' +
                    '<div class="d-flex flex-wrap gap-1 mb-3">' + cats + '</div>' +
                    '<div class="d-flex flex-wrap gap-2 align-items-center mt-auto">' +
                        '<i class="bi ' + (x.hasPdf ? 'bi-file-earmark-pdf-fill text-brand-danger' : 'bi-file-earmark-pdf text-secondary') + '" title="' + esc(tr('library.pdf_indicator', 'فایل PDF')) + '"></i>' +
                        '<i class="bi ' + (x.hasLink ? 'bi-link-45deg text-brand-primary' : 'bi-link-45deg text-secondary') + '" title="' + esc(tr('library.link_indicator', 'لینک منبع')) + '"></i>' +
                        '<div class="ms-auto d-flex gap-1 flex-wrap">' + actionButtons(x) + '</div>' +
                    '</div>' +
                '</div>' +
            '</div>';
        return col;
    }

    function renderTableRow(x) {
        var tr = document.createElement('tr');
        tr.innerHTML =
            '<td class="fw-bold">' + esc(x.a.title) + '</td>' +
            '<td class="small text-secondary">' + esc(x.a.authors || '—') + '</td>' +
            '<td>' + (x.a.year ? fn(x.a.year) : '—') + '</td>' +
            '<td>' + ownershipBadge(x) + '</td>' +
            '<td>' + statusBadge(x) + '</td>' +
            '<td><div class="d-flex gap-1 flex-wrap">' + actionButtons(x) + '</div></td>';
        return tr;
    }

    const filterKey='matra_library_filters_'+userId;
    try { const old=JSON.parse(sessionStorage.getItem(filterKey)||'null');if(old){['search','category','status','sortBy','sortDir'].forEach(k=>{if(typeof old[k]==='string')state[k]=old[k];});state.pdfSearch=old.pdfSearch===true;if([10,20,50].includes(old.pageSize))state.pageSize=old.pageSize;} }catch(e){}
    function render() {
        try{sessionStorage.setItem(filterKey,JSON.stringify(state));}catch(e){}
        var items = sortItems(applyFilters(baseArticles().map(enrich)));
        var totalPages = Math.max(1, Math.ceil(items.length / state.pageSize));
        if (state.page > totalPages) state.page = totalPages;
        var pageItems = items.slice((state.page - 1) * state.pageSize, state.page * state.pageSize);

        document.getElementById('resultCount').textContent = fn(items.length) + ' ' + tr('library.count_unit', 'مقاله');

        // FR-14 note: honestly report unsearchable (scanned) files
        var note = document.getElementById('pdfSearchNote');
        if (state.pdfSearch && state.search) {
            var res = window.db.searchPdfText(baseArticles().map(a => a.id), state.search);
            note.style.display = '';
            note.textContent = res.unsearchable.length
                ? tr('library.pdf_unsearchable', 'برخی فایل‌ها (اسکن‌شده) متن قابل جستجو ندارند') + ': ' + fn(res.unsearchable.length)
                : tr('library.pdf_searched', 'جستجو در متن PDF انجام شد');
        } else { note.style.display = 'none'; }

        var grid = document.getElementById('articlesGrid');
        var tableWrap = document.getElementById('articlesTableWrap');
        var tbody = document.getElementById('articlesTableBody');
        var empty = document.getElementById('articlesEmpty');
        grid.innerHTML = ''; tbody.innerHTML = '';
        document.getElementById('libraryFolderBack')?.remove();
        if(state.view==='folder'&&state.category!=='all'){
            const back=document.createElement('button');back.id='libraryFolderBack';back.type='button';back.className='btn btn-outline-secondary mb-3';
            const name=window.sasCategoryLabel(window.db.data.categories.find(c=>String(c.id)===state.category));
            back.textContent=(window.i18n.getLang()==='en'?'All categories':'همه دسته‌بندی‌ها')+' / '+name;
            back.onclick=()=>{state.category='all';state.page=1;document.getElementById('categoryFilter').value='all';render();};grid.before(back);
        }

        if (items.length === 0) {
            empty.style.display = '';
            grid.style.display = 'none'; tableWrap.style.display = 'none';
            document.getElementById('libraryPagination').style.display = 'none';
            return;
        }
        empty.style.display = 'none';

        if (state.view === 'folder') {
            grid.style.display = ''; tableWrap.style.display = 'none';
            if (state.category !== 'all') {
                pageItems.forEach(x=>grid.appendChild(renderCard(x)));
            } else {
                const counts = new Map();
                items.forEach(x=>x.categories.forEach(c=>counts.set(c.id,(counts.get(c.id)||0)+1)));
                const colors=['#635aff','#159f9c','#d96389','#b68b20','#299b69','#429fc8'];
                window.db.data.categories.filter(c=>counts.has(c.id)).forEach((c,i)=>{
                    const col=document.createElement('div');col.className='col-sm-6 col-xl-4';
                    const b=document.createElement('button');b.type='button';b.className='sas-library-folder';b.style.setProperty('--folder-color',colors[i%colors.length]);
                    b.innerHTML='<i class="bi bi-folder-fill" aria-hidden="true"></i><span><strong>'+esc(window.sasCategoryLabel(c))+'</strong><br><small>'+fn(counts.get(c.id))+' '+esc(tr('library.count_unit','مقاله'))+'</small></span>';
                    b.addEventListener('click',()=>{state.category=String(c.id);document.getElementById('categoryFilter').value=state.category;state.page=1;render();});col.appendChild(b);grid.appendChild(col);
                });
                document.getElementById('libraryPagination').style.display='none';return;
            }
        } else if (state.view === 'card') {
            grid.style.display = ''; tableWrap.style.display = 'none';
            pageItems.forEach(function (x) { grid.appendChild(renderCard(x)); });
        } else {
            grid.style.display = 'none'; tableWrap.style.display = '';
            pageItems.forEach(function (x) { tbody.appendChild(renderTableRow(x)); });
        }

        // pagination
        var nav = document.getElementById('libraryPagination');
        var list = document.getElementById('libraryPaginationList');
        if (totalPages > 1) {
            nav.style.display = ''; list.innerHTML = '';
            var prev = document.createElement('li');
            prev.className = 'page-item' + (state.page <= 1 ? ' disabled' : '');
            prev.innerHTML = '<a class="page-link" href="#" aria-label="Previous">&laquo;</a>';
            prev.addEventListener('click', function (e) { e.preventDefault(); if (state.page > 1) { state.page--; render(); } });
            list.appendChild(prev);
            // window of page numbers (max 7)
            var start = Math.max(1, state.page - 3), end = Math.min(totalPages, start + 6);
            start = Math.max(1, end - 6);
            for (var i = start; i <= end; i++) {
                (function (num) {
                    var li = document.createElement('li');
                    li.className = 'page-item' + (num === state.page ? ' active' : '');
                    li.innerHTML = '<a class="page-link" href="#">' + fn(num) + '</a>';
                    li.addEventListener('click', function (e) { e.preventDefault(); state.page = num; render(); });
                    list.appendChild(li);
                })(i);
            }
            var next = document.createElement('li');
            next.className = 'page-item' + (state.page >= totalPages ? ' disabled' : '');
            next.innerHTML = '<a class="page-link" href="#" aria-label="Next">&raquo;</a>';
            next.addEventListener('click', function (e) { e.preventDefault(); if (state.page < totalPages) { state.page++; render(); } });
            list.appendChild(next);
        } else {
            nav.style.display = 'none';
        }

        // wire "add to study" buttons
        document.querySelectorAll('.addStudyBtn').forEach(function (b) {
            b.addEventListener('click', function () {
                var id = b.getAttribute('data-id');
                window.location.href = '/researcher/studies?start=' + id;
            });
        });
    }

    // ---------- controls ----------
    function fillCategories() {
        var sel = document.getElementById('categoryFilter');
        var cur = state.category;
        sel.innerHTML = '<option value="all">' + tr('filter.all_categories', 'همه دسته‌ها') + '</option>';
        window.db.data.categories.forEach(function (c) {
            var opt = document.createElement('option');
            opt.value = c.id; opt.textContent = window.sasCategoryLabel(c);
            sel.appendChild(opt);
        });
        sel.value = cur;
        if (sel.selectedIndex < 0) { sel.value = 'all'; state.category = 'all'; }
    }

    var debounce = null;
    document.getElementById('searchInput').addEventListener('input', function (e) {
        clearTimeout(debounce);
        var v = e.target.value;
        debounce = setTimeout(function () { state.search = v.trim(); state.page = 1; render(); }, 200);
    });
    document.getElementById('searchPdfText').addEventListener('change', function (e) { state.pdfSearch = e.target.checked; state.page = 1; render(); });
    document.getElementById('categoryFilter').addEventListener('change', function (e) { state.category = e.target.value; state.page = 1; render(); });
    document.getElementById('statusFilter').addEventListener('change', function (e) { state.status = e.target.value; state.page = 1; render(); });
    document.getElementById('sortBy').addEventListener('change', function (e) { state.sortBy = e.target.value; render(); });
    document.getElementById('sortDir').addEventListener('change', function (e) { state.sortDir = e.target.value; render(); });
    document.getElementById('pageSize').addEventListener('change', function (e) { state.pageSize = parseInt(e.target.value, 10); state.page = 1; render(); });
    document.getElementById('resetFilters').addEventListener('click', function () {
        state.search = ''; state.pdfSearch = false; state.category = 'all'; state.status = 'all';
        state.sortBy = 'createdAt'; state.sortDir = 'desc'; state.page = 1;
        document.getElementById('searchInput').value = '';
        document.getElementById('searchPdfText').checked = false;
        document.getElementById('categoryFilter').value = 'all';
        document.getElementById('statusFilter').value = 'all';
        document.getElementById('sortBy').value = 'createdAt';
        document.getElementById('sortDir').value = 'desc';
        render();
        toast('info', tr('library.filters_reset', 'فیلترها بازنشانی شد.'));
    });

    // View preference (card / folder / table).
    function paintViewIcon(){document.querySelectorAll('[data-library-view]').forEach(b=>{const on=b.dataset.libraryView===state.view;b.classList.toggle('active',on);b.setAttribute('aria-pressed',String(on));});}
    document.querySelectorAll('[data-library-view]').forEach(b=>b.addEventListener('click',()=>{state.view=b.dataset.libraryView;state.page=1;try{localStorage.setItem('sas_library_view',state.view);}catch(e){}paintViewIcon();render();}));
    paintViewIcon();
    // tabs (sync ?tab=)
    var params = new URLSearchParams(window.location.search);
    var t = params.get('tab');
    if (t === 'owned' || t === 'received' || t === 'all') state.tab = t;
    document.querySelectorAll('#libraryTabs [data-tab]').forEach(function (btn) {
        if (btn.getAttribute('data-tab') === state.tab) btn.classList.add('active');
        else btn.classList.remove('active');
        btn.addEventListener('click', function () {
            document.querySelectorAll('#libraryTabs [data-tab]').forEach(b => b.classList.remove('active'));
            btn.classList.add('active');
            state.tab = btn.getAttribute('data-tab'); state.page = 1;
            var p = new URLSearchParams(window.location.search); p.set('tab', state.tab);
            history.replaceState(null, '', window.location.pathname + (p.toString() ? '?' + p : ''));
            render();
        });
    });

    fillCategories();
    [['searchInput','search'],['statusFilter','status'],['sortBy','sortBy'],['sortDir','sortDir'],['pageSize','pageSize']].forEach(([id,key])=>{const el=document.getElementById(id);el.value=state[key];});
    document.getElementById('searchPdfText').checked=state.pdfSearch;
    document.getElementById('categoryFilter').value=state.category;
    if(!document.getElementById('categoryFilter').value){state.category='all';document.getElementById('categoryFilter').value='all';}
    render();
    if (window.i18n) window.i18n.onLangChange(function () { fillCategories(); render(); });
});
