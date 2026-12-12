/** FR-34–38: reader command bar and annotation tool configuration. */
import { bindKeyboard } from './keyboard.mjs?v=1.4.2';
import { bi, colors, container, readerState, stage, styles } from './state.mjs?v=1.4.2';
import { clearTextSelection } from './text-editor.mjs?v=1.4.2';
import { makeButton, makeGroup, swatch, toast } from './ui.mjs?v=1.4.2';
import { captureSelection, clearSelection, showTip } from './selection.mjs?v=1.4.2';
import { addMark, historyStep, openMarkMenu, removeMark } from './annotations.mjs?v=1.4.2';
import { openAnchoredComment } from './comments.mjs?v=1.4.2';
import { renderPage } from './page-renderer.mjs?v=1.4.2';
import { switchPageMode, toggleThumbnails } from './page-layout.mjs?v=1.4.2';
import { exportAnnotations, exportMarked, exportOriginal } from './export.mjs?v=1.4.2';
import { openReaderPanel, setPanelClosed } from './study-panel.mjs?v=1.4.2';
import { allowed } from './document-loader.mjs?v=1.4.2';
import { bindFreeDrawing, markAt } from './drawing-tools.mjs?v=1.4.2';
import { goToPage } from './navigation.mjs?v=1.4.2';

export function styleKey(t) { return t === 'marker' ? 'highlight' : t === 'select' || t === 'comment' || t === 'erase' ? 'highlight' : t; }

export function selectedStyle(t = readerState.tool) { return { tool: t, ...styles[styleKey(t)] }; }

export function setTool(t) { if (t !== 'select' && t !== 'text')
        clearTextSelection(); readerState.tool = t; stage.dataset.markTool = t; container.dataset.markTool = t; const st = styles[styleKey(t)]; readerState.inkColor = st.color; readerState.inkOpacity = st.opacity; readerState.inkWidth = st.width; syncSettings(); readerState.toolBar?.querySelectorAll('[data-tool]').forEach(b => { b.classList.toggle('active', b.dataset.tool === t || (t === 'marker' && b.dataset.tool === 'highlight')); b.setAttribute('aria-pressed', String(b.dataset.tool === t || (t === 'marker' && b.dataset.tool === 'highlight'))); }); const status = document.getElementById('readerTouchMode'); if (status) { status.hidden = t === 'select'; const label = readerState.toolBar?.querySelector(`[data-tool="${t === 'marker' ? 'highlight' : t}"]`)?.getAttribute('aria-label') || t; status.querySelector('span').textContent = `${label} · ${['highlight','underline','strike','comment'].includes(t) ? bi('انگشت را روی متن بکشید', 'Drag across text') : t === 'text' ? bi('محل متن را لمس کنید', 'Tap to add text') : bi('روی صفحه بکشید', 'Drag on page')}`; } }

export function syncSettings() { if (!readerState.toolBar)
        return; for (const d of readerState.toolBar.querySelectorAll('[data-settings]')) {
        const st = styles[d.dataset.settings];
        d.querySelectorAll('.rc4-swatch').forEach(b => b.setAttribute('aria-pressed', String(b.title.toLowerCase() === st.color.toLowerCase())));
        const c = d.querySelector('input[type=color]');
        if (c)
            c.value = st.color;
        const ranges = d.querySelectorAll('input[type=range]');
        if (ranges.length) {
            ranges[0].value = st.width;
            ranges[1].value = st.opacity;
        }
        d.querySelector('.rc4-stroke-preview')?.style.setProperty('--ink', st.color);
        d.querySelector('.rc4-stroke-preview')?.style.setProperty('--thickness', Math.max(2, st.width * 600) + 'px');
        d.querySelector('.rc4-stroke-preview')?.style.setProperty('--opacity', st.opacity);
        d.querySelector('summary')?.style.setProperty('--ink', st.color);
    } }

