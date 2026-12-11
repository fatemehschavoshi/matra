/**
 * admin-report-collaboration.js — Sharing & Feedback report (P-36, FR-39, §12).
 * KPIs (§12.1): created shares · ACTIVE shares (effective now) · revoked ·
 * comments · active discussions (distinct share threads with activity) ·
 * review grants · supervisor feedbacks. Each metric uses ITS OWN date field
 * (§12.4). Privacy: counts only (§12.6).
 */
document.addEventListener('DOMContentLoaded', async () => {
    if (!window.db || !window.SasReport) return;
    await window.db.init();
    const R = window.SasReport;
    const FILTERS = 'collabReportFilters';

    function render() {
        const range = R.getRange(FILTERS);
        const d = window.db.data;
        const shares = d.articleShares || [];
        const comments = d.articleComments || [];
        const grants = d.studyReviewGrants || [];
        const feedbacks = d.summaryFeedbacks || [];

        // §12.4 — per-metric date fields
        const createdShares = shares.filter(s => R.inRange(s.sharedAt, range.from, range.to));
        const revokedShares = shares.filter(s => s.revokedAt && R.inRange(s.revokedAt, range.from, range.to));
        const createdComments = comments.filter(c => R.inRange(c.createdAt, range.from, range.to));
        const createdGrants = grants.filter(g => R.inRange(g.createdAt, range.from, range.to));
        const createdFeedbacks = feedbacks.filter(f => R.inRange(f.createdAt, range.from, range.to));

        // §12.2 — ACTIVE share: not revoked + article alive + both accounts active
        const activeShares = shares.filter(s => {
            if (s.revokedAt) return false;
            const a = d.articles.find(x => x.id === s.articleId);
            if (!a || a.isDeleted) return false;
            const owner = d.users.find(u => u.id === a.ownerUserId);
            const rec = d.users.find(u => u.id === s.recipientUserId);
            return owner && owner.isActive && rec && rec.isActive;
        });

        // discussions with activity (distinct share ids that have comments)
        const activeDiscussions = [...new Set(createdComments.map(c => c.articleShareId).filter(id => id !== null && id !== undefined))].length;

        // KPIs
        document.getElementById('collabKpis').innerHTML =
            R.kpiCard('cCreated', 'reports.shares_created', 'اشتراک ایجادشده', 'primary', 'bi-share') +
            R.kpiCard('cActive', 'reports.shares_active', 'اشتراک فعال فعلی', 'success', 'bi-share-fill') +
            R.kpiCard('cRevoked', 'reports.shares_revoked', 'اشتراک لغوشده', 'danger', 'bi-x-circle') +
            R.kpiCard('cComments', 'reports.comments_created', 'نظر ثبت‌شده', 'secondary', 'bi-chat-left-text') +
            R.kpiCard('cDiscussions', 'reports.active_discussions', 'گفت‌وگوی فعال', 'info', 'bi-chat-square-text') +
            R.kpiCard('cGrants', 'reports.grants_created', 'مجوز بررسی', 'warning', 'bi-key') +
            R.kpiCard('cFeedbacks', 'reports.feedbacks_created', 'بازخورد استاد', 'accent', 'bi-clipboard-check');
        const setVal = (id, v) => { const el = document.getElementById(id); if (el) el.textContent = R.fn(v); };
        setVal('cCreated', createdShares.length); setVal('cActive', activeShares.length);
        setVal('cRevoked', revokedShares.length); setVal('cComments', createdComments.length);
        setVal('cDiscussions', activeDiscussions); setVal('cGrants', createdGrants.length);
        setVal('cFeedbacks', createdFeedbacks.length);

        // charts
        const T = window.sasCharts ? window.sasCharts.theme() : null;
        // monthly created vs revoked (6 months)
        const {buckets:months,key}=R.periodBuckets([...createdShares.map(s=>s.sharedAt),...revokedShares.map(s=>s.revokedAt)],range);
        createdShares.forEach(s=>{const m=months[key(s.sharedAt)];if(m)m.created++;});
        revokedShares.forEach(s=>{const m=months[key(s.revokedAt)];if(m)m.revoked++;});
        R.chart('shareTrendChart', {
            type: 'line',
            data: {
                labels: months.map(m => m.label),
                datasets: [
                    { label: R.tr('reports.shares_created', 'ایجادشده'), data: months.map(m => m.created), borderColor: T ? T.primary : '#5546D9', backgroundColor: (T ? T.primary : '#5546D9') + '33', fill: true, tension: .35, pointRadius: 4 },
                    { label: R.tr('reports.shares_revoked', 'لغوشده'), data: months.map(m => m.revoked), borderColor: T ? T.danger : '#E5484D', backgroundColor: 'transparent', tension: .35, pointRadius: 4 }
                ]
            }
        });
        R.chart('activityChart', {
            type: 'bar',
            data: {
                labels: [R.tr('reports.comments_created', 'نظرها'), R.tr('reports.grants_created', 'مجوزهای بررسی'), R.tr('reports.feedbacks_created', 'بازخوردها')],
                datasets: [{
                    data: [createdComments.length, createdGrants.length, createdFeedbacks.length],
                    backgroundColor: [T ? T.secondary : '#159F9C', T ? T.warning : '#D5A43C', T ? T.accent : '#D96389'],
                    borderRadius: 8, maxBarThickness: 52
                }]
            },
            options: { plugins: { legend: { display: false } } }
        });

        // stat table
        R.renderTable('collabStatTable', [
            { label: () => R.tr('reports.stat_metric', 'شاخص'), render: r => '<strong>' + R.esc(r.name) + '</strong>' },
            { label: () => R.tr('reports.stat_value', 'مقدار'), render: r => R.fn(r.value) }
        ], [
            { name: R.tr('reports.shares_created', 'اشتراک‌های ایجادشده در بازه'), value: createdShares.length },
            { name: R.tr('reports.shares_active', 'اشتراک‌های فعال فعلی'), value: activeShares.length },
            { name: R.tr('reports.shares_revoked', 'لغوها در بازه'), value: revokedShares.length },
            { name: R.tr('reports.comments_created', 'نظرهای ثبت‌شده در بازه'), value: createdComments.length },
            { name: R.tr('reports.active_discussions', 'گفت‌وگوهای دارای فعالیت'), value: activeDiscussions },
            { name: R.tr('reports.grants_created', 'مجوزهای بررسی صادرشده در بازه'), value: createdGrants.length },
            { name: R.tr('reports.feedbacks_created', 'بازخوردهای ثبت‌شده در بازه'), value: createdFeedbacks.length }
        ], 1, 10);

        // meta
        const chips = [];
        if (range.from || range.to) chips.push(R.tr('report.range', 'بازه') + ': ' + (range.from ? R.fdt(range.from) : '…') + ' ← ' + (range.to ? R.fdt(range.to) : '…'));
        R.renderMeta('collabFilterSummary', 'collabCalcTime', chips, new Date());
    }

    R.bindFilters(FILTERS, render);
    render();
    if (window.i18n) window.i18n.onLangChange(render);
    if (window.sasCharts) window.sasCharts.onChange(render);
});
