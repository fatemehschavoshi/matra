# MATRA — Phase 2 v1.0.3

نسخه اصلاحی رابط مطالعه و داشبورد. ابتدا سرور قبلی را متوقف کنید و `RUN-MATRA-v1.0.3.cmd` را در پوشه جدید اجرا کنید. کنار عنوان مقاله باید v1.0.3 دیده شود. داده‌های مرورگر را پاک نکنید. گزارش دقیق محدوده و آزمون‌ها: [V103-QA-FA.md](docs/V103-QA-FA.md).

# سامانه مطالعه، خلاصه‌نویسی و ارزیابی مقالات علمی — مترا

**دانشجو:** فاطمه سادات چاوشی
**شماره دانشجویی:** 402103216
**استاد:** سرکار خانم دکتر فیروزه
**درس:** طراحی وب
**سال تحصیلی:** ۱۴۰۵–۱۴۰۶

## Phase 2 v1.0.1 Final — Reader & Home polish

نسخه اصلاحی بر پایه فایل Final ارسالی کاربر. در Reader نشان `v1.0.1` کنار عنوان مقاله ظاهر می‌شود. از فایل `RUN-MATRA-v1.0.1.cmd` در پوشه استخراج‌شده اجرا کنید؛ ابتدا سرور نسخه قبلی را متوقف کنید. داده‌های مرورگر را پاک نکنید. رابط Reader و Home از URLهای نسخه‌دار مستقل استفاده می‌کند. [گزارش آزمون جدید](docs/V101-READER-HOME-FA.md) | [آزمون مرورگر](docs/final-tests/v101-browser-results.json).

## Phase 2 v1.0 Final — UI & QA

[گزارش نهایی فارسی](docs/FINAL-PHASE2-FA.md) | [نتیجه آزمون‌ها](docs/final-tests/summary.json) | [ماتریس تطابق](docs/ACCEPTANCE-MATRIX.csv). قرارداد JSON 1.0.0 بدون تغییر Schema تثبیت شده است. اصلاح نهایی Reader، تایمر، نشانک، نظر متصل به متن، داشبورد و نظم صفحات. برای اجرا از .NET SDK 10 استفاده شود؛ Build واقعی .NET در محیط آزمون انجام نشده است.

## Phase 2 v1.0 RC4 — PDF Reader UX

[گزارش اصلاحات Reader و تست‌ها](docs/RC4-PDF-READER-FA.md). ابزارهای تفکیک‌شده، منوی متن و کپی، پیمایش پیوسته، و خروجی مستقل PDF همراه نشانه‌های شخصی. قرارداد داده‌ها بدون تغییر باقی مانده است. خروجی PDF تکمیلی با درخواست کاربر خارج از محدوده اولیه فاز اول اضافه شده است.

## Phase 2 v1.0 RC3 — Candidate

[گزارش اصلاحات و آزمون](docs/RC3-QA-FA.md) | [قرارداد داده‌های فاز دوم](docs/RC3-CONTRACT-FA.md) | [تطابق صفحات](docs/REQUIREMENTS-MAPPING.md) | [ماتریس پذیرش](docs/ACCEPTANCE-MATRIX.csv).

PDF Reader حرفه‌ای‌تر، ثبت و گزارش واقعی زمان مطالعه، تقویم کامل، گزارش‌های تفکیک‌شده و پنج مرحله تعاملی صفحه اصلی. JSON Schema تکمیل‌شده و manifest همراه بسته است. فایل PDF اصلی و داده‌های موجود RC2 حفظ می‌شوند. از `dotnet run --launch-profile http` پس از Build با SDK 10 استفاده کنید. محدودیت‌های تست و موارد خارج از محدوده در گزارش RC3 مشخص‌اند.

## Phase 2 v1.0 RC2 — Fixed-12

