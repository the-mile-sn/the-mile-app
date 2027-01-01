"use strict";
const test=require("node:test");
const assert=require("node:assert/strict");
const fs=require("node:fs");
const vm=require("node:vm");

const chef=fs.readFileSync("static/chef.js","utf8");
const html=fs.readFileSync("static/chef.html","utf8");
const window={};
vm.runInNewContext(fs.readFileSync("static/player-i18n-es.js","utf8"),{window});
vm.runInNewContext(fs.readFileSync("static/chef-i18n-es.js","utf8"),{window});
const ES={...window.TM_ES,...window.TM_CHEF_ES};

test("every Portuguese Chef label has a Spanish entry",()=>{
  const m=chef.match(/labels = \{\s*pt: \{([\s\S]*?)\n  \},\n  en:/);
  const missing=[];
  for(const [,value] of m[1].matchAll(/\w+:"((?:[^"\\]|\\.)*)"/g))if(!(value in ES))missing.push(value);
  for(const [,pt] of chef.matchAll(/lang!=="en"\?"((?:[^"\\]|\\.)*)":"(?:[^"\\]|\\.)*"/g))if(!(pt in ES))missing.push(pt);
  for(const [,pt] of chef.matchAll(/\bpt\?"((?:[^"\\]|\\.)*)":"(?:[^"\\]|\\.)*"/g))if(!(pt in ES))missing.push(pt);
  assert.deepEqual(missing,[]);
});

test("Spanish is a translation layer on top of the Portuguese screens",()=>{
  assert.match(chef,/const L = \(\) => lang === "en" \? "en" : "pt";/);
  assert.match(chef,/const txt = \(\) => labels\[L\(\)\];/);
  assert.doesNotMatch(chef,/lang==="pt"/,"Spanish must follow the Portuguese branches");
  assert.match(chef,/if\(lang!=="es"\)\{observer\?\.disconnect\(\);observer=null;return;\}/);
  assert.match(chef,/chefSpanishLayer\.apply\(\);/);
  assert.match(chef,/lang=\["en","es"\]\.includes\(chef\.language\)\?chef\.language:"pt";/);
  assert.match(html,/player-i18n-es\.js\?v=\d+" defer><\/script><script src="\/chef-i18n-es\.js\?v=\d+" defer><\/script><script src="\/chef\.js/);
});

test("Chef language uses the Player row and bottom sheet: tap applies and closes",()=>{
  assert.match(chef,/for\(const code of chefLanguages\)/);
  assert.match(chef,/const done=await changeChefLanguage\(code,error\);/);
  assert.match(chef,/if\(done\)\{closeChefLanguageSheet\(\);return;\}/);
  assert.match(chef,/if\(lang==="es"\)\{location\.reload\(\);return true;\}/);
  assert.match(html,/chef-language-sheet\.css\?v=\d+/);
});
