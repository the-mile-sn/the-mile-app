"use strict";
const test=require("node:test"),assert=require("node:assert/strict"),fs=require("node:fs"),vm=require("node:vm");
const js=fs.readFileSync("static/jogador-v2.js","utf8");
const get=(a,b)=>{const start=js.indexOf(a),end=js.indexOf(b,start);assert.ok(start>=0&&end>start);return js.slice(start,end)};
const functions=get("function freeMealNutrition(","function weeklyDayTotal(");
const base={kcal:400,protein_g:25,carbs_g:50,fat_g:10};
test("daily free estimate is counted once while unknown macros remain unknown",()=>{
 const ctx={freeMeals:{lunch:{show_nutrition:false,nutrition:{kcal:1200,protein_g:50,carbs_g:null,fat_g:null}}},meals:["breakfast","lunch","dinner"],periMeals:[],assignedColor:(_d,m)=>m==="lunch"?"free":m==="breakfast"?"blue":null,datedPlanOptions:()=>[{}],average:()=>base};
 const total=vm.runInNewContext(functions+'\ndayNutritionTotal({date:"2026-12-25"})',ctx);
 assert.equal(total.kcal,1600);assert.equal(total.protein_g,75);assert.ok(Number.isNaN(total.carbs_g));assert.ok(Number.isNaN(total.fat_g));
});
test("no assigned free color preserves old total",()=>{
 const ctx={meals:["breakfast"],periMeals:[],assignedColor:()=>"blue",datedPlanOptions:()=>[{}],average:()=>base};
 const total=vm.runInNewContext(functions+'\ndayNutritionTotal({date:"2026-12-25"})',ctx);
 assert.deepEqual(JSON.parse(JSON.stringify(total)),base);
});
test("free guidance is text, hidden examples are not displayed",()=>{
 const node=()=>({children:[],get childElementCount(){return this.children.length},textContent:"",append(...children){this.children.push(...children)}});
 const host=node(),ctx={freeMeals:{lunch:{guidance:"<b>Desfruta</b>",show_foods:false,reference_options:[{items:[{name:"INTERNAL"}]}]}},document:{createElement:node},playerText:p=>p,appendPlanMealItems:()=>{throw Error("hidden examples must not render")},host};
 vm.runInNewContext(functions+'\nappendFreeMealContent(host,"lunch")',ctx);
 assert.equal(host.children[0].children.length,1);
 assert.equal(host.children[0].children[0].textContent,"<b>Desfruta</b>");
 host.children=[];ctx.freeMeals.lunch.guidance="";
 vm.runInNewContext(functions+'\nappendFreeMealContent(host,"lunch")',ctx);
 assert.equal(host.children.length,0,"empty Free content must not create whitespace");
});
test("free estimates excluded from existing quick consumption path",()=>{
 assert.match(js,/if\(consumptionEnabled&&color&&color!=="free"\)/);
 assert.match(js,/freeMeals=p\.free_meals\|\|\{\}/);
 assert.match(js,/plans=\{\};freeMeals=\{\};periPlans=\{\}/);
});

test("daily and weekly calculations read each dated version and never fall back to today's estimate",()=>{
 const value=kcal=>({nutrition:{kcal,protein_g:50,carbs_g:null,fat_g:null}});
 const ctx={freeMeals:{lunch:value(9999)},datedSpecialPlans:{
  "2026-12-24":{free_meals:{}},
  "2026-12-25":{free_meals:{lunch:value(1200)}},
  "2026-12-26":{free_meals:{lunch:value(1500)}}
 },meals:["lunch"],periMeals:[],assignedColor:()=>"free"};
 vm.runInNewContext(functions,ctx);
 assert.equal(ctx.dayNutritionTotal({date:"2026-12-24"}),null);
 assert.equal(ctx.dayNutritionTotal({date:"2026-12-25"}).kcal,1200);
 assert.equal(ctx.dayNutritionTotal({date:"2026-12-26"}).kcal,1500);
 assert.ok(Number.isNaN(ctx.dayNutritionTotal({date:"2026-12-25"}).carbs_g));
 assert.equal(ctx.freeMealNutrition("lunch").kcal,9999);
});
test("dated General options do not resurrect today's plan",()=>{
 const opts=get("function datedPlanOptions(","// Read-only nutritional parity check");
 const ctx={plans:{general:{lunch:[{option_ref:"current"}]},blue:{lunch:[{option_ref:"blue"}]}},
  publishedMealChoices:{},datedSpecialPlans:{"2026-12-25":{general_options:{lunch:[{option_ref:"old"}]}},
   "2026-12-24":{general_options:{}}}};
 vm.runInNewContext(opts,ctx);
 assert.equal(ctx.datedPlanOptions("2026-12-25","lunch","general")[0].option_ref,"old");
 assert.equal(ctx.datedPlanOptions("2026-12-24","lunch","general").length,0);
 assert.equal(ctx.datedPlanOptions("2026-12-25","lunch","blue")[0].option_ref,"blue");
});
