"use strict";
const test=require("node:test"),assert=require("node:assert/strict"),fs=require("node:fs"),vm=require("node:vm");
// Precisa do ramo do backoffice em admin-free-parity/ e da fixture gerada pelo workflow
// (validate-general-plan-reader.yml). Fora disso fica «skipped» em vez de falhar.
if(!process.env.FREE_PARITY_FIXTURE||!fs.existsSync("admin-free-parity/static/admin-microcycles.js")){
 test("Free/General cross-branch parity",{skip:"corre no workflow validate-general-plan-reader"},()=>{});
 return;
}
const fixture=JSON.parse(fs.readFileSync(process.env.FREE_PARITY_FIXTURE,"utf8"));
const p=fs.readFileSync("static/jogador-v2.js","utf8"),a=fs.readFileSync("admin-free-parity/static/admin-microcycles.js","utf8");
const get=(s,start,end)=>{let i=s.indexOf(start),j=s.indexOf(end,i);assert.ok(i>=0&&j>i,start);return s.slice(i,j)};
const {day,colors,player,peri,admin}=fixture;
const record=admin.days[day],dateEntry={date:day,classification:"Geral"};
const pctx=vm.createContext({plans:player.options_by_color,freeMeals:player.free_meals,periMeals:peri,meals:["breakfast","lunch","snack","dinner","supper"],canonicalMealColorsByDay:colors,POST_MATCH_DISPLAY_ENABLED:false,model:[],dayColorOverrides:{},publishedMealChoices:{}});
vm.runInContext(get(p,"function average(","const periTimingLabels=")+get(p,"function assignedColor(","// Read-only nutritional parity check")+get(p,"function freeMealNutrition(","function weeklyDayTotal("),pctx);
const actx=vm.createContext({});
vm.runInContext(get(a,"function publishedNutritionOption(","/* Presentation-only:"),actx);
const json=x=>JSON.parse(JSON.stringify(x));
test("same published snapshot: General, manual Free, food Free, peri and equivalence groups",()=>{
 assert.equal(record.state,"complete");
 assert.equal(record.meals.breakfast.nutrition.kcal,375);
 assert.equal(record.meals.lunch.nutrition.kcal,1200);
 assert.equal(record.meals.snack.nutrition.kcal,220);
 assert.equal(record.nutrition.kcal,1875);
 assert.deepEqual(json(pctx.dayNutritionTotal(dateEntry)),record.nutrition);
 assert.equal(record.nutrition.carbs_g,null);
 assert.equal(record.nutrition.fat_g,null);
 assert.equal(player.free_meals.lunch.reference_options,undefined);
 assert.equal(record.meals.lunch.options,undefined);
 assert.deepEqual(admin.color_previews.free.lunch.nutrition,player.free_meals.lunch.nutrition);
 assert.equal(admin.color_previews.blue.lunch.nutrition.kcal,500);
});
test("published ordinary choice changes the same total on both sides; a Free option is never selectable",()=>{
 const option=player.options_by_color.general.breakfast[1];
 const selection={meal_date:day,meal_key:"breakfast",event_id:"",source_color:"general",source_draft_id:option.source_draft_id,option_index:2,option_ref:option.option_ref};
 const fakeFree={meal_date:day,meal_key:"lunch",event_id:"",source_color:"free",source_draft_id:"free",option_index:1,option_ref:"fake"};
 pctx.publishedMealChoices={[day+"|breakfast"]:selection,[day+"|lunch"]:fakeFree};
 const actual=actx.effectiveLiveDayNutrition(day,record,{enabled:true,drafts:[],published:[selection,fakeFree]});
 assert.deepEqual(json(pctx.dayNutritionTotal(dateEntry)),json(actual));
 assert.equal(actual.kcal,2000);
 assert.equal(actual.carbs_g,null);
 const pending=actx.effectiveLiveDayNutrition(day,record,{enabled:true,published:[selection],drafts:[{...selection,action:"clear"}]});
 assert.equal(pending.kcal,1875);
 assert.equal(pctx.dayNutritionTotal(dateEntry).kcal,2000);
});
