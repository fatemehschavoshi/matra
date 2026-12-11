/**
 * file-provider.js — IndexedDB Blob storage (BUG-07/08/13/15 fix).
 *
 * Phase-2 mock: uploaded files (article PDFs + summary attachments) are
 * stored ONLY as metadata in the 16-collection dataset contract — the raw
 * bytes never survived a refresh. This provider persists the actual Blob in
 * IndexedDB (store "files", key = storedFileId), so:
 *   - FR-10: a newly uploaded article PDF still opens after refresh (BUG-07/08)
 *   - FR-14: text is extracted at upload time and cached on the record
 *     (extractedText, BUG-13) making new PDFs searchable in the library
 *   - FR-21: summary attachments download with their real content (BUG-15)
 *
 * The JSON contract shape is unchanged — only StoredFile.extractedText and
 * client-side records gain honest, spec-compliant data.
 */
(function () {
    'use strict';

    var DB_NAME = 'matra-files-v5';
    var DB_VERSION = 1;
    var STORE = 'files';
    var dbPromise = null;

    function open() {
        if (dbPromise) return dbPromise;
        dbPromise = new Promise(function (resolve, reject) {
            if (!('indexedDB' in window)) { reject(new Error('IndexedDB unavailable')); return; }
            var req = indexedDB.open(DB_NAME, DB_VERSION);
            req.onupgradeneeded = function () {
                var db = req.result;
                if (!db.objectStoreNames.contains(STORE)) {
                    db.createObjectStore(STORE, { keyPath: 'id' });
                }
            };
            req.onsuccess = function () { resolve(req.result); };
            req.onerror = function () { reject(req.error); };
            req.onblocked = function () { reject(new Error("IndexedDB blocked by another tab")); };
        });
        dbPromise=dbPromise.catch(e=>{dbPromise=null;throw e;});
        return dbPromise;
    }

    function tx(mode) {
        return open().then(function (db) {
            return db.transaction(STORE, mode).objectStore(STORE);
        });
    }

    /** Store a Blob for a storedFileId. Resolves when persisted. */
    function putFile(fileId, blob) {
        return open().then(function(db) {
            return new Promise(function(resolve, reject) {
                var transaction = db.transaction(STORE, 'readwrite');
                transaction.oncomplete = function(){ resolve(true); };
                transaction.onerror = transaction.onabort = function(){ reject(transaction.error || new Error('Storage write failed')); };
                transaction.objectStore(STORE).put({id:String(fileId), blob:blob, savedAt:new Date().toISOString()});
            });
        }).catch(function(e){ console.error('File storage failed',e); return false; });
    }

    /** Get the stored Blob (or null if never persisted / cleaned browser). */
    function getFile(fileId) {
        return tx('readonly').then(function (store) {
            return new Promise(function (resolve, reject) {
                var r = store.get(String(fileId));
                r.onsuccess = function () { resolve(r.result ? r.result.blob : null); };
                r.onerror = function () { reject(r.error); };
            });
        }).catch(function () { return null; });
    }

    function deleteFile(fileId) {
        return tx('readwrite').then(function (store) {
            return new Promise(function (resolve, reject) {
                var r = store.delete(String(fileId));
                r.onsuccess = function () { resolve(true); };
                r.onerror = function () { reject(r.error); };
            });
        }).catch(function () { return false; });
    }

    /**
     * FR-14 (BUG-13): extract the text of a PDF Blob with the already-loaded
     * pdf.js (window.pdfjsLib is exposed by the shared shim) and return a
     * single normalized string. Scanned PDFs resolve to null — the library
     * then reports them as "not searchable" instead of pretending.
     */
    async function inspectPdf(blob) {
        if (!blob || !blob.size || blob.size > 25 * 1024 * 1024) throw new Error('size');
        var signature = new TextDecoder().decode(await blob.slice(0,1024).arrayBuffer());
        if (signature.indexOf('%PDF-') < 0) throw new Error('type');
        var lib = window.pdfjsLib || await (window.matraPdfModule || import('/lib/pdfjs/reader.mjs?v=6.5.438-f11'));
        var task = await lib.openMatraPdf(await blob.arrayBuffer());
        try {
            var doc = task.doc, pages=[];
            for(var i=1;i<=doc.numPages;i++) {
                var page = await doc.getPage(i), content = await page.getTextContent();
                pages.push(content.items.map(function(it){return it.str || '';}).join(' '));
                page.cleanup();
            }
            var text=pages.join('\n').replace(/\s+/g,' ').trim();
            return {text:text || null,pages:doc.numPages};
        } finally { await task.destroy(); }
    }
    function extractPdfText(blob) { return inspectPdf(blob).then(function(x){return x.text;}).catch(function(){return null;}); }
    async function validateAttachment(blob) {
        if (!blob || !blob.size || blob.size > 10 * 1024 * 1024) return false;
        var ext=(blob.name || '').split('.').pop().toLowerCase();
        var b=new Uint8Array(await blob.slice(0,8).arrayBuffer());
        if(ext==='pdf') { try { await inspectPdf(blob); return true; } catch(e){return false;} }
        if(ext==='png') {
            if(![137,80,78,71,13,10,26,10].every((n,i)=>b[i]===n)) return false;
            try { const bitmap=await createImageBitmap(blob);const ok=bitmap.width>0&&bitmap.height>0;bitmap.close();return ok; } catch(e){return false;}
        }
        if(ext==='docx') {
            if (!(b[0]===80 && b[1]===75 && b[2]===3 && b[3]===4)) return false;
            // DOCX is ZIP/OpenXML; central directory names are uncompressed.
            var zip = new TextDecoder().decode(await blob.arrayBuffer());
            return zip.includes('[Content_Types].xml') && zip.includes('word/document.xml');
        }
        return false;
    }

    /**
     * Resolve an object URL for the article's PDF:
     * 1. IndexedDB blob (new uploads) 2. /samples/{originalName} for seeded
     * demo files. NEVER a generic fallback sample (BUG-08) — resolves null
     * when the real file is gone, so the reader shows an honest error.
     */
    function isSeedFile(id){ const seeds=window.db && window.db.seedFileIds; return seeds ? seeds.has(Number(id)) : [901, 902, 903, 904, 3001, 3002, 3003, 3004, 3005, 3006, 3007, 3008, 3009, 3010, 3011, 3012].includes(Number(id)); }
    async function resolvePdfUrl(article, storedFile) {
        if(!storedFile || !article || article.pdfFileId!==storedFile.id || !window.db?.canReadFile(storedFile.id))return null;
        if(isSeedFile(storedFile.id))return {url:'/samples/'+encodeURIComponent(storedFile.originalName),source:'samples'};
        const blob=await getFile(storedFile.id);
        return blob&&blob.size===storedFile.size&&window.db.canReadFile(storedFile.id)?{url:URL.createObjectURL(blob),source:'idb'}:null;
    }
    // FR-33 / BR-43 / BR-44: recheck the current snapshot, even during async I/O.
    function canReadArticlePdf(article, file) {
        const db=window.db;
        if(!db || !article || !file || article.pdfFileId!==file.id) return false;
        let d=db.data;
        try {
            if(db._lastStored!==undefined) {
                const raw=localStorage.getItem(db.storageKey);
                if(raw!==db._lastStored) { if(!raw) return false; d=JSON.parse(raw); }
            }
            const uid=db.getCurrentUserId(), a=d.articles.find(x=>x.id===article.id);
            const user=d.users.find(x=>x.id===uid),owner=d.users.find(x=>x.id===a?.ownerUserId);
            return !!(a&&!a.isDeleted&&a.pdfFileId===file.id&&user?.isActive&&user.roles.includes('Student')&&owner?.isActive&&d.storedFiles.some(x=>x.id===file.id)&&(a.ownerUserId===uid||d.articleShares.some(x=>x.articleId===a.id&&x.recipientUserId===uid&&!x.revokedAt)));
        } catch(e) { console.error('[MATRA PDF] Access snapshot',e); return false; }
    }
    async function readPdfBytes(article, file, signal) {
        const allowed=()=>canReadArticlePdf(article,file);
        if(!allowed()) throw Object.assign(new Error('PDF access denied'),{code:'forbidden'});
        let bytes;
        if(isSeedFile(file.id)) {
            const response=await fetch('/samples/'+encodeURIComponent(file.originalName),{signal,cache:'no-store'});
            if(!response.ok) throw new Error('PDF HTTP '+response.status);
            bytes=await response.arrayBuffer();
        } else {
            const blob=await getFile(file.id);
            if(!blob || blob.size!==file.size) throw Object.assign(new Error('PDF bytes missing or size mismatch'),{code:'missing'});
            bytes=await blob.arrayBuffer();
        }
        if(!allowed()) throw Object.assign(new Error('PDF access revoked'),{code:'forbidden'});
        if(!new TextDecoder().decode(bytes.slice(0,1024)).includes('%PDF-')) throw new Error('Invalid PDF signature');
        return bytes;
    }
    async function resolveFileBlob(file) {
        if(!file || !window.db?.canReadFile(file.id))return null;
        let blob=null;
        if(isSeedFile(file.id)){try{const res=await fetch('/samples/'+encodeURIComponent(file.originalName));blob=res.ok?await res.blob():null;}catch(e){return null;}}
        else blob=await getFile(file.id);
        return blob&&blob.size===file.size&&window.db.canReadFile(file.id)?blob:null;
    }
    async function clearFiles() {
        const db=await open();
        await new Promise((resolve,reject)=>{const t=db.transaction(STORE,'readwrite');t.oncomplete=resolve;t.onerror=t.onabort=()=>reject(t.error||new Error('File reset failed'));t.objectStore(STORE).clear();});
    }
    window.sasFiles = {
        clearFiles,
        resolveFileBlob: resolveFileBlob,
        readPdfBytes: readPdfBytes,
        canReadArticlePdf: canReadArticlePdf,
        putFile: putFile,
        getFile: getFile,
        deleteFile: deleteFile,
        extractPdfText: extractPdfText,
        inspectPdf: inspectPdf,
        validateAttachment: validateAttachment,
        resolvePdfUrl: resolvePdfUrl
    };
})();
