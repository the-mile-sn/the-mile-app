const test=require("node:test"),assert=require("node:assert/strict"),fs=require("node:fs"),vm=require("node:vm");
const src=fs.readFileSync("static/jogador-v2.js","utf8");
test("app colours the sum of skinfolds with the cutoffs adjusted in the Backoffice",()=>{
 const at=src.indexOf("function playerSkinfoldCategory(");const end=src.indexOf("\n}",at);
 const f=vm.runInNewContext(src.slice(at,end+2)+";playerSkinfoldCategory");
 assert.equal(f(47,"","M").code,"light-green");                       // sugestão homem: 45/55/60
 assert.equal(f(47,"GR","M").code,"dark-green");                      // guarda-redes: +5
 assert.equal(f(47,"","M",{dark_max:48,yellow_min:58,red_min:66}).code,"dark-green");
 assert.equal(f(66,"","M",{dark_max:48,yellow_min:58,red_min:66}).code,"red");
 assert.match(src,/assessmentCutoffs=response\.skinfold_cutoffs\|\|null/);
 assert.match(src,/playerSkinfoldCategory\(visible\[i\]\.value,me\?\.field_position,me\?\.sex,assessmentCutoffs\)/);
});
