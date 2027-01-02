"use strict";
/* Biblioteca › Equivalentes (02/01/2027, canvas «Equivalentes · proposta» aprovado pela Raquel).
   Fontes de hidratos com o valor cozinhado e cru, calculadas a partir dos alimentos da Biblioteca
   para qualquer quantidade, por hidratos ou por energia, com a regra de arredondamento guardada.
   Também mostra e edita os «Hidratos do prato» na lista de Pratos. */
(() => {
 if (window.tmEquivalents) return;
 const $ = id => document.getElementById(id);
 const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = String(text); return n; };
 let csrf = "", state = { basis: "carbs", amount: 100, data: null, foods: null }, loading = null;
 async function token() {
  if (csrf) return csrf;
  const me = await fetch("/api/me", { credentials: "same-origin", cache: "no-store" }).then(r => r.json()).catch(() => ({}));
  csrf = me.csrf || ""; return csrf;
 }
 async function api(path, options = {}) {
  const init = { credentials: "same-origin", cache: "no-store", ...options, headers: { ...(options.headers || {}) } };
  if (init.method && init.method !== "GET") { init.headers["Content-Type"] = "application/json"; init.headers["X-CSRF-Token"] = await token(); }
  const response = await fetch(path, init);
  const body = await response.json().catch(() => ({}));
  if (!response.ok) throw Error(body.error || ("Erro " + response.status));
  return body;
 }
 const grams = g => g == null ? "—" : g + " g";
 const fmt = n => n == null ? "—" : String(Math.round(n * 10) / 10).replace(".", ",");
 const basisLabel = b => b === "kcal" ? "Energia" : "Hidratos";

 async function foods() {
  if (state.foods) return state.foods;
  const data = await api("/api/v2/food-library");
  const keep = f => /^Acompanhamentos|^Leguminosas|^Cereais/.test(f.category || "") && f.active !== 0;
  state.foods = (data.foods || []).filter(keep).sort((a, b) => a.display_name.localeCompare(b.display_name, "pt"));
  return state.foods;
 }
 function fillFoods(select, value) {
  select.replaceChildren(new Option("Sem alimento", ""));
  for (const f of state.foods || []) select.append(new Option(f.display_name, f.id));
  select.value = value || "";
  window.tmRefreshAdminSelect?.(select);
 }

 async function load() {
  const page = $("tm-equivalents-page"); if (!page) return;
  const feedback = $("eq-feedback"); if (feedback) feedback.textContent = "";
  const q = new URLSearchParams({ amount: String(state.amount), basis: state.basis });
  loading = api("/api/v2/equivalents?" + q.toString());
  try { state.data = await loading; render(); }
  catch (e) { if (feedback) feedback.textContent = "Não foi possível carregar os equivalentes."; }
 }

 function render() {
  const data = state.data; if (!data) return;
  const s = data.settings || {};
  for (const b of document.querySelectorAll("#eq-basis button")) b.setAttribute("aria-pressed", String(b.dataset.basis === state.basis));
  const setSel = (id, v) => { const sel = $(id); if (sel && sel.value !== v) { sel.value = v; window.tmRefreshAdminSelect?.(sel); } };
  setSel("eq-default-acompanhamento", s.default_basis_acompanhamento || "carbs");
  setSel("eq-default-consulta", s.default_basis_consulta || "kcal");
  const ref = data.reference;
  $("eq-ref-name").textContent = ref ? ref.display_name + " · " + fmt(data.amount_g) + " g" : "Sem alimento de referência";
  $("eq-ref-carbs").textContent = ref ? fmt(ref.carbs_g * data.amount_g / 100) + " g" : "—";
  $("eq-ref-kcal").textContent = ref ? Math.round(ref.kcal * data.amount_g / 100) + " kcal" : "—";
  $("eq-rounding").textContent = (s.round_step || 10) + " g · " + (s.round_small_step || 5) + " g até " + (s.round_small_limit || 50) + " g";
  const body = $("eq-rows"); body.replaceChildren();
  for (const src of data.sources) {
   const tr = el("tr");
   tr.append(el("td", "tm-eq-name", src.name));
   tr.append(el("td", "tm-eq-food", src.cooked_food ? src.cooked_food.display_name : "—"));
   const cg = el("td"); cg.append(el("span", "tm-eq-grams", grams(src.cooked_g))); tr.append(cg);
   tr.append(el("td", "tm-eq-food", src.raw_food ? src.raw_food.display_name : "—"));
   const rg = el("td"); rg.append(el("span", "tm-eq-grams", grams(src.raw_g))); tr.append(rg);
   tr.append(el("td", "tm-eq-words", src.keywords || ""));
   const act = el("td", "tm-eq-actions"); act.setAttribute("data-tm-row-menu", "");
   const edit = el("button", "tm-eq-hidden-action"); edit.type = "button"; edit.setAttribute("aria-label", "Editar " + src.name); edit.addEventListener("click", () => openSource(src));
   const del = el("button", "tm-eq-hidden-action"); del.type = "button"; del.setAttribute("aria-label", "Remover " + src.name); del.addEventListener("click", () => removeSource(src));
   act.append(edit, del); tr.append(act);
   body.append(tr);
  }
  const names = Object.fromEntries(data.sources.map(s => [s.id, s.name]));
  const combos = $("eq-combos"); combos.replaceChildren();
  for (const combo of data.combos) {
   if (!names[combo.a_source_id] || !names[combo.b_source_id]) continue;
   const chip = el("span", "tm-eq-combo");
   chip.append(el("span", "", names[combo.a_source_id] + " + " + names[combo.b_source_id] + " · ½ + ½"));
   const x = el("button", "tm-eq-combo-remove", "×"); x.type = "button"; x.setAttribute("aria-label", "Remover combinação " + names[combo.a_source_id] + " e " + names[combo.b_source_id]);
   x.addEventListener("click", () => removeCombo(combo, names)); chip.append(x); combos.append(chip);
  }
  const add = el("button", "tm-eq-combo-add", "+ Combinação"); add.type = "button"; add.addEventListener("click", openCombo); combos.append(add);
 }

 // ----- ações ----------------------------------------------------------------
 async function openSource(src) {
  await foods();
  const dialog = $("eq-source-dialog");
  $("eq-source-title").textContent = src ? "Editar fonte" : "Nova fonte";
  $("eq-source-id").value = src ? src.id : "";
  $("eq-source-name").value = src ? src.name : "";
  fillFoods($("eq-source-cooked"), src?.cooked_food?.id);
  fillFoods($("eq-source-raw"), src?.raw_food?.id);
  $("eq-source-words").value = src ? src.keywords : "";
  $("eq-source-feedback").textContent = "";
  dialog.showModal(); $("eq-source-name").focus();
 }
 async function saveSource(event) {
  event.preventDefault();
  const body = { id: $("eq-source-id").value || undefined, name: $("eq-source-name").value.trim(), cooked_food_id: $("eq-source-cooked").value || null, raw_food_id: $("eq-source-raw").value || null, keywords: $("eq-source-words").value };
  try { await api("/api/v2/equivalents/sources", { method: "POST", body: JSON.stringify(body) }); $("eq-source-dialog").close(); dishCache = null; await load(); }
  catch (e) { $("eq-source-feedback").textContent = e.message === "invalid_source" ? "Indica o nome e pelo menos um alimento." : "Não foi possível guardar."; }
 }
 async function removeSource(src) {
  if (!window.confirm("Remover «" + src.name + "» dos equivalentes? Os pratos que a usam voltam a «Por definir».")) return;
  try { await api("/api/v2/equivalents/sources/" + encodeURIComponent(src.id), { method: "DELETE" }); dishCache = null; await load(); }
  catch (e) { $("eq-feedback").textContent = "Não foi possível remover."; }
 }
 function openCombo() {
  const data = state.data; if (!data) return;
  for (const id of ["eq-combo-a", "eq-combo-b"]) {
   const sel = $(id); sel.replaceChildren();
   for (const s of data.sources) sel.append(new Option(s.name, s.id));
   window.tmRefreshAdminSelect?.(sel);
  }
  if (data.sources[1]) { $("eq-combo-b").value = data.sources[1].id; window.tmRefreshAdminSelect?.($("eq-combo-b")); }
  $("eq-combo-feedback").textContent = "";
  $("eq-combo-dialog").showModal();
 }
 async function saveCombo(event) {
  event.preventDefault();
  try { await api("/api/v2/equivalents/combos", { method: "POST", body: JSON.stringify({ a_source_id: $("eq-combo-a").value, b_source_id: $("eq-combo-b").value }) }); $("eq-combo-dialog").close(); await load(); }
  catch (e) { $("eq-combo-feedback").textContent = e.message === "duplicate_combo" ? "Esta combinação já existe." : "Escolhe duas fontes diferentes."; }
 }
 async function removeCombo(combo, names) {
  if (!window.confirm("Remover a combinação " + names[combo.a_source_id] + " + " + names[combo.b_source_id] + "?")) return;
  try { await api("/api/v2/equivalents/combos/" + encodeURIComponent(combo.id), { method: "DELETE" }); await load(); }
  catch (e) { $("eq-feedback").textContent = "Não foi possível remover."; }
 }
 async function openSettings() {
  await foods();
  const s = state.data?.settings || {};
  fillFoods($("eq-settings-reference"), state.data?.reference?.id);
  $("eq-settings-step").value = s.round_step || 10;
  $("eq-settings-small").value = s.round_small_step || 5;
  $("eq-settings-limit").value = s.round_small_limit || 50;
  $("eq-settings-feedback").textContent = "";
  $("eq-settings-dialog").showModal();
 }
 async function saveSettings(event) {
  event.preventDefault();
  const body = { round_step: $("eq-settings-step").value, round_small_step: $("eq-settings-small").value, round_small_limit: $("eq-settings-limit").value };
  if ($("eq-settings-reference").value) body.reference_food_id = $("eq-settings-reference").value;
  try { await api("/api/v2/equivalents/settings", { method: "PUT", body: JSON.stringify(body) }); $("eq-settings-dialog").close(); await load(); }
  catch (e) { $("eq-settings-feedback").textContent = "Valores entre 1 e 100 g."; }
 }
 async function saveDefault(key, value) {
  try { await api("/api/v2/equivalents/settings", { method: "PUT", body: JSON.stringify({ [key]: value }) }); const f = $("eq-default-feedback"); if (f) { f.textContent = "Guardado"; setTimeout(() => { f.textContent = ""; }, 1800); } }
  catch (e) { $("eq-feedback").textContent = "Não foi possível guardar."; }
 }

 function bind() {
  const page = $("tm-equivalents-page"); if (!page || page.dataset.bound) return; page.dataset.bound = "1";
  const amount = $("eq-amount");
  const apply = () => { const n = Number(String(amount.value).replace(",", ".")); if (n > 0 && n <= 2000 && n !== state.amount) { state.amount = n; load(); } };
  amount.addEventListener("change", apply);
  amount.addEventListener("keydown", e => { if (e.key === "Enter") { e.preventDefault(); apply(); } });
  amount.addEventListener("input", () => { if ($("eq-amount-list") && [...$("eq-amount-list").options].some(o => o.value === amount.value)) apply(); });
  for (const b of document.querySelectorAll("#eq-basis button")) b.addEventListener("click", () => { if (state.basis !== b.dataset.basis) { state.basis = b.dataset.basis; load(); } });
  $("eq-default-acompanhamento").addEventListener("change", e => saveDefault("default_basis_acompanhamento", e.target.value));
  $("eq-default-consulta").addEventListener("change", e => saveDefault("default_basis_consulta", e.target.value));
  $("eq-new").addEventListener("click", () => openSource(null));
  $("eq-rounding-card").addEventListener("click", openSettings);
  $("eq-ref-card").addEventListener("click", openSettings);
  $("eq-source-form").addEventListener("submit", saveSource);
  $("eq-combo-form").addEventListener("submit", saveCombo);
  $("eq-settings-form").addEventListener("submit", saveSettings);
  for (const b of page.querySelectorAll("[data-eq-close]")) b.addEventListener("click", () => b.closest("dialog").close());
 }

 // ----- Pratos: coluna e editor «Hidratos do prato» ------------------------------
 let dishCache = null, dishLoading = null;
 async function dishData() {
  if (dishCache) return dishCache;
  if (!dishLoading) dishLoading = Promise.all([api("/api/v2/equivalents/dishes"), api("/api/v2/equivalents?amount=100&basis=carbs")])
   .then(([d, lib]) => { dishCache = { dishes: d.dishes || {}, sources: lib.sources || [] }; return dishCache; })
   .finally(() => { dishLoading = null; });
  return dishLoading;
 }
 const SHARE = { "0.3333": "⅓", "0.5": "½", "0.6667": "⅔", "1": "" };
 function chips(entry) {
  const box = el("div", "tm-eq-dish-chips");
  if (!entry || entry.status === "pending") { box.append(el("span", "tm-eq-chip is-pending", "Por definir")); return box; }
  if (entry.status === "none") { box.append(el("span", "tm-eq-chip is-none", "Sem hidratos")); return box; }
  for (const s of entry.sources) {
   const part = entry.sources.length > 1 ? " " + (SHARE[String(s.share)] || Math.round(s.share * 100) + "%") : "";
   box.append(el("span", "tm-eq-chip", s.name + part));
  }
  return box;
 }
 async function decorateDishes() {
  const cells = [...document.querySelectorAll("#tm-menu-recipes-page [data-dish-id] .tm-eq-dish-cell")];
  if (!cells.length) return;
  let data; try { data = await dishData(); } catch (e) { return; }
  for (const cell of cells) cell.replaceChildren(chips(data.dishes[cell.closest("[data-dish-id]").dataset.dishId]));
 }

 // Secção «Hidratos do prato» na janela de edição. Nada é guardado até «Guardar alterações»
 // (commit); sem alterações, a sugestão automática fica como está.
 async function mountDishEditor(dishId, host) {
  const box = el("section", "tm-eq-dish-editor"); host.append(box);
  box.append(el("h4", "tm-eq-dish-title", "Hidratos do prato"));
  let data; try { data = await dishData(); } catch (e) { box.append(el("p", "tm-eq-feedback", "Não foi possível carregar.")); return { commit: async () => {} }; }
  const entry = data.dishes[dishId] || { status: "pending", sources: [] };
  let picked = entry.status === "none" ? [] : entry.sources.map(s => ({ source_id: s.source_id, share: s.share }));
  let none = entry.status === "none", dirty = false;
  // Sugestão incompleta (ex.: «batatas» sem preparação): partes iguais até serem escolhidas.
  if (picked.length && picked.some(p => !p.share)) picked.forEach(p => { p.share = Math.round(10000 / picked.length) / 10000; });
  const list = el("div", "tm-eq-dish-list"); box.append(list);
  const noneBtn = el("button", "tm-eq-none-toggle"); noneBtn.type = "button"; box.append(noneBtn);
  const names = Object.fromEntries(data.sources.map(s => [s.id, s.name]));
  const changed = () => { dirty = true; draw(); };
  const balance = () => {
   if (picked.length === 1) picked[0].share = 1;
   if (picked.length === 2 && Math.abs(picked[0].share + picked[1].share - 1) > .02) { picked[0].share = 0.5; picked[1].share = 0.5; }
   if (picked.length === 3) { picked[0].share = 0.3333; picked[1].share = 0.3333; picked[2].share = 0.3334; }
  };
  function draw() {
   list.replaceChildren();
   noneBtn.textContent = none ? "Tem hidratos" : "Sem hidratos";
   noneBtn.setAttribute("aria-pressed", String(none));
   if (none) return;
   picked.forEach((p, index) => {
    const row = el("div", "tm-eq-dish-row");
    const sel = document.createElement("select"); sel.className = "tm-eq-dish-source"; sel.setAttribute("aria-label", "Fonte de hidratos " + (index + 1));
    for (const s of data.sources) sel.append(new Option(s.name, s.id));
    sel.value = p.source_id;
    sel.addEventListener("change", () => { p.source_id = sel.value; dirty = true; });
    row.append(sel);
    if (picked.length === 2) {
     const seg = el("span", "tm-eq-share"); seg.setAttribute("role", "group"); seg.setAttribute("aria-label", "Proporção de " + (names[p.source_id] || "fonte"));
     for (const [v, t] of [[0.3333, "⅓"], [0.5, "½"], [0.6667, "⅔"]]) {
      const b = el("button", "", t); b.type = "button"; b.setAttribute("aria-pressed", String(Math.abs(p.share - v) < .01));
      b.addEventListener("click", () => { p.share = v; picked[1 - index].share = Math.round((1 - v) * 10000) / 10000; changed(); });
      seg.append(b);
     }
     row.append(seg);
    }
    const x = el("button", "tm-eq-dish-remove"); x.type = "button"; x.setAttribute("aria-label", "Remover fonte");
    x.innerHTML = '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><path d="M7 7l10 10M17 7 7 17"/></svg>';
    x.addEventListener("click", () => { picked.splice(index, 1); balance(); changed(); });
    row.append(x);
    list.append(row);
   });
   if (picked.length < 3) {
    const add = el("button", "tm-eq-dish-add", "+ Fonte"); add.type = "button";
    add.addEventListener("click", () => {
     const free = data.sources.find(s => !picked.some(p => p.source_id === s.id)); if (!free) return;
     picked.push({ source_id: free.id, share: 1 }); balance(); changed();
    });
    list.append(add);
   }
   window.tmEnhanceSelects?.();
  }
  noneBtn.addEventListener("click", () => { none = !none; if (!none && !picked.length && data.sources[0]) picked = [{ source_id: data.sources[0].id, share: 1 }]; changed(); });
  draw();
  return {
   async commit() {
    if (!dirty) return;
    if (!none && !picked.length) { const out = await api("/api/v2/equivalents/dishes/" + encodeURIComponent(dishId), { method: "PUT", body: JSON.stringify({ none: true }) }); data.dishes[dishId] = out.dish; return; }
    const out = await api("/api/v2/equivalents/dishes/" + encodeURIComponent(dishId), { method: "PUT", body: JSON.stringify(none ? { none: true } : { sources: picked }) });
    data.dishes[dishId] = out.dish;
   }
  };
 }

 window.tmEquivalents = { load: () => { bind(); return load(); }, mountDishEditor, decorateDishes, reset: () => { dishCache = null; } };
 window.tmLoadEquivalents = window.tmEquivalents.load;
 const start = () => { bind(); };
 if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start); else start();
})();
