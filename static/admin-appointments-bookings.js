"use strict";
/* The Mile — internal bookings (phase 4.1).
   Manual backoffice entries (no payment); paid site bookings come from Shopify.
*/
(()=>{
 const $=id=>document.getElementById(id);
 const endpoint="/api/v2/admin/appointments";
 // Nome na agenda: quem vem à consulta (pode não ser quem marcou ou pagou).
 const shownName=item=>item?.display_name||item?.customer_name||"";
 let rulesVersion=0;
 // The Dashboard can request this existing modal, never a parallel booking flow.
 let quickAddPending=new URLSearchParams(window.location.search).get("new")==="1";
 // «Marcar consulta» a partir de um cliente (Clientes): a marcação fica ligada ao perfil dele.
 let linkClientPending=new URLSearchParams(window.location.search).get("client")||"";
 if(linkClientPending)quickAddPending=true;
 let linkedClient=null;
 function showLinkedClient(){
  let line=$("tm-appt-booking-client");
  const nameField=$("tm-appt-booking-name")?.closest(".tm-appt-nb-client")||$("tm-appt-booking-name")?.closest("label");
  if(!line&&nameField){
   line=make("p","tm-appt-form-hint tm-appt-booking-client");line.id="tm-appt-booking-client";
   nameField.before(line);
  }
  if(!line)return;
  line.replaceChildren();
  line.hidden=!linkedClient;
  if(!linkedClient)return;
  line.append(make("span","","Marcação para "),make("strong","",linkedClient.name),make("span","",". Fica ligada ao perfil deste cliente. "));
  const unlink=make("button","tm-appt-link-button","Não ligar");unlink.type="button";
  unlink.addEventListener("click",()=>{linkedClient=null;showLinkedClient();});
  line.append(unlink);
 }
 async function prefillLinkedClient(id){
  const res=await fetch("/api/v2/admin/consult-clients/"+encodeURIComponent(id),{credentials:"same-origin",cache:"no-store"});
  const data=await res.json().catch(()=>({}));
  if(!res.ok)throw Error("Não foi possível carregar o cliente.");
  linkedClient={id:data.id,name:data.name};
  $("tm-appt-booking-name").value=data.name||"";
  $("tm-appt-booking-email").value=data.email||"";
  $("tm-appt-booking-phone").value=data.phone||"";
  showLinkedClient();
 }
 const state={catalog:{services:[],professionals:[]},bookings:[],editing:null,csrf:null,rangeSequence:0,agendaSequence:0,slotSequence:0,monthSequence:0,month:"",monthDays:new Map(),selectedDate:"",selectedStart:"",visibleSlots:[]};
 const lisbon=new Intl.DateTimeFormat("en-GB",{timeZone:"Europe/Lisbon",day:"2-digit",month:"2-digit",year:"numeric"});
 const dayFmt=new Intl.DateTimeFormat("pt-PT",{timeZone:"UTC",weekday:"short",day:"numeric",month:"short",year:"numeric"});
 const make=(tag,className,text)=>{const node=document.createElement(tag);if(className)node.className=className;if(text!==undefined)node.textContent=String(text);return node;};
 function isoToday(){
  const parts=Object.fromEntries(lisbon.formatToParts(new Date()).map(p=>[p.type,p.value]));
  return parts.year+"-"+parts.month+"-"+parts.day;
 }
 function shift(iso,delta){const d=new Date(iso+"T12:00:00Z");d.setUTCDate(d.getUTCDate()+delta);return d.toISOString().slice(0,10);}
 function dateLabel(iso){return dayFmt.format(new Date(iso+"T12:00:00Z"));}
 function addOption(select,value,label){const option=make("option","",label);option.value=value;select.append(option);}
 function populate(select,entries,initialLabel,current){
  select.replaceChildren();
  if(initialLabel!==null)addOption(select,"",initialLabel);
  for(const [value,label] of entries)addOption(select,value,label);
  if(current!==undefined&&[...select.options].some(o=>o.value===current))select.value=current;
 }
 function feedback(message,isError=false){
  const node=$("tm-appt-bookings-feedback");
  node.textContent=message||"";node.classList.toggle("is-error",isError);
 }
 const errors={
  shopify_registration_not_ready:"Falta concluir a configuração Shopify da The Mile Booking no Render.",
  shopify_registration_auth_failed:"A Shopify recusou a autenticação da aplicação. Confirma o Client Secret no Render.",
  shopify_registration_graphql_failed:"A Shopify não permitiu consultar as subscrições desta aplicação.",
  shopify_registration_rejected:"A Shopify não aceitou o webhook. Verifica as permissões e a instalação da aplicação.",
  shopify_registration_unavailable:"Não foi possível contactar a Shopify neste momento.",
  invalid_customer_name:"Indica o nome completo do cliente.",invalid_display_name:"O nome deve ter entre 2 e 140 caracteres.",
  invalid_customer_email:"Confirma o email do cliente.",
  invalid_customer_phone:"Confirma o telefone do cliente.",
  invalid_professional:"Seleciona um profissional.",
  invalid_service:"Seleciona um serviço.",
  service_not_found:"O serviço já não existe.",
  professional_not_found:"O profissional já não existe.",
  invalid_mode:"Seleciona o formato.",
  invalid_date:"Data inválida.",
  invalid_time:"Hora inválida.",
  invalid_interval:"A consulta não pode terminar depois da meia-noite.",
  invalid_dst_window:"Este horário não é válido na mudança de hora.",
  start_not_on_quarter:"Seleciona um horário múltiplo de 15 minutos.",
  start_not_on_interval:"O horário de início não respeita o intervalo configurado (fora do horário: de 5 em 5 minutos).",
  event_overlap:"Coincide com um evento interno desta profissional.",
  note_too_long:"A nota pode ter até 2000 caracteres.",
  booking_has_session:"Esta marcação já tem registo de consulta: não pode ser eliminada. Cancela-a em vez disso.",
  invalid_booking_rules:"Seleciona valores válidos para as regras de agendamento.",
  stale_booking_rules:"Estas regras foram alteradas noutra sessão. Atualiza os valores e volta a guardar.",
  start_must_be_future:"A consulta tem de começar depois da hora atual.",
  outside_booking_window:"Esta data está fora do período aberto para marcações (regra «Marcar até»).",
  min_notice:"Fica abaixo da antecedência mínima. Para marcar na mesma, ativa «Fora do horário aberto».",
  outside_availability:"A consulta não cabe num período disponível publicado.",
  service_not_available:"O serviço ou formato não está ativo para este profissional.",
  blocked_period:"O horário coincide com um bloqueio manual.",
  booking_overlap:"Já existe uma marcação interna sobreposta para este profissional.",
  stale_booking:"Esta marcação foi alterada por outra pessoa. Atualiza a lista e tenta novamente.",
  booking_cancelled:"Esta marcação já está cancelada.",
  booking_not_found:"A marcação não foi encontrada.",
  invalid_range:"O intervalo máximo de pesquisa é de 93 dias.",
  google_busy:"O Google Calendar indica que este período já está ocupado.",
  google_unavailable:"Não foi possível verificar a agenda Google. A marcação não foi gravada para evitar sobreposições.",
  google_needs_reconnection:"A ligação Google precisa de nova autorização. Não foi possível confirmar a vaga.",
  google_not_configured:"A ligação Google precisa de configuração no servidor antes de disponibilizar horários.",
  invalid_month:"Mês inválido.",
  invalid_booking_id:"Esta marcação já não pode ser editada.",
  invalid_status:"O estado selecionado é inválido."
 };
 async function api(path,method="GET",body){
  const headers={Accept:"application/json"};
  if(method!=="GET"){
   if(!state.csrf){
    const result=await fetch("/api/me",{credentials:"same-origin",cache:"no-store",headers:{Accept:"application/json"}});
    if(!result.ok)throw Error("Sessão expirada. Entra novamente.");
    const data=await result.json();
    if(data.user?.role!=="admin"&&!window.tmStaffAgenda)throw Error("Acesso reservado ao backoffice.");
    state.csrf=data.csrf;
   }
   headers["X-CSRF-Token"]=state.csrf;
   headers["Content-Type"]="application/json";
  }
  const response=await fetch(endpoint+path,{credentials:"same-origin",cache:"no-store",method,headers,...(body===undefined?{}:{body:JSON.stringify(body)})});
  const data=await response.json().catch(()=>({}));
  if(!response.ok)throw Error(errors[data.error]||(response.status===401?"A sessão expirou.":"Não foi possível concluir a operação."));
  return data;
 }
 function catalogChanged(data){
  if(!data||!Array.isArray(data.professionals)||!Array.isArray(data.services))return;
  state.catalog=data;window.TMProColors?.set(data.professionals);
  const p=$("tm-appt-bookings-professional"),s=$("tm-appt-bookings-service");
  populate(p,data.professionals.map(x=>[x.id,x.name]),"Todas",p.value);
  populate(s,data.services.map(x=>[x.id,x.name]),"Todos",s.value);
  refreshBookings().catch(error=>feedback(error.message,true));
  if(quickAddPending&&state.catalog.professionals.length&&state.catalog.services.length){
   quickAddPending=false;
   openForm();
   if(linkClientPending&&$("tm-appt-booking-dialog").open){
    const id=linkClientPending;linkClientPending="";
    prefillLinkedClient(id).catch(error=>{$("tm-appt-booking-error").textContent=error.message;});
   }
   if($("tm-appt-booking-dialog").open){
    // Consume the navigation instruction so refreshing does not reopen the modal.
    const url=new URL(window.location.href);
    url.searchParams.delete("new");
    url.searchParams.delete("client");
    window.history.replaceState(null,"",url.pathname+url.search+url.hash);
   }
  }
 }
 document.addEventListener("tm:appointments-catalog",event=>catalogChanged(event.detail));
 function professionalColorClass(name){return window.TMProColors?window.TMProColors.cls(name):"";}

 // ===== Marcações e Agenda (04/12/2026): estados, confirmação e ações =====
 const mode=item=>item.mode==="online"?"Online":"Presencial";
 const shortService=name=>String(name||"").replace(/^Consulta de /,"");
 function statusOf(item){
  if(item.status==="cancelled")return {key:"cancelled",label:"Cancelada"};
  if(item.no_show)return {key:"no-show",label:"Faltou"};
  return item.confirmed?{key:"confirmed",label:"Confirmada"}:{key:"pending",label:"Por confirmar"};
 }
 function confirmedBy(item){
  if(!item.confirmed)return "";
  return item.confirmation_method==="client"?"pelo cliente":"pela equipa";
 }
 function personDot(name){const dot=make("span","tm-appt-person-dot "+professionalColorClass(name));dot.setAttribute("aria-hidden","true");return dot;}
 function statusChip(item){const st=statusOf(item);return make("span","tm-appt-state is-"+st.key,st.label);}
 function payChip(item){
  const paid=item.source==="shopify";
  const chip=make("span","tm-appt-pay"+(paid?" is-paid":""),paid?"Paga no site":"Sem pagamento");
  if(paid&&item.shopify_order_id)chip.title="Encomenda "+item.shopify_order_id;
  return chip;
 }
 function confirmButton(item,label="Confirmar"){
  const button=make("button","tm-appt-confirm-button",label);button.type="button";
  button.addEventListener("click",event=>{event.stopPropagation();toggleConfirmation(item,button);});
  return button;
 }
 function menuItems(item){
  const items=[],active=item.status!=="cancelled",paid=item.source==="shopify";
  if(active){
   items.push([paid?"Reagendar":"Reagendar ou editar",()=>openForm(item)]);
   items.push([item.note?"Editar nota":"Adicionar nota",()=>openNote(item)]);
   if(item.confirmed)items.push(["Anular confirmação",()=>toggleConfirmation(item)]);
   items.push(["Cancelar marcação",()=>cancelBooking(item),true]);
  }
  // Eliminar: só marcações do backoffice (sem pagamento), canceladas ou não.
  if(!paid&&!isStaff())items.push(["Eliminar",()=>deleteBooking(item),true]);
  return items;
 }
 let openMenu=null;
 function closeMenu(){if(!openMenu)return;openMenu.menu.remove();openMenu.button.setAttribute("aria-expanded","false");openMenu=null;}
 document.addEventListener("click",event=>{if(openMenu&&!openMenu.menu.contains(event.target)&&event.target!==openMenu.button)closeMenu();});
 document.addEventListener("keydown",event=>{if(event.key==="Escape")closeMenu();});
 window.addEventListener("scroll",closeMenu,true);
 function moreButton(item){
  const button=make("button","tm-row-more","⋯");button.type="button";
  button.setAttribute("aria-label","Ações da marcação de "+shownName(item));
  button.setAttribute("aria-haspopup","menu");button.setAttribute("aria-expanded","false");
  button.addEventListener("click",event=>{
   event.stopPropagation();
   if(openMenu&&openMenu.button===button){closeMenu();return;}
   closeMenu();
   const menu=make("div","tm-row-menu");menu.setAttribute("role","menu");
   for(const [label,run,danger] of menuItems(item)){
    const entry=make("button","tm-row-menu-item"+(danger?" is-danger":""),label);entry.type="button";entry.setAttribute("role","menuitem");
    entry.addEventListener("click",ev=>{ev.stopPropagation();closeMenu();run();});
    menu.append(entry);
   }
   document.body.append(menu);
   const r=button.getBoundingClientRect(),w=menu.offsetWidth,h=menu.offsetHeight;
   menu.style.left=Math.min(innerWidth-w-8,Math.max(8,r.right-w))+"px";
   menu.style.top=(r.bottom+6+h>innerHeight-8?Math.max(8,r.top-h-6):r.bottom+6)+"px";
   button.setAttribute("aria-expanded","true");openMenu={menu,button};
   menu.querySelector("button")?.focus();
  });
  return button;
 }
 // Linha da lista «Marcações».
 const shortDate=iso=>{const t=new Intl.DateTimeFormat("pt-PT",{timeZone:"UTC",weekday:"short",day:"numeric",month:"short"}).format(new Date(iso+"T12:00:00Z"));return t.replace(/\./g,"").replace(/,/g,"");};
 function bookingLine(item){
  const row=make("article","tm-appt-mrow"+(item.status==="cancelled"?" is-cancelled":"")+(item.date===isoToday()?" is-today":""));
  row.append(make("span","tm-appt-mrow-date",item.date.split("-").reverse().join("/")));
  row.append(make("strong","tm-appt-mrow-time",item.start+"–"+item.end));
  const who=make("div","tm-appt-mrow-who");
  who.append(make("span","tm-appt-mrow-name",shownName(item)));
  const contacts=[item.customer_email,item.customer_phone].filter(Boolean);
  if(contacts.length)who.append(make("small","",contacts.join(" · ")));
  if(item.note){const n=make("small","tm-appt-note-line",item.note);n.title=item.note;who.append(n);}
  const what=make("div","tm-appt-mrow-what");
  what.append(make("span","",shortService(item.service_name)+" · "+mode(item)));
  const prof=make("small","");prof.append(personDot(item.professional_name),document.createTextNode(item.professional_name));what.append(prof);
  const state=make("div","tm-appt-mrow-state");
  const line=make("div","tm-appt-mrow-stateline");line.append(statusChip(item));
  if(item.status!=="cancelled"&&!item.confirmed)line.append(confirmButton(item));
  state.append(line);
  const by=confirmedBy(item);if(by)state.append(make("small","",by));
  row.append(who,what,payChip(item),state,moreButton(item));
  return row;
 }
 const listState={quick:"next",items:[]};
 function quickRange(){
  const today=isoToday();
  if(listState.quick==="cancelled")return {from:shift(today,-30),to:shift(today,listAhead()),status:"cancelled"};
  if(listState.quick==="all")return {from:$("tm-appt-bookings-from").value,to:$("tm-appt-bookings-to").value,status:"all"};
  return {from:today,to:shift(today,listAhead()),status:"scheduled"};
 }
 function renderList(){
  const list=$("tm-appt-bookings-list");list.replaceChildren();
  const term=($("tm-appt-bookings-search")?.value||"").trim().toLowerCase();
  const now=isoToday();
  let items=listState.items;
  if(listState.quick==="pending")items=items.filter(x=>x.status!=="cancelled"&&!x.confirmed);
  if(term)items=items.filter(x=>[x.display_name,x.customer_name,x.customer_email,x.customer_phone].join(" ").toLowerCase().includes(term));
  $("tm-appt-bookings-count").textContent=items.length===1?"1 marcação":items.length+" marcações";
  if(!items.length){list.append(make("p","tm-appt-booking-empty","Sem marcações neste filtro."));return;}
  const head=make("div","tm-appt-mrow tm-appt-mrow-head");head.setAttribute("aria-hidden","true");
  for(const label of ["Data","Horário","Cliente","Serviço e profissional","Pagamento","Estado",""])head.append(make("span","",label));
  list.append(head);
  for(const item of items)list.append(bookingLine(item));
 }
 async function loadList(){
  const sequence=++state.rangeSequence;
  const range=quickRange();
  $("tm-appt-bookings-range").hidden=listState.quick!=="all";
  if(!range.from||!range.to)return;
  const params=new URLSearchParams(range);
  if($("tm-appt-bookings-professional").value)params.set("professional_id",$("tm-appt-bookings-professional").value);
  if($("tm-appt-bookings-service").value)params.set("service_id",$("tm-appt-bookings-service").value);
  let result;
  try{result=await api("/bookings?"+params);}
  catch(e){
   // 30/12/2026: se a lista ainda está a carregar e falha, o erro comum com «Tentar de novo».
   const list=$("tm-appt-bookings-list");
   if(sequence===state.rangeSequence&&list&&list.querySelector(":scope>.tm-loading")){
    const box=make("div","tm-load-error"),retry=make("button","tm-load-retry","Tentar de novo");retry.type="button";
    retry.addEventListener("click",()=>{list.replaceChildren(make("p","tm-appt-placeholder tm-loading","A carregar marcações…"));loadList().catch(()=>{});});
    box.append(make("span","","Não foi possível carregar as marcações."),retry);list.replaceChildren(box);
   }
   throw e;
  }
  if(sequence!==state.rangeSequence)return;
  state.bookings=listState.items=result.bookings||[];
  renderList();
  updateQuickCounts().catch(()=>{});
 }
 async function updateQuickCounts(){
  const today=isoToday(),base={};
  if($("tm-appt-bookings-professional").value)base.professional_id=$("tm-appt-bookings-professional").value;
  if($("tm-appt-bookings-service").value)base.service_id=$("tm-appt-bookings-service").value;
  const [next,cancelled]=await Promise.all([
   api("/bookings?"+new URLSearchParams({...base,from:today,to:shift(today,listAhead()),status:"scheduled"})),
   api("/bookings?"+new URLSearchParams({...base,from:shift(today,-30),to:shift(today,listAhead()),status:"cancelled"}))]);
  const counts={next:next.bookings.length,pending:next.bookings.filter(x=>!x.confirmed).length,cancelled:cancelled.bookings.length,all:""};
  for(const btn of document.querySelectorAll("#tm-appt-bookings-quick [data-quick]"))btn.querySelector("span").textContent=counts[btn.dataset.quick]===""?"":String(counts[btn.dataset.quick]);
 }
 function appointmentDisplayName(value){
  const parts=String(value||"").trim().split(/\s+/).filter(Boolean);
  return parts.length>1?parts[0]+" "+parts[parts.length-1]:(parts[0]||"Cliente");
 }
 function agendaDateLabel(iso){
  if(!iso)return "Hoje";
  const date=new Date(iso+"T12:00:00Z");
  const weekday=new Intl.DateTimeFormat("pt-PT",{timeZone:"UTC",weekday:"long"}).format(date);
  const month=new Intl.DateTimeFormat("pt-PT",{timeZone:"UTC",month:"long"}).format(date);
  return weekday.charAt(0).toUpperCase()+weekday.slice(1)+", "+date.getUTCDate()+" "+month+" "+date.getUTCFullYear();
 }
 function showAgendaError(message){
  const feed=$("tm-appt-agenda-list");
  if(feed)feed.replaceChildren(make("p","tm-appt-booking-empty",message));
 }
 const agendaState={person:"",items:[],selected:"",detail:null,people:[],view:"month",dates:[],events:[],eventsKey:"",pop:null,dayPeople:null,schedules:new Map(),panel:"open"};
 // 09/12/2026: a vista inicial (ex.: Semana) já foi escolhida antes deste script ouvir o aviso.
 if(window.tmAppointmentsRange){agendaState.view=window.tmAppointmentsRange.view||"month";agendaState.dates=window.tmAppointmentsRange.dates||[];}
 try{agendaState.panel=localStorage.getItem("tm-appt-day-panel")==="closed"?"closed":"open";}catch(_){}
 try{const saved=JSON.parse(localStorage.getItem("tm-appt-day-people")||"null");if(Array.isArray(saved))agendaState.dayPeople=saved;}catch(_){}
 function renderPeople(){
  const host=$("tm-appt-agenda-people");if(!host)return;
  const people=state.catalog.professionals.filter(p=>p.active);
  host.replaceChildren();
  if(people.length<2)return;
  if(agendaState.view==="day"){
   // Vista Dia: escolhem-se várias profissionais (ex.: só Juliana e Raquel).
   const chosen=dayPeopleIds();
   const all=people.every(p=>chosen.includes(p.id));
   const t=make("button","tm-appt-people-chip"+(all?" is-active":""));t.type="button";t.setAttribute("aria-pressed",String(all));t.textContent="Todas";
   t.addEventListener("click",()=>{setDayPeople(people.map(p=>p.id));});
   host.append(t);
   for(const p of people){
    const on=!all&&chosen.includes(p.id);
    const b=make("button","tm-appt-people-chip"+(on?" is-active":""));b.type="button";b.setAttribute("aria-pressed",String(chosen.includes(p.id)));
    b.append(personDot(p.name),document.createTextNode(p.name.split(/\s+/)[0]));
    b.addEventListener("click",()=>{
     // Com «Todas», carregar numa pessoa mostra só essa; depois junta ou tira pessoas.
     const next=all?[p.id]:chosen.includes(p.id)?chosen.filter(x=>x!==p.id):[...chosen,p.id];
     setDayPeople(next.length?next:people.map(x=>x.id));
    });
    host.append(b);
   }
   return;
  }
  for(const [id,label,name] of [["","Todas",""],...people.map(p=>[p.id,p.name.split(/\s+/)[0],p.name])]){
   const on=agendaState.person===id;
   const b=make("button","tm-appt-people-chip"+(on?" is-active":""));b.type="button";b.setAttribute("aria-pressed",String(on));
   if(name)b.append(personDot(name));
   b.append(document.createTextNode(label));
   b.addEventListener("click",()=>{agendaState.person=id;agendaState.detail=null;renderPeople();paintAgenda();});
   host.append(b);
  }
 }
 function agendaRow(item){
  const card=make("button","tm-appt-day-item"+(item.status==="cancelled"?" is-cancelled":""));card.type="button";
  const top=make("span","tm-appt-day-item-top");
  top.append(make("strong","",item.start+"–"+item.end+" · "+shownName(item)),statusChip(item));
  const what=make("span","tm-appt-day-item-what",shortService(item.service_name)+" · "+mode(item));
  const who=make("span","tm-appt-day-item-who");who.append(personDot(item.professional_name),document.createTextNode(item.professional_name));
  if(item.source==="shopify")who.append(make("span","tm-appt-day-item-paid"," · Paga no site"));
  card.append(top,what,who);
  if(item.note)card.append(make("span","tm-appt-day-item-note",item.note));
  card.addEventListener("click",()=>{agendaState.detail=item.source+":"+item.id;paintFeed();});
  return card;
 }
 // Em que coluna aparece um evento: quem ele bloqueia; sem bloqueios, todas — exceto um evento
 // «Só eu», que fica só na coluna de quem o marcou (10/12/2026).
 function eventInColumn(ev,pid){
  const blocks=ev.block_professional_ids||[];
  if(blocks.includes(pid))return true;
  if(ev.visibility==="private")return ev.owner_professional_id?ev.owner_professional_id===pid:!blocks.length;
  return !blocks.length;
 }
 function agendaDetail(item){
  const box=make("div","tm-appt-detail");
  const back=make("button","tm-appt-detail-back","‹ "+agendaDateLabel(item.date));back.type="button";
  back.addEventListener("click",()=>{agendaState.detail=null;paintFeed();});
  box.append(back,make("h3","",shownName(item)),make("p","tm-appt-detail-service",item.service_name));
  const chips=make("div","tm-appt-detail-chips");chips.append(statusChip(item),payChip(item));box.append(chips);
  const dl=make("dl","tm-appt-detail-facts");
  const fact=(k,v)=>{dl.append(make("dt","",k));const dd=make("dd","");if(v instanceof Node)dd.append(v);else dd.textContent=v;dl.append(dd);};
  fact("Quando",agendaDateLabel(item.date)+", "+item.start+"–"+item.end);
  const prof=make("span","tm-appt-detail-prof");prof.append(personDot(item.professional_name),document.createTextNode(item.professional_name));fact("Profissional",prof);
  fact("Formato",mode(item));
  {const nm=make("span","tm-appt-detail-name");nm.append(make("span","",shownName(item)));
   nm.append(factPencil("Alterar nome",()=>openName(item)));fact("Na agenda",nm);dl.lastChild.previousSibling.classList.add("is-action");}
  if(item.display_name)fact("Marcada por",item.customer_name);
  // Tipo de consulta (16/12/2026): corrigível aqui também (vista de telemóvel).
  if(item.status!=="cancelled"&&typeof item.first_visit==="boolean"){
   const tp=make("span","tm-appt-detail-name");tp.append(make("span","",(item.first_visit?"1.ª consulta":"Seguimento")+(item.first_visit_changed?" · corrigido":"")));
   const sw=factPencil("Alterar tipo de consulta",()=>switchVisitKind(item,sw,true));tp.append(sw);fact("Tipo",tp);dl.lastChild.previousSibling.classList.add("is-action");}
  if(missedLine(item))fact("Faltas",missedLine(item).replace(/^Faltou /,""));const contacts=[item.customer_email,item.customer_phone].filter(Boolean).join(" · ");if(contacts)fact("Contacto",contacts);
  if(item.source==="shopify"&&item.shopify_order_id)fact("Encomenda",item.shopify_order_id);
  box.append(dl);
  // Ficha da cliente na página Consultas (10/12/2026).
  if(item.status!=="cancelled"){const ficha=make("a","tm-appt-ficha-link","Abrir ficha da cliente ›");ficha.href="/admin-consultas?booking="+encodeURIComponent(item.source+":"+item.id);box.append(ficha);}
  // Nota interna (07/12/2026): à vista no detalhe, editável a qualquer momento.
  const note=make("section","tm-appt-detail-note");
  const noteHead=make("div","tm-appt-detail-note-head");
  noteHead.append(make("h4","","Nota"));
  const noteEdit=make("button","tm-appt-link-button",item.note?"Editar":"Adicionar");noteEdit.type="button";
  noteEdit.addEventListener("click",()=>openNote(item));noteHead.append(noteEdit);
  note.append(noteHead,make("p",item.note?"tm-appt-detail-note-text":"tm-appt-muted",item.note||"Sem nota."));
  box.append(note);
  box.append(historyBlock(item));
  const actions=make("div","tm-appt-detail-actions");
  if(item.status!=="cancelled"){
   if(item.confirmed){
    const done=make("div","tm-appt-detail-confirmed");
    done.append(make("span","","Confirmada "+confirmedBy(item)));
    const undo=make("button","tm-appt-link-button","Anular");undo.type="button";undo.addEventListener("click",()=>toggleConfirmation(item,undo));
    done.append(undo);actions.append(done);
   }else actions.append(confirmButton(item,"Confirmar presença"));
   const edit=make("button","tm-appt-detail-secondary",item.source==="shopify"?"Reagendar":"Reagendar ou editar");edit.type="button";
   edit.addEventListener("click",()=>openForm(item));actions.append(edit);
   if(canMarkNoShow(item))actions.append(noShowButton(item,"tm-appt-detail-secondary tm-appt-noshow"));
   const danger=make("div","tm-appt-detail-danger");
   const cancel=make("button","tm-appt-detail-cancel","Cancelar marcação");cancel.type="button";cancel.addEventListener("click",()=>cancelBooking(item,cancel));
   danger.append(cancel);
   if(item.source!=="shopify"&&!isStaff()){const del=make("button","tm-appt-detail-delete","Eliminar");del.type="button";del.addEventListener("click",()=>deleteBooking(item,del));danger.append(del);}
   actions.append(danger);
  }else{
   actions.append(make("p","tm-appt-muted","Cancelada. O horário ficou livre."));
   if(item.source!=="shopify"&&!isStaff()){const del=make("button","tm-appt-detail-cancel","Eliminar de vez");del.type="button";del.addEventListener("click",()=>deleteBooking(item,del));actions.append(del);}
  }
  box.append(actions);
  return box;
 }
 function visibleAgenda(){return agendaState.items.filter(x=>!agendaState.person||x.professional_id===agendaState.person);}
 function paintFeed(){
  const feed=$("tm-appt-agenda-list");if(!feed)return;
  const selected=agendaState.selected;
  const heading=document.querySelector(".tm-appt-agenda-feed>h4");
  const dayItems=visibleAgenda().filter(x=>x.date===selected).sort((a,b)=>a.start.localeCompare(b.start));
  if(heading){heading.textContent=agendaDateLabel(selected);heading.hidden=!!agendaState.detail;}
  feed.replaceChildren();
  if(agendaState.detail){
   const item=agendaState.items.find(x=>x.source+":"+x.id===agendaState.detail);
   if(item){feed.append(agendaDetail(item));return;}
   agendaState.detail=null;if(heading)heading.hidden=false;
  }
  if(!dayItems.length){feed.append(make("p","tm-appt-booking-empty","Sem marcações neste dia."));return;}
  const count=make("p","tm-appt-day-count",dayItems.length===1?"1 marcação":dayItems.length+" marcações");feed.append(count);
  for(const item of dayItems)feed.append(agendaRow(item));
 }
 function paintAgenda(){
  const cards=[...document.querySelectorAll("#tm-appointments-days .tm-appointments-day")];
  const grouped=new Map();
  for(const item of visibleAgenda()){if(item.status==="cancelled")continue;if(!grouped.has(item.date))grouped.set(item.date,[]);grouped.get(item.date).push(item);}
  for(const card of cards){
   card.querySelectorAll(".tm-appt-agenda-count,.tm-appt-calendar-event").forEach(el=>el.remove());
   const entries=(grouped.get(card.dataset.date)||[]).sort((a,b)=>a.start.localeCompare(b.start));
   const shown=agendaState.view==="month"?entries.slice(0,2):entries;
   for(const item of shown){
    const event=make("span","tm-appt-calendar-event "+professionalColorClass(item.professional_name),item.start+" "+appointmentDisplayName(shownName(item)));
    event.title=item.start+"–"+item.end+" · "+shownName(item)+" · "+item.service_name;if(item.no_show){event.classList.add("is-no-show");event.title+=" · faltou";}
    card.append(event);
   }
   if(shown.length<entries.length)card.append(make("span","tm-appt-calendar-event tm-appt-calendar-more","+"+(entries.length-shown.length)+" mais"));
  }
  paintFeed();
  paintPanel();
  paintWeekGrid();
  paintDayGrid();
 }
 // ——— Vista semanal em grelha de horas, estilo Google Calendar (08/12/2026) ———
 const WK_PX=52; // píxeis por hora
 const wkMin=t=>Number(t.slice(0,2))*60+Number(t.slice(3,5));
 const wkLisbonNow=()=>{const p=Object.fromEntries(new Intl.DateTimeFormat("en-GB",{timeZone:"Europe/Lisbon",hour:"2-digit",minute:"2-digit",hourCycle:"h23"}).formatToParts(new Date()).map(x=>[x.type,x.value]));return Number(p.hour)*60+Number(p.minute);};
 let wkNowTimer=null;
 async function loadWeekEvents(){
  const dates=agendaState.dates;if(!dates.length)return;
  const key=dates[0]+"_"+dates[dates.length-1];
  if(agendaState.eventsKey===key)return;
  agendaState.eventsKey=key;
  try{
   const r=await fetch("/api/v2/admin/work/events?"+new URLSearchParams({from:dates[0],to:dates[dates.length-1]}),{credentials:"same-origin",cache:"no-store",headers:{Accept:"application/json"}});
   agendaState.events=r.ok?((await r.json()).events||[]):[];
  }catch(error){agendaState.events=[];}
  if(agendaState.eventsKey===key)paintWeekGrid();
 }
 function wkColumns(list){
  const cols=[];
  for(const x of list){let c=0;while(cols[c]!==undefined&&cols[c]>x.s)c++;cols[c]=x.e;x.col=c;}
  for(const x of list)x.cols=Math.max(1,...list.filter(y=>y.s<x.e&&x.s<y.e).map(y=>y.col+1));
 }
 function closeWeekPop(){agendaState.pop=null;document.getElementById("tm-appt-wk-pop")?.remove();document.querySelectorAll(".tm-appt-wk-item.is-open").forEach(n=>n.classList.remove("is-open"));}
 const ICON_EDIT='<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 20h4L19 9l-4-4L4 16v4Z"/><path d="m13.5 6.5 4 4"/></svg>';
 const ICON_X='<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><path d="M7 7l10 10M17 7 7 17"/></svg>';
 function popHead(title,onEdit,editLabel){
  const head=make("div","tm-appt-pop-head");
  head.append(make("h3","tm-appt-pop-title",title));
  const tools=make("div","tm-appt-pop-tools");
  if(onEdit){const e=make("button","tm-appt-pop-icon");e.type="button";e.innerHTML=ICON_EDIT;e.setAttribute("aria-label",editLabel);e.title=editLabel;e.addEventListener("click",onEdit);tools.append(e);}
  const x=make("button","tm-appt-pop-icon tm-appt-pop-close");x.type="button";x.innerHTML=ICON_X;x.setAttribute("aria-label","Fechar");x.addEventListener("click",closeWeekPop);tools.append(x);
  head.append(tools);return head;
 }
 function popLine(cls,text){return make("p","tm-appt-pop-line "+(cls||""),text);}
 // Cartão da marcação na Semana/Dia (08/12/2026): translúcido, ✎ e X no topo, nota discreta.
 function factPencil(label,onClick){
  const b=make("button","tm-appt-fact-pencil");b.type="button";b.innerHTML=ICON_EDIT;
  b.setAttribute("aria-label",label);b.title=label;b.addEventListener("click",onClick);return b;
 }
 async function switchVisitKind(item,btn,ask){
  if(ask&&!confirm(item.first_visit?"Passar esta consulta a seguimento?":"Passar esta consulta a 1.ª consulta?"))return;
  btn.disabled=true;
  try{await api("/bookings/"+encodeURIComponent(item.id)+"/visit-kind","POST",{source:item.source||"manual",first_visit:!item.first_visit});
   closeWeekPop();await afterChange(item.first_visit?"Passou a seguimento.":"Passou a 1.ª consulta.");}
  catch(error){btn.disabled=false;feedback(error.message,true);}
 }
 function bookingCard(item){
  const box=make("div","tm-appt-pop-body");
  box.append(popHead(shownName(item),item.status!=="cancelled"?()=>{closeWeekPop();openForm(item);}:null,item.source==="shopify"?"Reagendar":"Reagendar ou editar"));
  box.append(popLine("is-sub",shortService(item.service_name)+" · "+mode(item)));
  box.append(popLine("",agendaDateLabel(item.date)+" · "+item.start+"–"+item.end));
  const prof=make("p","tm-appt-pop-line");prof.append(personDot(item.professional_name),document.createTextNode(item.professional_name));box.append(prof);
  if(item.display_name)box.append(popLine("is-muted","Marcada por "+item.customer_name));
  if(missedLine(item))box.append(popLine("is-muted tm-appt-missed",missedLine(item)));
  {const line=popLine("is-muted tm-appt-pop-kind","Nome na agenda");
   line.append(factPencil("Alterar nome na agenda",()=>{closeWeekPop();openName(item);}));box.append(line);}
  // Tipo de consulta (16/12/2026): só para o backoffice; a encomenda fica igual.
  if(item.status!=="cancelled"&&typeof item.first_visit==="boolean"){
   const line=popLine("is-muted tm-appt-pop-kind",(item.first_visit?"1.ª consulta":"Seguimento")+(item.first_visit_changed?" · corrigido":""));
   const kind=factPencil("Alterar tipo de consulta",()=>switchVisitKind(item,kind,true));line.append(kind);box.append(line);}
  const contacts=[item.customer_email,item.customer_phone].filter(Boolean).join(" · ");
  if(contacts)box.append(popLine("is-muted",contacts));
  if(item.source==="shopify"&&item.shopify_order_id)box.append(popLine("is-muted","Encomenda "+item.shopify_order_id));
  if(item.status!=="cancelled"){const ficha=make("a","tm-appt-ficha-link","Abrir ficha da cliente ›");ficha.href="/admin-consultas?booking="+encodeURIComponent(item.source+":"+item.id);box.append(ficha);}
  const chips=make("div","tm-appt-pop-chips");chips.append(statusChip(item),payChip(item));box.append(chips);
  // Nota: uma linha discreta; carregar edita.
  const note=make("button","tm-appt-pop-note"+(item.note?"":" is-empty"));note.type="button";
  note.textContent=item.note?item.note:"+ Nota";note.title=item.note?"Editar nota":"Adicionar nota";
  note.addEventListener("click",()=>{closeWeekPop();openNote(item);});
  box.append(note);
  box.append(historyBlock(item));
  const actions=make("div","tm-appt-pop-actions");
  if(item.status!=="cancelled"){
   if(item.confirmed){
    const done=make("span","tm-appt-pop-confirmed","Confirmada "+confirmedBy(item));
    const undo=make("button","tm-appt-pop-text","Anular");undo.type="button";undo.addEventListener("click",()=>toggleConfirmation(item,undo));
    actions.append(done,undo);
   }else{const c=confirmButton(item,"Confirmar presença");c.classList.add("tm-appt-pop-confirm");actions.append(c);}
   if(canMarkNoShow(item))actions.append(noShowButton(item,"tm-appt-pop-text tm-appt-noshow"));
   const right=make("span","tm-appt-pop-danger");
   const cancel=make("button","tm-appt-pop-text is-danger","Cancelar");cancel.type="button";cancel.title="Cancelar marcação";cancel.addEventListener("click",()=>cancelBooking(item,cancel));right.append(cancel);
   if(item.source!=="shopify"&&!isStaff()){const del=make("button","tm-appt-pop-text is-danger","Eliminar");del.type="button";del.addEventListener("click",()=>deleteBooking(item,del));right.append(del);}
   actions.append(right);
  }else{
   actions.append(make("span","tm-appt-pop-confirmed is-muted","Cancelada · horário livre"));
   if(item.source!=="shopify"&&!isStaff()){const del=make("button","tm-appt-pop-text is-danger","Eliminar de vez");del.type="button";del.addEventListener("click",()=>deleteBooking(item,del));actions.append(del);}
  }
  box.append(actions);
  return box;
 }
 const EVENT_KINDS={meeting:"Reunião",training:"Formação",travel:"Deslocação",other:"Evento"};
 function eventCard(ev){
  const box=make("div","tm-appt-pop-body");
  box.append(popHead(ev.title,()=>{closeWeekPop();document.dispatchEvent(new CustomEvent("tm:work-edit-event",{detail:{id:ev.id}}));},"Editar evento"));
  box.append(popLine("is-sub",(EVENT_KINDS[ev.kind]||"Evento")+(ev.responsible_name?" · "+ev.responsible_name:"")+(ev.visibility==="private"?" · só para ti":"")));
  box.append(popLine("",agendaDateLabel(ev.event_date)+" · "+ev.starts_at+"–"+ev.ends_at));
  const names=ev.block_professional_names||[];
  box.append(popLine(names.length?"":"is-muted",names.length?"Bloqueia a agenda de "+names.map(n=>n.split(" ")[0]).join(", "):"Não bloqueia agendas"));
  if(ev.participants)box.append(popLine("is-muted","Participantes: "+ev.participants));
  if(ev.description){const n=make("p","tm-appt-pop-note is-static",ev.description);box.append(n);}
  return box;
 }
 function placePop(pop,anchor){
  const host=document.querySelector(".tm-appt-agenda-main");
  const hb=host.getBoundingClientRect(),ab=anchor.getBoundingClientRect();
  const w=Math.min(320,hb.width-16);
  let left=ab.right-hb.left+8;if(left+w>hb.width)left=Math.max(8,ab.left-hb.left-w-8);
  pop.style.width=w+"px";pop.style.left=left+"px";
  const top=Math.max(8,Math.min(ab.top-hb.top,hb.height-pop.offsetHeight-8));
  pop.style.top=top+"px";
 }
 function openEventPop(ev,anchor){
  closeWeekPop();
  agendaState.pop="event:"+ev.id;
  const host=document.querySelector(".tm-appt-agenda-main");if(!host)return;
  const pop=make("div","tm-appt-wk-pop");pop.id="tm-appt-wk-pop";pop.setAttribute("role","dialog");pop.setAttribute("aria-label","Evento "+ev.title);
  pop.append(eventCard(ev));host.append(pop);placePop(pop,anchor);
  pop.querySelector(".tm-appt-pop-close")?.focus({preventScroll:true});
 }
 function openWeekPop(item,anchor){
  closeWeekPop();
  agendaState.pop=item.source+":"+item.id;
  const host=document.querySelector(".tm-appt-agenda-main");if(!host)return;
  const pop=make("div","tm-appt-wk-pop");pop.id="tm-appt-wk-pop";pop.setAttribute("role","dialog");pop.setAttribute("aria-label","Marcação de "+shownName(item));
  pop.append(bookingCard(item));
  host.append(pop);placePop(pop,anchor);
  pop.querySelector(".tm-appt-pop-close")?.focus({preventScroll:true});
 }
 document.addEventListener("keydown",e=>{if(e.key==="Escape"&&agendaState.pop)closeWeekPop();});
 document.addEventListener("click",e=>{const pop=document.getElementById("tm-appt-wk-pop");if(pop&&!pop.contains(e.target)&&!e.target.closest(".tm-appt-wk-item")){closeWeekPop();document.querySelectorAll(".tm-appt-wk-item.is-open").forEach(n=>n.classList.remove("is-open"));}});
 function paintWeekGrid(){
  const main=document.querySelector(".tm-appt-agenda-main");if(!main)return;
  let grid=document.getElementById("tm-appt-weekgrid");
  if(agendaState.view!=="week"){if(grid)grid.hidden=true;closeWeekPop();clearInterval(wkNowTimer);return;}
  if(!grid){grid=make("div","tm-appt-weekgrid");grid.id="tm-appt-weekgrid";main.append(grid);}
  grid.hidden=false;
  loadWeekEvents();
  const dates=agendaState.dates,today=isoToday();
  const person=agendaState.person;
  const bookings=visibleAgenda().filter(x=>x.status!=="cancelled").map(x=>({kind:"b",item:x,date:x.date,s:wkMin(x.start),e:wkMin(x.end)}));
  const events=agendaState.events.filter(ev=>!person||eventInColumn(ev,person))
   .map(ev=>({kind:"e",item:ev,date:ev.event_date,s:wkMin(ev.starts_at),e:wkMin(ev.ends_at)}));
  const all=[...bookings,...events];
  // Dia inteiro (00:00–24:00); abre perto da hora atual ou às 08:00 (08/12/2026).
  const first=0,last=24*60;
  const keepTop=grid.querySelector(".tm-appt-wk-scroll")?.scrollTop;
  grid.replaceChildren();
  // Cabeçalho dos dias (carregar abre a vista Dia).
  const head=make("div","tm-appt-wk-head");head.append(make("span","tm-appt-wk-corner"));
  const wd=new Intl.DateTimeFormat("pt-PT",{timeZone:"UTC",weekday:"short"});
  for(const iso of dates){
   const d=new Date(iso+"T12:00:00Z");
   const b=make("button","tm-appt-wk-day"+(iso===today?" is-today":""));b.type="button";
   b.setAttribute("aria-label","Ver o dia "+agendaDateLabel(iso));
   b.append(make("span","tm-appt-wk-wd",wd.format(d).replace(".","")),make("span","tm-appt-wk-num",String(d.getUTCDate())));
   b.addEventListener("click",()=>{document.querySelector('#tm-appointments-days [data-date="'+iso+'"]')?.click();document.querySelector('[data-appointments-view="day"]')?.click();});
   head.append(b);
  }
  const scroll=make("div","tm-appt-wk-scroll");
  const body=make("div","tm-appt-wk-body");body.style.height=((last-first)/60*WK_PX)+"px";
  const gutter=make("div","tm-appt-wk-gutter");
  const nowMin=wkLisbonNow();
  for(let m=first;m<=last;m+=60){
   const h=make("span","tm-appt-wk-hour"+(dates.includes(today)&&Math.abs(m-nowMin)<18?" is-near-now":""),String(m/60).padStart(2,"0")+":00");
   h.style.top=((m-first)/60*WK_PX)+"px";gutter.append(h);
  }
  body.append(gutter);
  for(const iso of dates){
   const col=make("div","tm-appt-wk-col"+(iso===today?" is-today":"")+([0,6].includes(new Date(iso+"T12:00:00Z").getUTCDay())?" is-weekend":""));
   for(let m=first;m<last;m+=60){const l=make("span","tm-appt-wk-line");l.style.top=((m-first)/60*WK_PX)+"px";col.append(l);}
   const list=all.filter(x=>x.date===iso).sort((a,b)=>a.s-b.s||b.e-a.e);
   wkColumns(list);
   for(const x of list){
    const top=(x.s-first)/60*WK_PX,height=Math.max(20,(x.e-x.s)/60*WK_PX-2);
    const node=make("button","tm-appt-wk-item");node.type="button";
    node.style.top=top+"px";node.style.height=height+"px";
    node.style.left="calc("+(x.col*100/x.cols)+"% + 2px)";node.style.width="calc("+(100/x.cols)+"% - 4px)";
    if(height<40)node.classList.add("is-short");
    if(x.kind==="b"){
     const it=x.item;
     node.classList.add(professionalColorClass(it.professional_name));
     if(!it.confirmed)node.classList.add("is-pending");
     if(agendaState.pop===it.source+":"+it.id)node.classList.add("is-open");
     node.append(make("span","tm-appt-wk-time",it.start+"–"+it.end),make("strong","tm-appt-wk-title",appointmentDisplayName(shownName(it))),
      make("span","tm-appt-wk-sub",shortService(it.service_name)+" · "+String(it.professional_name||"").split(" ")[0]));
     node.title=it.start+"–"+it.end+" · "+shownName(it)+" · "+it.service_name+(it.no_show?" · faltou":it.confirmed?"":" · por confirmar");if(it.no_show)node.classList.add("is-no-show");
     node.addEventListener("click",e=>{e.stopPropagation();if(agendaState.pop===it.source+":"+it.id){closeWeekPop();paintWeekGrid();return;}openWeekPop(it,node);grid.querySelectorAll(".tm-appt-wk-item.is-open").forEach(n=>n.classList.remove("is-open"));node.classList.add("is-open");});
    }else{
     const ev=x.item;node.classList.add("is-event");
     const blocked=(ev.block_professional_names||[]);
     node.append(make("span","tm-appt-wk-time",ev.starts_at+"–"+ev.ends_at),make("strong","tm-appt-wk-title",ev.title),
      make("span","tm-appt-wk-sub",blocked.length?"Bloqueia "+blocked.map(n=>n.split(" ")[0]).join(", "):"Evento interno"));
     node.title=ev.starts_at+"–"+ev.ends_at+" · "+ev.title;
     node.addEventListener("click",e=>{e.stopPropagation();if(agendaState.pop==="event:"+ev.id){closeWeekPop();node.classList.remove("is-open");return;}openEventPop(ev,node);node.closest(".tm-appt-weekgrid").querySelectorAll(".tm-appt-wk-item.is-open").forEach(n=>n.classList.remove("is-open"));node.classList.add("is-open");});
    }
    col.append(node);
   }
   if(iso===today){
    const line=make("div","tm-appt-wk-now");line.setAttribute("aria-hidden","true");col.append(line);
   }
   body.append(col);
  }
  const label=make("span","tm-appt-wk-now-label");label.setAttribute("aria-hidden","true");gutter.append(label);
  scroll.append(body);grid.append(head,scroll);
  const paintNow=()=>{
   const t=wkLisbonNow(),on=dates.includes(isoToday())&&t>=first&&t<=last;
   const line=grid.querySelector(".tm-appt-wk-now");
   label.hidden=!on;if(line)line.hidden=!on;
   nearNow(gutter,on,t);
   if(!on)return;
   const y=(t-first)/60*WK_PX;
   if(line)line.style.top=y+"px";
   label.style.top=(y-8)+"px";label.textContent=String(Math.floor(t/60)).padStart(2,"0")+":"+String(t%60).padStart(2,"0");
  };
  paintNow();clearInterval(wkNowTimer);wkNowTimer=setInterval(()=>{if(!grid.isConnected||grid.hidden){clearInterval(wkNowTimer);return;}paintNow();},60000);
  // Abre perto da hora atual (hoje) ou das 08:00.
  if(keepTop!=null)scroll.scrollTop=keepTop;
  else{const anchorMin=dates.includes(today)?Math.max(first,nowMin-90):Math.max(first,8*60);scroll.scrollTop=(anchorMin-first)/60*WK_PX;}
  // Depois de uma alteração, o cartão aberto continua aberto.
  if(agendaState.pop){
   const it=agendaState.items.find(i=>i.source+":"+i.id===agendaState.pop);
   const node=[...grid.querySelectorAll(".tm-appt-wk-item.is-open")][0];
   if(it&&node&&it.status!=="cancelled")openWeekPop(it,node);else closeWeekPop();
  }
 }

 // ——— Painel do dia no Mês: recolhível, lembra-se do estado (08/12/2026) ———
 function paintPanel(){
  const layout=document.querySelector(".tm-appt-agenda-layout");if(!layout)return;
  layout.dataset.panel=agendaState.panel;
  const aside=document.querySelector(".tm-appt-agenda-feed");
  if(aside&&!document.getElementById("tm-appt-panel-collapse")){
   const b=make("button","tm-appt-panel-toggle");b.type="button";b.id="tm-appt-panel-collapse";b.setAttribute("aria-label","Recolher o dia");b.title="Recolher o dia";
   b.innerHTML='<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M9.5 6.5 15 12l-5.5 5.5"/></svg>';
   b.addEventListener("click",()=>setPanel("closed"));
   aside.prepend(b);
  }
  let open=document.getElementById("tm-appt-panel-open");
  if(!open){
   const toolbar=document.querySelector(".tm-appointments-calendar-toolbar");
   if(toolbar){open=make("button","tm-appt-panel-reopen","Mostrar o dia ‹");open.type="button";open.id="tm-appt-panel-open";
    open.addEventListener("click",()=>setPanel("open"));toolbar.insertBefore(open,document.getElementById("tm-appt-agenda-people"));}
  }
  if(open)open.hidden=!(agendaState.view==="month"&&agendaState.panel==="closed");
 }
 function setPanel(value){
  agendaState.panel=value;try{localStorage.setItem("tm-appt-day-panel",value);}catch(_){}
  paintPanel();
 }
 // Carregar num dia do Mês abre o painel.
 document.getElementById("tm-appointments-days")?.addEventListener("click",e=>{
  if(agendaState.view==="month"&&e.target.closest(".tm-appointments-day")&&agendaState.panel==="closed")setPanel("open");
 });
 // ——— Vista Dia: uma coluna por profissional (08/12/2026) ———
 function dayPeopleIds(){
  const active=state.catalog.professionals.filter(p=>p.active).map(p=>p.id);
  const chosen=(agendaState.dayPeople||active).filter(id=>active.includes(id));
  return chosen.length?chosen:active;
 }
 function setDayPeople(ids){
  agendaState.dayPeople=ids;try{localStorage.setItem("tm-appt-day-people",JSON.stringify(ids));}catch(_){}
  renderPeople();paintDayGrid();
 }
 async function loadSchedules(date,ids){
  const missing=ids.filter(id=>!agendaState.schedules.has(id+"|"+date));
  if(!missing.length)return false;
  await Promise.all(missing.map(async id=>{
   try{agendaState.schedules.set(id+"|"+date,await api("/schedule?"+new URLSearchParams({professional_id:id,from:date,to:date})));}
   catch(error){agendaState.schedules.set(id+"|"+date,{availability:[],blocks:[]});}
  }));
  return true;
 }
 document.addEventListener("tm:appointments-range",()=>{agendaState.schedules.clear();});
 function paintDayGrid(){
  const main=document.querySelector(".tm-appt-agenda-main");if(!main)return;
  let grid=document.getElementById("tm-appt-daygrid");
  if(agendaState.view!=="day"){if(grid)grid.hidden=true;return;}
  if(!grid){grid=make("div","tm-appt-weekgrid tm-appt-daygrid");grid.id="tm-appt-daygrid";main.append(grid);}
  grid.hidden=false;
  const date=agendaState.dates[0]||agendaState.selected||isoToday(),today=isoToday();
  const ids=dayPeopleIds();
  const people=ids.map(id=>state.catalog.professionals.find(p=>p.id===id)).filter(Boolean);
  loadWeekEvents();
  loadSchedules(date,ids).then(changed=>{if(changed&&agendaState.view==="day")paintDayGrid();});
  const sched=id=>agendaState.schedules.get(id+"|"+date)||{availability:[],blocks:[]};
  const bookings=agendaState.items.filter(x=>x.date===date&&x.status!=="cancelled");
  const events=agendaState.events.filter(ev=>ev.event_date===date);
  const first=0,last=24*60;
  const keepTop=grid.querySelector(".tm-appt-wk-scroll")?.scrollTop;
  grid.replaceChildren();
  grid.style.setProperty("--wk-cols",String(Math.max(1,people.length)));
  const head=make("div","tm-appt-wk-head");head.append(make("span","tm-appt-wk-corner"));
  for(const p of people){
   const av=(sched(p.id).availability||[]).filter(a=>a.date===date).sort((a,b)=>a.start.localeCompare(b.start));
   const h=make("div","tm-appt-dg-person");
   const dot=make("span","tm-appt-person-dot "+professionalColorClass(p.name));dot.setAttribute("aria-hidden","true");
   const t=make("span","tm-appt-dg-person-text");t.append(make("strong","",p.name),make("small","",av.length?av.map(a=>a.start+"–"+a.end).join(" · "):"Sem horário neste dia"));
   h.append(dot,t);head.append(h);
  }
  if(!people.length)head.append(make("p","tm-appt-booking-empty","Sem profissionais ativas."));
  const scroll=make("div","tm-appt-wk-scroll");
  const body=make("div","tm-appt-wk-body");body.style.height=((last-first)/60*WK_PX)+"px";
  const gutter=make("div","tm-appt-wk-gutter");
  const nowMin=wkLisbonNow();
  for(let m=first;m<=last;m+=60){const h=make("span","tm-appt-wk-hour"+(date===today&&Math.abs(m-nowMin)<18?" is-near-now":""),String(m/60).padStart(2,"0")+":00");h.style.top=((m-first)/60*WK_PX)+"px";gutter.append(h);}
  body.append(gutter);
  const y=m=>(m-first)/60*WK_PX;
  for(const p of people){
   const col=make("div","tm-appt-wk-col tm-appt-dg-col"+(date===today?" is-today":""));
   for(let m=first;m<last;m+=60){const l=make("span","tm-appt-wk-line");l.style.top=y(m)+"px";col.append(l);}
   const s=sched(p.id);
   const open=(s.availability||[]).filter(a=>a.date===date).map(a=>[wkMin(a.start),wkMin(a.end)]).sort((a,b)=>a[0]-b[0]);
   // Fora do horário aberto: cinzento.
   let cur=first;
   for(const [a,b] of [...open,[last,last]]){if(a>cur){const z=make("span","tm-appt-dg-closed");z.style.top=y(cur)+"px";z.style.height=(y(a)-y(cur))+"px";col.append(z);}cur=Math.max(cur,b);}
   const blocks=(s.blocks||[]).filter(b=>b.date===date).map(b=>[b.all_day?first:wkMin(b.start),b.all_day?last:wkMin(b.end),b.note||"Bloqueio"]);
   for(const [a,b,note] of blocks){const z=make("span","tm-appt-dg-block");z.style.top=y(a)+"px";z.style.height=(y(b)-y(a))+"px";z.title=note;z.append(make("small","",note));col.append(z);}
   const mine=bookings.filter(x=>x.professional_id===p.id).map(x=>({kind:"b",item:x,s:wkMin(x.start),e:wkMin(x.end)}));
   const evs=events.filter(ev=>eventInColumn(ev,p.id)).map(ev=>({kind:"e",item:ev,s:wkMin(ev.starts_at),e:wkMin(ev.ends_at)}));
   // Espaços livres (de 30 em 30 min, só no horário aberto): carregar abre a Nova marcação já preenchida.
   const busy=[...mine,...evs.filter(x=>(x.item.block_professional_ids||[]).includes(p.id)),...blocks.map(([a,b])=>({s:a,e:b}))];
   for(const [a,b] of open){
    for(let m=Math.ceil(a/30)*30;m+30<=b;m+=30){
     if(busy.some(x=>x.s<m+30&&m<x.e))continue;
     if(date<today||(date===today&&m<nowMin))continue;
     const label=String(Math.floor(m/60)).padStart(2,"0")+":"+String(m%60).padStart(2,"0");
     const slot=make("button","tm-appt-dg-slot");slot.type="button";slot.style.top=y(m)+"px";slot.style.height=(WK_PX/2-1)+"px";
     slot.setAttribute("aria-label","Nova marcação com "+p.name+" às "+label);
     slot.append(make("span","","+ "+label));
     slot.addEventListener("click",()=>openForm(null,{professional_id:p.id,date,start:label}));
     col.append(slot);
    }
   }
   const list=[...mine,...evs].sort((a,b)=>a.s-b.s||b.e-a.e);wkColumns(list);
   for(const x of list){
    const node=make("button","tm-appt-wk-item");node.type="button";
    const height=Math.max(20,(x.e-x.s)/60*WK_PX-2);
    node.style.top=y(x.s)+"px";node.style.height=height+"px";
    node.style.left="calc("+(x.col*100/x.cols)+"% + 3px)";node.style.width="calc("+(100/x.cols)+"% - 6px)";
    if(height<40)node.classList.add("is-short");
    if(x.kind==="b"){
     const it=x.item;node.classList.add(professionalColorClass(it.professional_name));
     if(!it.confirmed)node.classList.add("is-pending");
     if(agendaState.pop===it.source+":"+it.id)node.classList.add("is-open");
     node.append(make("span","tm-appt-wk-time",it.start+"–"+it.end),make("strong","tm-appt-wk-title",shownName(it)),make("span","tm-appt-wk-sub",shortService(it.service_name)+" · "+mode(it)));
     node.title=it.start+"–"+it.end+" · "+shownName(it)+" · "+it.service_name+(it.no_show?" · faltou":it.confirmed?"":" · por confirmar");if(it.no_show)node.classList.add("is-no-show");
     node.addEventListener("click",e=>{e.stopPropagation();if(agendaState.pop===it.source+":"+it.id){closeWeekPop();paintDayGrid();return;}openWeekPop(it,node);grid.querySelectorAll(".tm-appt-wk-item.is-open").forEach(n=>n.classList.remove("is-open"));node.classList.add("is-open");});
    }else{
     const ev=x.item;node.classList.add("is-event");
     node.append(make("span","tm-appt-wk-time",ev.starts_at+"–"+ev.ends_at),make("strong","tm-appt-wk-title",ev.title),make("span","tm-appt-wk-sub",(ev.block_professional_ids||[]).length?"Agenda bloqueada":"Evento interno"));
     node.addEventListener("click",e=>{e.stopPropagation();if(agendaState.pop==="event:"+ev.id){closeWeekPop();node.classList.remove("is-open");return;}openEventPop(ev,node);node.closest(".tm-appt-weekgrid").querySelectorAll(".tm-appt-wk-item.is-open").forEach(n=>n.classList.remove("is-open"));node.classList.add("is-open");});
    }
    col.append(node);
   }
   if(date===today){const line=make("div","tm-appt-wk-now");line.setAttribute("aria-hidden","true");col.append(line);}
   body.append(col);
  }
  const label=make("span","tm-appt-wk-now-label");label.setAttribute("aria-hidden","true");gutter.append(label);
  scroll.append(body);grid.append(head,scroll);
  const paintNow=()=>{
   const t=wkLisbonNow(),on=date===isoToday()&&t>=first&&t<=last;
   label.hidden=!on;nearNow(gutter,on,t);grid.querySelectorAll(".tm-appt-wk-now").forEach(l=>{l.hidden=!on;if(on)l.style.top=y(t)+"px";});
   if(on){label.style.top=(y(t)-8)+"px";label.textContent=String(Math.floor(t/60)).padStart(2,"0")+":"+String(t%60).padStart(2,"0");}
  };
  paintNow();
  if(keepTop!=null)scroll.scrollTop=keepTop;
  else{const anchorMin=date===today?Math.max(first,nowMin-90):Math.max(first,8*60);scroll.scrollTop=y(anchorMin);}
  if(agendaState.pop){
   const it=agendaState.items.find(i=>i.source+":"+i.id===agendaState.pop);
   const node=grid.querySelector(".tm-appt-wk-item.is-open");
   if(it&&node&&it.status!=="cancelled")openWeekPop(it,node);else closeWeekPop();
  }
 }
 // A hora cheia perto da hora atual esconde-se a cada minuto, e não só ao desenhar (30/12/2026).
 function nearNow(gutter,on,t){
  gutter.querySelectorAll(".tm-appt-wk-hour").forEach(h=>{const m=parseInt(h.textContent,10)*60;h.classList.toggle("is-near-now",on&&Math.abs(m-t)<18);});
 }
 async function loadAgenda(){
  const cards=[...document.querySelectorAll("#tm-appointments-days .tm-appointments-day")];
  const dates=cards.map(n=>n.dataset.date).filter(Boolean);
  if(!dates.length)return;
  const token=++state.agendaSequence;
  const selected=document.querySelector("#tm-appointments-days .tm-appointments-day.is-selected")?.dataset.date||isoToday();
  if(selected!==agendaState.selected)agendaState.detail=null;
  agendaState.selected=selected;
  const result=await api("/bookings?"+new URLSearchParams({from:dates[0],to:dates[dates.length-1],status:"all"}));
  if(token!==state.agendaSequence)return;
  agendaState.items=result.bookings||[];
  renderPeople();
  paintAgenda();
 }
 async function refreshBookings(){
  await Promise.all([loadList().catch(error=>feedback(error.message,true)),loadAgenda().catch(error=>feedback(error.message,true)),loadReviews()]);
 }
 /* Pagamentos por rever (18/12/2026): pagamentos de marcações do site que não puderam ser
    confirmados sozinhos. Só administradores; aparecem no topo da Agenda até serem decididos. */
 const reviewBox=document.createElement("section");
 reviewBox.id="tm-appt-reviews";reviewBox.className="tm-appt-reviews";reviewBox.hidden=true;reviewBox.setAttribute("aria-label","Pagamentos por rever");
 $("tm-appointments-panel-agenda")?.prepend(reviewBox);
 const reviewTime=m=>String(Math.floor(m/60)).padStart(2,"0")+":"+String(m%60).padStart(2,"0");
 const reviewDay=d=>{try{return new Date(d+"T12:00:00").toLocaleDateString("pt-PT",{weekday:"long",day:"numeric",month:"long"});}catch(e){return d;}};
 async function loadReviews(){
  if(isStaff()||await staffOnly){reviewBox.hidden=true;return;}
  let data;
  try{data=await api("/checkout/reviews");}catch(e){reviewBox.hidden=true;return;}
  const items=data.reviews||[];
  reviewBox.replaceChildren();reviewBox.hidden=!items.length;
  if(!items.length)return;
  const head=document.createElement("h3");head.textContent=items.length===1?"1 pagamento por rever":items.length+" pagamentos por rever";
  reviewBox.append(head);
  for(const r of items){
   const row=document.createElement("article");row.className="tm-appt-review";
   const info=document.createElement("div");info.className="tm-appt-review-info";
   const who=document.createElement("strong");who.textContent=(r.customer_name||"Cliente do site")+(r.order_name?" · "+r.order_name:"");
   const when=document.createElement("span");
   when.textContent=r.day?[reviewDay(r.day)+" · "+reviewTime(r.start_minute)+"–"+reviewTime(r.end_minute),r.service_name,r.mode==="online"?"Online":"Presencial",r.professional_name].filter(Boolean).join(" · "):"Sem hora associada";
   const why=document.createElement("span");why.className="tm-appt-review-reason";why.textContent=r.reason_label+(r.paid_after_minutes!=null?" · pago "+r.paid_after_minutes+" min depois de escolher a hora":"");
   info.append(who,when,why);
   const actions=document.createElement("div");actions.className="tm-appt-review-actions";
   const msg=document.createElement("span");msg.className="tm-appt-review-msg";msg.setAttribute("role","status");
   if(r.can_confirm){
    const ok=document.createElement("button");ok.type="button";ok.className="tm-appt-review-confirm";ok.textContent="Confirmar marcação";
    ok.addEventListener("click",async()=>{
     const body={};
     if(!r.customer_name){
      const name=prompt("Nome da pessoa que pagou (como está na encomenda):","");if(!name)return;body.customer_name=name;
      body.customer_email=prompt("Email (opcional):","")||"";body.customer_phone=prompt("Telemóvel (opcional):","")||"";
     }
     ok.disabled=true;msg.textContent="";
     try{await api("/checkout/reviews/"+encodeURIComponent(r.id)+"/confirm","POST",body);await refreshBookings();}
     catch(e){ok.disabled=false;msg.textContent=e.message==="Não foi possível concluir a operação."?"A hora já não está livre. Marca à mão noutra hora.":e.message;}
    });
    actions.append(ok);
   }
   const drop=document.createElement("button");drop.type="button";drop.className="tm-appt-review-dismiss";drop.textContent="Arquivar";
   drop.title="Já tratado fora do backoffice (por exemplo, marcado à mão ou reembolsado)";
   drop.addEventListener("click",async()=>{
    if(!confirm("Arquivar este pagamento? Não cria nenhuma marcação."))return;
    try{await api("/checkout/reviews/"+encodeURIComponent(r.id)+"/dismiss","POST",{});await loadReviews();}catch(e){msg.textContent=e.message;}
   });
   actions.append(drop,msg);
   row.append(info,actions);reviewBox.append(row);
  }
 }
 setTimeout(()=>loadReviews(),0);
 document.addEventListener("tm:appointments-range",e=>{
  agendaState.view=e.detail?.view||"month";agendaState.dates=e.detail?.dates||[];
  if(agendaState.view!=="week"&&agendaState.view!=="day")closeWeekPop();
  renderPeople();
 });
 document.addEventListener("tm:pro-colors",()=>{if(agendaState.items.length)paintAgenda();renderPeople();});
 document.addEventListener("tm:work-events-changed",()=>{agendaState.eventsKey="";paintWeekGrid();});
 document.addEventListener("tm:appointments-range",()=>loadAgenda().catch(error=>showAgendaError(error.message)));
 // Serviço primeiro, depois profissional; nada vem pré-escolhido (04/12/2026).
 function refreshServiceChoices(preferred){
  const eligible=state.catalog.services.filter(s=>s.active||state.editing?.service_id===s.id);
  const select=$("tm-appt-booking-service");
  const current=preferred||select.value;
  populate(select,eligible.map(s=>[s.id,s.name+" · "+s.duration_minutes+" min"+(s.internal_only?" · só interno":"")]),"Selecionar serviço",current);
 }
 // Primeiro quem tem o serviço atribuído; depois as outras (só no backoffice, 04/12/2026).
 function refreshProfessionalChoices(preferred){
  const sid=$("tm-appt-booking-service").value;
  const paid=state.editing?.source==="shopify";
  const active=state.catalog.professionals.filter(p=>p.active||state.editing?.professional_id===p.id);
  const assigned=active.filter(p=>!sid||p.service_ids?.includes(sid)||(paid&&state.editing?.professional_id===p.id));
  const others=sid&&!paid?active.filter(p=>!assigned.includes(p)):[];
  const select=$("tm-appt-booking-professional");
  const current=preferred||select.value;
  populate(select,[...assigned.map(p=>[p.id,p.name]),...others.map(p=>[p.id,p.name+" — sem este serviço atribuído"])],"Selecionar profissional",current);
  for(const option of select.options)if(others.some(p=>p.id===option.value))option.dataset.any="1";
  renderProChips();
 }
 // Nova marcação (proposta 2, 07/12/2026): formato em Presencial | Online e profissionais em pills.
 function syncModeButtons(){
  const select=$("tm-appt-booking-mode");
  for(const b of document.querySelectorAll("[data-booking-mode]")){b.setAttribute("aria-pressed",String(b.dataset.bookingMode===select.value));b.disabled=select.disabled;}
 }
 function renderProChips(){
  const host=$("tm-appt-booking-pros");if(!host)return;
  const select=$("tm-appt-booking-professional"),sid=$("tm-appt-booking-service").value;
  host.replaceChildren();
  if(!sid){host.append(make("p","tm-appt-nb-hint","Escolhe primeiro o serviço."));return;}
  for(const option of select.options){
   if(!option.value)continue;
   const person=state.catalog.professionals.find(p=>p.id===option.value);if(!person)continue;
   const other=!person.service_ids?.includes(sid)&&state.editing?.source!=="shopify";
   const on=select.value===option.value;
   const chip=make("button","tm-appt-nb-pro"+(on?" is-on":"")+(other?" is-other":""));chip.type="button";chip.setAttribute("aria-pressed",String(on));
   const dot=make("span","tm-appt-person-dot "+professionalColorClass(person.name));dot.setAttribute("aria-hidden","true");
   const text=make("span","tm-appt-nb-pro-text");text.append(make("span","tm-appt-nb-pro-name",person.name));
   if(other)text.append(make("small","","Sem este serviço atribuído"));
   chip.append(dot,text);
   chip.addEventListener("click",()=>{if(select.value===option.value)return;select.value=option.value;select.dispatchEvent(new Event("change",{bubbles:true}));renderProChips();});
   host.append(chip);
  }
  if(host.children.length===0)host.append(make("p","tm-appt-nb-hint","Não há profissionais ativas."));
 }
 function updateSummary(){
  const node=$("tm-appt-booking-summary");if(!node)return;
  const svc=state.catalog.services.find(x=>x.id===$("tm-appt-booking-service").value);
  const date=$("tm-appt-booking-date").value;
  const start=state.outside?$("tm-appt-booking-free-start").value:$("tm-appt-booking-start").value;
  node.textContent=svc&&date?[svc.name.replace(/^Consulta de /,""),$("tm-appt-booking-mode").value==="online"?"Online":"Presencial",agendaDateLabel(date)+(start?" às "+start:"")+(state.outside?" (fora do horário)":"")].join(" · "):"";
 }
 for(const b of document.querySelectorAll("[data-booking-mode]")){
  b.addEventListener("click",()=>{const select=$("tm-appt-booking-mode");if(select.disabled||select.value===b.dataset.bookingMode)return;select.value=b.dataset.bookingMode;select.dispatchEvent(new Event("change",{bubbles:true}));syncModeButtons();});
 }
 $("tm-appt-booking-dialog").addEventListener("click",()=>setTimeout(updateSummary,0));
 $("tm-appt-booking-dialog").addEventListener("input",()=>setTimeout(updateSummary,0));
 // A profissional escolhida não tem este serviço atribuído (só backoffice; o site não muda).
 // Vale também ao reagendar/editar uma marcação dela para outro serviço (07/12/2026).
 function maxAhead(){return state.maxDaysAhead||60;}
 function listAhead(){return Math.min(maxAhead(),90);}
 function anyProfessional(){
  if(state.editing?.source==="shopify")return false;
  const pid=$("tm-appt-booking-professional").value,sid=$("tm-appt-booking-service").value;
  const person=state.catalog.professionals.find(p=>p.id===pid);
  return !!(pid&&sid&&person&&!person.service_ids?.includes(sid));
 }
 const monthFormat=new Intl.DateTimeFormat("pt-PT",{timeZone:"UTC",month:"long",year:"numeric"});
 const monthYear=month=>new Date(month+"-01T12:00:00Z");
 const nextMonth=(month,delta)=>{
  const d=monthYear(month);d.setUTCMonth(d.getUTCMonth()+delta);return d.toISOString().slice(0,7);
 };
 function paramsForAvailability(){
  const data={
   professional_id:$("tm-appt-booking-professional").value,
   service_id:$("tm-appt-booking-service").value,
   mode:$("tm-appt-booking-mode").value
  };
  if(state.editing?.id){
   if(state.editing.source==="shopify")data.exclude_hold_id=state.editing.id;
   else data.exclude_booking_id=state.editing.id;
  }
  if(anyProfessional())data.any_professional="1";
  return data;
 }
 function clearTime(message="Seleciona um dia com vagas no calendário."){
  state.selectedStart="";
  state.visibleSlots=[];
  $("tm-appt-booking-start").value="";
  const host=$("tm-appt-time-options");
  host.replaceChildren();host.setAttribute("aria-busy","false");
  $("tm-appt-times-title").textContent="Seleciona uma data";
  $("tm-appt-times-description").textContent=message;
 }
 function updateMonthControls(){
  $("tm-appt-cal-month-title").textContent=monthFormat.format(monthYear(state.month));
  $("tm-appt-cal-prev").disabled=state.month<=isoToday().slice(0,7);
  $("tm-appt-cal-next").disabled=state.month>=shift(isoToday(),maxAhead()).slice(0,7);
 }
 function renderMonth(){
  const host=$("tm-appt-cal-days");host.replaceChildren();
  const today=isoToday(),max=shift(today,maxAhead());
  const first=monthYear(state.month);
  const offset=(first.getUTCDay()+6)%7;
  for(let i=0;i<offset;i++){
   const gap=make("span","tm-appt-cal-spacer");gap.setAttribute("aria-hidden","true");host.append(gap);
  }
  const daysInMonth=new Date(Date.UTC(first.getUTCFullYear(),first.getUTCMonth()+1,0,12)).getUTCDate();
  let count=0;
  for(let number=1;number<=daysInMonth;number++){
   const iso=state.month+"-"+String(number).padStart(2,"0");
   const cell=state.monthDays.get(iso);
   const available=(state.outside||!!cell?.available) && iso>=today && iso<=max;
   if(available)count++;
   const btn=make("button","tm-appt-cal-day"+(available?" is-available":" is-unavailable")+
     (iso===state.selectedDate?" is-selected":"")+(iso===today?" is-today":""),number);
   btn.type="button";btn.disabled=!available;btn.dataset.date=iso;
   btn.setAttribute("aria-pressed",String(iso===state.selectedDate));
   btn.setAttribute("aria-label",dateLabel(iso)+(state.outside?"":available?
      ", "+cell.slots_count+" horários disponíveis":", sem horários disponíveis"));
   if(iso===today)btn.setAttribute("aria-current","date");
   if(available)btn.addEventListener("click",()=>chooseDay(iso));
   host.append(btn);
  }
  $("tm-appt-cal-feedback").textContent=state.outside?"Fora do horário aberto: escolhe o dia e escreve a hora.":count?
    count+" dia"+(count!==1?"s":"")+" com vagas neste mês.":
    "Sem dias com horários disponíveis neste mês para esta seleção.";
 }
 async function loadMonth(preferredDay=null,preferredStart=""){
  const token=++state.monthSequence;
  ++state.slotSequence;
  state.monthDays=new Map();
  updateMonthControls();
  const days=$("tm-appt-cal-days");days.setAttribute("aria-busy","true");
  days.replaceChildren(make("p","tm-appt-cal-loading tm-loading","A carregar disponibilidades…"));
  $("tm-appt-cal-feedback").textContent="";
  clearTime();
  const params=paramsForAvailability();
  if(!params.professional_id||!params.service_id){
   days.replaceChildren();
   days.setAttribute("aria-busy","false");
   $("tm-appt-cal-feedback").textContent=!params.service_id?"Escolhe o serviço e a profissional para ver as vagas.":"Escolhe a profissional para ver as vagas.";
   return;
  }
  try{
   const result=await api("/calendar-month?"+new URLSearchParams({...params,month:state.month}));
   if(token!==state.monthSequence||!$("tm-appt-booking-dialog").open)return;
   if(!Array.isArray(result.days)||result.month!==state.month)throw Error("Não foi possível validar o mês.");
   state.monthDays=new Map(result.days.map(d=>[d.date,d]));
   days.setAttribute("aria-busy","false");
   const preferred=preferredDay&&state.monthDays.get(preferredDay)?.available?preferredDay:"";
   state.selectedDate=preferred;
   $("tm-appt-booking-date").value=preferred;
   renderMonth();
   if(preferred)await loadSlots(preferredStart);
  }catch(error){
   if(token!==state.monthSequence)return;
   days.setAttribute("aria-busy","false");days.replaceChildren();
   $("tm-appt-cal-feedback").textContent="Não foi possível consultar as disponibilidades. Tenta mudar de mês ou de serviço.";
   $("tm-appt-booking-error").textContent=error.message;
  }
 }
 function chooseDay(iso){
  if(state.outside){
   state.selectedDate=iso;$("tm-appt-booking-date").value=iso;$("tm-appt-booking-error").textContent="";
   renderMonth();$("tm-appt-times-title").textContent=agendaDateLabel(iso);
   $("tm-appt-times-description").textContent="Escreve a hora de início.";
   $("tm-appt-booking-free-start").focus();
   return;
  }
  if(!state.monthDays.get(iso)?.available)return;
  state.selectedDate=iso;
  state.selectedStart="";
  $("tm-appt-booking-date").value=iso;
  $("tm-appt-booking-error").textContent="";
  renderMonth();
  loadSlots().catch(error=>{$("tm-appt-booking-error").textContent=error.message;});
 }
 function renderSlots(){
  const host=$("tm-appt-time-options");host.replaceChildren();
  host.setAttribute("aria-busy","false");
  if(!state.selectedDate){clearTime();return;}
  $("tm-appt-times-title").textContent=agendaDateLabel(state.selectedDate);
  if(!state.visibleSlots.length){
   $("tm-appt-times-description").textContent="Não restam horários neste dia. Seleciona outra data.";
   return;
  }
  $("tm-appt-times-description").textContent="Escolhe a hora de início da consulta.";
  for(const slot of state.visibleSlots){
   const active=state.selectedStart===slot.start;
   const button=make("button","tm-appt-time-button"+(active?" is-selected":""),slot.start);
   button.type="button";button.setAttribute("aria-pressed",String(active));
   button.setAttribute("aria-label",slot.start+" até "+slot.end);
   button.addEventListener("click",()=>{
    state.selectedStart=slot.start;
    $("tm-appt-booking-start").value=slot.start;
    $("tm-appt-booking-error").textContent="";
    renderSlots();
   });
   host.append(button);
  }
 }
 async function loadSlots(preferred=""){
  const token=++state.slotSequence;
  const date=state.selectedDate;
  const host=$("tm-appt-time-options");host.replaceChildren();
  host.setAttribute("aria-busy","true");
  $("tm-appt-times-title").textContent=agendaDateLabel(date);
  $("tm-appt-times-description").textContent="A carregar horários…";
  state.visibleSlots=[];state.selectedStart="";
  $("tm-appt-booking-start").value="";
  try{
   const result=await api("/slots-preview?"+new URLSearchParams({...paramsForAvailability(),date}));
   if(token!==state.slotSequence||date!==state.selectedDate||!$("tm-appt-booking-dialog").open)return;
   state.visibleSlots=result.slots||[];
   if(preferred&&state.visibleSlots.some(slot=>slot.start===preferred)){
    state.selectedStart=preferred;
    $("tm-appt-booking-start").value=preferred;
   }
   renderSlots();
   if(!state.visibleSlots.length){
    // The date may have become full since the month response; refresh it.
    loadMonth().catch(error=>{$("tm-appt-booking-error").textContent=error.message;});
   }
  }catch(error){
   if(token!==state.slotSequence)return;
   host.setAttribute("aria-busy","false");
   $("tm-appt-times-description").textContent="Não foi possível consultar horários.";
   $("tm-appt-booking-error").textContent=error.message;
  }
 }
 function enableForm(openItem,preferredDate=""){
  state.editing=openItem||null;
  linkedClient=null;
  const form=$("tm-appt-booking-form");
  form.reset();
  const paid=openItem?.source==="shopify";
  $("tm-appt-booking-title").textContent=paid?"Reagendar marcação paga":(openItem?"Reagendar / editar marcação":"Nova marcação");
  const hint=$("tm-appt-booking-hint");
  if(hint){
   hint.hidden=!paid;
   hint.textContent=paid?"Paga no site (encomenda "+openItem.shopify_order_id+"). Podes mudar o dia, a hora ou a nutricionista; o serviço e o formato ficam como foram pagos.":"";
  }
  // Paga no site: serviço, formato e cliente ficam como na encomenda.
  for(const id of ["tm-appt-booking-service","tm-appt-booking-mode","tm-appt-booking-name",
                   "tm-appt-booking-email","tm-appt-booking-phone"]){
   const field=$(id);if(field)field.disabled=paid;
  }
  $("tm-appt-booking-error").textContent="";
  $("tm-appt-booking-professional").replaceChildren();
  refreshServiceChoices(openItem?.service_id||"");
  if(!openItem)$("tm-appt-booking-service").value="";
  refreshProfessionalChoices(openItem?.professional_id||"");
  if(!openItem)$("tm-appt-booking-professional").value="";
  $("tm-appt-booking-mode").value=openItem?.mode||"presencial";
  $("tm-appt-booking-name").value=openItem?.customer_name||"";
  $("tm-appt-booking-email").value=openItem?.customer_email||"";
  $("tm-appt-booking-phone").value=openItem?.customer_phone||"";
  $("tm-appt-booking-note").value=openItem?.note||"";
  showLinkedClient();
  const date=openItem?.date||preferredDate;
  const today=isoToday();
  const allowed=date&&date>=today&&date<=shift(today,maxAhead());
  state.month=(allowed?date:today).slice(0,7);
  state.selectedDate="";
  state.selectedStart="";
  $("tm-appt-booking-date").value="";
  $("tm-appt-booking-start").value="";
  clearTime();
  setOutside(false);
  $("tm-appt-booking-outside").hidden=paid;
  syncModeButtons();renderProChips();updateSummary();
  $("tm-appt-booking-dialog").showModal();
  // Foco no título (sem anel) em vez de no X.
  $("tm-appt-booking-title").focus({preventScroll:true});
  loadMonth(allowed?date:null,allowed?openItem?.start:"")
   .catch(error=>{$("tm-appt-booking-error").textContent=error.message;});
 }
 function setOutside(on){
  state.outside=!!on;
  const toggle=$("tm-appt-booking-outside");
  toggle.setAttribute("aria-pressed",String(state.outside));toggle.setAttribute("aria-checked",String(state.outside));toggle.classList.toggle("is-on",state.outside);
  $("tm-appt-booking-free").hidden=!state.outside;
  $("tm-appt-time-options").hidden=state.outside;
  $("tm-appt-booking-free-start").value="";
 }
 $("tm-appt-booking-outside").addEventListener("click",()=>{
  setOutside(!state.outside);
  state.selectedDate="";state.selectedStart="";
  $("tm-appt-booking-date").value="";$("tm-appt-booking-start").value="";
  clearTime(state.outside?"Escolhe o dia e escreve a hora de início.":undefined);
  if(state.outside)renderMonth();else loadMonth().catch(error=>{$("tm-appt-booking-error").textContent=error.message;});
 });
 function openForm(item=null,prefill=null){
  if(!state.catalog.professionals.length||!state.catalog.services.length){
   const message="Primeiro configura os serviços e profissionais na aba Configuração.";
   feedback(message,true);
   showAgendaError(message);
   return;
  }
  const chosenDate=prefill?.date||(!item?document.querySelector("#tm-appointments-days .tm-appointments-day.is-selected")?.dataset.date||"":"");
  enableForm(item,chosenDate);
  // Vindo de um espaço livre da vista Dia: a profissional e a hora ficam escolhidas
  // assim que se escolhe o serviço (08/12/2026).
  state.prefill=prefill&&!item?prefill:null;
  if(state.prefill){const s=$("tm-appt-booking-summary");if(s)s.textContent="Com "+(state.catalog.professionals.find(p=>p.id===prefill.professional_id)?.name||"")+" · "+agendaDateLabel(prefill.date)+" às "+prefill.start+" — escolhe o serviço";}
 }
 // Nutricionista (18/12/2026): sem Configuração, eventos internos nem eliminar de vez.
 const staffOnly=(window.tmApptMe||Promise.resolve(null)).then(d=>d?.user?.role==="nutritionist");
 const isStaff=()=>!!window.tmStaffAgenda;
 async function loadCheckoutStatus(){
  const node=$("tm-appt-checkout-status");
  if(!node||await staffOnly)return;
  try{
   const [result,paid,setupInfo,googleReadiness]=await Promise.all([
     api("/checkout/status"),api("/checkout/payment-status"),
     api("/checkout/webhook-setup"),api("/checkout/google-readiness")
   ]);
   const googleStatus=$("tm-appt-checkout-google-readiness");
   if(googleStatus){
     const total=googleReadiness.professionals_to_check;
     const connected=googleReadiness.professionals_blocking_google;
     if(!googleReadiness.google_configured){
       googleStatus.textContent=paid.manual_calendar_mode_enabled?
         "Modo manual ativo: Google Calendar por ligar. Os compromissos que estão apenas no Google têm de ser bloqueados manualmente na Agenda.":
         "Google Calendar: ligação não configurada no servidor. As marcações existentes no Google ainda não bloqueiam as vagas.";
     }else if(!total){
       googleStatus.textContent="Google Calendar: não há profissionais ativos associados a serviços para validar.";
     }else if(googleReadiness.all_professionals_blocking_google){
       googleStatus.textContent="Google Calendar pronto: os horários ocupados são consultados para todos os "+total+" profissionais ativos.";
     }else{
       googleStatus.textContent="Google Calendar: "+connected+"/"+total+
         " profissionais com bloqueio de horários ativo. Verificar: "+
         googleReadiness.professionals_missing_google_blocking.join(", ")+".";
     }
   }
   const registration=$("tm-appt-shopify-register-paid");
   if(registration)registration.disabled=!(setupInfo.client_id_configured&&
     setupInfo.secret_configured&&setupInfo.webhook_receiver_enabled);
   const smoke=$("tm-appt-shopify-smoke");
   if(smoke)smoke.disabled=!(setupInfo.secret_configured&&setupInfo.webhook_receiver_enabled);
   const status=paid.checkout_enabled?"Checkout The Mile ativo":"Checkout The Mile desligado";
   const setup=paid.shopify_app_secret_configured?"Chave da aplicação configurada":
     "Falta configurar a chave da aplicação The Mile Booking";
   const variantCount=paid.service_formats_mapped+"/"+paid.service_formats_enabled+
     " formatos de serviço com variante Shopify associada";
   // Integrações (resumo simples, 05/12/2026).
   const pill=(id,on,yes,no)=>{const el=$(id);if(!el)return;el.textContent=on?yes:no;el.className="tm-appt-status "+(on?"is-active":"is-inactive");};
   pill("tm-appt-int-shopify-pill",paid.checkout_enabled,"Ligada","Desligada");
   const shop=$("tm-appt-int-shopify-text");
   if(shop)shop.textContent=paid.confirmed_shopify_bookings+(paid.confirmed_shopify_bookings===1?" marcação paga":" marcações pagas")+
     (paid.payments_requiring_review?" · "+paid.payments_requiring_review+" pagamento(s) por rever":" · nenhum pagamento por rever");
   // O calendário é só o interno (sem Google Calendar), por decisão da equipa.
   node.textContent=status+" · "+setup+" · "+variantCount+
     " · "+result.active_holds+" retenção(ões) de "+result.hold_minutes+" min"+
     " · "+paid.confirmed_shopify_bookings+" marcação(ões) paga(s)"+
     " · "+paid.payments_requiring_review+" pagamento(s) para revisão";
  }catch(error){
   node.textContent="Estado de checkout temporariamente indisponível";
   const googleStatus=$("tm-appt-checkout-google-readiness");
   if(googleStatus)googleStatus.textContent="Não foi possível verificar a ligação aos calendários Google.";
  }
 }
 async function loadBookingRules(){
  const form=$("tm-appt-rules-form");
  if(!form||await staffOnly)return;
  const feedback=$("tm-appt-rules-feedback");
  try{
   const data=await api("/rules");
   rulesVersion=data.version;
   $("tm-appt-rule-start").value=String(data.start_interval_minutes);
   $("tm-appt-rule-hold").value=String(data.checkout_hold_minutes);
   $("tm-appt-rule-buffer").value=String(data.buffer_minutes??0);
   $("tm-appt-rule-max").value=String(data.max_days_ahead??60);
   $("tm-appt-rule-notice").value=String(data.min_notice_minutes??0);
   state.maxDaysAhead=data.max_days_ahead??60;
   if(feedback)feedback.textContent="";
  }catch(error){
   if(feedback){feedback.textContent=error.message;feedback.classList.add("is-error");}
  }
 }
 $("tm-appt-rules-form")?.addEventListener("submit",async event=>{
  event.preventDefault();
  const form=event.currentTarget;
  if(!form.reportValidity())return;
  const button=$("tm-appt-rules-save");
  const feedback=$("tm-appt-rules-feedback");
  const start=Number($("tm-appt-rule-start").value);
  const hold=Number($("tm-appt-rule-hold").value);
  button.disabled=true;
  feedback.classList.remove("is-error");
  feedback.textContent="A guardar alterações…";
  try{
   const saved=await api("/rules","PUT",{
    start_interval_minutes:start,
    checkout_hold_minutes:hold,
    buffer_minutes:Number($("tm-appt-rule-buffer").value),
    max_days_ahead:Number($("tm-appt-rule-max").value),
    min_notice_minutes:Number($("tm-appt-rule-notice").value),
    version:rulesVersion
   });
   rulesVersion=saved.version;state.maxDaysAhead=saved.max_days_ahead;
   feedback.textContent="Regras guardadas. O site já as usa; as vagas reservadas em pagamento mantêm a validade original.";
   document.dispatchEvent(new CustomEvent("tm:appointments-rules-updated",{detail:saved}));
   loadCheckoutStatus().catch(()=>{});
  }catch(error){
   feedback.textContent=error.message;feedback.classList.add("is-error");
   if(/alteradas noutra sessão/.test(error.message))loadBookingRules().catch(()=>{});
  }finally{button.disabled=false;}
 });
 loadBookingRules().catch(()=>{});
 let noteItem=null;
 // Nome na agenda (12/12/2026): quem vem à consulta; os dados da marcação/encomenda não mudam.
 let nameItem=null;
 function openName(item){
  nameItem=item;
  $("tm-appt-name-who").textContent=(item.source==="shopify"?"Encomenda de ":"Marcada por ")+item.customer_name+" · "+agendaDateLabel(item.date)+", "+item.start;
  $("tm-appt-name-text").value=item.display_name||item.customer_name||"";
  $("tm-appt-name-error").textContent="";
  $("tm-appt-name-dialog").showModal();
  $("tm-appt-name-text").select();
 }
 for(const b of document.querySelectorAll("[data-close-name-dialog]"))b.addEventListener("click",()=>$("tm-appt-name-dialog").close());
 $("tm-appt-name-form")?.addEventListener("submit",async event=>{
  event.preventDefault();
  if(!nameItem)return;
  const button=$("tm-appt-name-save");button.disabled=true;$("tm-appt-name-error").textContent="";
  try{
   const text=$("tm-appt-name-text").value.trim();
   await api("/bookings/"+encodeURIComponent(nameItem.id)+"/display-name","POST",{source:nameItem.source||"manual",name:text});
   $("tm-appt-name-dialog").close();
   await afterChange("Nome na agenda atualizado.");
  }catch(error){$("tm-appt-name-error").textContent=error.message;}
  finally{button.disabled=false;}
 });
 function openNote(item){
  noteItem=item;
  $("tm-appt-note-title").textContent=item.note?"Editar nota":"Adicionar nota";
  $("tm-appt-note-who").textContent=shownName(item)+" · "+agendaDateLabel(item.date)+", "+item.start;
  $("tm-appt-note-text").value=item.note||"";
  $("tm-appt-note-error").textContent="";
  $("tm-appt-note-dialog").showModal();
  $("tm-appt-note-text").focus();
 }
 for(const b of document.querySelectorAll("[data-close-note-dialog]"))b.addEventListener("click",()=>$("tm-appt-note-dialog").close());
 $("tm-appt-note-form").addEventListener("submit",async event=>{
  event.preventDefault();
  if(!noteItem)return;
  const button=$("tm-appt-note-save");button.disabled=true;$("tm-appt-note-error").textContent="";
  try{
   const text=$("tm-appt-note-text").value.trim();
   await api("/bookings/"+encodeURIComponent(noteItem.id)+"/note","POST",{source:noteItem.source||"manual",note:text});
   $("tm-appt-note-dialog").close();
   await afterChange(text?"Nota guardada.":"Nota apagada.");
  }catch(error){$("tm-appt-note-error").textContent=error.message;}
  finally{button.disabled=false;}
 });
 $("tm-appt-int-toggle")?.addEventListener("click",event=>{
  const button=event.currentTarget,open=button.getAttribute("aria-expanded")!=="true";
  button.setAttribute("aria-expanded",String(open));$("tm-appt-int-details").hidden=!open;
 });
 $("tm-appt-shopify-register-paid")?.addEventListener("click",async ()=>{
  const button=$("tm-appt-shopify-register-paid");
  const feedback=$("tm-appt-shopify-webhook-feedback");
  if(button.disabled)return;
  button.disabled=true;
  feedback.textContent="A verificar a ligação segura à Shopify…";
  const message={
   shopify_registration_not_ready:"Falta configurar o Client ID, o Client Secret ou ativar a receção de webhooks no Render.",
   shopify_registration_auth_failed:"A Shopify recusou as credenciais da aplicação The Mile Booking.",
   shopify_registration_graphql_failed:"Não foi possível consultar as subscrições da aplicação na Shopify.",
   shopify_registration_rejected:"A Shopify não permitiu registar esta subscrição. Verifica as permissões da aplicação.",
   shopify_registration_unavailable:"Não foi possível contactar a Shopify. Tenta novamente."
  };
  try{
   const result=await api("/checkout/register-paid-webhook","POST",{});
   const extra=(result.additional||[]).map(x=>x.topic).join(" e ");
   feedback.textContent=(result.status==="already_registered"?
     "Webhook orders/paid já registado nesta aplicação.":
     "Webhook orders/paid registado com sucesso na aplicação The Mile Booking.")+
     (extra?" Cancelamentos e reembolsos ("+extra+") também ativos.":"");
  }catch(error){
   feedback.textContent=message[error.message]||error.message||
     "Não foi possível registar o webhook.";
  }finally{
   button.disabled=false;
   loadCheckoutStatus().catch(()=>{});
  }
 });
 $("tm-appt-shopify-smoke")?.addEventListener("click",async ()=>{
  const button=$("tm-appt-shopify-smoke");
  const feedback=$("tm-appt-shopify-smoke-feedback");
  if(button.disabled)return;
  button.disabled=true;
  feedback.textContent="A verificar assinaturas e notificações fictícias, sem pagamentos…";
  try{
   const result=await api("/checkout/smoke-test","POST",{});
   if(result.signature_accepted&&result.unrelated_order_ignored&&
      result.duplicate_delivery_idempotent&&result.forged_signature_rejected&&
      result.wrong_shop_rejected&&result.wrong_topic_rejected&&
      result.invalid_json_rejected&&result.database_changes_persisted===false&&
      result.created_booking===false&&result.charged_payment===false){
     feedback.textContent="Teste interno aprovado: assinatura, rejeições e repetições validadas. "+
       "Nenhuma reserva ou pagamento criado. Entrega real da Shopify ainda por validar.";
   }else{
     feedback.textContent="A simulação não confirmou todos os controlos.";
   }
  }catch(error){
   feedback.textContent=error.message==="smoke_webhook_not_configured"?
     "A receção de webhooks ainda não está configurada no Render.":
     "Falha no teste interno. Verifica os registos do Render antes de avançar.";
  }finally{
   button.disabled=false;
  }
 });
 $("tm-appt-shopify-paid-smoke")?.addEventListener("click",async ()=>{
  const button=$("tm-appt-shopify-paid-smoke");
  const output=$("tm-appt-shopify-paid-smoke-feedback");
  if(!button||!output||button.disabled)return;
  button.disabled=true;
  output.textContent="A simular uma retenção, um pagamento e uma reserva fictícia…";
  try{
   const result=await api("/checkout/paid-booking-smoke-test","POST",{});
   if(result.signed_hold_created&&result.signed_paid_notification_accepted&&
      result.one_booking_confirmed&&result.booking_visible_in_backoffice&&
      result.duplicate_deliveries_idempotent&&
      result.database_changes_persisted===false&&
      result.real_shopify_order_created===false&&
      result.real_booking_created===false&&result.payment_charged===false){
     output.textContent="Ensaio interno aprovado: reserva paga visível na agenda de teste, "+
       "sem duplicações. Todas as alterações anuladas. Não foi criada uma encomenda real.";
   }else{
     output.textContent="O ensaio não confirmou todas as etapas. Verifica o Render.";
   }
  }catch(error){
   const messages={
     paid_smoke_webhook_not_configured:"É necessário ativar o recetor e configurar o segredo Shopify no Render.",
     paid_smoke_requires_checkout_off:"A simulação só funciona com o checkout público desligado.",
     paid_smoke_no_mapped_service:"Não existe serviço ativo com variante e preço Shopify válidos."
   };
   output.textContent=messages[error.message]||
     "A simulação não foi concluída. Verifica os registos do Render.";
  }finally{
    button.disabled=false;
    loadCheckoutStatus().catch(()=>{});
  }
 });
 $("tm-appt-checkout-refresh")?.addEventListener("click",()=>loadCheckoutStatus());
 loadCheckoutStatus().catch(()=>{});
 $("tm-appt-new-booking").addEventListener("click",()=>openForm());
 for(const button of document.querySelectorAll("[data-close-booking-dialog]"))
  button.addEventListener("click",()=>button.closest("dialog").close());
 $("tm-appt-booking-dialog").addEventListener("close",()=>{
  ++state.monthSequence;++state.slotSequence;
 });
 $("tm-appt-cal-prev").addEventListener("click",()=>{
  if(state.month<=isoToday().slice(0,7))return;
  state.month=nextMonth(state.month,-1);state.selectedDate="";
  $("tm-appt-booking-date").value="";
  loadMonth().catch(error=>{$("tm-appt-booking-error").textContent=error.message;});
 });
 $("tm-appt-cal-next").addEventListener("click",()=>{
  if(state.month>=shift(isoToday(),maxAhead()).slice(0,7))return;
  state.month=nextMonth(state.month,1);state.selectedDate="";
  $("tm-appt-booking-date").value="";
  loadMonth().catch(error=>{$("tm-appt-booking-error").textContent=error.message;});
 });
 for(const id of ["tm-appt-booking-professional","tm-appt-booking-service","tm-appt-booking-mode"]){
  $(id).addEventListener("change",()=>{
   if(id==="tm-appt-booking-professional"&&state.prefill&&$(id).value!==state.prefill.professional_id)state.prefill=null;
   if(id==="tm-appt-booking-service")refreshProfessionalChoices(state.prefill?.professional_id);
   $("tm-appt-booking-error").textContent="";
   if(state.prefill&&$("tm-appt-booking-professional").value===state.prefill.professional_id){
    const pf=state.prefill;state.selectedDate="";state.selectedStart="";
    state.month=pf.date.slice(0,7);
    loadMonth(pf.date,pf.start).catch(error=>{$("tm-appt-booking-error").textContent=error.message;});
    return;
   }
   state.selectedDate="";state.selectedStart="";
   $("tm-appt-booking-date").value="";
   $("tm-appt-booking-start").value="";
   loadMonth().catch(error=>{$("tm-appt-booking-error").textContent=error.message;});
  });
 }
 $("tm-appt-booking-form").addEventListener("submit",async event=>{
  event.preventDefault();
  const form=event.currentTarget;
  if(!form.reportValidity())return;
  if(state.outside){
   if(!$("tm-appt-booking-date").value){$("tm-appt-booking-error").textContent="Escolhe o dia.";return;}
   if(!/^\d{2}:\d{2}$/.test($("tm-appt-booking-free-start").value)){$("tm-appt-booking-error").textContent="Escreve a hora de início.";return;}
  }else{
  if(!$("tm-appt-booking-date").value||!state.monthDays.get(state.selectedDate)?.available){
   $("tm-appt-booking-error").textContent="Seleciona um dia com horários disponíveis.";
   return;
  }
  if(!$("tm-appt-booking-start").value||!state.visibleSlots.some(s=>s.start===state.selectedStart)){
   $("tm-appt-booking-error").textContent="Seleciona um horário disponível para a consulta.";
   return;
  }
  }
  const button=$("tm-appt-booking-save");
  button.disabled=true;$("tm-appt-booking-error").textContent="";
  try{
   const data={
    professional_id:$("tm-appt-booking-professional").value,
    service_id:$("tm-appt-booking-service").value,
    mode:$("tm-appt-booking-mode").value,
    date:$("tm-appt-booking-date").value,
    start:state.outside?$("tm-appt-booking-free-start").value:$("tm-appt-booking-start").value,
    customer_name:$("tm-appt-booking-name").value.trim(),
    customer_email:$("tm-appt-booking-email").value.trim(),
    customer_phone:$("tm-appt-booking-phone").value.trim()
   };
   if(state.outside)data.outside_hours=true;
   if(anyProfessional())data.any_professional=true;
   const noteText=$("tm-appt-booking-note").value.trim();
   if(state.editing)data.version=state.editing.version;
   else{if(linkedClient)data.consult_client_id=linkedClient.id;if(noteText)data.note=noteText;}
   const linkedName=!state.editing&&linkedClient?linkedClient.name:"";
   const paid=state.editing?.source==="shopify";
   if(paid){
    await api("/bookings/paid/"+encodeURIComponent(state.editing.id),"PUT",
      {professional_id:data.professional_id,date:data.date,start:data.start,version:data.version});
   }else{
    await api("/bookings"+(state.editing?"/"+encodeURIComponent(state.editing.id):""),
      state.editing?"PUT":"POST",data);
   }
   if(state.editing&&noteText!==(state.editing.note||"").trim()){
    await api("/bookings/"+encodeURIComponent(state.editing.id)+"/note","POST",{source:state.editing.source||"manual",note:noteText});
   }
   $("tm-appt-booking-dialog").close();
   feedback(paid?"Marcação paga reagendada. Avisa o cliente da nova data.":
     (state.editing?"Marcação interna atualizada.":linkedName?"Marcação criada e ligada ao perfil de "+linkedName+".":"Marcação interna criada."));
   document.dispatchEvent(new CustomEvent("tm:appointments-bookings-updated"));
   await refreshBookings();
  }catch(error){
   $("tm-appt-booking-error").textContent=error.message;
   if(/sobreposta|bloqueio|disponibilidade|alterada/.test(error.message)){
    const date=state.selectedDate;
    await loadMonth(date).catch(()=>{});
    $("tm-appt-booking-error").textContent=error.message;
   }
  }finally{button.disabled=false;}
 });
 async function afterChange(message){
  feedback(message);
  document.dispatchEvent(new CustomEvent("tm:appointments-bookings-updated"));
  await refreshBookings();
 }
 // Histórico de cada marcação (16/12/2026): carrega quando se abre.
 const HIST={created:"Marcada no backoffice",paid:"Paga no site",rescheduled:"Reagendada",cancelled:"Cancelada",
  refunded:"Reembolsada no Shopify",order_cancelled:"Encomenda cancelada no Shopify",confirmed:"Presença confirmada",
  no_show:"Faltou",renamed:"Nome na agenda",visit_kind:"Tipo de consulta"};
 const histWhen=w=>{if(!w)return "";const d=new Date(w.day+"T00:00:00");return d.toLocaleDateString("pt-PT",{day:"numeric",month:"short"}).replace(/\./g,"")+", "+w.start;};
 function historyBlock(item){
  const box=make("details","tm-appt-history");
  box.append(make("summary","","Histórico"));
  const list=make("div","tm-appt-history-list");box.append(list);
  box.addEventListener("toggle",async()=>{
   if(!box.open||box.dataset.loaded)return;
   box.dataset.loaded="1";list.replaceChildren(make("p","tm-appt-muted tm-loading","A carregar…"));
   try{
    const data=await api("/bookings/"+encodeURIComponent(item.id)+"/history?source="+(item.source==="shopify"?"shopify":"manual"));
    list.replaceChildren();
    for(const e of data.events){
     let text=HIST[e.action]||e.action;
     if(e.action==="rescheduled"&&e.from&&e.to)text+=": "+histWhen(e.from)+" → "+histWhen(e.to);
     if(e.action==="no_show"&&e.to)text+=" ("+histWhen(e.to)+")";
     if(e.action==="renamed"&&e.name)text+=": "+e.name;
     if(e.action==="visit_kind")text+=": "+(e.first_visit?"1.ª consulta":"seguimento");
     const row=make("p","tm-appt-history-row");
     const at=new Date(e.at*1000);
     row.append(make("span","tm-appt-history-at",at.toLocaleDateString("pt-PT",{day:"numeric",month:"short"}).replace(/\./g,"")+" "+at.toLocaleTimeString("pt-PT",{hour:"2-digit",minute:"2-digit"})),
      make("span","",text+(e.by?" · "+e.by:"")));
     list.append(row);
    }
    if(!data.events.length)list.append(make("p","tm-appt-muted","Sem histórico."));
   }catch(error){list.replaceChildren(make("p","tm-appt-muted",error.message));delete box.dataset.loaded;}
  });
  return box;
 }
 // Faltas (12/12/2026): só indicação da equipa; reagendar continua possível.
 const canMarkNoShow=item=>item.status!=="cancelled"&&item.date<=isoToday();
 function noShowButton(item,cls){
  const b=make("button",cls,item.no_show?"Anular falta":"Marcar falta");b.type="button";
  b.addEventListener("click",event=>{event.stopPropagation();toggleNoShow(item,b);});
  return b;
 }
 function missedLine(item){
  if(!item.missed?.length)return "";
  return "Faltou "+item.missed.map(m=>"a "+agendaDateLabel(m.day)+", "+fmtMinute(m.start_minute)).join(" e ")+" · reagendada";
 }
 const fmtMinute=m=>String(Math.floor(m/60)).padStart(2,"0")+":"+String(m%60).padStart(2,"0");
 async function toggleNoShow(item,button){
  if(button)button.disabled=true;
  try{
   await api("/bookings/"+encodeURIComponent(item.id)+"/no-show","POST",{source:item.source==="shopify"?"shopify":"manual",no_show:!item.no_show});
   closeWeekPop?.();
   await afterChange(item.no_show?"Falta anulada.":"Falta registada.");
  }catch(error){feedback(error.message,true);showAgendaError(error.message);if(button)button.disabled=false;}
 }
 async function toggleConfirmation(item,button){
  if(button)button.disabled=true;
  try{
   await api("/bookings/"+encodeURIComponent(item.id)+"/confirmation","POST",{source:item.source==="shopify"?"shopify":"manual",confirmed:!item.confirmed});
   await afterChange(item.confirmed?"Confirmação anulada: a marcação volta a ficar por confirmar.":"Marcação confirmada.");
  }catch(error){feedback(error.message,true);showAgendaError(error.message);if(button)button.disabled=false;}
 }
 async function cancelBooking(item,button){
  const paid=item.source==="shopify";
  const text="Cancelar a marcação de "+shownName(item)+" ("+agendaDateLabel(item.date)+", "+item.start+")? O horário fica livre."+
   (paid?" Foi paga no site: o reembolso faz-se na encomenda da Shopify.":"");
  if(!confirm(text))return;
  if(button)button.disabled=true;
  try{
   await api(paid?"/bookings/paid/"+encodeURIComponent(item.id)+"/cancel":"/bookings/"+encodeURIComponent(item.id)+"/cancel","POST",{version:item.version});
   await afterChange(paid?"Marcação cancelada. Falta fazer o reembolso na Shopify.":"Marcação cancelada. O horário ficou livre.");
  }catch(error){feedback(error.message,true);showAgendaError(error.message);if(button)button.disabled=false;}
 }
 async function deleteBooking(item,button){
  if(item.source==="shopify")return;
  if(!confirm("Eliminar de vez a marcação de "+shownName(item)+" ("+agendaDateLabel(item.date)+", "+item.start+")? Desaparece da agenda e das listas e não se pode recuperar. Para uma desistência, usa «Cancelar marcação»."))return;
  if(button)button.disabled=true;
  try{
   await api("/bookings/"+encodeURIComponent(item.id),"DELETE",{});
   agendaState.detail=null;
   await afterChange("Marcação eliminada.");
  }catch(error){feedback(error.message,true);showAgendaError(error.message);if(button)button.disabled=false;}
 }
 for(const id of ["tm-appt-bookings-professional","tm-appt-bookings-service",
                  "tm-appt-bookings-from","tm-appt-bookings-to"]){
  $(id).addEventListener("change",()=>loadList().catch(error=>feedback(error.message,true)));
 }
 for(const btn of document.querySelectorAll("#tm-appt-bookings-quick [data-quick]")){
  btn.addEventListener("click",()=>{
   listState.quick=btn.dataset.quick;
   for(const other of document.querySelectorAll("#tm-appt-bookings-quick [data-quick]"))other.setAttribute("aria-pressed",String(other===btn));
   loadList().catch(error=>feedback(error.message,true));
  });
 }
 $("tm-appt-bookings-search")?.addEventListener("input",renderList);
 // Pesquisa com sugestões (27/12/2026): clientes das marcações em lista por baixo; escolher mostra só as dela.
 if(window.tmSuggest&&$("tm-appt-bookings-search"))window.tmSuggest($("tm-appt-bookings-search"),{label:"Clientes",items:()=>{
  const seen=new Map();
  for(const x of listState.items){const name=(x.display_name||x.customer_name||"").trim();if(!name||seen.has(name))continue;seen.set(name,{label:name,key:name,meta:[x.customer_phone,x.customer_email].filter(Boolean)[0]||""});}
  return [...seen.values()];
 },pick:it=>{const i=$("tm-appt-bookings-search");i.value=it.label;renderList();}});
 $("tm-appt-bookings-from").value=shift(isoToday(),-7);
 $("tm-appt-bookings-to").value=shift(isoToday(),60);
 if(window.tmAppointmentsCatalog)catalogChanged(window.tmAppointmentsCatalog);
 else refreshBookings().catch(error=>feedback(error.message,true));
})();
