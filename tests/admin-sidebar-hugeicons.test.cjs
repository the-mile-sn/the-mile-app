"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const navigation = fs.readFileSync("static/admin-nav-shell.js", "utf8").replace(/\\"/g, '"');
const stylesheet = fs.readFileSync("static/admin-surface-palette.css", "utf8");

test("every sidebar destination uses its official Hugeicons identifier", () => {
  // (dez. 2026) Menus e receitas passaram para dentro da Biblioteca; entraram Consultas e Agenda.
  const icons = [
    ["href=\"/\" ", "Home09Icon"],
    ["href=\"/?nav=players\"", "UsersRoundIcon"],
    ["href=\"/admin-consultas\"", "TaskDone01Icon"],
    ["href=\"/food-library\"", "LibraryBigIcon"],
    ["href=\"/create-plan\"", "Files01Icon"],
    ["href=\"/?nav=planning\"", "StrategyIcon"],
    ["href=\"/?nav=assessments\"", "Chart03Icon"],
    ["href=\"/?nav=forms\"", "Link05Icon"],
    ["href=\"/admin-appointments\"", "CalendarDaysIcon"],
    ["href=\"/?nav=settings\"", "Settings02Icon"],
    ["href=\"/?nav=account\"", "User03Icon"],
  ];
  for (const [locator, icon] of icons) {
    const start = navigation.indexOf(locator);
    assert.ok(start >= 0, "Missing destination " + locator);
    const end = navigation.indexOf("</a>", start);
    assert.ok(end > start, "Missing closing navigation anchor for " + locator);
    const link = navigation.slice(start, end);
    assert.ok(link.includes('data-hugeicons="' + icon + '"'), "Incorrect icon for " + locator);
    assert.ok(link.includes('<svg class="tm-admin-side-icon"'), "Missing SVG style for " + locator);
  }
});

test("Início label and authentic wordmark monogram replace the generated letter", () => {
  assert.match(navigation, /<span>Início<\/span>/);
  assert.doesNotMatch(navigation, /<span>Dashboard<\/span>/);
  assert.match(navigation, /class="tm-admin-brand-monogram"[^>]+viewBox="840 0 330 244"/);
  assert.match(stylesheet, /\.tm-admin-brand-monogram\{/);
  assert.match(stylesheet, /width:min\(147px,100%\)/);
  assert.match(stylesheet, /padding:0 0 0 14px!important/);
  assert.doesNotMatch(stylesheet, /font:600 20px\/1 "Inter Tight"/);
});

test("all pages using the shared sidebar refresh cached assets", () => {
  const versions = {nav: new Set(), style: new Set()};
  for (const page of ["admin-microcycles", "create-plan", "food-library", "admin-appointments"]) {
    const html = fs.readFileSync("static/" + page + ".html", "utf8");
    // Todas as páginas carregam a mesma versão (qualquer que seja o número atual).
    const nav = html.match(/\/admin-nav-shell\.js\?v=(\d+)/), style = html.match(/\/admin-surface-palette\.css\?v=(\d+)/);
    assert.ok(nav, page + " nav cache version");
    assert.ok(style, page + " style cache version");
    versions.nav.add(nav[1]); versions.style.add(style[1]);
  }
  assert.equal(versions.nav.size, 1, "same nav version on every page");
  assert.equal(versions.style.size, 1, "same palette version on every page");
});

// Regression guard: malformed HTML quote escaping made the login screen blank.
test("sidebar JavaScript parses correctly", () => {
  const js = fs.readFileSync("static/admin-nav-shell.js", "utf8");
  assert.doesNotThrow(() => new vm.Script(js));
});
