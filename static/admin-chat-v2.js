"use strict";
/* Progressive enhancement for Chef ↔ team chat. A disabled API leaves the
   existing approved Dashboard placeholder completely unchanged. */
(()=>{
 const card=document.getElementById("tm-db-chat-drawer");
 const trigger=document.getElementById("tm-db-chat-open"),badge=document.getElementById("tm-db-chat-unread");
 const placeholder=card?.querySelector(".tm-db-chat-placeholder");
 const workspace=document.getElementById("admin-workspace");
 if(!card||!placeholder||!workspace||!trigger||!badge)return;
 const side=card.parentElement,sideCards=document.getElementById("tm-db-side-cards");
 const desktop=window.matchMedia("(min-width:1121px)");
 const cardClose=document.getElementById("tm-db-chat-close");
 const setSideOpen=open=>{
  side.classList.toggle("is-chat-open",open&&desktop.matches);
  sideCards.inert=open&&desktop.matches;
  trigger.setAttribute("aria-expanded",String(open));
 };
 function openInbox(){
  if(card.open)return;
  if(desktop.matches)card.show();else card.showModal();
  setSideOpen(true);refresh();
 }
 function closeInbox(){
  if(dialog.open)dialog.close();
  if(card.open)card.close();
  setSideOpen(false);
 }
 trigger.addEventListener("click",()=>card.open?closeInbox():openInbox());
 cardClose.addEventListener("click",closeInbox);
 card.addEventListener("close",()=>{if(!card.open){setSideOpen(false);if(active())trigger.focus({preventScroll:true});}});
 card.addEventListener("cancel",event=>{event.preventDefault();closeInbox();});
 card.addEventListener("click",e=>{if(!desktop.matches&&e.target===card){const r=card.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)closeInbox();}});
 desktop.addEventListener("change",()=>{if(card.open)closeInbox();});
 const make=(tag,cls,txt)=>{
  const n=document.createElement(tag);
  if(cls)n.className=cls;
  if(txt!==undefined)n.textContent=txt;
  return n;
 };
 const list=make("div","tm-chat-inbox");
 list.hidden=true;
 const inboxFeedback=make("p","tm-chat-inbox-feedback");
 inboxFeedback.setAttribute("role","status");
 card.append(list,inboxFeedback);
 const dialog=make("dialog","tm-chat-dialog");
 dialog.setAttribute("aria-labelledby","tm-chat-dialog-title");
 const header=make("div","tm-chat-dialog-header");
 const title=make("h2","","Mensagens");
 title.id="tm-chat-dialog-title";title.tabIndex=-1;title.setAttribute("autofocus","");
 const close=make("button","tm-chat-close");
 close.append(cardClose.querySelector("svg").cloneNode(true));
 close.type="button";close.setAttribute("aria-label","Fechar mensagens");
 header.append(title,close);
 const thread=make("div","tm-chat-thread");
 thread.setAttribute("role","log");thread.setAttribute("aria-live","polite");
 const form=make("form","tm-chat-compose");
 const textarea=make("textarea");
 textarea.rows=2;textarea.maxLength=2000;
 textarea.placeholder="Escreve uma mensagem…";
 textarea.setAttribute("aria-label","Mensagem para o Chef");
 const send=make("button","","↑");send.type="submit";
 send.setAttribute("aria-label","Enviar mensagem");send.disabled=true;
 form.append(textarea,send);
 const feedback=make("p","tm-chat-feedback");
 feedback.setAttribute("role","status");
 dialog.append(header,thread,form,feedback);
 document.body.append(dialog);
 let actor=null,csrf="",selected=null,disabled=false,loading=false;
 let recent=[],draftKey=null;
 let refreshQueued=false;
 const active=()=>!workspace.hidden && !document.hidden;
 async function json(path,method="GET",body){
  const response=await fetch(path,{method,credentials:"same-origin",
   headers:{"Accept":"application/json",...(method!=="GET"?{"Content-Type":"application/json","X-CSRF-Token":csrf}:{})},
   ...(body!==undefined?{body:JSON.stringify(body)}:{})});
  if(!response.ok){const error=new Error("chat_"+response.status);error.status=response.status;throw error;}
  return response.json();
 }
 function showError(text){feedback.textContent=text;}
 async function session(){
  const data=await json("/api/me");
  if(!data.user || data.user.role!=="admin")return false;
  actor=data.user;csrf=data.csrf||"";return true;
 }
 function conversationRow(item,pending){
  const row=make("button","tm-db-event tm-db-form-answer tm-chat-inbox-row");
  row.type="button";
  const chef=item.chef_name||"Chef";
  const unread=Math.max(0,Number(item.unread_count)||0);
  const icon=make("span","tm-db-form-icon");
  icon.setAttribute("aria-hidden","true");
  const svg=document.createElementNS("http://www.w3.org/2000/svg","svg");
  svg.setAttribute("viewBox","0 0 24 24");svg.setAttribute("fill","none");
  svg.setAttribute("stroke","currentColor");svg.setAttribute("stroke-width","1.5");
  svg.setAttribute("stroke-linecap","round");svg.setAttribute("stroke-linejoin","round");
  svg.setAttribute("class","tm-hugeicon");
  for(const p of trigger.querySelectorAll("svg path"))svg.append(p.cloneNode(true));
  icon.append(svg);
  const details=make("span","tm-db-form-details");
  details.append(make("span","tm-db-form-player",chef));
  if(item.athlete_name)details.append(make("small","tm-db-form-sub",item.athlete_name));
  if(pending)details.append(make("small","tm-db-form-sub","Por atribuir"));
  row.append(icon,details);
  if(unread){
   const marker=make("span","tm-chat-unread",String(unread));
   marker.setAttribute("aria-hidden","true");row.append(marker);
  }
  row.setAttribute("aria-label",chef+(item.athlete_name?" · "+item.athlete_name:"")+(unread?" · "+unread+(unread===1?" mensagem por ler":" mensagens por ler"):""));
  row.addEventListener("click",async()=>{
   row.disabled=true;
   try{
    if(pending){
     await json("/api/v2/admin/chat/assign","POST",{conversation_id:item.id,staff_id:actor.id});
    }else{
     await json("/api/v2/admin/chat/open","POST",{conversation_id:item.id});
    }
    await openThread(item);
   }catch(_e){
    inboxFeedback.textContent="Não foi possível abrir esta conversa.";
   }finally{row.disabled=false;}
  });
  return row;
 }
 function paint(data){
  recent=data.assigned||[];
  inboxFeedback.textContent="";
  list.replaceChildren();
  const owned=make("div","tm-chat-inbox-rows");
  if(!recent.length)owned.append(make("p","tm-chat-empty","Sem conversas."));
  for(const item of recent)owned.append(conversationRow(item,false));
  list.append(owned);
  if(data.pending?.length){
   const caption=make("p","tm-chat-inbox-subtitle","Conversas por atribuir");
   list.append(caption);
   const pendingList=make("div","tm-chat-inbox-rows");
   for(const item of data.pending.slice(0,12))pendingList.append(conversationRow(item,true));
   list.append(pendingList);
  }
  list.hidden=false;placeholder.hidden=true;trigger.hidden=false;remember(true);
  const count=[...recent,...(data.pending||[])].reduce((n,item)=>n+Math.max(0,Number(item.unread_count)||0),0);
  badge.hidden=count===0;badge.textContent=count>99?"99+":String(count);
  trigger.setAttribute("aria-label",count?"Mensagens · "+count+" por ler":"Mensagens");
 }
 // O botão aparece logo (como o do chef) quando o chat já respondeu antes neste navegador;
 // só se esconde se a API disser que o chat não está disponível.
 const KNOWN="tm-admin-chat-on";
 const known=()=>{try{return localStorage.getItem(KNOWN)==="1";}catch(_e){return false;}};
 const remember=on=>{try{on?localStorage.setItem(KNOWN,"1"):localStorage.removeItem(KNOWN);}catch(_e){}};
 async function refresh(){
  if(!active()||disabled)return;
  if(known())trigger.hidden=false;
  if(loading){refreshQueued=true;return;}
  loading=true;
  try{
   if(!await session())return;
   const scope=window.tmDashboardClientScope?.()||"mine";
   const data=await json("/api/v2/admin/chat?scope="+scope);
   if(scope===(window.tmDashboardClientScope?.()||"mine"))paint(data);
   else refreshQueued=true;
  }catch(error){
   if(error.status===404){disabled=true;remember(false);trigger.hidden=true;list.hidden=true;placeholder.hidden=false;}
   else if(error.status===401||error.status===403){
    trigger.hidden=true;list.hidden=true;placeholder.hidden=false;
   }else if(!list.hidden){inboxFeedback.textContent="Não foi possível atualizar o chat.";}
  }finally{loading=false;if(refreshQueued){refreshQueued=false;refresh();}}
 }
 async function updateThread(){
  if(!selected||!dialog.open)return;
  const conversation=selected;
  const result=await json("/api/v2/admin/chat/messages?conversation_id="+encodeURIComponent(conversation.id));
  if(selected!==conversation||!dialog.open)return;
  thread.replaceChildren();
  for(const msg of result.messages||[]){
   const mine=msg.author_id===actor.id;
   const article=make("article","tm-chat-bubble "+(mine?"is-mine":"is-chef"));
   const label=make("small","",mine?"Equipa The Mile":selected.chef_name||"Chef");
   article.append(label,make("p","",msg.body));
   thread.append(article);
  }
  thread.scrollTop=thread.scrollHeight;
  const last=(result.messages||[]).at(-1);
  // Read cursor follows the newest displayed message, including our own reply:
  // earlier incoming messages must not remain falsely unread.
  if(last){
   await json("/api/v2/admin/chat/read","POST",
    {conversation_id:conversation.id,message_id:last.id});
  }
 }
 async function openThread(item){
  selected=item;title.textContent="Mensagens · "+(item.chef_name||"Chef");
  textarea.value="";draftKey=null;send.disabled=true;showError("");
  if(desktop.matches&&card.open){
   card.append(dialog);card.classList.add("is-thread-open");dialog.classList.add("is-inline-thread");
   dialog.show();
  }else{document.body.append(dialog);dialog.classList.remove("is-inline-thread");dialog.showModal();}
  try{await updateThread();}catch(_e){showError("Não foi possível carregar as mensagens.");}
 }
 close.addEventListener("click",()=>dialog.close());
 dialog.addEventListener("click",event=>{if(!desktop.matches&&event.target===dialog)dialog.close();});
 dialog.addEventListener("close",()=>{selected=null;thread.replaceChildren();textarea.value="";draftKey=null;showError("");card.classList.remove("is-thread-open");dialog.classList.remove("is-inline-thread");document.body.append(dialog);if(card.open)cardClose.focus({preventScroll:true});refresh();});
 textarea.addEventListener("input",()=>{draftKey=null;send.disabled=!textarea.value.trim();});
 textarea.addEventListener("keydown",event=>{
  if(event.key==="Enter"&&!event.shiftKey&&!event.isComposing){
   event.preventDefault();if(!send.disabled)form.requestSubmit();
  }
 });
 form.addEventListener("submit",async event=>{
  event.preventDefault();
  if(!selected||!textarea.value.trim())return;
  const content=textarea.value.trim();
  // Keep the idempotency key on transport failures, so retries cannot
  // duplicate a message that was committed but whose response was lost.
  const key=draftKey||(typeof crypto!=="undefined"&&crypto.randomUUID?crypto.randomUUID():
   "ui-"+Date.now()+"-"+Math.random().toString(36).slice(2));
  draftKey=key;
  send.disabled=true;showError("");
  try{
   await json("/api/v2/admin/chat/messages","POST",
    {conversation_id:selected.id,body:content,client_key:key});
   textarea.value="";draftKey=null;await updateThread();
  }catch(_e){showError("Não foi possível enviar. A mensagem continua no campo.");}
  finally{send.disabled=!textarea.value.trim();}
 });
 const observer=new MutationObserver(()=>{if(active())refresh();});
 observer.observe(workspace,{attributes:true,attributeFilter:["hidden"]});
 new MutationObserver(()=>{if(workspace.hidden){trigger.hidden=true;badge.hidden=true;closeInbox();disabled=false;}}).observe(workspace,{attributes:true,attributeFilter:["hidden"]});
 new MutationObserver(()=>{if(document.getElementById("tm-dashboard").hidden&&card.open)closeInbox();}).observe(document.getElementById("tm-dashboard"),{attributes:true,attributeFilter:["hidden"]});
 document.addEventListener("visibilitychange",()=>{if(active())refresh();});
 document.addEventListener("tm:client-scope-changed",()=>refresh());
 document.addEventListener("tm:care-team-updated",()=>refresh());
 window.setInterval(()=>{
  if(dialog.open&&selected&&active())updateThread().catch(()=>{});
  else refresh();
 },30000);
 refresh();
})();
