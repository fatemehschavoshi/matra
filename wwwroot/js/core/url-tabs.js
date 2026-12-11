/**
 * url-tabs.js — keeps the active tab in the URL (issue 4, Stage 12:
 * "?tab=summary" so refresh/back/restore preserve the active tab).
 *
 * Works with any [data-tab] button:
 *   1. on load: read ?tab= and activate that tab
 *   2. on click: replaceState so the URL carries ?tab=…
 *   3. on popstate: re-activate the tab from the URL
 *
 * Supports BOTH tab styles used in the project:
 *   • Bootstrap pills with data-bs-target (Studies workspace) — activates
 *     via .tab('show')
 *   • plain custom tabs (Sharing/Articles) — dispatches a custom event
 *     after clicking, the page's own handler then updates the panels.
 * The page keeps its own showTab logic; this only syncs URL ↔ clicks.
 */
(function (global) {
    'use strict';

    function qs(name) {
        return new URLSearchParams(global.location.search).get(name);
    }

    function findBtn(name) {
        return document.querySelector('[data-tab="' + name + '"]');
    }

    function activate(name) {
        var btn = findBtn(name);
        if (!btn) return false;
        // Bootstrap-styled tab (has data-bs-target) → let BS switch it
        if (btn.hasAttribute('data-bs-target') && global.bootstrap) {
            var tab = global.bootstrap.Tab.getInstance(btn) || new global.bootstrap.Tab(btn);
            tab.show();
            return true;
        }
        // Plain custom tab → click it (page handler toggles panels)
        btn.click();
        return true;
    }

    function setUrl(name) {
        var url = new URL(global.location.href);
        if (name) url.searchParams.set('tab', name);
        else url.searchParams.delete('tab');
        global.history.replaceState({ tab: name }, '', url);
    }

    global.addEventListener('DOMContentLoaded', function () {
        // 1) initial activation from ?tab=
        var initial = qs('tab');
        if (initial) activate(initial);

        // 2) click → URL (capture phase so it also catches delegated clicks)
        document.addEventListener('click', function (e) {
            var btn = e.target.closest ? e.target.closest('[data-tab]') : null;
            if (btn) setUrl(btn.getAttribute('data-tab'));
        }, true);

        // 3) back/forward → re-activate
        global.addEventListener('popstate', function () {
            var name = qs('tab');
            if (name) activate(name);
        });
    });
})(window);
