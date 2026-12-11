> Fixed-10: This is the historical requirements mapping, not a full acceptance result. See FIX10-QA-FA.md and ACCEPTANCE-MATRIX.csv.

# ماتریس تطابق صفحات با نیازمندی‌ها

> فاز دوم — Frontend با داده Mock JSON. این نسخه پس از **فاز ۳ تکمیل قابلیت‌ها**
> به‌روزرسانی شده است: ۶ تب ورک‌اسپیس، ابزارهای کامل PDF (FR-36/37/38 + FR-14 + FR-10)،
> BR-45 و BR-04، ثبت‌نام واقعی FR-01، ۴ گزارش استاندارد، صفحه اصلی ۱۲ بخشی،
> FAQ بیست‌سوالی و راهنمای هشت‌بخشی (فاز ۲: صفحات غایب + مسیرها).

## جدول اصلی (الزامی استاد) — مطابق Route Registry مرحله ۱۱

| شناسه | صفحه | مسیر | FR مرتبط | Use Case | نقش مجاز |
|-------|------|------|----------|----------|----------|
| P-01 | صفحه اصلی | `/` | مسیر عمومی | — | عمومی |
| P-02 | درباره ما | `/about` | پشتیبان | — | عمومی |
| P-03 | راهنمای استفاده | `/help` | پشتیبان | — | عمومی |
| P-04 | سؤالات متداول | `/faq` | پشتیبان | — | عمومی |
| P-05 | تماس با ما | `/contact` | پشتیبان | — | عمومی |
| P-06 | حریم خصوصی | `/privacy` | پشتیبان | — | عمومی |
| P-07 | قوانین استفاده | `/terms` | پشتیبان | — | عمومی |
| P-08 | وبلاگ آموزشی | `/blog` | پشتیبان (محتوای ثابت) | — | عمومی |
| P-09 | جزئیات مطلب | `/blog/{slug}` | پشتیبان | — | عمومی |
| P-10 | ورود | `/account/login` | FR-02 | UC-01 تا UC-03 | مهمان |
| P-11 | ثبت‌نام | `/account/register` | FR-01 | UC-01 تا UC-03 | مهمان |
| P-12 | پروفایل کاربر | `/account/profile` | FR-03 | UC-01 | همه |
| P-13 | داشبورد پژوهشگر | `/researcher/dashboard` | FR-17, FR-31 | UC-11 تا UC-13 | پژوهشگر |
| P-14 | کتابخانه مقالات | `/researcher/articles` | FR-07, FR-13, FR-14* | UC-04 تا UC-13 | پژوهشگر |
| P-15 | ثبت مقاله | `/researcher/articles/create` | FR-06, FR-10*, FR-12 | UC-04 تا UC-10 | پژوهشگر |
| P-16 | جزئیات مقاله | `/researcher/articles/details/{articleId}` | FR-07 | UC-04 تا UC-13 | مالک/گیرنده |
| P-17 | ویرایش مقاله | `/researcher/articles/edit/{articleId}` | FR-08, FR-10*, FR-12 | UC-04 تا UC-10 | مالک |
| P-18 | مقالات آرشیوشده | `/researcher/articles/archive` | FR-15 | UC-04 تا UC-10 | مالک |
| P-19 | مطالعات من | `/researcher/studies` | FR-17, FR-18 | UC-11 تا UC-13 | پژوهشگر |
| P-20 | محیط مطالعه | `/researcher/studies/details/{studyId}` | FR-18 تا FR-22, FR-28, FR-31 | UC-11 تا UC-16 | صاحب مطالعه (+ استاد مجاز، فقط‌خواندنی) |
| P-21 | تاریخچه مطالعات | `/researcher/studies/history` | FR-19 | UC-13 | پژوهشگر |
| P-22 | مرکز اشتراک‌گذاری | `/researcher/sharing` | FR-23 تا FR-25 | UC-17 تا UC-19 | پژوهشگر |
| P-23 | مدیریت اشتراک مقاله | `/researcher/articles/sharing/{articleId}` | FR-23, FR-24, FR-25 | UC-17 تا UC-19 | مالک مقاله |
| P-24 | گفت‌وگوی مقاله | `/researcher/articles/discussion/{articleId}` | FR-26, FR-27 | UC-17 تا UC-19 | مالک / گیرنده ViewComment |
| P-25 | مجوزهای بررسی استاد | `/researcher/reviewgrants` | FR-28 | UC-17 تا UC-19 | پژوهشگر |
| P-26 | مطالعات مجاز برای بررسی | `/supervisor/reviews` | FR-29 | UC-20 تا UC-23 | استاد مجاز |
| P-27 | جزئیات بررسی مطالعه | `/supervisor/reviews/{grantId}` | FR-29 تا FR-32 | UC-20 تا UC-23 | استاد مجاز |
| P-28 | PDF Reader | `/reader/{articleId}` | FR-33 تا FR-38* | UC-24 تا UC-27 | پژوهشگر دارای دسترسی |
| P-29 | داشبورد مدیریت | `/admin/dashboard` | FR-39 | UC-28 تا UC-30 | مدیر |
| P-30 | مدیریت کاربران | `/admin/users` | FR-04, FR-05 | UC-28 تا UC-30 | مدیر |
| P-31 | مدیریت دسته‌بندی | `/admin/categories` | FR-11 | UC-28 تا UC-30 | مدیر |
| P-32 | مرکز گزارش‌ها | `/admin/reports` | FR-39 | UC-28 تا UC-30 | مدیر |
| P-33 | گزارش کاربران | `/admin/reports/users` | FR-39 | UC-28 تا UC-30 | مدیر |
| P-34 | گزارش مقالات | `/admin/reports/articles` | FR-39 | UC-28 تا UC-30 | مدیر |
| P-35 | گزارش پیشرفت مطالعه | `/admin/reports/studies` | FR-39 | UC-28 تا UC-30 | مدیر |
| P-36 | گزارش اشتراک و بازخورد | `/admin/reports/collaboration` | FR-39 | UC-28 تا UC-30 | مدیر |
| P-37 | Forbidden | `/errors/403` | — | — | عمومی |
| P-38 | Not Found | `/errors/404` | — | — | عمومی |
| P-39 | Server Error | `/errors/500` | — | — | عمومی |
| P-40 | حساب غیرفعال | `/errors/inactive-account` | BR-40 | — | عمومی |
| — | خروج از حساب | `/account/logout` | FR-02 | UC-03 | همه |
| — | تنظیمات شخصی‌سازی | `/settings` | مرحله ۵ | — | همه |

