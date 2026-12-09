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

test("weekly cards show muted meal labels and visible nutritional color squares",()=>{
 assert.match(js,/button\.dataset\.color=color\|\|"none"/);
 assert.match(js,/mealHeader\.append\(mealHeading,colorBadge\)/);
 assert.match(css,/\.tm-menu-week-meal-label\{[\s\S]*?color:var\(--tm-ui-muted\)!important/);
 assert.match(css,/\.tm-menu-week-color-badge\{[\s\S]*?width:19px;height:19px/);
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
