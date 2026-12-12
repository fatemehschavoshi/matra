// FR-29 — supervisor reviews list (P-26); details & feedback live in P-27
        document.addEventListener('DOMContentLoaded', async () => {
            if (!window.db) return;
            await window.db.init();
            var userId = window.db.getCurrentUserId();
            var t = window.i18n ? window.i18n.t.bind(window.i18n) : function (k, fb) { return fb || k; };
            var fn = window.i18n && window.i18n.formatNumber ? window.i18n.formatNumber.bind(window.i18n) : function (n) { return String(n); };
            var state = { search: '', filter: 'all' };

            function esc(s) {
                return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;')
                    .replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
            }

            // Gate: only supervisors see this page
            var user = window.db.getCurrentUser();
            if (!user || !user.roles || user.roles.indexOf('Supervisor') < 0) {
                document.getElementById('grantsBody').innerHTML =
                    '<tr><td colspan="5" class="text-center py-5 text-danger">' + esc(t('error.forbidden', 'دسترسی غیرمجاز.')) + '</td></tr>';
                return;
            }

            function renderGrants() {
                var grants = window.db.getReviewGrantsForSupervisor(userId);
                const set=(id,v)=>{const el=document.getElementById(id);if(el)el.textContent=v;};
                const grantIds=new Set(grants.filter(g=>g.canViewSummary).map(g=>g.id));
                const feedback=window.db.data.summaryFeedbacks.filter(f=>grantIds.has(f.studyReviewGrantId)&&!f.isRetracted).sort((a,b)=>Date.parse(b.createdAt)-Date.parse(a.createdAt));
                const scores=feedback.filter(f=>Number.isInteger(f.score)&&f.score>=1&&f.score<=5);
                set('supStudents',fn(new Set(grants.map(g=>g.studentId).filter(Boolean)).size));set('supReviews',fn(grants.length));set('supFeedback',fn(feedback.length));set('supAverage',scores.length?fn(Math.round(scores.reduce((n,f)=>n+f.score,0)/scores.length*10)/10):'—');
                set('supActiveGrantsHero', fn(grants.length));
                set('supSummaryEligibleHero', fn(grants.filter(g => g.canViewSummary).length));
                set('supStatusEligibleHero', fn(grants.filter(g => g.canViewStatus).length));
                set('supFeedbackBadge', fn(feedback.length));
                var lastFeedback = feedback.length ? ((window.i18n && window.i18n.formatDate) ? window.i18n.formatDate(feedback[0].createdAt) : new Date(feedback[0].createdAt).toLocaleDateString()) : '—';
                set('supLastFeedbackDate', lastFeedback);
                renderPermissionMix(grants);
                renderRecentSupervisorFeedback(feedback, new Map(grants.map(function(g){ return [g.id, g]; }))); 
                renderReadyStudies(grants);

                if (state.search) {
                    var q = state.search.toLowerCase();
                    grants = grants.filter(function (g) {
                        return ((g.studentName || '') + ' ' + ((g.article && g.article.title) || '')).toLowerCase().indexOf(q) >= 0;
                    });
                }
                if (state.filter === 'summary') grants = grants.filter(function (g) { return g.canViewSummary; });
                if (state.filter === 'status') grants = grants.filter(function (g) { return g.canViewStatus; });

                document.getElementById('reviewsCount').textContent =
                    fn(grants.length) + ' ' + t('reviews.count_unit', 'مجوز');

                var body = document.getElementById('grantsBody');
                body.innerHTML = '';
                if (grants.length === 0) {
                    body.innerHTML = '<tr><td colspan="5" class="text-center py-5 text-secondary">' + esc(t('reviews.no_grants', 'مجوز بررسی فعالی وجود ندارد.')) + '</td></tr>';
                    return;
                }
                grants.forEach(function (g) {
                    var study = g.study;
                    var statusBadge = study && g.canViewStatus ? ('<span class="badge status-badge-' + study.status + '">' + esc(t('study.status.' + study.status, study.status)) + '</span>') : '—';

                    // Permission type badges (P-26 spec: مشاهده خلاصه / وضعیت / هر دو)
                    var permBadges = '';
                    if (g.canViewSummary) permBadges += '<span class="badge status-badge-success me-1">' + esc(t('review.perm_summary', 'مشاهده خلاصه')) + '</span>';
                    if (g.canViewStatus) permBadges += '<span class="badge status-badge-info">' + esc(t('review.perm_status', 'مشاهده وضعیت')) + '</span>';

                    var tr = document.createElement('tr');
                    tr.innerHTML =
                        '<td>' + window.sasAvatarMarkup(g.studentId) + esc(g.studentName || '—') + '</td>' +
                        '<td>' + esc((g.article && g.article.title) || '—') + '</td>' +
                        '<td>' + statusBadge + '</td>' +
                        '<td>' + permBadges + '</td>' +
                        '<td><a class="btn btn-sm btn-primary" href="/supervisor/reviews/' + g.id + '">' +
                            '<i class="bi bi-eye me-1"></i>' + esc(t('reviews.view_details', 'جزئیات بررسی')) + '</a></td>';
                    body.appendChild(tr);
                });
            }


            function renderPermissionMix(grants) {
                var host = document.getElementById('permissionMixList');
                if (!host) return;
                var summaryOnly = grants.filter(g => g.canViewSummary && !g.canViewStatus).length;
                var statusOnly = grants.filter(g => g.canViewStatus && !g.canViewSummary).length;
                var both = grants.filter(g => g.canViewStatus && g.canViewSummary).length;
                host.innerHTML = [
                    { label: t('sup.summary_only', 'فقط خلاصه'), count: summaryOnly, cls: 'warning' },
                    { label: t('sup.status_only', 'فقط وضعیت'), count: statusOnly, cls: 'info' },
                    { label: t('sup.both', 'هر دو مجوز'), count: both, cls: 'primary' }
                ].map(function (item) {
                    return '<div class="permission-mix-row">' +
                        '<div><strong>' + esc(item.label) + '</strong>' + (item.note ? '<small class="d-block text-secondary">' + esc(item.note) + '</small>' : '') + '</div>' +
                        '<span class="badge status-badge-' + item.cls + '">' + fn(item.count) + '</span>' +
                    '</div>';
                }).join('');
            }

            function renderRecentSupervisorFeedback(feedback, grants) {
                var host = document.getElementById('supervisorFeedbackList');
                if (!host) return;
                host.innerHTML = '';
                if (!feedback.length) {
                    host.innerHTML = '<li class="timeline-item"><p class="timeline-title mb-1">' + esc(t('reviews.no_feedback', 'هنوز بازخوردی ثبت نشده است.')) + '</p></li>';
                    return;
                }
                feedback.slice(0, 6).forEach(function (f) {
                    var grant = grants.get(f.studyReviewGrantId);
                    if (!grant) return;
                    var articleTitle = (grant.article && grant.article.title) || '—';
                    var score = Number.isInteger(f.score) ? ' · ' + fn(f.score) + '/5' : '';
                    var li = document.createElement('li');
                    li.className = 'timeline-item';
                    li.innerHTML = '<p class="timeline-title mb-1"><a href="/supervisor/reviews/' + Number(grant.id) + '">' + esc(articleTitle) + '</a></p>' +
                        '<p class="timeline-meta mb-0">' + esc(grant.studentName || '—') + ' · ' + esc((window.i18n && window.i18n.formatDate) ? window.i18n.formatDate(f.createdAt) : new Date(f.createdAt).toLocaleDateString()) + score + '</p>';
                    host.appendChild(li);
                });
            }

            function renderReadyStudies(grants) {
                var host = document.getElementById('supervisorReadyList');
                if (!host) return;
                var rows = grants.filter(g => g.canViewSummary).map(g => window.db.getGrantById(g.id)).filter(g => g && !g.articleDeleted && g.revisions.length && !g.feedbacks.some(f => !f.isRetracted && f.summaryRevisionId === g.revisions[0].id)).slice(0, 6);
                if (!rows.length) {
                    host.innerHTML = '<p class="text-secondary mb-0">' + esc(t('sup.no_pending', 'خلاصه‌ای در انتظار بررسی نیست.')) + '</p>';
                    return;
                }
                host.innerHTML = rows.map(function (g) {
                    var status = g.study && g.canViewStatus ? '<span class="badge status-badge-' + g.study.status + '">' + esc(t('study.status.' + g.study.status, g.study.status)) + '</span>' : '';
                    var summary = g.canViewSummary ? '<span class="badge status-badge-success">' + esc(t('review.perm_summary', 'مشاهده خلاصه')) + '</span>' : '';
                    return '<a class="supervisor-ready-item" href="/supervisor/reviews/' + g.id + '">' +
                        '<div><strong>' + esc((g.article && g.article.title) || '—') + '</strong>' +
                        '<small class="d-block text-secondary mt-1">' + esc(g.studentName || '—') + '</small></div>' +
                        '<div class="supervisor-ready-badges">' + summary + status + '</div>' +
                    '</a>';
                }).join('');
            }
            var searchInput = document.getElementById('reviewsSearch');
            var debounce = null;
            if (searchInput) {
                searchInput.addEventListener('input', function () {
                    clearTimeout(debounce);
                    var val = searchInput.value;
                    debounce = setTimeout(function () { state.search = val.trim(); renderGrants(); }, 150);
                });
            }
            document.getElementById('reviewsFilter').addEventListener('change', function (e) {
                state.filter = e.target.value;
                renderGrants();
            });

            renderGrants();
            if (window.i18n) window.i18n.onLangChange(renderGrants);
        });
