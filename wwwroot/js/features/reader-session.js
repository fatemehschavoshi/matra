/** BR-10 / BR-12: local private active reading timer. Status timestamps remain independent. */
document.addEventListener('DOMContentLoaded',()=>{
 const toolbar=document.querySelector('.reader-toolbar');if(!toolbar)return;
 const bi=(fa,en)=>window.i18n.getLang()==='en'?en:fa;
 const item=document.createElement('div');item.className='reader-session-time';
 const label=document.createElement('span');label.className='reader-session-label';label.textContent=bi('زمان مطالعه','Reading time');
 const value=document.createElement('strong');value.className='reader-session-value';value.dir='ltr';value.textContent='00:00:00';
 const status=document.createElement('span');status.className='reader-session-status';status.setAttribute('role','status');
 const actions=document.createElement('div');actions.className='reader-session-actions';
 const toggle=document.createElement('button');toggle.type='button';toggle.className='btn btn-sm btn-outline-secondary';toggle.disabled=true;toggle.textContent=bi('توقف','Pause');
 const reset=document.createElement('button');reset.type='button';reset.className='btn btn-sm btn-outline-secondary';reset.disabled=true;reset.textContent=bi('ریست','Reset');
 actions.append(toggle,reset);item.append(label,value,status,actions);(document.getElementById("readerTimerSlot")||toolbar).append(item);
 let elapsed=0,pending=0,pausedPending=0,last=performance.now(),ready=false,paused=false,activity=performance.now(),recordDay=window.sasActivity?.day(new Date()),startedAt=null,closed=false,lockHeld=false,waitingLock=false,releaseLock=null;
 const newSessionId=()=>globalThis.crypto?.randomUUID?.()||`session-${Date.now()}-${Math.random().toString(36).slice(2)}`;let sessionId=newSessionId();
 const uid=()=>window.db.getCurrentUserId(),page=()=>Number(document.getElementById('currentPage')?.value)||null;
 const eligible=()=>ready&&!paused&&!document.hidden&&document.hasFocus()&&performance.now()-activity<600000;
 function requestLock(){if(!eligible()||waitingLock||lockHeld||closed)return;if(!navigator.locks){lockHeld=true;return;}waitingLock=true;navigator.locks.request('matra-active-reading-'+uid(),{ifAvailable:true},lock=>{waitingLock=false;if(!lock||!eligible()||closed)return;lockHeld=true;last=performance.now();return new Promise(resolve=>releaseLock=()=>{lockHeld=false;releaseLock=null;resolve();});}).catch(()=>{waitingLock=false;});}
 function unlock(){if(releaseLock)releaseLock();else lockHeld=false;}
 function flush(){if(!pending)return true;const ok=window.sasActivity?.add(uid(),Number(window.articleId),pending,new Date(recordDay+'T12:00:00'),sessionId,{startedAt,pausedSeconds:pausedPending,lastPage:page()});if(ok){pending=0;pausedPending=0;}else status.textContent=bi(' · خطا در ذخیره',' · Save failed');return ok;}
 function update(){if(closed)return;const now=performance.now(),today=window.sasActivity?.day(new Date()),delta=Math.min(Math.max(0,now-last),2000)/1000;
   if(today!==recordDay){if(flush())recordDay=today;else{last=now;return;}}
   const active=eligible()&&lockHeld;if(active){startedAt||=new Date().toISOString();elapsed+=delta;pending+=delta;}else if(startedAt&&ready&&!document.hidden&&document.hasFocus()&&paused)pausedPending+=delta;
   last=now;const sec=Math.floor(elapsed);value.textContent=[Math.floor(sec/3600),Math.floor(sec/60)%60,sec%60].map(n=>String(n).padStart(2,'0')).join(':');
   if(pending>=5)flush();if(!eligible()){flush();unlock();}else requestLock();
   if(status.textContent!==bi(' · خطا در ذخیره',' · Save failed')){const text=active?bi(' · فعال',' · Active'):paused?bi(' · متوقف',' · Paused'):!ready?bi(' · در انتظار صفحه',' · Waiting for page'):bi(' · در انتظار تمرکز/تعامل',' · Waiting for focus/activity');if(status.textContent!==text)status.textContent=text;item.dataset.timerState=active?'active':paused?'paused':ready?'idle':'loading';}
 }
 for(const e of ['pointerdown','pointermove','keydown','scroll','touchstart'])document.addEventListener(e,()=>{activity=performance.now();requestLock();},{passive:true,capture:true});
 document.addEventListener('sas-pdf-render-start',()=>{update();ready=false;flush();unlock();});document.addEventListener('sas-pdf-rendered',()=>{if(!ready){ready=true;last=activity=performance.now();toggle.disabled=false;reset.disabled=false;requestLock();}});document.addEventListener('sas-pdf-error',()=>{update();flush();ready=false;toggle.disabled=true;reset.disabled=true;unlock();});
 toggle.addEventListener('click',()=>{update();flush();paused=!paused;activity=last=performance.now();toggle.textContent=paused?bi('ادامه','Resume'):bi('توقف','Pause');if(paused)unlock();else requestLock();});
 reset.addEventListener('click',()=>{const run=()=>{update();if(!flush())return;if(startedAt&&!window.sasActivity?.finish(uid(),Number(window.articleId),sessionId,{pausedSeconds:pausedPending,lastPage:page()}))return;sessionId=newSessionId();elapsed=0;pending=0;pausedPending=0;startedAt=null;paused=false;value.textContent='00:00:00';toggle.textContent=bi('توقف','Pause');activity=last=performance.now();status.textContent=bi(' · آماده',' · Ready');if(ready){requestLock();}};if(window.sasConfirm){window.sasConfirm({title:bi('ریست زمان مطالعه','Reset reading timer'),message:bi('زمان‌سنج جلسه جدید از صفر شروع شود؟ سابقه ثبت‌شده حفظ می‌شود.','Start a new timer at zero? Recorded history is kept.')},ok=>{if(ok)run();});}else if(confirm(bi('زمان‌سنج جلسه جدید از صفر شروع شود؟ سابقه ثبت‌شده حفظ می‌شود.','Start a new timer at zero? Recorded history is kept.')))run();});
 function visibility(){flush();last=performance.now();if(!eligible())unlock();else requestLock();}
 document.addEventListener('visibilitychange',visibility);window.addEventListener('blur',visibility);window.addEventListener('focus',visibility);
 const timer=setInterval(update,1000);window.addEventListener('pagehide',()=>{update();flush();if(startedAt)window.sasActivity.finish(uid(),Number(window.articleId),sessionId,{pausedSeconds:pausedPending,lastPage:page()});closed=true;unlock();clearInterval(timer);},{once:true});
});
