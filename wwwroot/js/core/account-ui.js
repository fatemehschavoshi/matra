/** FR-03 presentation only: browser-local avatar preference, no schema change. */
(function(){
 const icons=['bi-person-circle','bi-mortarboard-fill','bi-book-fill','bi-stars','bi-lightbulb-fill'];
 const boot=window.SAS_BOOT||{};
 const key='matra_avatar_'+(boot.uid||'');
 const photoKey=key+'_photo';
 const bi=(fa,en)=>window.i18n?.getLang()==='en'?en:fa;
 // Avatar appearance is keyed by account ID, never by the currently signed-in user.
 window.sasAvatarMarkup=function(uid){return typeof uid==='string'&&/^[a-zA-Z0-9_-]+$/.test(uid)?'<span class="matra-inline-avatar" data-user-avatar="'+uid+'" aria-hidden="true"></span>':'';};
 function paintOther(el){
   const id=el.dataset.userAvatar; if(!id)return;
   let photo=null,n=0;try{photo=localStorage.getItem('matra_avatar_'+id+'_photo');n=Number(localStorage.getItem('matra_avatar_'+id)||0);}catch(e){}
   const signature=photo||String(n);if(el._avatarSignature===signature)return;el._avatarSignature=signature;
   if(photo&&/^data:image\/(jpeg|png);base64,[A-Za-z0-9+/=]+$/.test(photo)){const img=document.createElement('img');img.src=photo;img.alt='';el.replaceChildren(img);}
   else{const i=document.createElement('i');i.className='bi '+(icons[n]||icons[0]);el.replaceChildren(i);}
 }
 function paintOthers(){document.querySelectorAll('[data-user-avatar]').forEach(paintOther);}
 function paint(){
   let val=0,photo=null;try{val=Number(localStorage.getItem(key)||0);photo=localStorage.getItem(photoKey);}catch(e){}
   if(!icons[val])val=0;
   document.querySelectorAll('[data-account-avatar],#profileAvatar').forEach(el=>{
     if(photo&&/^data:image\/(jpeg|png);base64,[A-Za-z0-9+/=]+$/.test(photo)){const img=document.createElement('img');img.src=photo;img.alt=bi('تصویر حساب','Account photo');el.replaceChildren(img);return;}
     const i=document.createElement('i');i.className='bi '+icons[val];i.setAttribute('aria-hidden','true');el.replaceChildren(i);
   });
   paintOthers();
   document.querySelectorAll('[data-avatar-choice]').forEach(b=>b.setAttribute('aria-pressed',String(!photo&&Number(b.dataset.avatarChoice)===val)));
 }
 document.addEventListener('DOMContentLoaded',()=>{
   if(!boot.uid)return;
   paint();new MutationObserver(m=>{if(m.some(x=>Array.from(x.addedNodes).some(n=>n.nodeType===1&&(n.matches?.("[data-user-avatar]")||n.querySelector?.("[data-user-avatar]")))))paintOthers();}).observe(document.body,{childList:true,subtree:true});
   window.addEventListener("storage",e=>{if(e.key?.startsWith("matra_avatar_"))paint();});
   document.querySelectorAll('[data-avatar-choice]').forEach(b=>b.addEventListener('click',()=>{try{localStorage.setItem(key,b.dataset.avatarChoice);localStorage.removeItem(photoKey);}catch(e){}paint();}));
   const input=document.getElementById('matraAvatarUpload'),status=document.getElementById('matraAvatarStatus');
   const filename=document.getElementById('matraAvatarFileName');if(filename)filename.textContent=bi('فایلی انتخاب نشده','No file selected');input?.addEventListener('change',async()=>{const f=input.files[0];if(!f)return;if(filename)filename.textContent=f.name;input.disabled=true;status.textContent=bi('در حال آماده‌سازی تصویر…','Preparing image…');try{
       if(!['image/jpeg','image/png','image/webp'].includes(f.type)||f.size>5*1024*1024)throw Error('file');
       let image; if(typeof createImageBitmap==='function'){try{image=await createImageBitmap(f);}catch(e){console.warn('Bitmap decoder fallback',e);}}if(!image){const url=URL.createObjectURL(f);try{image=new Image();image.src=url;await image.decode();}finally{URL.revokeObjectURL(url);}}if(image.width*image.height>30000000||!image.width||!image.height){image.close?.();throw Error('dimensions');}
       const c=document.createElement('canvas');c.width=c.height=256;const side=Math.min(image.width,image.height);c.getContext('2d').drawImage(image,(image.width-side)/2,(image.height-side)/2,side,side,0,0,256,256);image.close?.();
       try{localStorage.setItem(photoKey,c.toDataURL('image/jpeg',.86));}catch(e){throw Object.assign(new Error('storage'),{storage:true});}paint();status.textContent=bi('تصویر ذخیره شد.','Image saved.');
   }catch(e){console.error('Avatar upload',e);status.textContent=e.storage?bi('فضای ذخیره‌سازی کافی نیست.','Storage is unavailable or full.'):bi('تصویر معتبر JPG، PNG یا WebP تا ۵ مگابایت انتخاب کنید.','Choose a valid JPG, PNG or WebP up to 5 MB.');}finally{input.value='';input.disabled=false;if(filename)filename.textContent=bi('فایلی انتخاب نشده','No file selected');}});
   document.getElementById('matraAvatarRemove')?.addEventListener('click',()=>{localStorage.removeItem(photoKey);paint();status.textContent=bi('تصویر حذف شد.','Image removed.');});
 });
 // Keep authentication views consistent across tabs. The server still controls the session.
 if(!boot.uid){try{sessionStorage.removeItem('sas_current_user');}catch(e){}}
 try { const identity=boot.uid||''; if(localStorage.getItem('sas_session_identity')!==identity)localStorage.setItem('sas_session_identity',identity); } catch(e){}
 window.addEventListener('storage',e=>{if(e.key==='sas_session_identity'&&e.newValue!==(boot.uid||'')){sessionStorage.removeItem('sas_current_user');location.replace(location.href);}});
 window.addEventListener('pageshow',e=>{if(e.persisted&&boot.uid)location.replace(location.href);});
 let checking=false;
 async function verifySession(){if(!boot.uid||document.hidden||checking)return;checking=true;try{const response=await fetch('/account/session-state',{cache:'no-store'});if(!response.ok)return;const state=await response.json();if(state.uid!==boot.uid||state.role!==boot.role){sessionStorage.removeItem('sas_current_user');location.replace(location.href);}}catch(e){}finally{checking=false;}}
 if(boot.uid){window.addEventListener('focus',verifySession);const timer=setInterval(verifySession,60000);window.addEventListener('pagehide',()=>clearInterval(timer),{once:true});} 
 document.addEventListener('submit',e=>{if(e.target instanceof HTMLFormElement && new URL(e.target.action,location.href).pathname.toLowerCase()==='/account/logout'){try{sessionStorage.removeItem('sas_current_user');}catch(err){}}});
})();