[گزارش اصلاحات RC2](docs/FIX12-QA-FA.md) | [ماتریس پذیرش](docs/ACCEPTANCE-MATRIX.csv). مسیر دریافت فایل نمونه از درخواست مستقیم PDF مستقل شده است. فایل‌های نمونه از `/data/sample-files/{id}.json` با بررسی شناسه، اندازه و SHA-256 خوانده می‌شوند؛ فایل‌های کاربر همچنان در IndexedDB هستند. قرارداد اصلی JSON و PDF.js تغییر نکرده است. آزمون 204 شبیه‌سازی‌شده با Reader موفق است؛ Build و اجرای واقعی Razor در این محیط مسدود/در دسترس نیست. گزارش‌های قدیمی صرفاً تاریخی‌اند.

```powershell
dotnet build -c Debug -warnaserror
dotnet build -c Release -warnaserror
dotnet run --launch-profile http
```

پس از اجرا، `http://localhost:5000/pdf-diagnostics.html` را باز کنید. در RC2 باید نتیجه نمونه `SUCCESS`، `transport: sample-json` و `bytes: 5392` باشد، حتی اگر مسیر قدیمی PDF هنوز 204 باشد. پاک کردن داده‌های مرورگر لازم نیست. برای نصب منابع رسمی اختیاری PDF.js از `scripts/install-pdfjs-assets.ps1` استفاده کنید. برای تولید مجدد بسته فایل‌های نمونه `python scripts/build-sample-transport.py` را اجرا کنید.

## Phase 2 v1.0 RC1 — Fixed-11

[گزارش پذیرش و محدودیت‌ها](docs/FIX11-QA-FA.md) | [ماتریس ۱۲۴ شناسه](docs/ACCEPTANCE-MATRIX.csv). اصلاح PDF.js و تشخیص مرحله خطا، Glow فقط در صفحه اصلی، داشبوردهای خلوت‌تر، تقویم تاریخ‌دار شمسی/میلادی و کنترل ترجمه. ۱۶۷ تست Node و ۲۰ بررسی فایل/کامپوننت موفق؛ Build و اجرای واقعی Razor/Worker هنوز تأیید نشده است. این نسخه کاندیدای تحویل است. برای اجرا `dotnet run --launch-profile http` و برای بررسی PDF به `http://localhost:5000/pdf-diagnostics.html` بروید. مراحل پذیرش و راه نصب منابع اختیاری PDF.js در گزارش بالا آمده‌اند.

## Fixed-10 — نسخه اصلاح‌شده برای آزمون

[گزارش جدید QA](docs/FIX10-QA-FA.md) | [ماتریس پذیرش](docs/ACCEPTANCE-MATRIX.csv). ۱۶۷ آزمون Node، ۹ آزمون کامپوننت آفلاین Chromium و دو بررسی مستقل فایل/Schema موفق بوده‌اند. پذیرش واقعی Razor/Worker و Build هنوز Not Verified است. مستندات نسخه‌های قبلی تاریخی‌اند و نتیجه پذیرش Fixed-10 نیستند. برای اجرا و آزمون واقعی به گزارش جدید مراجعه کنید.

## Fixed-9 Candidate — اصلاحات اولویت‌دار و پذیرش مشروط

**این نسخه هنوز پذیرش نهایی نشده است.** گزارش جدید: [QA](docs/FIX9-QA-FA.md) و [ماتریس ۱۲۴ شناسه](docs/ACCEPTANCE-MATRIX.csv). داده و schema اصلی ثابت هستند. ۱۶۳ آزمون Node و ۷ آزمون offline Chromium موفق، Build واقعی و HTTP/Razor/Worker تأیید نشده‌اند. آزمون‌های قدیمی در docs سابقه نسخه‌های قبل هستند و ادعای نتیجه نسخه فعلی محسوب نمی‌شوند.

روش اجرا: .NET SDK 10، `dotnet build -c Debug -warnaserror` و `dotnet build -c Release -warnaserror`؛ سپس `dotnet run --launch-profile http` و باز کردن `http://localhost:5000`. برای smoke test واقعی `py -m pip install playwright`، `py -m playwright install chromium` و `py scripts/test-razor-e2e.py` در ترمینال دوم. چهار ورود دمو صریح در صفحه ورود قرار دارند. برای جزئیات و آزمون دستی QA را ببینید. تاریخچه محلی Git همراه سورس است؛ remote عمومی ایجاد نشده است.

## نسخه ۸ — PDF و تحلیل فعالیت‌های روزانه (کاندیدای تست)