export function makeSettings(id) { const d = document.createElement('details'); d.className = 'rc3-ink-options rc4-settings'; d.dataset.settings = id; const sum = document.createElement('summary'); sum.title = bi('تنظیمات ابزار', 'Tool settings'); sum.setAttribute('aria-label', bi('تنظیمات ', 'Settings: ') + id); sum.innerHTML = '<i class="bi bi-chevron-down" aria-hidden="true"></i>'; const panel = document.createElement('div'); panel.className = 'rc3-ink-panel'; const label = document.createElement('strong'); label.textContent = bi('رنگ‌ها', 'Colors'); panel.append(label); const palette = document.createElement('div'); palette.className = 'rc3-palette'; const st = styles[id]; const update = () => { if (styleKey(readerState.tool) === id) {
        readerState.inkColor = st.color;
        readerState.inkOpacity = st.opacity;
        readerState.inkWidth = st.width;
    } syncSettings(); }; for (const c of colors)
        palette.append(swatch(c, () => { st.color = c; update(); })); const color = document.createElement('input'); color.type = 'color'; color.value = st.color; color.setAttribute('aria-label', bi('رنگ دلخواه', 'Custom color')); color.oninput = () => { st.color = color.value; update(); }; palette.append(color); panel.append(palette); const preview = document.createElement('div'); preview.className = 'rc4-stroke-preview'; preview.append(document.createElement('span')); panel.append(preview); for (const [name, key, min, max, step] of [[bi('ضخامت', 'Thickness'), 'width', .001, .05, .001], [bi('شفافیت', 'Opacity'), 'opacity', .1, 1, .05]]) {
        const l = document.createElement('label');
        l.textContent = name;
        const input = document.createElement('input');
        input.type = 'range';
        input.min = min;
        input.max = max;
        input.step = step;
        input.value = st[key];
        input.oninput = () => { st[key] = Number(input.value); update(); };
        l.append(input);
        panel.append(l);
    } if (id === 'highlight') {
        const l = document.createElement('label');
        l.className = 'rc4-check';
        const check = document.createElement('input');
        check.type = 'checkbox';
        check.checked = readerState.textOnly;
        check.onchange = () => { readerState.textOnly = check.checked; setTool(readerState.textOnly ? 'highlight' : 'marker'); };
        l.append(check, bi('فقط متن', 'Text only highlight'));
        panel.append(l);
    } d.append(sum, panel); d.addEventListener('toggle', () => { if (d.open) {
        for (const other of readerState.toolBar.querySelectorAll('details[open]'))
            if (other !== d)
                other.open = false;
        setTool(id === 'highlight' && !readerState.textOnly ? 'marker' : id);
    } }); return d; }

