# PDF Reader — معماری فاز دوم MATRA v1.4.2

نقطه ورود `wwwroot/js/features/reader/reader.mjs` است. Razor آن را با `type="module"` و `asp-append-version` بارگذاری می‌کند. وابستگی‌ها import/export واقعی دارند و مرورگر آن‌ها را به‌صورت بومی بارگذاری می‌کند؛ فایل bundle یا فایل monolithic جایگزین وجود ندارد. `Program.cs` از قبل MIME مربوط به `.mjs` را تنظیم می‌کند. `preferences.js` و `session.js` به شکل اسکریپت‌های مستقل defer برای تنظیم کاغذ/تمرکز و تایمر اجرا می‌شوند؛ این دو به DOMContentLoaded وابسته‌اند.

| فایل | مسئولیت |
|---|---|
| reader.mjs | راه‌اندازی یک‌باره و اتصال چرخه حیات |
| state.mjs | وضعیت مشترک داخلی سند، صفحه، ابزار و رندر؛ بدون namespace عمومی جدید |
| document-loader.mjs | FR-33 و BR-44؛ بررسی مجوز، بارگیری و مدیریت خطا |
| page-renderer.mjs | رندر Canvas، text layer و لایه نشانه‌ها |
| page-layout.mjs | نمایش پیوسته/دوصفحه‌ای، پیش‌نمایش‌ها و تصاویر بندانگشتی |
| navigation.mjs | FR-34؛ پیمایش، Zoom و Fit |
| geometry.mjs | تبدیل مختصات نرمال‌شده هنگام چرخش |
| search.mjs | FR-35؛ جستجو، نتیجه فعال و پرش به عبارت |
| search-index.mjs | نرمال‌سازی متن فارسی و لاتین همراه نگاشت موقعیت |
| selection.mjs | انتخاب و کپی متن و منوی انتخاب |
| keyboard.mjs | میانبرهای صفحه‌کلید و انتخاب سند |
| annotations.mjs | FR-36؛ عملیات نشانه‌ها و Undo/Redo |
| drawing-tools.mjs | قلم، ماژیک، پاک‌کن و رویدادهای اشاره‌گر |
| text-editor.mjs | ویرایش، تغییر اندازه، جابه‌جایی و حذف نوشته |
| text-layout.mjs | محاسبه اندازه و خطوط متن مشترک بین رندر و خروجی |
| editor.mjs | ویرایشگر شناور مشترک |
| comments.mjs | FR-38 و BR-27 تا BR-31؛ کامنت متصل به متن و مراجعه به محل آن |
| bookmarks.mjs | FR-37؛ ثبت و وضعیت نشانک |
| study-panel.mjs | پنل مطالعه، تب‌ها، فیلترها و موقعیت پنل |
| toolbar.mjs | نوار ابزار و پیکربندی ابزارها |
| export.mjs | خروجی PDF اصلی/نشانه‌دار، JSON، CSV و چاپ |
| ui.mjs | ساخت کنترل‌ها، ترجمه و escape متن |
| preferences.js | تم کاغذ و Focus mode |
| session.js | زمان مطالعه فعال و مدیریت جلسه |

ماژول‌ها از state.mjs برای وضعیت مشترک استفاده می‌کنند. برخی فرمان‌ها و عملیات رندر به‌صورت دوطرفه به یکدیگر وابسته‌اند، ولی importهای حلقوی صرفاً به توابع اشاره دارند و در زمان ارزیابی اولیه فراخوانی نمی‌شوند. بارگذاری ورودی فقط پس از آماده بودن DOM انجام می‌شود. دسترسی به فایل و داده همچنان از سرویس‌های قبلی و کنترل‌های Mock عبور می‌کند. Schema و داده‌های موجود تغییر نکرده‌اند. این بازسازی شامل بازنویسی الگوریتم‌های PDF.js یا تبدیل سامانه به Backend نیست.

## آزمون

- `node scripts/test-reader-modules.mjs`: import واقعی فایل‌ها در Node، اتصال گراف ماژول‌ها و کنترل توابع هندسی و جستجو.
- `python scripts/test-release-reader.py`: اجرای ماژول‌های واقعی در Chromium با import map و Blob URL در محیط آفلاین. تنها مسیر importها برای Fixture تغییر می‌کند، نه منطق ماژول‌ها.
- `python scripts/test-release-static.py --baseline PATH_TO_PREVIOUS_ZIP`: بررسی مسیرها، Syntax و حفظ داده‌ها.
- اجرای واقعی Razor و PDF.js worker روی Windows/.NET نیازمند اجرای محلی است.

### Touch annotation interaction (v1.4.4)
`selection.mjs` uses pointer capture for explicit text-marking gestures on touch/pen, resolves caret positions within the current PDF text layer and passes the same normalized anchors to existing annotation/comment services. Select mode keeps native browser scrolling/selection. `toolbar.mjs` exposes a touch-only current-tool status and Done / scroll control; `reader-workspace.css` scopes touch-action rules to the active annotation mode. See `docs/qa/touch-reader-fix.md` for test scope and limitations.
