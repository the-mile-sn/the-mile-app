"use strict";
const test=require("node:test"),assert=require("node:assert/strict"),fs=require("node:fs"),vm=require("node:vm");
const src=fs.readFileSync("static/jogador-v2.js","utf8");
const start=src.indexOf("function appendFreeConfirmation("),end=src.indexOf("function updateOfficialIcons(",start);
assert.ok(start>=0&&end>start);
function setup(enabled=true,fail=false){
 const requests=[],refresh=[],errors=[],tags=[];
 const node=()=>({children:[],textContent:"",isConnected:true,disabled:false,append(...x){this.children.push(...x)},setAttribute(){}});
 const host=node();
 const ctx=vm.createContext({freeMeals:{lunch:{confirm_enabled:enabled,nutrition:{kcal:1200},reference_options:[{id:"private"}]}},document:{createElement:node},playerText:p=>p,iso:()=>"2026-12-25",playerSessionEpoch:2,playerCsrf:"test",consumptionActionLabel:(el,icon,label)=>{el.textContent=label},isSkippedMealRecord:r=>r.status==="none",makeRecordedConsumptionTags:args=>{tags.push(args);return node()},api:async(path,options)=>{requests.push([path,JSON.parse(options.body)]);if(fail)throw Error("fail")},refreshAfterConsumption:async(...a)=>refresh.push(a),error:e=>errors.push(e)});
 vm.runInContext(src.slice(start,end),ctx);
 return {ctx,host,requests,refresh,errors,tags};
}
test("confirmation is absent when off and for future dates",()=>{
 const a=setup(false);a.ctx.appendFreeConfirmation(a.host,"2026-12-25","lunch",null);assert.equal(a.host.children.length,0);
 const b=setup();b.ctx.appendFreeConfirmation(b.host,"2026-12-26","lunch",null);assert.equal(b.host.children.length,0);
});
test("quick confirmation sends only explicit intent, not foods or nutrition",async()=>{
 const a=setup();a.ctx.appendFreeConfirmation(a.host,"2026-12-25","lunch",null);
 const button=a.host.children[0].children[0];assert.equal(button.textContent.trim(),"Cumpri");await button.onclick();await button.onclick();
 assert.deepEqual(a.requests,[["/api/v2/player/consumption-records",{free_meal:true,date:"2026-12-25",meal:"lunch",status:"all"}]]);
 assert.equal(a.refresh.length,1);
});
test("existing record reuses undo control with edit deliberately deferred",()=>{
 const a=setup();a.ctx.appendFreeConfirmation(a.host,"2026-12-25","lunch",{status:"all"});
 assert.equal(a.tags.length,1);assert.equal(a.tags[0].allowEdit,false);assert.equal(a.requests.length,0);
});
test("failed request is retryable, and stale session cannot submit",async()=>{
 const a=setup(true,true);a.ctx.appendFreeConfirmation(a.host,"2026-12-25","lunch",null);
 const b=a.host.children[0].children[0];await b.onclick();assert.equal(b.disabled,false);assert.equal(a.errors.length,1);
 a.ctx.playerSessionEpoch=3;await b.onclick();assert.equal(a.requests.length,1);
});
