"use strict";
const test=require("node:test");
const assert=require("node:assert/strict");
const fs=require("node:fs");
const {chromium,webkit}=require("playwright");
// Sem os navegadores do Playwright instalados (ex.: fora do CI), fica «skipped» em vez de falhar.
const installed=browser=>{try{return require("node:fs").existsSync(browser.executablePath());}catch{return false;}};
const player=fs.readFileSync("static/jogador-v2.js","utf8");
const recipes=fs.readFileSync("static/player-recipes.js","utf8");
const optionRenderer=player.slice(player.indexOf("function appendMealItems("),player.indexOf("function optionEl("))+"\n"+player.slice(player.indexOf("function menuBookIcon("),player.indexOf("function loadMenuThumb("));
const css=fs.readFileSync("static/jogador-v2.css","utf8");
const recipeCss=fs.readFileSync("static/player-recipes.css","utf8");
const contextualCss=fs.readFileSync("static/player-plan-recipes.css","utf8");
for(const [name,engine,viewport] of [["desktop",chromium,{width:1365,height:850}],["mobile",webkit,{width:390,height:844}]]){
 test("contextual recipe preserves foods and Menus on "+name,{skip:!installed(engine)&&"navegador do Playwright não instalado"},async()=>{
  const browser=await engine.launch({headless:true});
  try{
   const page=await browser.newPage({viewport});
   const errors=[];page.on("pageerror",error=>errors.push(error.message));
   await page.setContent('<html lang="pt-PT"><body><main id="overview"><div id="day-details"><details open class="meal daily-meal tone-blue"><summary>Pequeno-almoço</summary><div id="option" class="single-meal-option"></div><div id="ordinary" class="single-meal-option"></div></details></div></main><section id="menus" hidden><div id="menus-recipe-switch"><button data-menu-mode="menus">Menus</button><button data-menu-mode="recipes">Receitas</button></div><div id="menu-content">Menu original</div><div id="player-recipes-area" hidden></div><button id="recipe-header-back" hidden></button></section></body></html>');
   await page.addStyleTag({content:css});
   await page.addStyleTag({content:recipeCss});
   await page.addStyleTag({content:contextualCss});
   await page.evaluate(()=>{
    window.playerSessionEpoch=1;window.playerText=(pt,en)=>document.documentElement.lang==="en-GB"?en:pt;
    window.periFoodText=f=>[f.quantity,f.name].filter(Boolean).join(" ");
    window.mealNoteCard=()=>document.createElement("details");
    window.mealIcon=()=>document.createElement("span");
    window.recipeQueries=[];window.recipePhotoQueries=[];
    window.fetch=async (url,options)=>{
     window.recipePhotoQueries.push({url,credentials:options?.credentials,cache:options?.cache});
     return new Response(new Blob(['<svg xmlns="http://www.w3.org/2000/svg" width="56" height="56"><rect width="56" height="56" fill="goldenrod"/></svg>'],{type:"image/svg+xml"}));
    };
    window.api=async url=>{
     window.recipeQueries.push(url);
     if(!url.startsWith("/api/v2/player/plan-recipe?"))throw Error("Unexpected API");
     return {recipe:{id:"a".repeat(24),name:"Panquecas de aveia",recipe_type:"adaptable",servings:2,has_photo:false,sections:[{ingredients:[{name:"Aveia",quantity:"60 g"},{name:"Ovo",quantity:"1 un"}]}],steps:["Misturar os ingredientes."],notes:"Cozinhar em lume médio."}};
    };
   });
   await page.addScriptTag({content:fs.readFileSync("static/player-motion.js","utf8")});
   await page.evaluate(()=>{const original=window.tmMotion.sheet;window.sheetCalls=0;window.tmMotion.sheet=(...args)=>{window.sheetCalls++;return original(...args)};});
   await page.addScriptTag({content:recipes});
   await page.addScriptTag({content:optionRenderer});
   await page.evaluate(()=>{
    const items=[{kind:"food",quantity:"60 g",name:"Aveia"},{kind:"food",quantity:"1 un",name:"Ovo"},{kind:"food",quantity:"150 g",name:"Iogurte"}];
    const option={source_draft_id:"draft",option_ref:"b".repeat(64),items,recipe_links:[{recipe_id:"a".repeat(24),link_ref:"c".repeat(64),recipe_type:"adaptable",name:"Panquecas de aveia",has_photo:true,item_indices:[0,1]}]};
    window.appendPlanMealItems(document.getElementById("option"),option);
    window.appendPlanMealItems(document.getElementById("ordinary"),{items});
   });
   const group=page.locator("#option .plan-recipe-ingredient-group");
   assert.equal(await group.locator(".foods").count(),2);
   assert.match(await group.textContent(),/60 g Aveia/);
   assert.doesNotMatch(await group.textContent(),/Iogurte/);
   assert.equal(await group.locator(".plan-option-recipe-label").textContent(),"Receita");
   await group.locator(".plan-recipe-thumbnail.is-loaded").waitFor({state:"visible"});
   assert.deepEqual(await page.evaluate(()=>window.recipePhotoQueries),[{url:"/api/v2/player/recipe-photo/"+"a".repeat(24),credentials:"same-origin",cache:"no-store"}]);
   assert.equal(await page.locator("#option .plan-recipe-complement-title").count(),0);
   const geometry=await group.evaluate(el=>{
    const rect=el.getBoundingClientRect(),title=el.querySelector(".plan-recipe-group-title").getBoundingClientRect(),food=el.querySelector(".foods").getBoundingClientRect(),button=el.querySelector(".plan-option-recipe-link").getBoundingClientRect();
    const photo=el.querySelector(".plan-recipe-thumbnail"),p=photo.getBoundingClientRect();
    const range=document.createRange();range.selectNodeContents(el.querySelector(".foods"));const foodText=range.getBoundingClientRect();
    const titleRange=document.createRange();titleRange.selectNodeContents(el.querySelector(".plan-recipe-group-title"));const titleText=titleRange.getBoundingClientRect();
    return {padding:title.left-rect.left,title:title.left,food:food.left,button:button.left,buttonRight:rect.right-button.right,photoRight:rect.right-p.right,photoTop:p.top-rect.top,photoWidth:p.width,photoHeight:p.height,radius:getComputedStyle(photo).borderRadius,background:getComputedStyle(el.querySelector(".plan-option-recipe-link")).backgroundColor,firstFoodGap:foodText.top-titleText.bottom,firstFoodTop:foodText.top,firstFoodRight:foodText.right,photoLeft:p.left,photoBottom:p.bottom};
   });
   assert.ok(geometry.padding>=12&&geometry.buttonRight>=12&&Math.abs(geometry.title-geometry.food)<=1&&geometry.button>=geometry.title&&Math.abs(geometry.photoRight-geometry.buttonRight)<=1&&geometry.photoTop>=12&&geometry.photoWidth===76&&geometry.photoWidth===geometry.photoHeight&&geometry.firstFoodGap<=18&&geometry.firstFoodTop<geometry.photoBottom&&geometry.firstFoodRight<=geometry.photoLeft&&geometry.radius==="50%"&&geometry.background==="rgba(0, 0, 0, 0)",JSON.stringify(geometry));
   const opticalMargins=await group.evaluate(el=>{
    const rect=el.getBoundingClientRect(),r=document.createRange(),b=document.createRange();
    r.selectNodeContents(el.querySelector(".plan-recipe-group-title"));b.selectNodeContents(el.querySelector(".plan-option-recipe-label"));
    return {top:r.getBoundingClientRect().top-rect.top,bottom:rect.bottom-b.getBoundingClientRect().bottom};
   });
   assert.ok(Math.abs(opticalMargins.top-opticalMargins.bottom)<=5,JSON.stringify(opticalMargins));
   await page.screenshot({path:"plan-recipe-player-option-"+name+".png",fullPage:true});
   assert.equal(await page.locator("#option > .foods").textContent(),"150 g Iogurte");
   const alignment=await group.evaluate(el=>{
    const rect=el.getBoundingClientRect(),parent=el.parentElement.getBoundingClientRect(),style=getComputedStyle(el.parentElement),own=getComputedStyle(el),food=el.parentElement.querySelector(":scope > .foods").getBoundingClientRect();
    return {left:rect.left,foodLeft:food.left,expectedLeft:parent.left+parseFloat(style.borderLeftWidth)+parseFloat(style.paddingLeft),expectedRight:parent.right-parseFloat(style.borderRightWidth)-parseFloat(style.paddingRight),right:rect.right,paddingLeft:parseFloat(own.paddingLeft),marginLeft:parseFloat(own.marginLeft),marginRight:parseFloat(own.marginRight)};
   });
   assert.ok(Math.abs(alignment.left-alignment.expectedLeft)<=1&&Math.abs(alignment.right-alignment.expectedRight)<=1&&alignment.paddingLeft===14&&alignment.marginLeft===0&&alignment.marginRight===0,JSON.stringify(alignment));
   assert.equal(await page.locator("#ordinary .foods").count(),3);
   assert.equal(await page.locator("#ordinary .plan-option-recipe-link").count(),0);
   await page.locator("#option .plan-option-recipe-link").click();
   const dialog=page.locator("#plan-recipe-dialog");
   await dialog.locator(".recipe-ingredient").first().waitFor();
   assert.equal(await dialog.locator(".recipe-ingredient").count(),2);
   assert.equal(await dialog.locator(".recipe-servings").count(),0);
   assert.doesNotMatch(await dialog.textContent(),/Usa as quantidades|Use the quantities/);
   assert.match(await dialog.textContent(),/60 g/);
   assert.doesNotMatch(await dialog.textContent(),/Iogurte/);
   const request=await page.evaluate(()=>window.recipeQueries[0]);
   assert.match(request,/draft_id=draft/);
   assert.match(request,/link_ref=/);
   await dialog.locator(".consumption-sheet-grabber").waitFor();
   await page.waitForFunction(()=>document.querySelector("#plan-recipe-dialog")?.classList.contains("is-open"));
   await page.waitForFunction(()=>document.querySelector("#plan-recipe-dialog")?.getAnimations({subtree:true}).length===0);
   assert.equal(await page.evaluate(()=>window.sheetCalls),1);
   assert.equal(await page.locator("body").evaluate(el=>el.classList.contains("plan-recipe-sheet-open")),true);
   const rect=await dialog.boundingBox();
   assert.ok(rect.width<=viewport.width&&rect.height<=viewport.height&&Math.abs(rect.y+rect.height-viewport.height)<=1&&rect.y>=48,JSON.stringify(rect));
   await page.screenshot({path:"plan-recipe-player-"+name+".png",fullPage:true});
   await dialog.getByRole("button",{name:"Voltar à opção"}).click();
   await dialog.waitFor({state:"detached"});
   await page.waitForFunction(()=>!document.body.classList.contains("plan-recipe-sheet-open"));
   assert.equal(await dialog.count(),0);
   assert.equal(await page.locator("#menu-content").textContent(),"Menu original");
   assert.equal(await page.locator("#menus").isVisible(),false);
   assert.deepEqual(errors,[]);
  }finally{await browser.close();}
 });
}
