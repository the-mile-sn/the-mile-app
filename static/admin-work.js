"use strict";
/* Internal admin events and tasks. Separate from customer bookings and player planning.
   The same controller powers Agendamentos and the compact Dashboard sidebar. */
(()=>{
 const $=id=>document.getElementById(id);
 const page=$("tm-appointments-root"),dashboard=$("tm-dashboard");
 if(!page&&!dashboard)return;
 const API="/api/v2/admin/work";
 let me=null,admins=null,agendaPeople=[],events=[],tasks=[],editingEvent=null,editingTask=null,blocksTouched=false;
 let eventRequest=0,taskRequest=0,dashRequest=0;
 let taskFilter="all", taskExpiryTimer=null;
 const labels={meeting:"Reunião",training:"Formação",travel:"Deslocação",other:"Evento"};
 const dateFormat=new Intl.DateTimeFormat("pt-PT",{timeZone:"UTC",day:"2-digit",month:"2-digit",year:"numeric"});
 const todayFormatter=new Intl.DateTimeFormat("en-GB",{timeZone:"Europe/Lisbon",year:"numeric",month:"2-digit",day:"2-digit"});
 const make=(tag,cls,text)=>{
  const node=document.createElement(tag);
  if(cls)node.className=cls;
  if(text!==undefined)node.textContent=String(text);
  return node;
 };
 function today(){
  const parts=Object.fromEntries(todayFormatter.formatToParts(new Date()).map(part=>[part.type,part.value]));
  return parts.year+"-"+parts.month+"-"+parts.day;
 }
 const readable=iso=>iso?dateFormat.format(new Date(iso+"T12:00:00Z")):"Sem prazo";
 async function session(){
  if(me)return me;
  const response=await fetch("/api/me",{credentials:"same-origin",cache:"no-store",headers:{Accept:"application/json"}});
  if(!response.ok)throw Error("Inicia sessão para continuar.");
  const data=await response.json();
  if((data.user?.role!=="admin"&&data.user?.role!=="nutritionist")||!data.csrf)throw Error("Acesso reservado à equipa do backoffice.");
  me={id:data.user.id,csrf:data.csrf,staff:data.user.role==="nutritionist"};return me;
 }
 async function api(path,method="GET",payload){
  const headers={Accept:"application/json"};
  if(method!=="GET"){
   const user=await session();
   headers["Content-Type"]="application/json";
   headers["X-CSRF-Token"]=user.csrf;
  }
  const response=await fetch(API+path,{
   method,headers,credentials:"same-origin",cache:"no-store",
   ...(payload===undefined?{}:{body:JSON.stringify(payload)})
  });
  const data=await response.json().catch(()=>({}));
  if(!response.ok){
   const errors={
    invalid_date:"Escolhe uma data válida.",invalid_range:"Intervalo de datas inválido.",
    invalid_time:"Indica horas válidas.",invalid_interval:"A hora de fim deve ser posterior ao início.",
    invalid_title:"Indica um título válido (máximo de 120 caracteres).",
    invalid_responsible:"Seleciona um responsável ativo.",
    invalid_version:"O registo precisa de ser atualizado.",
    stale_record:"Este registo foi alterado noutra sessão. Atualiza a lista antes de guardar.",
    event_not_found:"O evento já não está disponível.",task_not_found:"A tarefa já não está disponível."
   };
   throw Error(errors[data.error]||(response.status===401?"Sessão expirada. Volta a iniciar sessão.":response.status===403?"Não tens permissão para esta ação.":"Não foi possível guardar. Tenta novamente."));
  }
  return data;
 }
 async function loadAdmins(){
  const [user,response]=await Promise.all([session(),admins?Promise.resolve({admins,agenda_professionals:agendaPeople}):api("/admins")]);
  admins=response.admins||[];
  agendaPeople=response.agenda_professionals||[];
  return user;
 }
 function fillResponsible(select,chosen){
  select.replaceChildren();
  for(const item of admins||[]){
   const opt=make("option","",item.name);opt.value=item.id;select.append(opt);
  }
  select.value=chosen&&admins.some(x=>x.id===chosen)?chosen:me.id;
 }
 function showError(id,error){
  const field=$(id);
  if(!field)return;
  field.textContent=(error==null||error==="")?"":String(error?.message||error||"Erro desconhecido.");
 }
 function dateInPage(){
  return document.querySelector("#tm-appointments-days .tm-appointments-day.is-selected")?.dataset.date||
   new URLSearchParams(location.search).get("date")||today();
 }
 function formPayloadEvent(){
  return {
   date:$("tm-work-event-date").value,start:$("tm-work-event-start").value,
   end:$("tm-work-event-end").value,kind:$("tm-work-event-kind").value,
   title:$("tm-work-event-title").value,
   description:$("tm-work-event-description").value,
   participants:$("tm-work-event-participants").value,
   responsible_id:$("tm-work-event-responsible").value,
   block_professional_ids:[...document.querySelectorAll("#tm-work-event-blocks input:checked")].map(x=>x.value),
   visibility:eventVisibility()
  };
 }
 // Quem vê o evento (10/12/2026): «Só eu» fica só na agenda de quem o marca (e do responsável).
 // Num evento novo, repete a última escolha desta pessoa.
 const VIS_KEY="tm-work-event-visibility";
 function eventVisibility(){if(!$("tm-work-event-visibility"))return undefined;return document.querySelector('#tm-work-event-visibility [aria-checked="true"]')?.dataset.visibility||"team";}
 function setVisibility(value){
  for(const b of document.querySelectorAll("#tm-work-event-visibility [data-visibility]"))b.setAttribute("aria-checked",String(b.dataset.visibility===value));
  const hint=$("tm-work-event-visibility-hint");
  if(hint)hint.textContent=value==="private"?"Só tu (e o responsável, se for outra pessoa) vês este evento. Bloquear agendas continua a funcionar.":"Toda a equipa vê o evento na agenda.";
 }
 document.addEventListener("click",e=>{
  const b=e.target.closest?.("#tm-work-event-visibility [data-visibility]");if(!b)return;
  setVisibility(b.dataset.visibility);try{localStorage.setItem(VIS_KEY,b.dataset.visibility);}catch(_){}
 });
 function fillBlocks(chosen){
  const box=$("tm-work-event-blocks");
  if(!box)return;
  box.replaceChildren();
  if(!agendaPeople.length){box.append(make("span","tm-work-block-empty","Sem profissionais de consulta ativos."));return;}
  for(const person of agendaPeople){
   const label=make("label","tm-work-block-option");
   const input=document.createElement("input");input.type="checkbox";input.value=person.id;
   input.checked=chosen.includes(person.id);
   input.addEventListener("change",()=>{blocksTouched=true;});
   label.classList.add("tm-ev-chip");
   label.append(input,personDot(person.name),make("span","tm-ev-chip-text",person.name));box.append(label);
  }
 }
 // Novo evento no estilo da Nova marcação (07/12/2026): mesmos campos, outro aspeto,
 // e aviso antes de guardar quando alguém bloqueado já tem marcação nesse horário.
 function personDot(name){
  const n=String(name||"").normalize("NFD").replace(/[\u0300-\u036f]/g,"").trim().toLowerCase();
  const cls=window.TMProColors?window.TMProColors.cls(name):"is-neutral";
  const dot=make("span","tm-appt-person-dot "+cls);dot.setAttribute("aria-hidden","true");return dot;
 }
 const toMin=t=>/^\d{2}:\d{2}$/.test(t||"")?Number(t.slice(0,2))*60+Number(t.slice(3)):null;
 const fromMin=m=>String(Math.floor(m/60)%24).padStart(2,"0")+":"+String(m%60).padStart(2,"0");
 const evWeek=["domingo","segunda","terça","quarta","quinta","sexta","sábado"],evMonth=["jan","fev","mar","abr","mai","jun","jul","ago","set","out","nov","dez"];
 const evDate=iso=>{const d=new Date(iso+"T12:00:00Z");return evWeek[d.getUTCDay()]+", "+d.getUTCDate()+" "+evMonth[d.getUTCMonth()];};
 let bookingCache={},conflictRequest=0;
 function renderOwners(){
  const host=$("tm-work-event-owners"),select=$("tm-work-event-responsible");if(!host)return;
  host.replaceChildren();
  for(const option of select.options){
   const on=select.value===option.value;
   const chip=make("button","tm-ev-chip"+(on?" is-on":""));chip.type="button";chip.setAttribute("aria-pressed",String(on));
   chip.append(personDot(option.textContent),make("span","tm-ev-chip-text",option.textContent));
   chip.addEventListener("click",()=>{select.value=option.value;renderOwners();evRefresh();});
   host.append(chip);
  }
 }
 function checkedBlocks(){return [...document.querySelectorAll("#tm-work-event-blocks input")];}
 function evRefresh(){
  const kind=$("tm-work-event-kind").value;
  for(const b of document.querySelectorAll("[data-ev-kind]"))b.setAttribute("aria-pressed",String(b.dataset.evKind===kind));
  const start=toMin($("tm-work-event-start").value),end=toMin($("tm-work-event-end").value);
  const len=start!=null&&end!=null?end-start:null;
  for(const b of document.querySelectorAll("[data-ev-minutes]"))b.setAttribute("aria-pressed",String(Number(b.dataset.evMinutes)===len));
  const boxes=checkedBlocks(),on=boxes.filter(x=>x.checked);
  for(const x of boxes)x.closest("label")?.classList.toggle("is-on",x.checked);
  const all=$("tm-work-event-all");
  if(all){all.hidden=!boxes.length;all.textContent=boxes.length&&on.length===boxes.length?"Ninguém":"Toda a equipa";}
  $("tm-work-event-block-hint").textContent=on.length?"As vagas de consulta destas pessoas ficam ocupadas neste horário, também no site.":
   "Ninguém bloqueado: o evento fica só na agenda, sem tirar vagas.";
  const names=on.map(x=>(agendaPeople.find(p=>p.id===x.value)?.name||"").split(" ")[0]).filter(Boolean);
  const date=$("tm-work-event-date").value;
  const title=$("tm-work-event-title").value.trim()||labels[kind]||"Evento";
  $("tm-work-event-summary").textContent=[title,date?evDate(date):"",
   (start!=null&&end!=null)?$("tm-work-event-start").value+"–"+$("tm-work-event-end").value:"",
   on.length?"bloqueia "+(on.length===boxes.length&&boxes.length>1?"toda a equipa":names.join(" e ")):""].filter(Boolean).join(" · ");
  checkConflicts();
 }
 async function checkConflicts(){
  const box=$("tm-work-event-conflict");if(!box)return;
  const date=$("tm-work-event-date").value,start=toMin($("tm-work-event-start").value),end=toMin($("tm-work-event-end").value);
  const chosen=checkedBlocks().filter(x=>x.checked).map(x=>x.value);
  const sequence=++conflictRequest;
  if(!date||start==null||end==null||end<=start||!chosen.length){box.hidden=true;return;}
  try{
   if(!bookingCache[date]){
    const response=await fetch("/api/v2/admin/appointments/bookings?"+new URLSearchParams({from:date,to:date,status:"scheduled"}),
     {credentials:"same-origin",cache:"no-store",headers:{Accept:"application/json"}});
    bookingCache[date]=response.ok?((await response.json()).bookings||[]):[];
   }
   if(sequence!==conflictRequest)return;
   const hits=bookingCache[date].filter(b=>b.status!=="cancelled"&&chosen.includes(b.professional_id)&&
     toMin(b.start)<end&&start<toMin(b.end));
   box.hidden=!hits.length;
   box.textContent=hits.map(b=>(b.professional_name||"").split(" ")[0]+" tem uma marcação às "+b.start+" ("+(b.display_name||b.customer_name)+")").join(" · ")+
     (hits.length?". O evento não desmarca ninguém: se for preciso, reagenda em Marcações.":"");
  }catch(error){box.hidden=true;}
 }
 function formPayloadTask(){
  return {
   title:$("tm-work-task-title").value,
   description:$("tm-work-task-description").value,
   due_date:$("tm-work-task-date").value||null,
   status:$("tm-work-task-status").value,
   responsible_id:$("tm-work-task-responsible").value
  };
 }
 const isStaffView=()=>!!(me?.staff||window.tmStaffUser||window.tmStaffAgenda);
 const staffId=()=>me?.id||window.tmStaffUser?.id||"";
 const ownsItem=item=>!!item&&[item.responsible_id,item.created_by].includes(staffId());
 async function openEvent(item=null){
  // Nutricionistas: criam eventos e editam só os seus; os da equipa ficam só para ver.
  if(item&&isStaffView()&&!ownsItem(item))return;
  showError("tm-work-event-error","");
  try{await loadAdmins();}catch(error){showError("tm-work-event-error",error);return;}
  editingEvent=item;
  $("tm-work-event-heading").textContent=item?"Editar evento":"Novo evento";
  $("tm-work-event-title").value=item?.title||"";
  $("tm-work-event-date").value=item?.event_date||dateInPage();
  $("tm-work-event-start").value=item?.starts_at||"09:00";
  $("tm-work-event-end").value=item?.ends_at||"10:00";
  $("tm-work-event-kind").value=item?.kind||"meeting";
  $("tm-work-event-participants").value=item?.participants||"";
  $("tm-work-event-description").value=item?.description||"";
  fillResponsible($("tm-work-event-responsible"),item?.responsible_id);
  let remembered="team";try{remembered=localStorage.getItem(VIS_KEY)==="private"?"private":"team";}catch(_){}
  setVisibility(item?(item.visibility||"team"):remembered);
  // Reuniões bloqueiam a agenda de todos por defeito; pode desmarcar-se quem não vai.
  blocksTouched=false;
  // Novo evento: ninguém bloqueado por defeito (08/12/2026); escolhe-se quem bloquear.
  fillBlocks(item?(item.block_professional_ids||[]):[]);
  bookingCache={};renderOwners();evRefresh();
  $("tm-work-event-delete").hidden=!item;
  $("tm-work-event-dialog").showModal();
  // No telemóvel não abre o teclado logo ao abrir o popup.
  if(matchMedia("(pointer:coarse)").matches)$("tm-work-event-heading").focus({preventScroll:true});else $("tm-work-event-title").focus();
 }
 async function openTask(item=null,defaultDueDate=""){
  showError("tm-work-task-error","");
  try{await loadAdmins();}catch(error){showError("tm-work-task-error",error);return;}
  editingTask=item;
  $("tm-work-task-heading").textContent=item?"Editar tarefa":"Nova tarefa";
  $("tm-work-task-title").value=item?.title||"";
  $("tm-work-task-description").value=item?.description||"";
  $("tm-work-task-date").value=item?.due_date||defaultDueDate;
  $("tm-work-task-status").value=item?.status||"open";
  fillResponsible($("tm-work-task-responsible"),item?.responsible_id);
  $("tm-work-task-delete").hidden=!item;
  $("tm-work-task-dialog").showModal();
  $("tm-work-task-title").focus();
 }
 function taskBody(item,status){
  return {
   version:item.version,title:item.title,description:item.description,
   due_date:item.due_date,status:status||item.status,responsible_id:item.responsible_id
  };
 }
 function eventRow(item){
  const row=make("article","tm-work-line");
  const copy=make("div","tm-work-line-copy");
  const subtitle=[labels[item.kind]||"Evento",item.starts_at+"–"+item.ends_at,
   item.participants,item.responsible_name].filter(Boolean).join(" · ");
  copy.append(make("strong","tm-work-line-title",item.title),
   make("span","tm-work-line-details",subtitle));
  if((item.block_professional_names||[]).length)
   copy.append(make("span","tm-work-line-details tm-work-line-blocked","Agenda bloqueada: "+item.block_professional_names.join(", ")));
  for(const c of item.agenda_conflicts||[])
   copy.append(make("span","tm-work-line-details tm-work-line-conflict","Já marcada: "+c.customer+" às "+c.start+" ("+c.professional+") — reagenda em Marcações."));
  const actions=make("div","tm-work-line-actions");
  const edit=make("button","tm-work-line-action","Editar");edit.type="button";
  edit.setAttribute("aria-label","Editar evento "+item.title);
  edit.addEventListener("click",()=>openEvent(item));
  if(!isStaffView()||ownsItem(item))actions.append(edit);
  row.append(copy,actions);return row;
 }
 function taskRow(item){
  const row=make("article","tm-work-line");
  const copy=make("div","tm-work-line-copy");
  const subtitle=[item.due_date?readable(item.due_date):"Sem prazo",item.responsible_name].filter(Boolean).join(" · ");
  const title=make("strong","tm-work-line-title",item.title);
  if(item.status==="done")title.style.textDecoration="line-through";
  const details=make("span","tm-work-line-details",subtitle);
  if(item.status==="open"&&item.due_date&&item.due_date<today())details.classList.add("tm-work-overdue");
  copy.append(title,details);
  if(item.description)copy.append(make("span","tm-work-line-details",item.description));
  const actions=make("div","tm-work-line-actions");
  const status=make("span","tm-work-task-state "+(item.status==="done"?"is-done":"is-open"),item.status==="done"?"Concluída":"Por fazer");
  actions.append(status);
  const toggle=make("button","tm-work-line-action "+(item.status==="done"?"is-secondary":"is-primary"),item.status==="done"?"Reabrir":"Concluir");
  toggle.type="button";
  toggle.addEventListener("click",async()=>{
   toggle.disabled=true;
   try{
    await api("/tasks/"+encodeURIComponent(item.id),"PUT",taskBody(item,item.status==="done"?"open":"done"));
    await Promise.all([refreshTasks(),refreshDashboardTasks()]);
   }catch(error){$("tm-work-task-list").prepend(make("p","tm-work-empty",error.message));}
   finally{toggle.disabled=false;}
  });
  const edit=make("button","tm-work-line-action is-secondary","Editar");edit.type="button";
  edit.addEventListener("click",()=>openTask(item));
  actions.append(toggle,edit);
  row.append(copy,actions);return row;
 }
 function selectedDates(){
  return [...document.querySelectorAll("#tm-appointments-days .tm-appointments-day")].map(x=>x.dataset.date).filter(Boolean);
 }
 async function refreshEvents(){
  if(!page)return;
  // Nutricionistas (18/12/2026): veem as reuniões da equipa (só leitura).
  const dates=selectedDates();
  if(!dates.length)return;
  const token=++eventRequest;
  const list=$("tm-work-agenda-list");
  list.replaceChildren(make("p","tm-work-empty tm-loading","A carregar eventos internos…"));
  try{
   const data=await api("/events?"+new URLSearchParams({from:dates[0],to:dates[dates.length-1]}));
   if(token!==eventRequest)return;
   events=data.events||[];
   for(const card of document.querySelectorAll("#tm-appointments-days .tm-appointments-day")){
    card.querySelectorAll(".tm-work-calendar-event").forEach(node=>node.remove());
    const dayEvents=events.filter(e=>e.event_date===card.dataset.date);
    // No Mês: um evento por dia e «+N mais» (08/12/2026).
    const isMonth=document.getElementById("tm-appointments-days")?.classList.contains("is-month");
    for(const item of isMonth?dayEvents.slice(0,1):dayEvents){
     const event=make("span","tm-work-calendar-event",item.starts_at+" "+item.title);
     event.title=item.starts_at+"–"+item.ends_at+" · "+item.title;
     card.append(event);
    }
    if(isMonth&&dayEvents.length>1){const more=make("span","tm-work-calendar-event tm-appt-calendar-more","+"+(dayEvents.length-1)+(dayEvents.length===2?" evento":" eventos"));more.title=dayEvents.map(e=>e.starts_at+" "+e.title).join("\n");card.append(more);}
   }
   const date=dateInPage();
   const visible=events.filter(x=>x.event_date===date);
   list.replaceChildren();
   if(!visible.length)list.append(make("p","tm-work-empty","Sem eventos internos neste dia."));
   else visible.forEach(e=>list.append(eventRow(e)));
  }catch(error){
   if(token===eventRequest)list.replaceChildren(make("p","tm-work-empty",error.message));
  }
 }
 async function refreshTasks(){
  if(!dashboard)return;
  const token=++taskRequest;
  const filter=taskFilter;
  const list=$("tm-work-task-list");
  list.replaceChildren(make("p","tm-work-empty tm-loading","A carregar tarefas…"));
  try{
   const data=await api("/tasks?status="+encodeURIComponent(filter));
   if(token!==taskRequest)return;
   tasks=data.tasks||[];
   list.replaceChildren();
   if(!tasks.length)list.append(make("p","tm-work-empty","Sem tarefas nesta categoria."));
   else tasks.forEach(task=>list.append(taskRow(task)));
   if(data.truncated)list.append(make("p","tm-work-empty","Lista limitada. Utiliza os filtros para encontrar outras tarefas."));
  }catch(error){
   if(token===taskRequest)list.replaceChildren(make("p","tm-work-empty",error.message));
  }
 }
 // The Dashboard shows an empty checkbox until a task is completed.
 // Completed tasks remain visible for 24 hours and can be reopened.
 async function refreshDashboardTasks(){
  if(!dashboard||dashboard.hidden)return;
  const token=++dashRequest,list=$("tm-db-tasks-list");
  if(!list)return;
  if(taskExpiryTimer!==null){clearTimeout(taskExpiryTimer);taskExpiryTimer=null;}
  list.replaceChildren(make("p","tm-db-task-empty tm-loading","A carregar tarefas…"));
  try{
   const data=await api("/tasks?status=all");
   if(token!==dashRequest)return;
   const all=data.tasks||[];
   const pending=all.filter(item=>item.status==="open");
   const nowSeconds=Date.now()/1000;
   const completed=all.filter(item=>item.status==="done" &&
    Number(item.completed_at)>0 &&
    Number(item.completed_at)<=nowSeconds &&
    nowSeconds-Number(item.completed_at)<24*60*60
   ).sort((a,b)=>Number(b.completed_at)-Number(a.completed_at));
   // Up to three lines; keep at most one recently completed task visible.
   const visible=completed.length?pending.slice(0,2).concat(completed.slice(0,1)):
    pending.slice(0,3);
   list.replaceChildren();
   if(!visible.length){
    list.append(make("p","tm-db-task-empty",all.length?"Sem tarefas pendentes.":"Ainda não há tarefas."));
    return;
   }
   if(completed.length){
    // Refresh at the expiry boundary so completed rows do not linger.
    const nextExpiry=Math.min(...completed.map(item=>Number(item.completed_at)*1000+24*60*60*1000));
    taskExpiryTimer=setTimeout(refreshDashboardTasks,Math.max(100,nextExpiry-Date.now()+100));
   }
   for(const item of visible){
    const isDone=item.status==="done";
    const row=make("div","tm-db-task-row"+(isDone?" is-done":""));
    const toggle=make("button","tm-db-task-check"+(isDone?" is-done":""));
    toggle.type="button";
    toggle.setAttribute("aria-pressed",String(isDone));
    toggle.setAttribute("aria-label",(isDone?"Reabrir tarefa: ":"Concluir tarefa: ")+item.title);
    if(isDone)toggle.innerHTML='<svg fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" viewBox="0 0 24 24" aria-hidden="true"><path d="M5.5 12.5 10 17l8.5-10"/></svg>';
    toggle.addEventListener("click",async()=>{
     toggle.disabled=true;
     try{
      await api("/tasks/"+encodeURIComponent(item.id),"PUT",taskBody(item,isDone?"open":"done"));
      await Promise.all([refreshDashboardTasks(),refreshTasks()]);
     }catch(error){
      list.prepend(make("p","tm-db-task-empty",error.message));
      toggle.disabled=false;
     }
    });
    const copy=make("div","tm-db-task-copy");
    const edit=make("button","tm-db-task-title tm-db-task-edit",item.title);
    edit.type="button";edit.setAttribute("aria-label","Editar tarefa: "+item.title);
    edit.addEventListener("click",()=>openTask(item));
    copy.append(edit);
    const due=item.due_date?(item.due_date<today()?"Em atraso":
     item.due_date===today()?"Hoje":readable(item.due_date)):"Sem prazo";
    copy.append(make("span","tm-db-task-meta",(isDone?"Concluída · ":"")+due+" · "+
     (item.responsible_name||"Equipa")));
    row.append(toggle,copy);list.append(row);
   }
  }catch(error){
   if(token===dashRequest)list.replaceChildren(make("p","tm-db-task-empty",error.message));
  }
 }
 function setTaskFilter(value){
  taskFilter=value;
  document.querySelectorAll("#tm-work-tasks-dialog [data-tm-task-filter]").forEach(button=>{
   const active=button.dataset.tmTaskFilter===value;
   button.classList.toggle("is-selected",active);
   button.setAttribute("aria-pressed",String(active));
  });
  refreshTasks();
 }
 function openTasksManager(){
  const dialog=$("tm-work-tasks-dialog");
  if(!dialog||dialog.open)return;
  dialog.showModal();
  setTaskFilter("all");
 }
 window.tmDashboardWorkRefresh=refreshDashboardTasks;
 if(dashboard){
  const add=$("tm-db-miniagenda-new"),menu=$("tm-db-add-menu");
  if(add&&menu){
   function closeMenu(){menu.hidden=true;add.setAttribute("aria-expanded","false");}
   function updateMenuLinks(){
    const date=add.dataset.date||today();
    const booking=menu.querySelector('[data-work-quick="booking"]');
    const event=menu.querySelector('[data-work-quick="event"]');
    booking.href=add.dataset.bookingHref||"/admin-appointments?new=1#agenda";
    event.href="/admin-appointments?"+new URLSearchParams({date,new:"event",view:"day"})+"#agenda";
   }
   add.addEventListener("click",()=>{
    updateMenuLinks();
    menu.hidden=!menu.hidden;
    add.setAttribute("aria-expanded",String(!menu.hidden));
    if(!menu.hidden)menu.querySelector("a")?.focus();
   });
   document.addEventListener("click",e=>{if(!menu.contains(e.target)&&!add.contains(e.target))closeMenu();});
   document.addEventListener("keydown",e=>{if(e.key==="Escape"&&!menu.hidden){closeMenu();add.focus();}});
   menu.addEventListener("keydown",e=>{
    if(!["ArrowDown","ArrowUp","Home","End"].includes(e.key))return;
    e.preventDefault();
    const links=[...menu.querySelectorAll("[role=menuitem]")];
    const current=links.indexOf(document.activeElement);
    const next=e.key==="Home"?0:e.key==="End"?links.length-1:
     (current+(e.key==="ArrowDown"?1:-1)+links.length)%links.length;
    links[next]?.focus();
   });
   menu.querySelectorAll("a").forEach(link=>link.addEventListener("click",closeMenu));
   menu.querySelector("[data-work-quick=task]")?.addEventListener("click",()=>{closeMenu();openTask();});
  }
  const dashObserver=new MutationObserver(()=>{
   if(!dashboard.hidden)refreshDashboardTasks();
  });
  dashObserver.observe(dashboard,{attributes:true,attributeFilter:["hidden"]});
  if(!dashboard.hidden)refreshDashboardTasks();
 }
 if(dashboard){
  $("tm-db-tasks-open").addEventListener("click",openTasksManager);
  $("tm-db-tasks-add").addEventListener("click",()=>openTask());
  document.querySelectorAll("#tm-work-tasks-dialog [data-tm-task-filter]").forEach(button=>{
   button.addEventListener("click",()=>setTaskFilter(button.dataset.tmTaskFilter));
  });
  $("tm-work-task-form").addEventListener("submit",async e=>{
   e.preventDefault();showError("tm-work-task-error","");
   const submit=e.target.querySelector('[type="submit"]');submit.disabled=true;
   try{
    const payload=formPayloadTask();
    if(editingTask)payload.version=editingTask.version;
    await api("/tasks"+(editingTask?"/"+encodeURIComponent(editingTask.id):""),
     editingTask?"PUT":"POST",payload);
    $("tm-work-task-dialog").close();
    await Promise.all([refreshTasks(),refreshDashboardTasks()]);
   }catch(error){showError("tm-work-task-error",error);}
   finally{submit.disabled=false;}
  });
  $("tm-work-task-delete").addEventListener("click",async()=>{
   if(!editingTask||!confirm("Eliminar esta tarefa?"))return;
   try{
    await api("/tasks/"+encodeURIComponent(editingTask.id),"DELETE",{version:editingTask.version});
    $("tm-work-task-dialog").close();
    await Promise.all([refreshTasks(),refreshDashboardTasks()]);
   }catch(error){showError("tm-work-task-error",error);}
  });
  for(const dialogId of ["tm-work-task-dialog","tm-work-tasks-dialog"]){
   const dialog=$(dialogId);
   dialog.querySelectorAll("[data-tm-work-close]").forEach(btn=>btn.addEventListener("click",()=>dialog.close()));
   dialog.addEventListener("click",e=>{if(e.target===dialog)dialog.close();});
  }
 }
 if(!page)return;
 $("tm-work-new-event").addEventListener("click",()=>openEvent());
 $("tm-work-event-kind").addEventListener("change",e=>{
  // O tipo já não muda os bloqueios: ficam como a equipa os escolher.
 });
 for(const b of document.querySelectorAll("[data-ev-kind]"))b.addEventListener("click",()=>{
  const select=$("tm-work-event-kind");if(select.value===b.dataset.evKind)return;
  select.value=b.dataset.evKind;select.dispatchEvent(new Event("change",{bubbles:true}));evRefresh();
 });
 for(const b of document.querySelectorAll("[data-ev-minutes]"))b.addEventListener("click",()=>{
  const start=toMin($("tm-work-event-start").value);if(start==null)return;
  $("tm-work-event-end").value=fromMin(Math.min(start+Number(b.dataset.evMinutes),23*60+59));evRefresh();
 });
 let lastStart=null;
 $("tm-work-event-start").addEventListener("focus",e=>{lastStart=toMin(e.target.value);});
 $("tm-work-event-start").addEventListener("change",e=>{
  // Mudar o início mantém a duração.
  const start=toMin(e.target.value),end=toMin($("tm-work-event-end").value);
  if(start!=null&&lastStart!=null&&end!=null&&end>lastStart)$("tm-work-event-end").value=fromMin(Math.min(start+(end-lastStart),23*60+59));
  lastStart=start;evRefresh();
 });
 $("tm-work-event-all")?.addEventListener("click",()=>{
  const boxes=checkedBlocks(),all=boxes.every(x=>x.checked);
  for(const x of boxes)x.checked=!all;blocksTouched=true;evRefresh();
 });
 for(const id of ["tm-work-event-title","tm-work-event-date","tm-work-event-end"])$(id).addEventListener("input",evRefresh);
 $("tm-work-event-blocks").addEventListener("change",evRefresh);
 const eventDialog=$("tm-work-event-dialog");
 eventDialog.querySelectorAll("[data-tm-work-close]").forEach(btn=>btn.addEventListener("click",()=>eventDialog.close()));
 eventDialog.addEventListener("click",e=>{if(e.target===eventDialog)eventDialog.close();});
 $("tm-work-event-form").addEventListener("submit",async e=>{
  e.preventDefault();showError("tm-work-event-error","");
  const submit=e.target.querySelector('[type="submit"]');submit.disabled=true;
  try{
   const payload=formPayloadEvent();
   if(editingEvent)payload.version=editingEvent.version;
   await api("/events"+(editingEvent?"/"+encodeURIComponent(editingEvent.id):""),
    editingEvent?"PUT":"POST",payload);
   eventDialog.close();
   await refreshEvents();
   document.dispatchEvent(new CustomEvent("tm:work-events-changed"));
  }catch(error){showError("tm-work-event-error",error);}
  finally{submit.disabled=false;}
 });
 $("tm-work-event-delete").addEventListener("click",async()=>{
  if(!editingEvent||!confirm("Eliminar este evento interno?"))return;
  try{
   await api("/events/"+encodeURIComponent(editingEvent.id),"DELETE",{version:editingEvent.version});
   eventDialog.close();await refreshEvents();document.dispatchEvent(new CustomEvent("tm:work-events-changed"));
  }catch(error){showError("tm-work-event-error",error);}
 });
 document.addEventListener("tm:appointments-range",refreshEvents);
 // Vista semanal (08/12/2026): carregar num evento da grelha abre a edição.
 document.addEventListener("tm:work-edit-event",e=>{const item=events.find(x=>x.id===e.detail?.id);if(item)openEvent(item);});
 let initialized=false;
 function initializePage(){
  if(initialized||page.hidden)return;
  initialized=true;refreshEvents();
  const params=new URLSearchParams(location.search);
  if(params.get("new")==="event"){
   params.delete("new");
   history.replaceState(null,"",location.pathname+(params.toString()?"?"+params:"")+location.hash);
   openEvent();
  }
 }
 new MutationObserver(initializePage).observe(page,{attributes:true,attributeFilter:["hidden"]});
 initializePage();
})();
