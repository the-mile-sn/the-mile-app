"use strict";
const test=require("node:test"),assert=require("node:assert/strict"),fs=require("node:fs"),vm=require("node:vm");
const src=fs.readFileSync("static/jogador-v2.js","utf8");
const start=src.indexOf("function recordedConsumptionTotals("),end=src.indexOf("function dayNutritionTotal(",start);
assert.ok(start>=0&&end>start);
const ctx=vm.createContext({});
vm.runInContext(src.slice(start,end),ctx);
const normal={status:"all",nutrition:{kcal:400,protein_g:25,carbs_g:50,fat_g:10}};
const estimate={status:"all",prescription:{origin:"free_estimate_confirmed"},nutrition:{kcal:1200,protein_g:50,carbs_g:null,fat_g:null}};
test("mixed day keeps energy, known protein and unknown macros in both orders",()=>{
 for(const rows of [[normal,estimate],[estimate,normal]]){
  const result=ctx.recordedConsumptionTotals(rows);
  assert.equal(result.kcal,1600);assert.equal(result.protein_g,75);assert.ok(Number.isNaN(result.carbs_g));assert.ok(Number.isNaN(result.fat_g));
 }
});
test("ordinary consumption and explicit skip keep their previous values",()=>{
 const skip={status:"none",nutrition:{kcal:0,protein_g:0,carbs_g:0,fat_g:0}};
 assert.deepEqual(JSON.parse(JSON.stringify(ctx.recordedConsumptionTotals([normal,skip]))),normal.nutrition);
});
test("unknown progress cannot create a NaN SVG offset",()=>{
 assert.match(src,/const known=Number.isFinite\(total\[key\]\)&&Number.isFinite\(actual\[key\]\)/);
 assert.match(src,/\.\.\.\(known\?\[\[color,true\]\]:\[\]\)/);
});
