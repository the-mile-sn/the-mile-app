"use strict";
/* Consultas: lista (Hoje / Por tratar / Todos), ficha do cliente e modo consulta
   (Nota → Fecho). Lê marcações e perfis; escreve apenas o registo da consulta. */
(() => {
 const $ = id => document.getElementById(id);
 const root = $("tm-cq-root"), auth = $("tm-cq-auth");
 // Menu principal recolhido (ícones) como no Início; abre ao passar o rato.
 root.classList.add("tm-sidebar-hover-enabled");
 setTimeout(() => {
  for (const a of root.querySelectorAll(".tm-admin-nav-link")) {
   const label = a.querySelector("span:not(.tm-admin-nav-icon)")?.textContent?.trim();
   if (label && !a.hasAttribute("title")) a.setAttribute("title", label);
   if (label && !a.hasAttribute("aria-label")) a.setAttribute("aria-label", label);
  }
 }, 0);
 if (!root || !auth) return;
 const API = "/api/v2/admin/consultations";
 // Conta de nutricionista (18/12/2026): só o que os acessos dela permitem; administradores veem tudo.
 let ME = null;
 const can = area => !ME || ME.role === "admin" || (ME.access && ME.access[area] && ME.access[area] !== "none");
 // Nutricionistas abrem Planos na página própria (/create-plan), sem o resto do backoffice.
 const planBase = () => ME && ME.role === "nutritionist" ? "/create-plan?" : "/?nav=create-plan&";
 const MONTHS = ["jan","fev","mar","abr","mai","jun","jul","ago","set","out","nov","dez"];
 const WEEKDAYS = ["domingo","segunda","terça","quarta","quinta","sexta","sábado"];
 const INDICATORS = [["adherence","Adesão ao plano"],["energy","Energia nos treinos"],["sleep","Sono"],
  ["digestion","Conforto digestivo"],["hunger","Fome e saciedade"],["hydration","Hidratação"]];
 const MESSAGES = {stale_session:"Esta consulta foi alterada noutro lado. Recarreguei os dados.",
  session_closed:"Esta consulta já está fechada.", booking_not_linked:"Esta marcação ainda não está ligada a um perfil.",
  invalid_objectives:"Confirma os objetivos.", invalid_next_weeks:"Escolhe quando é a próxima consulta.",
  stale_assessment:"A avaliação foi alterada noutro lado. Sai e volta a entrar na consulta.", invalid_measures:"Confirma as medições."};
 let csrf = "", data = null, filter = "all", query = "", openClient = null, focus = null, saveTimer = null, saving = false, dirty = false;

 const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = String(text); return n; };
 const initials = name => (name || "?").split(/\s+/).filter(Boolean).slice(0, 2).map(w => w[0].toUpperCase()).join("");
 // Avatar com fotografia quando existe (17/12/2026); sem fotografia ficam as iniciais.
 function avatar(name, url, cls) {
  const a = el("span", "tm-cq-avatar" + (cls ? " " + cls : ""), initials(name));
  if (url) { const img = el("img"); img.src = url; img.alt = ""; img.loading = "lazy"; img.addEventListener("error", () => img.remove()); a.append(img); }
  return a;
 }
 const photoOf = clientId => ((data && data.clients) || []).find(x => x.id === clientId)?.photo_url || "";
 const dayLabel = iso => { const d = new Date(iso + "T12:00:00Z"); return `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]}`; };
 const longDay = iso => { const d = new Date(iso + "T12:00:00Z"); return `${WEEKDAYS[d.getUTCDay()]}, ${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]}`; };
 const ageOf = birth => { if (!birth) return ""; const b = new Date(birth + "T12:00:00"), n = new Date(); let a = n.getFullYear() - b.getFullYear(); if (n < new Date(n.getFullYear(), b.getMonth(), b.getDate())) a--; return a + " anos"; };
 const feedback = (msg, error) => { const f = $("tm-cq-feedback"); f.textContent = msg || ""; f.classList.toggle("is-error", !!error); };

 // Avaliações (admin-assessments.js) usam um «request» global; nesta página não existe.
 if (!window.request) window.request = async (path, opts = {}) => {
  const write = opts.method && opts.method !== "GET";
  if (write && !csrf) { const me = await fetch("/api/me", {credentials: "same-origin"}).then(r => r.json()).catch(() => ({})); csrf = me.csrf || ""; }
  const res = await fetch(path, {credentials: "same-origin", cache: "no-store", ...opts,
   headers: {"Accept": "application/json", ...(opts.body ? {"Content-Type": "application/json"} : {}), ...(write ? {"X-CSRF-Token": csrf} : {})}});
  const out = await res.json().catch(() => ({error: "Resposta inválida do servidor"}));
  if (!res.ok) throw Error(out.error || "Pedido falhou");
  return out;
 };
 async function api(path, options = {}) {
  const write = options.method && options.method !== "GET";
  const res = await fetch(path, {credentials: "same-origin", cache: "no-store", ...options,
   headers: {"Accept": "application/json", ...(write ? {"Content-Type": "application/json", "X-CSRF-Token": csrf} : {})}});
  const body = await res.json().catch(() => ({}));
  if (!res.ok) { const e = Error(MESSAGES[body.error] || "Não foi possível concluir. Tenta novamente."); e.code = body.error; throw e; }
  return body;
 }

 /* ---------- lista ---------- */
 function itemStatus(it) {
  if (it.session_status === "closed") return ["done", "Consulta fechada"];
  if (it.session_status === "open") return ["pending", "Em curso · falta fechar"];
  if (it.first_visit) return ["info", "Primeira consulta"];
  return ["info", "Seguimento"];
 }
 function listRow(name, sub, right, dot, onClick, active) {
  const b = el("button", "tm-cq-row" + (active ? " is-active" : "")); b.type = "button";
  const av = el("span", "tm-cq-avatar", initials(name));
  const copy = el("span", "tm-cq-row-copy");
  copy.append(el("strong", "", name));
  const s = el("span", "tm-cq-row-sub"); if (dot) s.append(el("i", "tm-cq-dot is-" + dot)); s.append(document.createTextNode(sub)); copy.append(s);
  b.append(av, copy, el("span", "tm-cq-row-time", right));
  b.addEventListener("click", onClick);
  return b;
 }
 // Consultas (fase 2, 10/12/2026): uma lista de clientes — sem «Hoje / Por tratar / Todos».
 // As consultas do dia vivem no Início e na Agenda; aqui cada cliente mostra a próxima e o que falta fechar.
 function directoryRows() {
  if (!data) return [];
  const pendingBy = {}, todayBy = {};
  for (const it of data.pending) (pendingBy[it.client_id] = pendingBy[it.client_id] || []).push(it);
  for (const it of data.today) if (it.session_status !== "closed") (todayBy[it.client_id] = todayBy[it.client_id] || []).push(it);
  for (const it of data.today) if (it.session_status === "open") (pendingBy[it.client_id] = pendingBy[it.client_id] || []).push(it);
  return data.clients.map(c => ({c, pending: pendingBy[c.id] || [], today: todayBy[c.id] || []}));
 }
 function bookingWhen(bk) {
  if (!bk) return "";
  const day = bk.day || bk.date || "";
  const hhmm = bk.start || (bk.start_minute != null ? String(Math.floor(bk.start_minute / 60)).padStart(2, "0") + ":" + String(bk.start_minute % 60).padStart(2, "0") : "");
  return (day === (data && data.date) ? "Hoje" : dayLabel(day)) + (hhmm ? " · " + hhmm : "");
 }
 function renderList() {
  const list = $("tm-cq-list"); list.replaceChildren();
  if (!data) return;
  const q = query.trim().toLowerCase();
  const all = directoryRows();
  const counts = {all: all.length, booked: all.filter(r => r.c.next_booking).length, pending: all.filter(r => r.pending.length).length};
  for (const b of document.querySelectorAll(".tm-cd-filters [data-filter]")) {
   b.setAttribute("aria-pressed", String(b.dataset.filter === filter));
   b.querySelector("span").textContent = counts[b.dataset.filter] ? String(counts[b.dataset.filter]) : "";
   b.classList.toggle("is-attention", b.dataset.filter === "pending" && counts.pending > 0);
  }
  let rows = all.filter(r => !q || [r.c.name, r.c.email, r.c.phone].some(v => (v || "").toLowerCase().includes(q)));
  if (filter === "booked") rows = rows.filter(r => r.c.next_booking);
  if (filter === "pending") rows = rows.filter(r => r.pending.length);
  // Primeiro quem tem consulta hoje, depois as próximas por data, depois as restantes por nome.
  const key = r => r.today.length ? "0" + r.today[0].start : r.c.next_booking ? "1" + (r.c.next_booking.day || "") : "2" + (r.c.name || "").toLowerCase();
  rows.sort((x, y) => key(x) < key(y) ? -1 : key(x) > key(y) ? 1 : 0);
  if (!rows.length) {
   list.append(el("p", "tm-cq-empty", q ? "Nenhuma cliente com esse nome." : filter === "pending" ? "Nada por fechar." : filter === "booked" ? "Nenhuma cliente com consulta marcada." : "Ainda não há clientes de consulta."));
   return;
  }
  const head = el("div", "tm-cd-row is-head");
  head.append(el("span", "", "Cliente"), el("span", "", "Próxima consulta"), el("span", "", "Última"), el("span", ""));
  list.append(head);
  for (const r of rows) {
   const b = el("button", "tm-cd-row" + (openClient === r.c.id ? " is-active" : "")); b.type = "button";
   const who = el("span", "tm-cd-who");
   who.append(avatar(r.c.name, r.c.photo_url));
   const copy = el("span", "tm-cd-who-copy");
   copy.append(el("strong", "", r.c.name));
   if (r.c.status === "pending") copy.append(el("small", "tm-cq-muted", "Perfil por confirmar"));
   who.append(copy);
   const next = el("span", "tm-cd-next");
   if (r.today.length) next.append(el("span", "tm-cd-tag is-today", "Hoje · " + r.today[0].start));
   else if (r.c.next_booking) next.textContent = bookingWhen(r.c.next_booking);
   else next.append(el("span", "tm-cq-muted tm-cd-none", r.c.last_booking ? "Última " + dayLabel(r.c.last_booking.day || "") : "Sem consultas"));
   const lastB = el("span", "tm-cd-last tm-cq-muted", r.c.last_booking ? dayLabel(r.c.last_booking.day || "") : "—");
   const flags = el("span", "tm-cd-flags");
   if (r.pending.length) flags.append(el("span", "tm-cd-tag is-pending", r.pending.length === 1 ? "Por fechar" : r.pending.length + " por fechar"));
   b.append(who, next, lastB, flags);
   b.addEventListener("click", () => selectClient(r.c.id));
   list.append(b);
  }
 }

 async function loadWorkspace() {
  // 30/12/2026: se a primeira carga falhar, a lista mostra o erro comum com «Tentar de novo».
  try { data = await api(API); }
  catch (e) {
   const list = $("tm-cq-list");
   if (!data && list) {
    const box = el("div", "tm-load-error"), retry = el("button", "tm-load-retry", "Tentar de novo"); retry.type = "button";
    retry.addEventListener("click", () => { list.replaceChildren(el("p", "tm-cq-empty tm-loading", "A carregar consultas…")); loadWorkspace().catch(() => {}); });
    box.append(el("span", "", "Não foi possível carregar as consultas."), retry); list.replaceChildren(box);
   }
   throw e;
  }
  renderList();
 }

 /* ---------- ficha ---------- */
 function showDirectory(push) {
  openClient = null;
  $("tm-cq-detail").hidden = true; $("tm-cq-detail").replaceChildren();
  $("tm-cd-directory").hidden = false;
  if (push) history.pushState({}, "", location.pathname);
  renderList();
 }
 async function selectClient(id, push = true) {
  openClient = id;
  if (push && new URLSearchParams(location.search).get("client") !== id) history.pushState({client: id}, "", "?client=" + encodeURIComponent(id));
  $("tm-cd-directory").hidden = true;
  const host = $("tm-cq-detail"); host.hidden = false; host.replaceChildren(el("p", "tm-cq-empty tm-loading", "A carregar…"));
  window.scrollTo(0, 0);
  try { renderDetail(await api(API + "/clients/" + encodeURIComponent(id))); }
  catch (e) { host.replaceChildren(el("p", "tm-cq-empty", e.message)); }
 }
 // Ficha da cliente (10/12/2026): tudo num olhar — alertas, objetivos, evolução, treino, rotina e consultas.
 const DAY_KEYS = [["mon","Seg"],["tue","Ter"],["wed","Qua"],["thu","Qui"],["fri","Sex"],["sat","Sáb"],["sun","Dom"]];
 const fmt1 = v => String(Math.round(v * 10) / 10).replace(".", ",");
 function sparkline(values) {
  const pts = values.filter(v => v != null && Number.isFinite(v));
  const ns = "http://www.w3.org/2000/svg", svg = document.createElementNS(ns, "svg");
  svg.setAttribute("viewBox", "0 0 160 34"); svg.setAttribute("class", "tm-cf-spark"); svg.setAttribute("aria-hidden", "true");
  if (pts.length < 2) return svg;
  const lo = Math.min(...pts), hi = Math.max(...pts), span = hi - lo || 1;
  const line = document.createElementNS(ns, "polyline");
  line.setAttribute("points", pts.map((v, i) => `${(i / (pts.length - 1) * 156 + 2).toFixed(1)},${(30 - (v - lo) / span * 26).toFixed(1)}`).join(" "));
  svg.append(line);
  const last = document.createElementNS(ns, "circle"); const lp = line.getAttribute("points").split(" ").pop().split(",");
  last.setAttribute("cx", lp[0]); last.setAttribute("cy", lp[1]); last.setAttribute("r", "2.6"); svg.append(last);
  return svg;
 }
 function metricCard(label, series, key, unit, lowerIsBetter) {
  const card = el("section", "tm-cq-card tm-cf-metric");
  card.append(el("p", "tm-cf-label", label));
  const pts = series.filter(a => a[key] != null);
  if (!pts.length) { card.append(el("strong", "tm-cf-value is-empty", "—"), el("small", "tm-cq-muted", "Sem avaliações")); return card; }
  const last = pts[pts.length - 1], first = pts[0];
  const value = el("strong", "tm-cf-value", fmt1(last[key]) + " " + unit);
  if (pts.length > 1) {
   const d = last[key] - first[key];
   const good = d === 0 ? "" : (lowerIsBetter ? d < 0 : d > 0) ? " is-good" : " is-watch";
   value.append(el("span", "tm-cf-delta" + good, (d > 0 ? "+" : d < 0 ? "−" : "") + fmt1(Math.abs(d))));
  }
  card.append(value, sparkline(pts.map(a => a[key])), el("small", "tm-cq-muted", pts.length > 1 ? "desde " + dayLabel(first.date) + " · " + pts.length + " avaliações" : "avaliação de " + dayLabel(last.date)));
  return card;
 }
 function chip(text, cls, title) { const c = el("span", "tm-cf-chip" + (cls ? " " + cls : ""), text); if (title) c.title = title; return c; }
 function bodyCard(series) {
  const card = el("section", "tm-cq-card tm-cf-body");
  const head = el("div", "tm-cf-card-head");
  head.append(el("p", "tm-cf-label", "Composição corporal"));
  card.append(head);
  if (!series.length) { card.append(el("p", "tm-cq-muted", "Ainda sem avaliações. A primeira é registada no passo Avaliação da consulta.")); return card; }
  const lastA = series[series.length - 1];
  head.append(el("span", "tm-cq-muted", series.length > 1 ? series.length + " avaliações · última a " + dayLabel(lastA.date) : "Avaliação de " + dayLabel(lastA.date)));
  // Pedido da Raquel: peso, somatório de 8 pregas e IMM (índice de massa muscular).
  const rows = [["Peso", "weight_kg", "kg", 0], ["Σ 8 pregas", "sum8", "mm", -1], ["IMM", "smi", "kg/m²", 1]];
  const table = el("div", "tm-cf-measures");
  for (const [label, key, unit, better] of rows) {
   const pts = series.filter(a => a[key] != null);
   const r = el("div", "tm-cf-measure");
   r.append(el("span", "tm-cf-measure-label", label));
   if (!pts.length) { r.classList.add("is-empty"); r.append(el("strong", "tm-cf-measure-value", "—"), el("span", "tm-cf-delta", ""), el("span")); table.append(r); continue; }
   r.append(el("strong", "tm-cf-measure-value", fmt1(pts[pts.length - 1][key]) + (unit ? " " + unit : "")));
   const delta = el("span", "tm-cf-delta");
   if (pts.length > 1) {
    const d = pts[pts.length - 1][key] - pts[0][key];
    delta.textContent = (d > 0 ? "+" : d < 0 ? "−" : "±") + fmt1(Math.abs(d));
    if (better && d) delta.classList.add((better < 0 ? d < 0 : d > 0) ? "is-good" : "is-watch");
    delta.title = "Desde " + dayLabel(pts[0].date);
   } else delta.textContent = "";
   r.append(delta, pts.length > 1 ? sparkline(pts.map(x => x[key])) : el("span"));
   table.append(r);
  }
  card.append(table);
  return card;
 }
 // Treino: funciona para qualquer cliente — não treina, só desportos/frequência, texto livre, ou dias escritos.
 const ACTIVITY_DAYS = {"Nunca (0 dias)": 0, "Às vezes (1–2 dias)": 2, "Frequentemente (3–4 dias)": 4, "Quase todos os dias (5–6 dias)": 6, "Todos os dias": 7};
 function trainingCard(t) {
  const card = el("section", "tm-cq-card tm-cf-training");
  const head = el("div", "tm-cf-card-head"); head.append(el("p", "tm-cf-label", "Treino"));
  const meta = [t.level, t.competes ? "Compete" : ""].filter(Boolean).join(" · ");
  if (meta) head.append(el("span", "tm-cq-muted", meta));
  card.append(head);
  const none = !t.sports.length && !t.routine_text && (!t.activity || ACTIVITY_DAYS[t.activity] === 0);
  if (none) { card.append(el("p", "tm-cq-muted", t.activity ? "Não pratica atividade física." : "Sem respostas sobre treino.")); return card; }
  // Frequência: sempre visível e simples (7 bolinhas, as que treina pintadas).
  if (t.activity) {
   const f = el("div", "tm-cf-freq");
   f.append(el("span", "tm-cf-freq-label", t.activity.replace(/\s*\(.*\)$/, "")));
   const dots = el("span", "tm-cf-freq-dots"); dots.setAttribute("aria-hidden", "true");
   const n = ACTIVITY_DAYS[t.activity] ?? 0;
   for (let i = 0; i < 7; i++) dots.append(el("i", i < n ? "is-on" : ""));
   f.append(dots, el("span", "tm-cq-muted", (t.activity.match(/\(([^)]*)\)/) || [, n === 7 ? "7 dias" : ""])[1] + (n ? " por semana" : "")));
   card.append(f);
  }
  if (t.sports.length) { const chips = el("div", "tm-cf-chips"); for (const sp of t.sports) chips.append(chip(sp, "is-sport")); card.append(chips); }
  // Grelha só quando a cliente escreveu os dias; senão o texto dela, curto.
  if (t.days) {
   const labels = [];
   for (const [k] of DAY_KEYS) for (const item of t.days[k]) if (!labels.includes(item)) labels.push(item);
   labels.sort((x, y) => (x === "Prova") - (y === "Prova"));
   const grid = el("div", "tm-cf-matrix"); grid.setAttribute("role", "table"); grid.setAttribute("aria-label", "Semana de treino descrita pela cliente");
   const hr = el("div", "tm-cf-matrix-row is-head"); hr.setAttribute("role", "row");
   hr.append(el("span", "tm-cf-matrix-name"));
   for (const [, lab] of DAY_KEYS) hr.append(el("span", "tm-cf-matrix-day", lab.slice(0, 1)));
   hr.append(el("span", "tm-cf-matrix-count"));
   grid.append(hr);
   for (const label of labels) {
    const row = el("div", "tm-cf-matrix-row" + (label === "Prova" ? " is-event" : "")); row.setAttribute("role", "row");
    row.append(el("span", "tm-cf-matrix-name", label));
    let n = 0;
    for (const [k, lab] of DAY_KEYS) {
     const on = t.days[k].includes(label); if (on) n++;
     const cell = el("span", "tm-cf-matrix-cell" + (on ? " is-on" : "")); cell.setAttribute("aria-label", lab + (on ? ": sim" : ": não"));
     row.append(cell);
    }
    row.append(el("span", "tm-cf-matrix-count", label === "Prova" ? "" : n + "×"));
    grid.append(row);
   }
   card.append(grid);
  } else if (t.routine_text) card.append(el("p", "tm-cf-routine", t.routine_text));
  if (t.devices) card.append(el("p", "tm-cf-foot", "Monitoriza com relógio/sensor"));
  return card;
 }
 // Ficha da cliente (27/12/2026, canvas aprovado): dois cartões de largura fixa — à esquerda o perfil
 // (quem é, modalidade, a ter em conta, objetivos, rotina, contacto), à direita o acompanhamento
 // (próxima consulta, composição corporal, semana de treino, consultas). Sem cartões dentro de cartões.
 function profileMenu(items) {
  const wrap = el("div", "tm-cf-menu");
  const btn = el("button", "tm-cf-more", "⋯"); btn.type = "button"; btn.setAttribute("aria-label", "Mais opções"); btn.setAttribute("aria-haspopup", "menu"); btn.setAttribute("aria-expanded", "false");
  const menu = el("div", "tm-cf-menu-list"); menu.setAttribute("role", "menu"); menu.hidden = true;
  const close = () => { menu.hidden = true; btn.setAttribute("aria-expanded", "false"); document.removeEventListener("click", outside, true); };
  const outside = e => { if (!wrap.contains(e.target)) close(); };
  for (const [label, run] of items) {
   const it = el("button", "tm-cf-menu-item", label); it.type = "button"; it.setAttribute("role", "menuitem");
   it.addEventListener("click", async () => { close(); await run(it); });
   menu.append(it);
  }
  btn.addEventListener("click", () => {
   const open = menu.hidden; menu.hidden = !open; btn.setAttribute("aria-expanded", String(open));
   if (open) document.addEventListener("click", outside, true); else close();
  });
  wrap.addEventListener("keydown", e => { if (e.key === "Escape") { close(); btn.focus(); } });
  wrap.append(btn, menu);
  return wrap;
 }
 // Data na lista de consultas: com o ano quando não é o ano corrente (os registos anteriores podem ser antigos).
 const pastDay = iso => dayLabel(iso) + (iso && iso.slice(0, 4) !== String(new Date().getFullYear()) ? " " + iso.slice(0, 4) : "");
 // Registo de consulta anterior ao backoffice (data + notas): criar, editar e apagar — o mesmo pedido que o perfil em Clientes.
 function pastNoteForm(clientId, n) {
  const base = "/api/v2/admin/consult-clients/" + encodeURIComponent(clientId) + "/history-notes";
  const f = el("form", "tm-cf-past-form");
  const d = el("input", "tm-cf-past-day"); d.type = "date"; d.required = true; d.max = new Date().toISOString().slice(0, 10); d.value = n ? n.day : ""; d.setAttribute("aria-label", "Data da consulta");
  const tx = el("textarea", "tm-cf-past-note"); tx.rows = 4; tx.required = true; tx.placeholder = "Notas da consulta"; tx.value = n ? n.note : ""; tx.setAttribute("aria-label", "Notas da consulta");
  const acts = el("div", "tm-cf-past-actions");
  const msg = el("p", "tm-cf-past-msg"); msg.setAttribute("role", "status");
  const cancel = el("button", "tm-cf-plink", "Cancelar"); cancel.type = "button";
  const save = el("button", "tm-cf-past-save", "Guardar"); save.type = "submit";
  if (n) {
   const del = el("button", "tm-cf-past-del", "Apagar"); del.type = "button"; acts.append(del);
   del.addEventListener("click", async () => {
    if (!confirm("Apagar este registo anterior?")) return;
    try { await api(base + "/" + encodeURIComponent(n.id), {method: "DELETE"}); reloadDetail(clientId); } catch (e) { msg.textContent = e.message; }
   });
  }
  acts.append(cancel, save);
  f.append(d, tx, acts, msg);
  cancel.addEventListener("click", () => {
   f.hidden = true; msg.textContent = "";
   if (n) { d.value = n.day; tx.value = n.note; const box = f.parentElement; box.querySelector(".tm-cf-past-text").hidden = false; box.querySelector(".tm-cf-past-edit").hidden = false; }
   else { d.value = ""; tx.value = ""; }
  });
  f.addEventListener("submit", async e => {
   e.preventDefault(); save.disabled = true; msg.textContent = "";
   try {
    const body = {day: d.value, note: tx.value};
    if (n) await api(base + "/" + encodeURIComponent(n.id), {method: "PUT", body: JSON.stringify({...body, version: n.version})});
    else await api(base, {method: "POST", body: JSON.stringify(body)});
    reloadDetail(clientId);
   } catch (err) { msg.textContent = err.code === "invalid_date" ? "Escolhe uma data até hoje." : err.code === "invalid_note" ? "Escreve as notas." : err.message; save.disabled = false; }
  });
  return f;
 }
 function profileSection(title) {
  const s = el("section", "tm-cf-psec");
  s.append(el("h3", "tm-cf-psec-title", title));
  return s;
 }
 function kvList(pairs) {
  const list = el("dl", "tm-cf-pkv");
  for (const [k, v] of pairs) if (v) list.append(el("dt", "", k), el("dd", "", v));
  return list.childElementCount ? list : null;
 }
 function renderDetail(view) {
  const host = $("tm-cq-detail"); host.replaceChildren();
  const p = view.profile, form = view.form, g = form && form.glance;
  // Cabeçalho fora dos cartões, como o perfil em Clientes (27/12/2026, canvas aprovado): fotografia, nome,
  // idade e modalidade/nível em cima; o ⋯ à direita.
  const head = el("header", "tm-cf-top");
  const back = el("button", "tm-cf-back", "‹"); back.type = "button"; back.setAttribute("aria-label", "Voltar aos clientes");
  back.addEventListener("click", () => showDirectory(true));
  const who = el("div", "tm-cf-top-who");
  who.append(el("h1", "", p.name));
  const tags = el("div", "tm-cf-top-tags");
  const age = ageOf(p.birth_date);
  if (age) tags.append(el("span", "tm-cq-muted tm-cf-age", age));
  const t = g && g.training;
  if (t) {
   for (const sp of t.sports) tags.append(el("span", "tm-cf-sport-pill", sp));
   if (t.level) tags.append(el("span", "tm-cf-level-pill", t.level));
   if (t.competes) tags.append(el("span", "tm-cf-level-pill is-soft", "Compete"));
  }
  if (tags.childElementCount) who.append(tags);
  head.append(back, avatar(p.name, p.photo_url, "is-large"), who, profileMenu([
   [form ? "Copiar link da anamnese" : "Criar link da anamnese", async () => { if (await copyFormLink(p.id, null)) reloadDetail(p.id); }],
   ["Acessos e dados pessoais", () => { location.href = "/?nav=players"; }],
  ]));
  host.append(head);
  const layout = el("div", "tm-cf-layout");

  /* --- Perfil --- */
  const prof = el("aside", "tm-cf-profile"); prof.setAttribute("aria-label", "Perfil");
  const links = el("div", "tm-cf-plinks");
  const filled = !!(form && form.has_answers);
  const an = el("button", "tm-cf-plink" + (filled ? "" : " is-pending"), filled ? "Anamnese ›" : "Anamnese por preencher"); an.type = "button";
  an.title = filled ? "Ver anamnese completa" : "Preencher a anamnese aqui";
  an.addEventListener("click", () => openAnamnesis(p.id, p.name, !filled));
  links.append(an);
  if ((view.assessments || []).length) {
   const ev = el("button", "tm-cf-plink", "Avaliações ›"); ev.type = "button";
   ev.addEventListener("click", () => openEvolution(p.id, p.name));
   links.append(ev);
  }
  prof.append(links);
  // A ter em conta: medicação, alergias, intolerâncias, patologias e avisos (sono, fuma…).
  const care = profileSection("A ter em conta");
  if (g && g.alerts.length) {
   const alerts = el("div", "tm-cf-alerts");
   for (const a of g.alerts) {
    const c = chip("", "is-" + (a.level === "high" ? "alert" : "watch"), a.detail ? a.label + ": " + a.detail : a.label);
    c.append(el("b", "", a.label), document.createTextNode(a.detail ? " · " + (a.detail.length > 60 ? a.detail.slice(0, 58) + "…" : a.detail) : ""));
    alerts.append(c);
   }
   care.append(alerts);
  } else care.append(el("p", "tm-cq-muted tm-cf-pnote", g ? "Nada a assinalar." : "Fica preenchido com a anamnese."));
  prof.append(care);
  const goals = profileSection("Objetivos");
  const gl = (g && g.goals) || [];
  goals.append(el("p", "tm-cf-ptext", gl.length ? gl.join(" · ") : "Por definir na anamnese"));
  if (g && g.motivation != null) { const m = el("p", "tm-cq-muted tm-cf-pnote"); m.append("Motivação para mudar ", el("strong", "", g.motivation + "/10")); goals.append(m); }
  const last = view.history[0];
  if (last && last.objectives && last.objectives.length) {
   goals.append(el("p", "tm-cq-muted tm-cf-pnote", "Combinado na última consulta · " + dayLabel(last.date)));
   const ul = el("ul", "tm-cf-list"); for (const o of last.objectives) ul.append(el("li", "", o)); goals.append(ul);
  }
  prof.append(goals);
  if (g) {
   const r = g.routine;
   const activity = t && t.activity ? t.activity.replace(/\s*\(.*\)$/, "") + ((t.activity.match(/\(([^)]*)\)/) || [])[1] ? " (" + t.activity.match(/\(([^)]*)\)/)[1] + ")" : "") : "";
   const list = kvList([["Treino", [activity, t && t.devices ? "monitoriza com relógio" : ""].filter(Boolean).join(" · ")],
    ["Padrão", r.diet], ["Refeições", r.meals ? r.meals + " por dia" : ""], ["Água", r.water ? r.water + " por dia" : ""],
    ["Café", r.coffee ? r.coffee + " por dia" : ""], ["Álcool", r.alcohol !== "" && r.alcohol != null ? r.alcohol + " por semana" : ""],
    ["Suplementos", r.supplements.join(", ")], ["Não gosta de", r.disliked]]);
   if (list) { const rs = profileSection("Rotina"); rs.append(list); prof.append(rs); }
  }
  const contact = kvList([["Telemóvel", p.phone], ["Email", p.email]]);
  if (contact) { const cs = profileSection("Contacto"); cs.append(contact); prof.append(cs); }

  /* --- Acompanhamento --- */
  const main = el("section", "tm-cf-main"); main.setAttribute("aria-label", "Acompanhamento");
  const next = view.next;
  const nx = el("div", "tm-cf-msec tm-cf-next");
  if (next) {
   const when = next.date === (data && data.date) ? "Hoje às " + next.start : longDay(next.date) + " · " + next.start;
   const info = el("div", "tm-cf-next-copy");
   info.append(el("small", "tm-cq-muted", next.first_visit ? "Primeira consulta" : "Próxima consulta"), el("strong", "", when),
    el("small", "tm-cq-muted", [next.mode === "online" ? "Online" : "Presencial", next.professional_name].filter(Boolean).join(" · ")));
   const action = el("button", "tm-cq-primary", next.session_status === "open" ? "Continuar consulta" : "Começar consulta"); action.type = "button";
   action.addEventListener("click", () => startConsultation(next.kind, next.booking_id));
   nx.append(info, action);
  } else nx.append(el("span", "tm-cq-muted", "Sem consulta marcada"));
  main.append(nx);
  const path = el("div", "tm-cf-msec tm-cf-history");
  const notes = p.history_notes || [];
  const ph = el("div", "tm-cf-card-head");
  const count = [view.closed + (view.closed === 1 ? " fechada" : " fechadas"), notes.length ? notes.length + (notes.length === 1 ? " anterior" : " anteriores") : ""].filter(Boolean).join(" · ");
  const addPast = el("button", "tm-cf-plink tm-cf-add-past", "+ Consulta anterior"); addPast.type = "button";
  const hr = el("span", "tm-cf-head-right"); hr.append(el("span", "tm-cq-muted", count), addPast);
  ph.append(el("h3", "", "Consultas"), hr);
  path.append(ph);
  // Registos de consultas anteriores ao backoffice (só data e notas): vêm do perfil em Clientes e vivem aqui,
  // na mesma lista, por ordem de data.
  const newPast = pastNoteForm(p.id, null); newPast.hidden = true; path.append(newPast);
  addPast.addEventListener("click", () => { newPast.hidden = !newPast.hidden; if (!newPast.hidden) newPast.querySelector("input")?.focus(); });
  const row = (it, kind) => {
   const b = el("button", "tm-cf-visit" + (kind === "next" ? " is-next" : "")); b.type = "button";
   b.append(el("span", "tm-cf-visit-date", pastDay(it.date)));
   const c = el("span", "tm-cf-visit-copy");
   const title = el("strong", "", (it.first_visit ? "Primeira consulta" : "Seguimento") + " · " + (it.mode === "online" ? "online" : "presencial"));
   if (it.edited_at) title.append(el("small", "tm-cf-edited", "editada"));
   if (kind === "next") title.append(el("small", "tm-cf-edited is-next", it.session_status === "open" ? "em curso" : "marcada"));
   if (kind === "pending") title.append(el("small", "tm-cf-edited is-pending", "por fechar"));
   c.append(title);
   const summary = kind !== "past" ? (it.start + " · " + it.professional_name) : (it.note_text || (it.objectives || []).join(" · ") || it.plan_changes || "Sem notas");
   c.append(el("span", "tm-cf-visit-note", summary.length > 140 ? summary.slice(0, 138) + "…" : summary));
   b.append(c, el("span", "tm-cf-visit-go", "›"));
   b.addEventListener("click", () => kind !== "past" ? startConsultation(it.kind, it.booking_id) : viewConsultation(it.kind, it.booking_id));
   return b;
  };
  const noteRow = n => {
   const b = el("button", "tm-cf-visit tm-cf-past"); b.type = "button"; b.setAttribute("aria-expanded", "false");
   b.append(el("span", "tm-cf-visit-date", pastDay(n.day)));
   const c = el("span", "tm-cf-visit-copy");
   const title = el("strong", "", "Consulta"); title.append(el("small", "tm-cf-edited", "anterior ao backoffice"));
   c.append(title, el("span", "tm-cf-visit-note", n.note.split("\n")[0]));
   b.append(c, el("span", "tm-cf-visit-go", "›"));
   const box = el("div", "tm-cf-past-open"); box.hidden = true;
   const text = el("p", "tm-cf-past-text", n.note);
   const edit = el("button", "tm-cf-plink tm-cf-past-edit", "Editar"); edit.type = "button";
   const f = pastNoteForm(p.id, n); f.hidden = true;
   edit.addEventListener("click", () => { f.hidden = false; text.hidden = true; edit.hidden = true; f.querySelector("textarea")?.focus(); });
   box.append(text, edit, f);
   b.addEventListener("click", () => { box.hidden = !box.hidden; b.setAttribute("aria-expanded", String(!box.hidden)); b.classList.toggle("is-open", !box.hidden); });
   return [b, box];
  };
  for (const it of view.pending || []) path.append(row(it, "pending"));
  for (const it of (view.upcoming || []).slice(0, 2)) path.append(row(it, "next"));
  const past = view.history.map(h => ({day: h.date, h})).concat(notes.map(n => ({day: n.day, n})))
   .sort((x, y) => y.day.localeCompare(x.day));
  // Lista fechada (27/12/2026): por defeito só as 3 consultas anteriores mais recentes; o resto abre em «Ver todas».
  const SHOWN = 3, extra = [];
  past.forEach(({h, n}, k) => {
   const nodes = h ? [row(h, "past")] : noteRow(n);
   if (k >= SHOWN) { nodes[0].hidden = true; nodes[0].classList.add("is-extra"); extra.push(nodes[0]); }
   path.append(...nodes);
  });
  if (extra.length) {
   const more = el("button", "tm-cf-more-visits", "Ver todas as consultas (" + past.length + ")"); more.type = "button";
   more.setAttribute("aria-expanded", "false");
   more.addEventListener("click", () => {
    const open = more.getAttribute("aria-expanded") !== "true";
    for (const node of extra) { node.hidden = !open; const box = node.nextElementSibling; if (!open && box && box.classList.contains("tm-cf-past-open")) { box.hidden = true; node.setAttribute("aria-expanded", "false"); node.classList.remove("is-open"); } }
    more.setAttribute("aria-expanded", String(open));
    more.textContent = open ? "Mostrar menos" : "Ver todas as consultas (" + past.length + ")";
   });
   path.append(more);
  }
  if (!past.length && !(view.upcoming || []).length && !(view.pending || []).length) path.append(el("p", "tm-cq-muted", "As consultas aparecem aqui à medida que são marcadas e fechadas."));
  main.append(path);
  // A composição corporal vem depois das consultas (para se ler a sequência seguida).
  const body = bodyCard(view.assessments || []); body.className = "tm-cf-msec tm-cf-body";
  main.append(body);
  if (t && t.days) { const week = trainingCard(t); week.className = "tm-cf-msec tm-cf-training"; main.append(week); }
  layout.append(prof, main);
  host.append(layout);
 }

 /* ---------- modo consulta ---------- */
 // Abrir uma consulta já fechada: só leitura; «Editar» reabre-a para corrigir.
 async function viewConsultation(kind, bookingId) {
  try {
   const s = await api(`${API}/bookings/${kind}/${encodeURIComponent(bookingId)}`);
   focus = {...s, step: firstStep(s)};
   renderFocus();
  } catch (e) { feedback(e.message, true); }
 }
 async function switchVisitKind(b) {
  const to = !b.first_visit;
  if (!confirm(to ? "Passar esta consulta a 1.ª consulta?" : "Passar esta consulta a Seguimento?")) return;
  try {
   await flush();
   await api(`/api/v2/admin/appointments/bookings/${encodeURIComponent(b.booking_id)}/visit-kind`,
    {method: "POST", body: JSON.stringify({source: b.kind === "shopify" ? "shopify" : "manual", first_visit: to})});
   const s = await api(`${API}/bookings/${b.kind}/${encodeURIComponent(b.booking_id)}`);
   focus = {...s, step: firstStep(s)};
   renderFocus();
  } catch (e) { feedback(e.message, true); }
 }
 async function reopenFocus() {
  try {
   await api(`${API}/sessions/${focus.session.id}/reopen`, {method: "POST", body: JSON.stringify({version: focus.session.version})});
   const s = await api(`${API}/bookings/${focus.booking.kind}/${encodeURIComponent(focus.booking.booking_id)}`);
   focus = {...s, step: focus.step}; renderFocus(); feedback("Consulta reaberta para corrigir. Fecha-a outra vez quando terminares.");
  } catch (e) { feedback(e.message, true); }
 }
 async function startConsultation(kind, bookingId) {
  try {
   const s = await api(`${API}/bookings/${kind}/${encodeURIComponent(bookingId)}/start`, {method: "POST", body: "{}"});
   focus = {...s, step: firstStep(s)};
   renderFocus();
  } catch (e) { feedback(e.message, true); }
 }
 function firstStep(s) { return s.booking.first_visit ? "anamnesis" : "note"; }
 function setSaved(text) { const s = document.querySelector(".tm-cq-focus-saved"); if (s) s.textContent = text; }
 function queueSave(patch) {
  Object.assign(focus.pending || (focus.pending = {}), patch);
  dirty = true; setSaved("Por guardar…");
  clearTimeout(saveTimer); saveTimer = setTimeout(flush, 700);
 }
 async function flush() {
  if (!focus || !focus.pending || saving) return;
  const patch = focus.pending; focus.pending = null; saving = true; setSaved("A guardar…");
  try {
   const r = await api(`${API}/sessions/${focus.session.id}`, {method: "PUT", body: JSON.stringify({...patch, version: focus.session.version})});
   focus.session.version = r.version; Object.assign(focus.session, patch);
   dirty = !!focus.pending; setSaved(dirty ? "Por guardar…" : "Guardado");
  } catch (e) {
   setSaved("Não guardado"); feedback(e.message, true);
   if (e.code === "stale_session") { const s = await api(`${API}/bookings/${focus.booking.kind}/${focus.booking.booking_id}`); focus = {...s, step: focus.step}; renderFocus(); }
  } finally { saving = false; if (focus && focus.pending) flush(); }
 }
 function isEmptySession() {
  const s = focus && focus.session;
  if (!s || s.status !== "open" || s.closed_at || focus.assessment) return false;
  return !(s.note_text || s.internal_note || s.plan_changes || (s.objectives || []).length ||
   Object.keys(s.indicators || {}).length || s.next_weeks || s.next_action ||
   Object.keys(s.review || {}).length || ((s.difficulties || {}).tags || []).length || (s.difficulties || {}).text ||
   (s.materials || []).length || Object.keys(s.meal_notes || {}).length);
 }
 async function discardFocus(ask) {
  if (ask && !confirm("Descartar esta consulta? Apaga o que foi escrito nesta consulta (nota, avaliação e fecho) e a marcação volta ao estado normal.")) return;
  clearTimeout(saveTimer);
  try { await api(`${API}/sessions/${focus.session.id}`, {method: "DELETE"}); if (ask) feedback("Consulta descartada."); }
  catch (e) { feedback(e.message, true); return; }
  dirty = false; closeFocus(true);
 }
 async function closeFocus(skipChecks) {
  if (!skipChecks) {
   if (dirty && !confirm("Há alterações por guardar. Sair mesmo assim?")) return;
   // Abriu só para ver e não escreveu nada: volta ao estado normal sozinha.
   if (!dirty && isEmptySession()) { await discardFocus(false); return; }
  }
  document.querySelector(".tm-cq-notes-drawer")?.remove();
  const closingClient = focus && focus.booking ? focus.booking.client_id : null;
  releaseInlineAssess();
  clearTimeout(saveTimer); focus = null; dirty = false;
  $("tm-cq-focus").hidden = true; document.querySelector(".tm-cq-layout").hidden = false;
  const back = openClient || (closingClient || null);
  loadWorkspace().then(() => back ? selectClient(back, false) : showDirectory(false)).catch(() => {});
 }
 function stepsFor(b) {
  return b.first_visit ? [["anamnesis", "Anamnese"], ["assessment", "Avaliação"], ["close", "Plano e fecho"]]
   : [["note", "Ponto de situação"], ["assessment", "Avaliação"], ["close", "Plano e fecho"]];
 }
 function pillBtn(text, cls, onClick) {
  const b = el("button", "tm-cq-pillbtn" + (cls ? " " + cls : ""), text); b.type = "button";
  if (onClick) b.addEventListener("click", onClick);
  return b;
 }
 function teamTag() { return el("span", "tm-cq-tag", "Só a equipa vê"); }
 // Avaliações dentro da etapa Avaliação (20/12/2026): devolve a ficha ao sítio ao mudar de etapa.
 let inlineAssess = null;
 function releaseInlineAssess() { if (inlineAssess) { inlineAssess = null; clearTimeout(releaseInlineAssess.t); try { window.TmAssessments.leaveEmbed(); } catch (_) {} } }
 function renderFocus() {
  releaseInlineAssess();
  const host = $("tm-cq-focus"); host.replaceChildren(); host.hidden = false;
  document.querySelector(".tm-cq-layout").hidden = true;
  const b = focus.booking, s = focus.session, closed = s.status === "closed";
  const steps = stepsFor(b);
  if (!steps.some(([k]) => k === focus.step)) focus.step = steps[0][0];
  const bar = el("header", "tm-cq-focus-bar");
  const back = el("button", "tm-cq-back", "‹"); back.type = "button"; back.setAttribute("aria-label", "Voltar à ficha"); back.title = "Ficha";
  back.addEventListener("click", () => closeFocus(false));
  const who = el("div", "tm-cq-focus-who");
  who.append(avatar(b.client_name, photoOf(b.client_id)));
  // Tipo da consulta (16/12/2026): tocar troca 1.ª consulta ⇄ seguimento só no backoffice.
  const kindBtn = el(can("agenda") ? "button" : "span", "tm-cq-kind", b.first_visit ? "1.ª consulta" : "Seguimento");
  if (can("agenda")) {
   kindBtn.type = "button";
   kindBtn.title = b.first_visit ? "Mudar para Seguimento" : "Mudar para 1.ª consulta";
   kindBtn.addEventListener("click", () => switchVisitKind(b));
  }
  const sub = el("small", "tm-cq-muted");
  sub.append(kindBtn, document.createTextNode(" · " + (b.date === (data && data.date) ? "hoje " : dayLabel(b.date) + " ") + b.start + " · " + (b.mode === "online" ? "online" : "presencial") + " · " + b.professional_name));
  const t = el("div"); t.append(el("strong", "", b.client_name), sub);
  who.append(t);
  const stamp = s.edited_at ? "Fechada · editada a " + dayLabel(new Date(s.edited_at * 1000).toISOString().slice(0, 10)) : "Fechada";
  const tools = el("div", "tm-cq-focus-tools");
  tools.append(el("span", "tm-cq-focus-saved tm-cq-muted", closed ? stamp : (s.closed_at ? "A corrigir · guardado" : "Guardado")));
  if (closed) tools.append(pillBtn("Editar", "is-quiet", reopenFocus));
  tools.append(pillBtn("Notas", "is-quiet", openNotes));
  if (!b.first_visit) tools.append(pillBtn("Anamnese", "is-green", () => openAnamnesis(b.client_id, b.client_name, false)));
  if (!closed && !s.closed_at && (!ME || ME.role === "admin")) tools.append(pillBtn("Descartar", "is-quiet is-danger", () => discardFocus(true)));
  const head = el("div", "tm-cq-focus-head"); head.append(back, who);
  bar.append(head);
  host.append(bar);

  const nav = el("nav", "tm-cq-stepbar"); nav.setAttribute("aria-label", "Passos da consulta");
  const current = steps.findIndex(([k]) => k === focus.step);
  steps.forEach(([key, label], i) => {
   const btn = el("button", "tm-cq-stepbar-step" + (i === current ? " is-active" : i < current ? " is-done" : "")); btn.type = "button";
   if (i === current) btn.setAttribute("aria-current", "step");
   btn.append(el("span", "tm-cq-stepbar-n", i < current ? "✓" : String(i + 1)), el("span", "", label));
   btn.addEventListener("click", async () => { await flush(); focus.step = key; renderFocus(); window.scrollTo(0, 0); });
   nav.append(btn);
  });
  bar.append(nav, tools);
  const activeStep = nav.querySelector(".is-active"); if (activeStep) nav.scrollLeft = Math.max(0, activeStep.offsetLeft - 16);
  const content = el("div", "tm-cq-focus-content");
  const next = steps[current + 1];
  if (focus.step === "note") renderNote(content, closed);
  else if (focus.step === "close") renderClose(content, closed);
  else if (focus.step === "assessment") renderAssessment(content, closed);
  else if (focus.step === "anamnesis") renderAnamnesisStep(content);
  if (next) content.append(nextButton(next[1] + " ›", next[0]));
  host.append(content);
 }
 // Notas da consulta: um só campo (note_text), à mão em qualquer passo pelo botão «Notas».
 function notesCard(title, closed, rows) {
  const s = focus.session;
  const card = el("section", "tm-cq-card tm-cq-notes");
  const h = el("div", "tm-cq-section-head"); h.append(el("h3", "", title), teamTag());
  const area = el("textarea", "tm-cq-textarea"); area.rows = rows || 6; area.value = s.note_text || ""; area.disabled = closed;
  area.dataset.notes = "1"; area.setAttribute("aria-label", "Notas da consulta");
  area.addEventListener("input", () => syncNotes(area));
  card.append(h, area);
  // Nota interna (campo antigo do fecho, antes da fase 3): continua visível, identificada.
  if (s.internal_note) { const legacy = el("div", "tm-cq-legacy-note"); legacy.append(el("span", "tm-cq-legacy-label", "Nota interna"), el("span", "", s.internal_note)); card.append(legacy); }
  return card;
 }
 function syncNotes(from) {
  for (const a of document.querySelectorAll("textarea[data-notes]")) if (a !== from) a.value = from.value;
  queueSave({note_text: from.value});
 }
 function openNotes() {
  const open = document.querySelector(".tm-cq-notes-drawer");
  if (open) { open.remove(); return; }
  const closed = focus.session.status === "closed";
  const d = el("aside", "tm-cq-notes-drawer"); d.setAttribute("role", "dialog"); d.setAttribute("aria-label", "Notas da consulta");
  const card = notesCard("Notas", closed, 12);
  const x = el("button", "tm-cq-icon-btn", "×"); x.type = "button"; x.setAttribute("aria-label", "Fechar notas");
  x.addEventListener("click", () => d.remove());
  card.querySelector(".tm-cq-section-head").append(x);
  d.append(card); document.body.append(d);
  // Consultas anteriores (16/12/2026): a última aberta, as outras por data.
  const past = el("section", "tm-cq-card tm-cq-past"); d.append(past);
  loadPastNotes(past);
  card.querySelector("textarea").focus();
 }
 async function loadPastNotes(host) {
  const b = focus && focus.booking; if (!b) return;
  host.replaceChildren(el("p", "tm-cq-muted tm-loading", "A carregar consultas anteriores…"));
  try {
   const data = await api(`${API}/clients/${encodeURIComponent(b.client_id)}/past-notes?exclude=${encodeURIComponent(focus.session.id)}`);
   host.replaceChildren(el("p", "tm-cq-past-title", "Consultas anteriores"));
   if (!data.notes.length) { host.append(el("p", "tm-cq-muted", "Sem notas de consultas anteriores.")); return; }
   const items = data.notes.map((n, i) => {
    const item = el("div", "tm-cq-past-item" + (i === 0 ? " is-open" : ""));
    const head = el("button", "tm-cq-past-head"); head.type = "button"; head.setAttribute("aria-expanded", String(i === 0));
    const when = el("span", "tm-cq-past-when", dayLabel(n.day) + " " + n.day.slice(0, 4) + (n.source === "session" ? " · " + (n.first_visit ? "Primeira" : "Seguimento") : ""));
    if (n.source === "history") when.append(el("span", "tm-cq-past-tag", "Registo anterior"));
    head.append(when, el("span", "tm-cq-past-preview", n.note.split("\n")[0]));
    const body = el("div", "tm-cq-past-body");
    body.append(el("p", "tm-cq-past-text", n.note));
    if (n.assessment_id && window.TmAssessments && can("avaliacoes")) {
     const link = pillBtn("Avaliação deste dia", "is-quiet is-small", () => openEvolution(b.client_id, b.client_name, n.assessment_id));
     body.append(link);
    }
    head.addEventListener("click", () => { const open = item.classList.toggle("is-open"); head.setAttribute("aria-expanded", String(open)); });
    item.append(head, body);
    return item;
   });
   items.forEach((it, i) => { if (i >= 3) it.hidden = true; host.append(it); });
   if (items.length > 3) {
    const more = pillBtn("Ver mais " + (items.length - 3), "is-quiet is-small", () => { items.forEach(it => { it.hidden = false; }); more.remove(); });
    host.append(more);
   }
  } catch (e) { host.replaceChildren(el("p", "tm-cq-muted", e.message)); }
 }


 /* ---------- anamnese (formulário ou preenchida pela equipa) ---------- */
 const SKIP_IN_EDITOR = new Set(["check"]);
 function anVisible(item, a) {
  const when = item.when || {}, not = item.when_not || {};
  const match = (ans, v) => Array.isArray(ans) ? ans.includes(v) : ans === v;
  if (!Object.entries(when).every(([k, v]) => match(a[k], v))) return false;
  return Object.entries(not).every(([k, hidden]) => !hidden.some(h => JSON.stringify(a[k] ?? null) === JSON.stringify(h)));
 }
 function anEmpty(v) { return v == null || v === "" || (Array.isArray(v) && !v.length) || (typeof v === "object" && !Array.isArray(v) && !Object.keys(v).length); }
 function shortOpt(label) { const m = /\(([^)]+)\)\s*$/.exec(label); return m && /dia|sem/.test(m[1]) ? m[1] : label; }
 // Perguntas que contam para o progresso (as mesmas que o editor marca como «por responder»).
 const anCounted = f => !f.other_of && !["check", "details"].includes(f.type);
 function anProgress(stepsList, answers) {
  let total = 0, done = 0;
  for (const st of stepsList) { if (!anVisible(st, answers)) continue; for (const f of st.fields) if (anCounted(f) && anVisible(f, answers)) { total++; if (!anEmpty(answers[f.id])) done++; } }
  return {total, done, pct: total ? Math.round(done * 100 / total) : 0};
 }
 function progressBar(pct, done) {
  const bar = el("span", "tm-an-bar" + (done ? " is-done" : "")); bar.setAttribute("aria-hidden", "true");
  const fill = el("span"); fill.style.width = pct + "%"; bar.append(fill); return bar;
 }
 function anamnesisStatus(form) {
  if (!form || !form.has_answers) return el("span", "tm-cq-pill is-pending", "Por preencher");
  // 29/12/2026: o cliente pode responder em inglês ou espanhol; as respostas escritas ficam nessa língua.
  const lang = {en: " · em inglês", es: " · em espanhol"}[form.lang] || "";
  if (form.status === "submitted") return el("span", "tm-cq-pill is-positive", "Preenchida pelo cliente · " + dayLabel(new Date(form.submitted_at * 1000).toISOString().slice(0, 10)) + lang);
  return el("span", "tm-cq-pill", "Preenchida pela equipa");
 }
 // Editor da anamnese: as mesmas perguntas do formulário, sem obrigatórias; guarda sozinho.
 // opts.nav (passo Anamnese da 1.ª consulta): secções agrupadas, navegação à esquerda com o que falta.
 function anamnesisEditor(host, clientId, steps, initial, onSaved, opts = {}) {
  let a = JSON.parse(JSON.stringify(initial || {}));
  const rows = new Map();
  const counted = anCounted;
  let timer = null;
  const saved = el("span", "tm-cq-muted tm-cq-an-saved", "");
  const save = () => {
   clearTimeout(timer); saved.textContent = "Por guardar…";
   timer = setTimeout(async () => {
    const out = {};
    for (const st of steps) { if (!anVisible(st, a)) continue; for (const f of st.fields) if (anVisible(f, a) && !anEmpty(a[f.id]) && f.type !== "check") out[f.id] = a[f.id]; }
    if (a.consent) out.consent = true;
    for (const k of ["supplements_detail"]) if (a[k]) out[k] = a[k];
    try { const r = await api(`${API}/clients/${encodeURIComponent(clientId)}/anamnesis`, {method: "PUT", body: JSON.stringify({answers: out})}); saved.textContent = "Guardado"; onSaved && onSaved(r.form); }
    catch (e) { saved.textContent = "Não guardado"; feedback(e.message, true); }
   }, 800);
  };
  const set = (id, v, rerender) => {
   if (anEmpty(v)) delete a[id]; else a[id] = v; save();
   if (rerender) draw(); else { rows.get(id)?.classList.toggle("is-empty", anEmpty(a[id])); refreshNav(); }
  };
  function groups() {
   const out = [];
   for (const st of steps) {
    if (!anVisible(st, a)) continue;
    const last = out[out.length - 1];
    if (last && last.title === st.title) last.steps.push(st); else out.push({title: st.title, steps: [st]});
   }
   return out;
  }
  // 27/12/2026: cada secção mostra respondidas/total e uma barrinha (verde quando completa); no topo, o total em %.
  function refreshNav() {
   if (!opts.nav) return;
   const gs = groups();
   for (const b of opts.nav.querySelectorAll("[data-group]")) {
    const g = gs.find(x => x.title === b.dataset.group); const pr = anProgress(g ? g.steps : [], a);
    b.querySelector(".tm-cq-an-count").textContent = pr.done + "/" + pr.total;
    b.querySelector(".tm-an-bar").replaceWith(progressBar(pr.pct, pr.total && pr.done === pr.total));
   }
   const all = anProgress(steps, a), sum = opts.nav.querySelector(".tm-an-total");
   if (sum) { sum.querySelector("b").textContent = all.pct + "%"; sum.querySelector("small").textContent = all.done + " de " + all.total + " perguntas"; sum.querySelector(".tm-an-bar").replaceWith(progressBar(all.pct, false)); }
  }
  const wrap = el("div", "tm-cq-an");
  const top = el("div", "tm-cq-an-top"); top.append(saved);
  const body = el("div", "tm-cq-an-body tm-an-sheet");
  wrap.append(top, body);
  function pills(options, value, multi, onPick) {
   const g = el("div", "tm-cq-an-pills");
   for (const [k, lab] of options) {
    const on = multi ? (value || []).includes(k) : value === k;
    const b = el("button", "tm-cq-an-pill" + (on ? " is-on" : ""), shortOpt(lab)); b.type = "button"; b.title = lab;
    b.setAttribute("aria-pressed", String(on));
    b.addEventListener("click", () => {
     if (!multi) return onPick(on ? "" : k);
     const list = (value || []).filter(x => x !== k); if (!on) list.push(k); onPick(list);
    });
    g.append(b);
   }
   return g;
  }
  function input(type, value, onInput, placeholder) {
   const i = el(type === "textarea" ? "textarea" : "input", type === "textarea" ? "tm-cq-textarea" : "tm-cq-input");
   if (type !== "textarea") i.type = type; else i.rows = 2;
   i.value = value ?? ""; if (placeholder) i.placeholder = placeholder;
   i.addEventListener("input", () => onInput(i.value));
   return i;
  }
  function field(f) {
   const row = el("div", "tm-cq-an-field" + (f.other_of ? " is-other" : "") + (["freq", "meals", "details"].includes(f.type) ? " is-wide" : "") + (opts.nav && counted(f) && anEmpty(a[f.id]) ? " is-empty" : ""));
   if (counted(f)) rows.set(f.id, row);
   row.append(el("label", "tm-cq-an-label", f.other_of ? "Outra:" : (f.short || f.label)));
   const v = a[f.id];
   const box = el("div", "tm-cq-an-value");
   if (f.type === "choice" || f.type === "multi") box.append(pills(f.options, v, f.type === "multi", x => set(f.id, x, true)));
   else if (f.type === "text" || f.type === "textarea") box.append(input(f.type, v, x => set(f.id, x.trim() ? x : "")));
   else if (f.type === "date") box.append(input("date", v, x => set(f.id, x)));
   else if (f.type === "number") box.append(input("text", v == null ? "" : String(v).replace(".", ","), x => {
     const n = Number(String(x).replace(",", ".")); if (!x.trim()) set(f.id, ""); else if (Number.isFinite(n) && n >= f.min && n <= f.max) set(f.id, n);
    }, f.unit));
   else if (f.type === "freq") {
    const list = el("div", "tm-cq-an-freq");
    const g = {...(v || {})};
    for (const [k, lab, , opts] of f.rows) {
     const r = el("div", "tm-cq-an-freq-row"); r.append(el("span", "", lab));
     r.append(pills(opts, g[k], false, x => { const n = {...(a[f.id] || {})}; if (x) n[k] = x; else delete n[k]; set(f.id, n, true); }));
     list.append(r);
    }
    box.append(list);
   } else if (f.type === "meals") {
    const meals = {...(v || {})};
    const chosen = f.rows.filter(([k]) => meals[k]).map(([k]) => k);
    box.append(pills(f.rows, chosen, true, list => { const n = {}; for (const k of list) n[k] = meals[k] || {time: "", text: "", qty: "", on: true}; set(f.id, n, true); }));
    for (const [k, lab] of f.rows) {
     if (!meals[k]) continue;
     const m = meals[k]; const r = el("div", "tm-cq-an-meal");
     const up = (part, x) => { const n = {...(a[f.id] || {})}; n[k] = {...(n[k] || {on: true}), [part]: x}; set(f.id, n); };
     r.append(el("strong", "", lab), input("time", m.time, x => up("time", x)), input("text", m.text, x => up("text", x), "O que come"), input("text", m.qty, x => up("qty", x), "Quantidades"));
     box.append(r);
    }
   } else if (f.type === "details") {
    const parent = steps.flatMap(st => st.fields).find(x => x.id === f.of);
    const labels = Object.fromEntries(parent.options);
    for (const key of (a[f.of] || []).filter(k => k !== "none")) {
     const r = el("div", "tm-cq-an-meal");
     const cur = (a[f.id] || {})[key] || {};
     const up = (col, x) => { const n = {...(a[f.id] || {})}; const row2 = {...(n[key] || {})}; if (x.trim()) row2[col] = x; else delete row2[col]; if (Object.keys(row2).length) n[key] = row2; else delete n[key]; set(f.id, n); };
     r.append(el("strong", "", key === "other" ? (a[f.of + "_other"] || "Outro") : labels[key]));
     for (const [col, lab] of f.columns) r.append(input("text", cur[col], x => up(col, x), lab));
     box.append(r);
    }
   }
   row.append(box);
   return row;
  }
  function draw() {
   const y = window.scrollY, active = document.activeElement;
   body.replaceChildren(); rows.clear();
   if (opts.nav) {
    const gs = groups();
    opts.nav.replaceChildren();
    const total = el("div", "tm-an-total"); const tl = el("span", "tm-an-total-line"); tl.append(el("span", "", "Anamnese"), el("b", "", ""));
    total.append(tl, progressBar(0, false), el("small", "tm-cq-muted", "")); opts.nav.append(total);
    gs.forEach((g, gi) => {
     const card = el("section", "tm-cq-an-section"); card.id = "tm-an-" + gi;
     card.append(el("h3", "", g.title));
     for (const st of g.steps) for (const f of st.fields) if (!SKIP_IN_EDITOR.has(f.type) && anVisible(f, a)) card.append(field(f));
     body.append(card);
     const b = el("button", "tm-cq-an-navbtn"); b.type = "button"; b.dataset.group = g.title;
     const line = el("span", "tm-an-navline"); line.append(el("span", "", g.title), el("span", "tm-cq-an-count"));
     b.append(line, progressBar(0, false));
     b.addEventListener("click", () => card.scrollIntoView({behavior: "smooth", block: "start"}));
     opts.nav.append(b);
    });
    refreshNav();
   } else steps.forEach((st, i) => {
    if (!anVisible(st, a)) return;
    const card = el("section", "tm-cq-an-section");
    card.append(el("h3", "", st.title));
    for (const f of st.fields) if (!SKIP_IN_EDITOR.has(f.type) && anVisible(f, a)) card.append(field(f));
    body.append(card);
   });
   window.scrollTo(0, y);
   if (active && active.isConnected) active.focus({preventScroll: true});
  }
  draw();
  host.append(wrap);
 }
 async function openAnamnesis(clientId, name, startEditing) {
  document.querySelector(".tm-cq-drawer")?.remove(); document.querySelector(".tm-cq-scrim")?.remove();
  let data;
  try { data = await api(`${API}/clients/${encodeURIComponent(clientId)}/anamnesis`); } catch (e) { feedback(e.message, true); return; }
  const drawer = el("aside", "tm-cq-drawer is-wide"); drawer.setAttribute("role", "dialog"); drawer.setAttribute("aria-label", "Anamnese");
  const scrim = el("div", "tm-cq-scrim"); scrim.addEventListener("click", () => done());
  const head = el("div", "tm-cq-drawer-head");
  const t = el("div"); t.append(el("h2", "", "Anamnese" + (name ? " · " + name : "")));
  const sub = el("p", "tm-cq-muted tm-an-sub"); t.append(sub);
  const tools = el("div", "tm-cq-form-actions");
  const edit = el("button", "tm-cq-ghost", startEditing ? "Ver resumo" : "Editar"); edit.type = "button";
  const close = el("button", "tm-cq-icon-btn tm-an-x", "✕"); close.type = "button"; close.setAttribute("aria-label", "Fechar");
  tools.append(edit, close);
  const done = () => { drawer.remove(); scrim.remove(); document.removeEventListener("keydown", onKey); if (!focus) reloadDetail(clientId); };
  const onKey = e => { if (e.key === "Escape") done(); };
  close.addEventListener("click", done); document.addEventListener("keydown", onKey);
  head.append(t, tools);
  const body = el("div", "tm-cq-drawer-body");
  let editing = !!startEditing, form = data.form;
  const paint = () => {
   body.replaceChildren();
   // Quem preencheu e quanto falta, uma só vez no topo.
   const pr = anProgress(data.steps, (form && form.answers) || {});
   const who = !form || !form.has_answers ? "Por preencher" : form.status === "submitted"
    ? "Preenchida pela cliente a " + dayLabel(new Date(form.submitted_at * 1000).toISOString().slice(0, 10)) + (form.team_updated_at ? " · completada pela equipa" : "")
    : "Preenchida pela equipa";
   sub.textContent = [who, form && form.has_answers && pr.total > pr.done ? (pr.total - pr.done) + (pr.total - pr.done === 1 ? " pergunta" : " perguntas") + " sem resposta" : ""].filter(Boolean).join(" · ");
   drawer.classList.toggle("is-reading", !editing);
   if (editing) anamnesisEditor(body, clientId, data.steps, form ? form.answers : {}, f => { form = f; if (focus && focus.booking.client_id === clientId) focus.form = f; });
   else if (form && form.has_answers) formAnswers(body, form, data.steps);
   else body.append(el("p", "tm-cq-muted", "Ainda sem respostas. Envia o link do formulário ao cliente ou carrega em «Editar» para preencher aqui."));
   edit.textContent = editing ? "Ver resumo" : "Editar";
  };
  edit.addEventListener("click", () => { editing = !editing; paint(); });
  paint();
  drawer.append(head, body);
  document.body.append(scrim, drawer);
  close.focus();
 }
 async function reloadDetail(clientId) {
  try { const v = await api(`${API}/clients/${encodeURIComponent(clientId)}`); renderDetail(v); } catch (_) { /* mantém */ }
 }
 async function renderAnamnesisStep(host) {
  const b = focus.booking, closed = focus.session.status === "closed";
  const grid = el("div", "tm-cq-an-layout");
  const side = el("aside", "tm-cq-an-side");
  const top = el("div", "tm-cq-an-sidetop"); top.append(anamnesisStatus(focus.form));
  if (!(focus.form && focus.form.status === "submitted")) {
   const copy = pillBtn(focus.form ? "Copiar link" : "Criar link", "is-quiet is-small"); copy.addEventListener("click", () => copyFormLink(b.client_id, copy));
   top.append(copy);
  }
  const nav = el("nav", "tm-cq-an-nav"); nav.setAttribute("aria-label", "Secções da anamnese");
  side.append(top, nav);
  const slot = el("div", "tm-cq-an-main");
  const aside = el("aside", "tm-cq-stack tm-cq-an-aside");
  aside.append(notesCard("Notas da consulta", closed, 8));
  const care = careCard(); if (care) aside.append(care);
  grid.append(side, slot, aside); host.append(grid);
  try {
   const data = await api(`${API}/clients/${encodeURIComponent(b.client_id)}/anamnesis`);
   anamnesisEditor(slot, b.client_id, data.steps, data.form ? data.form.answers : {}, f => { focus.form = f; }, {nav});
  } catch (e) { slot.append(el("p", "tm-cq-empty", e.message)); }
 }

 /* ---------- formulário pré-consulta ---------- */
 function formStatus(form) {
  if (!form) return el("span", "tm-cq-pill", "Link ainda não criado");
  if (form.status === "submitted") return el("span", "tm-cq-pill is-positive", "Recebido " + dayLabel(new Date(form.submitted_at * 1000).toISOString().slice(0, 10)));
  return el("span", "tm-cq-pill is-pending", "Por preencher");
 }
 async function copyFormLink(clientId, button) {
  try {
   const r = await api(`${API}/clients/${encodeURIComponent(clientId)}/form`, {method: "POST", body: "{}"});
   let copied = false;
   try { await navigator.clipboard.writeText(r.form.link); copied = true; } catch (_) { /* sem permissão */ }
   if (copied) feedback("Link do formulário copiado. Envia-o ao cliente por email ou WhatsApp.");
   else window.prompt("Copia o link do formulário:", r.form.link);
   if (focus && focus.booking && focus.booking.client_id === clientId) focus.form = r.form;
   return r.form;
  } catch (e) { feedback(e.message, true); }
 }
 // «A ter em conta» na consulta: o essencial da anamnese para ter à vista.
 function careItems(form) {
  if (!form || !form.summary) return [];
  const pick = {"Objetivos": ["Objetivos", "Motivação para mudar"],
   "Saúde": ["Patologias", "Medicação", "Alergias", "Intolerâncias", "Fuma", "Sono"],
   "Saúde feminina": ["Ciclo", "Pílula", "Sintomas no período"],
   "Treino": ["Atividade", "Desportos"],
   "Alimentação": ["Padrão alimentar", "Não gosta de"],
   "Suplementação": ["Suplementos"], "Notas do cliente": ["Notas"]};
  const out = [];
  for (const g of form.summary) for (const it of g.items) if ((pick[g.title] || []).includes(it.label))
   out.push({label: it.label === "Notas" ? "Notas do cliente" : it.label, value: it.value});
  return out;
 }
 function formCard(form, clientId) {
  const card = el("section", "tm-cq-card tm-cq-form-card");
  const head = el("div", "tm-cq-section-head");
  const title = el("div", "tm-cq-form-title"); title.append(el("h3", "", "Anamnese"), anamnesisStatus(form));
  const copy = el("button", "tm-cq-ghost", form ? "Copiar link do formulário" : "Criar link do formulário"); copy.type = "button";
  copy.addEventListener("click", async () => { if (await copyFormLink(clientId, copy)) reloadDetail(clientId); });
  const name = (document.querySelector(".tm-cq-person h2") || {}).textContent || "";
  const see = el("button", "tm-cq-ghost", form && form.has_answers ? "Ver" : "Preencher"); see.type = "button";
  see.addEventListener("click", () => openAnamnesis(clientId, name, !(form && form.has_answers)));
  const actions = el("div", "tm-cq-form-actions"); actions.append(copy, see);
  head.append(title, actions); card.append(head);
  if (form && form.summary && form.summary.length) {
   const grid = el("div", "tm-cq-an-summary");
   for (const g of form.summary) {
    const col = el("section", "tm-cq-an-group"); col.append(el("h4", "", g.title));
    for (const it of g.items) { const r = el("p", "tm-cq-care"); r.append(el("span", "tm-cq-muted", it.label), el("span", "", it.value)); col.append(r); }
    grid.append(col);
   }
   card.append(grid);
  } else card.append(el("p", "tm-cq-muted", "Envia o link do formulário ao cliente ou preenche a anamnese aqui."));
  return card;
 }
 // Resumo da anamnese (27/12/2026, canvas aprovado): folha única — «a ter em conta» em pílulas, índice das
 // secções à esquerda e, em cada secção, pergunta a cinzento e resposta a preto. Sem etiqueta «equipa» por
 // resposta (quem preencheu diz-se uma vez no topo) e sem perguntas por responder.
 // Afinado a 27/12/2026 (2.º canvas): uma só coluna (pergunta à esquerda, resposta à direita), listas uma por
 // linha, e o índice usa as mesmas secções do editor, com respondidas/total, barra e o total em %.
 // A secção marcada é a que está à vista, calculada pelo scroll (o IntersectionObserver marcava a anterior).
 function formAnswers(host, form, steps) {
  const alerts = (form.glance && form.glance.alerts) || [];
  if (alerts.length) {
   const care = el("div", "tm-cf-alerts tm-an-care"); care.setAttribute("aria-label", "A ter em conta");
   for (const al of alerts) {
    const c = chip("", "is-" + (al.level === "high" ? "alert" : "watch"), al.detail ? al.label + ": " + al.detail : al.label);
    c.append(el("b", "", al.label), document.createTextNode(al.detail ? " · " + al.detail : ""));
    care.append(c);
   }
   host.append(care);
  }
  const answers = form.answers || {};
  steps = steps || [];
  // Pergunta → secção do editor (e tipo, para partir as escolhas múltiplas em linhas).
  const groupOf = new Map(), typeOf = new Map(), order = [];
  for (const st of steps) {
   if (!anVisible(st, answers)) continue;
   if (!order.includes(st.title)) order.push(st.title);
   for (const f of st.fields) { groupOf.set(f.id, st.title); typeOf.set(f.id, f.type); }
  }
  const buckets = new Map();
  for (const sec of form.sections || []) {
   let last = null;
   for (const row of sec.rows) {
    const base = String(row.key || "").split(".")[0];
    const g = groupOf.get(base) || last || sec.title;
    last = g;
    if (!buckets.has(g)) buckets.set(g, []);
    buckets.get(g).push(row);
   }
  }
  const titles = [...order.filter(t => buckets.has(t)), ...[...buckets.keys()].filter(t => !order.includes(t))];
  const layout = el("div", "tm-an-read");
  const nav = el("nav", "tm-an-read-nav"); nav.setAttribute("aria-label", "Secções");
  const list = el("div", "tm-an-read-body");
  if (steps.length) {
   const all = anProgress(steps, answers);
   const tot = el("div", "tm-an-total tm-an-read-total");
   const line = el("div", "tm-an-total-line"); line.append(el("span", "", "Respondidas"), el("b", "", all.pct + "%"));
   tot.append(line, progressBar(all.pct, all.total && all.done === all.total));
   nav.append(tot);
  }
  const links = [];
  for (const title of titles) {
   const rows = buckets.get(title);
   const box = el("section", "tm-an-read-sec");
   box.append(el("h3", "", title));
   const grid = el("div", "tm-an-read-grid");
   for (const row of rows) {
    if (row.type === "text") {
     const r = el("div", "tm-an-read-row");
     const ans = el("span", "tm-an-read-a");
     const base = String(row.key || "").split(".")[0];
     if (typeOf.get(base) === "multi" && String(row.value).includes(" · ")) {
      for (const part of String(row.value).split(" · ")) ans.append(el("span", "tm-an-read-li", part));
     } else ans.textContent = row.value;
     r.append(el("span", "tm-an-read-q", row.label), ans); grid.append(r);
    } else if (row.type === "meals" && row.items.length) {
     const tl = el("div", "tm-an-read-meals");
     for (const m of row.items) {
      const r = el("div", "tm-an-read-meal");
      r.append(el("span", "tm-an-read-q", [m.label, m.time].filter(Boolean).join(" · ")));
      r.append(el("span", "tm-an-read-a", [m.text, m.qty].filter(Boolean).join(" — ") || "—"));
      tl.append(r);
     }
     grid.append(tl);
    }
   }
   if (!grid.childElementCount) continue;
   box.append(grid); list.append(box);
   const b = el("button", "tm-an-read-link"); b.type = "button";
   const ln = el("span", "tm-an-navline"); ln.append(el("span", "", title));
   const gSteps = steps.filter(st => st.title === title);
   if (gSteps.length) {
    const pr = anProgress(gSteps, answers);
    ln.append(el("span", "tm-cq-an-count", pr.done + "/" + pr.total));
    b.append(ln, progressBar(pr.pct, pr.total && pr.done === pr.total));
   } else b.append(ln);
   b.addEventListener("click", () => box.scrollIntoView({behavior: "smooth", block: "start"}));
   nav.append(b); links.push([b, box]);
  }
  const mark = k => links.forEach(([b], j) => { b.classList.toggle("is-on", j === k); if (j === k) b.setAttribute("aria-current", "true"); else b.removeAttribute("aria-current"); });
  if (links.length) mark(0);
  // Secção à vista = a última cujo título já passou o topo do painel (com folga); no fim do scroll, a última.
  const scroller = host.closest(".tm-cq-drawer-body") || host;
  const onScroll = () => {
   const top = scroller.getBoundingClientRect().top + 90;
   let k = 0;
   links.forEach(([, box], j) => { if (box.getBoundingClientRect().top <= top) k = j; });
   if (scroller.scrollTop + scroller.clientHeight >= scroller.scrollHeight - 4) k = links.length - 1;
   mark(k);
  };
  scroller.addEventListener("scroll", onScroll, {passive: true});
  layout.append(nav, list);
  host.append(layout);
 }


 function renderSoon(host, title, text) {
  host.append(el("p", "tm-cq-muted", "Passo"), el("h2", "", title));
  const card = el("section", "tm-cq-card"); card.append(el("p", "tm-cq-muted", text)); host.append(card);
 }
 const DIFFICULTIES = [["time", "Falta de tempo"], ["night_hunger", "Fome à noite"], ["late_training", "Treinos ao fim do dia"],
  ["travel", "Viagens"], ["weekends", "Fins de semana"], ["eating_out", "Refeições fora"], ["cooking", "Cozinhar"], ["cravings", "Vontade de doces"]];
 const REVIEW = [["done", "Cumpriu"], ["partial", "Em parte"], ["no", "Não"]];
 function careCard() {
  const care = el("section", "tm-cq-card tm-cq-aside");
  care.append(el("h3", "", "A ter em conta"));
  const pills = el("div", "tm-cq-pills");
  // Só o que pesa na consulta: saúde (alerta) e sono, tabaco e ciclo (atenção). Respostas «não» não aparecem.
  const ALERT = ["Patologias", "Medicação", "Alergias", "Intolerâncias"], WARN = ["Sono", "Fuma", "Ciclo", "Pílula", "Sintomas no período"];
  for (const item of careItems(focus.form)) {
   const alert = ALERT.includes(item.label), warn = WARN.includes(item.label);
   if (!alert && !warn) continue;
   const value = String(item.value || "").trim();
   if (!value || /^(n[ãa]o( sei| tenho| fumo)?|nenhum[a]?|nada|-)$/i.test(value)) continue;
   const parts = alert ? value.split(/\s*[;·]\s*/).filter(Boolean).slice(0, 4) : [(item.label === "Sintomas no período" ? "" : item.label + " ") + value];
   for (const part of parts) {
    const p = el("span", "tm-cq-pill-tag" + (alert ? " is-alert" : " is-warn"), part.length > 48 ? part.slice(0, 46) + "…" : part); p.title = item.label + ": " + value; pills.append(p);
   }
  }
  const notes = (focus.profile_notes || "").trim();
  if (!pills.children.length && !notes) return null;
  care.append(pills);
  if (notes) care.append(el("p", "tm-cq-care-notes", notes));
  return care;
 }
 function lastAssessmentCard() {
  const p = focus.previous_assessment; if (!p) return null;
  const card = el("section", "tm-cq-card tm-cq-aside");
  card.append(el("h3", "", "Última avaliação · " + dayLabel(p.assessed_on)));
  const r = p.results || {}, m = p.measures || {};
  for (const [label, v, unit] of [["Peso", m.weight_kg, "kg"], ["Σ 8 pregas", r.sum8, "mm"], ["IMM", r.smi, "kg/m²"]]) {
   if (v == null) continue;
   const row = el("div", "tm-cq-kvline"); row.append(el("span", "", label), el("strong", "", num(v) + " " + unit)); card.append(row);
  }
  return card;
 }
 const planDate = p => { const t = p.updated_at || p.published_at; return t ? dayLabel(new Date(t * 1000).toISOString().slice(0, 10)) : ""; };
 const planLine = p => [p.published ? "publicado" : "não publicado", planDate(p) && "guardado a " + planDate(p)].filter(Boolean).join(" · ");
 function planSummaryCard() {
  const plans = focus.plans || []; if (!plans.length) return null;
  const card = el("section", "tm-cq-card tm-cq-aside");
  const h = el("div", "tm-cq-section-head"); h.append(el("h3", "", plans.length > 1 ? "Planos" : "Plano atual"));
  if (can("planos")) { const a = el("a", "tm-cq-link", "Planos ↗"); a.href = planBase().slice(0, -1); a.target = "_blank"; a.rel = "noopener"; h.append(a); }
  card.append(h);
  for (const p of plans) card.append(el("p", "tm-cq-muted tm-cq-plan-line", p.plan_type + " · " + planLine(p)));
  return card;
 }
 function renderNote(host, closed) {
  const s = focus.session, prev = focus.previous;
  const grid = el("div", "tm-cq-note-grid");
  // 19/12/2026: Notas, objetivos, dificuldades e indicadores num só cartão, separados por linhas finas.
  const main = el("div", "tm-cq-stack tm-cq-merged");
  main.append(notesCard("Notas · como correu", closed));

  if (prev && prev.objectives && prev.objectives.length) {
   const review = {...(s.review || {})};
   const card = el("section", "tm-cq-card");
   const h = el("div", "tm-cq-section-head"); h.append(el("h3", "", "Objetivos críticos"));
   if (prev.closed_at) h.append(el("span", "tm-cq-muted", "da consulta de " + dayLabel(new Date(prev.closed_at * 1000).toISOString().slice(0, 10))));
   card.append(h);
   for (const text of prev.objectives) {
    const row = el("div", "tm-cq-review-row"); row.append(el("span", "", text));
    const seg = el("div", "tm-cq-review"); seg.setAttribute("role", "radiogroup"); seg.setAttribute("aria-label", text);
    for (const [k, label] of REVIEW) {
     const b = el("button", "is-" + k, label); b.type = "button"; b.disabled = closed; b.setAttribute("role", "radio");
     b.setAttribute("aria-checked", String(review[text] === k));
     b.addEventListener("click", () => {
      if (review[text] === k) delete review[text]; else review[text] = k;
      for (const x of seg.children) x.setAttribute("aria-checked", String(x === b && review[text] === k));
      queueSave({review: {...review}});
     });
     seg.append(b);
    }
    row.append(seg); card.append(row);
   }
   main.append(card);
  }

  const dif = {tags: [...((s.difficulties || {}).tags || [])], text: (s.difficulties || {}).text || ""};
  const dcard = el("section", "tm-cq-card");
  dcard.append(el("h3", "", "Principais dificuldades"));
  const chips = el("div", "tm-cq-pills");
  for (const [k, label] of DIFFICULTIES) {
   const b = el("button", "tm-cq-choice-pill", label); b.type = "button"; b.disabled = closed;
   b.setAttribute("aria-pressed", String(dif.tags.includes(k)));
   b.addEventListener("click", () => {
    dif.tags = dif.tags.includes(k) ? dif.tags.filter(x => x !== k) : [...dif.tags, k];
    b.setAttribute("aria-pressed", String(dif.tags.includes(k)));
    queueSave({difficulties: {...dif}});
   });
   chips.append(b);
  }
  const other = el("input", "tm-cq-input tm-cq-input-pill"); other.value = dif.text; other.maxLength = 500; other.disabled = closed;
  other.placeholder = "Outra"; other.setAttribute("aria-label", "Outra dificuldade");
  other.addEventListener("input", () => { dif.text = other.value; queueSave({difficulties: {...dif}}); });
  // «+ Outra» no fim das etiquetas; o campo só aparece quando é preciso (ou se já tiver texto).
  const addOther = el("button", "tm-cq-choice-pill tm-cq-other-add", "+ Outra"); addOther.type = "button";
  addOther.hidden = closed || !!dif.text; other.hidden = !dif.text;
  addOther.addEventListener("click", () => { addOther.hidden = true; other.hidden = false; other.focus(); });
  chips.append(addOther);
  dcard.append(chips, other); main.append(dcard);

  const ind = el("section", "tm-cq-card");
  ind.append(el("h3", "", "Indicadores"));
  const igrid = el("div", "tm-cq-ind-grid");
  const values = {...(s.indicators || {})}, before = (prev && prev.indicators) || {};
  for (const [key, label] of INDICATORS) {
   const cell = el("div", "tm-cq-ind");
   const name = el("span", "tm-cq-ind-label", label);
   const mark = () => name.classList.toggle("is-down", !!(values[key] && before[key] && values[key] < before[key]));
   const scale = el("div", "tm-cq-scale"); scale.setAttribute("role", "radiogroup"); scale.setAttribute("aria-label", label);
   for (let v = 1; v <= 5; v++) {
    const b = el("button", "tm-cq-scale-btn" + (values[key] === v ? " is-on" : "") + (before[key] === v ? " is-prev" : ""), String(v));
    b.type = "button"; b.disabled = closed; b.setAttribute("role", "radio"); b.setAttribute("aria-checked", String(values[key] === v));
    if (before[key] === v) b.title = "Consulta anterior";
    b.addEventListener("click", () => {
     values[key] = values[key] === v ? null : v;
     for (const x of scale.children) { const on = Number(x.textContent) === values[key]; x.classList.toggle("is-on", on); x.setAttribute("aria-checked", String(on)); }
     mark(); queueSave({indicators: Object.fromEntries(Object.entries(values).filter(([, x]) => x))});
    });
    scale.append(b);
   }
   mark(); cell.append(name, scale); igrid.append(cell);
  }
  ind.append(igrid); main.append(ind);

  const aside = el("aside", "tm-cq-stack");
  for (const c of [careCard(), lastAssessmentCard(), planSummaryCard()]) if (c) aside.append(c);
  grid.append(main, aside); host.append(grid);
 }
 function nextButton(label, step) {
  const wrap = el("div", "tm-cq-actions");
  const b = el("button", "tm-cq-primary", label); b.type = "button";
  b.addEventListener("click", async () => { await flush(); focus.step = step; renderFocus(); window.scrollTo(0, 0); });
  wrap.append(b); return wrap;
 }
 const OBJECTIVE_PRESETS = ["2 peças de fruta por dia", "Vegetais ao almoço e ao jantar", "Peixe 3× por semana",
  "2 L de água por dia", "Proteína ao pequeno-almoço", "Lanche pré-treino"];
 function planCard(closed) {
  const s = focus.session, plans = focus.plans || [];
  let pick = Math.min(focus.planPick || 0, Math.max(plans.length - 1, 0)), plan = plans[pick];
  const card = el("section", "tm-cq-card tm-cq-plan");
  const h = el("div", "tm-cq-section-head");
  const t = el("div"); t.append(el("h3", "", plans.length > 1 ? "Planos" : "Plano atual"));
  if (plan) t.append(el("p", "tm-cq-muted", (plans.length > 1 ? "" : plan.plan_type + " · ") + planLine(plan)));
  // «Editar plano» abre o plano escolhido em Planos (separador novo); sem plano, começa um para esta pessoa.
  const open = el("a", "tm-cq-primary tm-cq-primary-sm", plan ? "Editar plano ↗" : "Criar plano ↗");
  open.href = planBase() + (plan ? "plan=" + encodeURIComponent(plan.draft_id)
   : "newfor=" + encodeURIComponent(focus.plan_athlete_id || "-"));
  open.target = "_blank"; open.rel = "noopener";
  open.addEventListener("click", () => { flush(); });
  h.append(t); if (can("planos")) h.append(open); card.append(h);
  if (!plan) return card;
  if (plans.length > 1) {
   const tabs = el("div", "tm-cq-option-tabs tm-cq-plan-tabs"); tabs.setAttribute("role", "tablist");
   plans.forEach((p, k) => {
    const b = el("button", "", p.plan_type); b.type = "button"; b.setAttribute("role", "tab"); b.setAttribute("aria-selected", String(k === pick));
    b.addEventListener("click", () => { focus.planPick = k; card.replaceWith(planCard(closed)); });
    tabs.append(b);
   });
   card.append(tabs);
  }
  const notes = {...(s.meal_notes || {})};
  const list = el("div", "tm-cq-pmeals");
  plan.meals.forEach((meal, mi) => {
   const nk = (plan.plan_type + "|" + meal.key).slice(0, 80);
   const row = el("div", "tm-cq-pmeal" + (mi === 0 ? " is-open" : ""));
   const head = el("div", "tm-cq-pmeal-head");
   const toggle = el("button", "tm-cq-pmeal-toggle"); toggle.type = "button"; toggle.setAttribute("aria-expanded", String(mi === 0));
   const titles = meal.options.map(o => o.title).join(" · ");
   const name = el("span", "tm-cq-pmeal-name"); name.append(el("strong", "", meal.name), el("small", "", [meal.time, meal.options.length + (meal.options.length === 1 ? " opção" : " opções")].filter(Boolean).join(" · ")));
   toggle.append(el("span", "tm-cq-pmeal-chev", "›"), name, el("span", "tm-cq-pmeal-opts", titles));
   const note = el("input", "tm-cq-input tm-cq-input-pill"); note.value = notes[nk] || ""; note.maxLength = 300; note.disabled = closed;
   note.placeholder = "Nota"; note.setAttribute("aria-label", "Nota para " + meal.name);
   note.addEventListener("input", () => { if (note.value.trim()) notes[nk] = note.value; else delete notes[nk]; queueSave({meal_notes: {...notes}}); });
   const applied = !!(focus.applied || {})["m:" + nk];
   if (applied) { row.classList.add("is-applied"); note.title = "Aplicado em Planos"; }
   head.append(toggle, note);
   const body = el("div", "tm-cq-pmeal-body");
   let sel = 0;
   const tabs = el("div", "tm-cq-option-tabs"); tabs.setAttribute("role", "tablist");
   const foods = el("div", "tm-cq-foods");
   const paint = () => {
    for (const [k, b] of [...tabs.children].entries()) b.setAttribute("aria-selected", String(k === sel));
    foods.replaceChildren();
    const opt = meal.options[sel]; if (!opt) return;
    for (const n of opt.notes || []) foods.append(el("p", "tm-cq-muted tm-cq-food-note", n));
    for (const f of opt.foods) { const r = el("div", "tm-cq-food"); r.append(el("span", "", f.qty), el("span", "", f.label)); foods.append(r); }
   };
   meal.options.forEach((o, k) => { const b = el("button", "", o.title); b.type = "button"; b.setAttribute("role", "tab"); b.addEventListener("click", () => { sel = k; paint(); }); tabs.append(b); });
   if (meal.options.length > 1) body.append(tabs);
   body.append(foods); paint();
   toggle.addEventListener("click", () => { const on = !row.classList.contains("is-open"); row.classList.toggle("is-open", on); toggle.setAttribute("aria-expanded", String(on)); });
   row.append(head, body); list.append(row);
  });
  card.append(list);
  return card;
 }
 function objectivesCard(closed) {
  const s = focus.session;
  const items = [...(s.objectives || [])];
  const card = el("section", "tm-cq-card");
  card.append(el("h3", "", "Objetivos críticos"));
  const pills = el("div", "tm-cq-pills");
  const save = () => queueSave({objectives: items.filter(Boolean)});
  const draw = () => {
   pills.replaceChildren();
   for (const text of [...OBJECTIVE_PRESETS, ...items.filter(x => !OBJECTIVE_PRESETS.includes(x))]) {
    const on = items.includes(text), custom = !OBJECTIVE_PRESETS.includes(text);
    const b = el("button", "tm-cq-choice-pill is-green", (on ? "✓ " : "") + text); b.type = "button"; b.disabled = closed;
    b.setAttribute("aria-pressed", String(on));
    if (custom) b.title = "Remover";
    b.addEventListener("click", () => {
     if (on) items.splice(items.indexOf(text), 1); else if (items.length < 10) items.push(text);
     draw(); save();
    });
    pills.append(b);
   }
  };
  draw();
  const add = el("input", "tm-cq-input tm-cq-input-pill"); add.placeholder = "+ Outro"; add.maxLength = 200; add.disabled = closed;
  add.setAttribute("aria-label", "Novo objetivo");
  add.addEventListener("keydown", e => {
   if (e.key !== "Enter" || !add.value.trim()) return;
   e.preventDefault();
   const v = add.value.trim(); if (!items.includes(v) && items.length < 10) { items.push(v); draw(); save(); }
   add.value = "";
  });
  card.append(pills, add);
  return card;
 }
 function materialsCard(closed) {
  const s = focus.session;
  const items = (s.materials || []).map(x => ({...x}));
  const card = el("section", "tm-cq-card");
  card.append(el("h3", "", "Materiais a enviar"));
  const list = el("div", "tm-cq-materials");
  const save = () => queueSave({materials: items.filter(x => x.label.trim())});
  const draw = () => {
   list.replaceChildren();
   items.forEach((m, k) => {
    const row = el("div", "tm-cq-material");
    const tick = el("button", "tm-cq-tick"); tick.type = "button"; tick.disabled = closed;
    tick.setAttribute("aria-pressed", String(m.sent)); tick.setAttribute("aria-label", (m.sent ? "Enviado: " : "Por enviar: ") + m.label);
    tick.addEventListener("click", () => { m.sent = !m.sent; draw(); save(); });
    const rm = el("button", "tm-cq-icon-btn", "×"); rm.type = "button"; rm.disabled = closed; rm.setAttribute("aria-label", "Remover " + m.label);
    rm.addEventListener("click", () => { items.splice(k, 1); draw(); save(); });
    row.append(tick, el("span", "", m.label), rm); list.append(row);
   });
  };
  draw();
  const add = el("input", "tm-cq-input tm-cq-input-pill"); add.placeholder = "+ Adicionar material"; add.maxLength = 120; add.disabled = closed;
  add.setAttribute("aria-label", "Novo material");
  add.addEventListener("keydown", e => {
   if (e.key !== "Enter" || !add.value.trim() || items.length >= 20) return;
   e.preventDefault(); items.push({label: add.value.trim(), sent: false}); add.value = ""; draw(); save();
  });
  card.append(list, add);
  return card;
 }
 function renderClose(host, closed) {
  const s = focus.session;
  const grid = el("div", "tm-cq-note-grid is-close");
  // 27/12/2026: como no Ponto de situação — um cartão branco por coluna, secções separadas por linhas finas
  // (sem cartões dentro de cartões). «Fechar consulta» fica fora do cartão.
  const main = el("div", "tm-cq-stack tm-cq-merged"), sideCard = el("div", "tm-cq-stack tm-cq-merged"), side = el("div", "tm-cq-stack");
  side.append(sideCard);
  main.append(planCard(closed));
  const strat = el("section", "tm-cq-card");
  const sh = el("div", "tm-cq-section-head"); sh.append(el("h3", "", "Estratégia discutida / a implementar"));
  const lines = (s.plan_changes || "").split(/\n/).map(x => x.trim().replace(/^[-•*·]\s*/, "").trim()).filter(Boolean);
  const done = lines.filter(x => (focus.applied || {})[("s:" + x).slice(0, 200)]).length;
  if (done) sh.append(el("span", "tm-cq-tag is-green", done + "/" + lines.length + " aplicadas em Planos"));
  strat.append(sh);
  const pa = el("textarea", "tm-cq-textarea"); pa.rows = 4; pa.value = s.plan_changes || ""; pa.disabled = closed;
  pa.setAttribute("aria-label", "Estratégia discutida"); pa.placeholder = "O que ficou combinado…";
  pa.addEventListener("input", () => queueSave({plan_changes: pa.value}));
  strat.append(pa); main.append(strat, objectivesCard(closed));

  sideCard.append(materialsCard(closed));
  const next = el("section", "tm-cq-card");
  next.append(el("h3", "", "Próxima consulta"));
  const seg = el("div", "tm-cq-segment is-inline");
  for (const w of [2, 4, 6, 8]) {
   const b = el("button", "", w + " sem."); b.type = "button"; b.disabled = closed;
   b.setAttribute("aria-selected", String(s.next_weeks === w));
   b.addEventListener("click", () => { s.next_weeks = w; weekOffset = 0; for (const x of seg.children) x.setAttribute("aria-selected", String(x === b)); queueSave({next_weeks: w}); drawPlanner(); });
   seg.append(b);
  }
  const how = el("div", "tm-cq-how");
  for (const [value, title] of [["link", "Enviar link"], ["book", "Marcar já"]].filter(([v]) => v !== "book" || can("agenda"))) {
   const b = el("button", "tm-cq-choice-pill" + (s.next_action === value ? " is-on" : ""), title); b.type = "button"; b.disabled = closed;
   b.setAttribute("aria-pressed", String(s.next_action === value));
   b.addEventListener("click", () => { s.next_action = value; for (const x of how.children) { x.classList.toggle("is-on", x === b); x.setAttribute("aria-pressed", String(x === b)); } queueSave({next_action: value}); drawPlanner(); });
   how.append(b);
  }
  const planner = el("div", "tm-cq-planner");
  next.append(seg, how, planner);
  sideCard.append(next);
  // «Marcar já»: vagas reais da nutricionista na semana sugerida; escolhe-se dia e hora aqui.
  let weekOffset = 0;
  async function drawPlanner() {
   planner.replaceChildren();
   if (s.next_action !== "book" || closed || !can("agenda")) return;
   const b = focus.booking, contact = focus.contact || {};
   const service = focus.followup_service_id || b.service_id;
   const base = new Date(b.date + "T12:00:00");
   base.setDate(base.getDate() + 7 * (s.next_weeks || 4) + 7 * weekOffset);
   const monday = new Date(base); monday.setDate(base.getDate() - ((base.getDay() + 6) % 7));
   const days = [...Array(6)].map((_, i) => { const d = new Date(monday); d.setDate(monday.getDate() + i); return d.toISOString().slice(0, 10); });
   const head = el("div", "tm-cq-planner-head");
   const prevW = el("button", "tm-cq-ghost", "‹"); prevW.type = "button"; prevW.title = "Semana anterior";
   const nextW = el("button", "tm-cq-ghost", "›"); nextW.type = "button"; nextW.title = "Semana seguinte";
   prevW.addEventListener("click", () => { weekOffset--; drawPlanner(); });
   nextW.addEventListener("click", () => { weekOffset++; drawPlanner(); });
   head.append(prevW, el("strong", "", "Semana de " + dayLabel(days[0])), nextW);
   planner.append(head, el("p", "tm-cq-muted", b.professional_name + " · " + (b.mode === "online" ? "online" : "presencial")));
   const grid = el("div", "tm-cq-planner-days"); planner.append(grid);
   const results = await Promise.all(days.map(d => api(`/api/v2/admin/appointments/slots-preview?professional_id=${encodeURIComponent(b.professional_id)}&service_id=${encodeURIComponent(service)}&mode=${b.mode}&date=${d}`).catch(() => ({slots: []}))));
   let any = false;
   days.forEach((d, i) => {
    const slots = results[i].slots || [];
    const col = el("div", "tm-cq-planner-day"); col.append(el("strong", "", dayLabel(d)));
    if (!slots.length) col.append(el("small", "tm-cq-muted", "sem vagas"));
    for (const sl of slots) {
     any = true;
     const t = el("button", "tm-cq-slot", sl.start); t.type = "button";
     t.addEventListener("click", async () => {
      if (!confirm(`Marcar ${b.client_name} a ${dayLabel(d)} às ${sl.start} com ${b.professional_name}?`)) return;
      try {
       const created = await api("/api/v2/admin/appointments/bookings", {method: "POST", body: JSON.stringify({
        professional_id: b.professional_id, service_id: service, mode: b.mode, date: d, start: sl.start,
        customer_name: contact.name || b.client_name, customer_email: contact.email || "", customer_phone: contact.phone || ""})});
       await api("/api/v2/admin/consult-clients/link", {method: "POST", body: JSON.stringify({kind: "manual", booking_id: created.id, client_id: b.client_id})}).catch(() => {});
       planner.replaceChildren(el("p", "tm-cq-planner-done", "Marcada: " + dayLabel(d) + " às " + sl.start + " com " + b.professional_name + "."));
       feedback("Próxima consulta marcada.");
      } catch (e) { feedback(e.message, true); drawPlanner(); }
     });
     col.append(t);
    }
    grid.append(col);
   });
   if (!any) planner.append(el("p", "tm-cq-muted", "Sem vagas nesta semana."));
  }
  drawPlanner();

  sideCard.append(notesCard("Notas da consulta", closed, 4));
  if (closed) side.append(el("p", "tm-cq-closed-label", "Consulta fechada"));
  else {
   const b = el("button", "tm-cq-close-btn", "Fechar consulta"); b.type = "button";
   b.addEventListener("click", async () => {
    if (!confirm("Fechar esta consulta? Depois fica só de leitura.")) return;
    await flush();
    try {
     const r = await api(`${API}/sessions/${s.id}/close`, {method: "POST", body: JSON.stringify({version: s.version})});
     s.version = r.version; s.status = "closed"; dirty = false; feedback("Consulta fechada.");
     closeFocus(true);
    } catch (e) { feedback(e.message, true); }
   });
   side.append(b);
  }
  grid.append(main, side); host.append(grid);
 }


 /* ---------- Avaliação ---------- */
 // Bonecos iguais aos da app dos jogadores (Progresso), desenhados a partir de metade e espelhados.
 const {FIELDS, figureFor, skinfoldMap, perimeterMap, skinfoldCategory, num} = window.TmBodyFigures;
 function delta(now, before, lowerIsBetter) {
  if (now == null || before == null || now === "" || before === "") return el("span", "tm-cq-delta");
  const d = Math.round((now - before) * 10) / 10;
  const cls = d === 0 || lowerIsBetter == null ? "" : (d < 0) === lowerIsBetter ? " is-good" : " is-up";
  return el("span", "tm-cq-delta" + cls, (d > 0 ? "+" : d < 0 ? "−" : "±") + num(Math.abs(d)));
 }
 function openEvolution(clientId, name, selectedId) {
  const scrim = el("div", "tm-cq-fullfig tm-cq-evolution"); scrim.setAttribute("role", "dialog"); scrim.setAttribute("aria-label", "Evolução de " + (name || "cliente"));
  const box = el("div", "tm-cq-fullfig-box tm-cq-evolution-box");
  const mount = el("div", "tm-cq-evolution-mount");
  box.append(mount); scrim.append(box);
  const done = () => { document.removeEventListener("keydown", onKey); if (scrim.isConnected) { scrim.remove(); window.TmAssessments.leaveEmbed(); } };
  const onKey = e => { if (e.key === "Escape" && !document.querySelector("dialog[open]")) done(); };
  scrim.addEventListener("click", e => { if (e.target === scrim) done(); });
  document.addEventListener("keydown", onKey); document.body.append(scrim);
  window.TmAssessments.openEmbedded({mount, key: "c:" + clientId, selectedId, backLabel: "Voltar à consulta", onBack: () => { document.removeEventListener("keydown", onKey); scrim.remove(); }});
 }
 function fullFigure(title, svg) {
  const scrim = el("div", "tm-cq-fullfig"); scrim.setAttribute("role", "dialog"); scrim.setAttribute("aria-label", title);
  const box = el("div", "tm-cq-fullfig-box");
  const h = el("div", "tm-cq-section-head"); h.append(el("h3", "", title));
  const x = el("button", "tm-cq-icon-btn", "×"); x.type = "button"; x.setAttribute("aria-label", "Fechar");
  h.append(x); box.append(h, svg.cloneNode(true)); scrim.append(box);
  const done = () => { scrim.remove(); document.removeEventListener("keydown", onKey); };
  const onKey = e => { if (e.key === "Escape") done(); };
  x.addEventListener("click", done); scrim.addEventListener("click", e => { if (e.target === scrim) done(); });
  document.addEventListener("keydown", onKey); document.body.append(scrim); x.focus();
 }
 function renderAssessment(host, closed) {
  const a = focus.assessment, prev = focus.previous_assessment, client = focus.client || {};
  const m = {...((a && a.measures) || {})};
  if (!m.height_cm && client.height_cm) m.height_cm = client.height_cm;
  let equation = (a && a.equation) || focus.default_equation || "peterson", version = a ? a.version : null, timer = null, busy = false, queued = false;
  const before = (prev && prev.measures) || {}, prevR = (prev && prev.results) || {};
  const tiles = el("div", "tm-cq-tiles");
  host.append(tiles);
  const notice = el("p", "tm-cq-notice"); host.append(notice);
  // Pontos médios do braço e da coxa: medem-se uma vez, na 1.ª avaliação; depois ficam como dados.
  let points = null;
  const pts = el("section", "tm-cq-card tm-cq-points");
  function drawPoints(editing) {
   pts.replaceChildren();
   const have = client.arm_point_cm && client.thigh_point_cm;
   pts.hidden = !!(have && !editing);
   pointsBtn.hidden = !(have && !editing);
   // Com partes (20/12/2026): no registo da Avaliação aparece como uma pequena tabela; nos outros sítios, numa linha.
   pointsBtn.replaceChildren();
   if (have) {
    const sep = () => el("span", "tm-cq-points-sep", " · ");
    const item = (label, v) => { const x = el("span", "tm-cq-points-item"); x.append(el("span", "", label + " "), el("b", "", num(v) + " cm")); return x; };
    pointsBtn.append(el("span", "tm-cq-points-title", "Pontos de medição"), sep(), item("braço", client.arm_point_cm), sep(), item("coxa", client.thigh_point_cm));
   }
   if (have && !editing) return;
   pts.append(el("h3", "", "Pontos de medição"));
   const row = el("div", "tm-cq-points-row is-edit");
   for (const [key, label] of [["arm_point_cm", "Distância acrómio–olecrânio"], ["thigh_point_cm", "Distância da coxa (prega inguinal–rótula)"]]) {
    const box = el("label", "tm-cq-point");
    box.append(el("span", "tm-cq-muted", label));
    const input = el("input", "tm-cq-num"); input.type = "text"; input.inputMode = "decimal"; input.disabled = closed;
    if (client[key]) input.value = num(client[key] * 2);
    const out = el("strong", "", client[key] ? "Ponto médio: " + num(client[key]) + " cm" : "Ponto médio: —");
    input.addEventListener("input", () => {
     const v = Number(input.value.replace(",", ".").trim());
     if (!input.value.trim() || !Number.isFinite(v) || v <= 0) { out.textContent = "Ponto médio: —"; return; }
     const mid = Math.round(v / 2 * 10) / 10;
     out.textContent = "Ponto médio: " + num(mid) + " cm";
     client[key] = mid; points = {...(points || {}), [key]: mid}; schedule();
    });
    const line = el("div", "tm-cq-point-line"); line.append(input, el("span", "tm-cq-muted", "cm"));
    box.append(line, out);
    row.append(box);
   }
   pts.append(row);
  }
  const pointsBtn = pillBtn("", "is-quiet", () => { if (!closed) drawPoints(true); });
  drawPoints(false);
  host.append(pts);

  const grid = el("div", "tm-cq-assess3");
  const colA = el("div", "tm-cq-stack"), colB = el("div", "tm-cq-stack"), colC = el("div", "tm-cq-stack");
  const prevLabel = prev ? dayLabel(prev.assessed_on) : "";
  const lower = {basics: k => k === "weight_kg" ? true : null, skinfolds: () => true, girths: () => null, girthsLeft: () => null};
  function measureCard(groups, title) {
   const card = el("section", "tm-cq-card tm-cq-measures");
   card.append(el("h3", "", title));
   const head = el("div", "tm-cq-mrow is-head"); head.append(el("span"), el("span", "", "Hoje"), el("span", "", prevLabel), el("span", "", prev ? "Δ" : ""));
   card.append(head);
   for (const group of groups) {
    const box = el("div", "tm-cq-mgroup" + (group === "girthsLeft" ? " is-left" : ""));
    if (group === "girthsLeft") box.append(el("p", "tm-cq-mgroup-title", "Lado esquerdo"));
    for (const [key, label, unit] of FIELDS[group]) {
     const row = el("label", "tm-cq-mrow");
     const short = label.replace(/^Costas \(subescapular\)$/, "Subescapular").replace(/ \((crural|geminal)\)$/, "")
      .replace(/ (direito|direita|esquerdo|esquerda)\b/, "").replace(/ \((alta|média|baixa)\)$/, " $1");
     row.append(el("span", "tm-cq-mlabel", short));
     const cell = el("span", "tm-cq-mcell");
     const input = el("input", "tm-cq-num"); input.type = "text"; input.inputMode = "decimal"; input.disabled = closed;
     input.value = num(m[key]); input.setAttribute("aria-label", label + " (" + unit + ")");
     let d = delta(m[key], before[key], lower[group](key));
     input.addEventListener("input", () => {
      const raw = input.value.replace(",", ".").trim();
      const v = raw === "" ? null : Number(raw);
      input.classList.toggle("is-invalid", raw !== "" && !Number.isFinite(v));
      if (raw === "") delete m[key]; else if (Number.isFinite(v)) m[key] = v; else return;
      const nd = delta(m[key], before[key], lower[group](key)); d.replaceWith(nd); d = nd;
      drawVisuals(); drawTiles(lastResults); schedule();
     });
     cell.append(input, el("span", "tm-cq-unit", unit));
     row.append(cell, el("span", "tm-cq-last", num(before[key])), d);
     box.append(row);
    }
    card.append(box);
   }
   return card;
  }
  // 20/12/2026: com acesso a Avaliações, a zona de registo fica em três colunas (Básicos · Pregas ·
  // Perímetros), visível sem rolar; por baixo, a ficha de Avaliações desta pessoa (evolução, crescimento
  // OMS, outros indicadores e bonecos), como na página Avaliações. Sem esse acesso, fica como antes.
  const evoId = focus.booking && focus.booking.client_id;
  const inline = !!(evoId && window.TmAssessments && window.TmAssessments.openEmbedded && can("avaliacoes"));
  const basicsCard = measureCard(["basics"], "Básicos"), skinCard = measureCard(["skinfolds"], "Pregas");
  const perimCard = measureCard(["girths", "girthsLeft"], "Perímetros");
  const leftBox = perimCard.querySelector(".tm-cq-mgroup.is-left");
  const hasLeft = FIELDS.girthsLeft.some(([k]) => m[k] != null || before[k] != null);
  leftBox.hidden = !hasLeft;
  if (inline) {
   // 20/12/2026: Direito / Esquerdo num interruptor no título, em vez da lista dupla.
   leftBox.hidden = true;
   const rightBox = perimCard.querySelector(".tm-cq-mgroup:not(.is-left)");
   leftBox.querySelector(".tm-cq-mgroup-title")?.remove();
   const seg = el("div", "tm-cq-side-switch"); seg.setAttribute("role", "group"); seg.setAttribute("aria-label", "Lado");
   const sides = [["Direito", false], ["Esquerdo", true]].map(([label, left]) => {
    const b = el("button", "", label); b.type = "button"; b.setAttribute("aria-pressed", String(!left));
    b.addEventListener("click", () => { leftBox.hidden = !left; rightBox.hidden = left; for (const x of sides) x.setAttribute("aria-pressed", String(x === b)); });
    seg.append(b); return b;
   });
   const h3 = perimCard.querySelector("h3"); const head = el("div", "tm-cq-section-head"); h3.replaceWith(head); head.append(h3, seg);
  } else if (!hasLeft) {
   const show = el("button", "tm-cq-link-btn", "Lado esquerdo ›"); show.type = "button";
   show.addEventListener("click", () => { leftBox.hidden = false; show.remove(); leftBox.querySelector("input")?.focus(); });
   perimCard.append(show);
  }
  const pregas = el("section", "tm-cq-card tm-cq-figure"), perim = el("section", "tm-cq-card tm-cq-figure");
  const results = el("section", "tm-cq-card tm-cq-results-list");
  // Com a ficha: registo à esquerda (Básicos · Pregas · Perímetros) e, ao lado, o painel com a Evolução,
  // o Crescimento (OMS) e os bonecos; por baixo do registo, os Resultados com a diferença para a anterior.
  // 20/12/2026 (canvas «Consulta › Avaliação», aprovado): em cima só o registo; por baixo, os quatro
  // cartões de Avaliações, os Resultados, a Evolução com o boneco ao lado (carregar num ponto mostra a
  // evolução dessa medida) e o Crescimento (OMS). As peças vêm da ficha de Avaliações desta pessoa.
  const live = el("div", "tm-cq-assess-live"); live.hidden = true;
  const slot = cls => el("div", cls + " tm-as is-embedded is-inline"); // as regras de estilo da ficha aplicam-se
  const tilesSlot = slot("tm-cq-slot-tiles"), resultsSlot = el("section", "tm-cq-assess-results");
  const evoCard = el("section", "tm-cq-assess-evo"), chartSlot = slot("tm-cq-slot-chart"), figSlot = slot("tm-cq-slot-figs");
  const figSide = el("div", "tm-cq-evo-figs"), figSwitch = el("div", "tm-cq-side-switch"), growthSlot = slot("tm-cq-slot-growth");
  const cutoffSlot = slot("tm-cq-slot-cutoffs"), sumRow = el("div", "tm-cq-sumrow");
  figSwitch.setAttribute("role", "group"); figSwitch.setAttribute("aria-label", "Boneco");
  const figBtns = [["skin", "Pregas"], ["girth", "Perímetros"]].map(([view, label]) => {
   const b = el("button", "", label); b.type = "button"; b.dataset.view = view;
   b.addEventListener("click", () => setFig(view)); figSwitch.append(b); return b;
  });
  function setFig(view) { figSlot.dataset.view = view; for (const b of figBtns) b.setAttribute("aria-pressed", String(b.dataset.view === view)); }
  setFig("skin");
  figSide.append(figSwitch, figSlot); evoCard.append(chartSlot, figSide);
  if (inline) {
   const extra = el("div", "tm-cq-basics-extra"); extra.append(pointsBtn); basicsCard.append(extra);
   skinCard.append(sumRow, cutoffSlot);
   colA.append(basicsCard, pts); colB.append(skinCard); colC.append(perimCard); grid.classList.add("is-register");
   resultsSlot.append(results); tiles.hidden = true;
   grid.append(colA, colB, colC); host.append(grid, tilesSlot, resultsSlot, evoCard, growthSlot, live);
   // Ao escrever numa prega ou num perímetro, o boneco ao lado do gráfico acompanha.
   skinCard.addEventListener("focusin", () => setFig("skin"));
   perimCard.addEventListener("focusin", () => setFig("girth"));
  } else {
   colA.append(basicsCard, skinCard); colB.append(perimCard); colC.append(pregas, perim, results);
   grid.append(colA, colB, colC); host.append(grid);
  }
  // Setas ↑ ↓ passam ao campo anterior/seguinte (como o Enter), em todas as colunas.
  grid.addEventListener("keydown", e => {
   if ((e.key !== "ArrowDown" && e.key !== "ArrowUp") || !e.target.matches("input.tm-cq-num")) return;
   const all = [...grid.querySelectorAll("input.tm-cq-num")].filter(x => !x.disabled && x.offsetParent);
   const i = all.indexOf(e.target), next = all[i + (e.key === "ArrowDown" ? 1 : -1)];
   if (next) { e.preventDefault(); next.focus(); next.select(); }
  });
  const tools = el("div", "tm-cq-assess-tools");
  const eqWrap = el("label", "tm-cq-eq"); eqWrap.append(el("span", "tm-cq-muted", "Equação"));
  const eqSel = el("select", "tm-cq-select"); eqSel.disabled = closed;
  // Todas as equações aparecem; as que não se aplicam a esta pessoa ficam bloqueadas com o motivo.
  for (const e of focus.equations || []) { const o = el("option", "", e.available === false ? e.label + " · " + e.reason : e.label); o.value = e.key; o.disabled = e.available === false; eqSel.append(o); }
  eqSel.value = equation; eqWrap.append(eqSel); if (!inline) tools.append(pointsBtn, eqWrap); tools.hidden = inline;
  // Evolução (16/12/2026 → 20/12/2026): sem acesso à ficha inline, continua o botão que abre por cima.
  if (!inline && evoId && window.TmAssessments && can("avaliacoes")) {
   const evo = pillBtn("", "is-quiet tm-cq-evo-btn", () => openEvolution(evoId, focus.booking.client_name));
   evo.innerHTML = '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 3v18h18"/><path d="m7 15 4-4 3 3 5-6"/></svg><span>Evolução</span>';
   tools.append(evo);
  }
  // A ficha de Avaliações desta pessoa no painel ao lado, sem janela por cima.
  async function showLive() {
   if (!inline || !live.isConnected) return;
   const outer = window.scrollY;
   inlineAssess = live;
   await window.TmAssessments.openEmbedded({mount: live, key: "c:" + evoId, inline: true, backLabel: "Voltar à consulta"});
   // «Crescimento (OMS)» aberto (percentis).
   const growth = live.querySelector(".tm-as-growth");
   const head = growth && growth.querySelector(".tm-as-more-head[aria-expanded='false']"); if (head) head.click();
   // Cada peça da ficha vai para o seu lugar (mantém o que faz: carregar, ver, editar).
   const put = (target, node) => { target.replaceChildren(...(node ? [node] : [])); target.hidden = !node; };
   put(tilesSlot, live.querySelector(".tm-as-body > .tm-as-metrics"));
   put(chartSlot, live.querySelector(".tm-as-evo"));
   put(figSlot, live.querySelector(".tm-as-figures"));
   put(growthSlot, growth);
   put(cutoffSlot, figSlot.querySelector(".tm-as-cutoffs"));
   evoCard.hidden = chartSlot.hidden;
   window.dispatchEvent(new Event("resize")); // o gráfico ajusta-se à largura
   if (Math.abs(window.scrollY - outer) > 2) window.scrollTo(0, outer);
  }
  if (inline) setTimeout(showLive);
  tiles.after(tools);
  window.TmBodyFigures.advanceOnEnter(grid, "input.tm-cq-num"); // Enter passa à medição seguinte
  const fig = figureFor(client.sex);
  const sumOf = src => FIELDS.skinfolds.every(([k]) => src[k]) ? FIELDS.skinfolds.reduce((t, [k]) => t + src[k], 0) : null;
  function figureHead(card, title, svg) {
   const expand = el("button", "tm-cq-icon-btn tm-cq-expand"); expand.type = "button";
   expand.setAttribute("aria-label", "Ver " + title.toLowerCase() + " em ecrã inteiro"); expand.title = "Ecrã inteiro";
   expand.innerHTML = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 3h6v6M9 21H3v-6M21 3l-7 7M3 21l7-7"/></svg>';
   expand.addEventListener("click", () => fullFigure(title, svg));
   const h = el("div", "tm-cq-section-head"); h.append(el("h3", "", title), expand);
   card.append(h, svg);
  }
  function drawVisuals() {
   const sum = sumOf(m), prevSum = sumOf(before);
   // Cores das pregas (pontos de corte) só para quem as tem ligadas (jogadores; ou ligadas na ficha).
   const sk = focus.skinfold || {}, cat = sk.colors && sum ? skinfoldCategory(sum, sk.cutoffs) : null;
   pregas.replaceChildren();
   figureHead(pregas, "Pregas", skinfoldMap(fig, m, cat ? cat.color : null, {labels: true}));
   const sumValue = el("strong", "", sum ? num(sum) + " mm" : "— mm"); if (cat) { sumValue.style.color = cat.color; sumValue.title = cat.label; }
   const foot = el("div", "tm-cq-kvline"); foot.append(el("span", "", "Σ 8 pregas"), sumValue);
   if (sum && prevSum) foot.append(delta(sum, prevSum, true));
   pregas.append(foot);
   if (cat) pregas.append(el("p", "tm-cq-muted", cat.label));
   perim.replaceChildren();
   figureHead(perim, "Perímetros", perimeterMap(fig, m, {labels: true}));
  }
  let lastResults = a && a.results;
  function drawTiles(r) {
   tiles.replaceChildren();
   const sum = sumOf(m) ?? (r && r.sum8);
   const missing = FIELDS.skinfolds.filter(([k]) => !m[k]).length;
   const tile = (label, value, unit, before, lowerIsBetter, sub) => {
    const t = el("div", "tm-cq-tile"); t.append(el("span", "tm-cq-muted", label));
    const v = el("strong", "", (value == null ? "—" : num(value)) + (unit ? " " + unit : "")); t.append(v);
    // Como os cartões de Avaliações (20/12/2026): seta, diferença e «vs. anterior», com a cor do sentido.
    if (value != null && before != null) {
     const d = delta(value, before, lowerIsBetter), diff = Math.round((value - before) * 10) / 10;
     t.classList.add(d.classList.contains("is-good") ? "is-favourable" : d.classList.contains("is-up") ? "is-unfavourable" : "is-neutral");
     t.append(el("em", "tm-cq-tile-trend", (diff > 0 ? "↑ " : diff < 0 ? "↓ " : "= ") + d.textContent + (unit ? " " + unit : "") + " vs. anterior"));
    }
    else if (sub) t.append(el("span", "tm-cq-muted tm-cq-tile-sub", sub));
    return t;
   };
   tiles.append(
    tile("Peso", m.weight_kg ?? null, "kg", before.weight_kg ?? null, null), // peso é contexto, sem cor (como em Avaliações)
    tile("Σ 8 pregas", sum ?? null, "mm", prevR.sum8 ?? null, true, missing && missing < 8 ? (missing === 1 ? "falta 1" : "faltam " + missing) : ""),
    tile("IMM", r && r.smi != null ? r.smi : null, "kg/m²", prevR.smi ?? null, false),
    tile("Massa gorda", r && r.fat_pct != null ? r.fat_pct : null, "%", prevR.fat_pct ?? null, true));
  }
  // Com o painel (20/12/2026): os Resultados ficam em linhas simples, em duas colunas, por baixo do registo.
  function splitResults() {
   if (!inline) return;
   const rows = [...results.children].filter(x => x.tagName !== "H3" && !x.classList.contains("tm-cq-section-head")), head = rows[0] && rows[0].classList.contains("is-head") ? rows[0] : null;
   const body = head ? rows.slice(1) : rows, half = Math.ceil(body.length / 2);
   const grid = el("div", "tm-cq-res-grid");
   for (const part of [body.slice(0, half), body.slice(half)]) { const col = el("div", "tm-cq-res-col"); if (head) col.append(head.cloneNode(true)); col.append(...part); grid.append(col); }
   if (head) head.remove(); results.append(grid);
  }
  function drawSum(r) {
   if (!inline) return;
   const cur = r && r.sum8 != null ? r.sum8 : null, old = prevR && prevR.sum8 != null ? prevR.sum8 : null;
   sumRow.replaceChildren(el("strong", "", "Σ 8 pregas"), el("strong", "tm-cq-sum-today", cur == null ? "—" : num(cur)),
    el("span", "tm-cq-unit", "mm"), el("span", "tm-cq-res-prev", old == null ? "" : num(old)),
    cur != null && old != null ? delta(cur, old, true) : el("span"));
  }
  function drawResults(r) {
   lastResults = r; drawTiles(r); drawSum(r);
   const missing = (r && r.missing) || [];
   const names = {sex: "sexo", birth_date: "data de nascimento", height_cm: "altura"};
   notice.textContent = missing.length ? "Para os cálculos faltam no perfil: " + missing.map(x => names[x] || x).join(", ") + "."
    : (r && r.equation_blocked ? "A equação escolhida não se aplica a esta pessoa (" + r.equation_blocked + "). Escolhe outra." : "");
   notice.hidden = !notice.textContent;
   results.replaceChildren(el("h3", "", "Resultados"));
   // Com o painel, a equação fica ao lado de «Resultados» (é o que ela muda).
   if (inline) { const hd = el("div", "tm-cq-section-head"); const t = results.firstChild; results.replaceChildren(hd); hd.append(t, eqWrap); }
   const cur = k => r ? (k.startsWith("c.") ? (r.corrected || {})[k.slice(2)] : r[k]) ?? null : null;
   const old = k => (k.startsWith("c.") ? (prevR.corrected || {})[k.slice(2)] : prevR[k]) ?? null;
   // Como nas medições: hoje, avaliação anterior e variação (16/12/2026).
   if (prev) {
    const hd = el("div", "tm-cq-res-row is-head");
    hd.append(el("span"), el("span", "", "Hoje"), el("span", "", prevLabel), el("span", "", "Δ"));
    results.append(hd);
    for (const [label, key, unit, lowerIsBetter] of [["Massa gorda", "fat_kg", "kg", true], ["Massa muscular (Lee)", "muscle_kg", "kg", false],
      ["IMC", "bmi", "", null], ["Músculo do braço", "c.arm", "cm", false], ["Músculo da coxa", "c.thigh", "cm", false],
      ["Músculo do gémeo", "c.calf", "cm", false], ["Soma de perímetros", "girth_sum", "cm", null]]) {
     const v = cur(key), o = old(key);
     const row = el("div", "tm-cq-res-row");
     row.append(el("span", "tm-cq-res-label", label + (unit ? " (" + unit + ")" : "")),
      el("strong", "", v == null ? "—" : num(v)), el("span", "tm-cq-res-prev", o == null ? "—" : num(o)),
      v != null && o != null ? delta(v, o, lowerIsBetter) : el("span", "tm-cq-muted", ""));
     results.append(row);
    }
    splitResults();
    return;
   }
   for (const [label, key, unit, lowerIsBetter] of [["Massa gorda", "fat_kg", "kg", true], ["Massa muscular (Lee)", "muscle_kg", "kg", false],
     ["IMC", "bmi", "", null], ["Músculo do braço", "c.arm", "cm", false], ["Músculo da coxa", "c.thigh", "cm", false],
     ["Músculo do gémeo", "c.calf", "cm", false], ["Soma de perímetros", "girth_sum", "cm", null]]) {
    const v = cur(key);
    const row = el("div", "tm-cq-kvline"); row.append(el("span", "", label), el("strong", "", v == null ? "—" : num(v) + (unit ? " " + unit : "")));
    if (v != null && old(key) != null) row.append(delta(v, old(key), lowerIsBetter));
    results.append(row);
   }
   splitResults();
  }
  function schedule() { clearTimeout(timer); dirty = true; setSaved("Por guardar…"); timer = setTimeout(push, 700); }
  async function push() {
   if (busy) { queued = true; return; }
   busy = true; setSaved("A guardar…");
   try {
    const sent = points; points = null;
    const r = await api(`${API}/sessions/${focus.session.id}/assessment`, {method: "PUT", body: JSON.stringify({measures: m, equation, version, points: sent || undefined})});
    version = r.assessment.version; focus.assessment = r.assessment; dirty = false; setSaved("Guardado");
    drawResults(r.assessment.results);
    if (inline) { clearTimeout(releaseInlineAssess.t); releaseInlineAssess.t = setTimeout(showLive, 1200); }
   } catch (e) { setSaved("Não guardado"); feedback(e.message, true); }
   finally { busy = false; if (queued) { queued = false; push(); } }
  }
  eqSel.addEventListener("change", () => { equation = eqSel.value; schedule(); });
  drawVisuals(); drawResults(a && a.results);
 }
 /* ---------- arranque ---------- */
 for (const b of document.querySelectorAll(".tm-cd-filters [data-filter]")) b.addEventListener("click", () => { filter = b.dataset.filter; renderList(); });
 window.addEventListener("popstate", () => {
  if (focus) return;
  const id = new URLSearchParams(location.search).get("client");
  if (id) selectClient(id, false); else showDirectory(false);
 });
 $("tm-cq-search").addEventListener("input", e => { query = e.target.value; renderList(); });
 // Pesquisa com sugestões (27/12/2026): ao escrever, aparece a lista de clientes por baixo; escolher abre a ficha.
 if (window.tmSuggest) window.tmSuggest($("tm-cq-search"), {label: "Clientes", items: () => directoryRows().map(r => ({
  label: r.c.name, key: r.c.id,
  meta: r.today.length ? "Consulta hoje · " + r.today[0].start : r.c.next_booking ? "Próxima " + bookingWhen(r.c.next_booking) : r.c.last_booking ? "Última " + dayLabel(r.c.last_booking.day || "") : "Sem consultas"})),
  pick: it => selectClient(it.key)});
 window.addEventListener("beforeunload", e => { if (dirty) { e.preventDefault(); e.returnValue = ""; } });
 (async () => {
  try {
   const res = await fetch("/api/me", {credentials: "same-origin", cache: "no-store", headers: {Accept: "application/json"}});
   const me = await res.json().catch(() => ({}));
   const okStaff = me.user?.role === "nutritionist" && me.user.access && me.user.access.consultas !== "none";
   if (!res.ok || (me.user?.role !== "admin" && !okStaff)) throw Error("unauthorized");
   ME = me.user;
   if (window.tmStaffNav) window.tmStaffNav(me.user);
   csrf = me.csrf || "";
   auth.hidden = true; root.hidden = false;
   await loadWorkspace();
   // ?client=ID abre a ficha; ?booking=manual:ID (vindo da Agenda) abre a ficha da cliente dessa marcação.
   const params = new URLSearchParams(location.search);
   const wanted = params.get("client"), fromBooking = params.get("booking");
   if (wanted) selectClient(wanted, false);
   else if (fromBooking && fromBooking.includes(":")) {
    const [kind, id] = fromBooking.split(":");
    try {
     const v = await api(`${API}/bookings/${encodeURIComponent(kind)}/${encodeURIComponent(id)}`);
     history.replaceState({}, "", "?client=" + encodeURIComponent(v.booking.client_id));
     selectClient(v.booking.client_id, false);
    } catch (e) { feedback("Esta marcação ainda não está ligada a uma cliente de consulta.", true); showDirectory(false); }
   } else showDirectory(false);
  } catch (e) {
   auth.textContent = e.message === "unauthorized" ? "É necessário iniciar sessão como administrador." : "Não foi possível carregar as consultas.";
   if (e.message === "unauthorized") { const a = el("a", "tm-cq-ghost", "Ir para o início de sessão"); a.href = "/"; auth.append(" ", a); }
  }
 })();
})();
