"use strict";
/* Equivalentes de hidratos na app (02/01/2027, canvas «Equivalentes · proposta» aprovado).
   Jogador:
   - nos acompanhamentos do plano aparece «Equivalentes ›»: folha de baixo (a mesma dos Menus) com
     as quantidades de cada fonte, uma fonte ou duas (metade de cada), cozinhado ou cru;
   - numa refeição com prato definido, os acompanhamentos passam às fontes do prato (com a palavra
     do prato, ex.: «Feijão encarnado») e a proteína ao nome do prato; tocar ajusta (− / +) e a
     outra fonte acerta para os mesmos hidratos. O ajuste fica para o dia e o chef vê-o.
   Chef: no prato de cada refeição, «Quantidades» do jogador em cozinhado (por defeito) ou cru,
   com o mesmo «Ajustar». Valores do backoffice (Biblioteca › Equivalentes); cálculo aqui. */
(() => {
 if (window.tmPlayerEquivalents) return;
 const isChef = typeof renderChefMenuDay === "function";
 const endpoint = isChef ? "/api/v2/chef/equivalents" : "/api/v2/player/equivalents";
 let data = null, loading = null, sheetState = null;
 const T = (pt, en) => {
  if (typeof playerText === "function") return playerText(pt, en);
  try { return typeof lang !== "undefined" && lang === "en" ? en : pt; } catch (e) { return pt; }
 };
 async function get(url) { return isChef ? request(url) : api(url); }
 async function put(url, body) {
  if (isChef) return request(url, "PUT", body);
  return api(url, { method: "PUT", headers: { "Content-Type": "application/json", "X-CSRF-Token": typeof playerCsrf === "string" ? playerCsrf : "" }, body: JSON.stringify(body) });
 }
 function load() {
  if (!loading) loading = get(endpoint).then(r => { data = r && r.equivalents || null; return data; }).catch(() => { loading = null; return null; });
  return loading;
 }
 function round(g) {
  const r = data.rule || {}, step = r.step || 10, small = r.small_step || 5, limit = r.small_limit || 50;
  if (!(g > 0)) return 0;
  const unit = g < limit ? small : step;
  return Math.max(unit, Math.round(g / unit) * unit);
 }
 const unitOf = g => { const r = data.rule || {}; return g < (r.small_limit || 50) ? (r.small_step || 5) : (r.step || 10); };
 const key = () => data.basis === "kcal" ? "kcal" : "carbs";
 function amountOf(food) {
  const t = data && food && data.triggers[food.food_id];
  const g = Number(food && food.grams);
  return t && g > 0 ? g * t[key()] / 100 : null;
 }
 function gramsFor(amount, per100) {
  const v = per100 && per100[key()];
  return v > 0 && amount > 0 ? round(amount * 100 / v) : null;
 }
 const sourceById = id => (data.sources || []).find(s => s.id === id);
 const unitLabel = amount => data.basis === "kcal" ? Math.round(amount) + " kcal" : Math.round(amount) + T(" g HC", " g carbs");

 // ----- folhas de baixo -----------------------------------------------------------
 function close() {
  const st = sheetState; if (!st) return; sheetState = null;
  document.removeEventListener("keydown", st.onKey);
  document.body.classList.remove("consumption-sheet-open", "tm-eq-sheet-open");
  st.sheet.classList.remove("is-open"); st.backdrop.classList.remove("is-open");
  setTimeout(() => { st.sheet.remove(); st.backdrop.remove(); }, 270);
  st.previous?.focus?.();
 }
 function sheet(titleText, subText, { left, right } = {}) {
  close();
  const previous = document.activeElement;
  const backdrop = document.createElement("div"); backdrop.className = "consumption-sheet-backdrop tm-eq-backdrop";
  const el = document.createElement("section"); el.className = "consumption-sheet menu-change-sheet tm-eq-sheet";
  el.setAttribute("role", "dialog"); el.setAttribute("aria-modal", "true"); el.setAttribute("aria-label", titleText);
  const grabber = document.createElement("div"); grabber.className = "consumption-sheet-grabber"; grabber.setAttribute("aria-hidden", "true");
  const head = document.createElement("div"); head.className = "consumption-sheet-head";
  const titles = document.createElement("div"); titles.className = "consumption-sheet-titles";
  const strong = document.createElement("strong"); strong.textContent = titleText;
  const sub = document.createElement("small"); sub.className = "tm-eq-sub"; sub.textContent = subText;
  titles.append(strong, sub);
  head.append(left || document.createElement("span"), titles, right || document.createElement("span"));
  const body = document.createElement("div"); body.className = "consumption-sheet-body tm-eq-body";
  el.append(grabber, head, body);
  const onKey = e => { if (e.key === "Escape") close(); };
  document.addEventListener("keydown", onKey);
  backdrop.onclick = close;
  let dragStart = null;
  for (const handle of [grabber, head]) {
   handle.addEventListener("touchstart", e => { dragStart = e.touches[0].clientY; }, { passive: true });
   handle.addEventListener("touchend", e => { if (dragStart !== null && e.changedTouches[0].clientY - dragStart > 60) close(); dragStart = null; }, { passive: true });
  }
  sheetState = { sheet: el, backdrop, onKey, previous };
  document.body.append(backdrop, el);
  document.body.classList.add("consumption-sheet-open", "tm-eq-sheet-open");
  requestAnimationFrame(() => { backdrop.classList.add("is-open"); el.classList.add("is-open"); });
  return body;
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
 const stateSeg = (state, pick) => segmented(T("Estado", "State"), [["cooked", T("Cozinhado", "Cooked")], ["raw", T("Cru", "Raw")]], state, pick);

 // Folha «Equivalentes» (uma fonte / duas fontes).
 function open(food) {
  const amount = amountOf(food); if (!amount) return;
  let mode = "one", state = "cooked";
  const body = sheet(T("Acompanhamentos", "Sides"), food.quantity + " · " + unitLabel(amount));
  const controls = document.createElement("div"); controls.className = "tm-eq-controls";
  const list = document.createElement("div"); list.className = "tm-eq-list";
  const paint = () => {
   controls.replaceChildren(
    segmented(T("Fontes", "Sources"), [["one", T("Uma fonte", "One source")], ["two", T("Duas fontes", "Two sources")]], mode, v => { mode = v; paint(); }),
    stateSeg(state, v => { state = v; paint(); }));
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
  paint();
 }

 // ----- prato definido: quantidades das fontes do prato ---------------------------------
 // Linhas sugeridas (cozinhado) ou as do ajuste guardado para esse dia, se for o mesmo prato.
 function dishRows(amount, dishId, date, meal) {
  const dish = data.dishes[dishId];
  if (!dish || dish.none || !dish.sources.length || !(amount > 0)) return null;
  const adj = data.adjustments?.[date + "|" + meal];
  const saved = adj && adj.dish_id === dishId ? adj.grams : null;
  const rows = [];
  for (const s of dish.sources) {
   const src = sourceById(s.source_id); if (!src) continue;
   const cooked = src.cooked || src.raw;
   const g = saved && saved[src.id] != null ? Number(saved[src.id]) : gramsFor(amount * s.share, cooked);
   if (g == null) continue;
   rows.push({ id: src.id, name: s.label || src.name, src, cooked_g: g, share: s.share });
  }
  return rows.length ? { rows, adjusted: !!saved, by: saved ? adj.by : null } : null;
 }
 // Cru a partir do cozinhado, com os mesmos hidratos (ou energia).
 function rawOf(r) {
  const c = r.src.cooked || r.src.raw, raw = r.src.raw;
  if (!raw || !c) return null;
  return gramsFor(r.cooked_g * c[key()] / 100, raw);
 }

 // Folha «Ajustar»: − / + numa fonte; as outras acertam para os mesmos hidratos.
 function openAdjust({ amount, dishId, date, meal, rows, adjusted, onSaved }) {
  const values = rows.map(r => ({ ...r }));
  const per = r => (r.src.cooked || r.src.raw)[key()] / 100;
  const cancel = document.createElement("button"); cancel.type = "button"; cancel.className = "consumption-sheet-cancel"; cancel.textContent = T("Cancelar", "Cancel");
  const save = document.createElement("button"); save.type = "button"; save.className = "consumption-sheet-save"; save.textContent = T("Guardar", "Save");
  const body = sheet(T("Ajustar", "Adjust"), unitLabel(amount), { left: cancel, right: save });
  cancel.onclick = close;
  const list = document.createElement("div"); list.className = "tm-eq-card";
  const error = document.createElement("p"); error.className = "menu-change-error"; error.setAttribute("role", "alert");
  const rebalance = changed => {
   if (values.length < 2) return;
   const others = values.filter((_, i) => i !== changed);
   const used = values[changed].cooked_g * per(values[changed]);
   const left = Math.max(0, amount - used);
   const totalShare = others.reduce((s, v) => s + (v.share || 1), 0) || 1;
   for (const v of others) v.cooked_g = left > 0 ? round(left * (v.share || 1) / totalShare / per(v)) : 0;
  };
  const paint = () => {
   list.replaceChildren();
   values.forEach((v, i) => {
    const r = document.createElement("div"); r.className = "tm-eq-row tm-eq-adjust-row";
    const name = document.createElement("span"); name.textContent = v.name;
    const minus = document.createElement("button"); minus.type = "button"; minus.className = "tm-eq-step"; minus.textContent = "−"; minus.setAttribute("aria-label", T("Menos ", "Less ") + v.name);
    const value = document.createElement("strong"); value.textContent = v.cooked_g + " g";
    const plus = document.createElement("button"); plus.type = "button"; plus.className = "tm-eq-step"; plus.textContent = "+"; plus.setAttribute("aria-label", T("Mais ", "More ") + v.name);
    minus.onclick = () => { v.cooked_g = Math.max(0, v.cooked_g - unitOf(v.cooked_g - 1)); rebalance(i); paint(); };
    plus.onclick = () => { v.cooked_g = v.cooked_g + unitOf(v.cooked_g); rebalance(i); paint(); };
    r.append(name, minus, value, plus); list.append(r);
   });
  };
  save.onclick = async () => {
   error.textContent = ""; save.disabled = true;
   try {
    const grams = Object.fromEntries(values.map(v => [v.id, v.cooked_g]));
    const out = await put(endpoint + "/adjustments", { date, meal, dish_id: dishId, grams });
    data.adjustments = data.adjustments || {}; data.adjustments[date + "|" + meal] = out.adjustment;
    close(); onSaved?.();
   } catch (e) { error.textContent = e.message || T("Não foi possível guardar.", "Could not save."); save.disabled = false; }
  };
  body.append(list, error);
  if (adjusted) {
   const reset = document.createElement("button"); reset.type = "button"; reset.className = "tm-eq-reset"; reset.textContent = T("Repor sugestão", "Reset to suggestion");
   reset.onclick = async () => {
    error.textContent = "";
    try { await put(endpoint + "/adjustments", { date, meal, reset: true }); delete data.adjustments[date + "|" + meal]; close(); onSaved?.(); }
    catch (e) { error.textContent = e.message || T("Não foi possível guardar.", "Could not save."); }
   };
   body.append(reset);
  }
  paint();
 }

 // ----- jogador: linha de acompanhamento com o botão ---------------------------------
 function decorate(line, food) {
  if (!line || !food || food.kind !== "food" || !food.food_id) return;
  line._tmEqFood = food;
  load().then(d => {
   if (!d || !line.parentNode || !d.triggers[food.food_id] || !(Number(food.grams) > 0) || !d.sources.length) return;
   const box = line.parentNode;
   if (line.dataset.tmEqDish || box.querySelector(":scope > .tm-eq-link")) return;
   placeAfterFoods(line, textLink(T("Ver equivalentes", "View equivalents"),
    T("Ver equivalentes de ", "View equivalents for ") + (food.name || ""), () => open(food)));
  });
 }

 const PENCIL = "<svg class=\"hugeicon\" xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"0 0 24 24\" width=\"18\" height=\"18\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.5\" stroke-linecap=\"round\" stroke-linejoin=\"round\" aria-hidden=\"true\"><path d=\"M15.2141 5.98239L16.6158 4.58063C17.39 3.80646 18.6452 3.80646 19.4194 4.58063C20.1935 5.3548 20.1935 6.60998 19.4194 7.38415L18.0176 8.78591M15.2141 5.98239L6.98023 14.2163C5.93493 15.2616 5.41226 15.7842 5.05637 16.4211C4.70047 17.058 4.3424 18.5619 4 20C5.43809 19.6576 6.94199 19.2995 7.57889 18.9436C8.21579 18.5877 8.73844 18.0651 9.78375 17.0198L18.0176 8.78591M15.2141 5.98239L18.0176 8.78591\"/><path d=\"M11 20H17\"/></svg>";
 // Ação em texto à direita, como «Ver porções ›» e «Editar refeição ›».
 function textLink(text, aria, onClick) {
  const b = document.createElement("button"); b.type = "button"; b.className = "tm-eq-link";
  b.append(document.createTextNode(text));
  b.insertAdjacentHTML("beforeend", '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9.5 6.5 15 12l-5.5 5.5"/></svg>');
  b.setAttribute("aria-label", aria);
  b.addEventListener("click", e => { e.preventDefault(); e.stopPropagation(); onClick(); });
  return b;
 }
 // No fim dos alimentos e notas da opção; «Ver porções ›», se já lá estiver, fica por baixo.
 function placeAfterFoods(anchor, link) {
  const box = anchor.parentNode; if (!box) return;
  const portions = box.querySelector(":scope > .tm-daily-portions-action");
  if (portions) portions.before(link); else box.append(link);
 }
 function editButton(label, onClick) {
  const b = document.createElement("button"); b.type = "button"; b.className = "tm-eq-edit";
  b.setAttribute("aria-label", label); b.title = label; b.innerHTML = PENCIL;
  b.onclick = e => { e.stopPropagation(); onClick(); };
  return b;
 }

 // ----- jogador: refeição com prato definido --------------------------------------
 // «line»: classe das linhas de alimentos (jogador «foods», chef «chef-option-food»).
 function applyDish(host, dishId, { date, meal, line = "foods" } = {}) {
  if (!host || !dishId) return;
  load().then(d => {
   if (!d || !host.isConnected) return;
   const lines = [...host.querySelectorAll("." + line)].filter(l => l._tmEqFood && d.triggers[l._tmEqFood.food_id]);
   if (!lines.length) return;
   const amount = lines.reduce((sum, l) => sum + (amountOf(l._tmEqFood) || 0), 0);
   const result = dishRows(amount, dishId, date, meal); if (!result) return;
   const group = document.createElement("div"); group.className = "tm-eq-dish-group";
   const paint = () => {
    const now = dishRows(amount, dishId, date, meal) || result;
    group.replaceChildren();
    const list = document.createElement("div"); list.className = "tm-eq-dish-lines";
    for (const r of now.rows) {
     const p = document.createElement("div"); p.className = line + " tm-eq-dish-line"; p.dataset.tmEqDish = "1";
     p.textContent = r.cooked_g + " g · " + r.name; list.append(p);
    }
    group.append(list);
    host.querySelector(":scope .tm-eq-link[data-adjust]")?.remove();
    if (now.rows.length > 1 && date && meal) {
     const link = textLink(T("Ajustar quantidades", "Adjust quantities"), T("Ajustar quantidades", "Adjust quantities"),
      () => openAdjust({ amount, dishId, date, meal, rows: now.rows, adjusted: now.adjusted, onSaved: paint }));
     link.dataset.adjust = "1";
     placeAfterFoods(group, link);
    }
   };
   lines[0].before(group);
   for (const l of lines) l.remove();
   host.querySelectorAll(".tm-eq-link:not([data-adjust])").forEach(el => el.remove());
   paint();
   // Proteína do plano («Carne ou peixe») com o nome do prato (ex.: «Alcatra»).
   const protein = d.dishes[dishId]?.protein;
   const proteinLines = protein ? [...host.querySelectorAll("." + line)].filter(l => l._tmEqFood && (d.proteins || []).includes(l._tmEqFood.food_id)) : [];
   if (proteinLines.length === 1) proteinLines[0].textContent = proteinLines[0]._tmEqFood.quantity + " · " + protein;
  });
 }

 // ----- chef: quantidades no prato de cada refeição -------------------------------
 function mountChef(slot, { date, meal, dishId, options }) {
  if (!slot || !dishId || !Array.isArray(options) || !options.length) return;
  load().then(d => {
   if (!d || !slot.isConnected) return;
   // Com várias opções no plano, conta a primeira.
   const amount = (options[0].items || []).reduce((sum, food) => sum + (food.kind === "food" ? amountOf(food) || 0 : 0), 0);
   if (!(amount > 0)) return;
   let state = "cooked";
   const box = document.createElement("div"); box.className = "tm-eq-chef";
   const paint = () => {
    const result = dishRows(amount, dishId, date, meal);
    box.replaceChildren();
    if (!result) { box.remove(); return; }
    const head = document.createElement("div"); head.className = "tm-eq-chef-head";
    const title = document.createElement("span"); title.className = "tm-eq-chef-title"; title.textContent = T("Quantidades", "Quantities");
    head.append(title);
    if (result.rows.length > 1) {
     head.append(editButton(T("Ajustar quantidades", "Adjust quantities"),
      () => openAdjust({ amount, dishId, date, meal, rows: result.rows, adjusted: result.adjusted, onSaved: paint })));
    }
    head.append(stateSeg(state, v => { state = v; paint(); }));
    box.append(head);
    for (const r of result.rows) box.append(row(r.name, state === "raw" ? rawOf(r) : r.cooked_g));
    if (result.adjusted) {
     const note = document.createElement("small"); note.className = "tm-eq-chef-note";
     note.textContent = result.by === "player" ? T("Ajustado pelo jogador", "Adjusted by the player") : T("Ajustado", "Adjusted");
     box.append(note);
    }
   };
   slot.append(box);
   paint();
  });
 }

 window.tmPlayerEquivalents = { load, decorate, applyDish, open, mountChef };
})();
