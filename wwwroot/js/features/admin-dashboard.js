/**
 * Requirement: FR-39 — admin dashboard stats.
 * Charts follow the active theme via window.sasCharts and re-render on
 * theme/language change; numbers use bilingual formatting.
 */
function initAdminDashboard() {
    const stats = window.db.getAdminStats();

    const data=window.db.data;
    const set=(id,value)=>{const e=document.getElementById(id);if(e)e.textContent=value;};
    set('adminActiveRate',data.users.length?adminNum(Math.round(stats.activeUsers/data.users.length*100))+'%':'—');
    set('adminStudentCount',adminNum(data.users.filter(u=>u.roles.includes('Student')).length));
    set('adminSupervisorCount',adminNum(data.users.filter(u=>u.roles.includes('Supervisor')).length));
    const validShares=data.articleShares.filter(s=>!s.revokedAt&&data.articles.some(a=>a.id===s.articleId&&!a.isDeleted&&data.users.some(u=>u.id===a.ownerUserId&&u.isActive))&&data.users.some(u=>u.id===s.recipientUserId&&u.isActive));
    set('adminShareCount',adminNum(validShares.length));
    const cc=document.getElementById('adminCategoryChart');
    if(cc&&window.Chart){
        Chart.getChart(cc)?.destroy();
        const ids=new Set(data.articles.filter(a=>!a.isDeleted).map(a=>a.id));
        const C=window.sasCharts.theme();
        const colors=[C.primary,C.secondary,C.accent,C.warning,C.success,C.info,C.danger];
        new Chart(cc,{type:'bar',data:{labels:data.categories.map(c=>window.sasCategoryLabel(c)),datasets:[{label:adminTr('dashboard.category_count','Articles by category'),data:data.categories.map(c=>data.articleCategories.filter(a=>a.categoryId===c.id&&ids.has(a.articleId)).length),backgroundColor:data.categories.map((_,i)=>colors[i%colors.length]),borderRadius:7,maxBarThickness:36}]},options:{responsive:true,maintainAspectRatio:false,plugins:{legend:{display:false},tooltip:window.sasChartExtras.tooltip()},scales:{y:{beginAtZero:true,ticks:{precision:0,color:C.tick},grid:{color:C.grid}},x:{ticks:{maxRotation:40,color:C.tick},grid:{display:false}}}}});
    }
    // Count-up animation for KPI numbers
    animateCount(document.getElementById('totalUsers'), stats.activeUsers);
    animateCount(document.getElementById('totalArticles'), stats.totalArticles);
    animateCount(document.getElementById('totalStudies'), stats.totalStudies);
    if(stats.totalStudies)animateCount(document.getElementById('completionRate'), parseFloat(stats.completionRate), '%');else set('completionRate','—');

    const progress = document.getElementById('adminCompletionProgress');
    if(progress){const rate=stats.totalStudies?Number(stats.completionRate):0;progress.style.width=rate+'%';progress.parentElement.setAttribute('aria-valuenow',String(rate));}
    const ctx = document.getElementById('studyStatusChart');
    if (!ctx) return;
    const existing = Chart.getChart ? Chart.getChart(ctx) : null;
    if (existing) existing.destroy();

    const T = window.sasCharts ? window.sasCharts.theme() : null;
    const font = window.sasCharts ? window.sasCharts.font() : 'Vazirmatn';

    var X = window.sasChartExtras;
    var donut = new Chart(ctx, {
        type: 'doughnut',
        data: {
            labels: [adminTr('study.status.Queued', 'در صف مطالعه'), adminTr('study.status.Reading', 'در حال مطالعه'), adminTr('study.status.Completed', 'تکمیل‌شده')],
            datasets: [{
                data: [stats.queuedStudies, stats.readingStudies, stats.completedStudies],
                backgroundColor: [T ? T.warning : '#D5A43C', T ? T.secondary : '#159F9C', T ? T.success : '#299B69'],
                borderWidth: 2,
                borderColor: T ? T.pointBorder : '#FFFFFF',
                hoverOffset: 16,
                hoverBorderColor: '#FFFFFF',
                hoverBorderWidth: 3,
                spacing: 2,
                offset: 5
            }]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            cutout: '68%',
            animation: X ? X.animation(700) : false,
            onHover: X ? X.hoverCursor() : function (evt, elems) {
                evt.native.target.style.cursor = elems.length ? 'pointer' : 'default';
            },
            plugins: {
                legend: X ? X.legend() : {
                    position: 'bottom',
                    labels: {
                        font: { family: font, size: 12 },
                        color: T ? T.legend : '#526B7A',
                        padding: 14,
                        usePointStyle: true,
                        pointStyle: 'circle'
                    }
                },
                tooltip: X ? X.tooltip({
                    callbacks: {
                        label: function (c) {
                            var total = c.dataset.data.reduce(function (a, b) { return a + (b || 0); }, 0) || 1;
                            var pct = Math.round((c.parsed / total) * 100);
                            return ' ' + c.label + ': ' + adminNum(c.parsed) + ' (' + adminNum(pct) + '%)';
                        }
                    }
                }) : {
                    backgroundColor: window.sasCharts?.theme().tooltipBg || '#FFFFFF',
                    titleColor: window.sasCharts?.theme().tooltipText || '#29343D',
                    bodyColor: window.sasCharts?.theme().tooltipText || '#29343D',
                    borderColor: window.sasCharts?.theme().tooltipBorder || '#C6CFDC',
                    borderWidth: 1,
                    padding: 12, cornerRadius: 8,
                    titleFont: { family: font, size: 12 },
                    bodyFont: { family: font, size: 13 }
                }
            }
        }
    });
}

