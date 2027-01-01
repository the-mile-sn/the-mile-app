"use strict";
/* Shared player/chef inbox. No polling, no automatic permission prompts. */
window.tmNotificationInbox = (() => {
 let context=null,count=0,generation=0,revision=0;
 function paint(){
  const n=context&&context.active()?count:0;
  const en=context?.language()==="en",es=context?.language()==="es";
  for(const card of document.querySelectorAll(".profile-notifications-card")){
   let badge=card.querySelector(".tm-notification-count");
   if(!badge){badge=make("span","tm-notification-count");card.querySelector(".profile-action-chevron")?.before(badge);}
   badge.hidden=!n;badge.textContent=n>99?"99+":String(n);
   badge.setAttribute("aria-label",n+(en?" unread notifications":es?" notificaciones sin leer":" notificações por ler"));
  }
  for(const avatar of document.querySelectorAll("#tabs [data-tab='profile'] .profile-tab-avatar,#chef-nav [data-tab='profile'] .chef-profile-tab-avatar")){
   avatar.classList.toggle("tm-notification-has-unread",n>0);
   const button=avatar.closest("button");
   if(button){if(n)button.setAttribute("aria-label",(en?"Profile":"Perfil")+", "+n+(en?" unread notifications":es?" notificaciones sin leer":" notificações por ler"));else button.removeAttribute("aria-label");}
  }
 }
 function accept(data){if(Number.isInteger(data?.unread_count)&&data.unread_count>=0){revision++;count=data.unread_count;paint();}}
 async function refresh(){
  const c=context,g=generation,r=revision;
  if(!c||!c.active()||document.hidden)return;
  try{const d=await c.request("/api/v2/notifications/inbox","GET");if(g===generation&&r===revision&&c.active())accept(d);}catch(_){}
 }
 function reset(){generation++;revision++;context=null;count=0;paint();}
 function start(options){reset();context=options;refresh();}
 document.addEventListener("visibilitychange",()=>{if(!document.hidden)refresh();});
 window.addEventListener("focus",refresh);
 function make(tag,cls,value){
  const el=document.createElement(tag);if(cls)el.className=cls;
  if(value!==undefined)el.textContent=value;return el;
 }
 async function mount({container,request,language,active,navigate,initialId}){
  if(!container||!active())return;
  const original=container.querySelector(".profile-notifications-empty");
  const previous=container.querySelector(".tm-notification-inbox");
  if(previous)previous.remove();
  if(original)original.hidden=false;
  const root=make("div","tm-notification-inbox");
  container.append(root);
  const valid=()=>root.isConnected&&active();
  const t=(pt,en)=>language()==="en"?en:language()==="es"?(window.TM_ES&&Object.prototype.hasOwnProperty.call(window.TM_ES,pt)?window.TM_ES[pt]:pt):pt;
  const fail=()=>t("Não foi possível carregar as notificações.","Unable to load notifications.");
  let data;const rev=revision;
  try{data=await request("/api/v2/notifications/inbox","GET");}
  catch(e){
   if(valid()&&e.status!==404){
    if(original)original.hidden=true;
    root.append(make("p","tm-notification-status",fail()));
   }
   return;
  }
  if(!valid())return;
  if(original)original.hidden=true;
  if(rev===revision)accept(data);
  const items=Array.isArray(data.items)?data.items:[];
  if(!items.length){
   root.append(make("p","tm-notification-status",t("Ainda não existem notificações.","No notifications yet.")));return;
  }
  const bar=make("div","tm-notification-list-heading");
  const countLabel=make("span","");
  const all=make("button","tm-notification-mark-all",t("Marcar todas como lidas","Mark all as read"));all.type="button";
  const sync=()=>{countLabel.textContent=count+" "+t("por ler","unread");all.hidden=!count;};
  sync();bar.append(countLabel,all);root.append(bar);
  all.onclick=async()=>{
   if(!valid())return;all.disabled=true;
   try{const result=await request("/api/v2/notifications/open","POST",{action:"mark_all_read"});
    if(!valid())return;accept(result);
    await mount({container,request,language,active,navigate});
   }catch(_){if(valid())root.prepend(make("p","tm-notification-status",fail()));}
   finally{all.disabled=false;}
  };
  const list=make("div","tm-notification-list");root.append(list);
  let highlighted=null,openedRow=null;
  const closeOther=row=>{
   if(openedRow&&openedRow!==row)openedRow.close();
   openedRow=row;
  };
  for(const item of items){
   const row=make("div","tm-notification-swipe");
   const remove=make("button","tm-notification-delete");
   remove.type="button";remove.setAttribute("aria-label",t("Eliminar notificação","Delete notification"));
   const svg=document.createElementNS("http://www.w3.org/2000/svg","svg");
   svg.setAttribute("viewBox","0 0 24 24");svg.setAttribute("width","22");svg.setAttribute("height","22");
   svg.setAttribute("fill","none");svg.setAttribute("stroke","currentColor");
   svg.setAttribute("stroke-width","1.8");svg.setAttribute("stroke-linecap","round");svg.setAttribute("stroke-linejoin","round");
   svg.setAttribute("aria-hidden","true");
   const path=document.createElementNS("http://www.w3.org/2000/svg","path");
   path.setAttribute("d","M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v5M14 11v5");
   svg.append(path);remove.append(svg);
   const card=make("article","tm-notification-item");
   const button=make("button","tm-notification-open");
   button.type="button";button.setAttribute("aria-expanded","false");button.setAttribute("aria-keyshortcuts","ArrowLeft");
   const copy=make("span","tm-notification-copy");
   card.classList.toggle("is-unread",!item.read_at);
   copy.append(make("strong","",item.title),make("span","tm-notification-body",item.body),make("small","",new Date(item.created_at*1000).toLocaleDateString(language()==="en"?"en-GB":language()==="es"?"es-ES":"pt-PT")));
   const dot=make("span","tm-notification-unread");
   dot.hidden=!!item.read_at;dot.setAttribute("aria-label",t("Por ler","Unread"));
   const arrow=make("span","tm-notification-arrow","›");arrow.setAttribute("aria-hidden","true");
   button.append(copy,dot,arrow);
   const detail=make("div","tm-notification-detail");detail.hidden=true;
   const revealWidth=66;
   let open=false,gesture=null,skipClickUntil=0,deleting=false;
   const position=(x,dragging=false)=>{
    card.classList.toggle("is-dragging",dragging);
    card.style.transform=x?"translateX("+x+"px)":"";
   };
   const setOpen=value=>{
    open=value;
    if(value)closeOther(controller);
    position(value?-revealWidth:0);
    row.classList.toggle("is-revealed",value);
    remove.tabIndex=value?0:-1;
    remove.setAttribute("aria-hidden",String(!value));
   };
   const controller={close:()=>setOpen(false)};
   setOpen(false);
   card.addEventListener("pointerdown",event=>{
    if(deleting||event.pointerType==="mouse"||!event.isPrimary||event.clientX<25||event.target.closest(".tm-notification-detail"))return;
    gesture={id:event.pointerId,x:event.clientX,y:event.clientY,axis:null,base:open?-revealWidth:0,dx:0};
   });
   card.addEventListener("pointermove",event=>{
    if(!gesture||gesture.id!==event.pointerId)return;
    const dx=event.clientX-gesture.x,dy=event.clientY-gesture.y;
    if(!gesture.axis){
     if(Math.max(Math.abs(dx),Math.abs(dy))<10)return;
     if(Math.abs(dx)<=Math.abs(dy)*1.35){gesture=null;return;}
     if(!open&&dx>0){gesture=null;return;}
     gesture.axis="x";
     // Touch pointers already have implicit capture on their original target.
     closeOther(controller);
     row.classList.add("is-revealed");
    }
    gesture.dx=dx;
    position(Math.max(-revealWidth,Math.min(0,gesture.base+dx)),true);
   });
   const finish=(event,cancelled=false)=>{
    if(!gesture||gesture.id!==event.pointerId)return;
    const g=gesture;gesture=null;
    if(g.axis==="x"){
     skipClickUntil=Date.now()+500;
     setOpen(cancelled?open:(open?g.dx<28:g.dx<=-30));
    }
   };
   card.addEventListener("pointerup",event=>finish(event));
   card.addEventListener("pointercancel",event=>finish(event,true));
   card.addEventListener("lostpointercapture",event=>finish(event,true));
   // Keyboard/accessibility fallback, without a permanent extra visual control.
   button.addEventListener("keydown",event=>{
    if(event.key==="ArrowLeft"){event.preventDefault();setOpen(true);remove.focus();}
    else if(event.key==="Escape"||event.key==="ArrowRight"){event.preventDefault();setOpen(false);}
   });
   remove.addEventListener("keydown",event=>{
    if(event.key==="Escape"||event.key==="ArrowRight"){event.preventDefault();setOpen(false);button.focus();}
   });
   remove.onclick=async()=>{
    if(!valid()||!open||deleting)return;
    deleting=true;remove.disabled=true;button.disabled=true;
    try{
     const response=await request("/api/v2/notifications/open","POST",{action:"dismiss",id:item.id});
     if(!valid())return;
     accept(response);sync();
     if(openedRow===controller)openedRow=null;
     await mount({container,request,language,active,navigate});
    }catch(_){
     if(valid())root.prepend(make("p","tm-notification-status",t("Não foi possível eliminar a notificação. Tenta novamente.","Unable to delete the notification. Try again.")));
    }finally{deleting=false;remove.disabled=false;button.disabled=false;}
   };
   button.onclick=async()=>{
    if(!valid()||deleting||Date.now()<skipClickUntil)return;
    if(open){setOpen(false);return;}
    if(openedRow){openedRow.close();openedRow=null;}
    if(!detail.hidden){detail.hidden=true;button.setAttribute("aria-expanded","false");return;}
    card.classList.remove("is-push-target");
    button.disabled=true;
    try{
     const response=await request("/api/v2/notifications/open","POST",{id:item.id});
     if(!valid())return;
     accept(response);sync();dot.hidden=true;card.classList.remove("is-unread");
     if(response.destination&&navigate&&await navigate(response.destination))return;
     if(!valid())return;
     detail.replaceChildren();
    if(response.destination&&navigate){
     const go=make("button","tm-notification-destination",t("Abrir conteúdo","Open content"));
     go.type="button";
     go.onclick=async()=>{
      if(!valid())return;
      go.disabled=true;
      try{await navigate(response.destination);}catch(_){if(valid())detail.append(make("p","",fail()));}
      finally{go.disabled=false;}
     };
     detail.append(go);
    }
     detail.hidden=false;dot.hidden=true;button.setAttribute("aria-expanded","true");
    }catch(_){
     if(valid()){detail.replaceChildren(make("p","",fail()));detail.hidden=false;button.setAttribute("aria-expanded","true");}
    }finally{button.disabled=false;}
   };
   card.append(button,detail);row.append(remove,card);list.append(row);
   if(item.id===initialId){card.classList.add("is-push-target");highlighted=card;}
  }
  if(highlighted){
   requestAnimationFrame(()=>{
    if(!valid()||!highlighted.isConnected)return;
    highlighted.scrollIntoView({block:"center",behavior:"auto"});
    setTimeout(()=>highlighted.classList.remove("is-push-target"),6000);
   });
  }
 }
 function clear(container){
  if(!container)return;
  container.querySelector(".tm-notification-inbox")?.remove();
  const original=container.querySelector(".profile-notifications-empty");
  if(original)original.hidden=false;
 }
 function pendingId(){
  const url=new URL(location.href);
  const id=url.searchParams.get("notification");
  return /^[a-f0-9]{32}$/.test(id||"")?id:null;
 }
 function consumePendingId(){
  const id=pendingId();if(!id)return null;
  const url=new URL(location.href);url.searchParams.delete("notification");
  history.replaceState(history.state,"",url.pathname+url.search+url.hash);
  return id;
 }
 return {mount,clear,pendingId,consumePendingId,start,reset,refresh,paint,accept};
})();
