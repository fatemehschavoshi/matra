# MATRA — فاز دوم، نسخه 1.4.0

سامانه مطالعه، خلاصه‌نویسی و ارزیابی مقالات علمی. فاطمه سادات چاوشی — 402103216، استاد دکتر فیروزه.

## اجرا

- .NET SDK 10 لازم است. سرور قبلی را متوقف و ZIP را در پوشه مستقل استخراج کنید.
- `RUN-MATRA-v1.4.0.cmd` را اجرا کنید؛ یا `dotnet build -c Debug -warnaserror` و `dotnet run --launch-profile http`.
- وارد http://localhost:5000 شوید. در Reader نشان v1.4.0 باید دیده شود؛ در صورت نیاز Ctrl+F5.
- از ورود آزمایشی نقش پژوهشگر، استاد و مدیر استفاده کنید. اطلاعات مرورگر قبلی را پاک نکنید. در تحلیل پیشرفته > زمان مطالعه، دکمه «افزودن تاریخچه نمونه مطالعه» داده ساختگی مشخص و مختص حساب را وارد می‌کند.

## محدوده

رابط Razor Pages، Bootstrap، JavaScript، PDF.js و JSON آزمایشی. کنترل‌های Mock جایگزین امنیت عملیاتی سرور نیستند. SQL Server، Identity و API اصلی متعلق به فازهای بعدی هستند. خروجی PDF همراه نشانه‌ها با اجازه اعلام‌شده استاد به‌صورت نسخه مستقل ساخته می‌شود؛ اصل سند تغییر نمی‌کند. نام انگلیسی فیلد اصلی است؛ نام فارسی اختیاری فقط در همان مرورگر برای خوشامدگویی ذخیره می‌شود.

## مستندات

- [نگاشت صفحات](docs/REQUIREMENTS-MAPPING.md)
- [قرارداد JSON](docs/DATA-CONTRACT-FA.md)
- [ماتریس پذیرش](docs/ACCEPTANCE-MATRIX.csv)
- [گزارش کنترل کیفیت](docs/QA-FA.md) و `docs/v140-tests/`

## توسعه و آزمون

- `python scripts/build-css.py` برای تولید Bundle از منابع CSS.
- `node scripts/test-v140-contract.js` و سایر آزمون‌های `scripts/test-*.js`.
- `python scripts/test-release-reader.py` (Playwright، Chromium، jsonschema، PyMuPDF). این آزمون کامپوننت با Razor واقعی تفاوت دارد.
- `python scripts/test-release-static.py` برای کنترل منابع و Syntax.
- پس از اجرای .NET، `python scripts/test-razor-e2e.py --base-url http://localhost:5000`.
- قبل از تحویل، `dotnet build -c Release -warnaserror` را نیز اجرا کنید.

## Git

تاریخچه محلی حفظ شده است. ابتدا `git status`، سپس remote واقعی مخزن دانشجو را تنظیم و لینک را در مستند تحویل درج کنید. App_Data، bin، obj و اطلاعات محیطی نباید منتشر شوند. وضعیت پذیرش کامل در ماتریس صریحاً Not Verified است؛ از اعلام پذیرش بدون شواهد خودداری کنید.
