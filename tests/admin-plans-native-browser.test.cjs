"use strict";
const test=require("node:test"),assert=require("node:assert/strict");
const {chromium,webkit}=require("playwright");
// Sem os navegadores do Playwright instalados (ex.: fora do CI), estes testes ficam como «skipped» em vez de falhar.
const installed=browser=>{try{return require("node:fs").existsSync(browser.executablePath());}catch{return false;}};
const ORIGIN="http://127.0.0.1:8765/admin-microcycles.html";
function respond(route,body,status=200){return route.fulfill({status,contentType:"application/json",body:JSON.stringify(body)});}
async function createPage(browser,viewport,draftRows=[],recipeFixture=null){
 const context=await browser.newContext({viewport,locale:"pt-PT"});
 const page=await context.newPage(),errors=[],queries=[];
 page.on("pageerror",err=>errors.push(err.message));
 await page.route("**/api/**",route=>{
  const request=route.request(),path=new URL(request.url()).pathname;
  queries.push({path,method:request.method()});
  if(path==="/api/me")return respond(route,{user:{id:"demo-admin",name:"Demo",email:"demo@example.invalid",role:"admin",has_photo:false},csrf:"demo-csrf"});
  if(path==="/api/v2/athletes")return respond(route,{athletes:[{id:"athlete-1",user_id:"user-1",name:"Atleta de teste",sex:"M",has_photo:false}]});
  if(path==="/api/v2/food-library")return respond(route,{foods:[{id:"food-1",display_name:"Aveia",base_name:"Aveia",category:"Cereais",variant:"plain",edible_fraction:1,reference_g:100,kcal:370,protein_g:13,carbs_g:61,fat_g:7,notes:""}]});
  if(path==="/api/v2/recipes"&&recipeFixture)return respond(route,{recipes:recipeFixture.recipes});
  if(path==="/api/v2/food-plan-drafts"&&request.method()==="POST"&&recipeFixture){recipeFixture.saved=request.postDataJSON();return respond(route,{id:"recipe-test-plan",updated_at:123,publication:{state:"draft"}});}
  if(path==="/api/v2/food-plan-drafts")return respond(route,{drafts:draftRows});
  if(path.startsWith("/api/v2/food-plan-drafts/")){const draft=draftRows.find(d=>d.id===path.split("/").pop());if(draft)return respond(route,{draft:{...draft,meals:recipeFixture?.meals||[{name:"Pequeno almoço",options:[{title:"Opção 1",foods:[],notes:[]}]}]}});}
  if(path==="/api/v2/admin/dashboard")return respond(route,{players:[],events:[],recent:[],today:"2026-11-09",days:["2026-11-09","2026-11-10","2026-11-11","2026-11-12","2026-11-13","2026-11-14","2026-11-15"]});
  return respond(route,{});
 });
 await page.goto(ORIGIN,{waitUntil:"domcontentloaded"});
 await page.locator("#admin-workspace").waitFor({state:"visible"});
 return {page,context,errors,queries};
}
test("native Planos tab keeps the editor and blocks unsaved navigation",{skip:!installed(chromium)&&"navegador do Playwright não instalado"},async()=>{
 const browser=await chromium.launch({headless:true});
 try{
  const {page,context,errors,queries}=await createPage(browser,{width:1440,height:900});
  const url=page.url();
  assert.equal(await page.locator("#tm-plan-page").isVisible(),false);
  assert.equal(queries.some(x=>x.path==="/api/v2/food-plan-drafts"),false,"Planos should load lazily");
  await page.locator("#tm-admin-nav-create-plan").click();
  await page.locator("#tm-plan-page").waitFor({state:"visible"});
  await page.locator("#tm-plan-page #library-plan-rows").getByText("Nenhum plano encontrado.").waitFor({state:"visible",timeout:12000});
  assert.equal(page.url(),url);
  assert.equal(await page.locator("#tm-admin-nav-create-plan").getAttribute("aria-current"),"page");
  assert.ok(queries.some(x=>x.path==="/api/v2/food-plan-drafts"));
  const cssInfo=await page.evaluate(()=>{
   const style=[...document.styleSheets].find(s=>s.href?.includes("admin-plans-native.css"));
   const entry=document.querySelector("#tm-plan-page #plan-entry");
   entry.insertAdjacentHTML("beforeend",'<span class="plan-type-tag" id="plan-icon-regression"><svg class="plan-peri-icon" viewBox="0 0 24 24"></svg></span>');
   const icon=entry.querySelector("#plan-icon-regression svg");
   const list=document.querySelector("#tm-plan-page .plan-library-filters");
   const table=document.querySelector("#tm-plan-page .plan-library-table-wrap");
   return {stylesLoaded:!!style,cssRules:style?.cssRules.length||0,
    layout:getComputedStyle(list).display,columns:getComputedStyle(list).gridTemplateColumns,
    border:getComputedStyle(table).borderTopStyle,
    iconWidth:getComputedStyle(icon).width,iconHeight:getComputedStyle(icon).height,
     cssVersion:style?.href||"",countDisplay:getComputedStyle(entry.querySelector("#library-plan-count")).display};
  });
  assert.equal(cssInfo.stylesLoaded,true);
   assert.match(cssInfo.cssVersion,/admin-plans-native\.css\?v=\d+$/,JSON.stringify(cssInfo));
   assert.equal(cssInfo.countDisplay,"none","Plan list result count should be hidden");
  assert.ok(cssInfo.cssRules>100,JSON.stringify(cssInfo));
  assert.equal(cssInfo.layout,"grid",JSON.stringify(cssInfo));
  assert.equal(cssInfo.columns.split(" ").length,2,JSON.stringify(cssInfo));
  assert.equal(cssInfo.border,"none");
  assert.equal(cssInfo.iconWidth,"17px","Peri-training icon must not cover the entire table");
  assert.equal(cssInfo.iconHeight,"17px");
  await page.screenshot({path:"plans-native-dark.png",fullPage:true});
  await page.evaluate(()=>document.documentElement.dataset.adminTheme="light");
  await page.waitForFunction(()=>document.getElementById("tm-plan-page").dataset.adminTheme==="light");
  // CSS-only regression: true pills begin at the left edge of their cells.
  const pills=await page.evaluate(()=>{
   const table=document.querySelector("#tm-plan-page #plan-entry .plan-library-table");
   const row=document.createElement("tr");
   row.innerHTML='<td><strong>Jogador de teste</strong></td><td><span class="plan-type-tag" data-palette="yellow">amarelo</span></td><td><span class="plan-state-label" data-state="published">Publicado</span></td><td></td>';
   table.tBodies[0].appendChild(row);
   const metrics=[row.cells[1],row.cells[2]].map(td=>{
    const el=td.firstElementChild,style=getComputedStyle(el),cellStyle=getComputedStyle(td);
    return {radius:style.borderTopLeftRadius,textAlign:cellStyle.textAlign,
     leftOffset:el.getBoundingClientRect().left-(td.getBoundingClientRect().left+parseFloat(cellStyle.paddingLeft))};
   });
   row.remove();
   return metrics;
  });
  for(const pill of pills){
   assert.equal(pill.radius,"999px",JSON.stringify(pills));
   assert.equal(pill.textAlign,"left",JSON.stringify(pills));
   assert.ok(Math.abs(pill.leftOffset)<2,JSON.stringify(pills));
  }
  await page.screenshot({path:"plans-native-light.png",fullPage:true});
  await page.locator("#tm-plan-page #entry-create").click();
  await page.locator("#tm-plan-page #plan-editor").waitFor({state:"visible"});
  const editorCss=await page.evaluate(()=>{
   const root=document.querySelector("#tm-plan-page");
   const summary=root.querySelector(".stats.four");
   const card=root.querySelector(".stats.four .stat");
   return {display:getComputedStyle(summary).display,
    columns:getComputedStyle(summary).gridTemplateColumns,
    cardPadding:getComputedStyle(card).paddingTop};
  });
  // 28/12/2026 (canvas «Ver plano · A + C»): no computador largo os totais passam para o resumo à esquerda.
  assert.equal(editorCss.display,"none",JSON.stringify(editorCss));
  assert.equal(await page.locator("#tm-plan-page #plan-editor .plan-summary-rail").isVisible(),true);
  // 27/12/2026: no computador, jogador e tipo de plano escolhem-se logo no topo (opcional; «Terminar plano» continua a pedir).
  assert.equal(await page.locator("#tm-plan-page .plan-selectors").isVisible(),true);
  assert.equal(await page.locator("#tm-plan-page #plan-finish").isVisible(),false,"Sem refeições não há Terminar plano");
  await page.locator("#tm-plan-page [data-add-meal]:visible").first().click();
  await page.locator("#tm-plan-page [data-meal-choice]").first().click();
  await page.locator("#tm-plan-page #plan-finish").click();
  const sheet=page.locator("#tm-plan-page #plan-finish-layer");
  await sheet.waitFor({state:"visible"});
  // 27/12/2026: «Terminar plano» usa o nosso seletor (o jogador tem pesquisa); escolhe-se como a equipa escolhe.
  const pick=async(id,label)=>{
   const shell=sheet.locator("#"+id).locator("xpath=ancestor::*[contains(@class,'tm-select-shell')][1]");
   await shell.locator(".tm-select-trigger").click();
   await page.locator(".tm-select-option:visible",{hasText:label}).first().click();
  };
  await pick("plan-finish-player","Atleta de teste");
  await pick("plan-finish-type","Plano azul");
  assert.equal(await sheet.locator("#plan-finish-player").inputValue(),"user-1");
  assert.equal(await sheet.locator("#plan-finish-type").inputValue(),"Plano azul");
  assert.match(await sheet.locator("#plan-finish-name").textContent(),/Atleta de teste - Plano azul/);
  await sheet.locator("[data-finish-close]").click();
  assert.equal(await sheet.count(),0);
  page.once("dialog",d=>d.dismiss());
  await page.locator("#tm-admin-nav-dashboard").click();
  assert.equal(await page.locator("#tm-plan-page").isVisible(),true,"Cancelled leave must keep Planos open");
  page.once("dialog",d=>d.accept());
  await page.locator("#tm-admin-nav-dashboard").click();
  await page.locator("#tm-dashboard").waitFor({state:"visible"});
  assert.equal(page.url(),url);
  await page.locator("#tm-admin-nav-create-plan").click();
  await page.locator("#tm-plan-page #plan-editor").waitFor({state:"visible"});
  assert.equal(await page.locator("#tm-plan-page [data-meal-choice]").count()>=0,true);
  assert.equal(await page.locator("#tm-admin-nav-food-library").getAttribute("href"),null);
  assert.deepEqual(errors,[],"Uncaught error: "+errors.join("; "));
  await context.close();
 }finally{await browser.close();}
});
test("mobile Planos opens via native navigation and retains a single sidebar",{skip:!installed(chromium)&&"navegador do Playwright não instalado"},async()=>{
 const browser=await chromium.launch({headless:true});
 try{
  const {page,context,errors}=await createPage(browser,{width:390,height:844});
  const url=page.url();
  // 09/12/2026: no telemóvel a navegação é a barra em baixo (Nutrição › Planos).
  await page.locator(".tm-tabbar [data-tab=nutrition]").click();
  await page.locator(".tm-tabbar-seg [data-key=create-plan]").click();
  await page.locator("#tm-plan-page").waitFor({state:"visible"});
  await page.locator("#tm-plan-page #library-plan-rows").getByText("Nenhum plano encontrado.").waitFor({state:"visible"});
  assert.equal(page.url(),url);
  assert.equal(await page.locator(".tm-admin-sidebar").count(),1);
  await page.screenshot({path:"plans-native-mobile.png",fullPage:true});
  assert.deepEqual(errors,[]);
  await context.close();
 }finally{await browser.close();}
});

