"use strict";
const names={breakfast:"Pequeno-almoço",lunch:"Almoço",snack:"Lanche",dinner:"Jantar",supper:"Ceia"};
const colors={orange:"Laranja",yellow:"Amarelo",blue:"Azul",green:"Verde",vp:"VP · Verde preparação"};
const $=id=>document.getElementById(id);
let csrf="",athletes=[],model=null,calendarMonth=new Date(),selectedCalendarDay=null,validatedPlansByColor={},mealOptionsByColor={};
calendarMonth=new Date(calendarMonth.getFullYear(),calendarMonth.getMonth(),1);
function status(msg,cls=""){const el=$("status");el.textContent=msg;el.className="status "+cls;}
async function request(path,opts={}){const headers={"Accept":"application/json"};if(opts.body){headers["Content-Type"]="application/json";}if(opts.method&&opts.method!=="GET"){headers["X-CSRF-Token"]=csrf;}const r=await fetch(path,{credentials:"same-origin",...opts,headers});let out;try{out=await r.json();}catch{out={error:"Resposta inválida do servidor"};}if(!r.ok)throw Error(out.error||"Pedido falhou");return out;}
async function start(){try{const me=await request("/api/me");if(!me.user||me.user.role!=="admin"){status("É necessário iniciar sessão como administrador na aplicação de testes.","warn");return;}csrf=me.csrf;await trRefreshClientTeams();await loadAthletes();status("Ambiente de testes pronto.");}catch(e){status("Não foi possível ligar: "+e.message,"warn");}}
async function loadAthletes(prefer){const data=await request("/api/v2/athletes");athletes=data.athletes;const team=$("tr-client-team").value;let visible=athletes;if(team){const d=await request("/api/v2/team-reports/"+encodeURIComponent(team)+"/members");if(team!==$("tr-client-team").value)return;const today=isoDay(new Date());const ids=new Set(d.members.filter(m=>m.started_on<=today&&(!m.ended_on||m.ended_on>=today)).map(m=>m.athlete_id));visible=athletes.filter(a=>ids.has(a.id));}const list=$("athlete");list.replaceChildren();for(const a of visible){const o=document.createElement("option");o.value=a.id;o.textContent=a.name;list.appendChild(o);}if(!visible.length){model=null;showBackofficeView(backofficeView);status("Sem clientes neste filtro.");return;}list.value=visible.some(a=>a.id===prefer)?prefer:visible[0].id;await loadModel();}
async function loadModel(){if(!$("athlete").value)return;selectedCalendarDay=null;selectedNutritionWeek=null;model=await request("/api/v2/athletes/"+encodeURIComponent($("athlete").value)+"/microcycles");profileEditing=false;render();renderProfileSummary();await loadPlanDrafts();await loadCalendar();showBackofficeView(backofficeView);}
function render(){const root=$("matrix");root.replaceChildren();const tbl=document.createElement("table");const header=document.createElement("tr");for(const label of ["Classificação","Pequeno-almoço","Almoço","Lanche","Jantar","Ceia"]){const th=document.createElement("th");th.textContent=label;header.appendChild(th);}tbl.appendChild(header);for(const row of model.classifications){const tr=document.createElement("tr"),title=document.createElement("td");title.textContent=(row.configured?"● ":"○ ")+row.name;tr.appendChild(title);for(const meal of model.meals){const td=document.createElement("td"),sel=document.createElement("select");sel.setAttribute("aria-label",row.name+" "+names[meal]);for(const [value,label] of [["","— Sem refeição"],...model.colors.map(c=>[c,colors[c]||c])]){const o=document.createElement("option");o.value=value;o.textContent=label;sel.appendChild(o);}sel.value=row.meals[meal]||"";sel.classList.add("microcycle-color-select");sel.dataset.color=sel.value||"none";sel.addEventListener("change",async()=>{const prior=row.meals[meal];const next=sel.value||null;sel.disabled=true;status("A guardar "+row.name+" · "+names[meal]+"…");try{await request("/api/v2/athletes/"+encodeURIComponent(model.athlete.id)+"/microcycles/"+encodeURIComponent(row.name),{method:"PUT",body:JSON.stringify({meal,color:next})});row.meals[meal]=next;sel.dataset.color=next||"none";row.configured=true;title.textContent="● "+row.name;status("Guardado: "+row.name+" · "+names[meal]+".","success");}catch(e){sel.value=prior||"";status("Não foi possível guardar: "+e.message,"warn");}finally{sel.disabled=false;}});td.appendChild(sel);tr.appendChild(td);}tbl.appendChild(tr);}root.appendChild(tbl);root.hidden=false;}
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
let profileEditing=false;
function renderProfileSummary(){
  if(!model)return;
  const athlete=model.athlete,root=$("profile-summary");root.replaceChildren();
  root.style.cssText="display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,260px),1fr));gap:12px;margin:18px 0";
  const fields=[
    ["Nome","name",athlete.name,"text"],
    ["Peso atual","weight_kg",athlete.weight_kg,"number"],
    ["Altura","height_cm",athlete.height_cm,"number"],
    ["Notas internas","profile_notes",athlete.profile_notes,"textarea"]
  ];
  for(const [label,key,value,type] of fields){
    const card=document.createElement("div");card.className="profile-info-card";
    card.style.cssText="display:flex;flex-direction:column;gap:8px;padding:16px;border:1px solid #36363c;border-radius:12px;min-width:0;background:#19191d";
    const caption=document.createElement("small");caption.textContent=label;caption.style.color="#a9a9b2";
    let field;
    if(profileEditing){
      field=type==="textarea"?document.createElement("textarea"):document.createElement("input");
      if(type!=="textarea"){field.type=type;if(type==="number"){field.step=".1";field.min=key==="weight_kg"?"20":"100";field.max=key==="weight_kg"?"250":"230";}}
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
$("edit-athlete-profile").addEventListener("click",()=>{profileEditing=true;renderProfileSummary();});
$("cancel-athlete-profile").addEventListener("click",()=>{profileEditing=false;renderProfileSummary();});
$("save-athlete-profile").addEventListener("click",async()=>{
  if(!model)return;
  const button=$("save-athlete-profile");button.disabled=true;
  try{
    const get=key=>document.querySelector('[data-profile-field="'+key+'"]').value;
    const raw=get("weight_kg"),height=get("height_cm");
    const result=await request("/api/v2/athletes/"+encodeURIComponent(model.athlete.id)+"/profile",{method:"PUT",body:JSON.stringify({
      name:get("name").trim(),weight_kg:raw===""?null:Number(raw),height_cm:height===""?null:Number(height),profile_notes:get("profile_notes")
    })});
    model.athlete=result.athlete;profileEditing=false;renderProfileSummary();
    const active=$("athlete").selectedOptions[0];if(active)active.textContent=result.athlete.name;
    await loadCalendar();status("Perfil do jogador atualizado.","success");
  }catch(e){status("Erro ao guardar perfil: "+e.message,"warn");}
  finally{button.disabled=false;}
});
let selectedNutritionWeek=null,periByDay={},dayColorOverrides={};
let backofficeView="calendar",menuWeek=new Date(),menuLookup={},dishLibrary=[];
function weekStart(date){const d=new Date(date);d.setHours(12,0,0,0);d.setDate(d.getDate()-(d.getDay()+6)%7);return d;}
async function loadMenus(){
  if(!model)return;
  const start=weekStart(menuWeek),finish=new Date(start);finish.setDate(start.getDate()+6);
  const begin=isoDay(start),end=isoDay(finish);
  $("menu-week").textContent=begin+" — "+end;
  const data=await request(matchBase()+"/menus?start="+begin+"&end="+end);
  dishLibrary=(await request("/api/v2/dishes")).dishes;
  renderDishEditor();refreshDishCategories();
  const calendarResponse=await request(matchBase()+"/calendar?start="+begin+"&end="+end);
  const calendar=calendarResponse.days;
  const calendarOverrides=colorOverrideLookup(calendarResponse.meal_color_overrides);
  const root=$("menu-grid");root.replaceChildren();
  const pending=new Map();
  const saveWeek=$("save-menu-week");
  const feedback=$("menu-save-feedback");
  saveWeek.disabled=true;feedback.textContent="";
  const mark=(key,entry)=>{pending.set(key,entry);saveWeek.disabled=false;feedback.textContent=pending.size+" refeição(ões) por guardar";};
  saveWeek.onclick=async()=>{
    saveWeek.disabled=true;feedback.textContent="A guardar a semana…";
    try{await request(matchBase()+"/menus/batch",{method:"PUT",body:JSON.stringify({items:[...pending.values()]})});
      feedback.textContent="Semana guardada com sucesso.";await loadMenus();
      feedback.textContent="Semana guardada com sucesso.";status("Menus da semana guardados.","success");
    }catch(e){feedback.textContent="Erro ao guardar: "+e.message;saveWeek.disabled=false;}
  };
  for(let i=0;i<7;i++){
    const day=new Date(start);day.setDate(start.getDate()+i);const date=isoDay(day);
    const section=document.createElement("section");section.className="menu-day-card";
    const calendarDay=calendar.find(item=>item.date===date);
    const effectiveClassification=calendarDay?.classification||"Geral";
    const modelRow=model.classifications.find(item=>item.name===effectiveClassification);
    const title=document.createElement("h3");title.textContent=day.toLocaleDateString("pt-PT",{weekday:"long",day:"2-digit",month:"short"})+" · "+effectiveClassification;section.appendChild(title);
    for(const meal of ["lunch","dinner"]){
      const existing=data.menus.find(x=>x.menu_date===date&&x.meal===meal);
      const line=document.createElement("div");line.className="menu-meal-card";
      const heading=document.createElement("div");heading.className="menu-meal-heading";
      const manualColor=calendarOverrides[date+"|"+meal];
      const assignedColor=manualColor==="none"?null:(manualColor||modelRow?.meals?.[meal]);
      const color=document.createElement("span");color.className="menu-color-label"+(assignedColor?" meal-"+assignedColor:"");color.textContent="";color.setAttribute("aria-label",assignedColor?(colors[assignedColor]||assignedColor):"Sem cor");color.title=color.getAttribute("aria-label");
      const label=document.createElement("strong");label.textContent=names[meal];heading.append(label,color);line.appendChild(heading);
      const kind=document.createElement("select");
      for(const [value,name] of [["category","Categoria"],["dish","Prato completo"]]){const opt=document.createElement("option");opt.value=value;opt.textContent=name;kind.appendChild(opt);}
      kind.value=existing?.kind||"category";kind.className="menu-kind";line.appendChild(kind);
      const category=document.createElement("select");
      const categoryNames=["Carne branca","Carne vermelha","Peixe magro","Peixe gordo","Livre","Pós-jogo","Mix"];
      const previousCategory=existing?.kind==="category"?existing.value:"";
      const categories=previousCategory&&!categoryNames.includes(previousCategory)?[previousCategory,...categoryNames]:categoryNames;
      for(const name of categories){const option=document.createElement("option");option.value=name;option.textContent=name;category.appendChild(option);}
      category.value=previousCategory||categoryNames[0];category.className="menu-choice";line.appendChild(category);
      const dish=document.createElement("input");dish.type="text";dish.maxLength=200;dish.placeholder="Nome do prato (base de menus em preparação)";dish.value=existing?.kind==="dish"?existing.value:"";line.appendChild(dish);
      const selectedDish=dishLibrary.find(x=>x.name_pt===existing?.value);
      const dishFilter=document.createElement("select");dishFilter.className="menu-choice";dishFilter.setAttribute("aria-label","Filtrar pratos por categoria");
      const all=document.createElement("option");all.value="";all.textContent="Todas as categorias";dishFilter.appendChild(all);
      const libraryCategories=[...new Set(dishLibrary.map(x=>x.category).filter(Boolean))].sort((a,b)=>a.localeCompare(b,"pt"));
      for(const name of libraryCategories){const opt=document.createElement("option");opt.value=name;opt.textContent=name;dishFilter.appendChild(opt);}
      dishFilter.value=selectedDish?.category||"";line.appendChild(dishFilter);
      const picker=document.createElement("div");picker.className="menu-combobox";line.appendChild(picker);
      const dishSearch=document.createElement("input");dishSearch.type="search";dishSearch.className="menu-choice";dishSearch.placeholder="Pesquisar e selecionar prato…";dishSearch.autocomplete="off";dishSearch.setAttribute("role","combobox");dishSearch.setAttribute("aria-autocomplete","list");dishSearch.setAttribute("aria-expanded","false");picker.appendChild(dishSearch);
      const suggestions=document.createElement("div");suggestions.className="menu-suggestions";suggestions.setAttribute("role","listbox");suggestions.hidden=true;picker.appendChild(suggestions);
      let chosenDishId=selectedDish?.id||"";
      dishSearch.value=selectedDish?.name_pt||"";
      const candidates=()=>dishLibrary.filter(x=>(x.active||x.id===selectedDish?.id)&&(!dishFilter.value||x.category===dishFilter.value)&&(!dishSearch.value.trim()||x.name_pt.toLocaleLowerCase("pt-PT").normalize("NFD").replace(/[\\u0300-\\u036f]/g,"").includes(dishSearch.value.trim().toLocaleLowerCase("pt-PT").normalize("NFD").replace(/[\\u0300-\\u036f]/g,"")))).slice(0,30);
      const closeSuggestions=()=>{suggestions.hidden=true;dishSearch.setAttribute("aria-expanded","false");};
      const updatePreview=()=>{const item=dishLibrary.find(x=>x.id===chosenDishId);preview.hidden=!item;if(item)preview.src="/api/v2/dishes/image/"+encodeURIComponent(item.id);};
      const pickDish=item=>{chosenDishId=item.id;dishSearch.value=item.name_pt;closeSuggestions();updatePreview();queue();};
      const showSuggestions=()=>{
        suggestions.replaceChildren();
        const items=candidates();
        if(!items.length){const empty=document.createElement("div");empty.className="menu-suggestion-empty";empty.textContent="Nenhum prato encontrado";suggestions.appendChild(empty);}
        for(const item of items){
          const option=document.createElement("button");option.type="button";option.className="menu-suggestion";option.setAttribute("role","option");option.textContent=item.name_pt;
          option.addEventListener("mousedown",event=>event.preventDefault());
          option.addEventListener("click",()=>pickDish(item));suggestions.appendChild(option);
        }
        suggestions.hidden=false;dishSearch.setAttribute("aria-expanded","true");
      };
      dishSearch.addEventListener("focus",showSuggestions);
      dishSearch.addEventListener("input",()=>{chosenDishId="";updatePreview();showSuggestions();});
      dishSearch.addEventListener("keydown",e=>{
        if(e.key==="Escape"){closeSuggestions();dishSearch.blur();}
        if(e.key==="Enter"&&!suggestions.hidden){e.preventDefault();const item=candidates()[0];if(item)pickDish(item);}
      });
      dishSearch.addEventListener("blur",()=>{setTimeout(closeSuggestions,120);});
      dishFilter.addEventListener("change",()=>{chosenDishId="";dishSearch.value="";updatePreview();closeSuggestions();});
      const preview=document.createElement("img");preview.alt="Fotografia do prato";preview.className="menu-dish-image";line.appendChild(preview);
      updatePreview();
      const toggle=()=>{category.hidden=kind.value!=="category";dishSearch.hidden=kind.value!=="dish";picker.hidden=kind.value!=="dish";dishFilter.hidden=kind.value!=="dish";preview.hidden=kind.value!=="dish"||!chosenDishId;dish.hidden=true;closeSuggestions();};
      kind.addEventListener("change",toggle);toggle();
      const queue=()=>{
        const selectedDish=dishLibrary.find(x=>x.id===chosenDishId);
        const selected=kind.value==="category"?category.value:(selectedDish?.name_pt||"");
        mark(date+"|"+meal,{menu_date:date,meal,kind:kind.value,value:selected});
      };
      kind.addEventListener("change",queue);category.addEventListener("change",queue);
      section.appendChild(line);
    }
    root.appendChild(section);
  }
}
$("menu-prev").addEventListener("click",()=>{menuWeek=weekStart(menuWeek);menuWeek.setDate(menuWeek.getDate()-7);loadMenus().catch(e=>status(e.message,"warn"));});
$("menu-next").addEventListener("click",()=>{menuWeek=weekStart(menuWeek);menuWeek.setDate(menuWeek.getDate()+7);loadMenus().catch(e=>status(e.message,"warn"));});

let simulationDay=new Date(),publishedSimulation={};
let playerView="overview",playerSelectedPlan=null,playerMenuWeek=new Date();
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
 const [data,periData]=await Promise.all([request(matchBase()+"/plan-imports/published-preview"),request(matchBase()+"/peri-imports")]),root=$("player-plan-list"),detail=$("player-plan-detail");
 root.replaceChildren();detail.replaceChildren();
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
 const monday=weekStart(playerMenuWeek),last=new Date(monday);last.setDate(monday.getDate()+6);
 const begin=isoDay(monday),end=isoDay(last);$("player-menu-week").textContent=begin+" — "+end;
 const [menus,calendar,dishes]=await Promise.all([request(matchBase()+"/menus?start="+begin+"&end="+end),request(matchBase()+"/calendar?start="+begin+"&end="+end),request("/api/v2/dishes")]);
 const root=$("player-menu-days");root.replaceChildren();
 for(let i=0;i<7;i++){
  const date=new Date(monday);date.setDate(monday.getDate()+i);const key=isoDay(date),day=calendar.days.find(item=>item.date===key);
  const section=document.createElement("section");section.className="player-menu-day";
  const title=document.createElement("h3");title.textContent=date.toLocaleDateString("pt-PT",{weekday:"long",day:"numeric",month:"short"})+(day?.classification?" · "+day.classification:"");section.appendChild(title);
  for(const meal of ["lunch","dinner"]){
   const menu=menus.menus.find(item=>item.menu_date===key&&item.meal===meal);if(!menu)continue;
   const line=document.createElement("div");line.className="player-menu-entry";
   const name=document.createElement("strong");name.textContent=names[meal];line.appendChild(name);
   const row=model.classifications.find(c=>c.name===day?.classification),baseline=row?.meals?.[meal];
   const exception=(calendar.meal_color_overrides||[]).find(x=>x.meal_date===key&&x.meal===meal)?.color;
   const color=exception||baseline;
   if(color){const dot=document.createElement("span");dot.className="plan-simple-dot meal-"+color;line.appendChild(dot);}
   const value=document.createElement("span");value.textContent=menu.value;line.appendChild(value);
   if(menu.kind==="dish"){const dish=dishes.dishes.find(item=>item.name_pt===menu.value);if(dish){const img=document.createElement("img");img.className="player-menu-photo";img.src="/api/v2/dishes/image/"+encodeURIComponent(dish.id);img.alt=menu.value;line.appendChild(img);}}
   section.appendChild(line);
  }
  root.appendChild(section);
 }
}
async function showPlayerView(view){
 playerView=view;for(const [key,id] of [["overview","player-overview"],["plans","player-full-plans"],["menus","player-full-menus"]])$(id).hidden=key!==view;
 for(const button of document.querySelectorAll("[data-player-view]"))button.setAttribute("aria-pressed",button.dataset.playerView===view?"true":"false");
 if(view==="overview")await loadPlayerSimulation();if(view==="plans")await playerShowPlans();if(view==="menus")await playerShowMenus();
}
for(const button of document.querySelectorAll("[data-player-view]"))button.addEventListener("click",()=>showPlayerView(button.dataset.playerView).catch(e=>status(e.message,"warn")));
for(const [id,delta] of [["player-menu-prev",-7],["player-menu-next",7]])$(id).addEventListener("click",()=>{playerMenuWeek.setDate(playerMenuWeek.getDate()+delta);playerShowMenus().catch(e=>status(e.message,"warn"));});
async function loadPlayerSimulation(){
  if(!model)return;
  const d=isoDay(simulationDay);
  $("player-preview-date").textContent=simulationDay.toLocaleDateString("pt-PT",{weekday:"long",day:"numeric",month:"long",year:"numeric"});
  const [plans,calendar,menus]=await Promise.all([
    request(matchBase()+"/plan-imports/published-preview"),
    request(matchBase()+"/calendar?start="+d+"&end="+d),
    request(matchBase()+"/menus?start="+d+"&end="+d)
  ]);
  publishedSimulation=plans.options_by_color;
  dayColorOverrides=colorOverrideLookup(calendar.meal_color_overrides);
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
  if(hasValues){
    const caption=document.createElement("small");caption.textContent=complete?"Resumo nutricional do dia":"Resumo parcial · faltam planos publicados";summary.appendChild(caption);
    nutritionCards(summary,publishedTotals);
  }

  for(const entry of mealColorsForDay(day)){
    const menu=(entry.meal==="lunch"||entry.meal==="dinner")?menus.menus.find(item=>item.menu_date===d&&item.meal===entry.meal):null;
    if(!entry.color&&!menu)continue;
    const section=document.createElement("section");section.className="player-sim-meal";
    const title=document.createElement("h3");title.textContent=names[entry.meal];section.appendChild(title);
    if(entry.color){const bar=document.createElement("div");bar.className="meal-"+entry.color;bar.style.cssText="height:9px;border-radius:8px;margin:8px 0 15px";section.appendChild(bar);}
    if(menu){const menuLine=document.createElement("div");menuLine.className="player-sim-menu";const label=document.createElement("small");label.textContent=menu.kind==="dish"?"Prato do dia":"Categoria do menu";const value=document.createElement("strong");value.textContent=menu.value;menuLine.append(label,value);section.appendChild(menuLine);}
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
  backofficeView=view;
  const sections={profile:["athlete-weight-panel"],calendar:["calendar-section"],plans:["plan-import-panel","peri-panel"],assessments:["assessments-admin-panel"],supplements:["supplements-panel"],matrix:["matrix"],menus:["menus-panel"],"player-preview":["player-preview-panel"]};
  for(const [key,ids] of Object.entries(sections))for(const id of ids){
    const el=$(id);if(el)el.hidden=key!==view||!model;
  }
  for(const button of document.querySelectorAll("#backoffice-nav [data-view]")){
    button.setAttribute("aria-pressed",button.dataset.view===view?"true":"false");
  }
  $("admin-access-panel").hidden=view!=="profile";
  $("team-report-panel").hidden=view!=="team-reports";
  if(view==="team-reports")trInit().catch(trError);else {trGeneration++;trData=null;$("tr-result").replaceChildren();}
  if(view==="profile"&&model)loadV2Access().catch(e=>status(e.message,"warn"));
  if(view==="calendar"){loadCalendar().catch(e=>status(e.message,"warn"));}
  if(view==="supplements"&&model)loadSupplementEditor().catch(e=>status(e.message,"warn"));
  if(view==="plans"&&model)loadPeriImports().catch(e=>status(e.message,"warn"));
  if(view==="assessments"&&model)loadAssessmentsAdmin().catch(e=>status(e.message,"warn"));
  if(view==="player-preview"){showPlayerView(playerView).catch(e=>status(e.message,"warn"));}
  if(view==="menus"&&model)loadMenus().catch(e=>status(e.message,"warn"));
}
for(const button of document.querySelectorAll("#backoffice-nav [data-view]")){
  button.addEventListener("click",()=>showBackofficeView(button.dataset.view));
}
$("athlete").addEventListener("change",()=>loadModel().catch(e=>status(e.message,"warn")));
$("create").addEventListener("click",async()=>{const name=$("new-name").value.trim();if(!name)return status("Escreve o nome do jogador.","warn");$("create").disabled=true;try{const r=await request("/api/v2/athletes",{method:"POST",body:JSON.stringify({name})});$("new-name").value="";await loadAthletes(r.athlete.id);status("Jogador de teste criado.","success");}catch(e){status(e.message,"warn");}finally{$("create").disabled=false;}});
start();

function isoDay(d){return [d.getFullYear(),String(d.getMonth()+1).padStart(2,"0"),String(d.getDate()).padStart(2,"0")].join("-");}
function matchBase(){return "/api/v2/athletes/"+encodeURIComponent(model.athlete.id);}

// An explicit per-day exception takes precedence over the microcycle model.
function colorForDay(day,meal,overrides=dayColorOverrides){
  const row=model&&model.classifications.find(r=>r.name===(day.classification||"Geral"));
  const fallback=row?.meals?.[meal]||null;
  const selected=overrides[day.date+"|"+meal];
  return selected==="none"?null:(selected||fallback);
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
function formatNutrition(value,digits=1){return value.toLocaleString("pt-PT",{maximumFractionDigits:digits,minimumFractionDigits:digits});}
function nutritionSummary(average){
  return formatNutrition(average.kcal,0)+" kcal · P "+formatNutrition(average.protein_g)+" g · HC "+formatNutrition(average.carbs_g)+" g · G "+formatNutrition(average.fat_g)+" g";
}
function plannedDayTotals(day,periLookup=periByDay,colorLookup=dayColorOverrides){
  if((!day.classification||day.needs_review)&&!(periLookup[day.date]||[]).length&&!Object.keys(colorLookup).some(key=>key.startsWith(day.date+"|")))return {state:"unclassified",count:0,missing:[],total:null};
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
function nutritionCards(host,totals){
  const grid=document.createElement("div");grid.style.cssText="display:grid;grid-template-columns:repeat(auto-fit,minmax(135px,1fr));gap:12px;margin:12px 0";
  for(const [key,label,unit,digits] of [["kcal","Energia","kcal",0],["protein_g","Proteína","g",1],["carbs_g","Hidratos","g",1],["fat_g","Gordura","g",1]]){
    const card=document.createElement("div");card.style.cssText="border:1px solid #414148;border-radius:12px;padding:14px";
    const caption=document.createElement("small");caption.textContent=label;card.appendChild(caption);
    const value=document.createElement("strong");value.style.cssText="display:block;font-size:1.35em;margin-top:6px";
    value.textContent=formatNutrition(totals[key],digits)+" "+unit;card.appendChild(value);
    const weight=Number(model?.athlete?.weight_kg);
    if(Number.isFinite(weight)&&weight>0){const relative=document.createElement("small");relative.style.cssText="display:block;margin-top:6px";relative.textContent=formatNutrition(totals[key]/weight,key==="kcal"?1:2)+(key==="kcal"?" kcal/kg":" g/kg");card.appendChild(relative);}
    grid.appendChild(card);
  }
  host.appendChild(grid);
}
function renderNutritionTotals(host,label,result){
  const block=document.createElement("section");block.className="import-validation-progress";
  const heading=document.createElement("h3");heading.textContent=label;block.appendChild(heading);
  const description=document.createElement("p");
  description.textContent=result.state==="unclassified"?"Sem classificação nutricional definida.":result.state==="complete"?"Total planeado · Todas as refeições atribuídas têm valores disponíveis.":result.total?"Subtotal incompleto · Existem refeições atribuídas sem valores disponíveis.":"Ainda não existem valores nutricionais calculáveis.";
  block.appendChild(description);
  if(result.total)nutritionCards(block,result.total);
  if(result.missing.length){const note=document.createElement("p");note.textContent="Em falta: "+result.missing.join("; ");block.appendChild(note);}
  host.appendChild(block);
}

function renderDayPreview(day,host){
  host.replaceChildren();
  window.currentNutritionDay=day;

  const heading=document.createElement("h3");
  heading.textContent="Refeições · "+day.date+" · "+(day.classification||"Sem classificação");
  host.appendChild(heading);
  const grid=document.createElement("div");grid.className="day-meals";
  const detail=document.createElement("section");detail.className="meal-options-detail";
  for(const entry of mealColorsForDay(day)){
    const cell=document.createElement("div");cell.className="day-meal";
    const label=document.createElement("span");label.textContent=names[entry.meal];
    const value=document.createElement("strong");
    value.textContent=entry.color?" ":"";
    if(entry.color)value.className="meal-"+entry.color;
    cell.append(label,value);
    const modelRow=model.classifications.find(r=>r.name===day.classification);
    const baseline=modelRow?.meals?.[entry.meal]||null;
    const isOverride=Object.hasOwn(dayColorOverrides,day.date+"|"+entry.meal);
    const choose=document.createElement("select");
    choose.className="day-color-select";choose.setAttribute("aria-label","Alterar cor de "+names[entry.meal]+" apenas em "+day.date);
    const inherit=document.createElement("option");inherit.value="";inherit.textContent="Modelo"+(baseline?" · "+(colors[baseline]||baseline):" · sem cor");choose.append(inherit);
    const noMeal=document.createElement("option");noMeal.value="none";noMeal.textContent="Nenhuma · remover refeição";choose.append(noMeal);
    for(const [colorName,labelText] of Object.entries(colors)){
      const option=document.createElement("option");option.value=colorName;option.textContent=labelText;choose.append(option);
    }
    choose.value=isOverride?dayColorOverrides[day.date+"|"+entry.meal]:"";
    choose.addEventListener("change",async()=>{
      choose.disabled=true;
      try{
        await request(matchBase()+"/calendar/meal-color",{method:"PUT",body:JSON.stringify({date:day.date,meal:entry.meal,color:choose.value||null})});
        selectedCalendarDay=day.date;
        status((choose.value==="none"?"Refeição removida":choose.value?"Cor atualizada":"Reposta a cor do Modelo")+" apenas para "+names[entry.meal]+" em "+day.date+".","success");
        await loadCalendar();
      }catch(e){status("Não foi possível atualizar a cor: "+e.message,"warn");choose.disabled=false;}
    });
    cell.append(choose);
    if(isOverride){const hint=document.createElement("small");hint.className="day-color-exception";hint.textContent="Exceção deste dia";cell.append(hint);}
    if(entry.meal==="lunch"||entry.meal==="dinner"){const menu=menuLookup[day.date+"|"+entry.meal];if(menu){const note=document.createElement("small");note.textContent="Menu: "+menu.value;cell.appendChild(note);}}
    if(entry.color){
      const options=mealOptionsByColor[entry.color]?.[entry.meal]||[];
      const available=Boolean(validatedPlansByColor[entry.color]);
      const availability=document.createElement("small");
      availability.textContent=!available?"Plano "+(colors[entry.color]||entry.color)+" em falta":options.length?options.length+" opções disponíveis":"Refeição não encontrada no plano";
      cell.appendChild(availability);
      if(available&&options.length){
        const average=averageMealNutrition(options);
        const avg=document.createElement("small");
        avg.textContent=average?"Média planeada: "+nutritionSummary(average):"Média indisponível: verificar totais das opções";
        cell.appendChild(avg);
      }
      if(available&&options.length){
        const view=document.createElement("button");view.type="button";view.textContent="Ver opções";
        view.addEventListener("click",()=>{
          detail.replaceChildren();
          const title=document.createElement("h3");title.textContent=names[entry.meal]+" · "+(colors[entry.color]||entry.color)+" · "+day.date;detail.appendChild(title);
          const average=averageMealNutrition(options);
          const avgLine=document.createElement("p");
          avgLine.textContent=average?"Média planeada das "+options.length+" opções: "+nutritionSummary(average):"Não é possível calcular a média: uma ou mais opções têm valores em falta.";
          detail.appendChild(avgLine);
          for(const option of options){
            const box=document.createElement("details");box.className="import-option";
            const caption=document.createElement("summary");
            caption.textContent="Opção "+option.number+(option.title?" · "+option.title:"");
            box.appendChild(caption);
            if(option.totals){
              const totals=document.createElement("p");
              totals.textContent=option.totals.kcal+" kcal · P "+option.totals.protein_g+" g · HC "+option.totals.carbs_g+" g · G "+option.totals.fat_g+" g";
              box.appendChild(totals);
            }
            for(const item of option.items||[]){
              const line=document.createElement("div");line.className="import-structured-line";
              line.textContent=item.kind==="food"?(item.quantity||"")+" · "+(item.name||""):"Nota: "+(item.text||"");
              box.appendChild(line);
            }
            detail.appendChild(box);
          }
        });
        cell.appendChild(view);
      }
    }
    grid.appendChild(cell);
  }
  host.appendChild(grid);
  if((periByDay[day.date]||[]).length){
    const area=document.createElement("div");area.className="import-validation-progress";
    const head=document.createElement("h3");head.textContent="Refeições peri-treino e peri-jogo";area.append(head);
    for(const item of periByDay[day.date]){
      const avg=averageMealNutrition(item.options||[]);const p=document.createElement("p");
      p.textContent=item.title+" · "+(item.session==="morning"?"Manhã":"Tarde")+(avg?" · "+nutritionSummary(avg):" · Valores indisponíveis");
      area.append(p);
    }
    host.append(area);
  }
  renderNutritionTotals(host,"Resumo nutricional do dia",plannedDayTotals(day));
  host.appendChild(detail);
  const hint=document.createElement("p");hint.textContent="Pré-visualização administrativa. Os planos ainda não estão publicados aos jogadores.";host.appendChild(hint);
}

async function loadCalendar(){
  if(!model)return;
  const first=new Date(calendarMonth.getFullYear(),calendarMonth.getMonth(),1);
  const last=new Date(calendarMonth.getFullYear(),calendarMonth.getMonth()+1,0);
  const data=await request(matchBase()+"/calendar?start="+isoDay(first)+"&end="+isoDay(last));
  dayColorOverrides=colorOverrideLookup(data.meal_color_overrides);
  periByDay=Object.fromEntries(data.days.map(d=>[d.date,(data.peri_meals||[]).filter(p=>p.event_date===d.date)]));
  const menuData=await request(matchBase()+"/menus?start="+isoDay(first)+"&end="+isoDay(last));
  menuLookup=Object.fromEntries(menuData.menus.map(m=>[m.menu_date+"|"+m.meal,m]));
  if(!selectedNutritionWeek){
    const today=new Date();
    const anchor=today.getFullYear()===first.getFullYear()&&today.getMonth()===first.getMonth()?today:first;
    selectedNutritionWeek=isoDay(weekStart(anchor));
  }
  let weekly=$("nutrition-weekly-summary");
  if(!weekly){weekly=document.createElement("section");weekly.id="nutrition-weekly-summary";weekly.className="import-validation-progress";$("calendar-matches").insertAdjacentElement("afterend",weekly);}
  weekly.replaceChildren();
  const heading=document.createElement("h3");heading.textContent="Média semanal";weekly.appendChild(heading);
  const navigation=document.createElement("div");navigation.className="calendar-navigation";
  const previous=document.createElement("button");previous.type="button";previous.textContent="← Semana anterior";
  const next=document.createElement("button");next.type="button";next.textContent="Semana seguinte →";
  const range=document.createElement("strong");navigation.append(previous,range,next);weekly.appendChild(navigation);
  const monday=new Date(selectedNutritionWeek+"T12:00:00");
  const sunday=new Date(monday);sunday.setDate(monday.getDate()+6);
  range.textContent=monday.toLocaleDateString("pt-PT",{day:"2-digit",month:"short"})+" – "+sunday.toLocaleDateString("pt-PT",{day:"2-digit",month:"short",year:"numeric"});
  const step=delta=>{const date=new Date(monday);date.setDate(date.getDate()+delta);selectedNutritionWeek=isoDay(date);loadCalendar().catch(e=>status(e.message,"warn"));};
  previous.addEventListener("click",()=>step(-7));next.addEventListener("click",()=>step(7));
  const weeklyData=await request(matchBase()+"/calendar?start="+isoDay(monday)+"&end="+isoDay(sunday));
  const weeklyPeri=Object.fromEntries(weeklyData.days.map(d=>[d.date,(weeklyData.peri_meals||[]).filter(x=>x.event_date===d.date)]));
  const weeklyColors=colorOverrideLookup(weeklyData.meal_color_overrides);
  const results=weeklyData.days.map(d=>plannedDayTotals(d,weeklyPeri,weeklyColors));
  const covered=results.filter(item=>item.total).length;
  const complete=weeklyData.days.length===7&&results.every((item)=>item.state==="complete"&&item.total);
  const progress=document.createElement("p");
  progress.textContent=covered+"/7 dias com valores nutricionais disponíveis";
  weekly.appendChild(progress);
  if(complete){
    const sums={kcal:0,protein_g:0,carbs_g:0,fat_g:0};
    for(const result of results)for(const key of Object.keys(sums))sums[key]+=result.total[key];
    const average=Object.fromEntries(Object.entries(sums).map(([key,value])=>[key,value/7]));
    nutritionCards(weekly,average);
  }else{
    const warning=document.createElement("p");
    warning.textContent="Média diária semanal indisponível: faltam prescrições ou valores nutricionais para completar os sete dias.";
    weekly.appendChild(warning);
  }
  const days=$("calendar-days");days.replaceChildren();
  $("calendar-title").textContent=first.toLocaleDateString("pt-PT",{month:"long",year:"numeric"});
  for(let i=0;i<(first.getDay()+6)%7;i++){const empty=document.createElement("div");empty.className="calendar-empty";days.appendChild(empty);}
  for(const day of data.days){
    const el=document.createElement("div");el.className="calendar-day"+(day.needs_review?" calendar-review":"")+(day.is_off?" calendar-off":"");
    const date=document.createElement("strong");date.textContent=Number(day.date.slice(-2));el.appendChild(date);
    const type=document.createElement("span");type.textContent=day.needs_review?"Rever":day.classification||"—";el.appendChild(type);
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
      dot.title=names[entry.meal]+": "+(entry.color?(colors[entry.color]||entry.color):"Sem cor atribuída");
      strip.appendChild(dot);
    }
    el.appendChild(strip);
    el.setAttribute("role","button");el.tabIndex=0;
    el.setAttribute("aria-label","Ver cores das refeições de "+day.date);
    const selectDay=()=>{
      const wasSelected=selectedCalendarDay===day.date;
      selectedCalendarDay=wasSelected?null:day.date;
      $("calendar-new-date").value=day.date;
      if($("calendar-new-kind").value==="supplementation")renderCalendarSupplementChoices().catch(e=>status(e.message,"warn"));
      const chosenWeek=isoDay(weekStart(new Date(day.date+"T12:00:00")));
      if(!wasSelected&&selectedNutritionWeek!==chosenWeek){selectedNutritionWeek=chosenWeek;loadCalendar().catch(e=>status(e.message,"warn"));return;}
      for(const item of days.querySelectorAll(".calendar-day"))item.classList.remove("calendar-selected");
      if(wasSelected){preview.hidden=true;preview.replaceChildren();}else{el.classList.add("calendar-selected");preview.hidden=false;renderDayPreview(day,preview);}
    };
    el.addEventListener("click",selectDay);
    el.addEventListener("keydown",event=>{if(event.key==="Enter"||event.key===" "){event.preventDefault();selectDay();}});
    if(selectedCalendarDay===day.date)el.classList.add("calendar-selected");
    days.appendChild(el);
  }
  let preview=$("day-preview");
  if(!preview){
    preview=document.createElement("div");preview.id="day-preview";
    preview.className="day-preview";
    days.insertAdjacentElement("afterend",preview);
  }
  const focused=data.days.find(d=>d.date===selectedCalendarDay);
  preview.hidden=!focused;
  if(focused){renderDayPreview(focused,preview);}
  const list=$("calendar-matches");list.replaceChildren();
  const combined=[
    ...(data.matches||[]).map(m=>({
      id:m.id,kind:"match",event_date:m.match_date,session:!m.match_time||m.match_time<"15:00"?"morning":"afternoon",
      title:"Jogo",match_time:m.match_time||"",
      pre_override:(data.match_peri_overrides||[]).find(x=>x.match_id===m.id&&x.phase==="pre")?.state||"auto",
      post_override:(data.match_peri_overrides||[]).find(x=>x.match_id===m.id&&x.phase==="post")?.state||"auto"
    })),
    ...(data.events||[])
  ].sort((a,b)=>a.event_date.localeCompare(b.event_date)||(a.session===b.session?0:a.session==="morning"?-1:1));
  if(!combined.length){const p=document.createElement("p");p.className="hint";p.textContent="Sem eventos neste mês.";list.append(p);}
  for(const ev of combined)list.append(renderUnifiedEvent(ev));
  const supplementation=await request(matchBase()+"/supplements");
  for(const [date,entry] of Object.entries(supplementation.overrides||{})){
   if(date<isoDay(first)||date>isoDay(last)||!(entry.add||[]).length)continue;
   const card=document.createElement("div");card.className="event-admin-row";
   const label=document.createElement("span");
   label.textContent=date+" · Suplementação · "+entry.add.map(x=>x.name).join(", ");
   const edit=document.createElement("button");edit.type="button";edit.textContent="Editar suplementos";
   edit.onclick=()=>{
    $("calendar-new-kind").value="supplementation";$("calendar-new-date").value=date;
    syncCalendarEventForm();renderCalendarSupplementChoices().catch(e=>status(e.message,"warn"));
    $("calendar-event-form").scrollIntoView({behavior:"smooth",block:"center"});
   };
   card.append(label,edit);list.append(card);
  }
  $("calendar-section").hidden=false;
}
$("calendar-prev").addEventListener("click",()=>{calendarMonth=new Date(calendarMonth.getFullYear(),calendarMonth.getMonth()-1,1);loadCalendar().catch(e=>status(e.message,"warn"));});
$("calendar-next").addEventListener("click",()=>{calendarMonth=new Date(calendarMonth.getFullYear(),calendarMonth.getMonth()+1,1);loadCalendar().catch(e=>status(e.message,"warn"));});

let selectedPlanId=null,selectedPlanMode="consult";
async function loadPlanDrafts(){
  if(!model)return;
  const data=await request(matchBase()+"/plan-imports");
  const readiness=await request(matchBase()+"/plan-imports/publication-status");
  validatedPlansByColor=Object.fromEntries(readiness.colors.map(entry=>[entry.color,entry.validated_count>0]));
  const mealData=await request(matchBase()+"/plan-imports/meal-options");
  mealOptionsByColor=mealData.options_by_color;
  const historyData=await request(matchBase()+"/plan-imports/publication-history");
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
    state.textContent=entry.publication?"Publicado":latest?(latest.status==="validated"?"Validado":"Rascunho"):"Sem plano";
    info.append(name,state);row.appendChild(info);
    if(latest){
      row.classList.add("plan-selectable");row.tabIndex=0;row.setAttribute("role","button");
      row.setAttribute("aria-expanded",selectedPlanId===latest.id?"true":"false");
      const toggle=async()=>{
        if(selectedPlanId===latest.id){selectedPlanId=null;selectedPlanMode="consult";$("import-review").replaceChildren();await loadPlanDrafts();return;}
        try{
          const result=await request(matchBase()+"/plan-imports/"+encodeURIComponent(latest.id));
          selectedPlanId=latest.id;selectedPlanMode="consult";showImportedDraft(result.draft);await loadPlanDrafts();
        }catch(e){$("import-feedback").textContent="Erro ao abrir plano: "+e.message;}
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
  root.appendChild(header);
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
  header.appendChild(edit);
  if(selectedPlanMode==="consult"&&draft.status==="validated"){
    const publish=document.createElement("button");publish.type="button";publish.textContent="Publicar";header.appendChild(publish);
    publish.onclick=async()=>{
      if(!window.confirm("Publicar o plano "+(colors[draft.color]||draft.color)+" apenas para "+model.athlete.name+"? Esta ação cria uma versão publicada e substitui a anterior desta cor."))return;
      publish.disabled=true;
      try{
        await request(matchBase()+"/plan-imports/"+encodeURIComponent(draft.id)+"/publish",{method:"POST",body:JSON.stringify({confirmation:"PUBLICAR",athlete_id:model.athlete.id})});
        status("Plano publicado no ambiente de testes. Não existe ainda acesso v2 dos jogadores.","success");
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
}

function showOptionEditor(draft,groupIndex,optionIndex,details){
  const option=draft.extracted.groups[groupIndex].options[optionIndex];
  const existing=details.querySelector(".option-editor");if(existing){existing.remove();return;}
  const form=document.createElement("div");form.className="option-editor";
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
  (option.items||[]).filter(item=>item.kind!=="title").forEach((item,index)=>{
    const box=document.createElement("fieldset");box.className="meal-line-editor";
    const legend=document.createElement("legend");legend.textContent="Linha "+(index+1);box.appendChild(legend);
    const typeWrap=document.createElement("label");typeWrap.textContent="Tipo";
    const type=document.createElement("select");type.className="meal-line-type";
    for(const [value,label] of [["food","Alimento"],["note","Nota"],["collapsible_note","Nota colapsável"]]){
      const el=document.createElement("option");el.value=value;el.textContent=label;type.appendChild(el);
    }
    type.value=["food","note","collapsible_note"].includes(item.kind)?item.kind:"note";
    typeWrap.appendChild(type);box.appendChild(typeWrap);
    const row=document.createElement("div");row.className="meal-food-main";
    const quantity=field("Quantidade",item.quantity||"",row);
    const name=field("Alimento / texto",item.kind==="food"?item.name:item.text,row);
    box.appendChild(row);
    const noteTitle=field("Título da nota",item.title||"",box);
    const noteBody=document.createElement("label");noteBody.className="meal-note-description";noteBody.textContent="Descrição";
    const noteText=document.createElement("textarea");noteText.rows=4;noteText.value=item.text||"";
    noteBody.appendChild(noteText);box.appendChild(noteBody);
    const nutrientRow=document.createElement("div");nutrientRow.className="meal-nutrient-row";
    const nutrients={};
    for(const [key,label] of [["kcal","kcal"],["protein_g","P"],["carbs_g","HC"],["fat_g","G"]]){
      const wrap=document.createElement("label");wrap.className="meal-nutrient-"+key;wrap.textContent=label;
      const input=document.createElement("input");input.inputMode="decimal";input.value=item.nutrients?.[key]??"";wrap.appendChild(input);nutrientRow.appendChild(wrap);nutrients[key]=input;
    }
    box.appendChild(nutrientRow);
    const remove=document.createElement("button");remove.type="button";remove.className="meal-line-remove";remove.title="Remover linha";remove.setAttribute("aria-label","Remover linha");
    remove.innerHTML='<svg aria-hidden="true" width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4.5 6.5h15M9.5 6.5V5a1 1 0 0 1 1-1h3a1 1 0 0 1 1 1v1.5M6.5 6.5l.8 12a1.5 1.5 0 0 0 1.5 1.4h6.4a1.5 1.5 0 0 0 1.5-1.4l.8-12M10 10.5v6M14 10.5v6"/></svg>';
    box.appendChild(remove);
    const edit={type,name,quantity,nutrients,noteTitle,noteText,box,removed:false};
    edits.push(edit);
    const updateVisibility=()=>{
      const food=type.value==="food",collapsible=type.value==="collapsible_note";
      row.hidden=!food;noteTitle.parentElement.hidden=!collapsible;noteBody.hidden=!collapsible;
      nutrientRow.hidden=!food;
      if(!food&&!collapsible){row.hidden=false;quantity.parentElement.hidden=true;name.parentElement.hidden=false;name.parentElement.firstChild.textContent="Texto";}
      else {quantity.parentElement.hidden=false;name.parentElement.firstChild.textContent="Alimento / texto";}
      if(collapsible)row.hidden=true;
    };
    type.addEventListener("change",updateVisibility);updateVisibility();
    remove.addEventListener("click",()=>{edit.removed=true;box.remove();persist();});
    form.appendChild(box);
  });
  const feedback=document.createElement("p");feedback.className="hint";feedback.textContent="As alterações são guardadas automaticamente ao sair de cada campo.";form.appendChild(feedback);
  let saveChain=Promise.resolve();
  const persist=()=>{
    const entries=edits.filter(edit=>!edit.removed).map(edit=>{
      const kind=edit.type.value;
      const nutrients=Object.fromEntries(Object.entries(edit.nutrients).map(([key,input])=>[key,input.value.trim()]));
      const text=kind==="collapsible_note"?edit.noteText.value:edit.name.value.trim();
      return {kind,text,name:kind==="food"?edit.name.value.trim():"",quantity:kind==="food"?edit.quantity.value.trim():"",title:kind==="collapsible_note"?edit.noteTitle.value.trim():"",nutrients:kind==="food"&&Object.values(nutrients).some(Boolean)?nutrients:null};
    });
    const totalValues=Object.fromEntries(Object.entries(totals).map(([key,input])=>[key,input.value.trim()]));
    const payload={group_index:groupIndex,option_index:optionIndex,option:{title:title.value.trim(),totals:Object.values(totalValues).some(Boolean)?totalValues:null,items:entries,reviewed:Boolean(option.reviewed)}};
    feedback.textContent="A guardar alterações…";
    saveChain=saveChain.catch(()=>{}).then(async()=>{
      const response=await request(matchBase()+"/plan-imports/"+encodeURIComponent(draft.id),{method:"PUT",body:JSON.stringify(payload)});
      option.items=response.option.items;option.title=response.option.title;option.totals=response.option.totals;option.reviewed=response.option.reviewed;
      feedback.textContent="Alterações guardadas automaticamente.";
    }).catch(e=>{feedback.textContent="Erro ao guardar: "+e.message;throw e;});
    planPendingSaves.push(saveChain);
    saveChain.finally(()=>{planPendingSaves=planPendingSaves.filter(p=>p!==saveChain);}).catch(()=>{});
  };
  for(const control of form.querySelectorAll("input,select,textarea"))control.addEventListener("change",persist);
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
  for(const name of [...new Set(dishLibrary.map(d=>d.category).filter(Boolean))].sort((a,b)=>a.localeCompare(b,"pt"))){
    const option=document.createElement("option");option.value=name;option.textContent=name;select.appendChild(option);
  }
  select.value=previous;
}
async function uploadDishPhoto(file,fields){
  const image=await photoAsWebp(file);
  return request("/api/v2/dishes/photo",{method:"POST",body:JSON.stringify({...fields,image})});
}
$("create-dish").addEventListener("click",async()=>{
  const button=$("create-dish"),feedback=$("dish-new-feedback");
  const name_pt=$("new-dish-pt").value.trim(),name_en=$("new-dish-en").value.trim(),category=$("new-dish-category").value.trim(),photo=$("new-dish-photo").files[0];
  if(!name_pt||!category||!photo){feedback.textContent="Indica nome português, categoria e fotografia.";return;}
  button.disabled=true;feedback.textContent="A guardar prato…";
  try{await uploadDishPhoto(photo,{name_pt,name_en,category});
    feedback.textContent="Prato adicionado à biblioteca universal.";
    $("new-dish-pt").value="";$("new-dish-en").value="";$("new-dish-category").value="";$("new-dish-photo").value="";
    dishLibrary=(await request("/api/v2/dishes")).dishes;renderDishEditor();refreshDishCategories();
  }catch(e){feedback.textContent="Erro: "+e.message;}finally{button.disabled=false;}
});
function renderDishEditor(){
  const host=$("dish-editor-list");if(!host)return;host.replaceChildren();
  const query=($("dish-search").value||"").trim().toLocaleLowerCase("pt-PT");
  if(!query){host.textContent="";return;}
  const matches=dishLibrary.filter(d=>(d.name_pt+" "+d.category).toLocaleLowerCase("pt-PT").includes(query)).slice(0,25);
  for(const dish of matches){
    const card=document.createElement("div");card.className="dish-edit-card";
    const photo=document.createElement("img");photo.src="/api/v2/dishes/image/"+encodeURIComponent(dish.id)+"?v="+Date.now();photo.alt=dish.name_pt;photo.loading="lazy";card.appendChild(photo);
    const fields=document.createElement("div");fields.className="dish-edit-fields";
    const photoLabel=document.createElement("label");photoLabel.textContent="Substituir fotografia";
    const photoInput=document.createElement("input");photoInput.type="file";photoInput.accept="image/*";photoLabel.appendChild(photoInput);fields.appendChild(photoLabel);
    const photoButton=document.createElement("button");photoButton.type="button";photoButton.textContent="Atualizar fotografia";
    photoButton.onclick=async()=>{if(!photoInput.files[0])return;photoButton.disabled=true;
      try{await uploadDishPhoto(photoInput.files[0],{id:dish.id});photoInput.value="";photo.src="/api/v2/dishes/image/"+encodeURIComponent(dish.id)+"?v="+Date.now();status("Fotografia atualizada.","success");}
      catch(e){status("Erro: "+e.message,"warn");}finally{photoButton.disabled=false;}
    };fields.appendChild(photoButton);
    const inputs=[];
    for(const [key,label] of [["name_pt","Nome português"],["name_en","Nome inglês"],["category","Categoria"]]){
      const wrap=document.createElement("label");wrap.textContent=label;const input=document.createElement("input");input.value=dish[key]||"";input.maxLength=200;wrap.appendChild(input);fields.appendChild(wrap);inputs.push(input);
    }

    const save=document.createElement("button");save.type="button";save.textContent="Guardar alterações";
    save.onclick=async()=>{save.disabled=true;try{
      await request("/api/v2/dishes/edit",{method:"PUT",body:JSON.stringify({id:dish.id,name_pt:inputs[0].value,name_en:inputs[1].value,category:inputs[2].value,active:true})});
      dish.name_pt=inputs[0].value;dish.name_en=inputs[1].value;dish.category=inputs[2].value;dish.active=1;
      status("Prato atualizado na biblioteca universal.","success");
    }catch(e){status("Erro: "+e.message,"warn");}finally{save.disabled=false;}};
    fields.appendChild(save);card.appendChild(fields);host.appendChild(card);
  }
  if(!matches.length)host.textContent="Nenhum prato encontrado.";
}
$("dish-search").addEventListener("input",renderDishEditor);
$("dish-catalog-import").addEventListener("click",async()=>{
  const input=$("dish-catalog-file"),feedback=$("dish-catalog-feedback"),file=input.files?.[0];
  if(!file){feedback.textContent="Seleciona o pacote ZIP da biblioteca.";return;}
  const button=$("dish-catalog-import");button.disabled=true;feedback.textContent="A importar biblioteca…";
  try{
    const response=await fetch("/api/v2/dishes/import",{method:"POST",credentials:"same-origin",headers:{"X-CSRF-Token":csrf},body:file});
    const data=await response.json();if(!response.ok)throw Error(data.error||"Erro na importação");
    feedback.textContent=data.imported+" pratos importados com fotografias.";
    await loadMenus();
  }catch(e){feedback.textContent="Erro: "+e.message;}finally{button.disabled=false;}
});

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
function renderUnifiedEvent(ev){
 const card=document.createElement("section");card.className="calendar-unified-event";
 const heading=document.createElement("div");heading.className="calendar-unified-heading";
 const title=document.createElement("strong");title.textContent=CALENDAR_EVENT_NAMES[ev.kind]||ev.title;
 const dateLabel=document.createElement("span");dateLabel.textContent=ev.event_date+" · "+(ev.kind==="match"&&ev.match_time?ev.match_time:ev.kind==="off"?"Dia inteiro":ev.session==="morning"?"Manhã":"Tarde");
 heading.append(title,dateLabel);
 const edit=document.createElement("button");edit.type="button";edit.textContent="Editar";heading.append(edit);card.append(heading);
 const controls=document.createElement("form");controls.className="calendar-inline-editor";controls.hidden=true;
 const dateWrap=document.createElement("label");dateWrap.textContent="Data";
 const date=document.createElement("input");date.type="date";date.required=true;date.value=ev.event_date;dateWrap.append(date);controls.append(dateWrap);
 const period=dayPartSelect(ev.session,"Período");
 const timeWrap=document.createElement("label");timeWrap.textContent="Hora do jogo";
 const time=document.createElement("input");time.type="time";time.value=ev.match_time||"";timeWrap.append(time);
 if(ev.kind==="match")controls.append(timeWrap);else if(ev.kind!=="off")controls.append(period.field);
 if(ev.kind==="travel"){
  const label=document.createElement("label");label.textContent="Descrição";
  const text=document.createElement("input");text.value=ev.title;text.maxLength=100;text.required=true;label.append(text);controls.append(label);
 }
 let pre=null,post=null;
 if(ev.kind==="match"||ev.kind==="training"){
  pre=periToggle("pre",ev.kind,ev.pre_override);
  post=periToggle("post",ev.kind,ev.post_override);
  controls.append(pre.field,post.field);
 }
 const save=document.createElement("button");save.type="submit";save.textContent="Guardar";
 const remove=document.createElement("button");remove.type="button";remove.textContent="Remover";remove.className="calendar-remove";
 controls.append(save,remove);
 edit.onclick=()=>{controls.hidden=!controls.hidden;edit.textContent=controls.hidden?"Editar":"Fechar";};
 const feedback=$("calendar-event-feedback");
 controls.onsubmit=async e=>{
  e.preventDefault();save.disabled=true;
  try{
   if(ev.kind==="match"){
    await request(matchBase()+"/matches/"+encodeURIComponent(ev.id),{method:"PUT",body:JSON.stringify({match_date:date.value,match_time:time.value||null})});
    await saveMatchPeri(ev.id,pre.checkbox.checked,post.checkbox.checked);
   }else{
    await request(calendarEventEndpoint()+"/"+encodeURIComponent(ev.id),{method:"PUT",body:JSON.stringify({
      event_date:date.value,session:ev.kind==="off"?"morning":period.select.value,title:ev.kind==="travel"?controls.querySelector('input[maxlength="100"]').value:ev.title,
      ...(pre?{pre_override:pre.checkbox.checked?"auto":"off",post_override:post.checkbox.checked?"auto":"off"}:{})
    })});
   }
   feedback.textContent="Evento atualizado.";
   const [year,month]=date.value.split("-").map(Number);calendarMonth=new Date(year,month-1,1);
   await loadCalendar();
  }catch(err){feedback.textContent="Erro ao guardar: "+err.message;}finally{save.disabled=false;}
 };
 remove.onclick=async()=>{
  if(!confirm("Remover "+(CALENDAR_EVENT_NAMES[ev.kind]||"evento")+" de "+ev.event_date+"?"))return;
  remove.disabled=true;
  try{
   const url=ev.kind==="match"?matchBase()+"/matches/"+encodeURIComponent(ev.id):calendarEventEndpoint()+"/"+encodeURIComponent(ev.id);
   await request(url,{method:"DELETE"});feedback.textContent="Evento removido.";await loadCalendar();
  }catch(err){feedback.textContent="Erro ao remover: "+err.message;}finally{remove.disabled=false;}
 };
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
 $("calendar-new-title-wrap").hidden=kind!=="travel";
 $("calendar-pre-wrap").hidden=!(game||training);
 $("calendar-post-wrap").hidden=!(game||training);
 $("calendar-pre-label").textContent=game?"Intra-jogo":"Pré-treino";
 $("calendar-post-label").textContent=game?"Pós-jogo":"Pós-treino";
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
$("calendar-new-date").value=isoDay(new Date());
syncCalendarEventForm();
$("calendar-event-form").addEventListener("submit",async e=>{
 e.preventDefault();
 if(!model)return;
 const kind=$("calendar-new-kind").value,date=$("calendar-new-date").value;
 const button=$("calendar-add-event"),feedback=$("calendar-event-feedback");button.disabled=true;
 try{
  if(kind==="supplementation"){
   await saveCalendarSupplements(date);
  }else if(kind==="match"){
   const response=await request(matchBase()+"/matches",{method:"POST",
     body:JSON.stringify({match_date:date,match_time:$("calendar-new-time").value||null})});
   await saveMatchPeri(response.match.id,$("calendar-new-pre").checked,$("calendar-new-post").checked);
  }else{
   await request(calendarEventEndpoint(),{method:"POST",body:JSON.stringify({
    event_date:date,kind,session:$("calendar-new-session").value,
    title:kind==="training"?"Treino":kind==="off"?"Folga":$("calendar-new-title").value.trim()||"Viagem",
    ...(kind==="training"?{pre_override:$("calendar-new-pre").checked?"auto":"off",
      post_override:$("calendar-new-post").checked?"auto":"off"}:{})
   })});
  }
  feedback.textContent=kind==="supplementation"?"Suplementação do dia atualizada.":"Evento adicionado ao calendário.";
  const [year,month]=date.split("-").map(Number);calendarMonth=new Date(year,month-1,1);
  await loadCalendar();
 }catch(err){feedback.textContent="Não foi possível adicionar: "+err.message;}
 finally{button.disabled=false;}
});

function periEndpoint(){return "/api/v2/athletes/"+encodeURIComponent($("athlete").value)+"/peri-imports";}
function periMessage(value){$("peri-feedback").textContent=value;}
let periExpandedKind=null;
async function loadPeriImports(){
 if(!model)return;
 const result=await request(periEndpoint());
 $("peri-current").replaceChildren();
 const list=$("peri-list");list.replaceChildren();
 for(const [kind,title] of [["training","Peri-treino"],["match","Peri-jogo"]]){
  const all=(result.imports||[]).filter(d=>d.kind===kind);
  const drafts=all.filter(d=>d.status==="draft"),published=all.filter(d=>d.status==="published");
  const chosen=drafts[0]||published[0];
  const active=result.active?.[kind]?.options;
  const section=document.createElement("details");section.className="peri-plan-section";section.open=periExpandedKind===kind;
  section.addEventListener("toggle",()=>{if(section.open)periExpandedKind=kind;else if(periExpandedKind===kind)periExpandedKind=null;});
  const summary=document.createElement("summary");summary.className="peri-summary";const headline=document.createElement("strong");headline.textContent=title;const state=document.createElement("span");state.className="peri-state";state.textContent=drafts.length?"Em revisão":active?"Publicado":"Sem plano";const meta=document.createElement("span");meta.className="peri-summary-text";meta.append(headline,state);summary.append(meta);section.append(summary);
  const controls=document.createElement("div");controls.className="event-admin-row peri-plan-actions";
  
  if(chosen){
   const edit=document.createElement("button");edit.type="button";edit.textContent="Editar";
   edit.onclick=async()=>{
    try{
     const data=chosen.status==="draft"
      ?await request(periEndpoint()+"/"+encodeURIComponent(chosen.id))
      :await request(periEndpoint()+"/"+encodeURIComponent(chosen.id)+"/copy",{method:"POST",body:JSON.stringify({})});
     periExpandedKind=kind;await loadPeriImports();renderPeriDraft(data.draft);periMessage("Modo de edição. Revê as opções, guarda e publica a nova versão.");
    }catch(e){periMessage("Erro ao editar: "+e.message);}
   };
   controls.append(edit);
  }
  section.append(controls);
  const groups=active||{};
  for(const [phase,phaseLabel] of [["pre",kind==="match"?"Intra-jogo":"Pré-treino"],["post",kind==="match"?"Pós-jogo":"Pós-treino"]]){
   const options=groups[phase]||[];if(!options.length)continue;
   const heading=document.createElement("h4");heading.textContent=phaseLabel;section.append(heading);
   for(const [i,option] of options.entries()){
    const choice=document.createElement("details");choice.className="peri-option-consult";
    const top=document.createElement("summary");
    const name=document.createElement("strong");name.textContent=option.title||"Opção "+(option.number||i+1);
    const totals=document.createElement("span");totals.className="peri-macros";for(const [key,prefix,unit,kindClass] of [["kcal",""," kcal","energy"],["protein_g","P "," g","protein"],["carbs_g","HC "," g","carbs"],["fat_g","G "," g","fat"]]){if(option.totals?.[key]==null)continue;const part=document.createElement("span");part.className="peri-macro-"+kindClass;part.textContent=prefix+String(option.totals[key]).replace(".",",")+unit;totals.append(part);}
    top.append(name,totals);choice.append(top);
    for(const item of option.items||[]){const line=document.createElement("p");line.textContent=item.kind==="food"?[item.quantity,item.name].filter(Boolean).join(" · "):(item.text||"");choice.append(line);}
    section.append(choice);
   }
  }
  if(!active&&chosen){const hint=document.createElement("p");hint.className="hint";hint.textContent="Plano em revisão. Seleciona Editar para consultar e validar as opções.";section.append(hint);}
  list.append(section);
 }
 const history=document.createElement("details");history.className="peri-history";
 const published=(result.imports||[]).filter(d=>d.status==="published");
 const title=document.createElement("summary");title.textContent="Histórico de publicações ("+published.length+")";history.append(title);
 for(const draft of published){
  const row=document.createElement("div");row.className="event-admin-row";
  const label=document.createElement("span");label.textContent=draft.kind==="training"?"Peri-treino":"Peri-jogo";
  const button=document.createElement("button");button.type="button";button.textContent="Ver versão";button.onclick=async()=>{try{const data=await request(periEndpoint()+"/"+encodeURIComponent(draft.id));renderPeriDraft(data.draft);}catch(e){periMessage(e.message);}};
  row.append(label,button);history.append(row);
 }
 list.append(history);
}
function renderPeriDraft(draft){
 const root=$("peri-review");root.replaceChildren();
 const heading=document.createElement("h3");heading.textContent=draft.kind==="training"?"Peri-treino":"Peri-jogo";root.append(heading);
 for(const warning of draft.extracted.warnings||[]){const p=document.createElement("p");p.className="hint";p.textContent=warning;root.append(p);}
 draft.extracted.groups.forEach((group,gi)=>{
  const title=document.createElement("h3");title.textContent=group.heading;root.append(title);
  group.options.forEach((option,oi)=>{
   const card=document.createElement("section");card.className="peri-editor-option";
   const title=document.createElement("strong");title.textContent="Opção "+option.number;card.append(title);
   const form=document.createElement("div");form.className="peri-option-grid";
   const fields={};
   for(const [key,label] of [["kcal","Energia (kcal)"],["protein_g","Proteína (g)"],["carbs_g","Hidratos (g)"],["fat_g","Gordura (g)"]]){
    const wrapper=document.createElement("label");wrapper.textContent=label;const input=document.createElement("input");input.type="text";input.inputMode="decimal";input.value=option.totals?.[key]??"";fields[key]=input;wrapper.append(input);form.append(wrapper);
   }
   card.append(form);
   const dishName=document.createElement("label");dishName.textContent="Título da opção";const titleInput=document.createElement("input");titleInput.value=option.title||"";dishName.append(titleInput);card.append(dishName);
   const foodsLabel=document.createElement("label");foodsLabel.textContent="Alimentos e instruções (uma linha por item)";
   const textarea=document.createElement("textarea");textarea.rows=5;textarea.value=(option.lines||[]).join("\n");foodsLabel.append(textarea);card.append(foodsLabel);
   const review=document.createElement("label");review.className="peri-review-check";const check=document.createElement("input");check.type="checkbox";check.checked=option.reviewed===true;review.append(check,document.createTextNode("Valores e alimentos revistos pela equipa"));card.append(review);
   const save=document.createElement("button");save.type="button";save.textContent="Guardar esta opção";save.disabled=draft.status!=="draft";
   save.onclick=async()=>{
    save.disabled=true;
    const payload={group_index:gi,option_index:oi,option:{
      totals:Object.fromEntries(Object.entries(fields).map(([k,input])=>[k,input.value.trim()])),
      title:titleInput.value.trim(),lines:textarea.value.split(/\r?\n/),reviewed:check.checked
    }};
    try{
      await request(periEndpoint()+"/"+encodeURIComponent(draft.id)+"/option",{method:"PUT",body:JSON.stringify(payload)});
      periMessage("Opção guardada. Revê todas as opções antes da publicação.");
    }catch(e){periMessage(e.message);}finally{save.disabled=draft.status!=="draft";}
   };card.append(save);root.append(card);
  });
 });
 if(draft.status==="draft"){
  const pub=document.createElement("button");pub.type="button";pub.textContent="Publicar plano peri";
  pub.onclick=async()=>{
    if(!confirm("Confirmas a publicação? As refeições serão aplicadas aos eventos futuros, respeitando as remoções manuais."))return;
    pub.disabled=true;try{
      await request(periEndpoint()+"/"+encodeURIComponent(draft.id)+"/publish",{method:"POST",body:JSON.stringify({confirmation:"PUBLICAR",athlete_id:$("athlete").value})});
      periMessage("Plano publicado. As refeições passam a ser consideradas nos eventos futuros.");
      await loadPeriImports();const refreshed=await request(periEndpoint()+"/"+encodeURIComponent(draft.id));renderPeriDraft(refreshed.draft);
    }catch(e){periMessage("Publicação bloqueada: "+e.message);}finally{pub.disabled=false;}
  };root.append(pub);
 }
}
$("peri-import").addEventListener("click",async()=>{
 if(!model)return;
 const file=$("peri-pdf").files?.[0];
 if(!file||file.size>3*1024*1024||!file.name.toLowerCase().endsWith(".pdf")){periMessage("Seleciona um PDF até 3 MB.");return;}
 const button=$("peri-import");button.disabled=true;periMessage("A interpretar o PDF...");
 try{
  const bytes=new Uint8Array(await file.arrayBuffer());let binary="";
  for(let i=0;i<bytes.length;i+=8192)binary+=String.fromCharCode(...bytes.subarray(i,i+8192));
  const result=await request(periEndpoint(),{method:"POST",body:JSON.stringify({kind:$("peri-kind").value,filename:file.name,pdf_base64:btoa(binary)})});
  periMessage("Rascunho importado. Confirma os alimentos e os valores nutricionais antes de publicar.");
  await loadPeriImports();renderPeriDraft(result.draft);
 }catch(e){periMessage("Erro ao importar: "+e.message);}finally{button.disabled=false;}
});

let supplementDraft={plan:[],overrides:{}};
let publishedSupplementSnapshot="[]";
let supplementMatches=[];
function supplementPublishedKey(){return JSON.stringify(supplementDraft.plan);}
function supplementPending(){return supplementPublishedKey()!==publishedSupplementSnapshot;}
async function loadSupplementEditor(){
 supplementDraft=await request(matchBase()+"/supplements");publishedSupplementSnapshot=supplementPublishedKey();await loadSupplementLibrary();
 const today=new Date();const first=new Date(today.getFullYear(),today.getMonth(),1);const last=new Date(first);last.setDate(last.getDate()+55);
 const calendar=await request(matchBase()+"/calendar?start="+isoDay(first)+"&end="+isoDay(last));supplementMatches=calendar.matches||[];
 renderSupplementEditor();
}
function renderSupplementMatchExclusions(){
 const host=$("supp-match-exclusions");if(!host)return;host.replaceChildren();
 const current=supplementDraft.match_exclusions||{};
 const eligible=supplementDraft.plan.filter(item=>(item.prescriptions||[item]).some(p=>["match","md-1","md+1"].includes(p.rule)));
 if(!eligible.length||!supplementMatches.length){host.textContent="Sem protocolos associados a jogos para suspender.";return;}
 for(const match of supplementMatches){
  const wrap=document.createElement("details");wrap.className="supp-match-exclusion";
  const title=document.createElement("summary");title.textContent="Jogo · "+match.match_date;wrap.append(title);
  const group=document.createElement("div");group.className="supp-match-exclusion-options";
  for(const item of eligible){
   const key=item.library_id||item.name;const label=document.createElement("label");const check=document.createElement("input");
   check.type="checkbox";check.checked=(current[match.id]||[]).includes(key);
   check.onchange=()=>{const values=new Set((supplementDraft.match_exclusions||{})[match.id]||[]);
    if(check.checked)values.add(key);else values.delete(key);
    supplementDraft.match_exclusions ||= {};
    if(values.size)supplementDraft.match_exclusions[match.id]=[...values];else delete supplementDraft.match_exclusions[match.id];
    $("supp-feedback").textContent="Exceções por publicar.";
   };
   label.append(check,document.createTextNode(" Suspender "+item.name+" neste jogo (MD-1, MD e MD+1)"));group.append(label);
  }
  wrap.append(group);host.append(wrap);
 }
}
function renderSupplementEditor(){
 const list=$("supp-base-list");list.replaceChildren();
 renderSupplementMatchExclusions();
 const labels={daily:"Diária",training:"Treino",match:"MD","md-1":"MD-1","md+1":"MD+1",breakfast:"Pequeno-almoço",lunch:"Almoço",lunch_or_dinner:"Almoço ou jantar",dinner:"Jantar",snack:"Lanche",supper:"Ceia"};
 for(const [i,item] of supplementDraft.plan.entries()){
  const row=document.createElement("div");row.className="event-admin-row supp-associated-row";row.classList.add(JSON.stringify(item)===(JSON.parse(publishedSupplementSnapshot)[i]===undefined?"":JSON.stringify(JSON.parse(publishedSupplementSnapshot)[i]))?"supp-published":"supp-pending");
  const label=document.createElement("span");
  
  const rules=item.prescriptions?.length?item.prescriptions:[item];
  label.textContent=item.name+" · "+rules.map(p=>[p.dose,p.timing_text||labels[p.moment]||p.moment||"Sem associação",labels[p.rule]||p.rule].filter(Boolean).join(" · ")).join("  |  ");
  const edit=document.createElement("button");edit.type="button";edit.textContent="Editar";
  edit.onclick=()=>{
   const form=document.createElement("div");form.className="supp-inline-edit";
   const fields=[["name","Suplemento"],["dose","Dose"],["timing_text","Momento ou condição"],["note","Instruções"]];
   const inputs={};
   for(const [key,title] of fields){const wrap=document.createElement("label");wrap.textContent=title;const input=document.createElement("input");input.value=item[key]||"";inputs[key]=input;wrap.append(input);form.append(wrap);}
   for(const [key,title,options] of [["moment","Associação",[["","Sem associação"],["breakfast","Pequeno-almoço"],["lunch","Almoço"],["lunch_or_dinner","Almoço ou jantar"],["dinner","Jantar"],["training","Treino"],["match","Jogo"]]],["rule","Frequência",[["daily","Diária"],["training","Treino"],["match","MD"],["md-1","MD-1"],["md+1","MD+1"]]]]){
    const wrap=document.createElement("label");wrap.textContent=title;const select=document.createElement("select");for(const [value,text] of options){const opt=document.createElement("option");opt.value=value;opt.textContent=text;select.append(opt);}select.value=item[key]||"";inputs[key]=select;wrap.append(select);form.append(wrap);
   }
   const prescriptions=document.createElement("div");prescriptions.className="supp-prescription-rules";
   const rows=[];
   function addRule(source){
    const entry=document.createElement("div");entry.className="supp-prescription-rule";
    const fields={};
    for(const [key,title,options] of [["rule","Frequência",[["daily","Diária"],["training","Treino"],["md-1","MD-1"],["match","MD"],["md+1","MD+1"]]],["dose","Dose",null],["moment","Associar a",[["","Sem associação"],["breakfast","Pequeno-almoço"],["lunch","Almoço"],["lunch_or_dinner","Almoço ou jantar"],["snack","Lanche"],["dinner","Jantar"],["supper","Ceia"],["training","Treino"],["match","Jogo"]]],["timing_text","Momento da toma",null]]){
     const wrap=document.createElement("label");wrap.textContent=title;
     const input=options?document.createElement("select"):document.createElement("input");
     if(options)for(const [v,t] of options){const opt=document.createElement("option");opt.value=v;opt.textContent=t;input.append(opt);}
     input.value=source[key]||"";fields[key]=input;wrap.append(input);entry.append(wrap);
    }
    const remove=document.createElement("button");remove.type="button";remove.textContent="Remover toma";remove.onclick=()=>{entry.remove();const i=rows.indexOf(fields);if(i>=0)rows.splice(i,1);};entry.append(remove);rows.push(fields);prescriptions.append(entry);
   }
   for(const prescription of item.prescriptions||[{rule:item.rule,dose:item.dose,moment:item.moment,timing_text:item.timing_text}])addRule(prescription);
   const add=document.createElement("button");add.type="button";add.textContent="+ Adicionar outra prescrição";add.onclick=()=>addRule({rule:"daily",dose:item.dose,moment:"",timing_text:""});
   form.append(prescriptions,add);
   const save=document.createElement("button");save.textContent="Aplicar alterações";save.type="button";save.onclick=()=>{
    if(!inputs.name.value.trim()||!inputs.dose.value.trim())return;
    if(!rows.length||rows.some(r=>!r.dose.value.trim()))return;
    for(const key of Object.keys(inputs))item[key]=inputs[key].value.trim();
    item.prescriptions=rows.map(r=>({rule:r.rule.value,dose:r.dose.value.trim(),moment:r.moment.value,timing_text:r.timing_text.value.trim(),note:item.note}));
    $("supp-feedback").textContent="Alterações por publicar.";renderSupplementEditor();
   };
   const cancel=document.createElement("button");cancel.type="button";cancel.textContent="Cancelar";cancel.onclick=()=>renderSupplementEditor();
   form.append(save,cancel);row.replaceChildren(form);
  };
  const remove=document.createElement("button");remove.type="button";remove.textContent="Remover";
  remove.onclick=()=>{supplementDraft.plan.splice(i,1);$("supp-feedback").textContent="Alterações por publicar.";renderSupplementEditor();};
  const controls=document.createElement("div");controls.className="supp-associated-actions";controls.append(edit,remove);
  row.append(label,controls);list.append(row);
 }
}
$("supp-add").onclick=()=>{
 const name=$("supp-name").value.trim(),dose=$("supp-dose").value.trim();
 if(!name||!dose)return $("supp-feedback").textContent="Preenche suplemento e dose.";
 supplementDraft.plan.push({name,dose,moment:$("supp-moment").value,rule:$("supp-rule").value,note:""});
 $("supp-name").value="";$("supp-dose").value="";$("supp-feedback").textContent="Alterações por publicar.";renderSupplementEditor();
};
$("supp-save").onclick=async()=>{
 try{supplementDraft=await request(matchBase()+"/supplements",{method:"PUT",body:JSON.stringify(supplementDraft)});publishedSupplementSnapshot=supplementPublishedKey();renderSupplementEditor();$("supp-feedback").textContent="Suplementação publicada para o jogador.";}
 catch(e){$("supp-feedback").textContent="Não foi possível guardar: "+e.message;}
};

let libraryPrescriptionRows=[];
function renderLibraryPrescriptionRules(values){
 const host=$("supp-lib-prescriptions");host.replaceChildren();libraryPrescriptionRows=[];
 const add=(source={})=>{
  const entry=document.createElement("div");entry.className="supp-prescription-rule";const fields={};
  for(const [key,title,options] of [["rule","Frequência",[["daily","Diária"],["training","Treino"],["md-1","MD-1"],["match","MD"],["md+1","MD+1"]]],["dose","Dose",null],["moment","Associar a",[["","Sem associação"],["breakfast","Pequeno-almoço"],["lunch","Almoço"],["lunch_or_dinner","Almoço ou jantar"],["snack","Lanche"],["dinner","Jantar"],["supper","Ceia"],["training","Treino"],["match","Jogo"]]],["timing_text","Momento da toma",null]]){
   const wrap=document.createElement("label");wrap.textContent=title;const input=options?document.createElement("select"):document.createElement("input");
   if(options)for(const [value,label] of options){const opt=document.createElement("option");opt.value=value;opt.textContent=label;input.append(opt);}
   input.value=source[key]||"";fields[key]=input;wrap.append(input);entry.append(wrap);
  }
  const remove=document.createElement("button");remove.type="button";remove.textContent="Remover toma";remove.onclick=()=>{entry.remove();libraryPrescriptionRows=libraryPrescriptionRows.filter(x=>x!==fields);};entry.append(remove);libraryPrescriptionRows.push(fields);host.append(entry);
 };
 (values&&values.length?values:[{rule:$("supp-lib-rule").value,dose:$("supp-lib-dose").value,moment:$("supp-lib-moment").value,timing_text:$("supp-lib-timing").value}]).forEach(add);
 $("supp-lib-add-rule").onclick=()=>add({rule:"daily",dose:"",moment:"",timing_text:""});
}
let supplementLibrary=[];
function filterSupplementLists(){
 const q=$("supp-assign-search").value.trim().toLocaleLowerCase("pt-PT");
 const lq=$("supp-library-search").value.trim().toLocaleLowerCase("pt-PT");
 const select=$("supp-lib-select"),previous=select.value,list=$("supp-lib-list"),suggestions=$("supp-search-options");suggestions.replaceChildren();
 select.replaceChildren();list.replaceChildren();
 const empty=document.createElement("option");empty.value="";empty.textContent="Selecionar...";select.append(empty);
 for(const item of supplementLibrary){
  const hay=[item.name,item.dose,item.note,item.timing_text].join(" ").toLocaleLowerCase("pt-PT");
  if(hay.includes(q)){const opt=document.createElement("option");opt.value=item.id;opt.textContent=item.name;select.append(opt);}const suggestion=document.createElement("option");suggestion.value=item.name;suggestions.append(suggestion);
  if(!lq||!hay.includes(lq))continue;
  const row=document.createElement("div");row.className="event-admin-row";
  if(item.has_image){const img=document.createElement("img");img.src="/api/v2/supplement-library/"+item.id+"/image";img.alt=item.name;img.style.cssText="height:65px;width:55px;object-fit:contain";row.append(img);}
  const label=document.createElement("span");label.className="supp-library-product";const name=document.createElement("strong");name.textContent=item.name;label.append(name);row.append(label);
  const actions=document.createElement("div");actions.className="supp-library-actions";const edit=document.createElement("button");edit.type="button";edit.textContent="Editar";edit.onclick=()=>{
   $("supp-lib-name").value=item.name;$("supp-lib-dose").value=item.dose;$("supp-lib-moment").value=item.moment;
   $("supp-lib-rule").value=item.rule;$("supp-lib-timing").value=item.timing_text||"";$("supp-lib-note").value=item.note||"";
   $("supp-lib-save").dataset.editId=item.id;
   renderLibraryPrescriptionRules(item.prescriptions);
   const panel=$("supp-library-editor");panel.open=true;panel.querySelector("summary").textContent="Editar suplemento";panel.scrollIntoView({behavior:"smooth",block:"nearest"});
  };actions.append(edit);const remove=document.createElement("button");remove.type="button";remove.textContent="Remover";remove.onclick=async()=>{if(!confirm("Remover este produto da biblioteca? As prescrições já atribuídas aos jogadores não serão alteradas."))return;try{await request("/api/v2/supplement-library/"+encodeURIComponent(item.id),{method:"DELETE"});await loadSupplementLibrary();}catch(e){$("supp-lib-feedback").textContent="Não foi possível remover: "+e.message;}};actions.append(remove);row.append(actions);list.append(row);
 }
 if([...select.options].some(option=>option.value===previous))select.value=previous;
}
$("supp-assign-search").addEventListener("input",()=>{const exact=supplementLibrary.find(x=>x.name.toLocaleLowerCase("pt-PT")===$("supp-assign-search").value.trim().toLocaleLowerCase("pt-PT"));$("supp-lib-select").value=exact?.id||"";});
$("supp-library-search").addEventListener("input",filterSupplementLists);
async function loadSupplementLibrary(){
 const data=await request("/api/v2/supplement-library");supplementLibrary=data.items||[];
 filterSupplementLists();
}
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
 }catch(e){$("supp-lib-feedback").textContent=e.message;}finally{button.disabled=false;}
};
$("supp-lib-assign").onclick=()=>{
 const query=$("supp-assign-search").value.trim().toLocaleLowerCase("pt-PT");const item=supplementLibrary.find(x=>x.name.toLocaleLowerCase("pt-PT")===query);
 if(!item){$("supp-feedback").textContent="Seleciona uma sugestão exata da lista.";return;}
 if(!item.prescriptions?.length && /MD-1|MD\+1|MD e|Variável|Conforme descrito|dias sem treino|dias com treino|Fase de carga/i.test([item.timing_text,item.note,item.dose].join(" "))){$("supp-feedback").textContent="Este protocolo exige revisão da regra antes de ser associado ao jogador.";return;}
 supplementDraft.plan.push({library_id:item.id,name:item.name,dose:item.dose,moment:item.moment,rule:item.rule,note:item.note,timing_text:item.timing_text,...(item.prescriptions?.length?{prescriptions:item.prescriptions.map(p=>({...p}))}:{})});
 renderSupplementEditor();$("supp-feedback").textContent="Alterações por publicar. Revê e clica em Publicar suplementação do jogador.";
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

if($("supp-lib-prescriptions")){renderLibraryPrescriptionRules([]);$("supp-library-editor").addEventListener("toggle",()=>{if($("supp-library-editor").open&&!$("supp-lib-save").dataset.editId)renderLibraryPrescriptionRules([]);});}


/* Assessment import: values are editable and never published by PDF upload alone. */
const ASSESSMENT_GROUPS=[
 ["resumo","Resumo",[
 ["sum_8","Soma de 8 pregas","mm"],["weight","Peso corporal","kg"],["body_fat","Gordura corporal","%"],["bmi","IMC",""],["muscle_index","Índice de massa muscular",""],
 ["arm_muscle","Músculo do braço",""],["thigh_muscle","Músculo da coxa",""],["calf_muscle","Músculo do gémeo",""],["sum_perimeters","Soma de perímetros","cm"]]],
 ["pregas","Pregas",[
 ["back","Costas","mm"],["triceps","Trícep","mm"],["biceps","Bícep","mm"],["suprailiac","Suprailíaca","mm"],["supraspinal","Supraespinal","mm"],["abdominal_skin","Abdominal","mm"],["thigh_skin","Coxa","mm"],["calf_skin","Gémeo","mm"]]],
 ["perimetros","Perímetros",[
 ["arm_right_relaxed","Braço direito relaxado","cm"],["chest","Peitoral","cm"],["waist","Cintura","cm"],["abdominal_perimeter","Abdominal","cm"],["thigh_right","Coxa direita","cm"],["thigh_left","Coxa esquerda","cm"],["calf_right","Gémeo direito","cm"],["calf_left","Gémeo esquerdo","cm"]]]];
const ASSESSMENT_AVERAGES=[["avg_skinfolds","Média da soma de pregas","mm"],["avg_weight","Peso médio","kg"],["avg_body_fat","Gordura corporal média","%"]];
let assessmentPdf="",assessmentUploadedFor="";
const assessmentValue=(id)=>$(id)?.value.trim()||"";
function renderAssessmentForm(data={}){
 const box=$("assessment-review-fields");box.replaceChildren();
 for(const [,title,fields] of ASSESSMENT_GROUPS.concat([["medias","Médias apresentadas no PDF",ASSESSMENT_AVERAGES]])){
  const section=document.createElement("section");section.className="assessment-review-group";
  const heading=document.createElement("h3");heading.textContent=title;section.append(heading);
  const grid=document.createElement("div");grid.className="assessment-review-grid";
  for(const [key,label,unit] of fields){
   const row=document.createElement("label");row.textContent=label+(unit?" ("+unit+")":"");
   const input=document.createElement("input");input.type="text";input.inputMode="decimal";input.autocomplete="off";
   input.id="assess-field-"+key;input.value=String((data.measurements||{})[key]??(data.averages||{})[key]??"");
   row.append(input);grid.append(row);
  }
  section.append(grid);box.append(section);
 }
 $("assessment-date").value=data.assessed_on||"";
 $("assessment-formula").value=data.formula_note||"";
 $("assessment-review-form").hidden=false;
}
async function loadAssessmentsAdmin(){
 const athleteId=$("athlete").value;if(!athleteId)return;
 const result=await request("/api/v2/athletes/"+encodeURIComponent(athleteId)+"/assessments");
 const wrap=$("assessment-history");wrap.replaceChildren();
 if(!result.assessments.length){const p=document.createElement("p");p.className="hint";p.textContent="Ainda não existem avaliações para este jogador.";wrap.append(p);}
 for(const record of result.assessments.slice().reverse()){
  const button=document.createElement("button");button.type="button";button.className="assessment-history-row";
  button.textContent=record.assessed_on+" · "+(record.status==="published"?"Publicada":"Rascunho")+" · Editar";
  button.onclick=()=>{assessmentPdf="";assessmentUploadedFor="";renderAssessmentForm(record);};
  wrap.append(button);
 }
}
$("assessment-preview").onclick=async()=>{
 const input=$("assessment-pdf"),file=input.files?.[0],msg=$("assessment-upload-feedback"),button=$("assessment-preview");
 if(!file){msg.textContent="Escolhe primeiro um ficheiro PDF.";return;}
 if(file.size>21000000){msg.textContent="O ficheiro excede 21 MB.";return;}
 button.disabled=true;msg.textContent="A analisar o documento…";
 try{
  const bytes=new Uint8Array(await file.arrayBuffer());let binary="";
  for(let i=0;i<bytes.length;i+=8192)binary+=String.fromCharCode(...bytes.subarray(i,i+8192));
  const encoded=btoa(binary);
  const id=$("athlete").value;
  const result=await request("/api/v2/athletes/"+encodeURIComponent(id)+"/assessments",{method:"POST",body:JSON.stringify({action:"preview",pdf_base64:encoded})});
  assessmentPdf=encoded;assessmentUploadedFor=id;renderAssessmentForm(result);
  msg.textContent="PDF analisado. Confirma a data e todos os valores antes de publicares.";
 }catch(e){msg.textContent="Não foi possível ler este PDF: "+e.message;}finally{button.disabled=false;}
};
async function saveAssessmentAdmin(publish){
 const msg=$("assessment-save-feedback"),athleteId=$("athlete").value;msg.textContent="";
 const measurements={},averages={};
 for(const [group,,fields] of ASSESSMENT_GROUPS){
  for(const [key] of fields){const v=assessmentValue("assess-field-"+key);if(v)measurements[key]=v;}
 }
 for(const [key] of ASSESSMENT_AVERAGES){const v=assessmentValue("assess-field-"+key);if(v)averages[key]=v;}
 const payload={action:"save",assessed_on:assessmentValue("assessment-date"),formula_note:assessmentValue("assessment-formula"),measurements,averages,publish};
 if(assessmentPdf&&assessmentUploadedFor===athleteId)payload.pdf_base64=assessmentPdf;
 try{
  await request("/api/v2/athletes/"+encodeURIComponent(athleteId)+"/assessments",{method:"POST",body:JSON.stringify(payload)});
  msg.textContent=publish?"Avaliação publicada.":"Rascunho guardado.";
  assessmentPdf="";assessmentUploadedFor="";
  await loadAssessmentsAdmin();
 }catch(e){msg.textContent="Erro ao guardar: "+e.message;}
}
$("assessment-review-form").addEventListener("submit",e=>{e.preventDefault();saveAssessmentAdmin(true);});
$("assessment-draft").onclick=()=>saveAssessmentAdmin(false);


let trData=null,trView="now",trGeneration=0;
const trBase="/api/v2/team-reports";
function trOption(select,value,label){const o=document.createElement("option");o.value=value;o.textContent=label;select.append(o);}
function trFill(select,items,preferred){select.replaceChildren();for(const [v,l] of items)trOption(select,v,l);if(items.some(x=>x[0]===preferred))select.value=preferred;}
function trError(e){$("tr-status").textContent="Não foi possível concluir: "+e.message;}
async function trInit(prefer){
  const d=await request(trBase);
  trFill($("tr-team"),d.teams.map(t=>[t.id,t.club+" · "+t.name]),prefer||$("tr-team").value);
  trFill($("tr-client-team"),[["","Todos os clientes"],...d.teams.map(t=>[t.id,t.club+" · "+t.name])],$("tr-client-team").value);
  trFill($("tr-athlete"),athletes.map(a=>[a.id,a.name]),$("tr-athlete").value);
  trFill($("tr-indicator"),Object.values(d.fields).flat().map(([k,l,u])=>[k,l+(u?" ("+u+")":"")]),$("tr-indicator").value||"sum_8");
  const today=isoDay(new Date());
  if(!$("tr-entry").value)$("tr-entry").value=today;
  if(!$("tr-end").value)$("tr-end").value=today;
  if(!$("tr-start").value)$("tr-start").value=(Number(today.slice(0,4))-(Number(today.slice(5,7))<7?1:0))+"-07-01";
  await trMembers();
}
function trPath(){if(!$("tr-team").value)throw Error("Seleciona uma equipa");return trBase+"/"+encodeURIComponent($("tr-team").value);}
const trBandColors={1:"#d1e3cb",2:"#e1ebd9",3:"#f4e4b0",4:"#efd0cb"};
function trTable(root,headers,rows){
  const wrap=document.createElement("div");wrap.style.overflowX="auto";
  const table=document.createElement("table"),head=document.createElement("thead"),hr=document.createElement("tr");
  headers.forEach(x=>{const th=document.createElement("th");th.textContent=x;hr.append(th);});head.append(hr);table.append(head);
  const body=document.createElement("tbody");
  rows.forEach(row=>{const tr=document.createElement("tr");row.forEach(x=>{const td=document.createElement("td");if(x&&typeof x==="object"){td.textContent=x.text??"—";if(trBandColors[x.band]){td.style.background=trBandColors[x.band];td.style.color="#242824";td.title="Faixa "+x.band;}}else td.textContent=x??"—";tr.append(td);});body.append(tr);});
  table.append(body);wrap.append(table);root.append(wrap);
}
async function trMembers(){
  const root=$("tr-members");root.replaceChildren();trData=null;trGeneration++;$("tr-result").replaceChildren();
  $("tr-emblem-preview").hidden=true;$("tr-emblem-preview").removeAttribute("src");
  if(!$("tr-team").value){$("tr-status").textContent="Cria uma equipa para começar.";return;}
  const path=trPath();const d=await request(path+"/members");if(path!==trPath())return;
  trTable(root,["Cliente","Posição","Entrada","Saída"],d.members.map(m=>[m.name,m.position,m.started_on,m.ended_on]));
  trFill($("tr-individual-player"),[...new Map(d.members.map(m=>[m.athlete_id,m.name])).entries()],$("tr-individual-player").value);
  const details=await request(path);if(!$("tr-team").value||path!==trPath())return;
  if(details.team.image_base64){$("tr-emblem-preview").src="data:image/png;base64,"+details.team.image_base64;$("tr-emblem-preview").hidden=false;}
  await trSettings(path);
  $("tr-status").textContent="Seleciona o período e consulta os resultados.";
}
const trFmt=x=>x==null?"—":Number(x).toLocaleString("pt-PT",{maximumFractionDigits:1});
function trTitle(root,label){const h=document.createElement("h3");h.textContent=label;root.append(h);}
function trStats(root,groups){
  trTable(root,["Grupo","n","Média","Mediana","DP","Mín.","Máx.","P10","P25","P75","P90"],groups.map(([l,s])=>[l,s.n,...[s.mean,s.median,s.sd,s.min,s.max,s.percentiles["10"],s.percentiles["25"],s.percentiles["75"],s.percentiles["90"]].map(trFmt)]));
}
function trBoxes(root,groups){
  const valid=groups.filter(([,s])=>s.n>0);if(!valid.length)return;
  const lo=Math.min(...valid.map(([,s])=>s.min)),hi=Math.max(...valid.map(([,s])=>s.max)),span=hi-lo||1;
  const ns="http://www.w3.org/2000/svg", svg=document.createElementNS(ns,"svg");
  svg.setAttribute("viewBox","0 0 660 "+(valid.length*42+35));svg.style.width="100%";svg.style.maxWidth="850px";
  svg.setAttribute("role","img");svg.setAttribute("aria-label","Diagramas de caixa e bigodes; mínimo e máximo");
  const x=v=>185+(v-lo)/span*440;
  function shape(tag,attrs,label){const el=document.createElementNS(ns,tag);Object.entries(attrs).forEach(([k,v])=>el.setAttribute(k,v));if(label!=null)el.textContent=label;svg.append(el);}
  valid.forEach(([label,s],i)=>{const y=24+i*42;
    shape("text",{x:4,y:y+4,fill:"currentColor","font-size":11},label.slice(0,25)+" (n="+s.n+")");
    if(s.boxplot){const [a,b,c,d,e]=s.boxplot;
      shape("line",{x1:x(a),x2:x(e),y1:y,y2:y,stroke:"currentColor"});
      for(const v of [a,e])shape("line",{x1:x(v),x2:x(v),y1:y-8,y2:y+8,stroke:"currentColor"});
      shape("rect",{x:x(b),y:y-12,width:Math.max(1,x(d)-x(b)),height:24,fill:"#8da99b",stroke:"#567b68"});
      shape("line",{x1:x(c),x2:x(c),y1:y-12,y2:y+12,stroke:"#233e30","stroke-width":2});
    }
    shape("circle",{cx:x(s.mean),cy:y,r:3.5,fill:"#6c91bb"});
  });
  for(let i=0;i<=4;i++){const v=lo+(hi-lo)*i/4;shape("text",{x:x(v),y:valid.length*42+12,fill:"currentColor","font-size":10,"text-anchor":"middle"},trFmt(v));}
  root.append(svg);const legend=document.createElement("p");legend.className="hint";legend.textContent="Caixa: P25–P75; linha: mediana; ponto: média; bigodes: mínimo e máximo. Grupos pequenos exigem cautela.";root.append(legend);
}
function trRender(){
  const root=$("tr-result");root.replaceChildren();if(!trData)return;
  const collective=$("tr-context").value==="moments";
  const history=collective?trData.moments.map(m=>({...m,date:m.name+" · "+m.started_on})):trData.history;
  const current=collective?(history.at(-1)||null):trData.current;
  if(!current&&trView==="now"){trTitle(root,"Sem momentos coletivos no período.");return;}
  const d={...trData,history},cur=current;
  $("tr-now").setAttribute("aria-pressed",String(trView==="now"));$("tr-history").setAttribute("aria-pressed",String(trView==="history"));
  if(trView==="now"){
    trTitle(root,(collective?cur.name+" · "+cur.started_on+" a "+cur.ended_on:"Último valor disponível no período")+" · "+cur.rows.length+"/"+cur.eligible+" jogadores");
    const groups=[["Plantel",cur.statistics.squad],...Object.entries(cur.statistics.positions)];
    trBoxes(root,groups);trStats(root,groups);
    trTitle(root,"Distribuição individual");trBars(root,cur.rows);
    trTable(root,["Jogador","Posição","Data","Valor","Percentil plantel","Percentil posição"],[...cur.rows].sort((a,b)=>b.value-a.value).map(r=>{const s=cur.statistics.individual[r.athlete_id];return [r.name,r.position,r.assessed_on,{text:trFmt(r.value),band:r.reference_band},trFmt(s.squad_percentile),trFmt(s.position_percentile)];}));
  }else{
    const names=new Map();d.history.forEach(h=>h.rows.forEach(r=>names.set(r.athlete_id,r.name)));
    trTitle(root,collective?"Distribuição por momento coletivo":"Distribuição por data de avaliação");const moments=d.history.map(h=>[h.date,h.statistics.squad]);trBoxes(root,moments);trStats(root,moments);
    trTitle(root,"Matriz comparativa");trTable(root,["Jogador",...d.history.map(h=>h.date)],[...names].map(([id,name])=>[name,...d.history.map(h=>{const r=h.rows.find(r=>r.athlete_id===id);return {text:trFmt(r?.value),band:r?.reference_band};})]));
    if(collective)trTitle(root,"Estatística de todos os registos do período (não limitada aos momentos)");
    trTitle(root,"Variabilidade individual");const individual=Object.entries(d.overview.individual).map(([id,s])=>[names.get(id)||id,s]);trBoxes(root,individual);trStats(root,individual);
    trTitle(root,"Overview");const overview=[["Todas as avaliações",d.overview.all_assessments],["Médias individuais",d.overview.athlete_means]];trBoxes(root,overview);trStats(root,overview);
    trTitle(root,"Evolução por posição");trTrend(root,d.history);trTable(root,["Data","GR","DC","DL","MED","AV"],d.history.map(h=>[h.date,...["GR","DC","DL","MED","AV"].map(p=>trFmt(h.statistics.positions[p].mean))]));
  }
}
async function trLoad(){
  const generation=++trGeneration;trData=null;$("tr-result").replaceChildren();
  const params=new URLSearchParams({indicator:$("tr-indicator").value,start:$("tr-start").value,end:$("tr-end").value,formula_note:$("tr-method").value});
  const d=await request(trPath()+"/statistics?"+params);if(generation!==trGeneration||backofficeView!=="team-reports")return;
  trData=d;trFill($("tr-method"),[...new Set(["",...d.available_formula_notes])].map(n=>[n,n||"Sem nota (método não confirmado)"]),d.formula_note);
  $("tr-status").textContent="Avaliações publicadas · "+d.start+" a "+d.end+" · "+(d.formula_note||"Método não confirmado")+".";
  trRender();
}
function trAction(id,fn){$(id).addEventListener("click",async()=>{const b=$(id);b.disabled=true;try{await fn();}catch(e){trError(e);}finally{b.disabled=false;}});}
trAction("tr-create",async()=>{const emblem=await trReadEmblem($("tr-emblem-file"));const d=await request(trBase,{method:"POST",body:JSON.stringify({club:$("tr-club").value,name:$("tr-name").value,emblem})});$("tr-club").value="";$("tr-name").value="";$("tr-emblem-file").value="";await trInit(d.id);});
trAction("tr-add",async()=>{await request(trPath()+"/members",{method:"POST",body:JSON.stringify({athlete_id:$("tr-athlete").value,position:$("tr-position").value||null,started_on:$("tr-entry").value,ended_on:$("tr-exit").value||null})});await trMembers();});
trAction("tr-load",trLoad);
$("tr-team").addEventListener("change",()=>trMembers().catch(trError));
for(const id of ["tr-indicator","tr-start","tr-end","tr-method"])$(id).addEventListener("change",()=>{trGeneration++;trData=null;$("tr-result").replaceChildren();$("tr-status").textContent="Carrega em Consultar para atualizar.";});
$("tr-now").addEventListener("click",()=>{trView="now";trRender();});
$("tr-history").addEventListener("click",()=>{trView="history";trRender();});

async function trSettings(path){
  const [refs,moments]=await Promise.all([request(path+"/references"),request(path+"/moments")]);
  if(!$("tr-team").value||path!==trPath())return;
  $("tr-refs").replaceChildren();$("tr-moments").replaceChildren();
  trTable($("tr-refs"),["Indicador","Grupo","Vigência","Limites"],refs.references.map(r=>[r.indicator,r.cohort==="GR"?"GR":"Campo",r.effective_on,[r.low,r.middle,r.high].map(trFmt).join(" / ")]));
  trTable($("tr-moments"),["Momento","Início","Fim"],moments.moments.map(m=>[m.name,m.started_on,m.ended_on]));
  for(const id of ["tr-ref-date","tr-moment-start","tr-moment-end"])if(!$(id).value)$(id).value=isoDay(new Date());
}
trAction("tr-ref-save",async()=>{
  const limits=["tr-ref-1","tr-ref-2","tr-ref-3"].map(id=>$(id).value.trim());
  if(limits.some(v=>v===""))throw Error("Preenche os três limites");
  await request(trPath()+"/references",{method:"POST",body:JSON.stringify({indicator:$("tr-indicator").value,cohort:$("tr-ref-group").value,effective_on:$("tr-ref-date").value,limits:limits.map(Number)})});
  await trMembers();
});
trAction("tr-moment-save",async()=>{
  await request(trPath()+"/moments",{method:"POST",body:JSON.stringify({name:$("tr-moment-name").value,start:$("tr-moment-start").value,end:$("tr-moment-end").value})});
  $("tr-moment-name").value="";await trMembers();
});
$("tr-context").addEventListener("change",trRender);

function trBars(root,rows){
 const sorted=[...rows].sort((a,b)=>b.value-a.value);
 if(!sorted.length)return;
 const lo=Math.min(0,...sorted.map(r=>r.value)),hi=Math.max(0,...sorted.map(r=>r.value)),span=hi-lo||1;
 const chart=document.createElement("div");chart.className="tr-bars";
 for(const r of sorted){
  const row=document.createElement("div");row.style.cssText="display:grid;grid-template-columns:minmax(90px,1fr) 2fr 65px;gap:8px;align-items:center;margin:7px 0";
  const name=document.createElement("span");name.textContent=r.name+(r.position?" · "+r.position:"");
  const track=document.createElement("div");track.style.cssText="height:16px;position:relative;background:#9992;border-radius:3px";
  const bar=document.createElement("div");bar.style.cssText="position:absolute;height:100%;border-radius:3px";
  bar.style.left=(Math.min(0,r.value)-lo)/span*100+"%";bar.style.width=Math.abs(r.value)/span*100+"%";bar.style.background=trBandColors[r.reference_band]||"#8da99b";track.append(bar);
  const value=document.createElement("span");value.textContent=trFmt(r.value);row.append(name,track,value);chart.append(row);
 }root.append(chart);
 const legend=document.createElement("p");legend.className="hint";legend.textContent="Cores: faixas de referência configuradas à data da avaliação; neutro quando não definido.";root.append(legend);
}
function trTrend(root,history){
 const keys=["Plantel","GR","DC","DL","MED","AV"],colors=["#9a9a9a","#b9a276","#719b8b","#7495c1","#9985b0","#ca9672"];
 const values=history.map(h=>[h.statistics.squad.mean,...keys.slice(1).map(p=>h.statistics.positions[p].mean)]);
 const all=values.flat().filter(v=>v!=null);if(!all.length)return;
 const min=Math.min(...all),max=Math.max(...all),pad=(max-min||1)*.12,lo=min-pad,hi=max+pad;
 const width=Math.max(660,history.length*80),ns="http://www.w3.org/2000/svg",svg=document.createElementNS(ns,"svg");
 svg.setAttribute("viewBox","0 0 "+width+" 250");svg.style.width=width+"px";svg.style.maxWidth="none";svg.setAttribute("role","img");svg.setAttribute("aria-label","Evolução das médias do plantel e posições");
 const x=i=>55+i*(width-100)/Math.max(1,history.length-1),y=v=>190-(v-lo)/(hi-lo)*160;
 function shape(tag,attrs,label){const el=document.createElementNS(ns,tag);Object.entries(attrs).forEach(([k,v])=>el.setAttribute(k,v));if(label!=null)el.textContent=label;svg.append(el);}
 for(let i=0;i<=4;i++){const v=lo+(hi-lo)*i/4;shape("line",{x1:45,x2:width-30,y1:y(v),y2:y(v),stroke:"currentColor",opacity:.15});shape("text",{x:40,y:y(v)+4,"text-anchor":"end",fill:"currentColor","font-size":10},trFmt(v));}
 keys.forEach((key,k)=>{let prev=null;values.forEach((row,i)=>{const v=row[k];if(v==null){prev=null;return;}if(prev)shape("line",{x1:prev[0],y1:prev[1],x2:x(i),y2:y(v),stroke:colors[k],"stroke-width":2});shape("circle",{cx:x(i),cy:y(v),r:3,fill:colors[k]});prev=[x(i),y(v)];});shape("text",{x:55+k*90,y:240,fill:colors[k],"font-size":12},key);});
 history.forEach((h,i)=>shape("text",{x:x(i),y:210,fill:"currentColor","font-size":10,"text-anchor":"middle"},(h.started_on||h.date).slice(0,10)));
 const wrap=document.createElement("div");wrap.style.overflowX="auto";wrap.append(svg);root.append(wrap);
}
function trPrint(){
 if(!$("tr-result").children.length){trError(Error("Consulta primeiro os resultados"));return;}
 const root=$("tr-result"),groups=[];let group=null;
 for(const child of root.children){if(child.tagName==="H3"){group={title:child.textContent,nodes:[]};groups.push(group);}if(group)group.nodes.push(child);}
 const dialog=document.createElement("dialog"),form=document.createElement("form");form.method="dialog";
 const heading=document.createElement("h3");heading.textContent="Selecionar conteúdo do relatório";form.append(heading);
 const selections=groups.map(g=>{const label=document.createElement("label"),check=document.createElement("input");check.type="checkbox";check.checked=true;label.style.display="block";label.append(check,document.createTextNode(" "+g.title));form.append(label);return check;});
 const cancel=document.createElement("button");cancel.value="cancel";cancel.textContent="Cancelar";const ok=document.createElement("button");ok.value="print";ok.textContent="Imprimir / Guardar PDF";form.append(cancel,ok);dialog.append(form);document.body.append(dialog);

 cancel.type="button";cancel.addEventListener("click",()=>dialog.close());
 ok.type="button";ok.addEventListener("click",()=>{
  if(!selections.some(c=>c.checked)){trError(Error("Seleciona pelo menos uma secção"));return;}
  const old=document.getElementById("tr-print-sheet");if(old)old.remove();
  const sheet=document.createElement("article");sheet.id="tr-print-sheet";
  const title=document.createElement("h1");title.textContent="the mile. · "+$("tr-team").selectedOptions[0].textContent;sheet.append(title);const emblem=$("tr-emblem-preview");if(!emblem.hidden&&emblem.src){const img=emblem.cloneNode();img.removeAttribute("id");img.style.cssText="width:48px;height:48px;object-fit:contain;float:right";sheet.prepend(img);}
  const subtitle=document.createElement("p");subtitle.textContent=$("tr-indicator").selectedOptions[0].textContent+" · "+$("tr-status").textContent;sheet.append(subtitle);
  groups.forEach((g,i)=>{if(selections[i].checked)g.nodes.forEach(n=>sheet.append(n.cloneNode(true)));});
  const style=document.createElement("style");style.textContent="@page{size:A4 landscape;margin:12mm}@media screen{#tr-print-sheet{display:none!important}}@media print{html,body{background:white!important;color:#222!important;width:auto!important;height:auto!important;overflow:visible!important}body> :not(#tr-print-sheet){display:none!important}#tr-print-sheet{display:block!important;position:static!important;width:100%!important;color:#222!important;background:white!important;font:500 11px Inter Tight,system-ui,sans-serif}#tr-print-sheet h1{font-size:20px;color:#222!important}#tr-print-sheet h3{font-size:15px;color:#222!important;margin:20px 0 8px;break-after:avoid}#tr-print-sheet table{width:100%;border-collapse:collapse;font-size:10px;table-layout:auto}#tr-print-sheet td,#tr-print-sheet th{padding:5px;border-bottom:1px solid #ccc;text-align:left;color:#222!important}#tr-print-sheet thead{display:table-header-group}#tr-print-sheet tr{break-inside:avoid}#tr-print-sheet div{overflow:visible!important}#tr-print-sheet svg{max-width:100%!important;height:auto;break-inside:avoid}#tr-print-sheet .hint{color:#555!important}#tr-print-sheet *{print-color-adjust:exact;-webkit-print-color-adjust:exact}}";sheet.prepend(style);document.body.append(sheet);
  dialog.close();
  window.print();
 });
 dialog.addEventListener("close",()=>dialog.remove());dialog.showModal();
}
$("tr-print").addEventListener("click",trPrint);

function trContextParams(){
 return new URLSearchParams({indicator:$("tr-indicator").value,start:$("tr-start").value,end:$("tr-end").value,formula_note:$("tr-method").value,collective:$("tr-context").value==="moments"?"1":"0"});
}
async function trSummary(){
 const generation=++trGeneration,path=trPath(),params=trContextParams();
 const d=await request(path+"/summary?"+params);
 if(generation!==trGeneration||backofficeView!=="team-reports"||path!==trPath())return;
 const root=$("tr-result");root.replaceChildren();
 $("tr-status").textContent="Resumo antropométrico · "+params.get("start")+" a "+params.get("end")+" · "+(params.get("formula_note")||"Método não confirmado");
 trAnatomy(root,d.summary);
 for(const [key,label] of [["resumo","Resumo antropométrico"],["pregas","Pregas cutâneas"],["perimetros","Perímetros"]]){
  trTitle(root,label);
  trTable(root,["Indicador","n / elegíveis","Média","Mediana","Anterior","Diferença"],d.summary[key].map(r=>[r.label+(r.unit?" ("+r.unit+")":""),r.statistics.n+" / "+r.eligible,trFmt(r.statistics.mean),trFmt(r.statistics.median),trFmt(r.previous.mean),trFmt(r.statistics.mean!=null&&r.previous.mean!=null?r.statistics.mean-r.previous.mean:null)]));
 }
}
async function trIndividual(){
 const athlete=$("tr-individual-player").value;if(!athlete)throw Error("Seleciona um jogador");
 const generation=++trGeneration,path=trPath(),params=trContextParams();params.set("athlete_id",athlete);
 const d=await request(path+"/individual?"+params);
 if(generation!==trGeneration||backofficeView!=="team-reports"||path!==trPath()||athlete!==$("tr-individual-player").value)return;
 const root=$("tr-result");root.replaceChildren();const name=$("tr-individual-player").selectedOptions[0].textContent;
 $("tr-status").textContent="Análise individual · "+name+" · "+params.get("start")+" a "+params.get("end")+" · "+(params.get("formula_note")||"Método não confirmado");
 trTitle(root,"Contextualização atual · "+name);
 const c=d.current;
 if(c){
  trTable(root,["Valor atual","Posição","Data","Percentil posição","Percentil plantel"],[[trFmt(c.value),c.position,c.assessed_on,trFmt(c.position_percentile),trFmt(c.squad_percentile)]]);
  const groups=[["Histórico individual",d.individual_history],...(c.position_stats?[[c.position,c.position_stats]]:[]),["Plantel",c.squad]];
  trBoxes(root,groups);trStats(root,groups);
 }else{const p=document.createElement("p");p.textContent="Sem avaliação disponível neste contexto.";root.append(p);}
 trTitle(root,"Evolução comparativa e percentis");
 trTable(root,["Momento","Valor","Média posição","Média plantel","P posição","P plantel"],d.history.map(h=>[h.name||h.date,trFmt(h.comparison?.value),trFmt(h.comparison?.position_stats?.mean),trFmt(h.comparison?.squad?.mean),trFmt(h.comparison?.position_percentile),trFmt(h.comparison?.squad_percentile)]));
 trIndividualTrend(root,d.history,false);trIndividualTrend(root,d.history,true);
}
function trIndividualTrend(root,history,percentiles){
 const values=history.map(h=>percentiles?[h.comparison?.position_percentile,h.comparison?.squad_percentile]:[h.comparison?.value,h.comparison?.position_stats?.mean,h.comparison?.squad?.mean]);
 const all=values.flat().filter(v=>v!=null);if(!all.length)return;
 const min=Math.min(...all),max=Math.max(...all),pad=(max-min||1)*.12,lo=percentiles?0:min-pad,hi=percentiles?100:max+pad;
 const labels=percentiles?["Posição","Plantel"]:["Jogador","Posição","Plantel"],colors=percentiles?["#7495c1","#999999"]:["#719b8b","#7495c1","#999999"];
 trTitle(root,percentiles?"Evolução dos percentis":"Evolução dos valores");
 const width=Math.max(660,history.length*80),ns="http://www.w3.org/2000/svg",svg=document.createElementNS(ns,"svg");
 svg.setAttribute("viewBox","0 0 "+width+" 250");svg.style.width=width+"px";
 const x=i=>55+i*(width-100)/Math.max(1,history.length-1),y=v=>190-(v-lo)/(hi-lo)*160;
 function shape(tag,attrs,label){const el=document.createElementNS(ns,tag);Object.entries(attrs).forEach(([k,v])=>el.setAttribute(k,v));if(label!=null)el.textContent=label;svg.append(el);}
 for(let i=0;i<=4;i++){const v=lo+(hi-lo)*i/4;shape("line",{x1:45,x2:width-30,y1:y(v),y2:y(v),stroke:"currentColor",opacity:.15});shape("text",{x:40,y:y(v)+4,"text-anchor":"end",fill:"currentColor","font-size":10},trFmt(v));}
 labels.forEach((label,k)=>{let prev=null;values.forEach((row,i)=>{const v=row[k];if(v==null){prev=null;return;}if(prev)shape("line",{x1:prev[0],y1:prev[1],x2:x(i),y2:y(v),stroke:colors[k],"stroke-width":2});shape("circle",{cx:x(i),cy:y(v),r:3,fill:colors[k]});prev=[x(i),y(v)];});shape("text",{x:55+k*105,y:240,fill:colors[k],"font-size":12},label);});
 history.forEach((h,i)=>shape("text",{x:x(i),y:210,fill:"currentColor","font-size":10,"text-anchor":"middle"},h.date));
 const wrap=document.createElement("div");wrap.style.overflowX="auto";wrap.append(svg);root.append(wrap);
}
trAction("tr-summary",trSummary);
trAction("tr-individual",trIndividual);
$("tr-individual-player").addEventListener("change",()=>{trGeneration++;$("tr-result").replaceChildren();});

async function trRefreshClientTeams(){
 const d=await request("/api/v2/team-reports");
 trFill($("tr-client-team"),[["","Todos os clientes"],...d.teams.map(t=>[t.id,t.club+" · "+t.name])],$("tr-client-team").value);
}
$("tr-client-team").addEventListener("change",()=>loadAthletes().catch(e=>status(e.message,"warn")));

function trAnatomy(root,summary){
 trTitle(root,"Mapa antropométrico coletivo");
 const fields=new Map(Object.values(summary).flat().map(r=>[r.indicator,r]));
 const ns="http://www.w3.org/2000/svg",svg=document.createElementNS(ns,"svg");
 svg.setAttribute("viewBox","0 0 760 440");svg.setAttribute("role","img");svg.setAttribute("aria-label","Mapa esquemático das médias de pregas e perímetros");svg.style.width="100%";svg.style.maxWidth="850px";
 function shape(tag,attrs,label){const el=document.createElementNS(ns,tag);Object.entries(attrs).forEach(([k,v])=>el.setAttribute(k,v));if(label!=null)el.textContent=label;svg.append(el);return el;}
 for(const [cx,label] of [[250,"Anterior"],[510,"Posterior"]]){
  shape("text",{x:cx,y:22,"text-anchor":"middle",fill:"currentColor","font-size":13},label);
  shape("circle",{cx,cy:61,r:23,fill:"#b2bcb5",stroke:"#72867a"});
  shape("path",{d:"M "+(cx-13)+" 85 L "+(cx-15)+" 97 L "+(cx-48)+" 108 L "+(cx-65)+" 197 L "+(cx-61)+" 243 L "+(cx-47)+" 243 L "+(cx-40)+" 169 L "+(cx-29)+" 157 L "+(cx-32)+" 225 L "+(cx-39)+" 268 L "+(cx-33)+" 396 L "+(cx-12)+" 396 L "+cx+" 277 L "+(cx+12)+" 396 L "+(cx+33)+" 396 L "+(cx+39)+" 268 L "+(cx+32)+" 225 L "+(cx+29)+" 157 L "+(cx+40)+" 169 L "+(cx+47)+" 243 L "+(cx+61)+" 243 L "+(cx+65)+" 197 L "+(cx+48)+" 108 L "+(cx+15)+" 97 L "+(cx+13)+" 85 Z",fill:"#b2bcb5",stroke:"#72867a","stroke-width":1.5});
 }
 const marks=[["biceps",210,151,12,125],["chest",250,126,12,170],["waist",250,192,12,215],["abdominal_skin",259,205,12,260],["thigh_skin",231,300,12,305],["calf_right",270,357,12,350],["back",498,135,595,115],["triceps",556,153,595,160],["suprailiac",536,192,595,205],["supraspinal",530,210,595,250],["thigh_right",530,300,595,295],["calf_skin",530,355,595,340]];
 for(const [key,x,y,tx,ty] of marks){const r=fields.get(key);if(!r)continue;
  const left=tx<200,edge=left?180:590;
  shape("path",{d:"M "+x+" "+y+" L "+edge+" "+ty+" L "+(left?tx+155:tx)+" "+ty,fill:"none",stroke:"currentColor",opacity:.55});
  shape("circle",{cx:x,cy:y,r:3.5,fill:"#567b68"});
  shape("text",{x:tx,y:ty-5,fill:"currentColor","font-size":11},r.label);
  shape("text",{x:tx,y:ty+14,fill:"currentColor","font-size":13,"font-weight":600},trFmt(r.statistics.mean)+(r.statistics.mean==null?"":" "+r.unit)+" · n="+r.statistics.n);
 }
 root.append(svg);const note=document.createElement("p");note.className="hint";note.textContent="Representação esquemática; cada média utiliza apenas os valores disponíveis. Consultar a tabela para todos os indicadores.";root.append(note);
}

async function trReadEmblem(input){
 const file=input.files?.[0];if(!file)return null;
 if(file.size>2000000)throw Error("Emblema: máximo 2 MB");
 if(!["image/png","image/jpeg","image/webp"].includes(file.type))throw Error("Escolhe PNG, JPG ou WebP");
 const bytes=new Uint8Array(await file.arrayBuffer());let text="";
 for(let i=0;i<bytes.length;i+=8192)text+=String.fromCharCode(...bytes.subarray(i,i+8192));
 return btoa(text);
}
trAction("tr-edit",async()=>{
 const path=trPath(),d=await request(path);if(path!==trPath())return;
 const dialog=document.createElement("dialog"),form=document.createElement("form");form.method="dialog";
 const heading=document.createElement("h3");heading.textContent="Editar equipa";form.append(heading);
 function field(label,type,value){const wrap=document.createElement("label"),input=document.createElement("input");input.type=type;wrap.textContent=label;wrap.style.display="block";if(type!=="file")input.value=value||"";wrap.append(input);form.append(wrap);return input;}
 const club=field("Clube","text",d.team.club),name=field("Equipa","text",d.team.name),file=field("Novo emblema","file");file.accept="image/png,image/jpeg,image/webp";club.required=name.required=true;club.maxLength=name.maxLength=120;
 if(d.team.image_base64){const image=document.createElement("img");image.src="data:image/png;base64,"+d.team.image_base64;image.alt="Emblema atual";image.style.cssText="width:64px;height:64px;object-fit:contain";form.append(image);}
 const remove=field("Remover emblema","checkbox");remove.value="1";
 const msg=document.createElement("p");msg.setAttribute("role","status");form.append(msg);
 const cancel=document.createElement("button"),save=document.createElement("button");cancel.type="button";cancel.textContent="Cancelar";save.type="submit";save.textContent="Guardar";form.append(cancel,save);dialog.append(form);document.body.append(dialog);
 cancel.onclick=()=>dialog.close();dialog.addEventListener("close",()=>dialog.remove());
 form.addEventListener("submit",async e=>{e.preventDefault();save.disabled=true;try{const emblem=remove.checked?"":await trReadEmblem(file);await request(path,{method:"PUT",body:JSON.stringify({club:club.value,name:name.value,emblem})});dialog.close();await trInit(d.team.id);}catch(err){msg.textContent=err.message;}finally{save.disabled=false;}});
 dialog.showModal();
});
