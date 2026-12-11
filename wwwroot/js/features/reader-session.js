/** Optional local reading timer: persist active visible reading, never count loading/error/idle. */
document.addEventListener('DOMContentLoaded',()=>{
 const toolbar=document.querySelector('.reader-toolbar');if(!toolbar)return;
 const en=window.i18n.getLang()==='en';const item=document.createElement('span');item.className='reader-session-time small text-secondary';
 const label=document.createElement('span');label.textContent=en?'Reading session':'جلسه مطالعه';const value=document.createElement('span');value.dir='ltr';value.textContent='00:00:00';
 const toggle=document.createElement('button');toggle.type='button';toggle.className='btn btn-sm btn-outline-secondary ms-2';toggle.disabled=true;toggle.textContent=en?'Pause':'توقف';item.append(label,document.createTextNode(' · '),value,toggle);toolbar.append(item);
 let elapsed=0,pending=0,last=performance.now(),ready=false,paused=false,activity=performance.now(),recordDay=window.sasActivity?.day(new Date());
 const sessionId=globalThis.crypto?.randomUUID?.()||`session-${Date.now()}-${Math.random().toString(36).slice(2)}`;
 const uid=()=>window.db.getCurrentUserId();
 function flush(){if(pending&&window.sasActivity?.add(uid(),Number(window.articleId),pending,new Date(recordDay+'T12:00:00'),sessionId))pending=0;}
 function update(){const now=performance.now(),today=window.sasActivity?.day(new Date());if(today!==recordDay){flush();recordDay=today;}
 if(ready&&!paused&&!document.hidden&&now-activity<120000){const seconds=Math.min(now-last,2000)/1000;elapsed+=seconds;pending+=seconds;}
 last=now;const sec=Math.floor(elapsed);value.textContent=[Math.floor(sec/3600),Math.floor(sec/60)%60,sec%60].map(n=>String(n).padStart(2,'0')).join(':');if(pending>=10)flush();}
 for(const e of ['pointerdown','pointermove','keydown','scroll','touchstart'])document.addEventListener(e,()=>{activity=performance.now();},{passive:true,capture:true});
 document.addEventListener('sas-pdf-rendered',()=>{if(!ready){ready=true;last=activity=performance.now();toggle.disabled=false;}});document.addEventListener('sas-pdf-error',()=>{update();flush();ready=false;toggle.disabled=true;});
 toggle.addEventListener('click',()=>{update();flush();paused=!paused;toggle.textContent=paused?(en?'Resume':'ادامه'):(en?'Pause':'توقف');});
 document.addEventListener('visibilitychange',()=>{flush();last=performance.now();});const timer=setInterval(update,1000);window.addEventListener('pagehide',()=>{update();flush();clearInterval(timer);},{once:true});
});
