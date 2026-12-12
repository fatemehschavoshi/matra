/**
 * i18n.js — Lightweight client-side i18n (no framework)
 * Requirement: Stage 5 (bilingual fa/en) + final i18n spec table:
 *   language switch must update — UI strings, page direction, fonts
 *   (Vazirmatn/Manrope), date format (jalali/gregorian), UI numbers
 *   (Persian/Latin digits), chart titles, validation, toasts, aria.
 *
 * Exposes window.i18n with:
 *   t(key, fallback?)          — translate key for the active language
 *   setLang(lang)              — 'fa' | 'en'; updates <html lang/dir>,
 *                                 persists to localStorage AND a cookie
 *                                 (sas_lang) so the SERVER can render the
 *                                 correct dir/bootstrap RTL variant on the
 *                                 next full load — fixes the LTR flash.
 *   getLang()                  — 'fa' | 'en'
 *   apply(root?)               — scan DOM for [data-i18n]/[data-i18n-attrs]
 *   applyDynamic(root?)        — alias of apply (for dynamically injected DOM)
 *   onLangChange(cb)           — callback fired on language change
 *   formatDate(d)              — fa: fa-IR (jalali) · en: en-GB (gregorian)
 *   formatDateTime(d)          — same, with time
 *   formatNumber(n)            — fa: Persian digits · en: Latin digits
 *   fontName()                 — 'Vazirmatn' | 'Manrope' (for Chart.js)
 *   isRTL()                    — boolean
 *
 * Cross-tab sync: listens to the window 'storage' event so other tabs
 * of the same site switch language together (spec: "سینک بین تب‌ها").
 */
