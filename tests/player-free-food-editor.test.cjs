"use strict";
const test=require("node:test"),assert=require("node:assert/strict"),fs=require("node:fs"),vm=require("node:vm");
const src=fs.readFileSync("static/jogador-v2.js","utf8");
const start=src.indexOf("function freeFoodLogPayload("),end=src.indexOf("async function openConsumptionEditor(",start);
assert.ok(start>=0&&end>start);
const ctx=vm.createContext({});vm.runInContext(src.slice(start,end),ctx);
const json=x=>JSON.parse(JSON.stringify(x));
test("Free editor sends only explicitly selected library food IDs and grams",()=>{
 const p=ctx.freeFoodLogPayload("2026-12-25","lunch",[{id:"rice",grams:150,consumed:true,kcal:999},{id:"fruit",grams:100,consumed:false}]);
 assert.deepEqual(json(p),{free_meal:true,date:"2026-12-25",meal:"lunch",status:"partial",consumed_color:"free",additional:[{id:"rice",grams:150}]});
});
test("empty or invalid food log is not confirmation or zero intake",()=>{
 for(const entries of [[],[{id:"rice",grams:0}],[{id:"rice",grams:-1}],[{id:"rice",grams:NaN}],[{id:"rice",grams:100,consumed:false}]])assert.equal(ctx.freeFoodLogPayload("2026-12-25","lunch",entries),null);
});
test("reopening restores actual Free foods only, not the estimate or another plan",()=>{
 const food={id:"rice",grams:150,additional:true};
 for(const record of [{status:"all",prescription:{origin:"free_estimate_confirmed",color:"free"},consumed_foods:[food]},{status:"partial",prescription:{color:"blue"},consumed_foods:[food]}])assert.deepEqual(json(ctx.freeFoodLogPrevious(record)),[]);
 assert.deepEqual(json(ctx.freeFoodLogPrevious({status:"partial",prescription:{origin:"free_actual",color:"free"},consumed_foods:[food]})),[food]);
});
test("preview and save use the same Free payload, never synthetic option edits",()=>{
 assert.equal((src.match(/const body=freeEditor\?freeFoodLogPayload\(mealDate,mealKey,additional\)/g)||[]).length,2);
 assert.match(src,/if\(!freeEditor&&body.status==='partial'\)body.edits=/);
 assert.match(src,/if\(!freeEditor&&body.status==='partial'\)body.additional=/);
});
