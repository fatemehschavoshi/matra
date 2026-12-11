/**
 * faq.js — FAQ page (P-04) + reusable FAQ rendering.
 * Content comes from public-content.json (faqs + faqsCategories).
 * 20 fixed questions / 8 categories + search + accordion + counter.
 */
(function () {
    'use strict';

    var CAT_ORDER = ['account', 'articles', 'study', 'summary', 'sharing', 'review', 'pdf', 'privacy'];

    function t(k, fb) { return window.i18n ? window.i18n.t(k, fb) : (fb || k); }
    function fn(n) { return window.i18n && window.i18n.formatNumber ? window.i18n.formatNumber(n) : String(n); }
    function esc(s) {
        return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;')
            .replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
    }
    function view(item) {
        var lang = window.i18n ? window.i18n.getLang() : 'fa';
        if (lang === 'en' && item.en) return { q: item.en.q, a: item.en.a };
        return { q: item.q, a: item.a };
    }
    function catLabel(id) { return t('faq.cat.' + id, id); }

    function initFaqPage() {
        var root = document.getElementById('faqRoot');
        if (!root) return;
        var state = { search: '', category: 'all' };
        var content = null;

        function fetchAndRender() {
            fetch('/data/content/public-content.json')
                .then(function (r) { return r.ok ? r.json() : null; })
                .then(function (c) {
                    content = c;
                    renderChips();
                    render();
                })
                .catch(function () { /* leave the empty state */ });
        }

        function renderChips() {
            var holder = document.getElementById('faqCategories');
            if (!holder) return;
            holder.innerHTML = '';
            var all = document.createElement('button');
            all.type = 'button';
            all.className = 'btn btn-sm ' + (state.category === 'all' ? 'btn-primary' : 'btn-outline-secondary');
            all.textContent = t('blog.cat_all', 'همه');
            all.addEventListener('click', function () { state.category = 'all'; renderChips(); render(); });
            holder.appendChild(all);
            CAT_ORDER.forEach(function (id) {
                var b = document.createElement('button');
                b.type = 'button';
                b.className = 'btn btn-sm ' + (state.category === id ? 'btn-primary' : 'btn-outline-secondary');
                b.textContent = catLabel(id);
                b.addEventListener('click', function () { state.category = id; renderChips(); render(); });
                holder.appendChild(b);
            });
        }

        function render() {
            if (!content) return;
            var items = (content.faqs || []).filter(function (f) {
                if (state.category !== 'all' && f.category !== state.category) return false;
                if (!state.search) return true;
                var v = view(f);
                var q = state.search.toLowerCase();
                return (v.q + ' ' + v.a).toLowerCase().indexOf(q) >= 0;
            });

            document.getElementById('faqCount').textContent = fn(items.length) + ' ' + t('faq.count_unit', 'سوال');
            var acc = document.getElementById('faqAccordion');
            var empty = document.getElementById('faqEmpty');
            acc.innerHTML = '';
            if (items.length === 0) { empty.style.display = ''; return; }
            empty.style.display = 'none';

            items.forEach(function (f, i) {
                var v = view(f);
                var el = document.createElement('div');
                el.className = 'accordion-item';
                el.innerHTML =
                    '<h2 class="accordion-header">' +
                        '<button class="accordion-button' + (i === 0 ? '' : ' collapsed') + '" type="button" ' +
                            'data-bs-toggle="collapse" data-bs-target="#faqItem' + i + '">' +
                            '<span class="badge status-badge-neutral me-2 small">' + esc(catLabel(f.category)) + '</span>' +
                            esc(v.q) +
                        '</button>' +
                    '</h2>' +
                    '<div id="faqItem' + i + '" class="accordion-collapse collapse' + (i === 0 ? ' show' : '') + '" data-bs-parent="#faqAccordion">' +
                        '<div class="accordion-body text-secondary">' + esc(v.a) + '</div>' +
                    '</div>';
                acc.appendChild(el);
            });
        }

        var input = document.getElementById('faqSearch');
        var debounce = null;
        if (input) {
            input.addEventListener('input', function () {
                clearTimeout(debounce);
                var v = input.value;
                debounce = setTimeout(function () { state.search = v.trim(); render(); }, 150);
            });
        }

        if (window.i18n) {
            window.i18n.onLangChange(function () { renderChips(); render(); });
        }
        fetchAndRender();
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', initFaqPage);
    } else {
        initFaqPage();
    }
})();
