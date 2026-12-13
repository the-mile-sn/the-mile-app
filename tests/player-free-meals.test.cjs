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
 const node=()=>({children:[],textContent:"",append(...children){this.children.push(...children)}});
 const host=node(),ctx={freeMeals:{lunch:{guidance:"<b>Desfruta</b>",show_foods:false,reference_options:[{items:[{name:"INTERNAL"}]}]}},document:{createElement:node},playerText:p=>p,appendPlanMealItems:()=>{throw Error("hidden examples must not render")},host};
 vm.runInNewContext(functions+'\nappendFreeMealContent(host,"lunch")',ctx);
 assert.equal(host.children[0].children[0].textContent,"Livre");
 assert.equal(host.children[0].children[1].textContent,"<b>Desfruta</b>");
});
test("free estimates excluded from existing quick consumption path",()=>{
 assert.match(js,/if\(consumptionEnabled&&color&&color!=="free"\)/);
 assert.match(js,/freeMeals=p\.free_meals\|\|\{\}/);
 assert.match(js,/plans=\{\};freeMeals=\{\};periPlans=\{\}/);
});