export function buildReaderTools() {
        if (readerState.toolBar)
            return;
        readerState.toolBar = document.createElement('div');
        readerState.toolBar.className = 'rc3-reader-tools rc5-reader-tools';
        readerState.toolBar.setAttribute('role', 'group');
        readerState.toolBar.setAttribute('aria-label', bi('ابزار حاشیه‌نویسی', 'Annotation tools'));
        const pick = (id) => { const a = captureSelection() || readerState.selectionAnchor; setTool(id === 'highlight' && !readerState.textOnly ? 'marker' : id); if (a && ['highlight', 'underline', 'strike'].includes(id)) {
            addMark(a, selectedStyle(id));
            clearSelection();
        }
        else if (a && id === 'comment') {
            openAnchoredComment(a);
            clearSelection();
        } };
        const selectBtn = makeButton(bi('انتخاب', 'Select'), 'cursor', () => pick('select'));
        selectBtn.dataset.tool = 'select';
        const highlightBtn = makeButton(bi('هایلایت', 'Highlight'), 'highlighter', () => pick('highlight'));
        highlightBtn.dataset.tool = 'highlight';
        const commentBtn = makeButton(bi('نظر', 'Comment'), 'chat-left-text', () => pick('comment'));
        commentBtn.dataset.tool = 'comment';
        const drawBtn = makeButton(bi('قلم', 'Draw'), 'pen', () => pick('ink'));
        drawBtn.dataset.tool = 'ink';
        const textBtn = makeButton(bi('متن', 'Text'), 'fonts', () => pick('text'));
        textBtn.dataset.tool = 'text';
        const eraseBtn = makeButton(bi('پاک‌کن', 'Eraser'), 'eraser', () => pick('erase'));
        eraseBtn.dataset.tool = 'erase';
        const selectGroup = makeGroup('rc5-tool-group--primary', selectBtn, highlightBtn, makeSettings('highlight'), commentBtn);
        const drawGroup = makeGroup('rc5-tool-group--primary', drawBtn, makeSettings('ink'), textBtn, makeSettings('text'), eraseBtn);
        const more = document.createElement('details');
        more.className = 'rc3-ink-options rc4-more';
        const moreTitle = document.createElement('summary');
        moreTitle.innerHTML = '<i class="bi bi-three-dots" aria-hidden="true"></i>';
        moreTitle.title = bi('ابزارهای بیشتر', 'More tools');
        moreTitle.setAttribute('aria-label', bi('ابزارهای بیشتر', 'More tools'));
        const morePanel = document.createElement('div');
        morePanel.className = 'rc3-ink-panel';
        for (const [id, icon, label] of [['underline', 'type-underline', bi('زیرخط', 'Underline')], ['strike', 'type-strikethrough', bi('خط‌خورده', 'Strike')], ['marker', 'brush', bi('ماژیک آزاد', 'Free marker')]]) {
            const b = makeButton(label, icon, () => { pick(id); more.open = false; });
            b.dataset.tool = id;
            morePanel.append(b);
        }
        morePanel.append(makeButton(bi('چرخش', 'Rotate'), 'arrow-repeat', () => { readerState.rotation = (readerState.rotation + 90) % 360; renderPage(readerState.currentPageNum); }));
        morePanel.append(makeButton(bi('نمایش بندانگشتی', 'Show pages'), 'grid-3x3-gap', () => toggleThumbnails()));
        const modesWrap = document.createElement('label');
        modesWrap.className = 'small';
        modesWrap.textContent = bi('چیدمان صفحه', 'Page layout');
        const modes = document.createElement('select');
        modes.id = 'rc3PageMode';
        modes.className = 'form-select form-select-sm rc3-page-mode';
        modes.setAttribute('aria-label', bi('حالت نمایش صفحات', 'Page layout'));
        for (const [value, label] of [['single', bi('تک‌صفحه', 'Single page')], ['continuous', bi('پیوسته', 'Continuous')], ['spread', bi('دوصفحه‌ای', 'Two pages')]]) {
            const o = document.createElement('option');
            o.value = value;
            o.textContent = label;
            modes.append(o);
        }
        modes.onchange = () => switchPageMode(modes.value);
        modesWrap.append(modes);
        morePanel.append(modesWrap);
        const exp = document.createElement('details');
        exp.className = 'rc3-ink-options';
        const e = document.createElement('summary');
        e.textContent = bi('خروجی', 'Export');
        const menu = document.createElement('div');
        menu.className = 'rc3-ink-panel';
        menu.append(makeButton(bi('PDF همراه نشانه‌ها', 'Annotated PDF'), 'file-earmark-pdf', () => exportMarked()), makeButton(bi('PDF اصلی', 'Original PDF'), 'download', () => exportOriginal()), makeButton(bi('باز کردن برای چاپ', 'Open for printing'), 'printer', () => exportOriginal(true)), makeButton(bi('نشانه‌ها JSON', 'Annotations JSON'), 'filetype-json', () => exportAnnotations()), makeButton(bi('گزارش CSV', 'Annotations CSV'), 'filetype-csv', () => exportAnnotations(true)));
        exp.append(e, menu);
        e.innerHTML = '<i class="bi bi-download" aria-hidden="true"></i>';
        e.title = bi('خروجی‌های دیگر', 'Other exports');
        e.setAttribute('aria-label', e.title);
        const tone = document.getElementById('readingThemeGroup');
        if (tone) {
            const label = document.createElement('span');
            label.className = 'rc101-menu-label';
            label.textContent = bi('رنگ کاغذ', 'Paper appearance');
            morePanel.append(label, tone);
        }
        if (window.settings?.setTheme) {
            const label = document.createElement('label');
            label.className = 'rc101-menu-label';
            label.textContent = bi('تم سامانه', 'Interface theme');
            const picker = document.createElement('select');
            picker.className = 'form-select form-select-sm';
            picker.id = 'rc101Theme';
            picker.setAttribute('aria-label', bi('تم سامانه', 'Interface theme'));
            for (const [v, fa, en] of [['classic', 'کلاسیک', 'Classic'], ['lavender', 'بنفش ملایم', 'Lavender'], ['ivory', 'عاجی', 'Ivory'], ['midnight', 'نیمه‌شب', 'Midnight'], ['graphite', 'گرافیت', 'Graphite'], ['ocean', 'اقیانوس', 'Ocean'], ['violet', 'بنفش تیره', 'Violet'], ['amoled', 'مشکی', 'AMOLED']]) {
                const opt = document.createElement('option');
                opt.value = v;
                opt.textContent = bi(fa, en);
                picker.append(opt);
            }
            picker.value = document.documentElement.dataset.theme || 'classic';
            picker.onchange = () => window.settings.setTheme(picker.value);
            label.append(picker);
            morePanel.append(label);
        }
        const focus = document.getElementById('focusModeBtn');
        if (focus) {
            const label = document.createElement('span');
            label.textContent = bi('مطالعه متمرکز', 'Focus mode');
            focus.append(label);
            morePanel.append(focus);
            focus.addEventListener('click', () => more.open = false);
        }
        more.append(moreTitle, morePanel);
        const undo = makeButton(bi('واگرد', 'Undo'), 'arrow-counterclockwise', () => historyStep(false)), redo = makeButton(bi('تکرار', 'Redo'), 'arrow-clockwise', () => historyStep(true));
        undo.dataset.history = 'undo';
        redo.dataset.history = 'redo';
        const historyGroup = makeGroup('rc5-tool-group--compact', undo, redo, more);
        const save = makeButton(bi('ذخیره PDF همراه نشانه‌ها', 'Save annotated PDF'), 'floppy', () => exportMarked());
        save.id = 'rc4SavePdf';
        save.classList.add('rc5-save-btn');
        const panelBtn = makeButton(bi('ابزارهای مطالعه', 'Study tools'), 'layout-sidebar-inset', () => { const body = document.querySelector('.reader-body'); setPanelClosed(!body.classList.contains('panel-closed')); });
        panelBtn.id = 'rc6PanelBtn';
        panelBtn.setAttribute('aria-controls', 'readerPanel');
        const searchBtn = makeButton(bi('جستجو در PDF', 'Search PDF'), 'search', () => { openReaderPanel('search'); document.getElementById('searchText').focus(); });
        searchBtn.id = 'rc101Search';
        const pages = makeButton(bi('بندانگشتی صفحات', 'Page thumbnails'), 'grid-3x3-gap', () => toggleThumbnails());
        pages.id = 'rc101Pages';
        pages.setAttribute('aria-controls', 'rc3Thumbnails');
        pages.setAttribute('aria-expanded', 'false');
        const settingsBtn = makeButton(bi('تنظیمات سامانه', 'Settings'), 'gear', () => document.getElementById('sasSettingsGear')?.click());
        settingsBtn.id = 'rc103Settings';
        const langBtn = makeButton(bi('تغییر زبان به انگلیسی', 'Switch language to Persian'), 'globe2', () => window.i18n.setLang(document.documentElement.lang === 'fa' ? 'en' : 'fa'));
        langBtn.id = 'rc103Language';
        const actions = makeGroup('rc101-actions', pages, searchBtn, panelBtn, settingsBtn, langBtn, save, exp);
        const editGroup = makeGroup('reader-edit-group', selectGroup, drawGroup, historyGroup);
        const nav = document.querySelector('.reader-navigation');
        // Small screens: reveal only the tool group the reader needs.
        editGroup.id = 'readerEditGroup';
        actions.id = 'readerFileGroup';
        const compact = document.createElement('div');
        compact.className = 'reader-mobile-controls';
        const mobileEdit = makeButton(bi('نشانه‌گذاری','Mark up'), 'highlighter', () => toggleMobile('edit'));
        const mobileFile = makeButton(bi('فایل و تنظیمات','File & settings'), 'three-dots', () => toggleMobile('file'));
        mobileEdit.setAttribute('aria-controls', editGroup.id);
        mobileFile.setAttribute('aria-controls', actions.id);
        mobileEdit.setAttribute('aria-expanded', 'false');
        mobileFile.setAttribute('aria-expanded', 'false');
        function toggleMobile(group) {
            readerState.toolBar.dataset.mobileGroup = readerState.toolBar.dataset.mobileGroup === group ? '' : group;
            mobileEdit.setAttribute('aria-expanded', String(readerState.toolBar.dataset.mobileGroup === 'edit'));
            mobileFile.setAttribute('aria-expanded', String(readerState.toolBar.dataset.mobileGroup === 'file'));
        }
        const mobileSearch = makeButton(bi('جستجو','Search'), 'search', () => searchBtn.click());
        const mobilePanel = makeButton(bi('ابزار مطالعه','Study tools'), 'layout-sidebar-inset', () => panelBtn.click());
        compact.append(mobileEdit, mobileSearch, mobilePanel, mobileFile);
        readerState.toolBar.append(editGroup, nav, actions, compact);
        (document.getElementById('readerControls') || document.querySelector('.reader-toolbar')).append(readerState.toolBar);
        const touchMode = document.createElement('div');
        touchMode.id = 'readerTouchMode'; touchMode.className = 'reader-touch-mode'; touchMode.hidden = true;
        const touchLabel = document.createElement('span'); touchLabel.setAttribute('role','status');
        touchMode.append(touchLabel, makeButton(bi('پایان ابزار / اسکرول','Done / scroll'), 'check2', () => { clearSelection(); setTool('select'); }));
        readerState.toolBar.after(touchMode);
        setTool('select');
        // Selection menu mirrors Edge; preserve the actual range when clicking a toolbar button.
        readerState.toolBar.addEventListener('click', e => { if (innerWidth <= 1024 && e.target.closest('button[data-tool]')) { readerState.toolBar.dataset.mobileGroup = ''; mobileEdit.setAttribute('aria-expanded','false'); mobileFile.setAttribute('aria-expanded','false'); } });
        readerState.toolBar.addEventListener('pointerdown', e => { if (e.target.closest('button[data-tool]'))
            e.preventDefault(); });
        container.addEventListener('contextmenu', e => { if (readerState.pointerSelecting && readerState.tool !== 'select' && (e.pointerType === 'touch' || e.pointerType === 'pen')) { e.preventDefault(); return; } const a = captureSelection(); if (!allowed())
            return; if (a) {
            e.preventDefault();
            readerState.selectionAnchor = a;
            showTip(e.clientX, e.clientY, true);
        }
        else {
            const hit = markAt(e);
            if (hit) {
                e.preventDefault();
                openMarkMenu(hit, e.clientX, e.clientY);
            }
        } });
        document.addEventListener('pointerdown', e => { if (!e.target.closest('#rc4MarkMenu'))
            document.getElementById('rc4MarkMenu')?.remove(); for (const d of readerState.toolBar.querySelectorAll('details[open]'))
            if (!d.contains(e.target))
                d.open = false; });
        bindKeyboard();
        bindFreeDrawing();
        container.addEventListener('scroll', () => { if (readerState.anchorNavigating || readerState.zoomSettling || readerState.pageMode === 'single' || !readerState.pageStrip || readerState.rendering || readerState.gesture || readerState.pointerSelecting || readerState.tool !== 'select')
            return; clearTimeout(readerState.stripTimer); readerState.stripTimer = setTimeout(() => { if (readerState.anchorNavigating || readerState.zoomSettling || !readerState.pageStrip || readerState.rendering || readerState.gesture || readerState.pointerSelecting || readerState.tool !== 'select' || !window.getSelection()?.isCollapsed)
            return; const bounds = container.getBoundingClientRect(), center = (bounds.top + bounds.bottom) / 2; let best = null, dist = Infinity; for (const slot of readerState.stripSlots) {
            const r = slot.getBoundingClientRect();
            if (r.bottom < bounds.top || r.top > bounds.bottom)
                continue;
            const d = Math.abs((r.top + r.bottom) / 2 - center);
            if (d < dist) {
                dist = d;
                best = slot;
            }
        } if (best && Number(best.dataset.page) !== readerState.currentPageNum)
            renderPage(Number(best.dataset.page)); }, 350); }, { passive: true });
    }
