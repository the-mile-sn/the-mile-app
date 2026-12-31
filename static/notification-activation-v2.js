"use strict";
/* Explicit user activation only. No timers, polling or auto-subscription. */
window.tmNotificationActivation=(()=>{
 let ctx=null,state=null,loading=null,dialog=null,profile=null,busy=false,promptedHere=false,generation=0;
 const path="/api/v2/notifications/activation";
 const t=(pt,en)=>ctx?.language()==="en"?en:ctx?.language()==="es"?(window.TM_ES&&Object.prototype.hasOwnProperty.call(window.TM_ES,pt)?window.TM_ES[pt]:pt):pt;
 function make(tag,cls,text){
  const e=document.createElement(tag);if(cls)e.className=cls;
  if(text!==undefined)e.textContent=text;return e;
 }
 function device(){
  try{
   const key="the-mile-notification-device-v2";
   let value=localStorage.getItem(key);
   if(!/^[a-zA-Z0-9-]{32,64}$/.test(value||"")){
    value=crypto.randomUUID?.()||Array.from(crypto.getRandomValues(new Uint8Array(24)),v=>v.toString(16).padStart(2,"0")).join("");
    localStorage.setItem(key,value);
   }
   return value;
  }catch(_){return null;}
 }
 const supported=()=>typeof Notification!=="undefined"&&"serviceWorker" in navigator&&"PushManager" in window;
 const valid=(token)=>token===generation&&!!ctx&&ctx.active();
 let lockedScroll=null,browserReady=null,replacementKey=null;
 // A temporary close is in-memory only, and is rearmed by leaving the foreground.
 let temporaryClosed=false,leftForeground=false,resuming=false;
 function lockBackground(){
  if(lockedScroll!==null)return;
  lockedScroll=window.scrollY||0;
  const root=document.documentElement;
  root.style.setProperty("--tm-notification-scroll-top",(-lockedScroll)+"px");
  root.classList.add("tm-notification-sheet-locked");
 }
 function unlockBackground(){
  if(lockedScroll===null)return;
  const y=lockedScroll;lockedScroll=null;
  const root=document.documentElement;
  root.classList.remove("tm-notification-sheet-locked");
  root.style.removeProperty("--tm-notification-scroll-top");
  window.scrollTo(0,y);
 }
 function closePrompt(){
  try{if(dialog){dialog.close();dialog.remove();dialog=null;}}
  finally{unlockBackground();}
 }
 function reset(){
  generation++;closePrompt();profile?.remove();profile=null;ctx=null;state=null;loading=null;busy=false;promptedHere=false;browserReady=null;replacementKey=null;
  temporaryClosed=false;leftForeground=false;resuming=false;
 }
 function decode(value){
  const s=value.replace(/-/g,"+").replace(/_/g,"/");
  return Uint8Array.from(atob(s+"=".repeat((4-s.length%4)%4)),c=>c.charCodeAt(0));
 }
 function subscriptionKey(subscription){
  const key=subscription?.options?.applicationServerKey;
  return key?Array.from(new Uint8Array(key)).join(","):null;
 }
 async function inspectSubscription(token){
  if(!state?.active||Notification.permission!=="granted")return;
  try{
   const registration=await navigator.serviceWorker.getRegistration();
   const subscription=await registration?.pushManager?.getSubscription();
   if(!valid(token))return;
   const key=subscriptionKey(subscription);
   browserReady=!!subscription&&(!key||key===Array.from(decode(state.publicKey)).join(","));
  }catch(_){/* Unknown browser state must not change account preferences. */}
 }
 async function configure(){
  if(!ctx||!ctx.active()||!supported()||!ctx.device)return null;
  if(state)return state;
  if(loading)return loading;
  const token=generation,request=ctx.request,id=ctx.device;
  loading=(async()=>{
   try{
    const data=await request(path+"?device="+encodeURIComponent(id),"GET");
    if(valid(token)&&typeof data.publicKey==="string"&&data.publicKey){state=data;await inspectSubscription(token);}
   }catch(_){/* Optional functionality never blocks the app. */}
   return valid(token)?state:null;
  })().finally(()=>{if(valid(token))loading=null;});
  return loading;
 }
 async function save(action,subscription){
  const token=generation,request=ctx.request,id=ctx.device;
  const data=await request(path,"POST",{action,device:id,...(subscription?{subscription}:{})});
  if(!valid(token))return false;
  state={...state,...data};return true;
 }
 function paintProfile(message=""){
  if(!profile?.isConnected||!ctx)return;
  profile.replaceChildren();
  const available=supported()&&!!state;
  const enabled=available&&state.active&&browserReady!==false&&Notification.permission==="granted";
  const row=make("div","tm-notification-switch-row");
  const copy=make("div","tm-notification-switch-copy",t("Notificações push","Push notifications"));
  const statusText=!available?t("Indisponíveis neste dispositivo","Unavailable on this device")
   :Notification.permission==="denied"?t("Permissão bloqueada","Permission blocked")
   :state.active&&browserReady===false?t("Subscrição a atualizar","Subscription needs updating")
   :enabled?t("Ativas neste dispositivo","Enabled on this device")
   :t("Desativadas neste dispositivo","Disabled on this device");
  copy.append(make("small","",statusText));
  const button=make("button","tm-notification-switch");
  button.type="button";button.setAttribute("role","switch");
  button.setAttribute("aria-label",t("Notificações push","Push notifications"));
  button.setAttribute("aria-checked",String(!!enabled));
  button.disabled=busy||!available||Notification.permission==="denied";
  button.onclick=()=>change(!enabled);
  row.append(copy,button);profile.append(row);
  if(!available){profile.append(make("p","tm-notification-activation-caption",t("Push indisponível neste dispositivo. As notificações na app continuam disponíveis.","Push unavailable on this device. In-app notifications remain available.")));return;}
  const caption=message||(state.active&&Notification.permission==="granted"
   ?t("Notificações ativas neste dispositivo.","Notifications enabled on this device.")
   :Notification.permission==="denied"
    ?t("Permissão bloqueada. Podes alterá-la nas definições do dispositivo.","Permission blocked. You can change it in your device settings.")
    :t("Notificações desativadas neste dispositivo.","Notifications disabled on this device."));
  if(message||Notification.permission==="denied")profile.append(make("p","tm-notification-activation-caption",caption));
 }
 function showPrompt(){
  if(!ctx||!state||state.prompted||promptedHere||state.active||Notification.permission==="denied"||!ctx.active())return;
  if(ctx.audience!=="chef"&&(state.promptEligible!==true||document.hidden)){
   temporaryClosed=true;leftForeground=!!document.hidden;return;
  }
  if(document.hidden)return;
  promptedHere=true;
  const d=make("dialog","tm-notification-activation-dialog");
  d.setAttribute("aria-labelledby","tm-notification-activation-title");
  const title=make("h2","",t("Ativar notificações","Enable notifications"));title.id="tm-notification-activation-title";title.tabIndex=-1;title.setAttribute("autofocus","");
  const icon=make("div","tm-notification-sheet-icon");icon.setAttribute("aria-hidden","true");
  icon.innerHTML='<svg fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" viewBox="0 0 24 24"><path d="M6.5 16.5h11l-1.3-2.2V10a4.2 4.2 0 0 0-8.4 0v4.3ZM10 19.5a2.1 2.1 0 0 0 4 0"/></svg>';
  const body=make("p","",ctx.audience==="chef"?t("Recebe informações importantes e atualizações.","Receive important information and updates."):t("Recebe informações importantes e atualizações sobre o teu acompanhamento.","Receive important information and updates about your ongoing support."));
  const actions=make("div","tm-notification-activation-actions");
  const yes=make("button","is-primary",t("Ativar notificações","Enable notifications"));yes.type="button";
  const no=make("button","",t("Agora não","Not now"));no.type="button";
  const feedback=make("p","tm-notification-activation-feedback");feedback.setAttribute("role","status");
  actions.append(yes,no);d.append(icon,title,body,actions,feedback);
  yes.onclick=()=>change(true);
  no.onclick=()=>dismiss();
  if(ctx.audience!=="chef"){
   const close=make("button","tm-notification-sheet-close");close.type="button";
   close.setAttribute("aria-label",t("Fechar temporariamente","Close temporarily"));
   close.innerHTML='<svg fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" viewBox="0 0 24 24" aria-hidden="true"><path d="M7 7l10 10M17 7 7 17"/></svg>';
   close.onclick=()=>closeTemporarily();
   d.append(close);
   bindSwipeClose(d);
  }
  d.addEventListener("cancel",e=>{e.preventDefault();if(ctx?.audience==="chef")dismiss();else closeTemporarily();});
  document.body.append(d);dialog=d;
  try{lockBackground();d.showModal();title.focus({preventScroll:true});}catch(_){closePrompt();}
 }
 function bindSwipeClose(d){
  // Native scrolling and tap targets remain available. Capture only downward
  // single-finger gestures that start at the top of the sheet, outside buttons.
  let gesture=null,settling=false;
  const reduced=()=>window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches;
  function settle(close){
   const distance=gesture?.distance||0;
   gesture=null;
   if(!distance)return;
   const finish=()=>{
    if(dialog!==d)return;
    d.style.transform="";
    settling=false;
    if(close)closeTemporarily();
   };
   if(reduced()||typeof d.animate!=="function"){finish();return;}
   settling=true;
   const end=close?Math.max(d.offsetHeight,distance):0;
   try{
    const motion=d.animate([{transform:"translateY("+distance+"px)"},{transform:"translateY("+end+"px)"}],
      {duration:close?180:160,easing:"cubic-bezier(.2,.7,.2,1)",fill:"forwards"});
    motion.finished.then(()=>{motion.cancel();finish();},finish);
   }catch(_){finish();}
  }
  d.addEventListener("touchstart",e=>{
   if(settling||busy||dialog!==d||e.touches.length!==1||d.scrollTop>0||
      e.target.closest?.("button,a,input,select,textarea,[role=button]"))return;
   const p=e.touches[0];gesture={id:p.identifier,x:p.clientX,y:p.clientY,distance:0,dragging:false};
  },{passive:true});
  d.addEventListener("touchmove",e=>{
   if(!gesture)return;
   if(e.touches.length!==1||busy||dialog!==d){settle(false);return;}
   const p=e.touches[0];
   if(p.identifier!==gesture.id){settle(false);return;}
   const x=p.clientX-gesture.x,y=p.clientY-gesture.y;
   if(!gesture.dragging){
    if(Math.max(Math.abs(x),Math.abs(y))<10)return;
    if(y<=0||Math.abs(x)>=y||d.scrollTop>0||!e.cancelable){gesture=null;return;}
    gesture.dragging=true;d.classList.add("tm-notification-sheet-dragged");
   }
   if(!e.cancelable){settle(false);return;}
   e.preventDefault();
   gesture.distance=Math.max(0,y);
   d.style.transform="translateY("+gesture.distance+"px)";
  },{passive:false});
  d.addEventListener("touchend",e=>{
   if(!gesture||!Array.from(e.changedTouches).some(p=>p.identifier===gesture.id))return;
   const threshold=Math.min(120,Math.max(72,d.offsetHeight*.25));
   settle(gesture.dragging&&gesture.distance>=threshold);
  },{passive:true});
  d.addEventListener("touchcancel",()=>settle(false),{passive:true});
 }
 function closeTemporarily(){
  if(!ctx||busy||!dialog)return;
  temporaryClosed=true;leftForeground=false;
  replacementKey=null;closePrompt();
 }
 async function onVisibility(){
  if(!ctx||ctx.audience==="chef"||!temporaryClosed||!ctx.active())return;
  if(document.hidden){leftForeground=true;return;}
  if(!leftForeground||busy||resuming)return;
  const token=generation;
  resuming=true;leftForeground=false;
  try{
   // Another device may have answered the invite. Recheck the durable decision.
   const data=await ctx.request(path+"?device="+encodeURIComponent(ctx.device),"GET");
   if(!valid(token)||!temporaryClosed)return;
   if(typeof data.publicKey!=="string"||!data.publicKey)return;
   state=data;
   if(data.prompted||data.active||Notification.permission==="denied"){
    temporaryClosed=false;leftForeground=false;paintProfile();return;
   }
   if(document.hidden){leftForeground=true;return;}
   if(data.promptEligible!==true)return;
   temporaryClosed=false;promptedHere=false;
   showPrompt();
  }catch(_){/* Keep the app usable; retry only after another leave/return. */}
  finally{if(valid(token))resuming=false;}
 }
 document.addEventListener("visibilitychange",onVisibility);
 async function dismiss(){
  if(!ctx||busy)return;
  const token=generation;
  closePrompt();replacementKey=null;
  try{await save("acknowledge");}catch(_){/* Keep the app available; retry through Profile. */}
  if(valid(token))paintProfile();
 }
 function promptFeedback(message){
  const el=dialog?.querySelector(".tm-notification-activation-feedback");
  if(el)el.textContent=message;
 }
 async function change(enable){
  if(!ctx||!state||busy||!ctx.active())return;
  const token=generation;
  busy=true;paintProfile();
  for(const b of dialog?.querySelectorAll("button")||[])b.disabled=true;
  let message="";
  try{
   if(enable){
    // Request native permission directly from the user's button gesture,
    // before any awaited network or service worker operation.
    const permission=Notification.permission==="default"?await Notification.requestPermission():Notification.permission;
    if(!valid(token))return;
    if(permission!=="granted"){
     await save("acknowledge");if(valid(token))closePrompt();return;
    }
    const registration=await navigator.serviceWorker.getRegistration();
    if(!valid(token))return;
    if(!registration?.active)throw Error("worker_not_ready");
    const applicationServerKey=decode(state.publicKey);
    let subscription=await registration.pushManager.getSubscription();
    if(!valid(token))return;
    const existing=subscriptionKey(subscription);
    if(existing&&existing!==Array.from(applicationServerKey).join(",")){
     browserReady=false;
     // A subscription may predate v2. Never unsubscribe in the background.
     // A second explicit activation confirms replacement of the specific old key.
     if(replacementKey!==existing){
      replacementKey=existing;
      message=t("Existe uma subscrição anterior. Volta a ativar para a substituir.","An earlier subscription exists. Enable again to replace it.");
      promptFeedback(message);return;
     }
     replacementKey=null;
     if(!valid(token))return;
     if(!await subscription.unsubscribe()){
      subscription=await registration.pushManager.getSubscription();
      if(subscription)throw Error("subscription_replacement_failed");
     }else subscription=null;
     if(!valid(token))return;
    }
    if(!subscription){
     subscription=await registration.pushManager.subscribe({userVisibleOnly:true,applicationServerKey});
    }
    if(!valid(token))return;
    if(await save("activate",subscription.toJSON())){
     browserReady=true;replacementKey=null;closePrompt();
    }
   }else{
    // Disable delivery for this account/device in the new store only.
    // Do not revoke the browser permission or touch the legacy subscription.
    replacementKey=null;await save("deactivate");
   }
  }catch(_){
   message=t("Não foi possível alterar as notificações. Tenta novamente no Perfil.","Unable to change notifications. Try again in Profile.");
   if(valid(token)){promptFeedback(message);}
  }finally{
   if(valid(token)){
    busy=false;paintProfile(message);
    for(const b of dialog?.querySelectorAll("button")||[])b.disabled=false;
   }
  }
 }
 async function start(options){
  reset();
  ctx={...options,device:device()};
  const token=generation;
  if(await configure()&&valid(token))showPrompt();
 }
 async function mount(container){
  if(!container||!ctx||!ctx.active())return;
  const token=generation;
  await configure();if(!valid(token)||!state||!container.isConnected||container.hidden)return;
  container.querySelector(".tm-notification-activation")?.remove();
  profile=make("div","tm-notification-activation");
  const header=container.querySelector(".profile-subpage-header");
  if(header)header.after(profile);else container.prepend(profile);
  paintProfile();
 }
 function clearProfile(container){
  if(container)container.querySelector(".tm-notification-activation")?.remove();
  if(profile&&!profile.isConnected)profile=null;
 }
 return {start,mount,reset,clearProfile};
})();