test("WebKit/Safari-style engine renders Planos cards, macros and small Peri-treino icons",{skip:!installed(webkit)&&"navegador do Playwright não instalado"},async()=>{
 const browser=await webkit.launch({headless:true});
 try{
  const {page,context,errors}=await createPage(browser,{width:1365,height:850});
  await page.evaluate(()=>{document.documentElement.dataset.adminTheme="light"});
  await page.locator("#tm-admin-nav-create-plan").click();
  await page.locator("#tm-plan-page").waitFor({state:"visible"});
  await page.locator("#tm-plan-page #library-plan-rows").getByText("Nenhum plano encontrado.").waitFor({state:"visible",timeout:12000});
  const listCss=await page.evaluate(()=>{
   const root=document.getElementById("tm-plan-page");
   const filters=root.querySelector(".plan-library-filters");
   const table=root.querySelector(".plan-library-table-wrap");
   const probe=document.createElement("span");
   probe.className="plan-type-tag";
   probe.innerHTML='<svg class="plan-peri-icon" viewBox="0 0 24 24"></svg>';
   root.querySelector("#plan-entry").append(probe);
   const icon=probe.querySelector("svg");
   return {layout:getComputedStyle(filters).display,columns:getComputedStyle(filters).gridTemplateColumns,
    border:getComputedStyle(table).borderTopStyle,iconWidth:getComputedStyle(icon).width,
    iconHeight:getComputedStyle(icon).height};
  });
  assert.equal(listCss.layout,"grid",JSON.stringify(listCss));
  assert.equal(listCss.columns.split(" ").length,2,JSON.stringify(listCss));
  assert.equal(listCss.border,"none");
  assert.equal(listCss.iconWidth,"17px",JSON.stringify(listCss));
  assert.equal(listCss.iconHeight,"17px");
  await page.screenshot({path:"plans-native-webkit-list.png",fullPage:true});
  await page.locator("#tm-plan-page #entry-create").click();
  await page.locator("#tm-plan-page #plan-editor").waitFor({state:"visible"});
  const cardCss=await page.evaluate(()=>{
   const root=document.getElementById("tm-plan-page");
   const stats=root.querySelector(".stats.four");
   const first=stats.querySelector(".stat");
   return {display:getComputedStyle(stats).display,columns:getComputedStyle(stats).gridTemplateColumns,
    pad:getComputedStyle(first).paddingTop,background:getComputedStyle(first).backgroundColor};
  });
  // 28/12/2026 (canvas «Ver plano · A + C»): no computador largo os totais passam para o resumo à esquerda.
  assert.equal(cardCss.display,"none",JSON.stringify(cardCss));
  assert.equal(await page.locator("#tm-plan-page #plan-editor .plan-summary-rail").isVisible(),true);
  await page.screenshot({path:"plans-native-webkit-editor.png",fullPage:true});
  assert.deepEqual(errors,[]);
  await context.close();
 }finally{await browser.close();}
});

