"use strict";
const test=require("node:test"),assert=require("node:assert/strict"),fs=require("node:fs"),vm=require("node:vm");
const source=fs.readFileSync("static/admin-microcycles.js","utf8");
const html=fs.readFileSync("static/admin-microcycles.html","utf8");
function harness(desktop=true){
 const date="2026-12-07",end="2026-12-13",base="/api/v2/athletes/a/menus";
 const original={menu_date:date,meal:"lunch",kind:"category",value:"Carne branca",dish_id:null};
 const saved=new Map([[date+"|lunch",original]]),draft=new Map();
 const editor={owner:"a",begin:date,end,start:new Date(date+"T12:00:00"),base:base.slice(0,-6),saved,draft,saving:false,error:""};
 const nodes=Object.fromEntries(["menu-actions","menu-saved","menu-toast","menu-action-summary","menu-action-count","save-menu-week","undo-menu-week","menu-save-feedback","menu-history","menu-save-error"].map(id=>[id,{textContent:"",hidden:true,open:false}]));
 nodes.athlete={value:"a"};
 const calls=[];let timer=null,session=0;
 const ctx={menuEditor:editor,menuSavedTimer:null,menuWeek:new Date(date+"T12:00:00"),menusLoadRevision:0,menuLastUseCache:new Map(),model:{athlete:{id:"a"}},
  $:id=>nodes[id],isoDay:d=>d.toISOString().slice(0,10),weekStart:d=>d,
  window:{matchMedia:()=>({matches:desktop}),confirm:()=>false,setTimeout:(fn,ms)=>{assert.equal(ms,3000);timer=fn;return 1;},clearTimeout:()=>{timer=null;}},
  closeMenuPicker:()=>{},loadMenuHistory:()=>{},status:()=>{},
  planningColorRefreshSession:async()=>{session++;},
  request:async(path,opts)=>{calls.push({path,opts});if(opts?.method==="PUT")return {saved:JSON.parse(opts.body).items.length};throw Error("read back intentionally unavailable");}
 };
 const start=source.indexOf("function menuKey("),finish=source.indexOf("async function navigateMenuWeek(",start);
 assert.ok(start>=0&&finish>start);
 vm.runInNewContext(source.slice(start,finish),ctx);
 ctx.renderMenuEditor=()=>ctx.refreshMenuActions();
 return {ctx,editor,nodes,calls,date,original,expire:()=>timer?.(),sessions:()=>session};
}
test("Selection and removal stay local, and Retroceder makes no requests",()=>{
 const h=harness(),{ctx,editor,date}=h;
 assert.equal(ctx.menuStage(editor,date,"lunch",{kind:"dish",value:"Frango",dish_id:"dish-a"}),true);
 assert.equal(ctx.menuStage(editor,date,"dinner",{kind:"text",value:"Ementa"}),true);
 assert.equal(editor.saved.get(date+"|lunch").value,"Carne branca");
 assert.equal(ctx.menuEntry(editor,date,"lunch").dish_id,"dish-a");
 assert.equal(ctx.menuEffective(editor).length,2);
 assert.equal(h.calls.length,0);
 assert.equal(h.nodes["menu-actions"].hidden,false);
 ctx.undoMenuDraft();
 assert.equal(editor.draft.size,0);
 assert.equal(ctx.menuEntry(editor,date,"lunch").value,"Carne branca");
 assert.equal(ctx.menuEntry(editor,date,"dinner"),null);
 assert.equal(h.calls.length,0);
 assert.equal(h.nodes["menu-actions"].hidden,true);
});
test("Guardar is the only write: one batch includes deletion and selected dish IDs",async()=>{
 for(const desktop of [true,false]){
  const h=harness(desktop),{ctx,editor,date}=h;
  ctx.menuStage(editor,date,"lunch",null);
  ctx.menuStage(editor,date,"dinner",{kind:"dish",value:"Frango",dish_id:"dish-a"});
  assert.equal(h.calls.length,0);
  await ctx.saveMenuDraft();
  const writes=h.calls.filter(c=>c.opts?.method==="PUT");
  assert.equal(writes.length,1);
  assert.equal(writes[0].path,"/api/v2/athletes/a/menus/batch");
  assert.deepEqual(JSON.parse(writes[0].opts.body).items,[
   {menu_date:date,meal:"lunch",delete:true},
   {menu_date:date,meal:"dinner",kind:"dish",value:"Frango",dish_id:"dish-a"}
  ]);
  assert.equal(editor.draft.size,0);
  assert.equal(editor.saved.has(date+"|lunch"),false);
  assert.equal(editor.saved.get(date+"|dinner").dish_id,"dish-a");
  assert.equal(h.nodes["menu-saved"].textContent,"Alterações guardadas");
  assert.equal(h.nodes["menu-actions"].hidden,!desktop);
  h.expire();
  assert.equal(h.nodes["menu-saved"].textContent,"");
  assert.equal(h.nodes["menu-actions"].hidden,true);
 }
});
test("Failed save retains edits; changing athlete or week blocks stale draft publication",async()=>{
 const h=harness(),{ctx,editor,date}=h;
 ctx.menuStage(editor,date,"lunch",{kind:"category",value:"Peixe magro"});
 ctx.request=async()=>{throw Error("network");};
 await ctx.saveMenuDraft();
 assert.equal(editor.draft.size,1);
 assert.equal(editor.saved.get(date+"|lunch").value,"Carne branca");
 assert.match(editor.error,/network/);
 assert.equal(h.nodes["menu-saved"].textContent,"");
 const sessions=h.sessions();
 h.nodes.athlete.value="b";
 await ctx.saveMenuDraft();
 assert.equal(h.sessions(),sessions);
 assert.equal(ctx.menuStage(editor,date,"dinner",{kind:"category",value:"Livre"}),false);
 h.nodes.athlete.value="a";ctx.menuWeek=new Date("2026-12-14T12:00:00");
 await ctx.saveMenuDraft();assert.equal(h.sessions(),sessions);
 assert.equal(ctx.menuCanLeave(),false);assert.equal(editor.draft.size,1);
 ctx.window.confirm=()=>true;assert.equal(ctx.menuCanLeave(),true);assert.equal(ctx.menuEditor,null);
});
test("Only explicit CSRF rejection retries; incomplete or unchanged choices are not staged",async()=>{
 const h=harness(),{ctx,editor,date}=h;
 assert.equal(ctx.menuStage(editor,date,"lunch",{kind:"dish",value:"Frango"}),false);
 ctx.menuStage(editor,date,"lunch",{kind:"category",value:"Carne branca"});
 assert.equal(editor.draft.size,0);
 ctx.menuStage(editor,date,"lunch",{kind:"category",value:"Peixe magro"});
 let writes=0;
 ctx.request=async(path,opts)=>{if(opts?.method==="PUT"){if(++writes===1)throw Error("csrf");return {saved:1};}throw Error("read");};
 await ctx.saveMenuDraft();
 assert.equal(writes,2);assert.equal(h.sessions(),2);assert.equal(editor.draft.size,0);
});
test("Switching day/week is read-only and both editors open the same dialog",()=>{
 assert.match(source,/\$\("menu-view-week"\)\.addEventListener\("click",\(\)=>setMenuDisplayMode\("week"\)\)/);
 assert.match(source,/button\.addEventListener\("click",\(\)=>openMenuPicker\(d\.date,meal\)\)/);
 assert.match(source,/edit\.addEventListener\("click",\(\)=>openMenuPicker\(date,meal\)\)/);
 assert.equal(html.split('id="menu-picker"').length-1,1);
 assert.doesNotMatch(source,/menuDraftFlushers|Guardado automaticamente/);
 assert.doesNotThrow(()=>new vm.Script(source));
});
