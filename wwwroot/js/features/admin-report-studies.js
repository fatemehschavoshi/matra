/**
 * admin-report-studies.js — Study Progress report (P-35, FR-39, §11).
 * Valid = article not deleted AND (owner OR active share). Historical =
 * deleted article or revoked share. Temporarily-unavailable = owner or
 * recipient account deactivated (shown SEPARATELY, §11.3).
 * Completion % only over the valid set.
 */
document.addEventListener('DOMContentLoaded', async () => {
    if (!window.db || !window.SasReport) return;
    await window.db.init();
    const R = window.SasReport;
    const FILTERS = 'studiesReportFilters';

    function classify(study) { return window.db.studyAccessState(study); }

    function render() {
        const range = R.getRange(FILTERS);
        const status = R.getSelect(FILTERS, 'status') || 'all';
        const studies = window.db.data.userStudies;

        // date filter applies to the UserStudy createdAt
        let dateSet = studies.filter(s => R.inRange(s.createdAt, range.from, range.to));

        const valid = dateSet.filter(s => classify(s) === 'valid');
        const historical = dateSet.filter(s => classify(s) === 'historical');
        const temp = dateSet.filter(s => classify(s) === 'temp');

        // status filter applies to the VALID set (§11.5: filtered completion %)
        const validSet = status === 'all' ? valid : valid.filter(s => s.status === status);
        const queued = validSet.filter(s => s.status === 'Queued').length;
        const reading = validSet.filter(s => s.status === 'Reading').length;
        const completed = validSet.filter(s => s.status === 'Completed').length;
        const completionRate = validSet.length > 0 ? (completed / validSet.length) * 100 : 0;

        // KPIs
        document.getElementById('studiesKpis').innerHTML =
            R.kpiCard('sTotal', 'reports.total_valid', 'کل مطالعات معتبر', 'primary', 'bi-book-half') +
            R.kpiCard('sQueued', 'study.status.Queued', 'در صف', 'muted', 'bi-hourglass-split') +
            R.kpiCard('sReading', 'study.status.Reading', 'در حال مطالعه', 'secondary', 'bi-book') +
            R.kpiCard('sCompleted', 'study.status.Completed', 'تمام‌شده', 'success', 'bi-check-circle') +
            R.kpiCard('sHistorical', 'reports.historical_studies', 'مطالعات تاریخی', 'warning', 'bi-clock-history') +
            R.kpiCard('sTemp', 'reports.temp_studies', 'موقتاً محدود', 'accent', 'bi-pause-circle') +
            R.kpiCard('sRate', 'reports.completion_rate', 'درصد تکمیل', 'info', 'bi-graph-up');
        const setVal = (id, v) => { const el = document.getElementById(id); if (el) el.textContent = typeof v === 'number' && !isNaN(v) ? (id === 'sRate' ? R.fn(+v.toFixed(1)) + (window.i18n.getLang()==='en'?'%':'٪') : R.fn(v)) : '0'; };
        setVal('sTotal', validSet.length); setVal('sQueued', queued); setVal('sReading', reading);
        setVal('sCompleted', completed); setVal('sHistorical', historical.length); setVal('sTemp', temp.length);
        if(validSet.length)setVal('sRate', completionRate);else document.getElementById('sRate').textContent='—';

        // charts
        const T = window.sasCharts ? window.sasCharts.theme() : null;
        R.chart('studiesStatusChart', {
            type: 'doughnut',
            data: {
                labels: [R.tr('study.status.Queued', 'در صف'), R.tr('study.status.Reading', 'در حال مطالعه'), R.tr('study.status.Completed', 'تمام‌شده')],
                datasets: [{ data: [queued, reading, completed], backgroundColor: [T ? T.muted : '#DFE5EF', T ? T.primary : '#5546D9', T ? T.success : '#299B69'], borderWidth: 0 }]
            },
            options: { cutout: '62%' }
        });
        R.chart('studiesAccessChart', {
            type: 'bar',
            data: {
                labels: [R.tr('reports.access_valid', 'معتبر'), R.tr('reports.access_historical', 'تاریخی'), R.tr('reports.access_temp', 'موقتاً محدود')],
                datasets: [{ data: [valid.length, historical.length, temp.length], backgroundColor: [T ? T.success : '#299B69', T ? T.muted : '#DFE5EF', T ? T.warning : '#D5A43C'], borderRadius: 8, maxBarThickness: 56 }]
            },
            options: { plugins: { legend: { display: false } } }
        });

        // stat table (status + completion over the FILTERED set)
        R.renderTable('studiesStatTable', [
            { label: () => R.tr('reports.stat_metric', 'شاخص'), render: r => '<strong>' + R.esc(r.name) + '</strong>' },
            { label: () => R.tr('reports.stat_value', 'مقدار'), render: r => R.esc(r.value) }
        ], [
            { name: R.tr('reports.total_valid', 'کل مطالعات معتبر (مجموعه فیلترشده)'), value: R.fn(validSet.length) },
            { name: R.tr('study.status.Queued', 'در صف'), value: R.fn(queued) },
            { name: R.tr('study.status.Reading', 'در حال مطالعه'), value: R.fn(reading) },
            { name: R.tr('study.status.Completed', 'تمام‌شده'), value: R.fn(completed) },
            { name: R.tr('reports.completion_rate', 'درصد تکمیل (مجموعه فیلترشده)'), value: validSet.length ? R.fn(+completionRate.toFixed(1)) + '%' : '—' },
            { name: R.tr('reports.historical_studies', 'مطالعات تاریخی'), value: R.fn(historical.length) },
            { name: R.tr('reports.temp_studies', 'موقتاً غیرقابل استفاده'), value: R.fn(temp.length) },
            { name: R.tr('reports.all_records', 'کل رکوردهای مطالعه'), value: R.fn(studies.length) }
        ], 1, 10);

        // meta
        const chips = [];
        if (range.from || range.to) chips.push(R.tr('report.range', 'بازه') + ': ' + (range.from ? R.fdt(range.from) : '…') + ' ← ' + (range.to ? R.fdt(range.to) : '…'));
        if (status !== 'all') chips.push(R.tr('library.study_status', 'وضعیت') + ': ' + R.tr('study.status.' + status, status));
        R.renderMeta('studiesFilterSummary', 'studiesCalcTime', chips, new Date());
    }

    R.bindFilters(FILTERS, render);
    render();
    if (window.i18n) window.i18n.onLangChange(render);
    if (window.sasCharts) window.sasCharts.onChange(render);
});
