"use strict";
const test=require("node:test"),assert=require("node:assert/strict"),fs=require("node:fs"),vm=require("node:vm");
const src=fs.readFileSync("static/admin-consumption.js","utf8");
const ctx=vm.createContext({keys:[["kcal"],["protein_g"],["carbs_g"],["fat_g"]],numeric:v=>typeof v==="number"&&Number.isFinite(v)?v:null});
const start=src.indexOf(" function values(n,"),end=src.indexOf(" function exactPlan(",start);
assert.ok(start>=0&&end>start);
vm.runInContext(src.slice(start,end),ctx);
const ordinary={status:"all",nutrition:{kcal:400,protein_g:25,carbs_g:50,fat_g:10}};
const estimated={status:"all",prescription:{origin:"free_estimate_confirmed"},nutrition:{kcal:1200,protein_g:50,carbs_g:null,fat_g:null}};
test("confirmed estimate contributes energy and known macros, not zero for unknowns",()=>{
 assert.deepEqual(JSON.parse(JSON.stringify(ctx.recordedTotals([ordinary,estimated]))),{kcal:1600,protein_g:75,carbs_g:null,fat_g:null});
 assert.deepEqual(JSON.parse(JSON.stringify(ctx.recordedTotals([estimated,ordinary]))),{kcal:1600,protein_g:75,carbs_g:null,fat_g:null});
});
test("ordinary records retain the previous strict validation",()=>{
 assert.equal(ctx.recordedValues({...ordinary,nutrition:estimated.nutrition}),null);
 assert.deepEqual(JSON.parse(JSON.stringify(ctx.recordedTotals([ordinary]))),ordinary.nutrition);
});
test("estimated records have a distinct label and do not render reference foods",()=>{
 assert.match(src,/const status=estimated\?"Estimativa confirmada"/);
 assert.match(src,/estimated\?'<p class="tm-record-detail-note">Estimativa nutricional confirmada pelo jogador/);
});
