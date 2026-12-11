/**
 * admin-report-users.js — Users & Roles report (P-33, FR-39, §9).
 * KPIs: total/active/inactive/students/supervisors/admins/new-registrations.
 * Multi-role users count ONCE in unique totals; role bars (never a pie);
 * registration trend from createdAt; filters: createdAt range + status.
 */
document.addEventListener('DOMContentLoaded', async () => {
    if (!window.db || !window.SasReport) return;
    await window.db.init();
    const R = window.SasReport;
    const FILTERS = 'usersReportFilters';

    function render() {
        const range = R.getRange(FILTERS);
        const status = R.getSelect(FILTERS, 'status') || 'all';
        const users = window.db.data.users;

        // §9.4: the date range + status filters select the ACCOUNT SET;
        // role stats are computed over that set.
        let set = users.filter(u => R.inRange(u.createdAt, range.from, range.to));
        if (status === 'active') set = set.filter(u => u.isActive);
        if (status === 'inactive') set = set.filter(u => !u.isActive);

        const total = set.length;
        const active = set.filter(u => u.isActive).length;
        const inactive = total - active;
        const students = set.filter(u => (u.roles || []).includes('Student')).length;
        const supervisors = set.filter(u => (u.roles || []).includes('Supervisor')).length;
        const admins = set.filter(u => (u.roles || []).includes('Administrator')).length;
        const memberships = students + supervisors + admins; // §9.2: may exceed total
        const newRegs = set.length; // in the selected range (all when no range)

        // KPIs
        document.getElementById('usersKpis').innerHTML =
            R.kpiCard('kTotal', 'reports.total_users', 'کل کاربران یکتا', 'primary', 'bi-people') +
            R.kpiCard('kActive', 'filter.active', 'فعال', 'success', 'bi-person-check') +
            R.kpiCard('kInactive', 'filter.inactive', 'غیرفعال', 'muted', 'bi-person-x') +
            R.kpiCard('kStudents', 'role.Student', 'دانشجو', 'secondary', 'bi-person-workspace') +
            R.kpiCard('kSupervisors', 'role.Supervisor', 'استاد', 'accent', 'bi-mortarboard') +
            R.kpiCard('kAdmins', 'role.Administrator', 'مدیر', 'warning', 'bi-shield-check') +
            R.kpiCard('kNew', 'reports.new_regs', 'ثبت‌نام در بازه', 'info', 'bi-person-plus') +
            R.kpiCard('kMemberships', 'reports.memberships', 'مجموع عضویت نقش‌ها', 'muted', 'bi-diagram-3');
        const setVal = (id, v) => { const el = document.getElementById(id); if (el) el.textContent = R.fn(v); };
        setVal('kTotal', total); setVal('kActive', active); setVal('kInactive', inactive);
        setVal('kStudents', students); setVal('kSupervisors', supervisors); setVal('kAdmins', admins);
        setVal('kNew', newRegs); setVal('kMemberships', memberships);

        // charts — theme aware
        const T = window.sasCharts ? window.sasCharts.theme() : null;
        R.chart('roleChart', {
            type: 'bar',
            data: {
                labels: [R.tr('role.Student', 'دانشجو'), R.tr('role.Supervisor', 'استاد'), R.tr('role.Administrator', 'مدیر')],
                datasets: [{
                    data: [students, supervisors, admins],
                    backgroundColor: [T ? T.primary : '#5546D9', T ? T.secondary : '#159F9C', T ? T.accent : '#D96389'],
                    borderRadius: 8, maxBarThickness: 56
                }]
            },
            options: { plugins: { legend: { display: false } } }
        });
        R.chart('statusChart', {
            type: 'doughnut',
            data: {
                labels: [R.tr('filter.active', 'فعال'), R.tr('filter.inactive', 'غیرفعال')],
                datasets: [{ data: [active, inactive], backgroundColor: [T ? T.success : '#299B69', T ? T.muted : '#DFE5EF'], borderWidth: 0 }]
            },
            options: { cutout: '62%' }
        });

        // registration trend: cumulative registrations per month (6 months)
        const {buckets:months,key}=R.periodBuckets(set.map(u=>u.createdAt),range);
        set.forEach(u=>{if(!u.createdAt)return;const m=months[key(u.createdAt)];if(m)m.count++;});
        R.chart('regTrendChart', {
            type: 'line',
            data: {
                labels: months.map(m => m.label),
                datasets: [{
                    label: R.tr('reports.registration_trend', 'روند ثبت‌نام'),
                    data: months.map(m => m.count),
                    borderColor: T ? T.primary : '#5546D9',
                    backgroundColor: (T ? T.primary : '#5546D9') + '33',
                    fill: true, tension: .35, pointRadius: 4
                }]
            }
        });

        // statistical table (§9.5) — unique counts + memberships
        R.renderTable('usersStatTable', [
            { label: () => R.tr('reports.stat_metric', 'شاخص'), render: r => '<strong>' + R.esc(r.name) + '</strong>' },
            { label: () => R.tr('reports.stat_value', 'مقدار'), render: r => R.fn(r.value) }
        ], [
            { name: R.tr('reports.total_users', 'کل حساب‌های یکتا'), value: total },
            { name: R.tr('reports.users_student', 'کاربران دارای نقش دانشجو'), value: students },
            { name: R.tr('reports.users_supervisor', 'کاربران دارای نقش استاد'), value: supervisors },
            { name: R.tr('reports.users_admin', 'کاربران دارای نقش مدیر'), value: admins },
            { name: R.tr('reports.memberships', 'مجموع عضویت در نقش‌ها'), value: memberships }
        ], 1, 10);

        // meta
        const chips = [];
        if (range.from || range.to) chips.push(R.tr('report.range', 'بازه') + ': ' +
            (range.from ? R.fdt(range.from) : '…') + ' ← ' + (range.to ? R.fdt(range.to) : '…'));
        if (status !== 'all') chips.push(R.tr('report.account_status', 'وضعیت') + ': ' + R.tr('filter.' + status, status));
        R.renderMeta('usersFilterSummary', 'usersCalcTime', chips, new Date());
    }

    R.bindFilters(FILTERS, render);
    render();
    if (window.i18n) window.i18n.onLangChange(render);
    if (window.sasCharts) window.sasCharts.onChange(render);
});
