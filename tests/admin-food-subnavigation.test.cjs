"use strict";
const {test}=require("node:test");
const assert=require("node:assert/strict");
const fs=require("node:fs");
const nav=fs.readFileSync("static/admin-nav-shell.js","utf8");
const mobile=fs.readFileSync("static/admin-mobile-nav.js","utf8");
const admin=fs.readFileSync("static/admin-dashboard.js","utf8");
const visual=fs.readFileSync("static/visual-portions.js","utf8");
const html=fs.readFileSync("static/admin-microcycles.html","utf8");
const css=fs.readFileSync("static/admin-microcycles.css","utf8");
const visualCss=fs.readFileSync("static/visual-portions.css","utf8");
test("food library has three submenu destinations",()=>{
 for(const name of ["tm-admin-food-subnav","tm-admin-nav-foods","tm-admin-nav-visual-portions","tm-admin-nav-nutrition-supplements"])assert.ok(nav.includes(name));
 assert.ok(nav.includes('"foods","visual-portions","nutrition-supplements"'));
 // (dez. 2026) No telemóvel a Biblioteca abre pela barra de baixo; o submenu expansível antigo saiu.
 assert.ok(admin.includes('foodPortionsBtn.addEventListener("click",()=>openFoodLibrary("portions"))'));
 assert.ok(admin.includes('foodFoodsBtn.addEventListener("click",()=>openFoodLibrary("foods"))'));
 assert.ok(admin.includes('window.tmShowAdminFoodLibrarySection?.(selected)'));
 assert.ok(admin.includes('foodSupplementsBtn.addEventListener("click",()=>openFoodLibrary("supplements"))'));
});
test("portions catalogue stays functional without legacy switch and testing controls",()=>{
 assert.ok(!html.includes('class="tm-portion-tabs"'));
 assert.ok(html.includes('class="tm-portion-toolbar" hidden aria-hidden="true"'));
 assert.ok(html.includes('class="tm-portion-plan-preview" hidden aria-hidden="true"'));
 for(const name of ["tm-portion-file","tm-portion-preview-toggle","tm-portion-grid","tm-portion-search","tm-portion-category"])assert.ok(html.includes('id="'+name+'"'));
 assert.ok(visual.includes("window.tmShowAdminFoodLibrarySection=mode"));
 assert.ok(visual.includes('window.tmOpenAdminFoodLibrary("portions")'));
 assert.ok(visual.includes('"/api/v2/visual-portions/"'));
 assert.ok(visual.includes('toggle.addEventListener("click",async()=>'));
 assert.ok(html.includes('class="tm-portion-catalog-header"'));
 assert.ok(visualCss.includes(".tm-portion-catalog-header"));
 assert.ok(css.includes("#tm-admin-food-subnav"));
});
test("navigation assets use matching cache versions",()=>{
 for(const name of ["admin-nav-shell.js","admin-dashboard.js","admin-mobile-nav.js","visual-portions.js","admin-microcycles.css","visual-portions.css"])
  assert.match(html,new RegExp(name.replace(/\./g,"\\.")+"\\?v=\\d+"),name);
});
