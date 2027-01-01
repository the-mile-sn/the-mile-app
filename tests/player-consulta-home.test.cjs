// Clientes de Consulta (01/12/2026): só clientes com service_mode="consulta" veem o widget Treino
// em vez do widget Semana, e não recebem o cartão pós-jogo. Os restantes ficam iguais.
const test=require("node:test");
const assert=require("node:assert/strict");
const fs=require("node:fs");
const path=require("node:path");
const js=fs.readFileSync(path.join(__dirname,"..","static","jogador-v2.js"),"utf8");
const css=fs.readFileSync(path.join(__dirname,"..","static","jogador-v2.css"),"utf8");

test("only consulta clients swap the Semana widget for Treino",()=>{
 assert.match(js,/function isConsultaClient\(\)\{return me\?\.service_mode==="consulta";\}/);
 assert.match(js,/if\(isConsultaClient\(\)\)renderTrainingWidget\(row,date,calendar\);else renderWeekWidget\(row,date,calendar\);/);
 assert.equal((js.match(/renderWeekWidget\(row,date,calendar\);/g)||[]).length,1);
});

test("training widget reads only training and gym events and never opens the week view",()=>{
 const start=js.indexOf("function renderTrainingWidget(");
 const body=js.slice(start,js.indexOf("// Peso em jejum screen",start));
 assert.match(js,/const CONSULTA_TRAINING_KINDS=new Set\(\["training","gym"\]\);/);
 assert.match(body,/calendar\?\.events/);
 assert.doesNotMatch(body,/overviewMode="week"/);
 assert.match(body,/Não altera o teu plano/);
});

test("consulta clients get no post-match card and the body is flagged",()=>{
 assert.match(js,/if\(!root\|\|root\.hidden\|\|isConsultaClient\(\)\)return;/);
 assert.match(js,/document\.body\.classList\.toggle\("tm-consulta",isConsultaClient\(\)\);/);
 assert.match(css,/\.day-training-widget \.day-week-widget-day\.training:not\(\.selected\)/);
});

test("login explains when a consulta client has no upcoming consultation",()=>{
 assert.match(js,/err\.message==="consult_access_ended"/);
 assert.match(js,/Não tens nenhuma consulta agendada/);
});

test("consulta clients see one neutral «Plano Geral» and no colour switching",()=>{
 // (dez. 2026) O plano Livre mantém a sua cor também nas clientes de consulta.
 assert.match(js,/const neutralMeal=isConsultaClient\(\)&&color!=="free";/);
 assert.match(js,/\(color&&!neutralMeal\?" tone-"\+color:""\)/);
 assert.match(js,/else if\(color&&!neutralMeal\)\{const indicator=/);
 assert.match(js,/if\(isConsultaClient\(\)\)for\(const entry of entries\)if\(entry\.tone&&entry\.key!=="general"&&entry\.key!=="free"\)\{entry\.label=playerText\("Plano Geral","General plan"\)/);
 assert.match(js,/if\(isConsultaClient\(\)&&!dateFree\[mealKey\]\?\.color_switch_enabled\)other\.hidden=true;/);
});

test("profile shows client type and next consultation for consulta clients",()=>{
 assert.match(js,/playerText\("Próxima consulta","Next consultation"\)/);
 assert.match(js,/me\.next_consultation\?displayPlayerRenewal\(me\.next_consultation\)/);
});
