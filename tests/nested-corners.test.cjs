const test=require("node:test"),assert=require("node:assert/strict"),fs=require("node:fs");
const {nestedRadius}=require("../static/tm-nested-corners.js");
test("Rule 1: concentric — inner = outer − gap",()=>{assert.equal(nestedRadius(12,4,12),8);assert.equal(nestedRadius(13,4,10),9);assert.equal(nestedRadius(12,0,10),12);});
test("Rule 2: border counts as part of the gap measured from the outer edge",()=>{assert.equal(nestedRadius(12,1+4,12),7);});
test("Rule 3: floor at half the outer radius, ease back to own radius by 2×",()=>{assert.equal(nestedRadius(12,9,12),6);assert.equal(nestedRadius(12,12,10),6);assert.equal(nestedRadius(12,18,10),8);assert.equal(nestedRadius(12,24,10),10);assert.equal(nestedRadius(12,40,10),10);});
test("Never rounds square elements",()=>{assert.equal(nestedRadius(12,4,0),0);});
test("Loaded on every player and chef page",()=>{for(const f of ["jogador-v2.html","chef.html","index.html"])assert.match(fs.readFileSync("static/"+f,"utf8"),/tm-nested-corners\.js\?v=1/);assert.match(fs.readFileSync("app.py","utf8"),/'\/tm-nested-corners\.js': 'tm-nested-corners\.js'/);});
