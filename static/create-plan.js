"use strict";(()=>{
const nativeRoot=document.getElementById("tm-plan-page");
const $=id=>nativeRoot?nativeRoot.querySelector('[id="'+(id==="status"?"tm-plan-status":id)+'"]'):document.getElementById(id);
const queryAll=selector=>(nativeRoot||document).querySelectorAll(selector);
const query=selector=>(nativeRoot||document).querySelector(selector);
const esc=v=>String(v??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c])),fmt=v=>Number.isNaN(v)?"—":Number(v||0).toLocaleString("pt-PT",{maximumFractionDigits:1}),fmtKcal=v=>Number.isNaN(v)?"—":Number(v||0).toLocaleString("pt-PT",{maximumFractionDigits:0});
let alternativeParent=null,draftIndex=[],selectedSearchPlayer="",players=[],editingFood=-1,foods=[],foodById=new Map(),plan={id:"",name:"Novo plano alimentar",player_id:"",athlete_id:"",player_name:"",plan_type:"",meals:[]},active=-1,option=0,planDoseDisplay=null,planReorder=false,planAddMode="food",planAddOpen=false;
const ensureOrder=o=>{if(!Array.isArray(o.order)||o.order.length!==o.foods.length+(o.notes||[]).length)o.order=[...(o.notes||[]).map((_,index)=>({type:"note",index})),...o.foods.map((_,index)=>({type:"food",index}))];return o.order};
/* Reordenar (29/11): blocos = alimento/nota principal + as suas alternativas. Funciona com rato, dedo e teclado. */
const planBlocks=o=>{const blocks=[];for(const item of displayOrder(o)){const alt=item.type==="food"&&o.foods[item.index]?.alternative_to!=null&&blocks.length;if(alt)blocks[blocks.length-1].push(item);else blocks.push([item])}return blocks};
const moveDisplayItem=(o,type,index,step)=>{const blocks=planBlocks(o);const bi=blocks.findIndex(b=>b.some(x=>x.type===type&&x.index===index));if(bi<0)return false;const block=blocks[bi],pos=block.findIndex(x=>x.type===type&&x.index===index);
 if(pos>0){const to=pos+step;if(to<1||to>=block.length)return false;[block[pos],block[to]]=[block[to],block[pos]]}
 else{const to=bi+step;if(to<0||to>=blocks.length)return false;[blocks[bi],blocks[to]]=[blocks[to],blocks[bi]]}
 o.order=blocks.flat().map(x=>({type:x.type,index:x.index}));return true};
const moveDisplayTo=(o,fromKey,toKey)=>{const blocks=planBlocks(o);const find=k=>blocks.findIndex(b=>b[0].type===k.type&&b[0].index===k.index);const from=find(fromKey),to=find(toKey);if(from<0||to<0||from===to)return false;const [moved]=blocks.splice(from,1);blocks.splice(to,0,moved);o.order=blocks.flat().map(x=>({type:x.type,index:x.index}));return true};
/* Arrastar com ponteiro (rato e dedo): o HTML5 drag-and-drop não funciona com toque. */
function enablePointerSort(list,rowSelector,onDrop){
 if(!list)return;
 const reduce=window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches;
 list.querySelectorAll(rowSelector+" .drag-handle").forEach(handle=>{
  handle.onpointerdown=event=>{
   if(event.button!==undefined&&event.button!==0)return;
   const row=handle.closest(rowSelector);if(!row)return;
   event.preventDefault();
   const isAlt=row.classList.contains("alt-row");
   const rows=[...list.querySelectorAll(rowSelector)].filter(r=>isAlt?r.classList.contains("alt-row"):!r.classList.contains("alt-row")||r===row);
   const from=rows.indexOf(row);
   const rects=rows.map(r=>r.getBoundingClientRect());
   const step=from<rows.length-1?rects[from+1].top-rects[from].top:(from>0?rects[from].top-rects[from-1].top:rects[from].height);
   const startY=event.clientY,startScroll=window.scrollY;let to=from,lastY=event.clientY,scroller=0;
   try{handle.setPointerCapture(event.pointerId)}catch{}
   row.classList.add("is-dragging");document.body.classList.add("plan-is-dragging");
   navigator.vibrate?.(8);
   rows.forEach(r=>{if(r!==row&&!reduce)r.style.transition="transform .18s cubic-bezier(.2,.8,.2,1)"});
   const layout=()=>{
    const dy=lastY-startY+(window.scrollY-startScroll);
    row.style.transform="translate3d(0,"+dy+"px,0)";
    const centre=rects[from].top+rects[from].height/2+dy;
    let next=from;
    for(let i=0;i<rows.length;i++){if(i===from)continue;const mid=rects[i].top+rects[i].height/2;if(i<from&&centre<mid){next=Math.min(next,i)}if(i>from&&centre>mid)next=Math.max(next,i)}
    if(next!==to){to=next;navigator.vibrate?.(4)}
    rows.forEach((r,i)=>{if(r===row)return;const shift=(from<to&&i>from&&i<=to)?-step:(from>to&&i<from&&i>=to)?step:0;r.style.transform=shift?"translate3d(0,"+shift+"px,0)":""});
   };
   const autoScroll=()=>{const edge=72;const v=lastY<edge?-(edge-lastY)/4:lastY>window.innerHeight-edge?(lastY-(window.innerHeight-edge))/4:0;if(v){window.scrollBy(0,v);layout()}scroller=v?requestAnimationFrame(autoScroll):0};
   const move=e=>{lastY=e.clientY;layout();if(!scroller)scroller=requestAnimationFrame(autoScroll)};
   const end=()=>{handle.removeEventListener("pointermove",move);handle.removeEventListener("pointerup",end);handle.removeEventListener("pointercancel",end);
    if(scroller)cancelAnimationFrame(scroller);
    rows.forEach(r=>{r.style.transition="";r.style.transform=""});row.classList.remove("is-dragging");document.body.classList.remove("plan-is-dragging");
    if(to!==from)onDrop(row,rows[to])};
   handle.addEventListener("pointermove",move);handle.addEventListener("pointerup",end);handle.addEventListener("pointercancel",end);
  };
 });
}
const doseFromNote=notes=>{const text=String(notes||"");const unit="(?:fatias?|unidades?|ovos?|colheres?|iogurtes?|garrafas?|latas?|embalagens?|pacotes?|barras?|copos?|saquetas?|scoops?|doses?)";
 const a=new RegExp("(\\d+(?:[.,]\\d+)?)\\s*(?:g|ml)\\s*(?:por|=|[-–])?\\s*(?:1\\s*)?("+unit+")","i").exec(text);
 const b=new RegExp("(?:1\\s*)?("+unit+")\\s*(?:=|:|de|tem)?\\s*(\\d+(?:[.,]\\d+)?)\\s*(?:g|ml)","i").exec(text);
 if(!a&&!b)return null;const amount=Number((a?a[1]:b[2]).replace(",","."));const name=(a?a[2]:b[1]).toLowerCase().replace(/s$/,"");return amount>0?{amount,name}:null};
const displayOrder=o=>{const order=ensureOrder(o),alts=new Map(),result=[],seen=new Set();for(const item of order){if(item.type==="food"){const parent=o.foods[item.index]?.alternative_to;if(parent!=null&&parent!==item.index){const a=alts.get(parent)||[];a.push(item);alts.set(parent,a)}}}for(const item of order){if(item.type==="food"&&o.foods[item.index]?.alternative_to!=null)continue;result.push(item);if(item.type==="food"){for(const alt of alts.get(item.index)||[]) {result.push(alt);seen.add(alt.index)}}}for(const item of order)if(item.type==="food"&&o.foods[item.index]?.alternative_to!=null&&!seen.has(item.index))result.push(item);return result};
const periTimingChoices=[["pre_warmup","Pré-aquecimento"],["warmup","Aquecimento"],["post_warmup","Pós-aquecimento"],["first_half","Durante a 1.ª parte"],["half_time","Intervalo"],["second_half","Durante a 2.ª parte"],["throughout","Ao longo do jogo"],["post_match","Pós-jogo"]];
const periTimingLabel=code=>periTimingChoices.find(([key])=>key===code)?.[1]||code;
const periShareText=share=>{const n=Math.round(Number(share)*10000)/100;return n.toLocaleString("pt-PT",{maximumFractionDigits:2})+"%";};
const periFractionText=(food,share)=>{
 const raw=String(food.display_quantity||"").trim();
 const match=/^(\d+(?:[.,]\d+)?)\s+([^/]+)$/.exec(raw);
 if(match){
  const amount=Number(match[1].replace(",","."))*share,unit=match[2].trim();
  const fractions=[[1/2,"½"],[1/3,"⅓"],[2/3,"⅔"],[1/4,"¼"],[3/4,"¾"],[1/6,"⅙"],[5/6,"⅚"],[1/8,"⅛"],[3/8,"⅜"],[5/8,"⅝"],[7/8,"⅞"]];
  const whole=Math.floor(amount),fraction=amount-whole;
  const matchFraction=fractions.find(([value])=>Math.abs(fraction-value)<.00011);
  const number=Math.abs(amount-Math.round(amount))<.00011?String(Math.round(amount)):matchFraction?(whole?whole+" "+matchFraction[1]:matchFraction[1]):amount.toLocaleString("pt-PT",{maximumFractionDigits:2});
  return number+" "+unit;
 }
 if(raw)return periShareText(share)+" de "+raw;
 if(food.grams!=null)return (food.grams*share).toLocaleString("pt-PT",{maximumFractionDigits:2})+" g";
 return periShareText(share);
};
// Only a single numeric quantity plus one unambiguous displayed unit is eligible.
const periDisplayUnit=food=>{
 const match=/^(\d+(?:[.,]\d+)?)\s+([\p{L}µ]+)$/u.exec(String(food.display_quantity||"").trim());
 if(!match)return null;
 const total=Number(match[1].replace(",","."));
 return Number.isFinite(total)&&total>0?{total,unit:match[2]}:null;
};
const periNumericDisplay=value=>String(Number(value.toFixed(4)));
const periTimingCodes=o=>[...new Set([...(o.timing_groups||[]),...o.foods.flatMap(f=>(f.timing_splits||[]).map(split=>split.timing).concat(f.timing||[]))])];
const periTimingSelect=(selected,exclude=[])=>'<option value="">Selecionar timing…</option>'+periTimingChoices.filter(([key])=>!exclude.includes(key)).map(([key,label])=>'<option value="'+key+'"'+(selected===key?' selected':'')+'>'+esc(label)+'</option>').join("");
const timingOrganizer=o=>{
 const codes=periTimingCodes(o);
 const primary=o.foods.map((food,index)=>({...food,index})).filter(food=>food.alternative_to==null);
 const foodName=food=>{const ref=foodById.get(food.id);return food.display_name||food.label||ref?.display_name||"Alimento"};
 const foodRow=(food,timing,share=null)=>{
  const current=Array.isArray(food.timing_splits)&&food.timing_splits.length>0;
  const available=codes.filter(key=>!current||!(food.timing_splits||[]).some(x=>x.timing===key));
  const display=share===null?(food.display_quantity||((food.grams??"")+" g")):periFractionText(food,share);
  const left='<span class="peri-timing-description">'+esc(display)+" · "+esc(foodName(food))+'</span>';
  const unit=periDisplayUnit(food);
  const select=current
    ?'<label class="peri-timing-share"><input type="number" class="peri-timing-percent" min="0.0001" max="'+(unit?unit.total:100)+'" step="any" value="'+(unit?periNumericDisplay(unit.total*share):Math.round(share*10000)/100)+'" data-split-share="'+food.index+'" data-split-code="'+esc(timing)+'" data-split-total="'+(unit?unit.total:100)+'" aria-label="'+(unit?"Quantidade em "+unit.unit:"Percentagem")+" no timing "+esc(periTimingLabel(timing))+'"><span>'+esc(unit?unit.unit:"%")+'</span></label>'
    :(codes.length?'<select class="peri-timing-native tm-planning-native-select" data-move-timing="'+food.index+'" aria-label="'+(timing?"Mover alimento inteiro para outro timing":"Atribuir alimento inteiro a um timing")+'"><option value="" selected disabled>'+ (timing?"Mover inteiro…":"Atribuir inteiro…") +'</option>'+codes.map(code=>'<option value="'+esc(code)+'">'+esc(periTimingLabel(code))+'</option>').join("")+'</select>':'');
  const add=current?(available.length?'<button type="button" data-add-split="'+food.index+'" class="peri-add-split">+ Outro timing</button>':'')
    :(codes.length>1?'<button type="button" data-start-split="'+food.index+'" class="peri-add-split">Dividir por timings</button>':'');
  const remove=current?'<button type="button" class="peri-timing-delete" data-remove-split="'+food.index+'" data-split-code="'+esc(timing)+'" aria-label="Remover parcela" title="Remover parcela">×</button>':(timing?'<button type="button" class="peri-timing-delete" data-clear-timing="'+food.index+'" aria-label="Retirar timing do alimento" title="Retirar timing">×</button>':"");
  return '<div class="peri-timing-food">'+left+'<div class="peri-timing-controls">'+select+add+remove+'</div></div>';
 };
 const blocks=codes.map(code=>{
  const members=primary.filter(food=>food.timing===code||(food.timing_splits||[]).some(split=>split.timing===code));
  const lines=members.map(food=>{
   const split=(food.timing_splits||[]).find(part=>part.timing===code);
   return foodRow(food,code,split?split.share:null);
  }).join("");
  return '<section class="peri-timing-block"><div class="peri-timing-block-head"><strong>'+esc(periTimingLabel(code))+'</strong><span class="peri-timing-actions"><button type="button" data-shift-timing="'+esc(code)+'" data-direction="-1" aria-label="Subir timing">↑</button><button type="button" data-shift-timing="'+esc(code)+'" data-direction="1" aria-label="Descer timing">↓</button><button type="button" data-remove-timing="'+esc(code)+'" title="Remover bloco e deixar os alimentos sem timing">×</button></span></div>'+(members.length?lines:'<small class="peri-timing-empty">Sem alimentos neste momento.</small>')+'</section>';
 }).join("");
 const unassigned=primary.filter(food=>!food.timing&&!(food.timing_splits||[]).length);
 const without=unassigned.length?'<section class="peri-timing-block peri-timing-unassigned"><div class="peri-timing-block-head"><strong>Sem timing definido</strong></div>'+unassigned.map(food=>foodRow(food,"")).join("")+'</section>':"";
 const errors=primary.filter(food=>food.timing_splits?.length&&Math.abs(food.timing_splits.reduce((sum,part)=>sum+Number(part.share),0)-1)>.00001);
 const warning=errors.length?'<p class="peri-timing-warning">A soma das quantidades atribuídas deve corresponder à quantidade apresentada (ou a 100%, quando não existir unidade simples).</p>':"";
 return '<div class="peri-timing-organizer"><div class="peri-timing-intro"><strong>Timing</strong></div>'+blocks+without+warning+'<div class="peri-timing-add"><select id="peri-new-timing" aria-label="Novo timing">'+periTimingSelect("",codes)+'</select><button type="button" id="peri-add-timing" class="tm-action-inline-add">+ Adicionar timing</button></div></div>';
};
const nutrients=["kcal","protein_g","carbs_g","fat_g"];
// Only free-plan drafts use this additional per-meal state.
let freePublicationEnabled=false;
let specialPlanPilotIds=new Set();
const specialPlanType=t=>t==="Plano geral"||t==="Plano livre";
const specialPublicationBlocked=(athlete,type)=>specialPlanType(type)&&(!specialPlanPilotIds.has(String(athlete||""))||(type==="Plano livre"&&!freePublicationEnabled));
const specialPublicationHint="Geral e Livre ainda não estão ativos para este cliente. Podes guardar o rascunho.";
const isFreePlan=()=>plan.plan_type==="Plano livre";
const freeSettings=m=>m.free_meal||{mode:"foods",show_foods:false,show_nutrition:true,guidance:""};
const manualValues=m=>nutrients.map(k=>freeSettings(m).manual_nutrition?.[k]??NaN);
const freeHasEstimate=m=>isFreePlan()&&freeSettings(m).mode==="manual"&&Number.isFinite(manualValues(m)[0])&&manualValues(m)[0]>=0&&manualValues(m)[0]<=100000;
const freeMealFields=m=>{
 const s=freeSettings(m),manual=s.mode==="manual";
 // Plano Livre (19/12/2026): sem moldura; valores por alimentos ou manuais, o que a cliente vê na app e orientações.
 const sw=(key,label)=>'<label class="free-switch"><span>'+label+'</span><input type="checkbox" role="switch" data-free-visibility="'+key+'"'+(s[key]?' checked':'')+'><i aria-hidden="true"></i></label>';
 return '<section class="free-meal-settings" aria-label="Plano livre: valores e app">'+
 '<div class="free-meal-row"><span class="free-meal-cap">Valores</span><div class="free-meal-seg" role="group" aria-label="Valores da refeição">'+
 '<button type="button" data-free-mode-choice="foods" aria-pressed="'+(!manual)+'">Pelos alimentos</button><button type="button" data-free-mode-choice="manual" aria-pressed="'+manual+'">Manuais</button></div>'+
 '<select data-free-mode hidden><option value="foods"'+(!manual?' selected':'')+'>Pelos alimentos</option><option value="manual"'+(manual?' selected':'')+'>Manuais</option></select></div>'+
 (manual?'<div class="free-meal-macros">'+nutrients.map((k,i)=>'<label data-macro="'+k+'"><span>'+["kcal","Proteína (g)","Hidratos (g)","Gordura (g)"][i]+'</span><input type="number" inputmode="decimal" min="0" max="100000" step="any" data-free-nutrient="'+k+'" value="'+esc(s.manual_nutrition?.[k]??"")+'"'+(i===0?' required':'')+'></label>').join("")+'</div>':'')+
 '<div class="free-meal-app"><span class="free-meal-cap">Na app</span>'+sw("show_foods","Mostrar alimentos")+sw("show_nutrition","Mostrar valores nutricionais")+'</div>'+
 '<label class="free-meal-guidance"><span class="free-meal-cap">Orientações</span><textarea data-free-guidance maxlength="4000" rows="2">'+esc(s.guidance)+'</textarea></label></section>';
};
function bindFreeMealFields(){
 if(!isFreePlan()||active<0)return;
 const m=plan.meals[active],mode=query("[data-free-mode]");
 if(!m||!mode)return;
 const edit=()=>m.free_meal||(m.free_meal=freeSettings(m));
 mode.onchange=()=>{const s=edit();s.mode=mode.value;if(s.mode==="manual")s.manual_nutrition={kcal:null,protein_g:null,carbs_g:null,fat_g:null};else delete s.manual_nutrition;draw()};
 queryAll("[data-free-mode-choice]").forEach(b=>b.onclick=()=>{if(mode.value===b.dataset.freeModeChoice)return;mode.value=b.dataset.freeModeChoice;mode.onchange()});
 queryAll("[data-free-nutrient]").forEach(el=>el.onchange=()=>{const s=edit();s.manual_nutrition[el.dataset.freeNutrient]=el.value===""?null:el.valueAsNumber;draw()});
 queryAll("[data-free-visibility]").forEach(el=>el.onchange=()=>{edit()[el.dataset.freeVisibility]=el.checked;renderPersistence()});
 const guidance=query("[data-free-guidance]");guidance.oninput=()=>{edit().guidance=guidance.value;renderPersistence()};
}
const foodNutrients=f=>nutrients.map(k=>{if(f.kind==="supplement"||f.grams==null)return 0;const ref=foodById.get(f.id);return ref?Number(ref[k]||0)*Number(f.grams)/100*(ref.variant==="gross"?Number(ref.edible_fraction):1):0});
const pendingAlternatives=items=>items.some(f=>f.alternative_to!=null&&f.grams==null);
const sum=items=>{const totals=[0,0,0,0];items.forEach((f,i)=>{if(f.alternative_to!=null)return;const group=[f,...items.filter(a=>a.alternative_to===i)];const complete=group.filter(a=>a.grams!=null);const chosen=complete.length?complete:[f];const values=chosen.map(foodNutrients);nutrients.forEach((_,k)=>totals[k]+=values.reduce((v,a)=>v+a[k],0)/values.length)});return totals};
const average=meal=>isFreePlan()&&freeSettings(meal).mode==="manual"?manualValues(meal):nutrients.map((_,i)=>meal.options.reduce((s,o)=>s+sum(o.foods)[i],0)/meal.options.length);
const normalizeMealName=n=>String(n||"").normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase().replace(/[-_]/g," ").trim();
const isPostTraining=m=>/^pos\s+treino$/.test(normalizeMealName(m.name));
const isColorPlan=t=>/^Plano (?:laranja|amarelo|azul|verde(?: prepara[cç][aã]o)?)$/i.test(String(t||""));
const mealSlots=m=>{if(Array.isArray(m.applies_to)&&m.applies_to.length)return m.applies_to;const name=normalizeMealName(m.name);if(/\bintermedia\b/.test(name)||(name.includes("pequeno almoco")&&name.includes("lanche")))return ["Pequeno almoço","Lanche"];if(/\bprincipal\b/.test(name)||(name.includes("almoco")&&name.includes("jantar")))return ["Almoço","Jantar"];return [m.name]};
const dailyMeals=()=>plan.meals.filter(m=>!(isColorPlan(plan.plan_type)&&isPostTraining(m)));
const totals=()=>nutrients.map((_,i)=>dailyMeals().reduce((value,m)=>value+average(m)[i]*mealSlots(m).length,0));
const mealDisplayName=m=>{const slots=mealSlots(m);return slots.length>1?(slots[0]==="Pequeno almoço"?"Pequeno almoço / lanche":"Almoço / jantar"):m.name};
const label=t=>t.map((n,i)=>fmt(n)+(i===0?" kcal":" g")).join(" · ");
// 28/12/2026 (canvas «Ver plano · A + C»): resumo do dia partilhado pela vista e pelo editor —
// kcal, barra com a proporção de energia de cada macro, g e g/kg, referência e totais por refeição.
const planDotPalette=type=>{const p=previewPalette(type);return ["yellow","orange","blue","green","vp"].includes(p)?p:""};
const macroShares=t=>{const e=[t[1]*4,t[2]*4,t[3]*9];const s=e.reduce((a,b)=>a+b,0);return s>0?e.map(v=>v/s*100):[0,0,0]};
function planSummaryHTML(editable){
 // 28/12/2026 (canvas «Ver plano · mais respiro», aprovado): kcal, kcal/kg e referência; barra; macros com %, g e g/kg;
 // «Refeições» com a % de energia do dia (anel), kcal e macros; no editor, pega ⠿ e «+ Refeição» no fim.
 const t=totals(),sh=macroShares(t),en=!editable&&!!previewEnglish;
 const names=en?["Protein","Carbohydrates","Fat"]:["Proteína","Hidratos","Gordura"];
 // 29/12/2026 (canvas «Computador · resumo como no telemóvel», aprovado): kcal e kcal/kg (o peso de referência
 // aparece ao passar o rato); macros em três colunas com barra, como no telemóvel.
 const head='<div class="psr-head"><div class="psr-total"><b>'+fmtKcal(t[0])+'</b><span>kcal</span></div>'+
  '<p class="psr-sub"><span class="psr-perkg" data-plan-preview-kg="0" data-plan-ref-tip tabindex="0"></span></p></div>'+
  '<div class="psr-cols">'+names.map((n,i)=>'<div class="psr-col m'+(i+1)+'"><span class="psr-col-name">'+n+'</span><span class="psr-col-pct">'+Math.round(sh[i])+'%</span><b>'+fmt(Math.round(t[i+1]))+' g</b><span class="pcs-bar" data-psr-shares="'+sh[i].toFixed(2)+','+(100-sh[i]).toFixed(2)+'"><span></span><span></span></span><small data-plan-preview-kg="'+(i+1)+'"></small></div>').join("")+'</div>';
 const rows=planMealRowsHTML(editable,en,true);
 return head+'<div class="psr-meals'+(editable?' is-editable':'')+'"><span class="psr-meals-title">'+(en?'Meals':'Refeições')+'</span><div class="plan-meal-rail-list">'+rows+'</div>'+
  (editable?'<button type="button" class="plan-add-meal psr-add-meal" data-add-meal>+ Refeição</button>':'')+'</div>';
}
// Linhas «Refeições» (anel com a % de energia do dia, kcal e macros): resumo lateral (rail=true, com pega e ordenação)
// e «Distribuição por refeição» do resumo compacto (rail=false, só para abrir a refeição).
function planMealRowsHTML(editable,en,rail){
 const day=plan.meals.reduce((v,m)=>v+average(m)[0],0),R=15.5,C=2*Math.PI*R;
 return plan.meals.map((m,mi)=>{const a=average(m),pct=day>0?Math.round(a[0]/day*100):0;
  return '<div class="'+(rail?'plan-rail-item ':'pcs-row ')+'psr-row'+(rail&&editable&&mi===active?' is-active':'')+'"'+(rail?' data-rail-index="'+mi+'"':'')+'>'+
  (editable&&rail?'<button type="button" class="drag-handle" aria-label="Arrastar refeição para reordenar (Alt + ↑/↓)" title="Arrastar para reordenar">⠿</button>':'')+
  '<svg class="psr-ring" viewBox="0 0 38 38" width="38" height="38" role="img" aria-label="'+pct+'% '+(en?'of the day\'s energy':'da energia do dia')+'"><circle class="psr-ring-bg" cx="19" cy="19" r="'+R+'"/><circle class="psr-ring-fg" cx="19" cy="19" r="'+R+'" stroke-dasharray="'+(C*pct/100).toFixed(2)+' '+C.toFixed(2)+'" transform="rotate(-90 19 19)"/><text x="19" y="19" dominant-baseline="central" text-anchor="middle">'+pct+'%</text></svg>'+
  '<div class="psr-meal"><div class="psr-meal-top"><button type="button" class="plan-rail-open psr-name" '+(editable?(rail?'data-rail-open="'+mi+'" aria-current="'+(mi===active?'true':'false')+'"':'data-compact-open="'+mi+'"'):'data-preview-open="'+mi+'"')+'>'+esc(previewLabel(mealDisplayName(m)))+'</button>'+
  '<span class="psr-kcal"><b>'+fmtKcal(a[0])+'</b> kcal</span></div><div class="psr-meal-macros"><span class="m1">'+fmt(a[1])+'</span><span class="m2">'+fmt(a[2])+'</span><span class="m3">'+fmt(a[3])+'</span></div></div></div>'}).join("");
}
// 28/12/2026 (canvas «Editar plano · telemóvel», B): resumo compacto no topo do editor em tablet e telemóvel.
// 29/12/2026 (canvas «Telemóvel · valores, resumo e adicionar»): o mesmo resumo na vista e no editor; a referência
// fica escrita (o ⓘ não abria no telemóvel) e «Distribuição por refeição» abre as linhas das refeições.
let pcsDistOpen=false;
// 29/12/2026 (canvas «Telemóvel · respiro», aprovado): kcal/kg por baixo das kcal; g das macros sem casas decimais;
// só a seta abre a distribuição pelas refeições e, no fim, o peso de referência.
function planCompactHTML(editable=true,en=false){
 const t=totals(),sh=macroShares(t),names=en?["Protein","Carbohydrates","Fat"]:["Proteína","Hidratos","Gordura"];
 const dist='<details class="pcs-dist"'+(pcsDistOpen?' open':'')+'><summary aria-label="'+(en?'Distribution by meal':'Distribuição por refeição')+'"><span class="plan-preview-caret" aria-hidden="true"></span></summary><div class="pcs-dist-rows">'+planMealRowsHTML(editable,en,false)+'</div><p class="pcs-ref-line" data-plan-ref-note></p></details>';
 return '<div class="pcs-top"><b>'+fmtKcal(t[0])+'</b><span>kcal</span></div><p class="pcs-perkg" data-plan-preview-kg="0"></p>'+
  '<div class="pcs-macros">'+names.map((n,i)=>'<div class="pcs-macro m'+(i+1)+'"><span class="pcs-name">'+n+'</span><span class="pcs-pct">'+Math.round(sh[i])+'%</span><b>'+fmt(Math.round(t[i+1]))+' g</b><span class="pcs-bar" data-psr-shares="'+sh[i].toFixed(2)+','+(100-sh[i]).toFixed(2)+'"><span></span><span></span></span><small data-plan-preview-kg="'+(i+1)+'"></small></div>').join("")+'</div>'+(plan.meals.length?dist:'');
}
// Médias P · HC · G da refeição (só no telemóvel, ao lado de «N opções»).
function mealMacros(a){return '<span class="plan-meal-macros" aria-hidden="true"><span class="m1">'+fmt(a[1])+'</span><span class="m2">'+fmt(a[2])+'</span><span class="m3">'+fmt(a[3])+'</span></span>'}
function bindPlanCompactDist(root){root.querySelectorAll(".pcs-dist").forEach(d=>d.addEventListener("toggle",()=>{pcsDistOpen=d.open}))}
// A largura de cada parte da barra vem por CSSOM (a política de segurança não deixa estilos no HTML).
function paintPlanSummaries(root){(root||document).querySelectorAll("[data-psr-shares]").forEach(el=>{const sh=el.dataset.psrShares.split(",").map(Number);[...el.children].forEach((c,i)=>c.style.setProperty("flex-grow",String(Math.max(sh[i]||0,0.0001))))})}
const status=s=>$("status").textContent=s;

