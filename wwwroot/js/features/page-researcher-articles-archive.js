// FR-15 / BR-07 — archived articles (P-18)
        document.addEventListener('DOMContentLoaded', async () => {
            if (!window.db) return;
            await window.db.init();
            var userId = window.db.getCurrentUserId();
            var t = window.i18n ? window.i18n.t.bind(window.i18n) : function (k, fb) { return fb || k; };
            var fn = window.i18n && window.i18n.formatNumber ? window.i18n.formatNumber.bind(window.i18n) : function (n) { return String(n); };
            var fd = window.i18n && window.i18n.formatDate ? window.i18n.formatDate.bind(window.i18n) : function (d) { return new Date(d).toLocaleDateString(); };
            var PAGE_SIZE = 6;

            var state = { search: '', category: 'all', page: 1 };

            // Category filter options from the user's archived articles only
            function fillCategories(items) {
                var sel = document.getElementById('archiveCategory');
                var current = state.category;
                var seen = {};
                sel.innerHTML = '<option value="all">' + t('archive.all_categories', 'همه دسته‌بندی‌ها') + '</option>';
                items.forEach(function (a) {
                    (a.categories || []).forEach(function (c) {
                        if (seen[c.id]) return;
                        seen[c.id] = true;
                        var opt = document.createElement('option');
                        opt.value = c.id;
                        opt.textContent = window.sasCategoryLabel(c);
                        sel.appendChild(opt);
                    });
                });
                sel.value = current;
                if (sel.selectedIndex < 0) { sel.value = 'all'; state.category = 'all'; }
            }

            function match(a) {
                if (state.category !== 'all') {
                    var ids = (a.categories || []).map(function (c) { return String(c.id); });
                    if (ids.indexOf(String(state.category)) < 0) return false;
                }
                if (!state.search) return true;
                var q = state.search.toLowerCase();
                return (a.title || '').toLowerCase().indexOf(q) >= 0 ||
                       (a.authors || '').toLowerCase().indexOf(q) >= 0 ||
                       (a.doi || '').toLowerCase().indexOf(q) >= 0;
            }

            function render() {
                var all = window.db.getArchivedArticles(userId);
                fillCategories(all);
                var items = all.filter(match);
                var totalPages = Math.max(1, Math.ceil(items.length / PAGE_SIZE));
                if (state.page > totalPages) state.page = totalPages;
                var pageItems = items.slice((state.page - 1) * PAGE_SIZE, state.page * PAGE_SIZE);

                document.getElementById('archiveCount').textContent =
                    fn(items.length) + ' ' + t('archive.count_unit', 'مقاله');

                var grid = document.getElementById('archiveGrid');
                grid.innerHTML = '';
                var empty = document.getElementById('archiveEmpty');

                if (items.length === 0) {
                    empty.style.display = '';
                    document.getElementById('archivePagination').style.display = 'none';
                    return;
                }
                empty.style.display = 'none';

                pageItems.forEach(function (a) {
                    var cats = (a.categories || []).map(function (c) {
                        return '<span class="badge status-badge-neutral">' + esc(window.sasCategoryLabel(c)) + '</span>';
                    }).join(' ');
                    var col = document.createElement('div');
                    col.className = 'col-md-6 col-xl-4';
                    col.innerHTML =
                        '<div class="app-card h-100 d-flex flex-column hover-lift">' +
                            '<div class="p-4 d-flex flex-column flex-grow-1">' +
                                '<div class="d-flex justify-content-between align-items-start mb-2">' +
                                    '<span class="badge status-badge-warning"><i class="bi bi-archive me-1"></i>' + t('archive.archived_badge', 'آرشیوشده') + '</span>' +
                                    '<small class="text-secondary">' + (a.archivedAt ? fd(a.archivedAt) : '') + '</small>' +
                                '</div>' +
                                '<h5 class="fw-bold mb-1 article-card-title">' + esc(a.title) + '</h5>' +
                                '<p class="text-secondary small mb-2">' + esc(a.authors || '—') + '</p>' +
                                '<p class="small text-secondary mb-2"><span data-label="year">' + t('form.year', 'سال انتشار') + ':</span> ' + (a.year ? fn(a.year) : '—') +
                                    ' · DOI: <span dir="ltr">' + esc(a.doi || '—') + '</span></p>' +
                                '<div class="d-flex flex-wrap gap-1 mb-3">' + cats + '</div>' +
                                '<div class="d-flex gap-2 mt-auto">' +
                                    '<a href="' + window.sasRoute('articleDetails', a.id) + '" class="btn btn-sm btn-outline-secondary">' +
                                        '<i class="bi bi-eye me-1"></i>' + t('common.view', 'مشاهده') + '</a>' +
                                    '<button type="button" class="btn btn-sm btn-outline-primary restoreBtn" data-id="' + a.id + '">' +
                                        '<i class="bi bi-archive-fill me-1"></i>' + t('btn.restore', 'خروج از آرشیو') + '</button>' +
                                '</div>' +
                            '</div>' +
                        '</div>';
                    grid.appendChild(col);
                });

                grid.querySelectorAll('.restoreBtn').forEach(function (b) {
                    b.addEventListener('click', function () {
                        var id = parseInt(b.getAttribute('data-id'), 10);
                        window.sasConfirm({
                            title: t('btn.restore', 'خروج از آرشیو'),
                            message: t('archive.confirm_restore', 'این مقاله به کتابخانه فعال شما بازمی‌گردد. اشتراک‌های معتبر گیرندگان تغییری نمی‌کنند.'),
                            confirmText: t('btn.restore', 'خروج از آرشیو')
                        }, function (ok) {
                            if (ok && window.db.unarchiveArticle(id)) {
                                if (window.sasToast) window.sasToast({ type: 'success', message: t('toast.article_restored', 'مقاله از آرشیو خارج شد.') });
                                render();
                            }
                        });
                    });
                });

                // Pagination (only when more than one page)
                var nav = document.getElementById('archivePagination');
                var list = document.getElementById('archivePaginationList');
                if (totalPages > 1) {
                    nav.style.display = '';
                    list.innerHTML = '';
                    var prev = document.createElement('li');
                    prev.className = 'page-item' + (state.page <= 1 ? ' disabled' : '');
                    prev.innerHTML = '<a class="page-link" href="#" aria-label="Previous">&laquo;</a>';
                    prev.addEventListener('click', function (e) { e.preventDefault(); if (state.page > 1) { state.page--; render(); } });
                    list.appendChild(prev);
                    for (var i = 1; i <= totalPages; i++) {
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
            }

            var searchInput = document.getElementById('archiveSearch');
            var debounce = null;
            if (searchInput) {
                searchInput.addEventListener('input', function () {
                    clearTimeout(debounce);
                    var val = searchInput.value;
                    debounce = setTimeout(function () { state.search = val.trim(); state.page = 1; render(); }, 150);
                });
            }
            document.getElementById('archiveCategory').addEventListener('change', function (e) {
                state.category = e.target.value; state.page = 1; render();
            });

            render();
            if (window.i18n) window.i18n.onLangChange(render);

            function esc(s) {
                return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;')
                    .replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
            }
        });
