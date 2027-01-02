"use strict";
const {test}=require("node:test");
const assert=require("node:assert/strict");
const fs=require("node:fs");
const html=fs.readFileSync("static/admin-microcycles.html","utf8");
const nav=fs.readFileSync("static/admin-nav-shell.js","utf8");
const dash=fs.readFileSync("static/admin-dashboard.js","utf8");
const js=fs.readFileSync("static/admin-equivalents.js","utf8");
const css=fs.readFileSync("static/admin-equivalents.css","utf8");
const profile=fs.readFileSync("static/admin-profile.js","utf8");
test("Biblioteca › Equivalentes is reachable from the library menu and by link",()=>{
 assert.ok(nav.includes('id=\\"tm-admin-nav-equivalents\\">Equivalentes</a>'));
 assert.ok(html.includes('id="tm-equivalents-page"'));
 assert.match(html,/admin-equivalents\.js\?v=\d+/);
 assert.match(html,/admin-equivalents\.css\?v=\d+/);
 assert.ok(dash.includes('window.tmOpenAdminEquivalents=openEquivalents'));
 assert.ok(dash.includes('"equivalents"'));
});
test("amount accepts a free value or a listed one; basis and defaults are separate controls",()=>{
 assert.ok(html.includes('list="eq-amount-list"'));
 for(const id of ["eq-basis","eq-default-acompanhamento","eq-default-consulta","eq-rows","eq-combos"])assert.ok(html.includes('id="'+id+'"'),id);
 assert.ok(js.includes('"/api/v2/equivalents?"'));
});
test("dish carbs are saved with the dish dialog and never by themselves",()=>{
 assert.ok(js.includes("async commit()"));
 assert.ok(!/tm-eq-save/.test(js));
 assert.ok(fs.readFileSync("static/admin-microcycles.js","utf8").includes("await (await carbsEditor).commit()"));
});
test("client experience card groups the app personalisation with an info tip each",()=>{
 assert.ok(profile.includes('card("tm-pf-experience", "Experiência na app")'));
 assert.ok(profile.includes('info($("tm-player-equivalents-title")'));
 assert.ok(!/border:\s*1px solid/.test(css.replace(/dashed/g,"")));
});
