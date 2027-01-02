"use strict";
const names={breakfast:"Pequeno-almoço",lunch:"Almoço",snack:"Lanche",dinner:"Jantar",supper:"Ceia"};
const colors={orange:"Laranja",yellow:"Amarelo",blue:"Azul",green:"Verde",vp:"VP · Verde preparação"};
const $=id=>document.getElementById(id);
let csrf="",athletes=[],model=null,calendarMonth=new Date(),selectedCalendarDay=null,validatedPlansByColor={},mealOptionsByColor={};
var calendarMulti={on:false,dates:new Set()};
// A colour edit is local to this player until Guardar. Never mix it into
// published options, effective nutrition totals or server-side overrides.
const planningColorDraft=new Map();
// 20/12/2026: mudar o microciclo de um dia também fica por guardar, na mesma barra das cores
// (Retroceder / Guardar). Chave: data → {date,value(classificação ou null = automático),original,auto}.
const planningClassDraft=new Map();
function planningDraftCount(){return planningColorDraft.size+planningClassDraft.size;}
function planningClassPending(date){
 return planningColorDraftOwner===model?.athlete?.id?planningClassDraft.get(date):undefined;
}
function planningClassLabel(change){return change.value||("Automático · "+(change.auto||"Geral"));}
let planningColorDraftOwner=null,planningColorSaving=false,planningAdminSessionId=null;
let planningColorToastTimer=null;
function clearPlanningColorToast(){
 if(planningColorToastTimer!==null){window.clearTimeout(planningColorToastTimer);planningColorToastTimer=null;}
 const toast=$("planning-color-toast");if(toast)toast.textContent="";
 const saved=$("planning-color-saved");
 if(saved&&saved.textContent){saved.textContent="";planningColorRefreshBar();}
}
function showPlanningColorToast(){
 clearPlanningColorToast();
 const toast=$("planning-color-toast");if(!toast)return;
 toast.textContent="Alterações guardadas";if(toast.dataset)toast.dataset.source="colors";
 const saved=$("planning-color-saved");if(saved)saved.textContent=toast.textContent;
 planningColorRefreshBar();
 planningColorToastTimer=window.setTimeout(clearPlanningColorToast,3000);
}
function planningColorKey(date,meal){return date+"|"+meal;}
function planningColorPending(date,meal){
 return planningColorDraftOwner===model?.athlete?.id?planningColorDraft.get(planningColorKey(date,meal)):undefined;
}
function planningColorBase(day,meal){
 const entry=model?.colors?.includes("general")?effectiveAdminColorsByDay[day.date]?.[meal]:null;
 if(entry&&Object.hasOwn(entry,"automatic_color"))return entry.automatic_color||"";
 return model?.classifications.find(r=>r.name===(day.classification||"Geral"))?.meals?.[meal]||"";
}
function planningColorDisplay(day,meal,saved){
 const change=planningColorPending(day.date,meal);
 if(!change)return saved||"none";
 return change.value===""?(planningColorBase(day,meal)||"none"):change.value;
}
// Keep the single action row in the open day, or at the calendar footer
// while no day is open. Move it before replacing the day DOM.
function planningColorPlaceBar(host=null){
 const bar=$("planning-color-actions");if(!bar)return;
 const target=host||$("planning-color-fallback");
 if(target)target.append(bar);
}
function planningColorRefreshBar(){
 const bar=$("planning-color-actions");if(!bar)return;
 const count=planningDraftCount(),days=new Set([...planningColorDraft.values(),...planningClassDraft.values()].map(x=>x.date)).size;
 // O próprio cartão confirma «Alterações guardadas» (computador e telemóvel).
 const justSaved=!!$("planning-color-saved")?.textContent&&!count;
 bar.hidden=!count&&!planningColorSaving&&!justSaved;
 bar.classList?.toggle("is-saved",justSaved&&!planningColorSaving);
 $("planning-color-summary").textContent=planningColorSaving?"A guardar alterações…":"Alterações por guardar";
 $("planning-color-count").textContent=count+" "+(count===1?"alteração":"alterações")+" · "+days+" "+(days===1?"dia":"dias");
 $("planning-color-save").disabled=planningColorSaving||!count;
 $("planning-color-undo").disabled=planningColorSaving||!count;
}
function planningColorRefreshGrid(){
 const apply=(el,day,meal)=>{
  const change=planningColorPending(day,meal);
  const color=change?(change.value||el.dataset.modelColor||"none"):el.dataset.savedColor;
  el.classList.toggle("is-color-draft",!!change);
  if(el.classList.contains("day-color-dot")){
   el.className="day-color-dot"+(color&&color!=="none"?" meal-"+color:"")+(change?" is-color-draft":"");
   el.title=names[meal]+": "+(colors[color]||"Sem refeição")+(change?" · Por guardar":"");
  }else{
   el.dataset.color=color||"none";
   const marker=el.querySelector(".planning-color-draft-label");
   if(marker)marker.hidden=!change;
   if(!el.dataset.savedAriaLabel)el.dataset.savedAriaLabel=el.getAttribute("aria-label")||"";
   el.setAttribute("aria-label",change?names[meal]+" · "+day+" · Cor por guardar":el.dataset.savedAriaLabel);
  }
 };
 document.querySelectorAll("#calendar-days .day-color-dot[data-date],#planning-week-grid .planning-week-meal[data-date]").forEach(el=>apply(el,el.dataset.date,el.dataset.meal));
 document.querySelectorAll("#calendar-days .calendar-day-type[data-date]").forEach(el=>{
  const change=planningClassPending(el.dataset.date);
  if(change)el.textContent=planningClassLabel(change);
  else if(el._saved)el.replaceChildren(...el._saved.map(n=>n.cloneNode(true)));
  el.closest(".calendar-day")?.classList.toggle("is-class-draft",!!change);
 });
}
function planningColorRefreshDetail(){
 const day=window.currentNutritionDay,host=$("day-preview");
 if(day&&day.date===selectedCalendarDay&&host&&!host.hidden)renderDayPreview(day,host);
}
function planningColorStage(day,meal,value){
 if(planningColorSaving||!model||String(model.athlete.id)!==$("athlete").value)return;
 const owner=model.athlete.id,key=planningColorKey(day.date,meal);
 if(planningColorDraft.size&&planningColorDraftOwner!==owner)return;
 planningColorDraftOwner=owner;
 clearPlanningColorToast();
 $("planning-color-feedback").textContent="";
 const previous=planningColorDraft.get(key);
 const original=previous?previous.original:(dayColorOverrides[key]||"");
 if(value===original)planningColorDraft.delete(key);
 else planningColorDraft.set(key,{date:day.date,meal,value,original});
 if(!planningColorDraft.size)planningColorDraftOwner=null;
 planningColorRefreshBar();planningColorRefreshGrid();planningColorRefreshDetail();
}
function planningClassStage(day,classification){
 if(planningColorSaving||!model||String(model.athlete.id)!==$("athlete").value)return;
 const owner=model.athlete.id;
 if(planningDraftCount()&&planningColorDraftOwner!==owner)return;
 planningColorDraftOwner=owner;
 clearPlanningColorToast();
 $("planning-color-feedback").textContent="";
 const previous=planningClassDraft.get(day.date);
 const original=previous?previous.original:(day.classification_override??null);
 if(classification===original)planningClassDraft.delete(day.date);
 else planningClassDraft.set(day.date,{date:day.date,value:classification,original,auto:day.automatic_classification||"Geral"});
 if(!planningDraftCount())planningColorDraftOwner=null;
 planningColorRefreshBar();planningColorRefreshGrid();planningColorRefreshDetail();
}
function planningColorDiscard(){
 if(planningColorSaving)return;
 planningColorDraft.clear();planningClassDraft.clear();planningColorDraftOwner=null;
 $("planning-color-feedback").textContent="";
 planningColorRefreshBar();planningColorRefreshGrid();planningColorRefreshDetail();
}
function planningColorCanLeave(){
 if(planningColorSaving){status("A guardar as cores. Aguarda pela conclusão da gravação.","warn");return false;}
 if(!planningDraftCount())return true;
 if(!window.confirm("Existem alterações por guardar. Queres sair e descartar essas alterações?"))return false;
 planningColorDiscard();return true;
}
// Refresh only the authenticated admin session, never weaken the server CSRF check.
async function planningColorRefreshSession(){
 const me=await request("/api/me",{cache:"no-store"});
 if(!me.user||(me.user.role!=="admin"&&me.user.role!=="nutritionist")||!me.csrf)
  throw Error("A sessão expirou. Inicia sessão novamente antes de guardar.");
 if(!planningAdminSessionId||me.user.id!==planningAdminSessionId)
  throw Error("A conta da sessão mudou. As alterações não foram enviadas.");
 csrf=me.csrf;
}
async function planningColorSave(){
 if(planningColorSaving||!planningDraftCount()||planningColorDraftOwner!==model?.athlete?.id||String(model.athlete.id)!==$("athlete").value)return;
 const owner=planningColorDraftOwner,base="/api/v2/athletes/"+encodeURIComponent(owner);
 const pendingClass=[...planningClassDraft.entries()];
 const pending=[...planningColorDraft.entries()];planningColorSaving=true;clearPlanningColorToast();$("planning-color-feedback").textContent="";planningColorRefreshBar();planningColorRefreshDetail();
 let completed=0,failed=null,sessionReady=false;
 // The browser may have renewed its session while a planning draft was open.
 // Revalidate the same administrator and obtain a fresh token before writing.
 try{await planningColorRefreshSession();sessionReady=true;}
 catch(error){failed=error;}
 // Reuse the current authorized single-meal endpoint. Retain unsaved
 // entries if any request fails; never report partial completion as success.
 // Microciclo primeiro (as cores do modelo dependem dele), pelo mesmo pedido de sempre.
 if(sessionReady)for(const [key,change] of pendingClass){
  try{
   const write=()=>request(base+"/calendar/day-classification",{method:"PUT",body:JSON.stringify({date:change.date,classification:change.value})});
   try{await write();}
   catch(error){
    if(error.message!=="csrf")throw error;
    sessionReady=false;
    await planningColorRefreshSession();sessionReady=true;
    await write();
   }
   planningClassDraft.delete(key);completed++;
  }catch(error){failed=error;break;}
 }
 if(sessionReady&&!failed)for(const [key,change] of pending){
  try{
   const write=()=>request(base+"/calendar/meal-color",{method:"PUT",body:JSON.stringify({date:change.date,meal:change.meal,color:change.value||null})});
   try{await write();}
   catch(error){
    // A csrf rejection is issued before mutation. Retry only that rejection,
    // once, after verifying the same account again; never retry network errors.
    if(error.message!=="csrf")throw error;
    sessionReady=false;
    await planningColorRefreshSession();sessionReady=true;
    await write();
   }
   planningColorDraft.delete(key);completed++;
  }catch(error){failed=error;break;}
 }
 if(!planningDraftCount())planningColorDraftOwner=null;
 try{
  if(sessionReady&&model?.athlete?.id===owner&&$("athlete").value===String(owner))await loadCalendar();
 }catch(error){if(!failed)failed=error;}
 finally{planningColorSaving=false;planningColorRefreshBar();planningColorRefreshGrid();planningColorRefreshDetail();}
 if(failed){
  const message="Guardadas: "+completed+" de "+(pending.length+pendingClass.length)+". "+(planningDraftCount()?"As restantes alterações continuam por guardar. ":"")+"Não foi possível concluir a atualização: "+(failed.message==="csrf"?"Não foi possível validar a sessão. Tenta guardar novamente.":failed.message);
  $("planning-color-feedback").textContent=message;status(message,"warn");
 }
 else if(model?.athlete?.id===owner&&$("athlete").value===String(owner)){status("");showPlanningColorToast();}
}
$("planning-color-save")?.addEventListener("click",planningColorSave);
$("planning-color-undo")?.addEventListener("click",planningColorDiscard);
window.matchMedia("(min-width:681px)").addEventListener("change",planningColorRefreshBar);
window.addEventListener("beforeunload",event=>{if(planningDraftCount()||planningColorSaving){event.preventDefault();event.returnValue="";}});
document.addEventListener("click",event=>{
 const target=event.target.closest?.(".tm-admin-sidebar a,#tm-admin-brand-home");
 if(!target||target.id==="tm-admin-nav-planning"||(!planningDraftCount()&&!planningColorSaving))return;
 if(!planningColorCanLeave()){event.preventDefault();event.stopImmediatePropagation();}
},true);
calendarMonth=new Date(calendarMonth.getFullYear(),calendarMonth.getMonth(),1);
function status(msg,cls=""){const el=$("status");el.textContent=msg;el.className="status "+cls;}
async function request(path,opts={}){const headers={"Accept":"application/json"};if(opts.body){headers["Content-Type"]="application/json";}if(opts.method&&opts.method!=="GET"){headers["X-CSRF-Token"]=csrf;}const r=await fetch(path,{credentials:"same-origin",...opts,headers});let out;try{out=await r.json();}catch{out={error:"Resposta inválida do servidor"};}if(!r.ok)throw Error(out.error||"Pedido falhou");return out;}
/* Conta de nutricionista em Clientes (18/12/2026): só a lista e as fichas das suas pessoas.
   Sem Início nem o resto do backoffice; o servidor só deixa ver e alterar o que é dela. */
function startStaff(me,home){
 window.tmStaffUser=me.user;document.documentElement.classList.add("tm-staff");
 const acc=me.user.access||{},root=document.documentElement;
 root.dataset.staffApp=acc.app||"none";root.dataset.staffAgenda=acc.agenda||"none";root.dataset.staffCriar=acc.criar||"none";
 csrf=me.csrf;planningAdminSessionId=me.user.id;
 $("admin-account-identity").textContent=me.user.name+" · "+me.user.email;
 $("admin-login-panel").hidden=true;$("tm-admin-legacy").hidden=true;$("admin-workspace").hidden=false;
 const athletesLoading=loadAthletes(undefined,false);window.tmAdminRosterReady=athletesLoading;
 window.tmStaffNav?.(me.user);setTimeout(()=>window.tmStaffNav?.(me.user),300);
 // Sem Início: o botão de voltar ao Dashboard não aparece.
 $("tm-dashboard-return-button")?.style.setProperty("display","none","important");
 athletesLoading.then(()=>status("")).catch(()=>{});
 // Início (18/12/2026): o mesmo resumo do dia, só com as suas pessoas; sem tarefas, chat nem atalhos de criar.
 const hideAdminTools=()=>{for(const id of ["tm-db-client-scope","tm-db-chat-open","tm-db-chef-open"])
  $(id)?.style.setProperty("display","none","important");};
 hideAdminTools();setTimeout(hideAdminTools,500);setTimeout(hideAdminTools,2000);
 // Sem Planeamento (ex.: só consultas): sem Formulários recentes nem Microciclo semanal (são dos acompanhamentos).
 if(!acc.planeamento||acc.planeamento==="none")for(const id of ["tm-db-forms-title","tm-db-week-title"]){
  const box=$(id)?.closest("section");if(box)box.style.setProperty("display","none","important");
 }
 if(home&&typeof window.tmOpenAdminDashboard==="function")window.tmOpenAdminDashboard();
}
async function start(){try{const me=await request("/api/me");if(me.user&&me.user.role==="nutritionist"){const ac=me.user.access||{},on=k=>ac[k]&&ac[k]!=="none",clients=on("consultas")||on("acompanhamentos"),nav=new URLSearchParams(location.search).get("nav");const anyZone=Object.entries(ac).some(([k,v])=>k!=="criar"&&v&&v!=="none");if(anyZone&&(!nav||nav==="dashboard")){startStaff(me,true);return;}const library=on("planeamento")||on("planos");if((clients&&nav==="players")||(on("planeamento")&&(nav==="planning"||nav==="forms"))||(library&&["food-library","nutrition-supplements","dishes","recipe-library"].includes(nav))){startStaff(me);return;}if(anyZone){location.replace("/");return;}}if(me.user&&me.user.role==="nutritionist"){$("admin-login-panel").hidden=true;$("admin-workspace").hidden=true;const showWaiting=()=>window.tmStaffWaiting&&window.tmStaffWaiting(me);if(window.tmStaffWaiting)showWaiting();else document.addEventListener("DOMContentLoaded",showWaiting,{once:true});return;}if(!me.user||me.user.role!=="admin"){throw Error("login_required");}csrf=me.csrf;planningAdminSessionId=me.user.id;$("admin-account-identity").textContent=me.user.name+" · "+me.user.email;paintMyPhoto(me.user.has_photo,me.user.name);$("admin-login-panel").hidden=true;$("tm-admin-legacy").hidden=true;$("admin-workspace").hidden=false;const navigationVersion=window.tmAdminNavigationVersion||0;const athletesLoading=loadAthletes(undefined,false);window.tmAdminRosterReady=athletesLoading;if((window.tmAdminNavigationVersion||0)===navigationVersion){const params=new URLSearchParams(window.location.search);if(params.get("nav")==="translations"&&typeof window.tmOpenAdminTranslations==="function")window.tmOpenAdminTranslations(params.get("entity_kind"));else if(typeof window.tmOpenAdminDashboard==="function")window.tmOpenAdminDashboard();}await athletesLoading;status("");}catch(e){$("admin-workspace").hidden=true;$("admin-login-panel").hidden=false;}}
$("admin-login-form").addEventListener("submit",async e=>{e.preventDefault();const feedback=$("admin-login-error");feedback.textContent="";try{const loginResult=await fetch("/api/login",{method:"POST",credentials:"same-origin",headers:{"Content-Type":"application/json"},body:JSON.stringify({identifier:$("admin-login-email").value.trim().toLowerCase(),password:$("admin-login-password").value})}).then(async r=>{if(!r.ok)throw Error("invalid_login");try{return await r.json();}catch(_){return {};}});$("admin-login-password").value="";if(loginResult&&loginResult.two_factor&&window.tmStaff2fa){window.tmStaff2fa.begin(loginResult,()=>start());return;}await start();}catch(err){feedback.textContent="Não foi possível iniciar sessão. Confirma as credenciais.";}});
let administratorIdentity=null;
let myAdminPhotoName='';
function paintMyPhoto(hasPhoto,name){
 myAdminPhotoName=name||myAdminPhotoName;
 const initials=$("admin-my-photo-initials"),photo=$("admin-my-photo-image");
 initials.textContent=myAdminPhotoName.trim().split(/\s+/).filter(Boolean).slice(0,2).map(word=>word[0]).join("").toLocaleUpperCase("pt-PT")||"—";
 photo.hidden=!hasPhoto;initials.hidden=!!hasPhoto;
 $("admin-my-photo-remove").hidden=!hasPhoto;
 if(hasPhoto){
  photo.onerror=()=>{photo.hidden=true;initials.hidden=false;};
  photo.src="/api/admin/me/photo?updated="+Date.now();
 }else photo.removeAttribute("src");
}
$("admin-my-photo-input").addEventListener("change",async event=>{
 const input=event.currentTarget,file=input.files?.[0],feedback=$("admin-my-photo-feedback");
 if(!file)return;
 feedback.textContent="";
 if(!["image/jpeg","image/png","image/webp"].includes(file.type)||file.size>3*1024*1024){
  feedback.textContent="Escolhe uma fotografia JPG, PNG ou WebP até 3 MB.";input.value="";return;
 }
 input.disabled=true;$("admin-my-photo-remove").disabled=true;
 try{
  const photo=await new Promise((resolve,reject)=>{
   const reader=new FileReader();
   reader.onload=()=>resolve(reader.result);
   reader.onerror=()=>reject(new Error("Não foi possível ler a fotografia."));
   reader.readAsDataURL(file);
  });
  const result=await request("/api/admin/me/photo",{method:"PUT",body:JSON.stringify({photo})});
  paintMyPhoto(result.has_photo,myAdminPhotoName);
  feedback.textContent="Fotografia de perfil guardada.";
 }catch(error){feedback.textContent="Não foi possível guardar a fotografia. Verifica o formato e tenta novamente.";}
 finally{input.value="";input.disabled=false;$("admin-my-photo-remove").disabled=false;}
});
$("admin-my-photo-remove").addEventListener("click",async()=>{
 if(!confirm("Remover a tua fotografia de perfil?"))return;
 const button=$("admin-my-photo-remove"),feedback=$("admin-my-photo-feedback");
 button.disabled=true;feedback.textContent="";
 try{
  const result=await request("/api/admin/me/photo",{method:"DELETE"});
  paintMyPhoto(result.has_photo,myAdminPhotoName);
  feedback.textContent="Fotografia removida.";
 }catch(error){feedback.textContent="Não foi possível remover a fotografia.";}
 finally{button.disabled=false;}
});
async function loadAdminAccounts(){
 const res=await request("/api/admins");
 const host=$("admin-users-list");host.replaceChildren();
 for(const a of res.admins){
  const row=document.createElement("p");
  row.textContent=a.name+" · "+a.email+" · "+(a.active?"Ativo":"Inativo")+(a.activated?"":" · Por ativar");
  host.append(row);
 }
}
$("tm-admin-nav-account").addEventListener("click",()=>{const panel=$("admin-account-panel");if(panel.hidden)$("admin-account-toggle").click();panel.scrollIntoView({behavior:"smooth",block:"start"});});

$("admin-account-toggle").onclick=async()=>{
 const panel=$("admin-account-panel");panel.hidden=!panel.hidden;
 $("admin-account-toggle").setAttribute("aria-expanded",String(!panel.hidden));
 if(!panel.hidden)try{await loadAdminAccounts();}catch(e){$("admin-invite-feedback").textContent=e.message;}
};
$("admin-password-form").onsubmit=async e=>{
 e.preventDefault();const feedback=$("admin-password-feedback");feedback.textContent="";
 try{
  await request("/api/password",{method:"POST",body:JSON.stringify({current_password:$("admin-current-password").value,new_password:$("admin-new-password").value})});
  $("admin-current-password").value="";$("admin-new-password").value="";
  feedback.textContent="Palavra-passe alterada. Outras sessões foram terminadas.";
 }catch(err){feedback.textContent="Não foi possível alterar a palavra-passe: "+err.message;}
};
$("admin-invite-form").onsubmit=async e=>{
 e.preventDefault();const feedback=$("admin-invite-feedback");feedback.textContent="";
 try{
  const res=await request("/api/admins",{method:"POST",body:JSON.stringify({name:$("admin-invite-name").value.trim(),email:$("admin-invite-email").value.trim()})});
  $("admin-invite-link").value=res.activation_url;
  $("admin-invite-link-label").hidden=false;$("admin-invite-copy").hidden=false;
  feedback.textContent="Convite criado. Partilha a ligação apenas com o administrador indicado.";
  await loadAdminAccounts();
 }catch(err){feedback.textContent="Não foi possível gerar convite: "+err.message;}
};
$("admin-invite-copy").onclick=async()=>{
 try{await navigator.clipboard.writeText($("admin-invite-link").value);$("admin-invite-feedback").textContent="Ligação copiada.";}
 catch(e){$("admin-invite-feedback").textContent="Seleciona e copia a ligação manualmente.";}
};
$("admin-signout").onclick=async()=>{
 const feedback=$("admin-signout-feedback");feedback.textContent="";
 try{
  await request("/api/logout",{method:"POST",body:"{}"});
  csrf="";planningAdminSessionId=null;$("admin-account-panel").hidden=true;$("admin-workspace").hidden=true;$("admin-login-panel").hidden=false;
  $("admin-login-password").value="";
 }catch(e){feedback.textContent="Não foi possível terminar sessão: "+e.message;}
};
async function loadAthletes(prefer,loadDetails=true){
 const data=await request("/api/v2/athletes");athletes=data.athletes;
 const list=$("athlete"),previous=list.value;
 list.replaceChildren();
 const empty=document.createElement("option");empty.value="";empty.textContent="Selecionar jogador";list.appendChild(empty);
 const chosen=prefer||previous||"";
 // Planeamento: só clientes de acompanhamento; quem já estiver aberto continua visível.
 for(const a of athletes){if(a.followup===false&&a.id!==chosen)continue;const o=document.createElement("option");o.value=a.id;o.textContent=a.name;o.dataset.userId=a.user_id||"";o.dataset.hasPhoto=String(!!a.has_photo);list.appendChild(o);}
 list.value=athletes.some(a=>a.id===chosen)?chosen:"";
 updatePlanningPlayerControls();
 if(!athletes.length){model=null;$("matrix").hidden=true;$("calendar-section").hidden=true;status("Cria o primeiro jogador de teste.");return;}
 if(loadDetails&&list.value)await loadModel();
}
const planningSearch=$("tm-planning-search"),planningResults=$("tm-planning-results"),planningPicker=$("tm-planning-picker"),planningClear=$("tm-planning-clear");
function updatePlanningClear(){
 const show=!!planningSearch.value.trim();
 planningClear.hidden=!show;
 const label=$("athlete").value?"Remover jogador selecionado":"Limpar pesquisa";
 planningClear.setAttribute("aria-label",label);
 planningClear.title=label;
}
const planningNormalize=value=>String(value||"").normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLocaleLowerCase("pt-PT").trim();
function updatePlanningPlayerControls(){
 const select=$("athlete"),avatar=$("tm-planning-avatar");
 if(!select||!avatar)return;
 const name=select.value?(select.selectedOptions[0]?.textContent||""):"";
 avatar.hidden=!name.trim();
 avatar.textContent=name.trim().split(/\s+/).filter(Boolean).slice(0,2).map(v=>v[0]).join("").toLocaleUpperCase("pt-PT");
 const chosen=select.selectedOptions[0];if(chosen?.dataset.hasPhoto==="true"&&chosen.dataset.userId){const img=document.createElement("img");img.className="tm-picker-photo";img.src="/api/players/"+encodeURIComponent(chosen.dataset.userId)+"/photo?thumb=1";img.alt="";img.addEventListener("error",()=>img.remove());avatar.append(img);}
 planningSearch.value=name;
 updatePlanningClear();
 closePlanningResults();
}
function closePlanningResults(){planningResults.hidden=true;planningSearch.setAttribute("aria-expanded","false");planningResults.replaceChildren();}
function renderPlanningResults(){
 const select=$("athlete");
 const query=planningNormalize(planningSearch.value);
 const words=query.split(/\s+/).filter(Boolean);
 planningResults.replaceChildren();
 let count=0;
 for(const option of select.options){
  if(!option.value)continue;
  const name=planningNormalize(option.textContent);
  if(!words.every(term=>name.split(/\s+/).some(part=>part.startsWith(term))))continue;
  const item=document.createElement("button");item.type="button";item.className="tm-planning-result";item.setAttribute("role","option");
  item.setAttribute("aria-selected",String(option.value===select.value));
  item.textContent=option.textContent;
  item.addEventListener("mousedown",event=>event.preventDefault());
  item.addEventListener("click",()=>{
   const previous=select.value;select.value=option.value;closePlanningResults();
   planningSearch.blur();
   planningSearch.value=option.textContent;
   updatePlanningClear();
   if(previous!==select.value)select.dispatchEvent(new Event("change",{bubbles:true}));
  });
  planningResults.append(item);count++;
 }
 if(!count){const empty=document.createElement("div");empty.className="tm-planning-result-empty";empty.textContent="Nenhum cliente encontrado.";planningResults.append(empty);}
 planningResults.hidden=false;planningSearch.setAttribute("aria-expanded","true");
}
planningSearch.addEventListener("focus",renderPlanningResults);
planningSearch.addEventListener("pointerdown",event=>{
 if(document.activeElement===planningSearch&&!planningResults.hidden){event.preventDefault();closePlanningResults();}
});
planningSearch.addEventListener("input",()=>{updatePlanningClear();renderPlanningResults();});
planningClear.addEventListener("click",()=>{
 const select=$("athlete"),hadSelection=!!select.value;
 select.value="";
 planningSearch.value="";
 updatePlanningPlayerControls();
 planningSearch.blur();
 if(hadSelection)select.dispatchEvent(new Event("change",{bubbles:true}));
});
planningSearch.addEventListener("keydown",event=>{
 if(event.key==="Escape"){closePlanningResults();planningSearch.value=$("athlete").value?$("athlete").selectedOptions[0]?.textContent||"":"";updatePlanningClear();planningSearch.blur();}
 if(event.key==="Enter"&&!planningResults.hidden){event.preventDefault();const first=planningResults.querySelector("button");if(first)first.click();}
});
document.addEventListener("pointerdown",event=>{if(!planningPicker.contains(event.target)){closePlanningResults();if(document.activeElement===planningSearch)planningSearch.blur();}});
planningSearch.addEventListener("blur",()=>{closePlanningResults();});
const playerCreateDialog=$("tm-players-create-form"),playerCreateForm=$("tm-player-create-fields"),playerCreateFeedback=$("tm-players-create-feedback");
const playerCreateInputIds=["new-name","new-weight","new-sex","new-username","new-password"];
let playerCreateSubmitting=false;
const playerCreateMessages={
 "new-name":"Introduz o nome do jogador.",
 "new-weight":"Introduz um peso entre 20 e 250 kg.",
 "new-sex":"Seleciona o sexo.",
 "new-username":"O utilizador deve conter entre 4 e 40 letras minúsculas.",
 "new-password":"A palavra-passe deve ter pelo menos 12 caracteres."
};
const playerCreateErrors={};
for(const id of playerCreateInputIds){
 const field=$(id);
 const message=document.createElement("small");
 message.id=id+"-error";
 message.setAttribute("role","alert");
 message.style.cssText="display:none;color:#e9a0ac;font-size:12px;font-weight:400;line-height:1.45;margin-top:6px;";
 field.insertAdjacentElement("afterend",message);
 field.setAttribute("aria-describedby",message.id);
 playerCreateErrors[id]=message;
 const clear=()=>{
  message.textContent="";message.style.display="none";
  field.removeAttribute("aria-invalid");
 };
 field.addEventListener(id==="new-sex"?"change":"input",clear);
}
function clearPlayerCreateErrors(){
 for(const id of playerCreateInputIds){
  playerCreateErrors[id].textContent="";
  playerCreateErrors[id].style.display="none";
  $(id).removeAttribute("aria-invalid");
 }
}
function validatePlayerCreate(values){
 const invalid={
  "new-name":!values.name,
  "new-weight":values.weightRaw===""||!Number.isFinite(values.weight)||values.weight<20||values.weight>250,
  "new-sex":!values.sex,
  "new-username":!/^[a-z]{4,40}$/.test(values.username),
  "new-password":values.password.length<12
 };
 for(const id of playerCreateInputIds){
  const bad=invalid[id];
  playerCreateErrors[id].textContent=bad?playerCreateMessages[id]:"";
  playerCreateErrors[id].style.display=bad?"block":"none";
  if(bad)$(id).setAttribute("aria-invalid","true");
  else $(id).removeAttribute("aria-invalid");
 }
 return playerCreateInputIds.find(id=>invalid[id])||null;
}
function closePlayerCreate(confirmDraft=true){
 if(playerCreateSubmitting)return;
 if(confirmDraft&&playerCreateInputIds.some(id=>$(id).value.trim())&&!window.confirm("Descartar os dados introduzidos para o novo jogador?"))return;
 playerCreateDialog.close();playerCreateForm.reset();playerCreateFeedback.textContent="";clearPlayerCreateErrors();
}
$("tm-planning-cancel-create").addEventListener("click",()=>closePlayerCreate());
playerCreateDialog.addEventListener("cancel",event=>{event.preventDefault();closePlayerCreate();});
playerCreateDialog.addEventListener("click",event=>{
 if(event.target!==playerCreateDialog)return;
 const rect=playerCreateDialog.getBoundingClientRect();
 if(event.clientX<rect.left||event.clientX>rect.right||event.clientY<rect.top||event.clientY>rect.bottom)closePlayerCreate();
});
window.tmOpenPlayerCreate=()=>{
 if(playerCreateDialog.open)return;
 playerCreateForm.reset();playerCreateFeedback.textContent="";clearPlayerCreateErrors();
 playerCreateDialog.showModal();$("new-name").focus();
};
let recipeAccessToken=0;
let recipeCategoryOptions=[];
let selectedRecipeCategories=new Set();
let savedRecipeCategories=new Set();
const recipeCategoryNormalize=value=>String(value||"").normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLocaleLowerCase("pt-PT").trim();
const recipeCategorySearch=$("profile-recipe-category-search");
const recipeCategoryResults=$("profile-recipe-category-results");
function closeRecipeCategoryResults(){
 recipeCategoryResults.hidden=true;
 recipeCategorySearch.setAttribute("aria-expanded","false");
}
function recipeCategoryAccessChanged(){
 return selectedRecipeCategories.size!==savedRecipeCategories.size||
  [...selectedRecipeCategories].some(id=>!savedRecipeCategories.has(id));
}
// 09/12/2026: barra «Alterações por guardar» (Retroceder / Guardar), como nas cores do microciclo.
// Computador: presa ao fundo do ecrã enquanto as Receitas estão abertas; telemóvel: acima da barra de baixo.
function recipeCategoryChangeCount(){
 let n=0;for(const id of selectedRecipeCategories)if(!savedRecipeCategories.has(id))n++;
 for(const id of savedRecipeCategories)if(!selectedRecipeCategories.has(id))n++;return n;
}
function recipeCategoryPendingFeedback(){
 const changed=recipeCategoryAccessChanged(),bar=document.querySelector("#profile-recipe-access .tm-recipe-save-actions");
 if(bar)bar.classList.toggle("has-changes",changed);
 const count=$("profile-recipe-category-count");
 if(count){const n=recipeCategoryChangeCount();count.textContent=n+(n===1?" alteração":" alterações");}
 if(changed)$("profile-recipe-category-feedback").textContent="";
 const meta=$("profile-recipe-summary-meta");
 if(meta){const n=savedRecipeCategories.size;meta.textContent=n?n+(n===1?" categoria visível":" categorias visíveis"):"";}
}
(()=>{
 const bar=document.querySelector("#profile-recipe-access .tm-recipe-save-actions");if(!bar||$("profile-recipe-category-undo"))return;
 const copy=document.createElement("div");copy.className="tm-recipe-save-copy";
 const title=document.createElement("strong");title.textContent="Alterações por guardar";
 const count=document.createElement("small");count.id="profile-recipe-category-count";copy.append(title,count);
 const undo=document.createElement("button");undo.type="button";undo.id="profile-recipe-category-undo";undo.setAttribute("aria-label","Retroceder");undo.title="Retroceder";
 undo.innerHTML='<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m9 14-5-5 5-5M4 9h10a6 6 0 0 1 0 12h-2"/></svg><span>Retroceder</span>';
 undo.addEventListener("click",()=>{selectedRecipeCategories=new Set(savedRecipeCategories);renderRecipeCategoryPicker();recipeCategoryPendingFeedback();});
 bar.prepend(copy);$("profile-recipe-category-save").before(undo);
 const buttons=document.createElement("div");buttons.className="tm-recipe-save-buttons";undo.before(buttons);buttons.append(undo,$("profile-recipe-category-save"));
 const summary=document.querySelector("#profile-recipe-access > summary .tm-menu-accordion-title");
 if(summary&&!$("profile-recipe-summary-meta")){const meta=document.createElement("span");meta.id="profile-recipe-summary-meta";meta.className="tm-accordion-meta";summary.append(meta);}
 window.addEventListener("beforeunload",event=>{if(recipeCategoryAccessChanged()){event.preventDefault();event.returnValue="";}});
 document.addEventListener("click",event=>{
  const target=event.target.closest?.(".tm-admin-sidebar a,.tm-admin-sidebar button,#tm-admin-brand-home,.tm-tabbar button");
  if(!target||!recipeCategoryAccessChanged()||!$("profile-recipe-access").offsetParent)return;
  if(!window.confirm("Existem alterações às receitas por guardar. Queres sair e descartar essas alterações?")){event.preventDefault();event.stopImmediatePropagation();}
  else{selectedRecipeCategories=new Set(savedRecipeCategories);recipeCategoryPendingFeedback();}
 },true);
})();
function addRecipeAccessCategory(categoryId){
 if(!recipeCategoryOptions.some(category=>category.id===categoryId)||selectedRecipeCategories.has(categoryId))return;
 selectedRecipeCategories.add(categoryId);
 recipeCategorySearch.value="";
 renderRecipeCategoryPicker();
 recipeCategoryPendingFeedback();
 recipeCategorySearch.focus();
 closeRecipeCategoryResults();
}
function renderRecipeCategoryPicker(){
 const host=$("profile-recipe-category-list"),results=recipeCategoryResults,search=recipeCategorySearch;
 host.replaceChildren();
 const chosen=recipeCategoryOptions.filter(category=>selectedRecipeCategories.has(category.id));
 for(const category of chosen){
  const row=document.createElement("div");row.className="tm-recipe-category-chip";
  const name=document.createElement("strong");name.className="tm-recipe-category-name";name.textContent=category.name;
  const actions=document.createElement("div");actions.className="tm-recipe-category-actions";
  const saved=savedRecipeCategories.has(category.id);
  const badge=document.createElement("span");badge.className="tm-recipe-category-state"+(saved?" is-visible":" is-pending");
  badge.textContent=saved?"Visível":"Por guardar";
  const remove=document.createElement("button");remove.type="button";remove.className="tm-recipe-category-remove";
  remove.innerHTML='<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg>';remove.setAttribute("aria-label","Retirar categoria "+category.name);
  remove.title="Remover categoria após guardar";
  remove.addEventListener("click",()=>{
   selectedRecipeCategories.delete(category.id);
   renderRecipeCategoryPicker();
   recipeCategoryPendingFeedback();
  });
  actions.append(badge,remove);row.append(name,actions);host.append(row);
 }
 const term=recipeCategoryNormalize(search.value);
 const available=recipeCategoryOptions.filter(category=>
  !selectedRecipeCategories.has(category.id)&&recipeCategoryNormalize(category.name).includes(term));
 results.replaceChildren();
 for(const category of available){
  const option=document.createElement("button");option.type="button";option.className="tm-recipe-category-option";
  option.setAttribute("role","option");option.setAttribute("aria-selected","false");
  const title=document.createElement("strong");title.className="tm-recipe-option-title";title.textContent=category.name;
  option.append(title);
  option.addEventListener("mousedown",event=>event.preventDefault());
  option.addEventListener("click",()=>addRecipeAccessCategory(category.id));
  results.append(option);
 }
 if(!available.length){
  const empty=document.createElement("div");empty.className="tm-recipe-category-empty";
  empty.textContent=term?"Nenhuma categoria encontrada.":"Todas as categorias estão selecionadas.";
  results.append(empty);
 }
 const show=document.activeElement===search;
 results.hidden=!show;
 search.setAttribute("aria-expanded",String(show));
}
recipeCategorySearch.addEventListener("input",renderRecipeCategoryPicker);
recipeCategorySearch.addEventListener("focus",renderRecipeCategoryPicker);
recipeCategorySearch.addEventListener("keydown",event=>{
 if(event.key==="Escape"){
  closeRecipeCategoryResults();recipeCategorySearch.blur();return;
 }
 if(event.key==="ArrowDown"&&!recipeCategoryResults.hidden){
  event.preventDefault();recipeCategoryResults.querySelector(".tm-recipe-category-option")?.focus();return;
 }
 if(event.key==="Enter"){
  const first=recipeCategoryResults.querySelector(".tm-recipe-category-option");
  if(first&&!recipeCategoryResults.hidden){event.preventDefault();first.click();}
 }
});
recipeCategoryResults.addEventListener("keydown",event=>{
 if(event.key==="Escape"){event.preventDefault();closeRecipeCategoryResults();recipeCategorySearch.focus();closeRecipeCategoryResults();}
 if(event.key==="ArrowDown"||event.key==="ArrowUp"){
  const options=[...recipeCategoryResults.querySelectorAll(".tm-recipe-category-option")];
  const index=options.indexOf(document.activeElement);
  if(index>=0&&options.length){
   event.preventDefault();options[(index+(event.key==="ArrowDown"?1:-1)+options.length)%options.length].focus();
  }
 }
});
recipeCategorySearch.addEventListener("blur",()=>{
 setTimeout(()=>{if(!recipeCategoryResults.contains(document.activeElement))closeRecipeCategoryResults();},120);
});
document.addEventListener("pointerdown",event=>{
 if(!$("profile-recipe-access").contains(event.target))closeRecipeCategoryResults();
});
async function loadRecipeCategoryAccess(athleteId){
 const token=++recipeAccessToken,feedback=$("profile-recipe-category-feedback");
 recipeCategoryOptions=[];selectedRecipeCategories=new Set();savedRecipeCategories=new Set();
 recipeCategorySearch.value="";closeRecipeCategoryResults();renderRecipeCategoryPicker();
 feedback.textContent="A carregar categorias…";
 try{
  const result=await request("/api/v2/athletes/"+encodeURIComponent(athleteId)+"/recipe-categories");
  if(token!==recipeAccessToken||$("athlete").value!==athleteId)return;
  recipeCategoryOptions=result.categories;
  savedRecipeCategories=new Set(result.category_ids);
  selectedRecipeCategories=new Set(result.category_ids);
  renderRecipeCategoryPicker();recipeCategoryPendingFeedback();
  feedback.textContent=result.categories.length?"":"Não existem categorias de receitas.";
 }catch(error){if(token===recipeAccessToken)feedback.textContent="Não foi possível carregar as categorias: "+error.message;}
}
$("profile-recipe-category-save").addEventListener("click",async()=>{
 const athleteId=$("athlete").value,feedback=$("profile-recipe-category-feedback");
 const category_ids=Array.from(selectedRecipeCategories);
 const button=$("profile-recipe-category-save");button.disabled=true;feedback.textContent="A guardar…";
 try{
  const response=await request("/api/v2/athletes/"+encodeURIComponent(athleteId)+"/recipe-categories",{method:"PUT",body:JSON.stringify({category_ids})});
  if($("athlete").value===athleteId){
   savedRecipeCategories=new Set(response.category_ids||category_ids);
   selectedRecipeCategories=new Set(savedRecipeCategories);
   renderRecipeCategoryPicker();closeRecipeCategoryResults();recipeCategoryPendingFeedback();
   feedback.textContent="Acesso às receitas guardado.";
   const bar=document.querySelector("#profile-recipe-access .tm-recipe-save-actions");
   if(bar){bar.classList.add("is-saved");setTimeout(()=>{bar.classList.remove("is-saved");if(feedback.textContent==="Acesso às receitas guardado.")feedback.textContent="";},2600);}
  }
 }catch(error){if($("athlete").value===athleteId)feedback.textContent="Não foi possível guardar: "+error.message;}
 finally{button.disabled=false;}
});
let tmPlanningReadyPromise=null;
window.tmEnsureAdminPlanning=()=>{
 if(model&&model.athlete?.id===$("athlete").value)return Promise.resolve();
 if(tmPlanningReadyPromise)return tmPlanningReadyPromise;
 tmPlanningReadyPromise=(async()=>{
  if(window.tmAdminRosterReady)await window.tmAdminRosterReady;
  if(!$("athlete").value){updatePlanningPlayerControls();return;}
  if(!model||model.athlete?.id!==$("athlete").value)await loadModel();
 })().finally(()=>{tmPlanningReadyPromise=null;});
 return tmPlanningReadyPromise;
};
async function loadModel(){
 const athleteId=$("athlete").value;
 if(model&&String(model.athlete.id)!==athleteId&&(!planningColorCanLeave()||!menuCanLeave())){
  $("athlete").value=String(model.athlete.id);updatePlanningPlayerControls();return;
 }
 if(model&&String(model.athlete.id)!==athleteId)clearPlanningColorToast();
 updatePlanningPlayerControls();
 if(!athleteId){model=null;showBackofficeView(backofficeView);return;}
 resetPlanReviewForAthlete(athleteId);
 resetMenusForAthlete(athleteId);
 resetSupplementForAthlete(athleteId);
 resetPlayerPreviewForAthlete(athleteId);
 resetPeriForAthlete(athleteId);
 selectedCalendarDay=null;selectedNutritionWeek=null;expandedCalendarMealDate=null;expandedCalendarMealKey=null;
 const nextModel=await request("/api/v2/athletes/"+encodeURIComponent(athleteId)+"/microcycles");
 if($("athlete").value!==athleteId)return;
 model=nextModel;
 if(typeof colors!=="undefined"){
  if(model?.colors?.includes("general"))colors.general="Geral";else delete colors.general;
  if(model?.colors?.includes("free"))colors.free="Livre";else delete colors.free;
 }
 profileEditing=false;render();renderProfileSummary();
 if(typeof loadRecipeCategoryAccess==="function")loadRecipeCategoryAccess(athleteId);
 await loadPlanDrafts();
 if($("athlete").value!==athleteId)return;
 if(backofficeView==="calendar")await showBackofficeView("calendar");
 else{await loadCalendar();showBackofficeView(backofficeView);}
}
async function runScenarioPreview(){
 const aid=model?.athlete?.id,day=$("scenario-preview-date").value;
 const out=$("scenario-preview-output"),info=$("scenario-preview-status");
 if(!aid||!day){info.textContent="Seleciona uma data.";return;}
 const button=$("scenario-preview-run");button.disabled=true;info.textContent="A carregar…";out.replaceChildren();
 try{
  const data=await request("/api/v2/athletes/"+encodeURIComponent(aid)+"/prescription-preview?date="+encodeURIComponent(day));
  if(model?.athlete?.id!==aid)return;
  info.textContent="Classificação: "+(data.classification||"Sem classificação")+" · Pré-visualização, sem alterações guardadas.";
  const table=document.createElement("table");table.className="scenario-matrix";
  const header=document.createElement("tr");
  for(const name of ["Refeição","Cor efetiva","Origem","Cenário"]){const th=document.createElement("th");th.textContent=name;header.append(th);}
  table.append(header);
  const sourceLabels={base:"Modelo base",manual:"Alteração manual",scenario:"Cenário pós-jogo"};
  for(const meal of model.meals){
   const item=data.meals?.[meal]||{};
   const tr=document.createElement("tr");
   for(const value of [names[meal],item.color?(colors[item.color]||item.color):"Sem refeição",sourceLabels[item.source]||"—",item.scenario||"—"]){
    const td=document.createElement("td");td.textContent=value;tr.append(td);
   }
   table.append(tr);
  }
  out.append(table);
  const summary=document.createElement("div");summary.className="scenario-nutrition-comparison";
  const heading=document.createElement("h4");heading.textContent="Comparação nutricional · Total diário";summary.append(heading);
  const matrix=document.createElement("table");matrix.className="scenario-matrix";
  const header2=document.createElement("tr");for(const label of ["Nutriente","Prescrição atual","Cenário simulado"]){const th=document.createElement("th");th.textContent=label;header2.append(th);}matrix.append(header2);
  const current=data.nutrition_current||{},effective=data.nutrition_preview||{};
  for(const [key,label,unit] of [["kcal","Energia","kcal"],["protein_g","Proteína","g"],["carbs_g","Hidratos","g"],["fat_g","Gordura","g"]]){
   const tr=document.createElement("tr");
   for(const value of [label,...[current,effective].map(x=>x.total?Number(x.total[key]).toLocaleString("pt-PT",{maximumFractionDigits:key==="kcal"?0:1})+" "+unit:"—")]){const td=document.createElement("td");td.textContent=value;tr.append(td);}
   matrix.append(tr);
  }
  summary.append(matrix);
  const note=document.createElement("p");note.className="hint";
  note.textContent="Cálculo de teste com opções validadas e refeições peri-treino/peri-jogo aplicáveis ("+(data.peri_count||0)+"). "+
    ((current.state==="partial"||effective.state==="partial")?"Atenção: existem refeições sem dados completos; os totais são parciais.":"");
  summary.append(note);out.append(summary);
 }catch(e){info.textContent="Não foi possível consultar: "+e.message;}
 finally{button.disabled=false;}
}
$("scenario-preview-run").addEventListener("click",runScenarioPreview);
$("scenario-week-run").addEventListener("click",async()=>{
 const aid=model?.athlete?.id,day=$("scenario-preview-date").value;
 const out=$("scenario-week-output"),label=$("scenario-week-status"),button=$("scenario-week-run");
 if(!aid||!day){label.textContent="Seleciona primeiro uma data.";return;}
 button.disabled=true;out.replaceChildren();label.textContent="A carregar semana…";
 try{
  const data=await request("/api/v2/athletes/"+encodeURIComponent(aid)+"/prescription-week-preview?date="+encodeURIComponent(day));
  if(model?.athlete?.id!==aid)return;
  label.textContent="Semana de "+monitoringDate(data.start)+" a "+monitoringDate(data.end)+" · Apenas leitura.";
  const table=document.createElement("table");table.className="scenario-matrix";
  const head=document.createElement("tr");
  for(const txt of ["Dia","Classificação","Atual · kcal","Simulado · kcal","Diferença","Menus com cor diferente"]){const th=document.createElement("th");th.textContent=txt;head.append(th);}table.append(head);
  for(const item of data.days){
   const a=item.current?.total?.kcal,b=item.simulated?.total?.kcal;
   const menuChanges=(item.menu_colors||[]).filter(m=>m.current_color!==m.simulated_color);
   const tr=document.createElement("tr");
   for(const txt of [monitoringDate(item.date),item.classification||"—",a==null?"—":Math.round(a)+" kcal",b==null?"—":Math.round(b)+" kcal",a==null||b==null?"—":(b-a>=0?"+":"")+Math.round(b-a)+" kcal",menuChanges.length?menuChanges.map(x=>names[x.meal]||x.meal).join(", "):"—"]){const td=document.createElement("td");td.textContent=txt;tr.append(td);}table.append(tr);
  }
  out.append(table);
  const note=document.createElement("p");note.className="hint";note.textContent="Os totais parciais podem omitir refeições com dados em falta. Os menus são comparados apenas por cor, sem alterar pratos nem prescrições.";out.append(note);
 }catch(e){label.textContent="Falha na consulta semanal: "+e.message;}
 finally{button.disabled=false;}
});
// Read-only comparison of validated admin options and active player publications.
$("scenario-parity-run").addEventListener("click",async()=>{
 const aid=model?.athlete?.id,day=$("scenario-preview-date").value;
 const output=$("scenario-parity-output"),status=$("scenario-parity-status"),button=$("scenario-parity-run");
 if(!aid||!day){status.textContent="Seleciona primeiro uma data.";return;}
 button.disabled=true;output.replaceChildren();status.textContent="A comparar fontes nutricionais…";
 try{
  const response=await request("/api/v2/athletes/"+encodeURIComponent(aid)+"/nutrition-source-parity?date="+encodeURIComponent(day));
  if(model?.athlete?.id!==aid)return;
  status.textContent="Semana de "+monitoringDate(response.start)+" a "+monitoringDate(response.end)+" · Diagnóstico de leitura.";
  const fmt=(value)=>Number.isFinite(value)?value.toLocaleString("pt-PT",{maximumFractionDigits:1,minimumFractionDigits:0}):"—";
  const namesNutrition=[["kcal","kcal"],["protein_g","P (g)"],["carbs_g","HC (g)"],["fat_g","G (g)"]];
  for(const row of (response.days||[])){
   const section=document.createElement("section");section.className="scenario-week-preview";
   const h=document.createElement("h4");h.textContent=monitoringDate(row.date)+" · "+(row.classification||"—");section.append(h);
   const table=document.createElement("table");table.className="scenario-matrix";
   const header=document.createElement("tr");
   for(const text of ["Nutriente","Atual validado","Atual publicado","Simulado validado","Simulado publicado","Desvio simulado"]){
    const th=document.createElement("th");th.textContent=text;header.append(th);
   }
   table.append(header);
   for(const [key,name] of namesNutrition){
    const a=row.sources?.validated?.current,b=row.sources?.published?.current;
    const c=row.sources?.validated?.simulated,d=row.sources?.published?.simulated;
    const delta=row.comparison?.simulated?.delta?.[key];
    const tr=document.createElement("tr");
    const fields=[name,a?.state==="complete"?fmt(a.total?.[key]):"Incompleto",b?.state==="complete"?fmt(b.total?.[key]):"Incompleto",c?.state==="complete"?fmt(c.total?.[key]):"Incompleto",d?.state==="complete"?fmt(d.total?.[key]):"Incompleto",delta==null?"Não comparável":(delta>0?"+":"")+fmt(delta)];
    for(const value of fields){const td=document.createElement("td");td.textContent=value;tr.append(td);}
    table.append(tr);
   }
   section.append(table);
   const issues=[];
   for(const src of ["validated","published"]){for(const variant of ["current","simulated"]){
    const item=row.sources?.[src]?.[variant];if(item?.state==="partial")issues.push(src+" / "+variant+": "+(item.missing||[]).map(String).join(", "));
   }}
   const hint=document.createElement("p");hint.className="hint";
   hint.textContent="Peri: "+(row.peri_count||0)+" · "+(issues.length?("Dados incompletos: "+issues.join(" · ")):"Sem dados em falta nas duas fontes.");
   section.append(hint);output.append(section);
  }
 }catch(error){status.textContent="Falha na comparação: "+error.message;}
 finally{button.disabled=false;}
});
// Explicit touch feedback persists through a fast tap and does not interfere
// with the browser's native <summary> click or keyboard interaction.
function enableModelAccordionTouchFeedback(target){
 if(!target)return;
 // Preserve the already-approved Modelo interaction; post-match needs a
 // card-level press state, and its native color selects need separate feedback.
 const isModel=target.classList.contains("model-mobile-summary");
 const isPostMatchHeading=target.matches(".scenario-main-summary,.scenario-day-heading");
 const isScenarioSelect=target.classList.contains("scenario-color-select");
 const surface=isPostMatchHeading?target.parentElement:
  isScenarioSelect?target.closest(".scenario-select-shell"):null;
 let clearPress=null;
 const setPressed=(pressed)=>{
  target.classList.toggle("tm-mobile-touch-press",pressed);
  if(isPostMatchHeading)surface?.classList.toggle("tm-mobile-card-press",pressed);
  if(isScenarioSelect)surface?.classList.toggle("tm-mobile-touch-press",pressed);
 };
 const finish=(delay)=>{
  if(clearPress!==null){clearTimeout(clearPress);clearPress=null;}
  if(!delay){setPressed(false);return;}
  clearPress=setTimeout(()=>{setPressed(false);clearPress=null;},delay);
 };
 const start=()=>{
  if(!window.matchMedia("(max-width:830px)").matches)return;
  if(isModel&&document.documentElement.dataset.adminTheme!=="light")return;
  if(clearPress!==null){clearTimeout(clearPress);clearPress=null;}
  setPressed(true);
 };
 // Attach touch listeners on iOS even where PointerEvent exists: a native
 // select can open its picker and immediately cancel the pointer sequence.
 target.addEventListener("touchstart",start,{passive:true});
 target.addEventListener("touchend",()=>finish(230),{passive:true});
 target.addEventListener("touchcancel",()=>finish(isPostMatchHeading?360:isScenarioSelect?230:0),{passive:true});
 if(window.PointerEvent){
  target.addEventListener("pointerdown",(event)=>{
   if(event.isPrimary&&event.pointerType==="touch")start();
  },{passive:true});
  target.addEventListener("pointerup",()=>finish(230),{passive:true});
  target.addEventListener("pointercancel",()=>finish(isPostMatchHeading?360:isScenarioSelect?230:0),{passive:true});
 }
 // A summary can receive a synthetic click after iOS cancels its pointer
 // sequence to scroll the newly expanded panel. The real click guarantees a
 // visible card-level reaction, without interfering with native toggle.
 if(isPostMatchHeading&&target.classList.contains("scenario-main-summary")){
  target.addEventListener("click",()=>{
   if(!window.matchMedia("(max-width:830px) and (pointer:coarse)").matches)return;
   setPressed(true);
   finish(360);
  });
 }
 if(isScenarioSelect){
  target.addEventListener("change",()=>finish(150));
  target.addEventListener("blur",()=>finish(0));
 }
}
const scenarioTypes=["MD+1","MD+2","MD+1/-3","MD+2/-2","MD+1/-2","MD+2/-1"];
const scenarioVariants=[["very_low","0 min · Não jogou"],["low","1–29 min"],["medium","30–59 min"]];
// Scroll only after a user opens a details header, not during initial rendering
// or closing. The existing native <details> interaction stays intact.
function revealScenarioHeaderAfterOpen(details,summary){
 requestAnimationFrame(()=>{
  if(!details.open||details.hidden||!details.isConnected||!summary?.isConnected)return;
  const reduceMotion=window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches;
  summary.scrollIntoView({behavior:reduceMotion?"auto":"smooth",block:"start",inline:"nearest"});
 });
}
const scenarioMainDetails=$("scenario-editor");
const scenarioMainSummary=scenarioMainDetails?.querySelector(".scenario-main-summary");
enableModelAccordionTouchFeedback(scenarioMainSummary);
scenarioMainSummary?.addEventListener("click",()=>{
 if(!scenarioMainDetails.open)revealScenarioHeaderAfterOpen(scenarioMainDetails,scenarioMainSummary);
});
let scenarioCells=[];
async function loadScenarioEditor(){
 if(!model)return;
 const athleteId=model.athlete.id;
 try{
  const response=await request("/api/v2/athletes/"+encodeURIComponent(athleteId)+"/scenario-cells");
  if(model?.athlete?.id!==athleteId)return;
  scenarioCells=response.cells||[];
  renderScenarioEditor();
 }catch(error){$("scenario-feedback").textContent="Não foi possível carregar os cenários: "+error.message;}
}
function renderScenarioEditor(){
 if(!model)return;
 const target=$("scenario-cells");target.replaceChildren();
 const athleteId=model.athlete.id;
 const wide=typeof window.matchMedia==="function"&&window.matchMedia("(min-width:831px)").matches;
 for(const type of scenarioTypes){
  // An independent subcard for each scenario, open by default on desktop,
  // compact and expandable on mobile. The top-level card is collapsible too.
  const group=document.createElement("details");group.className="scenario-day-group";
  group.open=wide;
  const groupHeader=document.createElement("summary");groupHeader.className="scenario-day-heading";
  const heading=document.createElement("strong");heading.className="scenario-day-title";heading.textContent=type;
  const groupChevron=document.createElement("span");groupChevron.className="scenario-day-chevron";
  groupChevron.setAttribute("aria-hidden","true");
  groupChevron.innerHTML='<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M6.5 9.5 12 15l5.5-5.5"/></svg>';
  groupHeader.append(heading,groupChevron);group.append(groupHeader);
  enableModelAccordionTouchFeedback(groupHeader);
  // Native summary click includes pointer and keyboard activation.
  // Avoid scrolling for groups already open by default on desktop.
  groupHeader.addEventListener("click",()=>{
   if(!group.open&&scenarioMainDetails?.open)revealScenarioHeaderAfterOpen(group,groupHeader);
  });
  const content=document.createElement("div");content.className="scenario-day-content";
  const labels=document.createElement("div");labels.className="scenario-options-head";
  for(const title of ["Minutos de jogo",...model.meals.map(meal=>names[meal]||meal)]){
   const name=document.createElement("span");name.textContent=title;labels.append(name);
  }
  content.append(labels);
  const baseline=model.classifications.find(row=>row.name===type);
  for(const [scenario,scenarioLabel] of scenarioVariants){
   const row=document.createElement("div");row.className="scenario-variant-row";
   row.setAttribute("role","group");
   row.setAttribute("aria-label",type+" · "+scenarioLabel);
   const minutes=document.createElement("div");minutes.className="scenario-minute-card";
   minutes.textContent=scenarioLabel;row.append(minutes);
   for(const meal of model.meals){
    const cell=document.createElement("label");cell.className="scenario-meal-cell";
    const mobileLabel=document.createElement("span");mobileLabel.className="scenario-meal-name";
    mobileLabel.textContent=names[meal]||meal;
    const shell=document.createElement("span");shell.className="scenario-select-shell";
    const select=document.createElement("select");select.className="microcycle-color-select scenario-color-select";
    const base=baseline?.meals?.[meal]||null;
    const current=scenarioCells.find(x=>x.classification===type&&x.scenario===scenario&&x.meal===meal);
    let savedColor=current?.color||"";
    select.setAttribute("aria-label",type+" · "+scenarioLabel+" · "+(names[meal]||meal));
    const defaultOption=document.createElement("option");defaultOption.value="";
    defaultOption.textContent="Igual ao modelo"+(base?" · "+(colors[base]||base):" · sem refeição");
    select.append(defaultOption);
    for(const color of model.colors){
     const option=document.createElement("option");option.value=color;option.textContent=colors[color]||color;
     select.append(option);
    }
    select.value=savedColor;select.dataset.color=savedColor||base||"none";
    shell.dataset.color=select.dataset.color;
    const chevron=document.createElement("span");chevron.className="scenario-select-chevron";
    chevron.setAttribute("aria-hidden","true");
    chevron.innerHTML='<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M6.5 9.5 12 15l5.5-5.5"/></svg>';
    shell.append(select,chevron);
    enableModelAccordionTouchFeedback(select);
    select.addEventListener("change",async()=>{
     const next=select.value||null;select.disabled=true;
     try{
      await request("/api/v2/athletes/"+encodeURIComponent(athleteId)+"/scenario-cells",{
       method:"PUT",body:JSON.stringify({classification:type,scenario,meal,color:next})
      });
      if(model?.athlete?.id!==athleteId)return;
      scenarioCells=scenarioCells.filter(x=>!(x.classification===type&&x.scenario===scenario&&x.meal===meal));
      if(next)scenarioCells.push({classification:type,scenario,meal,color:next});
      savedColor=next||"";
      select.dataset.color=savedColor||base||"none";
      shell.dataset.color=select.dataset.color;
      $("scenario-feedback").textContent="Guardado: "+type+" · "+scenarioLabel+" · "+(names[meal]||meal)+". A prescrição atual não foi alterada.";
     }catch(error){
      select.value=savedColor;select.dataset.color=savedColor||base||"none";
      shell.dataset.color=select.dataset.color;
      if(model?.athlete?.id===athleteId)$("scenario-feedback").textContent="Não foi possível guardar: "+error.message;
     }finally{select.disabled=false;}
    });
    cell.append(mobileLabel,shell);row.append(cell);
   }
   content.append(row);
  }
  group.append(content);target.append(group);
 }
}
/* Model editor: desktop rows as quiet subcards, mobile native accordions.
   Both presentations share the same existing save path. */
function render(){
 const root=$("matrix");root.replaceChildren();
 if(!model){root.hidden=true;return;}
 const athleteId=model.athlete.id;
 const mealKeys=model.meals||[];
 const linkedControls=new Map(),rowVisuals=new Map();
 const desktop=document.createElement("div");desktop.className="model-config-table-wrap";
 desktop.setAttribute("role","region");desktop.setAttribute("aria-label","Modelo do microciclo por classificação");
 const table=document.createElement("table");table.className="model-effective-matrix";
 const thead=document.createElement("thead"),headRow=document.createElement("tr");
 for(const label of ["Dias do microciclo",...mealKeys.map(meal=>names[meal]||meal)]){
  const th=document.createElement("th");th.scope="col";th.textContent=label;headRow.append(th);
 }
 thead.append(headRow);table.append(thead);
 const tbody=document.createElement("tbody");
 const mobile=document.createElement("div");mobile.className="model-mobile-list";
 mobile.setAttribute("aria-label","Classificações do modelo");
 function modelColorLabel(color){
  return color?(colors[color]||color):"Sem refeição";
 }
 function registerControl(row,meal,control){
  if(!linkedControls.has(row))linkedControls.set(row,new Map());
  const group=linkedControls.get(row);
  if(!group.has(meal))group.set(meal,[]);
  group.get(meal).push(control);
 }
 function refreshRow(row){
  const group=linkedControls.get(row);
  if(group)for(const [meal,selects] of group.entries()){
   const value=row.meals?.[meal]||"";
   for(const select of selects){
    select.value=value;
    select.dataset.color=value||"none";
    if(select.parentElement?.classList.contains("model-select-shell")){
     select.parentElement.dataset.color=value||"none";
    }
   }
  }
  const visual=rowVisuals.get(row);
  if(!visual)return;
  for(const dot of visual.indicators){
   dot.dataset.configured=String(Boolean(row.configured));
   const dayType=row.name.trim()==="MD"?"Jogo":/^Off(?:\s|$)/i.test(row.name.trim())?"Folga":"";
   const configuredStatus=row.configured?"Classificação configurada":"Classificação por configurar";
   dot.title=dayType?dayType+" · "+configuredStatus:configuredStatus;
   dot.setAttribute("aria-label",dot.title);
  }
  for(const [meal,swatch] of visual.swatches){
   const value=row.meals?.[meal]||"";
   swatch.dataset.color=value||"none";
   swatch.title=(names[meal]||meal)+": "+modelColorLabel(value);
  }
 }
 // 28/12/2026: menu próprio (igual ao resto do backoffice) em vez do menu do sistema.
 const MODEL_DOT={orange:"var(--tm-plan-orange,#FF8A1F)",yellow:"var(--tm-plan-yellow,#FFC800)",blue:"var(--tm-plan-blue,#0A84FF)",green:"var(--tm-plan-green,#80CB83)",vp:"var(--tm-plan-vp,#00D438)",general:"#BFC0C5",free:"#E4E5E8"};
 let modelMenu=null;
 function closeModelMenu(focus){
  if(!modelMenu)return;
  const {box,select,onDoc,onWin}=modelMenu;modelMenu=null;
  box.remove();document.removeEventListener("pointerdown",onDoc,true);window.removeEventListener("resize",onWin);window.removeEventListener("scroll",onWin,true);
  select.closest(".model-select-shell")?.classList.remove("is-open");
  if(focus)select.focus({preventScroll:true});
 }
 function openModelMenu(select){
  if(modelMenu&&modelMenu.select===select){closeModelMenu(true);return;}
  closeModelMenu(false);
  const shell=select.closest(".model-select-shell")||select;
  const box=document.createElement("div");box.className="tm-model-menu";box.setAttribute("role","listbox");box.setAttribute("aria-label",select.getAttribute("aria-label")||"Plano");
  box.dataset.adminTheme=document.documentElement.dataset.adminTheme||"";
  const items=[];
  for(const option of select.options){
   const item=document.createElement("button");item.type="button";item.className="tm-model-menu-option";item.setAttribute("role","option");
   const selected=option.value===select.value;item.setAttribute("aria-selected",String(selected));item.tabIndex=-1;
   const dot=document.createElement("span");dot.className="tm-model-menu-dot";dot.setAttribute("aria-hidden","true");
   if(option.value){dot.style.background=MODEL_DOT[option.value]||"var(--tm-ui-muted)";}else{item.classList.add("is-empty");}
   const label=document.createElement("span");label.className="tm-model-menu-label";label.textContent=option.textContent;
   const check=document.createElement("span");check.className="tm-model-menu-check";check.setAttribute("aria-hidden","true");
   check.innerHTML=selected?'<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m5 12.5 4.5 4.5L19 7.5"/></svg>':"";
   item.append(dot,label,check);
   item.addEventListener("click",()=>{
    closeModelMenu(true);
    if(select.value!==option.value){select.value=option.value;select.dispatchEvent(new Event("change",{bubbles:true}));}
   });
   items.push(item);box.append(item);
  }
  box.addEventListener("keydown",event=>{
   const index=items.indexOf(document.activeElement);
   if(event.key==="Escape"||event.key==="Tab"){event.preventDefault();closeModelMenu(true);return;}
   if(event.key==="ArrowDown"||event.key==="ArrowUp"){event.preventDefault();const next=items[(index+(event.key==="ArrowDown"?1:-1)+items.length)%items.length];next?.focus();return;}
   if(event.key==="Home"||event.key==="End"){event.preventDefault();items[event.key==="Home"?0:items.length-1]?.focus();}
  });
  document.body.append(box);
  const place=()=>{
   const r=shell.getBoundingClientRect(),h=box.offsetHeight,w=Math.max(r.width,220);
   const below=window.innerHeight-r.bottom-8;
   box.style.width=w+"px";
   box.style.left=Math.max(8,Math.min(r.left,window.innerWidth-w-8))+"px";
   box.style.top=(below>=h||below>=r.top-8?r.bottom+6:Math.max(8,r.top-6-h))+"px";
  };
  place();
  const onDoc=event=>{if(!box.contains(event.target)&&!shell.contains(event.target))closeModelMenu(false);};
  const onWin=event=>{if(event?.type==="scroll"&&box.contains(event.target))return;closeModelMenu(false);};
  document.addEventListener("pointerdown",onDoc,true);window.addEventListener("resize",onWin);window.addEventListener("scroll",onWin,true);
  modelMenu={box,select,onDoc,onWin};
  shell.classList.add("is-open");
  (items.find(i=>i.getAttribute("aria-selected")==="true")||items[0])?.focus({preventScroll:true});
 }
 const modelPending=new Map();let modelSaving=false,modelError="";globalThis.tmModelPending=modelPending;
 const modelActions=document.createElement("div");modelActions.id="model-actions";modelActions.hidden=true;modelActions.setAttribute("role","group");modelActions.setAttribute("aria-label","Alterações do modelo");
 const modelCopy=document.createElement("div");modelCopy.className="tm-model-action-copy";
 const modelSummary=document.createElement("strong");modelSummary.setAttribute("role","status");modelSummary.textContent="Alterações por guardar";
 const modelCount=document.createElement("small");modelCount.setAttribute("aria-live","polite");
 modelCopy.append(modelSummary,modelCount);
 const modelUndo=document.createElement("button");modelUndo.type="button";modelUndo.id="model-undo";modelUndo.textContent="Retroceder";
 const modelSave=document.createElement("button");modelSave.type="button";modelSave.id="model-save";modelSave.textContent="Guardar";
 modelActions.append(modelCopy,modelUndo,modelSave);
 function paintModelChoice(row,meal,value){
  for(const item of linkedControls.get(row)?.get(meal)||[]){
   item.value=value;item.dataset.color=value||"none";
   if(item.parentElement?.classList.contains("model-select-shell"))item.parentElement.dataset.color=value||"none";
  }
  const swatch=rowVisuals.get(row)?.swatches.find(([m])=>m===meal)?.[1];if(swatch)swatch.dataset.color=value||"none";
 }
 function refreshModelActions(){
  const count=modelPending.size,rows=new Set([...modelPending.values()].map(x=>x.row.name)).size;
  modelActions.hidden=!count&&!modelSaving;
  modelSummary.textContent=modelSaving?"A guardar alterações…":"Alterações por guardar";
  modelCount.textContent=modelError||count+" "+(count===1?"alteração":"alterações")+" · "+rows+" "+(rows===1?"dia":"dias");
  modelCount.className=modelError?"is-error":"";
  modelSave.disabled=modelSaving||!count;
  modelUndo.disabled=modelSaving||!count;
 }
 modelUndo.onclick=()=>{
  for(const {row} of modelPending.values())refreshRow(row);
  modelPending.clear();modelError="";refreshModelActions();
 };
 modelSave.onclick=async()=>{
  if(modelSaving||!modelPending.size)return;
  modelSaving=true;modelError="";refreshModelActions();
  const athlete=athleteId;let saved=0;
  try{
   for(const [key,{row,meal,next}] of [...modelPending.entries()]){
    await request("/api/v2/athletes/"+encodeURIComponent(athlete)+"/microcycles/"+encodeURIComponent(row.name),{method:"PUT",body:JSON.stringify({meal,color:next})});
    if(model?.athlete?.id!==athlete)return;
    row.meals[meal]=next;row.configured=true;modelPending.delete(key);saved++;refreshRow(row);
   }
   const toast=$("planning-color-toast");
   if(toast){if(toast.parentElement!==document.body)document.body.append(toast);toast.dataset.source="model";toast.textContent="";void toast.offsetWidth;toast.textContent="Alterações guardadas";setTimeout(()=>{if(toast.textContent==="Alterações guardadas")toast.textContent="";},3000);}
  }catch(error){
   modelError="Não foi possível guardar"+(saved?" (ficaram "+modelPending.size+" por guardar)":"")+": "+error.message;
  }finally{
   modelSaving=false;refreshModelActions();
  }
 };
 function makeColorSelect(row,meal){
  const select=document.createElement("select");
  select.className="microcycle-color-select model-color-select";
  select.dataset.color=row.meals?.[meal]||"none";
  select.setAttribute("aria-label",row.name+" · "+(names[meal]||meal));
  for(const [value,label] of [["","— Sem refeição"],...model.colors.map(color=>[color,colors[color]||color])]){
   const option=document.createElement("option");option.value=value;option.textContent=label;select.append(option);
  }
  select.value=row.meals?.[meal]||"";
  const shell=document.createElement("span");
  shell.className="model-select-shell";
  shell.dataset.color=select.dataset.color;
  const caret=document.createElement("span");
  caret.className="model-select-chevron";
  caret.setAttribute("aria-hidden","true");
  caret.innerHTML='<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M6.5 9.5 12 15l5.5-5.5"/></svg>';
  shell.append(select,caret);
  select.addEventListener("mousedown",event=>{if(event.button!==0||select.disabled)return;event.preventDefault();openModelMenu(select);});
  select.addEventListener("keydown",event=>{if(select.disabled)return;if(event.key===" "||event.key==="Enter"||((event.altKey||event.metaKey)&&(event.key==="ArrowDown"||event.key==="ArrowUp"))){event.preventDefault();openModelMenu(select);}});
  registerControl(row,meal,select);
  // 28/12/2026 (Raquel): as escolhas ficam por guardar até «Guardar» (ou «Retroceder»), como nos Menus.
  select.addEventListener("change",()=>{
   const previous=row.meals?.[meal]||null,next=select.value||null,key=row.name+"|"+meal;
   if(previous===next)modelPending.delete(key);else modelPending.set(key,{row,meal,next});
   paintModelChoice(row,meal,next||"");
   refreshModelActions();
  });
  return shell;
 }
 for(const row of model.classifications){
  const visuals={indicators:[],swatches:[],feedback:null};
  rowVisuals.set(row,visuals);
  const tr=document.createElement("tr");
  const isMatchDay=row.name.trim()==="MD",isRestDay=/^Off(?:\s|$)/i.test(row.name.trim());
  const dayClass=isMatchDay?"model-day--match":isRestDay?"model-day--off":null;
  if(dayClass)tr.classList.add(dayClass);
  const rowHead=document.createElement("th");rowHead.scope="row";rowHead.className="model-class-heading";
  const rowLabel=document.createElement("span");rowLabel.className="model-class-label";
  const dot=document.createElement("span");dot.className="model-class-status";visuals.indicators.push(dot);
  const name=document.createElement("span");name.textContent=row.name;rowLabel.append(dot,name);
  rowHead.append(rowLabel);tr.append(rowHead);
  for(const meal of mealKeys){
   const td=document.createElement("td");td.append(makeColorSelect(row,meal));tr.append(td);
  }
  tbody.append(tr);
  const details=document.createElement("details");details.className="model-mobile-card";
  if(dayClass)details.classList.add(dayClass);
  const summary=document.createElement("summary");summary.className="model-mobile-summary";
  const summaryTop=document.createElement("span");summaryTop.className="model-mobile-summary-top";
  const label=document.createElement("strong");label.className="model-mobile-class-name";
  const mobileDot=document.createElement("span");mobileDot.className="model-class-status";visuals.indicators.push(mobileDot);
  label.append(mobileDot,document.createTextNode(row.name));
  const chevron=document.createElement("span");chevron.className="model-mobile-chevron";chevron.setAttribute("aria-hidden","true");
  chevron.innerHTML='<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M6.5 9.5 12 15l5.5-5.5"/></svg>';
  summaryTop.append(label,chevron);
  const preview=document.createElement("span");preview.className="model-mobile-preview";
  preview.setAttribute("aria-hidden","true");
  for(const meal of mealKeys){
   const swatch=document.createElement("span");swatch.className="model-mobile-swatch";
   visuals.swatches.push([meal,swatch]);preview.append(swatch);
  }
  summary.append(summaryTop,preview);details.append(summary);
  enableModelAccordionTouchFeedback(summary);
  const fields=document.createElement("div");fields.className="model-mobile-fields";
  for(const meal of mealKeys){
   const field=document.createElement("label");field.className="model-mobile-field";
   const caption=document.createElement("span");caption.textContent=names[meal]||meal;
   field.append(caption,makeColorSelect(row,meal));fields.append(field);
  }
  const feedback=document.createElement("p");feedback.className="model-mobile-feedback";
  feedback.setAttribute("role","status");feedback.setAttribute("aria-live","polite");visuals.feedback=feedback;
  fields.append(feedback);details.append(fields);
  details.addEventListener("toggle",()=>{
   if(!details.open)return;
   for(const other of mobile.querySelectorAll(".model-mobile-card")){
    if(other!==details)other.open=false;
   }
  });
  mobile.append(details);
  refreshRow(row);
 }
 table.append(tbody);desktop.append(table);
 root.append(desktop,mobile,modelActions);
 root.hidden=backofficeView!=="matrix";
}
$("filipe-activate").addEventListener("click",async()=>{
  const button=$("filipe-activate"),feedback=$("admin-access-feedback");
  button.disabled=true;feedback.textContent="A verificar a conta do Filipe...";
  $("admin-activation-result").hidden=true;
  try{
    const data=await request("/api/admins");
    const account=(data.admins||[]).find(a=>a.email.toLowerCase()==="filipesousa@themile.pt"&&a.active);
    if(!account)throw Error("A conta do Filipe não está disponível neste ambiente.");
    const result=await request("/api/admins/"+encodeURIComponent(account.id)+"/activation",{method:"POST",body:JSON.stringify({})});
    $("admin-activation-url").value=result.activation_url;
    $("admin-activation-result").hidden=false;
    feedback.textContent="Ligação gerada. Copia e envia em privado ao Filipe. Válida durante 24 horas.";
  }catch(e){feedback.textContent="Não foi possível gerar a ligação: "+e.message;}
  finally{button.disabled=false;}
});
$("copy-admin-activation").addEventListener("click",async()=>{
  const input=$("admin-activation-url");
  try{await navigator.clipboard.writeText(input.value);$("admin-access-feedback").textContent="Ligação copiada. Envia-a em privado ao Filipe.";}
  catch(e){input.focus();input.select();$("admin-access-feedback").textContent="Seleciona e copia a ligação para a partilhares em privado.";}
});
let monitoringSavedWeights=[];
const monitoringFemale=()=>String(model?.athlete?.sex||"").toUpperCase()==="F";
const monitoringMenstruationLabel=value=>value===1||value===true?"Sim":value===0||value===false?"Não":"—";
const monitoringMenstruationValue=value=>value===1||value===true?"yes":value===0||value===false?"no":"";
const syncMonitoringMenstruation=()=>{$("monitoring-weight-menstruation-field").hidden=!monitoringFemale();if(!monitoringFemale())$("monitoring-weight-menstruation").value="";};
const monitoringWeightDate=()=>$("monitoring-weight-date").value;
$("monitoring-weight-date").max=new Date().toISOString().slice(0,10);
$("monitoring-weight-date").value=new Date().toISOString().slice(0,10);
$("monitoring-weight-form").addEventListener("submit",async e=>{
 e.preventDefault();const aid=model?.athlete?.id;if(!aid)return;
 syncMonitoringMenstruation();
 const button=e.submitter||$("monitoring-weight-form").querySelector('[type="submit"]');button.disabled=true;
 try{
  await request("/api/v2/athletes/"+encodeURIComponent(aid)+"/monitoring/weight",{method:"POST",body:JSON.stringify({action:"save",date:monitoringWeightDate(),weight:$("monitoring-weight-value").value,...(monitoringFemale()?{menstruating:$("monitoring-weight-menstruation").value==="yes"?true:$("monitoring-weight-menstruation").value==="no"?false:null}:{})})});
  $("monitoring-weight-feedback").textContent="Registo guardado.";
  $("monitoring-weight-cancel").hidden=true;await openMonitoring("weight");
 }catch(err){$("monitoring-weight-feedback").textContent="Não foi possível guardar: "+err.message;}finally{button.disabled=false;}
});
$("monitoring-weight-cancel").addEventListener("click",()=>{$("monitoring-weight-value").value="";$("monitoring-weight-date").value=new Date().toISOString().slice(0,10);$("monitoring-weight-cancel").hidden=true;$("monitoring-weight-menstruation").value="";});
async function deleteMonitoringWeight(date){
 const aid=model?.athlete?.id;if(!aid||!window.confirm("Eliminar o registo de peso de "+monitoringDate(date)+"? Esta ação não afeta avaliações antropométricas."))return;
 try{await request("/api/v2/athletes/"+encodeURIComponent(aid)+"/monitoring/weight",{method:"POST",body:JSON.stringify({action:"delete",date,confirm:"ELIMINAR_PESO"})});$("monitoring-weight-feedback").textContent="Registo eliminado.";await openMonitoring("weight");}
 catch(err){$("monitoring-weight-feedback").textContent="Não foi possível eliminar: "+err.message;}
}
const gameMinutesSelect=$("monitoring-game-minutes");
for(const [value,label] of [["not_played","Não joguei"],...Array.from({length:24},(_,i)=>[String((i+1)*5),String((i+1)*5)+" min"])]){const option=document.createElement("option");option.value=value;option.textContent=label;gameMinutesSelect.append(option);}
$("monitoring-game-form").addEventListener("submit",async event=>{
 event.preventDefault();const aid=model?.athlete?.id;if(!aid)return;
 const button=$("monitoring-game-form").querySelector('[type="submit"]');button.disabled=true;
 try{
  await request("/api/v2/athletes/"+encodeURIComponent(aid)+"/monitoring/game",{method:"POST",body:JSON.stringify({action:"save",match_id:$("monitoring-game-match").value,minutes:$("monitoring-game-minutes").value,answers:{}})});
  $("monitoring-game-feedback").textContent="Resposta guardada. Nenhuma prescrição foi alterada.";
  $("monitoring-game-cancel").hidden=true;await openMonitoring("game");
 }catch(err){$("monitoring-game-feedback").textContent="Não foi possível guardar: "+err.message;}finally{button.disabled=false;}
});
$("monitoring-game-cancel").addEventListener("click",()=>{$("monitoring-game-cancel").hidden=true;$("monitoring-game-minutes").value="not_played";});
async function deleteMonitoringGame(matchId,date){
 const aid=model?.athlete?.id;if(!aid||!window.confirm("Eliminar a resposta pós-jogo de "+monitoringDate(date)+"? O jogo e o microciclo não serão eliminados."))return;
 try{await request("/api/v2/athletes/"+encodeURIComponent(aid)+"/monitoring/game",{method:"POST",body:JSON.stringify({action:"delete",match_id:matchId,confirm:"ELIMINAR_POS_JOGO"})});$("monitoring-game-feedback").textContent="Resposta eliminada.";await openMonitoring("game");}
 catch(err){$("monitoring-game-feedback").textContent="Não foi possível eliminar: "+err.message;}
}
let monitoringRequestVersion=0;
const monitoringDate=iso=>/^\d{4}-\d{2}-\d{2}$/.test(iso||"")?iso.slice(8,10)+"/"+iso.slice(5,7)+"/"+iso.slice(0,4):iso;
const monitoringDecimal=n=>Number(n).toLocaleString("pt-PT",{maximumFractionDigits:2});
// Formulários (10/12/2026): Editar/Eliminar passam a botões só de ícone (círculos comuns do backoffice).
const MONITORING_ICONS={edit:'<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 20h4L19 9a2.8 2.8 0 0 0-4-4L4 16z"/><path d="m13.5 6.5 4 4"/></svg>',
 delete:'<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 7h16M10 11v6M14 11v6M6 7l1 12a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2l1-12M9 7V4h6v3"/></svg>',
 chevron:'<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg>'};
function monitoringIconButton(kind,label,onClick){const b=document.createElement("button");b.type="button";b.className="tm-monitoring-icon";b.innerHTML=MONITORING_ICONS[kind];b.setAttribute("aria-label",label);b.title=label.split(" ")[0];b.addEventListener("click",onClick);return b;}
function renderMonitoringWeightChart(rows){
 const female=monitoringFemale();
 const host=$("monitoring-weight-chart");host.replaceChildren();host.hidden=false;
 const dated=rows.filter(r=>/^\d{4}-\d{2}-\d{2}$/.test(r.weigh_date||"")&&Number.isFinite(Number(r.weight_kg))).slice().sort((a,b)=>a.weigh_date.localeCompare(b.weigh_date));
 const header=document.createElement("div");header.className="tm-weight-chart-head";
 const title=document.createElement("div");title.className="tm-weight-chart-title";
 const titleText=document.createElement("strong");titleText.textContent="Evolução do peso";title.append(titleText);
 const refText=($("monitoring-reference")?.textContent||"").replace(/^Peso de referência:\s*/,"Referência ");
 if(refText){const ref=document.createElement("small");ref.textContent=refText;title.append(ref);}
 const controls=document.createElement("div");controls.className="tm-weight-chart-controls";
 const period=document.createElement("select");period.id="monitoring-weight-period";period.setAttribute("aria-label","Período do gráfico de peso");
 for(const [value,label] of [["7","7 dias"],["15","15 dias"],["month","Mensal"]]){const option=document.createElement("option");option.value=value;option.textContent=label;period.append(option);}
 const month=document.createElement("select");month.id="monitoring-weight-month";month.setAttribute("aria-label","Mês do gráfico de peso");
 const months=[...new Set(dated.map(r=>r.weigh_date.slice(0,7)))].sort().reverse();
 const formatter=new Intl.DateTimeFormat("pt-PT",{month:"long",year:"numeric",timeZone:"UTC"});
 for(const m of months){const opt=document.createElement("option");opt.value=m;opt.textContent=formatter.format(new Date(m+"-01T12:00:00Z"));month.append(opt);}
 month.hidden=true;controls.append(period,month);header.append(title,controls);host.append(header);
 const plot=document.createElement("div");plot.className="tm-weight-chart-plot";host.append(plot);
 const draw=()=>{
  month.hidden=period.value!=="month";plot.replaceChildren();
  const today=new Date(),end=new Date(today.getFullYear(),today.getMonth(),today.getDate());
  const cutoff=new Date(end);cutoff.setDate(end.getDate()-(Number(period.value)||7)+1);
  const localIso=d=>[d.getFullYear(),String(d.getMonth()+1).padStart(2,"0"),String(d.getDate()).padStart(2,"0")].join("-");
  const points=dated.filter(r=>period.value==="month"?r.weigh_date.startsWith(month.value):r.weigh_date>=localIso(cutoff)&&r.weigh_date<=localIso(end));
  if(!points.length){const p=document.createElement("p");p.className="hint";p.textContent="Sem pesagens registadas neste período.";plot.append(p);return;}
  // Largura real do cartão (o texto fica com 11 px também no telemóvel) e cores por tema.
  const narrow=matchMedia("(max-width:680px)").matches;
  const W=Math.max(300,Math.round(plot.clientWidth||760)),H=narrow?210:250,left=44,right=16,top=28,bottom=36,ns="http://www.w3.org/2000/svg";
  const dark=document.documentElement.dataset.adminTheme==="dark";
  const C=dark?{grid:"#3d444d",label:"#a3afbb",mean:"#b5bec9",meanText:"#cbd4dd",line:"#8DAFC6",dotFill:"#1b2027",dot:"#a5c7de",guide:"#91a9bf",focus:"#dceefc"}
             :{grid:"#e6e8ec",label:"#8a909a",mean:"#b9c0ca",meanText:"#6f7782",line:"#3c4f6e",dotFill:"#ffffff",dot:"#3c4f6e",guide:"#9aa7b8",focus:"#c9d4e3"};
  const axis=n=>Number(n).toLocaleString("pt-PT",{minimumFractionDigits:1,maximumFractionDigits:1});
  const values=points.map(p=>Number(p.weight_kg)),min=Math.min(...values),max=Math.max(...values),span=Math.max(.5,max-min),lo=min-span*.22,hi=max+span*.22;
  const x=i=>left+(W-left-right)*(points.length===1?.5:i/(points.length-1));
  const y=value=>top+(hi-value)/(hi-lo)*(H-top-bottom);
  const svg=document.createElementNS(ns,"svg");svg.setAttribute("viewBox",`0 0 ${W} ${H}`);svg.setAttribute("role","img");svg.setAttribute("aria-label","Evolução do peso em "+period.selectedOptions[0].textContent);
  const node=(name,attrs,text)=>{const n=document.createElementNS(ns,name);for(const [k,v] of Object.entries(attrs))n.setAttribute(k,String(v));if(text!==undefined)n.textContent=String(text);return n;};
  for(let i=0;i<=4;i++){const value=lo+(hi-lo)*i/4,cy=y(value);svg.append(node("line",{x1:left,y1:cy,x2:W-right,y2:cy,stroke:C.grid,"stroke-dasharray":"3 5"}),node("text",{x:left-7,y:cy+4,"text-anchor":"end",fill:C.label,"font-size":narrow?"10":"12"},axis(value)));}
  const average=values.reduce((a,b)=>a+b,0)/values.length,meanY=y(average);
  // A média passa para a legenda por baixo do gráfico: dentro do gráfico tapava a linha (10/12/2026).
  svg.append(node("line",{x1:left,y1:meanY,x2:W-right,y2:meanY,stroke:C.mean,"stroke-dasharray":"6 6",class:"tm-weight-mean-line"}));
  const legend=document.createElement("div");legend.className="tm-weight-chart-legend";
  const swatch=document.createElement("span");swatch.className="tm-weight-legend-mean";swatch.setAttribute("aria-hidden","true");
  legend.append(swatch,document.createTextNode("Média "+monitoringDecimal(average)+" kg"));
  const coords=points.map((p,i)=>({x:x(i),y:y(Number(p.weight_kg))}));
  svg.append(node("polyline",{points:coords.map(p=>p.x+","+p.y).join(" "),fill:"none",stroke:C.line,"stroke-width":"2","stroke-linecap":"round","stroke-linejoin":"round"}));
  for(const i of new Set([0,Math.floor((points.length-1)/2),points.length-1]))svg.append(node("text",{x:coords[i].x,y:H-12,"text-anchor":i===0?"start":i===points.length-1?"end":"middle",fill:C.label,"font-size":narrow?"10":"12"},monitoringDate(points[i].weigh_date).slice(0,5)));
  const tooltip=document.createElement("div");tooltip.className="tm-weight-point-tooltip";tooltip.hidden=true;
  const guide=node("line",{x1:coords.at(-1).x,y1:top,x2:coords.at(-1).x,y2:H-bottom,stroke:C.guide,"stroke-dasharray":"4 5",opacity:0});
  const focus=node("circle",{cx:coords.at(-1).x,cy:coords.at(-1).y,r:8,fill:"none",stroke:C.focus,"stroke-width":2,opacity:0});
  svg.append(guide,focus);
  let pinned=false;
  const showPoint=i=>{
   const p=coords[i];tooltip.textContent=monitoringDate(points[i].weigh_date)+" · "+monitoringDecimal(points[i].weight_kg)+" kg"+(female&&monitoringMenstruationLabel(points[i].menstruating)==="Sim"?" · Menstruação":"");
   tooltip.style.left=Math.max(12,Math.min(86,p.x/W*100))+"%";
   tooltip.style.top=Math.max(7,p.y/H*100-9)+"%";tooltip.hidden=false;
   guide.setAttribute("x1",p.x);guide.setAttribute("x2",p.x);guide.setAttribute("opacity",".8");
   focus.setAttribute("cx",p.x);focus.setAttribute("cy",p.y);focus.setAttribute("opacity","1");
  };
  const nearestAt=e=>{
   const rect=svg.getBoundingClientRect();if(!rect.width)return;
   const position=(e.clientX-rect.left)/rect.width*W;
   const i=coords.reduce((best,p,index)=>Math.abs(p.x-position)<Math.abs(coords[best].x-position)?index:best,0);
   showPoint(i);
  };
  coords.forEach((p,i)=>{
   const dot=node("circle",{cx:p.x,cy:p.y,r:3.6,fill:C.dotFill,stroke:C.dot,"stroke-width":"2",tabindex:"0",role:"button","aria-label":monitoringDate(points[i].weigh_date)+" · "+monitoringDecimal(points[i].weight_kg)+" kg"});
   if(female&&monitoringMenstruationLabel(points[i].menstruating)==="Sim")svg.append(node("circle",{cx:p.x,cy:p.y+11,r:3.4,fill:"#d6a7bc",stroke:C.dotFill,"stroke-width":"1.2","aria-hidden":"true"}));
   dot.addEventListener("focus",()=>showPoint(i));
   dot.addEventListener("blur",()=>{if(!pinned){tooltip.hidden=true;guide.setAttribute("opacity",0);focus.setAttribute("opacity",0);}});
   dot.addEventListener("keydown",e=>{if(e.key==="Enter"||e.key===" "){e.preventDefault();pinned=!pinned;showPoint(i);}});
   svg.append(dot);
  });
  // Match the assessment chart: hover anywhere over the plotted area.
  svg.addEventListener("pointermove",nearestAt);
  svg.addEventListener("pointerleave",()=>{if(!pinned){tooltip.hidden=true;guide.setAttribute("opacity",0);focus.setAttribute("opacity",0);}});
  svg.addEventListener("click",e=>{nearestAt(e);pinned=!pinned;});
  plot.append(svg,tooltip,legend);
 };
 period.addEventListener("change",draw);month.addEventListener("change",draw);draw();
 if(window.ResizeObserver){let w=plot.clientWidth;new ResizeObserver(()=>{if(Math.abs(plot.clientWidth-w)>40){w=plot.clientWidth;draw();}}).observe(plot);}
}
// Pós-jogo (10/12/2026): leitura rápida de cada jogo — alertas, «Como se sentiu», sintomas,
// linha de nutrição e respostas em falta. Só leitura; as respostas continuam iguais às da app.
function postMatchMissing(value){return value===undefined||value===null||value===""||(Array.isArray(value)&&!value.length);}
function postMatchContext(record){
 const rival=String(record.opponent||"").trim(),venue={home:"Casa",away:"Fora"}[record.venue]||"";
 return [rival?"vs. "+rival:"",venue].filter(Boolean).join(" · ");
}
function postMatchOverview(answers,names,openDetails){
 const el=(tag,cls,text)=>{const n=document.createElement(tag);if(cls)n.className=cls;if(text!==undefined)n.textContent=text;return n;};
 const out=[];
 const feeling=Number(answers.feeling),effort=Number(answers.effort),gi=answers.gi_level;
 const gameSym=(answers.game_symptoms||[]).filter(v=>v!=="none"),giSym=["mild","moderate","severe"].includes(gi)?(answers.gi_symptoms||[]):[];
 // Alertas
 const alerts=[];
 if(gameSym.includes("injury"))alerts.push("Lesão reportada");
 if(gameSym.includes("weakness_dizziness"))alerts.push("Fraqueza/tonturas");
 if(gi==="severe")alerts.push("Desconforto gastrointestinal intenso");else if(gi==="moderate")alerts.push("Desconforto gastrointestinal moderado");
 if(Number.isFinite(feeling)&&answers.feeling!=null&&feeling<=3)alerts.push("Bem-estar baixo ("+feeling+"/10)");
 if(Number.isFinite(effort)&&answers.effort!=null&&effort>=9)alerts.push("Esforço muito elevado ("+effort+"/10)");
 if(answers.recovery_shake===false)alerts.push("Sem recovery");
 if(alerts.length){const a=el("p","tm-postmatch-alert");a.append(el("span","tm-postmatch-alert-dot"),el("span","",alerts.join(" · ")));a.setAttribute("role","note");out.push(a);}
 // Como se sentiu
 const feel=el("section","tm-postmatch-block");feel.append(el("h4","tm-postmatch-block-title","Como se sentiu"));
 const bar=(label,value,tone)=>{
  const row=el("div","tm-postmatch-meter");row.append(el("span","tm-postmatch-meter-label",label));
  const track=el("span","tm-postmatch-track");track.setAttribute("role","img");
  if(value==null){row.classList.add("is-missing");track.setAttribute("aria-label",label+": sem resposta");row.append(track,el("span","tm-postmatch-meter-value","—"));return row;}
  const fill=el("span","tm-postmatch-fill tm-tone-"+tone);fill.style.width=Math.max(4,Math.min(100,value*10))+"%";track.append(fill);
  track.setAttribute("aria-label",label+": "+value+" em 10");row.append(track,el("span","tm-postmatch-meter-value",value+"/10"));return row;
 };
 const fv=answers.feeling==null?null:feeling,ev=answers.effort==null?null:effort;
 feel.append(bar("Bem-estar",fv,fv>=7?"good":fv>=4?"warn":"bad"),bar("Esforço",ev,ev<=6?"good":ev<=8?"warn":"bad"));
 const giRow=el("div","tm-postmatch-meter tm-postmatch-gi");giRow.append(el("span","tm-postmatch-meter-label","Gastrointestinal"));
 const steps=el("span","tm-postmatch-steps");const levels=["none","mild","moderate","severe"],at=levels.indexOf(gi);
 steps.setAttribute("role","img");steps.setAttribute("aria-label","Gastrointestinal: "+(at<0?"sem resposta":names[gi]));
 levels.forEach((level,i)=>{const step=el("span","tm-postmatch-step");if(at>=0&&i<=at)step.classList.add("is-on","tm-tone-"+(at===0?"good":at===1?"warn":"bad"));steps.append(step);});
 if(at<0)giRow.classList.add("is-missing");
 giRow.append(steps,el("span","tm-postmatch-meter-value",at<0?"—":names[gi]));feel.append(giRow);out.push(feel);
 // Sintomas
 const sym=el("div","tm-postmatch-symptoms");
 const present=[...gameSym,...giSym.filter(v=>!gameSym.includes(v))];
 if(present.length)for(const v of present)sym.append(el("span","tm-postmatch-pill is-bad",names[v]||v));
 else if(postMatchMissing(answers.game_symptoms))sym.append(el("span","tm-postmatch-pill is-muted","Sintomas sem resposta"));
 else sym.append(el("span","tm-postmatch-pill is-good","Sem sintomas"));
 out.push(sym);
 // Linha de nutrição
 const line=el("section","tm-postmatch-block");line.append(el("h4","tm-postmatch-block-title","Nutrição"));
 const list=el("ol","tm-postmatch-timeline");
 for(const [key,label] of [["food_pre","Refeição pré\u2011jogo"],["caffeine_pre","Cafeína pré\u2011jogo"],["food_during","Durante o jogo"],["caffeine_half","Cafeína intervalo"],["recovery_shake","Recovery"]]){
  const v=answers[key],text=typeof v==="string";
  const state=postMatchMissing(v)?"none":v===false?"no":"yes";
  const item=el("li","tm-postmatch-stop is-"+state);
  const mark=el("span","tm-postmatch-mark",state==="yes"?"✓":state==="no"?"✗":"—");mark.setAttribute("aria-hidden","true");
  item.append(mark,el("span","tm-postmatch-stop-label",label));
  if(text&&v.trim())item.title=v.trim();
  item.setAttribute("aria-label",label+": "+(state==="yes"?(text?v.trim():"sim"):state==="no"?"não":"sem resposta"));
  list.append(item);
 }
 line.append(list);out.push(line);
 // Perguntas sem resposta
 const keys=["feeling","effort","gi_level","game_symptoms","food_pre","food_between","food_during","caffeine_pre","caffeine_half","nitrates_pre","recovery_shake",...(["mild","moderate","severe"].includes(gi)?["gi_symptoms"]:[])];
 const missing=keys.filter(k=>postMatchMissing(answers[k])).length;
 if(missing){const p=el("p","tm-postmatch-missing");p.append(document.createTextNode((missing===1?"1 pergunta sem resposta":missing+" perguntas sem resposta")+" · "));const b=el("button","tm-postmatch-missing-link","ver");b.type="button";b.addEventListener("click",openDetails);p.append(b);out.push(p);}
 return out;
}
async function openMonitoring(kind){
 const athleteId=model?.athlete?.id;if(!athleteId)return;
 const version=++monitoringRequestVersion;
 for(const k of ["weight","game"]){$("monitoring-"+k+"-content").hidden=k!==kind;$("monitoring-"+k+"-button").setAttribute("aria-pressed",String(k===kind));}
 const info=$("monitoring-"+kind+"-status"),list=$("monitoring-"+kind+"-list");
 info.textContent="A carregar…";list.replaceChildren();
 if(kind==="weight"){$("monitoring-reference").replaceChildren();$("monitoring-weight-chart").replaceChildren();$("monitoring-weight-chart").hidden=true;}
 try{
  const data=await request("/api/v2/athletes/"+encodeURIComponent(athleteId)+"/monitoring");
  syncMonitoringMenstruation();
  if(version!==monitoringRequestVersion||model?.athlete?.id!==athleteId)return;
  if(kind==="game"){
   const select=$("monitoring-game-match"),selected=select.value;select.replaceChildren();
   for(const match of data.matches||[]){const option=document.createElement("option");option.value=match.id;option.textContent=monitoringDate(match.match_date);select.append(option);}
   if([...select.options].some(x=>x.value===selected))select.value=selected;
   $("monitoring-game-register").disabled=select.options.length===0;if(!select.options.length)$("monitoring-game-form").hidden=true;
  }
  const rows=kind==="weight"?data.weights:data.games;
  if(kind==="weight"){
   const ref=data.weight_reference,sourceNames={"7_day_average":"Média dos últimos 7 dias","latest_recent":"Último registo recente","latest_older":"Último registo disponível","assessment":"Última avaliação antropométrica"};
   $("monitoring-reference").textContent=ref?"Peso de referência: "+monitoringDecimal(ref.weight_kg)+" kg · "+(sourceNames[ref.source]||ref.source):"Peso de referência: ainda sem dados disponíveis";
   renderMonitoringWeightChart(rows);
  }
  if(!rows.length){info.textContent=kind==="weight"?"Ainda não existem registos de peso.":"Ainda não existem respostas pós-jogo.";return;}
  info.textContent="";
  const table=document.createElement("table");table.className=kind==="game"?"tm-postmatch-matrix":"tm-weight-records";
  const fields=kind==="game"?[["match_date","Data"],["minutes","Minutos"],["feeling","Bem-estar"],["effort","Esforço"],["gi_level","Gastrointestinal"],["game_symptoms","Sintomas"],["food_pre","Pré-jogo"],["food_during","Durante o jogo"],["caffeine_pre","Cafeína pré-jogo"],["caffeine_half","Cafeína ao intervalo"],["recovery_shake","Recovery"]]:[["weigh_date","Data"],["weight_kg","Peso em jejum"],...(monitoringFemale()?[["menstruating","Menstruação"]]:[])];
  const head=document.createElement("tr");for(const [,label]of fields){const th=document.createElement("th");th.textContent=label;head.append(th);}const th=document.createElement("th");th.textContent="Ações";head.append(th);const thead=document.createElement("thead");thead.append(head);table.append(thead);
  const body=document.createElement("tbody");
  const answerLabels={feeling:"Bem-estar",effort:"Esforço",gi_level:"Gastrointestinal",gi_symptoms:"Sintomas gastrointestinais",game_symptoms:"Sintomas durante o jogo",food_pre:"Refeição pré-jogo",food_between:"Entre refeição e jogo",food_during:"Durante o jogo",caffeine_pre:"Cafeína pré-jogo",caffeine_half:"Cafeína ao intervalo",nitrates_pre:"Nitratos",recovery_shake:"Recovery"};
  const alternatives={none:"Nenhum",mild:"Ligeiro",moderate:"Moderado",severe:"Intenso",cramps:"Cãibras",muscle_pain:"Dores musculares",injury:"Lesão",weakness_dizziness:"Fraqueza/tonturas",other:"Outro",nausea:"Náuseas",abdominal_pain:"Dor abdominal",bloating:"Inchaço abdominal",reflux:"Refluxo/azia",urgency:"Urgência/diarreia",vomiting:"Vómitos"};
  const visualTone=(key,value)=>{
   if(value===undefined||value===null||value===""||(Array.isArray(value)&&!value.length))return "missing";
   if(key==="feeling"){const n=Number(value);return n>=7?"positive":n>=4?"caution":"negative";}
   if(key==="effort"){const n=Number(value);return n<=3?"positive":n<=7?"caution":"negative";}
   if(key==="gi_level"){const n=Number(value);return value==="none"||n===0?"positive":value==="mild"||n<=2?"caution":"negative";}
   if(key==="gi_symptoms"||key==="game_symptoms")return value==="none"||Array.isArray(value)&&value.includes("none")?"positive":"negative";
   if(key==="recovery_shake")return value===true?"positive":value===false?"neutral":"neutral";
   return "neutral";
  };
  const visualIcon=(key,value)=>{
   if(key==="feeling")return "♡";
   if(key==="effort")return "◷";
   if(key==="gi_level"||key==="gi_symptoms")return "◇";
   if(key==="game_symptoms")return "✧";
   if(key==="food_pre"||key==="food_during")return "◉";
   if(key==="caffeine_pre"||key==="caffeine_half")return "☕";
   if(key==="recovery_shake")return "✓";
   return "•";
  };
  const visualValue=(key,value,label)=>{
   const badge=document.createElement("span");badge.className="tm-answer-badge tm-answer-"+visualTone(key,value);
   const icon=document.createElement("span");icon.className="tm-answer-icon";icon.textContent=visualIcon(key,value);icon.setAttribute("aria-hidden","true");
   const body=document.createElement("span");body.textContent=label;badge.append(icon,body);return badge;
  };
  const fmt=(value,key)=>value===undefined||value===null||value===""||Array.isArray(value)&&!value.length?"Não preenchido":Array.isArray(value)?value.map(v=>alternatives[v]||String(v)).join(", "):typeof value==="boolean"?(value?"Sim":"Não"):alternatives[value]||String(value)+(["feeling","effort"].includes(key)?"/10":"");
  // Pós-jogo (10/12/2026): um cartão por jogo em vez da matriz larga (que cortava as ações).
  // Cabeçalho com data e minutos, os quatro indicadores principais e as respostas todas em «Detalhes».
  if(kind==="game"){
   const cards=document.createElement("div");cards.className="tm-postmatch-matrix tm-postmatch-cards";
   for(const record of rows){
    const answers=(()=>{try{return JSON.parse(record.answers_json||"{}")}catch{return {};}})();
    const card=document.createElement("article");card.className="tm-postmatch-card";card.dataset.monitoringDate=record.match_date;
    const head=document.createElement("div");head.className="tm-postmatch-head";
    const when=document.createElement("div");when.className="tm-postmatch-when";
    const date=document.createElement("strong");date.textContent=monitoringDate(record.match_date);
    const minutes=document.createElement("small");minutes.textContent=record.minutes==null?"Não jogou":record.minutes+" min";
    when.append(date);
    const context=postMatchContext(record);
    if(context){const rival=document.createElement("span");rival.className="tm-postmatch-rival";rival.textContent=context;when.append(rival);}
    when.append(minutes);
    const actions=document.createElement("div");actions.className="tm-clinical-row-actions tm-postmatch-actions";
    const panel=document.createElement("div");panel.className="tm-form-answer-grid tm-postmatch-details";panel.hidden=true;
    for(const [key,label]of Object.entries(answerLabels)){if(key==="gi_symptoms"&&!["mild","moderate","severe"].includes(answers.gi_level))continue;const item=document.createElement("div");item.className="tm-form-answer-field";if(postMatchMissing(answers[key]))item.classList.add("tm-unanswered-field");const small=document.createElement("small");small.textContent=label;item.append(small,visualValue(key,answers[key],fmt(answers[key],key)));panel.append(item);}
    const details=monitoringIconButton("chevron","Ver respostas de "+monitoringDate(record.match_date),()=>{panel.hidden=!panel.hidden;details.setAttribute("aria-expanded",String(!panel.hidden));card.classList.toggle("is-open",!panel.hidden);});
    details.classList.add("tm-postmatch-toggle");details.setAttribute("aria-expanded","false");
    const edit=monitoringIconButton("edit","Editar resposta de "+monitoringDate(record.match_date),()=>{$("monitoring-game-form").hidden=false;$("monitoring-game-register").setAttribute("aria-expanded","true");$("monitoring-game-register").textContent="Fechar registo";$("monitoring-game-match").value=record.match_id;$("monitoring-game-minutes").value=record.minutes==null?"not_played":String(record.minutes);$("monitoring-game-cancel").hidden=false;$("monitoring-game-minutes").focus();});
    const remove=monitoringIconButton("delete","Eliminar resposta de "+monitoringDate(record.match_date),()=>deleteMonitoringGame(record.match_id,record.match_date));
    actions.append(details,edit,remove);head.append(when,actions);
    card.append(head);
    if(record.minutes!=null)card.append(...postMatchOverview(answers,alternatives,()=>{if(panel.hidden)details.click();panel.querySelector(".tm-unanswered-field")?.scrollIntoView({block:"nearest",behavior:"smooth"});}));
    card.append(panel);cards.append(card);
   }
   list.append(cards);return;
  }
  // Peso: mostra os 10 registos mais recentes e o resto com «Mostrar mais» (10/12/2026).
  const WEIGHT_PAGE=10;
  for(const [rowIndex,record] of rows.entries()){
   const tr=document.createElement("tr"),answers=(()=>{try{return JSON.parse(record.answers_json||"{}")}catch{return {};}})();
   for(const [key] of fields){
    const td=document.createElement("td");const v=key==="match_date"?monitoringDate(record.match_date):key==="weigh_date"?monitoringDate(record.weigh_date):key==="minutes"?(record.minutes==null?"Não joguei":record.minutes+" min"):key==="weight_kg"?monitoringDecimal(record.weight_kg)+" kg":key==="menstruating"?monitoringMenstruationLabel(record.menstruating):fmt(answers[key],key);
    const value=document.createElement("span");value.textContent=v;if(v==="Não preenchido")value.className="tm-unanswered";if(key==="menstruating"&&(v==="—"||v===""))td.classList.add("tm-is-empty");if(kind==="game"&&!["match_date","minutes"].includes(key))td.append(visualValue(key,answers[key],v));else td.append(value);tr.append(td);
   }
   const actions=document.createElement("td");actions.className="tm-clinical-row-actions";
   if(kind==="game"){
    const extra=document.createElement("tr");extra.hidden=true;const cell=document.createElement("td");cell.colSpan=fields.length+1;
    const grid=document.createElement("div");grid.className="tm-form-answer-grid";
    for(const [key,label]of Object.entries(answerLabels)){const item=document.createElement("div");item.className="tm-form-answer-field";const small=document.createElement("small");small.textContent=label;const strong=document.createElement("strong");strong.textContent=fmt(answers[key],key);if(strong.textContent==="Não preenchido")strong.className="tm-unanswered";item.append(small,visualValue(key,answers[key],strong.textContent));grid.append(item);}
    cell.append(grid);extra.append(cell);
    const details=document.createElement("button");details.type="button";details.textContent="Detalhes";details.setAttribute("aria-expanded","false");details.onclick=()=>{extra.hidden=!extra.hidden;details.textContent=extra.hidden?"Detalhes":"Recolher";details.setAttribute("aria-expanded",String(!extra.hidden));};actions.append(details);
    const edit=document.createElement("button");edit.type="button";edit.textContent="Editar";edit.onclick=()=>{$("monitoring-game-form").hidden=false;$("monitoring-game-register").setAttribute("aria-expanded","true");$("monitoring-game-register").textContent="Fechar registo";$("monitoring-game-match").value=record.match_id;$("monitoring-game-minutes").value=record.minutes==null?"not_played":String(record.minutes);$("monitoring-game-cancel").hidden=false;$("monitoring-game-minutes").focus();};
    const remove=document.createElement("button");remove.type="button";remove.textContent="Eliminar";remove.onclick=()=>deleteMonitoringGame(record.match_id,record.match_date);actions.append(edit,remove);tr.append(actions);body.append(tr,extra);
   }else{
    const edit=monitoringIconButton("edit","Editar registo de "+monitoringDate(record.weigh_date),()=>{$("monitoring-weight-form").hidden=false;$("monitoring-weight-register").setAttribute("aria-expanded","true");$("monitoring-weight-register").textContent="Fechar registo";$("monitoring-weight-date").value=record.weigh_date;$("monitoring-weight-value").value=record.weight_kg;syncMonitoringMenstruation();$("monitoring-weight-menstruation").value=monitoringMenstruationValue(record.menstruating);$("monitoring-weight-cancel").hidden=false;});
    const remove=monitoringIconButton("delete","Eliminar registo de "+monitoringDate(record.weigh_date),()=>deleteMonitoringWeight(record.weigh_date));
    tr.dataset.monitoringDate=record.weigh_date;
    if(kind==="weight"&&rowIndex>=WEIGHT_PAGE){tr.hidden=true;tr.classList.add("tm-weight-more-row");}
    actions.append(edit,remove);tr.append(actions);body.append(tr);
   }
  }
  table.append(body);const overflow=document.createElement("div");overflow.className="tm-form-table-scroll";overflow.append(table);list.append(overflow);
  if(kind==="weight"&&rows.length>WEIGHT_PAGE){
   const more=document.createElement("button");more.type="button";more.className="tm-weight-show-more";
   const label=()=>{const left=body.querySelectorAll("tr.tm-weight-more-row[hidden]").length;more.textContent=left?"Mostrar mais ("+left+")":"Mostrar menos";};
   more.addEventListener("click",()=>{const hiddenRows=[...body.querySelectorAll("tr.tm-weight-more-row[hidden]")];
    if(hiddenRows.length){hiddenRows.slice(0,20).forEach(r=>r.hidden=false);}else{body.querySelectorAll("tr.tm-weight-more-row").forEach(r=>r.hidden=true);overflow.scrollIntoView({block:"nearest"});}label();});
   label();list.append(more);
  }
 }catch(e){if(version===monitoringRequestVersion)info.textContent="Não foi possível carregar os registos."; }
}
for(const kind of ["weight","game"]){
 const toggle=$("monitoring-"+kind+"-register"),form=$("monitoring-"+kind+"-form");
 const setOpen=open=>{form.hidden=!open;toggle.setAttribute("aria-expanded",String(open));toggle.textContent=open?"Fechar registo":"+ Registar";};
 toggle.addEventListener("click",()=>{if(kind==="weight"){syncMonitoringMenstruation();$("monitoring-weight-menstruation").value="";}setOpen(form.hidden);});
 form.addEventListener("submit",()=>{setOpen(false);});
}
$("monitoring-weight-button").addEventListener("click",()=>openMonitoring("weight"));
$("monitoring-game-button").addEventListener("click",()=>openMonitoring("game"));
let profileEditing=false;
function renderProfileSummary(){
  if(!model)return;
  const athlete=model.athlete,root=$("profile-summary");root.replaceChildren();
  root.style.cssText="display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,260px),1fr));gap:12px;margin:18px 0";
  const fields=[
    ["Nome","name",athlete.name,"text"],
    ["Sexo","sex",athlete.sex,"sex"],
    ["Peso atual","weight_kg",athlete.weight_kg,"number"],
    ["Altura","height_cm",athlete.height_cm,"number"],
    ["Posição em campo","field_position",athlete.field_position,"position"],["Ponto braço (cm)","arm_point",athlete.arm_point,"number"],["Ponto coxa (cm)","thigh_point",athlete.thigh_point,"number"],["Notas internas","profile_notes",athlete.profile_notes,"textarea"]
  ];
  for(const [label,key,value,type] of fields){
    const card=document.createElement("div");card.className="profile-info-card";
    card.style.cssText="display:flex;flex-direction:column;gap:8px;padding:16px;border:1px solid #36363c;border-radius:12px;min-width:0;background:#19191d";
    const caption=document.createElement("small");caption.textContent=label;caption.style.color="#a9a9b2";
    let field;
    if(profileEditing){
      field=type==="textarea"?document.createElement("textarea"):document.createElement(type==="sex"||type==="position"?"select":"input");
      if(type==="sex"||type==="position"){const options=type==="sex"?[["","Por definir"],["F","Feminino"],["M","Masculino"]]:[["","Por definir"],["GR","Guarda-redes"],["DC","Defesa central"],["DL","Defesa lateral"],["MED","Médio"],["AV","Avançado"]];for(const [v,t] of options){const opt=document.createElement("option");opt.value=v;opt.textContent=t;field.append(opt);}}
      if(type!=="textarea"&&type!=="sex"&&type!=="position"){field.type=type;if(type==="number"){field.step=".1";field.min=key==="weight_kg"?"20":key==="height_cm"?"100":"0";field.max=key==="weight_kg"?"250":key==="height_cm"?"230":key==="arm_point"?"100":"150";}}
      field.value=value??"";field.dataset.profileField=key;field.setAttribute("aria-label",label);
      field.style.cssText="width:100%;box-sizing:border-box;min-width:0";
      if(type==="textarea")field.rows=3;
    }else{
      field=document.createElement("strong");
      field.textContent=value==null||value===""?(key==="profile_notes"?"Sem notas":"Por preencher"):String(value)+(key==="weight_kg"?" kg":key==="height_cm"?" cm":"");
      field.style.cssText="font-size:15px;white-space:pre-wrap;overflow-wrap:anywhere";
    }
    card.append(caption,field);root.appendChild(card);
  }
  $("edit-athlete-profile").hidden=profileEditing;
  $("profile-inline-actions").hidden=!profileEditing;
}
window.tmSyncPlanningAthleteProfile=athlete=>{
 if(!athlete)return;
 if(model?.athlete?.id===athlete.id){model.athlete=athlete;if(!profileEditing)renderProfileSummary();}
 const choice=Array.from($("athlete").options).find(option=>option.value===athlete.id);
 if(choice)choice.textContent=athlete.name;
};
$("edit-athlete-profile").addEventListener("click",()=>{profileEditing=true;renderProfileSummary();});
$("cancel-athlete-profile").addEventListener("click",()=>{profileEditing=false;renderProfileSummary();});
$("save-athlete-profile").addEventListener("click",async()=>{
  if(!model)return;
  const button=$("save-athlete-profile");button.disabled=true;
  try{
    const get=key=>document.querySelector('[data-profile-field="'+key+'"]').value;
    const raw=get("weight_kg"),height=get("height_cm");
    const result=await request("/api/v2/athletes/"+encodeURIComponent(model.athlete.id)+"/profile",{method:"PUT",body:JSON.stringify({
      name:get("name").trim(),sex:get("sex")||null,weight_kg:raw===""?null:Number(raw),height_cm:height===""?null:Number(height),profile_notes:get("profile_notes"),field_position:get("field_position"),arm_point:get("arm_point")===""?null:Number(get("arm_point")),thigh_point:get("thigh_point")===""?null:Number(get("thigh_point"))
    })});
    model.athlete=result.athlete;profileEditing=false;renderProfileSummary();
    const active=$("athlete").selectedOptions[0];if(active)active.textContent=result.athlete.name;
    await loadCalendar();status("Perfil do jogador atualizado.","success");
  }catch(e){status("Erro ao guardar perfil: "+e.message,"warn");}
  finally{button.disabled=false;}
});
let selectedNutritionWeek=null,periByDay={},dayColorOverrides={},effectiveAdminColorsByDay={};
let backofficeView="calendar",menuWeek=new Date(),menuLookup={},dishLibrary=[];
let menusAthleteId=null,menusLoadRevision=0;
// Computador abre na Semana (planeamento); telemóvel no Dia, onde a grelha não cabe (09/12/2026).
let menuDisplayMode=window.matchMedia("(max-width:680px)").matches?"day":"week",menuLastUseCache=new Map(),menuSelectedDay=null;
let menuEditor=null,menuPicker=null,menuSavedTimer=null;
const categoryNames=["Carne branca","Carne vermelha","Peixe magro","Peixe gordo","Livre","Pós-jogo","Mix","CT","Estágio"];
let menuHistoryPages=[null],menuHistoryPage=0,menuHistoryToken=0,menuHistoryTimer=null;
const menuHistoryPageSize=12;
// Only user-visible, safely constructed text nodes are highlighted. The
// server remains responsible for finding days and matching dish-only meals.
function appendMenuHistoryHighlightedText(cell,value,search){
 if(!search){cell.textContent=value;return;}
 const foldedValue=value.toLocaleLowerCase("pt-PT");
 const foldedSearch=search.toLocaleLowerCase("pt-PT");
 let cursor=0,next;
 while((next=foldedValue.indexOf(foldedSearch,cursor))!==-1){
  if(next>cursor)cell.append(document.createTextNode(value.slice(cursor,next)));
  const mark=document.createElement("mark");mark.className="tm-menu-history-hit";
  mark.textContent=value.slice(next,next+search.length);
  cell.append(mark);cursor=next+search.length;
 }
 if(cursor<value.length)cell.append(document.createTextNode(value.slice(cursor)));
}
// A fresh query is executed by the server for each page; no bulk history
// download or client-side filtering of undisplayed menu rows.
async function loadMenuHistory(reset=true){
 const details=$("menu-history");if(!details.open||!model?.athlete?.id)return;
 const athleteId=model.athlete.id;
 if(reset){menuHistoryPages=[null];menuHistoryPage=0;}
 const currentPage=menuHistoryPage,token=++menuHistoryToken;
 const feedback=$("menu-history-feedback");
 feedback.textContent="A carregar histórico…";
 const search=$("menu-history-search").value.trim();
 const cursor=menuHistoryPages[currentPage]||null;
 const params=new URLSearchParams({limit:String(menuHistoryPageSize)});
 if(search)params.set("q",search);
 if(cursor)params.set("before",cursor);
 $("menu-history-prev").disabled=true;$("menu-history-next").disabled=true;
 try{
  const data=await request("/api/v2/athletes/"+encodeURIComponent(athleteId)+"/menus/history?"+params.toString());
  if(token!==menuHistoryToken||model?.athlete?.id!==athleteId||!details.open)return;
  const tbody=$("menu-history-list");tbody.replaceChildren();
  for(const entry of data.days||[]){
   const tr=document.createElement("tr");
   if(search){
    if(entry.lunch&&!entry.dinner)tr.classList.add("tm-menu-history-only-lunch");
    if(entry.dinner&&!entry.lunch)tr.classList.add("tm-menu-history-only-dinner");
   }
   const dateCell=document.createElement("th");dateCell.scope="row";
   const match=/^(\d{4})-(\d{2})-(\d{2})$/.exec(entry.date);
   dateCell.textContent=match?match[3]+"/"+match[2]+"/"+match[1]:entry.date;
   const type=document.createElement("td");type.className="tm-menu-history-classification";
   type.textContent=entry.classification||"—";
   tr.append(dateCell,type);
   for(const field of ["lunch","dinner"]){
    const td=document.createElement("td");
    if(entry[field]){
     appendMenuHistoryHighlightedText(td,entry[field],search);
    }else if(search){
     // A matching day may contain only lunch or only dinner.
     // Keep empty desktop columns aligned, hide them in mobile cards.
     td.className="is-filtered-out";
     td.setAttribute("aria-label","Sem correspondência nesta refeição");
    }else{
     td.textContent="—";td.className="is-empty";
    }
    tr.append(td);
   }
   tbody.append(tr);
  }
  if(data.has_more&&data.days?.length){
   menuHistoryPages[currentPage+1]=data.days.at(-1).date;
  }else menuHistoryPages.length=currentPage+1;
  $("menu-history-prev").disabled=currentPage===0;
  $("menu-history-next").disabled=!data.has_more;
  $("menu-history-page").textContent="Página "+(currentPage+1);
  feedback.textContent=(data.days||[]).length?"":search?"Nenhum prato encontrado neste histórico.":"Sem menus anteriores registados.";
 }catch(error){
  if(token!==menuHistoryToken||model?.athlete?.id!==athleteId)return;
  feedback.textContent="Não foi possível consultar o histórico: "+error.message;
  $("menu-history-prev").disabled=currentPage===0;
 }
}
$("menu-history").addEventListener("toggle",()=>{
 if($("menu-history").open)loadMenuHistory(true);
 else ++menuHistoryToken;
});
$("menu-history-search").addEventListener("input",()=>{
 if(menuHistoryTimer!==null)clearTimeout(menuHistoryTimer);
 menuHistoryTimer=setTimeout(()=>{menuHistoryTimer=null;loadMenuHistory(true);},300);
});
$("menu-history-prev").addEventListener("click",()=>{
 if(menuHistoryPage>0){--menuHistoryPage;loadMenuHistory(false);}
});
$("menu-history-next").addEventListener("click",()=>{
 if(!$("menu-history-next").disabled&&menuHistoryPages[menuHistoryPage+1]){
  ++menuHistoryPage;loadMenuHistory(false);
 }
});
// The day/week toggle must exist independently of the history controls:
// both helpers are used while loading a week and when switching views.
function resizeVisibleMenuDishQueries(){
 const root=$("menu-grid");if(!root||root.hidden)return;
 for(const query of root.querySelectorAll(".tm-menu-dish-query:not([hidden])")){
  query.style.height="auto";
  query.style.height=Math.max(66,query.scrollHeight||66)+"px";
 }
}
function setMenuDisplayMode(mode){
  menuDisplayMode=mode==="week"?"week":"day";
  const daily=menuDisplayMode==="day";
  $("menu-grid").hidden=!daily;
  $("menu-weekly").hidden=daily;
  $("menu-view-day").setAttribute("aria-pressed",String(daily));
  $("menu-view-week").setAttribute("aria-pressed",String(!daily));
  if(daily)requestAnimationFrame(resizeVisibleMenuDishQueries);
}
// Keep names fully readable when a desktop window is narrowed or the phone rotates.
window.addEventListener("resize",()=>requestAnimationFrame(resizeVisibleMenuDishQueries));
function formatMenuWeek(start,finish){
  const months=["janeiro","fevereiro","março","abril","maio","junho",
    "julho","agosto","setembro","outubro","novembro","dezembro"];
  if(start.getMonth()===finish.getMonth()&&start.getFullYear()===finish.getFullYear()){
    return start.getDate()+"–"+finish.getDate()+" "+months[start.getMonth()]+" "+start.getFullYear();
  }
  return start.getDate()+" "+months[start.getMonth()]+" – "+
    finish.getDate()+" "+months[finish.getMonth()]+" "+finish.getFullYear();
}
$("menu-view-day").addEventListener("click",()=>setMenuDisplayMode("day"));
$("menu-view-week").addEventListener("click",()=>setMenuDisplayMode("week"));
function renderMenuWeekGrid(menus,calendarData,start){
 const target=$("menu-weekly");target.replaceChildren();
 const table=document.createElement("table");table.className="tm-menu-week-table";
 const thead=document.createElement("thead"),headRow=document.createElement("tr");

 const days=[];
 for(let i=0;i<7;i++){
  const day=new Date(start);day.setDate(start.getDate()+i);
  const date=isoDay(day),weekday=["Dom.","Seg.","Ter.","Qua.","Qui.","Sex.","Sáb."][day.getDay()];
  const calendarDay=calendarData.days.find(x=>x.date===date);
  const classification=calendarDay?.classification||"Geral";
  const isUndefined=!calendarDay?.classification;
  days.push({date,weekday,day:day.getDate(),classification,isUndefined});
  const th=document.createElement("th");th.scope="col";th.innerHTML="";
  if((calendarData.matches||[]).some(m=>m.match_date===date))th.classList.add("is-match");
  if(calendarDay?.is_off)th.classList.add("is-off");
  if(isUndefined)th.classList.add("is-undefined");
  if(date===isoDay(new Date()))th.setAttribute("aria-current","date");
  const label=document.createElement("span");label.textContent=weekday+" "+day.getDate();
  const md=document.createElement("small");md.textContent=calendarDay?.needs_review?"Rever":isUndefined?"Por definir":classification;
  if(isUndefined)md.title="Geral aplicado automaticamente";
  const header=document.createElement("div");header.className="tm-menu-week-date-header";header.append(label,md);th.append(header);headRow.append(th);
 }
 thead.append(headRow);table.append(thead);
 const tbody=document.createElement("tbody");
 for(const [meal,mealName] of [["lunch","Almoço"],["dinner","Jantar"]]){
  const tr=document.createElement("tr");
  for(const d of days){
   const item=menus.find(m=>m.menu_date===d.date&&m.meal===meal);
   const color=effectiveMenuMealColor(d.date,d.classification,meal,calendarData);
   const td=document.createElement("td");const button=document.createElement("button");button.type="button";
   button.className="tm-menu-week-cell"+(item?" is-saved":" is-empty");
   button.disabled=!!menuEditor?.saving;
   button.setAttribute("aria-label",mealName+" · "+d.date+" · "+(item?.value||"Por definir")+" · "+(colors[color]||"Sem cor"));
   button.dataset.color=color||"none";
   if(d.isUndefined)button.classList.add("is-undefined");
   const mealHeader=document.createElement("span");mealHeader.className="tm-menu-week-meal-header";
   const mealHeading=document.createElement("span");mealHeading.className="tm-menu-week-meal-label";
   mealHeading.textContent=mealName;
   button.title=colors[color]||"Sem cor";
   mealHeader.append(mealHeading);button.append(mealHeader);
   if(item?.kind==="dish"&&item.dish_id){
    const img=document.createElement("img");img.alt="";img.loading="lazy";
    img.decoding="async";img.fetchPriority="low";
    img.src="/api/v2/dishes/image/"+encodeURIComponent(item.dish_id)+"?thumb=1&menu=1";button.append(img);
   }else{
    // Only complete dishes have photographs. Category/text/empty cells
    // show their menu label directly below the meal header.
    button.classList.add("tm-menu-week-no-photo");
   }
   const row=document.createElement("span");row.className="tm-menu-week-name";
   const text=document.createElement("span");text.textContent=item?.value||"Por definir";row.append(text);
   button.append(row);
   if(menuEditor?.draft.has(menuKey(d.date,meal)))button.append(menuPendingLabel());
   button.addEventListener("click",()=>openMenuPicker(d.date,meal));
   td.append(button);tr.append(td);
  }
  tbody.append(tr);
 }
 table.append(tbody);target.append(table);
}

function resolveAdminMenuDish(existing,library){
 if(!existing||existing.kind!=="dish")return null;
 if(existing.dish_id)return library.find(item=>item.id===existing.dish_id)||null;
 // A legacy display name can only pick a library entry when unique.
 const matches=library.filter(item=>item.name_pt===existing.value);
 return matches.length===1?matches[0]:null;
}

function resetMenusForAthlete(athleteId){
 if(menusAthleteId===athleteId)return;
 menusAthleteId=athleteId;
 ++menusLoadRevision;
 closeMenuPicker();clearMenuSaved();menuEditor=null;
 $("menu-weekly").replaceChildren();
 $("menu-grid").replaceChildren();
 $("menu-week").textContent="";
 const save=$("save-menu-week");save.disabled=true;
 $("menu-actions").hidden=true;
 $("menu-save-feedback").textContent="";
 menuLastUseCache.clear();
 $("menu-history-list").replaceChildren();
 menuHistoryPages=[null];menuHistoryPage=0;++menuHistoryToken;
 if(menuHistoryTimer!==null){clearTimeout(menuHistoryTimer);menuHistoryTimer=null;}
 $("menu-history-search").value="";
 $("menu-history-prev").disabled=true;$("menu-history-next").disabled=true;
 $("menu-history-page").textContent="Página 1";
}
function weekStart(date){const d=new Date(date);d.setHours(12,0,0,0);d.setDate(d.getDate()-(d.getDay()+6)%7);return d;}
// Single source of truth for menu meal colors, identical on mobile and desktop.
// The calendar's resolved color wins, then its manual override, then the model (Geral by default).
function effectiveMenuMealColor(date,classification,meal,calendarData){
 const value=calendarData.effective_colors?.[date]?.[meal];
 if(value&&Object.prototype.hasOwnProperty.call(value,"color"))return value.color==="none"?null:(value.color||null);
 const exception=(calendarData.meal_color_overrides||[]).find(item=>item.meal_date===date&&item.meal===meal);
 if(exception)return exception.color==="none"?null:(exception.color||null);
 const row=model?.classifications?.find(item=>item.name===(classification||"Geral"));
 return row?.meals?.[meal]||null;
}
async function loadMenus(){
  if(!model)return;
  const athleteId=model.athlete.id;
  resetMenusForAthlete(athleteId);
  const start=weekStart(menuWeek),finish=new Date(start);finish.setDate(start.getDate()+6);
  const begin=isoDay(start),end=isoDay(finish);
  if(menuEditor?.owner===athleteId&&menuEditor.begin===begin&&(menuEditor.draft.size||menuEditor.saving)){
   renderMenuEditor();return;
  }
  const revision=++menusLoadRevision;
  const base="/api/v2/athletes/"+encodeURIComponent(athleteId);
  const stillCurrent=()=>menusLoadRevision===revision&&menusAthleteId===athleteId&&$("athlete").value===String(athleteId)&&model?.athlete?.id===athleteId&&isoDay(weekStart(menuWeek))===begin;
  closeMenuPicker();clearMenuSaved();menuEditor=null;
  $("menu-grid").replaceChildren();$("menu-weekly").replaceChildren();
  $("menu-actions").hidden=true;$("menu-save-feedback").textContent="A carregar semana…";
  $("menu-week").textContent=formatMenuWeek(start,finish);
  setMenuDisplayMode(menuDisplayMode);
  const data=await request(base+"/menus?start="+begin+"&end="+end);
  if(!stillCurrent())return;
  const dishes=await request("/api/v2/dishes");
  if(!stillCurrent())return;
  const calendarData=await request(base+"/calendar?start="+begin+"&end="+end);
  if(!stillCurrent())return;
  dishLibrary=dishes.dishes;
  renderDishEditor();refreshDishCategories();
  menuEditor={owner:athleteId,begin,end,start,base,calendarData,library:dishes.dishes,saved:new Map(data.menus.map(m=>[menuKey(m.menu_date,m.meal),m])),draft:new Map(),saving:false,error:""};
  $("menu-save-feedback").textContent="";
  renderMenuEditor();
}
function menuKey(date,meal){return date+"|"+meal;}
function menuSame(a,b){
 if(!a||!b)return !a&&!b;
 if(a.kind!==b.kind)return false;
 if(a.kind==="dish"&&(a.dish_id||b.dish_id))return !!a.dish_id&&a.dish_id===b.dish_id;
 return a.value===b.value;
}
function menuCurrent(editor=menuEditor){
 return !!editor&&editor===menuEditor&&editor.owner===model?.athlete?.id&&$("athlete").value===String(editor.owner)&&isoDay(weekStart(menuWeek))===editor.begin;
}
function menuEntry(editor,date,meal){
 const key=menuKey(date,meal);
 return editor.draft.has(key)?editor.draft.get(key):editor.saved.get(key)||null;
}
function menuEffective(editor){
 const merged=new Map(editor.saved);
 for(const [key,entry] of editor.draft)if(entry)merged.set(key,entry);else merged.delete(key);
 return [...merged.values()];
}
function menuStage(editor,date,meal,entry){
 if(!menuCurrent(editor)||editor.saving||date<editor.begin||date>editor.end||!["lunch","dinner"].includes(meal))return false;
 const key=menuKey(date,meal);
 const value=entry?{menu_date:date,meal,kind:entry.kind,value:entry.value,dish_id:entry.dish_id||null}:null;
 if(value&&(!value.value||!["category","dish","text"].includes(value.kind)||(value.kind==="dish"&&!value.dish_id)))return false;
 clearMenuSaved();editor.error="";
 if(menuSame(value,editor.saved.get(key)))editor.draft.delete(key);else editor.draft.set(key,value);
 renderMenuEditor();return true;
}
function menuPendingLabel(){
 const marker=document.createElement("span");marker.className="tm-menu-pending";
 const clock=document.createElement("span");clock.className="tm-menu-clock";clock.setAttribute("aria-hidden","true");
 marker.append(clock,document.createTextNode("Por guardar"));return marker;
}
function clearMenuSaved(){
 if(menuSavedTimer!==null){window.clearTimeout(menuSavedTimer);menuSavedTimer=null;}
 const saved=$("menu-saved"),toast=$("menu-toast");
 if(saved)saved.textContent="";if(toast)toast.textContent="";
}
function showMenuSaved(){
 clearMenuSaved();$("menu-saved").textContent="Alterações guardadas";$("menu-toast").textContent="Alterações guardadas";
 const toast=$("menu-toast");if(toast?.dataset)toast.dataset.source="saved";
 refreshMenuActions();menuSavedTimer=window.setTimeout(()=>{clearMenuSaved();refreshMenuActions();},3000);
}
function refreshMenuActions(){
 const editor=menuEditor,bar=$("menu-actions"),count=editor?.draft.size||0,saving=!!editor?.saving;
 // Tal como nas cores: o próprio cartão confirma «Alterações guardadas» (computador e telemóvel).
 const saved=!!$("menu-saved").textContent&&!count;
 bar.hidden=!count&&!saving&&!saved;
 bar.classList?.toggle("is-saved",saved&&!saving);
 $("menu-action-summary").textContent=saving?"A guardar alterações…":"Alterações por guardar";
 const days=new Set([...(editor?.draft.keys()||[])].map(key=>key.split("|")[0])).size;
 $("menu-action-count").textContent=count+" "+(count===1?"alteração":"alterações")+" · "+days+" "+(days===1?"dia":"dias");
 $("save-menu-week").disabled=saving||!count;$("undo-menu-week").disabled=saving||!count;
 $("menu-save-error").textContent=editor?.error||"";
 if(editor)$("menu-save-feedback").textContent="";
}
function renderMenuEditor(){
 const editor=menuEditor;if(!menuCurrent(editor))return;
 const root=$("menu-grid"),weekly=$("menu-weekly"),scroll=weekly.scrollLeft;
 root.replaceChildren();
 // Vista Dia: faixa segmentada com os 7 dias (pontinhos: almoço, jantar) e só o dia escolhido.
 const weekDates=[...Array(7)].map((_,i)=>{const d=new Date(editor.start);d.setDate(d.getDate()+i);return isoDay(d);});
 if(!weekDates.includes(menuSelectedDay))menuSelectedDay=weekDates.includes(isoDay(new Date()))?isoDay(new Date()):weekDates[0];
 const strip=document.createElement("div");strip.className="tm-menu-day-strip";strip.setAttribute("role","tablist");strip.setAttribute("aria-label","Dias da semana");
 for(const date of weekDates){
  const d=new Date(date+"T12:00:00"),calendarDay=editor.calendarData.days.find(x=>x.date===date);
  const classification=calendarDay?.classification||"Geral";
  const b=document.createElement("button");b.type="button";b.className="tm-menu-day-chip";b.setAttribute("role","tab");
  b.setAttribute("aria-selected",String(date===menuSelectedDay));if(date===isoDay(new Date()))b.classList.add("is-today");
  const wd=document.createElement("span");wd.className="tm-menu-day-chip-name";wd.textContent=["Dom","Seg","Ter","Qua","Qui","Sex","Sáb"][d.getDay()]+" "+d.getDate();
  const md=document.createElement("small");md.textContent=calendarDay?.needs_review?"Rever":calendarDay?.classification||"Por definir";
  if(!calendarDay?.classification&&!calendarDay?.needs_review)b.classList.add("is-undefined");
  // Cores do almoço e do jantar em pontinhos, como no calendário do Microciclo.
  const dots=document.createElement("span");dots.className="tm-menu-day-chip-dots";dots.setAttribute("aria-hidden","true");
  b.append(wd,md,dots);
  for(const meal of ["lunch","dinner"]){
   const bar=document.createElement("i");bar.className="tm-menu-day-chip-bar";
   const item=menuEntry(editor,date,meal),color=effectiveMenuMealColor(date,classification,meal,editor.calendarData);
   bar.dataset.color=item?(color||"none"):"empty";if(editor.draft.has(menuKey(date,meal)))bar.classList.add("is-pending");
   dots.append(bar);
  }
  b.setAttribute("aria-label",d.toLocaleDateString("pt-PT",{weekday:"long",day:"numeric",month:"long"})+" · "+md.textContent);
  b.addEventListener("click",()=>{menuSelectedDay=date;renderMenuEditor();});
  strip.append(b);
 }
 root.append(strip);
 for(let i=0;i<7;i++){
  const day=new Date(editor.start);day.setDate(day.getDate()+i);const date=isoDay(day);
  if(date!==menuSelectedDay)continue;
  const calendarDay=editor.calendarData.days.find(x=>x.date===date);
  const classification=calendarDay?.classification||"Geral";
  const section=document.createElement("section");section.className="menu-day-card";section.dataset.date=date;
  const title=document.createElement("h3");title.className="menu-day-heading";
  const dateLabel=document.createElement("span");dateLabel.textContent=day.toLocaleDateString("pt-PT",{weekday:"long",day:"numeric",month:"long",year:"numeric"});
  const mdLabel=document.createElement("span");mdLabel.className="menu-day-classification";mdLabel.textContent=calendarDay?.needs_review?"Rever":calendarDay?.classification||"Por definir";title.append(dateLabel,mdLabel);section.append(title);
  for(const meal of ["lunch","dinner"]){
   const item=menuEntry(editor,date,meal),line=document.createElement("div");line.className="menu-meal-card tm-menu-read-card";line.dataset.meal=meal;
   const assignedColor=effectiveMenuMealColor(date,classification,meal,editor.calendarData);line.dataset.color=assignedColor||"none";
   const heading=document.createElement("div");heading.className="menu-meal-heading";
   if(!calendarDay?.classification)line.classList.add("is-undefined");
   const label=document.createElement("strong");label.textContent=names[meal];label.title=colors[assignedColor]||"Sem cor";heading.append(label);line.append(heading);
   if(editor.draft.has(menuKey(date,meal)))line.append(menuPendingLabel());
   const body=document.createElement("div");body.className="tm-menu-read-content";
   if(item?.kind==="dish"&&item.dish_id){
    const photo=document.createElement("img");photo.alt="";photo.loading="lazy";photo.src="/api/v2/dishes/image/"+encodeURIComponent(item.dish_id)+"?thumb=1&menu=1";body.append(photo);
   }
   const copy=document.createElement("div"),name=document.createElement("strong"),kind=document.createElement("small");
   name.textContent=item?.value||"Por definir";kind.textContent=({category:"Categoria",dish:"Prato completo",text:"Texto livre"})[item?.kind]||"";copy.append(name,kind);body.append(copy);line.append(body);
   const edit=document.createElement("button");edit.type="button";edit.className="tm-menu-edit-action";edit.disabled=editor.saving;
   edit.textContent=item?"Alterar menu":"Selecionar menu";edit.setAttribute("aria-label",edit.textContent+" · "+names[meal]+" · "+date+" · "+(colors[assignedColor]||"Sem cor"));
   edit.insertAdjacentHTML("afterbegin",'<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m15 5 4 4M4 20l5-1 12-12-4-4L5 15z"/></svg>');
   edit.addEventListener("click",()=>openMenuPicker(date,meal));line.append(edit);section.append(line);
  }
  root.append(section);
 }
 renderMenuWeekGrid(menuEffective(editor),editor.calendarData,editor.start);weekly.scrollLeft=scroll;
 setMenuDisplayMode(menuDisplayMode);refreshMenuActions();
}
async function saveMenuDraft(){
 const editor=menuEditor;if(!menuCurrent(editor)||editor.saving||!editor.draft.size)return;
 const items=[...editor.draft].map(([key,value])=>{if(value)return value;const [menu_date,meal]=key.split("|");return {menu_date,meal,delete:true};});
 editor.saving=true;editor.error="";clearMenuSaved();closeMenuPicker();renderMenuEditor();
 try{
  await planningColorRefreshSession();
  if(!menuCurrent(editor))throw Error("O jogador ou a semana mudou.");
  const write=()=>request(editor.base+"/menus/batch",{method:"PUT",body:JSON.stringify({items})});
  let response;
  try{response=await write();}catch(error){
   if(error.message!=="csrf")throw error;
   await planningColorRefreshSession();if(!menuCurrent(editor))throw Error("O jogador ou a semana mudou.");
   response=await write();
  }
  if(response.saved!==items.length)throw Error("Resposta de gravação inesperada.");
  for(const [key,entry] of editor.draft){if(entry)editor.saved.set(key,entry);else editor.saved.delete(key);}
  editor.draft.clear();menuLastUseCache.clear();
  try{
   const data=await request(editor.base+"/menus?start="+editor.begin+"&end="+editor.end);
   if(menuCurrent(editor))editor.saved=new Map(data.menus.map(m=>[menuKey(m.menu_date,m.meal),m]));
  }catch(error){/* local committed snapshot stays visible until next refresh */}
  if(menuCurrent(editor)&&$("menu-history").open)loadMenuHistory(true);
 }catch(error){editor.error="Não foi possível guardar. As alterações continuam por guardar: "+error.message;}
 finally{
  editor.saving=false;
  if(menuCurrent(editor)){renderMenuEditor();if(!editor.error&&!editor.draft.size)showMenuSaved();}
 }
}
function undoMenuDraft(){
 const editor=menuEditor;if(!menuCurrent(editor)||editor.saving)return;
 editor.draft.clear();editor.error="";clearMenuSaved();closeMenuPicker();renderMenuEditor();
}
function menuCanLeave(){
 if(menuEditor?.saving){status("A guardar menus. Aguarda pela conclusão da gravação.","warn");return false;}
 if(menuEditor?.draft.size&&!window.confirm("Existem alterações de menus por guardar. Queres sair e descartar essas alterações?"))return false;
 closeMenuPicker();clearMenuSaved();menuEditor=null;++menusLoadRevision;
 if($("menu-actions"))$("menu-actions").hidden=true;
 return true;
}
async function navigateMenuWeek(delta,goToday=false){
 if(!menuCanLeave())return;
 menuWeek=goToday?new Date():weekStart(menuWeek);
 if(!goToday)menuWeek.setDate(menuWeek.getDate()+delta*7);
 loadMenus().catch(e=>status(e.message,"warn"));
}
$("save-menu-week").addEventListener("click",saveMenuDraft);
$("undo-menu-week").addEventListener("click",undoMenuDraft);
$("menu-prev").addEventListener("click",()=>navigateMenuWeek(-1));
$("menu-next").addEventListener("click",()=>navigateMenuWeek(1));
$("menu-go-today").addEventListener("click",()=>navigateMenuWeek(0,true));
window.matchMedia("(min-width:681px)").addEventListener("change",refreshMenuActions);
window.addEventListener("beforeunload",event=>{if(menuEditor?.draft.size||menuEditor?.saving){event.preventDefault();event.returnValue="";}});
document.addEventListener("click",event=>{
 const target=event.target.closest?.(".tm-admin-sidebar a,.tm-admin-sidebar button,#tm-admin-brand-home");
 if(!target||target.id==="tm-admin-nav-planning"||(!menuEditor?.draft.size&&!menuEditor?.saving))return;
 if(!menuCanLeave()){event.preventDefault();event.stopImmediatePropagation();}
},true);
function closeMenuPicker(){
 menuPicker=null;const dialog=$("menu-picker");if(dialog?.open)dialog.close();
}
function openMenuPicker(date,meal){
 const editor=menuEditor;if(!menuCurrent(editor)||editor.saving)return;
 const existing=menuEntry(editor,date,meal),selectedDish=resolveAdminMenuDish(existing,editor.library);
 menuPicker={editor,date,meal,kind:existing?.kind||"dish",dishId:selectedDish?.id||"",category:existing?.kind==="category"?existing.value:"",text:existing?.kind==="text"?existing.value:"",usage:null,limit:40};
 const day=editor.calendarData.days.find(d=>d.date===date);
 $("menu-picker-title").textContent=names[meal];
 $("menu-picker-context").textContent=new Date(date+"T12:00:00").toLocaleDateString("pt-PT",{weekday:"long",day:"numeric",month:"long"})+" · "+(day?.classification||"Por definir");
 const color=effectiveMenuMealColor(date,day?.classification||"Geral",meal,editor.calendarData);
 $("menu-picker-color").className="menu-color-label"+(color?" meal-"+color:"");
 $("menu-picker-color").setAttribute("aria-label",colors[color]||"Sem cor");
 $("menu-picker-query").value="";$("menu-picker-text").value=menuPicker.text;
 const filter=$("menu-picker-category");filter.replaceChildren(new Option("Todas as categorias",""));
 for(const name of [...new Set(editor.library.filter(x=>x.active).map(x=>x.category).filter(Boolean))].sort((a,b)=>a.localeCompare(b,"pt")))filter.append(new Option(name,name));
 $("menu-picker-remove").hidden=!existing;
 $("menu-picker-results").scrollTop=0;
 renderMenuPicker();
 if(!$("menu-picker").open)$("menu-picker").showModal();
 const picker=menuPicker,key=editor.owner+"|"+date;
 const cached=menuLastUseCache.get(key);
 if(cached){picker.usage=cached;renderMenuPickerResults();return;}
 request(editor.base+"/menus/dish-usage?before="+encodeURIComponent(date)).then(result=>{
  if(menuPicker!==picker||!menuCurrent(editor))return;
  picker.usage=result.last_used||{};menuLastUseCache.set(key,picker.usage);renderMenuPickerResults();
 }).catch(()=>{if(menuPicker===picker){picker.usage=false;renderMenuPickerResults();}});
}
function renderMenuPicker(){
 const picker=menuPicker;if(!picker)return;
 for(const button of $("menu-picker-types").querySelectorAll("[data-kind]"))button.setAttribute("aria-pressed",String(button.dataset.kind===picker.kind));
 $("menu-picker-filters").hidden=picker.kind!=="dish";
 $("menu-picker-results").hidden=picker.kind==="text";
 $("menu-picker-text").hidden=picker.kind!=="text";
 renderMenuPickerResults();refreshMenuPickerSelect();
}
function refreshMenuPickerSelect(){
 const p=menuPicker;if(!p)return;
 $("menu-picker-select").disabled=!(p.kind==="dish"?p.dishId:p.kind==="category"?p.category:p.text.trim());
}
function renderMenuPickerResults(){
 const p=menuPicker;if(!p||p.kind==="text")return;
 const root=$("menu-picker-results"),scroll=root.scrollTop;root.replaceChildren();
 const fold=x=>String(x||"").toLocaleLowerCase("pt-PT").normalize("NFD").replace(/[\u0300-\u036f]/g,"");
 const query=fold($("menu-picker-query").value.trim()),category=$("menu-picker-category").value;
 const all=p.kind==="category"?[...new Set([...(p.category?[p.category]:[]),...categoryNames])].map(name=>({id:name,name_pt:name})):p.editor.library.filter(d=>(d.active||d.id===p.dishId)&&(!category||d.category===category)&&fold(d.name_pt).includes(query));
 const selected=p.kind==="dish"?p.dishId:p.category;
 const items=p.kind==="dish"?all.slice(0,p.limit):all;
 root.dataset.kind=p.kind;
 for(const item of items){
  const button=document.createElement("button");button.type="button";button.className="tm-menu-picker-option";button.setAttribute("aria-pressed",String(selected===item.id));
  if(p.kind==="dish"){
   const image=document.createElement("img");image.alt="";image.loading="lazy";image.src="/api/v2/dishes/image/"+encodeURIComponent(item.id)+"?thumb=1&menu=1";button.append(image);
  }
  const copy=document.createElement("span"),name=document.createElement("strong");name.textContent=item.name_pt;copy.append(name);
  if(p.kind==="dish"){
   const last=document.createElement("small"),lastDate=p.usage&&p.usage[item.id];
   last.textContent=p.usage===null?"A carregar histórico…":p.usage===false?"Histórico indisponível":lastDate?"Última vez: "+lastDate.split("-").reverse().join("/"):"Sem utilização registada";copy.append(last);
   const repeated=menuEffective(p.editor).filter(m=>m.kind==="dish"&&m.dish_id===item.id&&menuKey(m.menu_date,m.meal)!==menuKey(p.date,p.meal));
   if(repeated.length){const note=document.createElement("small");note.className="tm-menu-repeat-note";note.textContent="Também selecionado · "+repeated.map(m=>new Date(m.menu_date+"T12:00:00").toLocaleDateString("pt-PT",{weekday:"short",day:"numeric"})+", "+names[m.meal].toLowerCase()).join(" · ");copy.append(note);}
  }
  button.append(copy);const radio=document.createElement("span");radio.className="tm-menu-picker-radio";radio.setAttribute("aria-hidden","true");button.append(radio);
  button.addEventListener("click",()=>{if(menuPicker!==p)return;if(p.kind==="dish")p.dishId=item.id;else p.category=item.id;
   for(const option of root.querySelectorAll(".tm-menu-picker-option"))option.setAttribute("aria-pressed",String(option===button));refreshMenuPickerSelect();});
  root.append(button);
 }
 if(!items.length){const empty=document.createElement("p");empty.textContent="Nenhum prato encontrado";root.append(empty);}
 if(all.length>items.length){const more=document.createElement("button");more.type="button";more.className="tm-menu-picker-more";more.textContent="Mostrar mais";more.addEventListener("click",()=>{p.limit+=40;renderMenuPickerResults();});root.append(more);}
 root.scrollTop=scroll;
}
$("menu-picker-close").addEventListener("click",closeMenuPicker);
$("menu-picker").addEventListener("close",()=>{if(!$("menu-picker").open)menuPicker=null;});
$("menu-picker-types").addEventListener("click",event=>{
 const button=event.target.closest("button[data-kind]");if(!button||!menuPicker)return;
 menuPicker.kind=button.dataset.kind;renderMenuPicker();
});
$("menu-picker-query").addEventListener("input",()=>{if(menuPicker){menuPicker.limit=40;renderMenuPickerResults();}});
$("menu-picker-category").addEventListener("change",()=>{if(menuPicker){menuPicker.limit=40;renderMenuPickerResults();}});
$("menu-picker-text").addEventListener("input",()=>{if(menuPicker){menuPicker.text=$("menu-picker-text").value;refreshMenuPickerSelect();}});
$("menu-picker-select").addEventListener("click",()=>{
 const p=menuPicker;if(!p||!menuCurrent(p.editor))return;
 const selectedDish=p.editor.library.find(x=>x.id===p.dishId);
 const selected=p.kind==="dish"?selectedDish?.name_pt:p.kind==="category"?p.category:p.text.trim();
 if(!selected)return;
 const entry={kind:p.kind,value:selected,...(p.kind==="dish"?{dish_id:selectedDish.id}:{})};
 closeMenuPicker();menuStage(p.editor,p.date,p.meal,entry);
});
$("menu-picker-remove").addEventListener("click",()=>{const p=menuPicker;if(!p)return;closeMenuPicker();menuStage(p.editor,p.date,p.meal,null);});

let simulationDay=new Date(),publishedSimulation={};
let playerView="overview",playerSelectedPlan=null,playerMenuWeek=new Date();
let previewAthleteId=null,playerPreviewRevision=0;
function resetPlayerPreviewForAthlete(athleteId){
 if(previewAthleteId===athleteId)return;
 previewAthleteId=athleteId;
 ++playerPreviewRevision;
 playerSelectedPlan=null;publishedSimulation={};
 for(const id of ["player-week-strip","player-day-summary","player-preview-meals","player-plan-list","player-plan-detail","player-menu-days"]){
  $(id).replaceChildren();
 }
 $("player-menu-week").textContent="";
 $("player-preview-date").textContent="";
}
function playerFormattedNutrition(values){
 const root=document.createElement("span");root.className="nutrient-colors player-formatted-nutrition";
 for(const [key,prefix,cls,digits] of [["kcal","","nutrient-kcal",0],["protein_g","P ","nutrient-protein",1],["carbs_g","HC ","nutrient-carbs",1],["fat_g","G ","nutrient-fat",1]]){
  const item=document.createElement("span");item.className=cls;const raw=values?.[key];const n=typeof raw==="number"?raw:Number(String(raw??"").trim().replace(",","."));item.textContent=prefix+(raw===null||raw===undefined||String(raw).trim()===""||!Number.isFinite(n)?"—":formatNutrition(n,digits))+(key==="kcal"?" kcal":" g");root.appendChild(item);
 }
 return root;
}
function playerOption(option,index){
 const details=document.createElement("details");details.className="import-option";
 const summary=document.createElement("summary");summary.className="plan-option-summary";
 const label=document.createElement("span");label.textContent="Opção "+(option.number||index+1)+(option.title?" · "+option.title:"");summary.appendChild(label);
 if(option.totals){const values=playerFormattedNutrition(option.totals);values.classList.add("player-option-expanded-values");summary.appendChild(values);}
 details.appendChild(summary);
 for(const item of option.items||[]){const line=document.createElement("p");line.className="player-plan-food";line.textContent=item.kind==="food"?((item.quantity||"")+" · "+(item.name||"")):(item.text||"");details.appendChild(line);}
 return details;
}
async function playerShowPlans(){
 if(!model||$("athlete").value!==model.athlete.id)return;
 const athleteId=model.athlete.id,revision=++playerPreviewRevision;
 const current=()=>revision===playerPreviewRevision&&previewAthleteId===athleteId&&$("athlete").value===athleteId&&model?.athlete?.id===athleteId&&playerView==="plans";
 const root=$("player-plan-list"),detail=$("player-plan-detail");
 root.replaceChildren();detail.replaceChildren();
 const base="/api/v2/athletes/"+encodeURIComponent(athleteId);
 const [data,periData]=await Promise.all([request(base+"/plan-imports/published-preview"),request(base+"/peri-imports")]);
 if(!current())return;
 const available=Object.entries(data.options_by_color).filter(([,meals])=>Object.values(meals).some(options=>options.length));
 for(const [color] of available){
  const button=document.createElement("button");button.className="player-plan-button"+(playerSelectedPlan===color?" active":"");
  const dot=document.createElement("span");dot.className="plan-simple-dot meal-"+color;button.append(dot,document.createTextNode(colors[color]||color));root.appendChild(button);
  button.onclick=()=>{playerSelectedPlan=playerSelectedPlan===color?null:color;playerShowPlans().catch(e=>status(e.message,"warn"));};
 }
 for(const [kind,label] of [["training","Peri-treino"],["match","Peri-jogo"]]){
  const opts=periData.active?.[kind]?.options;if(!opts||!Object.values(opts).some(arr=>arr.length))continue;
  const button=document.createElement("button"),key="peri-"+kind;
  button.className="player-plan-button"+(playerSelectedPlan===key?" active":"");button.textContent=label;
  button.onclick=()=>{playerSelectedPlan=playerSelectedPlan===key?null:key;playerShowPlans().catch(e=>status(e.message,"warn"));};
  root.append(button);
 }
 if(!root.children.length){root.textContent="Ainda não há planos publicados.";return;}
 if(playerSelectedPlan?.startsWith("peri-")){
  const kind=playerSelectedPlan.slice(5),phases=periData.active?.[kind]?.options||{};
  for(const [phase,label] of [["pre",kind==="match"?"Intra-jogo":"Pré-treino"],["post",kind==="match"?"Pós-jogo":"Pós-treino"]]){
   const opts=phases[phase]||[];if(!opts.length)continue;
   const section=document.createElement("section");section.className="player-sim-meal";
   const header=document.createElement("div");header.className="player-meal-header";const title=document.createElement("h3");title.textContent=label;header.append(title);
   const avg=averageMealNutrition(opts);if(avg)header.append(playerFormattedNutrition(avg));section.append(header);
   opts.forEach((option,i)=>section.append(playerOption(option,i)));detail.append(section);
  }
  return;
 }
 if(!playerSelectedPlan||!data.options_by_color[playerSelectedPlan])return;
 const meals=data.options_by_color[playerSelectedPlan];
 for(const meal of model.meals){if(!meals[meal]?.length)continue;const section=document.createElement("section");section.className="player-sim-meal";const header=document.createElement("div");header.className="player-meal-header";const title=document.createElement("h3");title.textContent=names[meal];header.appendChild(title);const average=averageMealNutrition(meals[meal]);if(average)header.appendChild(playerFormattedNutrition(average));section.appendChild(header);meals[meal].forEach((option,i)=>section.appendChild(playerOption(option,i)));detail.appendChild(section);}
}
async function playerShowMenus(){
 if(!model||$("athlete").value!==model.athlete.id)return;
 const athleteId=model.athlete.id,revision=++playerPreviewRevision;
 const monday=weekStart(playerMenuWeek),last=new Date(monday);last.setDate(monday.getDate()+6);
 const begin=isoDay(monday),end=isoDay(last);
 const current=()=>revision===playerPreviewRevision&&previewAthleteId===athleteId&&$("athlete").value===athleteId&&model?.athlete?.id===athleteId&&playerView==="menus"&&isoDay(weekStart(playerMenuWeek))===begin;
 const root=$("player-menu-days");root.replaceChildren();
 $("player-menu-week").textContent=begin+" — "+end;
 const base="/api/v2/athletes/"+encodeURIComponent(athleteId);
 const [menus,calendar,dishes]=await Promise.all([request(base+"/menus?start="+begin+"&end="+end),request(base+"/calendar?start="+begin+"&end="+end),request("/api/v2/dishes")]);
 if(!current())return;
 for(let i=0;i<7;i++){
  const date=new Date(monday);date.setDate(monday.getDate()+i);const key=isoDay(date),day=calendar.days.find(item=>item.date===key);
  const section=document.createElement("section");section.className="player-menu-day";
  const title=document.createElement("h3");title.textContent=date.toLocaleDateString("pt-PT",{weekday:"long",day:"numeric",month:"short"})+" · "+(day?.classification||"Geral");section.appendChild(title);
  for(const meal of ["lunch","dinner"]){
   const menu=menus.menus.find(item=>item.menu_date===key&&item.meal===meal);if(!menu)continue;
   const line=document.createElement("div");line.className="player-menu-entry";
   const name=document.createElement("strong");name.textContent=names[meal];line.appendChild(name);
   const color=effectiveMenuMealColor(key,day?.classification,meal,calendar);
   if(color){const dot=document.createElement("span");dot.className="plan-simple-dot meal-"+color;line.appendChild(dot);}
   const value=document.createElement("span");value.textContent=menu.value;if(menu.kind==="text")value.classList.add("menu-free-text-display");line.appendChild(value);
   if(menu.kind==="dish"){const dish=resolveAdminMenuDish(menu,dishes.dishes);if(dish){const img=document.createElement("img");img.className="player-menu-photo";img.src="/api/v2/dishes/image/"+encodeURIComponent(dish.id);img.alt=menu.value;line.appendChild(img);}}
   section.appendChild(line);
  }
  root.appendChild(section);
 }
}
async function showPlayerView(view){
 playerView=view;++playerPreviewRevision;
 for(const [key,id] of [["overview","player-overview"],["plans","player-full-plans"],["menus","player-full-menus"]])$(id).hidden=key!==view;
 for(const button of document.querySelectorAll("[data-player-view]"))button.setAttribute("aria-pressed",button.dataset.playerView===view?"true":"false");
 if(view==="overview")await loadPlayerSimulation();if(view==="plans")await playerShowPlans();if(view==="menus")await playerShowMenus();
}
for(const button of document.querySelectorAll("[data-player-view]"))button.addEventListener("click",()=>showPlayerView(button.dataset.playerView).catch(e=>status(e.message,"warn")));
for(const [id,delta] of [["player-menu-prev",-7],["player-menu-next",7]])$(id).addEventListener("click",()=>{playerMenuWeek.setDate(playerMenuWeek.getDate()+delta);playerShowMenus().catch(e=>status(e.message,"warn"));});
async function loadPlayerSimulation(){
  if(!model||$("athlete").value!==model.athlete.id)return;
  const athleteId=model.athlete.id,revision=++playerPreviewRevision,d=isoDay(simulationDay);
  const current=()=>revision===playerPreviewRevision&&previewAthleteId===athleteId&&$("athlete").value===athleteId&&model?.athlete?.id===athleteId&&playerView==="overview"&&isoDay(simulationDay)===d;
  $("player-week-strip").replaceChildren();
  $("player-day-summary").replaceChildren();
  $("player-preview-meals").replaceChildren();
  $("player-preview-date").textContent=simulationDay.toLocaleDateString("pt-PT",{weekday:"long",day:"numeric",month:"long",year:"numeric"});
  const base="/api/v2/athletes/"+encodeURIComponent(athleteId);
  const [plans,calendar,menus,refs]=await Promise.all([
    request(base+"/plan-imports/published-preview"),
    request(base+"/calendar?start="+d+"&end="+d),
    request(base+"/menus?start="+d+"&end="+d),
    request(base+"/reference-weights?start="+d+"&end="+d)
  ]);
  if(!current())return;
  publishedSimulation=plans.options_by_color;
  dayColorOverrides=colorOverrideLookup(calendar.meal_color_overrides);
  effectiveAdminColorsByDay=calendar.effective_colors||{};
  const strip=$("player-week-strip");strip.replaceChildren();
  const monday=weekStart(simulationDay);
  for(let i=0;i<7;i++){
    const date=new Date(monday);date.setDate(monday.getDate()+i);
    const btn=document.createElement("button");btn.type="button";btn.className="player-day-pill"+(isoDay(date)===d?" active":"");
    const short=date.toLocaleDateString("pt-PT",{weekday:"short"});
    btn.textContent=short+" "+date.getDate();
    btn.onclick=()=>{simulationDay=date;loadPlayerSimulation().catch(e=>status(e.message,"warn"));};
    strip.appendChild(btn);
  }
  const summary=$("player-day-summary");summary.replaceChildren();
  const host=$("player-preview-meals");host.replaceChildren();
  const day=calendar.days[0];
  if(!day||(!day.classification&&!model.meals.some(meal=>colorForDay(day,meal)))){host.textContent="Sem prescrição para este dia.";return;}
  const heading=document.createElement("h3");heading.textContent=day.classification;host.appendChild(heading);
  const publishedTotals={kcal:0,protein_g:0,carbs_g:0,fat_g:0};
  let hasValues=false,complete=true;
  for(const entry of mealColorsForDay(day)){
    if(!entry.color)continue;
    const options=publishedSimulation[entry.color]?.[entry.meal]||[];
    const average=averageMealNutrition(options);
    if(!average){complete=false;continue;}
    hasValues=true;for(const key of Object.keys(publishedTotals))publishedTotals[key]+=average[key];
  }
  for(const peri of calendar.peri_meals||[]){
    if(peri.event_date!==d)continue;
    const avg=averageMealNutrition(peri.options||[]);
    if(!avg){complete=false;continue;}
    hasValues=true;
    for(const key of Object.keys(publishedTotals))publishedTotals[key]+=avg[key];
  }
  if(hasValues){
    const caption=document.createElement("small");caption.textContent=complete?"Resumo nutricional do dia":"Resumo parcial · faltam planos publicados";summary.appendChild(caption);
    nutritionCards(summary,publishedTotals,refs.weights_by_date?.[d]?.weight_kg);
  }

  for(const entry of mealColorsForDay(day)){
    const menu=(entry.meal==="lunch"||entry.meal==="dinner")?menus.menus.find(item=>item.menu_date===d&&item.meal===entry.meal):null;
    if(!entry.color&&!menu)continue;
    const section=document.createElement("section");section.className="player-sim-meal";
    const title=document.createElement("h3");title.textContent=names[entry.meal];section.appendChild(title);
    if(entry.color){const bar=document.createElement("div");bar.className="meal-"+entry.color;bar.style.cssText="height:9px;border-radius:8px;margin:8px 0 15px";section.appendChild(bar);}
    if(menu){const menuLine=document.createElement("div");menuLine.className="player-sim-menu";const label=document.createElement("small");label.textContent=menu.kind==="dish"?"Prato do dia":menu.kind==="text"?"Ementa":"Categoria do menu";const value=document.createElement("strong");value.textContent=menu.value;if(menu.kind==="text")value.classList.add("menu-free-text-display");menuLine.append(label,value);section.appendChild(menuLine);}
    const options=entry.color?(publishedSimulation[entry.color]?.[entry.meal]||[]):[];
    if(entry.color&&!options.length){const missing=document.createElement("p");missing.className="hint";missing.textContent="Plano ainda não publicado para esta refeição.";section.appendChild(missing);}
    for(const [index,option] of options.entries()){
      const details=document.createElement("details");details.className="import-option";
      const summary=document.createElement("summary");summary.textContent="Opção "+(option.number||index+1)+(option.title?" · "+option.title:"");details.appendChild(summary);
      if(option.totals){const p=document.createElement("p");p.appendChild(coloredNutrition(option.totals));details.appendChild(p);}
      for(const item of option.items||[]){const line=document.createElement("p");line.className="player-plan-food";line.textContent=item.kind==="food"?((item.quantity||"")+" · "+(item.name||"")):(item.text||"");details.appendChild(line);}
      section.appendChild(details);
    }
    host.appendChild(section);
  }
}
for(const [id,delta] of [["player-preview-prev",-1],["player-preview-next",1]]){
  $(id).addEventListener("click",()=>{simulationDay.setDate(simulationDay.getDate()+delta);loadPlayerSimulation().catch(e=>status(e.message,"warn"));});
}
let v2Access=null;
async function loadV2Access(){
 if(!model)return;
 const data=await request(matchBase()+"/access");v2Access=data.access;
 $("v2-access-create").hidden=!!v2Access;$("v2-access-manage").hidden=!v2Access;
 $("v2-access-state").textContent=v2Access?"Username: "+v2Access.username+" · "+(v2Access.active?"Acesso ativo":"Acesso bloqueado"):"Ainda não existe uma conta associada.";
 if(v2Access)$("v2-access-toggle").textContent=v2Access.active?"Bloquear acesso":"Reativar acesso";
}
$("v2-access-create-btn").onclick=async()=>{
 const username=$("v2-access-username").value.trim().toLowerCase(),password=$("v2-access-password").value;
 if(!confirm("Criar conta de testes para "+model.athlete.name+" com username "+username+"?"))return;
 try{await request(matchBase()+"/access",{method:"POST",body:JSON.stringify({username,password})});$("v2-access-password").value="";$("v2-access-feedback").textContent="Acesso criado. Guarda a palavra-passe num local seguro.";await loadV2Access();}
 catch(e){$("v2-access-feedback").textContent="Erro: "+e.message;}
};
$("v2-access-toggle").onclick=async()=>{
 const active=!v2Access.active;
 if(!confirm((active?"Reativar":"Bloquear")+" o acesso de "+model.athlete.name+"?"))return;
 try{await request(matchBase()+"/access",{method:"PUT",body:JSON.stringify({active})});$("v2-access-feedback").textContent=active?"Acesso reativado.":"Acesso bloqueado; sessões terminadas.";await loadV2Access();}
 catch(e){$("v2-access-feedback").textContent="Erro: "+e.message;}
};
function showBackofficeView(view){
  if(view!=="calendar"&&backofficeView==="calendar"&&!planningColorCanLeave())return;
  if(view!=="menus"&&backofficeView==="menus"&&!menuCanLeave())return;
  backofficeView=view;
  const sections={profile:["athlete-weight-panel"],calendar:["calendar-section"],consumption:["consumption-panel"],plans:["plan-import-panel","peri-panel"],supplements:["supplements-panel"],matrix:["matrix","scenario-editor"],menus:["menus-panel"],"player-preview":["player-preview-panel"],forms:["planning-forms-panel"]};
  for(const [key,ids] of Object.entries(sections))for(const id of ids){
    const el=$(id);if(el)el.hidden=key!==view||!model||!$("athlete").value;
  }
  for(const button of document.querySelectorAll("#backoffice-nav [data-view]")){
    button.setAttribute("aria-pressed",button.dataset.view===view?"true":"false");
  }
  // Administrator activation stays in Definições and must not be hidden by Planning.
  if(view==="profile"&&model)loadV2Access().catch(e=>status(e.message,"warn"));
  const calendarReady=view==="calendar"?loadCalendar().catch(e=>{status(e.message,"warn");}):null;
  if(view==="consumption"&&typeof window.tmLoadConsumption==="function")window.tmLoadConsumption();
  if(view==="supplements"&&model)loadSupplementEditor().catch(e=>status(e.message,"warn"));
  if(view==="plans"&&model)loadPeriImports().catch(e=>status(e.message,"warn"));
  // Avaliações is loaded by its dedicated navigation controller.
  if(view==="player-preview"){showPlayerView(playerView).catch(e=>status(e.message,"warn"));}
  if(view==="menus"&&model)loadMenus().catch(e=>status(e.message,"warn"));
  if(view==="matrix"&&model)loadScenarioEditor();
  // Formulários (09/12/2026): os registos de peso e pós-jogo do jogador escolhido.
  if(view==="forms"&&model){const panel=$("profile-monitoring"),host=$("planning-forms-panel");if(panel&&host){if(panel.parentElement!==host)host.append(panel);panel.hidden=false;const kind=$("monitoring-game-button")?.getAttribute("aria-pressed")==="true"?"game":"weight";openMonitoring(kind).catch(e=>status(e.message,"warn"));}}
  return calendarReady;
}
for(const button of document.querySelectorAll("#backoffice-nav [data-view]")){
  button.addEventListener("click",()=>showBackofficeView(button.dataset.view));
}
$("athlete").addEventListener("change",()=>loadModel().catch(e=>status(e.message,"warn")));
playerCreateForm.addEventListener("submit",async event=>{
 event.preventDefault();
 if(playerCreateSubmitting)return;
 const name=$("new-name").value.trim(),sex=$("new-sex").value,weightRaw=$("new-weight").value.trim(),weight=Number(weightRaw.replace(",",".")),username=$("new-username").value.trim().toLowerCase(),password=$("new-password").value;
 const invalid=validatePlayerCreate({name,sex,weightRaw,weight,username,password});
 if(invalid){
  playerCreateFeedback.textContent="";
  $(invalid).focus();return;
 }
 playerCreateSubmitting=true;$("create").disabled=true;$("tm-planning-cancel-create").disabled=true;
 playerCreateFeedback.textContent="A criar jogador…";
 try{
  const r=await request("/api/v2/athletes",{method:"POST",body:JSON.stringify({name,sex,weight_kg:weight,username,password})});
  playerCreateDialog.close();playerCreateForm.reset();playerCreateFeedback.textContent="";clearPlayerCreateErrors();
  await loadAthletes(r.athlete.id);
  if(typeof window.tmRefreshPlayersList==="function")await window.tmRefreshPlayersList();
  status("Jogador e acesso criados.","success");
 }catch(e){
  if(playerCreateDialog.open){playerCreateFeedback.textContent="Não foi possível criar o jogador: "+e.message;}
  else{status("Jogador criado. Não foi possível atualizar a lista: "+e.message,"warn");}
 }finally{
  playerCreateSubmitting=false;$("create").disabled=false;$("tm-planning-cancel-create").disabled=false;
 }
});
start();

function isoDay(d){return [d.getFullYear(),String(d.getMonth()+1).padStart(2,"0"),String(d.getDate()).padStart(2,"0")].join("-");}
function matchBase(){return "/api/v2/athletes/"+encodeURIComponent(model.athlete.id);}

// An explicit per-day exception takes precedence over the microcycle model.
function colorForDay(day,meal,overrides=dayColorOverrides){
  const row=model&&model.classifications.find(r=>r.name===(day.classification||"Geral"));
  const automatic=model?.colors?.includes("general")?effectiveAdminColorsByDay[day.date]?.[meal]:null;
  const fallback=automatic&&Object.hasOwn(automatic,"automatic_color")?automatic.automatic_color:row?.meals?.[meal]||null;
  const selected=overrides[day.date+"|"+meal];
  if(Object.hasOwn(overrides,day.date+"|"+meal))return selected==="none"?null:selected;
  if(overrides===dayColorOverrides){const resolved=effectiveAdminColorsByDay[day.date]?.[meal];if(resolved)return resolved.color;}
  return fallback;
}
function mealColorsForDay(day,overrides=dayColorOverrides){
  return model.meals.map(meal=>({meal,color:colorForDay(day,meal,overrides)}));
}
function colorOverrideLookup(rows){
 return Object.fromEntries((rows||[]).map(r=>[r.meal_date+"|"+r.meal,r.color]));
}
function averageMealNutrition(options){
  const keys=["kcal","protein_g","carbs_g","fat_g"];
  if(!options.length)return null;
  const sums=Object.fromEntries(keys.map(key=>[key,0]));
  for(const option of options){
    if(!option.totals)return null;
    for(const key of keys){
      const raw=option.totals[key];
      if(raw===undefined||raw===null||String(raw).trim()==="")return null;
      const value=Number(String(raw).replace(",","."));
      if(!Number.isFinite(value)||value<0)return null;
      sums[key]+=value;
    }
  }
  return Object.fromEntries(keys.map(key=>[key,sums[key]/options.length]));
}
function formatNutrition(value,digits=1){if(value===null||Number.isNaN(value))return "—";return value.toLocaleString("pt-PT",{maximumFractionDigits:digits,minimumFractionDigits:digits});}
function nutritionSummary(average){
  return formatNutrition(average.kcal,0)+" kcal · P "+formatNutrition(average.protein_g)+" g · HC "+formatNutrition(average.carbs_g)+" g · G "+formatNutrition(average.fat_g)+" g";
}
function plannedDayTotals(day,periLookup=periByDay,colorLookup=dayColorOverrides){
  // Days without a specific classification inherit the configured Geral meal colors.
  const totals={kcal:0,protein_g:0,carbs_g:0,fat_g:0};
  const missing=[];let count=0;
  for(const entry of mealColorsForDay(day,colorLookup)){
    if(!entry.color)continue;
    const average=averageMealNutrition(mealOptionsByColor[entry.color]?.[entry.meal]||[]);
    if(!average){missing.push(names[entry.meal]+" ("+(colors[entry.color]||entry.color)+")");continue;}
    for(const key of Object.keys(totals))totals[key]+=average[key];
    count++;
  }
  for(const peri of periLookup[day.date]||[]){
    const average=averageMealNutrition(peri.options||[]);
    if(!average){missing.push(peri.title);continue;}
    for(const key of Object.keys(totals))totals[key]+=average[key];
    count++;
  }
  return {state:missing.length?"partial":"complete",count,missing,total:count?totals:null};
}
function nutritionCards(host,totals,referenceWeight=null,relativeMeans=null){
  const grid=document.createElement("div");grid.className="nutrition-metric-grid";grid.style.cssText="display:grid;grid-template-columns:repeat(auto-fit,minmax(135px,1fr));gap:12px;margin:12px 0";
  for(const [key,label,unit,digits] of [["kcal","Energia","kcal",0],["protein_g","Proteína","g",1],["carbs_g","Hidratos","g",1],["fat_g","Gordura","g",1]]){
    const card=document.createElement("div");card.className="nutrition-metric-card";card.style.cssText="border:1px solid #414148;border-radius:12px;padding:14px";
    const caption=document.createElement("small");caption.textContent=label;card.appendChild(caption);
    const value=document.createElement("strong");value.className="nutrition-metric-value "+({kcal:"nutrient-kcal",protein_g:"nutrient-protein",carbs_g:"nutrient-carbs",fat_g:"nutrient-fat"}[key]);value.style.cssText="display:block;font-size:1.35em;margin-top:6px";
    value.textContent=formatNutrition(totals[key],digits)+" "+unit;card.appendChild(value);
    const weight=referenceWeight==null?NaN:Number(referenceWeight);
    const rel=relativeMeans?relativeMeans[key]:(Number.isFinite(weight)&&weight>0&&totals[key]!=null?totals[key]/weight:null);
    if(rel!==null&&Number.isFinite(rel)){const relative=document.createElement("small");relative.style.cssText="display:block;margin-top:6px";relative.textContent=formatNutrition(rel,key==="kcal"?1:2)+(key==="kcal"?" kcal/kg":" g/kg");card.appendChild(relative);}
    grid.appendChild(card);
  }
  host.appendChild(grid);
}
function renderNutritionTotals(host,label,result,referenceWeight=null){
  const block=document.createElement("section");block.className="calendar-day-totals";
  const heading=document.createElement("h3");heading.textContent=label;block.appendChild(heading);
  if(result.total)nutritionCards(block,result.total,referenceWeight);
  else {const note=document.createElement("p");note.className="hint";note.textContent="Valores nutricionais indisponíveis.";block.appendChild(note);}
  if(result.missing.length){const note=document.createElement("p");note.textContent="Em falta: "+result.missing.join("; ");block.appendChild(note);}
  host.appendChild(block);
}

let liveDatedColorPreviews=null;
function calendarColorPreview(date,color,meal){
 if(color==="none"||!color)return null;
 if(liveDatedColorPreviews!==null&&(color==="general"||color==="free"))
  return liveDatedColorPreviews[date]?.[color]?.[meal]||null;
 return liveColorPreviews[color]?.[meal]||null;
}
let liveCalendarPlans={},liveColorPreviews={},mealChoiceAssignments={enabled:false,drafts:[],published:[]};
let expandedCalendarMealDate=null,expandedCalendarMealKey=null;
let editorFoodLibrary=null,editorFoodLibraryPromise=null;
function loadEditorFoodLibrary(){
 if(editorFoodLibrary)return Promise.resolve(editorFoodLibrary);
 if(!editorFoodLibraryPromise)editorFoodLibraryPromise=request("/api/v2/food-library").then(data=>{
  editorFoodLibrary=new Map((data.foods||[]).map(f=>[f.id,f]));return editorFoodLibrary;
 }).catch(e=>{editorFoodLibraryPromise=null;throw e;});
 return editorFoodLibraryPromise;
}
function checkEditorNutrition(option){
 if(!editorFoodLibrary)return "not_checked";
 const fields=["kcal","protein_g","carbs_g","fat_g"],foods=option.foods||[];
 const totals=Object.fromEntries(fields.map(k=>[k,0]));
 let missing=false;
 foods.forEach((parent,index)=>{
  if(parent.alternative_to!=null)return;
  const group=[parent,...foods.filter(f=>f.alternative_to===index)];
  const complete=group.filter(f=>f.grams!=null),chosen=complete.length?complete:[parent];
  const values=chosen.map(food=>{
   if(food.kind==="supplement"||food.grams==null)return Object.fromEntries(fields.map(k=>[k,0]));
   const ref=editorFoodLibrary.get(food.id);
   if(!ref){missing=true;return Object.fromEntries(fields.map(k=>[k,0]));}
   const fraction=ref.variant==="gross"?Number(ref.edible_fraction):1;
   return Object.fromEntries(fields.map(k=>[k,Number(ref[k]||0)*Number(food.grams)*fraction/100]));
  });
  fields.forEach(k=>{totals[k]+=values.reduce((v,item)=>v+item[k],0)/values.length;});
 });
 if(missing)return "missing_reference";
 return fields.every(k=>Math.abs(totals[k]-Number(option.nutrition?.[k]))<=0.02)?"match":"mismatch";
}
function checkMealNutrition(record){
 if(!record||!["ok","provisional"].includes(record.status))return "not_checked";
 const statuses=(record.options||[]).map(checkEditorNutrition);
 if(statuses.includes("mismatch"))return "mismatch";
 if(statuses.includes("missing_reference"))return "missing_reference";
 if(statuses.includes("not_checked"))return "not_checked";
 const fields=["kcal","protein_g","carbs_g","fat_g"],opts=record.options||[];
 if(!opts.length)return "mismatch";
 return fields.every(k=>Math.abs(opts.reduce((v,o)=>v+Number(o.nutrition?.[k]||0),0)/opts.length-Number(record.nutrition?.[k]))<=0.02)?"match":"mismatch";
}
// Published choices change the effective nutritional totals only for the
// opted-in athlete. Draft changes never affect these totals or the player app.
function publishedNutritionOption(date,meal,record,eventId="",assignments=mealChoiceAssignments){
 if(!assignments.enabled||!record||record.status!=="ok")return null;
 const selection=(assignments.published||[]).find(row=>
  row.meal_date===date&&row.meal_key===meal&&(row.event_id||"")===eventId);
 if(!selection||selection.source_draft_id!==record.draft_id||
    (selection.source_color||null)!==(record.color||null))return null;
 const option=record.options?.[selection.option_index-1];
 return option?.option_ref===selection.option_ref?option:null;
}
// Immediate backoffice preview. A pending change updates displayed nutrition
// now, but never changes the published choice consumed by the player app.
function previewNutritionOption(date,meal,record,eventId="",assignments=mealChoiceAssignments){
 if(!assignments.enabled||!record||record.status!=="ok")return null;
 const draft=(assignments.drafts||[]).find(row=>
  row.meal_date===date&&row.meal_key===meal&&(row.event_id||"")===eventId);
 if(draft?.action==="clear")return null;
 if(draft?.action==="select"){
  const candidate=record.options?.[draft.option_index-1];
  if(candidate&&draft.source_draft_id===record.draft_id&&
     (draft.source_color||null)===(record.color||null)&&
     draft.option_ref===candidate.option_ref)return candidate;
 }
 return publishedNutritionOption(date,meal,record,eventId,assignments);
}
function effectiveLiveDayNutrition(date,record,assignments=mealChoiceAssignments){
 if(!record?.nutrition||!assignments.enabled)return record?.nutrition;
 const effective={...record.nutrition};
 const substitute=(meal,source,eventId="")=>{
  const selected=previewNutritionOption(date,meal,source,eventId,assignments);
  if(!selected?.nutrition||!source.nutrition)return;
  for(const key of ["kcal","protein_g","carbs_g","fat_g"])
   if(effective[key]!=null)effective[key]+=selected.nutrition[key]-source.nutrition[key];
 };
 for(const [meal,source] of Object.entries(record.meals||{}))substitute(meal,source);
 for(const source of record.peri_events||[])substitute(source.phase,source,source.event_id);
 return effective;
}
/* Presentation-only: omit zero-decimal food quantities but preserve genuine
   fractions, exact source values and nutrient precision. */
function calendarFoodQuantity(food){
 if(food.display_quantity)return String(food.display_quantity)
  .replace(/(\d+)[,.]0+(?=\s*(?:mg|kg|g|ml|cl|l|un)\b)/gi,"$1");
 if(food.grams==null)return "Quantidade por definir";
 return Number(food.grams).toLocaleString("pt-PT",{maximumFractionDigits:3})+" g";
}
function calendarCompactNutrition(n){
 return [formatNutrition(n.kcal,0)+" kcal",formatNutrition(n.protein_g)+" g",
  formatNutrition(n.carbs_g)+" g",formatNutrition(n.fat_g)+" g"].join(" · ");
}

function appendCalendarRecipeLinks(section,option,{grouped=false,en=false}={}){
 for(const link of option.recipe_links||[]){
  const details=document.createElement("details");details.className="calendar-linked-recipe";
  const title=document.createElement("summary");
  title.textContent=(en?"Recipe":"Receita")+(grouped?"":" · "+link.name);
  title.setAttribute("aria-label",(en?"View recipe":"Ver receita")+" · "+link.name);
  const arrow=document.createElement("span");arrow.className="admin-plan-recipe-arrow";arrow.textContent="›";arrow.setAttribute("aria-hidden","true");title.append(arrow);
  const body=document.createElement("div");body.className="calendar-linked-recipe-body";
  details.append(title,body);section.append(details);
  let loading=false,loaded=false;
  const add=(tag,text,host=body)=>{const n=document.createElement(tag);n.textContent=text;host.append(n);return n};
  details.addEventListener("toggle",async()=>{
   if(!details.open||loading||loaded)return;
   loading=true;body.replaceChildren();add("small","A carregar receita…");
   try{
    const response=await request("/api/v2/recipes/"+encodeURIComponent(link.recipe_id));
    const recipe=response.recipe;
    if(!recipe||recipe.status!=="published"||recipe.recipe_type!==link.recipe_type)throw Error("Receita indisponível");
    body.replaceChildren();
    if(!grouped)add("strong","Ingredientes");
    if(link.recipe_type==="adaptable"){
     const base=new Set(link.food_indices);
     if(!grouped)for(const [index,food] of (option.foods||[]).entries()){
      if(!base.has(index)&&!base.has(food.alternative_to))continue;
      add("div",(food.alternative_to!=null?"ou ":"")+calendarFoodQuantity(food)+" "+(food.display_name||food.library_name||"Alimento"));
     }
    }else{
     for(const group of recipe.sections||[]){
      if(group.title)add("strong",group.title);
      for(const item of group.ingredients||[])add("div",[item.quantity,item.unit,item.name].filter(Boolean).join(" "));
     }
    }
    if((recipe.steps||[]).length){
     add("strong","Preparação");
     const list=document.createElement("ol");body.append(list);
     for(const step of recipe.steps)add("li",step,list);
    }
    if(recipe.notes){add("strong","Dicas úteis");add("p",recipe.notes)}
    loaded=true;
   }catch(e){body.replaceChildren();add("small","Receita indisponível. Fecha e volta a abrir para tentar novamente.")}
   finally{loading=false}
  });
 }
}

/* Read-only contextual recipe cards shared by Planos and Planeamento.
   Existing line nodes are moved, never regenerated or removed from the prescription. */
let adminPlanRecipeCatalogPending=null;
function adminPlanRecipeCatalog(){
 if(!adminPlanRecipeCatalogPending)adminPlanRecipeCatalogPending=request("/api/v2/recipes").then(data=>
  new Map((data.recipes||[]).filter(r=>r.status==="published").map(r=>[r.id,r]))
 ).finally(()=>{adminPlanRecipeCatalogPending=null});
 return adminPlanRecipeCatalogPending;
}
function adminPlanRecipeGroups(host,option,lines,links,{catalog=null,en=false}={}){
 const foods=option.foods||[],used=new Set();
 const marker=document.createComment("recipe groups");
 host.insertBefore(marker,lines[0]||null);
 for(const link of links||[]){
  const indices=new Set((Array.isArray(link.food_indices)?link.food_indices:[]).filter(i=>Number.isInteger(i)&&i>=0&&i<foods.length));
  const members=link.recipe_type==="adaptable"?lines.filter(line=>{
   if(used.has(line)||line.dataset.recipeFoodIndex==null)return false;
   const i=Number(line.dataset.recipeFoodIndex),food=foods[i];
   return food&&(indices.has(i)||indices.has(food.alternative_to));
  }):[];
  if(!members.length){appendCalendarRecipeLinks(host,{...option,recipe_links:[link]},{en});continue;}
  const card=document.createElement("div");card.className="admin-plan-recipe-card";
  const title=document.createElement("strong");title.className="admin-plan-recipe-title";title.textContent=link.name;
  card.append(title);
  const addPhoto=recipe=>{
   if(!recipe?.photo_key||recipe.recipe_type!==link.recipe_type)return;
   const photo=document.createElement("img");photo.className="admin-plan-recipe-photo";photo.alt="";photo.loading="lazy";
   photo.onerror=()=>photo.remove();
   photo.src="/api/v2/recipes/image/"+encodeURIComponent(link.recipe_id)+"?thumb=1&v="+encodeURIComponent(recipe.updated_at||0);
   card.prepend(photo);
  };
  members.forEach(line=>{used.add(line);card.append(line)});
  appendCalendarRecipeLinks(card,{...option,recipe_links:[link]},{grouped:true,en});
  host.insertBefore(card,marker);
  if(catalog)addPhoto(catalog.get(link.recipe_id));
  else adminPlanRecipeCatalog().then(c=>addPhoto(c.get(link.recipe_id))).catch(()=>{});
 }
 marker.remove();
}
if(typeof window!=="undefined"){
 window.tmAdminPlanRecipeCatalog=adminPlanRecipeCatalog;
 window.tmAdminPlanRecipeGroups=adminPlanRecipeGroups;
}

function renderLiveMealOptions(day,meal,overrideRecord=null,editing=false){
 const eventId=overrideRecord?.event_id||"";
 const choiceKey=row=>row.meal_date===day.date&&row.meal_key===meal&&(row.event_id||"")===eventId;
 const pendingChoice=(mealChoiceAssignments.drafts||[]).find(choiceKey);
 const publishedChoice=(mealChoiceAssignments.published||[]).find(choiceKey);
 const record=overrideRecord||liveCalendarPlans[day.date]?.meals?.[meal];
 const editable=Boolean(mealChoiceAssignments.enabled&&model?.athlete?.meal_option_selection_enabled&&record?.status==="ok"&&record?.publication_state==="published");
 const updateChoice=async(optionIndex)=>{
  try{
   const base=matchBase()+"/meal-options";
   await request(base,{method:"PUT",body:JSON.stringify({date:day.date,meal,event_id:eventId,option_index:optionIndex})});
   status(optionIndex==null?"Remoção guardada. Publica para voltar a mostrar todas as opções.":"Seleção guardada. Publica para a disponibilizar na app.","success");
   await loadCalendar();
  }catch(err){status("Não foi possível guardar a seleção: "+err.message,"warn");}
 };
 const publishChoice=async()=>{
  try{
   await request(matchBase()+"/meal-options",{method:"POST",body:JSON.stringify({action:"publish",date:day.date,meal,event_id:eventId})});
   status(pendingChoice?.action==="clear"?"Seleção removida e publicada.":"Opção publicada para o jogador.","success");
   await loadCalendar();
  }catch(err){status("Não foi possível publicar a seleção: "+err.message,"warn");}
 };
 const box=document.createElement("div");box.className="calendar-day-meal-options";
 if(record?.estimated){
  const heading=document.createElement("strong");heading.textContent="Livre · Estimativa";box.append(heading);
  const nutrition=document.createElement("div");nutrition.className="calendar-day-food-macro";nutrition.textContent=calendarCompactNutrition(record.nutrition);box.append(nutrition);
  if(record.free_meal?.guidance){const advice=document.createElement("p");advice.className="calendar-free-guidance";advice.textContent=record.free_meal.guidance;box.append(advice);}
  for(const option of record.reference_options||[]){
   const group=document.createElement("div");group.className="calendar-free-reference";
   if(option.title){const name=document.createElement("strong");name.textContent=option.title;group.append(name);}
   for(const food of option.foods||[]){const line=document.createElement("span");line.className="calendar-day-food-line";line.textContent=(food.alternative_to!=null?"ou ":"")+calendarFoodQuantity(food)+" "+(food.display_name||food.label||food.library_name||"Alimento indisponível");group.append(line);}
   box.append(group);
  }
  return box;
 }
 const state=record?.status||"unavailable";
 const parity=record?.estimated?"not_applicable":checkMealNutrition(record);
 // Only actionable discrepancies are displayed; successful parity stays silent.
 if(parity==="mismatch"||parity==="missing_reference"){
  const warning=document.createElement("p");warning.className="calendar-day-options-note is-mismatch";
  warning.textContent=parity==="missing_reference"?
   "Alimento sem referência ativa na Biblioteca Alimentar. Rever antes de publicar.":
   "Divergência de cálculo nutricional. Rever antes de publicar.";
  box.append(warning);
 }
 if(state!=="ok"&&state!=="provisional"){
  const messages={no_color:"Sem cor atribuída neste dia.",missing_plan:"Plano alimentar indisponível para esta cor.",ambiguous_plan:"Existem versões duplicadas. Rever a associação.",missing_meal:"Este plano não contém esta refeição.",ambiguous_meal:"Existem várias refeições correspondentes.",missing_options:"Esta refeição não contém opções.",unavailable:"Opções indisponíveis para esta refeição."};
  const note=document.createElement("p");note.className="calendar-day-options-note";
  note.textContent=messages[state]||"Opções não disponíveis para esta refeição.";box.append(note);return box;
 }
 if(mealChoiceAssignments.enabled&&model?.athlete?.meal_option_selection_enabled&&record.publication_state!=="published"){
  const notice=document.createElement("small");notice.className="calendar-day-options-note";
  notice.textContent="Publica primeiro este Plano na aba Planos para poderes selecionar uma opção para a app.";
  box.append(notice);
 }
 const grid=document.createElement("div");grid.className="calendar-wide-options-grid";
 const selected=!overrideRecord&&editable?previewNutritionOption(day.date,meal,record,eventId):null;
 const reading=Boolean(selected&&!editing);
 const readingPublished=Boolean(reading&&!pendingChoice&&publishedNutritionOption(day.date,meal,record,eventId)===selected);
 const singleOption=reading||(record.options||[]).length===1;
 for(const [index,option] of (record.options||[]).entries()){
  if(reading&&option!==selected)continue;
  const section=document.createElement(singleOption?"div":"details");section.className="calendar-day-meal-option calendar-option-accordion";
  const title=document.createElement(singleOption?"div":"summary");
  title.className=singleOption?"calendar-single-option-heading":"calendar-option-accordion-heading";
  if(singleOption)section.classList.add("is-single-option");
  else{const label=document.createElement("strong");label.textContent="Opção "+(index+1)+(option.title?" · "+option.title:"");title.append(label);}
  if(singleOption&&(option.title||reading)){const label=document.createElement("strong");label.textContent=reading?"Opção "+(index+1)+(option.title?" · "+option.title:""):option.title;title.append(label);}
  if(readingPublished){
   const badge=document.createElement("span");badge.className="calendar-option-choice-button is-chosen";
   badge.textContent="Publicada";badge.style.display="inline-block";badge.style.marginLeft="10px";badge.style.cursor="default";
   title.append(badge);
  }
  if(editable&&!reading){
   const chosenDraft=pendingChoice?.action==="select"&&pendingChoice.option_index===index+1;
   const chosenPub=!pendingChoice&&publishedNutritionOption(day.date,meal,record,eventId)===option;
   const pick=document.createElement("button");pick.type="button";pick.className="calendar-option-choice-button";
   pick.textContent=chosenDraft?"Guardada":chosenPub?"Publicada":"Selecionar";
   pick.setAttribute("aria-label","Guardar opção "+(index+1)+" de "+(names[meal]||overrideRecord?.title||meal)+" para "+day.date);
   if(chosenDraft||chosenPub)pick.classList.add("is-chosen");
   pick.addEventListener("click",event=>{event.preventDefault();event.stopPropagation();pick.disabled=true;updateChoice(index+1);});
   title.append(pick);
  }
  if(!singleOption){
   const arrow=document.createElement("span");arrow.className="calendar-option-accordion-caret";
   arrow.setAttribute("aria-hidden","true");arrow.textContent="⌄";title.append(arrow);
  }
  if(title.childNodes.length)section.append(title);
  const foods=option.foods||[],notes=option.notes||[];
  const order=Array.isArray(option.order)&&option.order.length===foods.length+notes.length?
   option.order:[...foods.map((_,index)=>({type:"food",index})),...notes.map((_,index)=>({type:"note",index}))];
  for(const item of order){
   const line=document.createElement("span");line.className="calendar-day-food-line";
   if(item.type==="note"){
    if(!notes[item.index])continue;
    line.textContent=notes[item.index];line.classList.add("is-note");
   }else{
    const food=foods[item.index];if(!food)continue;
    line.dataset.recipeFoodIndex=String(item.index);
    const alternative=food.alternative_to!=null;if(alternative)line.classList.add("is-alternative");
    const amount=calendarFoodQuantity(food);
    line.textContent=food.kind==="supplement"?(food.label||"Suplemento"):
      (alternative?"ou ":"")+amount+" "+(food.display_name||food.label||food.library_name||"Alimento indisponível");
   }
   section.append(line);
  }
  if(option.nutrition){
   const macros=document.createElement("div");macros.className="calendar-day-food-macro";
   for(const [key,unit,digits,cls] of [["kcal","kcal",0,"kcal"],["protein_g","g",1,"protein"],["carbs_g","g",1,"carbs"],["fat_g","g",1,"fat"]]){
    const metric=document.createElement("span");metric.className="calendar-option-macro calendar-option-macro-"+cls;
    metric.textContent=formatNutrition(option.nutrition[key],digits)+" "+unit;macros.append(metric);
   }
   if(option.provisional){const provisional=document.createElement("small");provisional.className="calendar-option-provisional";provisional.textContent="Provisório";macros.append(provisional);}
   section.insertBefore(macros,section.children[title.childNodes.length?1:0]||null);
  }
  if((option.recipe_links||[]).length)adminPlanRecipeGroups(section,option,[...section.querySelectorAll(":scope > .calendar-day-food-line")],option.recipe_links);
  grid.append(section);
 }
 box.append(grid);
 if(editable&&!readingPublished){
  const actions=document.createElement("div");actions.className="calendar-option-choice-actions";
  const summary=document.createElement("small");summary.className="calendar-option-choice-summary";
  if(pendingChoice)summary.textContent=pendingChoice.action==="clear"?"Remoção guardada · por publicar":"Opção "+pendingChoice.option_index+" guardada · por publicar";
  else if(publishedChoice){
   const match=Boolean(publishedNutritionOption(day.date,meal,record,eventId));
   summary.textContent=match?"Opção "+publishedChoice.option_index+" publicada":"Seleção anterior desatualizada · rever";
  }else summary.textContent="Sem seleção específica · o jogador vê todas as opções";
  actions.append(summary);
  if(pendingChoice){
   const publish=document.createElement("button");publish.type="button";publish.className="calendar-option-publish-button";publish.textContent="Publicar alteração";
   publish.onclick=()=>{publish.disabled=true;publishChoice();};actions.append(publish);
  }else if(publishedChoice&&!reading){
   const clear=document.createElement("button");clear.type="button";clear.className="calendar-option-clear-button";clear.textContent="Remover seleção";
   clear.onclick=()=>{clear.disabled=true;updateChoice(null);};actions.append(clear);
  }
  box.append(actions);
 }
 if(state==="provisional"){
  const note=document.createElement("p");note.className="calendar-day-options-note";
  note.textContent="Valores provisórios: há quantidades por confirmar.";box.append(note);
 }
 return box;
}


function formatCalendarPreviewDate(iso){
 const [year,month,day]=iso.split("-").map(Number);
 const weekdays=["Domingo","Segunda","Terça","Quarta","Quinta","Sexta","Sábado"];
 const months=["janeiro","fevereiro","março","abril","maio","junho","julho","agosto","setembro","outubro","novembro","dezembro"];
 const weekday=new Date(Date.UTC(year,month-1,day)).getUTCDay();
 return weekdays[weekday]+", "+day+" "+months[month-1]+" "+year;
}


let calendarSupplementBase={},calendarSupplementEffective={};
const daySuppRows=(date,name,base=false)=>(base?calendarSupplementBase:calendarSupplementEffective)[date]?.filter(x=>x.name===name)||[];
const daySuppItem=x=>({library_id:x.library_id||"",name:x.name,dose:x.dose,moment:x.moment||"",rule:"daily",timing_text:x.timing_text||"",note:x.note||""});
async function updateDaySupplement(date,name,entries,restore=false){
 const aid=model?.athlete?.id;
 if(!aid||selectedCalendarDay!==date)throw Error("Seleciona novamente o dia.");
 const data=await request(matchBase()+"/supplements");
 if(model?.athlete?.id!==aid||selectedCalendarDay!==date)throw Error("O jogador ou dia mudou.");
 const original=data.overrides?.[date]||{add:[],remove:[]};
 const remove=new Set(original.remove||[]);
 const add=(original.add||[]).filter(x=>x.name!==name);
 if(restore)remove.delete(name);
 else {
  if(daySuppRows(date,name,true).length)remove.add(name);
  add.push(...entries.map(daySuppItem));
 }
 data.overrides=data.overrides||{};
 if(add.length||remove.size)data.overrides[date]={...original,add,remove:[...remove]};
 else delete data.overrides[date];
 await request(matchBase()+"/supplements",{method:"PUT",body:JSON.stringify(data)});
 selectedCalendarDay=date;
 await loadCalendar();
}
// Detalhe do dia (09/12/2026): todas as secções com o mesmo cabeçalho — título fora do
// cartão, nota auxiliar por baixo e, quando existe, um «+» redondo à direita.
const DAY_PLUS_SVG='<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>';
function daySectionHead(title,opts={}){
 const head=document.createElement("header");head.className="tm-day-sec-head";
 const text=document.createElement("div");text.className="tm-day-sec-text";
 const h=document.createElement("h4");h.className="tm-day-sec-title";h.textContent=title;text.append(h);
 if(opts.note){const note=document.createElement("small");note.className="tm-day-sec-note";note.textContent=opts.note;text.append(note);}
 head.append(text);
 if(opts.add){
  const add=document.createElement("button");add.type="button";add.className="tm-day-sec-add "+(opts.add.className||"");
  add.innerHTML=DAY_PLUS_SVG;add.title=opts.add.label;add.setAttribute("aria-label",opts.add.label);
  add.addEventListener("click",opts.add.onClick);head.append(add);
 }
 return head;
}
function renderDaySupplements(date){
 const section=document.createElement("section");section.className="tm-day-supplementation";
 section.classList.add("tm-day-sec");
 section.append(daySectionHead("Suplementação",{add:{label:"Adicionar",className:"tm-day-supplementation-add",onClick:()=>editDaySupplement(date,null)}}));
 const list=document.createElement("div");list.className="tm-day-supplementation-list";
 const names=new Set([...(calendarSupplementBase[date]||[]),...(calendarSupplementEffective[date]||[])].map(x=>x.name));
 for(const name of names){
  const original=daySuppRows(date,name,true),actual=daySuppRows(date,name);
  const row=document.createElement("div");row.className="tm-day-supplementation-row";
  const check=document.createElement("input");check.type="checkbox";check.checked=actual.length>0;
  check.setAttribute("aria-label","Incluir "+name+" neste dia");
  const content=document.createElement("div");content.className="tm-day-supplementation-info";
  const heading=document.createElement("strong");heading.textContent=name;content.append(heading);
  for(const item of (actual.length?actual:original)){
   const line=document.createElement("span");line.textContent=[item.dose,item.timing_text||({breakfast:"Pequeno-almoço",lunch:"Almoço",lunch_or_dinner:"Almoço ou jantar",snack:"Lanche",dinner:"Jantar",supper:"Ceia",training:"Treino",match:"Jogo"}[item.moment]||item.moment)].filter(Boolean).join(" · ");
   content.append(line);
  }
  if(!actual.length){row.classList.add("is-excluded");const state=document.createElement("small");state.textContent="Excluído neste dia";content.append(state);}
  const actions=document.createElement("div");actions.className="tm-day-supplementation-actions";
  const edit=document.createElement("button");edit.type="button";edit.className="tm-day-supplementation-edit";
  edit.innerHTML=supplementPlanActionIcons.edit;edit.title="Editar prescrição apenas neste dia";
  edit.setAttribute("aria-label","Editar "+name+" neste dia");edit.onclick=()=>editDaySupplement(date,name);
  const changed=(original.length!==actual.length)||original.some((x,i)=>!actual[i]||["dose","moment","timing_text","note"].some(k=>(x[k]||"")!==(actual[i][k]||"")));
  if(changed){const reset=document.createElement("button");reset.type="button";reset.className="tm-day-supplementation-reset";reset.textContent="Repor protocolo";
   reset.onclick=async()=>{reset.disabled=true;try{await updateDaySupplement(date,name,[],true);}catch(e){status("Erro: "+e.message,"warn");reset.disabled=false;}};actions.append(reset);}
  actions.append(edit);
  check.onchange=async()=>{check.disabled=true;edit.disabled=true;try{await updateDaySupplement(date,name,check.checked?(actual.length?actual:original):[]);}catch(e){check.checked=!check.checked;check.disabled=false;edit.disabled=false;status("Erro: "+e.message,"warn");}};
  row.append(check,content,actions);list.append(row);
 }
 if(!names.size){const empty=document.createElement("p");empty.textContent="Sem suplementos previstos para este dia.";list.append(empty);}
 section.append(list);
 return section;
}
async function editDaySupplement(date,name){
 if(selectedCalendarDay!==date)return;
 if(!supplementLibrary.length)await loadSupplementLibrary();
 if(selectedCalendarDay!==date)return;
 let source=name?(daySuppRows(date,name).length?daySuppRows(date,name):daySuppRows(date,name,true)):[];
 let targetName=name;
 const dlg=document.createElement("dialog");dlg.className="tm-day-supplementation-modal";
 const head=document.createElement("div");head.className="tm-day-supplementation-modal-head";
 const heading=document.createElement("h3");heading.textContent=name?"Editar prescrição · "+name:"Adicionar suplemento";
 const close=document.createElement("button");close.type="button";close.textContent="×";close.setAttribute("aria-label","Fechar");close.onclick=()=>dlg.close();
 head.append(heading,close);dlg.append(head);
 const form=document.createElement("form");form.className="tm-day-supplementation-form";
 const fields=document.createElement("div"),inputs=[];
 const draw=rows=>{
  fields.replaceChildren();inputs.length=0;
  for(const [i,row] of rows.entries()){
   const group=document.createElement("fieldset");const legend=document.createElement("legend");legend.textContent="Prescrição "+(i+1);group.append(legend);
   const field=(title,val,choices)=>{
    const label=document.createElement("label");label.textContent=title;
    const el=choices?document.createElement("select"):document.createElement("input");
    if(choices)for(const [value,text] of Object.entries(choices)){const option=document.createElement("option");option.value=value;option.textContent=text;el.append(option);}
    else el.type="text";
    el.value=val||"";label.append(el);group.append(label);return el;
   };
   inputs.push({dose:field("Dose",row.dose),moment:field("Associar a",row.moment,{"":"Sem associação",breakfast:"Pequeno-almoço",lunch:"Almoço",lunch_or_dinner:"Almoço ou jantar",snack:"Lanche",dinner:"Jantar",supper:"Ceia",training:"Treino",match:"Jogo"}),timing:field("Momento ou condição",row.timing_text),note:field("Instruções",row.note)});
   fields.append(group);
  }
 };
 if(!name){
  const label=document.createElement("label");label.textContent="Suplemento da biblioteca";
  const select=document.createElement("select");
  const initial=document.createElement("option");initial.value="";initial.textContent="Selecionar suplemento";select.append(initial);
  for(const item of supplementLibrary){const option=document.createElement("option");option.value=item.id;option.textContent=item.name;select.append(option);}
  select.onchange=()=>{
   const item=supplementLibrary.find(x=>x.id===select.value);
   source=item?(item.prescriptions?.length?item.prescriptions.map(p=>({...item,...p})): [item]):[];
   targetName=item?.name||null;draw(source);
  };
  label.append(select);form.append(label);
 }
 draw(source);form.append(fields);
 const actions=document.createElement("div");actions.className="tm-day-supplementation-modal-actions";
 const cancel=document.createElement("button");cancel.type="button";cancel.textContent="Cancelar";cancel.onclick=()=>dlg.close();
 const save=document.createElement("button");save.type="submit";save.textContent="Guardar neste dia";
 actions.append(cancel,save);form.append(actions);
 form.onsubmit=async e=>{
  e.preventDefault();
  if(!targetName||!inputs.length)return;
  const rows=inputs.map((x,i)=>({...source[i],name:targetName,dose:x.dose.value.trim(),moment:x.moment.value,timing_text:x.timing.value.trim(),note:x.note.value.trim()}));
  if(rows.some(x=>!x.dose)){status("Preenche todas as doses.","warn");return;}
  save.disabled=true;
  try{await updateDaySupplement(date,targetName,rows);dlg.close();}
  catch(err){save.disabled=false;status("Erro ao guardar: "+err.message,"warn");}
 };
 dlg.append(form);document.body.append(dlg);dlg.addEventListener("close",()=>dlg.remove(),{once:true});dlg.showModal();
}

let calendarCombinedEvents=[];
function renderDayPreview(day,host){
 planningColorPlaceBar();
 host.replaceChildren();
 window.currentNutritionDay=day;
 const heading=document.createElement("header");heading.className="calendar-day-preview-heading";
 const date=document.createElement("h3");date.textContent=formatCalendarPreviewDate(day.date);heading.append(date);
 const field=document.createElement("div");field.className="calendar-day-classification-field";
 const caption=document.createElement("span");caption.className="calendar-day-classification-caption";caption.textContent="Microciclo";
 const trigger=document.createElement("button");trigger.type="button";trigger.className="calendar-day-classification-trigger";
 trigger.setAttribute("role","combobox");trigger.setAttribute("aria-haspopup","listbox");
 trigger.setAttribute("aria-expanded","false");trigger.setAttribute("aria-label","Classificar "+date.textContent);
 const value=document.createElement("span");value.className="calendar-day-classification-value";
 const classDraft=planningClassPending(day.date);
 value.textContent=classDraft?planningClassLabel(classDraft):(day.classification||"Geral");trigger.append(value);
 trigger.classList.toggle("is-class-draft",!!classDraft);
 if(classDraft)trigger.title="Microciclo por guardar";
 const menu=document.createElement("div");menu.className="calendar-day-classification-list";
 menu.id="classification-list-"+day.date;menu.setAttribute("role","listbox");
 menu.setAttribute("aria-label","Classificação de "+date.textContent);menu.hidden=true;
 trigger.setAttribute("aria-controls",menu.id);
 const choices=[{classification:null,label:"Automático · "+(day.automatic_classification||"Geral")}]
  .concat(model.classifications.map(item=>({classification:item.name,label:item.name})));
 const currentClass=classDraft?classDraft.value:(day.classification_override??null);
 let activeIndex=Math.max(0,choices.findIndex(item=>item.classification===currentClass));
 const buttons=[];
 const highlight=index=>{
  activeIndex=Math.max(0,Math.min(buttons.length-1,index));
  for(const [position,button] of buttons.entries()){
   const active=position===activeIndex;
   button.setAttribute("aria-selected",String(active));button.classList.toggle("is-active",active);
  }
  trigger.setAttribute("aria-activedescendant",buttons[activeIndex].id);
  buttons[activeIndex]?.scrollIntoView({block:"nearest"});
 };
 const close=()=>{
  menu.hidden=true;trigger.setAttribute("aria-expanded","false");
  trigger.removeAttribute("aria-activedescendant");
  document.removeEventListener("pointerdown",outside,true);
 };
 const outside=event=>{if(!field.contains(event.target))close();};
 const open=()=>{
  if(trigger.disabled)return;
  menu.hidden=false;trigger.setAttribute("aria-expanded","true");
  highlight(activeIndex);
  document.addEventListener("pointerdown",outside,true);
  if(window.innerHeight-field.getBoundingClientRect().bottom<150)
   field.scrollIntoView({block:"center",behavior:"smooth"});
 };
 const choose=async classification=>{
  close();
  if(classification===currentClass)return;
  // Fica por guardar (barra «Alterações por guardar»), como as cores.
  selectedCalendarDay=day.date;
  planningClassStage(day,classification);
 };
 for(const [index,item] of choices.entries()){
  const option=document.createElement("button");option.type="button";option.className="calendar-day-classification-option";
  option.id=menu.id+"-"+index;option.setAttribute("role","option");
  option.setAttribute("aria-selected",String(index===activeIndex));
  // Rótulo + visto na opção em uso; «Automático» com o valor calculado por baixo (10/12/2026).
  const optionLabel=document.createElement("span");optionLabel.className="calendar-day-classification-option-label";
  if(item.classification===null){
   option.classList.add("is-auto");
   optionLabel.textContent="Automático";
   const hint=document.createElement("small");hint.textContent="Calculado: "+(day.automatic_classification||"Geral");optionLabel.append(hint);
  }else optionLabel.textContent=item.label;
  option.append(optionLabel);
  if(item.classification===currentClass){option.classList.add("is-current");const tick=document.createElement("span");tick.className="calendar-day-classification-check";tick.setAttribute("aria-hidden","true");tick.innerHTML='<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m5 12.5 4.5 4.5L19 7.5"/></svg>';option.append(tick);}
  option.addEventListener("click",()=>choose(item.classification));
  buttons.push(option);menu.append(option);
 }
 trigger.addEventListener("click",()=>menu.hidden?open():close());
 trigger.addEventListener("keydown",event=>{
  if(event.key==="Escape"){if(!menu.hidden){event.preventDefault();close();}return;}
  if(event.key==="ArrowDown"||event.key==="ArrowUp"){
   event.preventDefault();if(menu.hidden)open();
   else highlight(activeIndex+(event.key==="ArrowDown"?1:-1));
  }else if(event.key==="Enter"&&!menu.hidden){
   event.preventDefault();choose(choices[activeIndex].classification);
  }
 });
 field.append(caption,trigger,menu);
 const headerActions=document.createElement("div");headerActions.className="calendar-day-header-actions";headerActions.append(field);
 const closeDay=document.createElement("button");closeDay.type="button";closeDay.className="calendar-day-close";
 closeDay.setAttribute("aria-label","Fechar detalhes de "+date.textContent);closeDay.title="Fechar detalhes do dia";
 closeDay.innerHTML='<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M7 7l10 10M17 7 7 17"/></svg>';
 closeDay.addEventListener("click",()=>{
  close();selectedCalendarDay=null;expandedCalendarMealDate=null;expandedCalendarMealKey=null;
  renderDayPreview.optionsLayoutCleanup?.();renderDayPreview.optionsLayoutCleanup=null;
  planningColorPlaceBar();host.replaceChildren();host.hidden=true;$("calendar-day-card").hidden=true;
  document.querySelectorAll("#calendar-days .calendar-selected").forEach(el=>el.classList.remove("calendar-selected"));
 });
 headerActions.append(closeDay);heading.append(headerActions);host.append(heading);
 const grid=document.createElement("div");grid.className="day-meals";
 const optionsPanel=document.createElement("section");optionsPanel.className="calendar-wide-options";optionsPanel.id="calendar-wide-options";optionsPanel.hidden=true;
 const optionButtons=new Map();let expandedMeal=null;
 // One shared options panel in both layouts. The single-column layout
 // inserts it directly after the active meal; desktop keeps it below all cards.
 function placeOptionsPanel(){
  const cell=optionButtons.get(expandedMeal)?.closest(".day-meal");
  if(cell&&window.matchMedia("(max-width:680px)").matches)cell.after(optionsPanel);
  else grid.after(optionsPanel);
 }
 const optionsLayout=window.matchMedia("(max-width:680px)");
 // On viewport changes the same panel and any open edit are retained.
 if(renderDayPreview.optionsLayoutCleanup)renderDayPreview.optionsLayoutCleanup();
 const onOptionsLayout=()=>{if(host.contains(grid)&&!optionsPanel.hidden)placeOptionsPanel();};
 if(optionsLayout.addEventListener){
  optionsLayout.addEventListener("change",onOptionsLayout);
  renderDayPreview.optionsLayoutCleanup=()=>optionsLayout.removeEventListener("change",onOptionsLayout);
 }else{
  optionsLayout.addListener(onOptionsLayout);
  renderDayPreview.optionsLayoutCleanup=()=>optionsLayout.removeListener(onOptionsLayout);
 }
 function toggleOptions(meal){
  if(planningColorPending(day.date,meal))return;
  if(expandedMeal===meal&&!optionsPanel.hidden){
   expandedMeal=null;expandedCalendarMealDate=null;expandedCalendarMealKey=null;optionsPanel.hidden=true;
   for(const button of optionButtons.values()){button.setAttribute("aria-expanded","false");button.classList.remove("is-active");}
   return;
  }
  expandedMeal=meal;expandedCalendarMealDate=day.date;expandedCalendarMealKey=meal;optionsPanel.hidden=false;optionsPanel.replaceChildren();placeOptionsPanel();
  const selectedColor=mealColorsForDay(day).find(entry=>entry.meal===meal)?.color||"";
  optionsPanel.dataset.palette=selectedColor;
  const heading=document.createElement("div");heading.className="calendar-wide-options-heading";
  const selected=Boolean(previewNutritionOption(day.date,meal,liveCalendarPlans[day.date]?.meals?.[meal])&&mealChoiceAssignments.enabled&&model?.athlete?.meal_option_selection_enabled&&liveCalendarPlans[day.date]?.meals?.[meal]?.publication_state==="published");
  let editing=false;
  const title=document.createElement("strong");title.textContent=(selected?"Opção selecionada":"Opções")+" · "+names[meal];
  const close=document.createElement("button");close.type="button";close.className="calendar-wide-options-close";
  close.innerHTML=planningChevronUpIcon();close.title="Fechar opções";close.setAttribute("aria-label","Fechar opções de "+names[meal]);close.addEventListener("click",()=>toggleOptions(meal));
  heading.append(title);
  if(selected){
   const edit=document.createElement("button");edit.type="button";edit.className="calendar-wide-options-close";edit.style.marginLeft="auto";
   const pencil='<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m15 5 4 4M4 20l4-1L20 7a2.8 2.8 0 0 0-4-4L4 15z"/></svg>';
   const refreshEdit=()=>{edit.innerHTML=editing?'<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><path d="M7 7l10 10M17 7 7 17"/></svg>':pencil;edit.title=editing?"Cancelar edição":"Editar opção";edit.setAttribute("aria-label",edit.title);title.textContent=(editing?"Opções":"Opção selecionada")+" · "+names[meal];};
   refreshEdit();edit.addEventListener("click",()=>{editing=!editing;refreshEdit();optionsPanel.lastElementChild.replaceWith(renderLiveMealOptions(day,meal,null,editing));});heading.append(edit);
  }
  heading.append(close);optionsPanel.append(heading,renderLiveMealOptions(day,meal));
  for(const [key,button] of optionButtons){
   const on=key===meal;button.setAttribute("aria-expanded",String(on));button.classList.toggle("is-active",on);
  }
 }
 for(const entry of mealColorsForDay(day)){
  const pending=planningColorPending(day.date,entry.meal),displayColor=planningColorDisplay(day,entry.meal,entry.color);
  const cell=document.createElement("div");cell.className="day-meal";cell.dataset.palette=displayColor;
  if(pending)cell.classList.add("is-color-draft");
  const colorBar=document.createElement("div");colorBar.className="day-meal-color day-meal-header"+(displayColor!=="none"?" meal-"+displayColor:" day-meal-no-color");
  const label=document.createElement("span");label.className="day-meal-label";label.textContent=names[entry.meal];
  const identity=document.createElement("div");identity.className="day-meal-identity";identity.append(label);
  if(pending){
   const note=document.createElement("small");note.className="planning-color-pending";note.setAttribute("role","status");
   const clock=document.createElement("span");clock.className="planning-color-pending-icon";clock.setAttribute("aria-hidden","true");
   clock.innerHTML='<svg viewBox="0 0 16 16" width="12" height="12" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"><circle cx="8" cy="8" r="6"/><path d="M8 4.5V8l2.5 1.5"/></svg>';
   const stateText=document.createElement("span");stateText.textContent="Por guardar";note.append(clock,stateText);identity.append(note);
  }
  colorBar.append(identity);cell.append(colorBar);
  const modelRow=model.classifications.find(r=>r.name===(day.classification||"Geral"));
  const baseline=planningColorBase(day,entry.meal)||null;
  const isOverride=Object.hasOwn(dayColorOverrides,day.date+"|"+entry.meal);
  const choose=document.createElement("select");choose.className="day-color-select";
  choose.setAttribute("aria-label","Alterar cor de "+names[entry.meal]+" apenas em "+day.date);
  const inherit=document.createElement("option");inherit.value="";
  inherit.textContent=(baseline?(colors[baseline]||baseline):"Sem refeição")+" · Modelo";inherit.title="Repor a cor automática do modelo";choose.append(inherit);
  const noMeal=document.createElement("option");noMeal.value="none";noMeal.textContent="Nenhuma · remover refeição";choose.append(noMeal);
  for(const [colorName,colorLabel] of Object.entries(colors)){
   const option=document.createElement("option");option.value=colorName;option.textContent=colorLabel;choose.append(option);
  }
  choose.value=pending?pending.value:isOverride?dayColorOverrides[day.date+"|"+entry.meal]:"";
  choose.disabled=planningColorSaving;
  choose.addEventListener("change",()=>planningColorStage(day,entry.meal,choose.value));
  // The select keeps the existing change handler; a styled shell owns its
  // shape and outline, independent of native browser select rendering.
  const colorShell=document.createElement("span");colorShell.className="day-color-select-shell";
  const colorCaret=document.createElement("span");colorCaret.className="day-color-select-caret";
  colorCaret.setAttribute("aria-hidden","true");
  colorCaret.innerHTML='<svg viewBox="0 0 16 16" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="m5 6 3-3 3 3M5 10l3 3 3-3"/></svg>';
  colorShell.append(choose,colorCaret);colorBar.append(colorShell);
  // Preview only: use the same published plan resolver as the saved calendar.
  // A missing colour preview must never fall back to another colour's values.
  const savedMeal=liveCalendarPlans[day.date]?.meals?.[entry.meal];
  const liveMeal=pending?calendarColorPreview(day.date,displayColor,entry.meal):savedMeal;
  const selectedOption=previewNutritionOption(day.date,entry.meal,liveMeal);
  const newAverage=(liveMeal?.status==="ok"||liveMeal?.status==="provisional")?(selectedOption?.nutrition||liveMeal.nutrition):null;
  if(newAverage){
   const macros=document.createElement("div");macros.className="day-meal-nutrients calendar-live-meal-nutrients";
   macros.textContent=calendarCompactNutrition(newAverage)+(pending&&liveMeal.status==="provisional"?" · Provisório":"");
   macros.title=selectedOption?
    ((mealChoiceAssignments.drafts||[]).some(row=>row.meal_date===day.date&&row.meal_key===entry.meal)
      ?"Pré-visualização da opção guardada · por publicar":"Opção publicada pelo nutricionista"):
    "Média das opções"+(liveMeal.status==="provisional"?" · provisória":"");
   if(pending){macros.title="Pré-visualização da cor selecionada · "+macros.title;macros.dataset.pendingColor="true";}
   cell.append(macros);
  }else{
   const unavailable=document.createElement("small");unavailable.className="day-meal-nutrition-empty";
   unavailable.textContent=pending?(displayColor==="none"?"—":"Valores por confirmar"):(entry.color?"Novo plano: valores por confirmar":"—");cell.append(unavailable);
  }
  const actions=document.createElement("div");actions.className="planning-color-meal-actions";
  if(choose.value){
   const reset=document.createElement("button");reset.type="button";reset.className="planning-color-reset";reset.innerHTML='<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 12a9 9 0 1 1 2.6 6.4M3 5v7h7"/></svg><span>Repor modelo</span>';reset.disabled=planningColorSaving;
   reset.addEventListener("click",()=>planningColorStage(day,entry.meal,""));actions.append(reset);
  }
  // Keep the reset on the right, even while the new options are not yet available.
  if(pending){if(actions.childElementCount)cell.append(actions);grid.appendChild(cell);continue;}
  const button=document.createElement("button");button.type="button";button.className="calendar-options-trigger";
  button.textContent="Ver opções";button.setAttribute("aria-expanded","false");
  if(entry.color==="free")button.textContent="Ver estimativa";
  button.setAttribute("aria-controls","calendar-wide-options");
  button.addEventListener("click",()=>toggleOptions(entry.meal));
  optionButtons.set(entry.meal,button);actions.prepend(button);cell.append(actions);
  grid.appendChild(cell);
 }
 const mealsHead=daySectionHead("Refeições");mealsHead.classList.add("tm-day-sec-meals");
 host.append(mealsHead,grid,optionsPanel);
 planningColorPlaceBar(host);
 const suppSection=renderDaySupplements(day.date);
 // Keep the same meal expanded across the save -> publish refresh.
 if(expandedCalendarMealDate===day.date&&optionButtons.has(expandedCalendarMealKey))
  toggleOptions(expandedCalendarMealKey);
 // New peri prescription previews are read only. Historical protocols remain
 // available strictly for comparison, never mixed into the new totals.
 const livePeriOptions=liveCalendarPlans[day.date]?.peri_events||[];
 let periWrap=null;
 if(livePeriOptions.length){
  const details=document.createElement("details");details.className="calendar-day-peri calendar-live-peri";
  const summary=document.createElement("summary");
  // Show the actual peri phases and their nutrients before expansion.
  // Multiple periods are listed individually; no invented aggregated nutrition.
  const periSummary=document.createElement("span");periSummary.className="calendar-peri-summary-content";
  for(const peri of livePeriOptions){
   const overview=document.createElement("span");overview.className="calendar-peri-summary-period";
   const periodTitle=document.createElement("span");periodTitle.className="calendar-peri-tile-title";
   periodTitle.textContent=peri.title+" · "+(peri.session==="morning"?"Manhã":"Tarde");
   const nutrients=document.createElement("small");nutrients.className="calendar-peri-summary-nutrition";
   const selectedPeri=previewNutritionOption(day.date,peri.phase,peri,peri.event_id);
   nutrients.textContent=peri.nutrition?calendarCompactNutrition(selectedPeri?.nutrition||peri.nutrition)+(peri.status==="provisional"?" · Provisório":""):"Valores por confirmar";
   overview.append(periodTitle,nutrients);periSummary.append(overview);
  }
  const periCount=document.createElement("span");periCount.className="calendar-peri-tile-info";
  periCount.textContent=livePeriOptions.length+" "+(livePeriOptions.length===1?"período":"períodos");
  const periAction=document.createElement("span");periAction.className="calendar-peri-tile-action";
  periAction.setAttribute("aria-hidden","true");
  periAction.innerHTML='<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M6.5 9.5 12 15l5.5-5.5"/></svg>';
  summary.append(periSummary,periCount,periAction);details.append(summary);
  for(const peri of livePeriOptions){
   const line=document.createElement("section");line.className="calendar-live-peri-phase";
   // Retain the period label in multi-period expanded content only, so that
   // each option is identifiable without duplicating the summary nutrition.
   if(livePeriOptions.length>1){
    const heading=document.createElement("span");heading.className="calendar-live-peri-title";
    heading.textContent=peri.title+" · "+(peri.session==="morning"?"Manhã":"Tarde");
    line.append(heading);
   }
   line.append(renderLiveMealOptions(day,peri.phase,peri));
   details.append(line);
  }
  periWrap=document.createElement("section");periWrap.className="tm-calendar-peri-wrap";
  periWrap.append(details);
 }
 // Eventos deste dia (09/12/2026): editar sem abrir «Eventos do mês».
 {
  const dayEvents=(calendarCombinedEvents||[]).filter(ev=>ev.event_date===day.date)
   .sort((a,b)=>a.session===b.session?0:a.session==="morning"?-1:1);
  const block=document.createElement("section");block.className="calendar-day-events tm-day-sec";
  block.append(daySectionHead("Eventos do dia",{add:{label:"Adicionar evento a "+formatCalendarPreviewDate(day.date),className:"calendar-day-events-add",onClick:()=>{
   calendarSetNewDate(day.date);
   setMobileCalendarEventFormOpen(true);
   if(!matchMedia("(max-width:680px)").matches)$("calendar-event-form").scrollIntoView({behavior:"smooth",block:"center"});
  }}}));
  // Um só cartão em lista; o pré/pós-treino entra como linha logo a seguir aos eventos.
  if(dayEvents.length){const list=document.createElement("div");list.className="calendar-day-events-list";for(const ev of dayEvents)list.append(renderUnifiedEvent(ev));if(periWrap)list.append(periWrap);block.append(list);}
  else{const empty=document.createElement("p");empty.className="tm-day-sec-empty";empty.textContent="Sem eventos neste dia.";block.append(empty);if(periWrap)block.append(periWrap);}
  host.append(block);
 }
 host.append(suppSection);
 const liveDay=liveCalendarPlans[day.date];
 const currentBlock=document.createElement("section");currentBlock.className="calendar-day-totals tm-day-sec";
 const previewDrafts=mealChoiceAssignments.enabled&&(mealChoiceAssignments.drafts||[]).some(row=>row.meal_date===day.date);
 currentBlock.append(daySectionHead("Resumo nutricional do dia",{note:previewDrafts?"Pré-visualização: inclui escolhas guardadas ainda por publicar. A app mantém a seleção publicada.":""}));
 if(!liveDay){
  const warning=document.createElement("p");warning.className="calendar-live-warning";
  warning.textContent="Sem acesso aos planos atuais. Não são usados valores antigos como substituição.";currentBlock.append(warning);
 }else if(liveDay.state!=="complete"){
  const issues=liveDay.issues||[];
  const warning=document.createElement("p");warning.className="calendar-live-warning";
  warning.textContent="Resumo indisponível: existem prescrições incompletas"+
   (issues.length?" · "+issues.map(x=>(names[x.meal]||x.phase||x.meal_name||"Momento peri")+": "+x.status).join("; "):"")+".";
  currentBlock.append(warning);
 }else nutritionCards(currentBlock,effectiveLiveDayNutrition(day.date,liveDay),dayWeightReferences?.[day.date]?.weight_kg);
 host.append(currentBlock);
}
// Presentation only; use the existing validated option reference.
function planningChoiceState(date,meal,record,assignments,enabled,color){
 if(!enabled||!assignments.enabled||!["breakfast","lunch","snack","dinner","supper"].includes(meal)||!color||color==="none"||color==="free"||record?.estimated)return null;
 const matches=row=>row.meal_date===date&&row.meal_key===meal&&!(row.event_id||"");
 const pending=(assignments.drafts||[]).find(matches),saved=(assignments.published||[]).find(matches);
 if(record?.status!=="ok"||record.publication_state!=="published")return {state:"review",label:"Plano por confirmar",published:null,option:null};
 const published=publishedNutritionOption(date,meal,record,"",assignments);
 if(pending){
  if(pending.action==="clear")return {state:"pending",label:"Remoção por publicar",published,option:null};
  const candidate=record.options?.[pending.option_index-1];
  if(pending.action==="select"&&candidate&&pending.source_draft_id===record.draft_id&&(pending.source_color||null)===(record.color||null)&&pending.option_ref===candidate.option_ref)
   return {state:"pending",label:"Por publicar",published,option:candidate};
  return {state:"review",label:"Rever seleção",published,option:null};
 }
 if(published)return {state:"published",label:"Publicada",published,option:published};
 if(saved)return {state:"review",label:"Rever seleção",published:null,option:null};
 return {state:"none",label:"Por selecionar",published:null,option:null};
}
function planningChoiceSummary(states){
 const applicable=states.filter(Boolean);
 return {total:applicable.length,published:applicable.filter(x=>x.published).length,pending:applicable.filter(x=>x.state==="pending").length,review:applicable.filter(x=>x.state==="review").length};
}
let planningCalendarView="month",planningCalendarWeek=null,planningCalendarRevision=0;
function planningDayState(day,meal,color){
 return planningChoiceState(day.date,meal,liveCalendarPlans[day.date]?.meals?.[meal],mealChoiceAssignments,!!model?.athlete?.meal_option_selection_enabled,color);
}
function planningDaySummary(day){
 return planningChoiceSummary(mealColorsForDay(day).map(e=>planningDayState(day,e.meal,e.color)));
}
function planningStateIcon(state){
 const ns="http://www.w3.org/2000/svg",svg=document.createElementNS(ns,"svg");
 svg.setAttribute("class","planning-state-icon");svg.setAttribute("viewBox","0 0 24 24");svg.setAttribute("fill","none");svg.setAttribute("stroke","currentColor");svg.setAttribute("stroke-width","1.8");svg.setAttribute("stroke-linecap","round");svg.setAttribute("stroke-linejoin","round");svg.setAttribute("aria-hidden","true");svg.setAttribute("focusable","false");
 const add=(tag,attrs)=>{const n=document.createElementNS(ns,tag);for(const [k,v] of Object.entries(attrs))n.setAttribute(k,v);svg.append(n);};
 add("circle",{cx:12,cy:12,r:9,...(state==="none"?{"stroke-dasharray":"3 3"}:{})});
 if(state==="published")add("path",{d:"m8 12 3 3 5-6"});
 else if(state==="pending")add("path",{d:"M12 7v5l3 2"});
 else if(state==="review")add("path",{d:"M12 7.5v5M12 16.5h.01"});
 return svg;
}
function planningRenderLegend(){
 const root=$("planning-choice-legend");root.replaceChildren();
 for(const [state,label] of [["published","Publicada"],["pending","Por publicar"],["none","Por selecionar"],["review","Rever"]]){
  const item=document.createElement("span");item.className="planning-legend-item";item.dataset.state=state;
  item.append(planningStateIcon(state),document.createTextNode(label));root.append(item);
 }
}
function planningCount(day){
 const a=planningDaySummary(day);if(!a.total)return null;
 const n=document.createElement("span");n.className="planning-selection-count";
 n.dataset.state=a.pending?"pending":a.review?"review":a.published===a.total?"published":"none";
 n.append(planningStateIcon(n.dataset.state),document.createTextNode(a.published+"/"+a.total));
 n.title=a.published+" de "+a.total+" refeições com opção individual publicada"+(a.pending?" · "+a.pending+" por publicar":"")+(a.review?" · "+a.review+" por rever":"");
 n.setAttribute("aria-label",n.title);return n;
}
function planningAvailableOptionLabel(record){
 if(record?.estimated)return "Livre";
 const options=Array.isArray(record?.options)?record.options:[];
 if(!["ok","provisional"].includes(record?.status)||!options.length)return "Plano por confirmar";
 if(options.length===1){
  const title=String(options[0].title||"").trim();
  return title&&!/^opção\s*1$/i.test(title)?title:"1 opção";
 }
 return options.length+" opções";
}
function renderPlanningWeek(data){
 const root=$("planning-week-grid");root.replaceChildren();
 const table=document.createElement("table");table.className="planning-week-table";
 const head=document.createElement("thead"),tr=document.createElement("tr");
 const focus=(day,meal=null)=>{
  selectedCalendarDay=day.date;expandedCalendarMealDate=meal?day.date:null;expandedCalendarMealKey=meal;
  $("calendar-new-date").value=day.date;
  if($("calendar-new-kind").value==="supplementation")renderCalendarSupplementChoices().catch(e=>status(e.message,"warn"));
  const preview=$("day-preview");$("calendar-day-card").hidden=false;preview.hidden=false;renderDayPreview(day,preview);
  root.querySelectorAll(".planning-week-day").forEach(n=>n.classList.toggle("is-focused",n.dataset.date===day.date));
  requestAnimationFrame(()=>$("calendar-day-card").scrollIntoView({block:"start"}));
 };
 const node=(tag,text,cls)=>{const n=document.createElement(tag);if(cls)n.className=cls;if(text!=null)n.textContent=text;return n};
 for(const day of data.days){
  const th=node("th");th.scope="col";const b=node("button",null,"planning-week-day");b.type="button";b.dataset.date=day.date;
  if((data.matches||[]).some(m=>m.match_date===day.date))b.classList.add("is-match");
  if(day.is_off)b.classList.add("is-off");
  if(!day.classification)b.classList.add("is-undefined");
  if(day.date===isoDay(new Date()))b.setAttribute("aria-current","date");
  if(day.date===selectedCalendarDay)b.classList.add("is-focused");
  const d=new Date(day.date+"T12:00:00"),weekday=["Dom.","Seg.","Ter.","Qua.","Qui.","Sex.","Sáb."][d.getDay()];
  b.append(node("span",weekday+" "+d.getDate(),"planning-week-date-label"),node("small",day.needs_review?"Rever":day.classification||"Por definir"));
  if(!day.classification)b.title="Geral aplicado automaticamente · dia por definir";
  b.setAttribute("aria-label","Ver dia "+day.date+(!day.classification?" · Geral aplicado automaticamente, dia por definir":""));b.onclick=()=>focus(day);th.append(b);tr.append(th);
 }
 head.append(tr);table.append(head);const body=node("tbody");
 for(const meal of model.meals){
  const row=node("tr");row.className="planning-week-meal-row";row.setAttribute("aria-label",names[meal]);
  for(const day of data.days){
   const td=node("td"),b=node("button",null,"planning-week-meal");b.type="button";
   const color=colorForDay(day,meal),record=liveCalendarPlans[day.date]?.meals?.[meal],state=planningDayState(day,meal,color);
   b.dataset.color=color||"none";b.dataset.savedColor=color||"none";b.dataset.modelColor=planningColorBase(day,meal);b.dataset.date=day.date;b.dataset.meal=meal;
   if(!day.classification)b.classList.add("is-undefined");
   const name=o=>o?(o.title||"Opção "+((record?.options||[]).indexOf(o)+1)):"";
   const menu=menuLookup[day.date+"|"+meal];
   const isMain=["lunch","dinner"].includes(meal);
   const genericSingle=isMain&&state?.option&&(record?.options||[]).length===1&&(!state.option.title?.trim()||/^opção\s*1$/i.test(state.option.title.trim()));
   const menuName=menu?.value||"Menu por definir";
   b.append(node("span",names[meal],"planning-week-meal-label"));
   b.append(node("span",!color?"—":color==="free"?(menu?.value||"Livre"):genericSingle?menuName:state?.option?name(state.option):isMain?menuName:state&&["review","pending"].includes(state.state)?state.label:planningAvailableOptionLabel(record),"planning-week-meal-name"));
   if(isMain&&color&&state?.option&&!genericSingle&&menu?.value&&menu.value!==name(state.option))b.append(node("small","Menu: "+menu.value,"planning-week-previous"));
   if(state){
    if(state.published&&state.state!=="published")b.append(node("small","Publicada: "+name(state.published),"planning-week-previous"));
    const indicator=node("span",null,"planning-week-state");indicator.dataset.state=state.state;indicator.title=state.label;indicator.setAttribute("aria-hidden","true");indicator.append(planningStateIcon(state.state));b.append(indicator);
   }
   const draftLabel=node("small","Cor por guardar","planning-color-draft-label");draftLabel.hidden=true;b.append(draftLabel);
   b.setAttribute("aria-label",names[meal]+" · "+day.date+" · "+Array.from(b.children).filter(n=>!n.classList.contains("planning-week-meal-label")&&!n.classList.contains("planning-week-state")&&!n.classList.contains("planning-color-draft-label")).map(n=>n.textContent).join(" · ")+(state?" · "+state.label:""));b.onclick=()=>focus(day,meal);td.append(b);row.append(td);
  }
  body.append(row);
 }
 if(data.days.some(d=>planningDaySummary(d).total)){
  const row=node("tr");row.className="planning-week-count-row";row.setAttribute("aria-label","Opções individuais publicadas");
  for(const day of data.days){const td=node("td"),count=planningCount(day);if(count)td.append(count);row.append(td);}body.append(row);
 }
 table.append(body);root.append(table);
}
function navigatePlanningCalendar(delta,today=false){
 if(planningColorSaving)return;
 const current=new Date();
 if(planningCalendarView==="week"){
  const anchor=today?weekStart(current):new Date(planningCalendarWeek+"T12:00:00");
  if(!today)anchor.setDate(anchor.getDate()+delta*7);
  planningCalendarWeek=isoDay(anchor);selectedNutritionWeek=planningCalendarWeek;
  calendarMonth=new Date(anchor.getFullYear(),anchor.getMonth(),1);
  selectedCalendarDay=null;expandedCalendarMealDate=null;expandedCalendarMealKey=null;
 }else{
  calendarMonth=today?new Date(current.getFullYear(),current.getMonth(),1):new Date(calendarMonth.getFullYear(),calendarMonth.getMonth()+delta,1);
  // A média semanal volta a ancorar no novo mês (semana de hoje ou a primeira do mês).
  selectedNutritionWeek=null;
 }
 loadCalendar().catch(e=>status(e.message,"warn"));
}
function setPlanningCalendarView(view){
 if(planningColorSaving||view===planningCalendarView)return;
 if(view==="week"){
  const today=new Date(),anchor=selectedCalendarDay?new Date(selectedCalendarDay+"T12:00:00"):today.getFullYear()===calendarMonth.getFullYear()&&today.getMonth()===calendarMonth.getMonth()?today:calendarMonth;
  planningCalendarWeek=isoDay(weekStart(anchor));selectedNutritionWeek=planningCalendarWeek;
 }else{
  const anchor=new Date((selectedCalendarDay||planningCalendarWeek)+"T12:00:00");calendarMonth=new Date(anchor.getFullYear(),anchor.getMonth(),1);
 }
 planningCalendarView=view;loadCalendar().catch(e=>status(e.message,"warn"));
}
let dayWeightReferences={};
async function loadCalendar(){
  if(!model)return;
  const revision=++planningCalendarRevision,athleteId=model.athlete.id;
  const stillCurrent=()=>revision===planningCalendarRevision&&model?.athlete?.id===athleteId&&$("athlete").value===String(athleteId);
  const isWeek=planningCalendarView==="week";
  if(isWeek&&!planningCalendarWeek)planningCalendarWeek=isoDay(weekStart(new Date()));
  if(isWeek)selectedNutritionWeek=planningCalendarWeek;
  const first=isWeek?new Date(planningCalendarWeek+"T12:00:00"):new Date(calendarMonth.getFullYear(),calendarMonth.getMonth(),1);
  const last=isWeek?new Date(first):new Date(calendarMonth.getFullYear(),calendarMonth.getMonth()+1,0);
  if(isWeek)last.setDate(last.getDate()+6);
  await loadEditorFoodLibrary().catch(()=>null);
  if(!stillCurrent())return;
  const from=isoDay(first),to=isoDay(last);
  const [data,choices]=await Promise.all([
   request(matchBase()+"/calendar?start="+from+"&end="+to+"&include_food_plans=1&include_color_previews=1"),
   request(matchBase()+"/meal-options?start="+from+"&end="+to)
  ]);
  if(!stillCurrent())return;
  const menuData=await request(matchBase()+"/menus?start="+isoDay(first)+"&end="+isoDay(last));
  if(!stillCurrent())return;
  if(!selectedNutritionWeek){
    const today=new Date();
    const anchor=today.getFullYear()===first.getFullYear()&&today.getMonth()===first.getMonth()?today:first;
    selectedNutritionWeek=isoDay(weekStart(anchor));
  }
  // The weekly card is a permanent sibling of the calendar, day and events cards.
  const weekly=$("nutrition-weekly-summary");
  weekly.replaceChildren();
  const heading=document.createElement("h3");heading.textContent="Média semanal";weekly.appendChild(heading);
  const navigation=document.createElement("div");navigation.className="calendar-navigation tm-calendar-week-navigation";
  const previous=document.createElement("button");previous.type="button";previous.innerHTML='<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M14.5 6.5 9 12l5.5 5.5"/></svg>';previous.setAttribute("aria-label","Semana anterior");previous.title="Semana anterior";
  const next=document.createElement("button");next.type="button";next.innerHTML='<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M9.5 6.5 15 12l-5.5 5.5"/></svg>';next.setAttribute("aria-label","Semana seguinte");next.title="Semana seguinte";
  const todayButton=document.createElement("button");todayButton.type="button";todayButton.className="tm-calendar-today";todayButton.textContent="Hoje";
  todayButton.addEventListener("click",()=>{
   const todayWeek=isoDay(weekStart(new Date()));
   if(selectedNutritionWeek===todayWeek)return;
   selectedNutritionWeek=todayWeek;loadCalendar().catch(e=>status(e.message,"warn"));
  });
  // 20/12/2026: sem navegador de semanas aqui — a média segue o dia escolhido no calendário (ou a semana de hoje).
  const range=document.createElement("strong");navigation.append(range);weekly.appendChild(navigation);
  const monday=new Date(selectedNutritionWeek+"T12:00:00");
  const sunday=new Date(monday);sunday.setDate(monday.getDate()+6);
  range.textContent=monday.toLocaleDateString("pt-PT",{day:"2-digit",month:"short"})+" – "+sunday.toLocaleDateString("pt-PT",{day:"2-digit",month:"short",year:"numeric"});
  const step=delta=>{const date=new Date(monday);date.setDate(date.getDate()+delta);selectedNutritionWeek=isoDay(date);loadCalendar().catch(e=>status(e.message,"warn"));};
  previous.addEventListener("click",()=>step(-7));next.addEventListener("click",()=>step(7));
  const [weeklyData,weeklyRefs,weeklyChoices]=await Promise.all([isWeek?data:request(matchBase()+"/calendar?start="+isoDay(monday)+"&end="+isoDay(sunday)+"&include_food_plans=1"),request(matchBase()+"/reference-weights?start="+isoDay(monday)+"&end="+isoDay(sunday)),isWeek?choices:request(matchBase()+"/meal-options?start="+isoDay(monday)+"&end="+isoDay(sunday))]);
  if(!stillCurrent())return;
  calendarSupplementBase=data.supplements_base_by_day||{};
  calendarSupplementEffective=data.supplements_by_day||{};
  liveCalendarPlans=data.live_food_plans?.days||{};
  liveColorPreviews=data.live_food_plans?.color_previews||{};
  liveDatedColorPreviews=data.live_food_plans?.dated_color_previews??null;
  mealChoiceAssignments=choices;
  dayColorOverrides=colorOverrideLookup(data.meal_color_overrides);
  effectiveAdminColorsByDay=data.effective_colors||{};
  periByDay=Object.fromEntries(data.days.map(d=>[d.date,(data.peri_meals||[]).filter(p=>p.event_date===d.date)]));
  menuLookup=Object.fromEntries(menuData.menus.map(m=>[m.menu_date+"|"+m.meal,m]));
  dayWeightReferences={...(dayWeightReferences||{}),...(weeklyRefs.weights_by_date||{})};
  const liveByDay=weeklyData.live_food_plans?.days||{};
  const liveEntries=weeklyData.days.map(d=>liveByDay[d.date]).filter(Boolean);
  const fullDays=liveEntries.filter(x=>x.state==="complete").length;
  if(weeklyChoices.enabled&&(weeklyChoices.drafts||[]).length){
   const notice=document.createElement("small");notice.className="calendar-option-choice-summary";
   notice.textContent="Pré-visualização semanal: inclui escolhas ainda por publicar.";
   weekly.append(notice);
  }
  const complete=weeklyData.days.length===7&&fullDays===7;
  // Coverage still determines the validity of the average, but is not
  // displayed as a technical footer in the visual Backoffice.
  if(complete){
   const liveSums={kcal:0,protein_g:0,carbs_g:0,fat_g:0};
   for(const [index,day] of liveEntries.entries())for(const key of Object.keys(liveSums)){
    const value=effectiveLiveDayNutrition(weeklyData.days[index].date,day,weeklyChoices)[key];liveSums[key]=Number.isFinite(liveSums[key])&&Number.isFinite(value)?liveSums[key]+value:NaN;
   }
   const average=Object.fromEntries(Object.entries(liveSums).map(([key,value])=>[key,value/7]));
   const relativeMeans={};
   for(const key of Object.keys(liveSums)){
    const ratios=weeklyData.days.map((day,index)=>{
     const weight=Number(dayWeightReferences[day.date]?.weight_kg);
     const value=effectiveLiveDayNutrition(day.date,liveEntries[index],weeklyChoices)[key];
     return Number.isFinite(weight)&&weight>0&&value!=null?value/weight:null;
    });
    if(ratios.every(x=>x!==null))relativeMeans[key]=ratios.reduce((a,b)=>a+b,0)/7;
   }
   nutritionCards(weekly,average,null,relativeMeans);
  }else{
   const warning=document.createElement("p");warning.className="calendar-live-warning";
   warning.textContent="Média semanal indisponível: existem dias com planos em falta ou valores provisórios. Não são usados valores antigos.";
   weekly.append(warning);
  }
  // Eventos do período (jogos + eventos), também usados no dia selecionado (09/12/2026).
  calendarCombinedEvents=[
    ...(data.matches||[]).map(m=>({
      id:m.id,kind:"match",event_date:m.match_date,session:!m.match_time||m.match_time<"15:00"?"morning":"afternoon",
      title:"Jogo",match_time:m.match_time||"",opponent:m.opponent||"",venue:m.venue||"",
      pre_override:(data.match_peri_overrides||[]).find(x=>x.match_id===m.id&&x.phase==="pre")?.state||"auto",
      post_override:(data.match_peri_overrides||[]).find(x=>x.match_id===m.id&&x.phase==="post")?.state||"auto"
    })),
    ...(data.events||[])
  ];
  const days=$("calendar-days");days.replaceChildren();
  days.classList.toggle("has-planning-selection",!!(choices.enabled&&model?.athlete?.meal_option_selection_enabled));
  $("calendar-view-month").setAttribute("aria-pressed",String(!isWeek));$("calendar-view-week").setAttribute("aria-pressed",String(isWeek));
  $("calendar-month-card").dataset.planningView=isWeek?"week":"month";$("planning-week-grid").hidden=!isWeek;
  for(const [id,direction] of [["calendar-prev","anterior"],["calendar-next","seguinte"]]){$(id).title=(isWeek?"Semana ":"Mês ")+direction;$(id).setAttribute("aria-label",$(id).title);}
  $("calendar-events-period").textContent=isWeek?"Eventos da semana":"Eventos do mês";
  $("planning-choice-legend").hidden=!choices.enabled||!model?.athlete?.meal_option_selection_enabled||!data.days.some(d=>planningDaySummary(d).total);
  if(!$("planning-choice-legend").hidden)planningRenderLegend();
  if(isWeek){$("calendar-title").textContent=formatMenuWeek(first,last);renderPlanningWeek(data);}else{
  const monthLabel=first.toLocaleDateString("pt-PT",{month:"long",year:"numeric"});$("calendar-title").textContent=monthLabel.charAt(0).toLocaleUpperCase("pt-PT")+monthLabel.slice(1);
  for(let i=0;i<(first.getDay()+6)%7;i++){const empty=document.createElement("div");empty.className="calendar-empty";days.appendChild(empty);}
  const todayKey=isoDay(new Date());
  for(const day of data.days){
    const isToday=day.date===todayKey;
    const el=document.createElement("div");el.className="calendar-day"+(day.needs_review?" calendar-review":"")+(day.classification?"":" calendar-general-fallback")+(day.is_off?" calendar-off":"")+(isToday?" calendar-today":"");if(!day.classification&&!isToday){el.style.outline="1px dashed #a28a55";el.style.outlineOffset="-3px";}
    if(isToday)el.setAttribute("aria-current","date");
    const date=document.createElement("strong");date.textContent=Number(day.date.slice(-2));el.appendChild(date);
    const type=document.createElement("span");type.textContent=day.needs_review?"Rever":day.classification||"Por definir";
     if(!day.needs_review&&!day.classification){
      const prefix=document.createElement("span");prefix.className="calendar-fallback-prefix";prefix.textContent="Geral · ";type.prepend(prefix);
     }
     el.appendChild(type);
    type.classList.add("calendar-day-type");type.dataset.date=day.date;type._saved=[...type.childNodes].map(n=>n.cloneNode(true));
    if(day.needs_review){el.title=day.candidates.map(x=>x.match_date+": "+x.classification).join(" | ");}
    if(data.matches.some(m=>m.match_date===day.date)){el.classList.add("calendar-match");}
    const dayEvents=(data.events||[]).filter(e=>e.event_date===day.date&&e.kind!=="off");
    if(dayEvents.length){
      const chip=document.createElement("span");chip.className="calendar-event-mark";
      chip.textContent=dayEvents.map(e=>CALENDAR_EVENT_NAMES[e.kind]||e.title).join(" · ");
      chip.title=chip.textContent;el.append(chip);
    }
    const strip=document.createElement("div");strip.className="day-color-strip";
    for(const entry of mealColorsForDay(day)){
      const dot=document.createElement("i");
      dot.className="day-color-dot"+(entry.color?" meal-"+entry.color:"");
      dot.dataset.date=day.date;dot.dataset.meal=entry.meal;dot.dataset.savedColor=entry.color||"none";dot.dataset.modelColor=planningColorBase(day,entry.meal);
      dot.title=names[entry.meal]+": "+(entry.color?(colors[entry.color]||entry.color):"Sem cor atribuída");
      strip.appendChild(dot);
    }
    el.appendChild(strip);
    const count=planningCount(day);if(count)el.append(count);
    el.setAttribute("role","button");el.tabIndex=0;
    el.setAttribute("aria-label","Ver cores das refeições de "+day.date+(isToday?" · Hoje":"")+(day.classification?"":" · Geral aplicado automaticamente, dia por definir")+(count?" · "+count.title:""));
    el.dataset.date=day.date;
    if(calendarMulti.on&&calendarMulti.dates.has(day.date))el.classList.add("calendar-multi-selected");
    const selectDay=()=>{
      if(calendarMulti.on){calendarMultiToggleDate(day.date);return;}
      const wasSelected=selectedCalendarDay===day.date;
      selectedCalendarDay=wasSelected?null:day.date;
      $("calendar-new-date").value=day.date;
      if($("calendar-new-kind").value==="supplementation")renderCalendarSupplementChoices().catch(e=>status(e.message,"warn"));
      const chosenWeek=isoDay(weekStart(new Date(day.date+"T12:00:00")));
      if(!wasSelected&&selectedNutritionWeek!==chosenWeek){selectedNutritionWeek=chosenWeek;loadCalendar().catch(e=>status(e.message,"warn"));return;}
      for(const item of days.querySelectorAll(".calendar-day"))item.classList.remove("calendar-selected");
      const dayCard=$("calendar-day-card");
      if(wasSelected){renderDayPreview.optionsLayoutCleanup?.();renderDayPreview.optionsLayoutCleanup=null;planningColorPlaceBar();preview.hidden=true;preview.replaceChildren();dayCard.hidden=true;}
      else{el.classList.add("calendar-selected");dayCard.hidden=false;preview.hidden=false;renderDayPreview(day,preview);}
    };
    el.addEventListener("click",selectDay);
    el.addEventListener("keydown",event=>{if(event.key==="Enter"||event.key===" "){event.preventDefault();selectDay();}});
    if(selectedCalendarDay===day.date)el.classList.add("calendar-selected");
    days.appendChild(el);
  }
  }
  const preview=$("day-preview");
  const focused=data.days.find(d=>d.date===selectedCalendarDay);
  $("calendar-day-card").hidden=!focused;
  preview.hidden=!focused;
  if(focused){renderDayPreview(focused,preview);}else{renderDayPreview.optionsLayoutCleanup?.();renderDayPreview.optionsLayoutCleanup=null;planningColorPlaceBar();preview.replaceChildren();}
  const list=$("calendar-matches");list.replaceChildren();
  const combined=calendarCombinedEvents=[
    ...(data.matches||[]).map(m=>({
      id:m.id,kind:"match",event_date:m.match_date,session:!m.match_time||m.match_time<"15:00"?"morning":"afternoon",
      title:"Jogo",match_time:m.match_time||"",opponent:m.opponent||"",venue:m.venue||"",
      pre_override:(data.match_peri_overrides||[]).find(x=>x.match_id===m.id&&x.phase==="pre")?.state||"auto",
      post_override:(data.match_peri_overrides||[]).find(x=>x.match_id===m.id&&x.phase==="post")?.state||"auto"
    })),
    ...(data.events||[])
  ].sort((a,b)=>a.event_date.localeCompare(b.event_date)||(a.session===b.session?0:a.session==="morning"?-1:1));
  let monthEventCount=combined.length;
  for(const ev of combined)list.append(renderUnifiedEvent(ev));
  if(!monthEventCount){const empty=document.createElement("p");empty.className="hint";empty.textContent=isWeek?"Sem eventos nesta semana.":"Sem eventos neste mês.";list.append(empty);}
  $("calendar-month-count").textContent=monthEventCount+" evento"+(monthEventCount===1?"":"s");
  $("calendar-section").hidden=backofficeView!=="calendar";
  planningColorRefreshBar();planningColorRefreshGrid();
}
$("calendar-go-today").addEventListener("click",()=>navigatePlanningCalendar(0,true));
$("calendar-prev").addEventListener("click",()=>navigatePlanningCalendar(-1));
$("calendar-next").addEventListener("click",()=>navigatePlanningCalendar(1));
$("calendar-view-month").addEventListener("click",()=>setPlanningCalendarView("month"));
$("calendar-view-week").addEventListener("click",()=>setPlanningCalendarView("week"));

let selectedPlanId=null,selectedPlanMode="consult",planReviewAthleteId=null,planDraftReadRevision=0;
function resetPlanReviewForAthlete(athleteId){
 if(planReviewAthleteId===athleteId)return;
 planReviewAthleteId=athleteId;
 ++planDraftReadRevision;
 selectedPlanId=null;selectedPlanMode="consult";
 $("import-review").replaceChildren();
 $("publication-readiness").replaceChildren();
 $("import-list").replaceChildren();
 $("import-feedback").textContent="";
 const history=$("plan-publication-history");
 if(history)history.replaceChildren();
}
async function loadPlanDrafts(){
 if(!model)return;
 const athleteId=model.athlete.id;
 const stillOnAthlete=()=>planReviewAthleteId===athleteId&&$("athlete").value===athleteId&&model?.athlete?.id===athleteId;
 if(!stillOnAthlete())return;
 const revision=++planDraftReadRevision;
 const stillCurrent=()=>revision===planDraftReadRevision&&stillOnAthlete();
 const path="/api/v2/athletes/"+encodeURIComponent(athleteId);
 const data=await request(path+"/plan-imports");
 if(!stillCurrent())return;
 const readiness=await request(path+"/plan-imports/publication-status");
 if(!stillCurrent())return;
 const mealData=await request(path+"/plan-imports/meal-options");
 if(!stillCurrent())return;
 const historyData=await request(path+"/plan-imports/publication-history");
 if(!stillCurrent())return;
 validatedPlansByColor=Object.fromEntries(readiness.colors.map(entry=>[entry.color,entry.validated_count>0]));
 mealOptionsByColor=mealData.options_by_color;
 const panel=$("publication-readiness");panel.replaceChildren();
  const title=document.createElement("h3");title.textContent="Planos alimentares";panel.appendChild(title);
  const list=$("import-list");list.replaceChildren();
  const drafts=data.drafts||[];
  for(const entry of readiness.colors){
    const latest=drafts.filter(d=>d.color===entry.color).sort((a,b)=>(b.created_at||0)-(a.created_at||0))[0];
    const row=document.createElement("div");row.className="plan-simple-row";
    const dot=document.createElement("span");dot.className="plan-simple-dot meal-"+entry.color;row.appendChild(dot);
    const info=document.createElement("div");info.className="plan-simple-info";
    const name=document.createElement("strong");name.textContent=colors[entry.color]||entry.color;
    const state=document.createElement("small");
    state.textContent=entry.publication?"Publicado":latest?(latest.status==="validated"?"Validado · por publicar":"Em revisão"):"Sem plano";state.classList.toggle("is-published",Boolean(entry.publication));
    info.append(name,state);row.appendChild(info);
    if(latest){
      row.classList.add("plan-selectable");row.tabIndex=0;row.setAttribute("role","button");
      row.setAttribute("aria-expanded",selectedPlanId===latest.id?"true":"false");
      const toggle=async()=>{
        if(!stillOnAthlete())return;
        if(selectedPlanId===latest.id){selectedPlanId=null;selectedPlanMode="consult";$("import-review").replaceChildren();await loadPlanDrafts();return;}
        try{
          const result=await request(path+"/plan-imports/"+encodeURIComponent(latest.id));
          if(!stillOnAthlete())return;
          selectedPlanId=latest.id;selectedPlanMode="consult";showImportedDraft(result.draft);await loadPlanDrafts();
        }catch(e){if(stillOnAthlete())$("import-feedback").textContent="Erro ao abrir plano: "+e.message;}
      };
      row.addEventListener("click",toggle);
      row.addEventListener("keydown",e=>{if(e.key==="Enter"||e.key===" "){e.preventDefault();toggle();}});
      const chevron=document.createElement("span");chevron.className="plan-row-chevron";chevron.textContent=selectedPlanId===latest.id?"⌄":"›";row.appendChild(chevron);
    }
    const assigned=[...new Set(model.classifications.flatMap(cls=>model.meals.filter(meal=>cls.meals[meal]===entry.color)))];
    const missing=entry.validated_count?assigned.filter(meal=>!averageMealNutrition(mealOptionsByColor[entry.color]?.[meal]||[])):[];
    if(missing.length){
      const warning=document.createElement("p");warning.className="plan-simple-warning";
      warning.textContent="Rever opções de: "+missing.map(meal=>names[meal]).join(", ");row.appendChild(warning);
    }
    if(selectedPlanId===latest?.id){row.classList.add("plan-active-row");row.classList.add("plan-active-"+entry.color);}
    panel.appendChild(row);
  }
  let history=$("plan-publication-history");
  if(!history){history=document.createElement("details");history.id="plan-publication-history";history.className="import-validation-progress";$("publication-readiness").insertAdjacentElement("afterend",history);}
  history.replaceChildren();
  const heading=document.createElement("summary");heading.textContent="Histórico de publicações ("+historyData.history.length+")";history.appendChild(heading);
  for(const item of historyData.history){
    const line=document.createElement("p");line.textContent=(colors[item.color]||item.color)+" · "+new Date(item.published_at*1000).toLocaleString("pt-PT")+" · "+(item.replaced_at?"Substituído":"Ativo");history.appendChild(line);
  }
  list.hidden=true;
  const current=$("import-review");
  if(!drafts.length)current.replaceChildren();

}
let planPendingSaves=[];
const periUnchangedCopies=new Set();
function coloredNutrition(values){
  const out=document.createElement("span");out.className="nutrient-colors";
  for(const [key,prefix,klass] of [["kcal","","nutrient-kcal"],["protein_g","P ","nutrient-protein"],["carbs_g","HC ","nutrient-carbs"],["fat_g","G ","nutrient-fat"]]){
    const span=document.createElement("span");span.className=klass;
    span.textContent=prefix+(values?.[key]??"—")+(key==="kcal"?" kcal":" g");out.appendChild(span);
  }
  return out;
}
function renderPlayerPlanPreview(draft,host){
  host.replaceChildren();
  const intro=document.createElement("p");intro.className="hint";intro.textContent="Simulação administrativa da consulta pelo jogador · Não publicado";host.appendChild(intro);
  const byMeal=new Map();
  for(const group of draft.extracted.groups)for(const meal of group.meals||[]){
    if(!byMeal.has(meal))byMeal.set(meal,[]);
    byMeal.get(meal).push(...group.options);
  }
  for(const meal of model.meals){
    const options=byMeal.get(meal)||[];
    if(!options.length)continue;
    const section=document.createElement("section");section.className="player-plan-meal";
    const title=document.createElement("h4");title.textContent=names[meal];section.appendChild(title);
    for(const [index,option] of options.entries()){
      const details=document.createElement("details");details.className="import-option";
      const summary=document.createElement("summary");summary.textContent="Opção "+(option.number||index+1)+(option.title?" · "+option.title:"");details.appendChild(summary);
      for(const item of option.items||[]){
        if(item.kind==="title")continue;
        const line=document.createElement("p");line.className="player-plan-food";
        line.textContent=item.kind==="food"?(item.quantity+" · "+item.name):(item.text||"");details.appendChild(line);
      }
      section.appendChild(details);
    }
    host.appendChild(section);
  }
}
function showImportedDraft(draft){
  const root=$("import-review");root.replaceChildren();
  const header=document.createElement("div");header.className="plan-detail-header";
  const h=document.createElement("h3");const dot=document.createElement("span");dot.className="plan-simple-dot meal-"+draft.color;h.append(dot,document.createTextNode(colors[draft.color]||draft.color));header.appendChild(h);
  header.classList.add("plan-action-header");root.appendChild(header);
  const edit=document.createElement("button");edit.type="button";edit.textContent=selectedPlanMode==="edit"?"Validar":"Editar";
  edit.addEventListener("click",async()=>{
    edit.disabled=true;
    try{
      if(selectedPlanMode==="consult"){
        if(draft.status==="validated"){
          const result=await request(matchBase()+"/plan-imports/"+encodeURIComponent(draft.id)+"/review-status",{method:"POST",body:JSON.stringify({action:"reopen"})});
          draft.status=result.status;
        }
        selectedPlanMode="edit";
      }else{
        await Promise.all(planPendingSaves);
        const result=await request(matchBase()+"/plan-imports/"+encodeURIComponent(draft.id)+"/review-status",{method:"POST",body:JSON.stringify({action:"approve"})});
        draft.status=result.status;selectedPlanMode="consult";
        await loadPlanDrafts();
      }
      showImportedDraft(draft);await loadPlanDrafts();
    }catch(e){status("Não foi possível concluir: "+e.message,"warn");}finally{edit.disabled=false;}
  });
  if(selectedPlanMode==="consult")header.appendChild(edit);
  if(selectedPlanMode==="consult"&&draft.status==="validated"){
    const publish=document.createElement("button");publish.type="button";publish.textContent="Publicar";publish.className="plan-publish-action is-pending";header.appendChild(publish);
    publish.onclick=async()=>{
      if(!window.confirm("Publicar o plano "+(colors[draft.color]||draft.color)+" apenas para "+model.athlete.name+"? Esta ação cria uma versão publicada e substitui a anterior desta cor."))return;
      publish.disabled=true;
      try{
        await request(matchBase()+"/plan-imports/"+encodeURIComponent(draft.id)+"/publish",{method:"POST",body:JSON.stringify({confirmation:"PUBLICAR",athlete_id:model.athlete.id})});
        status("Plano publicado com sucesso.","success");
        await loadPlanDrafts();
      }catch(e){status("Erro ao publicar: "+e.message,"warn");}finally{publish.disabled=false;}
    };
  }
  if(selectedPlanMode==="edit"){
    const indicator=document.createElement("small");indicator.textContent="Alterações guardadas automaticamente · validação pendente";header.appendChild(indicator);
  }
  draft.extracted.groups.forEach((group,groupIndex)=>{
    const groupTitle=document.createElement("div");groupTitle.className="plan-group-title";
    const heading=document.createElement("h3");heading.textContent=group.heading||"Refeição";groupTitle.appendChild(heading);
    if(selectedPlanMode==="edit"){
      const mapping=document.createElement("div");mapping.className="plan-meal-mapping";
      for(const meal of model.meals){
        const label=document.createElement("label");const check=document.createElement("input");check.type="checkbox";check.checked=group.meals.includes(meal);label.append(check,document.createTextNode(" "+names[meal]));mapping.appendChild(label);
        check.addEventListener("change",async()=>{
          const choices=[...mapping.querySelectorAll("label")].filter(l=>l.querySelector("input").checked).map(l=>model.meals[[...mapping.children].indexOf(l)]);
          try{await request(matchBase()+"/plan-imports/"+encodeURIComponent(draft.id)+"/group-meals",{method:"PUT",body:JSON.stringify({group_index:groupIndex,meals:choices})});group.meals=choices;status("Correspondência das refeições atualizada.","success");}
          catch(e){check.checked=!check.checked;status("Erro na correspondência: "+e.message,"warn");}
        });
      }
      groupTitle.appendChild(mapping);
    }else{const mapping=document.createElement("small");mapping.textContent=group.meals.map(m=>names[m]).join(" / ");groupTitle.appendChild(mapping);}
    root.appendChild(groupTitle);
    group.options.forEach((option,optionIndex)=>{
      const details=document.createElement("details");details.className="import-option";
      const summary=document.createElement("summary");summary.className="plan-option-summary";
      const name=document.createElement("span");name.className="plan-option-name";name.textContent="Opção "+option.number+(option.title?" · "+option.title:"");
      const nutrients=document.createElement("span");nutrients.className="plan-option-nutrition";
      if(option.totals)nutrients.appendChild(coloredNutrition(option.totals));else nutrients.textContent="Valores por confirmar";
      summary.append(name,nutrients);details.appendChild(summary);

      for(const item of option.items||[]){
        if(item.kind==="title")continue;
        const line=document.createElement("div");line.className="import-structured-line";
        const name=document.createElement("span");
        name.textContent=item.kind==="food"?item.quantity+" · "+item.name:item.text;
        if(item.kind==="instruction"||item.kind==="note")name.textContent="Nota: "+item.text;
        line.appendChild(name);
        if(item.nutrients){
          const nutrient=document.createElement("span");nutrient.className="import-nutrients";
          nutrient.appendChild(coloredNutrition(item.nutrients));
          line.appendChild(nutrient);
        }
        if(item.needs_review){const note=document.createElement("small");note.textContent="Verificar";line.appendChild(note);}
        details.appendChild(line);
      }
      if(selectedPlanMode==="edit")details.addEventListener("toggle",()=>{if(details.open&&!details.querySelector(".option-editor"))showOptionEditor(draft,groupIndex,optionIndex,details);});
      root.appendChild(details);
    });
  });
  if(selectedPlanMode==="edit"){edit.classList.add("plan-validate-action");const footer=document.createElement("div");footer.className="plan-editor-footer";footer.append(edit);root.append(footer);}
}

// Synchronize visual and submitted order without rebuilding editable fields.
function movePlanEditorLine(edits,edit,direction){
 if(direction!==-1&&direction!==1)return false;
 const from=edits.indexOf(edit),to=from+direction;
 if(from<0||to<0||to>=edits.length)return false;
 const neighbour=edits[to];
 if(direction<0)neighbour.box.before(edit.box);else neighbour.box.after(edit.box);
 edits.splice(from,1);edits.splice(to,0,edit);
 return true;
}
function insertPlanEditorLine(edits,afterEdit,edit){
 const index=edits.indexOf(afterEdit);
 if(index<0)return false;
 afterEdit.box.after(edit.box);
 edits.splice(index+1,0,edit);
 return true;
}
function showOptionEditor(draft,groupIndex,optionIndex,details){
  const option=draft.extracted.groups[groupIndex].options[optionIndex];
  const existing=details.querySelector(".option-editor");if(existing){existing.remove();return;}
  const form=document.createElement("div");form.className="option-editor";
  const removeOption=document.createElement("button");removeOption.type="button";
  removeOption.className="option-delete-complete";removeOption.textContent="Eliminar opção";
  removeOption.setAttribute("aria-label","Eliminar opção "+option.number);
  removeOption.onclick=async()=>{
    if(!window.confirm("Eliminar a Opção "+option.number+" e todas as suas linhas deste rascunho? As restantes opções serão preservadas. Os planos publicados não são alterados."))return;
    removeOption.disabled=true;feedback.textContent="A eliminar opção…";
    try{
      await Promise.all(planPendingSaves);
      if(selectedPlanId!==draft.id||selectedPlanMode!=="edit"||model?.athlete?.id!==planReviewAthleteId)throw Error("O plano selecionado mudou.");
      const result=await request(matchBase()+"/plan-imports/"+encodeURIComponent(draft.id),{
        method:"DELETE",body:JSON.stringify({group_index:groupIndex,option_index:optionIndex})
      });
      showImportedDraft(result.draft);await loadPlanDrafts();
      $("import-feedback").textContent="Opção eliminada do rascunho. Publicações anteriores preservadas.";
    }catch(error){feedback.textContent="Erro ao eliminar opção: "+error.message;removeOption.disabled=false;}
  };
  const field=(label,value,parent=form)=>{
    const wrap=document.createElement("label");wrap.textContent=label;
    const input=document.createElement("input");input.value=value||"";wrap.appendChild(input);parent.appendChild(wrap);return input;
  };
  const title=field("Título / descrição",option.title||((option.items||[]).find(i=>i.kind==="title")||{}).text||"");
  const totals={};
  for(const [key,label] of [["kcal","kcal"],["protein_g","Proteína (g)"],["carbs_g","HC (g)"],["fat_g","Gordura (g)"]]){
    totals[key]=field("Total · "+label,option.totals?.[key]||"");
  }
  const edits=[];
  let addLine=null;
  const syncLineOrder=()=>{
    edits.forEach((edit,index)=>{
      const label="linha "+(index+1);
      edit.legend.textContent="Linha "+(index+1);
      edit.up.disabled=index===0;
      edit.down.disabled=index===edits.length-1;
      edit.up.setAttribute("aria-label","Mover "+label+" para cima");
      edit.down.setAttribute("aria-label","Mover "+label+" para baixo");
      edit.insert.setAttribute("aria-label","Inserir linha abaixo da "+label);
      edit.remove.setAttribute("aria-label","Remover "+label);
    });
  };
  const moveLine=(edit,direction)=>{
    if(!movePlanEditorLine(edits,edit,direction))return;
    syncLineOrder();
    persist();
  };
  const addPlanLine=(item,afterEdit=null)=>{
    const box=document.createElement("fieldset");box.className="meal-line-editor";
    const legend=document.createElement("legend");legend.textContent="Linha";box.appendChild(legend);
    const controls=document.createElement("div");controls.className="meal-line-order-controls";
    const tool=(text,klass,title)=>{
      const button=document.createElement("button");button.type="button";button.className=klass;
      button.textContent=text;button.title=title;return button;
    };
    const up=tool("↑","meal-line-move","Mover linha para cima");
    const down=tool("↓","meal-line-move","Mover linha para baixo");
    const insert=tool("+ Inserir abaixo","meal-line-insert","Inserir linha abaixo desta linha");
    controls.append(up,down,insert);box.append(controls);
    const type=document.createElement("select");
    for(const [value,label] of [["food","Alimento"],["note","Nota"],["collapsible_note","Nota colapsável"]]){
      const el=document.createElement("option");el.value=value;el.textContent=label;type.appendChild(el);
    }
    type.value=item.kind==="food"?"food":item.kind==="collapsible_note"?"collapsible_note":"note";const typeLabel=document.createElement("label");typeLabel.textContent="Tipo de linha";typeLabel.className="meal-line-kind";typeLabel.append(type);box.appendChild(typeLabel);
    const noteTitle=field("Título (opcional)",item.kind==="collapsible_note"?(item.title||""):"",box);
    const foodRow=document.createElement("div");foodRow.className="meal-food-row";box.append(foodRow);
    const quantity=field("Quantidade",item.quantity||"",foodRow);
    const name=field("Alimento / texto",item.kind==="food"?item.name:item.text,foodRow);
    const noteDescription=document.createElement("label");noteDescription.className="meal-note-description";noteDescription.textContent="Descrição";const noteTextarea=document.createElement("textarea");noteTextarea.rows=4;noteTextarea.maxLength=4000;noteTextarea.value=item.kind==="collapsible_note"?(item.text||""):"";noteDescription.append(noteTextarea);box.append(noteDescription);
    const nutrientRow=document.createElement("div");nutrientRow.className="meal-nutrient-row";box.append(nutrientRow);
    const nutrients={};
    for(const [key,label] of [["kcal","kcal"],["protein_g","P"],["carbs_g","HC"],["fat_g","G"]]){
      nutrients[key]=field(label,item.nutrients?.[key]||"",nutrientRow);
      nutrients[key].parentElement.classList.add("nutrient-"+key);
    }
    const updateFields=()=>{
      const kind=type.value;
      box.dataset.lineKind=kind;
      noteTitle.parentElement.style.display=kind==="collapsible_note"?"":"none";
      name.parentElement.firstChild.textContent=kind==="food"?"Alimento":"Texto da nota";
      foodRow.style.display=kind==="collapsible_note"?"none":"";
      noteDescription.style.display=kind==="collapsible_note"?"":"none";
      nutrientRow.style.display=kind==="food"?"":"none";
      quantity.parentElement.style.display=kind==="food"?"":"none";
      for(const input of Object.values(nutrients))input.parentElement.style.display=kind==="food"?"":"none";
    };
    type.addEventListener("change",updateFields);updateFields();
    const remove=document.createElement("button");remove.type="button";remove.className="option-remove-line";remove.innerHTML='<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4.5 6.5h15M9.5 6.5V5a1 1 0 0 1 1-1h3a1 1 0 0 1 1 1v1.5M6.5 6.5l.8 12a1.5 1.5 0 0 0 1.5 1.4h6.4a1.5 1.5 0 0 0 1.5-1.4l.8-12M10 10.5v6M14 10.5v6"/></svg>';remove.title="Remover linha";remove.setAttribute("aria-label","Remover linha");
    box.appendChild(remove);
    const edit={type,name,noteTitle,noteTextarea,quantity,nutrients,box,legend,up,down,insert,remove};
    if(afterEdit){
      if(!insertPlanEditorLine(edits,afterEdit,edit))return;
    }else{
      edits.push(edit);
      if(addLine)form.insertBefore(box,addLine);else form.appendChild(box);
    }
    up.onclick=()=>moveLine(edit,-1);
    down.onclick=()=>moveLine(edit,1);
    insert.onclick=()=>addPlanLine({kind:"note",text:""},edit);
    remove.onclick=()=>{
      const index=edits.indexOf(edit);if(index<0)return;
      edits.splice(index,1);box.remove();syncLineOrder();persist();
    };
    syncLineOrder();
  };
  (option.items||[]).filter(item=>item.kind!=="title").forEach(item=>addPlanLine(item));
  addLine=document.createElement("button");addLine.type="button";addLine.textContent="+ Adicionar linha";addLine.classList.add("tm-action-inline-add");
  addLine.onclick=()=>addPlanLine({kind:"note",text:""});form.appendChild(addLine);
  const feedback=document.createElement("p");feedback.className="hint";feedback.textContent="As alterações são guardadas automaticamente ao sair de cada campo.";form.appendChild(feedback);
  let saveChain=Promise.resolve();
  const persist=()=>{
    const entries=edits.map(edit=>{
      const kind=edit.type.value;
      const nutrients=Object.fromEntries(Object.entries(edit.nutrients).map(([key,input])=>[key,input.value.trim()]));
      return {kind,text:kind==="collapsible_note"?edit.noteTextarea.value:edit.name.value.trim(),name:kind==="food"?edit.name.value.trim():"",quantity:kind==="food"?edit.quantity.value.trim():"",nutrients:kind==="food"&&Object.values(nutrients).some(Boolean)?nutrients:null,...(kind==="collapsible_note"?{title:edit.noteTitle.value.trim()}:{})};
    });
    const totalValues=Object.fromEntries(Object.entries(totals).map(([key,input])=>[key,input.value.trim()]));
    const payload={group_index:groupIndex,option_index:optionIndex,option:{title:title.value.trim(),totals:Object.values(totalValues).some(Boolean)?totalValues:null,items:entries,reviewed:Boolean(option.reviewed)}};
    feedback.textContent="A guardar alterações…";
    saveChain=saveChain.catch(()=>{}).then(async()=>{
      const response=await request(matchBase()+"/plan-imports/"+encodeURIComponent(draft.id),{method:"PUT",body:JSON.stringify(payload)});
      option.items=response.option.items;option.title=response.option.title;option.totals=response.option.totals;option.reviewed=response.option.reviewed;
      feedback.textContent="Alterações guardadas automaticamente.";
    }).catch(e=>{feedback.textContent="Erro ao guardar: "+e.message;throw e;});
    const pending=saveChain;planPendingSaves.push(pending);
    pending.finally(()=>{planPendingSaves=planPendingSaves.filter(p=>p!==pending);}).catch(()=>{});
  };
  form.addEventListener("change",event=>{if(event.target.matches("input,select,textarea"))persist();});
  form.appendChild(removeOption);
  details.appendChild(form);
}
$("import-submit").addEventListener("click",async()=>{
  if(!model)return;
  const file=$("import-pdf").files[0];
  if(!file||!file.name.toLowerCase().endsWith(".pdf")||file.size>3*1024*1024){$("import-feedback").textContent="Seleciona um PDF válido até 3 MB.";return;}
  const button=$("import-submit");button.disabled=true;$("import-feedback").textContent="A analisar o PDF…";
  try{
    const bytes=new Uint8Array(await file.arrayBuffer());let binary="";
    for(let i=0;i<bytes.length;i+=8192)binary+=String.fromCharCode(...bytes.subarray(i,i+8192));
    const result=await request(matchBase()+"/plan-imports",{method:"POST",body:JSON.stringify({color:$("import-color").value,filename:file.name,pdf_base64:btoa(binary)})});
    $("import-feedback").textContent="Rascunho guardado. Rever a extração antes de qualquer futura publicação.";
    showImportedDraft(result.draft);await loadPlanDrafts();
  }catch(e){$("import-feedback").textContent="Erro na importação: "+e.message;}
  finally{button.disabled=false;}
});

async function photoAsWebp(file){
  if(!file||file.size>12000000)throw Error("Seleciona uma fotografia PNG, JPG ou WebP até 12 MB.");
  const bytes=new Uint8Array(await file.arrayBuffer());let binary="";
  for(let i=0;i<bytes.length;i+=8192)binary+=String.fromCharCode(...bytes.subarray(i,i+8192));
  return btoa(binary);
}
function refreshDishCategories(){
  const select=$("new-dish-category");const previous=select.value;
  select.replaceChildren();
  const empty=document.createElement("option");empty.value="";empty.textContent="Selecionar categoria";select.appendChild(empty);
  for(const name of [...new Set([...dishTableCategories,...dishLibrary.map(d=>d.category)].filter(Boolean))].sort((a,b)=>a.localeCompare(b,"pt"))){
    const option=document.createElement("option");option.value=name;option.textContent=name;select.appendChild(option);
  }
  select.value=previous;
}
async function uploadDishPhoto(file,fields){
  const image=await photoAsWebp(file);
  return request("/api/v2/dishes/photo",{method:"POST",body:JSON.stringify({...fields,image})});
}
let dishRecipeChoices=[],dishRecipeLinks={},dishTableRows=[],dishTableCategories=[],dishTablePage=1,dishTablePages=1,dishTableTotal=0,dishTableRevision=0,dishSearchTimer=null,dishRecipeChoicesLoaded=false;
async function ensureDishRecipeChoices(){
 if(dishRecipeChoicesLoaded)return;
 const data=await request("/api/v2/recipes");
 dishRecipeChoices=data.recipes||[];
 dishRecipeChoicesLoaded=true;
}
function dishTableUrl(page){
 const qs=new URLSearchParams({paged:"1",page:String(page)});
 const search=$("dish-search").value.trim();
 const category=$("dish-category-filter").value;
 if(search)qs.set("q",search);
 if(category)qs.set("category",category);
 return "/api/v2/dishes?"+qs.toString();
}
async function fetchDishPage(page=1){
 const revision=++dishTableRevision;
 const result=await request(dishTableUrl(page));
 if(revision!==dishTableRevision)return;
 dishTableRows=result.dishes||[];
 dishTableCategories=result.categories||[];
 dishTablePage=result.page||1;
 dishTablePages=result.pages||1;
 dishTableTotal=result.total||0;
 renderDishEditor();
 refreshDishCategories();
}
async function loadDishLibrary(){
 const links=await request("/api/v2/dishes/recipe-links");
 dishRecipeLinks=links.links||{};
 dishRecipeChoices=[];dishRecipeChoicesLoaded=false;
 await fetchDishPage(dishTablePage);
}
window.tmLoadDishLibrary=loadDishLibrary;
function setDishAddPanel(open){
 const panel=$("dish-add-panel"),toggle=$("dish-add-toggle");
 const backdrop=$("dish-add-backdrop");
 if(backdrop)backdrop.hidden=!open;
 panel.hidden=!open;
 toggle.setAttribute("aria-expanded",String(open));
 // Abrir o modal sem selecionar campos nem invocar o teclado mobile.
 if(open)document.activeElement?.blur?.();
}
$("dish-add-toggle").addEventListener("click",()=>setDishAddPanel($("dish-add-panel").hidden));
$("dish-add-backdrop")?.addEventListener("click",()=>setDishAddPanel(false));
$("dish-add-close")?.addEventListener("click",()=>setDishAddPanel(false));
document.addEventListener("keydown",event=>{if(event.key==="Escape"&&!$("dish-add-panel").hidden)setDishAddPanel(false);});
$("dish-add-cancel").addEventListener("click",()=>{
 for(const id of ["new-dish-pt","new-dish-en","new-dish-photo"])$(id).value="";
 $("new-dish-category").value="";
 $("dish-new-feedback").textContent="";
 $("dish-photo-file-name").textContent="Arraste uma imagem ou clique para selecionar";
 setDishAddPanel(false);
});
$("new-dish-photo").addEventListener("change",()=>{
 const file=$("new-dish-photo").files?.[0];
 $("dish-photo-file-name").textContent=file?file.name:"Arraste uma imagem ou clique para selecionar";
});
const dishDrop=$("dish-photo-dropzone");
for(const type of ["dragenter","dragover"])dishDrop.addEventListener(type,event=>{event.preventDefault();dishDrop.classList.add("is-dragging");});
for(const type of ["dragleave","drop"])dishDrop.addEventListener(type,event=>{event.preventDefault();dishDrop.classList.remove("is-dragging");});
dishDrop.addEventListener("drop",event=>{
 const file=event.dataTransfer?.files?.[0];
 if(!file)return;
 if(!file.type.startsWith("image/")){$("dish-new-feedback").textContent="Seleciona uma fotografia válida.";return;}
 const input=$("new-dish-photo");
 try{const transfer=new DataTransfer();transfer.items.add(file);input.files=transfer.files;input.dispatchEvent(new Event("change",{bubbles:true}));}
 catch(_error){$("dish-new-feedback").textContent="Não foi possível anexar a imagem; seleciona o ficheiro."; }
});

$("create-dish").addEventListener("click",async()=>{
 const button=$("create-dish"),feedback=$("dish-new-feedback");
 const name_pt=$("new-dish-pt").value.trim(),name_en=$("new-dish-en").value.trim(),category=$("new-dish-category").value.trim(),photo=$("new-dish-photo").files[0];
 if(!name_pt||!category||!photo){feedback.textContent="Indica nome português, categoria e fotografia.";return;}
 button.disabled=true;feedback.textContent="A guardar prato…";
 try{
  await uploadDishPhoto(photo,{name_pt,name_en,category});
  feedback.textContent="Prato adicionado à biblioteca.";
  $("new-dish-pt").value="";$("new-dish-en").value="";$("new-dish-category").value="";$("new-dish-photo").value="";
  $("dish-photo-file-name").textContent="Arraste uma imagem ou clique para selecionar";
  await loadDishLibrary();
  setDishAddPanel(false);
 }catch(e){feedback.textContent="Erro: "+e.message;}finally{button.disabled=false;}
});
const normalizedDishText=value=>String(value||"").normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLocaleLowerCase("pt-PT");
function refreshDishTableCategories(){
 const select=$("dish-category-filter");
 if(!select)return;
 const previous=select.value;
 select.replaceChildren();
 const all=document.createElement("option");all.value="";all.textContent="Todas as categorias";select.append(all);
 for(const name of [...new Set([...dishTableCategories,...dishLibrary.map(d=>d.category)].filter(Boolean))].sort((a,b)=>a.localeCompare(b,"pt"))){
  const option=document.createElement("option");option.value=name;option.textContent=name;select.append(option);
 }
 select.value=[...select.options].some(o=>o.value===previous)?previous:"";
}
// Palette families mirror Recipes: related culinary categories retain related hues.
function dishCategoryTone(value){
 const name=normalizedDishText(value).trim();
 if(!name)return "slate";
 if(/carne branca|frango|peru|aves/.test(name))return "rose";
 if(/carne vermelha|vaca|vitela|porco|borrego/.test(name))return "red";
 if(/peixe magro|peixe branco/.test(name))return "teal";
 if(/peixe gordo|peixe azul/.test(name))return "blue";
 if(/camarao|marisco|crustaceo/.test(name))return "indigo";
 if(/polvo|lula|cefalopode/.test(name))return "violet";
 if(/peixe/.test(name))return "cyan";
 if(/ovo/.test(name))return "amber";
 if(/sopa|creme/.test(name))return "mint";
 if(/vegetal|vegetar|legume/.test(name))return "violet";
 if(/panqueca|bolo|sobremesa|doce/.test(name))return "violet";
 if(/pao|cereal|arroz|massa|batata|acompanhamento/.test(name))return "orange";
 if(/aveia|papa|pequeno almoco/.test(name))return "orange";
 if(/molho/.test(name))return "lime";
 const tones=["mint","cyan","orange","lime","teal","amber","blue","violet"];
 let hash=0;for(let i=0;i<name.length;i++)hash=(hash*31+name.charCodeAt(i))>>>0;
 return tones[hash%tones.length];
}
function renderDishEditor(){
 const host=$("dish-editor-list");if(!host)return;
 const search=$("dish-search"),category=$("dish-category-filter");
 const parking=$("dish-filter-parking");
 if(!search||!category||!parking)return;
 const hadSearchFocus=document.activeElement===search;
 const cursor=hadSearchFocus?search.selectionStart:null;
 const hadCategoryFocus=document.activeElement===category;
 // Move the complete fields to the temporary parking area, rather than their
 // inner inputs. Otherwise every redraw leaves two empty caption cards behind.
 for(const input of [category,search]){
  const parent=input.closest(".tm-dish-filter-field");
  if(parent)parking.append(parent);else parking.append(input);
 }
 host.replaceChildren();
 refreshDishTableCategories();
 const externalFilters=$("dish-outside-filters");
 if(externalFilters){
  // Defensive cleanup for previously stranded caption wrappers.
  for(const stale of externalFilters.querySelectorAll(".tm-dish-filter-field"))if(!stale.querySelector("input,select"))stale.remove();
  for(const [input,caption] of [[category,"Categoria"],[search,"Pesquisar"]]){
   let field=input.closest(".tm-dish-filter-field");
   if(!field){
    field=document.createElement("label");field.className="tm-dish-filter-field";
    const title=document.createElement("span");title.textContent=caption;
    field.append(title,input);
   }
   externalFilters.append(field);
  }
 }
 const query=normalizedDishText($("dish-search").value).trim();
 const filter=$("dish-category-filter")?.value||"";
 const matches=dishTableRows;
 const wrap=document.createElement("div");wrap.className="dish-table-scroll";
 const table=document.createElement("table");table.className="dish-library-table";
 const thead=document.createElement("thead"),head=document.createElement("tr");head.className="dish-table-filter-row";
 const categoryHeading=document.createElement("th");categoryHeading.textContent="Categoria";
 const photoHeading=document.createElement("th");photoHeading.textContent="Foto";
 const dishHeading=document.createElement("th");dishHeading.textContent="Prato";
 const englishHeading=document.createElement("th");englishHeading.textContent="Nome inglês";
 const actionsHeading=document.createElement("th");actionsHeading.setAttribute("aria-label","Controlos de edição e eliminação");
 head.append(categoryHeading,photoHeading,dishHeading,englishHeading,actionsHeading);
 thead.append(head);table.append(thead);
 const tbody=document.createElement("tbody");
 const mobileCards=document.createElement("div");mobileCards.className="dish-mobile-cards";
 if(!matches.length){
  const tr=document.createElement("tr"),td=document.createElement("td");
  td.colSpan=5;td.className="dish-table-empty";
  td.textContent=dishTableTotal?"Nenhum prato corresponde à pesquisa.":"Ainda não existem pratos na biblioteca.";
  tr.append(td);tbody.append(tr);
  const emptyMobile=document.createElement("p");emptyMobile.className="dish-mobile-empty";emptyMobile.textContent=td.textContent;mobileCards.append(emptyMobile);
 }
 for(const dish of matches){
  /* Only transparentize near-black matte that is connected to the outside edge.
   Does not change stored dish photos or any internal pixels of the plate. */
function tidyDishThumbnailMatte(img){
 if(img.dataset.matteChecked)return;
 img.dataset.matteChecked="1";
 if(!img.naturalWidth||!img.naturalHeight)return;
 try{
  const canvas=document.createElement("canvas");
  canvas.width=img.naturalWidth;canvas.height=img.naturalHeight;
  const ctx=canvas.getContext("2d",{willReadFrequently:true});if(!ctx)return;
  ctx.drawImage(img,0,0);
  const frame=ctx.getImageData(0,0,canvas.width,canvas.height);
  const a=frame.data,w=canvas.width,h=canvas.height,n=w*h;
  const nearBlack=i=>{const p=i*4;return a[p+3]>235&&a[p]<34&&a[p+1]<34&&a[p+2]<34;};
  let corners=0;for(const i of [0,w-1,(h-1)*w,w*h-1])if(nearBlack(i))corners++;
  if(corners<3)return;
  const seen=new Uint8Array(n),queue=new Int32Array(n);let head=0,tail=0;
  const visit=i=>{if(seen[i]||!nearBlack(i))return;seen[i]=1;queue[tail++]=i;};
  for(let x=0;x<w;x++){visit(x);visit((h-1)*w+x);}
  for(let y=1;y<h-1;y++){visit(y*w);visit(y*w+w-1);}
  if(tail<Math.max(10,(w+h)/10))return;
  while(head<tail){
   const i=queue[head++],x=i%w,y=(i-x)/w;
   if(x>0)visit(i-1);if(x<w-1)visit(i+1);if(y>0)visit(i-w);if(y<h-1)visit(i+w);
  }
  for(let i=0;i<n;i++)if(seen[i])a[i*4+3]=0;
  ctx.putImageData(frame,0,0);
  canvas.toBlob(blob=>{
   if(!blob||!img.isConnected)return;
   const url=URL.createObjectURL(blob);
   img.addEventListener("load",()=>URL.revokeObjectURL(url),{once:true});
   img.src=url;
  },"image/png");
 }catch(_error){/* Leave unchanged if browser canvas is unavailable. */}
}
let mobileCard=null;
const tr=document.createElement("tr");tr.className="dish-table-row";
  const categoryCell=document.createElement("td");categoryCell.className="dish-table-category";const categoryBadge=document.createElement("span");categoryBadge.className="dish-category-pill dish-category-"+dishCategoryTone(dish.category);categoryBadge.textContent=dish.category||"—";categoryCell.append(categoryBadge);tr.append(categoryCell);
  const photoCell=document.createElement("td");const photo=document.createElement("img");photo.src="/api/v2/dishes/image/"+encodeURIComponent(dish.id)+"?thumb=1";photo.alt="";photo.loading="lazy";photo.decoding="async";photo.className="dish-table-photo";photo.addEventListener("load",()=>tidyDishThumbnailMatte(photo),{once:true});photoCell.append(photo);tr.append(photoCell);
  for(const [value,cls] of [[dish.name_pt,"dish-table-title"],[dish.name_en||"—","dish-table-subtitle"]]){
   const td=document.createElement("td");td.className=cls;td.textContent=value;
   if(cls==="dish-table-title"){
    const associated=dishRecipeLinks[dish.id];
    const tag=document.createElement("small");tag.className="dish-recipe-indicator";
    const linkedCount=associated?.recipes?.length||0;
    const hasRecipe=linkedCount>0||Boolean(associated?.recipe_id);
    const categoryTag=tag.cloneNode(false);
    categoryTag.classList.add("dish-recipe-indicator-category");
    categoryTag.hidden=!hasRecipe;
    if(hasRecipe){
     tag.textContent=linkedCount>1?linkedCount+" receitas associadas":"Receita associada";
     categoryTag.textContent=tag.textContent;
    }
    categoryCell.append(categoryTag);
   }
   tr.append(td);
  }
  // Equivalentes (02/01/2027): fontes de hidratos do prato por baixo do nome (sugeridas pelo nome, corrigíveis na edição).
  const carbsCell=document.createElement("div");carbsCell.className="tm-eq-dish-cell";tr.dataset.dishId=dish.id;tr.querySelector(".dish-table-title")?.append(carbsCell);
  const actions=document.createElement("td");actions.className="dish-table-actions";
  const edit=document.createElement("button");edit.type="button";edit.innerHTML=supplementPlanActionIcons.edit;edit.className="dish-table-edit";edit.title="Editar prato";
  edit.setAttribute("aria-expanded","false");edit.setAttribute("aria-label","Editar "+dish.name_pt);
  const removeDish=document.createElement("button");removeDish.type="button";
  removeDish.className="dish-table-delete";
  removeDish.innerHTML=supplementPlanActionIcons.remove;
  removeDish.setAttribute("aria-label","Eliminar "+dish.name_pt);
  removeDish.title="Eliminar prato";
  removeDish.addEventListener("click",async()=>{
   if(!confirm("Eliminar o prato «"+dish.name_pt+"» da biblioteca? O registo será arquivado para preservar associações existentes."))return;
   removeDish.disabled=true;
   try{
    await request("/api/v2/dishes/"+encodeURIComponent(dish.id),{method:"DELETE"});
    await loadDishLibrary();
    $("dish-catalog-feedback").textContent="Prato removido da biblioteca.";
   }catch(error){
    $("dish-catalog-feedback").textContent="Não foi possível eliminar o prato: "+error.message;
    removeDish.disabled=false;
   }
  });
  actions.append(edit,removeDish);tr.append(actions);tbody.append(tr);
  mobileCard=document.createElement("article");mobileCard.className="dish-mobile-card";
  const mobileHeader=document.createElement("div");mobileHeader.className="dish-mobile-header";
  const mobileTags=document.createElement("div");mobileTags.className="dish-mobile-tags";
  mobileTags.append(categoryBadge.cloneNode(true));
  const linkedTag=categoryCell.querySelector(".dish-recipe-indicator-category");
  if(linkedTag)mobileTags.append(linkedTag.cloneNode(true));
  const mobileActions=document.createElement("div");mobileActions.className="dish-mobile-actions";
  for(const original of [edit,removeDish]){
   const button=original.cloneNode(true);
   button.addEventListener("click",()=>original.click());mobileActions.append(button);
  }
  mobileHeader.append(mobileTags,mobileActions);
  const mobileBody=document.createElement("div");mobileBody.className="dish-mobile-body";
  const mobileTitle=document.createElement("div");mobileTitle.className="dish-mobile-title";mobileTitle.textContent=dish.name_pt;
  const mobilePhoto=photo.cloneNode(true);
  mobilePhoto.addEventListener("load",()=>tidyDishThumbnailMatte(mobilePhoto),{once:true});
  mobileBody.append(mobileTitle,mobilePhoto);mobileCard.append(mobileHeader,mobileBody);
  const mobileCarbs=document.createElement("div");mobileCarbs.className="tm-eq-dish-cell";mobileCard.dataset.dishId=dish.id;mobileCard.append(mobileCarbs);
  mobileCards.append(mobileCard);
  let dialog=null;
  edit.addEventListener("click",async()=>{
   if(dialog?.open)return;
   try{await ensureDishRecipeChoices();}catch(error){
    $("dish-catalog-feedback").textContent="Não foi possível carregar receitas associáveis: "+error.message;return;
   }
   if(dialog?.isConnected){dialog.showModal();return;}
   dialog=document.createElement("dialog");dialog.className="dish-edit-modal tm-library-modal";
   dialog.setAttribute("aria-label","Editar prato "+dish.name_pt);
   const header=document.createElement("div");header.className="dish-edit-modal-header";
   const heading=document.createElement("h2");heading.textContent="Editar prato";
   const close=document.createElement("button");close.type="button";
   close.className="tm-library-modal-x";close.setAttribute("aria-label","Fechar edição");
   close.innerHTML='<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><path d="M7 7l10 10M17 7 7 17"/></svg>';
   header.append(heading,close);
   const editor=document.createElement("div");editor.className="dish-edit-fields dish-table-editor";
   const closeDialog=()=>{if(dialog?.open)dialog.close();};
   close.addEventListener("click",closeDialog);
   dialog.addEventListener("close",()=>{edit.setAttribute("aria-expanded","false");dialog.remove();dialog=null;});
   dialog.addEventListener("click",event=>{if(event.target===dialog)closeDialog();});
   edit.setAttribute("aria-expanded","true");
   const categoryField=document.createElement("label");categoryField.className="dish-edit-category";categoryField.textContent="Categoria";
   const categoryInput=document.createElement("select");categoryInput.required=true;
   const categoryOptions=new Set([dish.category]);
   const categoryDropdown=$("new-dish-category");
   if(categoryDropdown)for(const option of categoryDropdown.options){if(option.value)categoryOptions.add(option.value);}
   for(const value of categoryOptions){
    if(!value)continue;
    const option=document.createElement("option");option.value=value;option.textContent=value;categoryInput.append(option);
   }
   categoryInput.value=dish.category||"";
   categoryField.append(categoryInput);editor.append(categoryField);
   const inputs=[];
   for(const [key,label] of [["name_pt","Nome do prato (português)"],["name_en","Nome do prato (inglês) (opcional)"]]){
    const field=document.createElement("label");field.className="dish-edit-field-"+key;field.textContent=label;
    const input=document.createElement("input");input.value=dish[key]||"";input.maxLength=200;
    field.append(input);editor.append(field);inputs.push(input);
   }
   const photoLabel=document.createElement("label");photoLabel.className="dish-edit-photo-label dish-photo-label";
   const photoCaption=document.createElement("span");photoCaption.className="tm-dish-caption";photoCaption.textContent="Fotografia";
   const photoDrop=document.createElement("span");photoDrop.className="dish-photo-dropzone";
   photoDrop.innerHTML='<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="18" height="18" rx="3"/><circle cx="8.5" cy="8.5" r="1.5"/><path d="m4 17 5-5 3.5 3.5 3-3 4.5 4.5"/></svg>';
   const photoStatus=document.createElement("span");photoStatus.textContent="Arraste uma imagem ou clique para selecionar";
   photoDrop.append(photoStatus);
   const photoInput=document.createElement("input");photoInput.type="file";photoInput.accept="image/*";photoInput.className="dish-photo-input";
   photoInput.addEventListener("change",()=>{photoStatus.textContent=photoInput.files?.[0]?.name||"Arraste uma imagem ou clique para selecionar";});
   for(const type of ["dragenter","dragover"])photoDrop.addEventListener(type,event=>{event.preventDefault();photoDrop.classList.add("is-dragging");});
   for(const type of ["dragleave","drop"])photoDrop.addEventListener(type,event=>{event.preventDefault();photoDrop.classList.remove("is-dragging");});
   photoDrop.addEventListener("drop",event=>{
    const file=event.dataTransfer?.files?.[0];if(!file)return;
    if(!file.type.startsWith("image/")){photoStatus.textContent="Seleciona uma fotografia válida.";return;}
    try{const transfer=new DataTransfer();transfer.items.add(file);photoInput.files=transfer.files;photoInput.dispatchEvent(new Event("change",{bubbles:true}));}
    catch(_error){photoStatus.textContent="Seleciona o ficheiro para anexar a fotografia.";}
   });
   photoLabel.append(photoCaption,photoDrop,photoInput);editor.append(photoLabel);
   const association=document.createElement("section");association.className="dish-recipe-association";
   const associationHeading=document.createElement("h4");associationHeading.textContent="Associar receita";
   const associationHint=document.createElement("p");associationHint.className="dish-recipe-association-hint";
   associationHint.textContent="";
   const associationSearchLabel=document.createElement("div");associationSearchLabel.className="dish-recipe-combobox-label";
   const associationCombo=document.createElement("div");associationCombo.className="dish-recipe-combobox";
   const associationSearch=document.createElement("input");associationSearch.type="search";
   associationSearch.placeholder="Pesquisar receita pelo nome ou categoria";
   associationSearch.autocomplete="off";associationSearch.setAttribute("role","combobox");
   associationSearch.setAttribute("aria-autocomplete","list");
   associationSearch.setAttribute("aria-expanded","false");
   associationSearch.setAttribute("aria-label","Pesquisar e associar receita ao prato "+dish.name_pt);
   associationSearch.setAttribute("aria-haspopup","listbox");
   const associationSuggestions=document.createElement("div");
   associationSuggestions.className="dish-recipe-suggestions";
   associationSuggestions.id="dish-recipe-suggestions-"+dish.id;
   associationSuggestions.setAttribute("role","listbox");
   associationSuggestions.hidden=true;
   associationSearch.setAttribute("aria-controls",associationSuggestions.id);
   associationCombo.append(associationSearch,associationSuggestions);
   associationSearchLabel.append(associationCombo);
   const associationState=document.createElement("p");associationState.className="dish-recipe-association-state";
   associationState.setAttribute("role","status");
   const associationList=document.createElement("div");associationList.className="dish-recipe-association-list";
   let savingAssociation=false;
   const linkedRecipes=()=>dishRecipeLinks[dish.id]?.recipes||[];
   const recipeLabel=item=>item?item.name+" · "+item.category+(item.status==="draft"?" · Rascunho":""):"";
   const paintAssociationState=()=>{
    const linked=linkedRecipes();
    associationList.replaceChildren();
    associationState.textContent="";
    for(const item of linked){
     const line=document.createElement("div");line.className="dish-recipe-association-actions";
     const name=document.createElement("button");name.type="button";name.className="dish-recipe-card-name dish-recipe-open";
     name.textContent=item.recipe_name+(item.recipe_status==="draft"?" · Rascunho":"");
     name.setAttribute("aria-label","Ver receita: "+item.recipe_name);name.title="Ver receita";
     name.addEventListener("click",async()=>{
      if(typeof window.tmOpenAdminDishRecipe!=="function"){
       associationState.textContent="A vista de receitas está indisponível.";return;
      }
      name.disabled=true;
      try{closeDialog();await window.tmOpenAdminDishRecipe(item.recipe_id);}
      catch(error){$("dish-catalog-feedback").textContent="Não foi possível abrir a receita: "+error.message;}
      finally{name.disabled=false;}
     });
     const remove=document.createElement("button");remove.type="button";
     remove.textContent="";remove.className="dish-recipe-association-clear";remove.setAttribute("aria-label","Desassociar receita: "+item.recipe_name);remove.title="Desassociar receita";remove.innerHTML=supplementPlanActionIcons.remove;
     remove.addEventListener("click",()=>persistAssociation(item.recipe_id,"DELETE"));
     const actions=document.createElement("div");actions.className="dish-recipe-card-buttons";actions.append(remove);line.append(name,actions);associationList.append(line);
    }
    for(const rowTag of [...tr.querySelectorAll(".dish-recipe-indicator-category"),...(mobileCard?.querySelectorAll(".dish-recipe-indicator-category")||[])]){
     rowTag.hidden=!linked.length;
     rowTag.textContent=linked.length?(linked.length===1?"Receita associada":linked.length+" receitas associadas"):"";
    }
   };
   const closeAssociationSuggestions=()=>{
    associationSuggestions.hidden=true;associationSearch.setAttribute("aria-expanded","false");
   };
   const associationMatches=()=>dishRecipeChoices.filter(item=>{
    const q=normalizedDishText(associationSearch.value.trim());
    return !linkedRecipes().some(link=>link.recipe_id===item.id)
     &&(!q||normalizedDishText(item.name+" "+item.category).includes(q));
   }).slice(0,10);
   const persistAssociation=async(recipeId,method="POST")=>{
    if(savingAssociation)return;
    savingAssociation=true;associationSearch.disabled=true;
    associationState.textContent=method==="POST"?"A associar receita…":"A remover associação…";
    try{
     const result=await request("/api/v2/dishes/recipe-link-item",{method,
       body:JSON.stringify({dish_id:dish.id,recipe_id:recipeId})});
     dishRecipeLinks[dish.id]=result.link;
     associationSearch.value="";
     paintAssociationState();
     $("dish-catalog-feedback").textContent=method==="POST"?"Receita associada ao prato.":"Associação removida do prato.";
    }catch(error){
     paintAssociationState();
     associationState.textContent="Não foi possível guardar: "+error.message;
    }finally{savingAssociation=false;associationSearch.disabled=false;}
   };
   const selectAssociation=async item=>{
    closeAssociationSuggestions();associationSearch.value="";
    await persistAssociation(item.id);
   };
   const renderAssociationSuggestions=()=>{
    associationSuggestions.replaceChildren();
    const items=associationMatches();
    for(const item of items){
     const option=document.createElement("button");option.type="button";
     option.className="dish-recipe-suggestion";option.setAttribute("role","option");
     option.textContent=recipeLabel(item);
     option.addEventListener("mousedown",e=>e.preventDefault());
     option.addEventListener("click",()=>selectAssociation(item));
     associationSuggestions.append(option);
    }
    if(!items.length){
     const empty=document.createElement("div");empty.className="dish-recipe-suggestion-empty";
     empty.textContent="Nenhuma receita disponível.";associationSuggestions.append(empty);
    }
    associationSuggestions.hidden=false;associationSearch.setAttribute("aria-expanded","true");
   };
   associationSearch.addEventListener("focus",()=>{renderAssociationSuggestions();});
   associationSearch.addEventListener("input",renderAssociationSuggestions);
   associationSearch.addEventListener("keydown",event=>{
    if(event.key==="Escape"){closeAssociationSuggestions();associationSearch.blur();}
    if(event.key==="ArrowDown"&&!associationSuggestions.hidden){
     event.preventDefault();associationSuggestions.querySelector("button")?.focus();
    }
    if(event.key==="Enter"&&!associationSuggestions.hidden){
     event.preventDefault();const item=associationMatches()[0];if(item)selectAssociation(item);
    }
   });
   associationSuggestions.addEventListener("keydown",event=>{
    if(event.key==="Escape"){closeAssociationSuggestions();associationSearch.focus();}
    if(event.key==="ArrowDown"||event.key==="ArrowUp"){
     event.preventDefault();const choices=[...associationSuggestions.querySelectorAll("button")];
     const index=choices.indexOf(document.activeElement);
     (choices[(index+(event.key==="ArrowDown"?1:-1)+choices.length)%choices.length]||associationSearch).focus();
    }
   });
   associationSearch.addEventListener("blur",()=>{
    setTimeout(()=>{if(!associationCombo.contains(document.activeElement)){
     closeAssociationSuggestions();associationSearch.value="";
    }},125);
   });
   association.append(associationHeading,associationSearchLabel,
    associationList,associationState);
   editor.append(association);
   paintAssociationState();
   // Hidratos do prato: as alterações guardam-se com «Guardar alterações».
   const carbsEditor=window.tmEquivalents?.mountDishEditor(dish.id,editor)||null;
   const footer=document.createElement("div");footer.className="dish-edit-modal-footer";
   const cancel=document.createElement("button");cancel.type="button";cancel.textContent="Cancelar";cancel.className="tm-action-secondary";
   cancel.addEventListener("click",closeDialog);
   const save=document.createElement("button");save.type="button";save.textContent="Guardar alterações";save.className="dish-add-save tm-action-primary";
   save.onclick=async()=>{
    if(!inputs[0].value.trim()||!categoryInput.value.trim()){
     $("dish-catalog-feedback").textContent="Indica a categoria e o nome português do prato.";return;
    }
    save.disabled=true;
    try{
     if(photoInput.files?.[0])await uploadDishPhoto(photoInput.files[0],{id:dish.id});
     await request("/api/v2/dishes/edit",{method:"PUT",body:JSON.stringify({id:dish.id,name_pt:inputs[0].value,name_en:inputs[1].value,category:categoryInput.value,active:true})});
     if(carbsEditor)await (await carbsEditor).commit();
     dish.name_pt=inputs[0].value.trim();dish.name_en=inputs[1].value.trim();dish.category=categoryInput.value.trim();dish.active=1;
     $("dish-catalog-feedback").textContent="Prato atualizado na biblioteca.";
     closeDialog();refreshDishCategories();await fetchDishPage(dishTablePage);
    }catch(e){$("dish-catalog-feedback").textContent="Erro: "+e.message;save.disabled=false;}
   };footer.append(cancel,save);
   dialog.append(header,editor,footer);
   (document.getElementById("admin-workspace")||document.body).append(dialog);
   dialog.showModal();
   // Evitar foco automático nos campos; o utilizador escolhe onde editar.
   dialog.setAttribute("tabindex","-1");dialog.focus({preventScroll:true});
  });
 }
 table.append(tbody);wrap.append(table);host.append(wrap,mobileCards);
 window.tmEquivalents?.decorateDishes();
 if(dishTablePages>1){
  const pages=document.createElement("div");pages.className="tm-library-pagination";
  pages.setAttribute("aria-label","Paginação dos pratos");
  const previous=document.createElement("button");previous.type="button";previous.textContent="Anterior";
  previous.disabled=dishTablePage===1;
  previous.addEventListener("click",()=>fetchDishPage(dishTablePage-1).catch(e=>{$("dish-catalog-feedback").textContent="Erro: "+e.message;}));
  const label=document.createElement("span");label.textContent="Página "+dishTablePage+" de "+dishTablePages;
  const next=document.createElement("button");next.type="button";next.textContent="Seguinte";
  next.disabled=dishTablePage===dishTablePages;
  next.addEventListener("click",()=>fetchDishPage(dishTablePage+1).catch(e=>{$("dish-catalog-feedback").textContent="Erro: "+e.message;}));
  pages.append(previous,label,next);host.append(pages);
 }
 if(hadSearchFocus){search.focus({preventScroll:true});if(cursor!=null)search.setSelectionRange(cursor,cursor);}
 else if(hadCategoryFocus)category.focus({preventScroll:true});
}
$("dish-search").addEventListener("input",()=>{
 clearTimeout(dishSearchTimer);
 dishSearchTimer=setTimeout(()=>fetchDishPage(1).catch(e=>{$("dish-catalog-feedback").textContent="Erro na pesquisa: "+e.message;}),250);
});
$("dish-category-filter").addEventListener("change",()=>fetchDishPage(1).catch(e=>{$("dish-catalog-feedback").textContent="Erro nos filtros: "+e.message;}));

const CALENDAR_EVENT_NAMES={training:"Treino",match:"Jogo",travel:"Viagem",off:"Folga"};
function calendarEventEndpoint(){return matchBase()+"/events";}
function dayPartSelect(value,label){
 const field=document.createElement("label");field.textContent=label;
 const select=document.createElement("select");
 for(const [code,title] of [["morning","Manhã"],["afternoon","Tarde"]]){
  const option=document.createElement("option");option.value=code;option.textContent=title;select.append(option);
 }
 select.value=value;field.append(select);return {field,select};
}
function periToggle(phase,kind,initial){
 const field=document.createElement("label");field.className="calendar-peri-check";
 const checkbox=document.createElement("input");checkbox.type="checkbox";checkbox.checked=initial!=="off";
 const name=document.createElement("span");name.textContent=(phase==="pre"?"Pré-":"Pós-")+(kind==="match"?"jogo":"treino");
 field.append(checkbox,name);
 return {field,checkbox};
}
function calendarEventLabel(date,detail=""){
 const base=formatCalendarPreviewDate(date).replace(/ \d{4}$/,"");
 return base+(detail?" · "+detail:"");
}
function planningEditIcon(){
 return '<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14.5 5.5l4 4M5 19l1-4L16 5a1.4 1.4 0 0 1 2 0l1 1a1.4 1.4 0 0 1 0 2L9 18Z"/></svg>';
}
function planningTrashIcon(){
 return '<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4.5 6.5h15M9.5 6.5V5a1 1 0 0 1 1-1h3a1 1 0 0 1 1 1v1.5M6.5 6.5l.8 12a1.5 1.5 0 0 0 1.5 1.4h6.4a1.5 1.5 0 0 0 1.5-1.4l.8-12M10 10.5v6M14 10.5v6"/></svg>';
}
function planningChevronUpIcon(){
 return '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6.5 14.5 12 9l5.5 5.5"/></svg>';
}
// Casa / Fora: duas pills que se podem desmarcar (o campo é opcional).
function calendarVenueValue(root){return root.querySelector('[data-venue][aria-checked="true"]')?.dataset.venue||null;}
function calendarVenueSet(root,value){for(const b of root.querySelectorAll("[data-venue]"))b.setAttribute("aria-checked",String(b.dataset.venue===value));}
function calendarVenueBind(root){
 root.addEventListener("click",e=>{const b=e.target.closest("[data-venue]");if(!b)return;calendarVenueSet(root,b.getAttribute("aria-checked")==="true"?null:b.dataset.venue);});
}
function calendarVenueToggle(value){
 const wrap=document.createElement("div");wrap.className="calendar-venue-field";
 const label=document.createElement("span");label.className="calendar-venue-label";label.textContent="Casa / Fora";
 const group=document.createElement("div");group.className="calendar-venue-toggle";group.setAttribute("role","radiogroup");group.setAttribute("aria-label","Casa ou fora");
 for(const [v,t] of [["home","Casa"],["away","Fora"]]){const b=document.createElement("button");b.type="button";b.setAttribute("role","radio");b.dataset.venue=v;b.textContent=t;group.append(b);}
 wrap.append(label,group);calendarVenueSet(wrap,value);calendarVenueBind(wrap);return wrap;
}
function renderUnifiedEvent(ev){
 const card=document.createElement("section");card.className="calendar-unified-event";
 const heading=document.createElement("div");heading.className="calendar-unified-heading";
 const identity=document.createElement("div");identity.className="calendar-event-identity";
 const title=document.createElement("strong");title.textContent=CALENDAR_EVENT_NAMES[ev.kind]||ev.title;
 title.className="calendar-event-kind calendar-event-kind--"+(["match","training","off","travel"].includes(ev.kind)?ev.kind:"other");
 const detail=ev.kind==="match"?[ev.match_time||"Jogo",postMatchContext(ev)].filter(Boolean).join(" · "):ev.kind==="off"?"Dia inteiro":ev.session==="morning"?"Manhã":"Tarde";
 const dateLabel=document.createElement("span");dateLabel.textContent=calendarEventLabel(ev.event_date,detail);
 identity.append(title,dateLabel);heading.append(identity);
 const edit=document.createElement("button");edit.type="button";edit.className="calendar-event-edit";edit.innerHTML=planningEditIcon();
 edit.title="Editar";edit.setAttribute("aria-label","Editar "+title.textContent+" de "+ev.event_date);edit.setAttribute("aria-expanded","false");
 const trash=document.createElement("button");trash.type="button";trash.className="calendar-event-delete";
 trash.innerHTML=planningTrashIcon();trash.title="Eliminar";
 trash.setAttribute("aria-label","Eliminar "+title.textContent+" de "+ev.event_date);
 const rowActions=document.createElement("div");rowActions.className="calendar-event-row-actions";
 rowActions.append(edit,trash);heading.append(rowActions);card.append(heading);
 const controls=document.createElement("form");controls.className="calendar-inline-editor";controls.hidden=true;
 const dateWrap=document.createElement("label");dateWrap.textContent="Data";
 const date=document.createElement("input");date.type="date";date.required=true;date.value=ev.event_date;dateWrap.append(date);controls.append(dateWrap);
 const period=dayPartSelect(ev.session,"Período");
 const timeWrap=document.createElement("label");timeWrap.textContent="Hora do jogo";
 const time=document.createElement("input");time.type="time";time.value=ev.match_time||"";timeWrap.append(time);
 const rivalWrap=document.createElement("label");rivalWrap.textContent="Adversário";
 const rival=document.createElement("input");rival.maxLength=80;rival.autocomplete="off";rival.placeholder="Opcional";rival.value=ev.opponent||"";rivalWrap.append(rival);
 const venueWrap=calendarVenueToggle(ev.venue);
 if(ev.kind==="match")controls.append(timeWrap,rivalWrap,venueWrap);else if(ev.kind!=="off")controls.append(period.field);
 if(ev.kind==="travel"){
  const label=document.createElement("label");label.textContent="Descrição";
  const text=document.createElement("input");text.value=ev.title;text.maxLength=100;text.required=true;label.append(text);controls.append(label);
 }
 let pre=null,post=null;
 if(ev.kind==="match"||ev.kind==="training"){
  pre=periToggle("pre",ev.kind,ev.pre_override);
  post=periToggle("post",ev.kind,ev.post_override);
  const periRow=document.createElement("div");periRow.className="calendar-inline-peri";periRow.append(pre.field,post.field);
  controls.append(periRow);
 }
 const actions=document.createElement("div");actions.className="calendar-event-actions";
 const save=document.createElement("button");save.type="submit";save.className="tm-action-primary";save.textContent="Guardar";
 const cancel=document.createElement("button");cancel.type="button";cancel.className="tm-action-ghost";cancel.textContent="Cancelar";
 const remove=document.createElement("button");remove.type="button";remove.textContent="Remover";remove.className="calendar-remove tm-action-danger";
 const right=document.createElement("div");right.className="calendar-event-actions-right";right.append(cancel,save);
 actions.append(remove,right);controls.append(actions);
 const reset=()=>{
  date.value=ev.event_date;time.value=ev.match_time||"";period.select.value=ev.session;rival.value=ev.opponent||"";calendarVenueSet(venueWrap,ev.venue);
  if(ev.kind==="travel")controls.querySelector('input[maxlength="100"]').value=ev.title;
  if(pre){pre.checkbox.checked=ev.pre_override!=="off";post.checkbox.checked=ev.post_override!=="off";}
 };
 const setOpen=open=>{
  if(!open)reset();
  controls.hidden=!open;edit.setAttribute("aria-expanded",String(open));
  edit.innerHTML=open?planningChevronUpIcon():planningEditIcon();
  edit.title=open?"Fechar edição":"Editar";
  edit.setAttribute("aria-label",(open?"Fechar edição de ":"Editar ")+title.textContent+" de "+ev.event_date);
 };
 edit.addEventListener("click",()=>setOpen(controls.hidden));
 cancel.addEventListener("click",()=>setOpen(false));
 controls.addEventListener("keydown",event=>{if(event.key==="Escape"){event.preventDefault();setOpen(false);edit.focus();}});
 const feedback=$("calendar-events-feedback");
 controls.onsubmit=async e=>{
  e.preventDefault();save.disabled=true;
  try{
   if(ev.kind==="match"){
    await request(matchBase()+"/matches/"+encodeURIComponent(ev.id),{method:"PUT",body:JSON.stringify({match_date:date.value,match_time:time.value||null,opponent:rival.value.trim()||null,venue:calendarVenueValue(venueWrap)})});
    await saveMatchPeri(ev.id,pre.checkbox.checked,post.checkbox.checked);
   }else{
    await request(calendarEventEndpoint()+"/"+encodeURIComponent(ev.id),{method:"PUT",body:JSON.stringify({
      event_date:date.value,session:ev.kind==="off"?"morning":period.select.value,title:ev.kind==="travel"?controls.querySelector('input[maxlength="100"]').value:ev.title,
      ...(pre?{pre_override:pre.checkbox.checked?"auto":"off",post_override:post.checkbox.checked?"auto":"off"}:{})
    })});
   }
   feedback.textContent="Evento atualizado.";
   const [year,month]=date.value.split("-").map(Number);calendarMonth=new Date(year,month-1,1);
   if(planningCalendarView==="week")planningCalendarWeek=isoDay(weekStart(new Date(date.value+"T12:00:00")));
   await loadCalendar();
  }catch(err){feedback.textContent="Erro ao guardar: "+err.message;}finally{save.disabled=false;}
 };
 const deleteEvent=async()=>{
  if(!confirm("Eliminar "+(CALENDAR_EVENT_NAMES[ev.kind]||"evento")+" de "+ev.event_date+"?"))return;
  remove.disabled=true;trash.disabled=true;
  try{
   const url=ev.kind==="match"?matchBase()+"/matches/"+encodeURIComponent(ev.id):calendarEventEndpoint()+"/"+encodeURIComponent(ev.id);
   await request(url,{method:"DELETE"});feedback.textContent="Evento eliminado.";await loadCalendar();
  }catch(err){feedback.textContent="Erro ao eliminar: "+err.message;}
  finally{remove.disabled=false;trash.disabled=false;}
 };
 remove.onclick=deleteEvent;trash.onclick=deleteEvent;
 card.append(controls);return card;
}
async function saveMatchPeri(matchId,pre,post){
 for(const [phase,enabled] of [["pre",pre],["post",post]]){
  await request(matchBase()+"/match-peri/"+encodeURIComponent(matchId)+"/"+phase,{method:"PUT",body:JSON.stringify({state:enabled?"auto":"off"})});
 }
}
function syncCalendarEventForm(){
 const kind=$("calendar-new-kind").value,game=kind==="match",training=kind==="training";
 $("calendar-supp-options").hidden=kind!=="supplementation";
 $("calendar-new-session").closest("div").hidden=game||kind==="supplementation"||kind==="off";
 $("calendar-new-time-wrap").hidden=!game;
 $("calendar-new-opponent-wrap").hidden=!game;$("calendar-new-venue-wrap").hidden=!game;
 $("calendar-new-title-wrap").hidden=kind!=="travel";
 $("calendar-pre-wrap").hidden=!(game||training);
 $("calendar-post-wrap").hidden=!(game||training);
  $("calendar-peri-flags").hidden=!(game||training);
 $("calendar-pre-label").textContent=game?"Intra-jogo":"Pré-treino";
 $("calendar-post-label").textContent=game?"Pós-jogo":"Pós-treino";
 const submit=$("calendar-add-event");
 submit.textContent=kind==="supplementation"?"Guardar":"Adicionar";
 submit.classList.toggle("calendar-save-supplements",kind==="supplementation");
}

async function renderCalendarSupplementChoices(){
 if(!model)return;
 const assigned=await request(matchBase()+"/supplements");
 const root=$("calendar-supp-list");root.replaceChildren();
 const date=$("calendar-new-date").value,day=assigned.overrides?.[date]?.add||[];
 const options=assigned.plan||[];
 for(const [index,item] of options.entries()){
  const label=document.createElement("label");label.className="calendar-peri-check";
  const cb=document.createElement("input");cb.type="checkbox";cb.dataset.suppIndex=String(index);
  cb.checked=day.some(x=>item.library_id?x.library_id===item.library_id:x.name===item.name);
  const title=document.createElement("span");title.textContent=item.name+" · "+item.dose;
  label.append(cb,title);root.append(label);
 }
 if(!options.length)root.textContent="Ainda não há suplementos atribuídos a este jogador. Associa-os primeiro no separador Suplementação.";
}
async function saveCalendarSupplements(date){
 const selected=Array.from($("calendar-supp-list").querySelectorAll("input:checked")).map(x=>Number(x.dataset.suppIndex));
 const data=await request(matchBase()+"/supplements"),current=data.overrides[date]||{add:[],remove:[]};
 const assigned=data.plan||[];
 const isAssigned=x=>assigned.some(p=>p.library_id?x.library_id===p.library_id:x.name===p.name);
 const preserved=(current.add||[]).filter(x=>!isAssigned(x));
 const additions=selected.map(i=>assigned[i]).filter(Boolean).map(item=>({
  library_id:item.library_id||"",name:item.name,dose:item.dose,moment:item.moment,rule:"daily",timing_text:item.timing_text||"",note:item.note||""
 }));
 data.overrides[date]={...current,add:preserved.concat(additions)};
 await request(matchBase()+"/supplements",{method:"PUT",body:JSON.stringify(data)});
}
$("calendar-new-date").addEventListener("change",()=>renderCalendarSupplementChoices().catch(e=>status(e.message,"warn")));
$("calendar-new-kind").addEventListener("change",()=>{syncCalendarEventForm();if($("calendar-new-kind").value==="supplementation")renderCalendarSupplementChoices().catch(e=>status(e.message,"warn"));});
// Data do evento (09/12/2026): calendário próprio em vez do nativo do iOS. O <input type=date>
// continua a guardar o valor (e o «required»); o botão mostra-o por extenso.
function calendarSetNewDate(value){const input=$("calendar-new-date");if(input.value===value)return;input.value=value;input.dispatchEvent(new Event("change",{bubbles:true}));}
(function calendarDatePicker(){
 const input=$("calendar-new-date");if(!input)return;
 const field=input.closest(".calendar-event-field");
 const proto=Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,"value");
 const button=document.createElement("button");button.type="button";button.id="calendar-date-button";button.className="calendar-date-button";
 button.setAttribute("aria-haspopup","dialog");button.setAttribute("aria-expanded","false");
 const longFmt=new Intl.DateTimeFormat("pt-PT",{weekday:"short",day:"numeric",month:"short",year:"numeric",timeZone:"UTC"});
 const monthFmt=new Intl.DateTimeFormat("pt-PT",{month:"long",year:"numeric",timeZone:"UTC"});
 const parse=v=>/^\d{4}-\d{2}-\d{2}$/.test(v||"")?new Date(v+"T00:00:00Z"):null;
 const iso=d=>d.toISOString().slice(0,10);
 const WD=["Dom","Seg","Ter","Qua","Qui","Sex","Sáb"],MO=["jan","fev","mar","abr","mai","jun","jul","ago","set","out","nov","dez"];
 const label=()=>{const d=parse(proto.get.call(input));button.textContent=d?WD[d.getUTCDay()]+", "+d.getUTCDate()+" "+MO[d.getUTCMonth()]+" "+d.getUTCFullYear():"Escolher data";button.setAttribute("aria-label","Data: "+button.textContent+". Alterar data");};
 Object.defineProperty(input,"value",{configurable:true,get(){return proto.get.call(this);},set(v){proto.set.call(this,v);label();}});
 input.addEventListener("change",label);
 input.classList.add("calendar-date-native");input.tabIndex=-1;input.setAttribute("aria-hidden","true");
 input.after(button);
 const pop=document.createElement("div");pop.className="tm-datepop";pop.hidden=true;pop.setAttribute("role","dialog");pop.setAttribute("aria-label","Escolher data");
 // Fica no formulário (não dentro da pílula) para os cantos aninhados não o arredondarem.
 input.form.append(pop);
 let view=null;
 const draw=()=>{
  pop.replaceChildren();
  const head=document.createElement("div");head.className="tm-datepop-head";
  const prev=document.createElement("button"),next=document.createElement("button"),title=document.createElement("strong");
  prev.type=next.type="button";prev.className=next.className="tm-datepop-nav";
  prev.setAttribute("aria-label","Mês anterior");next.setAttribute("aria-label","Mês seguinte");
  prev.innerHTML='<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m15 6-6 6 6 6"/></svg>';
  next.innerHTML='<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m9 6 6 6-6 6"/></svg>';
  title.textContent=monthFmt.format(view).replace(/^./,c=>c.toUpperCase());
  prev.onclick=()=>{view=new Date(Date.UTC(view.getUTCFullYear(),view.getUTCMonth()-1,1));draw();};
  next.onclick=()=>{view=new Date(Date.UTC(view.getUTCFullYear(),view.getUTCMonth()+1,1));draw();};
  head.append(prev,title,next);pop.append(head);
  const grid=document.createElement("div");grid.className="tm-datepop-grid";
  for(const w of ["S","T","Q","Q","S","S","D"]){const c=document.createElement("span");c.className="tm-datepop-wd";c.textContent=w;grid.append(c);}
  const first=view,offset=(first.getUTCDay()+6)%7,len=new Date(Date.UTC(first.getUTCFullYear(),first.getUTCMonth()+1,0)).getUTCDate();
  for(let i=0;i<offset;i++)grid.append(document.createElement("span"));
  const today=isoDay(new Date()),current=proto.get.call(input);
  for(let d=1;d<=len;d++){
   const value=iso(new Date(Date.UTC(first.getUTCFullYear(),first.getUTCMonth(),d)));
   const b=document.createElement("button");b.type="button";b.className="tm-datepop-day";b.textContent=d;
   if(value===today)b.classList.add("is-today");
   if(value===current){b.classList.add("is-selected");b.setAttribute("aria-pressed","true");}
   b.setAttribute("aria-label",longFmt.format(new Date(value+"T00:00:00Z")));
   b.onclick=()=>{calendarSetNewDate(value);close();button.focus();};
   grid.append(b);
  }
  pop.append(grid);
  const foot=document.createElement("div");foot.className="tm-datepop-foot";
  const t=document.createElement("button");t.type="button";t.className="tm-datepop-today";t.textContent="Hoje";
  t.onclick=()=>{calendarSetNewDate(today);close();button.focus();};foot.append(t);pop.append(foot);
 };
 const outside=e=>{if(!field.contains(e.target)&&!pop.contains(e.target))close();};
 const key=e=>{if(e.key==="Escape"){e.stopPropagation();close();button.focus();}};
 function close(){pop.hidden=true;button.setAttribute("aria-expanded","false");field.classList.remove("is-picking");document.removeEventListener("pointerdown",outside,true);pop.removeEventListener("keydown",key);}
 function open(){
  const d=parse(proto.get.call(input))||new Date(isoDay(new Date())+"T00:00:00Z");
  view=new Date(Date.UTC(d.getUTCFullYear(),d.getUTCMonth(),1));draw();
  if(matchMedia("(max-width:680px)").matches){pop.style.top="";pop.style.left="";}
  else{pop.style.top=(field.offsetTop+field.offsetHeight+8)+"px";pop.style.left=field.offsetLeft+"px";}
  pop.hidden=false;button.setAttribute("aria-expanded","true");field.classList.add("is-picking");
  document.addEventListener("pointerdown",outside,true);pop.addEventListener("keydown",key);
  pop.querySelector(".is-selected,.is-today,.tm-datepop-day")?.focus({preventScroll:true});
 }
 button.addEventListener("click",()=>pop.hidden?open():close());
 window.calendarDatePickerClose=close;
 label();
})();
$("calendar-new-date").value=isoDay(new Date());
syncCalendarEventForm();
$("calendar-multi-toggle")?.addEventListener("click",()=>calendarMultiSet(!calendarMulti.on));
$("calendar-multi-summary")?.addEventListener("click",()=>{if(calendarMulti.on&&document.documentElement.classList.contains("tm-event-sheet-open"))calendarPickingSet(true);});
$("calendar-new-kind").addEventListener("change",()=>{const sup=$("calendar-new-kind").value==="supplementation";const b=$("calendar-multi-toggle");if(b)b.hidden=sup;if(sup&&calendarMulti.on)calendarMultiSet(false);});
let calendarEventToastTimer=null;
function calendarEventToast(text){
 const toast=$("planning-color-toast");if(!toast)return;
 window.clearTimeout(calendarEventToastTimer);toast.dataset.source="event";toast.textContent=text;
 calendarEventToastTimer=window.setTimeout(()=>{if(toast.textContent===text)toast.textContent="";},3000);
}
function setMobileCalendarEventFormOpen(open){
 const toggle=$("calendar-mobile-event-toggle");
 open=Boolean(open);
 toggle.setAttribute("aria-expanded",String(open));
 // Um só estado: o botão de abrir sai, o formulário entra (no telemóvel como folha por baixo).
 toggle.hidden=open;
 const form=$("calendar-event-form");form.classList.toggle("is-open",open);
 const sheet=open&&matchMedia("(max-width:680px)").matches;
 document.documentElement.classList.toggle("tm-event-sheet-open",sheet);
 if(!sheet)document.documentElement.classList.remove("tm-event-picking");
 let backdrop=$("calendar-event-backdrop");
 if(!backdrop){backdrop=document.createElement("div");backdrop.id="calendar-event-backdrop";backdrop.hidden=true;backdrop.addEventListener("click",()=>setMobileCalendarEventFormOpen(false));document.body.append(backdrop);}
 backdrop.hidden=!sheet;
 if(!open)window.calendarDatePickerClose?.();
 toggle.setAttribute("aria-label",open?"Fechar formulário de adicionar evento":"Adicionar evento");
 $("calendar-event-feedback").textContent="";
 if(!open&&calendarMulti.on)calendarMultiSet(false);
}
function openMobileCalendarEventForm(){setMobileCalendarEventFormOpen(true);}
$("calendar-mobile-event-toggle").addEventListener("click",()=>{
 const toggle=$("calendar-mobile-event-toggle");
 setMobileCalendarEventFormOpen(toggle.getAttribute("aria-expanded")!=="true");
});
$("calendar-event-close").addEventListener("click",()=>{
 setMobileCalendarEventFormOpen(false);
 $("calendar-mobile-event-toggle").focus();
});
$("calendar-event-form").addEventListener("keydown",event=>{
 if(event.key==="Escape"){
  event.preventDefault();setMobileCalendarEventFormOpen(false);
  $("calendar-mobile-event-toggle").focus();
 }
});
// Vários dias (09/12/2026): com «Vários dias» ligado, tocar nos dias do calendário junta-os
// à seleção; «Adicionar» cria o mesmo evento em cada dia (um pedido por dia, como antes).
function calendarMultiSync(){
 const field=$("calendar-new-date").closest(".calendar-event-field");
 const btn=$("calendar-multi-toggle"),summary=$("calendar-multi-summary");
 if(btn){btn.setAttribute("aria-pressed",String(calendarMulti.on));}
 if(field)field.classList.toggle("is-multi",calendarMulti.on);
 if(summary){
  const list=[...calendarMulti.dates].sort();
  summary.hidden=!calendarMulti.on;
  summary.textContent=!list.length?"Toca nos dias do calendário":list.length+(list.length===1?" dia":" dias")+" · "+list.map(d=>Number(d.slice(8))+"/"+Number(d.slice(5,7))).join(", ");
 }
 document.querySelectorAll("#calendar-days .calendar-day[data-date],#planning-week-grid [data-date]").forEach(el=>el.classList.toggle("calendar-multi-selected",calendarMulti.on&&calendarMulti.dates.has(el.dataset.date)));
 $("calendar-month-card")?.classList.toggle("is-multi-selecting",calendarMulti.on);
}
function calendarMultiSet(on){
 calendarMulti.on=!!on;calendarMulti.dates.clear();
 // Começa com o dia selecionado no calendário (se houver); os outros juntam-se tocando neles.
 if(on&&selectedCalendarDay)calendarMulti.dates.add(selectedCalendarDay);
 calendarMultiSync();
 calendarPickingSet(on&&document.documentElement.classList.contains("tm-event-sheet-open"));
}
// Telemóvel (10/12/2026): com «Vários dias», a folha encolhe para uma barra em baixo e o
// calendário fica livre para tocar nos dias (antes o toque fechava a folha).
function calendarPickingSet(on){
 const root=document.documentElement;on=!!on;
 root.classList.toggle("tm-event-picking",on);
 const backdrop=$("calendar-event-backdrop");
 if(backdrop)backdrop.hidden=on||!root.classList.contains("tm-event-sheet-open");
 let done=$("calendar-multi-done");
 if(!done){
  done=document.createElement("button");done.type="button";done.id="calendar-multi-done";done.className="calendar-multi-done";done.textContent="Concluído";
  done.addEventListener("click",()=>calendarPickingSet(false));
  $("calendar-event-form").append(done);
 }
 if(on)$("calendar-days")?.scrollIntoView({behavior:"smooth",block:"center"});
}
function calendarMultiToggleDate(date){
 if(calendarMulti.dates.has(date))calendarMulti.dates.delete(date);else calendarMulti.dates.add(date);
 calendarMultiSync();
}
calendarVenueBind($("calendar-new-venue-wrap"));
$("calendar-event-form").addEventListener("submit",async e=>{
 e.preventDefault();
 if(!model)return;
 const kind=$("calendar-new-kind").value;
 const multi=calendarMulti.on&&kind!=="supplementation";
 const dates=multi?[...calendarMulti.dates].sort():[$("calendar-new-date").value];
 const button=$("calendar-add-event"),feedback=$("calendar-event-feedback");
 if(multi&&!dates.length){feedback.textContent="Escolhe pelo menos um dia no calendário.";return;}
 button.disabled=true;feedback.textContent="";
 let done=0;
 try{
  for(const date of dates){
  if(kind==="supplementation"){
   await saveCalendarSupplements(date);
  }else if(kind==="match"){
   const response=await request(matchBase()+"/matches",{method:"POST",
     body:JSON.stringify({match_date:date,match_time:$("calendar-new-time").value||null,opponent:$("calendar-new-opponent").value.trim()||null,venue:calendarVenueValue($("calendar-new-venue-wrap"))})});
   await saveMatchPeri(response.match.id,$("calendar-new-pre").checked,$("calendar-new-post").checked);
  }else{
   await request(calendarEventEndpoint(),{method:"POST",body:JSON.stringify({
    event_date:date,kind,session:$("calendar-new-session").value,
    title:kind==="training"?"Treino":kind==="off"?"Folga":$("calendar-new-title").value.trim()||"Viagem",
    ...(kind==="training"?{pre_override:$("calendar-new-pre").checked?"auto":"off",
      post_override:$("calendar-new-post").checked?"auto":"off"}:{})
   })});
  }
  done++;
  }
  const date=dates[0];
  // 28/12/2026: o sucesso aparece só no aviso verde flutuante; a linha do formulário fica para erros (vermelho).
  const message=kind==="supplementation"?"Suplementação do dia atualizada":done>1?done+" eventos adicionados ao calendário":"Evento adicionado ao calendário";
  feedback.textContent="";
  if(multi)calendarMultiSet(false);
  if(kind==="match"){$("calendar-new-opponent").value="";calendarVenueSet($("calendar-new-venue-wrap"),null);}
  const [year,month]=date.split("-").map(Number);calendarMonth=new Date(year,month-1,1);
  if(planningCalendarView==="week")planningCalendarWeek=isoDay(weekStart(new Date(date+"T12:00:00")));
  await loadCalendar();
  // Fecha o formulário e confirma num aviso flutuante (igual ao «Alterações guardadas»).
  setMobileCalendarEventFormOpen(false);calendarEventToast(message);
 }catch(err){
  feedback.textContent=(done?done+" de "+dates.length+" adicionados. ":"")+"Não foi possível adicionar: "+err.message;
  if(done)loadCalendar().catch(()=>{});
 }
 finally{button.disabled=false;}
});

function periEndpoint(athleteId=$("athlete").value){return "/api/v2/athletes/"+encodeURIComponent(athleteId)+"/peri-imports";}
function periMessage(value){$("peri-feedback").textContent=value;}
let periExpandedKind=null,periAthleteId=null,periLoadRevision=0;
function periIsCurrent(athleteId){
 return periAthleteId===athleteId&&$("athlete").value===athleteId&&model?.athlete?.id===athleteId;
}
function resetPeriForAthlete(athleteId){
 if(periAthleteId===athleteId)return;
 periAthleteId=athleteId;
 ++periLoadRevision;
 periExpandedKind=null;
 for(const id of ["peri-current","peri-list","peri-review"])$(id).replaceChildren();
 periMessage("");
}
async function loadPeriImports(){
 if(!model||$("athlete").value!==model.athlete.id)return;
 const athleteId=model.athlete.id;
 resetPeriForAthlete(athleteId);
 const revision=++periLoadRevision;
 const result=await request(periEndpoint(athleteId));
 if(revision!==periLoadRevision||!periIsCurrent(athleteId))return;
 $("peri-current").replaceChildren();
 const list=$("peri-list");list.replaceChildren();
 for(const [kind,title] of [["training","Peri-treino"],["match","Peri-jogo"]]){
  const all=(result.imports||[]).filter(d=>d.kind===kind);
  const drafts=all.filter(d=>d.status==="draft"),published=all.filter(d=>d.status==="published");
  const chosen=drafts[0]||published[0];
  const active=result.active?.[kind]?.options;
  const section=document.createElement("details");section.className="peri-plan-section";section.dataset.periKind=kind;section.open=periExpandedKind===kind;
  section.addEventListener("toggle",()=>{if(section.open)periExpandedKind=kind;else if(periExpandedKind===kind)periExpandedKind=null;});
  const summary=document.createElement("summary");summary.className="peri-summary";const headline=document.createElement("strong");headline.textContent=title;const state=document.createElement("span");state.className="peri-state";const hasPending=drafts.some(d=>!periUnchangedCopies.has(d.id));state.textContent=hasPending?"Em revisão":active?"Publicado":drafts.length?"Rascunho":"Sem plano";state.classList.toggle("is-published",!hasPending&&Boolean(active));const meta=document.createElement("span");meta.className="peri-summary-text";meta.append(headline,state);summary.append(meta);section.append(summary);
  const controls=document.createElement("div");controls.className="event-admin-row peri-plan-actions";const headRow=document.createElement("div");headRow.className="peri-plan-header";section.append(headRow);headRow.append(controls);
  
  if(chosen){
   const edit=document.createElement("button");edit.type="button";edit.textContent="Editar";
   edit.onclick=async()=>{
    if(!periIsCurrent(athleteId))return;
    try{
     const data=chosen.status==="draft"
      ?await request(periEndpoint(athleteId)+"/"+encodeURIComponent(chosen.id))
      :await request(periEndpoint(athleteId)+"/"+encodeURIComponent(chosen.id)+"/copy",{method:"POST",body:JSON.stringify({})});
     if(!periIsCurrent(athleteId))return;
     if(chosen.status!=="draft")periUnchangedCopies.add(data.draft.id);
     periExpandedKind=kind;await loadPeriImports();
     if(!periIsCurrent(athleteId))return;
     renderPeriDraft(data.draft,true,athleteId);periMessage("");
    }catch(e){if(periIsCurrent(athleteId))periMessage("Erro ao editar: "+e.message);}
   };
   controls.append(edit);
  }
  if(drafts.length&&!drafts.every(d=>periUnchangedCopies.has(d.id))){const publishState=document.createElement("span");publishState.className="peri-pending-label";publishState.textContent="Alterações por publicar";controls.append(publishState);}
  const groups=active||{};
  for(const [phase,phaseLabel] of [["pre",kind==="match"?"Intra-jogo":"Pré-treino"],["post",kind==="match"?"Pós-jogo":"Pós-treino"]]){
   const options=groups[phase]||[];if(!options.length)continue;
   const heading=document.createElement("h4");heading.textContent=phaseLabel;section.append(heading);
   for(const [i,option] of options.entries()){
    const choice=document.createElement("div");choice.className="peri-option-consult peri-option-flat";
    const top=document.createElement("div");top.className="peri-option-heading";
    const name=document.createElement("strong");name.textContent=phaseLabel+" · "+(option.title||"Opção "+(option.number||i+1));
    const totals=document.createElement("span");totals.className="peri-macros";for(const [key,prefix,unit,kindClass] of [["kcal",""," kcal","energy"],["protein_g","P "," g","protein"],["carbs_g","HC "," g","carbs"],["fat_g","G "," g","fat"]]){if(option.totals?.[key]==null)continue;const part=document.createElement("span");part.className="peri-macro-"+kindClass;const raw=String(option.totals[key]).replace(",",".");const num=Number(raw);part.textContent=prefix+(key==="kcal"&&Number.isFinite(num)?String(Math.round(num)):String(option.totals[key]).replace(".",","))+unit;totals.append(part);}
    top.append(name,totals);choice.append(top);
    for(const item of option.items||[]){const line=document.createElement("p");line.textContent=item.kind==="food"?[item.quantity,item.name].filter(Boolean).join(" · "):(item.text||"");choice.append(line);}
    section.append(choice);
   }
  }
  
  list.append(section);
 }
 const history=document.createElement("details");history.className="peri-history";
 const published=(result.imports||[]).filter(d=>d.status==="published");
 const title=document.createElement("summary");title.textContent="Histórico de publicações ("+published.length+")";history.append(title);
 for(const draft of published){
  const row=document.createElement("div");row.className="event-admin-row";
  const label=document.createElement("span");label.textContent=draft.kind==="training"?"Peri-treino":"Peri-jogo";
  const button=document.createElement("button");button.type="button";button.textContent="Ver versão";button.onclick=async()=>{if(!periIsCurrent(athleteId))return;try{const data=await request(periEndpoint(athleteId)+"/"+encodeURIComponent(draft.id));if(periIsCurrent(athleteId))renderPeriDraft(data.draft,false,athleteId);}catch(e){if(periIsCurrent(athleteId))periMessage(e.message);}};
  row.append(label,button);history.append(row);
 }
 list.append(history);
}
function renderPeriDraft(draft,editing=false,athleteId=periAthleteId){
 if(!periIsCurrent(athleteId))return;
 const root=$("peri-review");root.replaceChildren();
 const heading=document.createElement("h3");heading.textContent=draft.kind==="training"?"Peri-treino":"Peri-jogo";root.append(heading);
 
 if(editing&&draft.status==="draft"&&!draft.extracted.groups.some(group=>(group.options||[]).length)){
  const notice=document.createElement("p");notice.className="hint peri-empty-draft-note";
  notice.textContent="Este rascunho não tem opções. Podes criar secções novas ou recuperar as opções da última versão publicada, se existir.";
  root.append(notice);
  const restore=document.createElement("button");restore.type="button";restore.className="peri-add-option";
  restore.textContent="Recuperar opções da última publicação";
  restore.onclick=async()=>{
   if(!periIsCurrent(athleteId))return;
   if(!confirm("Recuperar as opções da última publicação para este rascunho vazio? As opções recuperadas terão de ser validadas. A publicação atual não será alterada."))return;
   restore.disabled=true;
   try{
    const response=await request(periEndpoint(athleteId)+"/"+encodeURIComponent(draft.id)+"/restore-empty",{method:"POST",body:"{}"});
    if(!periIsCurrent(athleteId))return;
    periUnchangedCopies.delete(draft.id);
    await loadPeriImports();
    if(periIsCurrent(athleteId))renderPeriDraft(response.draft,true,athleteId);
   }catch(error){if(periIsCurrent(athleteId))periMessage("Não foi possível recuperar: "+error.message);}
   finally{restore.disabled=false;}
  };
  root.append(restore);
 }
 const changeOptions=async(action,body)=>{
  if(!periIsCurrent(athleteId)||draft.status!=="draft")return;
  if(!confirm("As alterações ainda não validadas neste editor não serão guardadas. Queres continuar?"))return;
  try{
   const response=await request(periEndpoint(athleteId)+"/"+encodeURIComponent(draft.id)+"/"+action,{method:"POST",body:JSON.stringify(body)});
   if(!periIsCurrent(athleteId))return;
   periUnchangedCopies.delete(draft.id);
   periExpandedKind=draft.kind;
   await loadPeriImports();
   if(periIsCurrent(athleteId)){renderPeriDraft(response.draft,true,athleteId);periMessage("");}
  }catch(error){if(periIsCurrent(athleteId))periMessage("Não foi possível alterar a opção: "+error.message);}
 };
 draft.extracted.groups.forEach((group,gi)=>{
  const title=document.createElement("h3");title.textContent=group.heading;root.append(title);
  group.options.forEach((option,oi)=>{
   const card=document.createElement("section");card.className="peri-editor-option";
   const top=document.createElement("div");top.className="peri-editor-option-heading";
   const title=document.createElement("strong");title.textContent="Opção "+(option.number||oi+1);top.append(title);
   if(editing&&draft.status==="draft"){
    const removeOption=document.createElement("button");removeOption.type="button";removeOption.className="peri-remove-option";removeOption.textContent="Remover opção";
    removeOption.setAttribute("aria-label","Remover opção "+(oi+1)+" de "+group.heading);
    removeOption.onclick=()=>changeOptions("option-delete",{group_index:gi,option_index:oi});
    top.append(removeOption);
   }
   card.append(top);
   if(!editing){const info=document.createElement("p");info.textContent="kcal "+(Number.isFinite(Number(String(option.totals?.kcal??"").replace(",",".")))?Math.round(Number(String(option.totals?.kcal).replace(",","."))):"—")+" · P "+(option.totals?.protein_g??"—")+" g · HC "+(option.totals?.carbs_g??"—")+" g · G "+(option.totals?.fat_g??"—")+" g";card.append(info);const name=document.createElement("p");name.textContent=option.title||"";card.append(name);(option.lines||[]).forEach((line,i)=>{if(!line.trim())return;const item=document.createElement("p");const labels={pre_warmup:"Pré-aquecimento",post_warmup:"Pós-aquecimento",first_half:"Durante a 1.ª parte",half_time:"Intervalo",second_half:"Durante a 2.ª parte",throughout:"Ao longo do jogo"};item.textContent=(labels[option.timings?.[i]]?labels[option.timings[i]]+" — ":"")+line;card.append(item);});root.append(card);return;}
   const form=document.createElement("div");form.className="peri-option-grid";
   const fields={};
   for(const [key,label] of [["kcal","kcal"],["protein_g","P"],["carbs_g","HC"],["fat_g","G"]]){
    const wrapper=document.createElement("label");wrapper.textContent=label;const input=document.createElement("input");input.type="text";input.inputMode="decimal";input.value=option.totals?.[key]??"";fields[key]=input;wrapper.append(input);form.append(wrapper);
   }
   const bodyGrid=document.createElement("div");bodyGrid.className="peri-editor-body";card.append(bodyGrid);
   const leftColumn=document.createElement("div");leftColumn.className="peri-editor-left";bodyGrid.append(leftColumn,form);
   const dishName=document.createElement("label");dishName.textContent="Título da opção";const titleInput=document.createElement("input");titleInput.value=option.title||"";dishName.append(titleInput);leftColumn.append(dishName);
   const foodsLabel=document.createElement("label");foodsLabel.textContent="Alimentos e instruções (uma linha por item)";
   const intra=draft.kind==="match"&&group.meals.includes("pre");
   const timingRows=[];
   const timingOptions=[["","Sem timing específico"],["pre_warmup","Pré-aquecimento"],["post_warmup","Pós-aquecimento"],["first_half","Durante a 1.ª parte"],["half_time","Intervalo"],["second_half","Durante a 2.ª parte"],["throughout","Ao longo do jogo"]];
   const textarea=document.createElement("textarea");textarea.rows=5;textarea.value=(option.lines||[]).join("\n");
   if(intra){
    foodsLabel.textContent="Timing e alimentos";
    const rows=document.createElement("div");rows.className="peri-timing-rows";
    const addRow=(line="",timing="")=>{
     const wrap=document.createElement("div");wrap.style.cssText="display:grid;grid-template-columns:minmax(155px,1fr) minmax(200px,2fr) auto;gap:10px;align-items:center;margin:10px 0";
     const select=document.createElement("select");select.setAttribute("aria-label","Timing");
     for(const [value,label] of timingOptions){const opt=document.createElement("option");opt.value=value;opt.textContent=label;select.append(opt);}
     select.value=timing;
     const input=document.createElement("input");input.value=line;input.placeholder="Alimento, quantidade e instruções";input.setAttribute("aria-label","Alimento e instruções");
     const remove=document.createElement("button");remove.type="button";remove.textContent="Remover";remove.disabled=draft.status!=="draft";
     const row={wrap,select,input};timingRows.push(row);
     remove.onclick=()=>{wrap.remove();timingRows.splice(timingRows.indexOf(row),1);};
     wrap.append(select,input,remove);rows.append(wrap);
    };
    const lines=option.lines||[];
    lines.forEach((line,index)=>addRow(line,option.timings?.[index]||""));
    if(!lines.length)addRow();
    foodsLabel.append(rows);
    const add=document.createElement("button");add.type="button";add.textContent="+ Adicionar alimento";add.classList.add("tm-action-inline-add");add.disabled=draft.status!=="draft";add.onclick=()=>addRow();foodsLabel.append(add);
   }else foodsLabel.append(textarea);
   leftColumn.append(foodsLabel);
   /* Validation is confirmed explicitly by the save action, without a redundant checkbox. */
   const save=document.createElement("button");save.type="button";save.textContent="Validar";save.className="peri-option-validate";save.disabled=draft.status!=="draft";
   save.onclick=async()=>{
    if(!periIsCurrent(athleteId))return;
    save.disabled=true;
    const payload={group_index:gi,option_index:oi,option:{
      totals:Object.fromEntries(Object.entries(fields).map(([k,input])=>[k,input.value.trim()])),
      title:titleInput.value.trim(),lines:intra?timingRows.map(r=>r.input.value).filter(x=>x.trim()):textarea.value.split(/\r?\n/),...(intra?{timings:timingRows.filter(r=>r.input.value.trim()).map(r=>r.select.value)}:{}),reviewed:true
    }};
    try{
      await request(periEndpoint(athleteId)+"/"+encodeURIComponent(draft.id)+"/option",{method:"PUT",body:JSON.stringify(payload)});
      if(!periIsCurrent(athleteId))return;
      periUnchangedCopies.delete(draft.id);
      periMessage("");
    }catch(e){if(periIsCurrent(athleteId))periMessage(e.message);}finally{save.disabled=draft.status!=="draft";}
   };const actions=document.createElement("div");actions.className="peri-editor-footer";actions.append(save);card.append(actions);root.append(card);
  });
  if(editing&&draft.status==="draft"){
   const add=document.createElement("button");add.type="button";add.className="peri-add-option tm-action-inline-add";add.textContent="+ Adicionar opção";
   add.onclick=()=>changeOptions("option-add",{group_index:gi});
   root.append(add);
  }
 });
 if(editing&&draft.status==="draft"){
  const sectionTypes=draft.kind==="match"?[["pre_match","Pré-jogo"],["pre","Intra-jogo"],["post","Pós-jogo"]]:[["pre","Pré-treino"],["post","Pós-treino"]];
  for(const [phase,label] of sectionTypes){
   const add=document.createElement("button");add.type="button";add.className="peri-add-option peri-add-phase tm-action-inline-add";add.textContent="+ Adicionar opção · "+label;
   add.onclick=()=>changeOptions("option-add",{phase});
   root.append(add);
  }
 }
 if(editing&&draft.status==="draft"){
  const pub=document.createElement("button");pub.type="button";pub.textContent="Publicar";pub.className="peri-publish-action is-pending";
  pub.onclick=async()=>{
    if(!periIsCurrent(athleteId))return;
    if(!confirm("Confirmas a publicação? As refeições serão aplicadas aos eventos futuros, respeitando as remoções manuais."))return;
    if(!periIsCurrent(athleteId))return;
    pub.disabled=true;try{
      await request(periEndpoint(athleteId)+"/"+encodeURIComponent(draft.id)+"/publish",{method:"POST",body:JSON.stringify({confirmation:"PUBLICAR",athlete_id:athleteId})});
      if(!periIsCurrent(athleteId))return;
      periMessage("");
      periUnchangedCopies.delete(draft.id);
      await loadPeriImports();if(periIsCurrent(athleteId))root.replaceChildren();
    }catch(e){if(periIsCurrent(athleteId))periMessage("Publicação bloqueada: "+e.message);}finally{pub.disabled=false;}
  };const targetSection=[...document.querySelectorAll(".peri-plan-section")].find(el=>el.dataset.periKind===draft.kind);const actionBar=targetSection?.querySelector(".peri-plan-actions");if(actionBar){actionBar.append(pub);}else{const fallback=document.createElement("div");fallback.className="peri-publication-bar";fallback.append(pub);root.prepend(fallback);}
 }
}
$("peri-import").addEventListener("click",async()=>{
 if(!model)return;
 const athleteId=model.athlete.id;
 if(!periIsCurrent(athleteId))return;
 const file=$("peri-pdf").files?.[0];
 if(!file||file.size>3*1024*1024||!file.name.toLowerCase().endsWith(".pdf")){periMessage("Seleciona um PDF até 3 MB.");return;}
 const button=$("peri-import");button.disabled=true;periMessage("A interpretar o PDF...");
 try{
  const bytes=new Uint8Array(await file.arrayBuffer());let binary="";
  for(let i=0;i<bytes.length;i+=8192)binary+=String.fromCharCode(...bytes.subarray(i,i+8192));
  if(!periIsCurrent(athleteId))return;
  const result=await request(periEndpoint(athleteId),{method:"POST",body:JSON.stringify({kind:$("peri-kind").value,filename:file.name,pdf_base64:btoa(binary)})});
  if(!periIsCurrent(athleteId))return;
  periMessage("Rascunho importado. Confirma os alimentos e os valores nutricionais antes de publicar.");
  await loadPeriImports();
  if(periIsCurrent(athleteId))renderPeriDraft(result.draft,true,athleteId);
 }catch(e){if(periIsCurrent(athleteId))periMessage("Erro ao importar: "+e.message);}finally{button.disabled=false;}
});

let supplementDraft={plan:[],overrides:{}};
// 30/12/2026: reordenar os suplementos (⋯ › Reordenar suplementos), como os alimentos de um plano.
let supplementReorder=false;
let publishedSupplementSnapshot="[]";
let publishedSupplementExclusionsSnapshot="{}";
let supplementMatches=[];
let supplementAthleteId=null,supplementLoadRevision=0,supplementEditorReady=false;
function setSupplementEditorReady(ready){
 supplementEditorReady=ready;
 for(const id of ["supp-save","supp-add-toggle"]){
  const button=$(id);if(button)button.disabled=!ready;
 }
 syncSupplementSaveVisibility();
}
function setSupplementAssignmentOpen(open,focusSearch=false){
 const panel=$("supp-assign-inline"),toggle=$("supp-add-toggle"),search=$("supp-assign-search");
 if(!panel||!toggle||!search)return;
 if(open){
  panel.hidden=false;
  if(!panel.open)panel.showModal();
  toggle.setAttribute("aria-expanded","true");
  if(focusSearch)search.focus();
 }else{
  if(panel.open)panel.close();
  panel.hidden=true;
  toggle.setAttribute("aria-expanded","false");
  search.value="";
  $("supp-lib-select").value="";
  $("supp-search-dropdown").hidden=true;
 }
}
function resetSupplementForAthlete(athleteId){
 if(supplementAthleteId===athleteId)return;
 supplementAthleteId=athleteId;
 ++supplementLoadRevision;
 supplementDraft={plan:[],overrides:{}};supplementReorder=false;
 publishedSupplementSnapshot="[]";publishedSupplementExclusionsSnapshot="{}";supplementMatches=[];
 $("supp-base-list").replaceChildren();
 $("supp-feedback").textContent="";
 setSupplementAssignmentOpen(false);
 setSupplementEditorReady(false);
}
function supplementPublishedKey(){return JSON.stringify(supplementDraft.plan);}
function supplementExclusionsKey(){return JSON.stringify(supplementDraft.match_exclusions||{});}
function supplementPending(){
 return supplementPublishedKey()!==publishedSupplementSnapshot
  ||supplementExclusionsKey()!==publishedSupplementExclusionsSnapshot;
}
function syncSupplementSaveVisibility(){
 const save=$("supp-save"),footer=$("supp-save-footer");
 if(!save||!footer)return;
 const show=supplementEditorReady&&supplementPending();
 save.hidden=!show;
 footer.hidden=!show;
 const count=$("supp-pending-count");
 if(count){
  const saved=supplementSavedStatuses(supplementDraft.plan,publishedSupplementSnapshot);
  const added=saved.filter(x=>!x).length,kept=saved.length-added;
  const removed=Math.max(0,JSON.parse(publishedSupplementSnapshot||"[]").length-kept);
  const n=added+removed;
  count.textContent=n?n+(n===1?" suplemento":" suplementos"):"Nova ordem";
 }
}
async function loadSupplementEditor(){
 if(!model||$("athlete").value!==model.athlete.id)return;
 const athleteId=model.athlete.id;
 resetSupplementForAthlete(athleteId);
 const revision=++supplementLoadRevision;
 const stillCurrent=()=>supplementLoadRevision===revision&&supplementAthleteId===athleteId&&$("athlete").value===athleteId&&model?.athlete?.id===athleteId;
 const base="/api/v2/athletes/"+encodeURIComponent(athleteId);
 setSupplementEditorReady(false);
 try{
  const draft=await request(base+"/supplements");
  if(!stillCurrent())return;
  await loadSupplementLibrary();
  if(!stillCurrent())return;
  const today=new Date();const first=new Date(today.getFullYear(),today.getMonth(),1);const last=new Date(first);last.setDate(last.getDate()+55);
  const calendar=await request(base+"/calendar?start="+isoDay(first)+"&end="+isoDay(last));
  if(!stillCurrent())return;
  supplementDraft=draft;publishedSupplementSnapshot=supplementPublishedKey();publishedSupplementExclusionsSnapshot=supplementExclusionsKey();
  supplementMatches=calendar.matches||[];
  renderSupplementEditor();
  $("supp-feedback").textContent="";
  setSupplementEditorReady(true);
 }catch(e){
  if(!stillCurrent())return;
  $("supp-feedback").textContent="Não foi possível carregar a suplementação: "+e.message;
  throw e;
 }
}
/* Official Hugeicons Core Free SVG vectors; source: @hugeicons/core-free-icons. */
const supplementPlanActionIcons={"edit":"<svg class=\"tm-symbol\" viewBox=\"0 0 24 24\" width=\"18\" height=\"18\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.8\" stroke-linecap=\"round\" stroke-linejoin=\"round\" aria-hidden=\"true\" data-hugeicons=\"PencilEdit01Icon\"><path d=\"M14.5 5.5l4 4M5 19l1-4L16 5a1.4 1.4 0 0 1 2 0l1 1a1.4 1.4 0 0 1 0 2L9 18Z\"/></svg>","remove":"<svg class=\"tm-symbol\" viewBox=\"0 0 24 24\" width=\"18\" height=\"18\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.8\" stroke-linecap=\"round\" stroke-linejoin=\"round\" aria-hidden=\"true\" data-hugeicons=\"TrashIcon\"><path d=\"M4.5 6.5h15M9.5 6.5V5a1 1 0 0 1 1-1h3a1 1 0 0 1 1 1v1.5M6.5 6.5l.8 12a1.5 1.5 0 0 0 1.5 1.4h6.4a1.5 1.5 0 0 0 1.5-1.4l.8-12M10 10.5v6M14 10.5v6\"/></svg>"};
/* Canonical Backoffice icon-only actions.
   Reuse the approved Hugeicons SVGs without changing button behavior or
   altering controls which have visible text. New rows are also covered. */
function tmNormalizeAdminActionIcons(root){
 if(!(root instanceof Element))return;
 const buttons=root.matches?.("button")?[root]:[...root.querySelectorAll("button")];
 for(const button of buttons){
  if(!button.querySelector("svg"))continue;
  if((button.textContent||"").trim())continue;
  const label=(button.getAttribute("aria-label")||button.getAttribute("title")||"").trim();
  const kind=/^(editar|edit)(?:\b|\s)/i.test(label)?"edit":/^(eliminar|apagar|remover|delete)(?:\b|\s)/i.test(label)?"remove":null;
  if(!kind)continue;
  const old=button.querySelector("svg");
  if(old.classList.contains("tm-symbol")||button.hasAttribute("data-tm-glyph"))continue; // 01/12: ícones do conjunto único ficam como estão
  if(old.getAttribute("data-hugeicons")===(kind==="edit"?"PencilEdit01Icon":"TrashIcon"))continue;
  old.outerHTML=supplementPlanActionIcons[kind];
 }
}
const tmAdminIconRoot=document.getElementById("admin-workspace");
if(tmAdminIconRoot){
 tmNormalizeAdminActionIcons(tmAdminIconRoot);
 const tmActionObserver=new MutationObserver(records=>{
  for(const record of records)for(const item of record.addedNodes){
   if(item instanceof Element)tmNormalizeAdminActionIcons(item);
  }
 });
 tmActionObserver.observe(tmAdminIconRoot,{childList:true,subtree:true});
}
function supplementSavedStatuses(plan,publishedSnapshot){
 const savedCounts=new Map();
 for(const oldItem of JSON.parse(publishedSnapshot||"[]")){
  const key=JSON.stringify(oldItem);
  savedCounts.set(key,(savedCounts.get(key)||0)+1);
 }
 return plan.map(item=>{
  const key=JSON.stringify(item),count=savedCounts.get(key)||0;
  if(count)savedCounts.set(key,count-1);
  return count>0;
 });
}

/* Backoffice supplementation editor: the base fields are represented by
   Prescription 1. Nothing is published until the page's Guardar is used. */
function openSupplementPrescriptionDialog(item){
 if(!supplementEditorReady)return;
 const dialog=document.createElement("dialog");dialog.className="tm-supp-prescription-dialog";
 dialog.setAttribute("aria-label","Editar prescrições de "+item.name);
 const panel=document.createElement("div");panel.className="tm-supp-modal-panel";
 const header=document.createElement("div");header.className="tm-supp-modal-header";
 const heading=document.createElement("div");heading.className="tm-supp-modal-heading";
 const title=document.createElement("h3");title.textContent=item.name;
 const subtitle=document.createElement("p");subtitle.textContent="Editar prescrições";
 heading.append(title,subtitle);
 const close=document.createElement("button");close.type="button";close.className="tm-supp-modal-close";
 close.textContent="×";close.setAttribute("aria-label","Fechar edição");
 close.onclick=()=>dialog.close();header.append(heading,close);
 const content=document.createElement("div");content.className="tm-supp-modal-content";
 const ruleList=document.createElement("div");ruleList.className="tm-supp-modal-rules";
 const rows=[];
 const frequency=[["daily","Diária"],["training","Dias de treino"],["md-1","MD-1"],["match","Dia de jogo (MD)"],["md+1","MD+1"]];
 const moments=[["","Sem associação"],["breakfast","Pequeno-almoço"],["lunch","Almoço"],["lunch_or_dinner","Almoço ou jantar"],["snack","Lanche"],["dinner","Jantar"],["supper","Ceia"],["training","Treino"],["match","Jogo"]];
 const inputField=(labelText,value,options=null)=>{
  const field=document.createElement("label");field.className="tm-supp-modal-field";
  const label=document.createElement("span");label.textContent=labelText;
  const input=options?document.createElement("select"):document.createElement("input");
  if(options){
   for(const [key,text] of options){const option=document.createElement("option");option.value=key;option.textContent=text;input.append(option);}
   if(value&&!options.some(option=>option[0]===value)){
    const custom=document.createElement("option");custom.value=value;custom.textContent=value;input.append(custom);
   }
  }else input.type="text";
  input.value=value||"";field.append(label,input);return {field,input};
 };
 const feedback=document.createElement("p");feedback.className="tm-supp-modal-error";feedback.setAttribute("role","alert");feedback.hidden=true;
 const add=document.createElement("button");add.type="button";add.className="tm-supp-modal-add";
 add.textContent="+ Outra prescrição";add.classList.add("tm-action-inline-add");
 const refresh=()=>{
  rows.forEach((r,i)=>{
   r.heading.textContent="Prescrição "+(i+1);
   r.remove.disabled=rows.length===1;
   r.choice.field.hidden=i===0;
  });
  add.disabled=rows.length>=12;
  feedback.hidden=true;feedback.textContent="";
 };
 const appendRule=(source={})=>{
  if(rows.length>=12)return;
  const section=document.createElement("section");section.className="tm-supp-modal-rule";
  const head=document.createElement("div");head.className="tm-supp-modal-rule-head";
  const title=document.createElement("strong");
  const remove=document.createElement("button");remove.type="button";remove.className="tm-supp-modal-remove";
  remove.innerHTML=supplementPlanActionIcons.remove;remove.title="Remover prescrição";remove.setAttribute("aria-label","Remover esta prescrição");
  head.append(title,remove);section.append(head);
  const grid=document.createElement("div");grid.className="tm-supp-modal-grid";
  const freq=inputField("Frequência",source.rule||"daily",frequency);
  const dose=inputField("Dose",source.dose||"");
  const moment=inputField("Associar a",source.moment||"",moments);
  const timing=inputField("Momento ou condição",source.timing_text||"");
  dose.input.maxLength=120;timing.input.maxLength=240;
  grid.append(freq.field,dose.field,moment.field,timing.field);section.append(grid);
  const note=inputField("Instruções específicas",source.note&&source.note!==item.note?source.note:"");note.input.placeholder="Opcional";
  note.field.classList.add("tm-supp-modal-wide");note.input.maxLength=400;
  section.append(note.field);
  const choice=inputField("Se coincidir com outra prescrição no mesmo dia",source.overlap_mode||"",[
   ["","Selecionar como apresentar"],["add","Mostrar ambas as prescrições"],["replace","Mostrar apenas esta prescrição"]
  ]);
  choice.field.classList.add("tm-supp-modal-overlap-choice");
  const warning=document.createElement("p");warning.className="tm-supp-modal-overlap-warning";
  warning.textContent="Atenção: se as regras coincidirem, confirma se as duas tomas devem aparecer no mesmo dia ou se esta substitui as anteriores.";
  choice.field.append(warning);section.append(choice.field);
  const r={section,heading:title,remove,freq,dose,moment,timing,note,choice};
  remove.onclick=()=>{if(rows.length<=1)return;const i=rows.indexOf(r);if(i>=0)rows.splice(i,1);section.remove();refresh();};
  rows.push(r);ruleList.append(section);refresh();
  if(dialog.open)window.tmEnhanceSelects?.();
 };
 const entries=item.prescriptions?.length?item.prescriptions:[{rule:item.rule,dose:item.dose,moment:item.moment,timing_text:item.timing_text,note:item.note}];
 entries.forEach(appendRule);
 add.onclick=()=>appendRule({rule:"daily",dose:item.dose,moment:"",timing_text:"",note:""});
 content.append(ruleList,add);
 const common=inputField("Instruções gerais",item.note||"");
 common.field.classList.add("tm-supp-modal-general");
 const noteBox=document.createElement("textarea");noteBox.rows=2;noteBox.maxLength=400;noteBox.placeholder="Opcional";noteBox.value=item.note||"";
 common.input.replaceWith(noteBox);common.input=noteBox;
 content.append(common.field,feedback);
 const footer=document.createElement("div");footer.className="tm-supp-modal-footer";
 const cancel=document.createElement("button");cancel.type="button";cancel.className="tm-supp-modal-cancel";cancel.textContent="Cancelar";cancel.onclick=()=>dialog.close();
 const apply=document.createElement("button");apply.type="button";apply.className="tm-supp-modal-apply";apply.textContent="Guardar";apply.dataset.tmBtn="save";
 apply.onclick=()=>{
  if(!supplementEditorReady)return dialog.close();
  const invalid=rows.findIndex((r,i)=>!r.dose.input.value.trim()||(i>0&&!r.choice.input.value));
  if(invalid>=0){
   feedback.hidden=false;
   feedback.textContent=!rows[invalid].dose.input.value.trim()?"Preenche a dose da Prescrição "+(invalid+1)+".":"Confirma como tratar tomas que coincidam na Prescrição "+(invalid+1)+".";
   (!rows[invalid].dose.input.value.trim()?rows[invalid].dose.input:rows[invalid].choice.input).focus();
   return;
  }
  const generalNote=common.input.value.trim();
  const entries=rows.map((r,i)=>{
   const p={rule:r.freq.input.value,dose:r.dose.input.value.trim(),moment:r.moment.input.value,timing_text:r.timing.input.value.trim(),note:r.note.input.value.trim()||generalNote};
   if(i>0)p.overlap_mode=r.choice.input.value;
   return p;
  });
  item.prescriptions=entries;
  item.rule=entries[0].rule;item.dose=entries[0].dose;
  item.moment=entries[0].moment;item.timing_text=entries[0].timing_text;
  item.note=generalNote;
  dialog.close();renderSupplementEditor();$("supp-feedback").textContent="";
 };
 footer.append(cancel,apply);panel.append(header,content,footer);dialog.append(panel);
 dialog.addEventListener("click",e=>{if(e.target===dialog)dialog.close();});
 dialog.addEventListener("close",()=>dialog.remove(),{once:true});
 dialog.addEventListener("keydown",e=>{if(e.key==="Enter"&&!e.shiftKey&&!e.altKey&&e.target instanceof HTMLInputElement){e.preventDefault();apply.click();}});
 document.body.append(dialog);dialog.showModal();
 close.focus();
}
function renderSupplementEditor(){
 const list=$("supp-base-list");list.replaceChildren();
 const labels={daily:"Diária",training:"Treino",match:"MD","md-1":"MD-1","md+1":"MD+1",breakfast:"Pequeno-almoço",lunch:"Almoço",lunch_or_dinner:"Almoço ou jantar",dinner:"Jantar",snack:"Lanche",supper:"Ceia"};
 const savedStatuses=supplementSavedStatuses(supplementDraft.plan,publishedSupplementSnapshot);
 for(const [i,item] of supplementDraft.plan.entries()){
  const saved=savedStatuses[i];
  const row=document.createElement("div");row.className="event-admin-row supp-associated-row";row.classList.add(saved?"supp-published":"supp-pending");
  const label=document.createElement("span");label.className="supp-associated-label";
  const headline=document.createElement("span");headline.className="supp-associated-headline";
  const name=document.createElement("span");name.className="supp-associated-name";name.textContent=item.name;
  const statusChip=document.createElement("span");statusChip.className="supp-status-chip "+(saved?"supp-status-saved":"supp-status-pending");statusChip.textContent=saved?"Guardado":"Pendente";
  headline.append(name);
  const rules=item.prescriptions?.length?item.prescriptions:[item];
  const frequencies=document.createElement("div");frequencies.className="supp-frequency-list";
  for(const [index,p] of rules.entries()){
   const chip=document.createElement("span");chip.className="supp-frequency-chip";
   chip.textContent=(rules.length>1?"Prescrição "+(index+1)+" · ":"")+(labels[p.rule]||p.rule||"Diária");
   frequencies.append(chip);
  }
  const protocol=document.createElement("span");protocol.className="supp-associated-protocol";
  protocol.textContent=rules.map(p=>[p.dose,p.timing_text||labels[p.moment]||p.moment||"Sem associação"].filter(Boolean).join(" · ")).join("  |  ");
  const badges=document.createElement("div");badges.className="supp-associated-badges";
  badges.append(statusChip,frequencies);
  label.append(headline,protocol,badges);
  const edit=document.createElement("button");edit.type="button";edit.className="supp-item-action supp-item-edit";
  edit.innerHTML=supplementPlanActionIcons.edit;edit.setAttribute("aria-label","Editar suplemento "+item.name);edit.title="Editar "+item.name;
  edit.onclick=()=>openSupplementPrescriptionDialog(item);
  const remove=document.createElement("button");remove.type="button";remove.className="supp-item-action supp-item-remove";
  remove.innerHTML=supplementPlanActionIcons.remove;remove.setAttribute("aria-label","Remover suplemento "+item.name);remove.title="Remover "+item.name;
  remove.onclick=()=>{supplementDraft.plan.splice(i,1);$("supp-feedback").textContent="";renderSupplementEditor();};
  const controls=document.createElement("div");controls.className="supp-associated-actions";controls.append(edit,remove);
  if(supplementReorder){
   const handle=document.createElement("button");handle.type="button";handle.className="supp-drag-handle";handle.textContent="⠿";
   handle.setAttribute("aria-label","Arrastar "+item.name+" para reordenar (Alt + ↑/↓)");handle.title="Arrastar para reordenar";handle.dataset.suppIndex=String(i);
   row.append(handle,label);
  }else row.append(label,controls);
  list.append(row);
 }
 list.classList.toggle("is-reordering",supplementReorder);
 if(supplementReorder)bindSupplementSort(list);
 syncSupplementReorderTools();
 syncSupplementSaveVisibility();
}
/* ⋯ ao lado de «+ Adicionar» (só com 2 ou mais suplementos) e «Concluir» enquanto se reordena. */
function syncSupplementReorderTools(){
 const toolbar=document.querySelector("#supplements-panel .supp-associated-toolbar"),add=$("supp-add-toggle");
 if(!toolbar||!add)return;
 let more=$("supp-more"),done=$("supp-reorder-done");
 if(!more){
  more=document.createElement("button");more.type="button";more.id="supp-more";more.className="supp-more-button";more.textContent="⋯";
  more.setAttribute("aria-label","Mais ações dos suplementos");more.title="Mais ações";more.setAttribute("aria-haspopup","menu");more.setAttribute("aria-expanded","false");
  more.onclick=e=>{e.stopPropagation();toggleSupplementMoreMenu(more)};
  toolbar.insertBefore(more,add);
 }
 if(!done){
  done=document.createElement("button");done.type="button";done.id="supp-reorder-done";done.className="supp-reorder-done";done.textContent="Concluir";
  done.onclick=()=>setSupplementReorder(false);
  toolbar.append(done);
 }
 more.hidden=supplementReorder||supplementDraft.plan.length<2;
 add.hidden=supplementReorder;
 done.hidden=!supplementReorder;
}
function closeSupplementMoreMenu(){const m=document.querySelector(".supp-more-menu");if(m)m.remove();$("supp-more")?.setAttribute("aria-expanded","false");}
function toggleSupplementMoreMenu(btn){
 if(document.querySelector(".supp-more-menu")){closeSupplementMoreMenu();return;}
 const menu=document.createElement("div");menu.className="tm-row-menu supp-more-menu";menu.setAttribute("role","menu");
 const item=document.createElement("button");item.type="button";item.setAttribute("role","menuitem");
 item.innerHTML='<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M8 4v16M4.5 7.5 8 4l3.5 3.5M16 20V4M12.5 16.5 16 20l3.5-3.5"/></svg><span>Reordenar suplementos</span>';
 item.onclick=()=>{closeSupplementMoreMenu();setSupplementReorder(true);};
 menu.append(item);document.body.append(menu);
 const r=btn.getBoundingClientRect();menu.style.top=(r.bottom+6)+"px";menu.style.left=Math.max(8,r.right-menu.offsetWidth)+"px";
 btn.setAttribute("aria-expanded","true");item.focus();
}
document.addEventListener("click",e=>{if(!e.target.closest?.(".supp-more-menu,#supp-more"))closeSupplementMoreMenu();});
document.addEventListener("keydown",e=>{if(e.key!=="Escape")return;closeSupplementMoreMenu();if(supplementReorder)setSupplementReorder(false);});
document.addEventListener("click",e=>{if(!supplementReorder)return;const t=e.target;if(!t.isConnected||t.closest?.("#supp-base-list,.supp-associated-toolbar,.supp-more-menu"))return;setSupplementReorder(false);});
function setSupplementReorder(on){supplementReorder=!!on&&supplementDraft.plan.length>1;setSupplementAssignmentOpen(false);renderSupplementEditor();if(on)$("supp-base-list").querySelector(".supp-drag-handle")?.focus();}
function moveSupplement(from,to){
 const plan=supplementDraft.plan;if(to<0||to>=plan.length||from===to)return false;
 const [it]=plan.splice(from,1);plan.splice(to,0,it);$("supp-feedback").textContent="";return true;
}
/* Arrastar com ponteiro (rato e dedo) e Alt + ↑/↓ no teclado. */
function bindSupplementSort(list){
 const rows=()=>[...list.querySelectorAll(".supp-associated-row")];
 list.querySelectorAll(".supp-drag-handle").forEach(handle=>{
  handle.onkeydown=e=>{
   if(!e.altKey||!["ArrowUp","ArrowDown"].includes(e.key))return;
   e.preventDefault();const from=Number(handle.dataset.suppIndex),to=from+(e.key==="ArrowUp"?-1:1);
   if(moveSupplement(from,to)){renderSupplementEditor();list.querySelector('.supp-drag-handle[data-supp-index="'+to+'"]')?.focus();}
  };
  handle.onpointerdown=event=>{
   if(event.button!==undefined&&event.button!==0)return;
   const row=handle.closest(".supp-associated-row");if(!row)return;
   event.preventDefault();
   const all=rows(),from=all.indexOf(row),rects=all.map(r=>r.getBoundingClientRect());
   const startY=event.clientY;let to=from;
   try{handle.setPointerCapture(event.pointerId)}catch{}
   row.classList.add("is-dragging");
   all.forEach(r=>{if(r!==row)r.style.transition="transform .18s cubic-bezier(.2,.8,.2,1)"});
   const move=e=>{
    const dy=e.clientY-startY;row.style.transform="translate3d(0,"+dy+"px,0)";
    const centre=rects[from].top+rects[from].height/2+dy;let next=from;
    for(let i=0;i<all.length;i++){if(i===from)continue;const mid=rects[i].top+rects[i].height/2;if(i<from&&centre<mid)next=Math.min(next,i);if(i>from&&centre>mid)next=Math.max(next,i);}
    to=next;const h=rects[from].height;
    all.forEach((r,i)=>{if(r===row)return;const shift=(from<to&&i>from&&i<=to)?-h:(from>to&&i<from&&i>=to)?h:0;r.style.transform=shift?"translate3d(0,"+shift+"px,0)":"";});
   };
   const end=()=>{
    handle.removeEventListener("pointermove",move);handle.removeEventListener("pointerup",end);handle.removeEventListener("pointercancel",end);
    all.forEach(r=>{r.style.transform="";r.style.transition="";});row.classList.remove("is-dragging");
    if(moveSupplement(from,to))renderSupplementEditor();
   };
   handle.addEventListener("pointermove",move);handle.addEventListener("pointerup",end);handle.addEventListener("pointercancel",end);
  };
 });
}
function supplementNeedingOverlapConfirmation(){
 const saved=supplementSavedStatuses(supplementDraft.plan,publishedSupplementSnapshot);
 return supplementDraft.plan.find((item,index)=>
  !saved[index]&&(item.prescriptions||[]).some((p,i)=>i>0&&!["add","replace"].includes(p.overlap_mode))
 );
}
$("supp-save").onclick=async()=>{
 const athleteId=supplementAthleteId,revision=supplementLoadRevision;
 const stillCurrent=()=>supplementLoadRevision===revision&&supplementAthleteId===athleteId&&$("athlete").value===athleteId&&model?.athlete?.id===athleteId;
 if(!supplementEditorReady||!athleteId||!stillCurrent())return;
 const unconfirmed=supplementNeedingOverlapConfirmation();
 if(unconfirmed){
  $("supp-feedback").textContent="Confirma se as prescrições coincidentes devem aparecer ambas ou apenas a mais recente.";
  openSupplementPrescriptionDialog(unconfirmed);
  return;
 }
 setSupplementEditorReady(false);
 try{
  const published=await request("/api/v2/athletes/"+encodeURIComponent(athleteId)+"/supplements",{method:"PUT",body:JSON.stringify(supplementDraft)});
  if(!stillCurrent())return;
  supplementDraft=published;publishedSupplementSnapshot=supplementPublishedKey();publishedSupplementExclusionsSnapshot=supplementExclusionsKey();
  renderSupplementEditor();$("supp-feedback").textContent="";
  const toast=$("planning-color-toast");
  if(toast){if(toast.parentElement!==document.body)document.body.append(toast);toast.dataset.source="supplements";toast.textContent="";void toast.offsetWidth;toast.textContent="Suplementação guardada";setTimeout(()=>{if(toast.textContent==="Suplementação guardada")toast.textContent="";},3000);}
 }catch(e){
  if(stillCurrent())$("supp-feedback").textContent="Não foi possível guardar: "+e.message;
 }finally{
  if(stillCurrent())setSupplementEditorReady(true);
 }
};

$("supp-undo").onclick=()=>{
 if(!supplementEditorReady)return;
 supplementDraft.plan=JSON.parse(publishedSupplementSnapshot||"[]");
 supplementDraft.match_exclusions=JSON.parse(publishedSupplementExclusionsSnapshot||"{}");
 $("supp-feedback").textContent="";renderSupplementEditor();
};
let libraryPrescriptionRows=[];
function renderLibraryPrescriptionRules(values){
 const host=$("supp-lib-prescriptions");host.replaceChildren();libraryPrescriptionRows=[];
 const add=(source={})=>{
  const entry=document.createElement("div");entry.className="supp-prescription-rule";const fields={};
  for(const [key,title,options] of [["rule","Frequência",[["daily","Diária"],["training","Treino"],["md-1","MD-1"],["match","MD"],["md+1","MD+1"]]],["dose","Dose",null],["moment","Associar a",[["","Sem associação"],["breakfast","Pequeno-almoço"],["lunch","Almoço"],["lunch_or_dinner","Almoço ou jantar"],["snack","Lanche"],["dinner","Jantar"],["supper","Ceia"],["training","Treino"],["match","Jogo"]]],["timing_text","Momento da toma",null]]){
   const wrap=document.createElement("label");wrap.className="tm-supp-two-line-field";const caption=document.createElement("span");caption.textContent=title;wrap.append(caption);const input=options?document.createElement("select"):document.createElement("input");
   if(options)for(const [value,label] of options){const opt=document.createElement("option");opt.value=value;opt.textContent=label;input.append(opt);}
   input.value=source[key]||"";fields[key]=input;wrap.append(input);entry.append(wrap);
  }
  const remove=document.createElement("button");remove.type="button";remove.textContent="Remover toma";remove.onclick=()=>{entry.remove();libraryPrescriptionRows=libraryPrescriptionRows.filter(x=>x!==fields);};entry.append(remove);libraryPrescriptionRows.push(fields);host.append(entry);
 };
 (values&&values.length?values:[{rule:$("supp-lib-rule").value,dose:$("supp-lib-dose").value,moment:$("supp-lib-moment").value,timing_text:$("supp-lib-timing").value}]).forEach(add);
 $("supp-lib-add-rule").onclick=()=>add({rule:"daily",dose:"",moment:"",timing_text:""});
}
let supplementLibrary=[];
let supplementLibraryPage=1;
const supplementLibraryPageSize=15;
const normalizeSupplementQuery=value=>String(value||"").normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLocaleLowerCase("pt-PT");
const supplementRank=(item,q)=>{const name=normalizeSupplementQuery(item.name);return !q||name.startsWith(q)?0:name.split(/\s+/).some(word=>word.startsWith(q))?1:name.includes(q)?2:3;};

function filterSupplementLists(){
 const q=normalizeSupplementQuery($("supp-assign-search").value.trim());
 const lq=normalizeSupplementQuery($("supp-library-search").value.trim());
 const select=$("supp-lib-select"),previous=select.value,list=$("supp-lib-list");
 const emptyNotice=$("supp-library-empty");
 const pager=$("supp-library-pagination");
 select.replaceChildren();list.replaceChildren();
 const matches=[...supplementLibrary].sort((a,b)=>supplementRank(a,q)-supplementRank(b,q)||normalizeSupplementQuery(a.name).localeCompare(normalizeSupplementQuery(b.name),"pt")).filter(item=>normalizeSupplementQuery([item.name,item.dose,item.note,item.timing_text].join(" ")).includes(lq));
 const totalPages=Math.max(1,Math.ceil(matches.length/supplementLibraryPageSize));
 supplementLibraryPage=Math.min(Math.max(1,supplementLibraryPage),totalPages);
 const firstVisible=(supplementLibraryPage-1)*supplementLibraryPageSize;
 const pageItems=new Set(matches.slice(firstVisible,firstVisible+supplementLibraryPageSize).map(item=>String(item.id)));
 const empty=document.createElement("option");empty.value="";empty.textContent="Selecionar...";select.append(empty);
 const frequencyNames={daily:"Diária",training:"Treino",match:"MD","md-1":"MD-1","md+1":"MD+1"};
 const momentNames={breakfast:"Pequeno-almoço",lunch:"Almoço",lunch_or_dinner:"Almoço ou jantar",snack:"Lanche",dinner:"Jantar",supper:"Ceia",training:"Treino",match:"Jogo"};
 let visible=0;
 for(const item of [...supplementLibrary].sort((a,b)=>supplementRank(a,q)-supplementRank(b,q)||normalizeSupplementQuery(a.name).localeCompare(normalizeSupplementQuery(b.name),"pt"))){
  const hay=normalizeSupplementQuery([item.name,item.dose,item.note,item.timing_text].join(" "));
  if(hay.includes(q)){const opt=document.createElement("option");opt.value=item.id;opt.textContent=item.name;select.append(opt);}
  if(lq&&!hay.includes(lq))continue;
  visible++;
  if(!pageItems.has(String(item.id)))continue;
  const row=document.createElement("tr");
  const nameCell=document.createElement("td"),nameWrap=document.createElement("div");nameWrap.className="tm-supp-table-name";
  if(item.has_image){const img=document.createElement("img");img.src="/api/v2/supplement-library/"+encodeURIComponent(item.id)+"/image";img.alt="";img.loading="lazy";nameWrap.append(img);}
  const name=document.createElement("strong");name.textContent=item.name;nameWrap.append(name);nameCell.append(nameWrap);
  const rules=item.prescriptions?.length?item.prescriptions:[item];
  const doseCell=document.createElement("td"),momentCell=document.createElement("td"),frequencyCell=document.createElement("td");
  doseCell.textContent=rules.map(p=>p.dose||"—").join(" | ");
  momentCell.textContent=rules.map(p=>p.timing_text||momentNames[p.moment]||"Sem associação").join(" | ");
  for(const rule of rules){const chip=document.createElement("span");chip.className="tm-supp-table-frequency";chip.textContent=frequencyNames[rule.rule]||rule.rule||"Diária";frequencyCell.append(chip);}
  const actions=document.createElement("td");actions.className="tm-supp-table-actions";
  const edit=document.createElement("button");edit.type="button";edit.className="tm-supp-library-edit";edit.innerHTML='<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14.5 5.5l4 4M5 19l1-4L16 5a1.4 1.4 0 0 1 2 0l1 1a1.4 1.4 0 0 1 0 2L9 18Z"/></svg>';edit.setAttribute("aria-label","Editar "+item.name);edit.title="Editar "+item.name;
  edit.onclick=()=>{
   $("supp-lib-name").value=item.name;$("supp-lib-dose").value=item.dose;
   $("supp-lib-moment").value=item.moment;$("supp-lib-rule").value=item.rule;
   $("supp-lib-timing").value=item.timing_text||"";$("supp-lib-note").value=item.note||"";
   $("supp-lib-save").dataset.editId=item.id;renderLibraryPrescriptionRules(item.prescriptions);
   const panel=$("supp-library-editor");panel.open=true;panel.querySelector("summary").textContent="Editar suplemento";
   const dialog=$("supp-library-dialog");if(dialog&&!dialog.open)dialog.showModal();
   $("supp-lib-name").focus();
  };
  const remove=document.createElement("button");remove.type="button";remove.className="tm-supp-library-remove";remove.innerHTML=supplementPlanActionIcons.remove;remove.setAttribute("aria-label","Remover "+item.name);remove.title="Remover "+item.name;
  remove.onclick=async()=>{if(!confirm("Remover este produto da biblioteca? As prescrições já atribuídas aos jogadores não serão alteradas."))return;try{await request("/api/v2/supplement-library/"+encodeURIComponent(item.id),{method:"DELETE"});await loadSupplementLibrary();}catch(e){$("supp-lib-feedback").textContent="Não foi possível remover: "+e.message;}};
  actions.append(edit,remove);row.append(nameCell,doseCell,momentCell,frequencyCell,actions);
  if(item.has_image){const photoCell=document.createElement("td");photoCell.className="tm-supp-mobile-photo-cell";const photo=nameWrap.querySelector("img");if(photo){const mobilePhoto=photo.cloneNode(true);mobilePhoto.alt="";photoCell.append(mobilePhoto);row.append(photoCell);}}
  list.append(row);
 }
 if(emptyNotice)emptyNotice.hidden=visible>0;
 if([...select.options].some(option=>option.value===previous))select.value=previous;
 if(pager){
  pager.replaceChildren();
  pager.hidden=totalPages<=1;
  if(totalPages>1){
   const previous=document.createElement("button");previous.type="button";previous.textContent="Anterior";previous.disabled=supplementLibraryPage<=1;
   previous.onclick=()=>{supplementLibraryPage--;filterSupplementLists();};
   const label=document.createElement("span");label.textContent="Página "+supplementLibraryPage+" de "+totalPages;
   const next=document.createElement("button");next.type="button";next.textContent="Seguinte";next.disabled=supplementLibraryPage>=totalPages;
   next.onclick=()=>{supplementLibraryPage++;filterSupplementLists();};
   pager.append(previous,label,next);
  }
 }
}

const supplementSearchInput=$("supp-assign-search"),supplementDropdown=$("supp-search-dropdown");
$("supp-add-toggle").onclick=()=>{
 if(!supplementEditorReady)return;
 const opening=!$("supp-assign-inline").open;
 setSupplementAssignmentOpen(opening,opening);
};
$("supp-select-close").onclick=()=>setSupplementAssignmentOpen(false);
$("supp-assign-inline").addEventListener("cancel",event=>{
 event.preventDefault();
 setSupplementAssignmentOpen(false);
});
$("supp-assign-inline").addEventListener("click",event=>{
 if(event.target===$("supp-assign-inline"))setSupplementAssignmentOpen(false);
});
$("supp-assign-inline").addEventListener("close",()=>{
 setSupplementAssignmentOpen(false);
});

function showSupplementDropdown(){const q=normalizeSupplementQuery(supplementSearchInput.value.trim());supplementDropdown.replaceChildren();const matches=[...supplementLibrary].filter(item=>normalizeSupplementQuery([item.name,item.dose,item.note,item.timing_text].join(" ")).includes(q)).sort((a,b)=>supplementRank(a,q)-supplementRank(b,q)||normalizeSupplementQuery(a.name).localeCompare(normalizeSupplementQuery(b.name),"pt")).slice(0,60);for(const item of matches){const button=document.createElement("button");button.type="button";button.className="supp-search-result";button.setAttribute("role","option");const resultName=document.createElement("span");resultName.className="supp-search-result-name";resultName.textContent=item.name;button.append(resultName);if(supplementDraft.plan.some(x=>item.id&&x.library_id===item.id)){const linked=document.createElement("small");linked.className="supp-search-result-linked";linked.textContent="Já associado";button.append(linked);}button.addEventListener("pointerdown",e=>e.preventDefault());button.onclick=()=>addSupplementFromLibrary(item);supplementDropdown.append(button);}if(!matches.length){const empty=document.createElement("div");empty.className="supp-search-empty";empty.textContent="Sem resultados";supplementDropdown.append(empty);}supplementDropdown.hidden=false;}
supplementSearchInput.addEventListener("focus",showSupplementDropdown);
supplementSearchInput.addEventListener("input",showSupplementDropdown);
supplementSearchInput.addEventListener("keydown",e=>{if(e.key==="Escape"){e.preventDefault();setSupplementAssignmentOpen(false);$("supp-add-toggle").focus();}if(e.key==="Enter"&&!supplementDropdown.hidden){const first=supplementDropdown.querySelector("button");if(first){e.preventDefault();first.click();}}});
supplementSearchInput.addEventListener("blur",()=>{setTimeout(()=>{supplementDropdown.hidden=true;},120);});
$("supp-assign-search").addEventListener("input",()=>{const exact=supplementLibrary.find(x=>x.name.toLocaleLowerCase("pt-PT")===$("supp-assign-search").value.trim().toLocaleLowerCase("pt-PT"));$("supp-lib-select").value=exact?.id||"";});
$("supp-library-search").addEventListener("input",()=>{supplementLibraryPage=1;filterSupplementLists();});
async function loadSupplementLibrary(){
 const data=await request("/api/v2/supplement-library");supplementLibrary=data.items||[];
 filterSupplementLists();
}
window.tmLoadSupplementLibrary=loadSupplementLibrary;
$("supp-lib-save").onclick=async()=>{
 const button=$("supp-lib-save");button.disabled=true;
 try{
  const file=$("supp-lib-image").files?.[0];let imageData;
  if(file){
   if(file.size>250000)throw Error("A imagem deve ter menos de 250 KB.");
   const bytes=new Uint8Array(await file.arrayBuffer());
   let binary="";for(let i=0;i<bytes.length;i+=8192)binary+=String.fromCharCode(...bytes.slice(i,i+8192));
   imageData=btoa(binary);
  }
  const payload={id:button.dataset.editId||undefined,name:$("supp-lib-name").value,dose:$("supp-lib-dose").value,
   moment:$("supp-lib-moment").value,rule:$("supp-lib-rule").value,
   timing_text:$("supp-lib-timing").value,note:$("supp-lib-note").value};
  if(!libraryPrescriptionRows.length||libraryPrescriptionRows.some(r=>!r.dose.value.trim()))throw Error("Preenche pelo menos uma toma com dose.");
  payload.prescriptions=libraryPrescriptionRows.map(r=>({rule:r.rule.value,dose:r.dose.value.trim(),moment:r.moment.value,timing_text:r.timing_text.value.trim(),note:payload.note}));
  if(imageData!==undefined)payload.image_data=imageData;
  await request("/api/v2/supplement-library",{method:"POST",body:JSON.stringify(payload)});
  delete button.dataset.editId;$("supp-lib-image").value="";
  $("supp-lib-feedback").textContent="Suplemento guardado na biblioteca.";
  await loadSupplementLibrary();
  $("supp-library-editor").open=false;
  const dialog=$("supp-library-dialog");if(dialog?.open)dialog.close();
  resetSupplementLibraryForm();
 }catch(e){$("supp-lib-feedback").textContent=e.message;}finally{button.disabled=false;}
};
function addSupplementFromLibrary(item){
 if(!supplementEditorReady||!item)return;
 const existing=supplementDraft.plan.find(x=>item.id&&x.library_id===item.id);
 if(existing){
  setSupplementAssignmentOpen(false);
  $("supp-feedback").textContent="Este suplemento já está associado. Podes acrescentar outra prescrição na edição.";
  openSupplementPrescriptionDialog(existing);
  return;
 }
 if(!item.prescriptions?.length && /MD-1|MD\+1|MD e|Variável|Conforme descrito|dias sem treino|dias com treino|Fase de carga/i.test([item.timing_text,item.note,item.dose].join(" "))){
  $("supp-feedback").textContent="Este protocolo exige revisão da regra antes de ser associado ao jogador.";
  return;
 }
 const associated={library_id:item.id,name:item.name,dose:item.dose,moment:item.moment,rule:item.rule,note:item.note,timing_text:item.timing_text,...(item.prescriptions?.length?{prescriptions:item.prescriptions.map(p=>({...p}))}:{})};
 supplementDraft.plan.push(associated);
 renderSupplementEditor();
 setSupplementAssignmentOpen(false);
 $("supp-feedback").textContent="";
 $("supp-add-toggle").focus();
 if(associated.prescriptions?.length>1&&associated.prescriptions.some((p,i)=>i>0&&!["add","replace"].includes(p.overlap_mode))){
  openSupplementPrescriptionDialog(associated);
 }
}

$("supp-transfer-import").onclick=async()=>{
 const file=$("supp-transfer-file").files?.[0],feedback=$("supp-transfer-feedback");
 if(!file||file.size>5*1024*1024){feedback.textContent="Seleciona o JSON exportado da app de testes (até 5 MB).";return;}
 const button=$("supp-transfer-import");button.disabled=true;feedback.textContent="A importar biblioteca…";
 try{
  const payload=JSON.parse(await file.text());
  const result=await request("/api/v2/supplement-library/transfer",{method:"POST",body:JSON.stringify(payload)});
  feedback.textContent=result.imported+" suplementos importados de "+result.total+". Os existentes não foram substituídos.";
  await loadSupplementLibrary();
 }catch(e){feedback.textContent="Não foi possível importar: "+e.message;}
 finally{button.disabled=false;}
};
let supplementBulkPackage="";
$("supp-bulk-preview").onclick=async()=>{
 const file=$("supp-bulk-file").files?.[0],feedback=$("supp-bulk-results");
 if(!file||file.size>5*1024*1024){feedback.textContent="Seleciona o ZIP preparado até 5 MB.";return;}
 $("supp-bulk-confirm").hidden=true;supplementBulkPackage="";
 try{
  const bytes=new Uint8Array(await file.arrayBuffer());let binary="";
  for(let i=0;i<bytes.length;i+=8192)binary+=String.fromCharCode(...bytes.subarray(i,i+8192));
  const encoded=btoa(binary);
  const result=await request("/api/v2/supplement-library/bulk-preview",{method:"POST",body:JSON.stringify({package_base64:encoded})});
  supplementBulkPackage=encoded;
  feedback.textContent=result.total+" registos · "+result.existing+" já existentes · "+result.to_add+" novos · "+result.review+" protocolos a rever após importação.";
  $("supp-bulk-confirm").hidden=result.to_add===0;
 }catch(e){feedback.textContent="Não foi possível analisar o pacote: "+e.message;}
};
$("supp-bulk-confirm").onclick=async()=>{
 if(!supplementBulkPackage||!confirm("Confirmas a importação dos produtos para a biblioteca? Não são atribuídos automaticamente a jogadores."))return;
 const button=$("supp-bulk-confirm");button.disabled=true;
 try{
  const result=await request("/api/v2/supplement-library/bulk-import",{method:"POST",body:JSON.stringify({package_base64:supplementBulkPackage,confirmation:"IMPORTAR"})});
  $("supp-bulk-results").textContent=result.saved+" produtos adicionados. Revê os protocolos antes de os associares a jogadores.";
  button.hidden=true;await loadSupplementLibrary();
 }catch(e){$("supp-bulk-results").textContent="Erro ao importar: "+e.message;}finally{button.disabled=false;}
};

function resetSupplementLibraryForm(){
 for(const id of ["supp-lib-name","supp-lib-dose","supp-lib-timing","supp-lib-note","supp-lib-image"])$(id).value="";
 $("supp-lib-moment").value="";$("supp-lib-rule").value="daily";
 delete $("supp-lib-save").dataset.editId;
 $("supp-library-editor").querySelector("summary").textContent="Novo suplemento";
 renderLibraryPrescriptionRules([]);
}
$("supp-library-new").onclick=()=>{
 resetSupplementLibraryForm();
 $("supp-lib-feedback").textContent="";
 const editor=$("supp-library-editor");editor.open=true;
 const dialog=$("supp-library-dialog");if(dialog&&!dialog.open)dialog.showModal();
 $("supp-lib-name").focus();
};
$("supp-library-close")?.addEventListener("click",()=>$("supp-library-cancel").click());
$("supp-library-cancel").onclick=()=>{
 const dialog=$("supp-library-dialog");if(dialog?.open)dialog.close();
 $("supp-library-editor").open=false;resetSupplementLibraryForm();
};
$("supp-library-dialog")?.addEventListener("close",()=>{
 $("supp-library-editor").open=false;resetSupplementLibraryForm();
});
// The details summary is a visual modal title; it must not collapse the form.
$("supp-library-editor")?.querySelector("summary")?.addEventListener("click",event=>event.preventDefault());
if($("supp-lib-prescriptions")){renderLibraryPrescriptionRules([]);$("supp-library-editor").addEventListener("toggle",()=>{if($("supp-library-editor").open&&!$("supp-lib-save").dataset.editId)renderLibraryPrescriptionRules([]);});}
// Modelo: aviso ao sair com escolhas por guardar.
window.addEventListener("beforeunload",event=>{if(window.tmModelPending?.size&&document.getElementById("model-actions")){event.preventDefault();event.returnValue="";}});
