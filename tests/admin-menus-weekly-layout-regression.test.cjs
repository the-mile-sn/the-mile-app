"use strict";
const test=require("node:test"),assert=require("node:assert/strict"),fs=require("node:fs");
const js=fs.readFileSync("static/admin-microcycles.js","utf8");
const css=fs.readFileSync("static/admin-surface-palette.css","utf8");
const html=fs.readFileSync("static/admin-microcycles.html","utf8");

test("weekly overview has seven columns and equal-height lunch and dinner rows",()=>{
 assert.match(css,/\.tm-menu-week-table\{[\s\S]*?grid-template-columns:repeat\(7,minmax\(0,1fr\)\)!important/);
 assert.match(css,/grid-template-rows:auto repeat\(2,minmax\(265px,1fr\)\)!important/);
 assert.match(css,/\.tm-menu-week-table :is\(thead,tbody,tr\)\{\s*display:contents!important/);
 assert.match(css,/\.tm-menu-week-cell\{[\s\S]*?height:100%!important/);
 assert.match(css,/\.tm-menu-week-name>span:last-child\{\s*display:block;overflow-wrap:anywhere;white-space:normal/);
});

test("weekly cards use nutritional surface colors, without redundant squares",()=>{
 assert.match(js,/button\.dataset\.color=color\|\|"none"/);
 assert.match(js,/mealHeader\.append\(mealHeading\);button\.append\(mealHeader\)/);
 assert.doesNotMatch(js,/colorBadge\.className="tm-menu-week-color-badge"/);
 const visual=fs.readFileSync("static/admin-microcycles.css","utf8");
 assert.match(visual,/#menus-panel :is\(\.tm-menu-read-card,\.tm-menu-week-cell\)\[data-color="blue"\]\{--tm-menu-read-bg:#CEE6FF/);
 assert.match(visual,/#menu-weekly \.tm-menu-week-cell\{\s*background:var\(--tm-menu-read-bg/);
 assert.doesNotMatch(js,/dot\.className="tm-menu-week-dot"/);
 assert.match(js,/button\.classList\.add\("tm-menu-week-no-photo"\)/);
 assert.doesNotMatch(js,/className="tm-menu-week-placeholder"/);
 assert.match(css,/padding:19px 17px 21px!important/);
 assert.match(css,/\.tm-menu-week-cell\.tm-menu-week-no-photo\{/);
});

test("Daily and weekly menus share one selector, not permanent editing fields",()=>{
 assert.match(js,/line\.className="menu-meal-card tm-menu-read-card"/);
 assert.match(js,/edit\.addEventListener\("click",\(\)=>openMenuPicker\(date,meal\)\)/);
 assert.match(js,/button\.addEventListener\("click",\(\)=>openMenuPicker\(d\.date,meal\)\)/);
 assert.equal(html.split('id="menu-picker"').length-1,1);
 assert.match(html,/id="menu-picker-query"/);
 assert.match(html,/id="menu-picker-category"/);
 assert.match(html,/data-kind="dish"/);
 assert.match(html,/data-kind="category"/);
 assert.match(html,/data-kind="text"/);
 assert.match(js,/\/menus\/dish-usage\?before=/);
 assert.match(js,/Também selecionado/);
 assert.match(js,/\?thumb=1&menu=1/);
 const modal=fs.readFileSync("static/admin-microcycles.css","utf8");
 assert.match(modal,/#menu-picker-results\{[^}]*overflow:auto/);
 assert.match(modal,/@media\(max-width:680px\)\{[\s\S]*?inset:auto 0 0/);
});

test("week and day assets are cache-bumped",()=>{
 assert.match(html,/admin-microcycles\.js\?v=\d+/);
 assert.match(html,/admin-surface-palette\.css\?v=\d+/);
 assert.doesNotThrow(()=>new Function(js));
});

test("daily cards are flat and images stay complete in both views",()=>{
 const visual=fs.readFileSync("static/admin-microcycles.css","utf8");
 assert.match(visual,/#menu-grid>\.menu-day-card\{\s*background:transparent!important;[^}]*padding:0!important/);
 assert.match(js,/heading\.append\(label\);line\.append\(heading\)/);
 assert.match(visual,/#menu-grid \.tm-menu-read-content>img\{\s*width:112px!important;height:112px!important;object-fit:contain!important/);
 assert.match(visual,/#menu-weekly \.tm-menu-week-cell>img\{\s*height:116px!important;[^}]*object-fit:contain!important/);
 assert.match(visual,/#menu-grid \.tm-menu-read-content>img\{width:88px!important;height:88px!important\}/);
});
test("dish selector rows grow with their content instead of overlapping",()=>{
 const visual=fs.readFileSync("static/admin-microcycles.css","utf8");
 assert.match(visual,/#menu-picker-results\{[^}]*grid-auto-rows:max-content;[^}]*min-height:0/);
 assert.match(visual,/#menu-picker-results\[data-kind="dish"\]>\.tm-menu-picker-option\{[^}]*height:auto!important;min-height:100px!important;max-height:none!important/);
 assert.match(visual,/#menu-picker \.tm-menu-picker-option>img\{\s*display:block;[^}]*object-fit:contain!important/);
 assert.match(visual,/width:min\(720px,calc\(100vw - 32px\)\)/);
 assert.match(visual,/#menu-picker \.tm-menu-picker-option :is\(strong,small\)\{[^}]*white-space:normal!important/);
 assert.match(visual,/#menu-picker #menu-picker-color\{[^}]*width:12px!important;[^}]*border-radius:50%!important/);
});
