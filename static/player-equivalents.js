"use strict";
/* Equivalentes de hidratos na app (02/01/2027, canvas «Equivalentes · proposta» aprovado).
   - Nos acompanhamentos do plano aparece «Equivalentes ›»: abre a folha de baixo (a mesma
     dos Menus) com as quantidades de cada fonte, uma fonte ou duas (metade de cada),
     cozinhado ou cru.
   - Numa refeição com prato definido nos Menus, os acompanhamentos passam logo às quantidades
     das fontes do prato (ex.: 90 g arroz basmati · 160 g feijão), sem o botão.
   Os valores vêm do backoffice (Biblioteca › Equivalentes) e calculam-se aqui para a quantidade
   do plano, por hidratos ou por energia, conforme a ficha do cliente. */
(() => {
 if (window.tmPlayerEquivalents) return;
 let data = null, loading = null, sheetState = null;
 const T = (pt, en) => (typeof playerText === "function" ? playerText(pt, en) : pt);
 function load() {
  if (!loading) loading = api("/api/v2/player/equivalents").then(r => { data = r && r.equivalents || null; return data; }).catch(() => { loading = null; return null; });
  return loading;
 }
 function round(g) {
  const r = data.rule || {}, step = r.step || 10, small = r.small_step || 5, limit = r.small_limit || 50;
  if (!(g > 0)) return 0;
  const unit = g < limit ? small : step;
  return Math.max(unit, Math.round(g / unit) * unit);
 }
 const key = () => data.basis === "kcal" ? "kcal" : "carbs";
 function amountOf(food) {
  const t = data && data.triggers[food.food_id];
  const g = Number(food.grams);
  return t && g > 0 ? g * t[key()] / 100 : null;
 }
 function gramsFor(amount, per100) {
  const v = per100 && per100[key()];
  return v > 0 && amount > 0 ? round(amount * 100 / v) : null;
 }
 const sourceById = id => (data.sources || []).find(s => s.id === id);
 const unitLabel = amount => data.basis === "kcal" ? Math.round(amount) + " kcal" : Math.round(amount) + T(" g HC", " g carbs");

 // ----- folha «Equivalentes» ----------------------------------------------------
 function close() {
  const st = sheetState; if (!st) return; sheetState = null;
  document.removeEventListener("keydown", st.onKey);
  document.body.classList.remove("consumption-sheet-open");
  st.sheet.classList.remove("is-open"); st.backdrop.classList.remove("is-open");
  setTimeout(() => { st.sheet.remove(); st.backdrop.remove(); }, 270);
  st.previous?.focus?.();
 }
 function segmented(label, options, value, onPick) {
  const seg = document.createElement("div"); seg.className = "tm-eq-seg"; seg.setAttribute("role", "group"); seg.setAttribute("aria-label", label);
  for (const [v, t] of options) {
   const b = document.createElement("button"); b.type = "button"; b.textContent = t; b.setAttribute("aria-pressed", String(v === value));
   b.onclick = () => onPick(v); seg.append(b);
  }
  return seg;
 }
 function row(name, grams) {
  const r = document.createElement("div"); r.className = "tm-eq-row";
  const n = document.createElement("span"); n.textContent = name;
  const g = document.createElement("strong"); g.textContent = grams == null ? "—" : grams + " g";
  r.append(n, g); return r;
 }
 function open(food, title) {
  close();
  const amount = amountOf(food); if (!amount) return;
  let mode = "one", state = "cooked";
  const previous = document.activeElement;
  const backdrop = document.createElement("div"); backdrop.className = "consumption-sheet-backdrop";
  const sheet = document.createElement("section"); sheet.className = "consumption-sheet menu-change-sheet tm-eq-sheet";
  sheet.setAttribute("role", "dialog"); sheet.setAttribute("aria-modal", "true"); sheet.setAttribute("aria-label", T("Equivalentes", "Equivalents"));
  const grabber = document.createElement("div"); grabber.className = "consumption-sheet-grabber"; grabber.setAttribute("aria-hidden", "true");
  const head = document.createElement("div"); head.className = "consumption-sheet-head";
  const titles = document.createElement("div"); titles.className = "consumption-sheet-titles";
  const strong = document.createElement("strong"); strong.textContent = title || T("Acompanhamentos", "Sides");
  const sub = document.createElement("small"); sub.className = "tm-eq-sub"; sub.textContent = food.quantity + " · " + unitLabel(amount);
  titles.append(strong, sub);
  head.append(document.createElement("span"), titles, document.createElement("span"));
  const body = document.createElement("div"); body.className = "consumption-sheet-body tm-eq-body";
  const controls = document.createElement("div"); controls.className = "tm-eq-controls";
  const list = document.createElement("div"); list.className = "tm-eq-list";
  const paint = () => {
   controls.replaceChildren(
    segmented(T("Fontes", "Sources"), [["one", T("Uma fonte", "One source")], ["two", T("Duas fontes", "Two sources")]], mode, v => { mode = v; paint(); }),
    segmented(T("Estado", "State"), [["cooked", T("Cozinhado", "Cooked")], ["raw", T("Cru", "Raw")]], state, v => { state = v; paint(); }));
   list.replaceChildren();
   if (mode === "one") {
    const card = document.createElement("div"); card.className = "tm-eq-card";
    for (const s of data.sources) card.append(row(s.name, gramsFor(amount, s[state])));
    list.append(card);
   } else {
    for (const [a, b] of data.combos || []) {
     const sa = sourceById(a), sb = sourceById(b); if (!sa || !sb) continue;
     const card = document.createElement("div"); card.className = "tm-eq-card";
     const cap = document.createElement("span"); cap.className = "tm-eq-cap"; cap.textContent = sa.name + " + " + sb.name;
     card.append(cap, row(sa.name, gramsFor(amount / 2, sa[state])), row(sb.name, gramsFor(amount / 2, sb[state])));
     list.append(card);
    }
    if (!list.children.length) { const p = document.createElement("p"); p.className = "tm-eq-empty"; p.textContent = T("Sem combinações definidas.", "No combinations set."); list.append(p); }
   }
  };
  body.append(controls, list);
  sheet.append(grabber, head, body);
  const onKey = e => { if (e.key === "Escape") close(); };
  document.addEventListener("keydown", onKey);
  backdrop.onclick = close;
  let dragStart = null;
  for (const handle of [grabber, head]) {
   handle.addEventListener("touchstart", e => { dragStart = e.touches[0].clientY; }, { passive: true });
   handle.addEventListener("touchend", e => { if (dragStart !== null && e.changedTouches[0].clientY - dragStart > 60) close(); dragStart = null; }, { passive: true });
  }
  sheetState = { sheet, backdrop, onKey, previous };
  document.body.append(backdrop, sheet);
  document.body.classList.add("consumption-sheet-open");
  paint();
  requestAnimationFrame(() => { backdrop.classList.add("is-open"); sheet.classList.add("is-open"); });
 }

 // ----- linha de acompanhamento com o botão ----------------------------------------
 function decorate(line, food) {
  if (!line || !food || food.kind !== "food" || !food.food_id) return;
  line._tmEqFood = food;
  load().then(d => {
   if (!d || !line.isConnected && !line.parentNode || !d.triggers[food.food_id] || !(Number(food.grams) > 0) || !d.sources.length) return;
   if (line.querySelector(".tm-eq-open") || line.dataset.tmEqDish) return;
   line.classList.add("tm-eq-line");
   const button = document.createElement("button"); button.type = "button"; button.className = "tm-eq-open";
   button.textContent = T("Equivalentes", "Equivalents");
   button.setAttribute("aria-label", T("Ver equivalentes de ", "See equivalents for ") + (food.name || ""));
   button.addEventListener("click", e => { e.preventDefault(); e.stopPropagation(); open(food, T("Acompanhamentos", "Sides")); });
   line.append(button);
  });
 }

 // ----- refeição com prato definido ------------------------------------------------
 // Troca só as linhas de acompanhamento do plano pelas fontes do prato; o resto fica.
 function applyDish(host, dishId) {
  if (!host || !dishId) return;
  load().then(d => {
   if (!d || !host.isConnected) return;
   const dish = d.dishes[dishId];
   if (!dish || dish.none || !dish.sources.length) return;
   const lines = [...host.querySelectorAll(".foods")].filter(l => l._tmEqFood && d.triggers[l._tmEqFood.food_id]);
   if (!lines.length) return;
   const amount = lines.reduce((sum, l) => sum + (amountOf(l._tmEqFood) || 0), 0);
   if (!(amount > 0)) return;
   const first = lines[0];
   for (const s of dish.sources) {
    const src = sourceById(s.source_id); if (!src) continue;
    const g = gramsFor(amount * s.share, src.cooked || src.raw); if (!g) continue;
    const p = document.createElement("div"); p.className = "foods tm-eq-dish-line"; p.dataset.tmEqDish = "1";
    p.textContent = g + " g · " + src.name;
    first.before(p);
   }
   for (const l of lines) l.remove();
  });
 }

 window.tmPlayerEquivalents = { load, decorate, applyDish, open };
})();