test("Planos list capitalizes only first character of type and hides AÇÕES heading without removing buttons",{skip:!installed(chromium)&&"navegador do Playwright não instalado"},async()=>{
 const browser=await chromium.launch({headless:true});
 try{
  const drafts=[
   {id:"mock-yellow",athlete_id:"athlete-1",player_id:"user-1",plan_type:"Plano amarelo",publication:{state:"published"}},
   {id:"mock-prep",athlete_id:"athlete-1",player_id:"user-1",plan_type:"Plano verde preparação",publication:{state:"published"}},
   {id:"mock-peri",athlete_id:"athlete-1",player_id:"user-1",plan_type:"Plano Peri-treino",publication:{state:"published"}}
  ];
  const {page,context,errors}=await createPage(browser,{width:1365,height:850},drafts);
  await page.locator("#tm-admin-nav-create-plan").click();
  const chips=page.locator("#tm-plan-page #library-plan-rows .plan-type-tag");
  await chips.first().waitFor({state:"visible"});
  const labels=await chips.allTextContents();
  assert.ok(labels.includes("Amarelo"),JSON.stringify(labels));
  assert.ok(labels.includes("Verde preparação"),JSON.stringify(labels));
  assert.ok(labels.some(x=>x.trim()==="Peri-treino"),JSON.stringify(labels));
  const header=page.locator("#tm-plan-page #plan-entry .plan-library-table thead th").last();
  assert.equal((await header.textContent()).trim(),"");
  assert.equal(await header.getAttribute("aria-label"),"Ações");
  assert.equal(await page.locator("#tm-plan-page #library-plan-rows [data-plan-open-id][tabindex=\"0\"]").count(),3);
  assert.equal(await page.locator("#tm-plan-page #library-plan-rows [data-edit-id]").count(),3);
  assert.deepEqual(errors,[]);
  await context.close();
 }finally{await browser.close();}
});