[گزارش نسخه ۸](docs/PHASE2-FIX8-REPORT-FA.md). قرارداد ۱۶ مجموعه JSON نسخه 1.0.0 ثابت است. تاریخچه مصنوعی جدید برای مقایسه ماهانه و سالانه افزوده شده است. زمان فعال مطالعه در همین مرورگر و جدا از قرارداد اصلی ثبت می‌شود. PDF.js با مسیر سازگاری و fallback محلی اصلاح شده؛ در Chromium بدون سرور Razor آزموده شده است. Build واقعی و Worker مستقل هنوز تأیید نشده‌اند.

**برای مشاهده داده‌های نمونه جدید:** در مرورگری که قبلاً نسخه قدیمی اجرا شده، تنظیمات ← بازنشانی داده‌های آزمایشی. فقط در صورتی که داده‌های علمی و فایل‌های محلی قبلی را نیاز ندارید این کار را تأیید کنید. حساب‌های ثبت‌شده سرور و تنظیمات ظاهر حذف نمی‌شوند.

برای کنترل اجباری کامپایل و هشدارها در Windows، در ریشه پروژه اجرا کنید:

```powershell
powershell -ExecutionPolicy Bypass -File .\scripts\verify-build.ps1
```

سپس فقط در صورت موفقیت Build:

```powershell
dotnet run
```

## معرفی پروژه

مترا یک وب‌اپلیکیشن برای مدیریت چرخه کامل مطالعه مقالات علمی است. پژوهشگران می‌توانند مقالات خود را ثبت و دسته‌بندی کنند، آن‌ها را در محیط PDF مطالعه کنند، خلاصه نسخه‌بندی‌شده و یادداشت بنویسند، با همکلاسی‌ها به اشتراک بگذارند و از استاد بازخورد دریافت کنند.

## فناوری‌های استفاده‌شده

- **Framework:** ASP.NET Core (Razor Pages)
- **Frontend:** HTML5, CSS3, JavaScript (Vanilla)
- **UI Framework:** Bootstrap 5.3.9 (RTL/LTR dual)
- **PDF Reader:** PDF.js (local)
- **Charts:** Chart.js 4 + chartjs-plugin-zoom (interactive zoom/pan)
- **Icons:** Bootstrap Icons 1.13.2
- **Fonts:** Vazirmatn, Manrope

### توجیه انتخاب‌های فنی نسبت به مرجع MatDash Pro

مرجع طراحی ظاهری، قالب MatDash Pro Bootstrap 5 است. تفاوت‌های عمدی زیر با
پشته فنی آن قالب، بر اساس محدودیت‌های فاز Mock (بدون backend واقعی، اجرای
کاملاً آفلاین و محلی) انتخاب شده و ظاهر نهایی همان سبک MatDash است:

| مرجع MatDash | این پروژه | دلیل |
|---|---|---|
| ApexCharts | Chart.js 4 + chartjs-plugin-zoom | ApexCharts وابسته به CDN/باندل سنگین است؛ Chart.js 4 کاملاً محلی (local) بارگذاری می‌شود، سبک‌تر است و رسم تدریجی، تولتیپ دوزبانه، زوم/پن و تم‌آگاهی را با همان کیفیت پیاده کرده‌ایم (سبک ApexCharts: ناحیه نرم، میله گرد، donut). |
| آیکون‌های Solar/Tabler | Bootstrap Icons 1.13.2 | در فاز Mock باید همه assetها محلی باشند؛ Solar آیکون‌فونت رسمی ندارد و SVG تک‌تک آیکون‌ها را جداگانه می‌طلبد؛ Bootstrap Icons همان زبان بصری را با یک فایل محلی می‌دهد. |
| DataTables | جدول دوزبانه اختصاصی (renderTable) | DataTables افزونه jQuery است و کل jQuery را وارد می‌کند؛ پیاده‌سازی سبک فعلی جستجو/صفحه‌بندی/عملیات ردیف را دوزبانه (fa/en) و RTL-آگاه دارد. |
| TinyMCE/Quill | textarea استاندارد + شمارنده کلمات | ویرایشگر WYSIWYG خارجی به build و CDN نیاز دارد؛ فاز Mock آن را الزامی نمی‌کرد. |

