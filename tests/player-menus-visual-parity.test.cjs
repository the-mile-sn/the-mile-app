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

test("Alterar menu (28/11): only category menus from today onwards open the category sheet",()=>{
 const fragment=js.slice(js.indexOf("async function menusView()"),js.indexOf("function menuWeekKicker("));
 assert.match(fragment,/const changeable=menu\?\.kind==="category"&&key>=todayKey;/);
 assert.match(fragment,/row\.onclick=\(\)=>openMenuCategorySheet\(\{menu,meal,tone,date:d,key\}\)/);
 assert.match(fragment,/if\(menu\?\.changed_by_player\)/);
 assert.match(js,/const PLAYER_MENU_CATEGORIES=\["Carne branca","Carne vermelha","Peixe magro","Peixe gordo","Livre","Pós-jogo","Mix"\];/);
 assert.match(js,/await api\("\/api\/v2\/player\/menus\/category",\{method:"PUT"/);
 assert.match(js,/local_date:iso\(new Date\(\)\)/);
 assert.match(js,/if\(path\.startsWith\("\/api\/v2\/player\/menus\?"\)\)overviewReadCache\.delete\(path\)/);
 assert.match(css,/\.consumption-sheet\.menu-change-sheet\{top:auto;/);
});