(function (global) {
    'use strict';

    var STORAGE_KEY = 'sas_lang';
    var COOKIE_KEY = 'sas_lang';
    var COOKIE_MAX_AGE = 31536000; // 1 year
    var DEFAULT_LANG = 'fa';
    var RTL_LANGS = ['fa', 'ar', 'he', 'ur'];

    var listeners = [];

    // Bootstrap is served locally (5.3.9). The swap only flips the
    // rtl/ltr variant of the SAME local file — version and path are
    // preserved from whatever the server rendered.
    function swapBootstrapCss(lang) {
        var current = document.getElementById('sasBootstrapCss');
        var alt = document.getElementById('sasBootstrapAlt');
        if (!current || !alt) return;
        var rtl = lang === 'fa';
        [current, alt].forEach(function(link) {
            link.media = (link.href.indexOf('.rtl.') >= 0) === rtl ? 'all' : 'not all';
        });
    }
    function waitForCss(lang) {
        var links = [document.getElementById('sasBootstrapCss'), document.getElementById('sasBootstrapAlt')];
        var link = links.find(function(l) { return l && (l.href.indexOf('.rtl.') >= 0) === (lang === 'fa'); });
        if (!link || link.sheet) return Promise.resolve();
        return new Promise(function(resolve, reject) {
            link.addEventListener('load', resolve, {once:true});
            link.addEventListener('error', reject, {once:true});
            setTimeout(function(){ if (link.sheet) resolve(); else reject(new Error('Language stylesheet not loaded')); }, 2500);
        });
    }

    // ---------- cookies ----------
    // TWO cookies, no collision (bugfix "اول فارسی میشه بعد انگلیسی"):
    //   1. sas_lang = 'fa'|'en'      — read by our Razor L() helper + _BaseLayout
    //      to render the right dir/lang/Bootstrap variant on the server.
    //   2. .AspNetCore.Culture = 'c=en|uic=en' — the format ASP.NET Core's
    //      CookieRequestCultureProvider actually parses. Writing the RAW
    //      'en' into sas_lang collided with that provider: it failed to
    //      parse, fell back to DefaultRequestCulture (fa-IR) and the page
    //      first painted Persian, then i18n.js flipped it to English.
    function setCookie(name, value, maxAge) {
        try {
            document.cookie = name + '=' + encodeURIComponent(value) +
                '; path=/; max-age=' + maxAge + '; SameSite=Lax';
        } catch (e) { /* ignore */ }
    }

    function writeServerCookies(lang) {
        setCookie(COOKIE_KEY, lang, COOKIE_MAX_AGE);          // our raw value
        setCookie('.AspNetCore.Culture',                       // ASP.NET format
            'c=' + (lang === 'fa' ? 'fa-IR' : 'en-US') + '|uic=' + (lang === 'fa' ? 'fa-IR' : 'en-US'),
            COOKIE_MAX_AGE);
    }

    // ---------- core ----------
    function cookieLang() {
        try { var m = document.cookie.match(/(?:^|;\s*)sas_lang=(fa|en)(?:;|$)/); return m ? m[1] : null; } catch(e) { return null; }
    }
    var activeLang = document.documentElement.lang || DEFAULT_LANG;
    if (activeLang !== 'en' && activeLang !== 'fa') activeLang = DEFAULT_LANG;
    function getLang() { return activeLang; }
    function persistLang(lang) {
        writeServerCookies(lang);
        try { localStorage.setItem(STORAGE_KEY, lang); } catch(e) { /* cookie still works */ }
    }

    function t(key, fallback) {
        var lang = getLang();
        var dict = (global.SAS_TRANSLATIONS || {})[lang] || {};
        var parts = String(key || '').split('.');
        var cur = dict;
        for (var i = 0; i < parts.length; i++) {
            if (cur && Object.prototype.hasOwnProperty.call(cur, parts[i])) {
                cur = cur[parts[i]];
            } else {
                cur = null;
                break;
            }
        }
        if (typeof cur === 'string') return cur;
        if (dict && Object.prototype.hasOwnProperty.call(dict, key)) return dict[key];
        return fallback || key;
    }

    function isRTL() { return RTL_LANGS.indexOf(getLang()) >= 0; }

    function applyHtmlAttrs(lang) {
        var html = document.documentElement;
        var rtl = RTL_LANGS.indexOf(lang) >= 0;
        html.setAttribute('lang', lang);
        html.setAttribute('dir', rtl ? 'rtl' : 'ltr');
    }

    let switching=false;
    async function setLang(lang, opts) {
        if (lang !== 'fa' && lang !== 'en') return false;
        if (lang === activeLang || switching) return true;
        switching=true;
        // Credential/file inputs must never be copied into web storage. In those
        // cases translate in place, preserving the actual input elements.
        const inPlace=async()=>{
            document.documentElement.classList.add('sas-switching');
            try{await waitForCss(lang);activeLang=lang;persistLang(lang);applyHtmlAttrs(lang);swapBootstrapCss(lang);apply();refreshDocumentTitle();for(const cb of listeners){try{cb(lang);}catch(e){console.error('Language refresh',e);}}return true;}
            finally{document.documentElement.classList.remove('sas-switching');}
        };
        try{
            if(window.sasLanguageState?.sensitivePending())return await inPlace();
            try{await window.sasLanguageState?.save();}catch(e){console.warn('Could not snapshot view; preserving it in place',e);return await inPlace();}
            persistLang(lang);window.location.replace(window.location.href);return true;
        }finally{switching=false;}
    }

    // ---------- DOM translation ----------
    function apply(root) {
        root = root || document;
        var nodes = root.querySelectorAll('[data-i18n]');
        for (var i = 0; i < nodes.length; i++) {
            var n = nodes[i];
            var key = n.getAttribute('data-i18n');
            var val = t(key, null);
            if (val && val !== key) {
                if (n.tagName === 'INPUT' || n.tagName === 'TEXTAREA') {
                    if (n.getAttribute('data-i18n-attr') === 'placeholder') {
                        n.setAttribute('placeholder', val);
                    } else if (n.getAttribute('type') === 'submit' || n.getAttribute('type') === 'button') {
                        n.setAttribute('value', val);
                    } else {
                        n.setAttribute('placeholder', val);
                    }
                } else if (n.tagName === 'OPTION') {
                    n.textContent = val;
                } else {
                    if (n.children.length === 0) n.textContent = val;
                    else {
                        var textNodes = Array.from(n.childNodes).filter(function(x){ return x.nodeType === 3 && x.textContent.trim(); });
                        if (textNodes.length) { textNodes[0].textContent = ' ' + val + ' '; textNodes.slice(1).forEach(function(x){x.textContent = '';}); }
                    }
                }
            }
        }
        // Localize explicitly marked UI numbers, never user-entered content.
        root.querySelectorAll('[data-i18n-number]').forEach(function (node) {
            var value = node.getAttribute('data-i18n-number');
            if (value !== null && /^\d+$/.test(value)) node.textContent = formatNumber(value);
        });
        var attrNodes = root.querySelectorAll('[data-i18n-attrs]');
        for (var j = 0; j < attrNodes.length; j++) {
            var m = attrNodes[j];
            var specs = (m.getAttribute('data-i18n-attrs') || '').split(';');
            for (var k = 0; k < specs.length; k++) {
                var pair = specs[k].split('=');
                if (pair.length === 2) {
                    var attrName = pair[0].trim();
                    var keyName = pair[1].trim();
                    var v = t(keyName, null);
                    if (v && v !== keyName) m.setAttribute(attrName, v);
                }
            }
        }
    }

    // ---------- bilingual formatting helpers ----------
    function formatDate(d) {
        if (!d) return '';
        var date = (d instanceof Date) ? d : new Date(d);
        if (isNaN(date.getTime())) return '';
        return getLang() === 'fa'
            ? date.toLocaleDateString('fa-IR', { year: 'numeric', month: 'long', day: 'numeric' })
            : date.toLocaleDateString('en-GB', { year: 'numeric', month: 'short', day: 'numeric' });
    }

    function formatDateTime(d) {
        if (!d) return '';
        var date = (d instanceof Date) ? d : new Date(d);
        if (isNaN(date.getTime())) return '';
        return getLang() === 'fa'
            ? date.toLocaleString('fa-IR', { year: 'numeric', month: 'long', day: 'numeric', hour: '2-digit', minute: '2-digit' })
            : date.toLocaleString('en-GB', { year: 'numeric', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
    }

    function formatNumber(n) {
        if (n === null || n === undefined || isNaN(n)) return '';
        var num = Number(n);
        return getLang() === 'fa'
            ? num.toLocaleString('fa-IR')
            : num.toLocaleString('en-GB');
    }

    function fontName() { return getLang() === 'fa' ? 'Vazirmatn' : 'Manrope'; }

    // ---------- document title ----------
    function refreshDocumentTitle() {
        var meta = document.querySelector('meta[name="sas-title-key"]');
        if (!meta) return;
        var key = meta.getAttribute('content');
        if (!key) return;
        var text = t(key, null);
        if (!text || text === key) return;
        var brand = t('app.name', 'Matra');
        document.title = text + ' — ' + brand;
    }

    function onLangChange(cb) {
        if (typeof cb === 'function') listeners.push(cb);
    }

    // ---------- cross-tab sync ----------
    function bindStorageSync() {
        if (!window.addEventListener) return;
        window.addEventListener('storage', function (ev) {
            if (ev.key === STORAGE_KEY && ev.newValue) {
                var next = ev.newValue;
                if (next === getLang()) return; // already there
                if (next === 'fa' || next === 'en') {
                    // silent: do not re-write the cookie (the other tab already did)
                    setLang(next, { external: true });
                }
            }
        });
    }

    function init() {
        var lang = getLang();
        applyHtmlAttrs(lang);
        if (!cookieLang()) persistLang(lang);
        swapBootstrapCss(lang);
        bindStorageSync();
        function run() {
            apply();
            refreshDocumentTitle();
            document.documentElement.classList.remove('sas-localizing');
        }
        if (document.readyState === 'loading') {
            document.addEventListener('DOMContentLoaded', run);
        } else {
            run();
        }
    }

    global.i18n = {
        t: t,
        setLang: setLang,
        getLang: getLang,
        apply: apply,
        applyDynamic: apply,
        onLangChange: onLangChange,
        formatDate: formatDate,
        formatDateTime: formatDateTime,
        formatNumber: formatNumber,
        fontName: fontName,
        isRTL: isRTL,
        init: init
    };

    init();
})(window);
