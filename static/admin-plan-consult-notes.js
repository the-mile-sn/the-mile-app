// Planos: notas da última consulta da cliente (só leitura) com visto de «aplicado».
// Pill no topo do plano, «1 nota» junto de cada refeição com nota e um painel lateral.
// Só aparece para pessoas ligadas a uma cliente das Consultas com notas; nos outros planos não muda nada.
(() => {
 "use strict";
 const API = "/api/v2/admin/consultations";
 let notes = null, notesFor = "", loading = null, csrf = "", panelOpen = false, timer = null;

 const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };
 const ctx = () => (typeof window.tmPlanConsultContext === "function" ? window.tmPlanConsultContext() : null);
 const MONTHS = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];
 const dayLabel = iso => { const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso || ""); return m ? Number(m[3]) + " " + MONTHS[Number(m[2]) - 1] : ""; };
 const mealKey = (i, name) => (i + ":" + name).slice(0, 80);
 const isApplied = key => !!(notes && notes.applied && notes.applied[key]);

 async function token() {
  if (csrf) return csrf;
  const me = await fetch("/api/me", {credentials: "same-origin"}).then(r => r.json());
  csrf = me.csrf || ""; return csrf;
 }
 async function load(force) {
  const c = ctx();
  if (!c || !c.athlete_id || !c.plan_type) { notes = null; notesFor = ""; return; }
  const key = c.athlete_id + "|" + c.plan_type;
  if (!force && key === notesFor) return;
  if (loading && !force) return loading;
  loading = (async () => {
   try {
    const r = await fetch(`${API}/plan-notes?athlete_id=${encodeURIComponent(c.athlete_id)}&plan_type=${encodeURIComponent(c.plan_type)}`, {credentials: "same-origin"});
    notes = r.ok ? (await r.json()).notes : null;
   } catch (e) { notes = null; }
   notesFor = key;
  })().finally(() => { loading = null; });
  return loading;
 }
 const items = () => notes ? [...notes.strategy, ...notes.meals] : [];
 const count = () => { const all = items(); return [all.filter(x => isApplied(x.key)).length, all.length]; };

 async function toggle(key) {
  if (!notes) return;
  const on = !isApplied(key);
  notes.applied = {...notes.applied, [key]: on}; if (!on) delete notes.applied[key];
  paint();
  try {
   const r = await fetch(`${API}/sessions/${encodeURIComponent(notes.session_id)}/applied`, {
    method: "POST", credentials: "same-origin",
    headers: {"Content-Type": "application/json", "X-CSRF-Token": await token()},
    body: JSON.stringify({key, applied: on})});
   if (!r.ok) throw Error();
   notes.applied = (await r.json()).applied || {};
  } catch (e) { await load(true); }
  paint();
 }

 function pill() {
  const [done, total] = count();
  const b = el("button", "tm-pcn-pill" + (panelOpen ? " is-open" : "")); b.type = "button";
  b.setAttribute("aria-expanded", String(panelOpen));
  b.append(el("span", "", "Notas da consulta" + (notes.date ? " · " + dayLabel(notes.date) : "")));
  if (total) b.append(el("span", "tm-pcn-count", done + "/" + total));
  b.addEventListener("click", () => { panelOpen = !panelOpen; paint(); });
  return b;
 }
 function check(key, label) {
  const b = el("button", "tm-pcn-check"); b.type = "button";
  const on = isApplied(key);
  b.setAttribute("aria-pressed", String(on)); b.setAttribute("aria-label", (on ? "Aplicado: " : "Marcar como aplicado: ") + label);
  b.addEventListener("click", () => toggle(key));
  return b;
 }
 function item(x, label) {
  const row = el("div", "tm-pcn-item" + (isApplied(x.key) ? " is-applied" : ""));
  const txt = el("div", "tm-pcn-text");
  if (label) txt.append(el("span", "tm-pcn-label", label));
  txt.append(el("span", "", x.text));
  row.append(check(x.key, x.text), txt);
  return row;
 }
 function panel() {
  const p = el("aside", "tm-pcn-panel"); p.setAttribute("role", "dialog"); p.setAttribute("aria-label", "Notas da consulta");
  const head = el("div", "tm-pcn-head");
  head.append(el("strong", "", "Notas da consulta"), el("span", "tm-pcn-muted", [dayLabel(notes.date), notes.professional_name].filter(Boolean).join(" · ")));
  const x = el("button", "tm-pcn-close", "×"); x.type = "button"; x.setAttribute("aria-label", "Fechar");
  x.addEventListener("click", () => { panelOpen = false; paint(); });
  head.append(x); p.append(head);
  if (notes.strategy.length) {
   const s = el("section", "tm-pcn-section"); s.append(el("h4", "", "Estratégia discutida"));
   for (const x of notes.strategy) s.append(item(x)); p.append(s);
  }
  if (notes.meals.length) {
   const s = el("section", "tm-pcn-section"); s.append(el("h4", "", "Por refeição"));
   for (const x of notes.meals) s.append(item(x, x.meal)); p.append(s);
  }
  if (notes.objectives.length) {
   const s = el("section", "tm-pcn-section"); s.append(el("h4", "", "Objetivos críticos"));
   const pills = el("div", "tm-pcn-pills"); for (const o of notes.objectives) pills.append(el("span", "tm-pcn-goal", o));
   s.append(pills); p.append(s);
  }
  const a = el("a", "tm-pcn-link", "Abrir a consulta ↗");
  a.href = "/admin-consultas?booking=" + encodeURIComponent(notes.booking.kind + ":" + notes.booking.id); a.target = "_blank"; a.rel = "noopener";
  p.append(a);
  return p;
 }
 function clear() {
  document.querySelectorAll(".tm-pcn-pill,.tm-pcn-badge,.tm-pcn-panel").forEach(n => n.remove());
 }
 function badgesIn(mealEls, nameSel, c) {
  if (mealEls.length !== c.meals.length) return;
  mealEls.forEach((m, i) => {
   const n = notes.meals.find(x => x.meal_key === mealKey(i, c.meals[i]));
   if (!n) return;
   const host = m.querySelector(nameSel); if (!host) return;
   const on = isApplied(n.key);
   const b = el("button", "tm-pcn-badge" + (on ? " is-applied" : ""), (on ? "✓ " : "") + "1 nota"); b.type = "button";
   b.title = n.text;
   b.addEventListener("click", e => { e.preventDefault(); e.stopPropagation(); panelOpen = true; paint(); });
   host.after(b);
  });
 }
 function paint() {
  observer.disconnect();
  clear();
  const c = ctx();
  if (notes && c && (c.mode === "preview" || c.mode === "editor") && items().length + notes.objectives.length) {
   const bar = c.mode === "preview" ? document.querySelector("#plan-preview .plan-preview-toolbar") : document.querySelector("#plan-editor .plan-editor-heading");
   const before = c.mode === "preview" ? document.getElementById("preview-edit") : document.getElementById("new-plan");
   if (bar) bar.insertBefore(pill(), before && before.parentNode === bar ? before : null);
   if (c.mode === "preview") badgesIn([...document.querySelectorAll("#plan-preview-content .plan-preview-meal")], ".plan-preview-meal-name", c);
   else badgesIn([...document.querySelectorAll("#plan-editor .tm-editor-meal")], ".meal-name strong", c);
   if (panelOpen) document.body.append(panel());
  } else panelOpen = false;
  watch();
 }
 async function refresh(force) {
  await load(force);
  paint();
 }
 const observer = new MutationObserver(() => { clearTimeout(timer); timer = setTimeout(() => refresh(false), 120); });
 function watch() {
  const root = document.getElementById("tm-plan-page") || document.body;
  observer.observe(root, {childList: true, subtree: true});
 }
 document.addEventListener("tm:plan-view-changed", () => refresh(true));
 document.addEventListener("keydown", e => { if (e.key === "Escape" && panelOpen) { panelOpen = false; paint(); } });
 if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", watch); else watch();
})();
