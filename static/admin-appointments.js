"use strict";
/* Sessão lida uma vez para toda a página (18/12/2026): os outros scripts da Agenda usam-na
   para saber se é uma conta de nutricionista e não pedir o que lhe está fechado. */
window.tmApptMe=window.tmApptMe||fetch("/api/me",{credentials:"same-origin",cache:"no-store",headers:{Accept:"application/json"}}).then(r=>r.ok?r.json():null).catch(()=>null);
/* Agendamentos — first-stage administrative shell.
 * No booking is created and no existing appointment is fetched in this phase.
 */
(()=>{
 const byId=id=>document.getElementById(id);
 const root=byId("tm-appointments-root"),auth=byId("tm-appointments-auth");
 // Menu recolhido (ícones) como no resto do backoffice (19/12/2026); abre ao passar o rato.
 if(root){root.classList.add("tm-sidebar-hover-enabled");setTimeout(()=>{for(const a of root.querySelectorAll(".tm-admin-nav-link")){const l=a.querySelector("span:not(.tm-admin-nav-icon)")?.textContent?.trim();if(l&&!a.hasAttribute("title"))a.setAttribute("title",l);if(l&&!a.hasAttribute("aria-label"))a.setAttribute("aria-label",l);}},0);}
 if(!root||!auth)return;
 const tabNames=["agenda","reservas","disponibilidades","configuracao"];
 const range=byId("tm-appointments-range"),days=byId("tm-appointments-days");
 const longRange=new Intl.DateTimeFormat("pt-PT",{timeZone:"UTC",day:"numeric",month:"long",year:"numeric"});
 const monthFormat=new Intl.DateTimeFormat("pt-PT",{timeZone:"UTC",month:"long",year:"numeric"});
 const lisbon=new Intl.DateTimeFormat("en-GB",{timeZone:"Europe/Lisbon",year:"numeric",month:"2-digit",day:"2-digit"});
 function todayInLisbon(){
  const parts=Object.fromEntries(lisbon.formatToParts(new Date()).map(part=>[part.type,part.value]));
  return parts.year+"-"+parts.month+"-"+parts.day;
 }
 function utcDay(iso){return new Date(iso+"T12:00:00Z");}
 function shift(iso,delta){const d=utcDay(iso);d.setUTCDate(d.getUTCDate()+delta);return d.toISOString().slice(0,10);}
 function monday(iso){return shift(iso,-((utcDay(iso).getUTCDay()+6)%7));}
 function shiftMonth(iso,delta){
  const d=utcDay(iso),day=d.getUTCDate();
  const target=new Date(Date.UTC(d.getUTCFullYear(),d.getUTCMonth()+delta+1,0,12));
  target.setUTCDate(Math.min(day,target.getUTCDate()));
  return target.toISOString().slice(0,10);
 }
 const incoming=new URLSearchParams(window.location.search);
 const requestedDate=incoming.get("date");
 const validRequestedDate=requestedDate&&/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(requestedDate)&&
  !Number.isNaN(utcDay(requestedDate).getTime())&&utcDay(requestedDate).toISOString().slice(0,10)===requestedDate;
 let selected=validRequestedDate?requestedDate:todayInLisbon(),view="month";
 function render(){
  const now=todayInLisbon();
  const first=view==="month"?selected.slice(0,7)+"-01":view==="week"?monday(selected):selected;
  const last=view==="month"?shift(shiftMonth(first,1),-1):view==="week"?shift(first,6):selected;
  const dates=Array.from({length:Math.round((utcDay(last)-utcDay(first))/86400000)+1},(_,i)=>shift(first,i));
  range.textContent=view==="month"?monthFormat.format(utcDay(first)):
   view==="day"?longRange.format(utcDay(selected)):
   new Intl.DateTimeFormat("pt-PT",{day:"numeric",month:"short",timeZone:"UTC"}).format(utcDay(first))+" – "+longRange.format(utcDay(last));
  const labels={month:["Mês anterior","Mês seguinte"],week:["Semana anterior","Semana seguinte"],day:["Dia anterior","Dia seguinte"]};
  byId("tm-appointments-previous").setAttribute("aria-label",labels[view][0]);
  byId("tm-appointments-next").setAttribute("aria-label",labels[view][1]);
  days.className="tm-appointments-week is-"+view;
  const layout=document.querySelector(".tm-appt-agenda-layout");if(layout)layout.dataset.view=view;
  byId("tm-appointments-weekdays").hidden=view!=="month";
  days.replaceChildren();
  if(view==="month"){
   for(let i=0;i<(utcDay(first).getUTCDay()+6)%7;i++){
    const blank=document.createElement("span");
    blank.className="tm-appointments-day-blank";blank.setAttribute("aria-hidden","true");days.append(blank);
   }
  }
  for(const iso of dates){
   const node=document.createElement("button");
   node.type="button";
   node.className="tm-appointments-day"+(iso===now?" is-today":"")+(iso===selected?" is-selected":"");
   node.dataset.date=iso;
   node.setAttribute("aria-label",longRange.format(utcDay(iso)));
   node.setAttribute("aria-pressed",String(iso===selected));
   if(iso===now)node.setAttribute("aria-current","date");
   const dayName=document.createElement("small");
   dayName.textContent=new Intl.DateTimeFormat("pt-PT",{timeZone:"UTC",weekday:"short"}).format(utcDay(iso));
   const date=document.createElement("strong");
   date.textContent=view==="month"?String(utcDay(iso).getUTCDate()):
    new Intl.DateTimeFormat("pt-PT",{timeZone:"UTC",day:"2-digit",month:"short"}).format(utcDay(iso));
   node.append(dayName,date);
   node.addEventListener("click",()=>{selected=iso;render();});
   days.append(node);
  }
  // Guardado também: a agenda (outro script) pode ainda não estar a ouvir o primeiro aviso.
  window.tmAppointmentsRange={dates,view,selected};
  document.dispatchEvent(new CustomEvent("tm:appointments-range",{detail:{dates,view,selected}}));
 }
 function setView(next){
  if(!["month","week","day"].includes(next))return;
  view=next;
  try{localStorage.setItem("tm-appt-view",next);}catch(_){}
  for(const btn of document.querySelectorAll("[data-appointments-view]")){
   const active=btn.dataset.appointmentsView===next;
   btn.classList.toggle("is-active",active);
   btn.setAttribute("aria-pressed",String(active));
  }
  render();
 }
 function switchTab(key,changeHistory=false){
  if(!tabNames.includes(key))key="agenda";
  if(window.tmStaffAgenda&&key==="configuracao")key="agenda";
  for(const name of tabNames){
   const active=name===key,tab=byId("tm-appointments-tab-"+name),panel=byId("tm-appointments-panel-"+name);
   panel.hidden=!active;
   tab.classList.toggle("is-active",active);
   tab.setAttribute("aria-selected",String(active));
   tab.tabIndex=active?0:-1;
  }
  if(changeHistory)history.replaceState(null,"",location.pathname+location.search+"#"+key);
 }
 for(const btn of document.querySelectorAll("[data-appointments-tab]")){
  btn.addEventListener("click",()=>switchTab(btn.dataset.appointmentsTab,true));
  btn.addEventListener("keydown",event=>{
   if(!["ArrowRight","ArrowLeft","Home","End"].includes(event.key))return;
   event.preventDefault();
   const current=tabNames.indexOf(btn.dataset.appointmentsTab);
   const next=event.key==="Home"?0:event.key==="End"?tabNames.length-1:
    (current+(event.key==="ArrowRight"?1:-1)+tabNames.length)%tabNames.length;
   const tab=byId("tm-appointments-tab-"+tabNames[next]);
   switchTab(tabNames[next],true);tab.focus();
  });
 }
 document.querySelectorAll("[data-appointments-view]").forEach(btn=>btn.addEventListener("click",()=>setView(btn.dataset.appointmentsView)));
 byId("tm-appointments-today").addEventListener("click",()=>{selected=todayInLisbon();render();});
 byId("tm-appointments-previous").addEventListener("click",()=>{selected=view==="month"?shiftMonth(selected,-1):shift(selected,view==="week"?-7:-1);render();});
 byId("tm-appointments-next").addEventListener("click",()=>{selected=view==="month"?shiftMonth(selected,1):shift(selected,view==="week"?7:1);render();});
 window.addEventListener("hashchange",()=>switchTab(location.hash.slice(1)));
 switchTab(location.hash.slice(1));
 // Vista por defeito: Semana; depois, a última usada neste computador (08/12/2026).
 let storedView="";try{storedView=localStorage.getItem("tm-appt-view")||"";}catch(_){}
 setView(["month","week","day"].includes(incoming.get("view"))?incoming.get("view"):["month","week","day"].includes(storedView)?storedView:"week");

 /* Service/professional catalogue (phase 2). Server is the authority. */
 let csrf="",catalog={services:[],professionals:[]};
 let editingService=null,editingProfessional=null,pendingPhoto=null;
 const euros=new Intl.NumberFormat("pt-PT",{style:"currency",currency:"EUR"});
 const modeLabels={presencial:"Presencial",online:"Online"};
 const $=byId;
 function element(tag,className,text){
  const el=document.createElement(tag);
  if(className)el.className=className;
  if(text!==undefined)el.textContent=String(text);
  return el;
 }
 function feedback(message,isError=false){
  const target=$("tm-appt-catalog-feedback");
  target.textContent=message||"";
  target.classList.toggle("is-error",!!isError);
 }
 function formError(type,message){
  $(type==="service"?"tm-appt-service-error":"tm-appt-professional-error").textContent=message;
 }
 const errors={
  invalid_name:"Indica um nome válido.",
  invalid_category:"Seleciona uma categoria válida.",
  invalid_duration:"A duração deve estar entre 15 e 480 minutos.",
  invalid_price:"Confirma os preços indicados.",
  invalid_formats:"Configura os formatos disponíveis.",
  invalid_mode:"Indica os formatos disponíveis.",
  at_least_one_format:"Seleciona pelo menos um formato.",
  invalid_email:"Confirma o endereço de email.",
  invalid_services:"Um dos serviços selecionados deixou de estar disponível.",
  invalid_professionals:"Um dos profissionais selecionados deixou de estar disponível.",
  service_name_exists:"Já existe um serviço com este nome.",
  professional_email_exists:"Este email já está associado a um profissional.",
  invalid_shopify_id:"Confirma os identificadores Shopify ou deixa-os vazios.",
  variant_requires_product:"Para associar uma variante, indica também o produto Shopify.",
  service_not_found:"O serviço deixou de estar disponível.",
  professional_not_found:"O profissional deixou de estar disponível."
 };
 async function api(path,options={}){
  const hasBody=options.body!==undefined;
  const headers={Accept:"application/json"};
  if(hasBody){headers["Content-Type"]="application/json";headers["X-CSRF-Token"]=csrf;}
  const res=await fetch(path,{credentials:"same-origin",cache:"no-store",...options,headers});
  let data={};
  try{data=await res.json();}catch(_error){}
  if(!res.ok){
   if(res.status===401||res.status===403)throw new Error("A sessão expirou ou não tens acesso. Volta a iniciar sessão.");
   throw new Error(errors[data.error]||"Não foi possível concluir a operação. Tenta novamente.");
  }
  return data;
 }
 const endpoint="/api/v2/admin/appointments";
 function profileAvatar(item,large=false){
  const node=element("span","tm-appt-photo-avatar"+(large?" tm-appt-photo-large":""));
  const initials=(item?.name||"").trim().split(/\s+/).slice(0,2).map(x=>x.charAt(0)).join("").toUpperCase();
  node.textContent=initials||"+";
  if(item?.has_photo&&item.id){
   const img=document.createElement("img");
   img.src=endpoint+"/professionals/"+encodeURIComponent(item.id)+"/photo?v="+(item.photo_updated_at||0);
   img.alt="";img.decoding="async";img.loading="lazy";
   img.addEventListener("error",()=>img.remove());node.append(img);
  }
  return node;
 }

 function statusPill(active){
  return element("span","tm-appt-status"+(active?" is-active":" is-inactive"),active?"Ativo":"Inativo");
 }
 function modesSummary(formats){
  const out=element("div","tm-appt-row-modes");
  for(const mode of ["presencial","online"]){
   const item=formats?.[mode];
   if(!item?.enabled)continue;
   out.append(element("span","tm-appt-mode-badge",modeLabels[mode]+" · "+euros.format((item.price_cents||0)/100)));
  }
  if(!out.childElementCount)out.append(element("span","tm-appt-muted","Sem formatos ativos"));
  return out;
 }
 // Serviços numa tabela compacta (05/12/2026).
 function renderServices(){
  const list=$("tm-appt-services-list");list.replaceChildren();
  if(!catalog.services.length){
   list.append(element("p","tm-appt-placeholder","Ainda não existem serviços. Cria o primeiro para começar."));
   return;
  }
  const table=element("div","tm-appt-svc-table");table.setAttribute("role","table");
  const head=element("div","tm-appt-svc-row is-head");head.setAttribute("role","row");
  for(const label of ["Serviço","Duração","Presencial","Online","Profissionais","Onde",""]){const c=element("span","",label);c.setAttribute("role","columnheader");head.append(c);}
  table.append(head);
  const price=(f,m)=>f?.[m]?.enabled?euros.format((f[m].price_cents||0)/100):"—";
  for(const item of catalog.services){
   const row=element("div","tm-appt-svc-row"+(item.active?"":" is-off"));row.setAttribute("role","row");
   const names=item.professional_ids.map(id=>catalog.professionals.find(p=>p.id===id)?.name).filter(Boolean);
   const who=names.length===catalog.professionals.filter(p=>p.active).length&&names.length>1?"Toda a equipa":names.length?names.join(", "):"Ninguém";
   // Onde (canvas 04/12): No site · Só interno · Inativo.
   const state=element("span","tm-appt-svc-state");
   state.append(!item.active?element("span","tm-appt-status tm-appt-where is-off","Inativo"):
     item.internal_only?element("span","tm-appt-status tm-appt-where is-internal","Só interno"):
     element("span","tm-appt-status tm-appt-where is-site","No site"));
   const button=element("button","tm-appt-edit","Editar");button.type="button";button.dataset.editService=item.id;
   // Telemóvel (30/12/2026): duração e preços numa linha, com o nome de cada formato (no computador há cabeçalho).
   const sum=element("span","tm-appt-svc-sum",item.duration_minutes+" min · Presencial "+price(item.formats,"presencial")+" · Online "+price(item.formats,"online"));
   const cells=[element("strong","",item.name),sum,element("span","tm-appt-svc-dur",item.duration_minutes+" min"),element("span","tm-appt-svc-price",price(item.formats,"presencial")),element("span","tm-appt-svc-price",price(item.formats,"online")),element("span","tm-appt-svc-who",who),state,button];
   for(const c of cells){c.setAttribute("role","cell");row.append(c);}
   table.append(row);
  }
  list.append(table);
 }
 function professionalDot(name){return window.TMProColors?window.TMProColors.cls(name):"";}

 function renderProfessionals(){
  const list=$("tm-appt-professionals-list");list.replaceChildren();
  if(!catalog.professionals.length){
   list.append(element("p","tm-appt-placeholder","Ainda não existem profissionais. Adiciona o primeiro profissional."));
   return;
  }
  // Cartões como no canvas (04/12): ponto de cor, nome, email e formatos, resumo dos serviços.
  // Resumido (08/12/2026): foto, nome e cor; carregar no cartão abre a edição.
  for(const item of catalog.professionals){
   const card=element("button","tm-appt-pro-card"+(item.active?"":" is-off"));
   card.type="button";card.dataset.editProfessional=item.id;card.setAttribute("aria-label","Editar "+item.name);
   const dot=element("span","tm-appt-person-dot "+professionalDot(item.name));dot.setAttribute("aria-hidden","true");
   const name=element("span","tm-appt-pro-name");name.append(element("strong","",item.name),dot);
   card.append(profileAvatar(item),name);
   if(!item.active)card.append(element("span","tm-appt-status tm-appt-where is-off","Inativa"));
   list.append(card);
  }
 }
 async function loadCatalog(){
  const data=await api(endpoint+"/catalog");
  if(!Array.isArray(data.services)||!Array.isArray(data.professionals))throw Error("Resposta inesperada do servidor.");
  catalog=data;
  // Nutricionista com «Só a sua»: a página só conhece a sua profissional (o servidor também só deixa essa).
  const staff=window.tmStaffAgenda;
  if(staff&&staff.level==="own")catalog={...data,professionals:data.professionals.filter(p=>p.id===staff.professionalId)};
  window.TMProColors?.set(data.professionals);renderServices();renderProfessionals();
  window.tmAppointmentsCatalog=catalog;
  document.dispatchEvent(new CustomEvent("tm:appointments-catalog",{detail:catalog}));
  return data;
 }
 function associationChoices(target,items,selected){
  const host=$(target);host.replaceChildren();
  if(!items.length){
   host.append(element("p","tm-appt-form-hint","Ainda não existem opções para associar."));
   return;
  }
  for(const item of items){
   const label=element("label","tm-appt-checkbox tm-appt-choice");
   const checkbox=document.createElement("input");
   checkbox.type="checkbox";checkbox.value=item.id;
   checkbox.checked=selected.includes(item.id);
   label.append(checkbox,element("span","",item.name));
   host.append(label);
  }
 }
 function checkedIds(host){return [...$(host).querySelectorAll('input[type="checkbox"]:checked')].map(el=>el.value);}
 function openService(item){
  editingService=item?.id||null;
  $("tm-appt-service-dialog-title").textContent=item?"Editar serviço":"Novo serviço";
  $("tm-appt-service-form").reset();
  formError("service","");
  $("tm-appt-service-name").value=item?.name||"";
  $("tm-appt-service-category").value=item?.category||"Wellness";
  $("tm-appt-service-duration").value=item?.duration_minutes||45;
  $("tm-appt-service-active").checked=item?.active??true;
  if($("tm-appt-service-internal"))$("tm-appt-service-internal").checked=!!item?.internal_only;
  for(const mode of ["presencial","online"]){
   const f=item?.formats?.[mode];
   $("tm-appt-service-"+mode+"-enabled").checked=f?.enabled??true;
   $("tm-appt-service-"+mode+"-price").value=((f?.price_cents||0)/100).toFixed(2);
   $("tm-appt-service-"+mode+"-product").value=f?.shopify_product_id||"";
   $("tm-appt-service-"+mode+"-variant").value=f?.shopify_variant_id||"";
  }
  associationChoices("tm-appt-service-professionals",catalog.professionals,item?.professional_ids||[]);
  syncServiceWhere();
  $("tm-appt-service-dialog").showModal();
  if(item)$("tm-appt-service-dialog-title").focus({preventScroll:true});else $("tm-appt-service-name").focus();
 }
 // «Onde se marca» (08/12/2026): segmentado ligado à caixa «Só interno».
 function syncServiceWhere(){
  const internal=$("tm-appt-service-internal").checked;
  for(const b of document.querySelectorAll("[data-svc-where]"))b.setAttribute("aria-pressed",String((b.dataset.svcWhere==="internal")===internal));
 }
 for(const b of document.querySelectorAll("[data-svc-where]"))b.addEventListener("click",()=>{$("tm-appt-service-internal").checked=b.dataset.svcWhere==="internal";syncServiceWhere();});
 let selectedColor="";
 function renderColorChoices(current){
  selectedColor=current;
  const host=$("tm-appt-professional-colors");host.replaceChildren();
  const used=new Map(catalog.professionals.filter(p=>p.id!==editingProfessional&&p.active).map(p=>[window.TMProColors?.key(p.name),p.name.split(" ")[0]]));
  for(const [key,label] of (window.TMProColors?.palette||[])){
   const b=element("button","tm-appt-color-swatch is-c-"+key+(key===current?" is-on":""));
   b.type="button";b.setAttribute("role","radio");b.setAttribute("aria-checked",String(key===current));
   b.setAttribute("aria-label",label+(used.has(key)?" (já usada por "+used.get(key)+")":""));
   b.title=label+(used.has(key)?" · já usada por "+used.get(key):"");
   if(used.has(key))b.classList.add("is-used");
   b.addEventListener("click",()=>renderColorChoices(key));
   host.append(b);
  }
 }
 function openProfessional(item){
  editingProfessional=item?.id||null;pendingPhoto=null;
  const avatar=$("tm-appt-form-avatar");
  avatar.replaceChildren();
  const image=profileAvatar(item,true);
  avatar.replaceWith(image);image.id="tm-appt-form-avatar";
  $("tm-appt-photo-input").value="";
  $("tm-appt-photo-remove").hidden=!item?.has_photo;
  $("tm-appt-professional-dialog-title").textContent=item?"Editar profissional":"Novo profissional";
  $("tm-appt-professional-form").reset();
  formError("professional","");
  $("tm-appt-professional-name").value=item?.name||"";
  $("tm-appt-professional-email").value=item?.email||"";
  $("tm-appt-professional-active").checked=item?.active??true;
  $("tm-appt-professional-presencial").checked=item?.presencial_enabled??true;
  $("tm-appt-professional-online").checked=item?.online_enabled??true;
  associationChoices("tm-appt-professional-services",catalog.services,item?.service_ids||[]);
  // Cor na agenda: a guardada, a de sempre (Raquel/Juliana/Beatriz) ou, numa nova, a primeira livre.
  const used=new Set(catalog.professionals.filter(p=>p.id!==item?.id).map(p=>window.TMProColors?.key(p.name)));
  const free=(window.TMProColors?.palette||[]).map(x=>x[0]).find(k=>!used.has(k))||"violet";
  renderColorChoices(item?(window.TMProColors?.key(item.name)||free):free);
  $("tm-appt-professional-dialog").showModal();
  if(item)$("tm-appt-professional-dialog-title").focus({preventScroll:true});else $("tm-appt-professional-name").focus();
 }
 $("tm-appt-photo-input").addEventListener("change",async event=>{
  const file=event.currentTarget.files?.[0];
  if(!file)return;
  if(!["image/jpeg","image/png","image/webp"].includes(file.type)||file.size>3*1024*1024){
   formError("professional","Escolhe uma fotografia JPG, PNG ou WebP até 3 MB.");
   event.currentTarget.value="";return;
  }
  try{
   const data=await new Promise((resolve,reject)=>{
    const reader=new FileReader();
    reader.onload=()=>resolve(reader.result);
    reader.onerror=()=>reject(Error("Não foi possível ler a fotografia."));
    reader.readAsDataURL(file);
   });
   pendingPhoto={action:"set",data};
   const avatar=$("tm-appt-form-avatar");avatar.replaceChildren();
   const img=document.createElement("img");img.alt="";img.src=data;avatar.append(img);
   $("tm-appt-photo-remove").hidden=false;formError("professional","");
  }catch(error){formError("professional",error.message);}
 });
 $("tm-appt-photo-remove").addEventListener("click",()=>{
  pendingPhoto={action:"delete"};
  const avatar=$("tm-appt-form-avatar");avatar.replaceChildren();
  const name=$("tm-appt-professional-name").value.trim();
  avatar.textContent=name.split(/\s+/).slice(0,2).map(w=>w.charAt(0)).join("").toUpperCase()||"+";
  $("tm-appt-photo-remove").hidden=true;
  $("tm-appt-photo-input").value="";
 });

 $("tm-appt-create-service").addEventListener("click",()=>openService());
 $("tm-appt-create-professional").addEventListener("click",()=>openProfessional());
 $("tm-appt-services-list").addEventListener("click",event=>{
  const btn=event.target.closest("button[data-edit-service]");
  if(!btn)return;
  const item=catalog.services.find(s=>s.id===btn.dataset.editService);
  if(item)openService(item);
 });
 $("tm-appt-professionals-list").addEventListener("click",event=>{
  const btn=event.target.closest("button[data-edit-professional]");
  if(!btn)return;
  const item=catalog.professionals.find(p=>p.id===btn.dataset.editProfessional);
  if(item)openProfessional(item);
 });
 for(const btn of document.querySelectorAll("[data-close-appointment-dialog]")){
  btn.addEventListener("click",()=>btn.closest("dialog")?.close());
 }
 function priceCents(id){
  const value=$(id).value.trim();
  if(!/^\d{1,5}(?:\.\d{1,2})?$/.test(value))throw new Error("Indica um preço válido com até duas casas decimais.");
  return Math.round(Number(value)*100);
 }
 async function submitForm(event,type){
  event.preventDefault();
  const form=event.currentTarget;
  if(!form.reportValidity())return;
  const submit=form.querySelector('[type="submit"]');
  submit.disabled=true;formError(type,"");
  try{
   let payload,url,method;
   if(type==="service"){
    const formats={};
    for(const mode of ["presencial","online"]){
     formats[mode]={
      enabled:$("tm-appt-service-"+mode+"-enabled").checked,
      price_cents:priceCents("tm-appt-service-"+mode+"-price"),
      shopify_product_id:$("tm-appt-service-"+mode+"-product").value.trim(),
      shopify_variant_id:$("tm-appt-service-"+mode+"-variant").value.trim()
     };
    }
    payload={
     name:$("tm-appt-service-name").value.trim(),
     category:$("tm-appt-service-category").value,
     duration_minutes:Number($("tm-appt-service-duration").value),
     active:$("tm-appt-service-active").checked,
     internal_only:!!$("tm-appt-service-internal")?.checked,
     formats,
     professional_ids:checkedIds("tm-appt-service-professionals")
    };
    method=editingService?"PUT":"POST";
    url=endpoint+"/services"+(editingService?"/"+encodeURIComponent(editingService):"");
   }else{
    payload={
     name:$("tm-appt-professional-name").value.trim(),
     email:$("tm-appt-professional-email").value.trim(),
     active:$("tm-appt-professional-active").checked,
     presencial_enabled:$("tm-appt-professional-presencial").checked,
     color:selectedColor,
     online_enabled:$("tm-appt-professional-online").checked,
     service_ids:checkedIds("tm-appt-professional-services")
    };
    method=editingProfessional?"PUT":"POST";
    url=endpoint+"/professionals"+(editingProfessional?"/"+encodeURIComponent(editingProfessional):"");
   }
   const saved=await api(url,{method,body:JSON.stringify(payload)});
   let photoWarning="";
   if(type==="professional"&&pendingPhoto){
    const id=editingProfessional||saved.id;
    const photoUrl=endpoint+"/professionals/"+encodeURIComponent(id)+"/photo";
    try{
     if(pendingPhoto.action==="set")await api(photoUrl,{method:"PUT",body:JSON.stringify({photo:pendingPhoto.data})});
     else if(pendingPhoto.action==="delete")await api(photoUrl,{method:"DELETE",body:"{}"});
     pendingPhoto=null;
    }catch(photoError){photoWarning="Os dados foram guardados, mas a fotografia não foi atualizada: "+photoError.message;}
   }
   form.closest("dialog").close();
   feedback(photoWarning||(type==="service"?"Serviço guardado com sucesso.":"Profissional guardado com sucesso."),!!photoWarning);
   try{await loadCatalog();}
   catch(error){feedback("Alteração guardada, mas não foi possível atualizar a lista. Reabre a página para confirmar.",true);}
  }catch(error){formError(type,error.message);}
  finally{submit.disabled=false;}
 }
 $("tm-appt-service-form").addEventListener("submit",event=>submitForm(event,"service"));
 $("tm-appt-professional-form").addEventListener("submit",event=>submitForm(event,"professional"));

 // Conta de nutricionista (18/12/2026): Agenda e Marcações; Disponibilidades, Configuração e
 // eventos internos continuam só para administradores.
 function staffAgenda(user,level){
  window.tmStaffAgenda={level,professionalId:user.professional_id||""};
  document.documentElement.classList.add("tm-staff");
  for(const id of ["tm-appointments-tab-configuracao"]){
   const node=byId(id);if(node)node.style.setProperty("display","none","important");
  }
  // As reuniões da equipa aparecem na Agenda delas (só leitura); criar fica com os administradores.
  window.tmStaffNav?.(user);
  switchTab(location.hash.slice(1));
 }
 async function validate(){
  try{
   const data=await window.tmApptMe;
   if(!data)throw new Error("unauthorized");
   const level=data.user?.role==="nutritionist"?(data.user.access||{}).agenda:"";
   if(data.user?.role!=="admin"&&!(level&&level!=="none"))throw new Error("forbidden");
   if(level)staffAgenda(data.user,level);
   csrf=data.csrf||"";
   auth.hidden=true;root.hidden=false;
   try{await loadCatalog();}catch(error){feedback(error.message,true);}
  }catch(error){
   const title=document.createElement("h1");
   title.textContent="Acesso reservado";
   const explanation=document.createElement("p");
   explanation.textContent="É necessário iniciar sessão como administrador para aceder à Agenda.";
   const back=document.createElement("a");
   back.href="/";back.textContent="Entrar no backoffice";
   auth.replaceChildren(title,explanation,back);
  }
 }
 validate();
})();
