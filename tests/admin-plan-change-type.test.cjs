// 01/12/2026: «Alterar tipo de plano» no ⋯ da lista de Planos e seta «‹ Planos» sempre visível dentro de um plano.
const test=require("node:test");
const assert=require("node:assert/strict");
const fs=require("node:fs");
const path=require("node:path");
const read=f=>fs.readFileSync(path.join(__dirname,"..","static",f),"utf8");
const js=read("create-plan.js"),dash=read("admin-dashboard.js"),css=read("create-plan-editor.css");

test("plan list menu offers «Alterar tipo de plano»",()=>{
 assert.match(js,/data-change-type-id="'\+esc\(x\.draft\.id\)\+'"/);
 assert.match(js,/<span>Alterar tipo de plano<\/span>/);
 assert.match(js,/function openChangeTypeSheet\(id\)/);
});

test("changing type saves the same plan and republishes when it was published",()=>{
 const body=js.slice(js.indexOf("function openChangeTypeSheet("),js.indexOf("/* Whole desktop rows"));
 assert.match(body,/plan_type:type/);
 assert.match(body,/"\/api\/v2\/food-plan-drafts",\{method:"POST"/);
 assert.match(body,/if\(published\)\{/);
 assert.match(body,/\/publish"/);
 assert.match(body,/já existe/);
 assert.match(body,/plan_type_exists/);
});

test("sheet styles also apply on the plan list",()=>{
 assert.match(css,/#plan-entry \.plan-popup-layer\{/);
 assert.match(css,/html\[data-admin-theme="light"\] #plan-entry \.plan-popup\{/);
});

test("inside a plan the upper «‹ Planos» is always shown",()=>{
 assert.match(dash,/if\(detailed&&dashboardReturn\)dashboardReturn\.hidden=false;/);
});
