"use strict";
const test=require("node:test");
const assert=require("node:assert/strict");
const fs=require("node:fs");
const js=fs.readFileSync("static/admin-dashboard.js","utf8");
const css=fs.readFileSync("static/admin-surface-palette.css","utf8");
const html=fs.readFileSync("static/admin-microcycles.html","utf8");
const python=fs.readFileSync("app.py","utf8");
const defaults=fs.readFileSync("player_language_defaults_v2.py","utf8");

test("Initial language is inside Clients > player Profile, not a separate page",()=>{
 assert.match(js,/settingsSlot\.querySelector\("\.tm-player-language-default"\)\?\.remove\(\)/);
 assert.match(js,/const languageSection=el\("section","tm-player-language-default"\)/);
 assert.match(js,/permissions\.after\(languageSection\)/);
 assert.match(js,/Idioma inicial da app/);
 assert.match(js,/Português/);
 assert.match(js,/English/);
 assert.match(js,/role","group"/);
 assert.match(js,/aria-pressed/);
 assert.match(js,/if\(!accountId\)/);
 assert.match(js,/accountId\)/);
 assert.match(js,/playerProfileEditing/);
});

test("Only independent admin language endpoint is used and no clinical profile PUT is reused",()=>{
 assert.match(js,/\/initial-language/);
 assert.match(js,/method:"PUT",body:JSON\.stringify\(\{language\}\)/);
 assert.match(js,/token!==profileLoadToken\|\|playerProfile\?\.id!==athleteId/);
 assert.match(js,/Se escolher outro idioma na app, essa escolha prevalece/);
 // 01/01/2027: lista (select) que guarda ao escolher e volta atrás se falhar.
 assert.match(js,/const select=el\("select","tm-player-language-default-select"\)/);
 assert.match(js,/for\(const \[value,label\] of \[\["pt","Português"\],\["en","English"\],\["es","Español"\]\]\)select\.append\(new Option\(label,value\)\)/);
 assert.match(js,/select\.value=savedLanguage;feedback\.textContent="Não foi possível guardar: "/);
 assert.match(python,/path\.endswith\('\/initial-language'\)/);
 assert.match(python,/admin\(user\)/);
 assert.match(python,/player_language_defaults_v2\.set_initial\(c,link\['id'\],body\['language'\]\)/);
 assert.doesNotMatch(defaults,/UPDATE\s+v2_player_language_preferences|INSERT\s+INTO\s+v2_player_language_preferences/i);
});

test("Profile language control retains approved depth, keyboard focus and mobile layout",()=>{
 assert.match(css,/\.tm-player-language-default-body\{/);
 assert.match(css,/background:var\(--tm-ui-subcard\)/);
 assert.match(css,/\.tm-player-language-default-choice\[aria-pressed="true"\]/);
 assert.match(css,/\.tm-player-language-default-choice:focus-visible/);
 assert.match(css,/@media\(max-width:620px\)/);
 assert.match(html,/admin-dashboard\.js\?v=\d+/);
 assert.match(html,/admin-surface-palette\.css\?v=\d+/);
});

test("Client profile header carries the back arrow on the same line, as in Plans",()=>{
 const profileJs=fs.readFileSync("static/admin-profile.js","utf8");
 const profileCss=fs.readFileSync("static/admin-profile.css","utf8");
 assert.match(profileJs,/const back = el\("button", "tm-pf-back"\)/);
 assert.match(profileJs,/back\.addEventListener\("click", \(\) => shared\.click\(\)\)/);
 assert.match(profileJs,/header\.prepend\(back\)/);
 assert.match(profileCss,/#tm-players-page:has\(>#tm-players-profile:not\(\[hidden\]\)\) >#tm-players-profile-nav\{display:none!important\}/);
 assert.match(profileCss,/\.tm-player-language-default-options\.is-select \.tm-select-trigger\{/);
});

test("Chef profile language is the same list and saves on change",()=>{
 const chefs=fs.readFileSync("static/admin-chefs.js","utf8");
 assert.match(chefs,/languageSelect\.className="tm-player-language-default-select"/);
 assert.match(chefs,/for\(const \[value,label\] of \[\["pt","Português"\],\["en","English"\],\["es","Español"\]\]\)languageSelect\.append/);
 assert.match(chefs,/languageSelect\.addEventListener\("change",async\(\)=>\{/);
 assert.match(chefs,/\/api\/v2\/admin\/chefs\/"\+encodeURIComponent\(item\.id\)\+"\/initial-language"/);
 assert.match(fs.readFileSync("static/admin-profile.css","utf8"),/#tm-chef-initial-language-options\.is-select \.tm-select-trigger\{/);
});
