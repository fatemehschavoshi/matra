/**
 * blog.js — Public educational blog (P-08 list + P-09 details).
 * Requirement: Stage 14 §9–§10 — static educational content only.
 *   - Content contract: wwwroot/data/content/public-content.json
 *     (separate from the 16-entity dataset; NO BlogPost entity in the
 *     mock data model — spec §12 "قرارداد محتوای صفحات عمومی").
 *   - 6 fixed posts / 4 fixed categories; slug unknown → 404.
 *   - Reading time is COMPUTED from the text (≈200 wpm), never fabricated.
 *   - Reading progress bar is a display-only aid for this page and is NOT
 *     related to UserStudy.Status (spec §10.2).
 *   - Fully bilingual: post content has fa (canonical) + optional en mirror;
 *     UI strings come from the i18n dictionary; re-renders on language switch.
 */
(function () {
    'use strict';

    var CONTENT_URL = '/data/content/public-content.json';
    var WPM = 200; // average reading speed used to compute reading time

    function t(key, fallback) {
        return window.i18n ? window.i18n.t(key, fallback) : (fallback || key);
    }
    function esc(s) {
        return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;')
            .replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
    }
    function fmtNum(n) {
        return window.i18n && window.i18n.formatNumber ? window.i18n.formatNumber(n) : String(n);
    }
    function fmtDate(d) {
        return window.i18n && window.i18n.formatDate ? window.i18n.formatDate(d) : new Date(d).toLocaleDateString();
    }
    function activeLang() {
        return window.i18n ? window.i18n.getLang() : 'fa';
    }

    /** Resolve the language-specific view of a post (fa canonical, en mirror with fallback). */
    function postView(post) {
        var lang = activeLang();
        if (lang === 'en' && post.en) {
            return {
                slug: post.slug,
                category: post.category,
                coverImage: post.coverImage || null,
                publishedAt: post.publishedAt,
                isFeatured: !!post.isFeatured,
                title: post.en.title || post.title,
                excerpt: post.en.excerpt || post.excerpt,
                sections: (post.en.sections && post.en.sections.length) ? post.en.sections : post.sections
            };
        }
        return {
            slug: post.slug,
            category: post.category,
            coverImage: post.coverImage || null,
            publishedAt: post.publishedAt,
            isFeatured: !!post.isFeatured,
            title: post.title,
            excerpt: post.excerpt,
            sections: post.sections
        };
    }

    /** Reading time (minutes) computed from the ACTIVE language text. */
    function readingMinutes(view) {
        var words = 0;
        view.sections.forEach(function (sec) {
            (sec.paragraphs || []).forEach(function (p) { words += String(p).trim().split(/\s+/).length; });
        });
        if (words === 0) return 1;
        return Math.max(1, Math.round(words / WPM));
    }

    function catLabel(id) {
        return t('blog.cat.' + id, id);
    }

    /** Icon per fixed category (decorative cover placeholder, coverImage is null). */
    function catIcon(id) {
        switch (id) {
            case 'reading-skills': return 'bi-book-half';
            case 'summarization': return 'bi-journal-richtext';
            case 'research-management': return 'bi-collection';
            case 'collaboration': return 'bi-people';
            default: return 'bi-journal-text';
        }
    }

    async function loadContent() {
        var res = await fetch(CONTENT_URL);
        if (!res.ok) throw new Error('public-content.json: ' + res.status);
        return res.json();
    }

    // ==================================================================
    // P-08 — Blog list  (element #blogRoot marks the list page)
    // ==================================================================
    async function initBlogList() {
        var root = document.getElementById('blogRoot');
        if (!root) return;

        var content;
        try { content = await loadContent(); }
        catch (e) {
            root.innerHTML = '<div class="app-card p-5 text-center text-danger">' + esc(t('blog.error_load', 'خطا در بارگذاری مطالب.')) + '</div>';
            return;
        }
        var posts = content.blogPosts || [];
        var categories = (content.blogCategories || []).map(function (c) { return c.id; });

        var state = { search: '', category: 'all' };

        function match(post, view) {
            if (state.category !== 'all' && post.category !== state.category) return false;
            if (!state.search) return true;
            var q = state.search.toLowerCase();
            return (view.title || '').toLowerCase().indexOf(q) >= 0 ||
                   (view.excerpt || '').toLowerCase().indexOf(q) >= 0 ||
                   catLabel(post.category).toLowerCase().indexOf(q) >= 0;
        }

        function renderFeatured() {
            var holder = document.getElementById('blogFeatured');
            if (!holder) return;
            var featured = posts.filter(function (p) { return p.isFeatured; })[0];
            if (!featured) { holder.innerHTML = ''; return; }
            var v = postView(featured);
            holder.innerHTML =
                '<div class="feature-card feature-primary h-100 p-4">' +
                    '<div class="d-flex align-items-start gap-3 flex-wrap">' +
                        '<div class="feature-icon"><i class="bi ' + catIcon(featured.category) + '"></i></div>' +
                        '<div class="flex-grow-1">' +
                            '<span class="badge status-badge-primary mb-2"><i class="bi bi-star-fill me-1"></i>' + esc(t('blog.featured', 'مطلب منتخب')) + '</span>' +
                            '<h3 class="feature-title h4 mb-2">' + esc(v.title) + '</h3>' +
                            '<p class="feature-desc mb-3">' + esc(v.excerpt) + '</p>' +
                            '<div class="d-flex flex-wrap align-items-center gap-3 small text-secondary">' +
                                '<span><i class="bi bi-folder2 me-1"></i>' + esc(catLabel(featured.category)) + '</span>' +
                                '<span><i class="bi bi-calendar3 me-1"></i>' + esc(fmtDate(v.publishedAt)) + '</span>' +
                                '<span><i class="bi bi-clock me-1"></i>' + esc(t('blog.reading_time', 'زمان مطالعه')) + ' ' + fmtNum(readingMinutes(v)) + ' ' + esc(t('blog.minutes', 'دقیقه')) + '</span>' +
                            '</div>' +
                            '<a href="/blog/' + encodeURIComponent(featured.slug) + '" class="btn btn-primary btn-sm mt-3">' +
                                '<i class="bi bi-book me-1"></i>' + esc(t('blog.read_more', 'ادامه مطلب')) + '</a>' +
                        '</div>' +
                    '</div>' +
                '</div>';
        }

        function renderChips() {
            var chips = document.getElementById('blogCategories');
            if (!chips) return;
            chips.innerHTML = '';
            var all = document.createElement('button');
            all.type = 'button';
            all.className = 'btn btn-sm ' + (state.category === 'all' ? 'btn-primary' : 'btn-outline-secondary');
            all.innerHTML = esc(t('blog.cat_all', 'همه موضوع‌ها'));
            all.addEventListener('click', function () { state.category = 'all'; renderChips(); renderGrid(); });
            chips.appendChild(all);
            categories.forEach(function (id) {
                var b = document.createElement('button');
                b.type = 'button';
                b.className = 'btn btn-sm ' + (state.category === id ? 'btn-primary' : 'btn-outline-secondary');
                b.textContent = catLabel(id);
                b.addEventListener('click', function () { state.category = id; renderChips(); renderGrid(); });
                chips.appendChild(b);
            });
        }

        function renderGrid() {
            var grid = document.getElementById('blogGrid');
            var counter = document.getElementById('blogCount');
            var empty = document.getElementById('blogEmpty');
            var views = posts.map(function (p) { return { post: p, view: postView(p) }; })
                .filter(function (x) { return match(x.post, x.view); });
            if (counter) {
                counter.textContent = fmtNum(views.length) + ' ' + t('blog.count_unit', 'مطلب');
            }
            grid.innerHTML = '';
            if (views.length === 0) {
                empty.style.display = '';
                return;
            }
            empty.style.display = 'none';
            views.forEach(function (x) {
                var v = x.view, p = x.post;
                var col = document.createElement('div');
                col.className = 'col-md-6 col-lg-4';
                col.innerHTML =
                    '<div class="app-card h-100 d-flex flex-column hover-lift">' +
                        '<div class="blog-cover"><i class="bi ' + catIcon(p.category) + '"></i></div>' +
                        '<div class="p-4 d-flex flex-column flex-grow-1">' +
                            '<span class="badge status-badge-secondary align-self-start mb-2">' + esc(catLabel(p.category)) + '</span>' +
                            '<h5 class="fw-bold mb-2">' + esc(v.title) + '</h5>' +
                            '<p class="text-secondary small flex-grow-1">' + esc(v.excerpt) + '</p>' +
                            '<div class="d-flex flex-wrap gap-3 small text-secondary mb-3">' +
                                '<span><i class="bi bi-calendar3 me-1"></i>' + esc(fmtDate(v.publishedAt)) + '</span>' +
                                '<span><i class="bi bi-clock me-1"></i>' + fmtNum(readingMinutes(v)) + ' ' + esc(t('blog.minutes', 'دقیقه')) + '</span>' +
                            '</div>' +
                            '<a href="/blog/' + encodeURIComponent(p.slug) + '" class="btn btn-outline-primary btn-sm align-self-start">' +
                                esc(t('blog.read_more', 'ادامه مطلب')) + ' <i class="bi bi-arrow-left"></i></a>' +
                        '</div>' +
                    '</div>';
                grid.appendChild(col);
            });
        }

        // search box (debounced)
        var searchInput = document.getElementById('blogSearch');
        var debounce = null;
        if (searchInput) {
            searchInput.setAttribute('placeholder', t('blog.search_placeholder', 'جستجو در مطالب آموزشی...'));
            searchInput.addEventListener('input', function () {
                clearTimeout(debounce);
                var val = searchInput.value;
                debounce = setTimeout(function () { state.search = val.trim(); renderGrid(); }, 150);
            });
        }

        renderFeatured();
        renderChips();
        renderGrid();

        // re-render dynamic text on language switch
        if (window.i18n) {
            window.i18n.onLangChange(function () {
                if (searchInput) searchInput.setAttribute('placeholder', t('blog.search_placeholder', 'جستجو در مطالب آموزشی...'));
                renderFeatured();
                renderChips();
                renderGrid();
                if (window.__blogRenderDetail) window.__blogRenderDetail();
            });
        }
    }

    // ==================================================================
    // P-09 — Blog details (element #blogPostRoot marks the details page)
    // ==================================================================
    var detailState = { content: null, post: null };

    async function initBlogDetails() {
        var root = document.getElementById('blogPostRoot');
        if (!root) return;

        var slug = root.getAttribute('data-slug') || '';
        try { detailState.content = await loadContent(); }
        catch (e) {
            root.innerHTML = '<div class="app-card p-5 text-center text-danger">' + esc(t('blog.error_load', 'خطا در بارگذاری مطلب.')) + '</div>';
            return;
        }
        var post = (detailState.content.blogPosts || []).find(function (p) { return p.slug === slug; });
        if (!post) {
            // Unknown slug → P-38 (handled server-side too; this is a safety net)
            window.location.href = '/errors/404';
            return;
        }
        detailState.post = post;
        document.getElementById('blogDetailSkeleton').style.display = 'none';
        root.style.display = '';

        // Copy-link button
        var copyBtn = document.getElementById('blogCopyLink');
        if (copyBtn) {
            copyBtn.addEventListener('click', function () {
                var url = window.location.href;
                var done = function () {
                    if (window.sasToast) window.sasToast({ type: 'success', message: t('blog.link_copied', 'نشانی مطلب کپی شد.') });
                };
                if (navigator.clipboard && navigator.clipboard.writeText) {
                    navigator.clipboard.writeText(url).then(done, done);
                } else {
                    var tmp = document.createElement('input');
                    document.body.appendChild(tmp);
                    tmp.value = url; tmp.select();
                    try { document.execCommand('copy'); } catch (e) { /* noop */ }
                    tmp.remove(); done();
                }
            });
        }

        // Reading progress bar (display-only, scroll of THIS page)
        var bar = document.getElementById('blogProgress');
        if (bar) {
            var update = function () {
                var h = document.documentElement;
                var max = h.scrollHeight - h.clientHeight;
                var pct = max > 0 ? Math.min(100, Math.max(0, (h.scrollTop / max) * 100)) : 0;
                bar.style.width = pct + '%';
                bar.setAttribute('aria-valuenow', Math.round(pct));
            };
            window.addEventListener('scroll', update, { passive: true });
            update();
        }

        // Role-aware CTA (guest → login/register · user → dashboard)
        var ctaLogin = document.getElementById('blogCtaLogin');
        var ctaPanel = document.getElementById('blogCtaPanel');
        if (ctaLogin && ctaPanel) {
            var boot = window.SAS_BOOT || {};
            if (boot.uid) {
                ctaLogin.style.display = 'none';
                ctaPanel.style.display = '';
                var dash = ctaPanel.querySelector('a');
                if (dash) dash.setAttribute('href', boot.role === 'Administrator' ? '/admin/dashboard' : '/researcher/dashboard');
            } else {
                ctaLogin.style.display = '';
                ctaPanel.style.display = 'none';
            }
        }

        renderDetail();

        if (window.i18n) {
            window.i18n.onLangChange(function () { renderDetail(); });
        }
    }

    function renderDetail() {
        var post = detailState.post;
        if (!post) return;
        var root = document.getElementById('blogPostRoot');
        var v = postView(post);

        // document.title: keep the "<post> — مترا" pattern with the active language
        document.title = v.title + ' — ' + t('app.name', 'مترا');

        document.getElementById('blogPostCategory').textContent = catLabel(post.category);
        document.getElementById('blogPostTitle').textContent = v.title;
        document.getElementById('blogPostMeta').innerHTML =
            '<i class="bi bi-calendar3 me-1"></i>' + esc(fmtDate(v.publishedAt)) +
            ' <span class="mx-1">·</span> ' +
            '<i class="bi bi-clock me-1"></i>' + esc(t('blog.reading_time', 'زمان مطالعه')) + ' ' + fmtNum(readingMinutes(v)) + ' ' + esc(t('blog.minutes', 'دقیقه'));

        // Table of contents (spec §10.1)
        var toc = document.getElementById('blogToc');
        if (toc) {
            toc.innerHTML = '<h6 class="fw-bold mb-3"><i class="bi bi-list-ul me-1"></i>' + esc(t('blog.toc', 'فهرست مطالب')) + '</h6>' +
                '<ol class="toc-list mb-0">' +
                v.sections.map(function (s) {
                    return '<li><a href="#' + esc(s.id) + '">' + esc(s.heading) + '</a></li>';
                }).join('') +
                '</ol>';
        }

        // Full content — textContent-safe rendering (no injected HTML is ever executed)
        var body = document.getElementById('blogPostBody');
        if (body) {
            body.innerHTML = '';
            v.sections.forEach(function (sec) {
                var h = document.createElement('h2');
                h.id = sec.id;
                h.className = 'h4 fw-bold mt-5 mb-3 blog-section-heading';
                h.textContent = sec.heading;
                body.appendChild(h);
                (sec.paragraphs || []).forEach(function (p) {
                    var el = document.createElement('p');
                    el.className = 'text-secondary';
                    el.textContent = p;
                    body.appendChild(el);
                });
            });
        }

        // Related posts: same category first, then others; never the current post
        var rel = document.getElementById('blogRelated');
        if (rel) {
            var others = (detailState.content.blogPosts || []).filter(function (p) { return p.slug !== post.slug; });
            others.sort(function (a, b) {
                var sa = a.category === post.category ? 0 : 1;
                var sb = b.category === post.category ? 0 : 1;
                return sa - sb;
            });
            var picks = others.slice(0, 2);
            rel.innerHTML = '';
            if (picks.length === 0) return;
            var head = document.createElement('h5');
            head.className = 'fw-bold mb-3';
            head.setAttribute('data-i18n', 'blog.related');
            head.textContent = t('blog.related', 'مطالب مرتبط');
            rel.appendChild(head);
            var row = document.createElement('div');
            row.className = 'row g-3';
            picks.forEach(function (p) {
                var pv = postView(p);
                var col = document.createElement('div');
                col.className = 'col-md-6';
                col.innerHTML =
                    '<a href="/blog/' + encodeURIComponent(p.slug) + '" class="app-card d-block p-3 h-100 hover-lift text-decoration-none">' +
                        '<span class="badge status-badge-secondary mb-2">' + esc(catLabel(p.category)) + '</span>' +
                        '<h6 class="fw-bold mb-1">' + esc(pv.title) + '</h6>' +
                        '<small class="text-secondary d-block mb-2">' + esc(pv.excerpt) + '</small>' +
                        '<small class="text-primary">' + esc(t('blog.read_more', 'ادامه مطلب')) + ' <i class="bi bi-arrow-left"></i></small>' +
                    '</a>';
                row.appendChild(col);
            });
            rel.appendChild(row);
        }
    }
    window.__blogRenderDetail = renderDetail;

    // Boot the page that is present
    function boot() {
        initBlogList();
        initBlogDetails();
    }
    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', boot);
    } else {
        boot();
    }
})();