function adminTr(key, fallback) {
    return window.i18n ? window.i18n.t(key, fallback) : (fallback || key);
}

function adminNum(n) {
    return window.i18n && window.i18n.formatNumber ? window.i18n.formatNumber(n) : String(n);
}

document.addEventListener('DOMContentLoaded', async () => {
    await window.db.init();
    initAdminDashboard();
});

if (window.sasCharts) {
    window.sasCharts.onChange(function () {
        if (window.db && window.db.data) initAdminDashboard();
    });
}

/** Animate a number from 0 to target over 1000ms (bilingual digits). */
function animateCount(el, target, suffix) {
    if (!el) return;
    if(matchMedia('(prefers-reduced-motion: reduce)').matches || document.documentElement.dataset.animations==='off'){el.textContent=adminNum(target)+(suffix||'');return;}
    var isFloat = String(target).indexOf('.') >= 0;
    var numericTarget = parseFloat(target) || 0;
    if (numericTarget === 0) {
        el.textContent = (isFloat ? '0.0' : '0') + (suffix || '');
        return;
    }
    var duration = 1000;
    var start = null;
    function step(ts) {
        if (!start) start = ts;
        var progress = Math.min((ts - start) / duration, 1);
        var eased = 1 - Math.pow(1 - progress, 3);
        var value = eased * numericTarget;
        var display = isFloat ? value.toFixed(1) : adminNum(Math.floor(value));
        el.textContent = display + (suffix || '');
        if (progress < 1) {
            requestAnimationFrame(step);
        } else {
            var finalVal = isFloat ? numericTarget.toFixed(1) : adminNum(numericTarget);
            el.textContent = finalVal + (suffix || '');
        }
    }
    requestAnimationFrame(step);
}

