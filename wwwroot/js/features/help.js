/**
 * help.js — Help Center (P-03): 8 sections from public-content.json
 * (guides array), anchors (#articles, #studies, …), search over section
 * titles + step text only (spec §4.2: "جستجو فقط در عناوین و متن آموزش‌های عمومی").
 */
(function () {
    'use strict';

    function t(k, fb) { return window.i18n ? window.i18n.t(k, fb) : (fb || k); }
    function fn(n) { return window.i18n && window.i18n.formatNumber ? window.i18n.formatNumber(n) : String(n); }
    function esc(s) {
        return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;')
            .replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
    }
    function view(g) {
        var lang = window.i18n ? window.i18n.getLang() : 'fa';
        if (lang === 'en' && g.en) return { title: g.en.title, steps: g.en.steps };
        return { title: g.title, steps: g.steps };
    }

    function initHelp() {
        var root = document.getElementById('helpRoot');
        if (!root) return;
        var content = null;
        var search = '';

        var ICONS = {
            articles: 'bi-journal-text', studies: 'bi-list-check', summary: 'bi-pencil-square',
            notes: 'bi-sticky', sharing: 'bi-share', review: 'bi-clipboard-check',
            pdf: 'bi-file-earmark-pdf', settings: 'bi-gear'
        };

        // entry links per section (guest → login redirect happens server-side)
        var LINKS = {
            articles: '/researcher/articles', studies: '/researcher/studies',
            summary: '/researcher/studies', notes: '/researcher/studies',
            sharing: '/researcher/sharing', review: '/researcher/reviewgrants',
            pdf: '/researcher/articles'
        };

        function render() {
            if (!content) return;
            var guides = content.guides || [];
            var items = guides.filter(function (g) {
                if (!search) return true;
                var v = view(g);
                return (v.title + ' ' + v.steps.join(' ')).toLowerCase().indexOf(search.toLowerCase()) >= 0;
            });

            var toc = document.getElementById('helpToc');
            var holder = document.getElementById('helpSections');
            var empty = document.getElementById('helpEmpty');
            toc.innerHTML = '';
            holder.innerHTML = '';

            if (items.length === 0) { empty.style.display = ''; return; }
            empty.style.display = 'none';

            items.forEach(function (g, i) {
                var v = view(g);
                var li = document.createElement('li');
                li.innerHTML = '<a href="#' + g.id + '">' + esc(v.title) + '</a>';
                toc.appendChild(li);

                var card = document.createElement('div');
                card.className = 'app-card p-4 mb-4';
                card.id = g.id;
                card.innerHTML =
                    '<div class="d-flex justify-content-between align-items-start flex-wrap gap-2 mb-3">' +
                        '<div class="d-flex align-items-center gap-2">' +
                            '<i class="bi ' + (ICONS[g.id] || 'bi-lifebuoy') + ' fs-4 text-brand-primary"></i>' +
                            '<h5 class="fw-bold mb-0">' + esc(v.title) + '</h5>' +
                        '</div>' +
                    '</div>' +
                    '<ol class="mb-3">' + v.steps.map(function (s) { return '<li class="text-secondary">' + esc(s) + '</li>'; }).join('') + '</ol>' +
                    '<div class="d-flex justify-content-between align-items-center flex-wrap gap-2">' +
                        
                        (g.id === 'settings'
                            ? '<button type="button" data-help-settings class="btn btn-sm btn-outline-primary">' + esc(t('help.enter_feature', 'ورود به این بخش')) + ' <i class="bi bi-gear"></i></button>'
                            : '<a href="' + (LINKS[g.id] || '/researcher/dashboard') + '" class="btn btn-sm btn-outline-primary">' +
                              esc(t('help.enter_feature', 'ورود به این بخش')) + ' <i class="bi ' + (window.i18n?.getLang() === 'en' ? 'bi-arrow-right' : 'bi-arrow-left') + '"></i></a>') +
                    '</div>';
                holder.appendChild(card);
            });
        }

        root.addEventListener('click', function (event) {
            if (event.target.closest('[data-help-settings]')) document.getElementById('sasSettingsGear')?.click();
        });

        var input = document.getElementById('helpSearch');
        var debounce = null;
        if (input) {
            input.addEventListener('input', function () {
                clearTimeout(debounce);
                var v = input.value;
                debounce = setTimeout(function () { search = v.trim(); render(); }, 150);
            });
        }

        if (window.i18n) window.i18n.onLangChange(render);

        fetch('/data/content/public-content.json')
            .then(function (r) { return r.ok ? r.json() : null; })
            .then(function (c) {
                content = c;
                render();
                // deep link (#articles etc.)
                if (window.location.hash) {
                    var target = document.querySelector(window.location.hash);
                    if (target) target.scrollIntoView({ behavior: 'smooth', block: 'start' });
                }
            })
            .catch(function () { });
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', initHelp);
    } else {
        initHelp();
    }
})();