اگر استاد در فاز بعدی ApexCharts/Solar را الزامی کرد، جایگزینی فقط در
`wwwroot/js/core/chart-theme.js` و `chart-extras.js` متمرکز است (یک نقطه تغییر).

## محدودیت‌های امنیتی فاز Mock (صریح)

بخش‌های زیر **شبیه‌سازی سمت کلاینت** هستند و در فاز واقعی باید با
احراز هویت/Authorization سرور جایگزین شوند — این مستندسازی خواستهٔ
بررسی دقیق‌تر (بند ۱۱ فهرست ایرادها) است:

- **کنترل مالکیت `articleId` / `grantId`:** فیلتر دسترسی نقش‌ها را در
  هر درخواست چک می‌کند، اما «مالکیتِ رکورد» فقط در
  `MockDataService` (سمت کلاینت) بررسی می‌شود. در پروژه واقعی این چک
  باید در هندلرهای سرور انجام شود.
- **گذرواژه‌ها:** کاربران `dataset.json` فیلد گذرواژه ندارند؛ برای
  ورود با حساب‌های نمونه گذرواژه ثابت نمونه `matra1405` وجود دارد؛ ورود یک‌کلیکی دمو نیز قابل استفاده است. گذرواژه حساب‌های جدید با PBKDF2 و salt ذخیره می‌شود؛ خواندن هش قدیمی برای سازگاری رکوردهای محلی باقی مانده است. این مکانیسم صرفاً آزمایشی است و برای تولید کافی نیست.
- **داده‌ها:** `dataset.json` داخل wwwroot است چون کل دیتای نمونهٔ
  عمومی است؛ فقط فایل `registered-users.json` به `App_Data` (خارج از
  مسیر سروشده) منتقل شد.

## پیش‌نیازها

- .NET SDK 10 (net10.0؛ فناوری مصوب، بدون تغییر TargetFramework)
- مرورگر مدرن (Chrome, Edge, Firefox, Safari)

## روش اجرا

```bash
# 1. Extract the ZIP
unzip Matra.zip
cd matra-fixed

# 2. Restore dependencies
dotnet restore

# 3. Build project
dotnet build

# 4. Run application
dotnet run
```

پس از اجرا، پروژه در آدرس‌های زیر در دسترس خواهد بود:
- HTTP: `http://localhost:5000`
- HTTPS: `https://localhost:5001`

برای ارائه، اجرا با `ASPNETCORE_ENVIRONMENT=Production` توصیه می‌شود تا صفحات خطای برندشده (۴۰۳/۴۰۴/۵۰۰) فعال شوند.

## ورود به سامانه

برای ورود از ایمیل و گذرواژه حساب خود استفاده کنید. ثبت‌نام عمومی حساب با نقش «پژوهشگر» می‌سازد؛ نقش‌های «استاد» و «مدیر» توسط مدیر سامانه تعیین می‌شوند.

حساب‌های نمونه dataset در جدول زیر برای بررسی محلی در دسترس‌اند (این جدول صرفاً مستندات توسعه است و در رابط کاربری نمایش داده نمی‌شود):

| نام نمایشی | ایمیل | نقش | وضعیت | گذرواژه نمونه |
|-----|-------|-----|-------|-------|
| (همه ردیف‌های نمونه dataset) | — | — | — | `matra1405` |
| زهرا | student@matra.ir | پژوهشگر | فعال |
| فاطمه | student2@matra.ir | پژوهشگر | فعال |
| مریم | student3@matra.ir | پژوهشگر | فعال |
| دکتر نصیری | supervisor@matra.ir | پژوهشگر + استاد | فعال |
| دکتر کریمی | supervisor2@matra.ir | پژوهشگر + استاد | فعال |
| مدیر سامانه | admin@matra.ir | مدیر | فعال |
| رضا تقی | reza.taghavi@matra.ir | پژوهشگر | غیرفعال |

## ساختار پروژه

