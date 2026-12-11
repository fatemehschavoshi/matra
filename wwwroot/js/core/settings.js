/**
 * settings.js — Personalization manager (8 themes + system mode,
 * font size, sidebar position, language proxy).
 * Requirement: Task 6 + final customization spec:
 *   Themes: Classic Light · Soft Lavender · Warm Ivory (light)
 *          Midnight · Graphite · Deep Ocean · Dark Violet (dark)
 *          AMOLED Black (pure black) + System Default (follows OS).
 *   Sidebar position is PHYSICAL (right/left) and independent of language.
 *
 * Storage keys: sas_theme, sas_accent, sas_font_size, sas_sidebar_pos
 * Legacy values 'light'/'dark' are mapped to classic/midnight.
 *
 * Exposes window.settings with:
 *   applyAll() · setTheme(t) · setFontSize(s)
 *   setSidebarPos(p) · setLang(lang) · reset() · getCurrent()
 */
(function (global) {
    'use strict';

    var KEYS = {
        theme: 'sas_theme',
        accent: 'sas_accent',
        font: 'sas_font_size',
        sidebar: 'sas_sidebar_pos',
        sidebarMode: 'sas_sidebar_mode',
        animations: 'sas_animations'
    };

    var THEMES = ['classic', 'lavender', 'ivory', 'midnight', 'graphite', 'ocean', 'violet', 'amoled'];
    var LIGHT_THEMES = ['classic', 'lavender', 'ivory'];

    // Map legacy stored values onto the new theme set
    function normalizeTheme(v) {
        if (v === 'light') return 'classic';
        if (v === 'dark') return 'midnight';
        if (THEMES.indexOf(v) >= 0) return v;
        return 'classic';
    }

    function getPref(key, def) {
        var v = localStorage.getItem(key);
        return (v === null || v === '') ? def : v;
    }

    function setPref(key, val) {
        localStorage.setItem(key, val);
    }

    function resolveSystemTheme() {
        return (window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches)
            ? 'dark' : 'light';
    }

    // Resolve a stored preference ('system' or concrete) into a concrete
    // theme name + the bootstrap light/dark family.
    function resolveTheme(pref) {
        pref = normalizeTheme(pref);
        if (pref === 'system') {
            return resolveSystemTheme() === 'dark' ? 'midnight' : 'classic';
        }
        return pref;
    }

    function applyTheme(pref) {
        pref = normalizeTheme(pref);
        var concrete = resolveTheme(pref);
        var family = LIGHT_THEMES.indexOf(concrete) >= 0 ? 'light' : 'dark';
        var root = document.documentElement;
        root.setAttribute('data-theme', concrete);
        root.setAttribute('data-bs-theme', family);
        setPref(KEYS.theme, pref);
        ensureSystemListener(pref);
    }

    var systemListenerBound = false;
    function ensureSystemListener(pref) {
        if (pref !== 'system') return;
        if (systemListenerBound) return;
        if (!window.matchMedia) return;
        var mq = window.matchMedia('(prefers-color-scheme: dark)');
        var handler = function (e) {
            if (normalizeTheme(getPref(KEYS.theme, 'classic')) === 'system') {
                var concrete = e.matches ? 'midnight' : 'classic';
                document.documentElement.setAttribute('data-theme', concrete);
                document.documentElement.setAttribute('data-bs-theme', e.matches ? 'dark' : 'light');
            }
        };
        if (mq.addEventListener) mq.addEventListener('change', handler);
        else if (mq.addListener) mq.addListener(handler);
        systemListenerBound = true;
    }

    function applyFontSize(size) {
        document.documentElement.setAttribute('data-font-size', size);
        setPref(KEYS.font, size);
    }

    function applySidebarPos(pos) {
        pos=pos==='left'?'left':'right';
        document.documentElement.setAttribute('data-sidebar-pos', pos);
        setPref(KEYS.sidebar, pos);
    }

    function applySidebarMode(mode) {
        // 'full' | 'mini' | 'hidden' — CSS reads data-sidebar-mode on <html>
        var m = ['full', 'mini'].indexOf(mode) >= 0 ? mode : 'full';
        document.documentElement.setAttribute('data-sidebar-mode', m);
        setPref(KEYS.sidebarMode,m);
    }

    function applyAnimations(level) {
        // 'full' | 'reduced' | 'off' — CSS reads data-animations on <html>;
        // 'reduced' halves durations, 'off' disables decorative motion.
        var lvl = ['full', 'reduced', 'off'].indexOf(level) >= 0 ? level : 'full';
        document.documentElement.setAttribute('data-animations', lvl);
    }

    function applyAll() {
        applyTheme(getPref(KEYS.theme, 'classic'));
        localStorage.removeItem(KEYS.accent);
        applyFontSize(getPref(KEYS.font, 'md'));
        applySidebarPos(getPref(KEYS.sidebar, document.documentElement.dir==='rtl'?'right':'left')); 
        applySidebarMode(getPref(KEYS.sidebarMode, 'full'));
        applyAnimations(getPref(KEYS.animations, 'full'));
    }

    function setSidebarMode(m) {
        localStorage.setItem(KEYS.sidebarMode, m);
        applySidebarMode(m);
    }

    function setAnimations(a) {
        localStorage.setItem(KEYS.animations, a);
        applyAnimations(a);
    }

    function setTheme(t) { applyTheme(t); }
    function setFontSize(s) { applyFontSize(s); }
    function setSidebarPos(p) { applySidebarPos(p); }
    function setLang(lang) { if (global.i18n) global.i18n.setLang(lang); }

    function reset() {
        localStorage.removeItem(KEYS.theme);
        localStorage.removeItem(KEYS.accent);
        localStorage.removeItem(KEYS.font);
        localStorage.removeItem(KEYS.sidebar);
        localStorage.removeItem(KEYS.sidebarMode);
        localStorage.removeItem(KEYS.animations);
        document.documentElement.removeAttribute('data-sidebar-mode');
        document.documentElement.removeAttribute('data-animations');
        var root = document.documentElement;
        ['--brand-primary', '--brand-primary-rgb', '--brand-primary-dark',
         '--brand-primary-light', '--brand-primary-soft', '--gradient-primary'
        ].forEach(function (prop) { root.style.removeProperty(prop); });
        root.removeAttribute('data-theme');
        applyAll();
        // Appearance reset must not change the user's chosen language.
    }


    function getThemes() {
        return THEMES.slice();
    }

    function getCurrent() {
        return {
            theme: normalizeTheme(getPref(KEYS.theme, 'classic')),
            
            fontSize: getPref(KEYS.font, 'md'),
            sidebarPos: getPref(KEYS.sidebar, document.documentElement.dir==='rtl'?'right':'left'),
            sidebarMode: getPref(KEYS.sidebarMode, 'full'),
            animations: getPref(KEYS.animations, 'full'),
            lang: (global.i18n ? global.i18n.getLang() : 'fa')
        };
    }

    function init() {
        applyAll();
    }

    global.settings = {
        applyAll: applyAll,
        setTheme: setTheme,
        
        setFontSize: setFontSize,
        setSidebarPos: setSidebarPos,
        setSidebarMode: setSidebarMode,
        setAnimations: setAnimations,
        setLang: setLang,
        reset: reset,
        getCurrent: getCurrent,
        
        getThemes: getThemes,
        
        KEYS: KEYS,
        init: init
    };

    // Apply before paint
    init();
})(window);
