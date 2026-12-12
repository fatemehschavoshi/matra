// FR-28 — review grants manager
        document.addEventListener('DOMContentLoaded', async () => {
            if (!window.db) return;
            await window.db.init();
            var userId = window.db.getCurrentUserId();
            var t = window.i18n ? window.i18n.t.bind(window.i18n) : function (k, fb) { return fb || k; };

            const bi=(fa,en)=>window.i18n?.getLang()==='en'?en:fa;
            document.getElementById('grantSharePdfLabel').textContent=bi('اشتراک مستقل مقاله و PDF','Independent article/PDF share');
            document.getElementById('grantPdfPermission').options[0].textContent=bi('فقط مشاهده','View only');
            document.getElementById('grantPdfPermission').options[1].textContent=bi('مشاهده و نظر','View and comment');
            function renderGrants() {
                var grants = window.db.getReviewGrantsForUser(userId);
                var activeList = document.getElementById('activeGrantsList');
                var revokedList = document.getElementById('revokedGrantsList');
                activeList.innerHTML = '';
                revokedList.innerHTML = '';
                var active = grants.filter(function (g) { return !g.revokedAt; });
                var revoked = grants.filter(function (g) { return !!g.revokedAt; });

                function empty(list) {
                    list.innerHTML = '<p class="text-secondary text-center py-3">' + t('empty.grants','No grants.') + '</p>';
                }
                if (active.length === 0)   empty(activeList);
                if (revoked.length === 0)  empty(revokedList);

                function makeItem(g, canRevoke) {
                    var item = document.createElement('div');
                    item.className = 'border-bottom pb-3 mb-3';
                    var articleTitle = (g.article && g.article.title) || '—';
                    var badges = '';
                    if (g.canViewSummary) badges += '<span class="badge status-badge-primary me-1">' + t('grants.can_view_summary','View summary') + '</span>';
                    if (g.canViewStatus)  badges += '<span class="badge status-badge-neutral me-1">' + t('grants.can_view_status','View status') + '</span>';
                    const access=window.db.getGrantPdfAccess(g.id);
                    badges += '<span class="badge status-badge-'+(access?'success':'neutral')+' me-1">'+escapeHtml(access?bi('دسترسی PDF','PDF access'):bi('بدون دسترسی PDF','No PDF access'))+'</span>';
                    item.innerHTML =
                        '<div class="d-flex justify-content-between align-items-start">' +
                          '<div>' +
                            '<strong>' + escapeHtml(articleTitle) + '</strong>' +
                            '<div class="small text-secondary">' + t('grants.supervisor','Supervisor') + ': ' + window.sasAvatarMarkup(g.supervisorUserId) + escapeHtml(g.supervisorName) + '</div>' +
                            '<div class="small text-secondary">' + t('grants.granted_at','Granted') + ': ' + ((window.i18n && window.i18n.formatDate) ? window.i18n.formatDate(g.createdAt) : new Date(g.createdAt).toLocaleDateString()) + '</div>' +
                            '<div class="mt-1">' + badges + '</div>' +
                          '</div>' +
                          (canRevoke ? '<button class="btn btn-sm btn-outline-danger"><i class="bi bi-x-circle me-1"></i>' + t('btn.revoke','Revoke') + '</button>' : '') +
                        '</div>';
                    if (canRevoke) {
                        var btn = item.querySelector('button');
                        if (btn) {
                            btn.addEventListener('click', function () {
                                window.sasConfirm({
                                    title: t('btn.revoke','Revoke'),
                                    message: t('misc.confirm_revoke','Are you sure?'),
                                    danger: true,
                                    confirmText: t('btn.revoke','Revoke')
                                }, function (ok) {
                                    if (ok && window.db.revokeReviewGrant(g.id)) {
                                        renderGrants();
                                        if (window.sasToast) window.sasToast({ type: 'success', message: t('toast.grant_revoked','Revoked') });
                                    }
                                });
                            });
                        }
                    }
                    return item;
                }

                active.forEach(function (g)  { activeList.appendChild(makeItem(g, true)); });
                revoked.forEach(function (g) {
                    var item = makeItem(g, false);
                    var meta = item.querySelector('.small.text-secondary');
                    if (meta) meta.textContent += ' · ' + t('grants.revoked_at','Revoked') + ': ' + ((window.i18n && window.i18n.formatDate) ? window.i18n.formatDate(g.revokedAt) : new Date(g.revokedAt).toLocaleDateString());
                    revokedList.appendChild(item);
                });
            }

            function openNewGrantModal() {
                document.getElementById('grantSharePdf').checked=false;
                var studySel = document.getElementById('grantStudySelect');
                var supSel   = document.getElementById('grantSupervisorSelect');
                studySel.innerHTML = '';
                supSel.innerHTML = '';

                // User's own studies (valid)
                var studies = window.db.data.userStudies.filter(function (s) {
                    if (s.userId !== userId) return false;
                    var a = window.db.data.articles.find(function (x) { return x.id === s.articleId; });
                    return a && !a.isDeleted;
                });
                studies.forEach(function (s) {
                    var a = window.db.data.articles.find(function (x) { return x.id === s.articleId; });
                    var opt = document.createElement('option');
                    opt.value = s.id; opt.textContent = (a ? a.title : '—') + ' [' + t('study.status.' + s.status, s.status) + ']';
                    studySel.appendChild(opt);
                });

                var supervisors = window.db.getSupervisors();
                supervisors.forEach(function (u) {
                    var opt = document.createElement('option');
                    opt.value = u.id; opt.textContent = u.displayName + ' (' + u.email + ')';
                    supSel.appendChild(opt);
                });

                if (window.bootstrap) {
                    bootstrap.Modal.getOrCreateInstance(document.getElementById('newGrantModal')).show();
                }
            }

            var newBtn = document.getElementById('newGrantBtn');
            if (newBtn) newBtn.addEventListener('click', openNewGrantModal);

            var submitBtn = document.getElementById('submitGrantBtn');
            if (submitBtn) {
                submitBtn.addEventListener('click', function () {
                    var studyId = parseInt(document.getElementById('grantStudySelect').value, 10);
                    var supId   = document.getElementById('grantSupervisorSelect').value;
                    var vs      = document.getElementById('grantCanViewSummary').checked;
                    var vstat   = document.getElementById('grantCanViewStatus').checked;
                    if (!studyId || !supId) {
                        if (window.sasToast) window.sasToast({ type: 'warning', message: t('error.required_field','Required') });
                        return;
                    }
                    if (!vs && !vstat) {
                        if (window.sasToast) window.sasToast({ type: 'warning', message: t('error.required_field','Required') });
                        return;
                    }
                    const wantsPdf=document.getElementById('grantSharePdf').checked;
                    const article=window.db.data.articles.find(a=>a.id===window.db.data.userStudies.find(s=>s.id===studyId)?.articleId);
                    const existing=article&&window.db.data.articleShares.find(s=>s.articleId===article.id&&s.recipientUserId===supId&&!s.revokedAt);
                    if(wantsPdf&&(!article?.pdfFileId||article.isDeleted||(!existing&&article.ownerUserId!==userId))){window.sasToast?.({type:'warning',message:bi('فقط مالک مقاله دارای PDF می‌تواند آن را مستقل به اشتراک بگذارد.','Only the owner of an article with a PDF may create this share.')});return;}
                    var result = window.db.createReviewGrant(studyId, supId, vs, vstat);
                    if (result) {
                        const shareOk=!wantsPdf||!!existing||!!window.db.createShare(article.id,supId,document.getElementById('grantPdfPermission').value);
                        if (window.bootstrap) bootstrap.Modal.getInstance(document.getElementById('newGrantModal')).hide();
                        renderGrants();
                        if (window.sasToast) window.sasToast({ type: shareOk?'success':'warning', message: shareOk?t('toast.grant_created','Created'):bi('مجوز بررسی ثبت شد، اما اشتراک مقاله ناموفق بود.','Review grant saved, but article sharing failed.') });
                    } else if (window.sasToast) {
                        window.sasToast({ type: 'danger', message: t('error.generic','Error') });
                    }
                });
            }

            renderGrants();

            function escapeHtml(s) {
                return String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;').replace(/'/g,'&#39;');
            }
        });
