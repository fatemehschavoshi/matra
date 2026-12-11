/** Phase 2: a one-navigation UI snapshot, not a domain dataset. Never store credentials or anti-forgery tokens. */
(function(){
 'use strict';
 const key='matra_language_snapshot_v2';
 const identity=()=>String(window.SAS_BOOT?.uid||'guest');
 const route=()=>location.pathname+location.search;
 const hooks=new Map(),touched=new Set();
 let snapshot=null;
 try{const raw=sessionStorage.getItem(key);sessionStorage.removeItem(key);const s=JSON.parse(raw||'null');if(s?.route===route()&&s.uid===identity()&&Date.now()-s.at<120000)snapshot=s;}catch(e){console.warn('Language state unavailable',e);}
 const selector='input:not([type=hidden]):not([type=password]):not([type=file]):not([type=submit]):not([type=button]),textarea,select';
 function controlKey(el){if(el.id)return '#'+el.id;const f=el.closest('[id]');if(f&&el.dataset.rf)return '#'+f.id+'::'+el.dataset.rf;if(el.form?.id&&el.name)return '#'+el.form.id+'::name:'+el.name;return null;}
 function eligible(el){return el.matches(selector)&&!el.closest('#sasSettingsDrawer')&&!el.disabled&&!el.readOnly&&!/password|passphrase|token|secret/i.test(el.name||el.id);}
 function track(e){if(e.isTrusted&&e.target instanceof Element&&eligible(e.target)){const k=controlKey(e.target);if(k)touched.add(k);}}
 document.addEventListener('input',track);document.addEventListener('change',track);
 function capture(){const fields={};document.querySelectorAll(selector).forEach(el=>{const k=controlKey(el);if(!k||!eligible(el)||!touched.has(k))return;fields[k]={value:el.value,checked:el.checked,check:el.type==='checkbox'||el.type==='radio'};});return fields;}
 function restore(root=document){if(!snapshot)return;root.querySelectorAll(selector).forEach(el=>{const k=controlKey(el),v=snapshot.fields?.[k];if(!v||!eligible(el)||el.dataset.langRestored)return;if(el.tagName==='SELECT'&&![...el.options].some(o=>o.value===v.value))return;if(v.check)el.checked=v.checked;else el.value=v.value;el.dataset.langRestored='1';touched.add(k);});}
 async function save(){const extras={};for(const [name,fn] of hooks)extras[name]=await fn();sessionStorage.setItem(key,JSON.stringify({route:route(),uid:identity(),at:Date.now(),fields:capture(),extras,scroll:scrollY}));}
 function takeExtra(name){const v=snapshot?.extras?.[name];if(snapshot?.extras)delete snapshot.extras[name];return v;}
 function register(name,fn){hooks.set(name,fn);}
 function sensitivePending(){return [...document.querySelectorAll('input[type=password]')].some(el=>el.value)||[...document.querySelectorAll('input[type=file]')].some(el=>el.files?.length);}
 window.sasLanguageState={save,restore,takeExtra,register,sensitivePending};
 // Restore synchronously before page-specific DOMContentLoaded handlers read controls.
 document.addEventListener('DOMContentLoaded',()=>{restore();if(!snapshot)return;const observer=new MutationObserver(()=>restore());observer.observe(document.body,{childList:true,subtree:true});setTimeout(()=>{restore();observer.disconnect();if(snapshot?.scroll)scrollTo(0,snapshot.scroll);},1000);});
})();
