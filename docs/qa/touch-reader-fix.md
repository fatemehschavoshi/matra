# Reader touch interaction correction — v1.4.4

Scope: FR-36, FR-38 and existing annotation/permission flow. Explicit text-marking mode now captures touch/pen drags using the actual PDF.js text layer and stores normalized anchors through the existing permission-checked functions. Select mode retains native browser selection and panning. A touch-only status row identifies the current tool and offers Done / scroll. The touch rules enlarge selection controls and use manipulation for buttons; the original schema and summary fixes are unchanged.

## Verification

- Chromium offline fixture, real ES modules, actual PDF.js text/canvas with mocked storage/transport: touch annotation scenarios passed for 390×844 English, 768×1024 Persian RTL and 1024×768 English. Each checks a direct finger highlight, cancelled gesture, reverse selection and anchored comment, ink, text and returning to Select mode. The owner comment scope chooser is preserved.
- Desktop targeted Reader regression passed: native mouse selection, annotation, PDF export/reopen, bookmarks, comment anchors and timer reset.
- All 12 existing Node test suites passed. Static audit reported 41 routes, 66 Razor files, zero missing literal assets and zero JS syntax errors. Data JSON files compared byte-for-byte with the input archive at packaging.

Limitations: no physical iOS/Android device, real ASP.NET build, native mobile long-press/clipboard, mobile eraser/resize or mobile export were verified independently in this pass. Select mode is intended for browser-native panning; the test checks restored touch-action and tool state rather than a separate physical scroll gesture. Pen input shares the direct pointer path but was not independently tested with a physical stylus.
