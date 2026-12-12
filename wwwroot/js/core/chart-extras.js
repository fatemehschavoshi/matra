/**
 * chart-extras.js — Shared MatDash-style chart behaviour (per the project
 * prompt §7 "Animated ApexCharts"):
 *   - smooth curves (tension 0.4) and gradient area fills;
 *   - rounded-top bar charts;
 *   - rich dark tooltip with bilingual numbers (ApexCharts look);
 *   - animated drawing 800-1200ms with easeOutQuart;
 *   - interactive legend (point style, bottom);
 *   - zoom/pan via the local chartjs-plugin-zoom (registered by pages),
 *     plus a small "reset zoom" chip that appears after zooming.
 * Everything is optional: charts keep working if only part is applied.
 */
(function (global) {
    'use strict';

    var REDUCE = global.matchMedia && global.matchMedia('(prefers-reduced-motion: reduce)').matches;

    function theme() {
        return global.sasCharts ? global.sasCharts.theme() : null;
    }
    function font() {
        return global.sasCharts ? global.sasCharts.font() : 'Vazirmatn';
    }
    function t(k, fb) { return global.i18n ? global.i18n.t(k, fb) : (fb || k); }
    function fn(n) {
        return global.i18n && global.i18n.formatNumber ? global.i18n.formatNumber(n) : String(n);
    }

    /* ---------- ApexCharts-style dark tooltip ---------- */
    function tooltip(extra) {
        var T = theme();
        var base = {
            enabled: false, external: externalTooltip,
            backgroundColor: 'rgba(20, 26, 33, 0.95)',
            titleColor: '#FFFFFF',
            bodyColor: '#E8EDF5',
            borderColor: T ? T.primary : '#635BFF',
            borderWidth: 1,
            padding: 12,
            cornerRadius: 10,
            caretSize: 6,
            displayColors: true,
            boxPadding: 4,
            usePointStyle: true,
            titleFont: { family: font(), size: 12, weight: 'bold' },
            bodyFont: { family: font(), size: 13 },
            rtl: !!(global.i18n && global.i18n.getLang && global.i18n.getLang() !== 'en')
        };
        if (extra) { for (var k in extra) base[k] = extra[k]; }
        return base;
    }

    function externalTooltip({chart,tooltip}) {
        let el=document.getElementById('matra-chart-tooltip');
        if(!el){el=document.createElement('div');el.id='matra-chart-tooltip';el.setAttribute('role','tooltip');el.hidden=true;document.body.append(el);}
        if(!tooltip.opacity){if(el._owner===chart)el.hidden=true;return;}
        el._owner=chart;el.dir=document.documentElement.dir||'ltr';el.replaceChildren();
        for(const title of tooltip.title||[]){const b=document.createElement('strong');b.textContent=title;el.append(b);}
        for(const point of tooltip.dataPoints||[]){const line=document.createElement('div');line.className='matra-tip-row';const marker=document.createElement('span');marker.className='matra-tip-dot';const color=point.dataset.borderColor||point.dataset.backgroundColor;if(typeof color==='string')marker.style.background=color;else if(Array.isArray(color)&&typeof color[point.dataIndex]==='string')marker.style.background=color[point.dataIndex];
            const metric=point.dataset.label||chart.canvas.closest('.stat-card,.kpi-card,.chart-card,.app-card')?.querySelector('.stat-label,.kpi-label,.chart-card-title,h3,h5')?.textContent.trim()||t('common.total','Total');
            const raw=typeof point.parsed==='number'?point.parsed:point.parsed?.[chart.options.indexAxis==='y'?'x':'y'];
            const unit=point.dataset.matraUnit|| (global.i18n?.getLang()==='en'?'count':'مورد');
            const text=document.createElement('span');text.textContent=metric+': '+fn(raw??point.raw)+' '+unit;line.append(marker,text);el.append(line);}
        if(!tooltip.dataPoints?.length)for(const body of tooltip.body||[]){const line=document.createElement('div');line.textContent=body.lines.join(' ');el.append(line);}
        el.hidden=false;const rect=chart.canvas.getBoundingClientRect(),x=rect.left+tooltip.caretX,y=rect.top+tooltip.caretY;
        el.style.left=Math.max(8,Math.min(innerWidth-el.offsetWidth-8,x-el.offsetWidth/2))+'px';
        const above=y-el.offsetHeight-10;el.style.top=Math.max(8,Math.min(innerHeight-el.offsetHeight-8,above>=8?above:y+12))+'px';
        if(!chart.canvas.dataset.tipBound){chart.canvas.dataset.tipBound='1';chart.canvas.addEventListener('pointerleave',()=>{if(el._owner?.canvas===chart.canvas)el.hidden=true;});}
    }
    function attachExport(canvas, chart) {
        const card=canvas.closest('.chart-card,.app-card,.matra-analysis-card');if(!card)return;
        let header=card.querySelector('.chart-card-header,.matra-analysis-head,.sas-chart-actions');
        if(!header){header=document.createElement('div');header.className='sas-chart-actions';canvas.parentElement.before(header);}
        if (!header.querySelector('.matra-chart-help')) {
            const title = card.querySelector('.chart-card-title,h3,h4,h5')?.textContent.trim();
            const note = header.querySelector('small,p')?.textContent.trim();
            if(title) header.append(guide([title,note].filter(Boolean).join(' — ')));
        }
        if(header.querySelector('[data-chart-export="'+canvas.id+'"]'))return;
        const b=document.createElement('button');b.type='button';b.className='btn btn-sm btn-outline-secondary sas-chart-download';b.dataset.chartExport=canvas.id;b.textContent=global.i18n?.getLang()==='en'?'Save chart':'ذخیره نمودار';
        b.onclick=()=>{const current=global.Chart.getChart(canvas);if(!current)return;const a=document.createElement('a');a.download='matra-'+(canvas.id||'chart')+'.png';a.href=current.toBase64Image();a.click();};header.append(b);
    }
    function bindDashboardExports(){if(!global.Chart)return;document.querySelectorAll('.chart-card canvas').forEach(canvas=>{const chart=global.Chart.getChart(canvas);if(chart)attachExport(canvas,chart);});}
    document.addEventListener('DOMContentLoaded',()=>{setTimeout(bindDashboardExports,750);setTimeout(bindDashboardExports,1800);});
    window.addEventListener('scroll',()=>{const el=document.getElementById('matra-chart-tooltip');if(el)el.hidden=true;},true);

    /* ---------- gradient area fill for line/area datasets ---------- */
    function areaGradient(ctx, hex, alphaTop, alphaBottom) {
        if (!ctx) return hex;
        var area = { top: 0, bottom: 0 };
        var h = Math.max(1, ctx.clientHeight || ctx.height || 320);
        area.top = 0; area.bottom = h;
        var g = ctx.getContext('2d').createLinearGradient(0, 0, 0, h);
        g.addColorStop(0, hexA(hex, alphaTop == null ? 0.32 : alphaTop));
        g.addColorStop(1, hexA(hex, alphaBottom == null ? 0.02 : alphaBottom));
        return g;
    }

    function hexA(hex, alpha) {
        var h = String(hex).replace('#', '');
        if (!/^[0-9A-Fa-f]{6}$/.test(h)) return 'rgba(99,91,255,' + alpha + ')';
        return 'rgba(' + parseInt(h.slice(0, 2), 16) + ',' + parseInt(h.slice(2, 4), 16) + ',' +
            parseInt(h.slice(4, 6), 16) + ',' + alpha + ')';
    }

    /* ---------- rounded-top bars (borderRadius per bar) ---------- */
    var ROUNDED_BARS = { borderRadius: 6, borderSkipped: 'bottom' };

    /* ---------- animated drawing (800-1200ms per prompt) ---------- */
    function animation(duration) {
        return REDUCE || document.documentElement.dataset.animations !== 'full' ? false : {
            duration: duration || 900,
            easing: 'easeOutQuart',
            delay: function (ctx) {
                // staggered per-dataset like ApexCharts animateGradually
                return ctx.datasetIndex * 120;
            }
        };
    }

    /* ---------- interactive legend (bottom, point style) ---------- */
    function legend() {
        var T = theme();
        return {
            position: 'bottom',
            labels: {
                font: { family: font(), size: 12 },
                color: T ? T.legend : '#526B7A',
                padding: 14,
                usePointStyle: true,
                pointStyle: 'circle',
                boxHeight: 7
            },
            onClick: function (e, legendItem, legend) {
                // interactive: click to toggle series (default Chart.js)
                var idx = legendItem.datasetIndex;
                var chart = legend.chart;
                if (['doughnut','pie','polarArea'].includes(chart.config.type) && Number.isInteger(legendItem.index)) chart.toggleDataVisibility(legendItem.index);
                else if (Number.isInteger(idx)) chart.setDatasetVisibility(idx, !chart.isDatasetVisible(idx));
                chart.update();
            }
        };
    }

    /* ---------- hover pointer cursor ---------- */
    function hoverCursor() {
        return function (evt, elems) {
            if (evt.native && evt.native.target) {
                evt.native.target.style.cursor = elems.length ? 'pointer' : 'default';
            }
        };
    }

    /* ---------- zoom/pan (requires the zoom plugin AND hammer.js) ----------
       chartjs-plugin-zoom 2.x needs Hammer for pinch/drag gestures; without
       it every chart.update() crashes (reports rendered empty). If either
       is missing we return null and callers skip zoom entirely. */
    function zoomAvailable() {
        return typeof global.ChartZoom !== 'undefined'
            && typeof global.Hammer !== 'undefined';
    }
    function zoomOpts() {
        if (!zoomAvailable()) return null;
        return {
            zoom: {
                wheel: { enabled: true, speed: 0.08 },
                pinch: { enabled: true },
                drag: { enabled: false },
                mode: 'x'
            },
            pan: {
                enabled: true,
                mode: 'x',
                modifierKey: null
            },
            limits: {
                x: { min: 'original', max: 'original' },
                y: { min: 'original', max: 'original' }
            }
        };
    }

    /* ---------- "reset zoom" chip that appears after zooming ---------- */
    function attachResetButton(canvas, chart) {
        if (!canvas || !chart) return;
        if (canvas.getAttribute('data-reset-chip') === 'on') return;
        canvas.setAttribute('data-reset-chip', 'on');
        var wrap = canvas.parentElement;
        if (!wrap) return;
        wrap.style.position = 'relative';
        var btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'btn btn-sm btn-soft-secondary sas-chart-reset';
        btn.style.cssText = 'position:absolute;top:8px;inset-inline-end:8px;z-index:2;display:none;font-size:0.75rem;padding:2px 10px;';
        btn.innerHTML = '<i class="bi bi-arrow-counterclockwise me-1"></i><span>' +
            t('chart.reset_zoom', 'بازنشانی بزرگ‌نمایی') + '</span>';
        btn.addEventListener('click', function () {
            if (chart.resetZoom) chart.resetZoom();
            btn.style.display = 'none';
        });
        wrap.appendChild(btn);
        // chartjs-plugin-zoom memoizes resolved options, so onZoom set after
        // init may not fire; a lightweight poll on the zoom level is used as
        // a deterministic fallback alongside the callback wiring below.
        var zp = (chart.options.plugins && chart.options.plugins.zoom) || null;
        if (zp) {
            zp.onZoom = function () { btn.style.display = ''; };
            zp.onPan = function () { btn.style.display = ''; };
        }
        if (typeof chart.isZoomedOrPanned === 'function') {
            var chipTimer = setInterval(function () {
                if (!chart.canvas || !chart.canvas.isConnected) { clearInterval(chipTimer); return; }
                var zoomed = false;
                try { zoomed = chart.isZoomedOrPanned(); } catch (e) { clearInterval(chipTimer); return; }
                btn.style.display = zoomed ? '' : 'none';
            }, 800);
        }
    }

    // Accessible contextual help: no expanding card or layout shift.
    let guideCounter = 0;
    function hoverHint(target, message) {
        const id = 'matra-context-tip-' + (++guideCounter);
        let tip = null;
        const hide = () => { if (tip) tip.remove(); tip = null; target.removeAttribute('aria-describedby'); };
        const show = () => {
            if (tip || !target.isConnected) return;
            tip = document.createElement('div'); tip.id = id; tip.className = 'matra-context-tip';
            tip.setAttribute('role', 'tooltip'); tip.textContent = message;
            document.body.append(tip); target.setAttribute('aria-describedby', id);
            const box = target.getBoundingClientRect(), width = tip.offsetWidth, height = tip.offsetHeight;
            tip.style.left = Math.max(8, Math.min(innerWidth - width - 8, box.left + box.width / 2 - width / 2)) + 'px';
            tip.style.top = Math.max(8, box.top >= height + 10 ? box.top - height - 8 : Math.min(innerHeight - height - 8, box.bottom + 8)) + 'px';
        };
        target.addEventListener('pointerenter', show); target.addEventListener('pointerleave', hide);
        target.addEventListener('focus', show); target.addEventListener('blur', hide);
        target.addEventListener('keydown', e => { if (e.key === 'Escape') hide(); });
        // Touch devices can focus the control; tapping elsewhere dismisses it.
        target.addEventListener('click', () => { if (matchMedia('(hover: none)').matches) show(); });
        return target;
    }
    function guide(message) {
        const b = document.createElement('button'); b.type = 'button'; b.className = 'matra-chart-help';
        b.setAttribute('aria-label', global.i18n?.getLang() === 'en' ? 'Chart information: ' + message : 'راهنمای نمودار: ' + message);
        const icon = document.createElement('i'); icon.className = 'bi bi-info-circle'; icon.setAttribute('aria-hidden','true'); b.append(icon);
        return hoverHint(b, message);
    }
    // Remove a detached tooltip when a chart/tab is replaced or the page scrolls.
    const clearHints = () => document.querySelectorAll('.matra-context-tip').forEach(t => {
        const owner = document.querySelector('[aria-describedby="'+t.id+'"]');
        if (owner) { owner.dispatchEvent(new Event('pointerleave')); } else t.remove();
    });
    global.addEventListener('scroll', clearHints, true); global.addEventListener('resize', clearHints);
    document.addEventListener('click', e => { if (!e.target.closest('.matra-chart-help,.matra-network-node')) clearHints(); });
    new MutationObserver(() => document.querySelectorAll('.matra-context-tip').forEach(t => {
        const owner = document.querySelector('[aria-describedby="'+t.id+'"]');
        if (!owner) t.remove(); else if (owner.closest('[hidden]')) owner.dispatchEvent(new Event('pointerleave'));
    })).observe(document.body, {childList:true,subtree:true,attributes:true,attributeFilter:['hidden']});

    global.sasChartExtras = {
        guide: guide,
        hoverHint: hoverHint,
        theme: theme,
        font: font,
        tooltip: tooltip,
        externalTooltip: externalTooltip,
        attachExport: attachExport,
        areaGradient: areaGradient,
        hexA: hexA,
        roundedBars: ROUNDED_BARS,
        animation: animation,
        legend: legend,
        hoverCursor: hoverCursor,
        zoomOpts: zoomOpts,
        attachResetButton: attachResetButton,
        reduceMotion: REDUCE
    };
})(window);
