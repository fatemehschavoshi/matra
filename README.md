# MATRA — Scientific Article Study, Summarization and Review System

![ASP.NET Core](https://img.shields.io/badge/ASP.NET%20Core-10-512BD4?logo=dotnet&logoColor=white)
![C#](https://img.shields.io/badge/C%23-Razor%20Pages-512BD4)
![JavaScript](https://img.shields.io/badge/JavaScript-ES%20Modules-F7DF1E?logo=javascript&logoColor=black)
![Bootstrap](https://img.shields.io/badge/Bootstrap-5-7952B3?logo=bootstrap&logoColor=white)
![PDF.js](https://img.shields.io/badge/PDF.js-Reader-E34F26)
![Version](https://img.shields.io/badge/Version-1.4.4-28a745)
![License](https://img.shields.io/badge/License-MIT-blue)

MATRA is a web application for organizing scientific articles, managing personal reading progress, writing and versioning summaries, annotating PDFs, and collaborating with other researchers and supervisors. It brings article management, individual study, and academic review into one workspace while keeping each researcher's study data separate.

The current version implements an interactive frontend with ASP.NET Core Razor Pages, a structured JSON dataset, browser-based persistence, and a local demonstration account system. The application supports English and Persian, eight interface themes, and responsive desktop, tablet, and mobile layouts.

## Project Preview

<p align="center">
  <img src="screenshots/public/home-light-en.png" alt="MATRA public homepage with the scientific article study workflow and platform features" width="900">
</p>
<p align="center"><sub>MATRA — public homepage, Classic theme, English interface</sub></p>

[Browse the full screenshot collection](screenshots/) · [Getting started](#installation-and-getting-started) · [Testing and validation](#testing-and-quality-assurance)

## Overview

Collecting scientific articles is only the beginning of a research workflow. Reading progress, summaries, notes, and feedback often end up in different applications or files, making it difficult to return to a previous study or keep track of what has changed.

MATRA was designed around a distinction between an **article** and a **personal study**. An article can be shared with another researcher, but each reader maintains their own progress, summary, annotations, and private notes. A supervisor can review a student's summary or study status through a separate permission without automatically receiving the original PDF.

The current frontend demonstrates the full workflow from article registration to reading, summary revision, sharing, and supervisor feedback. It is a functional demonstration rather than a production multi-user research service.

## Key Features

- Personal article library with bibliographic metadata, categories, search, filtering, and grid/list views.
- Article creation, editing, PDF upload, source links, archiving, and logical deletion.
- Personal reading lists with independent study status, reading sessions, and read-only history when article access is lost.
- Summary writing, version history, attachments, personal notes, and version-specific feedback.
- Article sharing with separate view and comment permissions, individual discussion threads, and access revocation.
- Integrated PDF Reader with text search, highlights, drawing, text annotations, anchored comments, bookmarks, and annotated PDF export.
- Supervisor review workspace with summary/status permissions, written feedback, and optional numerical scores.
- Administration workspace with account management, scientific categories, and four defined statistical reports.
- Activity analytics, period comparisons, reading-time charts, activity calendars, and collaboration networks.
- Bilingual interface, eight themes, responsive navigation, form validation, and interactive feedback states.

## User Roles and Access Control

| User | Main responsibilities |
|---|---|
| Guest | Browse public pages, view help and blog content, register, or sign in. |
| Researcher (`Student`) | Manage personal articles and studies, write summaries, annotate PDFs, share articles, and grant review access. |
| Supervisor (`Student` + `Supervisor`) | Use personal research features and review studies for which a valid review grant exists. |
| Administrator | Manage accounts, assign or revoke the supervisor role, manage categories, and inspect aggregate reports. |

Article ownership and share-recipient status are resource relationships, not additional system roles. Public registration creates a researcher account. The administrator role is separate from research roles.

The demonstration distinguishes the following access rules:

- An article owner can edit the article and manage its sharing permissions.
- `View` permits article access; `ViewComment` also permits participation in the relevant shared discussion.
- `CanViewSummary` and `CanViewStatus` are independent supervisor review permissions.
- A review grant does not grant access to the article PDF or private notes.
- Administrative reporting does not grant access to private research content.

These rules are represented by local demo account checks, page routing, and client-side mock-domain logic. They are not a substitute for production resource authorization.

## Researcher Workspace

### Article Library and Personal Study

Researchers can register articles with a title, authors, publication year, DOI, abstract, scientific categories, and a PDF or source link. The library supports metadata search, category/status filtering, different views, and article archiving. A personal study is maintained independently of the article record, with the statuses queued, reading, and completed.

| Article library | Study workspace |
|:---:|:---:|
| <img src="screenshots/researcher/article-library-grid-light-en.png" alt="Article library in grid view with search and filter controls" width="450"> | <img src="screenshots/researcher/study-workspace-light-en.png" alt="Personal study workspace with summary editor and study tabs" width="450"> |
| Browse and filter accessible articles. | Manage an individual study and its written material. |

The researcher dashboard brings together personal reading statistics, recent activity, and progress information. The [list view](screenshots/researcher/article-library-list-light-en.png) provides another way to browse the library.

<details>
<summary>View the full researcher dashboard</summary>

<p align="center">
  <img src="screenshots/researcher/researcher-dashboard-light-en.png" alt="Full researcher dashboard with reading progress, statistics and activity charts" width="760">
</p>

</details>

### Summary Writing and Version History

A personal study has at most one active summary. Saving a changed summary increments its revision; previous revisions remain available so that feedback can be associated with the correct text. A version conflict is reported rather than silently replacing a newer summary, and the editor preserves the user's draft for recovery.

<p align="center">
  <img src="screenshots/researcher/summary-version-history-en.png" alt="Summary version history showing saved revisions in the study workspace" width="900">
</p>

Personal notes are separate from the summary and remain private. A summary can have up to three active attachments (PDF, DOCX, or PNG, up to 10 MB each). When an article is deleted or a share is revoked, the affected personal study can remain available as read-only history instead of losing the user's written work.

### Sharing and Collaboration

An article owner can share an article with an active researcher or supervisor, change its permission, or revoke access. Shared discussions belong to a specific sharing period, rather than a public thread visible to every recipient. Re-sharing creates a new sharing period while retaining the recipient's existing personal study.

See the [sharing manager](screenshots/researcher/sharing-center-light-en.png), [article discussion](screenshots/researcher/article-discussion-light-en.png), and [review-grant management](screenshots/researcher/review-grants-light-en.png) screens.

## PDF Reader and Annotation Tools

The integrated PDF Reader is one of MATRA's main interactive components. It uses PDF.js to render documents inside the application and connects reading tools to the current user's study.

<p align="center">
  <img src="screenshots/pdf-reader/pdf-reader-light-en.png" alt="MATRA PDF Reader with a synthetic research sample and the study tools panel" width="900">
</p>
<p align="center"><sub>PDF viewing, page navigation, zoom, and study tools in a single workspace</sub></p>

| Tool | Behavior |
|---|---|
| Navigation and zoom | Move between pages, change magnification, and use page thumbnails. |
| Search and selection | Find text in a PDF with a text layer and select or copy text. |
| Highlights | Mark text with different colors and restore saved marks when reopening a study. |
| Drawing and eraser | Add freehand ink and remove editable marks. |
| Text annotations | Add, edit, and resize text placed on a document. |
| Anchored comments | Associate a comment with a document location and return to that location. |
| Bookmarks | Mark pages and resume from the last recorded reading position. |
| Study tools | Use the study panel, reading timer, session history, and reader preferences. |
| PDF export | Generate a separate annotated PDF without overwriting the original document. |

| Annotation tools | Exported PDF |
|:---:|:---:|
| <img src="screenshots/pdf-reader/pdf-reader-annotations-en.png" alt="Highlighted text, ink drawings and annotations inside MATRA" width="450"> | <img src="screenshots/pdf-reader/annotated-pdf-export-en.png" alt="Exported copy of the PDF displaying saved annotations" width="450"> |
| Mark up the document while reading. | Open a separate PDF containing the exported marks. |

The reader stores page-relative annotation anchors and separates private marks from shared comments. The v1.4.4 touch correction adds direct touch/pen marking through the PDF.js text layer while retaining native selection in Select mode. The export feature is an extension beyond the original project scope; the original PDF is not modified.

The reader is organized into ES modules for document loading, page rendering, navigation, geometry, selection, search, annotations, bookmarks, comments, drawing, text editing, study tools, and export. See [Reader architecture](docs/READER-ARCHITECTURE.md) for the module design.

## Supervisor Review Workspace

Supervisors have access to their own research workspace and a dedicated **Study reviews** area. A review grant can permit summary access, study-status access, or both. Summary access includes the relevant attachments; it does not include the student's private notes or an independent right to open the article PDF.

| Study reviews | Review details |
|:---:|:---:|
| <img src="screenshots/supervisor/supervisor-dashboard-light-en.png" alt="Supervisor reviews workspace with review activity and permission breakdown" width="450"> | <img src="screenshots/supervisor/supervisor-review-details-en.png" alt="Supervisor review details with summary content and feedback form" width="450"> |
| Inspect received grants and pending review work. | Review permitted content and submit feedback. |

Supervisors can submit written feedback and optionally assign a score from 1 to 5. Feedback is connected to a specific summary revision rather than to whichever version is currently displayed. Previous feedback remains part of the student's history when the summary is revised or review access is revoked.

## Administration and Reports

The administration workspace is intended for managing accounts, roles, scientific categories, and aggregate activity. It does not serve as a research workspace for reading other users' private documents.

| Administration dashboard | Reading progress report |
|:---:|:---:|
| <img src="screenshots/admin/admin-dashboard-light-en.png" alt="Administration dashboard with summary statistics and report shortcuts" width="450"> | <img src="screenshots/admin/admin-studies-report-light-en.png" alt="Administrative study progress report with status distribution and completion indicators" width="450"> |

Four core reports correspond to requirement `FR-39`:

| Report | Focus |
|---|---|
| [Users and roles](screenshots/admin/admin-users-report-light-en.png) | Unique accounts, active/inactive status, role membership, and registrations. |
| [Articles and categories](screenshots/admin/admin-articles-report-light-en.png) | Article counts and category distribution. |
| [Study progress](screenshots/admin/admin-studies-report-light-en.png) | Study status, historical records, and completion rates. |
| [Sharing and feedback](screenshots/admin/admin-collaboration-report-light-en.png) | Sharing periods, revocations, comments, review grants, and feedback. |

The reports distinguish unique users from role memberships, articles from personal studies, and active shares from historical sharing periods. Their values are calculated from demonstration data rather than a live production database.

## Activity Analytics

The analytics interface presents reading and research activity through charts, calendar views, period comparisons, and collaboration graphs. Available views depend on the current role and its demonstration permissions.

| Annual activity calendar | Collaboration network |
|:---:|:---:|
| <img src="screenshots/analytics/annual-activity-heatmap-light-en.png" alt="Annual activity heatmap with daily reading activity" width="450"> | <img src="screenshots/supervisor/supervisor-collaboration-network-en.png" alt="Supervisor collaboration network with connections and activity metrics" width="450"> |
| Explore activity over time. | Inspect collaboration relationships in the supervisor view. |

Researcher analytics include reading time, article and study activity, summaries and notes, sharing, and feedback. Supervisors have additional review-related views. Administrators can inspect system-level activity and aggregate feature usage.

The interface includes interactive tooltips, chart data tables, date filters, monthly calendars, daily details, and reading-session history. The local reading ledger stores timing information separately from the domain dataset.

## Themes and Bilingual Interface

MATRA supports English (LTR) and Persian (RTL) throughout its public and authenticated interfaces. Language selection, theme preferences, and other appearance settings are retained locally. Chart colors and tooltip styles follow the active theme.

| Classic | Midnight |
|:---:|:---:|
| <img src="screenshots/themes/theme-classic-light.png" alt="Classic light theme on the administration dashboard" width="450"> | <img src="screenshots/themes/theme-midnight.png" alt="Midnight dark theme on the administration dashboard" width="450"> |

The eight available themes are [Classic](screenshots/themes/theme-classic-light.png), [Soft Lavender](screenshots/themes/theme-soft-lavender.png), [Warm Ivory](screenshots/themes/theme-warm-ivory.png), [Midnight](screenshots/themes/theme-midnight.png), [Graphite](screenshots/themes/theme-graphite.png), [Deep Ocean](screenshots/themes/theme-deep-ocean.png), [Dark Violet](screenshots/themes/theme-dark-violet.png), and [AMOLED](screenshots/themes/theme-amoled-black.png).

See the [Persian homepage](screenshots/public/home-dark-fa.png) and [appearance settings](screenshots/themes/appearance-settings-en.png) for additional examples.

## Responsive Design

The layout adapts to desktop, tablet, and mobile browsers. Navigation, forms, dialogs, charts, and reader controls are designed to remain usable at smaller viewport sizes. The reader also includes touch-oriented marking tools and a configurable study panel.

| Mobile PDF Reader | Tablet dashboard |
|:---:|:---:|
| <img src="screenshots/responsive/mobile-pdf-reader-en.png" alt="PDF Reader in a mobile viewport using browser device emulation" width="450"> | <img src="screenshots/responsive/tablet-researcher-dashboard-en.png" alt="Researcher dashboard in a tablet viewport using browser device emulation" width="450"> |

<sub>Responsive screenshots were captured using browser device emulation. They do not represent independent physical-device certification.</sub>

## Built With

| Technology | Purpose |
|---|---|
| ASP.NET Core 10 and C# | Application hosting, Razor Page Models, demo accounts, sessions, and request localization. |
| Razor Pages | Page rendering, routing, shared layouts, partial views, and form handlers. |
| HTML5, CSS3, Bootstrap 5 | Responsive interface, components, themes, and layout. |
| Bootstrap Icons | Interface icons. |
| JavaScript and ES Modules | Client-side interactions, mock-domain operations, and modular reader logic. |
| PDF.js | PDF rendering, text-layer interaction, and reader integration. |
| Chart.js | Activity charts, statistics, and interactive data visualization. |
| JSON and JSON Schema | Seed data and versioned data contracts. |
| LocalStorage and IndexedDB | Local domain state, preferences, reading information, and browser file storage. |
| Vazirmatn and Manrope | Persian and English typography. |
| Node.js, Python, Playwright | Regression tests, static audits, and browser component testing. |
| Git | Version control and development history. |

## System Architecture

The current architecture combines server-rendered page structure with client-side domain behavior. Razor Pages provide the page shells and account-related handlers, while JavaScript modules manage interactive research operations using JSON and browser storage.

```mermaid
flowchart TD
    U[Browser / User] --> R[Razor Pages and shared layouts]
    R --> A[Local demo accounts and session checks]
    A --> D[Seed accounts and local App_Data]
    R --> J[JavaScript feature modules]
    J --> M[Mock domain service]
    M --> S[JSON seed dataset and browser state]
    J --> P[PDF.js Reader modules]
    P --> F[Browser file provider and annotations]
    J --> L[Reading activity ledger]
    M --> C[Reports and Chart.js analytics]
    L --> C
```

The diagram describes the current demonstration, not the planned production backend. ASP.NET Core Identity, Entity Framework Core, SQL Server, protected file endpoints, and full application APIs belong to subsequent development.

### Main Components

| Component | Responsibility |
|---|---|
| [`Program.cs`](Program.cs) | Application startup, static assets, sessions, localization, page routing, and demo endpoints. |
| [`Infrastructure/`](Infrastructure/) | Local account adapter, page access filtering, and UI localization infrastructure. |
| [`Pages/Shared/`](Pages/Shared/) | Reusable Razor layouts and partial components. |
| [`mock-data-service.js`](wwwroot/js/core/mock-data-service.js) | Demo-domain queries, mutations, permissions, and business-rule checks. |
| [`file-provider.js`](wwwroot/js/core/file-provider.js) | Local sample and browser-backed file retrieval. |
| [`activity-ledger.js`](wwwroot/js/core/activity-ledger.js) | Reading sessions and personal reading-history persistence. |
| [`study-workspace.js`](wwwroot/js/features/study-workspace.js) | Personal study interactions, summaries, revisions, and related content. |
| [`reader.mjs`](wwwroot/js/features/reader/reader.mjs) | Entry point for the modular PDF Reader. |
| [`activity-dashboard.js`](wwwroot/js/features/activity-dashboard.js) | Activity analytics and visualization interactions. |

## Project Structure

```text
MATRA/
├── Infrastructure/                 # Demo account and request infrastructure
├── Pages/
│   ├── Account/                    # Login, registration, profile, logout
│   ├── Admin/                      # Dashboard, users, categories, reports
│   ├── Errors/                     # Branded error pages
│   ├── Public/                     # About, help, FAQ, blog, policies, contact
│   ├── Reader/                     # PDF Reader page
│   ├── Researcher/                 # Articles, studies, sharing, review grants
│   ├── Shared/                     # Layouts and partial views
│   ├── Supervisor/                 # Received review grants and feedback
│   └── Index.cshtml                # Public homepage
├── Properties/                     # Local launch profiles
├── Resources/                      # UI translation resources
├── docs/                           # Data contract, traceability, QA evidence
├── scripts/                        # Development and regression-test scripts
├── screenshots/                    # Actual interface screenshots
├── wwwroot/
│   ├── css/                        # Styles and theme resources
│   ├── data/                       # JSON samples, schemas, and manifest
│   ├── js/
│   │   ├── core/                   # Shared services and utilities
│   │   └── features/               # Page-specific logic and PDF Reader modules
│   └── lib/                        # Client-side third-party libraries
├── .gitignore
├── appsettings.json
├── Matra.csproj
├── Program.cs
├── RUN-MATRA-v1.4.4.cmd
├── LICENSE
└── README.md
```

Build output, IDE-specific settings, local account records, and temporary QA artifacts are not part of the intended public source distribution.

## JSON Data Contract and Demo Dataset

The frozen data contract is version `1.0.0`. Its three components are defined in [`contract.manifest.json`](wwwroot/data/contract.manifest.json):

| Component | Files |
|---|---|
| Domain data | [`dataset.json`](wwwroot/data/dataset.json), [`dataset.schema.json`](wwwroot/data/dataset.schema.json) |
| Reading history | [`reading-ledger.json`](wwwroot/data/reading-ledger.json), [`reading-ledger.schema.json`](wwwroot/data/reading-ledger.schema.json) |
| Annotation interchange | [`annotation-export.schema.json`](wwwroot/data/annotation-export.schema.json) |

The domain dataset contains 16 collections and 1,037 seed records. Selected counts from the supplied `dataset.json` are shown below; the values displayed in the interface can differ because of account-specific visibility, filters, archived or deleted records, and local changes.

| Collection | Seed records | Collection | Seed records |
|---|---:|---|---:|
| Users | 38 | Articles | 51 |
| Categories | 10 | Article-category links | 62 |
| User studies | 89 | Summaries | 70 |
| Summary revisions | 109 | Summary attachments | 5 |
| Personal notes | 45 | Article shares | 69 |
| Article comments | 34 | Review grants | 60 |
| Summary feedback | 46 | Stored files | 16 |
| PDF annotations | 3 | Audit logs | 330 |

The seed records are demonstration data. The sample documents are intended for testing, not as a collection of published scientific papers. Browser-local state is separate from the committed seed files. The data contract is preserved for subsequent phases; the manifest records SHA-256 hashes for the three schemas.

## Installation and Getting Started

### Requirements

- .NET SDK 10.0
- A modern browser with ES module, Canvas, and IndexedDB support
- Git, if obtaining the project from a Git repository
- Node.js and Python only when running the optional development and QA scripts

### Run locally

Download or clone the repository, then open a terminal in the directory containing `Matra.csproj`.

```bash
dotnet restore
dotnet build -c Debug -warnaserror
dotnet run --no-build --launch-profile http
```

Open [http://localhost:5000](http://localhost:5000) after the application starts. The HTTP launch profile is configured for local development.

On Windows, the included `RUN-MATRA-v1.4.4.cmd` script checks for the SDK and whether port 5000 is occupied, builds the application, and starts the HTTP launch profile.

### Demo Accounts

Open the [login page](http://localhost:5000/Account/Login) and use the built-in demo account buttons. No real account credentials are needed for these shortcuts.

| Demo option | What to explore |
|---|---|
| Researcher | Article library, personal studies, summary writing, and PDF tools. |
| Second researcher | Independent reading progress and shared-article interactions. |
| Supervisor | Personal research features, received review grants, and feedback. |
| Administrator | User/role management, categories, and statistical reports. |

Start with a researcher account, open an available article, then explore the reader or its study workspace. Switch demo roles to compare how the same domain data is presented under different permissions.

Browser-local changes and local demo-account files can persist between runs. Use a separate browser profile for a clean demonstration if needed; clearing browser storage removes locally stored work. Do not enter real credentials or upload confidential research documents into this demonstration.

## Testing and Quality Assurance

The included QA evidence covers mock-domain behavior, regression checks, reader modules, static source analysis, and targeted Chromium component tests.

| Verification | Recorded result / scope |
|---|---|
| Node.js regression suites | 12 suites passed in the supplied release QA evidence. |
| Static source audit | 41 routable pages, 66 Razor files, no missing literal assets or JavaScript syntax errors in the recorded audit. |
| Reader touch interaction | Chromium component scenarios passed at 390 × 844, 768 × 1024, and 1024 × 768. |
| Desktop reader regression | Recorded checks cover native selection, annotations, export/reopen, bookmarks, comment anchors, and timer reset. |
| JSON preservation | The touch-fix report records unchanged data JSON files after packaging. |
| Full ASP.NET build / HTTP integration | Not independently verified in the supplied release QA pass. |
| Physical Android / iOS / stylus tests | Not independently verified. |
| Complete requirement acceptance | Not claimed; consult the acceptance matrix and runtime evidence. |

### Run selected checks

From the repository root:

```bash
node scripts/test-phase2-flows.js
node scripts/test-phase3-flows.js
node scripts/test-v140-contract.js
node scripts/test-reader-modules.mjs
python scripts/test-release-static.py
```

The `test-phase3-flows.js` filename is retained from the development test suite; it exercises mock-domain flows and does not mean that the production backend has been implemented.

For browser component tests, install the required Python dependencies and Chromium:

```bash
python -m pip install playwright jsonschema pymupdf
python -m playwright install chromium
python scripts/test-release-reader.py
```

After starting the actual ASP.NET application, the supplied Razor HTTP integration script can be run separately:

```bash
python scripts/test-razor-e2e.py --base-url http://localhost:5000
```

See the [QA report](docs/QA-FA.md), [touch interaction report](docs/qa/touch-reader-fix.md), [static audit](docs/qa/static-audit-v144.json), [Node results](docs/qa/node-results-v144.txt), and [acceptance matrix](docs/ACCEPTANCE-MATRIX.csv) for the recorded evidence and its scope.

## Current Scope and Limitations

MATRA v1.4.4 is an interactive frontend and local demonstration. It includes the intended interfaces and simulated research workflows, but does not yet provide a production research-data service.

- The seeded JSON dataset and browser state are not a shared production database. Cross-user interactions are demonstrated locally rather than synchronized across independent devices.
- The local demo account adapter and resource checks are not production authentication or authorization. Static demo data must not be treated as private server-protected content.
- Production file storage, server-side resource permission enforcement, database transactions, and backend integration remain future work.
- PDF text search depends on a usable text layer; scanned documents do not receive OCR in this version.
- Summaries are written by users. AI-generated summaries and live multi-user co-editing are outside the current scope.
- Touch interaction is supported in the implemented reader, but physical-device behavior, native long-press/clipboard, mobile eraser/resize, mobile export, and physical stylus input require additional verification.

## Screenshot Collection

The repository includes a broader collection of actual screenshots organized by area. The selected images above are a preview of the interface, not an exhaustive feature or acceptance-test record.

| Workspace | Screenshot folder |
|---|---|
| Public pages and authentication | [Public](screenshots/public/) · [Authentication](screenshots/auth/) |
| Researcher and study management | [Researcher](screenshots/researcher/) |
| PDF Reader | [PDF Reader](screenshots/pdf-reader/) |
| Supervisor and administration | [Supervisor](screenshots/supervisor/) · [Admin](screenshots/admin/) |
| Activity and appearance | [Analytics](screenshots/analytics/) · [Themes](screenshots/themes/) |
| Responsive layout and settings | [Responsive](screenshots/responsive/) · [System](screenshots/system/) |

## Future Development

The next development steps focus on completing the planned server-side architecture while preserving the current data contract and user workflows:

- Integrate ASP.NET Core Identity, Entity Framework Core, and SQL Server.
- Move domain persistence and resource authorization to the backend.
- Implement protected document and attachment storage with controlled retrieval.
- Connect the existing interaction layer to application services and APIs.
- Add server-side validation, transactional operations, and persistent concurrency control.
- Expand end-to-end integration tests and physical-device browser testing.

## License and Third-Party Libraries

The original project code and documentation are provided under the [MIT License](LICENSE), copyright © 2026 fatemehschavoshi.

Third-party libraries, fonts, icons, and other bundled assets remain subject to their respective licenses. The project's MIT license does not replace those terms. MATRA uses components including Bootstrap, Bootstrap Icons, Chart.js, PDF.js, and third-party font resources.

## Developer

Designed and developed by [fatemehschavoshi](https://github.com/fatemehschavoshi) as a web application project exploring research workflows, frontend architecture, PDF interaction, and role-aware interface design.
