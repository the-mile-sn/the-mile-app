// Modo Wellness (01/12/2026): só clientes com service_mode="wellness" veem o widget Treino
// em vez do widget Semana, e não recebem o cartão pós-jogo. Os restantes ficam iguais.
const test=require("node:test");
const assert=require("node:assert/strict");
const fs=require("node:fs");
const path=require("node:path");
const js=fs.readFileSync(path.join(__dirname,"..","static","jogador-v2.js"),"utf8");
const css=fs.readFileSync(path.join(__dirname,"..","static","jogador-v2.css"),"utf8");

test("only wellness clients swap the Semana widget for Treino",()=>{
 assert.match(js,/function isWellnessClient\(\)\{return me\?\.service_mode==="wellness";\}/);
 assert.match(js,/if\(isWellnessClient\(\)\)renderTrainingWidget\(row,date,calendar\);else renderWeekWidget\(row,date,calendar\);/);
 assert.equal((js.match(/renderWeekWidget\(row,date,calendar\);/g)||[]).length,1);
});

test("training widget reads only training and gym events and never opens the week view",()=>{
 const start=js.indexOf("function renderTrainingWidget(");
 const body=js.slice(start,js.indexOf("// Peso em jejum screen",start));
 assert.match(js,/const WELLNESS_TRAINING_KINDS=new Set\(\["training","gym"\]\);/);
 assert.match(body,/calendar\?\.events/);
 assert.doesNotMatch(body,/overviewMode="week"/);
 assert.match(body,/Não altera o teu plano/);
});

test("wellness clients get no post-match card and the body is flagged",()=>{
 assert.match(js,/if\(!root\|\|root\.hidden\|\|isWellnessClient\(\)\)return;/);
 assert.match(js,/document\.body\.classList\.toggle\("tm-wellness",isWellnessClient\(\)\);/);
 assert.match(css,/\.day-training-widget \.day-week-widget-day\.training:not\(\.selected\)/);
});