/** FR-24 / BR-23: edit the existing share; never create a new period. */
window.sasChooseSharePermission=function(current, callback){
 const t=(key,fb)=>window.i18n.t(key,fb), d=document.createElement('dialog');d.className='sas-permission-dialog';
 const h=document.createElement('h3');h.textContent=t('sharing.edit_access','Change access');d.append(h);
 const select=document.createElement('select');select.className='form-select';select.setAttribute('aria-label',h.textContent);
 ['View','ViewComment'].forEach(v=>{const o=document.createElement('option');o.value=v;o.textContent=t('share.permission.'+v,v);select.append(o);});select.value=current;d.append(select);
 const desc=document.createElement('p');desc.className='small text-secondary mt-3';d.append(desc);
 function explain(){desc.textContent=select.value==='View'?t('sharing.downgrade_warning','Discussion access will be removed.'):t('sharing.upgrade_notice','Discussion access will be granted.');}select.addEventListener('change',explain);explain();
 const footer=document.createElement('div');footer.className='d-flex justify-content-end gap-2';const cancel=document.createElement('button');cancel.type='button';cancel.className='btn btn-outline-secondary';cancel.textContent=t('common.cancel','Cancel');const save=document.createElement('button');save.type='button';save.className='btn btn-primary';save.textContent=t('common.save','Save');footer.append(cancel,save);d.append(footer);
 cancel.onclick=()=>d.close();save.onclick=()=>{const v=select.value;d.close();callback(v);};d.addEventListener('close',()=>d.remove(),{once:true});document.body.append(d);d.showModal();
};

// FR-01: optional local display preference is committed only after successful registration.
document.addEventListener('DOMContentLoaded',()=>{if(!document.getElementById('registrationSucceeded'))return;try{const pending=JSON.parse(sessionStorage.getItem('matra_pending_name')||'null');if(pending?.alias&&pending?.email)localStorage.setItem('matra_fa_name:'+pending.email,pending.alias);sessionStorage.removeItem('matra_pending_name');}catch{}});
