/* Avaliações (02/12): registo comum de jogadores e clientes de consulta.
   Lista paginada com pesquisa → ficha da pessoa (bonecos, resultados e evolução) → janela de avaliação.
   Só se escrevem medições diretas; os resultados vêm sempre calculados do servidor. */
(() => {
 const API = "/api/v2/body-assessments";
 const page = document.getElementById("tm-assessments-page");
 if (!page) return;
 const {FIELDS, figureFor, skinfoldMap, perimeterMap, skinfoldCategory, num} = window.TmBodyFigures;
 const MONTHS = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];
 const SKIN_NAMES = Object.fromEntries(FIELDS.skinfolds.map(([k, l]) => [k, l]));
 const ERRORS = {skinfolds_required: "Para publicar são precisas as 8 pregas.", date_taken: "Já existe uma avaliação desta pessoa nesse dia.",
  stale_assessment: "A avaliação foi alterada noutro lado. Fecha e volta a abrir.", session_closed: "Esta avaliação é de uma consulta fechada: as medições ficam só de leitura.",
  date_from_consult: "A data de uma avaliação de consulta é a da consulta.", invalid_cutoffs: "Os pontos de corte têm de subir: verde escuro < amarelo < vermelho.",
  person_not_found: "Pessoa não encontrada.", invalid_date: "Indica a data da avaliação."};
 const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = String(text); return n; };
 const button = (cls, text, onClick) => { const b = el("button", cls, text); b.type = "button"; if (onClick) b.addEventListener("click", onClick); return b; };
 const dateLabel = iso => { if (!iso) return ""; const [y, m, d] = iso.split("-"); return Number(d) + " " + MONTHS[Number(m) - 1] + " " + y; };
 const initials = name => String(name || "").trim().split(/\s+/).filter(Boolean).slice(0, 2).map(w => w[0]).join("").toLocaleUpperCase("pt-PT") || "—";
 const message = e => ERRORS[e.message] || e.message;
 const kindLabel = k => k === "athlete" ? "Jogador" : "Cliente";
 const api = (path, method, body) => request(API + path, method ? {method, body: body ? JSON.stringify(body) : undefined} : {});

 page.replaceChildren();
 const root = el("div", "tm-as");
 const head = el("header", "tm-as-head");
 head.append(el("h2", "", "Avaliações"));
 const tools = el("div", "tm-as-tools");
 const search = el("input", "tm-as-search"); search.type = "search"; search.placeholder = "Pesquisar jogador ou cliente"; search.autocomplete = "off";
 search.setAttribute("aria-label", "Pesquisar avaliações por jogador ou cliente");
 tools.append(search, button("tm-as-primary tm-as-new", "+ Nova avaliação", () => openForm(null)));
 head.append(tools);
 const banner = el("div", "tm-as-banner"); banner.hidden = true;
 const body = el("div", "tm-as-body");
 const feedback = el("p", "tm-as-feedback"); feedback.setAttribute("role", "status");
 const dialog = el("dialog", "tm-as-dialog"); dialog.setAttribute("aria-label", "Avaliação");
 const reviewDialog = el("dialog", "tm-as-dialog tm-as-review-dialog"); reviewDialog.setAttribute("aria-label", "Rever recálculo do histórico");
 root.append(head, banner, body, feedback, dialog, reviewDialog);
 page.append(root);

 let listPage = 1, query = "", searchTimer = null, current = null; // current = {key, view, selected}
 const say = (text, error) => { feedback.textContent = text || ""; feedback.classList.toggle("is-error", !!error); };

 /* ---------- lista ---------- */
 async function showList(p = listPage) {
  current = null; listPage = p; say("");
  const data = await api("?page=" + p + "&q=" + encodeURIComponent(query));
  body.replaceChildren();
  const card = el("section", "tm-as-card");
  if (!data.items.length) { card.append(el("p", "tm-as-muted", query ? "Sem avaliações para esta pesquisa." : "Ainda não há avaliações registadas.")); body.append(card); return; }
  const scroll = el("div", "tm-as-table-scroll");
  const table = el("table", "tm-as-table");
  const thead = el("thead"); const hr = el("tr");
  for (const h of ["Data", "Nome", "Tipo", "Estado", "Peso", "Σ 8 pregas", "% MG", "Massa muscular"]) hr.append(el("th", "", h));
  thead.append(hr); table.append(thead);
  const tb = el("tbody");
  for (const it of data.items) {
   const tr = el("tr", "tm-as-row"); tr.tabIndex = 0;
   const open = () => openPerson(it.person, it.id);
   tr.addEventListener("click", open); tr.addEventListener("keydown", e => { if (e.key === "Enter") open(); });
   const name = el("td", "tm-as-name"); name.append(el("strong", "", it.name));
   if (it.source === "consult") name.append(el("span", "tm-as-tag", "Consulta"));
   const state = el("td"); state.append(el("span", "tm-as-pill" + (it.status === "published" ? " is-on" : ""), it.status === "published" ? "Publicada" : "Rascunho"));
   if (it.incomplete) state.append(el("span", "tm-as-pill is-warn", "Pregas em falta"));
   tr.append(el("td", "tm-as-date", dateLabel(it.assessed_on)), name, el("td", "tm-as-muted", kindLabel(it.kind)), state,
    el("td", "tm-as-num", it.weight_kg != null ? num(it.weight_kg) + " kg" : "—"), el("td", "tm-as-num", it.sum8 != null ? num(it.sum8) + " mm" : "—"),
    el("td", "tm-as-num", it.fat_pct != null ? num(it.fat_pct) + "%" : "—"), el("td", "tm-as-num", it.muscle_kg != null ? num(it.muscle_kg) + " kg" : "—"));
   tb.append(tr);
  }
  table.append(tb); scroll.append(table); card.append(scroll);
  if (data.pages > 1) {
   const pager = el("div", "tm-as-pager");
   const prev = button("tm-as-ghost", "‹", () => showList(p - 1).catch(e => say(message(e), true))); prev.disabled = p <= 1; prev.setAttribute("aria-label", "Página anterior");
   const next = button("tm-as-ghost", "›", () => showList(p + 1).catch(e => say(message(e), true))); next.disabled = p >= data.pages; next.setAttribute("aria-label", "Página seguinte");
   pager.append(prev, el("span", "tm-as-muted", "Página " + p + " de " + data.pages + " · " + data.total + " avaliações"), next);
   card.append(pager);
  }
  body.append(card);
 }
 search.addEventListener("input", () => {
  clearTimeout(searchTimer);
  searchTimer = setTimeout(() => { query = search.value.trim(); showList(1).catch(e => say(message(e), true)); }, 250);
 });

 /* ---------- revisão do recálculo do histórico (some depois de aplicada) ---------- */
 async function loadReview() {
  const r = await api("/review");
  banner.replaceChildren();
  banner.hidden = !r.pending || !r.total;
  if (banner.hidden) return;
  banner.append(el("p", "", "Recálculo do histórico por aplicar: " + r.changes.length + " avaliações mudam de valores na app" +
   (r.incomplete.length ? " · " + r.incomplete.length + " sem as 8 pregas" : "") + "."), button("tm-as-ghost", "Rever", () => openReview(r)));
 }
 function openReview(r) {
  reviewDialog.replaceChildren();
  const top = el("div", "tm-as-dialog-head"); top.append(el("h3", "", "Rever recálculo do histórico"), button("tm-as-close", "×", () => reviewDialog.close()));
  reviewDialog.append(top, el("p", "tm-as-muted", "Os resultados das avaliações antigas passam a ser calculados a partir das medições. Até aplicares, a app continua a mostrar os valores antigos."));
  if (r.incomplete.length) {
   const box = el("section", "tm-as-review-block"); box.append(el("h4", "", "Sem as 8 pregas (" + r.incomplete.length + ")"));
   for (const it of r.incomplete) box.append(el("p", "", it.name + " · " + dateLabel(it.assessed_on) + " — falta: " + it.missing.map(k => SKIN_NAMES[k] || k).join(", ")));
   reviewDialog.append(box);
  }
  const box = el("section", "tm-as-review-block"); box.append(el("h4", "", "Valores que mudam (" + r.changes.length + ")"));
  for (const it of r.changes) {
   const row = el("div", "tm-as-review-row"); row.append(el("strong", "", it.name + " · " + dateLabel(it.assessed_on)));
   for (const d of it.diffs) row.append(el("span", "", d.label + ": " + (d.before == null ? "—" : num(d.before)) + " → " + (d.after == null ? "—" : num(d.after))));
   box.append(row);
  }
  if (!r.changes.length) box.append(el("p", "tm-as-muted", "Nenhum valor muda."));
  reviewDialog.append(box);
  const actions = el("div", "tm-as-dialog-actions");
  actions.append(button("tm-as-ghost", "Fechar", () => reviewDialog.close()), button("tm-as-primary", "Aplicar recálculo à app", async () => {
   if (!confirm("Aplicar o recálculo? A app dos jogadores passa a mostrar os valores calculados em todo o histórico.")) return;
   try { await api("/review/apply", "POST", {confirmation: "APLICAR_RECALCULO"}); reviewDialog.close(); say("Recálculo aplicado."); await loadReview(); }
   catch (e) { say(message(e), true); }
  }));
  reviewDialog.append(actions);
  reviewDialog.showModal();
 }

 /* ---------- ficha da pessoa ---------- */
 async function openPerson(key, selectedId) {
  say("");
  const view = await api("/person?key=" + encodeURIComponent(key));
  current = {key, view, selected: selectedId || (view.assessments.at(-1) || {}).id};
  drawPerson();
 }
 function drawPerson() {
  const {view} = current, p = view.person, list = view.assessments;
  body.replaceChildren();
  body.append(button("tm-as-back", "‹ Todas as avaliações", () => showList().catch(e => say(message(e), true))));
  const header = el("section", "tm-as-person");
  const copy = el("div", "tm-as-person-copy");
  copy.append(el("h3", "", p.name));
  const age = p.birth_date ? Math.floor((Date.now() - new Date(p.birth_date + "T12:00:00Z")) / 31557600000) : null;
  copy.append(el("p", "tm-as-muted", [kindLabel(p.kind), p.field_position, p.sex === "F" ? "Feminino" : p.sex === "M" ? "Masculino" : "", age ? age + " anos" : ""].filter(Boolean).join(" · ")));
  const avatar = el("span", "tm-as-avatar", initials(p.name));
  header.append(avatar, copy, button("tm-as-primary", "+ Nova avaliação", () => openForm(null, current.key)));
  body.append(header);
  const missing = [!p.sex && "sexo", !p.birth_date && "data de nascimento"].filter(Boolean);
  if (missing.length) body.append(el("p", "tm-as-notice", "Para os cálculos falta na ficha: " + missing.join(", ") + "."));
  body.append(cutoffsCard(p));
  if (!list.length) { const c = el("section", "tm-as-card"); c.append(el("p", "tm-as-muted", "Ainda não há avaliações para esta pessoa.")); body.append(c); return; }
  const chips = el("div", "tm-as-chips"); chips.setAttribute("role", "tablist");
  for (const a of list.slice().reverse()) {
   const b = button("tm-as-chip" + (a.id === current.selected ? " is-on" : ""), dateLabel(a.assessed_on), () => { current.selected = a.id; drawPerson(); });
   b.setAttribute("role", "tab"); b.setAttribute("aria-selected", String(a.id === current.selected));
   if (a.status !== "published") b.append(el("small", "", " · rascunho"));
   chips.append(b);
  }
  body.append(chips);
  const i = list.findIndex(a => a.id === current.selected), a = list[i] || list.at(-1), prev = i > 0 ? list[i - 1] : null;
  body.append(assessmentPanel(p, a, prev, evolutionCard(p, list)));
 }
 function cutoffsCard(p) {
  const card = el("section", "tm-as-card tm-as-cutoffs");
  const c = p.cutoffs;
  const row = el("div", "tm-as-cutoffs-row");
  row.append(el("strong", "", "Pontos de corte · soma das 8 pregas"));
  const scale = el("div", "tm-as-scale");
  for (const [color, text] of [["#4A9879", "≤ " + num(c.dark_max)], ["#A4D9AE", "> " + num(c.dark_max)], ["#E7C268", "≥ " + num(c.yellow_min)], ["#E17878", "≥ " + num(c.red_min)]]) {
   const s = el("span", "tm-as-scale-item"); const dot = el("i"); dot.style.background = color; s.append(dot, text + " mm"); scale.append(s);
  }
  row.append(scale, el("span", "tm-as-muted", p.cutoffs_custom ? "ajustados para esta pessoa" : "sugestão (" + (p.sex === "F" ? "mulher" : "homem") + (String(p.field_position).toUpperCase() === "GR" ? ", guarda-redes" : "") + ")"));
  const edit = el("div", "tm-as-cutoffs-edit"); edit.hidden = true;
  const inputs = {};
  for (const [k, label] of [["dark_max", "Verde escuro até"], ["yellow_min", "Amarelo a partir de"], ["red_min", "Vermelho a partir de"]]) {
   const l = el("label", "tm-as-field"); l.append(el("span", "tm-as-muted", label));
   const inp = el("input", "tm-as-num-input"); inp.inputMode = "decimal"; inp.value = num(c[k]); inputs[k] = inp;
   l.append(inp); edit.append(l);
  }
  const save = button("tm-as-primary", "Guardar", async () => {
   const cut = {}; for (const [k, inp] of Object.entries(inputs)) cut[k] = Number(inp.value.replace(",", "."));
   try { const r = await api("/person/cutoffs?key=" + encodeURIComponent(current.key), "PUT", {cutoffs: cut}); current.view.person = r.person; drawPerson(); say("Pontos de corte guardados. A app usa estes valores."); }
   catch (e) { say(message(e), true); }
  });
  edit.append(save);
  const actions = el("div", "tm-as-cutoffs-actions");
  actions.append(button("tm-as-ghost", "Ajustar", () => { edit.hidden = !edit.hidden; }));
  if (p.cutoffs_custom) actions.append(button("tm-as-ghost", "Repor sugestão", async () => {
   try { const r = await api("/person/cutoffs?key=" + encodeURIComponent(current.key), "PUT", {reset: true}); current.view.person = r.person; drawPerson(); }
   catch (e) { say(message(e), true); }
  }));
  row.append(actions);
  card.append(row, edit);
  return card;
 }
 function resultCards(r, prevR, m, before) {
  const box = el("div", "tm-as-results");
  const card = (label, value, unit, old, sub) => {
   const c = el("section", "tm-as-result"); c.append(el("p", "tm-as-muted", label));
   const v = el("strong", "", value == null ? "—" : num(value)); if (value != null && unit) v.append(el("small", "", " " + unit)); c.append(v);
   if (old != null && value != null) {
    const pct = old ? Math.round((value - old) / old * 100) : 0;
    c.append(el("small", "tm-as-muted", "antes " + num(old) + (unit ? " " + unit : "") + " · " + (pct > 0 ? "+" : pct < 0 ? "−" : "") + Math.abs(pct) + "%"));
   }
   if (sub) c.append(el("small", "tm-as-muted", sub));
   return c;
  };
  const cur = k => r ? (k.startsWith("c.") ? (r.corrected || {})[k.slice(2)] : r[k]) ?? null : null;
  const old = k => prevR ? (k.startsWith("c.") ? (prevR.corrected || {})[k.slice(2)] : prevR[k]) ?? null : null;
  box.append(
   card("Peso corporal", m.weight_kg ?? null, "kg", before.weight_kg ?? null),
   card("Gordura corporal", cur("fat_pct"), "%", old("fat_pct"), r && r.fat_kg != null ? num(r.fat_kg) + " kg" : ""),
   card("IMC", cur("bmi"), "", old("bmi")),
   card("Massa muscular", cur("muscle_kg"), "kg", old("muscle_kg"), "Lee"),
   card("Índice de massa muscular", cur("smi"), "kg/m²", old("smi")),
   card("Músculo do braço", cur("c.arm"), "cm", old("c.arm"), "perímetro corrigido"),
   card("Músculo da coxa", cur("c.thigh"), "cm", old("c.thigh"), "perímetro corrigido"),
   card("Músculo do gémeo", cur("c.calf"), "cm", old("c.calf"), "perímetro corrigido"),
   card("Soma de perímetros", cur("girth_sum"), "cm", old("girth_sum"), "braço + coxa + gémeo"),
   card("Diferença entre coxas", cur("thigh_diff_pct"), "%", old("thigh_diff_pct"), "direita − esquerda"));
  return box;
 }
 function figures(p, m, r, before) {
  const fig = figureFor(p.sex);
  const sum = r ? r.sum8 : null;
  const cat = p.kind === "athlete" ? skinfoldCategory(sum, p.cutoffs) : null;
  const pregas = el("section", "tm-as-card");
  const ph = el("div", "tm-as-section-head"); ph.append(el("h4", "", "Pregas"), el("span", "tm-as-muted", "como a pessoa vê"));
  const foot = el("div", "tm-as-sum");
  foot.append(el("strong", "", "Soma de 8 pregas"));
  const value = el("span", "tm-as-sum-value", sum != null ? num(sum) + " mm" : "—");
  if (cat) { value.style.color = cat.color; value.title = cat.label; }
  foot.append(value);
  const prevSum = FIELDS.skinfolds.every(([k]) => before[k]) ? FIELDS.skinfolds.reduce((t, [k]) => t + before[k], 0) : null;
  if (sum != null && prevSum != null) foot.append(el("small", sum <= prevSum ? "is-good" : "is-up", (sum <= prevSum ? "−" : "+") + num(Math.abs(sum - prevSum))));
  pregas.append(ph, skinfoldMap(fig, m, cat ? cat.color : null), foot);
  if (cat) pregas.append(el("p", "tm-as-muted tm-as-cat", cat.label));
  const perim = el("section", "tm-as-card"); const qh = el("div", "tm-as-section-head"); qh.append(el("h4", "", "Perímetros")); perim.append(qh, perimeterMap(fig, m));
  return [pregas, perim];
 }
 function assessmentPanel(p, a, prev, extra) {
  const wrap = el("section", "tm-as-selected");
  const top = el("div", "tm-as-selected-head");
  const t = el("div", ""); t.append(el("h4", "", "Avaliação de " + dateLabel(a.assessed_on)));
  const eq = (current.view.equations.find(e => e.key === a.equation) || {}).label || "";
  t.append(el("p", "tm-as-muted", [a.status === "published" ? "Publicada" : "Rascunho", a.source === "consult" ? "registada numa consulta" : "", eq ? "% MG: " + eq : ""].filter(Boolean).join(" · ")));
  const acts = el("div", "tm-as-actions");
  acts.append(button("tm-as-ghost", "Editar", () => openForm(a, current.key)));
  acts.append(button("tm-as-ghost", a.status === "published" ? "Passar a rascunho" : "Publicar", async () => {
   try { await api("/" + a.id, "PUT", {version: a.version, status: a.status === "published" ? "draft" : "published"}); await openPerson(current.key, a.id); say(a.status === "published" ? "Passou a rascunho: deixa de aparecer na app." : "Publicada."); }
   catch (e) { say(message(e), true); }
  }));
  acts.append(button("tm-as-ghost is-danger", "Eliminar", async () => {
   if (!confirm("Eliminar a avaliação de " + dateLabel(a.assessed_on) + "? Também sai da app e não pode ser anulado.")) return;
   try { await api("/" + a.id + "/delete", "POST", {}); await openPerson(current.key); say("Avaliação eliminada."); }
   catch (e) { say(message(e), true); }
  }));
  top.append(t, acts);
  wrap.append(top);
  if (a.results.equation_blocked) wrap.append(el("p", "tm-as-notice", "A equação desta avaliação não se aplica a esta pessoa (" + a.results.equation_blocked + "). Edita e escolhe outra."));
  if (a.results.missing_skinfolds.length) wrap.append(el("p", "tm-as-notice", "Faltam pregas: " + a.results.missing_skinfolds.map(k => SKIN_NAMES[k] || k).join(", ") + "."));
  const grid = el("div", "tm-as-grid");
  const before = prev ? prev.measures : {};
  const main = el("div", "tm-as-stack"); main.append(resultCards(a.results, prev && prev.results, a.measures, before));
  if (extra) main.append(extra);
  grid.append(main);
  const side = el("div", "tm-as-stack"); side.append(...figures(p, a.measures, a.results, before));
  grid.append(side);
  wrap.append(grid);
  return wrap;
 }
 const METRICS = [["sum8", "Soma de 8 pregas", "mm"], ["weight_kg", "Peso corporal", "kg"], ["fat_pct", "Gordura corporal", "%"], ["muscle_kg", "Massa muscular", "kg"],
  ["smi", "Índice de massa muscular", "kg/m²"], ["bmi", "IMC", ""], ["girth_sum", "Soma de perímetros", "cm"]];
 const metricValue = (a, k) => k === "weight_kg" ? a.measures.weight_kg ?? null : a.results[k] ?? null;
 function evolutionCard(p, list) {
  const card = el("section", "tm-as-card");
  const h = el("div", "tm-as-section-head"); h.append(el("h4", "", "Evolução"));
  const sel = el("select", "tm-as-select"); sel.setAttribute("aria-label", "Indicador da evolução");
  for (const [k, l] of METRICS) { const o = el("option", "", l); o.value = k; sel.append(o); }
  h.append(sel); card.append(h);
  const plot = el("div", "tm-as-plot"); card.append(plot);
  const draw = () => {
   plot.replaceChildren();
   const [key, , unit] = METRICS.find(x => x[0] === sel.value);
   const pts = list.map(a => ({a, v: metricValue(a, key)})).filter(x => x.v != null);
   if (pts.length < 1) { plot.append(el("p", "tm-as-muted", "Sem valores para este indicador.")); return; }
   const W = Math.max(320, Math.round(plot.clientWidth || 640)), H = 220, L = 44, R = 16, T = 16, B = 34;
   const vs = pts.map(x => x.v), lo = Math.min(...vs), hi = Math.max(...vs), pad = (hi - lo) * 0.15 || 1;
   const y0 = lo - pad, y1 = hi + pad;
   const X = i => pts.length === 1 ? (L + W - R) / 2 : L + i * (W - L - R) / (pts.length - 1);
   const Y = v => T + (y1 - v) * (H - T - B) / (y1 - y0);
   const ns = "http://www.w3.org/2000/svg", svg = document.createElementNS(ns, "svg");
   svg.setAttribute("viewBox", "0 0 " + W + " " + H); svg.setAttribute("class", "tm-as-chart"); svg.setAttribute("role", "img");
   svg.setAttribute("aria-label", "Evolução de " + sel.selectedOptions[0].textContent);
   const add = (tag, attrs, text) => { const n = document.createElementNS(ns, tag); for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v); if (text != null) n.textContent = text; svg.append(n); return n; };
   for (const v of [y0 + (y1 - y0) * 0.25, y0 + (y1 - y0) * 0.75]) { add("line", {x1: L, x2: W - R, y1: Y(v), y2: Y(v), class: "tm-as-grid-line"}); add("text", {x: L - 6, y: Y(v) + 4, "text-anchor": "end", class: "tm-as-axis"}, num(v)); }
   if (pts.length > 1) add("polyline", {points: pts.map((x, i) => X(i) + "," + Y(x.v)).join(" "), class: "tm-as-line"});
   pts.forEach((x, i) => {
    const cat = key === "sum8" && p.kind === "athlete" ? skinfoldCategory(x.v, p.cutoffs) : null;
    const dot = add("circle", {cx: X(i), cy: Y(x.v), r: 5, class: "tm-as-point" + (x.a.status !== "published" ? " is-draft" : "")});
    if (cat) dot.style.fill = cat.color;
    const tip = document.createElementNS(ns, "title"); tip.textContent = dateLabel(x.a.assessed_on) + " · " + num(x.v) + (unit ? " " + unit : "") + (x.a.status !== "published" ? " (rascunho)" : ""); dot.append(tip);
    if (pts.length <= 8 || i === 0 || i === pts.length - 1) add("text", {x: X(i), y: H - 10, "text-anchor": "middle", class: "tm-as-axis"}, dateLabel(x.a.assessed_on).split(" ").slice(0, 2).join(" "));
   });
   plot.append(svg);
  };
  sel.addEventListener("change", draw);
  requestAnimationFrame(draw); // depois de montado, para usar a largura real
  window.addEventListener("resize", () => { if (plot.isConnected) draw(); });
  return card;
 }

 /* ---------- janela de avaliação (nova ou editar) ---------- */
 async function openForm(record, key) {
  say("");
  dialog.replaceChildren();
  const top = el("div", "tm-as-dialog-head");
  top.append(el("h3", "", record ? "Editar avaliação" : "Nova avaliação"), button("tm-as-close", "×", () => close()));
  dialog.append(top);
  let dirty = false;
  const close = () => { if (dirty && !confirm("Fechar sem guardar? As alterações perdem-se.")) return; dialog.close(); };
  dialog.onkeydown = e => { if (e.key === "Escape") { e.preventDefault(); close(); } };
  const content = el("div", "tm-as-form");
  dialog.append(content);
  if (!dialog.open) dialog.showModal();
  if (!key) {
   // Escolher a pessoa: jogadores e clientes na mesma pesquisa.
   const pick = el("div", "tm-as-pick");
   const input = el("input", "tm-as-search"); input.type = "search"; input.placeholder = "Pesquisar jogador ou cliente"; input.autocomplete = "off";
   input.setAttribute("aria-label", "Pessoa da avaliação");
   const results = el("div", "tm-as-pick-list"); results.setAttribute("role", "listbox");
   let t = null;
   const find = async () => {
    const r = await api("/people?q=" + encodeURIComponent(input.value.trim()));
    results.replaceChildren();
    for (const person of r.people) {
     const b = button("tm-as-pick-item", "", () => openForm(null, person.key));
     b.setAttribute("role", "option");
     b.append(el("span", "tm-as-avatar is-small", initials(person.name)), el("strong", "", person.name), el("span", "tm-as-muted", kindLabel(person.kind)));
     results.append(b);
    }
    if (!r.people.length) results.append(el("p", "tm-as-muted", "Ninguém encontrado."));
   };
   input.addEventListener("input", () => { clearTimeout(t); t = setTimeout(() => find().catch(e => say(message(e), true)), 200); });
   pick.append(input, results); content.append(pick);
   find().catch(e => say(message(e), true)); input.focus();
   return;
  }
  const view = current && current.key === key ? current.view : await api("/person?key=" + encodeURIComponent(key));
  const p = view.person;
  const list = view.assessments;
  const m = {...((record && record.measures) || {})};
  if (!record && !m.height_cm && p.height_cm) m.height_cm = p.height_cm;
  let equation = (record && record.equation) || p.default_equation, assessedOn = (record && record.assessed_on) || new Date().toISOString().slice(0, 10);
  const prevOf = () => list.filter(a => a.assessed_on < assessedOn && (!record || a.id !== record.id)).at(-1) || null;
  const fromConsult = record && record.source === "consult";
  const sub = el("p", "tm-as-muted", p.name + " · " + kindLabel(p.kind) + (fromConsult ? " · registada numa consulta" : ""));
  content.append(sub);
  const notice = el("p", "tm-as-notice"); content.append(notice);
  const line = el("div", "tm-as-form-top");
  const dl = el("label", "tm-as-field"); dl.append(el("span", "tm-as-muted", "Data"));
  const dateInput = el("input", "tm-as-date-input"); dateInput.type = "date"; dateInput.value = assessedOn; dateInput.disabled = fromConsult;
  dateInput.addEventListener("change", () => { assessedOn = dateInput.value; dirty = true; drawRegister(); schedule(); });
  dl.append(dateInput);
  const el2 = el("label", "tm-as-field"); el2.append(el("span", "tm-as-muted", "Equação da % MG"));
  const eqSel = el("select", "tm-as-select");
  for (const e of view.equations) { const o = el("option", "", e.available ? e.label : e.label + " · " + e.reason); o.value = e.key; o.disabled = !e.available; eqSel.append(o); }
  eqSel.value = equation; eqSel.addEventListener("change", () => { equation = eqSel.value; dirty = true; schedule(); });
  el2.append(eqSel);
  line.append(dl, el2); content.append(line);
  // Pontos médios do braço e da coxa: medem-se uma vez e ficam na ficha.
  let points = null;
  if (!(p.arm_point_cm && p.thigh_point_cm)) {
   const pts = el("section", "tm-as-card tm-as-points");
   pts.append(el("h4", "", "Pontos de medição"), el("p", "tm-as-muted", "Medem-se na 1.ª avaliação e ficam na ficha."));
   const row = el("div", "tm-as-points-row");
   for (const [k, label] of [["arm_point_cm", "Distância acrómio–olecrânio"], ["thigh_point_cm", "Distância da coxa (prega inguinal–rótula)"]]) {
    const box = el("label", "tm-as-field"); box.append(el("span", "tm-as-muted", label));
    const inp = el("input", "tm-as-num-input"); inp.inputMode = "decimal";
    const out = el("strong", "", "Ponto médio: —");
    inp.addEventListener("input", () => {
     const v = Number(inp.value.replace(",", ".").trim());
     if (!inp.value.trim() || !Number.isFinite(v) || v <= 0) { out.textContent = "Ponto médio: —"; return; }
     const mid = Math.round(v / 2 * 10) / 10; out.textContent = "Ponto médio: " + num(mid) + " cm";
     points = {...(points || {}), [k]: mid}; dirty = true;
    });
    const l2 = el("div", "tm-as-point-line"); l2.append(inp, el("span", "tm-as-muted", "cm"));
    box.append(l2, out); row.append(box);
   }
   pts.append(row); content.append(pts);
  }
  const grid = el("div", "tm-as-grid");
  const reg = el("section", "tm-as-card tm-as-register");
  const side = el("div", "tm-as-stack");
  const results = el("div", "");
  grid.append(reg, side); content.append(grid, results);
  function drawRegister() {
   reg.replaceChildren(el("h4", "", "Registo"));
   const prev = prevOf(), before = prev ? prev.measures : {};
   for (const [group, title] of [["basics", "Básicos"], ["skinfolds", "Pregas"], ["girths", "Perímetros"], ["girthsLeft", "Perímetros · lado esquerdo"]]) {
    const gh = el("div", "tm-as-reg-head"); gh.append(el("strong", "", title), el("span", "tm-as-muted", prev ? "última · " + dateLabel(prev.assessed_on) : "última"));
    reg.append(gh);
    for (const [k, label, unit] of FIELDS[group]) {
     const row = el("label", "tm-as-reg-row");
     row.append(el("span", "", label + (group === "skinfolds" ? " *" : "")));
     const inp = el("input", "tm-as-num-input"); inp.inputMode = "decimal"; inp.value = num(m[k]); inp.disabled = fromConsult && record.session_closed;
     inp.setAttribute("aria-label", label + " (" + unit + ")");
     inp.addEventListener("input", () => {
      const raw = inp.value.replace(",", ".").trim(), v = raw === "" ? null : Number(raw);
      inp.classList.toggle("is-invalid", raw !== "" && !Number.isFinite(v));
      if (raw === "") delete m[k]; else if (Number.isFinite(v)) m[k] = v; else return;
      dirty = true; schedule();
     });
     row.append(inp, el("span", "tm-as-muted", unit), el("span", "tm-as-muted tm-as-last", num(before[k])));
     reg.append(row);
    }
   }
  }
  let timer = null, lastPreview = record || null;
  function drawPreview(a) {
   const prev = prevOf();
   side.replaceChildren(...figures(p, m, a ? a.results : null, prev ? prev.measures : {}));
   results.replaceChildren();
   if (a) results.append(resultCards(a.results, prev && prev.results, m, prev ? prev.measures : {}));
   const r = a && a.results, names = {sex: "sexo", birth_date: "data de nascimento", height_cm: "altura"};
   notice.textContent = r && r.missing.length ? "Para os cálculos falta: " + r.missing.map(x => names[x] || x).join(", ") + "."
    : r && r.equation_blocked ? "A equação escolhida não se aplica (" + r.equation_blocked + "). Escolhe outra." : "";
   publish.disabled = FIELDS.skinfolds.some(([k]) => !m[k]);
   publish.title = publish.disabled ? "Para publicar são precisas as 8 pregas." : "";
  }
  function schedule() {
   clearTimeout(timer);
   drawPreview(lastPreview);
   timer = setTimeout(async () => {
    try { lastPreview = (await api("/preview", "POST", {person: key, measures: m, equation, assessed_on: assessedOn})).assessment; drawPreview(lastPreview); }
    catch (e) { notice.textContent = message(e); }
   }, 400);
  }
  const actions = el("div", "tm-as-dialog-actions");
  const save = async status => {
   const payload = {measures: m, equation, status, points: points || undefined};
   if (!fromConsult) payload.assessed_on = assessedOn;
   try {
    const r = record ? await api("/" + record.id, "PUT", {...payload, version: record.version}) : await api("", "POST", {...payload, person: key});
    dirty = false; dialog.close();
    say(status === "published" ? "Avaliação publicada." : "Rascunho guardado.");
    await openPerson(key, r.assessment.id); await loadReview();
   } catch (e) { notice.textContent = message(e); }
  };
  const draft = button("tm-as-ghost", "Guardar rascunho", () => save("draft"));
  const publish = button("tm-as-primary", "Publicar", () => save("published"));
  actions.append(button("tm-as-ghost", "Cancelar", () => close()), draft, publish);
  content.append(actions);
  drawRegister(); drawPreview(lastPreview);
  if (!record) schedule();
 }

 /* ---------- entrada pela navegação ---------- */
 async function open(opts = {}) {
  say("");
  loadReview().catch(() => {});
  try {
   if (opts.athleteId) await openPerson("a:" + opts.athleteId);
   else if (opts.key) await openPerson(opts.key);
   else await showList(1);
  } catch (e) { say("Não foi possível carregar: " + message(e), true); }
 }
 window.TmAssessments = {open};
})();
