# Localization maintenance patch (v1.4.4)

- Added the missing `btn.save_changes` key in both dictionaries, without changing Razor form logic.
- Localized 21 legal section numbers and 8 report quick-filter labels through the existing i18n engine. User content is not converted.
- Scoped native ordered-list markers to public guide/legal/blog content; breadcrumbs remain unaffected.
- Fixed the guide's Settings action to invoke the existing settings drawer and corrected arrow direction.
- Expanded the translation audit to include ES modules and conditional Razor keys.

Verification: 1,237 dictionary entries per language, 928 detected used keys, zero missing or duplicate keys. All 12 existing Node test suites passed. Chromium component test passed for fa → en → fa, 29 number labels, both form labels, eight help sections and the settings trigger (stubbed gear event). Static audit: 41 routable pages, 66 Razor files, 61 JS/ES modules, zero detected missing literal assets or JS syntax errors. All 24 data JSON files match the uploaded baseline byte-for-byte.

Scope: browser component fixture, not an ASP.NET HTTP/end-to-end test; .NET SDK unavailable. Application release and launcher names are deliberately retained for this narrow maintenance patch.