```
Matra/
├── Pages/                         # صفحات Razor
│   ├── Index.cshtml               # صفحه اصلی
│   ├── Account/                   # ورود / ثبت‌نام / پروفایل / خروج
│   ├── Public/                    # درباره، بلاگ، راهنما، سوالات، تماس، حریم خصوصی، قوانین
│   ├── Errors/                    # صفحات خطای برندشده (403/404/500/حساب غیرفعال)
│   ├── Researcher/                 # پنل پژوهشگر (داشبورد، مقالات، مطالعات، اشتراک، مجوزها)
│   ├── Supervisor/                # پنل استاد (بررسی‌ها)
│   ├── Admin/                     # پنل مدیریت (داشبورد، کاربران، دسته‌ها، گزارش‌ها)
│   ├── Reader/                    # محیط مطالعه PDF
│   ├── Settings/                  # شخصی‌سازی
│   └── Shared/                    # Layout و Partials
├── Infrastructure/                # فیلتر کنترل دسترسی مسیرها
├── wwwroot/
│   ├── css/                       # سیستم طراحی ماژولار (tokens/components/pages + interactions)
│   ├── js/
│   │   ├── core/                  # i18n, settings, data-service, chart-theme, chart-extras, interactions
│   │   └── features/              # رفتار اختصاصی هر صفحه
│   ├── data/                       # dataset.json + schema + public-content.json
│   ├── lib/                       # bootstrap / bootstrap-icons / chartjs + zoom plugin / pdfjs (local)
│   └── samples/                   # PDF نمونه
├── docs/                          # مستندات پروژه (ماتریس نیازمندی‌ها، گزارش تست، تاریخچه تغییرات)
├── scripts/                       # اسکریپت‌های تست Node
├── Matra.csproj
├── Program.cs
├── appsettings.json
└── README.md
```

## قرارداد داده

داده‌های نمونه در `wwwroot/data/dataset.json` نگهداری می‌شوند (۱۶ مجموعه: کاربران، مقالات، دسته‌ها، مطالعات، خلاصه‌ها، نسخه‌ها، یادداشت‌ها، اشتراک‌ها، نظرات، مجوزها، بازخوردها، فایل‌ها، حاشیه‌های PDF و لاگ فعالیت). مطالب عمومی (بلاگ/سوالات/راهنما) در `wwwroot/data/content/public-content.json` جدا هستند.

تغییرات کاربر در `localStorage` مرورگر ذخیره می‌شود؛ برای بازنشانی داده‌های نمایشی، «پاک‌کردن داده‌های سایت» مرورگر را اجرا کنید.

## مستندات

- [ماتریس تطابق نیازمندی‌ها](docs/REQUIREMENTS-MAPPING.md)
- [گزارش تست](docs/TEST-REPORT.md)
- تاریخچه تغییرات: `docs/PHASE-1-CHANGELOG.md` تا `docs/PHASE-3-CHANGELOG.md`

## وضعیت پیاده‌سازی

- ✅ پوشش کامل نیازمندی‌های کارکردی
- ✅ اعتبارسنجی سمت کاربر و سرور
- ✅ PDF Reader واقعی با PDF.js (جست‌وجوی متن، هایلایت، نشانک، نظر متصل به متن)
- ✅ چهار گزارش مدیریتی با نمودارهای تعاملی (زوم/پن/تولتیپ غنی)
- ✅ Responsive کامل (منوی موبایل offcanvas در همه عرض‌ها)
- ✅ پشتیبانی کامل فارسی/انگلیسی با RTL/LTR
- ✅ ۸ پوسته + ۶ رنگ تأکیدی + اندازه فونت + موقعیت سایدبار
- ✅ نوار پیشرفت رنگی تعاملی روی کارت‌ها و پیگیری روند مطالعه

## پشتیبانی دوزبانه (fa/en)

- `wwwroot/js/core/i18n.js` — موتور ترجمه با `window.i18n.t(key)`
- `wwwroot/js/core/translations.js` — فرهنگ واژه‌های fa/en
- `wwwroot/js/core/settings.js` — پوسته/رنگ/فونت/سایدبار
- `wwwroot/css/base/tokens.css` — توکن‌های طراحی روشن/تاریک
- بارگذاری i18n پیش از سایر اسکریپت‌ها در `_BaseLayout.cshtml`
- ویژگی `data-i18n` ترجمه خودکار پس از `DOMContentLoaded` و تغییر زبان
- سمت سرور زبان از کوکی `sas_lang` خوانده می‌شود تا نخستین رندر بدون چشمک درست باشد

