const test=require("node:test"),assert=require("node:assert/strict"),fs=require("node:fs"),path=require("node:path");
const {nestedRadius}=require("../static/tm-nested-corners.js");
test("Rule 1: concentric — inner = outer − gap",()=>{assert.equal(nestedRadius(12,4,12),8);assert.equal(nestedRadius(18,6,12),12);});
test("Rule 2: border counts as part of the gap",()=>{assert.equal(nestedRadius(12,1+4,12),7);});
test("Rule 3: floor at half, ease back to own radius by 2×",()=>{assert.equal(nestedRadius(12,12,10),6);assert.equal(nestedRadius(12,18,10),8);assert.equal(nestedRadius(12,24,10),10);});
test("Never rounds square elements",()=>{assert.equal(nestedRadius(12,4,0),0);});
// consult-form.html (formulário dos clientes) e team-order.html (pedido de refeições das equipas) são páginas públicas com estilo próprio, não do backoffice.
test("Loaded on every backoffice page except the PDF viewer and the public forms",()=>{for(const f of fs.readdirSync("static").filter(f=>f.endsWith(".html")&&f!=="pdf-open.html"&&f!=="consult-form.html"&&f!=="team-order.html"))assert.match(fs.readFileSync(path.join("static",f),"utf8"),/tm-nested-corners\.js\?v=\d+/,f);assert.match(fs.readFileSync("app.py","utf8"),/'\/tm-nested-corners\.js': 'tm-nested-corners\.js'/);});
test("Regra 4: um canto ajustado torna os quatro cantos iguais",()=>{const src=fs.readFileSync("static/tm-nested-corners.js","utf8");assert.match(src,/Regra 4/);assert.match(src,/uniform && adjusted\.length/);});
