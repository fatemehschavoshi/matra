/**
 * home.js — public homepage behaviour (P-01).
 *  - role-aware CTAs (guest → register; user → dashboard by role)
 *  - blog preview (3 posts) + FAQ preview (5 questions) rendered from
 *    public-content.json (spec §12.1 content contract — no fake data)
 *  - back-to-top button
 */
(function () {
    'use strict';

    function t(k, fb) { return window.i18n ? window.i18n.t(k, fb) : (fb || k); }
    function fn(n) { return window.i18n && window.i18n.formatNumber ? window.i18n.formatNumber(n) : String(n); }
    function fd(d) { return window.i18n && window.i18n.formatDate ? window.i18n.formatDate(d) : new Date(d).toLocaleDateString(); }
    function esc(s) {
        return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;')
            .replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
    }

    // ---------- role-aware CTAs ----------
    function applyRoleCtas() {
        var boot = window.SAS_BOOT || {};
        if (!boot.uid) return; // guest → default register links stay
        var dash = boot.role === 'Administrator' ? '/admin/dashboard' : '/researcher/dashboard';
        var startBtn = document.getElementById('heroStartBtn');
        if (startBtn) {
            startBtn.setAttribute('href', dash);
            var label = startBtn.querySelector('span');
            if (label) label.textContent = t('home.cta_dashboard', 'ورود به داشبورد');
        }
        var finalBtn = document.getElementById('finalCtaBtn');
        if (finalBtn) {
            finalBtn.setAttribute('href', dash);
            var label2 = finalBtn.querySelector('span');
            if (label2) label2.textContent = t('home.cta_band_btn_user', 'ورود به داشبورد شما');
        }
    }

    // ---------- blog + FAQ previews ----------
    var content = null;

    function blogView(post) {
        var lang = window.i18n ? window.i18n.getLang() : 'fa';
        if (lang === 'en' && post.en) return { title: post.en.title, excerpt: post.en.excerpt };
        return { title: post.title, excerpt: post.excerpt };
    }

    function renderBlogPreview() {
        var holder = document.getElementById('homeBlogPosts');
        if (!holder || !content) return;
        var posts = (content.blogPosts || []).slice(0, 3); // spec §2.9: three posts
        holder.innerHTML = '';
        posts.forEach(function (p) {
            var v = blogView(p);
            var col = document.createElement('div');
            col.className = 'col-md-4';
            col.innerHTML =
                '<a href="/blog/' + encodeURIComponent(p.slug) + '" class="app-card d-block h-100 p-4 hover-lift text-decoration-none">' +
                    '<span class="badge status-badge-secondary mb-2">' + esc(t('blog.cat.' + p.category, p.category)) + '</span>' +
                    '<h5 class="fw-bold mb-2">' + esc(v.title) + '</h5>' +
                    '<p class="small text-secondary mb-3">' + esc(v.excerpt) + '</p>' +
                    '<small class="text-primary">' + esc(t('blog.read_more', 'ادامه مطلب')) + ' <i class="bi bi-arrow-left"></i></small>' +
                '</a>';
            holder.appendChild(col);
        });
    }

    function faqView(item) {
        var lang = window.i18n ? window.i18n.getLang() : 'fa';
        if (lang === 'en' && item.en) return { q: item.en.q, a: item.en.a };
        return { q: item.q, a: item.a };
    }

    function renderFaqPreview() {
        var acc = document.getElementById('homeFaqAccordion');
        if (!acc || !content) return;
        var picks = (content.faqs || []).slice(0, 5); // spec §2.9: five questions
        acc.innerHTML = '';
        picks.forEach(function (item, i) {
            var v = faqView(item);
            var el = document.createElement('div');
            el.className = 'accordion-item';
            el.innerHTML =
                '<h2 class="accordion-header">' +
                    '<button class="accordion-button' + (i === 0 ? '' : ' collapsed') + '" type="button" data-bs-toggle="collapse" data-bs-target="#homeFaq' + i + '">' +
                        esc(v.q) +
                    '</button>' +
                '</h2>' +
                '<div id="homeFaq' + i + '" class="accordion-collapse collapse' + (i === 0 ? ' show' : '') + '" data-bs-parent="#homeFaqAccordion">' +
                    '<div class="accordion-body text-secondary small">' + esc(v.a) + '</div>' +
                '</div>';
            acc.appendChild(el);
        });
    }

    // ---------- back to top ----------
    function bindBackToTop() {
        var btn = document.getElementById('backToTop');
        if (!btn) return;
        window.addEventListener('scroll', function () {
            btn.classList.toggle('show', window.scrollY > 500);
        }, { passive: true });
        btn.addEventListener('click', function () {
            window.scrollTo({ top: 0, behavior: 'smooth' });
        });
    }

    // ---------- stats count-up (real data — no fake numbers) ----------
    // Issue 13 fix: the homepage must never show invented marketing numbers.
    // The count-up targets now come from the real Mock DB (dataset.json):
    //   articles / summaries / users / completed studies are actual counts.
    function realTargets() {
        var db = window.db;
        if (db && db.data) {
            var arts = (db.data.articles || []).filter(a=>!a.isDeleted).length;
            var sums = (db.data.summaries || []).length;
            var users = (db.data.users || []).filter(u=>u.isActive && u.roles.includes('Student')).length;
            var done = (db.data.userStudies || []).filter(function (s) { return s.status === 'Completed'; }).length;
            return { articles: arts, summaries: sums, users: users, completed: done };
        }
        return { articles: 0, summaries: 0, users: 0, completed: 0 };
    }
    function targetFor(el) {
        var kind = el.getAttribute('data-stat') || '';
        var t = realTargets();
        var map = { articles: t.articles, summaries: t.summaries, users: t.users, completed: t.completed };
        if (Object.prototype.hasOwnProperty.call(map, kind)) return map[kind];
        return parseInt(el.getAttribute('data-count-target') || '0', 10);
    }
    function animateCount(el) {
        var target = targetFor(el);
        if (!target) { el.textContent = fn(0); return; }
        var duration = 1200;
        var start = null;
        function step(ts) {
            if (!start) start = ts;
            var progress = Math.min((ts - start) / duration, 1);
            var eased = 1 - Math.pow(1 - progress, 3); // easeOutCubic
            el.textContent = fn(Math.floor(eased * target));
            if (progress < 1) {
                requestAnimationFrame(step);
            } else {
                el.textContent = fn(target);
            }
        }
        requestAnimationFrame(step);
    }

    function bindCountUp() {
        var els = document.querySelectorAll('[data-stat]');
        if (!els.length) return;
        var reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
        if (reduce || !('IntersectionObserver' in window)) {
            els.forEach(function (el) { el.textContent = fn(targetFor(el)); });
            return;
        }
        var io = new IntersectionObserver(function (entries) {
            entries.forEach(function (entry) {
                if (entry.isIntersecting) {
                    animateCount(entry.target);
                    io.unobserve(entry.target);
                }
            });
        }, { threshold: 0.3 });
        els.forEach(function (el) { io.observe(el); });
    }

    // SC-01..06: interactive presentation of the existing workflow.
    function bindHowSteps(){
        const cards=[...document.querySelectorAll('[data-how-step]')],detail=document.getElementById('rc3HowDetail');if(!cards.length||!detail)return;
        let active=0;const en=()=>window.i18n.getLang()==='en';const icons=['person-plus','file-earmark-plus','book','journal-text','share'];
        const examples=[['نام، ایمیل و گذرواژه ← حساب پژوهشگر','Name, email and password → researcher account'],['عنوان و دسته علمی ← مقاله در صف مطالعه','Title and category → queued article'],['صف مطالعه ← در حال مطالعه ← تمام‌شده','Queued → reading → completed'],['خلاصه مستقل + یادداشت خصوصی + پیوست','Personal summary + private notes + attachments'],['مجوز مشاهده / نظر یا بررسی استاد','View / comment permission or supervisor review']];
        function draw(){const i=active+1;cards.forEach((c,j)=>{c.classList.toggle('is-active',j===active);c.setAttribute('aria-pressed',String(j===active));});detail.replaceChildren();const graphic=document.createElement('div');graphic.className='rc3-how-icon';graphic.innerHTML='<i aria-hidden="true" class="bi bi-'+icons[active]+'"></i>';const content=document.createElement('div');const title=document.createElement('h3');title.className='h5';title.textContent=window.i18n.t('home.how'+i+'_title');const text=document.createElement('p');text.className='text-secondary mb-2';text.textContent=window.i18n.t('home.how'+i+'_desc');const ex=document.createElement('p');ex.className='rc3-how-example mb-0';ex.textContent=examples[active][en()?1:0];content.append(title,text,ex);const nav=document.createElement('div');nav.className='d-flex gap-2 flex-wrap';for(const [n,label,disabled] of [[-1,en()?'Previous':'مرحله قبل',active===0],[1,en()?'Next':'مرحله بعد',active===4]]){const b=document.createElement('button');b.type='button';b.className='btn btn-sm btn-outline-primary';b.textContent=label;b.disabled=disabled;b.onclick=()=>{active+=n;draw();cards[active].focus({preventScroll:true});};nav.append(b);}detail.append(graphic,content,nav);}
        cards.forEach((c,j)=>c.addEventListener('click',()=>{active=j;draw();}));window.i18n.onLangChange(draw);draw();
    }
    async function boot() {
        applyRoleCtas();
        bindBackToTop();
        bindHowSteps();
        if(window.db) await window.db.init();
        bindCountUp();
        fetch('/data/content/public-content.json')
            .then(function (r) { return r.ok ? r.json() : null; })
            .then(function (c) {
                content = c;
                renderBlogPreview();
                renderFaqPreview();
            })
            .catch(function () { /* previews simply stay empty */ });

        if (window.i18n) {
            window.i18n.onLangChange(function () {
                applyRoleCtas();
                renderBlogPreview();
                renderFaqPreview();
                // Re-render already-counted stats with the new locale digits.
                document.querySelectorAll('[data-stat]').forEach(function (el) {
                    var v = targetFor(el);
                    el.textContent = fn(v);
                });
            });
        }
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', boot);
    } else {
        boot();
    }
})();
