/** Phase 2: pointer-following perimeter glow; no colored strips. */
(function () {
    'use strict';

    var HOVER_SELECTOR = '[data-home-glow]';

    /* ---------- 1. accent-bar hover ---------- */
    function enhanceCard(card) {
        if (card.getAttribute('data-sas-hover') === 'on') return;
        card.setAttribute('data-sas-hover', 'on');
        card.classList.add('sas-hover');
        const tone=['primary','secondary','accent','success','warning','info'].find(t=>card.classList.contains('feature-'+t)||card.classList.contains('bento-'+t));
        if(tone)card.dataset.accent=tone;

        var ring = document.createElement('span');
        ring.className = 'sas-perimeter-glow';
        ring.setAttribute('aria-hidden', 'true');
        card.prepend(ring);
        var frame = 0;
        function track(e) {
            if (e.pointerType === 'touch') return;
            if(frame) cancelAnimationFrame(frame);
            frame=requestAnimationFrame(()=>{frame=0;var r=card.getBoundingClientRect();card.style.setProperty('--pointer-x',(e.clientX-r.left)+'px');card.style.setProperty('--pointer-y',(e.clientY-r.top)+'px');});
        }
        card.addEventListener('pointerenter', track, { passive: true });
        card.addEventListener('pointermove', track, { passive: true });
    }

    function scanCards(root) {
        (root || document).querySelectorAll(HOVER_SELECTOR).forEach(enhanceCard);
    }

    /* ---------- 2. animated progress bars (800ms width) ---------- */
    function activateProgressBars(root = document, replay = false) {
        if (!root?.querySelectorAll) root = document;
        root.querySelectorAll('.sas-progress').forEach(function (p) {
            var v = parseFloat(p.getAttribute('data-value') || '0');
            if (isNaN(v)) v = 0;
            if (!replay && p.dataset.sasLastProgress === String(v)) return;
            if (document.documentElement.dataset.animations !== 'full' || matchMedia('(prefers-reduced-motion: reduce)').matches) {p.style.setProperty('--sas-progress-value',String(Math.min(v,100)));return;}
            p.dataset.sasLastProgress = String(v);
            p.style.setProperty('--sas-progress-value', '0');
            requestAnimationFrame(function () {
                requestAnimationFrame(function () {
                    p.style.setProperty('--sas-progress-value', String(Math.min(v, 100)));
                });
            });
        });
    }
    window.sasInteractActivate = activateProgressBars;
    document.addEventListener('shown.bs.tab', e => {
        const target = e.target.getAttribute('data-bs-target');
        if (target?.startsWith('#')) { const pane = document.getElementById(target.slice(1)); if(pane) activateProgressBars(pane,true); }
    });

    /* ---------- 3. page reading progress ---------- */
    function bindScrollProgress() {
        var bar = document.querySelector('.sas-scroll-progress');
        if (!bar) return;
        function update() {
            var h = document.documentElement;
            var max = h.scrollHeight - h.clientHeight;
            var pct = max > 0 ? (h.scrollTop / max) : 0;
            bar.style.setProperty('--sas-progress-value', String(pct));
        }
        window.addEventListener('scroll', update, { passive: true });
        update();
    }

    /* ---------- 4. hero marquee: duplicate track for seamless loop ---------- */
    function setupMarquee() {
        // each column renders its partial twice server-side; if a column has
        // only one track child set, duplicate it for the seamless loop.
        document.querySelectorAll('.hero-marquee .marquee-col').forEach(function (col) {
            var track = col.querySelector('.marquee-track');
            if (!track || track.getAttribute('data-cloned') === 'on') return;
            track.setAttribute('data-cloned', 'on');
            // ensure at least 2 copies of the items inside the track
            if (track.children.length && col.querySelectorAll('.marquee-track').length < 2) {
                var clone = track.cloneNode(true);
                clone.removeAttribute('data-cloned');
                col.appendChild(clone);
            }
        });
    }

    function init() {
        scanCards(document);
        activateProgressBars();
        bindScrollProgress();
        setupMarquee();

        // dynamically-inserted cards (JS-built lists)
        if (window.MutationObserver) {
            var mo = new MutationObserver(function (muts) {
                muts.forEach(function (m) {
                    Array.prototype.forEach.call(m.addedNodes || [], function (n) {
                        if (n.nodeType !== 1) return;
                        if (n.matches && n.matches(HOVER_SELECTOR)) enhanceCard(n);
                        if (n.querySelectorAll) scanCards(n);
                    });
                });
                activateProgressBars();
            });
            mo.observe(document.body, { childList: true, subtree: true });
        }
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', init);
    } else {
        init();
    }
})();
