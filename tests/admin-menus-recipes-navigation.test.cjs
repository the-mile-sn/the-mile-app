"use strict";
const test=require("node:test"),assert=require("node:assert/strict"),fs=require("node:fs");
const html=fs.readFileSync("static/admin-microcycles.html","utf8");
const dashboard=fs.readFileSync("static/admin-dashboard.js","utf8");
const admin=fs.readFileSync("static/admin-microcycles.js","utf8");
const css=fs.readFileSync("static/admin-microcycles.css","utf8");

test("Dishes and recipes are independent pages inside the shared library navigation",()=>{
 const nav=fs.readFileSync("static/admin-nav-shell.js","utf8");
 for(const id of ["tm-admin-nav-food-library","tm-admin-food-subnav","tm-admin-nav-dishes","tm-admin-nav-recipe-library"]){
  assert.equal(nav.split('id=\\"'+id+'\\"').length-1,1,id);
 }
 for(const id of ["tm-menu-recipes-page","tm-recipe-library-page"]){
  assert.equal(html.split('id="'+id+'"').length-1,1,id);
 }
 assert.match(nav,/const actions=\[[^\]]*"dishes","recipe-library"/);
 assert.match(html,/id="tm-recipe-library-page"/);
 assert.doesNotMatch(html,/Biblioteca de receitas <small>Em breve<\/small>/);
 assert.match(html,/id="tm-menu-recipes-page"[^>]* hidden/);
});

test("only one existing dish editor is mounted, outside individual planning",()=>{
 for(const id of ["dish-search","dish-category-filter","dish-editor-list","dish-add-toggle","dish-add-panel","dish-add-cancel","create-dish","new-dish-category","new-dish-photo","dish-new-feedback"]){
  assert.equal(html.split('id="'+id+'"').length-1,1,id);
 }
 const start=html.indexOf('id="tm-menu-recipes-page"');
 const end=html.indexOf('id="tm-admin-legacy"',start);
 assert.ok(start>0&&end>start);
 const library=html.slice(start,end);
 assert.match(library,/id="dish-editor-list"/);
 assert.match(library,/id="dish-category-filter"/);
 assert.match(library,/id="dish-add-toggle"/);
 assert.match(library,/id="dish-add-panel"[^>]*hidden/);
 assert.doesNotMatch(library,/id="dish-library-count"/);
 assert.doesNotMatch(library,/Exportar ZIP|Todos os pratos|<h3>Biblioteca de pratos<\/h3>/);
 assert.doesNotMatch(library,/id="dish-catalog-import"|id="dish-catalog-file"/);
 const menuStart=html.indexOf('id="menus-panel"');
 const menuEnd=html.indexOf('id="matrix"',menuStart);
 assert.ok(menuStart>0&&menuEnd>menuStart);
 assert.doesNotMatch(html.slice(menuStart,menuEnd),/class="menu-library-card"/);
 assert.match(html.slice(menuStart,menuEnd),/id="menu-grid"/);
});