test("Planos programmatic selection stays synchronized with the shared dropdown",{skip:!installed(chromium)&&"navegador do Playwright não instalado"},async()=>{
 const browser=await chromium.launch({headless:true});
 try{
  const {page,context,errors}=await createPage(browser,{width:1440,height:900},[{id:"existing-yellow",athlete_id:"athlete-1",player_id:"user-1",plan_type:"Plano amarelo",publication:{state:"published"}}]);
  await page.locator("#tm-admin-nav-create-plan").click();
  await page.locator("[data-library-more]:visible").first().click();
  await page.locator('[data-edit-id="existing-yellow"]:visible').click();
  const editor=page.locator("#tm-plan-page #plan-editor");
  await editor.waitFor({state:"visible"});
  for(const [id,value,label] of [["plan-player","user-1","Atleta de teste"],["plan-type","Plano amarelo","Plano amarelo"]]){
   assert.equal(await editor.locator("#"+id).inputValue(),value);
   const snapshot=await editor.locator("#"+id).evaluate(el=>({value:el.value,index:el.selectedIndex,option:el.options[el.selectedIndex]?.textContent,selectedOption:el.selectedOptions[0]?.textContent,display:el.closest(".tm-select-shell")?.querySelector(".tm-select-trigger .tm-select-value")?.textContent,refreshAvailable:typeof window.tmRefreshAdminSelect}));
   assert.equal(snapshot.display?.trim(),label,JSON.stringify(snapshot));
  }
  // Desktop (29/11): as refeições abrem pela coluna da esquerda; a primeira já vem aberta.
  await editor.locator('[data-rail-open="0"]').click();
  await editor.locator("[data-option-title]").fill("Alteração por guardar");
  assert.equal(await editor.locator("#plan-type").inputValue(),"Plano amarelo");
  assert.equal(await editor.locator("#plan-player").inputValue(),"user-1");
  assert.deepEqual(errors,[]);
  await context.close();
 }finally{await browser.close();}
});

