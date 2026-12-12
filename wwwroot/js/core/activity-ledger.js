/** Optional Phase-2 analytics sidecar. Core FR/BR JSON contract is unchanged.
 * Final reading-ledger v1 contract; daily totals derive from the same session rows.
 * Other events are derived from the persisted domain records and audit log (BR-45).
 */
(function(global){
 'use strict';
 const key='matra_reading_daily_v1', sessionKey='matra_reading_sessions_v1', contractKey='matra_reading_ledger_v1';
 const day=d=>{const t=new Date(d);return [String(t.getFullYear()).padStart(4,'0'),String(t.getMonth()+1).padStart(2,'0'),String(t.getDate()).padStart(2,'0')].join('-');};
 const valid=r=>r&&typeof r.userId==='string'&&r.userId.length>0&&Number.isInteger(r.articleId)&&r.articleId>0&&/^\d{4}-\d{2}-\d{2}$/.test(r.day)&&Number.isFinite(r.seconds)&&r.seconds>=0;
 function read(k,fallback){const raw=localStorage.getItem(k);return raw===null?fallback:JSON.parse(raw);}
 function ledger(){
   const saved=read(contractKey,null);if(saved!==null){if(saved.schemaVersion!=='1.0.0'||!Array.isArray(saved.sessions)||!Array.isArray(saved.legacyDaily)||saved.sessions.some(r=>!valid(r)||typeof r.sessionId!=='string')||saved.legacyDaily.some(r=>!valid(r)))throw Error('Invalid reading ledger; original data preserved');return saved;}
   // RC2 migration: daily totals were duplicated by the session table. Keep only unmatched legacy seconds.
   const oldDaily=read(key,[]),oldSessions=read(sessionKey,[]);if(!Array.isArray(oldDaily)||!Array.isArray(oldSessions))throw Error('Invalid RC2 reading ledger');
   const sessions=oldSessions.filter(r=>valid(r)&&typeof r.sessionId==='string').map(r=>({sessionId:r.sessionId,userId:r.userId,articleId:r.articleId,day:r.day,seconds:r.seconds,recordedAt:r.recordedAt||r.updatedAt||r.day+'T00:00:00Z',updatedAt:r.updatedAt||r.recordedAt||r.day+'T00:00:00Z',startedAt:null,endedAt:null,pausedSeconds:0,lastPage:null}));
   const totals=new Map();const id=r=>JSON.stringify([r.userId,r.articleId,r.day]);for(const r of sessions)totals.set(id(r),(totals.get(id(r))||0)+r.seconds);
   const legacyDaily=oldDaily.filter(valid).map(r=>({userId:r.userId,articleId:r.articleId,day:r.day,seconds:Math.max(0,r.seconds-(totals.get(id(r))||0))})).filter(r=>r.seconds>0);
   return {schemaVersion:'1.0.0',sessions,legacyDaily};
 }
 function sessions(){try{return ledger().sessions;}catch(e){console.error(e);return [];}}
 function records(){try{const l=ledger(),m=new Map();for(const r of [...l.legacyDaily,...l.sessions]){const k=JSON.stringify([r.userId,r.articleId,r.day]),old=m.get(k);if(old)old.seconds+=r.seconds;else m.set(k,{userId:r.userId,articleId:r.articleId,day:r.day,seconds:r.seconds});}return [...m.values()];}catch(e){console.error(e);return [];}}
 function add(userId,articleId,seconds,when=new Date(),sessionId=null,meta={}){
   if(!userId||!Number.isInteger(articleId)||articleId<1||!Number.isFinite(seconds)||seconds<=0)return false;
   const d=day(when);if(!/^\d{4}-\d{2}-\d{2}$/.test(d))return false;
   try{const l=ledger(),stamp=new Date().toISOString();const rows=sessionId?l.sessions:l.legacyDaily;let entry=rows.find(r=>r.userId===userId&&r.articleId===articleId&&r.day===d&&(!sessionId||r.sessionId===sessionId));if(!entry){entry={userId,articleId,day:d,seconds:0};if(sessionId)Object.assign(entry,{sessionId,recordedAt:stamp,updatedAt:stamp,startedAt:meta.startedAt||stamp,endedAt:null,pausedSeconds:0,lastPage:null});rows.push(entry);}entry.seconds+=seconds;if(sessionId){entry.updatedAt=stamp;entry.endedAt=meta.endedAt||null;entry.pausedSeconds+=Math.max(0,Number(meta.pausedSeconds)||0);if(Number.isInteger(meta.lastPage)&&meta.lastPage>0)entry.lastPage=meta.lastPage;}
     localStorage.setItem(contractKey,JSON.stringify(l));return true;
   }catch(e){console.error('Reading activity not saved',e);return false;}
 }
 function finish(userId,articleId,sessionId,meta={}){try{const l=ledger();const matches=l.sessions.filter(r=>r.userId===userId&&r.articleId===articleId&&r.sessionId===sessionId).sort((a,b)=>b.day.localeCompare(a.day));if(!matches.length)return true;const r=matches[0];r.endedAt=meta.endedAt||new Date().toISOString();r.updatedAt=r.endedAt;r.pausedSeconds+=Math.max(0,Number(meta.pausedSeconds)||0);if(Number.isInteger(meta.lastPage)&&meta.lastPage>0)r.lastPage=meta.lastPage;localStorage.setItem(contractKey,JSON.stringify(l));return true;}catch(e){console.error(e);return false;}}
 // Remove only the selected session across midnight; never touch legacy or other sessions.
 function discardSession(userId,articleId,sessionId){if(typeof userId!=='string'||!userId||!Number.isInteger(articleId)||!sessionId||typeof sessionId!=='string')return false;try{const l=ledger();l.sessions=l.sessions.filter(r=>!(r.userId===userId&&r.articleId===articleId&&r.sessionId===sessionId));localStorage.setItem(contractKey,JSON.stringify(l));return true;}catch(e){console.error('Discard failed',e);return false;}}
 function exportUser(userId){const l=ledger();return {schemaVersion:'1.0.0',sessions:l.sessions.filter(r=>r.userId===userId),legacyDaily:l.legacyDaily.filter(r=>r.userId===userId)};}
 // Backup restore is idempotent, scoped to the signed-in user, and never overwrites a newer session.
 function restoreUser(userId,payload,allowedArticles){
   if(typeof userId!=='string'||!payload||payload.schemaVersion!=='1.0.0'||!Array.isArray(payload.sessions)||!Array.isArray(payload.legacyDaily)||Object.keys(payload).some(k=>!['schemaVersion','sessions','legacyDaily'].includes(k)))return false;
   const utc=v=>typeof v==='string'&&/Z$/.test(v)&&Number.isFinite(Date.parse(v));const nullableUtc=v=>v===null||utc(v);const dayValid=v=>{if(!/^\d{4}-\d{2}-\d{2}$/.test(v))return false;const d=new Date(v+'T12:00:00');return day(d)===v&&v<=day(new Date());};const basic=r=>valid(r)&&r.userId===userId&&dayValid(r.day)&&r.seconds<=86400&&(!allowedArticles||allowedArticles.includes(r.articleId));
   const sk=['sessionId','userId','articleId','day','seconds','recordedAt','updatedAt','startedAt','endedAt','pausedSeconds','lastPage'];const dk=['userId','articleId','day','seconds'];
   const unique=(rows,key)=>new Set(rows.map(key)).size===rows.length;const key=r=>JSON.stringify([r?.userId,r?.articleId,r?.day,r?.sessionId||null]);
   if(payload.sessions.length>200000||payload.legacyDaily.length>200000||!unique(payload.sessions,key)||!unique(payload.legacyDaily,key)||payload.sessions.some(r=>!basic(r)||Object.keys(r).length!==sk.length||Object.keys(r).some(k=>!sk.includes(k))||typeof r.sessionId!=='string'||!r.sessionId||r.sessionId.length>200||!utc(r.recordedAt)||!utc(r.updatedAt)||!nullableUtc(r.startedAt)||!nullableUtc(r.endedAt)||!Number.isFinite(r.pausedSeconds)||r.pausedSeconds<0||!(r.lastPage===null||Number.isInteger(r.lastPage)&&r.lastPage>0))||payload.legacyDaily.some(r=>!basic(r)||Object.keys(r).length!==dk.length||Object.keys(r).some(k=>!dk.includes(k))))return false;
   try{const l=ledger();for(const [dest,source] of [[l.sessions,payload.sessions],[l.legacyDaily,payload.legacyDaily]]){const m=new Map(dest.map((r,i)=>[key(r),i]));for(const r of source){const index=m.get(key(r));if(index===undefined){dest.push({...r});m.set(key(r),dest.length-1);}else if(r.seconds>dest[index].seconds&&(!r.updatedAt||r.updatedAt>=dest[index].updatedAt))dest[index]={...r};}}localStorage.setItem(contractKey,JSON.stringify(l));return true;}catch(e){console.error('Reading backup restore failed',e);return false;}
 }
 function compare(dates,now=new Date(),months=1,calendar='gregory'){
   if(calendar==='persian'){
     const fmt=new Intl.DateTimeFormat('en-u-ca-persian-nu-latn',{year:'numeric',month:'numeric',day:'numeric'});
     const parts=d=>Object.fromEntries(fmt.formatToParts(d).filter(p=>['year','month','day'].includes(p.type)).map(p=>[p.type,Number(p.value)]));
     const shift=(d,n)=>{const x=new Date(d);x.setDate(x.getDate()+n);return x;};
     const startOf=d=>{const x=shift(d,1-parts(d).day);x.setHours(0,0,0,0);return x;};
     const end=new Date(now),start=startOf(end);let prior=start;
     for(let i=0;i<months;i++)prior=startOf(shift(prior,-1));
     let next=shift(prior,28);while(parts(next).day!==1)next=shift(next,1);const elapsed=parts(end).day-1;
     const previousEnd=shift(prior,Math.min(elapsed,Math.round((next-prior)/86400000)-1));previousEnd.setHours(end.getHours(),end.getMinutes(),end.getSeconds(),end.getMilliseconds());
     const count=(a,b)=>dates.filter(x=>x&&new Date(x)>=a&&new Date(x)<=b).length;
     const current=count(start,end),previous=count(prior,previousEnd);return {current,previous,growth:previous?100*(current-previous)/previous:null};
   }
   const end=new Date(now), start=new Date(end.getFullYear(),end.getMonth(),1), pastStart=new Date(start.getFullYear(),start.getMonth()-months,1), pastEnd=new Date(pastStart);
   const days=new Date(pastStart.getFullYear(),pastStart.getMonth()+1,0).getDate();pastEnd.setDate(Math.min(end.getDate(),days));pastEnd.setHours(end.getHours(),end.getMinutes(),end.getSeconds(),end.getMilliseconds());
   const count=(a,b)=>dates.filter(x=>{if(!x)return false;const d=new Date(x);return d>=a&&d<=b;}).length;
   const current=count(start,end),previous=count(pastStart,pastEnd);return {current,previous,growth:previous?100*(current-previous)/previous:null};
 }
 function clear(){localStorage.removeItem(key);localStorage.removeItem(sessionKey);localStorage.removeItem(contractKey);}
 global.sasActivity={records,sessions,add,finish,discardSession,exportUser,restoreUser,day,compare,clear,key,sessionKey,contractKey};
})(typeof window!=='undefined'?window:globalThis);