## تعاملات بصری

- **هاله نرم کارت‌ها (Soft Accent Glow)** (`wwwroot/css/components/cards.css`): به‌جای نوارهای رنگی کنار کارت‌ها، هاله‌ای شعاعی از رنگ اختصاصی هر کارت (`--card-accent-rgb`) در گوشه قرار می‌گیرد که هنگام hover/focus شدت پیدا می‌کند؛ فقط کارت‌های تعاملی حداکثر ۳ پیکسل حرکت می‌کنند و `prefers-reduced-motion` رعایت می‌شود.
- **نوار پیشرفت انیمیشنی**: سهم هر شاخص از کل (پیشرفت مطالعه‌ها) با نوار گرادیانی متحرک نمایش داده می‌شود.
- **نوار پیشرفت مطالعه صفحه**: نوار نازک بالای صفحه در صفحات طولی میزان مطالعه صفحه را نشان می‌دهد.
- **نمودارهای تعاملی**: زوم با اسکرول/کشیدن، پن، دکمه بازنشانی بزرگ‌نمایی، تولتیپ دوزبانه با درصد و مجموع.

## مسیرهای اصلی

- عمومی: `/`، `/about`، `/blog`، `/blog/{slug}`، `/help`، `/faq`، `/contact`، `/privacy`، `/terms`
- حساب: `/account/login`، `/account/register`، `/account/profile`، `/account/logout`
- پژوهشگر: `/researcher/dashboard`، `/researcher/articles` و `/researcher/articles/{create · edit/{id} · details/{id} · archive · sharing/{id} · discussion/{id}}`، `/researcher/studies` (+ `details/{id}` و history)، `/researcher/sharing`، `/researcher/reviewgrants`
- استاد: `/supervisor/reviews`، `/supervisor/reviews/{grantId}`
- مدیر: `/admin/dashboard`، `/admin/users`، `/admin/categories`، `/admin/reports` (+ users/articles/studies/collaboration)
- محیط PDF: `/reader`
- خطاها: `/errors/403`، `/errors/404`، `/errors/500`، `/errors/inactive-account`
- تنظیمات: `/settings`

مسیرهای قدیمی (`/Public/*`، `/Errors/Forbidden|NotFound|ServerError`) با ریدایرکت دائمی به مسیرهای جدید کار می‌کنند. `sitemap.xml` فقط صفحات عمومی را ایندکس می‌کند.

## قابلیت‌های شاخص

- **محیط مطالعه شش‌تبی**: خلاصه (شمارنده، هشدار ذخیره‌نشده، تعارض نسخه)، پیوست‌ها، یادداشت، نسخه‌ها، بازخورد، مجوز بررسی
- **PDF Reader کامل**: جست‌وجوی متن با پرش و هایلایت، هایلایت خصوصی، نشانک، ادامه از آخرین صفحه، زوم ۲۵–۴۰۰٪، Fit Width/Page
- **کتابخانه سه‌تبی**: جست‌وجو در عنوان/چکیده/متن PDF، فیلتر دسته و وضعیت، مرتب‌سازی، نمایش کارت/جدول، صفحه‌بندی
- **فرم مقاله + آپلود PDF (سقف ۲۵MB)** با یکتایی DOI برای هر پژوهشگر
- **ثبت‌نام با اعتبارسنجی کامل** و ایجاد حساب پژوهشگر
- **چهار گزارش مدیریتی** با فیلتر تاریخ، KPI، نمودارهای تم‌محور و جدول آماری صفحه‌بندی‌شده
- **صفحه اصلی ۱۲ بخشی** با Marquee متحرک، پیش‌نمایش بلاگ و سوالات
- **بلاگ آموزشی ۱۲ مطلب، سوالات متداول ۲۶ سوال با جست‌وجو و ۸ دسته**
- داشبورد پژوهشگر و مدیر با نمودارهای تعاملی و Timeline فعالیت