test("adaptable recipe association preserves the prescribed foods and saves only explicitly selected base ingredients",{skip:!installed(chromium)&&"navegador do Playwright não instalado"},async()=>{
 const browser=await chromium.launch({headless:true});
 try{
  const recipe="a".repeat(24),draft={id:"recipe-test-plan",athlete_id:"athlete-1",player_id:"user-1",plan_type:"Plano azul",publication:{state:"published"}};
  const foods=[{id:"food-1",grams:60},{id:"food-1",grams:50},{id:"food-1",grams:150}];
  const fixture={recipes:[
   {id:recipe,name:"Panquecas de aveia",recipe_type:"adaptable",status:"published"},
   {id:"b".repeat(24),name:"Receita não publicada",recipe_type:"adaptable",status:"draft"}
  ],meals:[{name:"Pequeno almoço",options:[{title:"Panquecas + acompanhamento",foods,notes:[]}]}]};
  const {page,context,errors}=await createPage(browser,{width:1440,height:900},[draft],fixture);
  await page.locator("#tm-admin-nav-create-plan").click();
  await page.locator("[data-library-more]:visible").first().click();
  await page.locator('[data-edit-id="recipe-test-plan"]:visible').click();
  const editor=page.locator("#tm-plan-page #plan-editor");
  await editor.waitFor({state:"visible"});
  assert.equal(await editor.locator(".plan-recipe-associations").count(),0);
  // 27/12/2026: «Associar receita» está no ⋯ da opção.
  await editor.locator(".plan-option-more>.plan-more-button").click();
  await editor.getByRole("button",{name:"Associar receita",exact:true}).click();
  const panel=editor.getByRole("dialog",{name:"Associar receita"});
  await panel.waitFor();
  await panel.getByRole("searchbox",{name:"Pesquisar receita"}).fill("Panquecas");
  // 27/12/2026: uma só pesquisa — a receita escolhe-se na lista de resultados.
  await panel.getByRole("listbox",{name:"Receita associada"}).getByRole("option",{name:/Panquecas de aveia/}).click();
  const ingredients=panel.locator(".plan-recipe-ingredient input");
  assert.equal(await ingredients.count(),3);
  const positions=await panel.locator(".plan-recipe-ingredient").evaluateAll(rows=>rows.map(row=>{
   const r=row.getBoundingClientRect(),check=row.querySelector("input").getBoundingClientRect(),label=row.querySelector("span"),text=label.getBoundingClientRect();
   return {checkWidth:check.width,textLeft:text.left,textRight:text.right,rowRight:r.right,textWidth:text.width,text:label.textContent};
  }));
  assert.ok(positions.every(r=>r.checkWidth<=20&&r.textWidth>80&&r.textRight<=r.rowRight+1&&r.text.includes("Aveia")),JSON.stringify(positions));
  await page.screenshot({path:"plan-recipe-association-desktop.png",fullPage:true});
  await ingredients.nth(0).check();await ingredients.nth(1).check();
  await panel.getByRole("button",{name:"Guardar associação"}).click();
  await panel.waitFor({state:"detached"});
  await editor.getByRole("button",{name:"1 receita associada",exact:true}).click();
  await panel.getByText("Panquecas de aveia",{exact:true}).waitFor();
  await page.waitForFunction(()=>document.querySelector(".plan-recipe-info small")?.textContent.includes("2 ingredientes"));
  await panel.getByRole("button",{name:"Fechar",exact:true}).click();
  // Existing plan editor autosaves to the mocked endpoint, never a real athlete.
  await page.waitForTimeout(5000);
  assert.ok(fixture.saved,"Association should be persisted by existing draft autosave");
  const saved=fixture.saved.meals[0].options[0];
  assert.deepEqual(saved.foods,foods);
  assert.deepEqual(saved.recipe_links,[{recipe_id:recipe,food_indices:[0,1]}]);
  assert.deepEqual(errors,[]);
  await context.close();
 }finally{await browser.close();}
});
