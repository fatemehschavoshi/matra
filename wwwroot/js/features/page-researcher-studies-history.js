// FR-19 — read-only study history with search + pagination + indicators
        document.addEventListener('DOMContentLoaded', async () => {
            if (!window.db) return;
            await window.db.init();
            var userId = window.db.getCurrentUserId();
            var t = window.i18n ? window.i18n.t.bind(window.i18n) : function (k, fb) { return fb || k; };
            var fn = window.i18n && window.i18n.formatNumber ? window.i18n.formatNumber.bind(window.i18n) : function (n) { return String(n); };
            var state = { search: '', page: 1, pageSize: 10 };

            function esc(s) {
                return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
            }

            function render() {
                var history = window.db.getStudyHistory(userId);
                if (state.search) {
                    var q = state.search.toLowerCase();
                    history = history.filter(function (item) {
                        var a = item.article;
                        return a && (a.title || '').toLowerCase().indexOf(q) >= 0;
                    });
                }
                var totalPages = Math.max(1, Math.ceil(history.length / state.pageSize));
                if (state.page > totalPages) state.page = totalPages;
                var items = history.slice((state.page - 1) * state.pageSize, state.page * state.pageSize);

                var body = document.getElementById('historyBody');
                body.innerHTML = '';
                if (history.length === 0) {
                    body.innerHTML = '<tr><td colspan="5" class="text-center py-5 text-secondary">' + esc(t('history.empty', 'مطالعه تاریخی وجود ندارد.')) + '</td></tr>';
                    document.getElementById('historyPagination').style.display = 'none';
                    return;
                }

                items.forEach(function (item) {
                    var study = item.study, article = item.article;
                    var reasons = (item.reasons || []).map(function (r) {
                        if (r === 'article_deleted') return t('history.reason_deleted', 'حذف مقاله');
                        if (r === 'share_revoked') return t('history.reason_revoked', 'لغو اشتراک');
                        return r;
                    }).join('، ');

                    var hasSummary = window.db.data.summaries.some(s => s.userStudyId === study.id);
                    var noteCount = window.db.getNotes(study.id).length;
                    var feedbackCount = window.db.getFeedbacksForStudy(study.id).length;
                    var indicators =
                        (hasSummary ? '<i class="bi bi-pencil-square text-brand-primary me-1"></i>' : '') +
                        (noteCount > 0 ? '<i class="bi bi-sticky text-brand-warning me-1"></i>' : '') +
                        (feedbackCount > 0 ? '<i class="bi bi-chat-left-text text-brand-success"></i>' : '') || '—';

                    var tr = document.createElement('tr');
                    tr.innerHTML =
                        '<td class="fw-bold">' + esc(article ? article.title : '—') + '</td>' +
                        '<td><span class="badge status-badge-' + study.status + '">' + esc(t('study.status.' + study.status, study.status)) + '</span></td>' +
                        '<td><span class="badge status-badge-warning">' + esc(reasons) + '</span></td>' +
                        '<td>' + indicators + '</td>' +
                        '<td><a class="btn btn-sm btn-outline-secondary" href="' + window.sasRoute('studyDetails', study.id) + '">' +
                            '<i class="bi bi-eye me-1"></i>' + esc(t('history.view_readonly', 'مشاهده (فقط‌خواندنی)')) + '</a></td>';
                    body.appendChild(tr);
                });

                // pagination
                var nav = document.getElementById('historyPagination');
                var list = document.getElementById('historyPaginationList');
                if (totalPages > 1) {
                    nav.style.display = ''; list.innerHTML = '';
                    var prev = document.createElement('li');
                    prev.className = 'page-item' + (state.page <= 1 ? ' disabled' : '');
                    prev.innerHTML = '<a class="page-link" href="#">&laquo;</a>';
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
                    next.innerHTML = '<a class="page-link" href="#">&raquo;</a>';
                    next.addEventListener('click', function (e) { e.preventDefault(); if (state.page < totalPages) { state.page++; render(); } });
                    list.appendChild(next);
                } else {
                    nav.style.display = 'none';
                }
            }

            var debounce = null;
            document.getElementById('historySearch').addEventListener('input', function (e) {
                clearTimeout(debounce);
                var v = e.target.value;
                debounce = setTimeout(function () { state.search = v.trim().toLowerCase(); state.page = 1; render(); }, 150);
            });

            render();
            if (window.i18n) window.i18n.onLangChange(render);
        });
