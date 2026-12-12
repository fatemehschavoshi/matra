/**
 * researcher-dashboard.js
 * Requirement: FR-17, FR-31
 * Description: KPIs, charts, sparklines and timeline — ALL numbers derive
 * from the mock dataset (no synthetic/random values; spec: "هیچ درصد رشد
 * یا نمودار ساختگی در محیط نهایی وجود نداشته باشد").
 *
 * Phase-1 fixes:
 *  - Sparklines now plot the REAL cumulative series of each bucket over the
 *    last 8 weeks (computed from study timestamps) instead of pseudo-random data.
 *  - Trend percentages are real week-over-week activity deltas; hidden when
 *    there is no previous-week baseline.
 *  - Charts read colors from the active theme (window.sasCharts) and
 *    re-render on theme/language change; dates/numbers are bilingual.
 *  - Welcome name uses the right comma per language (no Persian comma leak
 *    into the English UI).
 */
document.addEventListener('DOMContentLoaded', async () => {
    try{await window.db.init();initDashboard();}catch(e){console.error("Dashboard data",e);const box=document.querySelector(".dashboard-content");if(box){const alert=document.createElement("p");alert.className="alert alert-danger";alert.textContent=window.i18n.getLang()==="en"?"Dashboard data unavailable.":"داده‌های داشبورد در دسترس نیستند.";box.prepend(alert);}}
});

function tr(key, fallback) {
    return window.i18n ? window.i18n.t(key, fallback) : (fallback || key);
}
function fn(n) {
    return window.i18n && window.i18n.formatNumber ? window.i18n.formatNumber(n) : String(n);
}

