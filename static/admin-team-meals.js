/* Equipas · Menus e refeições (21/12/2026): como aprovado no canvas «Equipas — Menus e refeições».
   Três partes: Semanal (centro de treinos; pequeno-almoço base + o do dia; almoço com 7 componentes),
   Estágios (jogo do calendário → refeições e horas → ementas por blocos → guidelines → gerar plano)
   e Modelos (28/12/2026; antes «Informações gerais»): indicações gerais, refeições-tipo, Biblioteca de itens e regras de
   horários, de cada nutricionista nesta equipa.
   Os pratos vêm da base de dados de ementas; o PDF é gerado no browser (A4), em português.
   Usa as ferramentas partilhadas das Equipas (window.TmTeamKit). Grava sozinho ao fim de cada alteração. */
(() => {
 const K = () => window.TmTeamKit;
 // 7 refeições por dia (28/12/2026): o antigo coffee-break é o «Snack da manhã» e entra o «Snack da tarde».
 const MEALS = [["breakfast", "Pequeno-almoço"], ["coffee", "Snack da manhã"], ["lunch", "Almoço"], ["psnack", "Snack da tarde"], ["snack", "Lanche"], ["dinner", "Jantar"], ["supper", "Ceia"]];
 const MEAL = Object.fromEntries(MEALS);
 const LUNCH = [["soup", "Sopa"], ["meat", "Carne"], ["fish", "Peixe"], ["sides", "Guarnições"], ["salads", "Saladas"], ["veg", "Vegetais quentes"], ["dessert", "Sobremesa"]];
 const BLOCKS = [["table", "Dispor nas mesas", "Dispor ao longo das mesas dos jogadores e staff"], ["serve", "Servir à mesa", "Servir na mesa dos jogadores e staff (antes de iniciado o buffet)"],
  ["buffet", "Buffet", "Dispor em buffet, pela ordem disposta abaixo"], ["other", "Outro", ""]];
 const LAYOUTS = [["classic", "Clássico", "Capa própria, guidelines em texto corrido e uma página por refeição."],
  ["compact", "Compacto", "Sem capa, guidelines a duas colunas e refeições seguidas. Menos páginas."],
  ["visual", "Imagens em destaque", "Capa com imagem, cada refeição abre com a sua imagem e cartões coloridos no buffet."]];
 const PARTS = {cover: "Capa", guidelines: "Guidelines", schedule: "Horários", contacts: "Contactos", meals: "Refeições"};
 const WD = ["Domingo", "Segunda", "Terça", "Quarta", "Quinta", "Sexta", "Sábado"];
 const MONTHS = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];
 const ERR = {invalid_week_menu: "Não foi possível guardar o menu desta semana.", invalid_breakfast_base: "Confirma os itens do pequeno-almoço base.",
  invalid_template: "Confirma o modelo: cada secção precisa de um título.", invalid_template_name: "Dá um nome ao modelo.", template_not_found: "Este modelo já não existe ou não é teu.",
  invalid_time_rules: "Confirma as regras: uma por refeição e dia, horas no formato 20:00.", invalid_camp: "Confirma os dados do estágio.",
  invalid_meal_time: "Hora inválida (ex.: 14:30).", invalid_date: "Data inválida.", camp_not_found: "Este estágio já não existe.",
  invalid_meal_image: "Não foi possível ler a imagem. Usa PNG, JPG ou WebP.", invalid_meal_model_name: "Dá um nome à refeição-tipo.", invalid_meal_model: "Confirma a refeição-tipo: cada bloco precisa de um título.", meal_model_not_found: "Esta refeição-tipo já não existe ou não é tua.", invalid_library_item: "Escreve o texto do item.", library_item_not_found: "Este item já não existe.", meal_document_too_large: "O documento ficou demasiado grande.", week_menu_not_found: "A semana anterior não tem menu."};
 const msg = e => ERR[e.message] || K().message(e);
 const M = {team: null, sub: "week", week: null, wk: null, dishes: null, templates: null, rules: null, games: null, camps: null,
  camp: null, meal: null, tpl: null, info: "template", me: null, saving: null, saveState: ""};
 const base = () => "/" + encodeURIComponent(K().S.team) + "/meals";
 const api = (p, m, b) => K().api(base() + p, m, b);
 const imgUrl = id => "/api/v2/team-reports/" + encodeURIComponent(K().S.team) + "/meals/images/" + encodeURIComponent(id);
 const iso = d => d.toISOString().slice(0, 10);
 const addDays = (day, n) => { const x = new Date(day + "T12:00:00Z"); x.setUTCDate(x.getUTCDate() + n); return iso(x); };
 const dayLong = day => { const x = new Date(day + "T12:00:00Z"); return WD[x.getUTCDay()] + ", " + x.getUTCDate() + " " + MONTHS[x.getUTCMonth()] + " " + x.getUTCFullYear(); };
 const dayShort = day => { const x = new Date(day + "T12:00:00Z"); return WD[x.getUTCDay()].slice(0, 3) + " " + x.getUTCDate(); };
 const dayRow = day => { const x = new Date(day + "T12:00:00Z"), w = x.getUTCDay(); return WD[w].toLocaleLowerCase("pt-PT") + (w > 0 && w < 6 ? "-feira" : "") + ", " + x.getUTCDate() + " " + MONTHS[x.getUTCMonth()] + " " + x.getUTCFullYear(); };
 const clone = o => JSON.parse(JSON.stringify(o));
 const el = (...a) => K().el(...a), btn = (...a) => K().btn(...a);
 // Arrastar para reordenar (rato e toque): pega-se no ⋮⋮ e larga-se no sítio; a numeração refaz-se sozinha.
 const GRIP = '<svg viewBox="0 0 24 24" width="16" height="16" fill="currentColor" aria-hidden="true"><circle cx="9" cy="6" r="1.6"/><circle cx="15" cy="6" r="1.6"/><circle cx="9" cy="12" r="1.6"/><circle cx="15" cy="12" r="1.6"/><circle cx="9" cy="18" r="1.6"/><circle cx="15" cy="18" r="1.6"/></svg>';
 const grip = label => { const g = btn("tml-grip", ""); g.innerHTML = GRIP; g.setAttribute("aria-label", label + " (arrastar; ou setas ↑ ↓ do teclado)"); g.title = "Arrastar para mudar a ordem"; return g; };
 const scrollerOf = n => { let p = n.parentElement; while (p && p !== document.body) { const cs = getComputedStyle(p); if (/(auto|scroll)/.test(cs.overflowY) && p.scrollHeight > p.clientHeight) return p; p = p.parentElement; } return document.scrollingElement; };
 function sortable(list, itemSel, onDrop) {
  const items = () => [...list.children].filter(n => n.matches(itemSel));
  list.addEventListener("keydown", e => {
   const g = e.target.closest(".tml-grip"); if (!g || (e.key !== "ArrowUp" && e.key !== "ArrowDown")) return;
   const item = g.closest(itemSel); if (!item || item.parentElement !== list) return;
   const all = items(), from = all.indexOf(item), to = from + (e.key === "ArrowUp" ? -1 : 1);
   if (to < 0 || to >= all.length) return; e.preventDefault(); onDrop(from, to, true);
  });
  list.addEventListener("pointerdown", e => {
   const g = e.target.closest(".tml-grip"); if (!g || e.button > 0) return;
   const item = g.closest(itemSel); if (!item || item.parentElement !== list) return;
   e.preventDefault();
   const from = items().indexOf(item), sc = scrollerOf(list);
   item.classList.add("is-dragging"); list.classList.add("is-sorting");
   let timer = null, y = e.clientY;
   const place = () => {
    for (const other of items()) {
     if (other === item) continue;
     const r = other.getBoundingClientRect(), mid = r.top + r.height / 2;
     const before = item.compareDocumentPosition(other) & Node.DOCUMENT_POSITION_FOLLOWING;
     if (before && y > mid) { other.after(item); return; }
     if (!before && y < mid) { other.before(item); return; }
    }
   };
   const tick = () => { const edge = 70, top = sc === document.scrollingElement ? 0 : sc.getBoundingClientRect().top, bottom = sc === document.scrollingElement ? innerHeight : sc.getBoundingClientRect().bottom;
    if (y < top + edge) sc.scrollTop -= 14; else if (y > bottom - edge) sc.scrollTop += 14; else return; place(); };
   const move = ev => { y = ev.clientY; place(); };
   const up = () => {
    // Escuta na janela: mover o elemento no DOM faz perder a captura do ponteiro.
    window.removeEventListener("pointermove", move); window.removeEventListener("pointerup", up); window.removeEventListener("pointercancel", up); clearInterval(timer);
    item.classList.remove("is-dragging"); list.classList.remove("is-sorting");
    const to = items().indexOf(item);
    if (to !== from) onDrop(from, to);
   };
   timer = setInterval(tick, 30);
   window.addEventListener("pointermove", move); window.addEventListener("pointerup", up); window.addEventListener("pointercancel", up);
  });
 }
 const moveIn = (arr, from, to) => { const [x] = arr.splice(from, 1); arr.splice(to, 0, x); };
 const checkbox = () => { const c = document.createElement("input"); c.type = "checkbox"; c.className = "tml-cb"; return c; };

 /* ---------- dados ---------- */
 async function ensure() {
  const team = K().S.team;
  if (M.team !== team) Object.assign(M, {team, week: null, wk: null, templates: null, rules: null, models: null, mm: null, lib: null, games: null, camps: null, camp: null, meal: null, tpl: null});
  const jobs = [];
  if (!M.me) jobs.push(request("/api/me").then(r => { M.me = r.user; }).catch(() => { M.me = {}; }));
  if (!M.dishes) jobs.push(request("/api/v2/dishes").then(r => { M.dishes = (r.dishes || []).filter(d => d.active !== 0 && d.active !== false); }).catch(() => { M.dishes = []; }));
  if (!M.wk) jobs.push(loadWeek(M.week));
  if (!M.templates) jobs.push(api("/templates").then(r => { M.templates = r.templates; }));
  if (!M.rules) jobs.push(api("/rules").then(r => { M.rules = r; }));
  if (!M.models) jobs.push(api("/meal-models").then(r => { M.models = r.models; }));
  if (!M.lib) jobs.push(api("/library").then(r => { M.lib = r.items; M.libCats = r.categories; }));
  if (!M.camps) jobs.push(api("/camps").then(r => { M.camps = r.camps; }));
  if (!M.games) jobs.push(api("/games").then(r => { M.games = r.games; }));
  await Promise.all(jobs);
 }
 async function loadWeek(day) { const r = await api("/week" + (day ? "?date=" + day : "")); M.wk = r; M.week = r.week_start; }
 let loading = null;
 function ready(body) {
  if (M.team === K().S.team && M.wk && M.templates && M.rules && M.models && M.lib && M.camps && M.dishes && M.games) return true;
  body.append(el("p", "tr-muted tm-loading", "A carregar os menus e refeições…"));
  if (!loading) loading = ensure().then(() => { loading = null; if (K().S.tab === "meals") K().renderTeam(); }).catch(e => { loading = null; K().say(msg(e), true); });
  return false;
 }
 const rerender = () => K().renderTeam();

 // Gravação automática: junta alterações seguidas numa só gravação.
 let saveTimer = null;
 function autosave(fn) {
  M.saveState = "A guardar…"; paintSave();
  clearTimeout(saveTimer);
  saveTimer = setTimeout(async () => {
   try { await fn(); M.saveState = "Guardado"; } catch (e) { M.saveState = ""; K().say(msg(e), true); }
   paintSave();
  }, 700);
 }
 function paintSave() { document.querySelectorAll("#team-report-panel .tml-save").forEach(n => { n.textContent = M.saveState; }); }

 /* ---------- seletor de pratos / texto livre ---------- */
 // Lista editável de itens: pratos da base de dados (pesquisa) ou texto livre; secções opcionais.
 // Lista editável: alimentos (base de dados ou texto livre, com nota), notas e instruções (cor neutra) e,
 // no buffet, secções. Tudo se edita no sítio (21/12/2026): mudar o texto de um prato da base de dados
 // passa-o a texto livre.
 const KINDS = [["item", "Alimento"], ["note", "Nota"], ["instruction", "Instrução"], ["section", "Secção"]];
 const KIND_HINT = {item: "Pesquisar na base de dados ou escrever um alimento", note: "Escrever uma nota (aparece em cor neutra)",
  instruction: "Escrever uma instrução (aparece em cor neutra)", section: "Nome da secção (ex.: Vegetais frios e saladas)"};
 function itemList(items, onChange, opts = {}) {
  const box = el("div", "tml-items");
  const list = el("div", "tml-item-rows");
  const fit = n => { n.style.height = "auto"; n.style.height = n.scrollHeight + "px"; };
  const paint = () => {
   list.replaceChildren();
   items.forEach((it, i) => {
    const kind = it.type || "item";
    const row = el("div", "tml-item is-" + kind);
    const txt = el("textarea", "tml-item-input"); txt.rows = 1; txt.value = it.text || ""; txt.maxLength = kind === "section" ? 120 : kind === "item" ? 300 : 600;
    txt.setAttribute("aria-label", (KINDS.find(k => k[0] === kind) || KINDS[0])[1] + ": " + (it.text || ""));
    const dishTag = it.dish_id ? el("span", "tml-tag", "base de dados") : null;
    txt.addEventListener("input", () => {
     it.text = txt.value.replace(/\n/g, " "); fit(txt);
     if (it.dish_id) { it.dish_id = null; dishTag?.remove(); }
     onChange();
    });
    txt.addEventListener("keydown", e => { if (e.key === "Enter") { e.preventDefault(); txt.blur(); } });
    requestAnimationFrame(() => fit(txt));
    const lead = kind === "note" || kind === "instruction" ? el("span", "tml-tag is-" + kind, kind === "note" ? "Nota" : "Instrução") : null;
    const note = kind === "item" && opts.notes ? K().input("text", it.note || "", {placeholder: "+ nota", className: "tr-input tml-note" + (it.note ? " has-value" : "")}) : null;
    if (note) { note.setAttribute("aria-label", "Nota do alimento"); note.addEventListener("input", () => { it.note = note.value; note.classList.toggle("has-value", !!note.value); onChange(); }); }
    const moves = el("span", "tml-item-acts");
    const del = btn("tml-ico is-danger", "×", () => { items.splice(i, 1); paint(); onChange(); }); del.setAttribute("aria-label", "Retirar");
    moves.append(del);
    row.append(grip(it.text)); if (lead) row.append(lead); row.append(txt); if (dishTag) row.append(dishTag); if (note) row.append(note); row.append(moves);
    list.append(row);
   });
  };
  paint();
  // Arrastar só reordena a lista (não volta a desenhar a página inteira).
  sortable(list, ".tml-item", (from, to) => { moveIn(items, from, to); paint(); onChange(); list.querySelectorAll(".tml-grip")[to]?.focus(); });
  // Escrever algo novo: escolher primeiro se é alimento, nota ou instrução (ou secção, no buffet).
  let mode = "item";
  const add = el("div", "tml-add");
  const kinds = el("div", "tml-kinds"); kinds.setAttribute("role", "group"); kinds.setAttribute("aria-label", "Tipo do que vais escrever");
  const q = K().input("search", "", {placeholder: KIND_HINT.item, className: "tr-input"});
  q.setAttribute("aria-label", "Adicionar");
  for (const [k, l] of KINDS) {
   if (k === "section" && !opts.sections) continue;
   const b = btn("tml-kind", l, () => { mode = k; q.placeholder = KIND_HINT[k]; sug.hidden = true; kinds.querySelectorAll(".tml-kind").forEach(x => x.setAttribute("aria-pressed", String(x === b))); q.focus(); });
   b.setAttribute("aria-pressed", String(k === mode)); kinds.append(b);
  }
  const sug = el("div", "tml-sug"); sug.hidden = true;
  const push = it => { items.push(it); q.value = ""; sug.hidden = true; paint(); onChange(); q.focus(); };
  const norm = s => String(s || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLocaleLowerCase("pt-PT");
  // Pesquisa: primeiro a Biblioteca de itens (com a nota por defeito), depois os pratos da base de dados;
  // o que não existir entra como texto livre e pode ficar guardado na biblioteca.
  q.addEventListener("input", () => {
   sug.replaceChildren();
   const raw = q.value.trim(), t = norm(raw);
   if (mode === "section" || t.length < 2) { sug.hidden = true; return; }
   const libHits = (M.lib || []).filter(x => x.kind === mode && (norm(x.text).includes(t) || norm(x.category).includes(t))).slice(0, 8);
   for (const x of libHits) {
    const b = btn("tml-sug-item", "", () => push(mode === "item" ? {type: "item", dish_id: null, text: x.text, note: x.note || ""} : {type: mode, text: x.text}));
    b.append(el("span", "", x.text + (x.note ? " · " + x.note : "")), el("span", "tr-muted", "Biblioteca · " + x.category)); sug.append(b);
   }
   if (mode === "item") {
    const hits = (M.dishes || []).filter(d => norm(d.name_pt).includes(t) || norm(d.category).includes(t)).slice(0, 6);
    for (const d of hits) { const b = btn("tml-sug-item", "", () => push({type: "item", dish_id: d.id, text: d.name_pt, note: ""})); b.append(el("span", "", d.name_pt), el("span", "tr-muted", "Base de dados · " + d.category)); sug.append(b); }
   }
   const asNew = () => mode === "item" ? {type: "item", dish_id: null, text: raw, note: ""} : {type: mode, text: raw};
   const free = btn("tml-sug-item is-free", "", () => push(asNew())); free.append(el("span", "", "Texto livre: «" + raw + "»"));
   sug.append(free);
   if (!(M.lib || []).some(x => x.kind === mode && norm(x.text) === t)) {
    const keep = btn("tml-sug-item is-free", "", async () => {
     push(asNew());
     try { await api("/library", "POST", {kind: mode, text: raw, note: "", category: "Outros"}); M.lib = (await api("/library")).items; K().say("Guardado na Biblioteca de itens (em «Outros»)."); } catch (e) { K().say(msg(e), true); }
    });
    keep.append(el("span", "", "Usar e guardar na biblioteca"), el("span", "tr-muted", "Fica em Modelos › Biblioteca de itens")); sug.append(keep);
   }
   sug.hidden = false;
  });
  q.addEventListener("keydown", e => {
   if (e.key === "Escape") { sug.hidden = true; return; }
   if (e.key !== "Enter") return;
   e.preventDefault();
   const v = q.value.trim(); if (!v) return;
   const first = sug.querySelector(".tml-sug-item");
   if (first && !sug.hidden) first.click();
   else push(mode === "item" ? {type: "item", dish_id: null, text: v, note: ""} : {type: mode, text: v});
  });
  add.append(kinds, q);
  box.append(list, add, sug);
  return box;
 }
 const itemsText = items => (items || []).filter(i => !i.type || i.type === "item").map(i => i.text).join(" · ");

 /* ---------- cabeçalho ---------- */
 function headActions() {
  const {actBtn} = K();
  if (M.sub === "orders") return window.TmTeamOrders ? window.TmTeamOrders.headActions() : [];
  if (M.sub === "week") return [actBtn("secondary", "report", "Gerar PDF", () => weekPdf()), actBtn("secondary", "plus", "Copiar semana anterior", () => copyPrevWeek())];
  if (M.sub === "camps" && !M.camp) return [actBtn("primary", "plus", "Novo estágio", () => newCampDialog())];
  if (M.sub === "info" && M.info === "template") return [actBtn("primary", "plus", "Novas indicações gerais", () => newTemplate())];
  if (M.sub === "info" && M.info === "meal") return [actBtn("primary", "plus", "Nova refeição-tipo", () => newMealModel())];
  if (M.sub === "info" && M.info === "library") return [actBtn("primary", "plus", "Novo item", () => libraryDialog())];
  return [];
 }
 function render(body) {
  if (!ready(body)) return;
  const nav = el("div", "tr-segment th-sub tml-sub"); nav.setAttribute("role", "group"); nav.setAttribute("aria-label", "Menus e refeições");
  for (const [v, l] of [["week", "Semanal"], ["camps", "Estágios"], ["orders", "Encomendas"], ["info", "Modelos"]]) {
   const b = btn("tr-chip", l, () => { M.sub = v; if (v !== "camps") M.camp = null; rerender(); }); b.setAttribute("aria-pressed", String(M.sub === v)); nav.append(b);
  }
  body.append(nav);
  // Pedidos (31/12/2026): deixam de ter separador próprio na equipa; tudo o que é refeição fica aqui.
  if (M.sub === "orders") { if (window.TmTeamOrders) window.TmTeamOrders.render(body); else body.append(el("p", "tr-muted tm-loading", "A carregar os pedidos…")); }
  else if (M.sub === "week") renderWeek(body);
  else if (M.sub === "camps") { if (M.camp) renderCamp(body); else renderCamps(body); }
  else renderInfo(body);
 }

 /* ---------- Semanal ---------- */
 const weekDays = () => Array.from({length: 7}, (_, i) => addDays(M.week, i));
 const dayData = day => {
  const d = M.wk.days[day] || (M.wk.days[day] = {breakfast: [], lunch: {}, snack: [], closed: false, note: ""});
  d.breakfast = d.breakfast || []; d.snack = d.snack || []; d.lunch = d.lunch || {};
  for (const [k] of LUNCH) d.lunch[k] = d.lunch[k] || [];
  return d;
 };
 const saveWeek = () => autosave(() => api("/week/" + M.week, "PUT", {days: M.wk.days}));
 function renderWeek(body) {
  const bar = el("section", "tr-toolbar tml-weekbar");
  const days = weekDays(), last = days[6];
  bar.append(el("strong", "tml-weeklabel", dayShort(M.week) + " – " + dayShort(last) + " " + MONTHS[new Date(last + "T12:00:00Z").getUTCMonth()].slice(0, 3) + " " + last.slice(0, 4)),
   el("span", "tr-muted", "Centro de treinos · não aparece na app dos jogadores"), el("span", "tml-save tr-muted", M.saveState));
  const go = n => () => loadWeek(addDays(M.week, n)).then(rerender).catch(e => K().say(msg(e), true));
  const nav = el("span", "tml-weeknav");
  const prev = btn("tr-ghost tr-small", "‹", go(-7)); prev.setAttribute("aria-label", "Semana anterior");
  const next = btn("tr-ghost tr-small", "›", go(7)); next.setAttribute("aria-label", "Semana seguinte");
  nav.append(prev, btn("tr-ghost tr-small", "Hoje", () => loadWeek(null).then(rerender).catch(e => K().say(msg(e), true))), next);
  bar.append(nav);
  body.append(bar);
  // Pequeno-almoço base: igual todos os dias; cada dia acrescenta o seu.
  const bc = el("section", "tr-card tml-base");
  const head = el("div", "tml-base-head");
  head.append(el("div", "", ""), btn("tr-ghost tr-small", "Editar base", () => baseDialog()));
  head.firstChild.append(el("h3", "", "Pequeno-almoço base · centro de treinos"), el("p", "tr-muted", "Igual todos os dias; em cada dia acrescenta-se o que é específico."));
  const chips = el("div", "tml-chips");
  if (M.wk.base.length) for (const it of M.wk.base) chips.append(el("span", "tml-chip", it.text)); else chips.append(el("span", "tr-muted", "Ainda sem base. Usa «Editar base»."));
  bc.append(head, chips); body.append(bc);
  // Grelha: refeições × dias.
  const scroll = el("div", "tml-grid-scroll"), grid = el("div", "tml-grid");
  grid.append(el("span"));
  for (const d of days) { const h = el("div", "tml-day-head"); h.append(el("strong", "", dayShort(d)), el("span", "tr-muted", (M.wk.days[d] && M.wk.days[d].note) || "")); grid.append(h); }
  for (const [meal, label] of [["breakfast", "Pequeno-almoço"], ["lunch", "Almoço"], ["snack", "Lanche"]]) {
   grid.append(el("div", "tml-row-head", label));
   for (const d of days) {
    const x = M.wk.days[d];
    const cell = btn("tml-cell", "", () => cellDialog(d, meal));
    cell.setAttribute("aria-label", label + " · " + dayLong(d));
    if (x && x.closed) { cell.classList.add("is-closed"); cell.append(el("span", "tr-muted", "Sem serviço")); }
    else if (meal === "breakfast") {
     cell.append(lineOf("Base", M.wk.base.length ? "Pequeno-almoço base" : "—"));
     cell.append(lineOf("Do dia", x && x.breakfast && x.breakfast.length ? itemsText(x.breakfast) : "—"));
    } else if (meal === "lunch") {
     let any = false;
     for (const [k, l] of LUNCH) { const v = x && x.lunch && x.lunch[k]; if (v && v.length) { any = true; cell.append(lineOf(l, itemsText(v))); } }
     if (!any) cell.append(el("span", "tml-empty", "+ Adicionar"));
    } else {
     if (x && x.snack && x.snack.length) cell.append(lineOf("Lanche", itemsText(x.snack))); else cell.append(el("span", "tml-empty", "+ Adicionar"));
    }
    grid.append(cell);
   }
  }
  scroll.append(grid); body.append(scroll);
 }
 const lineOf = (k, v) => { const p = el("span", "tml-line"); p.append(el("small", "", k), el("span", "", v)); return p; };
 function baseDialog() {
  const ui = K().dialog("Pequeno-almoço base"); ui.dlg.classList.add("tml-wide");
  const items = clone(M.wk.base);
  ui.fields.append(el("p", "tr-muted", "Aparece em todos os dias do centro de treinos."), itemList(items, () => {}));
  K().submitWith(ui, "Guardar", async () => { await api("/base", "PUT", {items}); M.wk.base = items; rerender(); });
 }
 function cellDialog(day, meal) {
  const d = dayData(day), title = {breakfast: "Pequeno-almoço", lunch: "Almoço", snack: "Lanche"}[meal] + " · " + dayLong(day);
  const ui = K().dialog(title); ui.dlg.classList.add("tml-wide");
  const work = clone(d);
  const closed = checkbox(); closed.checked = !!work.closed;
  const cl = el("label", "tml-check"); cl.append(closed, el("span", "", "Sem serviço neste dia"));
  const note = K().field(ui.fields, "Nota do dia (ex.: Folga, Estágio)", K().input("text", work.note || "", {maxLength: 200}));
  ui.fields.append(cl);
  if (meal === "breakfast") {
   ui.fields.append(el("p", "tr-muted", "Base: " + (M.wk.base.map(i => i.text).join(" · ") || "sem base")), el("h4", "tml-h4", "Específico deste dia"), itemList(work.breakfast, () => {}));
  } else if (meal === "lunch") {
   for (const [k, l] of LUNCH) { ui.fields.append(el("h4", "tml-h4", l), itemList(work.lunch[k], () => {})); }
  } else ui.fields.append(itemList(work.snack, () => {}));
  K().submitWith(ui, "Guardar", async () => {
   work.closed = closed.checked; work.note = note.value.trim();
   const days = clone(M.wk.days); days[day] = work;
   const r = await api("/week/" + M.week, "PUT", {days}); M.wk = r; rerender();
  });
 }
 async function copyPrevWeek() {
  if (Object.keys(M.wk.days).length && !confirm("Substituir o menu desta semana pelo da semana anterior?")) return;
  try { await api("/week/" + addDays(M.week, -7) + "/copy", "POST", {target: M.week}); await loadWeek(M.week); rerender(); K().say("Semana copiada."); }
  catch (e) { K().say(msg(e), true); }
 }

 /* ---------- Estágios: lista ---------- */
 const campTitle = c => [c.round_label, c.opponent].filter(Boolean).join(" ") || "Estágio";
 function renderCamps(body) {
  if (!M.camps.length) {
   const c = el("section", "tr-card tr-empty");
   c.append(el("h3", "", "Ainda não há planos de estágio"), el("p", "tr-muted", "Escolhe um dos próximos jogos do calendário da equipa, marca as refeições e horas, preenche as ementas e gera o plano de refeições."),
    btn("tr-ghost tr-pill-btn", "+ Novo estágio", () => newCampDialog()));
   body.append(c); return;
  }
  const list = el("div", "tml-camps");
  for (const c of M.camps) {
   const card = btn("tr-card tml-camp-card", "", () => openCamp(c.id));
   card.append(el("strong", "", campTitle(c)), el("span", "tr-muted", dayLong(c.match_date) + (c.match_time ? " · " + c.match_time : "") + (c.hotel ? " · " + c.hotel : "")));
   const more = K().moreMenu("Ações do estágio", [["Duplicar", async () => { try { const r = await api("/camps/" + c.id + "/duplicate", "POST"); M.camps = (await api("/camps")).camps; openCamp(r.id); } catch (e) { K().say(msg(e), true); } }],
    ["Apagar", async () => { if (!confirm("Apagar este plano de estágio?")) return; try { await api("/camps/" + c.id, "DELETE"); M.camps = (await api("/camps")).camps; rerender(); } catch (e) { K().say(msg(e), true); } }, true]]);
   const wrap = el("div", "tml-camp-wrap"); wrap.append(card, more); list.append(wrap);
  }
  body.append(list);
 }
 const gameLabel = g => dayLong(g.match_date) + (g.match_time ? " · " + g.match_time : "") + (g.opponent ? " · " + g.opponent : "") + (g.venue === "home" ? " (casa)" : g.venue === "away" ? " (fora)" : "");
 function newCampDialog() {
  const ui = K().dialog("Novo estágio");
  const opts = M.games.map((g, i) => [String(i), gameLabel(g)]); opts.push(["other", "Outro jogo (escrever)"]);
  const sel = K().field(ui.fields, "Jogo · próximos jogos do calendário da equipa", K().select(opts, M.games.length ? "0" : "other"));
  const free = el("div", "tml-row2");
  const date = K().field(free, "Data do jogo", K().input("date", ""));
  const time = K().field(free, "Hora", K().input("time", ""));
  const opp = K().field(free, "Adversário", K().input("text", "", {maxLength: 120}));
  ui.fields.append(free);
  const extra = el("div", "tml-row2");
  const comp = K().field(extra, "Competição", K().input("text", "", {maxLength: 120, placeholder: "Ex.: Liga Portugal"}));
  const round = K().field(extra, "Jornada", K().input("text", "", {maxLength: 40, placeholder: "Ex.: J34"}));
  ui.fields.append(extra);
  const hotel = K().field(ui.fields, "Hotel / local", K().input("text", "", {maxLength: 160}));
  if (!M.games.length) ui.fields.prepend(el("p", "tr-muted", "Não há jogos futuros no calendário do plantel. Adiciona-os no calendário ou escreve o jogo."));
  const sync = () => { free.hidden = sel.value !== "other"; };
  sel.addEventListener("change", sync); sync();
  K().submitWith(ui, "Criar estágio", async () => {
   const g = sel.value === "other" ? {match_date: date.value, match_time: time.value, opponent: opp.value, venue: ""} : M.games[Number(sel.value)];
   const r = await api("/camps", "POST", {match_date: g.match_date, match_time: g.match_time, opponent: g.opponent, venue: g.venue || "",
    competition: comp.value, round_label: round.value, hotel: hotel.value, data: {meals: defaultMeals(g)}});
   M.camps = (await api("/camps")).camps;
   await openCamp(r.id);
  });
 }
 // Refeições propostas ao criar: as das regras de horários (a hora fica em branco: escreve-se à mão).
 const defaultMeals = g => M.rules.rules.map(r => ({day: addDays(g.match_date, r.day), type: r.meal, time: "", blocks: []}));
 async function openCamp(id) {
  try {
   M.camp = await api("/camps/" + id); M.meal = (M.camp.data.meals[0] || {}).id || null; M.sub = "camps"; rerender();
  } catch (e) { K().say(msg(e), true); }
 }
 const saveCamp = () => autosave(async () => {
  const c = M.camp;
  const r = await api("/camps/" + c.id, "PUT", {match_date: c.match_date, match_time: c.match_time, opponent: c.opponent, venue: c.venue, competition: c.competition,
   round_label: c.round_label, hotel: c.hotel, template_id: c.template_id, data: c.data});
  const keepMeal = M.meal; M.camp.suggested = r.suggested; M.camp.template = r.template;
  // Os ids das refeições mantêm-se; só atualiza nomes de pratos e sugestões.
  M.meal = keepMeal;
  const i = M.camps.findIndex(x => x.id === c.id); if (i >= 0) Object.assign(M.camps[i], {match_date: c.match_date, match_time: c.match_time, opponent: c.opponent, round_label: c.round_label, hotel: c.hotel});
 });
 const suggestion = (type, rel) => { const s = (M.camp.suggested || []).find(x => x.meal === type && x.day === rel); return s ? s.time : ""; };
 const relDay = day => Math.round((new Date(day + "T12:00:00Z") - new Date(M.camp.match_date + "T12:00:00Z")) / 86400000);

 /* ---------- Estágios: editor ---------- */
 function renderCamp(body) {
  const c = M.camp, data = c.data;
  const top = el("div", "tml-camp-top");
  top.append(btn("tr-ghost tr-small", "‹ Estágios", () => { M.camp = null; api("/camps").then(r => { M.camps = r.camps; rerender(); }); }),
   el("strong", "", campTitle(c) + " · " + dayLong(c.match_date) + (c.match_time ? " · " + c.match_time : "")), el("span", "tml-save tr-muted", M.saveState));
  body.append(top);
  const steps = el("ol", "tml-steps");
  ["Jogo", "Refeições e horários", "Ementas", "Guidelines", "Gerar plano"].forEach((s, i) => { const a = btn("tml-step", "", () => document.getElementById("tml-step-" + i)?.scrollIntoView({behavior: "smooth", block: "start"})); a.append(el("span", "tml-step-n", i + 1), el("span", "", s)); const li = el("li"); li.append(a); steps.append(li); });
  const main = el("div", "tml-camp-main");
  const layout = el("div", "tml-camp"); layout.append(steps, main); body.append(layout);
  main.append(cardGame(c), cardMeals(c), cardMenus(c), cardGuidelines(c), cardGenerate(c));
 }
 function card(i, title, right) {
  const s = el("section", "tr-card tml-card"); s.id = "tml-step-" + i;
  const h = el("div", "tr-card-head"); h.append(el("h3", "", (i + 1) + " · " + title)); if (right) h.append(right); s.append(h); return s;
 }
 function bind(inp, obj, key, after) { inp.addEventListener("input", () => { obj[key] = inp.value; saveCamp(); if (after) after(); }); return inp; }
 function cardGame(c) {
  const s = card(0, "Jogo");
  const opts = M.games.map((g, i) => [String(i), gameLabel(g)]); opts.unshift(["", "Trocar pelo jogo do calendário…"]);
  const pick = K().select(opts, "");
  pick.addEventListener("change", () => { const g = M.games[Number(pick.value)]; if (!g) return; Object.assign(c, {match_date: g.match_date, match_time: g.match_time, opponent: g.opponent || c.opponent, venue: g.venue || ""}); saveCamp(); setTimeout(rerender, 900); });
  s.append(pick);
  const g = el("div", "tml-fields4");
  bind(K().field(g, "Competição", K().input("text", c.competition || "", {maxLength: 120})), c, "competition");
  bind(K().field(g, "Jornada", K().input("text", c.round_label || "", {maxLength: 40})), c, "round_label");
  bind(K().field(g, "Adversário", K().input("text", c.opponent || "", {maxLength: 120})), c, "opponent");
  bind(K().field(g, "Hotel / local", K().input("text", c.hotel || "", {maxLength: 160})), c, "hotel");
  bind(K().field(g, "Data do jogo", K().input("date", c.match_date)), c, "match_date");
  bind(K().field(g, "Hora do jogo", K().input("time", c.match_time || "")), c, "match_time");
  s.append(g);
  const logos = el("div", "tml-logos");
  logos.append(imagePicker("Logótipo do adversário (capa)", c.data.opponent_logo, id => { c.data.opponent_logo = id; saveCamp(); }));
  s.append(logos);
  return s;
 }
 // Dias do estágio: do primeiro dia com refeições (ou véspera) até ao dia do jogo.
 // Dias do estágio: os guardados (data.days) mais os que têm refeições; planos antigos começam na véspera e no dia do jogo.
 function campDays(c) {
  const set = new Set(Array.isArray(c.data.days) ? c.data.days : [addDays(c.match_date, -1), c.match_date]);
  for (const m of c.data.meals) set.add(m.day);
  return [...set].sort();
 }
 const setDays = (c, days) => { c.data.days = [...new Set(days)].sort(); };
 function cardMeals(c) {
  const right = el("span", "tr-muted", "Hora escrita à mão · a sugestão das regras aparece a cinzento");
  const s = card(1, "Refeições e horários", right);
  const days = campDays(c);
  const grid = el("div", "tml-mgrid"); grid.style.gridTemplateColumns = "150px repeat(" + MEALS.length + ", minmax(108px, 1fr))";
  grid.append(el("span"));
  for (const [, l] of MEALS) grid.append(el("span", "tr-muted tml-mhead", l));
  for (const day of days) {
   const rel = relDay(day);
   const h = el("div", "tml-mday");
   const hw = el("div", ""); hw.append(el("strong", "", dayShort(day)), el("span", "tr-muted", rel === 0 ? "Dia do jogo" : rel > 0 ? "D+" + rel : "D" + rel));
   const delDay = btn("tml-ico", "×", () => {
    const n = c.data.meals.filter(x => x.day === day).length;
    if (n && !confirm("Apagar " + dayLong(day) + " e as suas " + n + (n === 1 ? " refeição" : " refeições") + "? Deixa de aparecer no PDF.")) return;
    c.data.meals = c.data.meals.filter(x => x.day !== day); setDays(c, days.filter(d => d !== day)); saveCamp(); rerender();
   });
   delDay.setAttribute("aria-label", "Apagar o dia " + dayLong(day)); delDay.title = "Apagar o dia";
   h.append(hw, delDay); grid.append(h);
   for (const [type] of MEALS) {
    const m = c.data.meals.find(x => x.day === day && x.type === type), sug = suggestion(type, rel);
    const cellBox = el("div", "tml-mcell" + (m ? " is-on" : ""));
    if (m) {
     const t = K().input("time", m.time || "", {className: "tr-input tml-time"}); t.setAttribute("aria-label", MEAL[type] + " · " + dayLong(day));
     t.addEventListener("change", () => { m.time = t.value; saveCamp(); });
     const off = btn("tml-time-x", "×", () => { if (m.blocks.length && !confirm("Retirar " + MEAL[type] + "? A ementa desta refeição perde-se.")) return; c.data.meals.splice(c.data.meals.indexOf(m), 1); setDays(c, days); saveCamp(); rerender(); }); off.setAttribute("aria-label", "Retirar " + MEAL[type] + " · " + dayLong(day));
     // O × fica dentro do campo da hora.
     const row = el("div", "tml-mcell-row"); row.append(t, off); cellBox.append(row);
     if (sug) { const hint = btn("tml-sug-time", "Sugerido " + sug, () => { m.time = sug; t.value = sug; saveCamp(); }); hint.title = "Usar a hora sugerida"; cellBox.append(hint); }
    } else {
     const add = btn("tml-madd", "+", () => { c.data.meals.push({id: Math.random().toString(36).slice(2, 10), day, type, time: "", blocks: [], images: []}); saveCamp(); rerender(); });
     add.setAttribute("aria-label", "Adicionar " + MEAL[type] + " · " + dayLong(day));
     cellBox.append(add); if (sug) cellBox.append(el("span", "tml-sug-time is-static", sug));
    }
    grid.append(cellBox);
   }
  }
  const sc = el("div", "tml-grid-scroll"); sc.append(grid); s.append(sc);
  const dayBtns = el("div", "tml-addblock");
  dayBtns.append(btn("tr-ghost tr-small", "+ Dia antes", () => { setDays(c, [addDays(days[0] || c.match_date, -1), ...days]); saveCamp(); rerender(); }),
   btn("tr-ghost tr-small", "+ Dia depois", () => { setDays(c, [...days, addDays(days[days.length - 1] || c.match_date, 1)]); saveCamp(); rerender(); }));
  s.append(dayBtns);
  return s;
 }
 const sortedMeals = c => c.data.meals.slice().sort((a, b) => (a.day + (a.time || "99:99")).localeCompare(b.day + (b.time || "99:99")) || MEALS.findIndex(x => x[0] === a.type) - MEALS.findIndex(x => x[0] === b.type));
 function cardMenus(c) {
  const right = el("span", "tr-actions");
  const s = card(2, "Ementas", right);
  const meals = sortedMeals(c);
  if (!meals.length) { s.append(el("p", "tr-muted", "Marca primeiro as refeições no passo 2.")); return s; }
  if (!meals.some(m => m.id === M.meal)) M.meal = meals[0].id;
  const m = meals.find(x => x.id === M.meal);
  right.append(btn("tr-ghost tr-small", "Guardar como refeição-tipo", () => saveAsModelDialog(m)), btn("tr-ghost tr-small", "Copiar de outro estágio", () => copyMealDialog(m)),
   btn("tr-primary tr-small", "Importar refeição", () => importMealDialog(m)));
  const tabs = el("div", "tml-mtabs");
  for (const x of meals) { const b = btn("tml-mtab", dayShort(x.day) + " · " + (x.time || "--:--") + " " + MEAL[x.type], () => { M.meal = x.id; rerender(); }); b.setAttribute("aria-pressed", String(x.id === M.meal)); tabs.append(b); }
  s.append(tabs);
  const meta = el("div", "tml-fields4");
  bind(K().field(meta, "Local", K().input("text", m.place || "", {maxLength: 160, placeholder: "Ex.: Sala de refeições"})), m, "place");
  if (m.type === "coffee") { const e = K().field(meta, "Até às", K().input("time", m.end_time || "")); e.addEventListener("change", () => { m.end_time = e.value; saveCamp(); }); }
  s.append(meta);
  m.images = m.images || [];
  const imgs = el("div", "tml-logos");
  m.images.forEach((id, i) => imgs.append(imagePicker("Imagem " + (i + 1), id, nid => { if (nid) m.images[i] = nid; else m.images.splice(i, 1); saveCamp(); rerender(); })));
  if (m.images.length < 6) imgs.append(imagePicker("+ Imagem da refeição", null, nid => { if (nid) { m.images.push(nid); saveCamp(); rerender(); } }));
  s.append(imgs);
  if (!m.blocks.length) {
   const hint = el("div", "tml-import-hint");
   const sug = M.models.filter(x => x.meal_type === m.type);
   hint.append(el("span", "tr-muted", sug.length ? "Começa por uma refeição-tipo: " : "Sem refeições-tipo de " + MEAL[m.type].toLocaleLowerCase("pt-PT") + ". "));
   for (const x of sug.slice(0, 4)) hint.append(btn("tr-chip", x.name, () => { m.blocks = clone(x.data.blocks); if (x.data.place) m.place = x.data.place; saveCamp(); rerender(); K().say("«" + x.name + "» importado. Muda só o que for preciso."); }));
   s.append(hint);
  }
  blocksEditor(s, m, saveCamp);
  return s;
 }
 // Blocos de uma refeição (estágio ou refeição-tipo): arrastar, título, instrução e itens.
 function blocksEditor(host, m, save) {
  const blocksBox = el("div", "tml-blocks"); host.append(blocksBox);
  sortable(blocksBox, ".tml-block", (from, to) => { moveIn(m.blocks, from, to); save(); rerender(); });
  m.blocks.forEach((b, bi) => {
   const box = el("div", "tml-block");
   const bh = el("div", "tml-block-head");
   bh.append(grip("Bloco " + b.title), el("span", "tr-pill", (BLOCKS.find(x => x[0] === b.kind) || BLOCKS[3])[1]));
   const title = K().input("text", b.title, {maxLength: 160, className: "tr-input tml-btitle"}); title.setAttribute("aria-label", "Título do bloco");
   title.addEventListener("input", () => { b.title = title.value; if (title.value.trim()) save(); });
   bh.append(title, K().moreMenu("Ações do bloco", [["Apagar bloco", () => { m.blocks.splice(bi, 1); save(); rerender(); }, true]]));
   const ins = K().input("text", b.instruction || "", {maxLength: 400, placeholder: "Instrução (ex.: pratos rasos grandes, mín. 24 cm)", className: "tr-input tml-instr"});
   ins.addEventListener("input", () => { b.instruction = ins.value; save(); });
   box.append(bh, ins, itemList(b.items, save, {sections: b.kind === "buffet", notes: true}));
   blocksBox.append(box);
  });
  const add = el("div", "tml-addblock");
  for (const [k, l, t] of BLOCKS) add.append(btn("tr-ghost tr-small", "+ " + l, () => { m.blocks.push({kind: k, title: t || l, instruction: "", items: []}); save(); rerender(); }));
  host.append(add);
 }
 // Importar uma refeição-tipo: copia local, blocos, instruções, notas e alimentos; depois muda-se só o que for preciso.
 function importMealDialog(target) {
  const ui = K().dialog("Importar refeição · " + MEAL[target.type]);
  const same = M.models.filter(x => x.meal_type === target.type), others = M.models.filter(x => x.meal_type !== target.type);
  if (!M.models.length) { ui.fields.append(el("p", "tr-muted", "Ainda não tens refeições-tipo nesta equipa. Cria-as em Modelos › Refeições-tipo.")); K().submitWith(ui, "Fechar", async () => {}); return; }
  const list = el("div", "tml-import");
  let chosen = (same[0] || others[0]).id;
  const paint = () => {
   list.replaceChildren();
   const group = (label, arr) => { if (!arr.length) return; list.append(el("span", "tr-muted tml-side-k", label)); for (const x of arr) {
    const b = btn("tml-import-item", "", () => { chosen = x.id; paint(); }); b.setAttribute("aria-pressed", String(chosen === x.id));
    const n = x.data.blocks.reduce((a, bl) => a + bl.items.filter(i => !i.type || i.type === "item").length, 0);
    b.append(el("strong", "", x.name), el("span", "tr-muted", MEAL[x.meal_type] + " · " + x.data.blocks.length + (x.data.blocks.length === 1 ? " bloco" : " blocos") + " · " + n + " alimentos"));
    list.append(b); } };
   group("Refeições-tipo de " + MEAL[target.type].toLocaleLowerCase("pt-PT"), same); group("Outras refeições-tipo", others);
  };
  paint(); ui.fields.append(list);
  if (target.blocks.length) ui.fields.append(el("p", "tr-muted", "Os blocos atuais desta refeição são substituídos."));
  K().submitWith(ui, "Importar", async () => {
   const x = M.models.find(y => y.id === chosen); if (!x) return;
   target.blocks = clone(x.data.blocks); if (x.data.place) target.place = x.data.place; saveCamp(); rerender(); K().say("«" + x.name + "» importado. Muda só o que for preciso.");
  });
 }
 function saveAsModelDialog(m) {
  const ui = K().dialog("Guardar como refeição-tipo");
  const name = K().field(ui.fields, "Nome do modelo", K().input("text", MEAL[m.type] + " ", {maxLength: 120, placeholder: "Ex.: Jantar MD-1"}));
  ui.fields.append(el("p", "tr-muted", "Guarda o local, os blocos, as instruções, as notas e os alimentos desta refeição."));
  K().submitWith(ui, "Guardar modelo", async () => {
   await api("/meal-models", "POST", {name: name.value.trim(), meal_type: m.type, data: {place: m.place || "", blocks: m.blocks}});
   M.models = (await api("/meal-models")).models; K().say("Modelo guardado.");
  });
 }
 async function copyMealDialog(target) {
  const ui = K().dialog("Copiar ementa para " + MEAL[target.type]);
  const opts = [];
  const all = await Promise.all(M.camps.map(x => x.id === M.camp.id ? Promise.resolve(M.camp) : api("/camps/" + x.id).catch(() => null)));
  all.filter(Boolean).forEach(cp => cp.data.meals.forEach(mm => { if (mm.id !== target.id && mm.blocks.length) opts.push([cp.id + "|" + mm.id, campTitle(cp) + " · " + dayShort(mm.day) + " · " + MEAL[mm.type]]); }));
  if (!opts.length) { ui.fields.append(el("p", "tr-muted", "Ainda não há outras refeições com ementa para copiar.")); K().submitWith(ui, "Fechar", async () => {}); return; }
  const sel = K().field(ui.fields, "Copiar de", K().select(opts, opts.find(o => o[1].endsWith(MEAL[target.type]))?.[0] || opts[0][0]));
  ui.fields.append(el("p", "tr-muted", "Os blocos atuais desta refeição são substituídos."));
  K().submitWith(ui, "Copiar", async () => {
   const [cid, mid] = sel.value.split("|"), src = all.find(x => x && x.id === cid).data.meals.find(x => x.id === mid);
   target.blocks = clone(src.blocks); if (!target.place) target.place = src.place || ""; saveCamp(); rerender();
  });
 }
 // Imagens: reduz no browser e envia; mostra a miniatura.
 function imagePicker(label, id, onChange) {
  const box = el("div", "tml-img");
  const f = K().input("file", null); f.accept = "image/png,image/jpeg,image/webp"; f.hidden = true;
  const face = btn("tml-img-face", "", () => f.click());
  if (id) { const im = el("img"); im.src = imgUrl(id); im.alt = ""; face.append(im); } else face.append(el("span", "tr-muted", label));
  face.setAttribute("aria-label", label);
  f.addEventListener("change", async () => {
   const file = f.files && f.files[0]; if (!file) return;
   try { const data = await shrink(file); const r = await api("/images", "POST", {image: data}); onChange(r.id); rerender(); }
   catch (e) { K().say(msg(e), true); }
  });
  box.append(face, f);
  if (id) { const rm = btn("tml-ico is-danger", "×", () => { onChange(null); rerender(); }); rm.setAttribute("aria-label", "Retirar imagem"); box.append(rm); }
  return box;
 }
 const shrink = file => new Promise((resolve, reject) => {
  const url = URL.createObjectURL(file), img = new Image();
  img.onload = () => {
   try {
    const k = Math.min(1, 1800 / Math.max(img.naturalWidth, img.naturalHeight)), cv = document.createElement("canvas");
    cv.width = Math.max(1, Math.round(img.naturalWidth * k)); cv.height = Math.max(1, Math.round(img.naturalHeight * k));
    cv.getContext("2d").drawImage(img, 0, 0, cv.width, cv.height);
    const png = /png|webp/.test(file.type);
    resolve(cv.toDataURL(png ? "image/png" : "image/jpeg", .88).split(",")[1]);
   } catch (e) { reject(Error("invalid_meal_image")); } finally { URL.revokeObjectURL(url); }
  };
  img.onerror = () => { URL.revokeObjectURL(url); reject(Error("invalid_meal_image")); };
  img.src = url;
 });
 // Pontos das guidelines numerados: só os pontos (as notas e as imagens não têm número).
 function numbered(tpl) {
  return (tpl.sections || []).map((s, si) => { let n = 0; return {title: (si + 1) + ". " + s.title, items: s.items.map((it, ii) => ({...it, key: it.id || si + "." + ii, n: it.type === "point" ? (si + 1) + "." + (++n) : ""}))}; });
 }
 function cardGuidelines(c) {
  const s = card(3, "Guidelines");
  if (!M.templates.length) { s.append(el("p", "tr-muted", "Ainda não tens indicações gerais nesta equipa. Cria-as em Modelos."), btn("tr-ghost tr-small", "Ir para Modelos", () => { M.sub = "info"; M.camp = null; rerender(); })); return s; }
  const seg = el("div", "tml-chips");
  for (const t of M.templates) { const b = btn("tr-chip", t.name, () => { c.template_id = t.id; saveCamp(); rerender(); }); b.setAttribute("aria-pressed", String(c.template_id === t.id)); seg.append(b); }
  s.append(seg, el("p", "tr-muted", "Os teus modelos nesta equipa. Desliga pontos só para este estágio."));
  const tpl = M.templates.find(t => t.id === c.template_id);
  if (!tpl) return s;
  const off = new Set(c.data.guideline_off || []);
  for (const sec of numbered(tpl.data)) {
   const box = el("div", "tml-gsec"); box.append(el("strong", "", sec.title));
   for (const it of sec.items) {
    const l = el("label", "tml-check" + (it.type === "note" ? " is-note" : ""));
    const cb = checkbox(); cb.checked = !off.has(it.key);
    cb.addEventListener("change", () => { if (cb.checked) off.delete(it.key); else off.add(it.key); c.data.guideline_off = [...off]; saveCamp(); });
    l.append(cb, el("span", "", (it.n ? it.n + " " : "") + (it.type === "image" ? "Imagem" + (it.text ? " · " + it.text : "") : it.text)));
    box.append(l);
   }
   s.append(box);
  }
  return s;
 }
 function cardGenerate(c) {
  const right = el("span", "tr-actions");
  right.append(btn("tr-ghost", "Pré-visualizar", () => preview(false)), btn("tr-primary", "Gerar PDF", () => preview(true)));
  const s = card(4, "Gerar plano de refeições", right);
  const row = el("div", "tml-gen");
  const lay = el("div", "tml-layouts");
  for (const [k, l, d] of LAYOUTS) {
   const b = btn("tml-layout", "", () => { c.data.layout = k; saveCamp(); rerender(); }); b.setAttribute("aria-pressed", String((c.data.layout || "classic") === k));
   const th = el("span", "tml-thumb is-" + k); th.append(el("i"), el("i"), el("i"));
   b.append(th, el("strong", "", l), el("span", "tr-muted", d)); lay.append(b);
  }
  const order = el("div", "tml-parts");
  order.append(el("span", "tr-muted", "Ordem e partes do documento"));
  const parts = c.data.parts = c.data.parts && c.data.parts.length ? c.data.parts : Object.keys(PARTS).map(p => [p, true]);
  const partRows = el("div", "tml-part-rows"); order.append(partRows);
  sortable(partRows, ".tml-part", (from, to) => { moveIn(parts, from, to); saveCamp(); rerender(); });
  parts.forEach((p, i) => {
   const r = el("div", "tml-part");
   const cb = checkbox(); cb.checked = !!p[1]; cb.setAttribute("aria-label", "Incluir " + PARTS[p[0]]);
   cb.addEventListener("change", () => { p[1] = cb.checked; saveCamp(); });
   r.append(grip(PARTS[p[0]]), cb, el("span", "", PARTS[p[0]])); partRows.append(r);
  });
  row.append(lay, order); s.append(row);
  if ((c.data.layout || "classic") === "visual") { const ci = el("div", "tml-logos"); ci.append(imagePicker("Imagem de capa", c.data.cover_image, id => { c.data.cover_image = id; saveCamp(); rerender(); })); s.append(ci); }
  s.append(el("p", "tr-muted", "Ficheiro: " + fileName(c) + ".pdf"));
  return s;
 }
 const slug = t => String(t || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^A-Za-z0-9]+/g, "_").replace(/^_|_$/g, "");
 const fileName = c => [slug(c.round_label), "Plano_Refeicoes", slug(c.opponent), c.match_date.split("-").reverse().map(Number).join("."), (c.match_time || "").replace(":", "h")].filter(Boolean).join("_");

 /* ---------- PDF do estágio ---------- */
 const P = (cls, text) => { const n = document.createElement("div"); n.className = cls; if (text != null) n.textContent = text; return n; };
 function teamName() { const t = K().data.team; return t.club + " | Nutrição | " + K().seasonOf(M.camp.match_date); }
 function logoImg(src, cls) { const i = document.createElement("img"); i.src = src; i.alt = ""; i.className = cls; return i; }
 function newPage(extra) { const p = P("tml-page" + (extra ? " " + extra : "")); const body = P("tml-page-body"); p.append(body); p.body = body; return p; }
 function buildPages(c) {
  const layout = c.data.layout || "classic", parts = (c.data.parts || []).filter(p => p[1]).map(p => p[0]);
  const tpl = c.template ? c.template.data : null;
  const off = new Set(c.data.guideline_off || []);
  const meals = sortedMeals(c);
  const t = K().data.team;
  const pages = [];
  let flow = null, secN = 0;
  const flowPage = () => { if (!flow) { flow = newPage("is-flow is-" + layout); pages.push(flow); if (layout === "compact" && pages.length === 1) flow.body.append(compactHead(c, t)); } return flow; };
  for (const part of parts) {
   if (part === "cover") { flow = null; if (layout !== "compact") pages.push(cover(c, t, layout)); continue; }
   if (part === "guidelines" && tpl) { const f = flowPage(); if (layout !== "compact") f.body.append(P("tml-doc-title", "Plano de refeições")); if (tpl.intro) f.body.append(P("tml-p", tpl.intro)); const g = guidelines(tpl, off, layout); secN += g.count; f.body.append(g); continue; }
   if (part === "schedule") { flowPage().body.append(schedule(c, meals, secN ? ++secN : 0)); continue; }
   if (part === "contacts" && tpl) { flowPage().body.append(contacts(tpl, secN ? ++secN : 0)); continue; }
   if (part === "meals") {
    if (layout === "compact") { const f = flowPage(); for (const m of meals) f.body.append(mealBlock(m, layout)); }
    else { flow = null; for (const m of meals) { const p = newPage("is-meal is-" + layout); p.body.append(mealBlock(m, layout)); pages.push(p); } }
   }
  }
  pages.forEach((p, i) => { const ft = P("tml-foot"); ft.append(P("", teamName()), P("tml-num", String(i + 1))); p.append(ft); });
  return pages;
 }
 function cover(c, t, layout) {
  const p = newPage("is-cover is-" + layout);
  if (layout === "visual" && c.data.cover_image) p.body.append(logoImg(imgUrl(c.data.cover_image), "tml-cover-img"));
  const box = P("tml-cover");
  const words = P("tml-cover-words");
  words.append(P("tml-cover-title", "Plano de refeições"), P("tml-cover-sub", campTitle(c)), P("tml-cover-date", dayLong(c.match_date)), P("tml-cover-date", c.match_time || ""));
  const logos = P("tml-cover-logos");
  if (c.data.opponent_logo) logos.append(logoImg(imgUrl(c.data.opponent_logo), "tml-logo"));
  if (t.has_emblem) logos.append(logoImg(K().emblemUrl(t.id), "tml-logo"));
  box.append(words, logos); p.body.append(box);
  return p;
 }
 function compactHead(c, t) {
  const h = P("tml-chead"), w = P("");
  w.append(P("tml-chead-title", "Plano de refeições · " + campTitle(c)), P("tml-muted", dayLong(c.match_date) + (c.match_time ? " · " + c.match_time : "") + (c.hotel ? " · " + c.hotel : "")));
  const logos = P("tml-cover-logos is-small");
  if (c.data.opponent_logo) logos.append(logoImg(imgUrl(c.data.opponent_logo), "tml-logo"));
  if (t.has_emblem) logos.append(logoImg(K().emblemUrl(t.id), "tml-logo"));
  h.append(w, logos); return h;
 }
 // No PDF só entram as secções com pontos ligados; a numeração refaz-se com as que ficam.
 function guidelines(tpl, off, layout) {
  const box = P("tml-guides" + (layout === "compact" ? " is-cols" : ""));
  let vi = 0;
  (tpl.sections || []).forEach((sec, si) => {
   const items = sec.items.map((it, ii) => ({...it, key: it.id || si + "." + ii})).filter(it => !off.has(it.key)); if (!items.length) return;
   vi++; let n = 0;
   const s = P("tml-gsection"); s.append(P("tml-h", vi + ". " + sec.title));
   for (const it of items) {
    if (it.type === "image") { const f = P("tml-figure"); f.append(logoImg(imgUrl(it.image), "")); if (it.text) f.append(P("tml-caption", it.text)); s.append(f); }
    else if (it.type === "note") s.append(P("tml-note-p", it.text));
    else { const r = P("tml-point"); r.append(P("tml-pn", vi + "." + (++n) + "."), P("", it.text)); s.append(r); }
   }
   box.append(s);
  });
  box.count = vi;
  return box;
 }
 function schedule(c, meals, n) {
  const s = P("tml-gsection");
  s.append(P("tml-h", (n ? n + ". " : "") + "Horários"));
  const used = MEALS.filter(([k]) => meals.some(m => m.type === k));
  const days = [...new Set(meals.map(m => m.day))].sort();
  const tb = document.createElement("table"); tb.className = "tml-table";
  const hr = tb.insertRow(); hr.insertCell().textContent = ""; for (const [, l] of used) hr.insertCell().textContent = l;
  for (const d of days) { const r = tb.insertRow(); r.insertCell().textContent = dayRow(d); for (const [k] of used) { const m = meals.find(x => x.day === d && x.type === k); r.insertCell().textContent = m ? ((m.time || "") + (m.end_time ? "-" + m.end_time : "") || "a definir") : "-"; } }
  s.append(tb); return s;
 }
 function contacts(tpl, n) {
  const ct = tpl.contact || {}; if (!Object.values(ct).some(Boolean)) return P("");
  const s = P("tml-gsection"); s.append(P("tml-h", (n ? n + ". " : "") + "Contactos"));
  const row = P("tml-contact");
  row.append(P("tml-p", ct.message || "O plano de refeições está sujeito a alterações. Algum comentário, dúvida ou questão, poderá ser feito para os contactos abaixo enumerados."));
  const who = P("tml-who");
  if (ct.photo) who.append(logoImg(imgUrl(ct.photo), "tml-photo"));
  const w = P(""); w.append(P("", ct.name || ""), P("tml-muted", [ct.role, ct.license].filter(Boolean).join(" ")), P("tml-muted", ct.email || ""), P("tml-muted", ct.phone || ""));
  who.append(w); row.append(who); s.append(row); return s;
 }
 // Notas e instruções saem em cor neutra; o alimento leva a sua nota entre parênteses.
 const pdfItem = it => it.type === "note" ? P("tml-it is-note", it.text) : it.type === "instruction" ? P("tml-it is-instruction", it.text) : P("tml-it", it.text + (it.note ? " (" + it.note + ")" : ""));
 const VISUAL = ["#DDF0C8", "#FCE3BE", "#EDEDF0", "#CDEBFA", "#F6D6E4", "#E4DDF7"];
 function mealBlock(m, layout) {
  const b = P("tml-meal");
  b.append(P("tml-muted", dayLong(m.day)), P("tml-meal-title", (m.time ? m.time + (m.end_time ? "-" + m.end_time : "") + " " : "") + MEAL[m.type]));
  if (m.place) b.append(P("tml-muted", m.place));
  if (layout === "visual" && m.images && m.images[0]) b.append(logoImg(imgUrl(m.images[0]), "tml-meal-img"));
  for (const bl of m.blocks) {
   const box = P("tml-mblock"); box.append(P("tml-h2", bl.title)); if (bl.instruction) box.append(P("tml-muted", bl.instruction));
   if (layout === "visual" && bl.kind === "buffet") {
    const cards = P("tml-vcards"); let cur = null, i = 0;
    for (const it of bl.items) {
     if (it.type === "section") { cur = P("tml-vcard"); cur.style.background = VISUAL[i++ % VISUAL.length]; cur.append(P("tml-vcard-h", it.text)); cards.append(cur); continue; }
     if (!cur) { cur = P("tml-vcard"); cur.style.background = VISUAL[i++ % VISUAL.length]; cards.append(cur); }
     cur.append(pdfItem(it));
    }
    box.append(cards);
   } else {
    for (const it of bl.items) box.append(it.type === "section" ? P("tml-sec", it.text) : pdfItem(it));
   }
   b.append(box);
  }
  if (m.images && m.images.length) { const g = P("tml-meal-imgs"); for (const id of (layout === "visual" ? m.images.slice(1) : m.images)) g.append(logoImg(imgUrl(id), "")); if (g.childNodes.length) b.append(g); }
  return b;
 }
 function preview(printNow) {
  const c = M.camp;
  if (!c.template && (c.data.parts || []).some(p => p[1] && (p[0] === "guidelines" || p[0] === "contacts"))) K().say("Sem modelo de guidelines: o plano sai sem guidelines nem contactos.", true);
  const pages = buildPages(c);
  if (printNow) return printSheet(pages, fileName(c));
  const ov = el("div", "tml-preview"); ov.setAttribute("role", "dialog"); ov.setAttribute("aria-label", "Pré-visualização do plano de refeições");
  const bar = el("div", "tml-preview-bar");
  bar.append(el("strong", "", fileName(c) + ".pdf"), btn("tr-ghost", "Fechar", () => ov.remove()), btn("tr-primary", "Gerar PDF", () => printSheet(buildPages(c), fileName(c))));
  const sheet = el("div", "tml-preview-pages"); for (const p of pages) sheet.append(p);
  ov.append(bar, sheet); document.body.append(ov);
  const esc = e => { if (e.key === "Escape") { ov.remove(); document.removeEventListener("keydown", esc); } };
  document.addEventListener("keydown", esc);
 }
 function printSheet(pages, name) {
  document.getElementById("tml-print-sheet")?.remove();
  const sheet = document.createElement("div"); sheet.id = "tml-print-sheet";
  for (const p of pages) sheet.append(p.cloneNode(true));
  document.body.append(sheet);
  const old = document.title; document.title = name;
  const done = () => { sheet.remove(); document.title = old; };
  window.addEventListener("afterprint", done, {once: true});
  // Espera pelas imagens antes de imprimir.
  Promise.all([...sheet.querySelectorAll("img")].map(i => i.complete ? null : new Promise(r => { i.onload = i.onerror = r; }))).then(() => window.print());
 }

 /* ---------- Semanal: PDF para a cozinha ---------- */
 function weekPdf() {
  const p = newPage("is-week");
  const days = weekDays();
  p.body.append(P("tml-doc-title", "Menu semanal · centro de treinos"), P("tml-muted", dayLong(days[0]) + " – " + dayLong(days[6])));
  if (M.wk.base.length) { const b = P("tml-gsection"); b.append(P("tml-h", "Pequeno-almoço base"), P("tml-p", itemsText(M.wk.base))); p.body.append(b); }
  const tb = document.createElement("table"); tb.className = "tml-table tml-week-table";
  const hr = tb.insertRow(); hr.insertCell().textContent = ""; for (const d of days) hr.insertCell().textContent = dayShort(d);
  const rows = [["Pequeno-almoço (do dia)", d => itemsText(d.breakfast)], ...LUNCH.map(([k, l]) => ["Almoço · " + l, d => itemsText(d.lunch && d.lunch[k])]), ["Lanche", d => itemsText(d.snack)]];
  for (const [l, f] of rows) { const r = tb.insertRow(); r.insertCell().textContent = l; for (const d of days) { const x = M.wk.days[d]; r.insertCell().textContent = x ? (x.closed ? "Sem serviço" : f(x) || "—") : "—"; } }
  p.body.append(tb);
  const t = K().data.team; const ft = P("tml-foot"); ft.append(P("", t.club + " | Nutrição | " + K().seasonOf(M.week)), P("tml-num", "1")); p.append(ft);
  p.classList.add("is-landscape-week");
  printSheet([p], "Menu_semanal_" + slug(t.name) + "_" + M.week);
 }

 /* ---------- Modelos (indicações gerais, refeições-tipo, biblioteca, regras) ---------- */
 function renderInfo(body) {
  const wrap = el("div", "tml-info"), side = el("div", "tml-info-side"), main = el("div", "tml-info-main");
  side.append(el("span", "tr-muted tml-side-hint", "Os teus modelos nesta equipa: só tu os vês e não passam para outras equipas."), el("span", "tr-muted tml-side-k", "Indicações gerais"));
  if (!M.tpl || !M.templates.some(t => t.id === M.tpl)) M.tpl = (M.templates[0] || {}).id || null;
  for (const t of M.templates) {
   const b = btn("tml-side-item", "", () => { M.info = "template"; M.tpl = t.id; rerender(); });
   b.setAttribute("aria-pressed", String(M.info === "template" && M.tpl === t.id));
   b.append(el("strong", "", t.name), el("span", "tr-muted", (t.is_default ? "Predefinido · " : "") + "editado a " + K().dnum(t.updated_at.slice(0, 10))));
   side.append(b);
  }
  side.append(btn("tr-ghost tr-small", "+ Novas indicações gerais", () => newTemplate()));
  side.append(el("span", "tr-muted tml-side-k tml-side-group", "Refeições-tipo"));
  for (const x of M.models) {
   const b = btn("tml-side-item", "", () => { M.info = "meal"; M.mm = x.id; rerender(); });
   b.setAttribute("aria-pressed", String(M.info === "meal" && M.mm === x.id));
   b.append(el("strong", "", x.name), el("span", "tr-muted", MEAL[x.meal_type])); side.append(b);
  }
  side.append(btn("tr-ghost tr-small", "+ Nova refeição-tipo", () => newMealModel()));
  const lb = btn("tml-side-item is-rules", "", () => { M.info = "library"; rerender(); }); lb.setAttribute("aria-pressed", String(M.info === "library"));
  lb.append(el("strong", "", "Biblioteca de itens"), el("span", "tr-muted", M.lib.length + (M.lib.length === 1 ? " item" : " itens") + " · alimentos, notas e instruções"));
  side.append(lb);
  const rb = btn("tml-side-item is-rules", "", () => { M.info = "rules"; rerender(); }); rb.setAttribute("aria-pressed", String(M.info === "rules"));
  rb.append(el("strong", "", "Regras de horários"), el("span", "tr-muted", "Sugestão de horas a partir do início do jogo"));
  side.append(rb);
  wrap.append(side, main); body.append(wrap);
  if (M.info === "rules") return renderRules(main);
  if (M.info === "library") return renderLibrary(main);
  if (M.info === "meal") { const x = M.models.find(y => y.id === M.mm); if (x) return renderMealModel(main, x); M.info = "template"; }
  const t = M.templates.find(x => x.id === M.tpl);
  if (!t) { const c = el("section", "tr-card tr-empty"); c.append(el("h3", "", "Ainda não tens indicações gerais"), el("p", "tr-muted", "Cria as orientações para o catering. Podes ter várias (ex.: estágio padrão, jogo cedo)."), btn("tr-ghost tr-pill-btn", "+ Novas indicações gerais", () => newTemplate())); main.append(c); return; }
  renderTemplate(main, t);
 }
 async function newTemplate() {
  const name = prompt("Nome das indicações gerais", M.templates.length ? "Novas indicações gerais" : "Estágio padrão"); if (!name || !name.trim()) return;
  const me = M.me || {};
  const data = {intro: "Este documento fornece as orientações necessárias para que as refeições em estágio da equipa decorram de acordo com o rigor, condições e contexto que pretendemos.",
   sections: [{title: "Orientação para preparação/confeção", items: []}, {title: "Sopas, legumes e saladas", items: []}, {title: "Carnes e peixes", items: []}, {title: "Disposição e apresentação do catering", items: []}],
   contact: {name: me.name || "", role: "Nutricionista", email: me.email || "", message: "O plano de refeições está sujeito a alterações. Algum comentário, dúvida ou questão, poderá ser feito para os contactos abaixo enumerados. Obrigado pela atenção, agradecemos o cuidado."}};
  try { const r = await api("/templates", "POST", {name: name.trim(), data}); M.templates = (await api("/templates")).templates; M.tpl = r.id; M.info = "template"; M.sub = "info"; rerender(); }
  catch (e) { K().say(msg(e), true); }
 }
 const saveTpl = t => autosave(() => api("/templates/" + t.id, "PUT", {name: t.name, data: t.data}).then(() => { t.updated_at = new Date().toISOString(); }));
 function renderTemplate(main, t) {
  const d = t.data;
  d.sections = d.sections || []; d.contact = d.contact || {};
  const head = el("div", "tml-tpl-head");
  const name = K().input("text", t.name, {maxLength: 120, className: "tr-input tml-tpl-name"}); name.setAttribute("aria-label", "Nome do modelo");
  name.addEventListener("input", () => { t.name = name.value; if (name.value.trim()) saveTpl(t); });
  head.append(name, el("span", "tml-save tr-muted", M.saveState), K().moreMenu("Ações do modelo", [
   ["Definir como predefinido", async () => { try { await api("/templates/" + t.id, "PUT", {name: t.name, data: t.data, is_default: true}); M.templates = (await api("/templates")).templates; rerender(); } catch (e) { K().say(msg(e), true); } }],
   ["Duplicar", async () => { try { const r = await api("/templates/" + t.id + "/duplicate", "POST"); M.templates = (await api("/templates")).templates; M.tpl = r.id; rerender(); } catch (e) { K().say(msg(e), true); } }],
   ["Apagar modelo", async () => { if (!confirm("Apagar o modelo «" + t.name + "»?")) return; try { await api("/templates/" + t.id, "DELETE"); M.templates = (await api("/templates")).templates; M.tpl = null; rerender(); } catch (e) { K().say(msg(e), true); } }, true]]));
  main.append(head);
  const intro = el("section", "tr-card tml-card"); intro.append(el("span", "tr-muted tml-side-k", "Introdução"));
  const ta = el("textarea", "tr-input tml-ta"); ta.value = d.intro || ""; ta.rows = 3; ta.maxLength = 2000; ta.setAttribute("aria-label", "Introdução");
  ta.addEventListener("input", () => { d.intro = ta.value; saveTpl(t); }); intro.append(ta); main.append(intro);
  const secs = el("div", "tml-secs");
  main.append(secs);
  sortable(secs, ".tml-sec", (from, to, kb) => { moveIn(d.sections, from, to); saveTpl(t); rerender(); if (kb) document.querySelectorAll("#team-report-panel .tml-sec > .tml-sec-head .tml-grip")[to]?.focus(); });
  d.sections.forEach((s, si) => {
   const card = el("section", "tr-card tml-card tml-sec");
   const h = el("div", "tml-sec-head");
   h.append(grip("Secção " + (si + 1)), el("span", "tml-sec-n", (si + 1) + "."));
   const st = K().input("text", s.title, {maxLength: 160, className: "tr-input tml-sec-title"}); st.setAttribute("aria-label", "Título da secção " + (si + 1));
   st.addEventListener("input", () => { s.title = st.value; if (st.value.trim()) saveTpl(t); });
   h.append(st, K().moreMenu("Ações da secção", [
    ["Apagar secção", () => { if (s.items.length && !confirm("Apagar a secção «" + s.title + "» e os seus pontos?")) return; d.sections.splice(si, 1); saveTpl(t); rerender(); }, true]]));
   card.append(h);
   const rows = el("div", "tml-gitems");
   sortable(rows, ".tml-gitem", (from, to, kb) => { moveIn(s.items, from, to); saveTpl(t); rerender(); if (kb) document.querySelectorAll("#team-report-panel .tml-sec")[si]?.querySelectorAll(".tml-gitem .tml-grip")[to]?.focus(); });
   card.append(rows);
   let n = 0;
   s.items.forEach((it, ii) => {
    const row = el("div", "tml-gitem is-" + it.type);
    const lab = el("span", "tml-gnum", it.type === "point" ? (si + 1) + "." + (++n) : "");
    let fieldEl;
    if (it.type === "image") {
     fieldEl = el("div", "tml-gimg");
     fieldEl.append(imagePicker("Escolher imagem", it.image, id => { if (id) { it.image = id; saveTpl(t); rerender(); } else { s.items.splice(ii, 1); saveTpl(t); rerender(); } }));
     const cap = K().input("text", it.text || "", {maxLength: 300, placeholder: "Legenda (ex.: Representação gráfica da ordem e organização pretendida)"});
     cap.addEventListener("input", () => { it.text = cap.value; saveTpl(t); }); fieldEl.append(cap);
    } else {
     fieldEl = el("textarea", "tr-input tml-ta" + (it.type === "note" ? " is-note" : "")); fieldEl.rows = 2; fieldEl.value = it.text || ""; fieldEl.maxLength = 2000;
     fieldEl.placeholder = it.type === "note" ? "Nota (sem número, aparece em cor neutra)" : "Texto do ponto";
     fieldEl.setAttribute("aria-label", it.type === "note" ? "Nota" : "Ponto " + lab.textContent);
     // A caixa cresce com o texto (pontos longos, como o 1.7, ficam inteiros à vista).
     const fit = n => { n.style.height = "auto"; n.style.height = n.scrollHeight + 2 + "px"; };
     fieldEl.addEventListener("input", () => { it.text = fieldEl.value; fit(fieldEl); saveTpl(t); });
     requestAnimationFrame(() => fit(fieldEl));
    }
    const acts = el("span", "tml-item-acts");
    const del = btn("tml-ico is-danger", "×", () => { s.items.splice(ii, 1); saveTpl(t); rerender(); }); del.setAttribute("aria-label", "Apagar");
    acts.append(del);
    row.append(grip(it.type === "point" ? "Ponto " + lab.textContent : it.type === "note" ? "Nota" : "Imagem"), lab, fieldEl, acts); rows.append(row);
   });
   const adds = el("div", "tml-addblock");
   adds.append(btn("tr-ghost tr-small", "+ Ponto", () => { s.items.push({id: Math.random().toString(36).slice(2, 12), type: "point", text: ""}); rerender(); }),
    imageAdd(s, t), btn("tr-ghost tr-small", "+ Nota", () => { s.items.push({id: Math.random().toString(36).slice(2, 12), type: "note", text: ""}); rerender(); }));
   card.append(adds); secs.append(card);
  });
  main.append(btn("tr-ghost tr-small tml-addsec", "+ Adicionar secção", () => { const title = prompt("Título da secção"); if (title && title.trim()) { d.sections.push({title: title.trim(), items: []}); saveTpl(t); rerender(); } }));
  // Contactos: último bloco de cada modelo.
  const ct = d.contact, cc = el("section", "tr-card tml-card");
  const ch = el("div", "tr-card-head"); ch.append(el("h3", "", "Contactos"), el("span", "tr-muted", "Último bloco do documento")); cc.append(ch);
  const g = el("div", "tml-fields4");
  for (const [k, l, lim] of [["name", "Nome", 120], ["role", "Função", 120], ["license", "Cédula", 60], ["email", "Email", 160], ["phone", "Telefone", 40]]) {
   const i = K().field(g, l, K().input(k === "email" ? "email" : "text", ct[k] || "", {maxLength: lim})); i.addEventListener("input", () => { ct[k] = i.value; saveTpl(t); });
  }
  cc.append(g);
  const mta = el("textarea", "tr-input tml-ta"); mta.rows = 2; mta.value = ct.message || ""; mta.maxLength = 600; mta.setAttribute("aria-label", "Mensagem final");
  mta.addEventListener("input", () => { ct.message = mta.value; saveTpl(t); });
  const ph = el("div", "tml-logos"); ph.append(imagePicker("Fotografia", ct.photo, id => { ct.photo = id || ""; saveTpl(t); rerender(); }));
  cc.append(K().field(el("div"), "Mensagem final", mta).parentNode, ph);
  main.append(cc);
 }
 function imageAdd(s, t) {
  const f = K().input("file", null); f.accept = "image/png,image/jpeg,image/webp"; f.hidden = true;
  const b = btn("tr-ghost tr-small", "+ Imagem", () => f.click());
  f.addEventListener("change", async () => { const file = f.files && f.files[0]; if (!file) return; try { const r = await api("/images", "POST", {image: await shrink(file)}); s.items.push({id: Math.random().toString(36).slice(2, 12), type: "image", image: r.id, text: ""}); saveTpl(t); rerender(); } catch (e) { K().say(msg(e), true); } });
  const w = el("span"); w.append(b, f); return w;
 }
 async function newMealModel() {
  const ui = K().dialog("Nova refeição-tipo");
  const name = K().field(ui.fields, "Nome", K().input("text", "", {maxLength: 120, placeholder: "Ex.: Jantar MD"}));
  const type = K().field(ui.fields, "Refeição", K().select(MEALS, "dinner"));
  // Começar a partir de um modelo já criado e depois mudar o que for preciso.
  const from = K().field(ui.fields, "Começar a partir de", K().select([["", "Em branco"], ...M.models.map(x => [x.id, x.name + " · " + MEAL[x.meal_type]])], ""));
  from.addEventListener("change", () => { const x = M.models.find(y => y.id === from.value); if (x) { type.value = x.meal_type; if (!name.value.trim()) name.value = x.name + " (variante)"; } });
  K().submitWith(ui, "Criar", async () => {
   const src = M.models.find(y => y.id === from.value);
   const r = await api("/meal-models", "POST", {name: name.value.trim(), meal_type: type.value, data: src ? {place: src.data.place || "", blocks: clone(src.data.blocks)} : {place: "", blocks: []}});
   M.models = (await api("/meal-models")).models; M.info = "meal"; M.mm = r.id; M.sub = "info"; rerender();
  });
 }
 function importIntoModel(x) {
  const others = M.models.filter(y => y.id !== x.id);
  const ui = K().dialog("Importar para «" + x.name + "»");
  if (!others.length) { ui.fields.append(el("p", "tr-muted", "Ainda não há outras refeições-tipo.")); K().submitWith(ui, "Fechar", async () => {}); return; }
  const sel = K().field(ui.fields, "Copiar de", K().select(others.map(y => [y.id, y.name + " · " + MEAL[y.meal_type]]), (others.find(y => y.meal_type === x.meal_type) || others[0]).id));
  if (x.data.blocks.length) ui.fields.append(el("p", "tr-muted", "Os blocos atuais deste modelo são substituídos."));
  K().submitWith(ui, "Importar", async () => {
   const y = M.models.find(z => z.id === sel.value); x.data.blocks = clone(y.data.blocks); if (y.data.place) x.data.place = y.data.place;
   await api("/meal-models/" + x.id, "PUT", {name: x.name, meal_type: x.meal_type, data: x.data}); rerender(); K().say("«" + y.name + "» importado. Muda só o que for preciso.");
  });
 }
 const saveModel = x => autosave(() => api("/meal-models/" + x.id, "PUT", {name: x.name, meal_type: x.meal_type, data: x.data}).then(() => { x.updated_at = new Date().toISOString(); }));
 function renderMealModel(main, x) {
  const head = el("div", "tml-tpl-head");
  const name = K().input("text", x.name, {maxLength: 120, className: "tr-input tml-tpl-name"}); name.setAttribute("aria-label", "Nome da refeição-tipo");
  name.addEventListener("input", () => { x.name = name.value; if (name.value.trim()) saveModel(x); });
  const imp = btn("tr-ghost tr-small", "Importar refeição", () => importIntoModel(x));
  head.append(name, el("span", "tml-save tr-muted", M.saveState), imp, K().moreMenu("Ações do modelo", [
   ["Duplicar", async () => { try { const r = await api("/meal-models", "POST", {name: (x.name + " (cópia)").slice(0, 120), meal_type: x.meal_type, data: x.data}); M.models = (await api("/meal-models")).models; M.mm = r.id; rerender(); } catch (e) { K().say(msg(e), true); } }],
   ["Apagar modelo", async () => { if (!confirm("Apagar o modelo «" + x.name + "»?")) return; try { await api("/meal-models/" + x.id, "DELETE"); M.models = (await api("/meal-models")).models; M.info = "template"; rerender(); } catch (e) { K().say(msg(e), true); } }, true]]));
  main.append(head);
  const c = el("section", "tr-card tml-card");
  const meta = el("div", "tml-fields4");
  const type = K().field(meta, "Refeição", K().select(MEALS, x.meal_type)); type.addEventListener("change", () => { x.meal_type = type.value; saveModel(x); });
  const place = K().field(meta, "Local", K().input("text", x.data.place || "", {maxLength: 160, placeholder: "Ex.: Sala de refeições"})); place.addEventListener("input", () => { x.data.place = place.value; saveModel(x); });
  c.append(meta, el("p", "tr-muted", "Ao criar um estágio, em Ementas › «Importar refeição», esta refeição-tipo é copiada para a refeição; depois muda-se só o que for preciso."));
  blocksEditor(c, x.data, () => saveModel(x));
  main.append(c);
 }
 /* ---------- Biblioteca de itens ---------- */
 const LIB_KIND = {item: "Alimento", note: "Nota", instruction: "Instrução"};
 const libTimers = {};
 // Cada item grava sozinho, com o seu próprio temporizador (vários itens editados seguidos gravam todos).
 function saveLib(x) {
  M.saveState = "A guardar…"; paintSave();
  clearTimeout(libTimers[x.id]);
  libTimers[x.id] = setTimeout(async () => {
   if (!x.text.trim()) return;
   try { await api("/library/" + x.id, "PUT", {kind: x.kind, text: x.text, note: x.note, category: x.category}); M.saveState = "Guardado"; } catch (e) { M.saveState = ""; K().say(msg(e), true); }
   paintSave();
  }, 600);
 }
 function libraryDialog() {
  const ui = K().dialog("Novo item da biblioteca");
  const kind = K().field(ui.fields, "Tipo", K().select(Object.entries(LIB_KIND), "item"));
  const text = K().field(ui.fields, "Texto", K().input("text", "", {maxLength: 600, placeholder: "Ex.: Frutos silvestres (incluir morangos, mirtilos e framboesas)"}));
  const note = K().field(ui.fields, "Nota por defeito (opcional)", K().input("text", "", {maxLength: 300, placeholder: "Ex.: mínimo de 3 kg no total"}));
  const cat = K().field(ui.fields, "Categoria", K().select(M.libCats.map(c => [c, c]), M.libFilter && M.libFilter !== "all" ? M.libFilter : "Outros"));
  kind.addEventListener("change", () => { note.closest("label").hidden = kind.value !== "item"; });
  K().submitWith(ui, "Adicionar", async () => {
   await api("/library", "POST", {kind: kind.value, text: text.value.trim(), note: note.value.trim(), category: cat.value});
   M.lib = (await api("/library")).items; M.info = "library"; rerender();
  });
 }
 function renderLibrary(main) {
  const head = el("div", "tml-tpl-head");
  head.append(el("h2", "tml-lib-title", "Biblioteca de itens"), el("span", "tml-save tr-muted", M.saveState));
  main.append(head);
  main.append(el("p", "tr-muted tml-lib-hint", "Alimentos, notas e instruções que já escreveste. Ao fazer um plano ou uma refeição-tipo, a pesquisa mostra primeiro estes itens (com a nota por defeito) e depois os pratos da base de dados. O que escreveres de novo pode ser guardado aqui com «Usar e guardar na biblioteca»."));
  const bar = el("div", "tml-lib-bar");
  const q = K().input("search", M.libQ || "", {placeholder: "Pesquisar na biblioteca", className: "tr-input"}); q.setAttribute("aria-label", "Pesquisar na biblioteca");
  const cats = K().select([["all", "Todas as categorias"], ...M.libCats.map(c => [c, c])], M.libFilter || "all"); cats.setAttribute("aria-label", "Categoria");
  const kinds = K().select([["all", "Todos os tipos"], ...Object.entries(LIB_KIND)], M.libKind || "all"); kinds.setAttribute("aria-label", "Tipo");
  bar.append(q, cats, kinds); main.append(bar);
  const listBox = el("div", "tml-lib-list"); main.append(listBox);
  const norm = v => String(v || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLocaleLowerCase("pt-PT");
  const paint = () => {
   listBox.replaceChildren();
   const t = norm(M.libQ), shown = M.lib.filter(x => (M.libFilter || "all") === "all" || x.category === M.libFilter)
    .filter(x => (M.libKind || "all") === "all" || x.kind === M.libKind).filter(x => !t || norm(x.text + " " + x.note).includes(t));
   if (!shown.length) { listBox.append(el("p", "tr-muted", M.lib.length ? "Nenhum item com estes filtros." : "A biblioteca está vazia. Usa «Novo item».")); return; }
   const groups = new Map(); for (const x of shown) { if (!groups.has(x.category)) groups.set(x.category, []); groups.get(x.category).push(x); }
   for (const [catName, arr] of groups) {
    const card = el("section", "tr-card tml-card tml-lib-group");
    card.append(el("h3", "tml-lib-cat", catName + " · " + arr.length));
    for (const x of arr) {
     const row = el("div", "tml-item is-" + x.kind);
     const tag = el("span", "tml-tag is-" + x.kind, LIB_KIND[x.kind]);
     const txt = el("textarea", "tml-item-input"); txt.rows = 1; txt.value = x.text; txt.maxLength = 600; txt.setAttribute("aria-label", LIB_KIND[x.kind] + ": " + x.text);
     const fit = () => { txt.style.height = "auto"; txt.style.height = txt.scrollHeight + "px"; };
     txt.addEventListener("input", () => { x.text = txt.value.replace(/\n/g, " "); fit(); saveLib(x); });
     txt.addEventListener("keydown", e => { if (e.key === "Enter") { e.preventDefault(); txt.blur(); } });
     requestAnimationFrame(fit);
     row.append(tag, txt);
     if (x.kind === "item") { const n = K().input("text", x.note || "", {placeholder: "+ nota por defeito", className: "tr-input tml-note" + (x.note ? " has-value" : "")}); n.setAttribute("aria-label", "Nota por defeito"); n.addEventListener("input", () => { x.note = n.value; n.classList.toggle("has-value", !!n.value); saveLib(x); }); row.append(n); }
     const cs = K().select(M.libCats.map(c => [c, c]), x.category); cs.className = "tr-input tml-lib-catsel"; cs.setAttribute("aria-label", "Categoria");
     cs.addEventListener("change", () => { x.category = cs.value; saveLib(x); setTimeout(() => { M.lib.sort((a, b) => M.libCats.indexOf(a.category) - M.libCats.indexOf(b.category) || a.text.localeCompare(b.text, "pt")); paint(); }, 650); });
     const del = btn("tml-ico is-danger", "×", async () => { if (!confirm("Apagar «" + x.text + "» da biblioteca? Os planos já feitos não mudam.")) return; try { await api("/library/" + x.id, "DELETE"); M.lib = M.lib.filter(y => y.id !== x.id); paint(); } catch (e) { K().say(msg(e), true); } });
     del.setAttribute("aria-label", "Apagar da biblioteca");
     row.append(cs, del); card.append(row);
    }
    listBox.append(card);
   }
  };
  q.addEventListener("input", () => { M.libQ = q.value; paint(); });
  cats.addEventListener("change", () => { M.libFilter = cats.value; paint(); });
  kinds.addEventListener("change", () => { M.libKind = kinds.value; paint(); });
  paint();
 }
 function renderRules(main) {
  const card = el("section", "tr-card tml-card");
  const h = el("div", "tr-card-head"); h.append(el("h3", "", "Regras de horários"), el("span", "tr-muted", "Só sugestão: em cada plano a hora é escrita à mão.")); card.append(h);
  const rules = clone(M.rules.rules);
  const list = el("div", "tml-rules");
  const paint = () => {
   list.replaceChildren();
   rules.forEach((r, i) => {
    const row = el("div", "tml-rule");
    const meal = K().select(MEALS, r.meal), day = K().select([["-1", "Véspera (D-1)"], ["0", "Dia do jogo"]], String(r.day)), mode = K().select([["fixed", "Hora fixa"], ["before", "Antes do jogo"]], r.mode);
    const val = K().input(r.mode === "fixed" ? "time" : "text", r.mode === "fixed" ? r.value : (Math.floor(r.value / 60) + ":" + String(r.value % 60).padStart(2, "0")), {className: "tr-input tml-rule-val"});
    if (r.mode !== "fixed") val.placeholder = "h:mm";
    meal.setAttribute("aria-label", "Refeição"); day.setAttribute("aria-label", "Dia"); mode.setAttribute("aria-label", "Tipo de regra"); val.setAttribute("aria-label", "Hora ou tempo antes do jogo");
    meal.addEventListener("change", () => { r.meal = meal.value; });
    day.addEventListener("change", () => { r.day = Number(day.value); });
    mode.addEventListener("change", () => { r.mode = mode.value; r.value = r.mode === "fixed" ? "12:00" : 180; paint(); });
    val.addEventListener("input", () => { if (r.mode === "fixed") r.value = val.value; else { const [hh, mm] = val.value.split(":"); r.value = (Number(hh) || 0) * 60 + (Number(mm) || 0); } });
    const del = btn("tml-ico is-danger", "×", () => { rules.splice(i, 1); paint(); }); del.setAttribute("aria-label", "Apagar regra");
    row.append(meal, day, mode, val, el("span", "tr-muted", r.mode === "fixed" ? "" : "antes do início"), del);
    list.append(row);
   });
  };
  paint();
  const ex = el("p", "tr-muted", "Exemplo com jogo às 18:00: almoço 3h30 antes = 14:30.");
  const acts = el("div", "tml-addblock");
  acts.append(btn("tr-ghost tr-small", "+ Regra", () => { rules.push({meal: "snack", day: 0, mode: "before", value: 210}); paint(); }),
   btn("tr-primary", "Guardar regras", async () => { try { M.rules = await api("/rules", "PUT", {rules}); K().say("Regras guardadas."); rerender(); } catch (e) { K().say(msg(e), true); } }));
  card.append(list, ex, acts); main.append(card);
 }

 window.TmTeamMeals = {render, headActions, sub: () => M.sub, summary: () => M.sub === "orders" && window.TmTeamOrders ? window.TmTeamOrders.summary() : "", reset: () => { M.team = null; M.games = null; }};
})();
