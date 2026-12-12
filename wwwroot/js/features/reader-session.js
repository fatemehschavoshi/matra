/** BR-10 / BR-12: local private active reading timer. Status timestamps remain independent. */
document.addEventListener('DOMContentLoaded', () => {
    const toolbar = document.querySelector('.reader-toolbar');
    if (!toolbar)
        return;
    const bi = (fa, en) => window.i18n.getLang() === 'en' ? en : fa;
    const item = document.querySelector('.reader-session-time');
    if (!item)
        return;
    const label = item.querySelector('.reader-session-label'), value = item.querySelector('.reader-session-value'), status = item.querySelector('.reader-session-status');
    const toggle = document.getElementById('readerTimerToggle'), reset = document.getElementById('readerTimerReset');
    const setLabel = (el, txt) => { el.title = txt; el.setAttribute('aria-label', txt); };
    function syncTimerButtons() { setLabel(toggle, paused ? bi('ادامه', 'Resume') : bi('توقف', 'Pause')); toggle.querySelector('i').className = paused ? 'bi bi-play-fill' : 'bi bi-pause-fill'; setLabel(reset, bi('شروع جلسه جدید (ریست)', 'Reset')); label.title = bi('زمان مطالعه فعال', 'Active reading time'); }
    let elapsed = 0, pending = 0, pausedPending = 0, last = performance.now(), ready = false, paused = false, activity = performance.now(), recordDay = window.sasActivity?.day(new Date()), startedAt = null, closed = false, lockHeld = false, waitingLock = false, releaseLock = null;
    let resetOpen = false, pref = { auto: true, idle: 5 }, prefLoaded = false;
    const prefKey = () => 'matra_reader_timer_preferences:' + window.db.getCurrentUserId();
    function loadPrefs() { if (prefLoaded || !window.db.getCurrentUserId())
        return; try {
        const raw = JSON.parse(localStorage.getItem(prefKey()) || '{}');
        pref = { auto: raw.auto !== false, idle: [2, 5, 10, 20].includes(raw.idle) ? raw.idle : 5 };
    }
    catch { } paused = !pref.auto; prefLoaded = true; syncTimerButtons(); }
    loadPrefs();
    syncTimerButtons();
    // BR-10: private preferences and non-modal help, without repeated entry dialogs.
    const help = document.createElement('button');
    help.type = 'button';
    help.id = 'readerTimerHelp';
    help.className = 'btn btn-sm';
    help.innerHTML = '<i class="bi bi-info-circle" aria-hidden="true"></i>';
    setLabel(help, bi('راهنمای زمان مطالعه', 'Reading timer help'));
    help.setAttribute('aria-expanded', 'false');
    item.append(help);
    const panel = document.createElement('div');
    panel.className = 'reader-timer-help';
    panel.hidden = true;
    panel.id = 'readerTimerHelpPanel';
    help.setAttribute('aria-controls', panel.id);
    document.body.append(panel);
    const explanation = document.createElement('p');
    explanation.textContent = bi('زمان فقط وقتی سند آماده، تب فعال و تعامل اخیر وجود داشته باشد ثبت می‌شود. برای نگاه کوتاه می‌توانید تایمر را متوقف کنید. ریست امکان حفظ یا حذف زمان جلسه جاری را دارد.', 'Time is counted while the document is ready, the tab is active and recent activity is detected. Pause for a quick glance. Reset can preserve or discard the current session.');
    panel.append(explanation);
    const autoLabel = document.createElement('label'), autoPref = document.createElement('input');
    autoPref.type = 'checkbox';
    autoPref.checked = pref.auto;
    autoLabel.append(autoPref, bi('شروع خودکار جلسه بعدی', 'Auto-start next session'));
    panel.append(autoLabel);
    const idleLabel = document.createElement('label'), idlePref = document.createElement('select');
    idlePref.className = 'form-select form-select-sm';
    for (const n of [2, 5, 10, 20]) {
        const opt = document.createElement('option');
        opt.value = n;
        opt.textContent = n + ' ' + bi('دقیقه', 'min');
        idlePref.append(opt);
    }
    idlePref.value = String(pref.idle);
    idleLabel.append(bi('توقف در عدم فعالیت', 'Idle timeout'), idlePref);
    panel.append(idleLabel);
    function savePrefs() { pref = { auto: autoPref.checked, idle: Number(idlePref.value) }; try {
        localStorage.setItem(prefKey(), JSON.stringify(pref));
    }
    catch { } }
    autoPref.onchange = idlePref.onchange = savePrefs;
    function closeHelp() { panel.hidden = true; help.setAttribute('aria-expanded', 'false'); }
    help.onclick = () => { autoPref.checked = pref.auto; idlePref.value = String(pref.idle); panel.hidden = !panel.hidden; help.setAttribute('aria-expanded', String(!panel.hidden)); };
    document.addEventListener('pointerdown', e => { if (!panel.contains(e.target) && !help.contains(e.target))
        closeHelp(); });
    document.addEventListener('keydown', e => { if (e.key === 'Escape')
        closeHelp(); });
    const newSessionId = () => globalThis.crypto?.randomUUID?.() || `session-${Date.now()}-${Math.random().toString(36).slice(2)}`;
    let sessionId = newSessionId();
    const uid = () => window.db.getCurrentUserId(), page = () => Number(document.getElementById('currentPage')?.value) || null;
    const eligible = () => ready && !paused && !resetOpen && !document.hidden && document.hasFocus() && performance.now() - activity < pref.idle * 60000;
    function requestLock() { if (!eligible() || waitingLock || lockHeld || closed)
        return; if (!navigator.locks) {
        lockHeld = true;
        return;
    } waitingLock = true; navigator.locks.request('matra-active-reading-' + uid(), { ifAvailable: true }, lock => { waitingLock = false; if (!lock || !eligible() || closed)
        return; lockHeld = true; last = performance.now(); return new Promise(resolve => releaseLock = () => { lockHeld = false; releaseLock = null; resolve(); }); }).catch(() => { waitingLock = false; }); }
    function unlock() { if (releaseLock)
        releaseLock();
    else
        lockHeld = false; }
    function flush() { if (!pending)
        return true; const ok = window.sasActivity?.add(uid(), Number(window.articleId), pending, new Date(recordDay + 'T12:00:00'), sessionId, { startedAt, pausedSeconds: pausedPending, lastPage: page() }); if (ok) {
        pending = 0;
        pausedPending = 0;
    }
    else
        status.textContent = bi(' · خطا در ذخیره', ' · Save failed'); return ok; }
    function update() {
        if (closed)
            return;
        const now = performance.now(), today = window.sasActivity?.day(new Date()), delta = Math.min(Math.max(0, now - last), 2000) / 1000;
        if (today !== recordDay) {
            if (flush())
                recordDay = today;
            else {
                last = now;
                return;
            }
        }
        const active = eligible() && lockHeld;
        if (active) {
            startedAt ||= new Date().toISOString();
            elapsed += delta;
            pending += delta;
        }
        else if (startedAt && ready && !document.hidden && document.hasFocus() && paused)
            pausedPending += delta;
        last = now;
        const sec = Math.floor(elapsed);
        value.textContent = [Math.floor(sec / 3600), Math.floor(sec / 60) % 60, sec % 60].map(n => String(n).padStart(2, '0')).join(':');
        if (pending >= 5)
            flush();
        if (!eligible()) {
            flush();
            unlock();
        }
        else
            requestLock();
        if (status.textContent !== bi(' · خطا در ذخیره', ' · Save failed')) {
            const text = active ? bi(' · فعال', ' · Active') : paused ? bi(' · متوقف', ' · Paused') : !ready ? bi(' · در انتظار صفحه', ' · Waiting for page') : bi(' · در انتظار تمرکز/تعامل', ' · Waiting for focus/activity');
            if (status.textContent !== text) {
                status.textContent = text;
                status.title = text.replace(/^ · /, '');
            }
            item.dataset.timerState = active ? 'active' : paused ? 'paused' : ready ? 'idle' : 'loading';
        }
    }
    for (const e of ['pointerdown', 'pointermove', 'keydown', 'scroll', 'touchstart'])
        document.addEventListener(e, () => { activity = performance.now(); requestLock(); }, { passive: true, capture: true });
    document.addEventListener('sas-pdf-render-start', () => { update(); ready = false; flush(); unlock(); });
    document.addEventListener('sas-pdf-rendered', () => { if (!ready) {
        loadPrefs();
        ready = true;
        last = activity = performance.now();
        toggle.disabled = false;
        reset.disabled = false;
        requestLock();
    } });
    document.addEventListener('sas-pdf-error', () => { update(); flush(); ready = false; toggle.disabled = true; reset.disabled = true; unlock(); });
    toggle.addEventListener('click', () => { update(); flush(); paused = !paused; activity = last = performance.now(); syncTimerButtons(); if (paused)
        unlock();
    else
        requestLock(); });
    reset.addEventListener('click', () => {
        if (resetOpen)
            return;
        update();
        flush();
        resetOpen = true;
        unlock();
        const d = document.createElement('dialog');
        d.className = 'rc102-reset-dialog';
        d.setAttribute('aria-label', bi('شروع مجدد زمان مطالعه', 'Reset reading timer'));
        const h = document.createElement('h3');
        h.textContent = bi('شروع مجدد زمان مطالعه', 'Reset reading timer');
        d.append(h);
        const description = document.createElement('p');
        description.textContent = bi('برای جلسه جاری یکی از دو حالت را انتخاب کنید.', 'Choose what happens to the current session.');
        d.append(description);
        for (const [id, fa, en] of [['keep', 'حفظ سابقه و شروع جلسه جدید', 'Keep recorded history and start over'], ['discard', 'حذف زمان فقط همین جلسه و شروع مجدد', 'Discard this session and start over']]) {
            const l = document.createElement('label');
            l.className = 'rc102-reset-option';
            const r = document.createElement('input');
            r.type = 'radio';
            r.name = 'resetMode';
            r.value = id;
            r.checked = id === 'keep';
            l.append(r, bi(fa, en));
            d.append(l);
        }
        const prefs = document.createElement('details');
        const summary = document.createElement('summary');
        summary.textContent = bi('تنظیمات تایمر', 'Timer preferences');
        prefs.append(summary);
        const auto = document.createElement('input');
        auto.type = 'checkbox';
        auto.checked = pref.auto;
        const al = document.createElement('label');
        al.append(auto, bi('شروع خودکار جلسه بعدی', 'Auto-start next session'));
        prefs.append(al);
        const il = document.createElement('label');
        il.textContent = bi('توقف پس از عدم فعالیت', 'Idle timeout');
        const sel = document.createElement('select');
        sel.className = 'form-select form-select-sm';
        for (const n of [2, 5, 10, 20]) {
            const o = document.createElement('option');
            o.value = n;
            o.textContent = n + ' ' + bi('دقیقه', 'min');
            o.selected = n === pref.idle;
            sel.append(o);
        }
        il.append(sel);
        prefs.append(il);
        d.append(prefs);
        const actions = document.createElement('div');
        actions.className = 'rc102-editor-actions';
        const cancel = document.createElement('button'), ok = document.createElement('button');
        cancel.className = 'btn btn-outline-secondary btn-sm';
        ok.className = 'btn btn-primary btn-sm';
        cancel.textContent = bi('انصراف', 'Cancel');
        ok.textContent = bi('شروع مجدد', 'Restart');
        cancel.onclick = () => d.close();
        ok.onclick = () => { const discard = d.querySelector('input[name=resetMode]:checked').value === 'discard'; const success = discard ? window.sasActivity.discardSession(uid(), Number(window.articleId), sessionId) : flush() && (!startedAt || window.sasActivity.finish(uid(), Number(window.articleId), sessionId, { pausedSeconds: pausedPending, lastPage: page() })); if (!success) {
            status.textContent = bi('خطا در ذخیره', 'Save failed');
            return;
        } pref = { auto: auto.checked, idle: Number(sel.value) }; try {
            localStorage.setItem(prefKey(), JSON.stringify(pref));
        }
        catch { } sessionId = newSessionId(); elapsed = pending = pausedPending = 0; startedAt = null; paused = !pref.auto; value.textContent = '00:00:00'; syncTimerButtons(); d.close(); };
        actions.append(cancel, ok);
        d.append(actions);
        d.addEventListener('close', () => { d.remove(); resetOpen = false; last = activity = performance.now(); requestLock(); reset.focus({ preventScroll: true }); }, { once: true });
        document.body.append(d);
        d.showModal();
    });
    function visibility() { flush(); last = performance.now(); if (!eligible())
        unlock();
    else
        requestLock(); }
    document.addEventListener('visibilitychange', visibility);
    window.addEventListener('blur', visibility);
    window.addEventListener('focus', visibility);
    let timer = setInterval(update, 1000);
    window.addEventListener('pagehide', () => { update(); flush(); if (startedAt)
        window.sasActivity.finish(uid(), Number(window.articleId), sessionId, { pausedSeconds: pausedPending, lastPage: page() }); closed = true; unlock(); clearInterval(timer); });
    window.addEventListener('pageshow', e => { if (!e.persisted || !closed)
        return; closed = false; sessionId = newSessionId(); elapsed = pending = pausedPending = 0; startedAt = null; last = activity = performance.now(); recordDay = window.sasActivity?.day(new Date()); timer = setInterval(update, 1000); requestLock(); });
});
