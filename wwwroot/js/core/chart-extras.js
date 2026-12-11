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
        if(!el){el=document.createElement('div');el.id='matra-chart-tooltip';el.setAttribute('role','tooltip');document.body.append(el);}
        if(!tooltip.opacity){el.hidden=true;return;}
        el.replaceChildren();
        for(const title of tooltip.title||[]){const b=document.createElement('strong');b.textContent=title;el.append(b);}
        for(const body of tooltip.body||[]){const line=document.createElement('div');line.textContent=body.lines.join(' ');el.append(line);}
        el.hidden=false;const rect=chart.canvas.getBoundingClientRect();
        el.style.left=Math.max(8,Math.min(innerWidth-el.offsetWidth-8,rect.left+tooltip.caretX-el.offsetWidth/2))+'px';
        el.style.top=Math.max(8,rect.top+tooltip.caretY-el.offsetHeight-10)+'px';
        if(!chart.canvas.dataset.tipBound){chart.canvas.dataset.tipBound='1';chart.canvas.addEventListener('pointerleave',()=>el.hidden=true);}
    }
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

    global.sasChartExtras = {
        theme: theme,
        font: font,
        tooltip: tooltip,
        externalTooltip: externalTooltip,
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
