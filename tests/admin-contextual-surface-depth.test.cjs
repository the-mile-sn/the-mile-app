const test=require("node:test");
const assert=require("node:assert/strict");
const fs=require("node:fs");
const css=fs.readFileSync("static/admin-surface-palette.css","utf8");
const guide=fs.readFileSync("docs/GUIA_VISUAL_BACKOFFICE.md","utf8");
const html=["admin-microcycles.html","create-plan.html","food-library.html"].map(path=>fs.readFileSync("static/"+path,"utf8"));
const context=css.slice(css.lastIndexOf("/* ================================================================\n   CONTEXTUAL SURFACE DEPTH"));
// Regras que usam as superfícies de campo (só estas contam para «sem contornos nem sombras»).
const fieldRules=[...context.matchAll(/[^{}]*\{[^{}]*--tm-ui-field-on-[^{}]*\}/g)].map(m=>m[0]);
// Valores atuais depois da paleta da marca (dezembro 2026): cinzentos neutros em vez dos azulados.
test("three context-specific field surfaces for both themes",()=>{
 assert.match(context,/--tm-ui-field-on-page:#1e1e20/);
 assert.match(context,/--tm-ui-field-on-card:#27272a/);
 assert.match(context,/--tm-ui-field-on-subcard:#333333/);
 assert.match(context,/--tm-ui-field-on-page:#ffffff/);
 assert.match(context,/--tm-ui-field-on-card:#ededef/);
 assert.match(context,/--tm-ui-field-on-subcard:#e2e2e5/);
});
test("subcard fields are subtly blue, while card fields take subcard fill",()=>{
 assert.match(context,/#tm-food-library-page \.tm-portion-catalog-header \.tm-portion-filters/);
 assert.match(context,/#tm-plan-page #plan-entry \.plan-library-filters/);
 assert.match(context,/#tm-recipe-library-page \.recipe-library-toolbar/);
 assert.match(context,/#tm-players-page \.tm-players-list-surface \.tm-players-table thead/);
 assert.match(context,/#tm-food-library-page \.food-catalog-table \.food-filter-row/);
 assert.match(context,/#tm-recipe-library-page \.recipe-table-filter-row/);
 assert.match(context,/#menus-panel #profile-recipe-category-search/);
 assert.match(context,/background:var\(--tm-ui-field-on-page\)!important/);
 assert.match(context,/background:var\(--tm-ui-field-on-card\)!important/);
 assert.match(context,/background:var\(--tm-ui-field-on-subcard\)!important/);
});
test("no new outlines shadows or changed semantic selection states",()=>{
 assert.ok(fieldRules.length>10);
 for(const rule of fieldRules){
  assert.doesNotMatch(rule,/border\s*:\s*1px/,rule.slice(0,120));
  assert.doesNotMatch(rule,/box-shadow:\s*0\s+\d/,rule.slice(0,120));
 }
 // As superfícies de campo nunca mudam estados com significado (pendente, cor VP).
 for(const rule of fieldRules){
  assert.doesNotMatch(rule,/\.tm-db-general-pending\{/);
  assert.doesNotMatch(rule,/\.meal-vp\{/);
 }
 assert.match(context,/font-size:16px!important/);
});
test("docs and all entrypoints reflect the contextual design",()=>{
 assert.match(html[0],/admin-surface-palette\.css\?v=\d+/);
 for(const s of html.slice(1))assert.match(s,/admin-surface-palette\.css\?v=\d+/);
 // O guia foi consolidado a 17/11; a regra contextual detalhada ficou no arquivo histórico.
 const archive=fs.readFileSync("docs/historico/GUIA_VISUAL_BACKOFFICE_pre_consolidacao_2026-11-17.md","utf8");
 assert.match(guide,/### Superfícies \(design tokens\)/);
 assert.match(archive,/--tm-ui-field-on-page/);
 assert.match(archive,/--tm-ui-field-on-card/);
 assert.match(archive,/--tm-ui-field-on-subcard/);
});
