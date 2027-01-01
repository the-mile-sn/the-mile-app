"use strict";
/* Recipe interface is deliberately isolated from the existing player UI. */
(function(){
 // Language follows the player's authenticated locale; no new DOM or style.
 const tr=(pt,en)=>{const lang=document.documentElement.lang;return lang==="en-GB"?en:lang==="es-ES"?(window.TM_ES&&Object.prototype.hasOwnProperty.call(window.TM_ES,pt)?window.TM_ES[pt]:pt):pt;};
 const area=document.getElementById("player-recipes-area");
 const menuContent=document.getElementById("menu-content");
 const switcher=document.getElementById("menus-recipe-switch");
 const headerBack=document.getElementById("recipe-header-back");
 let mode="menus",screen={kind:"categories"},library=null,token=0;
 const photos=new Map();
 let returnScroll=0,categoryScroll=0,listScroll=0,dishListScroll=0;
 const position=()=>Math.max(0,window.scrollY||0);
 const scrollTop=()=>window.scrollTo({top:0,behavior:"instant"});
 const restoreScroll=y=>window.requestAnimationFrame(()=>window.scrollTo({top:y,behavior:"instant"}));
 const node=(tag,cls,content)=>{
  const el=document.createElement(tag);
  if(cls)el.className=cls;
  if(content!==undefined)el.textContent=String(content);
  return el;
 };
 const current=()=>window.playerSessionEpoch===undefined?playerSessionEpoch:window.playerSessionEpoch;
 const request=path=>api(path);
 function message(text){area.replaceChildren(node("p","recipe-message",text));}
 // Keep an inert skeleton while the protected recipe image is loading.
 // Safari otherwise paints empty <img> elements as thin broken-image lines.
 // An unavailable thumbnail stays a neutral tile; an unavailable hero collapses.
 function thumb(id,large=false){
  const placeholder=node("span","recipe-thumb-placeholder");
  placeholder.setAttribute("aria-hidden","true");
  if(!id)return placeholder;
  const frame=node("span",large?"recipe-detail-photo":"recipe-thumb");
  frame.classList.add("recipe-photo-frame","is-loading");
  frame.setAttribute("aria-hidden","true");
  const img=node("img","recipe-photo-img");
  img.alt="";img.loading=large?"eager":"lazy";img.decoding="async";
  frame.append(img);
  const epoch=current();
  const key=String(id);
  if(!photos.has(key)){
   const pending=fetch("/api/v2/player/recipe-photo/"+encodeURIComponent(key),
    {credentials:"same-origin",cache:"no-store"})
    .then(r=>{if(!r.ok)throw Error("photo");return r.blob();})
    .then(blob=>URL.createObjectURL(blob)).catch(()=>null);
   photos.set(key,pending);
  }
  const available=()=>epoch===current()&&frame.isConnected;
  const failed=()=>{
   if(!available())return;
   frame.classList.remove("is-loading");
   img.remove();
   if(large){
    frame.parentElement?.classList.remove("recipe-detail--hero");
    frame.remove();
   }else frame.classList.add("is-unavailable");
  };
  photos.get(key).then(src=>{
   if(!available())return;
   if(!src){failed();return;}
   img.onload=()=>{
    if(!available())return;
    frame.classList.remove("is-loading");
    frame.classList.add("is-loaded");
   };
   img.onerror=failed;
   img.src=src;
  });
  return frame;
 }
 function planRecipeThumbnail(link){
  if(!link?.has_photo||!link.recipe_id)return null;
  const frame=thumb(link.recipe_id);
  frame.classList.add("plan-recipe-thumbnail");
  const img=frame.querySelector("img");if(img)img.loading="eager";
  return frame;
 }
 function showRecipePage(root){
  root.classList.add("recipe-page-enter");
  area.replaceChildren(root);
 }
 function syncHeaderBack(){
  const subpage=["list","detail","dish","dish-detail"].includes(screen.kind);
  // Hide this global action when navigating away from Menus, even if its
  // previous recipe state is retained for a later return.
  headerBack.hidden=!(subpage&&!document.getElementById("menus").hidden&&typeof headerBack.onclick==="function");
 }
 function goBack(callback){
  const back=headerBack;
  back.onclick=callback;
  syncHeaderBack();
  // Existing renderers append this; an empty fragment keeps their back
  // callbacks while eliminating the extra row above the recipe content.
  return document.createDocumentFragment();
 }
 function card(name,small,photoId,callback){
  const button=node("button","recipe-item");button.type="button";button.onclick=callback;
  if(small)button.classList.add("recipe-item--category");
  button.append(thumb(photoId));
  const info=node("div","recipe-item-body");
  info.append(node("strong","",name));
  if(small)info.append(node("small","",small));
  button.append(info,node("span","recipe-chevron","›"));
  return button;
 }
 function startLibrary(){
  library=null;
  mode="recipes";screen={kind:"categories"};
  scrollTop();
  syncMode();renderCategories();
 }
 function syncMode(){
  for(const btn of switcher.querySelectorAll("button")){
   btn.setAttribute("aria-pressed",String(btn.dataset.menuMode===mode));
  }
  const secondary=["list","detail","dish","dish-detail"].includes(screen.kind);
  switcher.hidden=secondary;
  menuContent.hidden=mode!=="menus"||["dish","dish-detail"].includes(screen.kind);
  area.hidden=mode==="menus"&&!["dish","dish-detail"].includes(screen.kind);
  if(!secondary)headerBack.onclick=null;
  syncHeaderBack();
 }
 async function getLibrary(){
  if(!library)library=request("/api/v2/player/recipes")
     .then(x=>x.recipes||[]).catch(e=>{library=null;throw e;});
  return library;
 }
 async function renderCategories(){
  const render=++token;
  syncMode();message(tr("A carregar receitas…","Loading recipes…"));
  try{
   const recipes=await getLibrary();
   if(render!==token||mode!=="recipes"||screen.kind!=="categories")return;
   const groups=new Map();
   for(const recipe of recipes){
    if(!groups.has(recipe.category_id))groups.set(recipe.category_id,{id:recipe.category_id,name:recipe.category,items:[]});
    groups.get(recipe.category_id).items.push(recipe);
   }
   const root=node("div","recipe-list");
   if(!groups.size){message(tr("Ainda não existem receitas publicadas nas categorias disponíveis.","No published recipes are available in these categories."));return;}
   for(const group of groups.values()){
    const preferred=group.items.find(x=>x.id===group.items[0]?.category_cover_recipe_id&&x.has_photo);
    const representative=preferred||group.items.find(x=>x.has_photo);
    root.append(card(group.name,
     group.items.length===1?tr("1 receita","1 recipe"):group.items.length+" "+tr("receitas","recipes"),
     representative?.id,()=>{
      categoryScroll=position();
      screen={kind:"list",group};renderList();scrollTop();
     }));
   }
   showRecipePage(root);
  }catch(err){
   if(render!==token)return;
   message(tr("Não foi possível carregar as receitas. Tenta novamente.","Could not load recipes. Please try again."));
  }
 }
 function renderList(){
  ++token;syncMode();
  const group=screen.group;
  const root=node("div","");
  root.append(goBack(()=>{
   screen={kind:"categories"};renderCategories().then(()=>restoreScroll(categoryScroll));
  }));
  const list=node("div","recipe-list");
  for(const r of group.items){
   list.append(card(r.name,"",r.has_photo?r.id:null,()=>{
    listScroll=position();
    screen={kind:"detail",recipeId:r.id,group};renderDetail();scrollTop();
   }));
  }
  root.append(list);showRecipePage(root);
 }
 function ingredientList(parent,sections){
  for(const section of sections||[]){
   if(section.title)parent.append(node("h4","recipe-section-heading",section.title));
   const ingredients=node("div","");
   for(const entry of section.ingredients||[]){
    const line=node("div","recipe-ingredient");
    line.append(node("span","recipe-ingredient-name",entry.name||""));
    const amount=[entry.quantity,entry.unit].filter(Boolean).join(" ");
    line.append(node("span","recipe-ingredient-quantity",amount));
    ingredients.append(line);
   }
   parent.append(ingredients);
  }
 }
 const portions=value=>Number(value)===1?tr("1 porção","1 serving"):String(value)+" "+tr("porções","servings");
 // Keep the 1.5px rounded outline style used by the rest of The Mile.
 // Ingredients reuse the app's existing official meal icon.
 function sectionIcon(kind){
  if(kind==="ingredients")return mealIcon("restaurant-02");
  const icon=node("span","recipe-section-icon");
  icon.setAttribute("aria-hidden","true");
  const svg=document.createElementNS("http://www.w3.org/2000/svg","svg");
  svg.setAttribute("viewBox","0 0 24 24");
  svg.setAttribute("fill","none");
  svg.setAttribute("stroke","currentColor");
  svg.setAttribute("stroke-width","1.5");
  svg.setAttribute("stroke-linecap","round");
  svg.setAttribute("stroke-linejoin","round");
  const strokes=kind==="preparation"
   ?["M6 13.9A4 4 0 0 1 6.5 6a6 6 0 0 1 11 0 4 4 0 0 1 .5 7.9V21H6v-7.1","M6 17h12"]
   :["M9 18h6","M10 21h4","M9 14a6 6 0 1 1 6 0l-1 4h-4l-1-4Z"];
  for(const d of strokes){
   const p=document.createElementNS("http://www.w3.org/2000/svg","path");
   p.setAttribute("d",d);svg.append(p);
  }
  icon.append(svg);
  return icon;
 }
 function sectionTitle(label,kind){
  const h=node("h3","recipe-section-title");
  const tile=node("span","recipe-icon-tile");
  tile.setAttribute("aria-hidden","true");
  tile.append(sectionIcon(kind));
  h.append(tile,node("span","",label));
  return h;
 }
 // Library details show one full-width photo above the page/detail title.
 // Menus always use includePhoto:false to avoid repeating a dish photograph.
 function detail(recipe,{includePhoto=true,includeTitle=true,includeServings=true,standalone=true}={}){
  const root=node("div","recipe-detail");
  if(standalone)root.classList.add("recipe-detail-standalone");
  const showHero=standalone&&includePhoto&&includeTitle&&recipe.has_photo;
  if(showHero){
   root.classList.add("recipe-detail--hero");
   const hero=thumb(recipe.id,true);
   hero.classList.add("recipe-hero");
   root.append(hero);
  }
  if(includeTitle||includeServings||(includePhoto&&recipe.has_photo&&!showHero)){
   const identity=node("div","recipe-identity");
   const copy=node("div","recipe-identity-copy");
   if(includeTitle)copy.append(node("h2","",recipe.name||""));
   if(includeServings)copy.append(node("div","recipe-servings",portions(recipe.servings)));
   identity.append(copy);
   if(includePhoto&&recipe.has_photo&&!showHero)identity.append(thumb(recipe.id,true));
   root.append(identity);
  }
  const ingredients=node("section","recipe-content-section");
  ingredients.append(sectionTitle(tr("Ingredientes","Ingredients"),"ingredients"));
  ingredientList(ingredients,recipe.sections);
  root.append(ingredients);
  const preparation=node("section","recipe-content-section");
  preparation.append(sectionTitle(tr("Preparação","Method"),"preparation"));
  (recipe.steps||[]).forEach((step,i)=>{
   const row=node("div","recipe-step");
   row.append(node("span","recipe-step-number",i+1),node("span","",step));
   preparation.append(row);
  });
  root.append(preparation);
  if(recipe.notes&&recipe.notes.trim()){
   const tips=node("section","recipe-content-section");
   tips.append(sectionTitle(tr("Dicas úteis","Useful tips"),"tips"));
   tips.append(node("p","recipe-notes",recipe.notes));
   root.append(tips);
  }
  return root;
 }
 async function loadDetail(recipeId,root,shouldRender,options={}){
  const epoch=current();
  try{
   const response=await request("/api/v2/player/recipes/"+encodeURIComponent(recipeId));
   if(epoch!==current()||!shouldRender())return;
   root.replaceChildren(detail(response.recipe,options));
  }catch(err){
   if(epoch===current()&&shouldRender())root.replaceChildren(node("p","recipe-message",tr("Receita indisponível.","Recipe unavailable.")));
  }
 }
 function renderDetail(){
  const render=++token;syncMode();
  const r=screen;
  const root=node("div","");
  root.append(goBack(()=>{
   screen={kind:"list",group:r.group};renderList();restoreScroll(listScroll);
  }));
  const content=node("div","");
  content.append(node("p","recipe-message",tr("A carregar receita…","Loading recipe…")));
  root.append(content);showRecipePage(root);
  loadDetail(r.recipeId,content,()=>render===token&&screen.kind==="detail");
 }
 async function openDish(dishId,dishName){
  returnScroll=position();
  mode="menus";screen={kind:"dish",dishId,dishName};
  const render=++token;syncMode();scrollTop();message(tr("A carregar receitas…","Loading recipes…"));
  try{
   const data=await request("/api/v2/player/dish-recipes/"+encodeURIComponent(dishId));
   if(render!==token||screen.kind!=="dish")return;
   const entries=data.recipes||[];
   if(!entries.length){closeDish();return;}
   const root=node("div","");
   root.append(goBack(closeDish));
   if(entries.length===1){
    const detailRoot=node("div","");
    root.append(detailRoot);
    showRecipePage(root);
    loadDetail(entries[0].id,detailRoot,()=>render===token&&screen.kind==="dish",
     {includePhoto:false});
    return;
   }
   // Multi-recipe dishes use the SAME photo/name/chevron cards as the library.
   // The menu dish photo stays on its menu card; here each recipe photo appears once.
   const list=node("div","recipe-list");
   for(const entry of entries){
    list.append(card(entry.name,"",entry.has_photo?entry.id:null,()=>{
     dishListScroll=position();
     screen={kind:"dish-detail",dishId,dishName,entries,recipeId:entry.id};
     renderDishDetail();
     scrollTop();
    }));
   }
   root.append(list);
   showRecipePage(root);
  }catch(err){
   if(render===token&&screen.kind==="dish")message(tr("Não foi possível abrir as receitas deste prato.","Could not open the recipes for this dish."));
  }
 }
 function renderDishDetail(){
  const render=++token;syncMode();
  const state=screen;
  const root=node("div","");
  root.append(goBack(()=>{
   if(screen.kind!=="dish-detail")return;
   screen={kind:"dish",dishId:state.dishId,dishName:state.dishName,entries:state.entries};
   renderDishList(state.entries);
   restoreScroll(dishListScroll);
  }));
  const content=node("div","");
  content.append(node("p","recipe-message",tr("A carregar receita…","Loading recipe…")));
  root.append(content);showRecipePage(root);
  loadDetail(state.recipeId,content,()=>render===token&&screen.kind==="dish-detail"&&screen.recipeId===state.recipeId,
   {includePhoto:false});
 }
 function renderDishList(entries){
  ++token;syncMode();
  const state=screen;
  const root=node("div","");
  root.append(goBack(closeDish));
  const list=node("div","recipe-list");
  for(const entry of entries){
   list.append(card(entry.name,"",entry.has_photo?entry.id:null,()=>{
    dishListScroll=position();
    screen={kind:"dish-detail",dishId:state.dishId,dishName:state.dishName,entries,recipeId:entry.id};
    renderDishDetail();scrollTop();
   }));
  }
  root.append(list);showRecipePage(root);
 }
 function closeDish(){
  const wasDish=screen.kind==="dish"||screen.kind==="dish-detail";
  ++token;screen={kind:"categories"};mode="menus";syncMode();
  area.replaceChildren();
  if(wasDish)restoreScroll(returnScroll);
 }

 let planRecipeDialog=null;
 function closePlanRecipe(immediate=false){
  if(!planRecipeDialog)return;
  const old=planRecipeDialog;planRecipeDialog=null;
  const finish=()=>{if(old.open)old.close();old.remove();};
  old.getAnimations?.().forEach(a=>a.cancel());
  old.style.transition="";old.style.transform="";
  old.classList.remove("is-open");
  if(immediate||!old.open||window.tmMotion?.reduced?.())finish();
  else setTimeout(finish,260);
 }
 async function openPlanRecipe(option,link,host){
  if(!option?.source_draft_id||!option?.option_ref||!link?.link_ref||!link?.recipe_id)return;
  closePlanRecipe(true);
  const epoch=current(),dialog=node("dialog","consumption-sheet plan-recipe-dialog");dialog.id="plan-recipe-dialog";planRecipeDialog=dialog;
  dialog.setAttribute("aria-label",link.name||tr("Receita","Recipe"));
  const grabber=node("div","consumption-sheet-grabber");grabber.setAttribute("aria-hidden","true");
  const head=node("div","plan-recipe-dialog-header");
  const back=node("button","plan-recipe-dialog-close","‹");back.type="button";back.setAttribute("aria-label",tr("Voltar à opção","Back to option"));back.onclick=()=>closePlanRecipe();
  head.append(back,node("strong","",tr("Receita","Recipe")));dialog.append(grabber,head);
  const content=node("div","plan-recipe-dialog-content consumption-sheet-body");content.append(node("p","recipe-message",tr("A carregar receita…","Loading recipe…")));dialog.append(content);
  dialog.addEventListener("cancel",e=>{e.preventDefault();if(planRecipeDialog===dialog)closePlanRecipe()});
  dialog.addEventListener("close",()=>{if(planRecipeDialog===dialog)planRecipeDialog=null;dialog.remove();if(!document.querySelector("#plan-recipe-dialog[open]"))document.body.classList.remove("plan-recipe-sheet-open")});
  dialog.addEventListener("click",e=>{if(e.target===dialog&&e.clientY<dialog.getBoundingClientRect().top&&planRecipeDialog===dialog)closePlanRecipe()});
  // Same drag thresholds and shared opening motion as Editar consumo.
  let drag=null;
  const startDrag=e=>{if(e.touches.length!==1||e.target.closest("button"))return;dialog.getAnimations?.().forEach(a=>a.cancel());drag={y:e.touches[0].clientY,at:performance.now(),dy:0};dialog.style.transition="none";};
  const moveDrag=e=>{if(!drag)return;drag.dy=Math.max(0,e.touches[0].clientY-drag.y);dialog.style.transform="translate3d(0,"+drag.dy+"px,0)";if(e.cancelable)e.preventDefault();};
  const endDrag=()=>{if(!drag)return;const {dy,at}=drag;drag=null;dialog.style.transition="";dialog.style.transform="";if(dy>120||(dy>40&&dy/Math.max(1,performance.now()-at)>.5))closePlanRecipe();};
  for(const el of [grabber,head]){el.addEventListener("touchstart",startDrag,{passive:true});el.addEventListener("touchmove",moveDrag,{passive:false});el.addEventListener("touchend",endDrag,{passive:true});el.addEventListener("touchcancel",()=>{drag=null;dialog.style.transition="";dialog.style.transform=""},{passive:true});}
  document.body.append(dialog);document.body.classList.add("plan-recipe-sheet-open");dialog.showModal();
  requestAnimationFrame(()=>{if(planRecipeDialog===dialog&&dialog.open&&!window.tmMotion?.sheet(dialog,null,host))dialog.classList.add("is-open")});
  try{
   const query=new URLSearchParams({draft_id:option.source_draft_id,option_ref:option.option_ref,recipe_id:link.recipe_id,link_ref:link.link_ref});
   const response=await request("/api/v2/player/plan-recipe?"+query.toString());
   if(epoch!==current()||planRecipeDialog!==dialog||!dialog.open)return;
   const recipe=response.recipe;
   content.replaceChildren(detail(recipe,{includeServings:recipe.recipe_type!=="adaptable"}));
  }catch(err){
   if(epoch===current()&&planRecipeDialog===dialog)content.replaceChildren(node("p","recipe-message",tr("Receita indisponível.","Recipe unavailable.")));
  }
 }
 function reset(){
  closePlanRecipe(true);
  for(const sheet of document.querySelectorAll("#plan-recipe-dialog")){if(sheet.open)sheet.close();sheet.remove();}
  document.body.classList.remove("plan-recipe-sheet-open");
  ++token;mode="menus";screen={kind:"categories"};library=null;
  returnScroll=0;categoryScroll=0;listScroll=0;dishListScroll=0;
  for(const pending of photos.values())pending.then(src=>{if(src)URL.revokeObjectURL(src);});
  photos.clear();area.replaceChildren();syncMode();
 }
 for(const button of switcher.querySelectorAll("button")){
  button.addEventListener("click",()=>{
   if(button.dataset.menuMode==="menus"){closeDish();return;}
   if(mode==="recipes"&&screen.kind!=="dish")return;
   startLibrary();
  });
 }
 // Listen at document level: the left swipe starts in the page's outer gutter,
 // outside #player-recipes-area on iPhone. Never intercept vertical scrolling.
 let touchStart=null;
 document.addEventListener("touchstart",event=>{
  if(event.touches.length!==1||area.hidden||
   !["list","detail","dish","dish-detail"].includes(screen.kind)){
   touchStart=null;return;
  }
  const p=event.touches[0];
  const excluded=event.target.closest&&event.target.closest("input,textarea,select");
  touchStart=p.clientX<=Math.min(145,window.innerWidth*.4)&&!excluded
   ?{x:p.clientX,y:p.clientY,kind:screen.kind,swiping:false}:null;
 },{passive:true,capture:true});
 document.addEventListener("touchmove",event=>{
  if(!touchStart||event.touches.length!==1)return;
  const p=event.touches[0],dx=p.clientX-touchStart.x,dy=p.clientY-touchStart.y;
  if(dx>22&&Math.abs(dy)<dx*.65){
   touchStart.swiping=true;
   if(event.cancelable)event.preventDefault();
  }else if(Math.abs(dy)>22&&!touchStart.swiping)touchStart=null;
 },{passive:false,capture:true});
 document.addEventListener("touchend",event=>{
  if(!touchStart||event.changedTouches.length!==1)return;
  const p=event.changedTouches[0],start=touchStart;touchStart=null;
  const dx=p.clientX-start.x,dy=p.clientY-start.y;
  if(start.kind!==screen.kind||dx<72||Math.abs(dy)>55||
    dx<Math.abs(dy)*1.5)return;
  const back=headerBack;
  if(back&&!back.hidden)back.click();
 },{passive:true,capture:true});
 document.addEventListener("touchcancel",()=>{touchStart=null;},{passive:true,capture:true});
 window.themileRecipes={mode:()=>mode,openDish,openPlanRecipe,planRecipeThumbnail,reset,onShow:syncMode,syncHeaderBack};
})();
