/**
 * chart-theme.js — Shared Chart.js theme/language helpers.
 * Requirement: "تمام رنگ‌های نمودارها ... باید همراه با تغییر تم تغییر کنند"
 * + i18n spec table ("عناوین نمودارها" and fonts change with language).
 *
 * Usage:
 *   var T = window.sasCharts.theme();          // colors for current theme
 *   window.sasCharts.font();                   // 'Vazirmatn' | 'Manrope'
 *   window.sasCharts.onChange(rerenderCharts);  // fires on theme OR lang change
 */
(function (global) {
    'use strict';

    function cssVar(name, fallback) {
        try {
            var v = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
            return v || fallback;
        } catch (e) {
            return fallback;
        }
    }

    function hexToRgba(hex, alpha) {
        var h = String(hex).replace('#', '').trim();
        if (!/^[0-9A-Fa-f]{6}$/.test(h)) return 'rgba(124,143,172,' + alpha + ')';
        var r = parseInt(h.slice(0, 2), 16);
        var g = parseInt(h.slice(2, 4), 16);
        var b = parseInt(h.slice(4, 6), 16);
        return 'rgba(' + r + ',' + g + ',' + b + ',' + alpha + ')';
    }

    function theme() {
        return {
            primary: cssVar('--brand-primary', '#5546D9'),
            primaryRgb: cssVar('--brand-primary-rgb', '85, 70, 217'),
            secondary: cssVar('--brand-secondary', '#159F9C'),
            accent: cssVar('--brand-accent', '#D96389'),
            success: cssVar('--brand-success', '#299B69'),
            warning: cssVar('--brand-warning', '#D5A43C'),
            info: cssVar('--brand-info', '#429FC8'),
            danger: cssVar('--brand-danger', '#E5484D'),
            muted: cssVar('--border-color', '#DFE5EF'),        // "empty" donut slice
            tick: cssVar('--text-tertiary', '#7C8FAC'),
            legend: cssVar('--text-secondary', '#526B7A'),
            grid: hexToRgba(cssVar('--border-color', '#DFE5EF'), 0.65),
            tooltipBg: 'rgba(20, 26, 33, 0.92)',
            pointBorder: '#FFFFFF'
        };
    }

    function font() {
        return global.i18n && global.i18n.fontName ? global.i18n.fontName() : 'Vazirmatn';
    }

    var listeners = [];
    function onChange(cb) {
        if (typeof cb === 'function') listeners.push(cb);
    }

    function fire(reason) {
        for (var i = 0; i < listeners.length; i++) {
            try { listeners[i](reason); } catch (e) { console.error('chart-theme listener error', e); }
        }
        try {
            global.dispatchEvent(new CustomEvent('sas:charts-refresh', { detail: { reason: reason } }));
        } catch (e) { /* ignore */ }
    }

    function init() {
        // Theme attribute observer (settings.js swaps data-theme at runtime)
        try {
            var observer = new MutationObserver(function (mutations) {
                for (var i = 0; i < mutations.length; i++) {
                    var attr = mutations[i].attributeName;
                    if (attr === 'data-theme' || attr === 'data-bs-theme') {
                        fire('theme');
                        break;
                    }
                }
            });
            observer.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme', 'data-bs-theme'] });
        } catch (e) { /* very old browsers */ }

        if (global.i18n && global.i18n.onLangChange) {
            global.i18n.onLangChange(function () { fire('lang'); });
        }
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', init);
    } else {
        init();
    }

    global.sasCharts = {
        theme: theme,
        font: font,
        onChange: onChange,
        hexToRgba: hexToRgba
    };
})(window);