/* Total macros use the same date-specific reference-weight resolver as Planeamento. */
let previewEnglish=null,previewLanguageToken=0;
const planRef={key:"",weight:null,token:0,error:false};
const planRefDate=()=>new Intl.DateTimeFormat("sv-SE",{timeZone:"Europe/Lisbon",year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date());
const tmMonthAbbrev=["jan","fev","mar","abr","mai","jun","jul","ago","set","out","nov","dez"];
const tmShortDate=date=>{const [y,m,d]=String(date||"").split("-");return Number(d)+" "+tmMonthAbbrev[Number(m)-1]+" "+y;};
function renderPlanReference(){
 const valid=plan.athlete_id&&planRef.key===(String(plan.athlete_id)+"|"+planRefDate())&&Number.isFinite(planRef.weight)&&planRef.weight>0;
 const values=totals(),w=planRef.weight;
 for(const [i,id] of ["total-p-kg","total-hc-kg","total-g-kg"].entries()){
  const el=$(id);if(el)el.textContent=valid?fmt(values[i+1]/w)+" g/kg":"";
 }
 const kcalKg=$("total-kcal-kg");if(kcalKg)kcalKg.textContent=valid?fmt(values[0]/w)+" kcal/kg":"";
 const note=$("plan-weight-reference");
 const label=valid?"Ref. "+fmt(w)+" kg · "+tmShortDate(planRefDate()):
   !plan.athlete_id?"":
   planRef.error?"Não foi possível obter o Peso de referência.":"A consultar Peso de referência…";
 if(note){note.textContent=label;if(valid)note.dataset.tmMobileWeight=fmt(w)+" kg";else delete note.dataset.tmMobileWeight;}
 const previewNote=$("plan-preview-weight");if(previewNote){const en=!!previewEnglish;const previewDate=valid?new Date(planRefDate()+"T12:00:00Z").toLocaleDateString(en?"en-GB":"pt-PT",{day:"numeric",month:"long",year:"numeric",timeZone:"UTC"}):"";previewNote.textContent=valid?(en?"Reference: ":"Referência: ")+fmt(w)+" kg · "+previewDate:en?(planRef.error?"Reference weight unavailable.":"Loading reference weight…"):label;}
 queryAll("[data-plan-preview-kg]").forEach(el=>{
  const index=Number(el.dataset.planPreviewKg);
  el.textContent=valid?fmt(values[index]/w)+(index===0?" kcal/kg":" g/kg"):"";
 });
 queryAll("[data-plan-ref-title]").forEach(el=>{const t=valid?"Peso de referência: "+fmt(w)+" kg":"";el.title=t;el.setAttribute("aria-label",t||"Peso de referência");el.hidden=!valid;});
 queryAll("[data-plan-ref-tip]").forEach(el=>{const en=!!previewEnglish&&!!el.closest("#plan-preview");if(valid)el.dataset.tip=(en?"Reference weight: ":"Peso de referência: ")+fmt(w)+" kg";else delete el.dataset.tip});
 queryAll("[data-plan-ref-note]").forEach(el=>{const en=!!previewEnglish&&!!el.closest("#plan-preview");el.textContent=valid?(el.classList.contains("pcs-ref-line")?(en?"Ref. ":"Ref. "):el.classList.contains("pcs-ref-note")?"ref. ":el.classList.contains("psr-ref")?(en?"reference ":"referência "):(en?"Reference: ":"Referência: "))+fmt(w)+" kg":"";});
 if($("tm-pdf-meals-dialog")?.open)updatePdfMealSummary();
}
function ensurePlanReference(){
 const athlete=String(plan.athlete_id||"");
 if(!athlete){planRef.key="";planRef.weight=null;planRef.error=false;renderPlanReference();return;}
 const date=planRefDate(),key=athlete+"|"+date;
 if(planRef.key===key){renderPlanReference();return;}
 planRef.key=key;planRef.weight=null;planRef.error=false;const token=++planRef.token;
 renderPlanReference();
 request("/api/v2/athletes/"+encodeURIComponent(athlete)+"/reference-weights?start="+date+"&end="+date).then(data=>{
  if(token!==planRef.token||planRef.key!==key)return;
  const weight=Number(data.weights_by_date?.[date]?.weight_kg);
  if(!Number.isFinite(weight)||weight<=0)throw Error("invalid_reference_weight");
  planRef.weight=weight;renderPlanReference();
 }).catch(error=>{
  if(token!==planRef.token||planRef.key!==key)return;
  planRef.error=true;renderPlanReference();
  status("Não foi possível obter o Peso de referência de "+plan.player_name+": "+error.message);
 });
}

let savedSignature=null,publicationState={state:"draft",pending_changes:false,published_at:null},saveBusy=false,publishBusy=false,lastSavedAt=null,persistenceError="";
const planSignature=()=>JSON.stringify({athlete_id:plan.athlete_id||"",player_id:plan.player_id||"",plan_type:plan.plan_type||"",meals:plan.meals});
const planIsDirty=()=>!plan.id||savedSignature!==planSignature();
const savedStamp=stamp=>{if(!stamp)return "";const date=new Date(Number(stamp)*1000);const parts=new Intl.DateTimeFormat("en-GB",{timeZone:"Europe/Lisbon",year:"numeric",month:"2-digit",day:"2-digit",hour:"2-digit",minute:"2-digit",hour12:false}).formatToParts(date);const get=type=>parts.find(p=>p.type===type)?.value||"";return get("day")+" "+tmMonthAbbrev[Number(get("month"))-1]+", "+get("hour")+":"+get("minute");};
function renderPersistence(){
 const panel=$("plan-save-feedback");if(!panel)return;
 const title=$("plan-save-feedback-title"),desc=$("plan-save-feedback-description"),icon=$("plan-save-feedback-icon"),time=$("plan-save-feedback-time");
 const chip=$("plan-state-chip"),save=$("save-plan"),publish=$("assign-player");
 const dirty=planIsDirty(),state=publicationState?.state||"draft";
 let display="new",caption="Rascunho",message="Rascunho",detail="Termina o plano para escolher o jogador e publicar.",symbol="○";
 if(!plan.id){display="new";caption="Rascunho";}
 else if(dirty){display="dirty";caption=state==="draft"?"Rascunho":"Alterações por publicar";message="Alterações por guardar";detail="Guarda primeiro o rascunho. O Planeamento mantém a última versão aprovada.";symbol="!";}
 else if(state==="published"&&!publicationState.pending_changes){display="published";caption="Publicado";message=window.matchMedia("(max-width:830px)").matches?"Publicado":"Plano publicado";detail="Versão aprovada disponível no Planeamento e na app do cliente.";symbol="✓";}
 else if(state==="transitional"&&!publicationState.pending_changes){display="transitional";caption="Em uso no Planeamento";message="Guardado e já ligado ao Planeamento";detail="Plano existente preservado. Clica em Publicar para confirmar esta versão.";symbol="✓";}
 else if(publicationState.pending_changes){display="pending";caption="Alterações por publicar";message="Rascunho guardado · alterações por publicar";detail="O Planeamento e a app do jogador continuam a utilizar a última versão aprovada.";symbol="✓";}
 else {display="saved";caption="Rascunho guardado";message="Rascunho guardado com sucesso";detail="Ainda não aparece no Planeamento nem na app do cliente. Publica quando estiver validado.";symbol="✓";}
 if(saveBusy){display="saving";caption="A guardar…";message="A guardar alterações…";detail="A confirmar o registo na base de dados.";symbol="…";}
 if(publishBusy){display="saving";caption="A publicar…";message="A publicar para Planeamento e cliente…";detail="A confirmar a versão aprovada.";symbol="…";}
 if(persistenceError){display="error";caption="Ação não concluída";message="Não foi possível concluir a ação";detail=persistenceError;symbol="!";}
 panel.dataset.state=display;chip.dataset.state=display;chip.textContent=caption;
 title.textContent=message;desc.textContent=detail;icon.textContent=symbol;
 time.textContent=!dirty&&plan.id&&lastSavedAt?"Guardado em "+savedStamp(lastSavedAt):"";
 save.classList.toggle("is-confirmed",false);
 publish.classList.toggle("is-confirmed",false);
 // Guardar = guardar e publicar (29/11): um só botão, com confirmação no próprio botão.
 const needsPublish=dirty||!plan.id||display!=="published";
 save.textContent=saveBusy?"A guardar…":publishBusy?"A publicar…":save.dataset.confirming==="1"?"Confirmar: guardar e publicar":"Guardar";
 save.classList.toggle("is-confirming",save.dataset.confirming==="1");
 publish.hidden=true;
 publish.textContent=display==="published"?"Publicar":display==="pending"?"Publicar alterações":"Publicar plano";
 publish.title=display==="published"?"A versão atual já está publicada.":"";
 save.disabled=saveBusy||publishBusy;save.dataset.upToDate=needsPublish?"0":"1";
 publish.disabled=saveBusy||publishBusy||dirty||display==="published";
 renderFlowBar();

}
const refreshSelectDisplays=()=>queryAll("select").forEach(el=>{el.dispatchEvent(new Event("tm-refresh-select"));window.tmRefreshAdminSelect?.(el);});

const macro=(values,rounded=false)=>'<div class="macro-values">'+values.map((v,i)=>'<span class="macro m'+i+'"><b>'+(i===0?fmtKcal(v):fmt(v))+'</b><small>'+(i===0?"kcal":"g")+'</small></span>').join("")+'</div>';
/* Macros na mesma linha (30/11): alinha as colunas da refeição, da opção e da legenda com as dos alimentos (desktop). */
function alignPlanMacroColumns(){
  const root=document.getElementById("meals");if(!root)return;
  const targets=root.querySelectorAll(".meal-header-macros>.macro-values,.option-summary>.macro-values,.plan-macro-legend,.plan-meal-more>.plan-more-button,.plan-option-more>.plan-more-button");
  targets.forEach(t=>t.style.setProperty("transform","none","important"));
  if(!window.matchMedia("(min-width:831px)").matches){
    /* 01/12: mobile e iPad — o ⋯ da opção fica na mesma coluna do ⋯ dos alimentos e notas. */
    root.querySelectorAll(".option-content").forEach(oc=>{const ref=oc.querySelector(".nutrition-list>.nutrition-row>.plan-row-more>.plan-more-button"),t=oc.querySelector(".option-summary .plan-option-more>.plan-more-button");if(!ref||!t)return;const d=ref.getBoundingClientRect().right-t.getBoundingClientRect().right;if(Math.abs(d)>.5)t.style.setProperty("transform","translateX("+d+"px)","important");});
    return;
  }
  const meal=root.querySelector(":scope>.meal.tm-mobile-expanded")||root.querySelector(":scope>.meal");if(!meal)return;
  const row=meal.querySelector(".nutrition-list>.food-row>.macro-values"),more=meal.querySelector(".nutrition-list>.food-row>.plan-row-more>.plan-more-button")||meal.querySelector(".nutrition-list>.nutrition-row>.plan-row-more>.plan-more-button");
  if(!row)return;
  const refRight=row.getBoundingClientRect().right,moreRight=more?more.getBoundingClientRect().right:null;
  meal.querySelectorAll(".meal-header-macros>.macro-values,.option-summary>.macro-values").forEach(t=>{const d=refRight-t.getBoundingClientRect().right;if(Math.abs(d)>.5)t.style.setProperty("transform","translateX("+d+"px)","important");});
  const legend=meal.querySelector(".plan-macro-legend");if(legend){const last=legend.lastElementChild;if(last){const d=refRight-last.getBoundingClientRect().right;if(Math.abs(d)>.5)legend.style.setProperty("transform","translateX("+d+"px)","important");}}
  if(moreRight!=null)meal.querySelectorAll(".plan-meal-more>.plan-more-button,.plan-option-more>.plan-more-button").forEach(t=>{const d=moreRight-t.getBoundingClientRect().right;if(Math.abs(d)>.5)t.style.setProperty("transform","translateX("+d+"px)","important");});
}
window.addEventListener("resize",()=>requestAnimationFrame(alignPlanMacroColumns),{passive:true});
/* 01/12: a etiqueta «Publicado» fica alinhada por baixo do nome do cliente + tipo de plano. */
function alignPlanStatusBadge(){
  const title=document.getElementById("plan-flow-title"),meta=document.querySelector("#plan-editor .plan-editor-meta"),badge=document.getElementById("plan-save-feedback");
  if(!title||!meta||!badge||!title.offsetParent)return;
  meta.style.setProperty("padding-left","0px","important");
  const d=Math.round(title.getBoundingClientRect().left-badge.getBoundingClientRect().left);
  if(d>0)meta.style.setProperty("padding-left",d+"px","important");
  /* 01/12: etiqueta logo por baixo do nome (6 px), como uma segunda linha. */
  meta.style.setProperty("margin-top","0px","important");
  const gap=Math.round(badge.getBoundingClientRect().top-title.getBoundingClientRect().bottom);
  if(gap>6)meta.style.setProperty("margin-top",(6-gap)+"px","important");
}
window.addEventListener("resize",()=>requestAnimationFrame(alignPlanStatusBadge),{passive:true});
/* Quando o editor aparece (ou o nome/estado muda), alinhar de novo. */
(()=>{const t=document.getElementById("plan-flow-title"),f=document.getElementById("plan-save-feedback");const go=()=>requestAnimationFrame(alignPlanStatusBadge);
 if(window.ResizeObserver&&t)new ResizeObserver(go).observe(t);if(window.ResizeObserver&&f)new ResizeObserver(go).observe(f);
 if(t)new MutationObserver(go).observe(t,{childList:true,characterData:true,subtree:true});})();
/* 01/12: o mesmo para as colunas de macros (ex.: editor aberto a partir da pré-visualização, ainda escondido). */
(()=>{const m=document.getElementById("meals");if(m&&window.ResizeObserver){let r=0;new ResizeObserver(()=>{cancelAnimationFrame(r);r=requestAnimationFrame(alignPlanMacroColumns);}).observe(m);}})();

/* Recipe navigation metadata; no changes to prescribed food quantities. */
function mountPlanRecipePanel(o){
 if(!o)return;
 const host=query(".option-content");if(!host)return;
 const el=(tag,cls="",value="")=>{const n=document.createElement(tag);if(cls)n.className=cls;if(value)n.textContent=value;return n};
 const btn=(label,fn)=>{const n=el("button","plan-recipe-button",label);n.type="button";n.onclick=fn;return n};
 const count=(o.recipe_links||[]).length;
 const trigger=btn(count?(count===1?"1 receita associada":count+" receitas associadas"):"Associar receita",open);
 trigger.className="plan-recipe-trigger";
 trigger.setAttribute("aria-haspopup","dialog");
 const glyph=document.createElementNS("http://www.w3.org/2000/svg","svg");
 glyph.setAttribute("viewBox","0 0 24 24");glyph.setAttribute("width","16");glyph.setAttribute("height","16");glyph.setAttribute("fill","none");glyph.setAttribute("stroke","currentColor");glyph.setAttribute("stroke-width","1.7");glyph.setAttribute("stroke-linecap","round");glyph.setAttribute("stroke-linejoin","round");glyph.setAttribute("aria-hidden","true");
 const path=document.createElementNS("http://www.w3.org/2000/svg","path");path.setAttribute("d","M10 13.5l4-4M8 16l-1 1a4 4 0 0 1-5.7-5.7l4-4a4 4 0 0 1 5.7 0M16 8l1-1a4 4 0 0 1 5.7 5.7l-4 4a4 4 0 0 1-5.7 0");glyph.append(path);trigger.prepend(glyph);
 const strip=el("div","plan-recipe-trigger-row");strip.append(trigger);if(count)host.append(strip);
 // 27/12/2026 (canvas aprovado): «Associar receita» está no ⋯ da opção; a linha só aparece com receitas associadas.
 const menuItem=host.querySelector("[data-option-recipe]");if(menuItem)menuItem.onclick=()=>{host.querySelectorAll(".plan-more-menu").forEach(m=>m.hidden=true);host.querySelectorAll("[data-more-menu]").forEach(b=>b.setAttribute("aria-expanded","false"));open()};
 let catalog=null,loading=false,panel=null,area=null;
 const close=()=>{if(panel){panel.remove();panel=null;}document.removeEventListener("keydown",onKey);if(trigger.isConnected)trigger.focus({preventScroll:true});};
 const onKey=e=>{if(e.key==="Escape"&&panel){e.preventDefault();close();}};
 const update=links=>{if(links.length)o.recipe_links=links;else delete o.recipe_links;close();draw()};
 function open(){
  if(panel?.isConnected)return;
  const editor=$("plan-editor");
  editor.querySelector(".plan-popup-layer")?.remove();
  panel=el("div","plan-popup-layer plan-recipe-layer");
  const modal=el("div","plan-popup plan-recipe-dialog");
  modal.setAttribute("role","dialog");modal.setAttribute("aria-modal","true");modal.setAttribute("aria-label","Associar receita");
  const head=el("div","plan-recipe-head");const title=el("strong","","Receitas associadas");
  const x=btn("×",close);x.className="plan-recipe-close";x.setAttribute("aria-label","Fechar");
  head.append(title,x);area=el("div","plan-recipe-body");modal.append(head,area);panel.append(modal);
  panel.onclick=e=>{if(e.target===panel)close()};
  editor.append(panel);document.addEventListener("keydown",onKey);
  if(catalog){if(count)showList();else showForm(-1)}else load();
 }
 const ingredientText=f=>(f.display_quantity||(f.grams==null?"Quantidade por definir":fmt(f.grams)+" g"))+" · "+(f.display_name||foodById.get(f.id)?.display_name||"Alimento");
 function showList(){
  area.replaceChildren();
  if(!catalog){area.append(el("small","","A carregar receitas…"));return}
  (o.recipe_links||[]).forEach((link,i)=>{
   const recipe=catalog.find(r=>r.id===link.recipe_id);
   const row=el("div","plan-recipe-row");
   const info=el("div","plan-recipe-info");info.append(el("strong","",recipe?.name||"Receita indisponível"),el("small","",recipe?.recipe_type==="adaptable"?link.food_indices.length+" ingredientes · Adaptável ao plano":recipe?"Padrão":"Rever associação"));
   row.append(info,btn("Editar",()=>showForm(i)),btn("Remover",()=>update((o.recipe_links||[]).filter((_,j)=>j!==i))));area.append(row);
  });
  area.append(btn("+ Associar receita",()=>showForm(-1)));
 }
 function showForm(index){
  const links=o.recipe_links||[],existing=links[index];
  const taken=new Set(links.filter((_,i)=>i!==index).flatMap(l=>l.food_indices));
  const takenRecipes=new Set(links.filter((_,i)=>i!==index).map(l=>l.recipe_id));
  let chosen=existing?.recipe_id||"",ingredients=new Set(existing?.food_indices||[]);
  area.replaceChildren();
  const search=el("input");search.type="search";search.placeholder="Pesquisar receita";search.setAttribute("aria-label","Pesquisar receita");
  // 27/12/2026 (canvas aprovado): uma só pesquisa — os resultados aparecem logo por baixo e escolhe-se ao tocar
  // (antes havia a pesquisa e, à parte, uma lista para escolher).
  const select=el("div","plan-recipe-results");select.setAttribute("role","listbox");select.setAttribute("aria-label","Receita associada");
  const choices=el("div","plan-recipe-ingredients"),feedback=el("small","plan-recipe-feedback");
  feedback.setAttribute("role","status");
  function paintRecipes(){
   const term=search.value.toLocaleLowerCase("pt").trim();
   select.replaceChildren();
   const norm=v=>String(v||"").normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLocaleLowerCase("pt");
   const t=norm(term);let shown=0;
   for(const r of catalog){
    if(takenRecipes.has(r.id)||(!norm(r.name).includes(t)&&r.id!==chosen))continue;
    if(++shown>8&&r.id!==chosen)continue;
    const b=el("button","plan-recipe-result"+(r.id===chosen?" is-on":""));b.type="button";b.setAttribute("role","option");b.setAttribute("aria-selected",String(r.id===chosen));
    b.append(el("span","plan-recipe-avatar",r.name.split(/\s+/).slice(0,2).map(w=>w[0]||"").join("").toUpperCase()));
    const copy=el("span","plan-recipe-result-copy");copy.append(el("strong","",r.name),el("small","",r.recipe_type==="adaptable"?"Adaptável":"Padrão"));b.append(copy);
    b.onclick=()=>{chosen=r.id;ingredients=new Set();feedback.textContent="";paintRecipes();paintIngredients()};
    select.append(b);
   }
   if(!select.childElementCount)select.append(el("p","plan-recipe-empty",term?"Sem receitas com esse nome.":"Sem receitas publicadas por associar."));
  }
  function paintIngredients(){
   choices.replaceChildren();const r=catalog.find(r=>r.id===chosen);
   if(r?.recipe_type!=="adaptable")return;
   choices.append(el("strong","plan-recipe-ingredients-title","Ingredientes da receita"));
   o.foods.forEach((f,i)=>{
    if(f.kind==="supplement"||f.alternative_to!=null)return;
    const label=el("label","plan-recipe-ingredient");
    const check=el("input");check.type="checkbox";check.checked=ingredients.has(i);check.disabled=taken.has(i);
    check.onchange=()=>{if(check.checked)ingredients.add(i);else ingredients.delete(i)};
    label.append(check,el("span","plan-recipe-ingredient-text",ingredientText(f)));choices.append(label);
   });
  }
  search.oninput=paintRecipes;

  const actions=el("div","plan-recipe-actions");
  actions.append(btn("Cancelar",()=>{if((o.recipe_links||[]).length)showList();else close()}),btn("Guardar associação",()=>{
   const r=catalog.find(r=>r.id===chosen);
   if(!r||takenRecipes.has(chosen)){feedback.textContent="Seleciona uma receita publicada.";return}
   const indices=r.recipe_type==="adaptable"?[...ingredients].filter(i=>!taken.has(i)).sort((a,b)=>a-b):[];
   if(r.recipe_type==="adaptable"&&!indices.length){feedback.textContent="Seleciona os ingredientes que integram a receita.";return}
   const next=links.slice(),link={recipe_id:chosen,food_indices:indices};
   if(index<0)next.push(link);else next[index]=link;
   update(next);
  }));
  actions.lastElementChild.classList.add("plan-popup-save");
  area.append(search,select,choices,feedback,actions);paintRecipes();paintIngredients();search.focus();
 }
 async function load(){
  if(loading||catalog)return;loading=true;area.textContent="A carregar receitas…";
  try{
   const data=await request("/api/v2/recipes");
   catalog=(data.recipes||[]).filter(r=>r.status==="published");
   if(panel?.isConnected){if((o.recipe_links||[]).length)showList();else showForm(-1)}
  }catch(e){if(panel?.isConnected){area.replaceChildren(el("small","","Não foi possível carregar as receitas."),btn("Tentar novamente",load))}}finally{loading=false}
 }
}
function adjustPlanRecipeLinksAfterFoodRemoval(o,index){
 if(!o.recipe_links)return;
 o.recipe_links=o.recipe_links.map(link=>({...link,food_indices:link.food_indices.filter(i=>i!==index).map(i=>i>index?i-1:i)})).filter((link,i)=>link.food_indices.length||!o.recipe_links[i].food_indices.length);
 if(!o.recipe_links.length)delete o.recipe_links;
}
function draw(){
  const tmMobileOptionLayout=window.matchMedia("(max-width:700px)").matches;
  $("plan-player").value=players.find(p=>p.athlete_id===plan.athlete_id)?.id||plan.player_id||"";
  if(![...$("plan-type").options].some(o=>o.value==="Plano livre"))$("plan-type").add(new Option("Plano livre","Plano livre"));
  $("plan-type").value=plan.plan_type||"";
  refreshSelectDisplays();
  ["plan-player","plan-type","draft-list"].forEach(id=>$(id).classList.toggle("has-selection",!!$(id).value));
  $("delete-plan").disabled=!plan.id;
  if($("move-post-training"))$("move-post-training").hidden=!(plan.id&&isColorPlan(plan.plan_type)&&plan.meals.some(isPostTraining));
  const t=totals();["total-kcal","total-p","total-hc","total-g"].forEach((id,i)=>$(id).textContent=i===0?fmtKcal(t[i]):fmt(t[i]));
  // Desktop (29/11): refeições numa coluna fixa à esquerda; abre sempre uma refeição.
  const planWide=window.matchMedia("(min-width:1100px)").matches;
  if(planWide&&active<0&&plan.meals.length)active=0;
  if(active>=plan.meals.length)active=plan.meals.length-1;
  $("meals").classList.toggle("has-active-meal",active>=0);
  $("plan-editor").classList.toggle("is-existing-plan",!!plan.id);
  const planRail='<nav class="plan-meal-rail plan-summary-rail" aria-label="Resumo e refeições do plano">'+planSummaryHTML(true)+'</nav>';
  const planCompact='<section class="plan-compact-summary" aria-label="Resumo do plano">'+planCompactHTML()+'</section>';
  const planBar='';
  $("meals").innerHTML=planRail+planCompact+plan.meals.map((m,mi)=>{
    const open=mi===active,o=m.options[option]||m.options[0];
    const rows=(o?.foods||[]).map((f,fi)=>{const ref=foodById.get(f.id);return '<div class="nutrition-row food-row'+(f.alternative_to!=null?' alt-row':'')+'" data-row-type="food" data-row-index="'+fi+'">'+(planReorder?'<button type="button" class="drag-handle" aria-label="Arrastar alimento para reordenar (Alt + ↑/↓)" title="Arrastar para reordenar">⠿</button>':'')+'<div class="food-identity"><strong><span class="plan-food-qty">'+(f.alternative_to!=null?'<span class="alternative-or">ou</span> ':'')+(f.grams==null?'<span class="plan-food-qty-missing">⚠ Por definir</span>':fmt(f.grams)+' g')+'</span><span class="plan-food-name">'+esc(f.kind==='supplement'?f.label:(ref?.display_name||'Alimento indisponível'))+'</span></strong>'+(editingFood===fi?'<span class="edit-quantity"><strong class="plan-edit-title">Editar alimento</strong><label>Gramas <input type="number" min="0.1" max="100000" step="any" value="'+(f.grams??"")+'" data-edit-grams="'+fi+'" aria-label="Nova quantidade em gramas"></label><label>Quantidade apresentada <input type="text" maxlength="100" value="'+esc(f.display_quantity||"")+'" data-display-quantity="'+fi+'" placeholder="Ex.: 1 Ovo"></label><label>Nome apresentado <input type="text" maxlength="160" value="'+esc(f.display_name||"")+'" data-display-name="'+fi+'" placeholder="Opcional"></label><button type="button" data-suggest-display="'+fi+'">Sugerir</button><button data-save-grams="'+fi+'" aria-label="Guardar alimento">Guardar</button><button data-cancel-grams aria-label="Cancelar edição">Cancelar</button></span>':'')+'</div><span class="food-reference-note">'+esc(ref?.notes||"")+'</span>'+macro(foodNutrients(f))+'<div class="food-actions"><button type="button" data-add-alternative="'+fi+'" class="edit-row" aria-label="Adicionar alternativa" title="Adicionar alternativa" style="width:32px;min-width:32px;padding:4px;display:inline-flex;align-items:center;justify-content:center"><svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 9.5a6.5 6.5 0 0 1 11.4-3M18 14.5a6.5 6.5 0 0 1-11.4 3M17.6 3.5v3.3h-3.3M6.4 20.5v-3.3h3.3"/></svg></button><button class="edit-row" data-edit-food="'+fi+'" aria-label="Editar quantidade" title="Editar quantidade"><svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" data-hugeicons="PencilEdit01Icon"><path d="M14.5 5.5l4 4M5 19l1-4L16 5a1.4 1.4 0 0 1 2 0l1 1a1.4 1.4 0 0 1 0 2L9 18Z"/></svg></button><button class="remove-row tm-plan-delete-action" data-remove="'+fi+'" aria-label="Remover alimento do plano" title="Remover alimento do plano"><svg class="tm-plan-trash-icon" viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4.5 6.5h15M9.5 6.5V5a1 1 0 0 1 1-1h3a1 1 0 0 1 1 1v1.5M6.5 6.5l.8 12a1.5 1.5 0 0 0 1.5 1.4h6.4a1.5 1.5 0 0 0 1.5-1.4l.8-12M10 10.5v6M14 10.5v6"/></svg></button></div>'+'<span class="plan-more-wrap plan-row-more"><button type="button" class="plan-more-button" data-more-menu="food-'+fi+'" aria-label="Ações do alimento" aria-expanded="false">⋯</button><span class="plan-more-menu" data-more-panel="food-'+fi+'" hidden><button type="button" data-add-alternative="'+fi+'"><svg class="plan-menu-icon" viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 9.5a6.5 6.5 0 0 1 11.4-3M18 14.5a6.5 6.5 0 0 1-11.4 3M17.6 3.5v3.3h-3.3M6.4 20.5v-3.3h3.3"/></svg><span>Equivalência</span></button><button type="button" data-edit-food="'+fi+'"><svg class="plan-menu-icon" viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14.5 5.5l4 4M5 19l1-4L16 5a1.4 1.4 0 0 1 2 0l1 1a1.4 1.4 0 0 1 0 2L9 18Z"/></svg><span>Editar</span></button><button type="button" class="plan-more-danger" data-remove="'+fi+'"><svg class="tm-plan-trash-icon" viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4.5 6.5h15M9.5 6.5V5a1 1 0 0 1 1-1h3a1 1 0 0 1 1 1v1.5M6.5 6.5l.8 12a1.5 1.5 0 0 0 1.5 1.4h6.4a1.5 1.5 0 0 0 1.5-1.4l.8-12M10 10.5v6M14 10.5v6"/></svg><span>Apagar</span></button></span></span></div>'});
    const notes=(o?.notes||[]).map((n,ni)=>'<div class="nutrition-row note-row" data-row-type="note" data-row-index="'+ni+'">'+(planReorder?'<button type="button" class="drag-handle" aria-label="Arrastar nota para reordenar (Alt + ↑/↓)" title="Arrastar para reordenar">⠿</button>':'')+'<textarea data-note="'+ni+'" rows="1" maxlength="4000" placeholder="Escreve uma indicação livre…">'+esc(n)+'</textarea><span class="plan-more-wrap plan-row-more"><button type="button" class="plan-more-button" data-more-menu="note-'+ni+'" aria-label="Ações da nota" aria-expanded="false">⋯</button><span class="plan-more-menu" data-more-panel="note-'+ni+'" hidden><button type="button" data-edit-note="'+ni+'"><svg class="plan-menu-icon" viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14.5 5.5l4 4M5 19l1-4L16 5a1.4 1.4 0 0 1 2 0l1 1a1.4 1.4 0 0 1 0 2L9 18Z"/></svg><span>Editar</span></button><button type="button" class="plan-more-danger" data-remove-note="'+ni+'"><svg class="tm-plan-trash-icon" viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4.5 6.5h15M9.5 6.5V5a1 1 0 0 1 1-1h3a1 1 0 0 1 1 1v1.5M6.5 6.5l.8 12a1.5 1.5 0 0 0 1.5 1.4h6.4a1.5 1.5 0 0 0 1.5-1.4l.8-12M10 10.5v6M14 10.5v6"/></svg><span>Apagar</span></button></span></span><button type="button" class="edit-row plan-note-edit" data-edit-note="'+ni+'" aria-label="Editar nota" title="Editar nota"><svg class="plan-menu-icon" viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14.5 5.5l4 4M5 19l1-4L16 5a1.4 1.4 0 0 1 2 0l1 1a1.4 1.4 0 0 1 0 2L9 18Z"/></svg></button><button class="remove-row tm-plan-delete-action" data-remove-note="'+ni+'" aria-label="Remover nota" title="Remover nota"><svg class="tm-plan-trash-icon" viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4.5 6.5h15M9.5 6.5V5a1 1 0 0 1 1-1h3a1 1 0 0 1 1 1v1.5M6.5 6.5l.8 12a1.5 1.5 0 0 0 1.5 1.4h6.4a1.5 1.5 0 0 0 1.5-1.4l.8-12M10 10.5v6M14 10.5v6"/></svg></button></div>');
    return '<section class="meal tm-editor-meal'+(open?' tm-mobile-expanded':'')+'"><div class="meal-header"><div class="meal-heading-main"><div class="meal-name"><strong>'+esc(mealDisplayName(m))+'</strong><small class="plan-meal-count">'+m.options.length+(m.options.length===1?' opção':' opções')+'</small>'+mealMacros(average(m))+(isColorPlan(plan.plan_type)&&isPostTraining(m)?'<small style="color:#f5b85d">Peri-treino · não somado ao plano de cores</small>':'')+'</div><div class="meal-header-actions"><span class="meal-rename-wrap"><button type="button" class="meal-rename-button plan-rename-hidden" tabindex="-1" data-open-meal-rename="'+mi+'" aria-label="Alterar nome da refeição" title="Alterar nome da refeição" aria-expanded="false"><svg viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14.5 5.5l4 4M5 19l1-4L16 5a1.4 1.4 0 0 1 2 0l1 1a1.4 1.4 0 0 1 0 2L9 18Z"/></svg></button><div class="meal-rename-menu" data-meal-rename-menu="'+mi+'" hidden>'+[...new Set([m.name,...mealNames])].map(name=>'<button type="button" data-select-meal-name="'+mi+'" data-meal-name="'+esc(name)+'">'+esc(name==='Intermédia'?'Pequeno almoço / lanche':name==='Principal'?'Almoço / jantar':name)+'</button>').join("")+'</div></span></div><span class="plan-meal-actions"><span class="plan-more-wrap plan-meal-more"><button type="button" class="plan-more-button" data-more-menu="meal-'+mi+'" aria-label="Ações da refeição '+esc(mealDisplayName(m))+'" title="Ações da refeição" aria-expanded="false">⋯</button><span class="plan-more-menu" data-more-panel="meal-'+mi+'" hidden><button type="button" data-meal-rename-trigger="'+mi+'"><svg class="plan-menu-icon" viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14.5 5.5l4 4M5 19l1-4L16 5a1.4 1.4 0 0 1 2 0l1 1a1.4 1.4 0 0 1 0 2L9 18Z"/></svg><span>Editar refeição</span></button><button type="button" data-duplicate-meal="'+mi+'"><svg class="plan-menu-icon" viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="8" y="8" width="12" height="12" rx="3"/><path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2"/></svg><span>Duplicar refeição</span></button><button type="button" class="plan-more-danger" data-delete-meal="'+mi+'"><svg class="tm-plan-trash-icon" viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4.5 6.5h15M9.5 6.5V5a1 1 0 0 1 1-1h3a1 1 0 0 1 1 1v1.5M6.5 6.5l.8 12a1.5 1.5 0 0 0 1.5 1.4h6.4a1.5 1.5 0 0 0 1.5-1.4l.8-12M10 10.5v6M14 10.5v6"/></svg><span>Apagar refeição</span></button></span></span><button data-toggle="'+mi+'" class="meal-toggle" aria-label="'+(open?"Fechar refeição":"Editar refeição")+'">'+(open?"⌃":"⌄")+'</button></span></div><div class="meal-header-macros">'+macro(average(m),true)+'</div></div>'+
    (open?(isFreePlan()?freeMealFields(m):"")+'<div class="option-toolbar"><div class="option-tabs">'+m.options.map((opt,oi)=>'<button class="'+(oi===option?"current":"")+'" data-option="'+oi+'"><span class="plan-option-number">Opção '+(oi+1)+'</span><span class="plan-option-card-name">'+esc(opt.title||"Sem nome da opção")+'</span>'+macro(sum(opt.foods),true)+'</button>').join("")+'<button type="button" id="add-option" class="plan-option-add" aria-label="Adicionar opção">+ Opção</button></div></div>'+
    '<div class="option-content">'+(pendingAlternatives(o.foods)?'<p style="color:#f5b85d;font-weight:650">⚠ Média provisória: existem alternativas sem quantidade definida.</p>':'')+'<div class="option-summary'+(tmMobileOptionLayout?' tm-option-summary-mobile':'')+'"><div class="option-heading"><strong>Opção '+(option+1)+'</strong><input class="option-title" data-option-title maxlength="160" placeholder="Título da opção · Ex.: Ovos com pão" value="'+esc(o.title||'')+'"></div>'+(tmMobileOptionLayout?'<div class="tm-option-macros-mobile">'+macro(sum(o.foods),true)+'</div>':'<div class="macro-values plan-col-labels" aria-hidden="true">'+["kcal","P (g)","HC (g)","G (g)"].map((l,i)=>'<span class="macro m'+i+'"><small>'+l+'</small></span>').join("")+'</div>')+'<span class="plan-more-wrap plan-option-more"><button type="button" class="plan-more-button" data-more-menu="option" aria-label="Ações da opção '+(option+1)+'" title="Ações da opção" aria-expanded="false">⋯</button><span class="plan-more-menu" data-more-panel="option" hidden><button type="button" data-edit-option-title><svg class="plan-menu-icon" viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14.5 5.5l4 4M5 19l1-4L16 5a1.4 1.4 0 0 1 2 0l1 1a1.4 1.4 0 0 1 0 2L9 18Z"/></svg><span>Editar opção</span></button><button type="button" data-reorder-foods><svg class="plan-menu-icon" viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M7 4v16M7 4 4 7M7 4l3 3M17 20V4M17 20l-3-3M17 20l3-3"/></svg><span>'+'Reordenar alimentos'+'</span></button><button type="button" data-duplicate-option><svg class="plan-menu-icon" viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="8" y="8" width="12" height="12" rx="3"/><path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2"/></svg><span>Duplicar opção</span></button><button type="button" data-option-recipe><svg class="plan-menu-icon" viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M10 13.5l4-4M8 16l-1 1a4 4 0 0 1-5.7-5.7l4-4a4 4 0 0 1 5.7 0M16 8l1-1a4 4 0 0 1 5.7 5.7l-4 4a4 4 0 0 1-5.7 0"/></svg><span>'+((o.recipe_links||[]).length?'Receitas associadas':'Associar receita')+'</span></button><button id="delete-option" class="delete-inline plan-more-danger" type="button"><svg class="tm-plan-trash-icon" viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4.5 6.5h15M9.5 6.5V5a1 1 0 0 1 1-1h3a1 1 0 0 1 1 1v1.5M6.5 6.5l.8 12a1.5 1.5 0 0 0 1.5 1.4h6.4a1.5 1.5 0 0 0 1.5-1.4l.8-12M10 10.5v6M14 10.5v6"/></svg><span>Apagar opção</span></button></span></span></div>'+
'<div class="plan-macro-legend" aria-hidden="true"><span>kcal</span><span>g</span><span>g</span><span>g</span></div>'+'<div class="nutrition-list'+(planReorder?' is-reordering':'')+'">'+displayOrder(o).map(item=>item.type==='note'?notes[item.index]:rows[item.index]).join('')+'</div></div>'+  
    '<div class="plan-add-triggers"><button type="button" class="plan-add-trigger plan-add-trigger-note" data-open-add="note">+ Nota</button><button type="button" class="plan-add-trigger plan-contrast" data-open-add="food">+ Alimento</button><button type="button" class="plan-meal-done" data-finish-meal>Concluir</button></div>'+
    '<div class="plan-add-backdrop" data-close-add></div><div class="plan-add-panel'+(planAddOpen?' is-open':'')+'" data-mode="'+planAddMode+'" role="group" aria-label="Adicionar à opção '+(option+1)+'">'+
    '<div class="plan-add-sheet-head"><button type="button" class="plan-add-cancel plan-sheet-back" data-close-add aria-label="Voltar à opção">‹</button><div><strong>Adicionar</strong><small>'+esc(mealDisplayName(m))+' · Opção '+(option+1)+'</small></div><span></span></div>'+
    '<div class="plan-add-mode" role="tablist" aria-label="Tipo"><button type="button" role="tab" data-add-mode="food" aria-selected="'+(planAddMode==="food")+'">Alimento</button><button type="button" role="tab" data-add-mode="note" aria-selected="'+(planAddMode==="note")+'">Nota</button></div>'+
    (planAddMode==="food"?'<div class="food-add"><div class="food-search"><input id="food-search-input" type="search" autocomplete="off" placeholder="Pesquisar alimento" aria-label="Pesquisar alimento da biblioteca"><div id="food-results" class="food-results" role="listbox" hidden></div><div id="selected-food-note" class="selected-food-note" hidden></div></div><input id="food-grams" type="number" min="0.1" max="100000" step="any" value="100" aria-label="Quantidade em gramas"><span class="unit">g</span><div class="plan-grams-stepper"><button type="button" data-grams-step="-10" aria-label="Menos 10 g">−</button><button type="button" data-grams-step="10" aria-label="Mais 10 g">+</button></div><div id="food-dose-chips" class="plan-dose-chips" hidden></div><button id="add-food" class="plan-add-submit" aria-label="Adicionar alimento"><span class="plan-add-submit-label">Adicionar</span></button></div>':'')+
    (planAddMode==="note"?'<div class="plan-inline-note"><textarea id="new-plan-note" rows="2" placeholder="Adicionar nota" aria-label="Adicionar nota"></textarea><button type="button" id="add-note" class="plan-add-submit" aria-label="Adicionar nota"><span class="plan-add-submit-label">Adicionar</span></button></div>':'')+'</div>'+(plan.plan_type==="Plano Peri-jogo"?'<section class="peri-timing-panel">'+timingOrganizer(o)+'</section>':'')+
    '<button type="button" class="plan-finish-meal" data-finish-meal>Terminar refeição</button>':'')+'</section>';
  }).join("")+(plan.meals.length?"":'<div class="plan-empty-meals"><strong>Ainda não há refeições</strong><span>Adiciona a primeira refeição para começar o plano.</span><button type="button" class="plan-empty-add" data-add-meal>+ Refeição</button></div>')+'<button type="button" class="plan-add-meal plan-add-meal-inline" data-add-meal>+ Refeição</button>'+planBar;
  bindFreeMealFields();
  queryAll("[data-toggle]").forEach(b=>b.onclick=()=>{const i=Number(b.dataset.toggle);active=active===i?-1:i;option=0;editingFood=-1;planReorder=false;draw()});
  // Touch-friendly mobile expansion: the empty header area and title are also
  // tappable. Buttons, the rename dropdown and inputs keep their own handlers.
  queryAll("#meals>.meal>.meal-header").forEach(header=>{
    header.onclick=event=>{
      if(!window.matchMedia("(max-width:1099px)").matches)return;
      if(event.target.closest("button, a, input, select, textarea, .meal-rename-wrap, .plan-more-wrap"))return;
      header.querySelector("[data-toggle]")?.click();
    };
  });
  queryAll("[data-open-meal-rename]").forEach(btn=>btn.onclick=e=>{e.stopPropagation();const panel=query('[data-meal-rename-menu="'+btn.dataset.openMealRename+'"]');queryAll(".meal-rename-menu").forEach(other=>{if(other!==panel)other.hidden=true});panel.hidden=!panel.hidden;btn.setAttribute("aria-expanded",String(!panel.hidden));});
  queryAll("[data-select-meal-name]").forEach(btn=>btn.onclick=()=>{const meal=plan.meals[Number(btn.dataset.selectMealName)];meal.name=btn.dataset.mealName;delete meal.applies_to;draw()});

    queryAll("[data-option]").forEach(b=>b.onclick=()=>{option=Number(b.dataset.option);editingFood=-1;planReorder=false;draw()});
  const periOption=plan.meals[active]?.options?.[option];
  mountPlanRecipePanel(periOption);
  const mirrorPeriTiming=(o,index)=>{const main=o.foods[index];if(!main)return;o.foods.forEach(food=>{if(food.alternative_to!==index)return;if(main.timing)food.timing=main.timing;else delete food.timing;if(main.timing_splits?.length)food.timing_splits=main.timing_splits.map(part=>({...part}));else delete food.timing_splits;})};
  queryAll("[data-clear-timing]").forEach(button=>button.onclick=()=>{const o=periOption,index=Number(button.dataset.clearTiming),main=o.foods[index];if(!main)return;delete main.timing;delete main.timing_splits;mirrorPeriTiming(o,index);draw()});
  queryAll("[data-move-timing]").forEach(select=>select.onchange=()=>{
   const o=periOption,index=Number(select.dataset.moveTiming),chosen=select.value,main=o.foods[index];
   if(!main)return;
   delete main.timing_splits;
   if(chosen)main.timing=chosen;else delete main.timing;
   mirrorPeriTiming(o,index);draw();
  });
  queryAll("[data-start-split]").forEach(button=>button.onclick=()=>{
   const o=periOption,index=Number(button.dataset.startSplit),main=o.foods[index];
   const codes=periTimingCodes(o),first=main.timing||codes[0],second=codes.find(key=>key!==first);
   if(!first||!second){status("Adiciona dois momentos antes de dividir este alimento.");return}
   main.timing_splits=[{timing:first,share:0.5},{timing:second,share:0.5}];delete main.timing;
   mirrorPeriTiming(o,index);draw();
  });
  queryAll("[data-add-split]").forEach(button=>button.onclick=()=>{
   const o=periOption,index=Number(button.dataset.addSplit),main=o.foods[index],codes=periTimingCodes(o);
   const next=codes.find(key=>!(main.timing_splits||[]).some(part=>part.timing===key));
   if(!next)return;
   const shares=main.timing_splits||[];
   const newCount=shares.length+1;main.timing_splits=[...shares.map(p=>({...p,share:1/newCount})),{timing:next,share:1/newCount}];
   mirrorPeriTiming(o,index);draw();
  });
  queryAll("[data-split-share]").forEach(input=>input.onchange=()=>{
   const o=periOption,index=Number(input.dataset.splitShare),code=input.dataset.splitCode,number=Number(input.value.replace(",",".")),total=Number(input.dataset.splitTotal);
   if(!Number.isFinite(number)||!Number.isFinite(total)||number<=0||number>total){status("Indica uma quantidade superior a 0 e até "+total.toLocaleString("pt-PT")+".");draw();return}
   const main=o.foods[index],part=main.timing_splits?.find(p=>p.timing===code);
   if(!part)return;
   part.share=number/total;
   mirrorPeriTiming(o,index);draw();
  });
  queryAll("[data-remove-split]").forEach(button=>button.onclick=()=>{
   const o=periOption,index=Number(button.dataset.removeSplit),code=button.dataset.splitCode,main=o.foods[index];
   const remaining=(main.timing_splits||[]).filter(part=>part.timing!==code);
   if(remaining.length===1){main.timing=remaining[0].timing;delete main.timing_splits}
   else if(!remaining.length){delete main.timing;delete main.timing_splits}
   else{const total=remaining.reduce((sum,p)=>sum+p.share,0);main.timing_splits=remaining.map(p=>({...p,share:p.share/total}))}
   mirrorPeriTiming(o,index);draw();
  });
  queryAll("[data-shift-timing]").forEach(btn=>btn.onclick=()=>{const o=periOption,code=btn.dataset.shiftTiming,direction=Number(btn.dataset.direction);const list=periTimingCodes(o);const index=list.indexOf(code),target=index+direction;if(index<0||target<0||target>=list.length)return;[list[index],list[target]]=[list[target],list[index]];o.timing_groups=list;draw()});
  queryAll("[data-remove-timing]").forEach(btn=>btn.onclick=()=>{
   const o=periOption,code=btn.dataset.removeTiming;
   o.timing_groups=(o.timing_groups||[]).filter(x=>x!==code);
   o.foods.forEach(food=>{
    if(food.timing===code)delete food.timing;
    if(food.timing_splits?.length){
     const remaining=food.timing_splits.filter(p=>p.timing!==code);
     if(remaining.length===1){food.timing=remaining[0].timing;delete food.timing_splits}
     else if(remaining.length===0){delete food.timing_splits}
     else if(remaining.length!==food.timing_splits.length){const total=remaining.reduce((n,p)=>n+p.share,0);food.timing_splits=remaining.map(p=>({...p,share:p.share/total}))}
    }
   });draw();
  });
  if($("peri-add-timing"))$("peri-add-timing").onclick=()=>{const code=$("peri-new-timing")?.value;if(!code)return;const o=periOption;o.timing_groups=o.timing_groups||[];if(!o.timing_groups.includes(code))o.timing_groups.push(code);draw()};
  queryAll("[data-add-alternative]").forEach(b=>b.onclick=()=>{alternativeParent=Number(b.dataset.addAlternative);if(planAddMode!=="food"||window.matchMedia("(max-width:830px)").matches){planAddMode="food";planAddOpen=true;draw();alternativeParent=Number(b.dataset.addAlternative)}const input=$("food-search-input");input?.scrollIntoView({behavior:"smooth",block:"center"});input?.focus();status("Pesquisa o alimento alternativo, indica a quantidade e clica em Adicionar alimento. A alternativa ficará ligada ao alimento selecionado.")});
  queryAll("[data-edit-food]").forEach(b=>b.onclick=()=>{editingFood=Number(b.dataset.editFood);draw();query("[data-edit-grams]")?.focus()});
  queryAll("[data-cancel-grams]").forEach(b=>b.onclick=()=>{editingFood=-1;draw()});
  queryAll("[data-save-grams]").forEach(b=>b.onclick=()=>{const fi=Number(b.dataset.saveGrams),el=query('[data-edit-grams="'+fi+'"]'),grams=Number(el?.value);if(!Number.isFinite(grams)||grams<=0||grams>100000){status("Indica uma quantidade válida em gramas.");return}const item=plan.meals[active].options[option].foods[fi];item.grams=grams;item.display_quantity=query(`[data-display-quantity="${fi}"]`)?.value.trim()||"";item.display_name=query(`[data-display-name="${fi}"]`)?.value.trim()||"";editingFood=-1;draw();status("Quantidade alterada neste editor. Para ficar guardada no plano e refletir no Calendário, clica em Guardar rascunho.");});
  queryAll("[data-suggest-display]").forEach(b=>b.onclick=()=>{
    const fi=Number(b.dataset.suggestDisplay);
    const f=plan.meals[active].options[option].foods[fi];
    const ref=foodById.get(f.id),notes=String(ref?.notes||"");
    const unit="(?:fatias?|unidades?|ovos?|colheres?)";
    const gramsFirst=new RegExp("(\\d+(?:[.,]\\d+)?)\\s*g\\s*(?:por|=|[-–])?\\s*("+unit+")","i").exec(notes);
    const unitFirst=new RegExp("("+unit+")\\s*(?:=|:|de)?\\s*(\\d+(?:[.,]\\d+)?)\\s*g","i").exec(notes);
    if(!gramsFirst&&!unitFirst){status("Sem equivalência inequívoca na nota da biblioteca. Introduz manualmente a apresentação.");return}
    const amount=Number((gramsFirst?gramsFirst[1]:unitFirst[2]).replace(",",".")),unitName=(gramsFirst?gramsFirst[2]:unitFirst[1]);
    if(!amount||!f.grams){status("Quantidade insuficiente para sugerir.");return}
    const count=f.grams/amount;
    const display=(Number.isInteger(count)?String(count):"≈ "+count.toLocaleString("pt-PT",{maximumFractionDigits:1}))+" "+unitName;
    query('[data-display-quantity="'+fi+'"]').value=display;
    status("Sugestão: "+display+". Confirma a equivalência e guarda.");
  });
  // 28/12/2026: em qualquer campo de «Editar alimento», Enter guarda e Esc sai sem guardar.
  queryAll("[data-edit-grams],[data-display-quantity],[data-display-name]").forEach(el=>el.onkeydown=e=>{const fi=el.dataset.editGrams??el.dataset.displayQuantity??el.dataset.displayName;if(e.key==="Enter"){e.preventDefault();query('[data-save-grams="'+fi+'"]')?.click()}if(e.key==="Escape"){e.preventDefault();editingFood=-1;draw()}});
  queryAll("[data-remove]").forEach(b=>b.onclick=()=>{const o=plan.meals[active].options[option],idx=Number(b.dataset.remove);ensureOrder(o);adjustPlanRecipeLinksAfterFoodRemoval(o,idx);o.foods.splice(idx,1);o.foods.forEach(f=>{if(f.alternative_to===idx)delete f.alternative_to;else if(f.alternative_to>idx)f.alternative_to--});o.order=o.order.filter(x=>!(x.type==="food"&&x.index===idx)).map(x=>x.type==="food"&&x.index>idx?{...x,index:x.index-1}:x);draw()});
  if(query("[data-option-title]"))query("[data-option-title]").oninput=e=>{plan.meals[active].options[option].title=e.target.value;renderPersistence()};
  queryAll("[data-note]").forEach(el=>el.oninput=()=>{plan.meals[active].options[option].notes[Number(el.dataset.note)]=el.value;renderPersistence()});
  queryAll("[data-remove-note]").forEach(b=>b.onclick=()=>{const o=plan.meals[active].options[option],idx=Number(b.dataset.removeNote);ensureOrder(o);o.notes.splice(idx,1);o.order=o.order.filter(x=>!(x.type==="note"&&x.index===idx)).map(x=>x.type==="note"&&x.index>idx?{...x,index:x.index-1}:x);draw()});
  queryAll("[data-confirm-note]").forEach(b=>b.onclick=()=>{const field=query('[data-note="'+b.dataset.confirmNote+'"]');if(field){field.blur();b.classList.add("confirmed");status("Nota confirmada.")}});
  let dragging=null;queryAll(".drag-handle").forEach(handle=>{const row=handle.closest("[data-row-type]");handle.ondragstart=e=>{dragging={type:row.dataset.rowType,index:Number(row.dataset.rowIndex)};e.dataTransfer.effectAllowed="move";e.dataTransfer.setData("text/plain","reorder")};handle.ondragend=()=>{dragging=null;queryAll(".drag-over").forEach(el=>el.classList.remove("drag-over"))}});
  queryAll(".nutrition-list [data-row-type]").forEach(row=>{row.ondragover=e=>{if(!dragging)return;e.preventDefault();e.dataTransfer.dropEffect="move";row.classList.add("drag-over")};row.ondragleave=()=>row.classList.remove("drag-over");row.ondrop=e=>{e.preventDefault();row.classList.remove("drag-over");if(!dragging)return;const o=plan.meals[active].options[option],order=ensureOrder(o),from=order.findIndex(x=>x.type===dragging.type&&x.index===dragging.index),to=order.findIndex(x=>x.type===row.dataset.rowType&&x.index===Number(row.dataset.rowIndex));if(from<0||to<0||from===to)return;const [moved]=order.splice(from,1);order.splice(to,0,moved);dragging=null;draw()}});
  let selectedFoodId="";const search=$("food-search-input"),results=$("food-results");
  if(search&&results){
    const preview=$("selected-food-note");
    const showPreview=()=>{const ref=foodById.get(selectedFoodId);if(preview){preview.textContent=ref?(ref.notes?.trim()||"Sem nota de porção na biblioteca."):"";preview.hidden=!ref}
      // Dose standard (nota da biblioteca, 29/11): atalhos de quantidade que também preenchem a quantidade apresentada.
      const chips=$("food-dose-chips");if(!chips)return;const dose=ref?doseFromNote(ref.notes):null;planDoseDisplay=null;
      if(!dose){chips.hidden=true;chips.innerHTML="";return}
      chips.innerHTML=[1,2].map(n=>'<button type="button" data-dose-count="'+n+'">'+n+' '+esc(dose.name)+(n>1?'s':'')+' · '+fmt(dose.amount*n)+' g</button>').join("");chips.hidden=false;
      chips.querySelectorAll("[data-dose-count]").forEach(b=>b.onclick=()=>{const n=Number(b.dataset.doseCount),grams=dose.amount*n;$("food-grams").value=grams;planDoseDisplay={grams,label:n+" "+dose.name+(n>1?"s":"")};chips.querySelectorAll("button").forEach(x=>x.classList.toggle("is-selected",x===b))});};
    const norm=v=>String(v||"").normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase();
    const renderMatches=()=>{
      const q=norm(search.value.trim());selectedFoodId="";showPreview();
      if(!q){results.hidden=true;results.innerHTML="";return}
      const matches=foods.filter(f=>norm(f.display_name).includes(q)).sort((a,b)=>{const an=norm(a.display_name),bn=norm(b.display_name);const rank=n=>n.startsWith(q)?0:n.split(/\s+/).some(w=>w.startsWith(q))?1:2;return rank(an)-rank(bn)||an.localeCompare(bn,"pt")}).slice(0,60);
      // 27/12/2026 (canvas aprovado): o mesmo estilo das outras pesquisas — o que se escreveu a negrito e,
      // por baixo, os valores por 100 g; ↑/↓ para escolher e Enter para adicionar.
      const mark=name=>{const n=norm(name),i=n.indexOf(q);return i<0?esc(name):esc(name.slice(0,i))+'<b>'+esc(name.slice(i,i+q.length))+'</b>'+esc(name.slice(i+q.length))};
      const per100=f=>{const k=Number(f.kcal),pr=Number(f.protein_g),c=Number(f.carbs_g),g=Number(f.fat_g);return Number.isFinite(k)&&f.kcal!=null?fmtKcal(k)+' kcal · P '+fmt(pr)+' · HC '+fmt(c)+' · G '+fmt(g)+' por 100 g':''};
      results.innerHTML=matches.length?matches.map((f,i)=>'<button type="button" class="food-result'+(i===0?' is-active':'')+'" data-food-id="'+esc(f.id)+'"><span class="food-result-name">'+mark(f.display_name)+'</span>'+(per100(f)?'<small class="food-result-values">'+per100(f)+'</small>':'')+(f.notes?.trim()?'<small class="food-result-note">'+esc(f.notes.trim())+'</small>':'')+'</button>').join(""):'<div class="food-no-results">Sem resultados</div>';
      results.hidden=false;
      results.querySelectorAll("[data-food-id]").forEach(b=>b.onclick=()=>{selectedFoodId=b.dataset.foodId;search.value=foodById.get(selectedFoodId)?.display_name||"";results.hidden=true;showPreview();$("food-grams")?.focus()});
    };
    search.oninput=renderMatches;
    search.onfocus=()=>{if(search.value&&!selectedFoodId)renderMatches()};
    search.onkeydown=e=>{if(e.key==="Escape")results.hidden=true;
      if((e.key==="ArrowDown"||e.key==="ArrowUp")&&!results.hidden){const items=[...results.querySelectorAll("[data-food-id]")];if(!items.length)return;e.preventDefault();let k=items.findIndex(x=>x.classList.contains("is-active"));k=e.key==="ArrowDown"?Math.min(items.length-1,k+1):Math.max(0,k-1);items.forEach((x,j)=>x.classList.toggle("is-active",j===k));items[k].scrollIntoView({block:"nearest"});return}
      if(e.key==="Enter"){const pick=results.querySelector("[data-food-id].is-active")||results.querySelector("[data-food-id]");if(pick&&!results.hidden){e.preventDefault();pick.click()}}};
  }
  if($("food-grams"))$("food-grams").onkeydown=e=>{if(e.key==="Enter"){e.preventDefault();$("add-food")?.click()}};
  if($("add-food"))$("add-food").onclick=()=>{const id=selectedFoodId,grams=Number($("food-grams").value);if(!id||!Number.isFinite(grams)||grams<=0||grams>100000){status("Seleciona um alimento e uma quantidade válida.");return}const o=plan.meals[active].options[option];ensureOrder(o);const parent=alternativeParent;o.foods.push({...{id,grams},...(parent!=null?{alternative_to:parent,...(o.foods[parent]?.timing?{timing:o.foods[parent].timing}:{}),...(o.foods[parent]?.timing_splits?.length?{timing_splits:o.foods[parent].timing_splits.map(part=>({...part}))}:{})}:{})});alternativeParent=null;const index=o.foods.length-1;const pos=parent==null?-1:o.order.findLastIndex(x=>x.type==="food"&&(x.index===parent||o.foods[x.index]?.alternative_to===parent));o.order.splice(pos<0?o.order.length:pos+1,0,{type:"food",index});if(planDoseDisplay&&planDoseDisplay.grams===grams)o.foods[index].display_quantity=planDoseDisplay.label;planDoseDisplay=null;if(window.matchMedia("(max-width:830px)").matches)planAddOpen=false;draw()};
  if($("add-option"))$("add-option").onclick=()=>{plan.meals[active].options.push({title:"",foods:[],notes:[]});option=plan.meals[active].options.length-1;draw()};
  // Nota: Enter adiciona; Shift+Enter ou Alt+Enter mudam de linha.
  const altNewline=(e,el)=>{if(e.key==="Enter"&&e.altKey&&!e.shiftKey){e.preventDefault();const a=el.selectionStart,b=el.selectionEnd;el.setRangeText("\n",a,b,"end");el.dispatchEvent(new Event("input",{bubbles:true}));return true}return false};
  if($("new-plan-note"))$("new-plan-note").onkeydown=e=>{const el=e.currentTarget;if(altNewline(e,el))return;if(e.key==="Enter"&&!e.shiftKey&&!e.isComposing){e.preventDefault();$("add-note")?.click()}};
  // As notas mostram o texto todo (a altura acompanha as linhas).
  const fitNote=el=>{if(el.tagName!=="TEXTAREA")return;el.style.setProperty("height","auto","important");el.style.setProperty("height",el.scrollHeight+"px","important")};
  queryAll("[data-note]").forEach(el=>{fitNote(el);el.addEventListener("input",()=>fitNote(el))});
  queryAll("[data-note]").forEach(el=>{const prev=el.onkeydown;el.onkeydown=e=>{if(altNewline(e,el))return;if(e.key==="Enter"&&!e.shiftKey&&!e.isComposing){e.preventDefault();el.blur();return}if(prev)prev(e)}});
  if($("add-note"))$("add-note").onclick=()=>{const value=$("new-plan-note")?.value.trim();if(!value)return;const o=plan.meals[active].options[option];o.notes=o.notes||[];ensureOrder(o);o.notes.push(value);o.order.push({type:"note",index:o.notes.length-1});if(window.matchMedia("(max-width:830px)").matches)planAddOpen=false;draw()};
  if($("add-meal-inline"))$("add-meal-inline").onclick=showMealPicker;
  if($("delete-option"))$("delete-option").onclick=()=>{const m=plan.meals[active];if(m.options.length===1){status("Esta é a única opção. Para eliminar tudo, utiliza Apagar refeição.");return}const btn=$("delete-option");if(btn.dataset.confirming!=="1"){btn.dataset.confirming="1";btn.querySelector("span").textContent="Confirmar: apagar opção";btn.classList.add("is-confirming");return}m.options.splice(option,1);option=Math.min(option,m.options.length-1);editingFood=-1;draw();status("Opção eliminada.")};
  queryAll("[data-delete-meal]").forEach(b=>b.onclick=()=>{const i=Number(b.dataset.deleteMeal),m=plan.meals[i];if(!m)return;if(b.dataset.confirming!=="1"){b.dataset.confirming="1";const label=b.querySelector("span");if(label)label.textContent="Confirmar: apagar refeição";b.classList.add("is-confirming");return}plan.meals.splice(i,1);if(active===i)active=-1;else if(active>i)active--;option=0;editingFood=-1;draw();status("Refeição eliminada.")});



  // —— Editor 29/11: menus ⋯, refeições, opção, Organizar, arrastar, adicionar ——
  queryAll("[data-more-menu]").forEach(btn=>btn.onclick=e=>{e.stopPropagation();const panel=query('[data-more-panel="'+btn.dataset.moreMenu+'"]');panel.querySelectorAll("[data-confirming]").forEach(x=>{delete x.dataset.confirming;x.classList.remove("is-confirming");const l=x.querySelector("span");if(l)l.textContent=x.id==="delete-option"?"Apagar opção":"Apagar refeição"});queryAll(".plan-more-menu").forEach(x=>{if(x!==panel)x.hidden=true});panel.hidden=!panel.hidden;btn.setAttribute("aria-expanded",String(!panel.hidden))});
  queryAll("[data-rail-open]").forEach(b=>b.onclick=()=>{active=Number(b.dataset.railOpen);option=0;editingFood=-1;planReorder=false;draw()});
  queryAll("[data-compact-open]").forEach(b=>b.onclick=()=>{active=Number(b.dataset.compactOpen);option=0;editingFood=-1;planReorder=false;draw();document.querySelectorAll("#meals>.meal")[active]?.scrollIntoView({block:"start",behavior:"smooth"})});
  queryAll("[data-add-meal]").forEach(b=>b.onclick=showMealPicker);
  const railList=query(".plan-meal-rail-list");
  const moveMeal=(from,to)=>{if(to<0||to>=plan.meals.length||from===to)return;const current=plan.meals[active];const [m]=plan.meals.splice(from,1);plan.meals.splice(to,0,m);active=plan.meals.indexOf(current);draw();query('[data-rail-index="'+to+'"] .drag-handle')?.focus()};
  enablePointerSort(railList,".plan-rail-item",(row,target)=>moveMeal(Number(row.dataset.railIndex),Number(target.dataset.railIndex)));
  queryAll(".plan-rail-item .drag-handle").forEach(h=>h.onkeydown=e=>{if(e.key!=="ArrowUp"&&e.key!=="ArrowDown")return;e.preventDefault();const i=Number(h.closest(".plan-rail-item").dataset.railIndex);moveMeal(i,i+(e.key==="ArrowUp"?-1:1))});
  queryAll("[data-meal-rename-trigger]").forEach(b=>b.onclick=e=>{e.stopPropagation();queryAll(".plan-more-menu").forEach(x=>x.hidden=true);const i=b.dataset.mealRenameTrigger;
   // A janela de nomes abre sempre como popup: o menu suspenso ficava por baixo dos cartões seguintes.
   // Mobile (29/11): nomes numa janela própria (a lista ancorada fugia do ecrã).
   const meal=plan.meals[Number(i)];if(!meal)return;
   const host=$("plan-editor");host.querySelector(".plan-popup-layer")?.remove();
   const layer=document.createElement("div");layer.className="plan-popup-layer";
   // 27/12/2026 (canvas aprovado): com duas ou mais opções, a janela tem também a ordem das opções
   // (arrastar pela pega ⠿ ou Alt + ↑/↓, como os alimentos). Nome e ordem aplicam-se ao carregar em «Guardar».
   const sortable=meal.options.length>1;
   layer.innerHTML='<div class="plan-popup" role="dialog" aria-modal="true" aria-label="Editar refeição"><strong class="plan-edit-title">Editar refeição</strong>'+(sortable?'<span class="plan-popup-label">Nome</span>':'')+'<div class="plan-popup-names"></div>'+
    (sortable?'<div class="plan-popup-orderhead"><span class="plan-popup-label">Ordem das opções</span></div><div class="plan-option-order" role="list"></div><p class="plan-option-order-warn" hidden></p>':'')+
    '<div class="plan-popup-actions'+(sortable?'':' single')+'"><button type="button" class="plan-popup-cancel">Cancelar</button>'+(sortable?'<button type="button" class="plan-popup-save">Guardar</button>':'')+'</div></div>';
   const list=layer.querySelector(".plan-popup-names");
   let pickedName=meal.name;
   queryAll('[data-meal-rename-menu="'+i+'"] [data-select-meal-name]').forEach(src=>{const btn=document.createElement("button");btn.type="button";btn.textContent=src.textContent;if(src.dataset.mealName===meal.name)btn.classList.add("is-current");
    btn.onclick=()=>{if(!sortable){meal.name=src.dataset.mealName;delete meal.applies_to;layer.remove();draw();return}pickedName=src.dataset.mealName;list.querySelectorAll("button").forEach(x=>x.classList.toggle("is-current",x===btn))};list.append(btn)});
   let order=meal.options.map((_,k)=>k);
   const orderList=layer.querySelector(".plan-option-order"),warn=layer.querySelector(".plan-option-order-warn");
   const paintOrder=()=>{
    if(!orderList)return;
    orderList.replaceChildren();
    order.forEach((k,pos)=>{const o=meal.options[k];const r=document.createElement("div");r.className="plan-option-order-row";r.setAttribute("role","listitem");r.dataset.pos=String(pos);
     r.innerHTML='<button type="button" class="drag-handle" aria-label="Arrastar a opção '+(pos+1)+' para reordenar (Alt + ↑/↓)" title="Arrastar para reordenar">⠿</button><span class="plan-option-order-n">Opção '+(pos+1)+'</span><span class="plan-option-order-title">'+esc(o.title||"Sem nome da opção")+'</span><span class="plan-option-order-kcal">'+fmtKcal(sum(o.foods)[0])+' kcal</span>';
     orderList.append(r)});
    enablePointerSort(orderList,".plan-option-order-row",(row,target)=>{const from=Number(row.dataset.pos),to=Number(target.dataset.pos);const [m]=order.splice(from,1);order.splice(to,0,m);paintOrder()});
    orderList.querySelectorAll(".drag-handle").forEach(h=>h.onkeydown=e=>{if(!e.altKey||(e.key!=="ArrowUp"&&e.key!=="ArrowDown"))return;e.preventDefault();const from=Number(h.closest(".plan-option-order-row").dataset.pos),to=from+(e.key==="ArrowUp"?-1:1);if(to<0||to>=order.length)return;const [m]=order.splice(from,1);order.splice(to,0,m);paintOrder();orderList.querySelectorAll(".drag-handle")[to]?.focus()});
    // Aviso (pedido da Raquel): num plano já publicado, a escolha de opções na app guarda a opção e a sua ordem.
    const moved=order.some((k,pos)=>k!==pos),published=!!plan.id&&(publicationState?.state||"draft")!=="draft";
    if(warn){warn.hidden=!(moved&&published);warn.textContent="Este plano já está publicado. Se o jogador escolhe as opções na app, as escolhas já feitas nesta refeição para os próximos dias podem ter de ser feitas outra vez depois de publicares.";}
   };
   paintOrder();
   const save=layer.querySelector(".plan-popup-save");
   if(save)save.onclick=()=>{
    if(pickedName!==meal.name){meal.name=pickedName;delete meal.applies_to}
    if(order.some((k,pos)=>k!==pos)){const current=meal.options[option];meal.options=order.map(k=>meal.options[k]);if(Number(i)===active){option=Math.max(0,meal.options.indexOf(current));editingFood=-1;planReorder=false}status("Ordem das opções atualizada.")}
    layer.remove();draw()};
   host.append(layer);layer.onclick=ev=>{if(ev.target===layer)layer.remove()};layer.querySelector(".plan-popup-cancel").onclick=()=>layer.remove();
  });
  if(query("[data-edit-option-title]"))query("[data-edit-option-title]").onclick=()=>{queryAll(".plan-more-menu").forEach(x=>x.hidden=true);const input=query("[data-option-title]");if(input){input.focus();input.select()}};
  queryAll("[data-reorder-foods],[data-reorder-done]").forEach(b=>b.onclick=()=>{planReorder=!planReorder;draw()});
  // 28/12/2026: sem botão «Concluído»: a reordenação termina com Esc, ao clicar fora da lista
  // (o ⋯ mantém «Reordenar alimentos»; não é preciso voltar lá para terminar — a ordem fica guardada a cada movimento).
  // Janelas do editor (Editar alimento, Editar refeição…): Enter guarda, Esc sai sem guardar.
  if(!window.__tmPlanPopupKeys){window.__tmPlanPopupKeys=true;
    document.addEventListener("keydown",e=>{const layer=document.querySelector("#plan-editor .plan-popup-layer");if(!layer||e.isComposing)return;
      if(e.key==="Escape"){e.preventDefault();e.stopImmediatePropagation();const c=layer.querySelector(".plan-popup-cancel");c?c.click():layer.remove();return}
      if(e.key==="Enter"&&!e.shiftKey&&!e.altKey){const t=e.target;if(t?.tagName==="TEXTAREA"||t?.tagName==="BUTTON")return;const save=layer.querySelector(".plan-popup-save");if(save&&layer.contains(t)){e.preventDefault();save.click()}}},true);}
  if(!window.__tmPlanReorderExit){window.__tmPlanReorderExit=true;
    document.addEventListener("keydown",e=>{if(planReorder&&e.key==="Escape"){planReorder=false;draw()}});
    document.addEventListener("click",e=>{if(!planReorder)return;const t=e.target;if(!t.isConnected||t.closest?.(".nutrition-list,.plan-more-wrap,.drag-handle"))return;planReorder=false;draw()});}
  // Mobile/tablet: tocar em qualquer sítio de um cartão fechado abre a refeição.
  queryAll("#meals>.meal:not(.tm-mobile-expanded)").forEach(card=>card.addEventListener("click",event=>{const wide=window.matchMedia("(min-width:1100px)").matches;if(event.target.closest(wide?"button:not(.meal-toggle),a,input,select,textarea,.meal-rename-wrap,.plan-more-wrap,.meal-toggle":"button,a,input,select,textarea,.meal-rename-wrap,.plan-more-wrap,.meal-header"))return;card.querySelector("[data-toggle]")?.click()}));
  // Notas (29/11): lápis para editar; em mobile abre numa janela (o teclado não tapa a nota).
  const planMobile=()=>window.matchMedia("(max-width:830px)").matches;
  const openNotePopup=index=>{
   const o=plan.meals[active]?.options?.[option];if(!o)return;
   const host=$("plan-editor");host.querySelector(".plan-popup-layer")?.remove();
   const layer=document.createElement("div");layer.className="plan-popup-layer";
   layer.innerHTML='<div class="plan-popup" role="dialog" aria-modal="true" aria-label="Editar nota"><strong class="plan-edit-title">Editar nota</strong><textarea rows="5" maxlength="4000"></textarea><div class="plan-popup-actions"><button type="button" class="plan-popup-cancel">Cancelar</button><button type="button" class="plan-popup-save">Guardar</button></div></div>';
   host.append(layer);const field=layer.querySelector("textarea");field.value=o.notes[index]||"";
   const close=()=>layer.remove();
   layer.onclick=e=>{if(e.target===layer)close()};
   layer.querySelector(".plan-popup-cancel").onclick=close;
   layer.querySelector(".plan-popup-save").onclick=()=>{o.notes[index]=field.value;close();draw()};
   requestAnimationFrame(()=>{field.focus();field.setSelectionRange(field.value.length,field.value.length)});
  };
  queryAll("[data-edit-note]").forEach(b=>b.onclick=e=>{e.stopPropagation();queryAll(".plan-more-menu").forEach(x=>x.hidden=true);const i=Number(b.dataset.editNote);if(planMobile()){openNotePopup(i);return}const field=query('[data-note="'+i+'"]');if(field){field.focus();field.setSelectionRange(field.value.length,field.value.length)}});
  if(planMobile())queryAll("[data-note]").forEach(field=>{field.readOnly=true;field.onclick=()=>openNotePopup(Number(field.dataset.note))});
  // Editar alimento em mobile (29/11): janela no topo do ecrã, botões grandes; o teclado não tapa o alimento.
  const openFoodPopup=fi=>{
   const o=plan.meals[active]?.options?.[option],f=o?.foods?.[fi];if(!f)return;
   const ref=foodById.get(f.id),name=f.kind==='supplement'?f.label:(ref?.display_name||'Alimento');
   const host=$("plan-editor");host.querySelector(".plan-popup-layer")?.remove();
   const layer=document.createElement("div");layer.className="plan-popup-layer";
   layer.innerHTML='<div class="plan-popup" role="dialog" aria-modal="true" aria-label="Editar alimento"><strong class="plan-edit-title">Editar alimento</strong><span class="plan-popup-food"></span><label>Gramas<input type="number" inputmode="decimal" min="0.1" max="100000" step="any" data-popup-grams></label><label>Quantidade apresentada<input type="text" maxlength="100" placeholder="Ex.: 1 Ovo" data-popup-display></label><label>Nome apresentado<input type="text" maxlength="160" placeholder="Opcional" data-popup-name></label><button type="button" class="plan-popup-suggest">Sugerir quantidade apresentada</button><span class="plan-popup-error" role="alert"></span><div class="plan-popup-actions"><button type="button" class="plan-popup-cancel">Cancelar</button><button type="button" class="plan-popup-save">Guardar</button></div></div>';
   host.append(layer);
   layer.querySelector(".plan-popup-food").textContent=name+(ref?.notes?" · "+ref.notes:"");
   const grams=layer.querySelector("[data-popup-grams]"),disp=layer.querySelector("[data-popup-display]"),nm=layer.querySelector("[data-popup-name]"),err=layer.querySelector(".plan-popup-error");
   grams.value=f.grams??"";disp.value=f.display_quantity||"";nm.value=f.display_name||"";
   const close=()=>layer.remove();
   layer.onclick=e=>{if(e.target===layer)close()};
   layer.querySelector(".plan-popup-cancel").onclick=close;
   layer.querySelector(".plan-popup-suggest").onclick=()=>{const dose=doseFromNote(ref?.notes),g=Number(grams.value);if(!dose||!g){err.textContent="Sem equivalência na nota da biblioteca. Escreve a quantidade apresentada.";return}const n=g/dose.amount;disp.value=(Number.isInteger(n)?String(n):"≈ "+n.toLocaleString("pt-PT",{maximumFractionDigits:1}))+" "+dose.name+(n>1?"s":"");err.textContent=""};
   layer.querySelector(".plan-popup-save").onclick=()=>{const g=Number(grams.value);if(!Number.isFinite(g)||g<=0||g>100000){err.textContent="Indica uma quantidade válida em gramas.";return}f.grams=g;f.display_quantity=disp.value.trim();f.display_name=nm.value.trim();close();draw();status("Alimento alterado.")};
   requestAnimationFrame(()=>{grams.focus();grams.select()});
  };
  // 30/11: editar alimento abre sempre em popup (desktop e mobile).
  queryAll("[data-edit-food]").forEach(b=>b.onclick=e=>{e.stopPropagation();queryAll(".plan-more-menu").forEach(x=>x.hidden=true);openFoodPopup(Number(b.dataset.editFood))});
  queryAll("[data-duplicate-meal]").forEach(b=>b.onclick=()=>{const i=Number(b.dataset.duplicateMeal),copy=JSON.parse(JSON.stringify(plan.meals[i]));plan.meals.splice(i+1,0,copy);active=i+1;option=0;editingFood=-1;draw();status("Refeição duplicada.")});
  if(query("[data-duplicate-option]"))query("[data-duplicate-option]").onclick=()=>{const m=plan.meals[active],copy=JSON.parse(JSON.stringify(m.options[option]));copy.title=(copy.title?copy.title+" (cópia)":"");m.options.splice(option+1,0,copy);option++;editingFood=-1;draw();status("Opção duplicada.")};
  const currentOption=()=>plan.meals[active]?.options?.[option];
  const rowKey=row=>({type:row.dataset.rowType,index:Number(row.dataset.rowIndex)});
  const focusRow=(key,selector)=>requestAnimationFrame(()=>query('.nutrition-list [data-row-type="'+key.type+'"][data-row-index="'+key.index+'"] '+selector)?.focus());
  queryAll(".nutrition-list .drag-handle").forEach(h=>h.onkeydown=e=>{if((e.key!=="ArrowUp"&&e.key!=="ArrowDown"))return;e.preventDefault();const key=rowKey(h.closest("[data-row-type]"));if(moveDisplayItem(currentOption(),key.type,key.index,e.key==="ArrowUp"?-1:1)){draw();focusRow(key,".drag-handle")}});
  enablePointerSort(query(".nutrition-list"),"[data-row-type]",(row,target)=>{const o=currentOption();if(row.classList.contains("alt-row")){const key=rowKey(row),t=rowKey(target);const order=ensureOrder(o),from=order.findIndex(x=>x.type===key.type&&x.index===key.index),to=order.findIndex(x=>x.type===t.type&&x.index===t.index);if(from<0||to<0)return;const [mv]=order.splice(from,1);order.splice(to,0,mv);draw();return}const targetBlock=target.classList.contains("alt-row")?{type:"food",index:o.foods[Number(target.dataset.rowIndex)]?.alternative_to}:rowKey(target);if(moveDisplayTo(o,rowKey(row),targetBlock))draw()});
  const addPanel=query(".plan-add-panel");
  const setAddOpen=open=>{planAddOpen=open;addPanel?.classList.toggle("is-open",open);document.body.classList.toggle("plan-add-open",open);if(open)requestAnimationFrame(()=>(planAddMode==="note"?$("new-plan-note"):$("food-search-input"))?.focus({preventScroll:true}))};
  queryAll("[data-open-add]").forEach(b=>b.onclick=()=>{const mode=b.dataset.openAdd;if(mode&&mode!==planAddMode){planAddMode=mode;planAddOpen=true;draw();requestAnimationFrame(()=>(planAddMode==="note"?$("new-plan-note"):$("food-search-input"))?.focus({preventScroll:true}));return}setAddOpen(true)});
  queryAll("[data-finish-meal]").forEach(b=>b.onclick=()=>{const i=active;active=-1;option=0;editingFood=-1;planReorder=false;planAddOpen=false;draw();requestAnimationFrame(()=>queryAll("#meals>.meal")[i]?.scrollIntoView({block:"center",behavior:"smooth"}))});
  queryAll("[data-close-add]").forEach(b=>b.onclick=()=>setAddOpen(false));
  document.body.classList.toggle("plan-add-open",planAddOpen&&!!addPanel);
  queryAll("[data-add-mode]").forEach(b=>b.onclick=()=>{if(planAddMode===b.dataset.addMode)return;planAddMode=b.dataset.addMode;draw();requestAnimationFrame(()=>(planAddMode==="note"?$("new-plan-note"):$("food-search-input"))?.focus({preventScroll:true}))});
  queryAll("[data-grams-step]").forEach(b=>b.onclick=()=>{const el=$("food-grams");const v=Math.max(1,Math.round((Number(el.value)||0)+Number(b.dataset.gramsStep)));el.value=v;el.dispatchEvent(new Event("input"))});
  requestAnimationFrame(()=>{alignNutritionHeaders();alignPlanMacroColumns();alignPlanStatusBadge();});
  renderPersistence();
  paintPlanSummaries($("meals"));bindPlanCompactDist($("meals"));
  ensurePlanReference();
}
/* Align the four nutrient tracks without changing their document flow.
   The visible food-row rail supplies the actual width and the right inset.
   Never use absolute positioning, and only stack at genuinely narrow widths.
   The existing mobile stylesheet controls widths at 830px and below. */
function alignNutritionHeaders(){
  const isMobile=window.matchMedia("(max-width:830px)").matches;
  const meals=queryAll("#plan-editor #meals>.meal.tm-editor-meal");
  const source=isMobile?null:query("#plan-editor #meals>.meal.tm-editor-meal .option-content .nutrition-row.food-row > .macro-values");
  const sourceRect=source?.getBoundingClientRect();
  const hasSource=!!(sourceRect&&sourceRect.width>200);
  const gridProps=["display","grid-template-columns","grid-template-rows","column-gap","row-gap"];
  const valueProps=["position","left","right","top","bottom","inset","width","max-width","display","transform","grid-column","grid-row","justify-self"];
  const clear=(el,props)=>{if(el)props.forEach(p=>el.style.removeProperty(p))};
  const gap=10;
  const settings=(parent)=>{
    if(!parent||!hasSource)return null;
    const box=parent.getBoundingClientRect();
    const style=getComputedStyle(parent);
    const pl=parseFloat(style.paddingLeft)||0;
    const pr=parseFloat(style.paddingRight)||0;
    const width=box.width-pl-pr;
    const gutter=Math.max(0,box.right-pr-sourceRect.right-gap);
    const label=width-sourceRect.width-gutter-2*gap;
    return {label,rail:sourceRect.width,gutter};
  };
  meals.forEach(meal=>{
    const header=meal.querySelector(".meal-header");
    const headerValues=header?.querySelector(".meal-header-macros");
    const summary=meal.querySelector(".option-content>.option-summary");
    const optionValues=summary?.querySelector(":scope > .macro-values");
    /* Clear previous inline geometry so returning from compact to full width
       cannot preserve an old misplaced measurement. */
    clear(header,gridProps);
    clear(summary,gridProps);
    clear(headerValues,valueProps);
    clear(optionValues,valueProps);
    meal.classList.remove("tm-editor-nutrition-stacked");
    /* 30/11: as colunas passam a ser alinhadas por alignPlanMacroColumns (grelha CSS + translateX). */
    return;
    const head=settings(header);
    const opt=settings(summary);
    /* The breakpoint is intentionally conservative: the previous heuristic
       stacked on wide desktops and displaced the option total. */
    const narrow=window.innerWidth<=1240||(head&&head.label<215)||(opt&&opt.label<185)||(head&&head.gutter<36);
    if(narrow){
      meal.classList.add("tm-editor-nutrition-stacked");
      return;
    }
    const apply=(parent,total,layout)=>{
      if(!parent||!total||!layout)return;
      const set=(el,key,val)=>el.style.setProperty(key,val,"important");
      set(parent,"display","grid");
      set(parent,"grid-template-columns",layout.label.toFixed(1)+"px "+layout.rail.toFixed(1)+"px "+layout.gutter.toFixed(1)+"px");
      set(parent,"grid-template-rows","auto");
      set(parent,"column-gap",gap+"px");
      set(total,"position","static");
      set(total,"left","auto");
      set(total,"right","auto");
      set(total,"top","auto");
      set(total,"bottom","auto");
      set(total,"transform","none");
      set(total,"display",total===headerValues?"block":"grid");
      set(total,"width","100%");
      set(total,"max-width","100%");
      set(total,"grid-column","2");
      set(total,"grid-row","1");
      set(total,"justify-self","stretch");
    };
    apply(header,headerValues,head);
    apply(summary,optionValues,opt);
  });
}
window.addEventListener("resize",()=>requestAnimationFrame(()=>{alignNutritionHeaders();alignPlanMacroColumns();}));
function addMeal(name){plan.meals.push({name:name||"Pequeno almoço",options:[{title:"",foods:[],notes:[]}]});active=plan.meals.length-1;option=0;draw()}
const mealNames=["Pequeno almoço","Intermédia","Almoço","Principal","Lanche","Pós treino","Pré treino","Pré jogo","Pós jogo","Intra Jogo","Pré aquecimento","Pós aquecimento","Jantar","Ceia"];
function showMealPicker(){const panel=$("meal-picker");$("meal-choices").innerHTML=mealNames.map((name,i)=>'<button type="button" data-meal-choice="'+i+'">'+esc(name)+'</button>').join("");panel.hidden=false;panel.setAttribute("role","dialog");panel.setAttribute("aria-modal","true");document.body.classList.add("plan-meal-picker-open");requestAnimationFrame(()=>panel.querySelector("[data-meal-choice]")?.focus({preventScroll:true}));panel.querySelectorAll("[data-meal-choice]").forEach(b=>b.onclick=()=>{addMeal(mealNames[Number(b.dataset.mealChoice)]);panel.hidden=true;document.body.classList.remove("plan-meal-picker-open")})}
const closeMealPicker=()=>{$("meal-picker").hidden=true;document.body.classList.remove("plan-meal-picker-open")};
$("cancel-meal").onclick=closeMealPicker;
document.addEventListener("pointerdown",e=>{const panel=$("meal-picker");if(!panel||panel.hidden)return;if(e.target.closest?.("#meal-picker,[data-add-meal]"))return;closeMealPicker()},true);
document.addEventListener("keydown",e=>{if(e.key==="Escape"&&$("meal-picker")&&!$("meal-picker").hidden)closeMealPicker()});
// Lista de nomes da refeição (folha em mobile): fecha ao tocar fora ou com Escape.
document.addEventListener("pointerdown",e=>{if(e.target.closest?.(".meal-rename-menu,[data-meal-rename-trigger],[data-open-meal-rename]"))return;document.querySelectorAll(".meal-rename-menu:not([hidden])").forEach(x=>x.hidden=true)},true);
document.addEventListener("keydown",e=>{if(e.key==="Escape")document.querySelectorAll(".meal-rename-menu:not([hidden])").forEach(x=>x.hidden=true)});
// Menus ⋯ e folha «Adicionar» (29/11): fechar ao tocar fora ou com Escape.
document.addEventListener("click",e=>{if(!e.target.closest?.(".plan-more-wrap"))document.querySelectorAll(".plan-more-menu").forEach(x=>{x.hidden=true;x.parentElement?.querySelector("[data-more-menu]")?.setAttribute("aria-expanded","false")})});
document.addEventListener("keydown",e=>{if(e.key!=="Escape")return;document.querySelectorAll(".plan-more-menu").forEach(x=>x.hidden=true);if(planAddOpen&&window.matchMedia("(max-width:830px)").matches){planAddOpen=false;document.querySelector(".plan-add-panel")?.classList.remove("is-open");document.body.classList.remove("plan-add-open")}});
// Publicar é uma ação separada e explícita, ligada ao endpoint administrativo mais abaixo.

const movePostButton=document.createElement("button");
movePostButton.id="move-post-training";
movePostButton.type="button";
movePostButton.textContent="Transferir pós-treino para Peri-treino";
movePostButton.title="Cria ou atualiza um rascunho Peri-treino e remove o pós-treino dos rascunhos de cores confirmados.";
query("#plan-editor .actions")?.prepend(movePostButton);
movePostButton.onclick=async()=>{
  if(!plan.id||!isColorPlan(plan.plan_type)||!plan.meals.some(isPostTraining)){
    status("Seleciona um plano de cor guardado com Pós treino.");return;
  }
  const current=draftIndex.find(d=>String(d.id)===String(plan.id));
  const baseTime=Number(current?.created_at||0);
  const matches=draftIndex.filter(d=>String(d.player_id)===String(plan.player_id)&&isColorPlan(d.plan_type)&&
    (String(d.id)===String(plan.id)||(baseTime&&Math.abs(Number(d.created_at||0)-baseTime)<=120)));
  const byType=new Map();
  byType.set(plan.plan_type,current||{id:plan.id,plan_type:plan.plan_type});
  matches.sort((a,b)=>Math.abs(Number(a.created_at||0)-baseTime)-Math.abs(Number(b.created_at||0)-baseTime))
    .forEach(d=>{if(!byType.has(d.plan_type))byType.set(d.plan_type,d)});
  const source_ids=[...byType.values()].map(d=>d.id);
  const send=async(dry_run,csrf)=>{
    const response=await fetch("/api/v2/food-plan-drafts/post-training-transfer",{
      method:"POST",credentials:"same-origin",
      headers:{"Content-Type":"application/json","X-CSRF-Token":csrf},
      body:JSON.stringify({source_ids,dry_run})
    });
    const payload=await response.json().catch(()=>({}));
    if(!response.ok)throw Error(payload.error||payload.code||"HTTP "+response.status);
    return payload.transfer;
  };
  movePostButton.disabled=true;
  try{
    const csrf=(await request("/api/me")).csrf||"";
    const preview=await send(true,csrf);
    if(!confirm("Transferir o Pós treino destes rascunhos de "+plan.player_name+"?\n\n"+
       preview.source_types.join("\n")+"\n\n"+
       "Destino: Plano Peri-treino ("+
       (preview.peri_status==="create"?"novo rascunho":preview.peri_status==="identical"?"já contém a mesma refeição":"adicionar ao rascunho existente")+
       ").\n\nAs opções e doses serão preservadas. Os planos publicados não serão alterados. Guarda previamente quaisquer edições ainda não gravadas."))return;
    const outcome=await send(false,csrf);
    await loadDrafts();
    await loadExistingPlan(plan.id);
    status("Pós treino transferido de "+outcome.source_types.length+" rascunhos para Peri-treino. Nenhum plano publicado foi alterado.");
  }catch(err){status("Não foi possível transferir o Pós treino: "+err.message+" Os rascunhos permanecem inalterados quando a validação falha.")}
  finally{movePostButton.disabled=false}
};
async function deletePlanById(id){const csrf=(await request("/api/me")).csrf||"";await request("/api/v2/food-plan-drafts/"+encodeURIComponent(id),{method:"DELETE",headers:{"X-CSRF-Token":csrf}});if(String(plan.id)===String(id))newPlan();await loadDrafts();}
$("delete-plan").onclick=async()=>{if(!plan.id&&$("draft-list").value)plan.id=$("draft-list").value;if(!plan.id)return;if(publicationState?.state!=="draft"){persistenceError="Este plano está em utilização no Planeamento. Não pode ser apagado sem retirar primeiro a publicação.";renderPersistence();return;}if(!confirm('Apagar definitivamente o plano «'+plan.name+'»? Esta ação não pode ser anulada.'))return;try{const csrf=(await request("/api/me")).csrf||"";await request("/api/v2/food-plan-drafts/"+encodeURIComponent(plan.id),{method:"DELETE",headers:{"X-CSRF-Token":csrf}});newPlan();await loadDrafts();showEntry("entry");status("Plano apagado.")}catch(err){status("Não foi possível apagar o plano: "+err.message)}};
function newPlan(){$("meal-picker").hidden=true;document.body.classList.remove("plan-meal-picker-open");plan={id:"",name:"Novo plano alimentar",player_id:"",athlete_id:"",player_name:"",plan_type:"",meals:[]};savedSignature=null;publicationState={state:"draft",pending_changes:false,published_at:null};lastSavedAt=null;persistenceError="";active=-1;option=0;planAddOpen=false;draw();status("Novo plano iniciado.")}
async function request(url,opts){const r=await fetch(url,{credentials:"same-origin",...opts});const data=await r.json().catch(()=>null);if(!r.ok)throw Error(data?.error||data?.code||"HTTP "+r.status);return data||{}}
async function loadDrafts(){freePublicationEnabled=false;specialPlanPilotIds=new Set();const data=await request("/api/v2/food-plan-drafts");freePublicationEnabled=data.free_publication_enabled===true;specialPlanPilotIds=new Set((data.special_plan_pilot_athlete_ids||[]).map(String));draftIndex=(data.drafts||[]).filter(d=>draftOwner(d));$("draft-list").innerHTML='<option value="">Selecionar plano guardado</option>'+draftIndex.map(d=>'<option value="'+esc(d.id)+'">'+esc(d.name)+'</option>').join("");$("draft-list").value=plan.id||"";$("draft-list").classList.toggle("has-selection",!!$("draft-list").value);if($("library-plan-rows"))populatePlanLibrary()}
const showEntry=mode=>{ $("plan-entry").hidden=mode!=="entry";$("plan-search-selection").hidden=mode!=="search";$("plan-editor").hidden=mode!=="editor";$("plan-preview").hidden=mode!=="preview";if(mode==="editor")refreshSelectDisplays();if(nativeRoot)document.dispatchEvent(new CustomEvent("tm:plan-view-changed",{detail:{mode}}));};
const normalizeSearch=value=>String(value||"").normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase().trim().replace(/\s+/g," ");
const nameSearchRank=(name,q)=>{
  if(!q)return 0;
  const normalized=normalizeSearch(name),words=normalized.split(/\s+/);
  if(normalized.startsWith(q))return 0;
  if(words.some(word=>word.startsWith(q)))return 1;
  if(normalized.includes(q))return 2;
  return Infinity;
};
const draftSearchRank=(x,q)=>{
  if(!q)return 0;
  const nameRank=nameSearchRank(x.owner?.name||x.draft.player_name||"",q);
  if(Number.isFinite(nameRank))return nameRank;
  const planType=normalizeSearch(x.type);
  if(planType.startsWith(q))return 3;
  if(planType.includes(q))return 4;
  return Infinity;
};
const draftOwner=d=>players.find(p=>d.athlete_id?String(p.athlete_id)===String(d.athlete_id):String(p.user_id||"")===String(d.player_id||""))||null;
const plansForPlayer=id=>draftIndex.filter(d=>String(draftOwner(d)?.id)===String(id));
const matchingDraftPlayers=()=>{const ids=new Set(draftIndex.map(d=>draftOwner(d)?.id).filter(Boolean));return players.filter(p=>ids.has(p.id))};
const renderSearchPlayers=(all=false)=>{const q=normalizeSearch($("search-player").value);const found=matchingDraftPlayers().filter(p=>all||!q||Number.isFinite(nameSearchRank(p.name,q))).sort((a,b)=>nameSearchRank(a.name,q)-nameSearchRank(b.name,q)||a.name.localeCompare(b.name,"pt"));$("search-player-results").innerHTML=found.slice(0,60).map(p=>'<button type="button" data-player="'+esc(p.id)+'">'+esc(p.name)+'</button>').join("")||'<span>Sem planos encontrados</span>';$("search-player-results").hidden=false;$("search-player-toggle").setAttribute("aria-expanded","true");$("search-player-results").querySelectorAll("[data-player]").forEach(b=>b.onclick=()=>selectSearchPlayer(b.dataset.player))};
const selectSearchPlayer=id=>{selectedSearchPlayer=id;const player=players.find(p=>p.id===id);if(!player)return;$("search-player").value=player.name;$("search-player-results").hidden=true;$("search-player-toggle").setAttribute("aria-expanded","false");const options=plansForPlayer(id);$("search-plan-type").innerHTML='<option value="">Selecionar tipo de plano</option>'+options.map(d=>'<option value="'+esc(d.id)+'">'+esc(d.name.slice(player.name.length+3))+'</option>').join("");$("search-plan-type").value="";$("search-plan-type").disabled=!options.length;refreshSelectDisplays()};
$("entry-create").onclick=()=>{newPlan();syncPlanSelectors();showEntry("editor")};
$("entry-create-mobile").onclick=()=>$("entry-create").click();
const planTypeOf=d=>String(d.plan_type||"");
const draftMeta=d=>{
 const stamp=Number(d.created_at||d.updated_at);
 const date=stamp?new Date(stamp*1000).toLocaleString("pt-PT",{day:"2-digit",month:"2-digit",year:"numeric",hour:"2-digit",minute:"2-digit"}):"Data indisponível";
 const origin=d.legacy_migration?"Cópia antiga":d.origin==="json_import"?"Importado · JSON":"Plano guardado";
 const pub=d.publication||{state:"draft",pending_changes:false};
 const state=pub.pending_changes?"pending":pub.state;
 const caption=state==="published"?"Publicado · Planeamento e cliente":state==="transitional"?"Em uso no Planeamento":state==="pending"?"Alterações por publicar":"Rascunho · por publicar";
 return '<small style="display:block;opacity:.7;margin-top:6px;font-weight:400">'+esc(origin)+" · Guardado "+esc(date)+'</small>'+
  '<span class="plan-publication-label" data-state="'+esc(state)+'">'+esc(caption)+'</span>';
};
/* Original MIT-licensed Hugeicons Pdf01Icon, Stroke Rounded (hugeicons/hugeicons/packages/core-free-icons/src/Pdf01Icon.ts). */
const pdf01IconSvg="<svg data-hugeicons=\"Pdf01Icon\" viewBox=\"0 0 24 24\" width=\"19\" height=\"19\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.5\" stroke-linecap=\"round\" stroke-linejoin=\"round\" aria-hidden=\"true\"><path d=\"M20 13V10.6569C20 9.83935 20 9.4306 19.8478 9.06306C19.6955 8.69552 19.4065 8.40649 18.8284 7.82843L14.0919 3.09188C13.593 2.593 13.3436 2.34355 13.0345 2.19575C12.9702 2.165 12.9044 2.13772 12.8372 2.11401C12.5141 2 12.1614 2 11.4558 2C8.21082 2 6.58831 2 5.48933 2.88607C5.26731 3.06508 5.06508 3.26731 4.88607 3.48933C4 4.58831 4 6.21082 4 9.45584V13M13 2.5V3C13 5.82843 13 7.24264 13.8787 8.12132C14.7574 9 16.1716 9 19 9H19.5\"/><path d=\"M19.75 16H17.25C16.6977 16 16.25 16.4477 16.25 17V19M16.25 19V22M16.25 19H19.25M4.25 22V19.5M4.25 19.5V16H6C6.9665 16 7.75 16.7835 7.75 17.75C7.75 18.7165 6.9665 19.5 6 19.5H4.25ZM10.25 16H11.75C12.8546 16 13.75 16.8954 13.75 18V20C13.75 21.1046 12.8546 22 11.75 22H10.25V16Z\"/></svg>";
const renderPlanLibrary=()=>{
 const query=normalizeSearch($("library-plan-search").value.trim()),playerId=window.matchMedia("(max-width:830px)").matches?"":$("library-player-filter").value,type=$("library-type-filter").value;
 const rows=draftIndex.map(d=>({draft:d,owner:draftOwner(d),type:planTypeOf(d)})).filter(x=>x.owner&&(!playerId||String(x.owner?.id)===String(playerId))&&(!type||x.type===type)&&(!query||Number.isFinite(draftSearchRank(x,query)))).sort((a,b)=>draftSearchRank(a,query)-draftSearchRank(b,query)||(a.owner?.name||a.draft.player_name||"").localeCompare(b.owner?.name||b.draft.player_name||"","pt")||a.type.localeCompare(b.type,"pt")||Number(b.draft.created_at||0)-Number(a.draft.created_at||0));
 $("library-plan-count").textContent=rows.length+" resultado"+(rows.length===1?"":"s");
 $("library-plan-rows").innerHTML=rows.map(x=>{const pub=x.draft.publication||{};const state=pub.pending_changes?"pending":pub.state||"draft";const labels={published:"Publicado",pending:"Alterações por publicar",transitional:"Em uso no Planeamento",draft:"Rascunho"};const palette=previewPalette(x.type);const typeName=String(x.type||"Plano geral").replace(/^Plano\s+/i,"").replace(/^./u,letter=>letter.toLocaleUpperCase("pt-PT"));return '<tr'+(x.draft.legacy_migration?' class="plan-library-legacy-draft"':'')+' data-plan-open-id="'+esc(x.draft.id)+'" tabindex="0" aria-label="Visualizar plano de '+esc(x.owner?.name||"cliente")+' — '+esc(typeName)+'"><td><strong>'+esc(x.owner?.name||"Jogador não associado")+'</strong></td><td><span class="plan-type-tag" data-palette="'+palette+'">'+planTypeIcon(x.type)+esc(typeName)+'</span></td><td><span class="plan-state-label" data-state="'+esc(state)+'">'+esc(labels[state]||"Rascunho")+'</span></td><td><div class="plan-library-row-actions"><span class="plan-more-wrap plan-library-more"><button type="button" class="plan-library-more-button" data-library-more aria-label="Ações do plano" title="Ações" aria-expanded="false">⋯</button><span class="plan-more-menu" hidden><button type="button" data-edit-id="'+esc(x.draft.id)+'"><svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14.5 5.5l4 4M5 19l1-4L16 5a1.4 1.4 0 0 1 2 0l1 1a1.4 1.4 0 0 1 0 2L9 18Z"/></svg><span>Editar</span></button><button type="button" data-export-pdf-id="'+esc(x.draft.id)+'">'+pdf01IconSvg+'<span>Gerar PDF</span></button><button type="button" data-change-type-id="'+esc(x.draft.id)+'"><svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 7h13l-3-3M20 17H7l3 3"/></svg><span>Alterar tipo de plano</span></button>'+(x.draft.legacy_migration?'<button type="button" class="plan-more-danger" data-delete-legacy-id="'+esc(x.draft.id)+'"><svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4.5 6.5h15M9.5 6.5V5a1 1 0 0 1 1-1h3a1 1 0 0 1 1 1v1.5M6.5 6.5l.8 12a1.5 1.5 0 0 0 1.5 1.4h6.4a1.5 1.5 0 0 0 1.5-1.4l.8-12M10 10.5v6M14 10.5v6"/></svg><span>Eliminar cópia antiga</span></button>':'<button type="button" class="plan-more-danger" data-delete-plan-id="'+esc(x.draft.id)+'"><svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4.5 6.5h15M9.5 6.5V5a1 1 0 0 1 1-1h3a1 1 0 0 1 1 1v1.5M6.5 6.5l.8 12a1.5 1.5 0 0 0 1.5 1.4h6.4a1.5 1.5 0 0 0 1.5-1.4l.8-12M10 10.5v6M14 10.5v6"/></svg><span>Apagar plano</span></button>')+'</span></span></div></td></tr>';}).join("")||'<tr><td colspan="4" class="plan-library-empty">Nenhum plano encontrado.</td></tr>';
 /* Render native mobile articles from the same sanitized table rows.
    They share the existing plan data, actions, states and nutrient badges. */
 const mobileCards=$("library-plan-cards");
 let lastGroup=null;
 mobileCards.innerHTML=Array.from($("library-plan-rows").querySelectorAll("tr")).map(row=>{
  const cells=row.cells;
  if(cells.length!==4)return '<p class="plan-library-cards-empty">'+esc(cells[0]?.textContent||"Nenhum plano encontrado.")+'</p>';
  const legacy=row.classList.contains("plan-library-legacy-draft");
  /* 09/12/2026: no telemóvel, um cartão por jogador com os seus planos em linhas compactas. */
  const name=cells[0].textContent.trim();
  const open=name!==lastGroup?(lastGroup!==null?'</div></section>':'')+'<section class="plan-library-group" role="listitem"><h4 class="plan-library-group-name">'+cells[0].innerHTML+'</h4><div class="plan-library-group-plans" role="list">':'';
  lastGroup=name;
  return open+'<article class="plan-library-card plan-library-card-in-group'+(legacy?' plan-library-legacy-draft':'')+'" role="listitem" data-plan-open-id="'+esc(row.dataset.planOpenId)+'" tabindex="0" aria-label="'+esc(row.getAttribute("aria-label")||"Visualizar plano")+'">'+
   '<div class="plan-library-card-type">'+cells[1].innerHTML+'</div>'+
   '<div class="plan-library-card-state">'+cells[2].innerHTML+'</div>'+
   '<div class="plan-library-card-actions">'+cells[3].innerHTML+'</div>'+
  '</article>';
 }).join("")+(lastGroup!==null?'</div></section>':'');
 mobileCards.hidden=false;
  $("plan-entry").querySelectorAll("[data-edit-id]").forEach(b=>b.onclick=async()=>{b.closest(".plan-more-menu")?.setAttribute("hidden","");try{await loadExistingPlan(b.dataset.editId)}catch(err){status("Não foi possível abrir o plano: "+err.message)}});
 $("plan-entry").querySelectorAll("[data-export-pdf-id]").forEach(b=>b.onclick=async()=>{
  b.closest(".plan-more-menu")?.setAttribute("hidden","");b.disabled=true;
  try{
   await loadExistingPlan(b.dataset.exportPdfId,{keepList:true});
   openPdfMealDialog();
  }catch(err){
   status("Não foi possível preparar o PDF: "+err.message);
  }finally{b.disabled=false;}
 });
 $("plan-entry").querySelectorAll("[data-change-type-id]").forEach(b=>b.onclick=e=>{e.stopPropagation();b.closest(".plan-more-menu")?.setAttribute("hidden","");openChangeTypeSheet(b.dataset.changeTypeId)});
 $("plan-entry").querySelectorAll("[data-library-more]").forEach(b=>b.onclick=e=>{e.stopPropagation();const panel=b.parentElement.querySelector(".plan-more-menu");const open=panel.hidden;document.querySelectorAll(".plan-more-menu").forEach(x=>x.hidden=true);document.querySelectorAll("[data-library-more]").forEach(x=>x.setAttribute("aria-expanded","false"));panel.hidden=!open;b.setAttribute("aria-expanded",String(open));if(open){panel.dataset.openScrollY=String(window.scrollY);const r=b.getBoundingClientRect();panel.style.cssText="position:fixed;top:"+Math.round(r.bottom+6)+"px;right:"+Math.round(window.innerWidth-r.right)+"px;left:auto";
  // 29/12: perto do fundo do ecrã (ou por cima da barra do telemóvel) o menu abre para cima, para não ficar fora de vista.
  const h=panel.offsetHeight,bar=document.querySelector(".tm-tabbar"),limit=(bar&&bar.offsetParent?bar.getBoundingClientRect().top:window.innerHeight)-8;if(r.bottom+6+h>limit)panel.style.setProperty("top",Math.max(8,Math.round(r.top-6-h))+"px")}});
 $("plan-entry").querySelectorAll("[data-delete-plan-id]").forEach(b=>b.onclick=async e=>{
  e.stopPropagation();const d=draftIndex.find(x=>String(x.id)===b.dataset.deletePlanId);if(!d)return;const label=b.querySelector("span");
  if((d.publication?.state||"draft")!=="draft"){label.textContent="Publicado · não pode ser apagado";status("Este plano está em uso no Planeamento. Retira primeiro a publicação para o apagar.");return}
  if(b.dataset.confirming!=="1"){b.dataset.confirming="1";b.classList.add("is-confirming");label.textContent="Confirmar: apagar plano";return}
  b.disabled=true;try{await deletePlanById(d.id);status("Plano apagado.")}catch(err){b.disabled=false;status("Não foi possível apagar o plano: "+err.message)}
 });
 $("plan-entry").querySelectorAll("[data-delete-legacy-id]").forEach(b=>b.onclick=async()=>{
  const item=draftIndex.find(d=>d.id===b.dataset.deleteLegacyId);
  if(!item?.legacy_migration)return;
  if(!confirm("Eliminar definitivamente esta cópia antiga de "+(item.player_name||"cliente")+" — "+item.plan_type+"?\\n\\nEsta operação elimina apenas o rascunho antigo. Não altera a publicação nem os planos JSON importados."))return;
  b.disabled=true;
  try{const csrf=(await request("/api/me")).csrf||"";await request("/api/v2/food-plan-drafts/"+encodeURIComponent(item.id),{method:"DELETE",headers:{"X-CSRF-Token":csrf}});await loadDrafts();status("Cópia antiga eliminada. Não voltará a ser gerada automaticamente.")}
  catch(err){b.disabled=false;status("Não foi possível eliminar: "+err.message)}
 });

};
/* 01/12: «Alterar tipo de plano» a partir da lista (ex.: amarelo → laranja).
   Guarda o mesmo plano com o novo tipo e, se já estava publicado, volta a publicá-lo,
   para o Planeamento e a app passarem logo a usar o tipo novo. */
function openChangeTypeSheet(id){
 const item=draftIndex.find(d=>String(d.id)===String(id));if(!item)return;
 document.getElementById("plan-type-change-layer")?.remove();
 const owner=draftOwner(item),current=planTypeOf(item);
 const taken=new Set(draftIndex.filter(d=>String(d.id)!==String(id)&&draftOwner(d)?.id===owner?.id).map(planTypeOf));
 const options=[...$("plan-type").options].filter(o=>o.value&&o.value!==current).map(o=>'<option value="'+esc(o.value)+'"'+(taken.has(o.value)?' disabled':'')+'>'+esc(o.textContent)+(taken.has(o.value)?' · já existe':'')+'</option>').join("");
 const layer=document.createElement("div");layer.className="plan-popup-layer plan-finish-layer";layer.id="plan-type-change-layer";
 layer.innerHTML='<div class="plan-popup plan-finish-sheet" role="dialog" aria-modal="true" aria-labelledby="plan-type-change-title">'+
  '<div class="plan-finish-head"><button type="button" class="plan-sheet-back" data-type-close aria-label="Cancelar">‹</button><strong id="plan-type-change-title">Alterar tipo de plano</strong></div>'+
  '<p class="plan-finish-name">'+esc(owner?.name||item.player_name||"")+' · atual: '+esc(current)+'</p>'+
  '<label>Novo tipo<select id="plan-type-change-select"><option value="">Selecionar tipo de plano</option>'+options+'</select></label>'+
  '<p class="plan-type-change-note" id="plan-type-change-note"></p>'+
  '<p class="plan-popup-error" id="plan-type-change-error" role="alert"></p>'+
  '<div class="plan-popup-actions"><button type="button" data-type-close>Cancelar</button><button type="button" class="plan-popup-save" data-type-save disabled>Alterar</button></div>'+
 '</div>';
 $("plan-entry").appendChild(layer);
 const q=sel=>layer.querySelector(sel),select=q("#plan-type-change-select"),save=q("[data-type-save]"),note=q("#plan-type-change-note"),err=q("#plan-type-change-error");
 const close=()=>{layer.remove();document.removeEventListener("keydown",onKey)};
 const onKey=ev=>{if(ev.key==="Escape")close()};document.addEventListener("keydown",onKey);
 layer.onclick=ev=>{if(ev.target===layer)close()};layer.querySelectorAll("[data-type-close]").forEach(b=>b.onclick=close);
 const published=(item.publication?.state||"draft")!=="draft";
 select.onchange=()=>{
  save.disabled=!select.value;err.textContent="";
  note.textContent=!select.value?"":(published?"O plano fica como "+select.value+" e é publicado logo: o Planeamento e a app passam a usá-lo.":"O rascunho fica como "+select.value+".")+
   (select.value==="Plano geral"?" Atenção: a app ainda não mostra planos do tipo Geral. Para clientes de Consulta, mantém uma cor — a app já o mostra como «Plano Geral».":"");
 };
 save.onclick=async()=>{
  const type=select.value;if(!type)return;
  save.disabled=true;err.textContent="";
  try{
   const csrf=(await request("/api/me")).csrf||"";
   const loaded=(await request("/api/v2/food-plan-drafts/"+encodeURIComponent(id))).draft;
   const body={...loaded,plan_type:type,name:(owner?.name||loaded.player_name||"")+" - "+type};
   const saved=await request("/api/v2/food-plan-drafts",{method:"POST",headers:{"Content-Type":"application/json","X-CSRF-Token":csrf},body:JSON.stringify(body)});
   if(published){
    await request("/api/v2/food-plan-drafts/"+encodeURIComponent(saved.id||id)+"/publish",{method:"POST",headers:{"Content-Type":"application/json","X-CSRF-Token":csrf},body:JSON.stringify({updated_at:saved.updated_at})});
   }
   close();await loadDrafts();
   status("Tipo de plano alterado para "+type+(published?" e publicado.":"."));
  }catch(e){
   save.disabled=false;
   err.textContent=({plan_type_exists:"Já existe um plano deste tipo para este cliente.",plan_type_has_timings:"Este plano tem timings de peri-jogo. Revê-os no editor antes de mudar o tipo."})[e.message]||"Não foi possível alterar: "+e.message;
  }
 };
 select.focus();
}
/* Whole desktop rows and mobile cards open the read-only plan preview.
   Editor/delete buttons remain independent and never bubble into navigation. */
let previewOpening=false;
let planLibraryReturnPoint=null;
function rememberPlanLibraryPosition(id,source){
 const card=source?.closest?.("[data-plan-open-id]")||document.querySelector('[data-plan-open-id="'+CSS.escape(String(id))+'"]');
 planLibraryReturnPoint={
  id:String(id),
  top:window.scrollY,
  offset:card?.getBoundingClientRect().top??null
 };
}
function restorePlanLibraryPosition(){
 const saved=planLibraryReturnPoint;
 if(!saved)return;
 planLibraryReturnPoint=null;
 // The list was hidden while viewing the preview; wait for its final layout.
 requestAnimationFrame(()=>requestAnimationFrame(()=>{
  const visible=[...document.querySelectorAll("[data-plan-open-id]")].find(el=>
   el.dataset.planOpenId===saved.id&&el.getClientRects().length>0
  );
  if(visible&&saved.offset!==null){
   window.scrollTo({top:Math.max(0,window.scrollY+visible.getBoundingClientRect().top-saved.offset),behavior:"instant"});
  }else{
   window.scrollTo({top:saved.top,behavior:"instant"});
  }
 }));
}
async function openPlanPreview(id,source){
 if(previewOpening||!id)return;
 rememberPlanLibraryPosition(id,source);
 previewOpening=true;
 try{await loadExistingPlan(id);resetPreviewLanguage();renderPlanPreview();showEntry("preview")}
 catch(err){planLibraryReturnPoint=null;status("Não foi possível visualizar o plano: "+err.message)}
 finally{previewOpening=false}
}
for(const rootId of ["library-plan-rows","library-plan-cards"]){
 const root=$(rootId);
 // Na página /create-plan aberta sozinha não há cartões; sem isto o resto da página não arrancava.
 if(!root)continue;
 if(rootId==="library-plan-cards"){
  /* Safari touch feedback: press begins on pointerdown, and briefly holds after
     release so it remains perceptible while the preview request begins. */
  const clearPress=event=>{
   const card=event.target.closest(".plan-library-card[data-plan-open-id]");
   if(card&&root.contains(card)){
    card.classList.remove("is-pressing");
    if(event.type==="pointerup"){
     card.classList.add("is-tapped");
     window.setTimeout(()=>card.classList.remove("is-tapped"),165);
    }else{card.classList.remove("is-tapped");}
   }
  };
  root.addEventListener("pointerdown",event=>{
   if(event.pointerType==="mouse"||event.target.closest("button,a,input,select,textarea,[role=button]"))return;
   const card=event.target.closest(".plan-library-card[data-plan-open-id]");
   if(card&&root.contains(card))card.classList.add("is-pressing");
  });
  for(const type of ["pointerup","pointercancel","pointerleave"]){
   root.addEventListener(type,clearPress);
  }
 }
 root.addEventListener("click",event=>{
  if(event.target.closest("button,a,input,select,textarea,[role=button],.plan-more-wrap"))return;
  const item=event.target.closest("[data-plan-open-id]");
  if(item&&root.contains(item))openPlanPreview(item.dataset.planOpenId,item);
 });
 root.addEventListener("keydown",event=>{
  if(event.key!=="Enter"&&event.key!==" ")return;
  const item=event.target.closest("[data-plan-open-id]");
  if(!item||event.target!==item||!root.contains(item))return;
  event.preventDefault();openPlanPreview(item.dataset.planOpenId,item);
 });
}
const populatePlanLibrary=()=>{
 const playerFilter=$("library-player-filter"),typeFilter=$("library-type-filter"),oldPlayer=playerFilter.value,oldType=typeFilter.value;
 const owners=[...new Map(draftIndex.map(d=>draftOwner(d)).filter(Boolean).map(p=>[p.id,p])).values()].sort((a,b)=>a.name.localeCompare(b.name,"pt"));
 playerFilter.innerHTML='<option value="">Todos os jogadores</option>'+owners.map(p=>'<option value="'+esc(p.id)+'">'+esc(p.name)+'</option>').join("");
 typeFilter.innerHTML='<option value="">Todos os tipos de plano</option>'+[...new Set(draftIndex.map(planTypeOf))].sort((a,b)=>a.localeCompare(b,"pt")).map(t=>'<option value="'+esc(t)+'">'+esc(t)+'</option>').join("");
 playerFilter.value=oldPlayer;typeFilter.value=oldType;refreshSelectDisplays();renderPlanLibrary();
};
$("library-plan-search").addEventListener("input",renderPlanLibrary);
$("library-player-filter").addEventListener("change",renderPlanLibrary);
$("library-type-filter").addEventListener("change",renderPlanLibrary);
const syncPlanSelectors=()=>{$("plan-player").disabled=!!plan.id;$("plan-player").value=players.find(p=>p.athlete_id===plan.athlete_id)?.id||plan.player_id||"";$("plan-type").value=plan.plan_type||"";refreshSelectDisplays();$("plan-player").classList.toggle("has-selection",!!plan.athlete_id);$("plan-type").classList.toggle("has-selection",!!plan.plan_type)};
const leaveEditor=()=>{document.getElementById("plan-finish-layer")?.remove();showEntry("entry");restorePlanLibraryPosition();};
// Fluxo 30/11: nunca pergunta «guardar alterações?». Planos existentes guardam-se em rascunho sozinhos;
// um plano novo por terminar abre a folha «Guardar antes de sair?».
const returnToPlanLibrary=()=>{
 if(saveBusy||publishBusy){alert("Existe uma operação de guardar ou publicar em curso. Aguarda a conclusão antes de voltar.");return false;}
 if(!$("plan-editor").hidden&&planIsDirty()){
  if(!plan.id&&!planHasContent()){leaveEditor();return true;}
  if(plan.id&&planCanAutosave()){saveCurrentDraft().then(ok=>ok?leaveEditor():openFinishSheet("leave"));return false;}
  openFinishSheet("leave");return false;
 }
 leaveEditor();
 return true;
};
if(nativeRoot)window.tmReturnToPlanLibrary=returnToPlanLibrary;
$("back-from-search").onclick=returnToPlanLibrary;
$("back-from-editor").onclick=returnToPlanLibrary;
$("new-plan").onclick=()=>{if(!confirm("Criar outro plano? Guarda primeiro as alterações que pretendes manter."))return;newPlan();showEntry("entry")};
const loadExistingPlan=async(id,{keepList=false}={})=>{const index=draftIndex.find(d=>String(d.id)===String(id));if(!index)throw Error("Plano não encontrado.");const data=await request("/api/v2/food-plan-drafts/"+encodeURIComponent(id));const loaded=data.draft;const owner=draftOwner(index);if(!owner)throw Error("O cliente associado a este plano não existe na base de dados. É necessário rever a associação antes de editar.");if(loaded.athlete_id&&String(loaded.athlete_id)!==String(owner.athlete_id))throw Error("Inconsistência no perfil associado.");if(loaded.player_id&&String(loaded.player_id)!==String(owner.user_id||""))throw Error("Inconsistência no ID do utilizador.");loaded.id=id;loaded.athlete_id=owner.athlete_id;loaded.player_id=owner.user_id||"";loaded.player_name=owner.name;loaded.plan_type=index.plan_type;loaded.name=owner.name+" - "+index.plan_type;loaded.meals.forEach(m=>m.options.forEach(o=>o.notes=o.notes||[]));plan=loaded;publicationState=loaded.publication||index.publication||{state:"draft",pending_changes:false};lastSavedAt=loaded.updated_at||index.updated_at||null;savedSignature=planSignature();persistenceError="";active=-1;option=0;draw();savedSignature=planSignature();renderPersistence();syncPlanSelectors();if(!keepList)showEntry("editor");status("")};
const planTypeIcon=type=>{const t=String(type||"").toLowerCase();if(t.includes("peri-jogo"))return "<svg class=\"plan-peri-icon\" data-icon=\"FootballIcon\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.5\" stroke-linecap=\"round\" stroke-linejoin=\"round\" aria-hidden=\"true\"><path d=\"M22 12C22 17.5228 17.5228 22 12 22C6.47715 22 2 17.5228 2 12C2 6.47715 6.47715 2 12 2C17.5228 2 22 6.47715 22 12Z\"/><path d=\"M11.7077 9.34893C11.882 9.21702 12.118 9.21702 12.2923 9.34893L14.545 11.054C14.7193 11.1859 14.7922 11.4197 14.7256 11.6332L13.8652 14.3921C13.7986 14.6055 13.6077 14.75 13.3923 14.75H10.6077C10.3923 14.75 10.2014 14.6055 10.1348 14.3921L9.27437 11.6332C9.20781 11.4197 9.28073 11.1859 9.45499 11.054L11.7077 9.34893Z\"/><path d=\"M12 9V5M15 11L19 9.5M14 15L16 18M10 14.5L8 17M9 11.5L5 10.5\"/><path d=\"M9 2.5L12.0165 4.62241L15 2.5M2 12.7998L5.19655 10.4388L3.55548 6.72045M19.4703 18.8531L15.6158 18.1555L14.2655 22M20.0298 6.19586L18.8035 9.38978L22 11.7507M8.00992 21.4059L8.05142 17.1665L4.00331 17.21\"/></svg> ";if(t.includes("peri-treino"))return "<svg class=\"plan-peri-icon\" data-icon=\"SoftDrink01Icon\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.5\" stroke-linecap=\"round\" stroke-linejoin=\"round\" aria-hidden=\"true\"><path d=\"M12 7V4.34832C12 2.1606 12.3737 1.6318 14.4968 2.22769L18 3.21095\"/><path d=\"M6 7L7.1398 18.1606C7.31099 19.8368 7.39658 20.6749 7.96796 21.1813C9.1458 22.225 14.7472 22.3198 16.032 21.1813C16.6034 20.6749 16.689 19.8368 16.8602 18.1606L18 7\"/><path d=\"M5 7H19\"/><path d=\"M7 12H17\"/><path d=\"M7 16H17\"/></svg> ";return "";};
const previewPalette=type=>{
 const key=String(type||"").toLowerCase();
 if(key==="plano livre")return "free";
 if(key==="plano geral")return "general";
 if(key.includes("amarelo"))return "yellow";
 if(key.includes("laranja"))return "orange";
 if(key.includes("azul"))return "blue";
 if(key.includes("verde preparação")||key.includes("verde preparacao"))return "vp";
 if(key.includes("verde"))return "green";
 return "neutral";
};
const previewNutrition=t=>'<span class="preview-kcal">'+fmtKcal(t[0])+' kcal</span><span class="preview-protein">'+fmt(t[1])+' g</span><span class="preview-carbs">'+fmt(t[2])+' g</span><span class="preview-fat">'+fmt(t[3])+' g</span>';
const previewLabels={"Plano laranja":"Orange plan","Plano amarelo":"Yellow plan","Plano azul":"Blue plan","Plano verde":"Green plan","Plano verde preparação":"Green preparation plan","Plano Peri-jogo":"Peri-match plan","Plano Peri-treino":"Peri-training plan","Plano geral":"General plan","Plano livre":"Flexible plan","Pequeno almoço":"Breakfast","Pequeno almoço / lanche":"Breakfast / snack","Almoço / jantar":"Lunch / dinner","Almoço":"Lunch","Lanche":"Snack","Jantar":"Dinner","Ceia":"Supper","Pré treino":"Pre-training","Pós treino":"Post-training","Pré jogo":"Pre-match","Intra jogo":"In-match","Pós jogo":"Post-match","Pré-treino":"Pre-training","Pós-treino":"Post-training","Pré-jogo":"Pre-match","Intra-jogo":"In-match","Intrajogo":"In-match","Pós-jogo":"Post-match"};
const previewLabel=value=>previewEnglish?(previewLabels[value]||value):value;
const syncPreviewLanguage=()=>{
 const button=$("tm-plan-preview-language");
 if(!button)return;
 button.setAttribute("aria-pressed",String(!!previewEnglish));
 button.title=previewEnglish?"Ver plano em português":"Ver plano em inglês";
 button.setAttribute("aria-label",button.title);
 button.querySelector("span").textContent=previewEnglish?"PT":"EN";
};
const resetPreviewLanguage=()=>{previewLanguageToken++;previewEnglish=null;syncPreviewLanguage();};
const previewComparable=meals=>{
 const copy=JSON.parse(JSON.stringify(meals));
 for(const meal of copy)for(const opt of meal.options){opt.notes=opt.notes||[];ensureOrder(opt);}
 return JSON.stringify(copy,(_,v)=>v&&typeof v==="object"&&!Array.isArray(v)?Object.fromEntries(Object.keys(v).sort().map(k=>[k,v[k]])):v);
};
window.tmTogglePlanPreviewLanguage=async()=>{
 if($("plan-preview").hidden)return;
 if(previewEnglish){resetPreviewLanguage();renderPlanPreview(true);return;}
 if(publicationState.state!=="published"||publicationState.pending_changes){
  alert("A tradução está disponível apenas na versão publicada, sem alterações por publicar.");return;
 }
 const id=String(plan.id),token=++previewLanguageToken;
 const data=await request("/api/v2/admin/i18n/plans/preview?"+new URLSearchParams({draft_id:id}),{cache:"no-store"});
 if(token!==previewLanguageToken||$("plan-preview").hidden||String(plan.id)!==id)return;
 if(data.draft_id!==id||data.plan_type!==plan.plan_type||!Array.isArray(data.meals)||previewComparable(data.source_meals)!==previewComparable(plan.meals))throw Error("plan_publication_changed");
 previewEnglish=data;syncPreviewLanguage();renderPlanPreview(true);
};
const renderPlanPreview=(preserveOpen=false)=>{
 // 28/12/2026 (canvas «Ver plano · A + C»): resumo do dia à esquerda (acompanha o scroll) e refeições numa lista;
 // cada refeição abre com as opções em cartões (com os seus valores) e os alimentos da opção escolhida.
 const body=$("plan-preview-content"),palette=previewPalette(plan.plan_type),en=!!previewEnglish;
 const openStates=preserveOpen?Array.from(body.querySelectorAll(".plan-preview-meal"),el=>[el.open,Number(el.dataset.previewOption||0)]):[];
 const toolbar=document.querySelector("#plan-preview .plan-preview-toolbar");
 if(toolbar){let title=$("plan-preview-title");if(!title){title=document.createElement("div");title.id="plan-preview-title";title.className="plan-flow-title";$("preview-back")?.after(title)}
  const dot=planDotPalette(plan.plan_type);title.innerHTML=(plan.player_name?'<small class="plan-flow-client">'+esc(plan.player_name)+'</small>':'')+'<span class="plan-flow-type">'+(dot?'<span class="plan-dot" data-palette="'+dot+'" aria-hidden="true"></span>':'')+esc(previewLabel(plan.plan_type))+'</span>';}
 const cols=en?["kcal","P (g)","C (g)","F (g)"]:["kcal","P (g)","HC (g)","G (g)"];
 const vals=t=>t.map((v,i)=>'<span class="ppv-v m'+i+'">'+(i===0?fmtKcal(v):fmt(v))+'</span>').join("");
 const optWord=en?"Option ":"Opção ";
 const phoneView=window.matchMedia("(max-width:830px)").matches; // no telemóvel as refeições abrem todas fechadas
 // 28/12/2026 (canvas «Ver plano · mais respiro»): cada refeição no seu cartão; opções com o número por cima do nome;
 // por baixo, a opção escolhida com quantidade · alimento · valores.
 body.innerHTML='<div class="ppv" data-palette="'+palette+'"><aside class="ppv-summary plan-summary-rail">'+planSummaryHTML(false)+'<section class="plan-compact-summary ppv-compact" aria-label="'+(en?'Plan summary':'Resumo do plano')+'">'+planCompactHTML(false,en)+'</section></aside>'+
  '<section class="ppv-meals">'+
  plan.meals.map((meal,mi)=>{
   const n=meal.options.length;
   return '<details class="plan-preview-meal" data-meal-index="'+mi+'" data-preview-option="0"'+(mi===0&&!phoneView?' open':'')+'><summary class="ppv-meal-row"><span class="ppv-meal-name"><strong>'+esc(previewLabel(mealDisplayName(meal)))+'</strong><small>'+n+(en?(n===1?' option':' options'):(n===1?' opção':' opções'))+'</small>'+mealMacros(average(meal))+'</span><span class="ppv-meal-vals">'+vals(average(meal))+'</span><span class="plan-preview-caret" aria-hidden="true"></span></summary>'+
    '<div class="ppv-meal-body"><div class="ppv-options" role="tablist" aria-label="'+(en?'Options':'Opções')+'">'+meal.options.map((opt,oi)=>{const shown=previewEnglish?.meals[mi]?.options[oi]||opt;const t=sum(opt.foods);
     return '<button type="button" role="tab" class="ppv-option'+(oi===0?' is-current':'')+'" aria-selected="'+(oi===0)+'" data-preview-option="'+oi+'"><span class="ppv-option-num">'+optWord+(oi+1)+'</span>'+(shown.title?'<span class="ppv-option-title">'+esc(shown.title)+'</span>':'')+'<span class="ppv-option-macros"><span class="m0">'+fmtKcal(t[0])+' kcal</span><span class="m1">'+fmt(t[1])+'</span><span class="m2">'+fmt(t[2])+'</span><span class="m3">'+fmt(t[3])+'</span></span></button>'}).join("")+'</div>'+
    meal.options.map((opt,oi)=>{const shown=previewEnglish?.meals[mi]?.options[oi]||opt;
     const entries=displayOrder(opt).map(item=>item.type==="food"?(()=>{const f=opt.foods[item.index];if(!f)return "";const ref=foodById.get(f.id);const shownFood=shown.foods[item.index]||f;
       const qty=shownFood.display_quantity||(f.grams==null?(en?'⚠ Quantity not defined':'⚠ Quantidade por definir'):fmt(f.grams)+' g');
       const name=shownFood.display_name||(f.kind==='supplement'?shownFood.label:(previewEnglish?.food_names[f.id]||ref?.display_name||(en?'Food unavailable':'Alimento indisponível')));
       return '<div data-recipe-food-index="'+item.index+'" class="plan-preview-food ppv-food'+(f.alternative_to!=null?' plan-preview-alternative':'')+'"><span class="ppv-food-name">'+(f.alternative_to!=null?'<span class="alternative-or">'+(en?'or':'ou')+'</span> ':'')+'<span class="ppv-food-qty">'+esc(qty)+'</span> '+esc(name)+'</span>'+vals(foodNutrients(f))+'</div>'})():(()=>{const note=shown.notes?.[item.index];return note?'<div class="plan-preview-note">'+esc(note)+'</div>':""})()).join("");
     return '<div class="plan-preview-option-body" data-option-body="'+oi+'"'+(oi===0?'':' hidden')+'><div class="ppv-body-head" aria-hidden="true"><span class="ppv-body-title"><small>'+optWord+(oi+1)+'</small>'+(shown.title?'<strong>'+esc(shown.title)+'</strong>':'')+'</span>'+cols.map(c=>'<span>'+c+'</span>').join("")+'</div>'+entries+'</div>'}).join("")+'</div></details>'}).join("")+
  '</section></div>';
 paintPlanSummaries(body);bindPlanCompactDist(body);
 const pickOption=(details,oi)=>{details.dataset.previewOption=String(oi);details.querySelectorAll(".ppv-option").forEach(b=>{const on=Number(b.dataset.previewOption)===oi;b.classList.toggle("is-current",on);b.setAttribute("aria-selected",String(on))});details.querySelectorAll(".plan-preview-option-body").forEach(x=>x.hidden=Number(x.dataset.optionBody)!==oi)};
 body.querySelectorAll(".ppv-option").forEach(b=>b.onclick=()=>pickOption(b.closest(".plan-preview-meal"),Number(b.dataset.previewOption)));
 body.querySelectorAll("[data-preview-open]").forEach(b=>b.onclick=()=>{const d=body.querySelector('.plan-preview-meal[data-meal-index="'+b.dataset.previewOpen+'"]');if(!d)return;d.open=true;d.scrollIntoView({block:"start",behavior:"smooth"})});
 if(preserveOpen)body.querySelectorAll(".plan-preview-meal").forEach((el,i)=>{if(!openStates[i])return;el.open=!!openStates[i][0];pickOption(el,openStates[i][1])});
  // Resolve only published recipe metadata. If the read fails, all foods remain visible.
  const recipeOptions=plan.meals.flatMap(meal=>meal.options);
  const optionHosts=[...body.querySelectorAll(".plan-preview-option-body")];
  if(recipeOptions.some(opt=>opt.recipe_links?.length)&&window.tmAdminPlanRecipeCatalog&&window.tmAdminPlanRecipeGroups){
   window.tmAdminPlanRecipeCatalog().then(catalog=>{
    recipeOptions.forEach((opt,i)=>{
     const host=optionHosts[i];if(!host?.isConnected||!opt.recipe_links?.length)return;
     const links=opt.recipe_links.flatMap(link=>{
      const recipe=catalog.get(link.recipe_id);
      if(!recipe||(recipe.recipe_type==="adaptable"&&!link.food_indices?.length)||(recipe.recipe_type==="standard"&&link.food_indices?.length))return [];
      return [{...link,name:recipe.name,recipe_type:recipe.recipe_type}];
     });
     if(links.length)window.tmAdminPlanRecipeGroups(host,opt,[...host.querySelectorAll(":scope > .plan-preview-food,:scope > .plan-preview-note")],links,{catalog,en});
    });
   }).catch(()=>{});
  }
  ensurePlanReference();
};
$("preview-back").onclick=()=>{resetPreviewLanguage();returnToPlanLibrary();};
$("preview-edit").onclick=()=>{resetPreviewLanguage();showEntry("editor");};
// 28/12/2026: o «Editar» da vista segue o CSS (pílula azul); o ajuste automático de altura/cantos
// do tm-symbols.js (partilhado com a app) não se aplica aqui.
(()=>{const pe=$("preview-edit");if(pe&&window.MutationObserver)new MutationObserver(()=>{if(pe.getAttribute("style"))pe.removeAttribute("style");}).observe(pe,{attributes:true,attributeFilter:["style"]});})();
$("plan-type").onchange=e=>{
 const type=e.target.value;
 if(saveBusy||publishBusy||(!type&&plan.id)){syncPlanSelectors();return;}
 if(type===plan.plan_type)return;
 const owner=players.find(p=>String(p.athlete_id)===String(plan.athlete_id));
 const original=draftIndex.find(d=>String(d.id)===String(plan.id));
 if((!plan.id||type!==original?.plan_type)&&type&&owner&&plansForPlayer(owner.id).some(d=>String(d.id)!==String(plan.id)&&d.plan_type===type)){
  syncPlanSelectors();status("Já existe um plano deste tipo para este cliente.");alert("Já existe um plano deste tipo para este cliente. O plano atual não foi alterado.");return;
 }
 if(plan.plan_type==="Plano Peri-jogo"&&type!=="Plano Peri-jogo"&&plan.meals.some(m=>m.options.some(o=>o.timing_groups?.length||o.foods.some(f=>f.timing||f.timing_splits?.length)))){
  syncPlanSelectors();status("Este plano contém timings de peri-jogo.");alert("Este plano contém timings específicos de peri-jogo. Revê-os antes de alterar o tipo para não perder informação.");return;
 }
 plan.plan_type=type;
 plan.name=plan.player_name&&type?plan.player_name+" - "+type:"Novo plano alimentar";
 persistenceError="";draw();syncPlanSelectors();
 if(plan.id)status("Tipo de plano alterado. Guarda as alterações antes de publicar.");
};
$("plan-player").onchange=async e=>{const id=e.target.value;if(plan.id){const matches=plansForPlayer(id);if(!matches.length){status("Este cliente não tem planos guardados. Usa Pesquisar plano ou Criar novo.");draw();return}const target=matches.find(d=>d.plan_type===plan.plan_type)||matches[0];try{await loadExistingPlan(target.id)}catch(err){status("Não foi possível mudar de cliente: "+err.message)}return}const owner=players.find(p=>p.id===id);if(owner&&plan.plan_type&&plansForPlayer(owner.id).some(d=>d.plan_type===plan.plan_type)){syncPlanSelectors();status("Já existe um plano deste tipo para este cliente.");alert("Já existe um plano deste tipo para este cliente.");return}plan.player_id=owner?.user_id||"";plan.athlete_id=owner?.athlete_id||"";plan.player_name=owner?.name||"";plan.name=plan.player_name&&plan.plan_type?plan.player_name+" - "+plan.plan_type:"Novo plano alimentar";renderPersistence();ensurePlanReference();syncPlanSelectors()};
$("draft-list").onchange=async e=>{if(!e.target.value)return;try{await loadExistingPlan(e.target.value)}catch(err){status("Não foi possível abrir o plano: "+err.message)}};
async function saveCurrentDraft(){
 if(!plan.athlete_id||!plan.plan_type){
  persistenceError="Seleciona primeiro o jogador e o tipo de plano.";renderPersistence();return false;
 }
 if(plan.meals.some(m=>!freeHasEstimate(m)&&m.options.some(o=>o.foods.length===0&&!(o.notes||[]).some(n=>n.trim())))){
  persistenceError="Preenche as opções alimentares antes de guardar.";renderPersistence();return false;
 }
 if(plan.plan_type==="Plano Peri-jogo"&&plan.meals.some(m=>m.options.some(o=>o.foods.some(f=>f.timing_splits?.length&&Math.abs(f.timing_splits.reduce((sum,p)=>sum+Number(p.share),0)-1)>0.00001)))){
  persistenceError="A distribuição por timings deve corresponder à quantidade total do alimento.";renderPersistence();status(persistenceError);return false;
 }
 if(!planIsDirty())return true;
 plan.name=plan.player_name+" - "+plan.plan_type;
 persistenceError="";saveBusy=true;renderPersistence();
 try{
  const csrf=(await request("/api/me")).csrf||"";
  const result=await request("/api/v2/food-plan-drafts",{
   method:"POST",headers:{"Content-Type":"application/json","X-CSRF-Token":csrf},
   body:JSON.stringify(plan)
  });
  plan.id=result.id;plan.updated_at=result.updated_at;
  publicationState=result.publication||{state:"draft",pending_changes:false};
  lastSavedAt=result.updated_at||Math.floor(Date.now()/1000);
  savedSignature=planSignature();persistenceError="";saveBusy=false;
  renderPersistence();
  $("save-plan").classList.add("tm-save-flash");
  setTimeout(()=>$("save-plan")?.classList.remove("tm-save-flash"),1100);
  await loadDrafts().catch(()=>status("Rascunho guardado. A lista não foi atualizada."));
  status("");return true; // 29/12: a etiqueta «Rascunho guardado…» já o diz
 }catch(err){
  saveBusy=false;persistenceError=({plan_type_exists:"Já existe um plano deste tipo para este cliente.",plan_type_has_timings:"Guarda primeiro a revisão dos timings de peri-jogo."})[err.message]||"Não foi possível guardar o rascunho: "+err.message;
  renderPersistence();status(persistenceError);return false;
 }
}
// Um clique pede confirmação no próprio botão; o segundo guarda e publica (29/11).
let saveConfirmTimer=0;
$("save-plan").onclick=async()=>{
 const save=$("save-plan");
 if(isFreePlan()){await saveCurrentDraft();return;}
 if(save.dataset.upToDate==="1"&&!persistenceError){status("Está tudo guardado e publicado.");save.classList.add("tm-save-flash");setTimeout(()=>save.classList.remove("tm-save-flash"),900);return}
 if(save.dataset.confirming!=="1"){save.dataset.confirming="1";renderPersistence();clearTimeout(saveConfirmTimer);saveConfirmTimer=setTimeout(()=>{delete save.dataset.confirming;renderPersistence()},6000);return}
 clearTimeout(saveConfirmTimer);delete save.dataset.confirming;
 const saved=await saveCurrentDraft();if(!saved)return;
 await publishCurrentPlan();
};
const pdfMealDialog=$("tm-pdf-meals-dialog");
const pdfMealChoices=$("tm-pdf-meal-choices");
const pdfMealSummary=$("tm-pdf-meal-summary");
const pdfMealConfirm=$("tm-pdf-meal-confirm");
const pdfMealSlots=()=>plan.meals.flatMap((meal,mi)=>
 mealSlots(meal).map((slot,si)=>({key:mi+":"+si,label:slot,meal})))
 .sort((a,b)=>{
   const rank=s=>({"pequeno almoco":0,"almoco":1,"lanche":2,"jantar":3,"ceia":4})[normalizeMealName(s)]??5;
   return rank(a.label)-rank(b.label);
 });
function updatePdfMealSummary(){
 const selected=[...pdfMealChoices.querySelectorAll('input[type="checkbox"]:checked')];
 const totals=[0,0,0,0];
 for(const input of selected){
   const values=average(plan.meals[Number(input.dataset.mealIndex)]);
   values.forEach((value,i)=>totals[i]+=value);
 }
 pdfMealConfirm.disabled=!selected.length;
 const weightReady=Boolean(plan.athlete_id&&planRef.key===String(plan.athlete_id)+"|"+planRefDate()&&Number.isFinite(planRef.weight)&&planRef.weight>0);
 for(let i=0;i<4;i++){
   const amount=$("tm-pdf-total-"+i);
   const ratio=$("tm-pdf-ratio-"+i);
   if(amount)amount.textContent=i===0?fmtKcal(totals[i]):fmt(totals[i]);
   if(ratio)ratio.textContent=weightReady?(fmt(totals[i]/planRef.weight)+(i===0?" kcal/kg":" g/kg")):"—";
 }
 const note=$("tm-pdf-weight-note");
 if(note)note.textContent=weightReady?"Referência: "+fmt(planRef.weight)+" kg":"Peso de referência indisponível: rácios por kg não apresentados.";
 pdfMealSummary.hidden=!selected.length;
 const empty=$("tm-pdf-no-meals");
 if(empty)empty.hidden=Boolean(selected.length);
}
function openPdfMealDialog(){
 if(!plan.id||planIsDirty()){status("Guarda primeiro as alterações antes de gerar o PDF.");return;}
 pdfMealChoices.replaceChildren();
 for(const slot of pdfMealSlots()){
   const row=document.createElement("label");row.className="tm-pdf-meal-choice";
   const checkbox=document.createElement("input");checkbox.type="checkbox";checkbox.checked=true;
   checkbox.value=slot.key;checkbox.dataset.mealIndex=slot.key.split(":")[0];
   checkbox.addEventListener("change",updatePdfMealSummary);
   const text=document.createElement("span");text.textContent=slot.label;
   row.append(checkbox,text);pdfMealChoices.appendChild(row);
 }
 updatePdfMealSummary();
 pdfMealDialog.showModal();
}
$("tm-pdf-meal-cancel").onclick=()=>pdfMealDialog.close();
pdfMealDialog.addEventListener("click",event=>{
 if(event.target===pdfMealDialog)pdfMealDialog.close();
});
pdfMealConfirm.onclick=async()=>{
 if(planIsDirty()||!plan.id){pdfMealDialog.close();status("Guarda primeiro as alterações.");return;}
 const selected=[...pdfMealChoices.querySelectorAll('input[type="checkbox"]:checked')].map(c=>c.value);
 if(!selected.length)return;
 pdfMealConfirm.disabled=true;
 try{
   const params=new URLSearchParams({meals:selected.join(",")});
   const response=await fetch("/api/v2/food-plan-drafts/"+encodeURIComponent(plan.id)+"/pdf?"+params,{credentials:"same-origin",cache:"no-store"});
   if(!response.ok){
     const error=await response.json().catch(()=>({}));
     throw new Error(error.error||"Não foi possível gerar o PDF");
   }
   const blob=await response.blob();
   if(!blob.size||!blob.type.includes("pdf"))throw new Error("Resposta PDF inválida");
   const link=document.createElement("a"),url=URL.createObjectURL(blob);
   link.href=url;link.download="The-Mile-"+String(plan.plan_type||"Plano").toLowerCase().replace(/[^a-z0-9]+/g,"-")+".pdf";
   document.body.appendChild(link);link.click();link.remove();
   setTimeout(()=>URL.revokeObjectURL(url),60000);
   pdfMealDialog.close();
   status("PDF gerado com as refeições selecionadas. O plano não foi alterado.");
 }catch(error){status("Erro ao gerar PDF: "+error.message);}
 finally{updatePdfMealSummary();}
};


async function publishCurrentPlan(){
 if(specialPublicationBlocked(plan.athlete_id,plan.plan_type)){persistenceError=specialPublicationHint;renderPersistence();return false;}
 if(!plan.id||planIsDirty()){persistenceError="Não foi possível guardar todas as alterações antes de publicar.";renderPersistence();return false;}
 if(publicationState?.state==="published"&&!publicationState.pending_changes)return true;
 persistenceError="";publishBusy=true;renderPersistence();
 try{
  const csrf=(await request("/api/me")).csrf||"";
  const result=await request("/api/v2/food-plan-drafts/"+encodeURIComponent(plan.id)+"/publish",{
   method:"POST",headers:{"Content-Type":"application/json","X-CSRF-Token":csrf},
   body:JSON.stringify({updated_at:plan.updated_at})
  });
  publicationState=result.publication;publishBusy=false;persistenceError="";
  renderPersistence();
  await loadDrafts().catch(()=>status("Plano publicado. A lista não foi atualizada."));
  status("Plano guardado e publicado no Planeamento e na app do cliente.");return true;
 }catch(err){
  publishBusy=false;
  const errors={
   stale_draft:"O rascunho foi alterado noutro local. Reabre-o antes de publicar.",
   missing_quantity:"Existe uma quantidade por preencher. Corrige e guarda o rascunho.",
   missing_food:"Existe um alimento sem referência ativa na biblioteca.",
   another_plan_active:"Já existe um plano ativo deste tipo para o jogador. Revê a associação.",
   empty_plan:"O plano ainda não tem refeições.",
   empty_option:"Existe uma opção vazia.",
   free_plan_rollout_pending:"Plano livre em validação. Guarda como rascunho.",
   special_plan_rollout_pending:"Geral e Livre ainda não estão ativos para este cliente. Guarda como rascunho.",
   missing_free_estimate:"Define a estimativa de cada refeição livre antes de publicar.",
   ambiguous_free_meal:"Existe uma refeição repetida ou sem correspondência. Revê o plano.",
   invalid_free_estimate:"Revê os valores e alimentos da estimativa antes de publicar."
  };
  persistenceError=errors[err.message]||"Publicação não concluída: "+err.message;
  renderPersistence();status(persistenceError);return false;
 }
}
$("assign-player").onclick=()=>publishCurrentPlan();
// 29/12: só fecha com um scroll a sério (mais de 40px desde que abriu); pequenos ajustes do navegador ao tocar não o fecham.
window.addEventListener("scroll",()=>document.querySelectorAll(".plan-library-more>.plan-more-menu:not([hidden])").forEach(x=>{const y=Number(x.dataset.openScrollY);if(Number.isFinite(y)&&Math.abs(window.scrollY-y)<=40)return;x.hidden=true}),{passive:true});
// Fluxo de criação e edição (30/11): «Terminar refeição» → «Terminar plano»/«Terminar edição»,
// jogador e tipo só no fim, rascunho automático em planos já guardados.
function planHasContent(){return plan.meals.some(m=>freeHasEstimate(m)||m.options.some(o=>o.foods.length||(o.notes||[]).some(n=>String(n).trim())))}
function planCanAutosave(){
 if(!plan.id||!plan.athlete_id||!plan.plan_type)return false;
 if(plan.meals.some(m=>!freeHasEstimate(m)&&m.options.some(o=>o.foods.length===0&&!(o.notes||[]).some(n=>String(n).trim()))))return false;
 if(isFreePlan()&&plan.meals.some(m=>freeSettings(m).mode==="manual"&&!freeHasEstimate(m)))return false;
 return !(plan.plan_type==="Plano Peri-jogo"&&plan.meals.some(m=>m.options.some(o=>o.foods.some(f=>f.timing_splits?.length&&Math.abs(f.timing_splits.reduce((sum,p)=>sum+Number(p.share),0)-1)>0.00001))));
}
function renderFlowBar(){
 const bar=document.querySelector("#plan-editor .actions");if(!bar)return;
 let finish=$("plan-finish");
 if(!finish){finish=document.createElement("button");finish.type="button";finish.id="plan-finish";finish.className="plan-finish";finish.setAttribute("data-tm-btn","save");finish.onclick=()=>openFinishSheet("finish");bar.appendChild(finish);}
 // 28/12/2026: «Terminar plano/edição» fica no topo, à direita do título (deixa de flutuar por cima do conteúdo).
 const headingRow=document.querySelector("#plan-editor .plan-editor-heading");if(headingRow&&finish.parentElement!==headingRow)headingRow.appendChild(finish);
 ["new-plan","delete-plan","save-plan","assign-player"].forEach(id=>$(id)?.style.setProperty("display","none","important"));
 const state=publicationState?.state||"draft";
 const nothingToDo=plan.id&&!planIsDirty()&&state!=="draft"&&!publicationState?.pending_changes;
 // 29/12/2026: no telemóvel deixou de haver «Terminar refeição» (a barra de adicionar está sempre à vista),
 // por isso «Terminar edição/plano» fica visível também com uma refeição aberta.
 finish.textContent=plan.id?"Terminar edição":"Terminar plano";
 finish.hidden=!!(nothingToDo||!plan.meals.length);
 finish.disabled=saveBusy||publishBusy;
 const heading=document.querySelector("#plan-editor .plan-editor-heading");
 if(heading){let title=$("plan-flow-title");if(!title){title=document.createElement("div");title.id="plan-flow-title";title.className="plan-flow-title";heading.querySelector(".plan-back")?.after(title)}const dot=planDotPalette(plan.plan_type);title.innerHTML=(plan.player_name?'<small class="plan-flow-client">'+esc(plan.player_name)+'</small>':'')+'<span class="plan-flow-type">'+(dot?'<span class="plan-dot" data-palette="'+dot+'" aria-hidden="true"></span>':'')+esc(plan.plan_type||(plan.id?plan.name:"Novo plano"))+'</span>'}
}
function openFinishSheet(mode){
 document.getElementById("plan-finish-layer")?.remove();
 const existing=!!plan.id,published=existing&&(publicationState?.state||"draft")!=="draft";
 const playerId=players.find(p=>p.athlete_id===plan.athlete_id)?.id||"";
 const playerOptions='<option value="">Selecionar cliente</option>'+players.map(p=>'<option value="'+esc(p.id)+'"'+(p.id===playerId?' selected':'')+'>'+esc(p.name)+'</option>').join("");
 const typeOptions=[...$("plan-type").options].map(o=>'<option value="'+esc(o.value)+'"'+(o.value===(plan.plan_type||"")?' selected':'')+'>'+esc(o.textContent)+'</option>').join("");
 const title=mode==="leave"?"Guardar antes de sair?":existing?"Terminar edição":"Terminar plano";
 const layer=document.createElement("div");layer.className="plan-popup-layer plan-finish-layer";layer.id="plan-finish-layer";
 layer.innerHTML='<div class="plan-popup plan-finish-sheet" role="dialog" aria-modal="true" aria-labelledby="plan-finish-title">'+
  '<div class="plan-finish-head"><button type="button" class="plan-sheet-back" data-finish-close aria-label="Voltar ao plano">‹</button><strong id="plan-finish-title">'+title+'</strong></div>'+
  '<label>Cliente<select id="plan-finish-player"'+(existing?' disabled':'')+'>'+playerOptions+'</select></label>'+
  '<label>Tipo de plano<select id="plan-finish-type">'+typeOptions+'</select></label>'+
  '<p class="plan-finish-name" id="plan-finish-name"></p>'+
  (published?'<p class="plan-finish-hint">'+esc(plan.player_name||"O cliente")+' continua a ver a versão publicada até publicares.</p>':'')+
  '<p class="plan-popup-error" id="plan-finish-error" role="alert"></p>'+
  '<div class="plan-popup-actions"><button type="button" data-finish-draft>Guardar rascunho</button><button type="button" class="plan-popup-save" data-finish-publish data-tm-btn="tinted">'+(published?'Publicar alterações':'Publicar')+'</button></div>'+
  (mode==="leave"?'<button type="button" class="plan-finish-discard" data-finish-discard>Sair sem guardar</button>':'')+
  // 29/12/2026: num plano publicado com alterações por publicar, volta à versão publicada (pede confirmação).
  (published&&(publicationState?.pending_changes||planIsDirty())?'<button type="button" class="plan-finish-discard plan-finish-revert" data-finish-revert>Descartar alterações</button>':'')+
 '</div>';
 $("plan-editor").appendChild(layer);
 const q=sel=>layer.querySelector(sel),error=text=>{q("#plan-finish-error").textContent=text||""};
 const close=()=>{layer.remove();document.removeEventListener("keydown",onKey,true)};
 // Esc com um seletor aberto fecha só o seletor (verificado antes de o seletor tratar a tecla).
 const onKey=e=>{if(e.key==="Escape"&&!layer.querySelector(".tm-select-open"))close()};document.addEventListener("keydown",onKey,true);
 const updateName=()=>{const p=players.find(x=>x.id===q("#plan-finish-player").value),t=q("#plan-finish-type").value;q("#plan-finish-name").textContent=p&&t?"Nome do plano: "+p.name+" - "+t:"";const blocked=!!p&&specialPublicationBlocked(p.athlete_id,t);q("[data-finish-publish]").disabled=blocked;error(blocked?specialPublicationHint:"");};
 q("#plan-finish-player").onchange=updateName;q("#plan-finish-type").onchange=updateName;updateName();
 // 27/12/2026 (canvas aprovado): o nosso seletor — o jogador escolhe-se a escrever o nome (pesquisa), o tipo sem contorno.
 window.tmRefreshAdminSelect?.(q("#plan-finish-player"));window.tmRefreshAdminSelect?.(q("#plan-finish-type"));
 q("[data-finish-close]").onclick=close;
 layer.addEventListener("click",e=>{if(e.target===layer)close()});
 if(q("[data-finish-discard]"))q("[data-finish-discard]").onclick=()=>{close();if(!plan.id)newPlan();leaveEditor()};
 const finish=async publish=>{
  const pid=q("#plan-finish-player").value,type=q("#plan-finish-type").value;
  if(!pid||!type){error("Escolhe o jogador e o tipo de plano.");return}
  if(!plan.meals.length){error("Adiciona pelo menos uma refeição.");return}
  const owner=players.find(p=>p.id===pid);
  if(type!==plan.plan_type){
   if(owner&&plansForPlayer(owner.id).some(d=>String(d.id)!==String(plan.id)&&d.plan_type===type)){error("Já existe um plano deste tipo para este cliente.");return}
   if(plan.plan_type==="Plano Peri-jogo"&&plan.meals.some(m=>m.options.some(o=>o.timing_groups?.length||o.foods.some(f=>f.timing||f.timing_splits?.length)))){error("Este plano tem timings de peri-jogo. Revê-os antes de mudar o tipo.");return}
  }
  if(!existing&&owner){plan.player_id=owner.user_id||"";plan.athlete_id=owner.athlete_id||"";plan.player_name=owner.name||""}
  const configureFree=type==="Plano livre"&&plan.plan_type!==type;
  plan.plan_type=type;plan.name=plan.player_name+" - "+type;syncPlanSelectors();
  if(configureFree){close();draw();status("Configura as estimativas e a visibilidade de cada refeição.");return;}
  if(publish&&specialPublicationBlocked(plan.athlete_id,plan.plan_type)){error(specialPublicationHint);return;}
  const buttons=[...layer.querySelectorAll("button")];buttons.forEach(b=>b.disabled=true);error("");
  const target=publish?q("[data-finish-publish]"):q("[data-finish-draft]"),label=target.textContent;target.textContent=publish?"A publicar…":"A guardar…";
  const done=await saveCurrentDraft()&&(!publish||await publishCurrentPlan());
  if(!done){error(persistenceError||"Não foi possível concluir.");persistenceError="";renderPersistence();buttons.forEach(b=>b.disabled=false);q("[data-finish-publish]").disabled=specialPublicationBlocked(plan.athlete_id,plan.plan_type);target.textContent=label;return}
  close();leaveEditor();status(publish?"Plano publicado no Planeamento e na app do cliente.":"Rascunho guardado.");
 };
 q("[data-finish-draft]").onclick=()=>finish(false);
 const revert=q("[data-finish-revert]");
 if(revert)revert.onclick=async()=>{
  if(!revert.classList.contains("is-confirming")){revert.classList.add("is-confirming");revert.textContent="Descartar? Volta à versão publicada";return}
  const buttons=[...layer.querySelectorAll("button")];buttons.forEach(b=>b.disabled=true);error("");revert.textContent="A descartar…";
  try{
   publishBusy=true;
   const csrf=(await request("/api/me")).csrf||"";
   await request("/api/v2/food-plan-drafts/"+encodeURIComponent(plan.id)+"/discard",{method:"POST",headers:{"Content-Type":"application/json","X-CSRF-Token":csrf},body:JSON.stringify({updated_at:lastSavedAt})});
   publishBusy=false;
   await loadDrafts();await loadExistingPlan(plan.id);
   close();leaveEditor();status("Alterações descartadas. O plano voltou à versão publicada.");
  }catch(e){publishBusy=false;error("Não foi possível descartar as alterações.");buttons.forEach(b=>b.disabled=false);revert.classList.remove("is-confirming");revert.textContent="Descartar alterações";}
 };
 q("[data-finish-publish]").onclick=()=>finish(true);
 requestAnimationFrame(()=>q(existing?"#plan-finish-type":"#plan-finish-player")?.focus({preventScroll:true}));
}
setInterval(()=>{
 if($("plan-editor").hidden||saveBusy||publishBusy||document.getElementById("plan-finish-layer")||!planIsDirty()||!planCanAutosave())return;
 saveCurrentDraft();
},4000);
// On the main Backoffice, initialize only on entry, preserving editor state between tabs.
let planModuleInitialized=false,planModuleActivation=null;
// Ligação vinda das Consultas: ?plan=<id> abre o plano; ?newfor=<perfil> começa um plano novo para essa pessoa.
async function openPlanDeepLink(){
 const q=new URLSearchParams(location.search),id=q.get("plan"),forAthlete=q.get("newfor");
 if(!id&&!forAthlete)return;
 q.delete("plan");q.delete("newfor");
 history.replaceState(history.state,"",location.pathname+(q.toString()?"?"+q.toString():"")+location.hash);
 if(id){
  if(draftIndex.some(d=>String(d.id)===String(id)))await openPlanPreview(id,null);
  else status("Este plano já não existe.");
  return;
 }
 // Sem perfil associado («-»): abre na mesma o editor com um plano novo; a pessoa escolhe-se no editor.
 const owner=forAthlete==="-"?null:players.find(p=>p.athlete_id===String(forAthlete));
 newPlan();
 if(owner){plan.player_id=owner.user_id||"";plan.athlete_id=owner.athlete_id;plan.player_name=owner.name;}
 syncPlanSelectors();showEntry("editor");ensurePlanReference();
}
async function activatePlanModule(){
 if(planModuleActivation)return planModuleActivation;
 planModuleActivation=(async()=>{
  if(!planModuleInitialized){showEntry("entry");status("A carregar planos…");}
  const [data,roster]=await Promise.all([request("/api/v2/food-library"),request("/api/v2/athletes")]);
  foods=data.foods||[];foodById=new Map(foods.map(food=>[food.id,food]));
  players=(roster.athletes||[]).map(a=>({id:String(a.user_id||a.id),user_id:a.user_id||"",athlete_id:String(a.id),name:a.name}));
  const selected=players.find(p=>p.athlete_id===plan.athlete_id)?.id||plan.player_id||"";
  $("plan-player").innerHTML='<option value="">Selecionar cliente</option>'+players.map(p=>'<option value="'+esc(p.id)+'">'+esc(p.name)+'</option>').join("");
  if(selected&&players.some(p=>p.id===selected))$("plan-player").value=selected;
   refreshSelectDisplays();
  await loadDrafts();
  if(!planModuleInitialized){addMeal("Pequeno almoço");showEntry("entry");status("Biblioteca carregada: "+foods.length+" alimentos.");planModuleInitialized=true;await openPlanDeepLink();}
  else if(!$("plan-editor").hidden){if(!planIsDirty())draw();else syncPlanSelectors();}
 })().finally(()=>{planModuleActivation=null});
 return planModuleActivation;
}
if(nativeRoot){
 window.tmEnsureAdminPlans=activatePlanModule;
 // Read-only identity for independent translation review.
 // Contexto só de leitura para as notas da consulta (admin-plan-consult-notes.js).
 window.tmPlanConsultContext=()=>({id:String(plan.id||""),athlete_id:String(plan.athlete_id||""),plan_type:String(plan.plan_type||""),meals:(plan.meals||[]).map(m=>String(m.name||"")),mode:!$("plan-preview").hidden?"preview":!$("plan-editor").hidden?"editor":"other"});
 window.tmCurrentPlanTranslationDraft=()=>!$("plan-editor").hidden&&plan.id&&!saveBusy&&!publishBusy?String(plan.id):"";
 window.tmPlanCanLeave=()=>{
  if(saveBusy||publishBusy){alert("Existe uma operação de guardar ou publicar em curso. Aguarda a conclusão antes de mudar de secção.");return false;}
  if(!$("plan-editor").hidden&&planIsDirty()&&plan.id&&planCanAutosave()){saveCurrentDraft();return true;}
  if(!$("plan-editor").hidden&&planIsDirty())return confirm("Existem alterações por guardar neste plano. Queres mudar de secção sem guardar?");
  return true;
 };
 window.addEventListener("beforeunload",event=>{
  if(!nativeRoot.hidden&&!$("plan-editor").hidden&&(planIsDirty()||saveBusy||publishBusy)){event.preventDefault();event.returnValue="";}
 });
}else{
 // Conta de nutricionista (18/12/2026): só a página Planos, sem a transferência em lote.
 request("/api/me").then(me=>{
  const user=me&&me.user;
  // 20/12/2026: administradores veem Planos dentro do backoffice (com o aspeto novo);
  // esta página à parte fica só para nutricionistas. Mantém plano/cliente do link.
  if(user&&user.role==="admin"){
   const q=new URLSearchParams(location.search),keep=new URLSearchParams({nav:"create-plan"});
   for(const k of ["plan","newfor"])if(q.get(k))keep.set(k,q.get(k));
   location.replace("/?"+keep.toString());return;
  }
  if(!user||user.role!=="nutritionist")return;
  const level=(user.access||{}).planos;
  if(!level||level==="none"){location.replace("/");return;}
  movePostButton.style.setProperty("display","none","important");
  window.tmStaffNav?.(user);
 }).catch(()=>{});
 activatePlanModule().catch(err=>{showEntry("entry");status("Não foi possível carregar os planos: "+err.message+". Verifica a sessão ou tenta atualizar a página.");});
}
})();

