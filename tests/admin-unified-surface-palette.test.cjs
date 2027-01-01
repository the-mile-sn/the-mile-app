const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const css = fs.readFileSync("static/admin-surface-palette.css","utf8");
const html = ["admin-microcycles.html","create-plan.html","food-library.html"]
 .map(p=>fs.readFileSync("static/"+p,"utf8"));
// Sombras só em elementos que flutuam (janelas, listas, menus, barras fixas, botão do interruptor);
// cartões e secções continuam sem sombra.
const floatingOnly=css=>{
 const rules=css.match(/[^{}]*\{[^{}]*box-shadow:\s*0\s+\d[^{}]*\}/g)||[];
 return rules.filter(rule=>!/position:\s*(?:fixed|absolute|sticky)|dialog|popup|menu|tooltip|toast|sheet|panel|dropdown|option|listbox|tm-select|results|list|actions|datepop|tm-switch/i.test(rule));
};
const extract=(name,theme)=>{
 const start = theme === "light" ? css.indexOf('html[data-admin-theme="light"]{') :
   css.indexOf(':root,html[data-admin-theme="dark"]{');
 assert.ok(start >= 0);
 const until = css.indexOf("}",start);
 const block=css.slice(start,until);
 const line=block.split("\n").find(line=>line.trim().startsWith(name+":"));
 assert.ok(line, "Missing token "+name+" for "+theme);
 return line.trim().split(":")[1].replace(";","").trim();
};
test("same four-level colour hierarchy exists in light and dark themes",()=>{
 for(const [key,light,dark] of [
  // Paleta da marca (dez. 2026): cinzentos neutros.
  ["--tm-ui-bg","#f5f5f7","#141416"],
  ["--tm-ui-card","#fff","#1e1e20"],
  ["--tm-ui-subcard","#ededef","#27272a"],
  ["--tm-ui-search","#e2e2e5","#333333"],
  ["--tm-ui-hover","#d9d9dc","#3a3a3d"]
 ]) {
  assert.equal(extract(key,"light"),light);
  assert.equal(extract(key,"dark"),dark);
 }
});
test("all three Backoffice entrypoints load palette last",()=>{
 for(const [i,doc] of html.entries()){
  assert.match(doc,i===0?/admin-surface-palette\.css\?v=\d+/:/admin-surface-palette\.css\?v=\d+/);
  const head=doc.slice(0,doc.indexOf("</head>"));
  assert.ok(head.lastIndexOf("admin-surface-palette.css")>head.lastIndexOf("tm-design-system.css"));
 }
});
test("palette targets dashboard, profiles, plans, libraries, forms and menus",()=>{
 for(const selector of [
 "#tm-dashboard .tm-db-panel",
 "#tm-players-page .tm-players-list-surface .tm-players-table-scroll",
 "#tm-players-page .tm-player-permission-row:not(.is-enabled)",
 ".tm-clinical-search-wrap input",
 "#tm-admin-legacy .tm-planning-unified-header",
 "#menus-panel .menu-day-card",
 "#tm-menu-recipes-page .menu-create-section",
 "#tm-recipe-library-page",
 "#tm-food-library-page .tm-portion-card",
 "#tm-plan-page",
 ".tm-library-layout .shell",
 "#tm-admin-settings #tm-settings-appearance",
 "#admin-account-panel",
 "#scenario-editor .scenario-day-group",
 "#consumption-panel .tm-consumption-card"
 ]) assert.ok(css.includes(selector),"Missing area "+selector);
});
test("semantic outlines and focus remain, and no artificial shadows are added",()=>{
 assert.ok(css.includes("legacy-copy"));
 assert.ok(css.includes("calendar-day"));
 assert.ok(css.includes(".has-photo"));
 assert.ok(css.includes(".tm-monitoring-target"));
 assert.ok(css.includes(":focus-visible"));
 assert.ok(css.includes("box-shadow:none!important"));
 assert.deepEqual(floatingOnly(css), []);
 assert.doesNotMatch(css, /\.calendar-day\s*\{[^}]*background:/);
});
test("iPhone filters remain at least 16px and no separate responsive palette exists",()=>{
 assert.match(css, /@media\(max-width:830px\)/);
 assert.match(css, /font-size:16px!important/);
 assert.ok(css.includes("--tm-ui-card"));
});

test("new stylesheet is served on admin and protected from player deployment",()=>{
 const app=fs.readFileSync("app.py","utf8");
 assert.match(app,/['"]\/admin-surface-palette\.css['"]\s*:\s*['"]admin-surface-palette\.css['"]/);
 assert.match(app,/if SITE_ROLE == 'player':/);
 const guarded=app.slice(app.indexOf("if SITE_ROLE == 'player':"),app.indexOf("elif SITE_ROLE == 'admin':"));
 assert.match(guarded,/\/admin-surface-palette\.css/);
});
