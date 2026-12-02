"use strict";
const test=require("node:test");
const assert=require("node:assert/strict");
const fs=require("node:fs");
const css=fs.readFileSync("static/jogador-v2.css","utf8");
const recipeCss=fs.readFileSync("static/player-recipes.css","utf8");
const js=fs.readFileSync("static/jogador-v2.js","utf8");
const html=fs.readFileSync("static/jogador-v2.html","utf8");
const guide=fs.readFileSync("docs/GUIA_VISUAL_APP_JOGADORES.md","utf8");

test("Menus (28/11): no 7-day strip; ‹ Hoje › beside the title and past days folded",()=>{
 assert.doesNotMatch(html,/id="menu-week-strip"/);
 assert.match(html,/<div class="menus-week-nav" role="group" aria-label="Semana"><button type="button" id="menus-prev-week"/);
 assert.match(html,/<button type="button" id="menus-today" class="menus-today">Hoje<\/button>/);
 assert.match(js,/\$\("menus-today"\)\.classList\.toggle\("is-away",!isCurrentWeek\)/);
 assert.match(js,/if\(i<pastCount\)pastGroup\.append\(section\);else fragment\.append\(section\);/);
 assert.match(css,/#menus \.menus-today\.is-away\{background:#f3f3f5!important;color:#17171b!important\}/);
 assert.match(css,/#menus \.menu-week-day-head\{position:sticky;top:0;/);
 assert.match(css,/#player-panel #menus #menus-recipe-switch\{[^}]*margin-bottom:10px!important/s);
});

test("Menus week list (28/11): unassigned, category, dish and free text rows; dish rows open the dish page",()=>{
 const fragment=js.slice(js.indexOf("async function menusView()"),js.indexOf("function error(e)"));
 assert.match(fragment,/\(menu\?"":" is-unassigned"\)/);
 assert.match(fragment,/menu\?playerMenuCategoryLabel\(menu\):playerText\("Menu por atribuir","Menu not assigned"\)/);
 assert.match(js,/function playerMenuCategoryLabel\(menu\)/);
 assert.match(fragment,/if\(menu\?\.kind==="text"\)name\.classList\.add\("is-free-text"\)/);
 assert.match(fragment,/menu\?\.kind==="dish"\?/);
 assert.match(fragment,/row\.onclick=\(\)=>openMenuDishPage\(/);
 assert.match(fragment,/function openMenuDishPage\(/);
 assert.match(css,/#menus \.menu-week-row\{[^}]*min-height:76px!important/s);
 assert.match(css,/#menus \.menu-week-name\.is-free-text\{white-space:pre-line\}/);
 assert.match(css,/body\.menus-active:has\(#player-panel:not\(\[hidden\]\)\):has\(#recipe-header-back\[hidden\]\) \.player-top\{display:none!important\}/);
 assert.match(html,/<header class="menus-heading"><div class="menus-heading-text"><p id="menus-kicker" class="menus-kicker"><\/p><h2 class="menus-title">Menus<\/h2><\/div>/);
});

test("Recipes category geometry and title follow the approved visual guide",()=>{
 assert.match(recipeCss,/#menus \.recipe-item\{[^}]*min-height:86px/s);
 assert.match(recipeCss,/#menus \.recipe-item\{[^}]*--recipe-list-title-weight:var\(--mile-type-card-title,400\)/s);
 assert.match(recipeCss,/#menus \.recipe-item--category\{--recipe-list-title-weight:var\(--mile-type-medium,500\);\}/);
 assert.match(recipeCss,/#menus \.recipe-item-body strong\{font-size:16px;line-height:1\.35;font-weight:var\(--recipe-list-title-weight\);\}/);
 const recipeJS=fs.readFileSync("static/player-recipes.js","utf8");
 assert.match(recipeJS,/if\(small\)button\.classList\.add\("recipe-item--category"\)/);
 assert.match(recipeJS,/list\.append\(card\(r\.name,"",r\.has_photo\?r\.id:null/);
 assert.match(html,/jogador-v2\.css\?v=\d+/);
 assert.match(html,/player-recipes\.css\?v=\d+/);
 assert.match(html,/player-recipes\.js\?v=\d+/);
 assert.match(guide,/Menu por atribuir/);
 assert.match(guide,/listas de Receitas partilham agora/);
 assert.match(guide,/Receitas individuais — decisão 20\/11/);
});

test("Alterar menu (28/11): category and free-text menus from today onwards open the sheet",()=>{
 const fragment=js.slice(js.indexOf("async function menusView()"),js.indexOf("function menuWeekKicker("));
 assert.match(fragment,/row\.onclick=\(\)=>openMenuCategorySheet\(\{menu,meal,tone,date:d,key\}\)/);
 assert.match(fragment,/if\(menu\?\.changed_by_player\)/);
 assert.match(js,/const PLAYER_MENU_CATEGORIES=\["Carne branca","Carne vermelha","Peixe magro","Peixe gordo","Livre","Pós-jogo","Mix"\];/);
 assert.match(js,/await api\("\/api\/v2\/player\/menus\/category",\{method:"PUT"/);
 assert.match(js,/if\(path\.startsWith\("\/api\/v2\/player\/menus\?"\)\)overviewReadCache\.delete\(path\)/);
 assert.match(css,/\.consumption-sheet\.menu-change-sheet\{top:auto;/);
});

test("Menus (28/11): coloured cards with a photo or a Hugeicons category icon on the left",()=>{
 for(const [category,icon] of [["Carne branca","DrumstickIcon"],["Carne vermelha","BeefIcon"],["Peixe magro","FishSymbolIcon"],["Peixe gordo","FishIcon"],["Livre","VictoryFinger01Icon"],["Pós-jogo","FootballPitchIcon"],["Mix","ShuffleIcon"],["Estágio","Dish01Icon"]]){
  assert.ok(js.includes('"'+category+'":"'+icon+'"'),category);
 }
 for(const icon of ["DrumstickIcon","BeefIcon","FishSymbolIcon","FishIcon","VictoryFinger01Icon","ShuffleIcon","Dish01Icon","StatusIcon"])
  assert.ok(js.includes('hugeiconsOfficial["'+icon+'"]='),icon);
 assert.match(js,/const key=!menu\?"StatusIcon":/);
 assert.match(css,/#menus \.menu-week-row\{min-height:76px!important;padding:10px 14px!important;border-radius:13px!important;background:var\(--menu-bg\)!important\}/);
 assert.match(css,/#menus \.menu-week-thumb\{width:56px;height:56px;border-radius:12px;background:transparent\}/);
});

test("Alterar menu (28/11): free-text menus can change too, to a category or to the player's own text",()=>{
 assert.match(js,/textInput\.maxLength=200;/);
 assert.match(js,/\{menu_date:key,meal,kind:"text",value:textInput\.value\.trim\(\),local_date:iso\(new Date\(\)\)\}/);
 assert.match(js,/\{menu_date:key,meal,kind:"category",value:selected,local_date:iso\(new Date\(\)\)\}/);
 assert.match(css,/\.menu-change-sheet \.menu-change-text textarea\{/);
});

test("Adicionar menu (28/11): a meal with no menu, from today onwards, opens the same sheet to add one",()=>{
 assert.match(js,/const changeable=\(!menu\|\|menu\.kind==="category"\|\|menu\.kind==="text"\)&&key>=todayKey;/);
 // 29/11: both actions are the same pencil (Treino card icon); the sheet title says replace or add.
 assert.match(js,/hint\.className="menu-week-edit";hint\.setAttribute\("aria-hidden","true"\);\s*hint\.innerHTML=MENU_PENCIL_SVG;/);
 assert.match(js,/const titleText=\(adding\?playerText\("Adicionar ","Add "\):playerText\("Alterar ","Change "\)\)\+mealLabel;/);
 assert.match(js,/PLAYER_MENU_CATEGORIES\.includes\(selected\)&&!\(menu\.kind==="category"&&selected===menu\.value\)/);
});
