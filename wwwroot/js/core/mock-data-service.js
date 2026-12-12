/**
 * Requirement: FR-06 to FR-39 (Data Management)
 * Description: Centralized Data Service with browser-storage persistence
 */
class MockDataService {
    constructor() {
        this.data = null;
        this.storageKey = 'sas_mock_data_v5';
        this.sessionKey = 'sas_current_user';
    }

    async init() {
        if (this._initializing) return this._initializing;
        if (this._ready && this.data) return;
        this._initializing = this._initialize().then(()=>{this._ready=true;}).catch(e=>{this._reportInitializationError(e);throw e;}).finally(() => { this._initializing = null; });
        return this._initializing;
    }

    // Fail closed on invalid data, but give the user a recovery path without erasing scientific work.
    _reportInitializationError(error) {
        if(typeof document==='undefined'||!document.body||document.getElementById('sasDatasetError'))return;
        const en=window.i18n?.getLang()==='en';const box=document.createElement('section');box.id='sasDatasetError';box.className='alert alert-danger m-3';box.setAttribute('role','alert');
        const title=document.createElement('p');title.className='mb-2';title.textContent=en?'Application data could not load. Existing data was not erased.':'داده‌های سامانه بارگذاری نشدند. اطلاعات قبلی حذف نشده‌اند.';box.append(title);
        const details=document.createElement('details');const summary=document.createElement('summary');summary.textContent=en?'Technical details':'جزئیات فنی';const pre=document.createElement('pre');pre.style.whiteSpace='pre-wrap';pre.dir='ltr';pre.textContent=String(error?.message||error);details.append(summary,pre);box.append(details);
        const retry=document.createElement('button');retry.type='button';retry.className='btn btn-sm btn-outline-danger mt-2 me-2';retry.textContent=en?'Retry':'تلاش مجدد';retry.onclick=()=>location.reload();box.append(retry);
        let raw;try{raw=localStorage.getItem(this.storageKey);}catch(e){}
        if(raw){const save=document.createElement('button');save.type='button';save.className='btn btn-sm btn-outline-secondary mt-2';save.textContent=en?'Export local data for recovery':'دریافت نسخه پشتیبان داده محلی';save.onclick=()=>{const a=document.createElement('a');const url=URL.createObjectURL(new Blob([raw],{type:'application/json'}));a.href=url;a.download='matra-local-recovery.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);};box.append(save);}
        document.body.prepend(box);
    }
    _validateEnvelope(data) {
        const keys=['users','articles','categories','articleCategories','userStudies','summaries','summaryRevisions','summaryAttachments','personalNotes','articleShares','articleComments','studyReviewGrants','summaryFeedbacks','storedFiles','pdfAnnotations','auditLogs'];
        if(!data||data.schemaVersion!=='1.0.0'||keys.some(k=>!Array.isArray(data[k])||data[k].some(x=>!x||typeof x!=='object'||Array.isArray(x))))throw new Error('Invalid dataset structure');
        for(const key of keys.filter(k=>k!=='articleCategories')){const ids=data[key].map(x=>x.id);if(ids.some(x=>x===undefined||x===null)||new Set(ids).size!==ids.length)throw new Error('Invalid or duplicate ID: '+key);}
    }
    async _initialize() {
        const stored = localStorage.getItem(this.storageKey);
        this._lastStored=stored;
        if (stored) {
            try {
                this.data = JSON.parse(stored);
                this._validateEnvelope(this.data);
            } catch (e) {
                console.error('Invalid local dataset; preserving it for recovery', e);
                this.data = null;
                throw e;
            }
        }
        if (!this.data) {
            try {
                const response = await fetch('/data/dataset.json');
                if (!response.ok) throw new Error('Failed to load dataset.json: ' + response.status);
                this.data = await response.json();
                this._validateEnvelope(this.data);
                this.save();
            } catch (e) {
                console.error('MockDataService init failed', e);
                this.data = null;
                throw e;
            }
        }

        // Merge users created via FR-01 registration (registered-users.json,
        // written by the server) so they appear in user pickers, can receive
        // shares and drive the dashboard. The 16-collection contract shape is
        // unchanged — these are plain ApplicationUser records.
        try {
            const res = await fetch('/data/seed-file-ids.json');
            if (res.status===200) {const ids=await res.json();if(Array.isArray(ids)&&ids.length&&ids.every(Number.isSafeInteger))this.seedFileIds = new Set(ids);}
        } catch(e) { /* Node test harness / offline */ }
        // Repair only legacy invalid scores; preserve the user's existing demo changes.
        let repaired = false;
        (this.data.summaryFeedbacks || []).forEach(f => { if (typeof f.score === 'number' && f.score > 5) { f.score = Math.max(1, Math.min(5, Math.round(f.score / 4))); repaired = true; } });
        // RC2 compatibility: owner-only comment anchors used a legacy Private label and study ID.
        // The authoritative comment determines scope; never migrate a comment across conversations.
        for(const a of this.data.pdfAnnotations){if(a.type!=='CommentAnchor')continue;const c=this.data.articleComments.find(x=>x.id===a.articleCommentId&&x.articleId===a.articleId&&x.authorId===a.authorId&&x.articleShareId===a.articleShareId);if(!c)continue;const visibility=a.articleShareId===null?'OwnerOnly':'Shared';if(a.visibility!==visibility||a.userStudyId!==null){a.visibility=visibility;a.userStudyId=null;repaired=true;}}
        if (repaired) this.save();
        await this._mergeRegisteredUsers();

        // Sync the client session with the server session (window.SAS_BOOT is
        // injected by _BaseLayout from HttpContext.Session). The server is
        // authoritative — this fixes the old bug where every page always
        // showed data for the hard-coded default user u-01 regardless of
        // which account actually logged in.
        this._syncWithBoot();
    }

    async _mergeRegisteredUsers() {
        try {
            const res = await fetch('/data/registered-users.json');
            if (!res.ok) throw new Error('Demo account directory unavailable');
            const users = await res.json();
            if (!Array.isArray(users)) throw new Error('Invalid demo account directory');
            let changed = false;
            users.forEach(u => {
                if (!u || !u.id) return;
                const existing = (this.data.users || []).find(x=>x.id===u.id);
                if (existing) {
                    if (existing.roles.includes('Supervisor') && !u.roles.includes('Supervisor')) this.data.studyReviewGrants.forEach(g=>{ if(g.supervisorUserId===u.id&&!g.revokedAt)g.revokedAt=new Date().toISOString(); });
                    if(JSON.stringify(existing)!==JSON.stringify(u)) { Object.assign(existing,u); changed=true; }
                } else {
                    this.data.users.push({
                        id: u.id, email: u.email, displayName: u.displayName,
                        isActive: !!u.isActive, roles: u.roles || ['Student'],
                        createdAt: u.createdAt || null, updatedAt: u.updatedAt || null
                    });
                    changed = true;
                }
            });
            if (changed) this.save();
        } catch (e) { if (typeof document !== 'undefined' && window.SAS_BOOT?.uid) { this.logout(); throw e; } }
    }

    _syncWithBoot() {
        const boot = (typeof window !== 'undefined' && window.SAS_BOOT) ? window.SAS_BOOT : null;
        if (!boot) return; // layout without boot info — keep current state
        const bootUid = boot.uid ? String(boot.uid) : null;
        if (bootUid && this.data && (this.data.users || []).some(u => u.id === bootUid)) {
            sessionStorage.setItem(this.sessionKey, bootUid);
            // BR-40 + admin-sync (report P-30): if the admin DEACTIVATED this
            // account in the client dataset (FR-04 mock), the client session
            // must drop immediately — an inactive account may keep using
            // NOTHING, exactly like a failed re-login would behave.
            const me = this.data.users.find(u => u.id === bootUid);
            if (me && boot.displayName && me.displayName !== boot.displayName) { me.displayName = boot.displayName; this.save(); }
            if (me && me.isActive === false) {
                sessionStorage.removeItem(this.sessionKey);
                this._inactiveRedirect();
            }
        } else {
            // Server session is empty (logged out / anonymous) — drop any
            // stale client session so guest state is reflected correctly.
            sessionStorage.removeItem(this.sessionKey);
        }
    }

    _inactiveRedirect() {
        // Redirect once (guarded) to the branded inactive-account page; never
        // loop on pages reachable anonymously. No-op in the Node harness.
        try {
            if (typeof window === 'undefined' || window.__sasInactiveRedirect) return;
            window.__sasInactiveRedirect = true;
            const path = (window.location && window.location.pathname) || '';
            const isPublic = path === '/' || path.indexOf('/account/') === 0 ||
                path.indexOf('/blog') === 0 || path.indexOf('/errors/') === 0 ||
                path.indexOf('/about') === 0 || path.indexOf('/help') === 0 ||
                path.indexOf('/faq') === 0 || path.indexOf('/contact') === 0 ||
                path.indexOf('/privacy') === 0 || path.indexOf('/terms') === 0;
            if (!isPublic && window.sasRoute) {
                window.location.replace(window.sasRoute('errInactive'));
            }
        } catch (e) { /* non-browser harness — ignore */ }
    }

    getCurrentUserId() {
        return sessionStorage.getItem(this.sessionKey);
    }

    setCurrentUser(userId) {
        sessionStorage.setItem(this.sessionKey, userId);
    }

    logout() {
        sessionStorage.removeItem(this.sessionKey);
    }

    save() {
        if(this._batching) return;
        const current=localStorage.getItem(this.storageKey);
        if(this._lastStored!==undefined && current!==this._lastStored){if(current)this.data=JSON.parse(current);this._lastStored=current;throw new Error('storage_conflict');}
        const next=JSON.stringify(this.data);
        if(next===current){this._lastStored=current;return;}
        try{localStorage.setItem(this.storageKey,next);this._lastStored=next;}
        catch(e){if(current)this.data=JSON.parse(current);throw e;}
    }

    // ====================================================================
    // Shared permission guards (BR-43 / BUG-21) — every mutating function
    // resolves the caller's access through these helpers so "read-only in
    // some places" can never slip through elsewhere.
    // ====================================================================

    /** The current user record, or null when anonymous/inactive. */
    _me() {
        const u = this.data.users.find(x => x.id === this.getCurrentUserId());
        return (u && u.isActive) ? u : null;
    }

    /**
     * BUG-21/BUG-18: a study is EDITABLE only when
     *  - the caller owns it, and
     *  - the caller's account is active, and
     *  - the article still exists and is NOT deleted (a deleted article makes
     *    the study historical — FR-19 read-only).
     * Revoked shares are handled at the entry points that allow historical
     * access (P-21) — mutations must use _editableStudy instead.
     */
    _editableStudy(studyId) {
        const study = this.data.userStudies.find(s => s.id === parseInt(studyId));
        if (!study) return { error: 'not_found' };
        if (!this._me()) return { error: 'forbidden' };
        if (study.userId !== this.getCurrentUserId()) return { error: 'forbidden' };
        const article = this.data.articles.find(a => a.id === study.articleId);
        if (!this._canViewArticle(article)) return { error: 'historical' };
        return { study: study, article: article };
    }

    /**
     * BUG-18/BR-43: an article is viewable by the current user when the user
     * is active AND (owner of a non-deleted article OR holds an active share
     * of it). Deleted articles are NEVER viewable for anyone.
     */
    _canViewArticle(article) {
        if (!article || article.isDeleted) return false;
        const uid = this.getCurrentUserId();
        if (!this._me()?.roles.includes("Student") || !this.data.users.some(u => u.id === article.ownerUserId && u.isActive)) return false;
        if (article.ownerUserId === uid) return true;
        return (this.data.articleShares || []).some(s =>
            s.articleId === article.id && s.recipientUserId === uid && !s.revokedAt);
    }

    // FR-10/21/29/33, BR-17/33/44: a demo file ID never grants access by itself.
    canReadFile(fileId) {
        const me=this._me();if(!me?.roles.includes('Student'))return false;
        const uid=me.id,id=Number(fileId);
        if(this.data.articles.some(a=>a.pdfFileId===id&&this._canViewArticle(a)))return true;
        return this.data.summaryAttachments.some(at=>{
            if(!at.isActive||at.storedFileId!==id)return false;
            const sum=this.data.summaries.find(s=>s.id===at.summaryId), study=this.data.userStudies.find(s=>s.id===sum?.userStudyId);
            if(!study)return false;
            if(study.userId===uid)return true;
            return me.roles.includes('Supervisor')&&this.data.studyReviewGrants.some(g=>g.userStudyId===study.id&&g.supervisorUserId===uid&&!g.revokedAt&&g.canViewSummary);
        });
    }

    _assertActiveStudyAccess(study, article) {
        // studies of inactive users, deleted articles, or revoked shares are
        // historical: viewable per FR-19 but never writable (BUG-21)
        if (!study || study.userId !== this.getCurrentUserId()) return false;
        return this._canViewArticle(article);
    }

    async reset() {
        if(typeof window!=='undefined'&&window.sasFiles?.withWriteLock)return window.sasFiles.withWriteLock(()=>this._resetCore());
        return this._resetCore();
    }
    async _resetCore(){
        // Explicit local scientific-data reset only; registered accounts are server-managed.
        if (typeof window !== 'undefined' && window.sasFiles?.clearFiles) await window.sasFiles.clearFiles();
        localStorage.removeItem(this.storageKey);
        if(typeof window!=='undefined')window.sasActivity?.clear();
        this.data = null; this._ready = false; this._lastStored=null;
    }

    // --- Article Operations (FR-06, FR-08) ---
    getArticlesForUser(userId) {
        if(userId!==this.getCurrentUserId())return [];
        return this.data.articles.filter(a=>this._canViewArticle(a));
    }

    createArticle(articleData) {
        if(!this._me() || !this._me().roles.includes('Student') || !this._validArticleFields(articleData) || !Array.isArray(articleData.categoryIds) || !articleData.categoryIds.some(id=>this.data.categories.some(c=>c.id===Number(id)&&c.isActive))) return null;
        if(articleData.categoryIds.some(id=>!this.data.categories.some(c=>c.id===Number(id)&&c.isActive))) return null;
        if(articleData.doi && this.isDoiTakenByOwner(articleData.doi)) return null;
        const newId = (this.data.articles.reduce((m, a) => Math.max(m, parseInt(a.id) || 0), 100)) + 1;
        const newArticle = {
            id: newId,
            ownerUserId: this.getCurrentUserId(),
            title: articleData.title,
            authors: articleData.authors || null,
            year: articleData.year ? parseInt(articleData.year) : null,
            doi: articleData.doi || null,
            doiNormalized: articleData.doi ? this.normalizeDoi(articleData.doi) : null,
            abstract: articleData.abstract || null,
            sourceUrl: articleData.sourceUrl || null,
            pdfFileId: null,
            isDeleted: false,
            isArchived: false,
            createdAt: new Date().toISOString(),
            updatedAt: null,
            deletedAt: null,
            archivedAt: null
        };
        this.data.articles.push(newArticle);

        // BR-08: Auto-create initial study for the owner
        this._createInitialStudy(this.getCurrentUserId(), newId);

        // FR-12: handle categories
        if (articleData.categoryIds && Array.isArray(articleData.categoryIds)) {
            [...new Set(articleData.categoryIds.map(Number))].forEach(catId => {
                this.data.articleCategories.push({ articleId: newId, categoryId: parseInt(catId) });
            });
        }

        this.logAction("ArticleCreated",newId,"Article");
        this.save();
        return newArticle;
    }

    _validArticleFields(articleData) {
        if(typeof articleData.title!=='string'||!articleData.title.trim()||articleData.title.length>500)return false;
        if(articleData.abstract!=null&&(typeof articleData.abstract!=='string'||articleData.abstract.length>20000))return false;
        if(articleData.authors!=null&&(typeof articleData.authors!=='string'||articleData.authors.length>2000))return false;
        if(articleData.year!=null&&articleData.year!==''&&(!Number.isInteger(Number(articleData.year))||Number(articleData.year)<1900||Number(articleData.year)>new Date().getFullYear()+1))return false;
        if(articleData.doi&&(!/^10\.\d{4,9}\/\S+$/.test(this.normalizeDoi(articleData.doi))||articleData.doi.length>512))return false;
        if(articleData.sourceUrl){try{const u=new URL(articleData.sourceUrl);if(!['http:','https:'].includes(u.protocol)||!u.hostname||u.username||u.password||articleData.sourceUrl.length>2048)return false;}catch(e){return false;}}
        return true;
    }
    updateArticle(articleId, articleData) {
        const article = this.data.articles.find(a => a.id === parseInt(articleId));
        if (!article || article.isDeleted || !this._me() || article.ownerUserId !== this.getCurrentUserId() || !this._validArticleFields({...article,...articleData}) || (articleData.doi && this.isDoiTakenByOwner(articleData.doi,articleId))) return false;

        if (articleData.title !== undefined) article.title = articleData.title;
        if (articleData.authors !== undefined) article.authors = articleData.authors;
        if (articleData.year !== undefined) article.year = articleData.year ? parseInt(articleData.year) : null;
        if (articleData.doi !== undefined) {
            article.doi = articleData.doi || null;
            article.doiNormalized = articleData.doi ? this.normalizeDoi(articleData.doi) : null;
        }
        if (articleData.abstract !== undefined) article.abstract = articleData.abstract;
        if (articleData.sourceUrl !== undefined) article.sourceUrl = articleData.sourceUrl;
        article.updatedAt = new Date().toISOString();

        this.logAction("ArticleUpdated",article.id,"Article");
        this.save();
        return true;
    }

    deleteArticle(articleId) {
        const article = this.data.articles.find(a => a.id === parseInt(articleId));
        if (!article || article.isDeleted || !this._canViewArticle(article) || article.ownerUserId !== this.getCurrentUserId()) return false;
        article.isDeleted = true;
        article.deletedAt = new Date().toISOString();
        // BUG-19 (BR-39): deleting an article must CUT every active share —
        // a recipient with an un-revoked share could otherwise keep reading a
        // deleted article. Personal data (studies, notes, summaries) is kept
        // and the studies become historical (FR-19).
        (this.data.articleShares || []).forEach(share => {
            if (share.articleId === article.id && !share.revokedAt) {
                share.revokedAt = new Date().toISOString();
                this.logAction('ShareRevoked', String(share.id), 'ArticleShare');
            }
        });
        this.logAction('ArticleDeleted', String(article.id), 'Article');
        this.save();
        return true;
    }

    _createInitialStudy(userId, articleId) {
        const newStudyId = (this.data.userStudies.reduce((m, s) => Math.max(m, parseInt(s.id) || 0), 200)) + 1;
        this.data.userStudies.push({
            id: newStudyId,
            userId: userId,
            articleId: articleId,
            status: "Queued",
            startedAt: null,
            completedAt: null,
            createdAt: new Date().toISOString(),
            updatedAt: null,
            lastReadPage: null
        });
        this.logAction("StudyQueued",newStudyId,"UserStudy");
        return newStudyId;
    }

    getOrCreateStudy(userId, articleId) {
        if(userId!==this.getCurrentUserId()||!this._canViewArticle(this.data.articles.find(a=>a.id===Number(articleId))))return null;
        let study = this.data.userStudies.find(s => s.userId === userId && s.articleId === parseInt(articleId));
        if (!study) {
            const id = this._createInitialStudy(userId, parseInt(articleId));
            study = this.data.userStudies.find(s => s.id === id);
            this.save();
        }
        return study;
    }

    // --- Study Operations (FR-18, BR-11, BR-12) ---
    // BUG-22: only the three legal enum values pass; BUG-25 (BR-11):
    // re-selecting the SAME status is a no-op — no updatedAt bump, no
    // startedAt/completedAt change, honest "nothing changed" result.
    updateStudyStatus(studyId, newStatus) {
        const VALID = ['Queued', 'Reading', 'Completed'];
        if (VALID.indexOf(newStatus) < 0) return { ok: false, error: 'invalid_status' };
        const access = this._editableStudy(studyId);
        if (access.error) return { ok: false, error: access.error };

        const study = access.study;
        if (study.status === newStatus) return { ok: true, noop: true }; // BR-11 no-op

        study.status = newStatus;
        study.updatedAt = new Date().toISOString();

        if (newStatus === 'Reading' && !study.startedAt) {
            study.startedAt = new Date().toISOString();
        }
        if (newStatus === 'Completed' && !study.completedAt) {
            study.completedAt = new Date().toISOString();
        }
        if (newStatus !== 'Completed') {
            study.completedAt = null;
        }
        this.logAction("Study"+newStatus,study.id,"UserStudy");
        this.save();
        return { ok: true };
    }

    // --- Summary & Notes Operations (FR-20, FR-22, BR-14, BR-15, BR-18) ---
    // BR-45: optimistic-concurrency — the caller passes the rowVersion it
    // loaded; if the stored one moved on (another tab/user saved first) the
    // write is REJECTED and a conflict is reported instead of overwriting.
    saveSummary(studyId, content, baseRowVersion) {
        // BR-45: reload the latest snapshot before optimistic concurrency checks.
        try { this.refreshSummarySnapshot(); } catch(e) { return {error: 'storage'}; }
        const access = this._editableStudy(studyId);
        if (access.error) return { error: access.error === 'historical' ? 'historical' : 'forbidden' };
        const trimmed = (content || '').trim();
        if (!trimmed) return { error: 'empty' };

        let summary = this.data.summaries.find(s => s.userStudyId === parseInt(studyId));
        const now = new Date().toISOString();

        // null is the explicit token for a study with no saved summary yet.
        // Another tab may have created version 1 while this editor was open.
        if (summary && baseRowVersion !== summary.rowVersion) return {error: 'conflict', summary};
        if (!summary && baseRowVersion != null) return {error: 'conflict'};
        if (!summary) {
            const newSummaryId = (this.data.summaries.reduce((m, s) => Math.max(m, parseInt(s.id) || 0), 300)) + 1;
            const newRevisionId = (this.data.summaryRevisions.reduce((m, r) => Math.max(m, parseInt(r.id) || 0), 310)) + 1;

            summary = {
                id: newSummaryId,
                userStudyId: parseInt(studyId),
                currentVersion: 1,
                createdAt: now,
                updatedAt: now,
                rowVersion: "AAAAAAAAAAE="
            };
            this.data.summaries.push(summary);
            this.data.summaryRevisions.push({
                id: newRevisionId,
                summaryId: newSummaryId,
                versionNo: 1,
                content: content,
                savedAt: now
            });
        } else {
            const latestRevision = this.data.summaryRevisions
                .filter(r => r.summaryId === summary.id)
                .sort((a, b) => b.versionNo - a.versionNo)[0];

            if (!latestRevision || latestRevision.content !== content) {
                const newRevisionId = (this.data.summaryRevisions.reduce((m, r) => Math.max(m, parseInt(r.id) || 0), 310)) + 1;
                summary.currentVersion += 1;
                summary.updatedAt = now;
                this.data.summaryRevisions.push({
                    id: newRevisionId,
                    summaryId: summary.id,
                    versionNo: summary.currentVersion,
                    content: content,
                    savedAt: now
                });
            } else {
                return { success: true, ok: true, summary: summary, noop: true };
            }
            // bump rowVersion (base64 of an 8-byte counter, mock style)
            summary.rowVersion = this._nextSummaryRowVersion(summary.rowVersion);
        }
        this.logAction("SummarySaved",summary.id,"Summary");
        try { this.save(); } catch(e) { return {error: e.message === 'storage_conflict' ? 'conflict' : 'storage'}; }
        return { ok: true, summary: summary };
    }

    // BR-45: read the shared browser snapshot, including changes from other tabs.
    refreshSummarySnapshot() {
        const latest = localStorage.getItem(this.storageKey);
        if (!latest || latest === this._lastStored) return;
        const data = JSON.parse(latest);
        this._validateEnvelope(data);
        this.data = data;
        this._lastStored = latest;
    }

    // BR-15/45: increment the full 8-byte counter; never recycle a suffix.
    _nextSummaryRowVersion(rv) {
        const bytes = Uint8Array.from(atob(rv), c => c.charCodeAt(0));
        if (bytes.length !== 8) throw new Error('Invalid summary version');
        for (let i = bytes.length - 1; i >= 0; i--) {
            bytes[i] = (bytes[i] + 1) & 255;
            if (bytes[i]) break;
            if (i === 0) throw new Error('Summary version exhausted');
        }
        return btoa(String.fromCharCode(...bytes));
    }

    _nextRowVersion(rv) {
        // Minimal mock increment: "AAAAAAAAAAE=" → "AAAAAAAAAAI=" …
        const m = /^([A-Za-z]*)([A-Za-z])=$/.exec(rv || '');
        if (!m) return 'AAAAAAAAAAI=';
        const head = m[1], last = m[2];
        if (last === 'Z') return 'AAAAAAAAAAB=';
        if (last === 'z') return head + 'A' + '=';
        return head + String.fromCharCode(last.charCodeAt(0) + 1) + '=';
    }

    getSummaryRevisions(studyId) {
        if(!this._me()||!this.data.userStudies.some(st=>st.id===Number(studyId)&&st.userId===this.getCurrentUserId()))return [];
        const summary = this.data.summaries.find(s => s.userStudyId === parseInt(studyId));
        if (!summary) return [];
        return this.data.summaryRevisions
            .filter(r => r.summaryId === summary.id)
            .sort((a, b) => b.versionNo - a.versionNo);
    }

    addNote(studyId, content) {
        const access = this._editableStudy(studyId);
        if (access.error) return false;
        const trimmed = (content || '').trim();
        if (!trimmed) return false;

        const newNoteId = (this.data.personalNotes.reduce((m, n) => Math.max(m, parseInt(n.id) || 0), 400)) + 1;
        this.data.personalNotes.push({
            id: newNoteId,
            userStudyId: parseInt(studyId),
            content: trimmed,
            isDeleted: false,
            createdAt: new Date().toISOString(),
            updatedAt: null,
            deletedAt: null
        });
        this.logAction("NoteAdded",newNoteId,"PersonalNote");
        this.save();
        return true;
    }

    getNotes(studyId) {
        if(!this._me()||!this.data.userStudies.some(st=>st.id===Number(studyId)&&st.userId===this.getCurrentUserId()))return [];
        return this.data.personalNotes.filter(n =>
            n.userStudyId === parseInt(studyId) && !n.isDeleted
        ).sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
    }

    // FR-22 — edit own note (owner of the study only; BUG-21: study must
    // still be editable — a historical study's notes are frozen too)
    updateNote(noteId, content) {
        const trimmed = (content || '').trim();
        if (!trimmed) return false;
        const note = this.data.personalNotes.find(n => n.id === parseInt(noteId) && !n.isDeleted);
        if (!note) return false;
        const access = this._editableStudy(note.userStudyId);
        if (access.error) return false;
        note.content = trimmed;
        note.updatedAt = new Date().toISOString();
        this.logAction("NoteUpdated",note.id,"PersonalNote");
        this.save();
        return true;
    }

    // FR-22 — logical delete of own note with confirmation handled by the UI
    deleteNote(noteId) {
        const note = this.data.personalNotes.find(n => n.id === parseInt(noteId) && !n.isDeleted);
        if (!note) return false;
        const access = this._editableStudy(note.userStudyId);
        if (access.error) return false;
        note.isDeleted = true;
        note.deletedAt = new Date().toISOString();
        this.logAction("NoteDeleted",note.id,"PersonalNote");
        this.save();
        return true;
    }

    // ====================================================================
    // Phase 3 — FR-21 summary attachments (BR-16, BR-17), FR-10 article
    // PDF upload, BR-04 DOI uniqueness, FR-14 PDF full-text search,
    // FR-36/37/38 PDF annotations + lastReadPage resume.
    // ====================================================================

    // --- FR-21: attachments belong to the SUMMARY (one capacity per study,
    //     NOT per revision) — spec 10.4. Rules: max 3 ACTIVE, PDF/DOCX/PNG,
    //     ≤ 10MB each (Terms §4). BUG-14: fileId survives into the enriched
    //     listing so the workspace can download the exact stored blob. ---
    getSummaryAttachments(studyId) {
        if(!this._me()||!this.data.userStudies.some(st=>st.id===Number(studyId)&&st.userId===this.getCurrentUserId()))return [];
        const summary = this.data.summaries.find(s => s.userStudyId === parseInt(studyId));
        if (!summary) return [];
        return (this.data.summaryAttachments || [])
            .filter(at => at.summaryId === summary.id && at.isActive)
            .map(at => {
                const file = this.data.storedFiles.find(f => f.id === at.storedFileId);
                return {
                    ...at,
                    fileId: at.storedFileId, // BUG-14: the id callers rely on
                    fileName: file ? file.originalName : '(نامشخص)',
                    fileType: file ? file.contentType : null,
                    fileSize: file ? file.size : null
                };
            });
    }

    async storeSummaryAttachment(studyId, file) {
        return window.sasFiles.withWriteLock(()=>this._storeSummaryAttachment(studyId,file));
    }
    async _storeSummaryAttachment(studyId, file) {
        if(this._lastStored!==undefined&&localStorage.getItem(this.storageKey)!==this._lastStored)return {error:'storage_conflict'};
        const access = this._editableStudy(studyId);
        if (access.error) return {error:access.error};
        const summary=this.data.summaries.find(s=>s.userStudyId===Number(studyId));
        if (!summary) return {error:'no_summary'};
        if (this.data.summaryAttachments.filter(a=>a.summaryId===summary.id && a.isActive).length>=3) return {error:'capacity'};
        if (!file || !file.size || file.size>10*1024*1024) return {error:'size'};
        if (!await window.sasFiles.validateAttachment(file)) return {error:'type'};
        let id;
        try{id=await window.sasFiles.reserveFile(this.data.storedFiles.reduce((m,f)=>Math.max(m,Number(f.id)||0),900)+1,file);}catch(e){console.error('File reservation failed',e);return {error:'storage'};}
        const before=JSON.stringify(this.data);
        try { const r=this.addSummaryAttachment(studyId,file,id); if(!r.ok) await window.sasFiles.deleteFile(id); return r; }
        catch(e){if(e.message!=="storage_conflict")this.data=JSON.parse(before); await window.sasFiles.deleteFile(id); return {error:e.message==="storage_conflict"?e.message:"storage"};}
    }
    addSummaryAttachment(studyId, file, reservedId) {
        const access = this._editableStudy(studyId);
        if (access.error) return { error: access.error === 'historical' ? 'forbidden' : 'forbidden' };
        // A summary must exist before attachments can be added (spec 10.4:
        // "پیوست به Summary تعلق دارد")
        let summary = this.data.summaries.find(s => s.userStudyId === parseInt(studyId));
        if (!summary) return { error: 'no_summary' };

        const allowed = ['application/pdf', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', 'image/png'];
        const ext = (file.name.split('.').pop() || '').toLowerCase();
        const typeOk = allowed.indexOf(file.type) >= 0 ||
            (ext === 'pdf' && file.type === 'application/pdf') ||
            (ext === 'docx') || (ext === 'png' && file.type === 'image/png');
        if (!typeOk) return { error: 'type' };
        if (file.size > 10 * 1024 * 1024) return { error: 'size' };

        const active = (this.data.summaryAttachments || []).filter(at =>
            at.summaryId === summary.id && at.isActive);
        if (active.length >= 3) return { error: 'capacity' }; // BR-16: max 3 active

        const newFileId = reservedId ?? ((this.data.storedFiles.reduce((m, f) => Math.max(m, parseInt(f.id) || 0), 900)) + 1);
        if(this.data.storedFiles.some(f=>f.id===newFileId))return {error:"storage_conflict"};
        const newAttId = (this.data.summaryAttachments.reduce((m, a) => Math.max(m, parseInt(a.id) || 0), 320)) + 1;
        this.data.storedFiles.push({
            id: newFileId,
            originalName: file.name,
            size: file.size,
            contentType: file.type || (ext === 'png' ? 'image/png' : ext === 'docx' ? 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' : 'application/pdf'),
            uploadedAt: new Date().toISOString(),
            extractedText: null
        });
        this.data.summaryAttachments.push({
            id: newAttId,
            summaryId: summary.id,
            storedFileId: newFileId,
            isActive: true,
            createdAt: new Date().toISOString(),
            removedAt: null
        });
        this.logAction('AttachmentAdded', String(newAttId), 'SummaryAttachment');
        this.save();
        // BUG-15: persist the real Blob in IndexedDB so the download keeps
        // working after refresh (no-op in the Node test harness)
        return { ok: true, fileId: newFileId };
    }

    removeSummaryAttachment(attachmentId) {
        const att = (this.data.summaryAttachments || []).find(a => a.id === parseInt(attachmentId) && a.isActive);
        if (!att) return false;
        const summary = this.data.summaries.find(s => s.id === att.summaryId);
        if (!summary) return false;
        const access = this._editableStudy(summary.userStudyId); // BUG-21
        if (access.error) return false;
        att.isActive = false;
        att.removedAt = new Date().toISOString();
        this.logAction('AttachmentRemoved', String(att.id), 'SummaryAttachment');
        this.save();
        return true;
    }

    // --- FR-10: article PDF upload — ≤ 25MB, real PDF only; stored in a
    //     StoredFile record; replaces any previous file (one PDF per article).
    //     BUG-07/08/13 fix: the actual Blob is persisted via the IndexedDB
    //     file provider and its text extracted at upload time, so the file
    //     survives refresh and FR-14 full-text search covers new uploads.
    //     BUG-24 (BR-06): if the CURRENT file already carries annotations
    //     (highlights/bookmarks/anchored comments), a DIFFERENT file may not
    //     replace it — page coordinates would be invalidated.
    // FR-10 / BR-06: async browser workflow: persist the blob BEFORE recording it.
    async storeArticlePdf(articleId, file) {
        if(!this._batching)return window.sasFiles.withWriteLock(()=>this._storeArticlePdf(articleId,file));
        return this._storeArticlePdf(articleId,file);
    }
    async _storeArticlePdf(articleId, file) {
        if(this._lastStored!==undefined&&localStorage.getItem(this.storageKey)!==this._lastStored)return {error:'storage_conflict'};
        const article = this.data.articles.find(a => a.id === Number(articleId));
        if (!article || article.isDeleted || article.ownerUserId !== this.getCurrentUserId() || !this._me()) return {error:'forbidden'};
        if (!file || !file.size || file.size > 25*1024*1024) return {error:'size'};
        if (!/\.pdf$/i.test(file.name || '')) return {error:'type'};
        if (article.pdfFileId && this.data.pdfAnnotations.some(a=>a.articleId===article.id && a.pdfFileId===article.pdfFileId)) {
            const oldRecord=this.data.storedFiles.find(f=>f.id===article.pdfFileId);
            const oldBlob=await window.sasFiles.resolveFileBlob(oldRecord);
            if (oldBlob && oldBlob.size===file.size) {
                const a=new Uint8Array(await oldBlob.arrayBuffer()), b=new Uint8Array(await file.arrayBuffer());
                if (a.every((v,i)=>v===b[i])) return {ok:true,fileId:article.pdfFileId,noop:true};
            }
            return {error:'annotated_file'}; // BR-06: never destroy other users' annotations
        }
        let inspected;
        try { inspected=await window.sasFiles.inspectPdf(file); } catch(e){ console.error('[MATRA PDF] upload inspection',e);return {error:e.name==='PasswordException'?'pdf_password':e.message==='type'||e.name==='InvalidPDFException'?'type':e.message==='size'?'size':'pdf_engine'}; }
        let id;
        try{id=await window.sasFiles.reserveFile(this.data.storedFiles.reduce((m,f)=>Math.max(m,Number(f.id)||0),900)+1,file);}catch(e){console.error('File reservation failed',e);return {error:'storage'};}
        const before=JSON.stringify(this.data);
        try {
            const r=this.setArticlePdf(articleId,file,false,inspected.text,id);
            if (!r.ok) {await window.sasFiles.deleteFile(id); return r;}
            return r;
        } catch(e) {if(e.message!=="storage_conflict")this.data=JSON.parse(before); await window.sasFiles.deleteFile(id); return {error:e.message==="storage_conflict"?e.message:"storage"};}
    }
    setArticlePdf(articleId, file, force, storedText, reservedId) {
        const article = this.data.articles.find(a => a.id === parseInt(articleId));
        if (!article || article.isDeleted) return { error: 'not_found' };
        if (!this._canViewArticle(article) || article.ownerUserId !== this.getCurrentUserId()) return { error: 'forbidden' };
        const isPdf = file.type === 'application/pdf' || (file.name || '').toLowerCase().endsWith('.pdf');
        if (!isPdf) return { error: 'type' };
        if (file.size > 25 * 1024 * 1024) return { error: 'size' }; // 25MB cap

        // BR-06: name equality cannot establish byte equality. Only the async
        // browser wrapper may recognize the same bytes and return a no-op.
        if (article.pdfFileId && this.data.pdfAnnotations.some(a =>
            a.articleId === article.id && a.pdfFileId === article.pdfFileId)) {
            return {error:'annotated_file'};
        }

        const newFileId = reservedId ?? ((this.data.storedFiles.reduce((m, f) => Math.max(m, parseInt(f.id) || 0), 900)) + 1);
        if(this.data.storedFiles.some(f=>f.id===newFileId))return {error:"storage_conflict"};
        this.data.storedFiles.push({
            id: newFileId,
            originalName: file.name,
            size: file.size,
            contentType: 'application/pdf',
            uploadedAt: new Date().toISOString(),
            extractedText: storedText || null
        });
        article.pdfFileId = newFileId;
        article.updatedAt = new Date().toISOString();
        this.logAction('ArticlePdfUploaded', String(articleId), 'Article');
        this.save();

        return { ok: true, fileId: newFileId };
    }

    removeArticlePdf(articleId) {
        const article = this.data.articles.find(a => a.id === parseInt(articleId));
        if (!article) return false;
        if (!this._canViewArticle(article) || article.ownerUserId !== this.getCurrentUserId()) return false;
        if (this.data.pdfAnnotations.some(a => a.articleId === article.id && a.pdfFileId === article.pdfFileId)) return false;
        article.pdfFileId = null;
        article.updatedAt = new Date().toISOString();
        this.logAction("ArticlePdfRemoved",article.id,"Article");
        this.save();
        return true;
    }

    // --- BR-04: DOI uniqueness for the SAME owner (another owner may reuse it)
    normalizeDoi(value) { return String(value||'').trim().replace(/^https?:\/\/(?:dx\.)?doi\.org\//i,'').replace(/^doi:\s*/i,'').trim().toLowerCase(); }
    isDoiTakenByOwner(doi, excludeArticleId) {
        const norm = this.normalizeDoi(doi);
        if (!norm) return false;
        const uid = this.getCurrentUserId();
        return this.data.articles.some(a =>
            a.ownerUserId === uid &&
            a.id !== parseInt(excludeArticleId || 0) &&
            !a.isDeleted &&
            this.normalizeDoi(a.doiNormalized || a.doi) === norm
        );
    }

    // --- FR-14: search inside the extractable text of the library's PDFs.
    //     Scanned files (extractedText === null) are honestly reported as
    //     "not searchable" instead of pretending to match. ---
    searchPdfText(articleIds, query) {
        const normalize = s => String(s || '').normalize('NFKC').toLowerCase().replace(/ي/g,'ی').replace(/ك/g,'ک').replace(/[\u200c\u0640]/g,'').replace(/\s+/g,' ').trim();
        const q = normalize(query);
        if (!q) return { matches: [], unsearchable: [] };
        const ids = articleIds.map(id => parseInt(id));
        const matches = [];
        const unsearchable = [];
        ids.forEach(id => {
            const article = this.data.articles.find(a => a.id === id && !a.isDeleted);
            if (!article || !article.pdfFileId) return;
            const file = this.data.storedFiles.find(f => f.id === article.pdfFileId);
            if (!file) return;
            if (file.extractedText) {
                if (normalize(file.extractedText).indexOf(q) >= 0) matches.push(id);
            } else {
                unsearchable.push(id); // scanned/no text layer — no false claims
            }
        });
        return { matches: matches, unsearchable: unsearchable };
    }

    // --- FR-36/37/38: private study annotations (highlight / bookmark /
    //     comment anchor). Stored in PdfAnnotation with normalized,
    //     zoom-independent rects (spec 18: مختصات مستقل از اندازه نمایشی). ---
    getStudyAnnotations(studyId) {
        const uid = this.getCurrentUserId();
        const study=this.data.userStudies.find(s=>s.id===Number(studyId));
        if (!this._me() || !study || study.userId!==uid) return [];
        return (this.data.pdfAnnotations || [])
            .filter(a => a.userStudyId === Number(studyId) && a.authorId === uid && a.type!=='CommentAnchor')
            .sort((a, b) => new Date(a.createdAt) - new Date(b.createdAt));
    }

    getSharedPdfComments(articleId, userId) {
        if (userId!==this.getCurrentUserId()) return [];
        const article=this.data.articles.find(a=>a.id===Number(articleId));
        if (!this._canViewArticle(article)) return [];
        return this.data.pdfAnnotations.filter(a=>a.articleId===article.id && a.type==='CommentAnchor' &&
            this._canReadComment(this.data.articleComments.find(c=>c.id===a.articleCommentId && c.articleId===a.articleId && c.articleShareId===a.articleShareId)));
    }

    // FR-36..38 / BR-31: validate ownership, scope, coordinates and actual file identity.
    addPdfAnnotation(annotation) {
        const article=this.data.articles.find(a=>a.id===Number(annotation.articleId));
        if (!this._canViewArticle(article) || !article.pdfFileId || !Number.isInteger(Number(annotation.page)) || Number(annotation.page)<1) return null;
        const file=this.data.storedFiles.find(f=>f.id===article.pdfFileId);
        if (file?.pageCount && Number(annotation.page)>file.pageCount) return null;
        if (!['Highlight','Bookmark','CommentAnchor'].includes(annotation.type)) return null;
        const study=this.data.userStudies.find(s=>s.id===Number(annotation.userStudyId));
        const shareId=annotation.articleShareId==null?null:Number(annotation.articleShareId);
        if (annotation.type==='CommentAnchor') {
            const c=this.data.articleComments.find(c=>c.id===Number(annotation.articleCommentId));
            if (!c || c.authorId!==this.getCurrentUserId() || c.articleId!==article.id || c.articleShareId!==shareId || !this._canWriteCommentScope(article.id,shareId)) return null;
            if (study && (study.userId!==this.getCurrentUserId() || study.articleId!==article.id)) return null;
        } else if (!study || study.articleId!==article.id || this._editableStudy(study.id).error || shareId!==null || annotation.articleCommentId || (annotation.visibility && annotation.visibility!=='Private')) return null;
        const anchor=annotation.anchorJson;
        if(annotation.type==='Highlight' && !this._validAnnotationStyle(anchor))return null;
        if(annotation.type==='CommentAnchor' && anchor?.style)return null;
        if (annotation.type!=='Bookmark' && (!anchor || !anchor.selectedText?.trim() || anchor.coordinateSystem!=='page-normalized-top-left-v1' || !Array.isArray(anchor.rects) || !anchor.rects.length || anchor.rects.some(r=>![r.x,r.y,r.width,r.height].every(Number.isFinite)||r.x<0||r.y<0||r.width<=0||r.height<=0||r.x+r.width>1.00001||r.y+r.height>1.00001))) return null;
        const newId = (this.data.pdfAnnotations.reduce((m, a) => Math.max(m, parseInt(a.id) || 0), 1000)) + 1;
        const record = {
            id: newId,
            articleId: parseInt(annotation.articleId),
            authorId: this.getCurrentUserId(),
            userStudyId: annotation.type==='CommentAnchor'?null:(study ? study.id : null),
            articleShareId: annotation.articleShareId ? parseInt(annotation.articleShareId) : null,
            page: parseInt(annotation.page),
            type: annotation.type, // 'Highlight' | 'Bookmark' | 'CommentAnchor'
            anchorJson: annotation.anchorJson || null,
            articleCommentId: annotation.articleCommentId || null,
            visibility: shareId===null ? (annotation.type==='CommentAnchor'?'OwnerOnly':'Private') : 'Shared',
            pdfFileId: article.pdfFileId,
            createdAt: new Date().toISOString(),
            updatedAt: null,
            rowVersion: "AAAAAAAAAAE="
        };
        this.data.pdfAnnotations.push(record);
        this.logAction('PdfAnnotationAdded', String(newId), 'PdfAnnotation');
        this.save();
        return record;
    }

    // FR-36 / BR-31 / BR-45: optional style fields, bounded geometry and optimistic version check.
    _validAnnotationStyle(anchor) {
        if(!anchor || !anchor.style)return !!anchor;
        const s=anchor.style;
        if(!['highlight','underline','strike','ink','marker','text'].includes(s.tool) || !/^#[0-9a-fA-F]{6}$/.test(s.color) || !Number.isFinite(s.opacity) || s.opacity<.1 || s.opacity>1 || !Number.isFinite(s.width) || s.width<.001 || s.width>.05)return false;
        if(Object.keys(s).some(k=>!['tool','color','opacity','width','points','text'].includes(k)))return false;
        if(['ink','marker'].includes(s.tool))return Array.isArray(s.points)&&s.points.length>=2&&s.points.length<=4000&&s.points.every(p=>Number.isFinite(p.x)&&Number.isFinite(p.y)&&p.x>=0&&p.x<=1&&p.y>=0&&p.y<=1)&&s.text===undefined;
        if(s.points!==undefined)return false;
        if(s.tool==='text')return typeof s.text==='string'&&s.text.trim().length>0&&s.text.length<=1000;
        return s.text===undefined;
    }
    _bumpAnnotationVersion(version){const bytes=Uint8Array.from(atob(version),c=>c.charCodeAt(0));for(let i=bytes.length-1;i>=0;i--){bytes[i]=(bytes[i]+1)&255;if(bytes[i])break;}return btoa(String.fromCharCode(...bytes));}
    updatePdfAnnotationStyle(id,style,expectedVersion) {
        const a=this.data.pdfAnnotations.find(x=>x.id===Number(id));
        if(!a||a.type!=='Highlight'||a.authorId!==this.getCurrentUserId()||this._editableStudy(a.userStudyId).error||a.rowVersion!==expectedVersion)return null;
        const anchor={...a.anchorJson,style};if(!this._validAnnotationStyle(anchor))return null;
        a.anchorJson=anchor;a.updatedAt=new Date().toISOString();a.rowVersion=this._bumpAnnotationVersion(a.rowVersion);this.logAction('PdfAnnotationUpdated',String(a.id),'PdfAnnotation');this.save();return a;
    }
    updatePdfTextAnnotation(id,style,rect,expectedVersion) {
        const a=this.data.pdfAnnotations.find(x=>x.id===Number(id));
        if(!a||a.type!=='Highlight'||a.anchorJson?.style?.tool!=='text'||style.tool!=='text'||a.authorId!==this.getCurrentUserId()||this._editableStudy(a.userStudyId).error||a.rowVersion!==expectedVersion)return null;
        if(!rect||![rect.x,rect.y,rect.width,rect.height].every(Number.isFinite)||rect.x<0||rect.y<0||rect.width<=0||rect.height<=0||rect.x+rect.width>1.00001||rect.y+rect.height>1.00001)return null;
        const anchor={...a.anchorJson,selectedText:style.text,rects:[rect],style};if(!this._validAnnotationStyle(anchor))return null;
        a.anchorJson=anchor;a.updatedAt=new Date().toISOString();a.rowVersion=this._bumpAnnotationVersion(a.rowVersion);this.logAction('PdfAnnotationUpdated',String(a.id),'PdfAnnotation');this.save();return a;
    }
    removePdfAnnotation(annotationId) {
        const a = (this.data.pdfAnnotations || []).find(x => x.id === parseInt(annotationId));
        if (!a) return false;
        if (a.authorId !== this.getCurrentUserId() || !this._canViewArticle(this.data.articles.find(x=>x.id===a.articleId))) return false;
        if(a.type==='CommentAnchor' && !this._canWriteCommentScope(a.articleId,a.articleShareId)) return false;
        this.data.pdfAnnotations = this.data.pdfAnnotations.filter(x => x.id !== a.id);
        this.logAction('PdfAnnotationRemoved', String(a.id), 'PdfAnnotation');
        this.save();
        return true;
    }

    // --- FR-37: resume reading — persist lastReadPage on the UserStudy ---
    setLastReadPage(studyId, page) {
        const study = this.data.userStudies.find(s => s.id === parseInt(studyId));
        if (!study || this._editableStudy(studyId).error) return false;
        if (!Number.isInteger(Number(page)) || Number(page)<1) return false;
        if(study.lastReadPage===Number(page))return true;
        study.lastReadPage = parseInt(page);
        this.save();
        return true;
    }

    // --- Feedback (FR-31) ---
    getFeedbacksForStudy(studyId) {
        if (!this._me() || !this.data.userStudies.some(s=>s.id===Number(studyId)&&s.userId===this.getCurrentUserId())) return [];
        const grants = (this.data.studyReviewGrants || []).filter(g => g.userStudyId === parseInt(studyId));
        const grantIds = grants.map(g => g.id);
        return (this.data.summaryFeedbacks || []).filter(fb => grantIds.includes(fb.studyReviewGrantId));
    }

    // --- Admin: Users (FR-04, FR-05, BR-40, BR-41) ---
    toggleUserStatus(userId) {
        // FR-04/05, BR-41/43: only an active mock administrator.
        if (!this._me()?.roles.includes("Administrator")) return false;
        const user = this.data.users.find(u => u.id === userId);
        if (!user) return false;
        if (user.roles.includes('Administrator') && user.isActive) {
            const activeAdmins = this.data.users.filter(u => u.roles.includes('Administrator') && u.isActive).length;
            if (activeAdmins <= 1) return false;
        }
        user.isActive = !user.isActive;
        user.updatedAt = new Date().toISOString();
        this.save();
        return true;
    }

    toggleSupervisorRole(userId) {
        // FR-04/05, BR-41/43: only an active mock administrator.
        if (!this._me()?.roles.includes("Administrator")) return false;
        const user = this.data.users.find(u => u.id === userId);
        if (!user || !user.roles.includes('Student') || user.roles.includes('Administrator')) return false;
        if (user.roles.includes('Supervisor')) {
            user.roles = user.roles.filter(r => r !== 'Supervisor');
            // BR-38: Revoke all review grants when supervisor role is removed
            (this.data.studyReviewGrants || []).forEach(grant => {
                if (grant.supervisorUserId === userId && !grant.revokedAt) {
                    grant.revokedAt = new Date().toISOString();
                }
            });
        } else {
            user.roles.push('Supervisor');
        }
        user.updatedAt = new Date().toISOString();
        this.save();
        return true;
    }

    // --- Admin: Categories (FR-11, BR-05) ---
    // FR-11 / BR-05 / BR-43: only an active Administrator may mutate categories.
    _categoryName(name, exceptId = null) {
        if (!this._me()?.roles.includes('Administrator') || typeof name !== 'string') return null;
        const value = name.trim();
        const key = x => x.normalize('NFKC').toLowerCase();
        if (!value || value.length > 100 || this.data.categories.some(c => c.id !== exceptId && key(c.name) === key(value))) return null;
        return value;
    }
    createCategory(name) {
        name = this._categoryName(name);
        if (!name) return null;
        const newId = (this.data.categories.reduce((m, c) => Math.max(m, parseInt(c.id) || 0), 0)) + 1;
        const cat = {
            id: newId,
            name: name,
            isActive: true,
            createdAt: new Date().toISOString(),
            updatedAt: null
        };
        this.data.categories.push(cat);
        this.save();
        return cat;
    }

    updateCategory(catId, name) {
        name = this._categoryName(name, Number(catId));
        if (!name) return false;
        const cat = this.data.categories.find(c => c.id === parseInt(catId));
        if (!cat) return false;
        cat.name = name;
        cat.updatedAt = new Date().toISOString();
        this.save();
        return true;
    }

    toggleCategoryStatus(catId) {
        if (!this._me()?.roles.includes('Administrator')) return false;
        const cat = this.data.categories.find(c => c.id === parseInt(catId));
        if (!cat) return false;
        cat.isActive = !cat.isActive;
        cat.updatedAt = new Date().toISOString();
        this.save();
        return true;
    }

    // FR-19 / FR-39: access classification for statistics, not an authorization bypass.
    studyAccessState(study) {
        const article=this.data.articles.find(a=>a.id===study.articleId);
        if(!article||article.isDeleted)return 'historical';
        const hasAccess=article.ownerUserId===study.userId || this.data.articleShares.some(s=>s.articleId===article.id&&s.recipientUserId===study.userId&&!s.revokedAt);
        if(!hasAccess)return 'historical';
        const active=id=>this.data.users.some(u=>u.id===id&&u.isActive&&u.roles.includes('Student'));
        return active(study.userId)&&active(article.ownerUserId)?'valid':'temp';
    }
    // --- Admin: Statistics (FR-39) ---
    getAdminStats() {
        const data = this.data;
        const activeUsers = data.users.filter(u => u.isActive).length;
        const totalArticles = data.articles.filter(a => !a.isDeleted).length;
        const validStudies = data.userStudies.filter(s => this.studyAccessState(s) === "valid");
        const completedStudies = validStudies.filter(s => s.status === 'Completed').length;
        const completionRate = validStudies.length > 0
            ? ((completedStudies / validStudies.length) * 100).toFixed(1)
            : 0;
        return {
            activeUsers,
            totalArticles,
            totalStudies: validStudies.length,
            completedStudies,
            completionRate,
            queuedStudies: validStudies.filter(s => s.status === 'Queued').length,
            readingStudies: validStudies.filter(s => s.status === 'Reading').length
        };
    }

    // ====================================================================
    // Phase 2 Task 8 extensions — sharing, grants, comments, history, audit
    // All additions respect the 16-collection camelCase data contract.
    // ====================================================================

    getCurrentUser() {
        const id = this.getCurrentUserId();
        return this.data.users.find(u => u.id === id) || null;
    }

    getUserById(userId) {
        return this.data.users.find(u => u.id === userId) || null;
    }

    // --- Article sharing (FR-23..FR-27, BR-21, BR-23, BR-24) ---
    getSharedArticlesForUser(userId) {
        if(userId!==this.getCurrentUserId()||!this._me()?.roles.includes('Student'))return [];
        const activeShares = (this.data.articleShares || []).filter(s =>
            s.recipientUserId === userId && !s.revokedAt
        );
        const seen = new Set();
        const out = [];
        activeShares.forEach(share => {
            const article = this.data.articles.find(a =>
                a.id === share.articleId && !a.isDeleted
            );
            if (this._canViewArticle(article) && !seen.has(article.id)) {
                seen.add(article.id);
                out.push(article);
            }
        });
        return out;
    }

    getSentShares(userId) {
        if(userId!==this.getCurrentUserId()||!this._me()?.roles.includes('Student'))return [];
        // Shares of articles owned by the user
        const ownedArticleIds = this.data.articles
            .filter(a => a.ownerUserId === userId)
            .map(a => a.id);
        return (this.data.articleShares || [])
            .filter(s => ownedArticleIds.indexOf(s.articleId) >= 0)
            .map(s => this._enrichShare(s));
    }

    getReceivedShares(userId) {
        if(userId!==this.getCurrentUserId()||!this._me()?.roles.includes('Student'))return [];
        return (this.data.articleShares || [])
            .filter(s => s.recipientUserId === userId)
            .map(s => this._enrichShare(s));
    }

    _enrichShare(share) {
        const article = this.data.articles.find(a => a.id === share.articleId);
        const recipient = this.data.users.find(u => u.id === share.recipientUserId);
        return {
            ...share,
            articleTitle: article ? article.title : '(نامشخص)',
            articleOwnerId: article ? article.ownerUserId : null,
            recipientName: recipient ? recipient.displayName : '(نامشخص)'
        };
    }

    createShare(articleId, recipientUserId, permission) {
        if (!['View', 'ViewComment'].includes(permission)) return null;
        const article = this.data.articles.find(a => a.id === parseInt(articleId));
        if (!article || article.isDeleted) return null;
        if (!this._canViewArticle(article) || article.ownerUserId !== this.getCurrentUserId()) return null;
        if (recipientUserId === this.getCurrentUserId()) return null;
        // BR-21: recipient must be an ACTIVE Student (or Student+Supervisor); never an Administrator
        const recipient = this.data.users.find(u => u.id === recipientUserId && u.isActive);
        if (!recipient || !recipient.roles || recipient.roles.indexOf('Student') < 0) return null;

        // BR-23: update the existing active share; create a new period only after revocation.
        const existing = (this.data.articleShares || []).find(s =>
            s.articleId === parseInt(articleId) &&
            s.recipientUserId === recipientUserId &&
            !s.revokedAt
        );
        if (existing) {
            if (existing.permission !== permission) { existing.permission = permission; existing.updatedAt = new Date().toISOString(); this.logAction('SharePermissionUpdated',existing.id,'ArticleShare');this.save(); }
            return existing;
        }

        const newId = (this.data.articleShares.reduce((m, s) => Math.max(m, parseInt(s.id) || 0), 500)) + 1;
        const share = {
            id: newId,
            articleId: parseInt(articleId),
            recipientUserId: recipientUserId,
            permission: permission,
            sharedAt: new Date().toISOString(),
            revokedAt: null,
            updatedAt: null
        };
        this.data.articleShares.push(share);
        this.logAction('ShareCreated', String(newId), 'ArticleShare');
        this.save();
        return share;
    }

    revokeShare(shareId) {
        const share = (this.data.articleShares || []).find(s => s.id === parseInt(shareId));
        if (!share || share.revokedAt) return false;
        const article = this.data.articles.find(a => a.id === share.articleId);
        if (!this._canViewArticle(article) || article.ownerUserId !== this.getCurrentUserId()) return false;
        share.revokedAt = new Date().toISOString();
        this.logAction('ShareRevoked', String(share.id), 'ArticleShare');
        this.save();
        return true;
    }

    updateSharePermission(shareId, newPermission) {
        if (!['View', 'ViewComment'].includes(newPermission)) return false;
        const share = (this.data.articleShares || []).find(s => s.id === parseInt(shareId));
        if (!share || share.revokedAt) return false;
        const article = this.data.articles.find(a => a.id === share.articleId);
        if (!this._canViewArticle(article) || article.ownerUserId !== this.getCurrentUserId()) return false;
        share.permission = newPermission;
        share.updatedAt = new Date().toISOString();
        this.logAction("SharePermissionUpdated",share.id,"ArticleShare");
        this.save();
        return true;
    }

    // --- Comments / discussion threads (FR-26, FR-27, BR-28, BR-29) ---
    // FR-26/27 / BR-27..30: owner can read historical periods, recipients only their active ViewComment period.
    _canReadCommentScope(articleId, shareId) {
        const article=this.data.articles.find(a=>a.id===Number(articleId));
        if (!this._canViewArticle(article)) return false;
        const uid=this.getCurrentUserId();
        if (shareId==null) return article.ownerUserId===uid;
        const share=this.data.articleShares.find(x=>x.id===Number(shareId)&&x.articleId===article.id);
        return !!(share && (article.ownerUserId===uid || (share.recipientUserId===uid&&!share.revokedAt&&share.permission==='ViewComment')));
    }
    _canWriteCommentScope(articleId,shareId) {
        if (!this._canReadCommentScope(articleId,shareId)) return false;
        if (shareId==null) return true;
        const share=this.data.articleShares.find(x=>x.id===Number(shareId));
        return !share.revokedAt && share.permission==='ViewComment' && this.data.users.some(u=>u.id===share.recipientUserId&&u.isActive);
    }
    _canReadComment(comment) {
        if (!comment || comment.isDeleted || !this._canReadCommentScope(comment.articleId,comment.articleShareId)) return false;
        const article=this.data.articles.find(a=>a.id===comment.articleId);
        return !comment.isHidden || article.ownerUserId===this.getCurrentUserId() || comment.authorId===this.getCurrentUserId();
    }
    getCommentsForShare(shareId) {
        return this.data.articleComments.filter(c=>c.articleShareId===Number(shareId)&&this._canReadComment(c)).sort((a,b)=>new Date(a.createdAt)-new Date(b.createdAt));
    }
    getCommentsForArticle(articleId,includeHidden) {
        return this.data.articleComments.filter(c=>c.articleId===Number(articleId)&&this._canReadComment(c)&&(includeHidden||!c.isHidden)).sort((a,b)=>new Date(a.createdAt)-new Date(b.createdAt));
    }

    addComment(articleId, articleShareId, content, parentCommentId) {
        const trimmed = (content || '').trim();
        if (!trimmed || trimmed.length > 5000 || !this._canWriteCommentScope(articleId,articleShareId===''?null:articleShareId)) return null;
        const article = this.data.articles.find(a => a.id === parseInt(articleId));
        if (!article) return null;
        const userId = this.getCurrentUserId();
        const isOwner = article.ownerUserId === userId;

        // Spec §14.5 — the TARGET scope must be legal for the author:
        //   • OwnerOnly (shareId null): owner only.
        //   • A share period: owner (any period of this article) OR the
        //     recipient of THAT SAME active ViewComment share.
        // A recipient must never write into the owner's private scope,
        // another recipient's period, or a revoked period.
        let targetShare = null;
        if (articleShareId !== null && articleShareId !== undefined && articleShareId !== '') {
            targetShare = (this.data.articleShares || []).find(s =>
                s.id === parseInt(articleShareId) && s.articleId === parseInt(articleId));
            if (!targetShare) return null;
        }
        if (targetShare) {
            const mayWrite = isOwner ||
                (targetShare.recipientUserId === userId && !targetShare.revokedAt &&
                 targetShare.permission === 'ViewComment');
            if (!mayWrite) return null;
        } else {
            if (!isOwner) return null;
        }

        // Parent comment (if any) must belong to the same conversation
        if (parentCommentId) {
            const parent = (this.data.articleComments || []).find(c =>
                c.id === parseInt(parentCommentId) && c.articleId === parseInt(articleId));
            if (!this._canReadComment(parent)) return null;
            const parentShareId = parent.articleShareId === null ? null : parent.articleShareId;
            const myShareId = targetShare ? targetShare.id : null;
            if (String(parentShareId) !== String(myShareId)) return null;
        }

        const newId = (this.data.articleComments.reduce((m, c) => Math.max(m, parseInt(c.id) || 0), 600)) + 1;
        const comment = {
            id: newId,
            articleId: parseInt(articleId),
            articleShareId: articleShareId ? parseInt(articleShareId) : null,
            authorId: userId,
            parentCommentId: parentCommentId ? parseInt(parentCommentId) : null,
            content: trimmed,
            isHidden: false,
            isDeleted: false,
            createdAt: new Date().toISOString(),
            updatedAt: null,
            deletedAt: null
        };
        this.data.articleComments.push(comment);
        this.logAction('CommentAdded', String(newId), 'ArticleComment');
        this.save();
        return comment;
    }

    deleteComment(commentId) {
        const comment = (this.data.articleComments || []).find(c => c.id === parseInt(commentId));
        if (!comment || comment.isDeleted) return false;
        if (comment.authorId !== this.getCurrentUserId() || !this._canWriteCommentScope(comment.articleId,comment.articleShareId)) return false;
        comment.isDeleted = true;
        comment.deletedAt = new Date().toISOString();
        this.logAction('CommentDeleted', String(comment.id), 'ArticleComment');
        this.save();
        return true;
    }

    hideComment(commentId) {
        // BR-29: owner-only hide
        const comment = (this.data.articleComments || []).find(c => c.id === parseInt(commentId));
        if (!comment) return false;
        const article = this.data.articles.find(a => a.id === comment.articleId);
        if (!article || comment.isDeleted || article.ownerUserId !== this.getCurrentUserId() || !this._canWriteCommentScope(comment.articleId,comment.articleShareId)) return false;
        comment.isHidden = !comment.isHidden;
        comment.updatedAt = new Date().toISOString();
        this.logAction(comment.isHidden ? 'CommentHidden' : 'CommentUnhidden', String(comment.id), 'ArticleComment');
        this.save();
        return true;
    }

    // --- Study review grants (FR-28, BR-32..BR-36) ---
    getReviewGrantsForUser(userId) {
        if(userId!==this.getCurrentUserId()||!this._me()?.roles.includes('Student'))return [];
        // Grants issued by this user (as student who owns the study)
        const studyIds = this.data.userStudies
            .filter(s => s.userId === userId)
            .map(s => s.id);
        return (this.data.studyReviewGrants || [])
            .filter(g => studyIds.indexOf(g.userStudyId) >= 0)
            .map(g => this._enrichGrant(g));
    }

    getReviewGrantsForSupervisor(supervisorId) {
        if(supervisorId!==this.getCurrentUserId()||!this._me()?.roles.includes("Supervisor"))return [];
        return (this.data.studyReviewGrants || [])
            .filter(g => g.supervisorUserId === supervisorId && !g.revokedAt)
            .map(g => { const x=this._enrichGrant(g); return {...x,
                study:g.canViewStatus && x.study ? {id:x.study.id,status:x.study.status,startedAt:x.study.startedAt,completedAt:x.study.completedAt} : null,
                article:x.article ? {id:x.article.id,title:x.article.title,isDeleted:x.article.isDeleted} : null,
                feedbacks:g.canViewSummary ? x.feedbacks : [], feedbackCount:g.canViewSummary ? x.feedbackCount : 0}; });
    }

    /** FR-23 / FR-28 / BR-33: independent article access, never inferred from a review grant. */
    getGrantPdfAccess(grantId) {
        const grant=this.data.studyReviewGrants.find(g=>g.id===Number(grantId));
        const study=this.data.userStudies.find(s=>s.id===grant?.userStudyId), article=this.data.articles.find(a=>a.id===study?.articleId);
        const uid=this.getCurrentUserId(),me=this._me();
        if(!grant||!study||!article||!me||!(uid===study.userId||uid===grant.supervisorUserId))return false;
        const supervisor=this.data.users.find(u=>u.id===grant.supervisorUserId&&u.isActive&&u.roles.includes('Student')&&u.roles.includes('Supervisor'));
        return !!(supervisor&&!article.isDeleted&&article.pdfFileId&&this.data.users.some(u=>u.id===article.ownerUserId&&u.isActive)&&(article.ownerUserId===supervisor.id||this.data.articleShares.some(s=>s.articleId===article.id&&s.recipientUserId===supervisor.id&&!s.revokedAt)));
    }
    _enrichGrant(grant) {
        const study = this.data.userStudies.find(s => s.id === grant.userStudyId);
        const article = study ? this.data.articles.find(a => a.id === study.articleId) : null;
        const supervisor = this.data.users.find(u => u.id === grant.supervisorUserId);
        const student = study ? this.data.users.find(u => u.id === study.userId) : null;
        const feedbacks = (this.data.summaryFeedbacks || []).filter(f => f.studyReviewGrantId === grant.id);
        return {
            ...grant,
            study: study || null,
            article: article || null,
            supervisorName: supervisor ? supervisor.displayName : '(نامشخص)',
            studentName: student ? student.displayName : '(نامشخص)',
            studentId: student ? student.id : null,
            feedbackCount: feedbacks.length,
            feedbacks: feedbacks
        };
    }

    createReviewGrant(userStudyId, supervisorUserId, canViewSummary, canViewStatus) {
        const study = this.data.userStudies.find(s => s.id === parseInt(userStudyId));
        if (!study || this._editableStudy(userStudyId).error || supervisorUserId === this.getCurrentUserId()) return null;
        const supervisor = this.data.users.find(u =>
            u.id === supervisorUserId && u.isActive && u.roles.indexOf('Supervisor') >= 0
        );
        if (!supervisor) return null;
        if (!canViewSummary && !canViewStatus) return null;

        // FR-28 / BR-32: update the active grant in place; preserve feedback linkage.
        const existing = (this.data.studyReviewGrants || []).find(g =>
            g.userStudyId === parseInt(userStudyId) &&
            g.supervisorUserId === supervisorUserId &&
            !g.revokedAt
        );
        if (existing) {
            if (existing.canViewSummary === !!canViewSummary && existing.canViewStatus === !!canViewStatus) return existing;
            existing.canViewSummary = !!canViewSummary;
            existing.canViewStatus = !!canViewStatus;
            existing.updatedAt = new Date().toISOString();
            this.logAction('ReviewGrantUpdated', String(existing.id), 'StudyReviewGrant');
            this.save();
            return existing;
        }

        const newId = (this.data.studyReviewGrants.reduce((m, g) => Math.max(m, parseInt(g.id) || 0), 700)) + 1;
        const grant = {
            id: newId,
            userStudyId: parseInt(userStudyId),
            supervisorUserId: supervisorUserId,
            canViewSummary: !!canViewSummary,
            canViewStatus: !!canViewStatus,
            revokedAt: null,
            createdAt: new Date().toISOString(),
            updatedAt: null
        };
        this.data.studyReviewGrants.push(grant);
        this.logAction('ReviewGrantCreated', String(newId), 'StudyReviewGrant');
        this.save();
        return grant;
    }

    revokeReviewGrant(grantId) {
        const grant = (this.data.studyReviewGrants || []).find(g => g.id === parseInt(grantId));
        if (!grant || grant.revokedAt) return false;
        const study = this.data.userStudies.find(s => s.id === grant.userStudyId);
        if (!study || study.userId !== this.getCurrentUserId() || !this._me()?.roles.includes("Student")) return false;
        grant.revokedAt = new Date().toISOString();
        this.logAction('ReviewGrantRevoked', String(grant.id), 'StudyReviewGrant');
        this.save();
        return true;
    }

    // --- Supervisor feedback (FR-29..FR-32, BR-34, BR-35) ---
    submitFeedback(grantId, summaryRevisionId, text, score) {
        const grant = (this.data.studyReviewGrants || []).find(g => g.id === parseInt(grantId));
        if (!grant || grant.revokedAt || !this._me()?.roles.includes("Supervisor") || !summaryRevisionId) return null;
        if (grant.supervisorUserId !== this.getCurrentUserId()) return null;
        if (!grant.canViewSummary) return null;
        // BUG-20: the revision must REALLY belong to the granted study's
        // summary — a supervisor must never attach feedback to an unrelated
        // revision id (even inside another study they hold a grant for).
        const summary = this.data.summaries.find(s => s.userStudyId === grant.userStudyId);
        if (!summary) return null;
        if (summaryRevisionId !== null && summaryRevisionId !== undefined && summaryRevisionId !== '') {
            const rev = this.data.summaryRevisions.find(r => r.id === parseInt(summaryRevisionId));
            if (!rev || rev.summaryId !== summary.id) return null;
        }
        // BR-37 (BUG-18 follow-up): no NEW feedback on a deleted article
        const study = this.data.userStudies.find(s => s.id === grant.userStudyId);
        const article = study ? this.data.articles.find(a => a.id === study.articleId) : null;
        if (!article || article.isDeleted) return null;
        // BR-34: at most ONE active feedback per supervisor + grant + revision
        const dup = (this.data.summaryFeedbacks || []).find(f =>
            f.studyReviewGrantId === grant.id &&
            f.summaryRevisionId === parseInt(summaryRevisionId) &&
            !f.isRetracted
        );
        if (dup) return null;
        if (!text || !String(text).trim()) return null; // BR-34: non-empty text
        if (score !== null && score !== undefined && score !== '') {
            // strict integer check — "4.7" or "abc" is REJECTED (no silent
            // truncation by parseInt, the old bug)
            const n = Number(score);
            if (!Number.isInteger(n) || n < 1 || n > 5) return null; // BR-35: 1..5
        }

        const newId = (this.data.summaryFeedbacks.reduce((m, f) => Math.max(m, parseInt(f.id) || 0), 800)) + 1;
        const feedback = {
            id: newId,
            studyReviewGrantId: grant.id,
            summaryRevisionId: summaryRevisionId ? parseInt(summaryRevisionId) : null,
            text: text || '',
            score: (score === '' || score === null || score === undefined) ? null : Number(score),
            isRetracted: false,
            createdAt: new Date().toISOString(),
            updatedAt: null,
            retractedAt: null
        };
        this.data.summaryFeedbacks.push(feedback);
        this.logAction('FeedbackSubmitted', String(newId), 'SummaryFeedback');
        this.save();
        return feedback;
    }

    // BR-35: historical feedback is immutable when the summary version or permission changes.
    _canModifyFeedback(feedback) {
        if (!feedback || feedback.isRetracted || !this._me()?.roles.includes('Supervisor')) return false;
        const grant = this.data.studyReviewGrants.find(g=>g.id===feedback.studyReviewGrantId);
        if (!grant || grant.revokedAt || !grant.canViewSummary || grant.supervisorUserId!==this.getCurrentUserId()) return false;
        const summary=this.data.summaries.find(x=>x.userStudyId===grant.userStudyId);
        const revision=this.data.summaryRevisions.find(x=>x.id===feedback.summaryRevisionId);
        const study=this.data.userStudies.find(x=>x.id===grant.userStudyId);
        const article=this.data.articles.find(x=>x.id===study?.articleId);
        return !!(summary && revision && revision.summaryId===summary.id && revision.versionNo===summary.currentVersion && article && !article.isDeleted);
    }

    retractFeedback(feedbackId) {
        const feedback = (this.data.summaryFeedbacks || []).find(f => f.id === parseInt(feedbackId));
        if (!this._canModifyFeedback(feedback)) return false;
        feedback.isRetracted = true;
        feedback.retractedAt = new Date().toISOString();
        feedback.updatedAt = new Date().toISOString();
        this.logAction('FeedbackRetracted', String(feedback.id), 'SummaryFeedback');
        this.save();
        return true;
    }

    // --- Study history (FR-19) ---
    getStudyHistory(userId) {
        if(userId!==this.getCurrentUserId()||!this._me()?.roles.includes('Student'))return [];
        const studies = this.data.userStudies.filter(s => s.userId === userId);
        const out = [];
        studies.forEach(study => {
            const article = this.data.articles.find(a => a.id === study.articleId);
            const reasons = [];
            if (article && article.isDeleted) reasons.push('article_deleted');
            const revokedShare = (this.data.articleShares || []).find(s =>
                s.articleId === study.articleId &&
                s.recipientUserId === userId &&
                s.revokedAt
            );
            if (revokedShare && !this.data.articleShares.some(s=>s.articleId===study.articleId && s.recipientUserId===userId && !s.revokedAt)) reasons.push('share_revoked');
            if (article && !this.data.users.some(u=>u.id===article.ownerUserId && u.isActive)) reasons.push('owner_inactive');
            if (reasons.length > 0) {
                out.push({
                    study: study,
                    article: article,
                    reasons: reasons,
                    revokedShare: revokedShare || null
                });
            }
        });
        return out;
    }

    // --- Article archive (FR-15) ---
    archiveArticle(articleId) {
        const article = this.data.articles.find(a => a.id === parseInt(articleId));
        if (!article || article.isDeleted) return false;
        if (article.ownerUserId !== this.getCurrentUserId()) return false;
        article.isArchived = true;
        article.archivedAt = new Date().toISOString();
        article.updatedAt = new Date().toISOString();
        this.logAction('ArticleArchived', String(article.id), 'Article');
        this.save();
        return true;
    }

    unarchiveArticle(articleId) {
        const article = this.data.articles.find(a => a.id === parseInt(articleId));
        if (!article || article.isDeleted) return false;
        if (article.ownerUserId !== this.getCurrentUserId()) return false;
        article.isArchived = false;
        article.archivedAt = null;
        article.updatedAt = new Date().toISOString();
        this.logAction('ArticleUnarchived', String(article.id), 'Article');
        this.save();
        return true;
    }

    // --- Profile editing (FR-03) ---
    updateProfile(userId, displayName, currentPassword, newPassword) {
        const user = this.data.users.find(u => u.id === userId);
        if (!user) return { success: false, error: 'user_not_found' };
        if (userId !== this.getCurrentUserId()) {
            return { success: false, error: 'forbidden' };
        }
        // Credential updates belong to the demo identity adapter, not scientific JSON.
        if (newPassword) return { success: false, error: 'use_account_handler' };
        if (displayName && displayName.trim()) user.displayName = displayName.trim();
        user.updatedAt = new Date().toISOString();
        this.logAction('ProfileUpdated', String(user.id), 'ApplicationUser');
        this.save();
        return { success: true, user: user };
    }

    // --- User pickers for grant/share dropdowns ---
    getSupervisors() {
        return this.data.users.filter(u =>
            u.isActive && u.roles.indexOf('Supervisor') >= 0 && u.id !== this.getCurrentUserId()
        );
    }

    getActiveStudents() {
        return this.data.users.filter(u =>
            u.isActive && u.roles.indexOf('Student') >= 0 && u.id !== this.getCurrentUserId()
        );
    }

    // ====================================================================
    // Phase 2 additions — P-18 archive, P-24 discussion, P-27 review detail
    // (same 16-collection contract; read/write helpers only)
    // ====================================================================

    // --- Archived articles (FR-15, P-18): owner's archived, non-deleted ---
    getArchivedArticles(userId) {
        return this.data.articles.filter(a =>
            a.ownerUserId === userId && a.isArchived && !a.isDeleted
        ).map(a => {
            const catIds = this.data.articleCategories
                .filter(ac => ac.articleId === a.id)
                .map(ac => ac.categoryId);
            return {
                ...a,
                categories: this.data.categories.filter(c => catIds.indexOf(c.id) >= 0)
            };
        });
    }

    // --- Edit own comment (FR-27): author-only, logical edit with timestamp ---
    editComment(commentId, content) {
        const trimmed = (content || '').trim();
        if (!trimmed) return false;
        const comment = (this.data.articleComments || []).find(c => c.id === parseInt(commentId));
        if (!comment || comment.isDeleted) return false;
        if (comment.authorId !== this.getCurrentUserId() || !this._canWriteCommentScope(comment.articleId,comment.articleShareId)) return false;
        if (trimmed.length > 5000) return false; // spec §14.5: 5000-char cap
        comment.content = trimmed;
        comment.updatedAt = new Date().toISOString();
        this.logAction('CommentEdited', String(comment.id), 'ArticleComment');
        this.save();
        return true;
    }

    // --- Single enriched review grant (P-27), supervisor-gated ---
    getGrantById(grantId) {
        const grant = (this.data.studyReviewGrants || []).find(g => g.id === parseInt(grantId));
        if (!grant || grant.revokedAt) return null;
        // Only the supervisor holding this grant may open P-27 (FR-29)
        if (grant.supervisorUserId !== this.getCurrentUserId() || !this._me()?.roles.includes("Supervisor")) return null;
        const enriched = this._enrichGrant(grant);
        const summary = grant.canViewSummary ? (this.data.summaries.find(s => s.userStudyId === grant.userStudyId) || null) : null;
        const revisions = summary
            ? this.data.summaryRevisions
                .filter(r => r.summaryId === summary.id)
                .sort((a, b) => b.versionNo - a.versionNo)
            : [];
        const study = this.data.userStudies.find(s => s.id === grant.userStudyId) || null;
        const article = study ? this.data.articles.find(a => a.id === study.articleId) || null : null;
        const articleDeleted = article ? !!article.isDeleted : false;
        // Attachments of the summary (FR-21 data, read-only listing here)
        const attachments = summary
            ? (this.data.summaryAttachments || [])
                .filter(at => at.summaryId === summary.id && at.isActive)
                .map(at => {
                    const file = this.data.storedFiles.find(f => f.id === at.storedFileId);
                    return { ...at, fileName: file ? file.originalName : '(نامشخص)', fileType: file ? file.contentType : null };
                })
            : [];
        return {
            ...enriched,
            study: grant.canViewStatus && study ? {id:study.id, status:study.status, startedAt:study.startedAt, completedAt:study.completedAt} : null,
            article: article ? {id:article.id,title:article.title,isDeleted:article.isDeleted} : null,
            feedbacks: grant.canViewSummary ? enriched.feedbacks : [],
            feedbackCount: grant.canViewSummary ? enriched.feedbackCount : 0,
            summary: summary,
            revisions: revisions,
            attachments: attachments,
            articleDeleted: articleDeleted
        };
    }

    // --- Edit own feedback (BR-35 اصلاح بازخورد): author supervisor,
    //     grant still active, revision unchanged, score 1..5 or empty ---
    updateFeedback(feedbackId, text, score) {
        const feedback = (this.data.summaryFeedbacks || []).find(f => f.id === parseInt(feedbackId));
        if (!this._canModifyFeedback(feedback)) return false;
        const trimmed = (text || '').trim();
        if (!trimmed) return false; // BR-34: non-empty text
        if (score !== null && score !== undefined && score !== '') {
            const n = Number(score);
            if (!Number.isInteger(n) || n < 1 || n > 5) return false; // BR-35: 1..5
        }
        feedback.text = trimmed;
        feedback.score = (score === '' || score === null || score === undefined) ? null : Number(score);
        feedback.updatedAt = new Date().toISOString();
        this.logAction('FeedbackUpdated', String(feedback.id), 'SummaryFeedback');
        this.save();
        return true;
    }

    // --- Audit log (BR-45) ---
    logAction(action, targetId, targetType) {
        if (!this.data.auditLogs) this.data.auditLogs = [];
        const newId = (this.data.auditLogs.reduce((m, l) => Math.max(m, parseInt(l.id) || 0), 1100)) + 1;
        this.data.auditLogs.push({
            id: newId,
            actorUserId: this.getCurrentUserId(),
            action: action,
            targetId: String(targetId),
            targetType: targetType,
            timestamp: new Date().toISOString()
        });
        // Note: caller is responsible for save() if needed for batching
        return newId;
    }

    // --- Helpers for detail page ---
    getArticleWithCategories(articleId) {
        const article = this.data.articles.find(a => a.id === parseInt(articleId));
        if (!this._canViewArticle(article)) return null;
        const catIds = this.data.articleCategories
            .filter(ac => ac.articleId === article.id)
            .map(ac => ac.categoryId);
        const categories = this.data.categories.filter(c => catIds.indexOf(c.id) >= 0);
        const owner = this.data.users.find(u => u.id === article.ownerUserId);
        return {
            ...article,
            categories: categories,
            ownerName: owner ? owner.displayName : '(نامشخص)',
            isOwner: article.ownerUserId === this.getCurrentUserId()
        };
    }

    getStudiesForArticle(articleId) {
        if(!this._me()?.roles.includes('Student'))return [];
        return this.data.userStudies.filter(s => s.articleId === parseInt(articleId)&&s.userId===this.getCurrentUserId());
    }

    getSharesForArticle(articleId) {
        const article=this.data.articles.find(a=>a.id===Number(articleId));if(!this._canViewArticle(article))return [];
        const uid=this.getCurrentUserId();
        return (this.data.articleShares || [])
            .filter(s => s.articleId === Number(articleId)&&(article.ownerUserId===uid||(s.recipientUserId===uid&&!s.revokedAt)))
            .map(s => this._enrichShare(s));
    }
}

window.db = new MockDataService();
