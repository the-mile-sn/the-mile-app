"use strict";
const test=require("node:test"),assert=require("node:assert/strict"),fs=require("node:fs"),vm=require("node:vm");
const src=fs.readFileSync("static/jogador-v2.js","utf8");
const get=(a,b)=>{const start=src.indexOf(a),end=src.indexOf(b,start);assert.ok(start>=0&&end>start);return src.slice(start,end)};
const ctx=vm.createContext({SCENARIO_NUTRITION_KEYS:["kcal","protein_g","carbs_g","fat_g"]});
vm.runInContext(get("function average(","const periTimingLabels=")+get("function nutritionPreviewParity(","function appendFreeMealContent(")+get("function summarizeWeekNutrition(","function weeklySummary("),ctx);
const base={kcal:400,protein_g:25,carbs_g:50,fat_g:10};
test("Geral and Livre simulation includes hidden planned nutrition exactly once",()=>{
 const mixed=ctx.previewNutritionForColors({date:"2026-12-25"},{breakfast:"general",lunch:"free"},{general:{breakfast:[{totals:base}]}},[],["breakfast","lunch"],{lunch:{show_nutrition:false,nutrition:{kcal:1200,protein_g:50,carbs_g:null,fat_g:null}}});
 assert.equal(mixed.kcal,1600);assert.equal(mixed.protein_g,75);assert.ok(Number.isNaN(mixed.carbs_g));
 const parity=ctx.nutritionPreviewParity(mixed,{complete:true,totals:{kcal:1600,protein_g:75,carbs_g:null,fat_g:null}});
 assert.equal(parity.matches,true);assert.equal(parity.differences.carbs_g,null);
 assert.equal(ctx.nutritionPreviewParity(mixed,{complete:true,totals:{kcal:1600,protein_g:75,carbs_g:0,fat_g:null}}),null);
 assert.equal(ctx.previewNutritionForColors({date:"2026-12-25"},{lunch:"free"},{},[],["lunch"],{}),null);
});
test("weekly averages preserve known energy and protein; unknown macros stay unknown",()=>{
 const dates=Array.from({length:7},(_,i)=>"2026-12-"+(21+i)),totals=dates.map(()=>({...base}));
 totals[3]={kcal:1600,protein_g:75,carbs_g:NaN,fat_g:NaN};
 const weights=Object.fromEntries(dates.map(date=>[date,{weight_kg:80}]));
 const result=ctx.summarizeWeekNutrition(dates,totals,weights);
 assert.equal(result.complete,true);assert.equal(result.means.kcal,4000/7);assert.equal(result.means.protein_g,225/7);
 assert.ok(Number.isNaN(result.means.carbs_g));assert.ok(Number.isNaN(result.perKg.fat_g));assert.equal(result.perKg.kcal,50/7);
 totals[3]=null;assert.equal(ctx.summarizeWeekNutrition(dates,totals,weights).complete,false);
 totals[3]={...base,carbs_g:null};assert.equal(ctx.summarizeWeekNutrition(dates,totals,weights).complete,false);
});
test("ordinary full week preserves existing mean and reference-weight rule",()=>{
 const dates=Array.from({length:7},(_,i)=>"2026-12-"+(21+i)),totals=dates.map(()=>({...base}));
 const result=ctx.summarizeWeekNutrition(dates,totals,{});
 assert.equal(result.complete,true);assert.equal(result.means.kcal,400);assert.equal(result.hasAllReferenceWeights,false);
});

test("scenario preview uses the same dated options and estimates as calendar",()=>{
 const value=kcal=>({nutrition:{kcal,protein_g:50,carbs_g:null,fat_g:null}});
 const option=kcal=>({totals:{...base,kcal}});
 const plans={general:{breakfast:[option(9999)]},blue:{lunch:[option(400)]}};
 const free={lunch:value(9999)};
 const dated={"2026-12-24":{general_options:{},free_meals:{}},
  "2026-12-25":{general_options:{breakfast:[option(300)]},free_meals:{lunch:value(1200)}},
  "2026-12-26":{general_options:{breakfast:[option(500)]},free_meals:{lunch:value(1500)}}};
 const calc=(date,colors)=>ctx.previewNutritionForColors({date},colors,plans,[],["breakfast","lunch"],free,dated);
 const mixed={breakfast:"general",lunch:"free"};
 assert.equal(calc("2026-12-24",mixed),null);
 assert.equal(calc("2026-12-23",mixed),null);
 assert.equal(calc("2026-12-25",mixed).kcal,1500);
 assert.equal(calc("2026-12-26",mixed).kcal,2000);
 assert.ok(Number.isNaN(calc("2026-12-25",mixed).carbs_g));
 assert.equal(calc("2026-12-25",{breakfast:"general",lunch:"blue"}).kcal,700);
 assert.equal(plans.general.breakfast[0].totals.kcal,9999);
});
