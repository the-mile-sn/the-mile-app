const test=require("node:test"),assert=require("node:assert/strict"),fs=require("node:fs"),vm=require("node:vm");
const source=fs.readFileSync("static/admin-microcycles.js","utf8"),style=fs.readFileSync("static/admin-microcycles.css","utf8");
function extract(name,after){const at=source.indexOf(after);assert.ok(at>=0);const end=source.indexOf("\n}",at);assert.ok(end>at);return source.slice(at,end+2);}
test("skin fold colours use the person's cutoffs with unambiguous boundaries",()=>{
 const shared=fs.readFileSync("static/admin-body-figures.js","utf8");
 const ctx={window:{},document:{}};vm.runInNewContext(shared,ctx);
 const f=ctx.window.TmBodyFigures.skinfoldCategory;
 // Sugestões do servidor (body_comp_v2.skinfold_suggestion): homem 45/55/60, mulher 65/70/80, guarda-redes +5.
 for(const [dark,yellow,red] of [[45,55,60],[50,60,65],[65,70,80],[70,75,85],[48,58,66]]){
  const c={dark_max:dark,yellow_min:yellow,red_min:red};
  assert.equal(f(dark,c).code,"dark-green");assert.equal(f(dark+0.01,c).code,"light-green");
  assert.equal(f(yellow-0.01,c).code,"light-green");assert.equal(f(yellow,c).code,"yellow");
  assert.equal(f(red-0.01,c).code,"yellow");assert.equal(f(red,c).code,"red");assert.equal(f(red+10,c).code,"red");
 }
 assert.equal(f(null,{dark_max:45,yellow_min:55,red_min:60}),null);
 assert.equal(f(50,null),null);
});
test("game form uses semantic badges and keeps unanswered states",()=>{
 for(const name of ["tm-answer-badge","tm-answer-missing","tm-answer-positive","tm-answer-negative","Não preenchido","visualValue(key,answers[key]"])assert.ok(source.includes(name)||style.includes(name),name);
 assert.match(source,/deleteMonitoringGame\(record\.match_id,record\.match_date\)/);
});