test("navigation loads dishes without requiring a selected player",()=>{
 assert.match(dashboard,/function openMenusRecipes\(\)/);
 assert.match(dashboard,/function openMenusRecipes\(\)\{[\s\S]*?navActive\(foodLibraryBtn\);[\s\S]*?recipesPage\.hidden=false;[\s\S]*?recipeLibraryPage\.hidden=true;/);
 assert.match(dashboard,/dishesBtn\.setAttribute\("aria-current","page"\)/);
 assert.match(dashboard,/window\.tmLoadDishLibrary\(\)\.catch/);
 assert.match(admin,/async function loadDishLibrary\(\)/);
 assert.match(admin,/window\.tmLoadDishLibrary=loadDishLibrary/);
 assert.match(admin,/request\("\/api\/v2\/dishes"\)/);
 assert.match(admin,/await loadDishLibrary\(\)/);
 assert.match(admin,/dish-library-table/);
 assert.match(admin,/function refreshDishTableCategories\(\)/);
 assert.doesNotMatch(admin,/\$\("dish-catalog-import"\)\.addEventListener/);
});

test("published plans and player-facing endpoints are not touched in navigation step",()=>{
 const nav=html.match(/<nav class="calendar-panel" id="backoffice-nav"[^>]*>([\s\S]*?)<\/nav>/);
 assert.ok(nav);
 const tabs=[...nav[1].matchAll(/data-view="([^"]+)"/g)].map(v=>v[1]);
 assert.deepEqual(tabs,["calendar","supplements","matrix","menus","consumption","forms"]);
 assert.match(admin,/function showBackofficeView\(view\)/);
 assert.match(css,/#tm-menu-recipes-page/);
 assert.match(css,/html\[data-admin-theme="light"\]/);
});

test("dish add panel toggles from the table toolbar and rows are aligned left",()=>{
 const page=html.slice(html.indexOf('id="tm-menu-recipes-page"'),html.indexOf('id="tm-admin-legacy"'));
 assert.ok(page.indexOf('id="dish-search"')<page.indexOf('id="dish-add-panel"'));
 assert.ok(page.indexOf('id="dish-category-filter"')<page.indexOf('id="dish-add-panel"'));
 assert.match(admin,/function setDishAddPanel\(open\)/);
 assert.match(admin,/setDishAddPanel\(\$\("dish-add-panel"\)\.hidden\)/);
 assert.match(admin,/setDishAddPanel\(false\)/);
 assert.match(css,/\.dish-library-table th,#tm-menu-recipes-page \.dish-library-table td\{text-align:left!important\}/);
});

test("recipe library switches independently from dish catalogue and Planning",()=>{
 assert.match(dashboard,/function openRecipeLibrary\(\)/);
 assert.match(dashboard,/recipesPage\.hidden=true/);
 assert.match(dashboard,/recipeLibraryPage\.hidden=false/);
 assert.match(dashboard,/window\.tmLoadRecipeLibrary\(\)/);
 assert.match(dashboard,/recipeLibraryBtn\.addEventListener\("click",openRecipeLibrary\)/);
 assert.match(html,/admin-recipes\.js\?v=\d+/);
 assert.match(html,/admin-recipes\.css\?v=\d+/);
});

test("menu chooser submits stable dish IDs while preserving legacy labels",()=>{
 const backend=fs.readFileSync("app.py","utf8");
 const model=fs.readFileSync("microcycles_v2.py","utf8");
 assert.match(admin,/function resolveAdminMenuDish\(existing,library\)/);
 assert.match(admin,/if\(existing\.dish_id\)return library\.find\(item=>item\.id===existing\.dish_id\)/);
 assert.match(admin,/const matches=library\.filter\(item=>item\.name_pt===existing\.value\)/);
 assert.match(admin,/matches\.length===1\?matches\[0\]:null/);
 assert.match(admin,/kind\.value==="dish"\?\{dish_id:selectedDish\.id\}/);
 assert.match(admin,/resolveAdminMenuDish\(menu,dishes\.dishes\)/);
 assert.match(backend,/microcycles_v2\.resolve_menu_dish\(c,kind,value,dish_id\)/);
 assert.match(backend,/microcycles_v2\.menu_dish_id_audit\(c\)/);
 assert.match(backend,/body\.get\('dish_id'\)/);
 assert.match(backend,/m\.dish_id=d\.id/);
 assert.match(backend,/m\.dish_id IS NULL AND m\.value=d\.name_pt/);
 assert.match(model,/def menu_dish_id_audit\(c\):/);
 assert.match(model,/CREATE INDEX IF NOT EXISTS v2_weekly_menus_dish_id_idx/);
});

test("dish recipe association has a searchable, independent, admin-only editor",()=>{
 const model=fs.readFileSync("recipe_library_v2.py","utf8");
 const backend=fs.readFileSync("app.py","utf8");
 const recipes=fs.readFileSync("static/admin-recipes.js","utf8");
 const style=fs.readFileSync("static/admin-microcycles.css","utf8");
 assert.match(admin,/let dishRecipeChoices=\[\],dishRecipeLinks=\{\}/);
 assert.match(admin,/request\("\/api\/v2\/dishes\/recipe-links"\)/);
 assert.match(admin,/request\("\/api\/v2\/recipes"\)/);
 assert.match(admin,/dishRecipeLinks\[dish\.id\]/);
 assert.match(admin,/associationSearch\.addEventListener\("input",renderAssociationSuggestions\)/);
 assert.match(admin,/associationSearch\.setAttribute\("role","combobox"\)/);
 assert.match(admin,/associationSuggestions\.setAttribute\("role","listbox"\)/);
 assert.match(admin,/const selectAssociation=async item=>/);
 assert.match(admin,/await persistAssociation\(item\.id\)/);
 assert.match(admin,/remove\.addEventListener\("click",\(\)=>persistAssociation\(item\.recipe_id,"DELETE"\)\)/);
 assert.doesNotMatch(admin,/saveAssociation\.textContent="Guardar associação"/);
 assert.doesNotMatch(admin,/associationPicker\.setAttribute/);
 assert.match(admin,/request\("\/api\/v2\/dishes\/recipe-link-item",\{method,/);
 assert.match(admin,/dish_id:dish\.id,recipe_id:recipeId/);
 assert.match(admin,/if\(savingAssociation\)return/);
 assert.match(admin,/associationList\.replaceChildren\(\)/);
 assert.match(admin,/associationSearch\.addEventListener\("keydown",event=>/);
 assert.match(admin,/window\.tmOpenAdminDishRecipe\(item\.recipe_id\)/);
 assert.match(recipes,/window\.tmOpenAdminDishRecipe=async id=>/);
 assert.match(recipes,/window\.tmOpenAdminRecipeLibrary\(\);\s*await openReadRecipe\(id\)/);
 assert.doesNotMatch(recipes,/await window\.tmOpenAdminRecipeLibrary\(\)/);
 assert.match(recipes,/panel\.hidden=false;\s*syncRecipePopup\(\);\s*panel\.scrollTop=0;\s*panel\.focus\(\{preventScroll:true\}\)/);
 assert.match(recipes,/const response=await request\("\/api\/v2\/recipes\/"\+encodeURIComponent\(id\)\)/);
 assert.match(recipes,/\$\("recipe-reader-content"\)\.replaceChildren\(\)/);
 assert.match(dashboard,/return loadPromise;/);
 assert.match(model,/def link_dish_recipe\(c, dish_id, recipe_id\):/);
 assert.match(model,/def list_dish_recipe_links\(c\):/);
 assert.match(model,/if _dish_has_recipe_link\(c, recipe_id\):/);
 assert.match(backend,/path == '\/api\/v2\/dishes\/recipe-links'/);
 assert.match(backend,/path == '\/api\/v2\/dishes\/recipe-link'/);
 assert.match(backend,/admin\(user\)/);
 assert.match(backend,/path\.startswith\('\/api\/v2\/dishes\/recipe-link'\)/);
 assert.match(css,/\.dish-recipe-association\{/);
 assert.match(css,/html\[data-admin-theme="light"\] #tm-menu-recipes-page \.dish-recipe-association/);
 assert.match(html,/admin-recipes\.js\?v=\d+/);
 assert.match(html,/admin-dashboard\.js\?v=\d+/);
 assert.match(html,/admin-microcycles\.js\?v=\d+/);
 assert.match(html,/admin-microcycles\.css\?v=\d+/);
});

test("linked dish recipes render individual icon-action cards",()=>{
 assert.match(admin,/associationHeading\.textContent="Associar receita"/);
 assert.match(admin,/associationList\.replaceChildren\(\)/);
 assert.match(admin,/dish-recipe-card-buttons/);
 assert.match(admin,/aria-label","Ver receita: "/);
 assert.match(admin,/aria-label","Desassociar receita: "/);
 assert.match(css,/\.dish-recipe-card-name/);
 assert.match(css,/\.dish-recipe-card-buttons/);
});

test("dish table recipe badge reflects multi-recipe links without opening editor",()=>{
 assert.match(admin,/const linkedCount=associated\?\.recipes\?\.length\|\|0/);
 assert.match(admin,/const hasRecipe=linkedCount>0\|\|Boolean\(associated\?\.recipe_id\)/);
 assert.match(admin,/linkedCount>1\?linkedCount\+" receitas associadas":"Receita associada"/);
 assert.match(admin,/rowTag\.textContent=linked\.length\?/);
});
