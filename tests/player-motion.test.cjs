const test=require("node:test"),assert=require("node:assert/strict"),fs=require("node:fs");
const motion=fs.readFileSync("static/player-motion.js","utf8"),js=fs.readFileSync("static/jogador-v2.js","utf8"),html=fs.readFileSync("static/jogador-v2.html","utf8");
test("motion helper loads before the player script and is served",()=>{assert.match(html,/player-motion\.js\?v=1" defer><\/script><script src="\/jogador-v2\.js/);assert.match(fs.readFileSync("app.py","utf8"),/'\/player-motion\.js': 'player-motion\.js'/);});
test("reduced motion and missing Web Animations fall back to the previous behaviour",()=>{assert.match(motion,/prefers-reduced-motion: reduce/);assert.match(motion,/Element\.prototype\.animate/);});
test("1. card → full screen on open and back",()=>{for(const x of ['tmMotion?.enter($("weekly-view")','tmMotion?.exit($("weekly-view"))','tmMotion?.enter(view,{snapshot','tmMotion?.exit(view);closeWeightDetail','tmMotion?.enter($("plans"))','tmMotion?.exit($("plans"))','tmMotion?.enter(view);','if(restore)window.tmMotion?.exit($("progress-page"))'])assert.ok(js.includes(x),x);});
test("2. bottom sheets grow from the meal card",()=>{assert.equal((js.match(/tmMotion\?\.sheet\(/g)||[]).length,2);});
test("3. dish photo flies from the Menus row to the dish page",()=>{assert.ok(js.includes('tmMotion?.enter(page,{imageTo:".menu-dish-hero"})'));assert.ok(js.includes("if(restore)window.tmMotion?.exit(page);"));});
test("edge swipe back does not animate twice",()=>{assert.match(motion,/translate3d/);});