/* Decorate only Planos selects when mounted inside the Backoffice. */
(()=>{
 const nativeRoot=document.getElementById("tm-plan-page");
 const skip=el=>el.hidden||el.getAttribute("aria-hidden")==="true"||el.tabIndex===-1||el.classList.contains("tm-planning-native-select")||el.classList.contains("tm-clinical-native-select")||el.classList.contains("tm-select-native")||!!el.closest(".tm-select-shell")||["draft-list","supp-lib-select"].includes(el.id);
 const getTitle=el=>{const lbl=el.closest("label");let raw="";if(lbl){raw=[...lbl.childNodes].filter(n=>n.nodeType===3).map(n=>n.textContent).join(" ").trim();if(!raw){const span=lbl.querySelector(":scope > span");if(span&&!span.classList.contains("sr-only"))raw=span.textContent.trim()}}return (raw||el.getAttribute("aria-label")||el.getAttribute("name")||el.id.replace(/[-_]/g," ")).replace(/\*/g,"").replace(/^(Filtrar |Selecionar )/i,"").trim()||"Selecionar"};
 const update=el=>{const w=el.parentElement;if(!w?.classList.contains("tm-two-line-select"))return;const selected=el.options[el.selectedIndex];const first=[...el.options].find(o=>o.value&&!o.disabled);const isAll=/^(todas?|todos?\s+as?|all)(\s|$)/i.test((selected?.textContent||"").trim());const text=selected?.value||isAll?selected?.textContent:(selected?.textContent||first?.textContent||"Selecionar");w.querySelector(".tm-select-value").textContent=text.trim();w.classList.toggle("tm-select-disabled",el.disabled)};
 const setup=el=>{if(skip(el)||el.hasAttribute("hidden")||el.closest(".tm-two-line-select"))return;const parentLabel=el.closest("label");if(parentLabel&&parentLabel.querySelectorAll("select").length===1&&parentLabel.querySelectorAll("input,textarea").length===0)parentLabel.classList.add("tm-select-label-container");const w=document.createElement("span");w.className="tm-two-line-select";const caption=document.createElement("span");caption.className="tm-select-caption";caption.textContent=getTitle(el);const value=document.createElement("span");value.className="tm-select-value";const arrow=document.createElement("span");arrow.className="tm-select-arrow";arrow.setAttribute("aria-hidden","true");arrow.innerHTML='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M6.5 9.5 12 15l5.5-5.5"/></svg>';el.parentNode.insertBefore(w,el);w.append(caption,value,arrow,el);el.addEventListener("change",()=>update(el));el.addEventListener("input",()=>update(el));el.addEventListener("tm-refresh-select",()=>update(el));new MutationObserver(()=>update(el)).observe(el,{childList:true,subtree:true,attributes:true,attributeFilter:["disabled","selected"]});update(el)};
 const scan=()=>(nativeRoot||document).querySelectorAll("select").forEach(setup);scan();new MutationObserver(records=>{if(records.some(r=>[...r.addedNodes].some(n=>n.nodeType===1&&(n.matches?.("select")||n.querySelector?.("select")))))scan()}).observe(nativeRoot||document.documentElement,{childList:true,subtree:true});
})();