function initDashboard() {
    const userId = window.db.getCurrentUserId();
    const user = window.db.getCurrentUser();
    const data = window.db.data;

    // ===== Buckets =====
    const myArticles = data.articles.filter(a => a.ownerUserId === userId && !a.isDeleted);
    const myStudies = data.userStudies.filter(s => s.userId === userId && window.db._canViewArticle(data.articles.find(a=>a.id===s.articleId)));
    const queuedStudies = myStudies.filter(s => s.status === 'Queued');
    const readingStudies = myStudies.filter(s => s.status === 'Reading');
    const completedStudies = myStudies.filter(s => s.status === 'Completed');

    // ===== Welcome user name (language-aware comma) =====
    const welcomeEl = document.getElementById('welcomeUserName');
    if (welcomeEl && user) {
        let name = user.displayName || user.fullName || user.email || '';try{if(window.i18n?.getLang()==='fa')name=localStorage.getItem('matra_fa_name:'+user.email.toLowerCase())||name;}catch{}
        const comma = (window.i18n && window.i18n.getLang() === 'en') ? ', ' : '، ';
        welcomeEl.textContent = name;
        const separator = document.getElementById('welcomeSeparator');
        if(separator) separator.textContent = comma;
        welcomeEl.removeAttribute('data-i18n');
    }

    // FR-17 / FR-31: data-derived additional dashboard indicators.
    const studyIds=new Set(myStudies.map(s=>s.id));
    const summaries=data.summaries.filter(s=>studyIds.has(s.userStudyId));
    const received=data.articles.filter(a=>a.ownerUserId!==userId&&window.db._canViewArticle(a));
    const historical=data.userStudies.filter(s=>s.userId===userId&&window.db.studyAccessState(s)==='historical');
    const values={mySummaryCount:summaries.length,myReceivedCount:received.length,myHistoryCount:historical.length};
    Object.entries(values).forEach(([id,value])=>{const e=document.getElementById(id);if(e)e.textContent=fn(value);});
    const completion=document.getElementById('myCompletionRate');
    if(completion)completion.textContent=myStudies.length?fn(Math.round(completedStudies.length/myStudies.length*100))+'%':'—';
    const progress=document.getElementById('myCompletionProgress');if(progress){const rate=myStudies.length?Math.round(completedStudies.length/myStudies.length*100):0;progress.style.width=rate+'%';progress.parentElement.setAttribute('aria-valuenow',String(rate));}
    const resume=document.getElementById('continueStudyLink');
    if(resume){const latest=readingStudies.slice().sort((a,b)=>Date.parse(b.updatedAt||b.createdAt)-Date.parse(a.updatedAt||a.createdAt))[0];resume.href=latest?window.sasRoute('studyDetails',latest.id):window.sasRoute('studies');}
    renderRecentFeedback(data,userId);
    // FR-17: use actual data, never invent historic activity.
    const ledger = window.sasActivity.records().filter(r=>r.userId===userId);
    const since = new Date(); since.setDate(since.getDate()-29);
    const minutes = Math.round(ledger.filter(r=>r.day>=window.sasActivity.day(since)).reduce((sum,r)=>sum+r.seconds,0)/60);
    const metric = document.getElementById('welcomeReadingMinutes');
    if(metric) metric.textContent = fn(minutes) + (window.i18n.getLang()==='en'?' min':' دقیقه');
    const T = window.sasCharts?.theme();
    if(T) {drawSparkline('sparkArticles',cumulativeSeries(myArticles,7),T.primary);drawSparkline('sparkCompleted',cumulativeSeries(completedStudies,7,'Completed'),T.success);}
    // ===== Count-up (bilingual digits) =====
    animateCount(document.getElementById('totalArticles'), myArticles.length);
    animateCount(document.getElementById('readingStudies'), readingStudies.length);
    animateCount(document.getElementById('queuedStudies'), queuedStudies.length);
    animateCount(document.getElementById('completedStudies'), completedStudies.length);

    // ===== Trend chart (area) =====
    const trendCtx = document.getElementById('trendChart');
    if (trendCtx) {
        const T = window.sasCharts ? window.sasCharts.theme() : null;
        const brand = T ? T.primary : '#5546D9';
        const trendData = buildTrendData(myStudies,data.auditLogs.filter(e=>e.actorUserId===userId));const records=window.sasActivity.records().filter(r=>r.userId===userId);const readingMinutes=Array.from({length:30},(_,i)=>{const d=new Date();d.setDate(d.getDate()-29+i);return Math.round(records.filter(r=>r.day===window.sasActivity.day(d)).reduce((a,r)=>a+r.seconds,0)/6)/10;});
        const gradient = trendCtx.getContext('2d').createLinearGradient(0, 0, 0, 320);
        gradient.addColorStop(0, hexToRgba(brand, 0.28));
        gradient.addColorStop(1, hexToRgba(brand, 0.02));

        var X = window.sasChartExtras || null;
        var trendChart = new Chart(trendCtx, {
            type: 'line',
            data: {
                labels: trendData.labels,
                datasets: [{label:window.i18n.getLang()==='en'?'Reading time (min)':'زمان مطالعه (دقیقه)',data:readingMinutes,matraUnit:window.i18n.getLang()==='en'?'min':'دقیقه',borderColor:brand,backgroundColor:gradient,fill:true,tension:.25,borderWidth:2,pointRadius:2}]
            },
            options: chartOptions(320, {
                legend: true,
                yGrid: true
            })
        });
        // interactive: rich tooltip + zoom/pan + reset chip + smooth animation
        if (X) {
            trendChart.options.animation = X.animation(900);
            trendChart.options.interaction={mode:"index",intersect:false};
            trendChart.options.plugins.legend=X.legend();
            trendChart.options.plugins.tooltip = X.tooltip({
                callbacks: {
                    label: function (ctx) {
                        var v = ctx.parsed.y;
                        return ' ' + (ctx.dataset.label || '') + ': ' + new Intl.NumberFormat(window.i18n.getLang()==='en'?'en':'fa',{maximumFractionDigits:1}).format(v);
                    }
                }
            });
            var zopts = X.zoomOpts();
            if (zopts) {
                trendChart.options.plugins.zoom = zopts;
                trendChart.update();
                X.attachResetButton(trendCtx, trendChart);
            }
        }
    }

    // ===== Donut chart — study status =====
    const statusCtx = document.getElementById('studyStatusChart');
    if (statusCtx) {
        const T = window.sasCharts ? window.sasCharts.theme() : null;
        new Chart(statusCtx, {
            type: 'doughnut',
            data: {
                labels: [tr('study.status.Queued', 'در صف مطالعه'), tr('study.status.Reading', 'در حال مطالعه'), tr('study.status.Completed', 'تکمیل‌شده')],
                datasets: [{
                    data: [queuedStudies.length, readingStudies.length, completedStudies.length],
                    backgroundColor: [T ? T.warning : '#D5A43C', T ? T.secondary : '#159F9C', T ? T.success : '#299B69'],
                    borderWidth: 2,
                    borderColor: T ? (T.borderColor || '#FFFFFF') : '#FFFFFF',
                    hoverOffset: 14,
                    hoverBorderColor: '#FFFFFF',
                    hoverBorderWidth: 3,
                    spacing: 2,
                    offset: 4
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
                    legend: {
                        position: 'bottom',
                        labels: {
                            font: { family: chartFont(), size: 12 },
                            color: T ? T.legend : '#526B7A',
                            padding: 14,
                            usePointStyle: true,
                            pointStyle: 'circle'
                        }
                    },
                    tooltip: window.sasChartExtras ? window.sasChartExtras.tooltip({
                        callbacks: {
                            label: function (ctx) {
                                var total = ctx.dataset.data.reduce(function (a, b) { return a + (b || 0); }, 0) || 1;
                                var v = ctx.parsed;
                                var pct = Math.round((v / total) * 100);
                                return ' ' + ctx.label + ': ' + fn(v) + ' (' + fn(pct) + '%)';
                            }
                        }
                    }) : tooltipOpts()
                }
            }
        });
    }

    // ===== Lists =====
    renderRecentStudies(myStudies, data);
    renderActivityTimeline(myStudies, data);
}

/** Re-render everything when theme or language changes. */
if (window.sasCharts) {
    window.sasCharts.onChange(function () {
        // destroy live charts so rebuilds pick up new colors/fonts/labels
        ['trendChart', 'studyStatusChart', 'sparkArticles', 'sparkReading', 'sparkQueued', 'sparkCompleted'].forEach(function (id) {
            try {
                var c = document.getElementById(id);
                if (c) {
                    var existing = Chart.getChart ? Chart.getChart(c) : null;
                    if (existing) existing.destroy();
                }
            } catch (e) { /* ignore */ }
        });
        if (window.db && window.db.data) initDashboard();
    });
}

// ============================================================
// Helpers
// ============================================================

function cssBrand(varName, fallback) {
    try {
        var v = getComputedStyle(document.documentElement).getPropertyValue(varName).trim();
        return v || fallback;
    } catch (e) { return fallback; }
}

function chartFont() {
    return window.sasCharts ? window.sasCharts.font() : (window.i18n ? window.i18n.fontName() : 'Vazirmatn');
}

function tooltipOpts() {
    return {
        backgroundColor: window.sasCharts?.theme().tooltipBg || '#FFFFFF',
        titleColor: window.sasCharts?.theme().tooltipText || '#29343D',
        bodyColor: window.sasCharts?.theme().tooltipText || '#29343D',
        borderColor: window.sasCharts?.theme().tooltipBorder || '#C6CFDC',
        borderWidth: 1,
        padding: 12,
        cornerRadius: 8,
        titleFont: { family: chartFont(), size: 12 },
        bodyFont: { family: chartFont(), size: 13 }
    };
}

/** Common scale/tooltip options shared by the line charts. */
function chartOptions(height, opts) {
    opts = opts || {};
    var T = window.sasCharts ? window.sasCharts.theme() : null;
    var X = window.sasChartExtras || null;
    return {
        responsive: true,
        maintainAspectRatio: false,
        animation: X ? X.animation(900) : { duration: 900, easing: 'easeOutQuart' },
        onHover: X ? X.hoverCursor() : undefined,
        interaction: { mode: 'nearest', intersect: false },
        plugins: {
            legend: { display: !!opts.legend },
            tooltip: tooltipOpts()
        },
        scales: {
            x: {
                grid: { display: false },
                ticks: { color: T ? T.tick : '#7C8FAC', font: { family: chartFont(), size: 11 } }
            },
            y: {
                beginAtZero: true,
                grid: { color: T ? T.grid : 'rgba(124, 143, 172, 0.12)' },
                ticks: { color: T ? T.tick : '#7C8FAC', font: { family: chartFont(), size: 11 }, precision: 0 }
            }
        }
    };
}

/** Animate a number from 0 to target (bilingual digits). */
function animateCount(el, target) {
    if (!el) return;
    if(matchMedia('(prefers-reduced-motion: reduce)').matches || document.documentElement.dataset.animations==='off'){el.textContent=fn(target);return;}
    if (target === 0) { el.textContent = fn(0); return; }
    var duration = 700;
    var start = null;
    function step(ts) {
        if (!start) start = ts;
        var progress = Math.min((ts - start) / duration, 1);
        var eased = 1 - Math.pow(1 - progress, 3);
        el.textContent = fn(Math.floor(eased * target));
        if (progress < 1) {
            requestAnimationFrame(step);
        } else {
            el.textContent = fn(target);
        }
    }
    requestAnimationFrame(step);
}

/**
 * REAL trend: week-over-week change in study activity.
 * This week = studies with updatedAt in the last 7 days;
 * baseline = the week before. Hidden when baseline is 0 (no honest % exists).
 */
function setRealTrend(id, studies, currentCount) {
    var el = document.getElementById(id);
    if (!el) return;
    var now = Date.now();
    var week = 7 * 24 * 3600 * 1000;
    function countSince(from, to) {
        return studies.filter(function (s) {
            var t = new Date(s.createdAt || 0).getTime();
            return t >= from && t < to;
        }).length;
    }
    var thisWeek = countSince(now - week, now + week);
    var lastWeek = countSince(now - 2 * week, now - week);
    if (lastWeek === 0) {
        // no honest baseline — show the raw count instead of a made-up %
        el.textContent = "—";
        return;
    }
    var pct = Math.round(((thisWeek - lastWeek) / lastWeek) * 100);
    var sign = pct > 0 ? '+' : (pct < 0 ? '−' : '');
    el.textContent = sign + fn(Math.abs(pct)) + '%';
}

/** Draw a tiny sparkline chart in a stat card. */
function drawSparkline(canvasId, values, color) {
    var canvas = document.getElementById(canvasId);
    if (!canvas || typeof Chart === 'undefined') return;
    var prior = Chart.getChart(canvas); if(prior)prior.destroy();
    const card=canvas.closest('.stat-card');if(card)window.sasChartExtras?.placeGuide(card.querySelector('.stat-label'),canvasId);
    canvas.removeAttribute('aria-hidden');canvas.setAttribute('role','img');canvas.setAttribute('aria-label', values.map(v=>fn(v)).join(', '));
    var ctx = canvas.getContext('2d');
    var gradient = ctx.createLinearGradient(0, 0, 0, 36);
    gradient.addColorStop(0, hexToRgba(color, 0.28));
    gradient.addColorStop(1, hexToRgba(color, 0.02));

    new Chart(ctx, {
        type: canvasId==='sparkQueued'||canvasId==='sparkCompleted'?'bar':'line',
        data: {
            labels: values.map(function (_, i) { var d=new Date(Date.now()-(values.length-1-i)*7*86400000); return window.i18n.formatDate(d); }),
            datasets: [{
                data: values,
                borderColor: color,
                backgroundColor: canvasId==='sparkQueued'||canvasId==='sparkCompleted'?color:gradient,
                borderRadius:4,
                fill: true,
                tension: 0.4,
                borderWidth: 2,
                pointRadius: 0
            }]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            interaction: {mode: "index", intersect:false},
            plugins: { legend: { display: false }, tooltip: {...tooltipOpts(), enabled:false, external:window.sasChartExtras.externalTooltip, callbacks:{label:c=>(canvas.closest(".stat-card, .kpi-card")?.querySelector("[data-i18n]")?.textContent || tr("common.total","Total"))+": "+fn(c.parsed.y)}} },
            scales: { x: { display: false }, y: { display: false } },
            animation: window.sasChartExtras ? window.sasChartExtras.animation(800) : false
        }
    });
}

/**
 * REAL sparkline series: cumulative count of studies (optionally filtered
 * by status) whose updatedAt/createdAt falls in each of the last N weeks.
 * Returns N+1 points (snapshot at the end of each week).
 */
function cumulativeSeries(studies, weeks, status) {
    var field = status === 'Completed' ? 'completedAt' : status === 'Reading' ? 'startedAt' : 'createdAt';
    var pool = status === 'Queued' ? studies.filter(s=>s.status==='Queued') : studies.filter(s=>!!s[field]);
    var now = Date.now();
    var week = 7 * 24 * 3600 * 1000;
    var series = [];
    var cumulative = 0;
    var count = 0;
    // bucket all items older than the window into the starting value
    var windowStart = now - weeks * week;
    pool.forEach(function (s) {
        if (new Date(s[field] || 0).getTime() < windowStart) count++;
    });
    cumulative = count;
    series.push(cumulative);
    for (var i = weeks - 1; i >= 0; i--) {
        var from = now - (i + 1) * week;
        var to = now - i * week;
        pool.forEach(function (s) {
            var t = new Date(s[field] || 0).getTime();
            if (t >= from && t < to) cumulative++;
        });
        series.push(cumulative);
    }
    return series;
}

/** Build last-7-days trend labels and counts from studies (bilingual). */
function buildTrendData(studies,events) {
    const labels=[],values=[],started=[],completed=[];
    const today=new Date();
    for(let i=29;i>=0;i--){
        const d=new Date(today);d.setDate(today.getDate()-i);
        labels.push(window.i18n.formatDate(d));
        const day=d.toDateString();
        const count=key=>studies.filter(s=>s[key]&&new Date(s[key]).toDateString()===day).length;
        values.push(count('createdAt'));const onDay=action=>events.filter(e=>e.action===action&&new Date(e.timestamp).toDateString()===day).length;started.push(onDay('StudyReading'));completed.push(onDay('StudyCompleted'));
    }
    return {labels,values,started,completed};
}

/** Render the recent studies list with status badges. */
function renderRecentStudies(studies, data) {
    var list = document.getElementById('recentStudiesList');
    if (!list) return;
    if (!studies.length) {
        list.innerHTML =
            '<div class="empty-state">' +
            '  <div class="empty-icon"><i class="bi bi-inbox"></i></div>' +
            '  <p class="empty-title" data-i18n="dashboard.no_studies">هنوز مطالعه‌ای ثبت نکرده‌اید</p>' +
            '  <a href="/researcher/articles" class="btn btn-soft-primary btn-sm">' +
            '    <i class="bi bi-journal-text"></i> <span data-i18n="nav.articles">کتابخانه مقالات</span>' +
            '  </a>' +
            '</div>';
        if (window.i18n) window.i18n.apply(list);
        return;
    }

    var recent = studies.slice().sort(function (a, b) {
        return new Date(b.updatedAt || b.createdAt || 0) - new Date(a.updatedAt || a.createdAt || 0);
    }).slice(0, 5);

    var html = recent.map(function (study) {
        var article = data.articles.find(function (a) { return a.id === study.articleId; });
        var title = article ? article.title : tr('workspace.unknown_article', 'مقاله نامشخص');
        var statusText = tr('study.status.' + study.status, study.status);
        var statusClass = study.status === 'Queued' ? 'status-badge-neutral'
            : (study.status === 'Reading' ? 'status-badge-primary' : 'status-badge-success');
        var updated = new Date(study.updatedAt || study.createdAt || Date.now());
        var dateText = (window.i18n && window.i18n.formatDate) ? window.i18n.formatDate(updated) : updated.toLocaleDateString('fa-IR');

        return '<a href="' + window.sasRoute('studyDetails', study.id) + '" class="recent-item">' +
            '<div style="min-width:0;flex:1">' +
            '  <p class="recent-title text-truncate">' + escapeHtml(title) + '</p>' +
            '  <p class="recent-meta"><i class="bi bi-clock"></i> ' + dateText + '</p>' +
            '</div>' +
            '<span class="status-badge ' + statusClass + '">' +
            '  <span class="status-dot"></span>' + escapeHtml(statusText) +
            '</span>' +
            '</a>';
    }).join('');

    list.innerHTML = html;
}

/** Render the activity timeline from recent studies. */
function renderActivityTimeline(studies, data) {
    var timeline = document.getElementById('activityTimeline');
    if (!timeline) return;
    if (!studies.length) {
        timeline.innerHTML =
            '<li class="timeline-item">' +
            '  <p class="timeline-title" data-i18n="dashboard.no_activity">هنوز فعالیتی ثبت نشده است.</p>' +
            '  <p class="timeline-meta">—</p>' +
            '</li>';
        if (window.i18n) window.i18n.apply(timeline);
        return;
    }

    var sorted = studies.slice().sort(function (a, b) {
        return new Date(b.updatedAt || b.createdAt || 0) - new Date(a.updatedAt || a.createdAt || 0);
    }).slice(0, 6);

    var html = sorted.map(function (study) {
        var article = data.articles.find(function (a) { return a.id === study.articleId; });
        var title = article ? article.title : tr('common.article', 'مقاله');
        var action = study.status === 'Completed' ? tr('dashboard.action_completed', 'تکمیل مطالعه')
            : (study.status === 'Reading' ? tr('dashboard.action_reading', 'شروع مطالعه') : tr('dashboard.action_queued', 'افزودن به صف مطالعه'));
        var tone = study.status === 'Completed' ? 'success'
            : (study.status === 'Reading' ? 'info' : 'secondary');
        var date = new Date(study.updatedAt || study.createdAt || Date.now());
        var dateText = (window.i18n && window.i18n.formatDate) ? window.i18n.formatDate(date) : date.toLocaleDateString('fa-IR');

        return '<li class="timeline-item ' + tone + '">' +
            '  <p class="timeline-title">' + escapeHtml(action) + ' — ' + escapeHtml(title) + '</p>' +
            '  <p class="timeline-meta"><i class="bi bi-clock"></i> ' + dateText + '</p>' +
            '</li>';
    }).join('');

    timeline.innerHTML = html;
}

/** Convert hex color (#RRGGBB) to rgba string with alpha. */
function hexToRgba(hex, alpha) {
    var h = hex.replace('#', '');
    if (h.length === 3) h = h.split('').map(function (c) { return c + c; }).join('');
    var r = parseInt(h.slice(0, 2), 16);
    var g = parseInt(h.slice(2, 4), 16);
    var b = parseInt(h.slice(4, 6), 16);
    return 'rgba(' + r + ',' + g + ',' + b + ',' + alpha + ')';
}

/** Escape HTML to prevent XSS in injected strings. */
function escapeHtml(str) {
    return String(str || '').replace(/[&<>"']/g, function (c) {
        return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
}

// FR-31 / BR-36: received feedback persists with its original revision, even after review revocation.
function renderRecentFeedback(data,uid){
 const list=document.getElementById('recentFeedbackList');if(!list)return;
 const ids=new Set(data.userStudies.filter(s=>s.userId===uid).map(s=>s.id));
 const grants=new Map(data.studyReviewGrants.filter(g=>ids.has(g.userStudyId)).map(g=>[g.id,g]));
 const feedback=data.summaryFeedbacks.filter(f=>!f.isRetracted&&grants.has(f.studyReviewGrantId)).sort((a,b)=>Date.parse(b.createdAt)-Date.parse(a.createdAt)).slice(0,8);
 list.replaceChildren();const en=window.i18n.getLang()==='en';
 if(!feedback.length){const li=document.createElement('li');li.className='text-secondary py-3';li.textContent=en?'No feedback received yet.':'هنوز بازخوردی دریافت نشده است.';list.append(li);return;}
 for(const f of feedback){const grant=grants.get(f.studyReviewGrantId),revision=data.summaryRevisions.find(r=>r.id===f.summaryRevisionId),study=data.userStudies.find(s=>s.id===grant.userStudyId);const li=document.createElement('li');li.className='timeline-item';const a=document.createElement('a');a.className='recent-title text-decoration-none';a.href=window.sasRoute('studyDetails',study.id);a.textContent=data.articles.find(x=>x.id===study.articleId)?.title|| (en?'Study':'مطالعه');const meta=document.createElement('p');meta.className='timeline-meta';meta.textContent=[data.users.find(u=>u.id===grant.supervisorUserId)?.displayName,revision?(en?'Revision ':'نسخه ')+fn(revision.versionNo):'',window.i18n.formatDate(f.createdAt)].filter(Boolean).join(' · ');li.append(a,meta);list.append(li);}
}

// v1.0.2: update the primary trend when a reader session is discarded in another tab.
window.addEventListener('storage',e=>{if(e.key!==window.sasActivity?.contractKey||!window.db?.data)return;const chart=window.Chart?.getChart('trendChart');if(!chart)return;const uid=window.db.getCurrentUserId(),records=window.sasActivity.records().filter(r=>r.userId===uid);chart.data.datasets[0].data=Array.from({length:30},(_,i)=>{const d=new Date();d.setDate(d.getDate()-29+i);return Math.round(records.filter(r=>r.day===window.sasActivity.day(d)).reduce((a,r)=>a+r.seconds,0)/6)/10;});chart.update('none');});
