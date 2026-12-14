"use strict";
const test=require("node:test"),assert=require("node:assert/strict"),fs=require("node:fs"),vm=require("node:vm");
const src=fs.readFileSync("static/jogador-v2.js","utf8");
const extract=(a,b)=>{const start=src.indexOf(a),end=src.indexOf(b,start);assert.ok(start>=0&&end>start);return src.slice(start,end)};
function setup(){
 const requests=[],refresh=[],panels=[];
 const node=()=>({children:[],textContent:"",isConnected:true,disabled:false,append(...x){this.children.push(...x)},setAttribute(){}});
 const host=node(),mount=node();
 const ctx=vm.createContext({freeMeals:{lunch:{meal_menu_enabled:true,color_switch_enabled:true}},document:{createElement:node},playerText:p=>p,iso:()=>"2026-12-25",playerSessionEpoch:2,playerCsrf:"test",consumptionSheetMount:()=>mount,consumptionNativeHeader:()=>{},consumptionPickerMealTitle:()=>"Almoço",isConsultaClient:()=>false,isSkippedMealRecord:r=>r?.status==="none",openAlternativeColorPicker:()=>{},window:{confirm:()=>true},api:async(path,options)=>requests.push([path,JSON.parse(options.body)]),refreshAfterConsumption:async(...a)=>refresh.push(a),error:e=>{throw e}});
 vm.runInContext(extract("function openMealConsumptionMenu(","async function openAlternativeColorPicker(")+extract("async function openAlternativeFreeConfirmation(","async function openAlternativeOptionPicker("),ctx);
 return {ctx,host,mount,requests,refresh};
}
test("Free skip uses Free API intent; normal skip payload unchanged",async()=>{
 for(const color of ["free","blue"]){
  const a=setup();a.ctx.openMealConsumptionMenu(a.host,"2026-12-25","lunch",color,[],null);
  const skip=a.mount.children[0].children[0].children[1];await skip.onclick();
  assert.deepEqual(a.requests[0][1],color==="free"?{free_meal:true,date:"2026-12-25",meal:"lunch",skipped:true,status:"none"}:{date:"2026-12-25",meal:"lunch",event_id:"",skipped:true,status:"none"});
  assert.equal(a.refresh.length,1);
 }
});
test("alternate Free confirmation sends no reference foods or macros",async()=>{
 const a=setup();await a.ctx.openAlternativeFreeConfirmation(a.host,"2026-12-25","lunch","");
 const button=a.mount.children[0].children[0].children[0];await button.onclick();await button.onclick();
 assert.deepEqual(a.requests,[["/api/v2/player/consumption-records",{free_meal:true,date:"2026-12-25",meal:"lunch",status:"all",consumed_color:"free"}]]);
});
test("alternate Free confirmation disabled for future and peri events",async()=>{
 const a=setup();await a.ctx.openAlternativeFreeConfirmation(a.host,"2026-12-26","lunch","");await a.ctx.openAlternativeFreeConfirmation(a.host,"2026-12-25","lunch","event");
 assert.equal(a.mount.children.length,0);
});