/** Audit activity timeline (AuditLog — BR-45; admin panel view, no private content). */
function renderActivityTimeline() {
    const holder = document.getElementById('activityTimeline');
    if (!holder) return;
    const logs = (window.db.data.auditLogs || [])
        .slice()
        .sort((a, b) => new Date(b.timestamp) - new Date(a.timestamp))
        .slice(0, 12);

    const countEl = document.getElementById('activityCount');
    if (countEl) countEl.textContent = adminNum(logs.length);

    if (logs.length === 0) {
        holder.innerHTML = '<p class="text-secondary text-center py-3 mb-0">' + adminTr('admin.no_activity', 'رویدادی ثبت نشده است.') + '</p>';
        return;
    }

    const ACTION_KEYS = {
        'ShareCreated': 'audit.ShareCreated', 'ShareRevoked': 'audit.ShareRevoked',
        'CommentAdded': 'audit.CommentAdded', 'CommentEdited': 'audit.CommentEdited',
        'CommentDeleted': 'audit.CommentDeleted', 'CommentHidden': 'audit.CommentHidden',
        'CommentUnhidden': 'audit.CommentUnhidden',
        'ReviewGrantCreated': 'audit.ReviewGrantCreated', 'ReviewGrantRevoked': 'audit.ReviewGrantRevoked',
        'FeedbackSubmitted': 'audit.FeedbackSubmitted', 'FeedbackUpdated': 'audit.FeedbackUpdated',
        'FeedbackRetracted': 'audit.FeedbackRetracted',
        'ArticleArchived': 'audit.ArticleArchived', 'ArticleUnarchived': 'audit.ArticleUnarchived',
        'ArticlePdfUploaded': 'audit.ArticlePdfUploaded',
        'AttachmentAdded': 'audit.AttachmentAdded', 'AttachmentRemoved': 'audit.AttachmentRemoved',
        'ProfileUpdated': 'audit.ProfileUpdated',
        'PdfAnnotationAdded': 'audit.PdfAnnotationAdded', 'PdfAnnotationRemoved': 'audit.PdfAnnotationRemoved'
    };
    const ACTION_ICONS = {
        'ShareCreated': 'bi-share', 'ShareRevoked': 'bi-share',
        'CommentAdded': 'bi-chat-left-text', 'CommentEdited': 'bi-chat-left-text', 'CommentDeleted': 'bi-chat-left-text',
        'CommentHidden': 'bi-eye-slash', 'CommentUnhidden': 'bi-eye',
        'ReviewGrantCreated': 'bi-key', 'ReviewGrantRevoked': 'bi-key',
        'FeedbackSubmitted': 'bi-clipboard-check', 'FeedbackUpdated': 'bi-clipboard-check', 'FeedbackRetracted': 'bi-clipboard-check',
        'ArticleArchived': 'bi-archive', 'ArticleUnarchived': 'bi-archive',
        'ArticlePdfUploaded': 'bi-file-earmark-pdf',
        'AttachmentAdded': 'bi-paperclip', 'AttachmentRemoved': 'bi-paperclip',
        'ProfileUpdated': 'bi-person',
        'PdfAnnotationAdded': 'bi-highlighter', 'PdfAnnotationRemoved': 'bi-highlighter'
    };

    holder.innerHTML = logs.map(log => {
        const actor = window.db.data.users.find(u => u.id === log.actorUserId);
        const actorName = actor ? actor.displayName : (log.actorUserId || '—');
        const actionKey = ACTION_KEYS[log.action] || null;
        const actionLabel = actionKey ? adminTr(actionKey, log.action) : log.action;
        const icon = ACTION_ICONS[log.action] || 'bi-activity';
        const when = window.i18n && window.i18n.formatDateTime ? window.i18n.formatDateTime(log.timestamp) : new Date(log.timestamp).toLocaleString();
        return '<div class="activity-item d-flex align-items-start gap-2">' +
            '<i class="bi ' + icon + ' text-brand-primary mt-1"></i>' +
            '<div class="small"><strong>' + adminEscapeHtml(actorName) + '</strong> — ' + adminEscapeHtml(actionLabel) +
            ' <span class="text-secondary">(' + adminEscapeHtml(log.targetType || '') + ' #' + adminEscapeHtml(log.targetId || '') + ')</span>' +
            '<div><small class="text-secondary">' + adminEscapeHtml(when) + '</small></div></div></div>';
    }).join('');
}

function adminEscapeHtml(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

// render the timeline after the main dashboard init
document.addEventListener('DOMContentLoaded', () => {
    // dashboard init runs async — wait for db to be ready
    const waitDb = setInterval(() => {
        if (window.db && window.db.data) {
            clearInterval(waitDb);
            renderActivityTimeline();
        }
    }, 100);
    setTimeout(() => clearInterval(waitDb), 5000);
});
if (window.i18n) window.i18n.onLangChange(() => {
    if (window.db && window.db.data) renderActivityTimeline();
});
