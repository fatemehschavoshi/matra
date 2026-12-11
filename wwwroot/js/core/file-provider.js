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
    function putFile(fileId, blob, exclusive = false) {
        return open().then(function(db) {
            return new Promise(function(resolve, reject) {
                var transaction = db.transaction(STORE, 'readwrite');
                transaction.oncomplete = function(){ resolve(true); };
                transaction.onerror = transaction.onabort = function(){ reject(transaction.error || new Error('Storage write failed')); };
                transaction.objectStore(STORE)[exclusive ? 'add' : 'put']({id:String(fileId), blob:blob, savedAt:new Date().toISOString()});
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
        }).catch(function (e) { throw Object.assign(new Error("IndexedDB read failed", {cause:e}), {code:"storage"}); });
    }

    function deleteFile(fileId) {
        return open().then(db=>new Promise((resolve,reject)=>{
            const t=db.transaction(STORE,'readwrite');t.oncomplete=()=>resolve(true);
            t.onerror=t.onabort=()=>reject(t.error||new Error('Storage delete failed'));
            t.objectStore(STORE).delete(String(fileId));
        })).catch(e=>{console.error('File deletion failed',e);return false;});
    }
    // One lock for article and attachment writes. IndexedDB add is a second
    // guard against overwriting another tab's Blob even without Web Locks.
    let writeQueue=Promise.resolve();
    function withWriteLock(fn){
        if(typeof navigator!=='undefined'&&navigator.locks?.request)return navigator.locks.request('matra-file-write',fn);
        const next=writeQueue.then(fn,fn);writeQueue=next.catch(()=>{});return next;
    }
    async function reserveFile(start,blob){
        const db=await open();return new Promise((resolve,reject)=>{const t=db.transaction(STORE,'readwrite'),store=t.objectStore(STORE);let id=start;
            t.oncomplete=()=>resolve(id);t.onerror=t.onabort=()=>reject(t.error||new Error('File reservation failed'));
            const attempt=()=>{const check=store.get(String(id));check.onsuccess=()=>{if(check.result){id++;if(!Number.isSafeInteger(id)){t.abort();return;}attempt();}else store.add({id:String(id),blob,savedAt:new Date().toISOString()});};};attempt();
        });
    }
    function fileError(code,message){return Object.assign(new Error(message||code),{code});}
    async function readSeedBytes(file,signal){
        const id=Number(file.id);
        if(!Number.isSafeInteger(id)||id<=0)throw fileError('sample_id');
        const r=await fetch('/data/sample-files/'+id+'.json',{signal,cache:'no-store'});
        if(r.status!==200)throw fileError('sample_http','Sample transport HTTP '+r.status);
        let payload;try{payload=await r.json();}catch(e){throw fileError('sample_json','Invalid sample transport JSON');}
        if(payload.id!==id||payload.originalName!==file.originalName||payload.size!==file.size||payload.contentType!==file.contentType||typeof payload.base64!=='string')throw fileError('sample_metadata','Sample metadata mismatch');
        let decoded;try{decoded=atob(payload.base64);}catch(e){throw fileError('sample_encoding','Invalid sample encoding');}
        if(!decoded.length||decoded.length!==file.size)throw fileError('sample_size','Sample content size mismatch');
        const bytes=Uint8Array.from(decoded,c=>c.charCodeAt(0));
        if(typeof crypto!=='undefined'&&crypto.subtle){const digest=await crypto.subtle.digest('SHA-256',bytes);const hex=Array.from(new Uint8Array(digest),x=>x.toString(16).padStart(2,'0')).join('');if(hex!==payload.sha256)throw fileError('sample_integrity','Sample checksum mismatch');}
        return bytes.buffer;
    }
    function checkPdf(bytes,file){
        if(!bytes.byteLength)throw fileError('empty','Empty PDF response');
        if(bytes.byteLength!==file.size)throw fileError('size_mismatch','PDF size mismatch');
        if(!new TextDecoder().decode(bytes.slice(0,1024)).includes('%PDF-'))throw fileError('signature','Invalid PDF signature');
        return bytes;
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
    // BR-16: verify a real ZIP central directory and the actual required
    // OpenXML entries; a string containing two filenames is not a DOCX.
    async function validateDocx(blob){
        try{
            const bytes=new Uint8Array(await blob.arrayBuffer()),v=new DataView(bytes.buffer),u16=i=>v.getUint16(i,true),u32=i=>v.getUint32(i,true);
            let end=-1;for(let i=bytes.length-22;i>=Math.max(0,bytes.length-65557);i--){if(u32(i)===0x06054b50&&i+22+u16(i+20)===bytes.length){end=i;break;}}
            if(end<0||u16(end+4)||u16(end+6)||u16(end+8)!==u16(end+10))return false;
            const count=u16(end+10),size=u32(end+12),start=u32(end+16);if(!count||count>10000||start+size!==end)return false;
            const names=new Map();let i=start;
            for(let n=0;n<count;n++){
                if(i+46>end||u32(i)!==0x02014b50)return false;
                const length=u16(i+28),extra=u16(i+30),comment=u16(i+32),offset=u32(i+42),packed=u32(i+20),raw=u32(i+24),method=u16(i+10),flags=u16(i+8);
                if(i+46+length+extra+comment>end||offset+30>start||u32(offset)!==0x04034b50||flags&1)return false;
                const name=new TextDecoder().decode(bytes.slice(i+46,i+46+length));const dataOffset=offset+30+u16(offset+26)+u16(offset+28);
                if(new TextDecoder().decode(bytes.slice(offset+30,offset+30+u16(offset+26)))!==name||u16(offset+8)!==method||dataOffset+packed>start||names.has(name))return false;
                names.set(name,{dataOffset,packed,raw,method});i+=46+length+extra+comment;
            }
            if(i!==end)return false;
            const required=[['[Content_Types].xml','Types'],['_rels/.rels','Relationships'],['word/document.xml','document']];
            for(const [name,root] of required){const e=names.get(name);if(!e||!e.raw||e.raw>16*1024*1024)return false;let content=bytes.slice(e.dataOffset,e.dataOffset+e.packed);
                if(e.method===8){if(typeof DecompressionStream!=='function')return false;const reader=new Blob([content]).stream().pipeThrough(new DecompressionStream('deflate-raw')).getReader(),chunks=[];let total=0;try{while(true){const r=await reader.read();if(r.done)break;total+=r.value.length;if(total>e.raw||total>16*1024*1024){await reader.cancel();return false;}chunks.push(r.value);}}finally{reader.releaseLock();}content=new Uint8Array(total);let pos=0;for(const chunk of chunks){content.set(chunk,pos);pos+=chunk.length;}}
                else if(e.method!==0)return false;
                if(content.length!==e.raw)return false;
                const xml=new DOMParser().parseFromString(new TextDecoder().decode(content),'application/xml');if(xml.querySelector('parsererror')||xml.documentElement.localName!==root)return false;
            }
            return true;
        }catch(e){return false;}
    }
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
            return validateDocx(blob);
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
        const blob=await resolveFileBlob(storedFile);
        return blob&&canReadArticlePdf(article,storedFile)?{url:URL.createObjectURL(blob),source:isSeedFile(storedFile.id)?'sample-json':'idb'}:null;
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
        if(isSeedFile(file.id)) bytes=await readSeedBytes(file,signal);
        else {
            const blob=await getFile(file.id);
            if(!blob)throw fileError('missing','PDF bytes missing');
            bytes=await blob.arrayBuffer();
        }
        if(!allowed())throw fileError('forbidden','PDF access revoked');
        return checkPdf(bytes,file);
    }
    function canReadFileNow(id){
        const db=window.db;if(!db)return false;
        if(db._lastStored===undefined||db._batching)return db.canReadFile(id);
        const original=db.data;
        try{const raw=localStorage.getItem(db.storageKey);if(!raw)return false;if(raw!==db._lastStored)db.data=JSON.parse(raw);return db.canReadFile(id);}
        catch(e){return false;}finally{db.data=original;}
    }
    async function resolveFileBlob(file) {
        if(!file||!canReadFileNow(file.id))return null;
        const blob=isSeedFile(file.id)?new Blob([await readSeedBytes(file)],{type:file.contentType}):await getFile(file.id);
        if(!blob)return null;
        if(blob.size!==file.size)throw fileError('size_mismatch','Attachment size mismatch');
        return canReadFileNow(file.id)?blob:null;
    }
    // BR-17/33: check the particular attachment, not merely another link to the same blob.
    async function resolveAttachmentBlob(attachmentId,grantId=null){
        const db=window.db;
        function lookup(){const old=db.data;try{if(db._lastStored!==undefined){const raw=localStorage.getItem(db.storageKey);if(!raw)return null;if(raw!==db._lastStored)db.data=JSON.parse(raw);}const d=db.data,at=d.summaryAttachments.find(x=>x.id===Number(attachmentId)&&x.isActive);if(!at)return null;const summary=d.summaries.find(x=>x.id===at.summaryId),study=d.userStudies.find(x=>x.id===summary?.userStudyId);if(!study||!db._me()?.roles.includes('Student'))return null;
            if(grantId!==null){const g=db.getGrantById(grantId);if(!g?.canViewSummary||!g.attachments.some(x=>x.id===at.id))return null;}else if(study.userId!==db.getCurrentUserId())return null;
            return d.storedFiles.find(f=>f.id===at.storedFileId)||null;}catch(e){return null;}finally{db.data=old;}}
        const record=lookup();if(!record)return null;const blob=await resolveFileBlob(record);return blob&&lookup()?.id===record.id?blob:null;
    }
    async function clearFiles() {
        const db=await open();
        await new Promise((resolve,reject)=>{const t=db.transaction(STORE,'readwrite');t.oncomplete=resolve;t.onerror=t.onabort=()=>reject(t.error||new Error('File reset failed'));t.objectStore(STORE).clear();});
    }
    window.sasFiles = {
        clearFiles, withWriteLock, reserveFile, readSeedBytes, checkPdf, canReadFileNow,
        resolveFileBlob: resolveFileBlob, resolveAttachmentBlob,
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
