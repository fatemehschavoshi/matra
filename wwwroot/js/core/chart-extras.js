/**
 * chart-extras.js — Shared MatDash-style chart behaviour (per the project
 * prompt §7 "Animated ApexCharts"):
 *   - smooth curves (tension 0.4) and gradient area fills;
 *   - rounded-top bar charts;
 *   - theme-aware tooltip with bilingual numbers (ApexCharts look);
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

    /* ---------- Theme-aware chart tooltip ---------- */
    function tooltip(extra) {
        var T = theme();
        var base = {
            enabled: false, external: externalTooltip,
            backgroundColor: T?.tooltipBg || '#FFFFFF',
            titleColor: T?.tooltipText || '#29343D',
            bodyColor: T?.tooltipText || '#29343D',
            borderColor: T?.tooltipBorder || '#C6CFDC',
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
        if(!el){el=document.createElement('div');el.id='matra-chart-tooltip';el.setAttribute('role','tooltip');el.hidden=true;document.body.append(el);}
        if(!tooltip.opacity){if(el._owner===chart)el.hidden=true;return;}
        el._owner=chart;el.dir=document.documentElement.dir||'ltr';el.replaceChildren();
        for(const title of tooltip.title||[]){const b=document.createElement('strong');b.textContent=title;el.append(b);}
        for(const point of tooltip.dataPoints||[]){const line=document.createElement('div');line.className='matra-tip-row';const marker=document.createElement('span');marker.className='matra-tip-dot';const color=point.dataset.borderColor||point.dataset.backgroundColor;if(typeof color==='string')marker.style.background=color;else if(Array.isArray(color)&&typeof color[point.dataIndex]==='string')marker.style.background=color[point.dataIndex];
            const metric=point.dataset.label||chart.canvas.closest('.stat-card,.kpi-card,.chart-card,.app-card')?.querySelector('.stat-label,.kpi-label,.chart-card-title,h3,h5')?.textContent.trim()||t('common.total','Total');
            const raw=typeof point.parsed==='number'?point.parsed:point.parsed?.[chart.options.indexAxis==='y'?'x':'y'];
            const unit=point.dataset.matraUnit|| (global.i18n?.getLang()==='en'?'count':'مورد');
            const text=document.createElement('span');text.textContent=metric+': '+fn(raw??point.raw)+' '+unit;line.append(marker,text);el.append(line);}
        if(!tooltip.dataPoints?.length)for(const body of tooltip.body||[]){const line=document.createElement('div');line.textContent=body.lines.join(' ');el.append(line);}
        el.hidden=false;const rect=chart.canvas.getBoundingClientRect(),x=rect.left+tooltip.caretX,y=rect.top+tooltip.caretY;
        el.style.left=Math.max(8,Math.min(innerWidth-el.offsetWidth-8,x-el.offsetWidth/2))+'px';
        const above=y-el.offsetHeight-10;el.style.top=Math.max(8,Math.min(innerHeight-el.offsetHeight-8,above>=8?above:y+12))+'px';
        if(!chart.canvas.dataset.tipBound){chart.canvas.dataset.tipBound='1';chart.canvas.addEventListener('pointerleave',()=>{if(el._owner?.canvas===chart.canvas)el.hidden=true;});}
    }
    function attachExport(canvas, chart) {
        const card=canvas.closest('.chart-card,.app-card,.matra-analysis-card');if(!card)return;
        let header=card.querySelector('.chart-card-header,.matra-analysis-head,.sas-chart-actions');
        if(!header){header=document.createElement('div');header.className='sas-chart-actions';canvas.parentElement.before(header);}
        const heading = header.querySelector('.chart-card-title,.matra-analysis-title,h3,h4,h5');
        if (heading) {
            const key = canvas.id === 'studyStatusChart'
                ? (card.closest('.admin-dashboard-page') ? 'adminStudyStatus' : 'personalStudyStatus')
                : canvas.id;
            placeGuide(heading, key);
            // Keep a direct subtitle below its title, rather than between toolbar actions.
            const note = [...header.children].find(el => el.matches('small,p.chart-card-subtitle'));
            const row = heading.parentElement;
            if (row.parentElement === header && note) {
                const block = document.createElement('div'); block.className = 'matra-chart-heading-block';
                row.before(block); block.append(row, note);
            }
        }
        if(header.querySelector('[data-chart-export="'+canvas.id+'"]'))return;
        const b=document.createElement('button');b.type='button';b.className='btn btn-sm btn-outline-secondary sas-chart-download';b.dataset.chartExport=canvas.id;b.textContent=global.i18n?.getLang()==='en'?'Save chart':'ذخیره نمودار';
        b.onclick=()=>{const current=global.Chart.getChart(canvas);if(!current)return;const a=document.createElement('a');a.download='matra-'+(canvas.id||'chart')+'.png';a.href=current.toBase64Image();a.click();};header.append(b);
    }
    function bindDashboardExports(){if(!global.Chart)return;document.querySelectorAll('.chart-card canvas').forEach(canvas=>{const chart=global.Chart.getChart(canvas);if(chart)attachExport(canvas,chart);});}
    document.addEventListener('DOMContentLoaded',()=>{setTimeout(bindDashboardExports,750);setTimeout(bindDashboardExports,1800);});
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

    // FR-17 / FR-39: chart-specific definitions, matched to the actual aggregation and filters.
    const chartGuides = {
    "roleChart": [
        "تعداد کاربران دارای هر نقش، از حساب‌های منطبق با فیلتر تاریخ ثبت‌نام و وضعیت حساب. یک کاربر می‌تواند در چند ستون شمرده شود؛ مجموع ستون‌ها لزوماً تعداد کاربران یکتا نیست. واحد: کاربر.",
        "Counts accounts holding each role after registration-date and account-status filters. A user can appear in more than one column; the sum is not necessarily the unique user count. Unit: users."
    ],
    "statusChart": [
        "تعداد حساب‌های فعال و غیرفعال در مجموعه فیلترشده بر اساس تاریخ ثبت‌نام و وضعیت حساب. هر حساب فقط در یک بخش قرار می‌گیرد. این وضعیت به معنای آنلاین بودن یا فعالیت اخیر نیست. واحد: حساب.",
        "Counts active and inactive accounts matching the registration-date and status filters. Each account belongs to one segment. Account status does not indicate online presence or recent activity. Unit: accounts."
    ],
    "regTrendChart": [
        "تعداد حساب‌های ثبت‌شده در هر ماه میلادی، بر اساس تاریخ ایجاد حساب و فیلتر وضعیت و بازه گزارش. برای بازه‌های بسیار طولانی، ماه‌ها در گروه‌های سالانه ادغام می‌شوند. هر نقطه تعداد همان دوره است، نه مجموع تجمعی؛ صفر یعنی ثبت‌نامی در آن دوره وجود ندارد.",
        "Counts accounts by creation date in Gregorian months, within the report range and account-status filter. Very long ranges group months into years. Each point is a period count, not a running total; zero means no matching registrations."
    ],
    "categoryChart": [
        "تعداد ارتباط مقاله و دسته برای مقالات حذف‌نشده (از جمله آرشیوشده). فیلتر دسته اعمال می‌شود؛ این نمودار وضعیت فعلی است و از فیلتر تاریخ ثبت مستقل است. مقاله چنددسته‌ای در هر دسته مرتبط شمرده می‌شود؛ مجموع ستون‌ها تعداد مقالات یکتا نیست.",
        "Counts article–category links for non-deleted articles, including archived articles. The category filter applies; this is a current snapshot, independent of the registration-date filter. Multi-category articles count in each linked category, so the sum is not the unique article count."
    ],
    "articlesTrendChart": [
        "تعداد مقالات حذف‌نشده ثبت‌شده در هر ماه میلادی، بر اساس تاریخ ایجاد مقاله و فیلترهای تاریخ و دسته. بازه‌های طولانی‌تر ممکن است گروه‌بندی سالانه داشته باشند. هر نقطه تعداد ثبت همان دوره است؛ آرشیوشده‌ها حذف نمی‌شوند.",
        "Counts non-deleted articles by creation date in Gregorian months, using the date and category filters. Long ranges may use yearly groups. Each point counts registrations in that period; archived articles remain included."
    ],
    "studiesStatusChart": [
        "توزیع مطالعات معتبر در سه وضعیت صف، مطالعه و تکمیل. فیلتر تاریخ ایجاد مطالعه و فیلتر وضعیت اعمال می‌شوند؛ مطالعات تاریخی و موقتاً محدود کنار گذاشته می‌شوند. نرخ تکمیل برابر تکمیل‌شده‌ها تقسیم بر کل مطالعات معتبر فیلترشده است.",
        "Distributes valid study records among queued, reading and completed. Study creation-date and status filters apply; historical and temporarily restricted records are excluded. Completion rate is completed divided by all filtered valid studies."
    ],
    "studiesAccessChart": [
        "رکوردهای مطالعه در بازه تاریخ ایجاد، به سه گروه معتبر، تاریخی (دسترسی پایان‌یافته) و موقتاً محدود تفکیک می‌شوند. فیلتر وضعیت مطالعه بر این مقایسه اثر ندارد. تعداد رکوردها نمایش داده می‌شود، نه تعداد کاربران یا مقالات یکتا.",
        "Study records within the creation-date range are classified as valid, historical (access ended) or temporarily restricted. The study-status filter does not affect this comparison. Values count study records, not unique users or articles."
    ],
    "shareTrendChart": [
        "تعداد اشتراک‌های ایجادشده بر اساس تاریخ اعطا و تعداد لغوشده بر اساس تاریخ لغو در هر ماه میلادی و بازه انتخابی. یک اشتراک می‌تواند در دو دوره متفاوت شمارش شود. این دو خط تعداد رویدادها هستند، نه تعداد اشتراک فعال یا مانده خالص.",
        "Counts shares created by grant date and shares revoked by revocation date in each Gregorian month within the selected range. A share can appear in different periods. The two lines are event counts, not active shares or a net balance."
    ],
    "activityChart": [
        "تعداد رکوردهای نظر، مجوز بررسی و بازخورد بر اساس تاریخ ایجاد هر رکورد در بازه انتخابی. این سه نوع رویداد مستقل‌اند و مجموعشان تعداد افراد یکتا نیست. فقط تعداد رکوردها گزارش می‌شود، نه محتوای خصوصی.",
        "Counts comment, review-grant and feedback records by their own creation dates within the selected range. These are independent event types, not unique people. Only record counts are reported, not private content."
    ],
    "adminStudyStatus": [
        "وضعیت فعلی تمام مطالعات معتبر سامانه: در صف، در حال مطالعه و تکمیل‌شده. مطالعات تاریخی و موقتاً محدود کنار گذاشته می‌شوند. هر مطالعه یک بار شمارش می‌شود. این نمودار وضعیت جاری است، نه روند زمانی.",
        "Current status of all valid study records: queued, reading and completed. Historical and temporarily restricted studies are excluded. Each record counts once. This is a snapshot, not a time trend."
    ],
    "personalStudyStatus": [
        "وضعیت فعلی مطالعات حساب شما که مقاله آن‌ها قابل مشاهده است؛ در صف، در حال مطالعه یا تکمیل‌شده. هر مطالعه در یک بخش قرار می‌گیرد. سهم هر وضعیت از کل مطالعات قابل مشاهده محاسبه می‌شود.",
        "Current studies owned by your account whose articles are accessible, grouped as queued, reading or completed. Each record belongs to one segment. Each share is relative to all accessible studies."
    ],
    "adminCategoryChart": [
        "تعداد ارتباط مقالات حذف‌نشده با هر دسته در کل سامانه؛ مقالات آرشیوشده نیز شامل می‌شوند. مقاله دارای چند دسته در هر دسته یک بار شمرده می‌شود. این نمودار فعلی است و تعداد کاربران یا مقالات یکتا را نمایش نمی‌دهد.",
        "Counts links between non-deleted articles and each category across the system, including archived articles. Multi-category articles count once per linked category. This is a current snapshot, not unique users or unique articles."
    ],
    "trendChart": [
        "مجموع دقیقه‌های مطالعه فعال حساب شما در هر یک از ۳۰ روز اخیر، از تاریخچه محلی Reader. وقفه، بارگذاری و زمان حذف‌شده در مجموع معتبر لحاظ نمی‌شوند. صفر یعنی زمانی ثبت نشده، نه الزاماً اینکه مطالعه‌ای انجام نشده است.",
        "Daily active reading minutes for your account over the last 30 days, from the local Reader history. Loading, pauses and discarded time are excluded from valid totals. Zero means no recorded time, not necessarily no reading."
    ],
    "sparkArticles": [
        "تعداد تجمعی مقالات شخصی حذف‌نشده، بر اساس تاریخ ثبت آن‌ها در هفت هفته اخیر. هر نقطه تعداد تا پایان همان بازه را نشان می‌دهد؛ مقالات قدیمی‌تر در مقدار اولیه لحاظ شده‌اند.",
        "Cumulative count of your currently non-deleted articles by creation date over the last seven weeks. Each point is the count up to that boundary, including earlier articles in the initial value."
    ],
    "sparkCompleted": [
        "تعداد تجمعی مطالعات قابل دسترسی که اکنون تکمیل‌شده‌اند، بر اساس تاریخ تکمیل در هفت هفته اخیر. نقطه‌ها تعداد تجمعی همان مجموعه فعلی هستند، نه بازسازی وضعیت تاریخی همه مطالعات.",
        "Cumulative count of currently completed, accessible studies by completion date over the last seven weeks. Points reflect the current set, not a reconstruction of every past study status."
    ],
    "daily": [
        "تعداد رویدادهای هر مجموعه منتخب در هر روز از بازه زمانی تعیین‌شده. هر خط نوع رویداد مستقلی است (مانند ثبت مقاله یا ذخیره نسخه خلاصه) و ممکن است یک مطالعه در چند نوع رویداد شمرده شود. داده‌ها محدود به نقش و مجوز حساب‌اند؛ صفر یعنی رویداد منطبق ثبت نشده است.",
        "Counts each selected event series per day in the chosen date range. Lines represent different event types (for example article creation or summary revisions); one study can contribute to multiple series. Data are role- and permission-scoped; zero means no matching recorded event."
    ],
    "periods": [
        "تعداد رویدادهای سری‌های منتخب در ۱۲ هفته، ۱۲ ماه یا ۵ سال اخیر، مستقل از فیلتر تاریخ اصلی. مرز دوره‌ها در فارسی شمسی و در انگلیسی میلادی است؛ دوره جاری ممکن است ناقص باشد. هر ستون تعداد همان دوره است، نه نرخ رشد یا مجموع تجمعی.",
        "Counts selected event series across the last 12 weeks, 12 months or 5 years, independently of the main date filter. Boundaries use the Persian calendar in Persian and Gregorian in English; the current period may be incomplete. Bars show period counts, not growth or cumulative totals."
    ],
    "analysisStatus": [
        "تعداد مطالعات معتبر قابل مشاهده با مجوز فعلی در هر یک از سه وضعیت. نمودار وضعیت جاری است و از فیلتر تاریخ مستقل است. در نقش استاد فقط مطالعاتی شمرده می‌شوند که مجوز مشاهده وضعیت دارند.",
        "Counts currently valid studies visible to this role by the three study statuses. This snapshot is independent of the date filter. Supervisors only see studies for which status-view permission exists."
    ],
    "scores": [
        "تعداد بازخوردهای دارای امتیاز ۱ تا ۵ در بازه انتخابی، بر اساس تاریخ ثبت بازخورد و دسترسی نقش. بازخورد بدون امتیاز و بازخورد پس‌گرفته‌شده شمرده نمی‌شوند. ستون بلندتر یعنی بازخورد بیشتری با آن امتیاز ثبت شده است.",
        "Counts permitted feedback records scored 1–5 by creation date in the selected period. Unscored and retracted feedback are excluded. A taller bar means more feedback with that score, not a higher average."
    ],
    "analysisCategories": [
        "تعداد ارتباط مقاله با دسته در مقالات موجود در محدوده نقش (مقالات شخصی پژوهشگر یا مقالات حذف‌نشده سامانه برای مدیر). دسته‌های بدون مقاله نمایش داده نمی‌شوند. مستقل از فیلتر تاریخ؛ مقاله چنددسته‌ای در چند ستون شمرده می‌شود.",
        "Counts article–category links for the role’s current article set (researcher’s own articles or system-wide non-deleted articles for admin). Empty categories are omitted. Independent of date filters; multi-category articles count in multiple bars."
    ],
    "reading": [
        "مجموع ثانیه‌های معتبر ثبت‌شده در تاریخچه محلی حساب، تقسیم بر ۶۰ و گرد شده تا یک رقم اعشار، برای هر روز بازه انتخابی. توقف و بارگذاری در زمان فعال نیستند. داده نمونه واردشده نیز در تاریخچه قابل مشاهده است. صفر یعنی زمانی ثبت نشده است.",
        "Sums valid seconds in this account’s local reading history, divides by 60 and rounds to one decimal per day in the selected range. Pauses and loading are excluded. Imported sample history is included if present. Zero means no recorded time."
    ],
    "adoption": [
        "درصد حساب‌های فعال دارای نقش پژوهشگر که حداقل یک رکورد از قابلیت مربوط دارند: مقاله حذف‌نشده، مطالعه معتبر، خلاصه مرتبط با مطالعه معتبر یا اشتراک لغونشده مقاله. شمارش کاربران یکتا تقسیم بر کل پژوهشگران فعال × ۱۰۰؛ مستقل از فیلتر تاریخ. این آمار داده آزمایشی است و میزان استفاده واقعی لحظه‌ای نیست.",
        "Percentage of active accounts with the Student role having at least one matching record: non-deleted article, valid study, related summary, or non-revoked share. Unique matching users divided by all active researchers × 100; independent of date filter. This is sample-data adoption, not live usage telemetry."
    ],
    "sharing": [
        "تعداد رویدادهای اشتراک و نظر در هر روز بازه انتخابی، بر اساس سری‌های موجود برای نقش کاربر. ایجاد و لغو اشتراک جداگانه شمرده می‌شوند؛ مقادیر نشان‌دهنده تعداد رویدادها هستند، نه تعداد اشتراک فعال.",
        "Counts sharing and comment events per day within the selected period, using the series available for this role. Creation and revocation are counted separately; values represent recorded events, not currently active shares."
    ],
    "summaries": [
        "تعداد رویدادهای مربوط به ذخیره نسخه خلاصه و یادداشت‌ها (در صورت وجود این سری برای نقش) در هر روز بازه انتخابی. نسخه‌های متعدد یک خلاصه می‌توانند چند بار شمرده شوند؛ مقادیر تعداد رویدادند، نه تعداد خلاصه‌های یکتا.",
        "Counts summary-revision and note events (where those series exist for the role) per day in the selected period. Multiple revisions of one summary may contribute multiple counts; values are events, not unique summaries."
    ],
    "performance": [
        "شاخص‌های جاری، مستقل از فیلتر تاریخ: تکمیل = مطالعات تکمیل‌شده ÷ مطالعات معتبر؛ پوشش خلاصه = مطالعات مجاز دارای خلاصه ÷ مطالعات مجاز؛ برای مدیر، حساب فعال ÷ کل حساب‌ها؛ برای استاد، نسخه دارای بازخورد ÷ نسخه‌های قابل مشاهده. مخرج صفر با خط تیره نشان داده می‌شود.",
        "Current indicators independent of the date filter: completion = completed / valid studies; summary coverage = authorized studies with a summary / authorized studies; admin active accounts / all accounts; supervisor revisions with feedback / visible revisions. A zero denominator is shown as a dash."
    ],
    "personalNetwork": [
        "ارتباط‌های جاری حساب شما از اشتراک‌های فعال ارسالی یا دریافتی و برای استاد، مجوزهای بررسی دریافتی. عدد هر گره تعداد ارتباط‌هاست، نه مقالات یکتا. حداکثر هشت ارتباط پرتعداد در گراف و همه ارتباط‌ها در فهرست نمایش داده می‌شوند؛ برای جزئیات روی گره مکث یا انتخاب کنید.",
        "Current relationships from active sent or received shares and, for supervisors, received review grants. Node numbers count links, not unique articles. The graph shows up to eight largest connections and the list shows all; hover or select a node for details."
    ],
    "adminNetwork": [
        "نمای آماری اشتراک‌های معتبر فعلی میان نقش‌ها و مجوزهای بررسی فعال. تعداد ارتباط‌ها شمرده می‌شود، نه افراد یکتا. مستقل از فیلتر تاریخ، بدون نمایش نام یا محتوای خصوصی. برای دیدن تعداد هر گروه روی گره مکث کنید.",
        "Aggregate current valid article shares between roles and active review grants. Values count links, not unique people. Independent of date filters, with no private names or content. Hover over a node to see its count."
    ],
    "calendar": [
        "تقویم روزانه یا سالانه بر اساس تاریخ رویدادها و فیلتر نوع فعالیت؛ در فارسی شمسی و در انگلیسی میلادی. شدت رنگ از صفر تا چهار فعالیت یا بیشتر است؛ در فیلتر مطالعه هر سطح معادل حدود ۳۰ دقیقه است. روی روز انتخاب‌شده، جزئیات همان روز نمایش داده می‌شود.",
        "Daily or yearly calendar using recorded event dates and the activity-type filter; Persian calendar in Persian, Gregorian in English. Intensity ranges from zero to four or more events; the reading filter uses roughly 30-minute levels. Select a day to view its details."
    ]
};

    function placeGuide(heading, key) {
        const definition = chartGuides[key];
        if (!heading || !definition) return;
        let row = heading.parentElement;
        if (!row.classList.contains('matra-chart-heading')) {
            row = document.createElement('div'); row.className = 'matra-chart-heading';
            heading.before(row); row.append(heading);
        }
        let button = row.querySelector('.matra-chart-help');
        const title = () => heading.textContent.trim();
        const english = () => global.i18n?.getLang() === 'en';
        if (!button) {
            button = guide(() => title() + '\n' + definition[english() ? 1 : 0]);
            button.dataset.guideKey = key; row.append(button);
        }
        button.setAttribute('aria-label', (english() ? 'Chart guide: ' : 'راهنمای نمودار: ') + title());
        return button;
    }

    // Accessible contextual help: no expanding card or layout shift.
    let guideCounter = 0;
    function hoverHint(target, message) {
        const id = 'matra-context-tip-' + (++guideCounter);
        let tip = null;
        const hide = () => { if (tip) tip.remove(); tip = null; target.removeAttribute('aria-describedby'); };
        const show = () => {
            if (tip || !target.isConnected) return;
            tip = document.createElement('div'); tip.id = id; tip.className = 'matra-context-tip';
            tip.setAttribute('role', 'tooltip');
            const content = typeof message === 'function' ? message() : message;
            if (target.classList.contains('matra-chart-help')) {
                tip.classList.add('matra-chart-guide-tip');
                const [title, ...description] = content.split('\n');
                const head = document.createElement('strong'); head.textContent = title;
                const body = document.createElement('span'); body.textContent = description.join('\n');
                tip.append(head, body);
            } else tip.textContent = content;
            tip.dir = document.documentElement.dir || 'ltr';
            document.body.append(tip); target.setAttribute('aria-describedby', id);
            const box = target.getBoundingClientRect(), width = tip.offsetWidth, height = tip.offsetHeight;
            tip.style.left = Math.max(8, Math.min(innerWidth - width - 8, box.left + box.width / 2 - width / 2)) + 'px';
            tip.style.top = Math.max(8, box.top >= height + 10 ? box.top - height - 8 : Math.min(innerHeight - height - 8, box.bottom + 8)) + 'px';
        };
        target.addEventListener('pointerenter', show); target.addEventListener('pointerleave', hide);
        target.addEventListener('focus', show); target.addEventListener('blur', hide);
        target.addEventListener('keydown', e => { if (e.key === 'Escape') hide(); });
        // Touch devices can focus the control; tapping elsewhere dismisses it.
        target.addEventListener('click', () => { if (matchMedia('(hover: none)').matches) show(); });
        return target;
    }
    function guide(message) {
        const b = document.createElement('button'); b.type = 'button'; b.className = 'matra-chart-help';
        b.setAttribute('aria-label', global.i18n?.getLang() === 'en' ? 'Chart information' : 'راهنمای نمودار');
        const icon = document.createElement('i'); icon.className = 'bi bi-info-circle'; icon.setAttribute('aria-hidden','true'); b.append(icon);
        return hoverHint(b, message);
    }
    // Remove a detached tooltip when a chart/tab is replaced or the page scrolls.
    const clearHints = () => document.querySelectorAll('.matra-context-tip').forEach(t => {
        const owner = document.querySelector('[aria-describedby="'+t.id+'"]');
        if (owner) { owner.dispatchEvent(new Event('pointerleave')); } else t.remove();
    });
    global.addEventListener('scroll', clearHints, true); global.addEventListener('resize', clearHints);
    document.addEventListener('click', e => { if (!e.target.closest('.matra-chart-help,.matra-network-node')) clearHints(); });
    new MutationObserver(() => document.querySelectorAll('.matra-context-tip').forEach(t => {
        const owner = document.querySelector('[aria-describedby="'+t.id+'"]');
        if (!owner) t.remove(); else if (owner.closest('[hidden]')) owner.dispatchEvent(new Event('pointerleave'));
    })).observe(document.body, {childList:true,subtree:true,attributes:true,attributeFilter:['hidden']});

    global.sasChartExtras = {
        guide: guide,
        placeGuide: placeGuide,
        hoverHint: hoverHint,
        theme: theme,
        font: font,
        tooltip: tooltip,
        externalTooltip: externalTooltip,
        attachExport: attachExport,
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
