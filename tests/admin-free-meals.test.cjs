"use strict";
const test=require("node:test"),assert=require("node:assert/strict"),fs=require("node:fs"),vm=require("node:vm");
const js=fs.readFileSync("static/admin-microcycles.js","utf8");
const get=(a,b)=>{const start=js.indexOf(a),end=js.indexOf(b,start);assert.ok(start>=0&&end>start);return js.slice(start,end)};
test("unknown free meal macros do not become zero in the weekly average",()=>{
 const source=get("const liveSums={kcal:0","const relativeMeans={};");
 const liveEntries=Array.from({length:7},()=>({kcal:2000,protein_g:100,carbs_g:250,fat_g:50}));
 liveEntries[3].carbs_g=null;
 const result=vm.runInNewContext(source+"\naverage",{liveEntries,weeklyData:{days:liveEntries.map((_,i)=>({date:String(i)}))},weeklyChoices:{},effectiveLiveDayNutrition:(_date,row)=>row});
 assert.equal(result.kcal,2000);assert.equal(result.protein_g,100);assert.ok(Number.isNaN(result.carbs_g));assert.equal(result.fat_g,50);
});
test("free meals do not enter individual option selection counts",()=>{
 const source=get("function planningChoiceState(","function planningChoiceSummary(");
 const value=vm.runInNewContext(source+'\nplanningChoiceState("2026-12-25","lunch",{estimated:true,status:"ok",publication_state:"published"},{enabled:true},true,"free")');
 assert.equal(value,null);
});

test("pending colour preview uses the effective version of the selected date",()=>{
 const source=get("function calendarColorPreview(","let liveCalendarPlans=");
 const preview=kcal=>({status:"ok",nutrition:{kcal}});
 const ctx={liveDatedColorPreviews:{
  "2026-12-24":{free:{lunch:{status:"missing_plan"}}},
  "2026-12-25":{free:{lunch:preview(1200)},general:{lunch:preview(500)}},
  "2026-12-26":{free:{lunch:preview(1500)}}
 },liveColorPreviews:{free:{lunch:preview(9999)},general:{lunch:preview(9999)},blue:{lunch:preview(400)}}};
 vm.runInNewContext(source,ctx);
 assert.equal(ctx.calendarColorPreview("2026-12-24","free","lunch").status,"missing_plan");
 assert.equal(ctx.calendarColorPreview("2026-12-25","free","lunch").nutrition.kcal,1200);
 assert.equal(ctx.calendarColorPreview("2026-12-26","free","lunch").nutrition.kcal,1500);
 assert.equal(ctx.calendarColorPreview("2026-12-25","general","lunch").nutrition.kcal,500);
 assert.equal(ctx.calendarColorPreview("2026-12-26","general","lunch"),null);
 assert.equal(ctx.calendarColorPreview("2026-12-23","free","lunch"),null);
 assert.equal(ctx.calendarColorPreview("2026-12-25","blue","lunch").nutrition.kcal,400);
 assert.equal(ctx.calendarColorPreview("2026-12-25","none","lunch"),null);
 ctx.liveDatedColorPreviews=null;
 assert.equal(ctx.calendarColorPreview("2026-12-25","free","lunch").nutrition.kcal,9999);
});

test("Free day meal header stays borderless while standalone white swatches retain their edge",()=>{
 const css=fs.readFileSync("static/admin-microcycles.css","utf8");
 const html=fs.readFileSync("static/admin-microcycles.html","utf8");
 assert.match(css,/\.meal-free\{background:#F7F7F8!important;color:#25262B!important\}/);
 assert.match(css,/\.meal-free:not\(\.day-meal-header\)\{box-shadow:inset 0 0 0 1px #bfc0c5\}/);
 assert.match(css,/#calendar-section \.day-preview \.day-meal-header\.meal-free\{box-shadow:none!important\}/);
 assert.match(html,/admin-microcycles\.css\?v=232-free-day-header/);
});
