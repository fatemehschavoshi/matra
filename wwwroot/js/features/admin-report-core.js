/**
 * admin-report-core.js — SHARED engine for the FOUR admin reports (P-33..P-36).
 * Requirement: FR-39 + Stage 17 §8 standard structure:
 *   breadcrumb · header · filters · filter summary · KPI cards · charts ·
 *   paginated stat table · calculation notes · last-calculated · empty state.
 *
 * Honest-math guarantees from the spec:
 *  - Users report: multi-role users count ONCE in unique totals (§9.2);
 *    role distribution uses a BAR chart, never a pie (overlap!).
 *  - Articles report: multi-category articles count once in the total; the
 *    category table counts relations (§10.2).
 *  - Studies report: completion % = Completed / TOTAL VALID only;
 *    historical studies excluded from numerator AND denominator (§11.2).
 *  - Collaboration report: each KPI uses ITS OWN date field (created /
 *    revoked / comment / grant / feedback dates — §12.4).
 */
'use strict';

const SasReport = (() => {
    function tr(k, fb) { return window.i18n ? window.i18n.t(k, fb) : (fb || k); }
    function fn(n) {
        if (n === null || n === undefined || isNaN(n)) return '0';
        return window.i18n && window.i18n.formatNumber ? window.i18n.formatNumber(n) : String(n);
    }
    function fdt(d) { return window.i18n && window.i18n.formatDateTime ? window.i18n.formatDateTime(d) : new Date(d).toLocaleString(); }
    function esc(s) {
        return String(s == null ? '' : s).replace(/[&<>"']/g, c =>
            ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    }

    // ---------- date-range helpers ----------
    function parseDay(val) {
        if (!val) return null;
        const d = new Date(val + 'T00:00:00');
        return isNaN(d.getTime()) ? null : d;
    }
    function dayEnd(val) {
        if (!val) return null;
        const d = new Date(val + 'T23:59:59.999');
        return isNaN(d.getTime()) ? null : d;
    }
    function inRange(dateStr, from, to) {
        if (!dateStr) return false;
        const t = new Date(dateStr).getTime();
        if (!Number.isFinite(t)) return false;
        if (from && t < from.getTime()) return false;
        if (to && t > to.getTime()) return false;
        return true;
    }
    function lastNDays(n) {
        const to = new Date(); to.setHours(23, 59, 59, 999);
        const from = new Date(); from.setDate(from.getDate() - (n - 1)); from.setHours(0, 0, 0, 0);
        return { from, to };
    }

    // Monthly buckets cover the actual selected range or data extent. Very long
    // intervals use grouped years to avoid creating thousands of chart points.
    function periodBuckets(dates, range) {
        const values=dates.filter(Boolean).map(x=>new Date(x)).filter(x=>Number.isFinite(x.getTime()));
        const now=new Date();
        const start=range.from|| (values.length?new Date(Math.min(...values.map(x=>x.getTime()))):new Date(now.getFullYear(),now.getMonth()-5,1));
        const end=range.to|| (values.length?new Date(Math.max(...values.map(x=>x.getTime()))):now);
        const first=start.getFullYear()*12+start.getMonth(),last=end.getFullYear()*12+end.getMonth();
        const span=Math.max(1,last-first+1);const step=span<=120?1:12*Math.ceil(span/120/12);
        const locale=window.i18n?.getLang()==='en'?'en-GB':'fa-IR';
        const key=date=>{const d=new Date(date);return Math.floor((d.getFullYear()*12+d.getMonth()-first)/step);};
        const buckets=[];
        for(let i=0;i<Math.ceil(span/step);i++){
            const n=first+i*step,d=new Date(Math.floor(n/12),n%12,1),lastMonth=Math.min(last,n+step-1),e=new Date(Math.floor(lastMonth/12),lastMonth%12,1);
            const label=x=>x.toLocaleDateString(locale,{month:'short',year:'numeric',calendar:'gregory'});
            buckets.push({key:i,label:step===1?label(d):label(d)+' – '+label(e),count:0,created:0,revoked:0});
        }
        return {buckets,key};
    }

    // ---------- shared UI scaffolding ----------
    function kpiCard(id, labelKey, fb, variant, icon) {
        const priority = /^(aTotal|aRange|kTotal|kActive|sTotal|sRate|cCreated|cActive)$/.test(id);
        return '<div class="col-6 col-md-4 ' + (priority ? 'col-xl-4' : 'col-xl-2') + '">' +
            '<div class="app-card report-kpi p-3 h-100 kpi-' + variant + (priority ? ' report-kpi-primary' : '') + '">' +
            '<div class="d-flex justify-content-between align-items-start">' +
            '<div><p class="kpi-label text-secondary small mb-1" data-i18n="' + labelKey + '">' + esc(tr(labelKey, fb)) + '</p>' +
            '<h4 class="fw-bold mb-0" id="' + id + '">0</h4></div>' +
            '<i class="bi ' + icon + ' report-kpi-icon"></i></div></div></div>';
    }

    function renderTable(containerId, columns, rows, page, pageSize) {
        const holder = document.getElementById(containerId);
        if (!holder) return;
        const totalPages = Math.max(1, Math.ceil(rows.length / pageSize));
        if (page > totalPages) page = totalPages;
        const slice = rows.slice((page - 1) * pageSize, page * pageSize);

        let html = '<div class="table-responsive"><table class="table table-hover align-middle mb-0"><thead><tr>';
        columns.forEach(c => { html += '<th>' + esc(typeof c.label === 'function' ? c.label() : c.label) + '</th>'; });
        html += '</tr></thead><tbody>';
        if (rows.length === 0) {
            html += '<tr><td colspan="' + columns.length + '" class="text-center py-5 text-secondary">' + esc(tr('report.empty', 'داده‌ای برای نمایش وجود ندارد.')) + '</td></tr>';
        } else {
            slice.forEach(row => {
                html += '<tr>';
                columns.forEach(c => { html += '<td>' + (c.render ? c.render(row) : esc(row[c.key])) + '</td>'; });
                html += '</tr>';
            });
        }
        html += '</tbody></table></div>';

        // pagination
        if (totalPages > 1) {
            html += '<nav class="d-flex justify-content-center pt-3"><ul class="pagination pagination-sm mb-0">';
            html += '<li class="page-item' + (page <= 1 ? ' disabled' : '') + '"><a class="page-link" href="#" data-rp="' + (page - 1) + '">&laquo;</a></li>';
            for (let i = 1; i <= totalPages; i++) {
                html += '<li class="page-item' + (i === page ? ' active' : '') + '"><a class="page-link" href="#" data-rp="' + i + '">' + fn(i) + '</a></li>';
            }
            html += '<li class="page-item' + (page >= totalPages ? ' disabled' : '') + '"><a class="page-link" href="#" data-rp="' + (page + 1) + '">&raquo;</a></li>';
            html += '</ul></nav>';
        }
        holder.innerHTML = html;
        const tools=document.createElement('div');tools.className='report-export-actions d-flex gap-2 flex-wrap justify-content-end mb-3';
        const csv=document.createElement('button');csv.type='button';csv.className='btn btn-sm btn-outline-primary';csv.textContent=tr('report.export','دریافت CSV');
        const print=document.createElement('button');print.type='button';print.className='btn btn-sm btn-outline-secondary';print.textContent=tr('report.print','چاپ گزارش');
        function textValue(col,row){if(!col.render)return row[col.key];const tmp=document.createElement('div');tmp.innerHTML=col.render(row);return tmp.textContent;}
        function cell(value){let v=String(value??'');if(/^[\s]*[=+@-]/.test(v))v="'"+v;return '"'+v.replace(/"/g,'""')+'"';}
        csv.addEventListener('click',()=>{
            const lines=[cell(document.querySelector("h1")?.textContent || document.title),cell(Array.from(document.querySelectorAll("[id$=FilterSummary]")).map(e=>e.textContent.trim()).join(" ")),cell(new Date().toISOString()),columns.map(c=>cell(typeof c.label==='function'?c.label():c.label)).join(','),...rows.map(row=>columns.map(c=>cell(textValue(c,row))).join(','))];
            const blob=new Blob(['\ufeff'+lines.join('\r\n')],{type:'text/csv;charset=utf-8'});const url=URL.createObjectURL(blob);const a=document.createElement('a');a.href=url;a.download='matra-'+containerId.replace(/StatTable$/, '')+'-'+new Date().toISOString().slice(0,10)+'.csv';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
        });
        print.addEventListener('click',()=>{
            const section=document.createElement('section');section.className='sas-print-report';
            const h=document.createElement('h1');h.textContent=document.querySelector('h1')?.textContent||document.title;section.append(h);
            const meta=document.createElement('p');meta.textContent=Array.from(document.querySelectorAll('[id$=FilterSummary],[id$=CalcTime]')).map(e=>e.textContent.trim()).join(' · ');section.append(meta);
            const table=document.createElement('table');table.className='table';const head=table.createTHead().insertRow();columns.forEach(c=>{const th=document.createElement('th');th.textContent=typeof c.label==='function'?c.label():c.label;head.append(th);});const body=table.createTBody();rows.forEach(row=>{const tr=body.insertRow();columns.forEach(c=>{tr.insertCell().textContent=textValue(c,row);});});section.append(table);document.body.append(section);
            const cleanup=()=>section.remove();window.addEventListener('afterprint',cleanup,{once:true});window.print();cleanup();
        });tools.append(csv,print);holder.prepend(tools);
        holder.querySelectorAll('a[data-rp]').forEach(a => {
            a.addEventListener('click', e => {
                e.preventDefault();
                const p = parseInt(a.getAttribute('data-rp'), 10);
                if (p >= 1 && p <= totalPages) holder._renderPage(p);
            });
        });
        holder._renderPage = (p) => renderTable(containerId, columns, rows, p, pageSize);
    }

    // ---------- chart factory (theme aware, re-render safe, interactive) ----------
    function chart(canvasId, config) {
        const ctx = document.getElementById(canvasId);
        if (!ctx || !window.Chart) return;
        const existing = window.Chart.getChart ? window.Chart.getChart(ctx) : null;
        if (existing) existing.destroy();
        const T = window.sasCharts ? window.sasCharts.theme() : null;
        const font = window.sasCharts ? window.sasCharts.font() : 'Vazirmatn';
        const X = window.sasChartExtras || null;
        config.options = config.options || {};
        config.options.responsive = true;
        config.options.maintainAspectRatio = false;
        config.options.plugins = config.options.plugins || {};
        config.options.plugins.legend = config.options.plugins.legend || {
            position: 'bottom',
            labels: { font: { family: font, size: 11 }, color: T ? T.legend : '#526B7A', usePointStyle: true, padding: 12 }
        };
        // rich interactive tooltip with bilingual number formatting
        config.options.plugins.tooltip = X ? X.tooltip({
            callbacks: {
                label: function (c) {
                    var v = (c.parsed && c.parsed.y !== undefined) ? c.parsed.y : c.parsed;
                    return ' ' + (c.dataset.label || c.label || '') + ': ' + fn(v);
                }
            }
        }) : config.options.plugins.tooltip;
        // hover cursor + highlight on bar/line charts
        config.options.onHover = X ? X.hoverCursor() : function (evt, elems) {
            if (evt.native && evt.native.target) {
                evt.native.target.style.cursor = elems.length ? 'pointer' : 'default';
            }
        };
        // animated drawing 800-1200ms (ApexCharts-like) + interactive legend
        config.options.animation = X ? X.animation(900) : { duration: 900, easing: 'easeOutQuart' };
        if (X) config.options.plugins.legend = { ...X.legend(), ...config.options.plugins.legend };
        // rounded-top bars for bar charts (prompt §7.1)
        if (config.type === 'bar' || config.type === 'histogram') {
            config.data.datasets.forEach(function (ds) {
                if (X && !ds.borderRadius) {
                    for (var k in X.roundedBars) ds[k] = X.roundedBars[k];
                }
            });
        }
        // smooth area gradient for line charts
        if (config.type === 'line' && X) {
            config.data.datasets.forEach(function (ds) {
                ds.tension = ds.tension == null ? 0.4 : ds.tension;
                if (ds.fill !== false) {
                    ds.backgroundColor = X.areaGradient(ctx,
                        (typeof ds.borderColor === 'string' ? ds.borderColor : (T ? T.primary : '#635BFF')));
                }
            });
        }
        ctx.setAttribute('role','img');
        ctx.setAttribute('aria-label',config.data.labels.map((label,i)=>String(label)+': '+config.data.datasets.map(ds=>(ds.label?ds.label+' ': '')+fn(ds.data[i])).join(', ')).join('; '));
        const holder=ctx.closest('.chart-card');if(holder&&!holder.querySelector('.matra-chart-help')){const h=document.createElement('details');h.className='matra-chart-help';const sum=document.createElement('summary');sum.textContent=window.i18n?.getLang()==='en'?'ⓘ Chart guide':'ⓘ راهنمای نمودار';const desc=document.createElement('p');desc.className='mb-0';const title=holder.querySelector('.chart-card-title')?.textContent.trim()||'';const note=holder.querySelector('.chart-card-header small')?.textContent.trim()||'';desc.textContent=[title,note,window.i18n?.getLang()==='en'?'Values use the selected report filters; see calculation notes below for counting rules.':'مقادیر از فیلترهای همین گزارش پیروی می‌کنند؛ قواعد شمارش در توضیح محاسبات پایین گزارش آمده است.'].filter(Boolean).join(' — ');h.append(sum,desc);holder.querySelector('.chart-card-header')?.append(h);}
        const ch = new window.Chart(ctx, config);
        if(X)X.attachExport(ctx,ch);
        // zoom/pan for cartesian charts + reset chip (needs zoom+hammer)
        if (X && ch.options.scales) {
            var zopts = X.zoomOpts();
            if (zopts) {
                ch.options.plugins.zoom = zopts;
                ch.update();
                X.attachResetButton(ctx, ch);
            }
        }
        return ch;
    }

    // ---------- standard filter bar (date range + quick ranges + custom select) ----------
    function bindFilters(rootId, onApply) {
        const root = document.getElementById(rootId);
        if (!root) return;
        window.sasLanguageState?.restore(root);
        const fromEl = root.querySelector('[data-rf="from"]');
        const toEl = root.querySelector('[data-rf="to"]');
        const saved=window.sasLanguageState?.takeExtra('report:'+rootId);
        if(saved)root.querySelectorAll('input[data-rf],select[data-rf]').forEach(el=>{if(Object.hasOwn(saved,el.dataset.rf)&&(el.tagName!=='SELECT'||[...el.options].some(o=>o.value===saved[el.dataset.rf])))el.value=saved[el.dataset.rf];});
        window.sasLanguageState?.register('report:'+rootId,()=>Object.fromEntries([...root.querySelectorAll('input[data-rf],select[data-rf]')].map(el=>[el.dataset.rf,el.value])));

        root.querySelectorAll('[data-rquick]').forEach(btn => {
            btn.addEventListener('click', () => {
                const q = btn.getAttribute('data-rquick');
                if (q === 'all') { fromEl.value = ''; toEl.value = ''; }
                else if (q === 'today') { const t = new Date().toISOString().slice(0, 10); fromEl.value = t; toEl.value = t; }
                else { const r = lastNDays(parseInt(q, 10)); fromEl.value = r.from.toISOString().slice(0, 10); toEl.value = r.to.toISOString().slice(0, 10); }
                onApply();
            });
        });
        root.querySelector('[data-rf="apply"]')?.addEventListener('click', () => {
            const f = parseDay(fromEl.value), t = dayEnd(toEl.value);
            if (f && t && f > t) {
                if (window.sasToast) window.sasToast({ type: 'warning', message: tr('report.range_invalid', 'بازه تاریخ نامعتبر است: شروع پس از پایان.') });
                return;
            }
            onApply();
        });
        root.querySelector('[data-rf="reset"]')?.addEventListener('click', () => {
            fromEl.value = ''; toEl.value = '';
            root.querySelectorAll('select[data-rf]').forEach(s => { s.value = s.querySelector('option:first-child').value; });
            onApply();
        });
        root.querySelectorAll('select[data-rf]').forEach(s => s.addEventListener('change', ()=>{const f=parseDay(fromEl.value),t=dayEnd(toEl.value);if(f&&t&&f>t){window.sasToast?.({type:'warning',message:tr('report.range_invalid','Invalid date range')});return;}onApply();}));
    }

    function getRange(rootId) {
        const root = document.getElementById(rootId);
        if (!root) return { from: null, to: null };
        return { from: parseDay(root.querySelector('[data-rf="from"]').value), to: dayEnd(root.querySelector('[data-rf="to"]').value) };
    }

    function getSelect(rootId, name) {
        const root = document.getElementById(rootId);
        const el = root ? root.querySelector('select[data-rf="' + name + '"]') : null;
        return el ? el.value : null;
    }

    // filter summary chips + last calculated stamp
    function renderMeta(summaryId, calcId, chips, calcTime) {
        const s = document.getElementById(summaryId);
        if (s) {
            s.innerHTML = chips.length
                ? chips.map(c => '<span class="badge status-badge-primary">' + esc(c) + '</span>').join(' ')
                : '<span class="badge status-badge-neutral">' + esc(tr('report.no_filter', 'بدون فیلتر (همه زمان‌ها)')) + '</span>';
        }
        const c = document.getElementById(calcId);
        if (c) c.textContent = tr('report.last_calculated', 'آخرین محاسبه') + ': ' + fdt(calcTime);
    }

    return { tr, fn, fdt, esc, inRange, lastNDays, periodBuckets, kpiCard, renderTable, chart, bindFilters, getRange, getSelect, renderMeta };
})();
window.SasReport = SasReport;