`*` ستاره‌دارها = FRهایی که بخشی از آن‌ها در فاز ۳ تکمیل می‌شود
(FR-14 جستجوی متن PDF، FR-10 آپلود فایل، FR-36 تا FR-38 ابزارهای پیشرفته PDF).

## مسیرهای قدیمی (ریدایرکت دائمی)

مسیرهای `/Public/*` و `/Errors/Forbidden|NotFound|ServerError` و `/Error` با
ریدایرکت ۳۰۱ به مسیرهای جدید نگه داشته شده‌اند (برای بوکمارک‌های قبلی).

## پوشش FRها — وضعیت پس از فاز ۳

**تمام ۳۹ FR اکنون در Frontend با Mock پیاده و قابل آزمایش‌اند:**

- FR-01 (ثبت‌نام واقعی با ذخیره در registered-users.json)، FR-10 (آپلود PDF ≤۲۵MB)،
  FR-14 (جستجوی متن PDF در کتابخانه)، FR-21 (پیوست‌های خلاصه با ظرفیت ۳ و سقف ۱۰MB)،
  FR-36/37/38 (هایلایت، نشانک + ادامه از آخرین صفحه، نظر متصل به متن) — ✅ فاز ۳
- BR-04 (یکتایی DOI هر مالک) و BR-45 (تعارض نسخه با rowVersion + اعلان) — ✅ فاز ۳
- FR-15، FR-23..27، FR-29..32 (صفحات P-18/P-23/P-24/P-27) — ✅ فاز ۲
- بقیه FRها از فازهای قبل.

## پشتیبانی دوزبانه (fa/en)

- `wwwroot/js/core/translations.js` — فرهنگ واژه fa/en با پاریتی کامل (۶۷۲ کلید در هر زبان؛ ممیزی با `scripts/collect_i18n_keys.js`: صفر کلید استفاده‌شده‌ی تعریف‌نشده).
- `wwwroot/js/core/i18n.js` — موتور ترجمه، تعویض RTL/LTR و فونت، تاریخ شمسی/میلادی، اعداد فارسی/لاتین، سینک بین تب‌ها.
- محتوای بلاگ: `wwwroot/data/content/public-content.json` — متن fa (قرارداد اصلی) + آینهٔ en برای هر مطلب.

## داده‌ها

- `wwwroot/data/dataset.json` — قرارداد ۱۶ موجودیتی / ۷۴ رکورد، دست‌نخورده.
- `wwwroot/data/content/public-content.json` — محتوای عمومی طبق §12.1: `blogPosts` (۶ مطلب) + `faqs` (۲۰ سوال) + `guides` (۸ بخش) + دسته‌های ثابت؛ **مستقل از dataset** و بدون افزودن موجودیت جدید.
- `wwwroot/data/registered-users.json` — حساب‌های ایجادشده با FR-01 (فقط نقش Student؛ منبع لاگین و ادغام mock).

## SEO

- `wwwroot/sitemap.xml` — فقط صفحات عمومی ایندکس‌پذیر (خانه، صفحات عمومی و ۶ مطلب بلاگ).
- `wwwroot/robots.txt` — مسدودسازی `/account`, `/researcher`, `/supervisor`, `/admin`, `/reader`, `/settings`, `/errors`.
