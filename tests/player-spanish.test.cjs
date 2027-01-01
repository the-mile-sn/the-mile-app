"use strict";
const test=require("node:test");
const assert=require("node:assert/strict");
const fs=require("node:fs");
const vm=require("node:vm");

const html=fs.readFileSync("static/jogador-v2.html","utf8");
const js=fs.readFileSync("static/jogador-v2.js","utf8");
const window={};
vm.runInNewContext(fs.readFileSync("static/player-i18n-es.js","utf8"),{window});
const ES=window.TM_ES;

function literalPairs(source,name){
  const out=new Set();
  const re=new RegExp("(?<![\\w.$])"+name+"\\((\"(?:[^\"\\\\]|\\\\.)*\"|'(?:[^'\\\\]|\\\\.)*')\\s*,\\s*(\"(?:[^\"\\\\]|\\\\.)*\"|'(?:[^'\\\\]|\\\\.)*')\\)","g");
  for(const m of source.matchAll(re))out.add(vm.runInNewContext(m[1]));
  return out;
}

test("every fixed player text has a Spanish entry",()=>{
  const sources=[["static/jogador-v2.js","playerText"],["static/player-recipes.js","tr"],
    ["static/player-visual-portions.js","tr"],["static/notification-inbox-v2.js","t"],
    ["static/notification-activation-v2.js","t"]];
  const missing=[];
  for(const [path,name] of sources)
    for(const pt of literalPairs(fs.readFileSync(path,"utf8"),name))
      if(!Object.prototype.hasOwnProperty.call(ES,pt))missing.push(path+": "+pt);
  assert.deepEqual(missing,[]);
});

test("Spanish keeps leading and trailing spaces of the Portuguese text",()=>{
  for(const [pt,es] of Object.entries(ES)){
    assert.equal(es.startsWith(" "),pt.startsWith(" "),pt);
    assert.equal(es.endsWith(" "),pt.endsWith(" "),pt);
    assert.ok(es.trim().length>0,pt);
  }
});

test("dictionary loads before the player script and is served",()=>{
  assert.match(html,/player-i18n-es\.js\?v=\d+" defer><\/script><script src="\/player-motion\.js/);
  assert.match(fs.readFileSync("app.py","utf8"),/'\/player-i18n-es\.js': 'player-i18n-es\.js'/);
});

test("playerText uses Spanish only for es and falls back to Portuguese",()=>{
  const start=js.indexOf("function playerEs(pt)"),end=js.indexOf("function playerMacroLabel");
  const ctx={window:{TM_ES:ES},playerUiLanguage:"es"};
  vm.runInNewContext("var playerUiLanguage='es';"+js.slice(start,end).replace(/function playerPeriTiming[\s\S]*$/,""),ctx);
  assert.equal(ctx.playerText("Guardar","Save"),"Guardar");
  assert.equal(ctx.playerText("Ver receita","View recipe"),"Ver receta");
  assert.equal(ctx.playerText("Texto sem tradução","Untranslated"),"Texto sem tradução");
  ctx.playerUiLanguage="en";
  assert.equal(ctx.playerText("Ver receita","View recipe"),"View recipe");
  ctx.playerUiLanguage="pt";
  assert.equal(ctx.playerText("Ver receita","View recipe"),"Ver receita");
});

test("ES button exists but stays hidden unless the server offers Spanish",()=>{
  assert.match(html,/<button type="button" data-language="es" aria-pressed="false" hidden>ES<\/button>/);
  assert.match(js,/button\.hidden=!playerLanguagesAvailable\.includes\(button\.dataset\.language\)/);
  assert.match(js,/if\(!playerLanguagesAvailable\.includes\(code\)/);
  assert.match(js,/playerUiLanguage=language==="en"\|\|language==="es"\?language:"pt"/);
});

test("push without a template text falls back to the recipient's language, Spanish included",()=>{
  const sw=fs.readFileSync("static/sw.js","utf8");
  assert.match(sw,/payload\.language === 'es-ES' \? 'Tienes una nueva notificación\.'/);
  assert.match(fs.readFileSync("notification_store_v2.py","utf8"),/CHECK\(language IN \('pt-PT','en-GB','es-ES'\)\)/);
});
