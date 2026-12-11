/** Optional Phase-2 analytics sidecar. Core FR/BR JSON contract is unchanged.
 * Daily active reading seconds, aggregated by user + article + day, local to this browser.
 * Other events are derived from the persisted domain records and audit log (BR-45).
 */
(function(global){
 'use strict';
 const key='matra_reading_daily_v1', sessionKey='matra_reading_sessions_v1';
 function sessions(){try{const rows=JSON.parse(localStorage.getItem(sessionKey)||'[]');return Array.isArray(rows)?rows.filter(r=>typeof r.sessionId==='string'&&typeof r.userId==='string'&&Number.isInteger(r.articleId)&&Number.isFinite(r.seconds)&&r.seconds>=0):[];}catch(e){return [];}}
 const day=d=>{const t=new Date(d);return [t.getFullYear(),String(t.getMonth()+1).padStart(2,'0'),String(t.getDate()).padStart(2,'0')].join('-');};
 function records(){try{const a=JSON.parse(localStorage.getItem(key)||'[]');return Array.isArray(a)?a.filter(r=>typeof r.userId==='string'&&Number.isInteger(r.articleId)&&/^\d{4}-\d{2}-\d{2}$/.test(r.day)&&Number.isFinite(r.seconds)&&r.seconds>=0):[];}catch(e){return [];}}
 function add(userId,articleId,seconds,when=new Date(),sessionId=null){
   if(!userId||!Number.isInteger(articleId)||!Number.isFinite(seconds)||seconds<=0)return false;
   const d=day(when);if(!/^\d{4}-\d{2}-\d{2}$/.test(d))return false;const a=records(),r=a.find(x=>x.userId===userId&&x.articleId===articleId&&x.day===d);
   if(r)r.seconds+=seconds;else a.push({userId,articleId,day:d,seconds});
   try{localStorage.setItem(key,JSON.stringify(a));
   if(typeof sessionId==='string'&&sessionId){const rows=sessions(),entry=rows.find(r=>r.sessionId===sessionId&&r.userId===userId&&r.articleId===articleId&&r.day===d);const stamp=new Date().toISOString();if(entry){entry.seconds+=seconds;entry.updatedAt=stamp;}else rows.push({sessionId,userId,articleId,day:d,seconds,recordedAt:stamp,updatedAt:stamp});try{localStorage.setItem(sessionKey,JSON.stringify(rows));}catch(e){console.error('Session detail not saved',e);}}
   return true;}catch(e){console.error('Reading activity not saved',e);return false;}
 }
 function compare(dates,now=new Date(),months=1){
   const end=new Date(now), start=new Date(end.getFullYear(),end.getMonth(),1), pastStart=new Date(start.getFullYear(),start.getMonth()-months,1), pastEnd=new Date(pastStart);
   const days=new Date(pastStart.getFullYear(),pastStart.getMonth()+1,0).getDate();pastEnd.setDate(Math.min(end.getDate(),days));pastEnd.setHours(end.getHours(),end.getMinutes(),end.getSeconds(),end.getMilliseconds());
   const count=(a,b)=>dates.filter(x=>{if(!x)return false;const d=new Date(x);return d>=a&&d<=b;}).length;
   const current=count(start,end),previous=count(pastStart,pastEnd);return {current,previous,growth:previous?100*(current-previous)/previous:null};
 }
 function clear(){localStorage.removeItem(key);localStorage.removeItem(sessionKey);}
 global.sasActivity={records,sessions,add,day,compare,clear,key,sessionKey};
})(typeof window!=='undefined'?window:globalThis);
