/**
 * admin-report-articles.js — Articles & Categories report (P-34, FR-39, §10).
 * Existing = non-deleted (archived INCLUDED); registered-in-range by
 * createdAt; per-category RELATION counts (an article in 2 categories adds
 * +1 to each column but +1 to the unique total).
 */
document.addEventListener('DOMContentLoaded', async () => {
    if (!window.db || !window.SasReport) return;
    await window.db.init();
    const R = window.SasReport;
    const FILTERS = 'articlesReportFilters';

    // fill category filter options (guarded: the select only exists on the
    // full report page, not in reduced previews)
    const catSel = document.querySelector('#' + FILTERS + ' select[data-rf="category"]');
    if (catSel) {
        window.db.data.categories.forEach(c => {
            const opt = document.createElement('option');
            opt.value = c.id; opt.textContent = window.sasCategoryLabel(c);
            catSel.appendChild(opt);
        });
    }

    function render() {
        const range = R.getRange(FILTERS);
        const catFilter = R.getSelect(FILTERS, 'category') || 'all';

        const articles = window.db.data.articles;
        const existing = articles.filter(a => !a.isDeleted); // §10.3
        const inRange = existing.filter(a => R.inRange(a.createdAt, range.from, range.to));

        // category-filtered SET for KPIs (an article matches if related to the chosen category)
        const set = catFilter === 'all' ? existing :
            existing.filter(a => window.db.data.articleCategories.some(ac => ac.articleId === a.id && String(ac.categoryId) === catFilter));

        const categories = window.db.data.categories;
        const activeCats = categories.filter(c => c.isActive).length;
        const inactiveCats = categories.length - activeCats;

        // KPIs
        document.getElementById('articlesKpis').innerHTML =
            R.kpiCard('aTotal', 'reports.articles_existing', 'مقالات موجود', 'primary', 'bi-journal-text') +
            R.kpiCard('aRange', 'reports.articles_in_range', 'ثبت‌شده در بازه', 'secondary', 'bi-calendar-check') +
            R.kpiCard('aArchived', 'reports.articles_archived', 'آرشیوشده', 'warning', 'bi-archive') +
            R.kpiCard('aActiveCats', 'reports.active_categories', 'دسته‌های فعال', 'success', 'bi-tags') +
            R.kpiCard('aInactiveCats', 'reports.inactive_categories', 'دسته‌های غیرفعال', 'muted', 'bi-tags') +
            R.kpiCard('aRelations', 'reports.category_relations', 'ارتباط مقاله-دسته', 'info', 'bi-diagram-3');
        const setVal = (id, v) => { const el = document.getElementById(id); if (el) el.textContent = R.fn(v); };
        setVal('aTotal', set.length);
        setVal('aRange', inRange.filter(a => catFilter === 'all' || window.db.data.articleCategories.some(ac => ac.articleId === a.id && String(ac.categoryId) === catFilter)).length);
        setVal('aArchived', set.filter(a=>a.isArchived).length);
        setVal('aActiveCats', activeCats);
        setVal('aInactiveCats', inactiveCats);
        setVal('aRelations', window.db.data.articleCategories.filter(ac => {
            const a = set.find(x => x.id === ac.articleId);
            return a && !a.isDeleted;
        }).length);

        // chart: per-category counts (relations over non-deleted articles)
        const T = window.sasCharts ? window.sasCharts.theme() : null;
        const perCat = categories.map(c => ({
            id:c.id, name: window.sasCategoryLabel(c),
            count: window.db.data.articleCategories.filter(ac =>
                ac.categoryId === c.id && set.some(a => a.id === ac.articleId)).length
        })).sort((x, y) => y.count - x.count);
        R.chart('categoryChart', {
            type: 'bar',
            data: {
                labels: perCat.map(c => c.name),
                datasets: [{ data: perCat.map(c => c.count), backgroundColor: T ? T.primary : '#5546D9', borderRadius: 8, maxBarThickness: 46 }]
            },
            options: { plugins: { legend: { display: false } } }
        });

        // trend: registrations per month (6 months)
        const trendSet=set.filter(a=>R.inRange(a.createdAt,range.from,range.to));
        const {buckets:months,key}=R.periodBuckets(trendSet.map(a=>a.createdAt),range);
        trendSet.forEach(a=>{const m=months[key(a.createdAt)];if(m)m.count++;});
        R.chart('articlesTrendChart', {
            type: 'line',
            data: {
                labels: months.map(m => m.label),
                datasets: [{
                    label: R.tr('reports.articles_trend', 'روند ثبت مقالات'),
                    data: months.map(m => m.count),
                    borderColor: T ? T.secondary : '#159F9C', backgroundColor: (T ? T.secondary : '#159F9C') + '33',
                    fill: true, tension: .35, pointRadius: 4
                }]
            }
        });

        // table: category · status · relation count (§10.5 — no drill into private article lists)
        R.renderTable('articlesStatTable', [
            { label: () => R.tr('common.category', 'نام دسته'), render: r => '<strong>' + R.esc(r.name) + '</strong>' },
            { label: () => R.tr('common.status', 'وضعیت دسته'), render: r => r.isActive
                ? '<span class="badge status-badge-success">' + R.esc(R.tr('filter.active', 'فعال')) + '</span>'
                : '<span class="badge status-badge-neutral">' + R.esc(R.tr('filter.inactive', 'غیرفعال')) + '</span>' },
            { label: () => R.tr('reports.related_articles', 'تعداد مقالات مرتبط'), render: r => R.fn(r.count) }
        ], perCat.map(c => ({ id:c.id, name: c.name, isActive: (categories.find(x => x.id === c.id) || {}).isActive !== false, count: c.count })), 1, 10);

        // meta
        const chips = [];
        if (range.from || range.to) chips.push(R.tr('report.range', 'بازه') + ': ' + (range.from ? R.fdt(range.from) : '…') + ' ← ' + (range.to ? R.fdt(range.to) : '…'));
        if (catFilter !== 'all') chips.push(R.tr('filter.category', 'دسته') + ': ' + window.sasCategoryLabel(categories.find(c => String(c.id) === catFilter)));
        R.renderMeta('articlesFilterSummary', 'articlesCalcTime', chips, new Date());
    }

    R.bindFilters(FILTERS, render);
    render();
    if (window.i18n) window.i18n.onLangChange(render);
    if (window.sasCharts) window.sasCharts.onChange(render);
});
