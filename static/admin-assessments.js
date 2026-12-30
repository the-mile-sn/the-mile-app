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
  person_not_found: "Pessoa não encontrada.", invalid_date: "Data inválida: confirma o dia, o mês e o ano."};
 const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = String(text); return n; };
 const button = (cls, text, onClick) => { const b = el("button", cls, text); b.type = "button"; if (onClick) b.addEventListener("click", onClick); return b; };
 const dateLabel = iso => { if (!iso) return ""; const [y, m, d] = iso.split("-"); return Number(d) + " " + MONTHS[Number(m) - 1] + " " + y; };
 const initials = name => String(name || "").trim().split(/\s+/).filter(Boolean).slice(0, 2).map(w => w[0]).join("").toLocaleUpperCase("pt-PT") || "—";
 const message = e => ERRORS[e.message] || e.message;
 // Tipo de cliente (16/12/2026): Acompanhamento ou Consulta (antes dizia «Jogador» para todos com perfil).
 const kindLabel = p => p && p.service ? (p.service === "consulta" ? "Consulta" : "Acompanhamento") : (p && p.kind === "athlete" ? "Acompanhamento" : "Consulta");
 const api = (path, method, body) => request(API + path, method ? {method, body: body ? JSON.stringify(body) : undefined} : {});

 page.replaceChildren();
 const root = el("div", "tm-as");
 const head = el("header", "tm-as-head");
 head.append(el("h2", "", "Avaliações"));
 const tools = el("div", "tm-as-tools");
 const search = el("input", "tm-as-search"); search.type = "search"; search.placeholder = "Pesquisar cliente"; search.autocomplete = "off";
 search.setAttribute("aria-label", "Pesquisar avaliações por cliente");
 // Um só «+ Nova avaliação»: na ficha de uma pessoa abre já para essa pessoa.
 tools.append(search, button("tm-action-new tm-as-new", "+ Nova avaliação", () => openForm(null, current ? current.key : null)));
 head.append(tools);
 const banner = el("div", "tm-as-banner"); banner.hidden = true;
 const body = el("div", "tm-as-body");
 const feedback = el("p", "tm-as-feedback"); feedback.setAttribute("role", "status");
 const dialog = el("dialog", "tm-as-dialog"); dialog.setAttribute("aria-label", "Avaliação");
 const reviewDialog = el("dialog", "tm-as-dialog tm-as-review-dialog"); reviewDialog.setAttribute("aria-label", "Rever recálculo do histórico");
 root.append(head, banner, body, feedback, dialog, reviewDialog);
 page.append(root);

 let listPage = 1, query = "", searchTimer = null, current = null; // current = {key, view, selected}
 // Filtros dos topos da tabela (19/12/2026), como num Excel: data, nome, tipo e estado.
 const filters = {from: "", to: "", people: new Set(), types: new Set(), status: new Set(), sort: "date_desc"};
 let knownPeople = [];
 const filterQuery = () => {
  const q = [];
  if (filters.from) q.push("from=" + filters.from);
  if (filters.to) q.push("to=" + filters.to);
  for (const k of ["people", "types", "status"]) if (filters[k].size) q.push(k + "=" + encodeURIComponent([...filters[k]].join(",")));
  if (filters.sort !== "date_desc") q.push("sort=" + filters.sort);
  return q.length ? "&" + q.join("&") : "";
 };
 const isFiltered = col => col === "date" ? !!(filters.from || filters.to || filters.sort === "date_asc")
  : col === "name" ? !!(filters.people.size || filters.sort.startsWith("name")) : filters[col].size > 0;
 // Ficha aberta dentro de outra área (ex.: Equipas): a mesma ficha, só muda o regresso.
 let embed = null; // {mount, backLabel, onBack, team}
 const say = (text, error) => { feedback.textContent = text || ""; feedback.classList.toggle("is-error", !!error); };

 /* ---------- lista ---------- */
 async function showList(p = listPage) {
  current = null; listPage = p; say(""); root.classList.remove("is-person");
  document.dispatchEvent(new Event("tm:assessment-view-changed"));
  // 30/12/2026: enquanto a lista não chega, o aviso de carregamento comum; se falhar, «Tentar de novo».
  if (!body.firstChild || body.querySelector(":scope>.tm-load-error")) body.replaceChildren(el("p", "tm-loading", "A carregar avaliações…"));
  let data;
  try { data = await api("?page=" + p + "&q=" + encodeURIComponent(query) + filterQuery()); }
  catch (e) {
   if (!body.querySelector(":scope>.tm-loading")) throw e;
   const box = el("div", "tm-load-error"); box.append(el("span", "", "Não foi possível carregar as avaliações."), button("tm-load-retry", "Tentar de novo", () => showList(p).catch(err => say(message(err), true))));
   body.replaceChildren(box); return;
  }
  knownPeople = data.people || knownPeople;
  body.replaceChildren();
  const card = el("section", "tm-as-card");
  const anyFilter = ["date", "name", "types", "status"].some(isFiltered);
  if (!data.items.length && !anyFilter) { card.append(el("p", "tm-as-muted", query ? "Sem avaliações para esta pesquisa." : "Ainda não há avaliações registadas.")); body.append(card); return; }
  if (anyFilter) {
   const bar = el("div", "tm-as-filter-bar");
   bar.append(el("span", "tm-as-muted", data.total + (data.total === 1 ? " avaliação" : " avaliações")), button("tm-as-clear-filters", "Limpar filtros", clearFilters));
   card.append(bar);
  }
  const scroll = el("div", "tm-as-table-scroll");
  const table = el("table", "tm-as-table");
  // Todas as medidas da avaliação: resultados primeiro, depois as medições diretas.
  // Unidades só no cabeçalho, entre parênteses; nas células, só o número.
  const val = v => v == null || v === "" ? "—" : num(v);
  const cols = [
   ["Peso (kg)", it => val(it.weight_kg)],
   ["Altura (cm)", it => it.height_cm == null ? "—" : num(it.height_cm) + (it.height_from === "profile" ? "*" : it.height_from === "previous" ? "†" : "")],
   ["IMC (kg/m²)", it => val(it.bmi)], ["Σ 8 pregas (mm)", it => val(it.sum8)],
   ["MG (%)", it => val(it.fat_pct)], ["Massa gorda (kg)", it => val(it.fat_kg)],
   ["Massa muscular (kg)", it => val(it.muscle_kg)], ["IMM (kg/m²)", it => val(it.smi)],
   ["Σ perímetros (cm)", it => val(it.girth_sum)],
   ...FIELDS.skinfolds.map(([k, l, u]) => [l + " (" + u + ")", it => val(it.measures[k])]),
   ...[...FIELDS.girths, ...FIELDS.girthsLeft].map(([k, l, u]) => [l + " (" + u + ")", it => val(it.measures[k])]),
  ];
  const thead = el("thead"); const hr = el("tr");
  for (const [col, h] of [["date", "Data"], ["name", "Nome"], ["types", "Tipo"], ["status", "Estado"]]) {
   const th = el("th", "tm-as-sticky-col");
   const b = button("tm-as-th-filter" + (isFiltered(col) ? " is-on" : ""), h, e => openFilter(col, e.currentTarget));
   b.setAttribute("aria-haspopup", "dialog"); b.setAttribute("aria-label", "Filtrar por " + h.toLowerCase());
   b.insertAdjacentHTML("beforeend", '<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M6.5 9.5 12 15l5.5-5.5"/></svg>');
   th.append(b); hr.append(th);
  }
  for (const [h] of cols) hr.append(el("th", "tm-as-num", h));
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
   tr.append(el("td", "tm-as-date", dateLabel(it.assessed_on)), name, el("td", "tm-as-muted", kindLabel(it)), state);
   for (const [, get] of cols) tr.append(el("td", "tm-as-num", get(it)));
   tb.append(tr);
  }
  table.append(tb); scroll.append(table); card.append(scroll);
  // A 2.ª coluna fixa começa exatamente onde acaba a 1.ª (a largura da data varia),
  // para não ficar uma fresta por onde se vê o conteúdo ao deslizar.
  const pinSecond = () => { const first = hr.firstElementChild; if (first) table.style.setProperty("--tm-as-col2-left", first.getBoundingClientRect().width + "px"); };
  requestAnimationFrame(pinSecond);
  if (window.ResizeObserver) new ResizeObserver(pinSecond).observe(hr.firstElementChild);
  if (!data.items.length) card.append(el("p", "tm-as-muted tm-as-empty-filter", "Sem avaliações com estes filtros."));
  card.append(el("p", "tm-as-muted tm-as-footnote", "Altura: * da ficha (altura inicial) · † da última avaliação com altura medida."));
  if (data.pages > 1) {
   const pager = el("div", "tm-as-pager");
   const prev = button("tm-as-ghost", "‹", () => showList(p - 1).catch(e => say(message(e), true))); prev.disabled = p <= 1; prev.setAttribute("aria-label", "Página anterior");
   const next = button("tm-as-ghost", "›", () => showList(p + 1).catch(e => say(message(e), true))); next.disabled = p >= data.pages; next.setAttribute("aria-label", "Página seguinte");
   pager.append(prev, el("span", "tm-as-muted", "Página " + p + " de " + data.pages + " · " + data.total + " avaliações"), next);
   card.append(pager);
  }
  body.append(card);
 }
 const clearFilters = () => {
  Object.assign(filters, {from: "", to: "", sort: "date_desc"}); filters.people.clear(); filters.types.clear(); filters.status.clear();
  showList(1).catch(e => say(message(e), true));
 };

 let pop = null;
 const closeFilter = () => { if (pop) { pop.remove(); pop = null; document.removeEventListener("pointerdown", outside, true); } };
 const outside = e => { if (pop && !pop.contains(e.target) && !e.target.closest(".tm-as-th-filter")) closeFilter(); };
 function openFilter(col, anchorBtn) {
  const same = pop && pop.dataset.col === col; closeFilter(); if (same) return;
  pop = el("div", "tm-as-filter-pop"); pop.dataset.col = col; pop.setAttribute("role", "dialog");
  const draft = {from: filters.from, to: filters.to, sort: filters.sort, set: new Set(col === "name" ? filters.people : col === "date" ? [] : filters[col])};
  const seg = (options) => {
   const row = el("div", "tm-as-filter-seg");
   for (const [value, label] of options) {
    const b = button("", label, () => { draft.sort = draft.sort === value ? "date_desc" : value; paint(); });
    b.setAttribute("aria-pressed", String(draft.sort === value)); row.append(b);
   }
   return row;
  };
  const check = (label, on, toggle) => { const b = button("tm-as-filter-check", label, toggle); b.setAttribute("aria-pressed", String(on)); b.prepend(el("i", "")); return b; };
  let term = "";
  function paint() {
   const keepFocus = document.activeElement && document.activeElement.classList.contains("tm-as-filter-search");
   pop.replaceChildren();
   if (col === "date") {
    pop.append(el("p", "tm-as-filter-cap", "Ordenar"), seg([["date_desc", "Mais recentes"], ["date_asc", "Mais antigas"]]), el("p", "tm-as-filter-cap", "Período"));
    const range = el("div", "tm-as-filter-range");
    for (const [k, l] of [["from", "De"], ["to", "Até"]]) {
     const f = el("label", "tm-as-filter-date"); f.append(el("span", "", l));
     const i = el("input"); i.type = "date"; i.value = draft[k]; i.addEventListener("change", () => { draft[k] = i.value; }); f.append(i); range.append(f);
    }
    pop.append(range);
   } else {
    let values;
    if (col === "name") {
     pop.append(el("p", "tm-as-filter-cap", "Ordenar"), seg([["name_asc", "A–Z"], ["name_desc", "Z–A"]]));
     const input = el("input", "tm-as-filter-search"); input.type = "search"; input.placeholder = "Pesquisar nome"; input.value = term; input.autocomplete = "off";
     input.addEventListener("input", () => { term = input.value; paint(); });
     pop.append(input);
     const t = term.trim().toLocaleLowerCase("pt-PT");
     values = knownPeople.filter(p => !t || p.name.toLocaleLowerCase("pt-PT").includes(t)).map(p => [p.key, p.name]);
    } else values = col === "types" ? [["acompanhamento", "Acompanhamento"], ["consulta", "Consulta"]] : [["published", "Publicada"], ["draft", "Rascunho"]];
    const list = el("div", "tm-as-filter-list");
    const all = !draft.set.size;
    list.append(check("Todos", all, () => { draft.set.clear(); paint(); }));
    for (const [v, l] of values) list.append(check(l, draft.set.has(v), () => { draft.set.has(v) ? draft.set.delete(v) : draft.set.add(v); paint(); }));
    if (!values.length) list.append(el("p", "tm-as-muted", "Sem resultados"));
    pop.append(list);
    if (keepFocus) { const i = pop.querySelector(".tm-as-filter-search"); i.focus(); i.setSelectionRange(i.value.length, i.value.length); }
   }
   const foot = el("div", "tm-as-filter-foot");
   foot.append(button("tm-as-filter-reset", "Limpar", () => {
    if (col === "date") { draft.from = draft.to = ""; if (draft.sort.startsWith("date")) draft.sort = "date_desc"; }
    else { draft.set.clear(); if (col === "name" && draft.sort.startsWith("name")) draft.sort = "date_desc"; }
    paint();
   }), button("tm-as-filter-apply", "Aplicar", () => {
    if (col === "date") { if (draft.from && draft.to && draft.from > draft.to) [draft.from, draft.to] = [draft.to, draft.from]; filters.from = draft.from; filters.to = draft.to; }
    else filters[col === "name" ? "people" : col] = new Set(draft.set);
    if (col === "date" || col === "name") filters.sort = draft.sort;
    closeFilter(); showList(1).catch(e => say(message(e), true));
   }));
   pop.append(foot);
  }
  paint();
  document.body.append(pop);
  const r = anchorBtn.getBoundingClientRect(), w = pop.offsetWidth;
  if (window.innerWidth > 640) {
   pop.style.left = Math.max(8, Math.min(window.innerWidth - w - 8, r.left)) + "px";
   pop.style.top = Math.min(r.bottom + 8, window.innerHeight - pop.offsetHeight - 8) + "px";
  }
  document.addEventListener("pointerdown", outside, true);
  (pop.querySelector(".tm-as-filter-search") || pop.querySelector("[aria-pressed=true]") || pop.querySelector("button"))?.focus();
 }
 document.addEventListener("keydown", e => { if (e.key === "Escape" && pop) closeFilter(); });

 // Pesquisa com sugestões (27/12/2026): escrever parte do nome mostra as pessoas por baixo; escolher abre a ficha.
 if (window.tmSuggest) window.tmSuggest(search, {label: "Pessoas", remote: true, items: q => api("/people?q=" + encodeURIComponent(q)).then(r => (r.people || []).map(p => ({label: p.name, key: p.key, meta: kindLabel(p)}))),
  pick: it => openPerson(it.key).catch(e => say(message(e), true))});
 search.addEventListener("input", () => {
  clearTimeout(searchTimer);
  searchTimer = setTimeout(() => { query = search.value.trim(); showList(1).catch(e => say(message(e), true)); }, 250);
 });

 /* ---------- revisão do recálculo do histórico (some depois de aplicada) ---------- */
 let staffView = false;   // conta de nutricionista: o recálculo do histórico é só para administradores
 async function loadReview() {
  if (staffView) return;
  let r;
  try { r = await api("/review"); } catch (e) { if (e.message === "forbidden") { staffView = true; banner.hidden = true; return; } throw e; }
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
  // Dentro de uma equipa: cores com os pontos de corte da equipa para a posição (se os tiver).
  const team = embed && embed.team && embed.team.cutoffsFor ? embed.team.cutoffsFor(view.person) : null;
  if (team) view.person = {...view.person, cutoffs: team.cutoffs, skinfold_colors: true, team_cutoffs: team.label};
  current = {key, view, selected: selectedId || (view.assessments.at(-1) || {}).id};
  drawPerson();
 }
 // Ao trocar entre modo claro e escuro, as cores dos pontos de corte acompanham o tema
 // (exceto com um formulário aberto, para não perder o que está a ser escrito).
 new MutationObserver(() => {
  if (current && current.view && root.classList.contains("is-person") && root.isConnected && !body.querySelector("form, input:not([type=hidden]), textarea")) drawPerson();
 }).observe(document.documentElement, {attributes: true, attributeFilter: ["data-admin-theme"]});
 function drawPerson() {
  const {view} = current, p = view.person, list = view.assessments;
  root.classList.add("is-person"); // na ficha: sem título, pesquisa nem aviso do recálculo
  document.dispatchEvent(new Event("tm:assessment-view-changed"));
  body.replaceChildren();
  // Topo: voltar à lista e nova avaliação desta pessoa.
  const top = el("div", "tm-as-person-top");
  // Fora das Equipas, a seta de cima do backoffice volta a «Todas as avaliações» (uma só seta).
  top.append(embed ? button("tm-as-back", "‹ " + embed.backLabel, () => leaveEmbed()) : el("span"),
   button("tm-action-new tm-as-new", "+ Nova avaliação", () => openForm(null, current.key)));
  body.append(top);
  placeTitleNew();
  const header = el("section", "tm-as-person");
  const who = el("div", "tm-as-person-who");
  const avatar = el("span", "tm-as-avatar", initials(p.name));
  if (p.photo_url) { const img = el("img"); img.src = p.photo_url; img.alt = ""; img.addEventListener("error", () => img.remove()); avatar.append(img); }
  const copy = el("div", "tm-as-person-copy");
  copy.append(el("h3", "", p.name));
  const age = p.birth_date ? Math.floor((Date.now() - new Date(p.birth_date + "T12:00:00Z")) / 31557600000) : null;
  const height = view.latest_height || p.height_cm;
  copy.append(el("p", "tm-as-muted", [p.field_position, age ? age + " anos" : "", height ? num(height) + " cm" : ""].filter(Boolean).join(" · ")));
  who.append(avatar, copy);
  header.append(who);
  body.append(header);
  const missing = [!p.sex && "sexo", !p.birth_date && "data de nascimento", !p.height_cm && !view.latest_height && "altura inicial"].filter(Boolean);
  if (missing.length) body.append(el("p", "tm-as-notice", "Para os cálculos falta na ficha: " + missing.join(", ") + "."));
  if (!list.length) { const c = el("section", "tm-as-card"); c.append(el("p", "tm-as-muted", "Ainda não há avaliações para esta pessoa.")); body.append(c); return; }
  const i = Math.max(0, list.findIndex(a => a.id === current.selected)), a = list[i] || list.at(-1), prev = i > 0 ? list[i - 1] : null;
  // À direita da pessoa: data, estado e ações da avaliação escolhida.
  const side = el("div", "tm-as-person-side");
  const pick = el("span", "tm-as-evo-select tm-as-date-pick");
  const sel = el("select"); sel.setAttribute("aria-label", "Avaliação");
  for (const x of list.slice().reverse()) { const o = el("option", "", dateLabel(x.assessed_on) + (x.status !== "published" ? " · rascunho" : "")); o.value = x.id; sel.append(o); }
  sel.value = a.id; sel.addEventListener("change", () => { current.selected = sel.value; drawPerson(); });
  pick.append(sel);
  const state = el("span", "tm-as-pill" + (a.status === "published" ? " is-on" : ""), a.status === "published" ? "Publicada" : "Rascunho");
  const lead = el("div", "tm-as-selected-lead"); lead.append(pick, state);
  if (a.source === "consult") lead.append(el("span", "tm-as-tag", "Consulta"));
  const acts = el("div", "tm-as-actions");
  acts.append(button("tm-as-ghost", "Editar", () => openForm(a, current.key)));
  acts.append(button("tm-as-ghost", a.status === "published" ? "Passar a rascunho" : "Publicar", async () => {
   try { await api("/" + a.id, "PUT", {version: a.version, status: a.status === "published" ? "draft" : "published"}); await openPerson(current.key, a.id); say(a.status === "published" ? "Passou a rascunho: deixa de aparecer na app." : "Publicada."); }
   catch (e) { say(message(e), true); }
  }));
  const del = button("tm-as-ghost is-danger tm-as-icon-btn", "", async () => {
   if (!confirm("Eliminar a avaliação de " + dateLabel(a.assessed_on) + "? Também sai da app e não pode ser anulado.")) return;
   try { await api("/" + a.id + "/delete", "POST", {}); await openPerson(current.key); say("Avaliação eliminada."); }
   catch (e) { say(message(e), true); }
  });
  del.setAttribute("aria-label", "Eliminar avaliação"); del.title = "Eliminar avaliação";
  del.innerHTML = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/></svg>';
  acts.append(del);
  side.append(lead, el("span", "tm-as-divider"), acts);
  header.append(side);
  if (a.results.equation_blocked) body.append(el("p", "tm-as-notice", "A equação desta avaliação não se aplica a esta pessoa (" + a.results.equation_blocked + "). Edita e escolhe outra."));
  if (a.results.missing_skinfolds.length) body.append(el("p", "tm-as-notice", "Faltam pregas: " + a.results.missing_skinfolds.map(k => SKIN_NAMES[k] || k).join(", ") + "."));
  if (a.results.missing.includes("height_cm")) body.append(el("p", "tm-as-notice", "Sem altura: preenche a altura inicial na ficha ou edita esta avaliação para calcular IMC, massa muscular e IMM."));
  // Cartões como no separador aprovado a 02/12: os 4 principais escolhem as séries do gráfico.
  const eqLabel = (view.equations.find(e => e.key === a.equation) || {}).label || "";
  const chart = evolutionCard(p, list, eqLabel);
  const figs = el("div", "tm-as-figures");
  const drawFigures = () => figs.replaceChildren(...figures(p, a.measures, a.results, prev ? prev.measures : {}, {
   labels: true, // valores ao lado das pregas e marcas D/E
   selected: chart.selected().length === 1 ? chart.selected()[0] : null,
   // Clicar num ponto do boneco mostra essa medida na Evolução.
   onPick: key => { chart.focus(key); chart.node.scrollIntoView({behavior: "smooth", block: "start"}); }}));
  chart.onChange(drawFigures); drawFigures();
  const growth = growthCard(view.growth, a);
  body.append(metricCards(p, a, prev, chart, eqLabel), chart.node, ...(growth ? [growth] : []), otherIndicators(p, a, prev), figs);
 }
 // Sentido clínico definido pela equipa; peso e IMC são contexto (sem cor de evolução).
 const DIRECTIONS = {sum_8: -1, body_fat: -1, muscle_index: 1, muscle_kg: 1, arm_muscle: 1, thigh_muscle: 1, calf_muscle: 1, sum_perimeters: 1};
 function trendOf(key, cur, old) {
  if (cur == null || old == null) return "unknown";
  const d = DIRECTIONS[key] || 0, change = cur - old;
  if (!d) return "context";
  if (Math.abs(change) < 0.0005) return "steady";
  return change * d > 0 ? "favourable" : "unfavourable";
 }
 function metricCard(p, key, a, prev, interactive) {
  const meta = seriesMeta(key), get = meta[3], unit = meta[2];
  const cur = get(a) ?? null, old = prev ? get(prev) ?? null : null;
  const trend = trendOf(key, cur, old);
  const card = el(interactive ? "button" : "div", "tm-as-metric tm-as-trend-" + trend);
  if (interactive) { card.type = "button"; card.dataset.series = key; card.classList.add("is-primary"); }
  if (key === "sum_8" && p.skinfold_colors) {
   const cat = skinfoldCategory(cur, p.cutoffs);
   // 30/12/2026: a categoria passa a etiqueta escrita (com a cor do ponto de corte) em vez de pintar o cartão todo.
   if (cat) { card.classList.add("has-cat"); card.style.setProperty("--tm-skinfold-color", cat.color); card.title = cat.label; }
  }
  card.append(el("small", "", meta[1]));
  card.append(el("strong", "", cur == null ? "—" : fmt(cur) + (unit ? " " + unit : "")));
  let diff;
  if (old == null) diff = cur == null ? "Sem medições" : "Primeira medição";
  else if (cur == null) diff = "Sem medição nesta avaliação"; // não comparar um valor em falta com o anterior
  else { const delta = cur - old, arrow = Math.abs(delta) < 0.0005 ? "→" : delta > 0 ? "↑" : "↓"; diff = arrow + " " + (delta > 0 ? "+" : delta < 0 ? "−" : "") + fmt(Math.abs(delta)) + (unit ? " " + unit : "") + " vs. anterior"; }
  const foot = el("span", "tm-as-metric-foot");
  foot.append(el("em", "", diff));
  if (card.classList.contains("has-cat")) { const c = el("span", "tm-as-cat", card.title.split(" · ")[0]); c.prepend(el("i")); foot.append(c); }
  card.append(foot);
  if (trend === "favourable") card.querySelector("em").title = "Evolução favorável segundo o sentido definido pela equipa";
  if (trend === "unfavourable") card.querySelector("em").title = "Evolução desfavorável segundo o sentido definido pela equipa";
  return card;
 }
 function metricCards(p, a, prev, chart, eqLabel) {
  const grid = el("div", "tm-as-metrics");
  for (const key of PRIMARY) {
   const card = metricCard(p, key, a, prev, true);
   if (key === "body_fat" && eqLabel) {
    // A equação só aparece onde se consulta a gordura corporal.
    const info = el("span", "tm-as-info", "i"); info.title = "Equação: " + eqLabel; info.setAttribute("aria-label", "Equação: " + eqLabel);
    card.querySelector("small").append(info);
   }
   card.addEventListener("click", () => chart.toggle(key));
   grid.append(card);
  }
  const sync = () => grid.querySelectorAll("[data-series]").forEach(c => { c.setAttribute("aria-pressed", String(chart.selected().includes(c.dataset.series))); c.style.setProperty("--series-ink", ink(c.dataset.series)); });
  chart.onChange(sync); sync();
  return grid;
 }
 function otherIndicators(p, a, prev) {
  const box = el("section", "tm-as-more");
  const head = button("tm-as-more-head", "Outros indicadores");
  head.setAttribute("aria-expanded", "false");
  head.insertAdjacentHTML("beforeend", '<svg class="tm-as-chevron" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg>');
  const grid = el("div", "tm-as-metrics"); grid.hidden = true;
  for (const key of ["muscle_kg", "bmi", "arm_muscle", "thigh_muscle", "calf_muscle", "sum_perimeters", "thigh_diff"]) grid.append(metricCard(p, key, a, prev, false));
  head.addEventListener("click", () => { const open = grid.hidden; grid.hidden = !open; head.setAttribute("aria-expanded", String(open)); });
  box.append(head, grid);
  return box;
 }
 function cutoffsLine(p) {
  const wrap = el("div", "tm-as-cutoffs");
  // Cores desligadas para esta pessoa: só a linha para as ligar (ex.: cliente de consulta que é atleta).
  const setColors = async value => {
   try { const r = await api("/person/cutoffs?key=" + encodeURIComponent(current.key), "PUT", {colors: value}); current.view.person = r.person; drawPerson(); }
   catch (e) { say(message(e), true); }
  };
  // Olho: ligar/desligar as cores. Desligado: só «olho cortado · Pontos de corte» (sem texto de explicação).
  const eye = on => { const b = button("tm-as-eye", "", () => setColors(!on)); b.innerHTML = on ? '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/></svg>' : '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 3l18 18"/><path d="M10.6 5.1A10.8 10.8 0 0 1 12 5c6.4 0 10 7 10 7a17.6 17.6 0 0 1-3.2 4.1M6.6 6.6C3.9 8.4 2 12 2 12s3.6 7 10 7a9.9 9.9 0 0 0 5.4-1.6"/><path d="M9.9 9.9a3 3 0 0 0 4.2 4.2"/></svg>';
   b.append(el("span", "", "Pontos de corte")); b.setAttribute("aria-pressed", String(on));
   b.title = on ? "Esconder as cores das pregas" : "Mostrar as cores das pregas"; return b; };
  if (!p.skinfold_colors) {
   const off = el("p", "tm-as-cutoffs-line is-off"); off.append(eye(false)); wrap.append(off);
   return wrap;
  }
  const c = p.cutoffs;
  const line = el("p", "tm-as-cutoffs-line");
  if (p.team_cutoffs) {
   // Pontos de corte da equipa: só se mostram aqui; ajustam-se na Visão geral da equipa.
   line.append(el("span", "tm-as-muted", "Pontos de corte da equipa · " + p.team_cutoffs));
   const scale = el("span", "tm-as-scale");
   for (const [color, text] of [[window.TmBodyFigures.cutColors()[0], "≤ " + num(c.dark_max)], [window.TmBodyFigures.cutColors()[2], "≥ " + num(c.yellow_min)], [window.TmBodyFigures.cutColors()[3], "≥ " + num(c.red_min) + " mm"]]) {
    const s = el("span", "tm-as-scale-item"); const dot = el("i"); dot.style.background = color; s.append(dot, text); scale.append(s);
   }
   line.append(scale); wrap.append(line); return wrap;
  }
  line.append(eye(true));
  const scale = el("span", "tm-as-scale");
  for (const [color, text] of [[window.TmBodyFigures.cutColors()[0], "≤ " + num(c.dark_max)], [window.TmBodyFigures.cutColors()[2], "≥ " + num(c.yellow_min)], [window.TmBodyFigures.cutColors()[3], "≥ " + num(c.red_min) + " mm"]]) {
   const s = el("span", "tm-as-scale-item"); const dot = el("i"); dot.style.background = color; s.append(dot, text); scale.append(s);
  }
  line.append(scale);
  const edit = el("div", "tm-as-cutoffs-edit"); edit.hidden = true;
  const toggle = button("tm-as-link tm-as-cutoffs-toggle", "Editar", () => { edit.hidden = !edit.hidden; toggle.setAttribute("aria-expanded", String(!edit.hidden)); });
  toggle.setAttribute("aria-expanded", "false");
  toggle.insertAdjacentHTML("afterbegin", '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 20h4L19 9l-4-4L4 16z"/></svg>');
  line.append(toggle);
  if (p.cutoffs_custom) line.append(button("tm-as-link", "Repor sugestão", async () => {
   try { const r = await api("/person/cutoffs?key=" + encodeURIComponent(current.key), "PUT", {reset: true}); current.view.person = r.person; drawPerson(); }
   catch (e) { say(message(e), true); }
  }));
  const inputs = {};
  for (const [k, label] of [["dark_max", "Ótimo até"], ["yellow_min", "Aceitável a partir de"], ["red_min", "A melhorar a partir de"]]) {
   const l = el("label", "tm-as-field"); l.append(el("span", "tm-as-muted", label));
   const inp = el("input", "tm-as-num-input"); inp.inputMode = "decimal"; inp.value = num(c[k]); inputs[k] = inp;
   l.append(inp); edit.append(l);
  }
  if (p.skinfold_colors_custom) edit.append(button("tm-as-ghost", "Voltar ao por defeito", () => setColors(null)));
  edit.append(button("tm-as-primary", "Guardar", async () => {
   const cut = {}; for (const [k, inp] of Object.entries(inputs)) cut[k] = Number(inp.value.replace(",", "."));
   try { const r = await api("/person/cutoffs?key=" + encodeURIComponent(current.key), "PUT", {cutoffs: cut}); current.view.person = r.person; drawPerson(); say("Pontos de corte guardados. A app usa estes valores."); }
   catch (e) { say(message(e), true); }
  }));
  wrap.append(line, edit);
  return wrap;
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
 function figures(p, m, r, before, opts) {
  const fig = figureFor(p.sex);
  const sum = r ? r.sum8 : null;
  const cat = p.skinfold_colors ? skinfoldCategory(sum, p.cutoffs) : null;
  const pregas = el("section", "tm-as-card");
  const ph = el("div", "tm-as-section-head"); ph.append(el("h4", "", "Pregas"));
  const foot = el("div", "tm-as-sum");
  foot.append(el("strong", "", "Soma de 8 pregas"));
  const value = el("span", "tm-as-sum-value", sum != null ? num(sum) + " mm" : "—");
  if (cat) { value.style.color = cat.color; value.title = cat.label; }
  foot.append(value);
  const prevSum = FIELDS.skinfolds.every(([k]) => before[k]) ? FIELDS.skinfolds.reduce((t, [k]) => t + before[k], 0) : null;
  if (sum != null && prevSum != null) foot.append(el("small", sum <= prevSum ? "is-good" : "is-up", (sum <= prevSum ? "−" : "+") + num(Math.abs(sum - prevSum))));
  pregas.append(ph, skinfoldMap(fig, m, cat ? cat.color : null, opts), foot, cutoffsLine(p));
  const perim = el("section", "tm-as-card"); const qh = el("div", "tm-as-section-head"); qh.append(el("h4", "", "Perímetros"));
  const gsum = r ? r.girth_sum : null;
  const pfoot = el("div", "tm-as-sum"); pfoot.append(el("strong", "", "Soma de perímetros musculares"), el("span", "tm-as-sum-value", gsum != null ? num(gsum) + " cm" : "—"));
  perim.append(qh, perimeterMap(fig, m, opts), pfoot);
  // Com as duas coxas medidas: diferença entre os perímetros musculares (direita vs. esquerda).
  const cr = (r && r.corrected) || {};
  if (r && r.thigh_diff_pct != null && cr.thigh && cr.thigh_left) {
   const dfoot = el("div", "tm-as-sum tm-as-sum-sub");
   dfoot.append(el("strong", "", "Diferença entre coxas (perímetro muscular)"));
   dfoot.append(el("span", "tm-as-sum-value", num(Math.abs(r.thigh_diff_pct)) + " %"));
   dfoot.append(el("small", "tm-as-muted", "dir. " + num(cr.thigh) + " · esq. " + num(cr.thigh_left) + " cm"));
   dfoot.title = r.thigh_diff_pct > 0 ? "Coxa direita maior" : r.thigh_diff_pct < 0 ? "Coxa esquerda maior" : "Iguais";
   perim.append(dfoot);
  }

  return [pregas, perim];
 }
 // Crescimento (OMS 2007, 5–19 anos; aprovado no canvas a 03/12): só para quem tinha < 19 anos na
 // avaliação escolhida. Recolhível; os cartões escolhem o indicador do gráfico. Os percentis vêm do servidor.
 let growthOpen = false, growthIndicator = "bmi", growthKey = null; // estado por pessoa (fecha ao mudar de pessoa)
 const ageLabel = months => { const y = Math.floor(months / 12), m = Math.floor(months - y * 12); return y + " anos" + (m ? " e " + m + (m === 1 ? " mês" : " meses") : ""); };
 const zLabel = z => "z " + (z > 0 ? "+" : z < 0 ? "−" : "") + num(Math.abs(z));
 const pLabel = pc => "P" + (pc < 1 ? "<1" : pc > 99 ? ">99" : Math.round(pc));
 function growthCard(growth, a) {
  if (!growth) return null;
  if (growthKey !== current.key) { growthKey = current.key; growthOpen = false; growthIndicator = "bmi"; }
  const point = growth.points.find(x => x.id === a.id);
  if (!point || !(point.bmi || point.hfa || point.wfa)) return null; // adulto nesta avaliação (ou fora dos 5–19 anos)
  const order = ["bmi", "hfa", "wfa"];
  const usable = k => growth.indicators[k] && growth.indicators[k].available;
  if (!usable(growthIndicator)) growthIndicator = order.find(usable) || "bmi";
  const box = el("section", "tm-as-more tm-as-growth");
  const head = button("tm-as-more-head tm-as-growth-head", "");
  const titles = el("span", "tm-as-growth-titles");
  titles.append(el("span", "tm-as-growth-title", "Crescimento (OMS)"));
  const summary = order.filter(k => point[k]).map(k => ({bmi: "IMC", hfa: "Altura", wfa: "Peso"}[k] + " " + pLabel(point[k].percentile)));
  titles.append(el("span", "tm-as-muted tm-as-growth-summary", summary.join(" · ") + " · aos " + ageLabel(point.age_months)));
  head.append(titles);
  head.insertAdjacentHTML("beforeend", '<svg class="tm-as-chevron" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg>');
  const panel = el("div", "tm-as-growth-panel");
  const sync = () => { panel.hidden = !growthOpen; head.setAttribute("aria-expanded", String(growthOpen)); };
  head.addEventListener("click", () => { growthOpen = !growthOpen; sync(); if (growthOpen) draw(); });
  panel.append(el("p", "tm-as-muted tm-as-growth-note", "Referência OMS 2007 (5–19 anos) · " + (growth.sex === "F" ? "raparigas" : "rapazes")));
  const cards = el("div", "tm-as-growth-cards"), plot = el("div", "tm-as-growth-plot"), legend = el("div", "tm-as-growth-legend");
  legend.innerHTML = '<span><i class="is-band-in"></i>P15–P85</span><span><i class="is-band-out"></i>P3–P97</span><span><i class="is-median"></i>P50</span><span><i class="is-person"></i>Avaliações</span>';
  panel.append(cards, plot, legend);
  box.append(head, panel);
  function draw() {
   cards.replaceChildren(); plot.replaceChildren();
   for (const k of order) {
    const info = growth.indicators[k], r = point[k];
    const last = [...growth.points].reverse().find(x => x[k] && x.age_months <= point.age_months + 0.01);
    const card = button("tm-as-growth-card", "");
    card.disabled = !usable(k);
    card.setAttribute("aria-pressed", String(k === growthIndicator && !card.disabled));
    card.append(el("small", "", info.label));
    const shown = r || last && last[k];
    card.append(el("strong", "", shown ? num(shown.value) + " " + info.unit : "—"));
    const line = el("span", "tm-as-growth-line");
    if (shown) { const pill = el("span", "tm-as-pill tm-as-level-" + shown.level, pLabel(shown.percentile)); line.append(pill, el("span", "tm-as-muted", zLabel(shown.z))); }
    else line.append(el("span", "tm-as-pill", k === "wfa" ? "Só até aos 10 anos" : "Sem medição"));
    card.append(line);
    const note = !shown ? (k === "wfa" ? "A OMS só tem peso para a idade até aos 10 anos; usa o IMC." : "Falta a medição nesta avaliação.")
     : r ? shown.label : "Última leitura aos " + ageLabel(last.age_months) + " (a OMS só tem peso para a idade até aos 10 anos).";
    card.append(el("span", "tm-as-muted tm-as-growth-cardnote", note));
    card.addEventListener("click", () => { growthIndicator = k; draw(); });
    cards.append(card);
   }
   plot.append(growthChart(growth, growthIndicator, point.id));
  }
  sync(); if (growthOpen) draw();
  return box;
 }
 function growthChart(growth, k, selectedId) {
  const info = growth.indicators[k], curves = info.curves, pts = growth.points.filter(x => x[k]);
  if (!curves.length || !pts.length) return el("p", "tm-as-muted", "Sem avaliações dentro da idade da referência da OMS para este indicador.");
  const W = 1100, H = 350, L = 56, R = 1060, T = 34, B = 306;
  const lo = curves[0].month, hi = curves.at(-1).month;
  const vals = curves.flatMap(c => [c.p3, c.p97]).concat(pts.map(x => x[k].value));
  const vmin = Math.floor(Math.min(...vals)), vmax = Math.ceil(Math.max(...vals));
  const x = m => L + (R - L) * (m - lo) / Math.max(1, hi - lo), y = v => B - (B - T) * (v - vmin) / Math.max(1, vmax - vmin);
  const svg = svgNode("svg", {viewBox: "0 0 " + W + " " + (H + 18), class: "tm-as-growth-svg", role: "img", "aria-label": info.label});
  const band = (a, b, cls) => svg.append(svgNode("polygon", {class: cls, points: curves.map(c => x(c.month) + "," + y(c[a])).concat(curves.slice().reverse().map(c => x(c.month) + "," + y(c[b]))).join(" ")}));
  band("p3", "p97", "tm-as-growth-band-out"); band("p15", "p85", "tm-as-growth-band-in");
  const step = Math.max(1, Math.round((vmax - vmin) / 6));
  for (let v = vmin; v <= vmax; v += step) { svg.append(svgNode("line", {x1: L, x2: R, y1: y(v), y2: y(v), class: "tm-as-growth-grid"})); svg.append(svgNode("text", {x: L - 10, y: y(v) + 4, "text-anchor": "end", class: "tm-as-growth-axis"}, num(v))); }
  for (let yr = Math.ceil(lo / 12); yr * 12 <= hi; yr++) { svg.append(svgNode("line", {x1: x(yr * 12), x2: x(yr * 12), y1: T, y2: B, class: "tm-as-growth-grid"})); svg.append(svgNode("text", {x: x(yr * 12), y: B + 18, "text-anchor": "middle", class: "tm-as-growth-axis"}, yr)); }
  svg.append(svgNode("text", {x: R, y: B + 34, "text-anchor": "end", class: "tm-as-growth-axis"}, "idade (anos)"));
  svg.append(svgNode("text", {x: L - 10, y: T - 18, "text-anchor": "end", class: "tm-as-growth-axis"}, info.unit));
  for (const pc of [3, 15, 50, 85, 97]) {
   svg.append(svgNode("polyline", {points: curves.map(c => x(c.month) + "," + y(c["p" + pc])).join(" "), class: pc === 50 ? "tm-as-growth-median" : "tm-as-growth-pline"}));
   const lastC = curves.at(-1); svg.append(svgNode("text", {x: x(lastC.month) + 6, y: y(lastC["p" + pc]) + 4, class: "tm-as-growth-plabel"}, "P" + pc));
  }
  svg.append(svgNode("polyline", {points: pts.map(p => x(p.age_months) + "," + y(p[k].value)).join(" "), class: "tm-as-growth-path"}));
  // Etiqueta ao passar o rato / focar / tocar num ponto: idade · valor · percentil · z.
  const tip = svgNode("g", {class: "tm-as-growth-tip", "pointer-events": "none"}); tip.style.display = "none";
  const tipBox = svgNode("rect", {rx: 8, height: 44}), tipLine1 = svgNode("text", {}), tipLine2 = svgNode("text", {});
  tip.append(tipBox, tipLine1, tipLine2);
  const showTip = (p, cx, cy) => {
   tipLine1.textContent = ageLabel(p.age_months) + " · " + num(p[k].value) + " " + info.unit;
   tipLine2.textContent = pLabel(p[k].percentile) + " · " + zLabel(p[k].z) + " · " + p[k].label;
   const w = Math.max(tipLine1.textContent.length, tipLine2.textContent.length) * 6.6 + 24;
   const tx = Math.max(L, Math.min(R - w, cx - w / 2)), ty = cy - 58 < 4 ? cy + 14 : cy - 58;
   tipBox.setAttribute("x", tx); tipBox.setAttribute("y", ty); tipBox.setAttribute("width", w);
   tipLine1.setAttribute("x", tx + 12); tipLine1.setAttribute("y", ty + 18);
   tipLine2.setAttribute("x", tx + 12); tipLine2.setAttribute("y", ty + 35);
   tip.style.display = "";
  };
  // Clicar num ponto fixa a etiqueta (o ponto fica marcado); clicar de novo nele ou fora larga.
  // Ao passar o rato por outros pontos mostra esses e, ao sair, volta ao fixado. Nada vem pré-selecionado.
  let pinned = null;
  const dots = new Map();
  const restore = () => { if (pinned) showTip(pinned.p, pinned.cx, pinned.cy); else tip.style.display = "none"; };
  const hideTip = restore;
  const pin = sp => {
   if (pinned) dots.get(pinned)?.classList.remove("is-selected");
   pinned = sp && sp !== pinned ? sp : null;
   if (pinned) dots.get(pinned)?.classList.add("is-selected");
   restore();
  };
  const spots = pts.map(p => ({p, cx: x(p.age_months), cy: y(p[k].value)}));
  for (const sp of spots) {
   const dot = svgNode("circle", {cx: sp.cx, cy: sp.cy, r: 4.5, class: "tm-as-growth-dot", tabindex: 0});
   dot.setAttribute("aria-label", ageLabel(sp.p.age_months) + " · " + num(sp.p[k].value) + " " + info.unit + " · " + pLabel(sp.p[k].percentile) + " · " + zLabel(sp.p[k].z));
   dot.addEventListener("pointerdown", e => e.preventDefault()); // o clique não dá foco (sem o quadrado à volta)
   dot.addEventListener("focus", () => showTip(sp.p, sp.cx, sp.cy)); dot.addEventListener("blur", hideTip);
   dot.addEventListener("keydown", e => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); pin(sp); } });
   dots.set(sp, dot);
   svg.append(dot);
  }
  const nearest = e => {
   const rect = svg.getBoundingClientRect(); if (!rect.width) return null;
   const px = (e.clientX - rect.left) / rect.width * W, py = (e.clientY - rect.top) / rect.height * (H + 18);
   let best = null, bestD = 18;
   for (const sp of spots) { const d = Math.hypot(sp.cx - px, sp.cy - py); if (d < bestD) { best = sp; bestD = d; } }
   return best;
  };
  svg.addEventListener("pointermove", e => { const sp = nearest(e); svg.style.cursor = sp ? "pointer" : ""; if (sp) showTip(sp.p, sp.cx, sp.cy); else restore(); });
  svg.addEventListener("pointerleave", restore);
  svg.addEventListener("click", e => pin(nearest(e)));
  svg.append(tip);
  return svg;
 }
 // Evolução (gráfico aprovado a 02/12 no separador antigo, agora sobre a tabela comum):
 // até 4 séries com escalas próprias, mesmas datas, pontos igualmente espaçados por ordem das avaliações,
 // datas em dia/mês/ano, média opcional, valores com rótulos que não se sobrepõem e detalhe ao passar/tocar.
 const NS = "http://www.w3.org/2000/svg";
 const svgNode = (tag, attrs = {}, text) => { const n = document.createElementNS(NS, tag); for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, String(v)); if (text !== undefined) n.textContent = String(text); return n; };
 const ptDate = iso => /^\d{4}-\d{2}-\d{2}$/.test(iso || "") ? iso.slice(8, 10) + "/" + iso.slice(5, 7) + "/" + iso.slice(0, 4) : iso;
 const PRIMARY = ["weight", "sum_8", "body_fat", "muscle_index"];
 const SERIES = [
  ["weight", "Peso", "kg", a => a.measures.weight_kg], ["sum_8", "Soma de 8 pregas", "mm", a => a.results.sum8],
  ["body_fat", "Gordura corporal", "%", a => a.results.fat_pct], ["muscle_index", "Índice de massa muscular", "kg/m²", a => a.results.smi],
  ["muscle_kg", "Massa muscular", "kg", a => a.results.muscle_kg], ["bmi", "IMC", "", a => a.results.bmi],
  ["arm_muscle", "Músculo do braço", "cm", a => (a.results.corrected || {}).arm], ["thigh_muscle", "Músculo da coxa", "cm", a => (a.results.corrected || {}).thigh],
  ["calf_muscle", "Músculo do gémeo", "cm", a => (a.results.corrected || {}).calf], ["sum_perimeters", "Soma de perímetros", "cm", a => a.results.girth_sum],
  ["thigh_diff", "Diferença entre coxas", "%", a => a.results.thigh_diff_pct],
  ...FIELDS.skinfolds.map(([k, l, u]) => [k, l, u, a => a.measures[k]]),
  ...[...FIELDS.girths, ...FIELDS.girthsLeft].map(([k, l, u]) => [k, l, u, a => a.measures[k]]),
 ];
 const seriesMeta = key => SERIES.find(m => m[0] === key);
 const PALETTE = {weight: ["#F5F5F7", "#1C2633"], sum_8: ["#A5AAB5", "#596675"], body_fat: ["#8DAFC6", "#42647A"], muscle_index: ["#CCD5E1", "#526477"]};
 const DASH = {weight: "none", sum_8: "none", body_fat: "7 4", muscle_index: "2 4"};
 const TEAM_METRIC = {weight: "weight", sum_8: "sum_8", body_fat: "body_fat", muscle_index: "smi"};
 const ink = key => { const pair = PALETTE[key] || ["#9BD8EB", "#226D88"]; return document.documentElement.dataset.adminTheme === "light" ? pair[1] : pair[0]; };
 const fmt = v => v == null ? "—" : Number(v).toLocaleString("pt-PT", {maximumFractionDigits: 2});
 function niceAxis(values) {
  const lo = Math.min(...values), hi = Math.max(...values), span = Math.max(hi - lo, Math.abs(hi) * .015, .02), rawLo = Math.max(0, lo - span * .08), rawHi = hi + span * .08;
  const raw = (rawHi - rawLo) / 4, p10 = 10 ** Math.floor(Math.log10(raw));
  for (const step of [1, 2, 2.5, 5, 10, 20].map(n => n * p10)) { const min = Math.floor(rawLo / step) * step; if (min + 4 * step >= rawHi - 1e-10) return {min, max: min + 4 * step, step}; }
  return {min: rawLo, max: rawHi, step: (rawHi - rawLo) / 4};
 }
 function evolutionCard(p, list, eqLabel) {
  const visual = el("section", "tm-as-card tm-as-evo");
  const head = el("div", "tm-as-evo-head"); head.append(el("h4", "", "Evolução"));
  const controls = el("div", "tm-as-evo-controls");
  const range = el("select"); range.setAttribute("aria-label", "Intervalo de avaliações");
  for (const [v, l] of [["all", "Todas"], ["5", "Últimas 5"], ["8", "Últimas 8"], ["10", "Últimas 10"]]) { const o = el("option", "", l); o.value = v; range.append(o); }
  const extra = el("select"); extra.setAttribute("aria-label", "Outras métricas");
  const none = el("option", "", "Outras métricas"); none.value = ""; extra.append(none);
  for (const [k, l] of SERIES.filter(m => !PRIMARY.includes(m[0]))) { const o = el("option", "", l); o.value = k; extra.append(o); }
  let showMean = false;
  const mean = button("tm-as-evo-mean", "", () => { showMean = !showMean; mean.setAttribute("aria-pressed", String(showMean)); draw(); });
  mean.setAttribute("aria-pressed", "false");
  const meanIcon = svgNode("svg", {viewBox: "0 0 20 16", width: 16, height: 16, "aria-hidden": "true"}); meanIcon.append(svgNode("path", {d: "M1 8H19", stroke: "currentColor", "stroke-width": 1.8, "stroke-dasharray": "3 2"}));
  mean.append(meanIcon, document.createTextNode("Média"));
  const expand = button("tm-as-evo-expand", "", () => { visual.classList.toggle("is-expanded"); syncExpand(); draw(); });
  const syncExpand = () => {
   const open = visual.classList.contains("is-expanded");
   expand.setAttribute("aria-label", open ? "Reduzir gráfico" : "Expandir gráfico"); expand.title = expand.getAttribute("aria-label"); expand.setAttribute("aria-expanded", String(open));
   const icon = svgNode("svg", {viewBox: "0 0 24 24", width: 20, height: 20, fill: "none", stroke: "currentColor", "stroke-width": 1.7, "stroke-linecap": "round", "stroke-linejoin": "round", "aria-hidden": "true"});
   icon.append(svgNode("path", {d: open ? "M4 4l6 6m0-5v5H5m15 10l-6-6m0 5v-5h5" : "M10 10L4 4m0 5V4h5m5 10l6 6m0-5v5h-5"})); expand.replaceChildren(icon);
  };
  syncExpand();
  visual.addEventListener("keydown", e => { if (e.key === "Escape" && visual.classList.contains("is-expanded")) expand.click(); });
  for (const sel of [range, extra]) { const wrap = el("span", "tm-as-evo-select"); wrap.append(sel); controls.append(wrap); }
  // Só dentro de uma equipa: mediana da equipa e faixa P25–P75 em cada avaliação coletiva.
  let showTeam = false;
  const teamRef = embed && embed.team;
  const teamAt = (day, metric) => { const m = teamRef && teamRef.evolution.find(e => e.started_on <= day && day <= e.ended_on); return m && m.assessed ? m.metrics[metric] : null; };
  if (teamRef) {
   const teamBtn = button("tm-as-evo-mean", "Mediana da equipa", () => { showTeam = !showTeam; teamBtn.setAttribute("aria-pressed", String(showTeam)); draw(); });
   teamBtn.setAttribute("aria-pressed", "false"); controls.append(teamBtn);
  }
  controls.append(mean, expand); head.append(controls); visual.append(head);
  // A equação da % MG só aparece quando se está a ver a gordura corporal.
  const eqNote = el("p", "tm-as-muted tm-as-evo-note", eqLabel ? "% MG calculada com: " + eqLabel : ""); eqNote.hidden = true; visual.append(eqNote);
  const pills = el("div", "tm-as-evo-series"); visual.append(pills);
  const graph = el("div", "tm-as-evo-plot"); visual.append(graph);
  let selected = ["weight"];
  try { const saved = JSON.parse(localStorage.getItem("tm-assessment-series-v1") || "null"); if (Array.isArray(saved) && saved.length && saved.every(k => PRIMARY.includes(k))) selected = [...new Set(saved)].slice(0, 4); } catch {}
  const markerInk = (s, v) => s.key === "sum_8" && p.skinfold_colors ? ((skinfoldCategory(v, p.cutoffs) || {}).color || s.color) : s.color;
  const toggle = key => {
   if (selected.includes(key)) { if (selected.length > 1) selected = selected.filter(k => k !== key); }
   else { selected = selected.filter(k => PRIMARY.includes(k)); selected.push(key); }
   extra.value = ""; try { localStorage.setItem("tm-assessment-series-v1", JSON.stringify(selected)); } catch {}
   draw();
  };
  const listeners = [];
  range.onchange = () => draw();
  extra.onchange = () => { if (extra.value) { selected = [extra.value]; draw(); } };
  function draw() {
   pills.replaceChildren(); graph.replaceChildren();
   eqNote.hidden = !eqLabel || !selected.includes("body_fat");
   listeners.forEach(fn => fn());
   for (const key of [...PRIMARY, ...selected.filter(k => !PRIMARY.includes(k))]) { const b = button("", seriesMeta(key)[1], () => toggle(key)); b.style.setProperty("--series-ink", ink(key)); b.setAttribute("aria-pressed", String(selected.includes(key))); pills.append(b); }
   const rows = range.value === "all" ? list : list.slice(-Number(range.value));
   const series = selected.map(key => {
    const meta = seriesMeta(key), values = rows.map(a => { const v = meta[3](a); return v == null || !Number.isFinite(Number(v)) ? null : Number(v); }), valid = values.filter(v => v !== null);
    // Equipa (opcional): mediana e P25–P75 da avaliação coletiva onde cai cada avaliação.
    const team = showTeam && TEAM_METRIC[key] ? rows.map(a => teamAt(a.assessed_on, TEAM_METRIC[key])) : null;
    const teamValid = team ? team.filter(Boolean).flatMap(t => [t.p25, t.p75, t.median]).filter(v => v != null) : [];
    return {key, values, valid, meta, team, color: ink(key), scale: valid.length ? niceAxis([...valid, ...teamValid]) : null};
   });
   const drawn = series.filter(s => s.scale);
   if (!drawn.length) { graph.append(el("p", "tm-as-muted", "Sem medições para as variáveis selecionadas.")); return; }
   // Reserve only the width each axis needs, plus equal outer padding.
   const outerPadding = 8, axisGap = 12;
   const axisWidths = drawn.map(s => { const labels = Array.from({length: 5}, (_, t) => fmt(s.scale.max - t * s.scale.step)); labels.push(s.meta[2] || s.meta[1]); return Math.max(22, ...labels.map(l => String(l).length * 6.8)) + 8; });
   const sideWidth = idx => outerPadding + idx.reduce((t, j) => t + (axisWidths[j] || 0), 0) + Math.max(0, idx.length - 1) * axisGap;
   const left = sideWidth(drawn.length >= 3 ? [0, 2] : [0]), rightMargin = sideWidth(drawn.length >= 4 ? [1, 3] : drawn.length >= 2 ? [1] : []), top = 32, bottom = 230, edgeGap = 28;
   // Largura real do cartão (texto sempre no mesmo tamanho); em ecrãs estreitos desliza na horizontal.
   // No painel da consulta (20/12/2026) o gráfico cabe na largura disponível, sem rolar para o lado.
   const W = Math.max(root.classList.contains("is-inline") ? 340 : 600, Math.round(graph.clientWidth) || 820, left + rightMargin + 2 * edgeGap + Math.max(0, rows.length - 1) * 32), right = W - rightMargin, H = 286;
   // Igualmente espaçados pela ordem das avaliações; as datas ficam no eixo.
   const x = i => rows.length === 1 ? (left + right) / 2 : left + edgeGap + (right - left - 2 * edgeGap) * i / (rows.length - 1);
   const y = (s, v) => top + (s.scale.max - v) / (s.scale.max - s.scale.min) * (bottom - top);
   const svg = svgNode("svg", {viewBox: "0 0 " + W + " " + H, role: "group", "aria-label": "Evolução de " + drawn.map(s => s.meta[1]).join(", "), class: "tm-as-evo-svg"});
   svg.style.touchAction = "pan-y";
   for (let t = 0; t <= 4; t++) { const cy = top + (bottom - top) * t / 4; svg.append(svgNode("line", {x1: left, x2: right, y1: cy, y2: cy, stroke: "currentColor", opacity: ".13", "stroke-dasharray": "3 5"})); }
   const meanLabels = [];
   drawn.forEach((s, j) => {
    const ax = j === 0 ? left - 8 : j === 1 ? right + 8 : j === 2 ? left - 8 - axisWidths[0] - axisGap : right + 8 + axisWidths[1] + axisGap, anchor = j % 2 === 0 ? "end" : "start";
    svg.append(svgNode("text", {x: ax, y: 17, "text-anchor": anchor, fill: s.color, "font-size": 12}, s.meta[2] || s.meta[1]));
    for (let t = 0; t <= 4; t++) svg.append(svgNode("text", {x: ax, y: top + (bottom - top) * t / 4 + 4, "text-anchor": anchor, fill: s.color, "font-size": 12}, fmt(s.scale.max - t * s.scale.step)));
    let segment = []; const flush = () => { if (segment.length > 1) svg.append(svgNode("polyline", {points: segment.join(" "), fill: "none", stroke: s.color, "stroke-width": 2.3, "stroke-dasharray": DASH[s.key] || "none", "stroke-linejoin": "round"})); segment = []; };
    if (s.team) {
     const pts = s.team.map((t, i) => t && t.median != null ? {i, t} : null).filter(Boolean);
     const band = pts.filter(q => q.t.p25 != null && q.t.p75 != null);
     if (band.length > 1) svg.append(svgNode("path", {d: "M" + band.map(q => x(q.i) + " " + y(s, q.t.p75)).join(" L") + " L" + band.slice().reverse().map(q => x(q.i) + " " + y(s, q.t.p25)).join(" L") + "Z", fill: s.color, opacity: ".1"}));
     if (pts.length > 1) svg.append(svgNode("polyline", {points: pts.map(q => x(q.i) + "," + y(s, q.t.median)).join(" "), fill: "none", stroke: s.color, "stroke-width": 1.4, "stroke-dasharray": "5 4", opacity: ".6"}));
     for (const q of pts) svg.append(svgNode("rect", {x: x(q.i) - 3, y: y(s, q.t.median) - 3, width: 6, height: 6, fill: s.color, opacity: ".55"}));
    }
    s.values.forEach((v, i) => { if (v === null) { flush(); return; } segment.push(x(i) + "," + y(s, v)); }); flush();
    if (showMean) { const avg = s.valid.reduce((a, b) => a + b, 0) / s.valid.length, cy = y(s, avg); svg.append(svgNode("line", {x1: left, x2: right, y1: cy, y2: cy, stroke: s.color, "stroke-dasharray": "6 5", opacity: ".65"})); meanLabels.push({s, cy, text: "Média " + fmt(avg) + (s.meta[2] ? " " + s.meta[2] : "")}); }
   });
   const plotted = drawn.flatMap(s => s.values.flatMap((v, i) => v === null ? [] : [{s, v, i, cx: x(i), cy: y(s, v)}]));
   const occupied = [], overlaps = (a, b) => a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
   const hitsPoint = box => plotted.some(q => overlaps(box, {x: q.cx - 6, y: q.cy - 6, w: 12, h: 12}));
   const placedMeans = [];
   for (const m of meanLabels.sort((a, b) => a.cy - b.cy)) {
    const w = Math.max(55, m.text.length * 5.8 + 10); let chosen = null;
    for (const off of [-9, 15, -24, 30, -39, 45, -54, 60, -69, 75]) { const baseline = m.cy + off, box = {x: right - w - 5, y: baseline - 11, w, h: 15}; if (box.y < top - 10 || box.y + box.h > bottom + 5 || occupied.some(b => overlaps(box, b)) || hitsPoint(box)) continue; chosen = {baseline, box}; break; }
    if (!chosen) for (let baseline = top + 5; baseline <= bottom; baseline += 16) { const box = {x: right - w - 5, y: baseline - 11, w, h: 15}; if (!occupied.some(b => overlaps(box, b))) { chosen = {baseline, box}; break; } }
    if (!chosen) continue; occupied.push(chosen.box); placedMeans.push({m, ...chosen});
   }
   // Prioridade ao último ponto de cada série; rótulos sem sobreposição.
   const latest = new Set(drawn.map(s => plotted.filter(q => q.s === s).at(-1)));
   for (const q of plotted.slice().sort((a, b) => Number(latest.has(b)) - Number(latest.has(a)) || b.i - a.i)) {
    const value = fmt(q.v), w = Math.max(19, value.length * 6 + 6), priority = latest.has(q);
    const offsets = priority ? [-10, 18, -26, 34, -42, 50, -58, 66, -74, 82, -90, 98, -106, 114, -122, 130] : [-10, 18];
    let chosen = null;
    for (const off of offsets) { const baseline = q.cy + off, box = {x: q.cx - w / 2, y: baseline - 10, w, h: 13}; if (box.y < 20 || box.y + box.h > bottom + 2) continue; if (occupied.some(b => overlaps(box, b)) || plotted.some(o => overlaps(box, {x: o.cx - 5, y: o.cy - 5, w: 10, h: 10}))) continue; chosen = {baseline, box}; break; }
    if (!chosen && priority) for (let baseline = 32; baseline <= bottom - 2; baseline += 15) { const box = {x: q.cx - w / 2, y: baseline - 10, w, h: 13}; if (!occupied.some(b => overlaps(box, b)) && !plotted.some(o => overlaps(box, {x: o.cx - 5, y: o.cy - 5, w: 10, h: 10}))) { chosen = {baseline, box}; break; } }
    if (!chosen) continue; occupied.push(chosen.box);
    if (priority && Math.abs(chosen.baseline - q.cy) > 20) svg.append(svgNode("line", {x1: q.cx, y1: q.cy, x2: q.cx, y2: chosen.baseline + (chosen.baseline < q.cy ? 3 : -10), stroke: markerInk(q.s, q.v), opacity: ".65", "stroke-width": 1}));
    svg.append(svgNode("text", {x: q.cx, y: chosen.baseline, "text-anchor": "middle", fill: markerInk(q.s, q.v), "font-size": 10, "font-weight": 500, "pointer-events": "none"}, value));
   }
   for (const q of plotted) svg.append(svgNode("circle", {cx: q.cx, cy: q.cy, r: 4.2, fill: "var(--tm-as-marker-bg,var(--tm-ui-card,#1e2025))", stroke: markerInk(q.s, q.v), "stroke-width": 2.2}));
   for (const {m, baseline} of placedMeans) {
    if (Math.abs(baseline - m.cy) > 16) svg.append(svgNode("path", {d: "M" + right + " " + m.cy + " L" + (right - 3) + " " + (baseline - 4), stroke: m.s.color, fill: "none", opacity: ".7"}));
    svg.append(svgNode("text", {x: right - 5, y: baseline, "text-anchor": "end", fill: m.s.color, "font-size": 10, "font-weight": 500, stroke: "var(--tm-as-marker-bg,var(--tm-ui-card,#1e2025))", "stroke-width": 3, "paint-order": "stroke", "stroke-linejoin": "round"}, m.text));
   }
   const months = ["Jan", "Fev", "Mar", "Abr", "Mai", "Jun", "Jul", "Ago", "Set", "Out", "Nov", "Dez"];
   rows.forEach((a, i) => { const cx = x(i), parts = String(a.assessed_on).split("-"); const label = svgNode("text", {x: cx, y: bottom + 16, "text-anchor": "middle", fill: "currentColor", opacity: ".7", "font-size": 11, "aria-label": ptDate(a.assessed_on)}); [parts[2], months[Number(parts[1]) - 1], parts[0]].forEach((v, j) => label.append(svgNode("tspan", {x: cx, dy: j === 0 ? 0 : 13}, v || ""))); svg.append(label); });
   const vertical = svgNode("line", {y1: top, y2: bottom, stroke: "currentColor", opacity: 0, "stroke-dasharray": "3 4", "pointer-events": "none"}); svg.append(vertical);
   const stage = el("div", "tm-as-evo-stage"); stage.append(svg); graph.append(stage);
   svg.style.minWidth = W + "px";
   const tooltip = el("div", "tm-as-evo-tooltip"); tooltip.hidden = true; tooltip.setAttribute("role", "status"); stage.append(tooltip);
   let current = rows.length - 1, pinned = false;
   const show = i => {
    current = i; vertical.setAttribute("x1", x(i)); vertical.setAttribute("x2", x(i)); vertical.setAttribute("opacity", ".55");
    tooltip.replaceChildren(el("strong", "", ptDate(rows[i].assessed_on) + (rows[i].status !== "published" ? " · rascunho" : "")));
    for (const s of series) { const item = el("span", "", s.meta[1] + ": " + fmt(s.values[i]) + (s.values[i] !== null && s.meta[2] ? " " + s.meta[2] : "")); item.style.color = s.values[i] === null ? s.color : markerInk(s, s.values[i]); tooltip.append(item);
     const t = s.team && s.team[i]; if (t && t.median != null) { const m = el("span", "tm-as-muted", "Mediana da equipa: " + fmt(t.median) + (s.meta[2] ? " " + s.meta[2] : "")); tooltip.append(m); } }
    tooltip.hidden = false;
    const rect = svg.getBoundingClientRect(), stageRect = stage.getBoundingClientRect(), px = rect.left - stageRect.left + stage.scrollLeft + x(i) / W * rect.width;
    const min = stage.scrollLeft + 6, max = Math.max(min, stage.scrollLeft + stage.clientWidth - tooltip.offsetWidth - 6);
    tooltip.style.left = Math.max(min, Math.min(max, px + 10)) + "px"; tooltip.style.top = "6px";
   };
   const hide = () => { tooltip.hidden = true; vertical.setAttribute("opacity", 0); };
   const lookup = e => { const rect = svg.getBoundingClientRect(); if (!rect.width) return; const coord = (e.clientX - rect.left) / rect.width * W; let best = 0; rows.forEach((r, i) => { if (Math.abs(x(i) - coord) < Math.abs(x(best) - coord)) best = i; }); show(best); };
   svg.setAttribute("tabindex", "0");
   svg.addEventListener("pointermove", e => { if (e.pointerType === "mouse" && !pinned) lookup(e); });
   svg.addEventListener("pointerleave", () => { if (!pinned) hide(); });
   svg.addEventListener("click", e => { pinned = !pinned; if (pinned) lookup(e); else hide(); });
   svg.addEventListener("focus", () => show(current));
   svg.addEventListener("blur", () => { pinned = false; hide(); });
   svg.addEventListener("keydown", e => { if (e.key === "ArrowLeft" || e.key === "ArrowRight") { e.preventDefault(); show(Math.max(0, Math.min(rows.length - 1, current + (e.key === "ArrowLeft" ? -1 : 1)))); } else if (e.key === "Escape") { pinned = false; hide(); } });
  }
  requestAnimationFrame(draw); // depois de montado, para usar a largura real
  let lastWidth = 0;
  window.addEventListener("resize", () => { if (visual.isConnected && graph.clientWidth !== lastWidth) { lastWidth = graph.clientWidth; draw(); } });
  // Medida escolhida noutro sítio (ex.: ponto do boneco): passa a ser a única série do gráfico.
  const focus = key => { if (!seriesMeta(key)) return; selected = [key]; extra.value = PRIMARY.includes(key) ? "" : key; draw(); };
  return {node: visual, toggle, focus, selected: () => selected.slice(), onChange: fn => listeners.push(fn)};
 }

 /* ---------- janela de avaliação (nova ou editar) ---------- */
 async function openForm(record, key, teamContext = null) {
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
  if (!dialog.dataset.enterNext) { window.TmBodyFigures.advanceOnEnter(dialog, "input.tm-as-num-input"); dialog.dataset.enterNext = "1"; }
  if (!dialog.open) dialog.showModal();
  if (!key) {
   // Escolher a pessoa: jogadores e clientes na mesma pesquisa.
   const pick = el("div", "tm-as-pick");
   const input = el("input", "tm-as-search"); input.type = "search"; input.placeholder = "Pesquisar cliente"; input.autocomplete = "off";
   input.setAttribute("aria-label", "Pessoa da avaliação");
   const results = el("div", "tm-as-pick-list"); results.setAttribute("role", "listbox");
   let t = null;
   const find = async () => {
    const r = await api("/people?q=" + encodeURIComponent(input.value.trim()));
    results.replaceChildren();
    for (const person of r.people) {
     const b = button("tm-as-pick-item", "", () => openForm(null, person.key));
     b.setAttribute("role", "option");
     b.append(el("span", "tm-as-avatar is-small", initials(person.name)), el("strong", "", person.name), el("span", "tm-as-muted", kindLabel(person)));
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
  // Nova avaliação: propõe a última altura medida (ou a inicial da ficha); é editável — as crianças crescem.
  if (!record && !m.height_cm && (view.latest_height || p.height_cm)) m.height_cm = view.latest_height || p.height_cm;
  let equation = (record && record.equation) || p.default_equation, assessedOn = (record && record.assessed_on) || (teamContext && teamContext.day) || new Date().toISOString().slice(0, 10);
  const prevOf = () => list.filter(a => a.assessed_on < assessedOn && (!record || a.id !== record.id)).at(-1) || null;
  const fromConsult = record && record.source === "consult";
  const sub = el("p", "tm-as-muted", p.name + " · " + kindLabel(p) + (fromConsult ? " · registada numa consulta" : ""));
  content.append(sub);
  const notice = el("p", "tm-as-notice"); content.append(notice);
  const line = el("div", "tm-as-form-top");
  const dl = el("label", "tm-as-field"); dl.append(el("span", "tm-as-muted", "Data"));
  const dateInput = el("input", "tm-as-date-input"); dateInput.type = "date"; dateInput.value = assessedOn; dateInput.disabled = fromConsult;
  if(teamContext){dateInput.min=teamContext.start;dateInput.max=teamContext.end;}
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
  } else {
   // Pontos já na ficha: referência fixa dos locais de medição, igual em todas as avaliações.
   const pts = el("p", "tm-as-points-fixed");
   pts.append(el("span", "tm-as-muted", "Pontos de medição (fixos):"), el("strong", "", "Braço " + num(p.arm_point_cm) + " cm"), el("strong", "", "Coxa " + num(p.thigh_point_cm) + " cm"));
   content.append(pts);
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
   if(teamContext && (assessedOn < teamContext.start || assessedOn > teamContext.end)){notice.textContent="A data tem de pertencer ao momento coletivo.";return;}
   const payload = {measures: m, equation, status, points: points || undefined};
   if (!fromConsult) payload.assessed_on = assessedOn;
   try {
    const r = record ? await api("/" + record.id, "PUT", {...payload, version: record.version}) : await api("", "POST", {...payload, person: key});
    dirty = false; dialog.close();
    say(status === "published" ? "Avaliação publicada." : "Rascunho guardado.");
    if(teamContext && !embed){await teamContext.saved?.(r.assessment);return;}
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
  if (embed) { embed = null; root.classList.remove("is-embedded"); page.append(root); }
  say("");
  loadReview().catch(() => {});
  try {
   if (opts.athleteId) await openPerson("a:" + opts.athleteId);
   else if (opts.key) await openPerson(opts.key);
   else await showList(1);
  } catch (e) { say("Não foi possível carregar: " + message(e), true); }
 }
 async function openTeamAssessment(opts){
  const record=opts.recordId?(await api("/"+encodeURIComponent(opts.recordId))).assessment:null;
  // Reparent the same dialog to the visible team workspace; restore it on close.
  const home=dialog.parentNode;opts.mount.append(dialog);
  dialog.addEventListener("close",()=>home.append(dialog),{once:true});
  try{await openForm(record,"a:"+opts.athleteId,opts);}catch(e){if(dialog.open)dialog.close();else home.append(dialog);throw e;}
 }
 // 30/12/2026: na ficha, o «+ Nova avaliação» fica na linha do título da página (computador);
 // o CSS só o mostra enquanto a ficha de Avaliações está aberta e fora das Equipas.
 function placeTitleNew() {
  let b = document.getElementById("tm-as-title-new");
  const nav = [...document.querySelectorAll(".tm-subpage-nav")].find(n => n.offsetParent && n.querySelector("h1"));
  if (!nav || embed) { if (b) b.remove(); return; }
  if (!b) { b = button("tm-action-new tm-as-new tm-as-title-new", "+ Nova avaliação", () => { if (current) openForm(null, current.key); }); b.id = "tm-as-title-new"; }
  if (b.parentElement !== nav) nav.append(b);
 }
 function leaveEmbed() {
  const done = embed; embed = null; current = null;
  root.classList.remove("is-person", "is-embedded", "is-inline"); page.append(root);
  done && done.onBack && done.onBack();
 }
 async function openEmbedded(opts) {
  // Move a ficha (e a janela) para a área que a pede; volta ao sítio ao sair.
  embed = {mount: opts.mount, backLabel: opts.backLabel || "Voltar", onBack: opts.onBack, team: opts.team || null};
  root.classList.add("is-embedded"); opts.mount.replaceChildren(root);
  // Dentro da etapa Avaliação da consulta (20/12/2026): só a evolução, o crescimento, os indicadores e os bonecos.
  root.classList.toggle("is-inline", !!opts.inline);
  body.replaceChildren(); say("");
  try { await openPerson(opts.key, opts.selectedId); } catch (e) { say(message(e), true); }
 }
 // Ficha aberta no separador Avaliações (a seta de cima do backoffice volta à lista).
 const inPerson = () => !embed && !page.hidden && root.classList.contains("is-person") && !!current;
 const backToList = () => showList().catch(e => say(message(e), true));
 window.TmAssessments = {open, openTeamAssessment, openEmbedded, leaveEmbed, inPerson, backToList};

 // Página própria (/admin-avaliacoes, 18/12/2026): para contas de nutricionista com a zona Avaliações.
 if (document.body.classList.contains("tm-as-standalone")) (async () => {
  let csrf = "";
  const me = await fetch("/api/me", {credentials: "same-origin", cache: "no-store", headers: {Accept: "application/json"}}).then(r => r.ok ? r.json() : null).catch(() => null);
  const user = me && me.user;
  const level = user && user.role === "nutritionist" ? (user.access || {}).avaliacoes : "";
  if (!user || (user.role !== "admin" && !(level && level !== "none"))) { location.replace("/"); return; }
  if (user.role === "admin") { location.replace("/?nav=assessments"); return; }
  csrf = me.csrf || "";
  staffView = true;
  window.request = async (path, opts = {}) => {
   const write = opts.method && opts.method !== "GET";
   const res = await fetch(path, {credentials: "same-origin", cache: "no-store", ...opts,
    headers: {"Accept": "application/json", ...(opts.body ? {"Content-Type": "application/json"} : {}), ...(write ? {"X-CSRF-Token": csrf} : {})}});
   const out = await res.json().catch(() => ({error: "Resposta inválida do servidor"}));
   if (!res.ok) throw Error(out.error || "Pedido falhou");
   return out;
  };
  document.getElementById("tm-cq-auth").hidden = true;
  document.getElementById("tm-cq-root").hidden = false;
  page.hidden = false;
  window.tmStaffNav?.(user);
  await open({});
 })();
})();
