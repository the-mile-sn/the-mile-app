const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");

const css = path => fs.readFileSync("static/" + path, "utf8");

test("Backoffice primary surfaces are borderless without elevation", () => {
 const s = css("admin-microcycles.css");
 // Só o bloco «Borderless surfaces» (a seguir vieram outras regras, com fundos próprios).
 const start = s.lastIndexOf("/* The Mile · Borderless surfaces");
 const next = s.indexOf("\n/*", start + 10);
 const phase = s.slice(start, next < 0 ? undefined : next);
 assert.match(phase, /#admin-workspace \.tm-db-panel/);
 assert.match(phase, /#tm-players-page \.tm-players-list-surface/);
 // (01/01/2027) A antiga vista visual das Avaliações foi substituída; a regra deixou de existir.
 assert.match(phase, /#tm-food-library-page \.food-catalog-panel/);
 assert.match(phase, /border:0!important;box-shadow:none!important/);
 assert.doesNotMatch(phase, /background\s*:/);
});

test("Menus VP colour and meaningful state highlights remain", () => {
 const s = css("admin-microcycles.css");
 assert.match(s, /#menus-panel \.menu-color-label\.meal-vp\{background:#00D438!important/);
 assert.match(s, /tm-db-general-pending/);
 assert.match(s, /1\.5px dashed/);
});

test("Plan and recipe panels are borderless but warning rows retain framing", () => {
 for(const [p, marker] of [["admin-plans-native.css","/* Borderless primary"],["create-plan.css","/* Standalone Planos: primary surfaces"]]) {
  const s = css(p);
  const phase = s.slice(s.lastIndexOf(marker));
  assert.match(phase, /not\(\.plan-library-legacy-draft\)/);
  assert.match(phase, /box-shadow:none!important/);
 }
 const recipes = css("admin-recipes.css");
 assert.match(recipes, /#tm-recipe-library-page :is\(\.recipe-table-scroll/);
 // Os cartões de consumo não têm contorno em nenhuma folha de estilos.
 const all = fs.readdirSync("static").filter(f => f.endsWith(".css")).map(css).join("\n");
 assert.doesNotMatch(all, /tm-consumption-card[^{}]*\{[^}]*border\s*:\s*1px/);
});
