/* Equipas (03/12/2026): como aprovado no canvas.
   Lista de equipas → equipa com Visão geral (gráficos coletivos), Plantel, Antropometria, Hidratação e Relatórios.
   A Hidratação (20/12/2026) vive em admin-team-hydration.js e usa as ferramentas expostas em window.TmTeamKit.
   As avaliações de cada jogador são as da ficha individual (tabela comum, mesmos cálculos);
   a ficha abre aqui dentro, igual à dos clientes. Cores da soma de 8 pregas = pontos de corte de cada jogador. */
(() => {
 const API = "/api/v2/team-reports";
 const panel = document.getElementById("team-report-panel");
 const app = document.getElementById("tr-app");
 if (!panel || !app) return;
 const GROUPS = ["GR", "DC", "DL", "MED", "AV"];
 const FIELD_POS = [["GR", "Guarda-redes"], ["DC", "Defesa central"], ["DL", "Defesa lateral"], ["MED", "Médio"], ["AV", "Avançado"]];
 const METRICS = {sum_8: ["Soma de 8 pregas", "mm", -1], body_fat: ["Gordura corporal", "%", -1], weight: ["Peso", "kg", 0], smi: ["Índice de massa muscular", "kg/m²", 1]};
 // Níveis dos pontos de corte: nomes e paleta comuns a todo o backoffice (admin-body-figures.js).
 const CUT_NAMES = ["Ótimo", "Bom", "Aceitável", "A melhorar"];
 const cutColor = (i, mode) => (window.TmBodyFigures && window.TmBodyFigures.cutColors ? window.TmBodyFigures.cutColors(mode) : ["#5FAE74", "#A6D48E", "#F1CF63", "#F2A067"])[i];
 const MONTHS = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];
 const ERRORS = {overlapping_moment: "Já há uma avaliação coletiva nesses dias.", invalid_moment: "Confirma o nome e as datas (o fim não pode ser antes do início).",
  overlapping_membership: "Este jogador já está no plantel nessas datas.", invalid_team_player: "Confirma nome, sexo, etnia, data de nascimento e posição.",
  invalid_height_cm: "Altura inválida (em cm, ex.: 178).", invalid_arm_distance: "Distância do braço inválida.", invalid_thigh_distance: "Distância da coxa inválida.",
  invalid_team: "Preenche o clube e a equipa.", invalid_emblem: "Não foi possível ler o emblema. Usa um ficheiro PNG, JPG, WebP ou SVG.", invalid_photo: "Não foi possível ler a fotografia. Usa um ficheiro PNG, JPG ou WebP.", file_size: "O ficheiro é demasiado grande.",
  invalid_date: "Data inválida.", invalid_cutoffs: "Os pontos de corte têm de subir: verde escuro < amarelo < vermelho.", invalid_membership_dates: "A saída não pode ser antes da entrada."};
 const NS = "http://www.w3.org/2000/svg";
 const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = String(text); return n; };
 const btn = (cls, text, fn) => { const b = el("button", cls, text); b.type = "button"; if (fn) b.addEventListener("click", fn); return b; };
 const svgEl = (tag, attrs = {}) => { const n = document.createElementNS(NS, tag); for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, String(v)); return n; };
 // Botões de ação do cabeçalho: primário (ação principal), secundário e terciário, sempre ícone + texto.
 const ACT_ICONS = {mail: ["M5 5h14a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2z", "M3.5 7.5l8.500 6 8.500-6"], plus: ["M12 5v14", "M5 12h14"], report: ["M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z", "M14 3v5h5", "M9 13h6", "M9 17h6"],
  sliders: ["M4 7h10", "M18 7h2", "M4 17h4", "M12 17h8", "M16 5v4", "M10 15v4"]};
 function actBtn(level, icon, label, fn) {
  const b = btn("tr-act tr-act-" + level, "", fn);
  const svg = svgEl("svg", {viewBox: "0 0 24 24", width: 18, height: 18, fill: "none", stroke: "currentColor", "stroke-width": 1.9, "stroke-linecap": "round", "stroke-linejoin": "round", "aria-hidden": "true"});
  for (const d of ACT_ICONS[icon] || []) svg.append(svgEl("path", {d}));
  b.append(svg, el("span", "", label)); return b;
 }
 const fmt = (v, d = 1) => v == null || !Number.isFinite(Number(v)) ? "—" : Number(v).toLocaleString("pt-PT", {minimumFractionDigits: d, maximumFractionDigits: d});
 const today = () => { const d = new Date(); return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0"); };
 const dayLabel = iso => { if (!iso) return "—"; const [y, m, d] = iso.split("-"); return Number(d) + " " + MONTHS[Number(m) - 1] + " " + y; };
 const span = (a, b) => { if (!a) return ""; if (a === b) return dayLabel(a); const [ya, ma, da] = a.split("-"), [yb, mb, db] = b.split("-"); return ya === yb && ma === mb ? Number(da) + "–" + Number(db) + " " + MONTHS[Number(mb) - 1] + " " + yb : dayLabel(a) + " – " + dayLabel(b); };
 const initials = name => String(name || "").trim().split(/\s+/).filter(Boolean).slice(0, 2).map(w => w[0]).join("").toLocaleUpperCase("pt-PT") || "—";
 const message = e => ERRORS[e.message] || e.message || "Não foi possível concluir.";
 const api = (path, method, body) => request(API + path, method ? {method, body: body ? JSON.stringify(body) : undefined} : {});
 const quantile = (xs, p) => { const s = xs.filter(v => v != null).sort((a, b) => a - b); if (!s.length) return null; const i = (s.length - 1) * p, lo = Math.floor(i), hi = Math.min(lo + 1, s.length - 1); return s[lo] + (s[hi] - s[lo]) * (i - lo); };
 const pill = (text, kind) => el("span", "tr-pill" + (kind ? " is-" + kind : ""), text);

 const toast = el("p", "tr-toast"); toast.setAttribute("role", "status");
 let toastTimer = null;
 const say = (text, error) => { toast.textContent = text || ""; toast.classList.toggle("is-error", !!error); clearTimeout(toastTimer); if (text) toastTimer = setTimeout(() => { toast.textContent = ""; }, 4200); };

 const S = {view: "list", teams: [], team: null, emblem: "", tab: "overview", data: null, members: null, moment: null, compare: null,
  metric: "sum_8", pos: "", selMoment: null, filter: "", search: "", report: {kind: "collective", player: "", off: {sheets: true, team: true}}};
 let generation = 0;

 /* ---------- voltar ao mesmo sítio (20/12/2026) ----------
    Ao entrar numa página guarda-se a posição da página de onde se veio; a seta repõe-na. */
 const scroller = () => { let p = panel.parentElement; while (p && p !== document.body) { const cs = getComputedStyle(p); if (/(auto|scroll)/.test(cs.overflowY) && p.scrollHeight > p.clientHeight) return p; p = p.parentElement; } return document.scrollingElement || document.documentElement; };
 const scrollStack = [];
 const pushScroll = () => { const sc = scroller(); scrollStack.push({sc, y: sc.scrollTop}); };
 const popScroll = () => { const m = scrollStack.pop(); if (!m) return; const go = () => { m.sc.scrollTop = m.y; }; requestAnimationFrame(() => { go(); setTimeout(go, 80); setTimeout(go, 300); }); };
 const dropScroll = () => { scrollStack.pop(); };

 /* ---------- lista de equipas ---------- */
 async function showList() {
  S.view = "list"; S.team = null; S.data = null; S.shownTab = null; panel.classList.remove("is-team-view");
  const token = ++generation;
  const d = await api("");
  if (token !== generation) return;
  S.teams = d.teams;
  const root = el("div", "tr");
  const head = el("div", "tr-head");
  head.append(el("h2", "", "Equipas"), btn("tm-action-new tr-new", "+ Adicionar equipa", () => teamDialog(null)));
  root.append(head);
  if (!S.teams.length) { const empty = el("section", "tr-card tr-empty"); empty.append(el("p", "tr-muted", "Ainda não há equipas. Cria a primeira para juntar jogadores num plantel e fazer avaliações coletivas.")); root.append(empty); }
  const grid = el("div", "tr-team-grid");
  for (const t of S.teams) {
   const card = btn("tr-card tr-team-card", "", () => { pushScroll(); openTeam(t.id).catch(e => say(message(e), true)); });
   const badge = el("span", "tr-emblem", initials(t.club));
   if (t.has_emblem) loadEmblem(t.id, badge);
   const copy = el("span", "tr-team-copy");
   copy.append(el("strong", "", t.club + " · " + t.name), el("span", "tr-muted", t.squad + (t.squad === 1 ? " jogador" : " jogadores")));
   card.append(badge, copy, el("span", "tr-muted tr-team-last", t.last_moment ? "Última avaliação: " + t.last_moment.name + " · " + span(t.last_moment.started_on, t.last_moment.ended_on) : "Sem avaliações coletivas"));
   grid.append(card);
  }
  root.append(grid, toast);
  app.replaceChildren(root);
 }
 // O emblema é servido como imagem do próprio backoffice (a página não aceita data: URIs).
 const emblemVersion = {};
 const emblemUrl = id => API + "/" + encodeURIComponent(id) + "/emblem?v=" + (emblemVersion[id] || 1);
 function loadEmblem(id, node) {
  const img = el("img"); img.alt = "";
  img.addEventListener("load", () => node.replaceChildren(img), {once: true});
  img.src = emblemUrl(id);
 }

 /* ---------- equipa ---------- */
 async function openTeam(id, tab) {
  S.view = "team"; S.team = id; S.tab = tab || S.tab || "overview"; S.reportFor = null; S.tables = {}; S.moment = null; S.compare = null; S.pos = ""; S.posSel = new Set(); S.selMoment = null;
  await reload();
 }
 async function reload() {
  const token = ++generation, base = "/" + encodeURIComponent(S.team);
  const q = new URLSearchParams(); if (S.moment) q.set("moment", S.moment); if (S.compare) q.set("compare", S.compare);
  const [data, members] = await Promise.all([api(base + "/overview" + (q.toString() ? "?" + q : "")), api(base + "/members")]);
  if (token !== generation) return;
  S.data = data; S.members = members.members; S.moment = data.current; S.compare = data.compare;
  if (!S.selMoment || !data.moments.some(m => m.id === S.selMoment)) S.selMoment = data.moments.at(-1)?.id || null;
  renderTeam();
 }
 const teamTitle = () => S.data.team.club + " · " + S.data.team.name;
 // Cabeçalho das páginas com separadores (20/12/2026, canvas «Navegação e separadores», proposta E):
 // uma só seta (volta à página anterior), emblema e nome à esquerda, separadores sublinhados à
 // direita sobre uma linha fina; por baixo, o separador ativo como título e as ações.
 const BACK_SVG = '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 5l-7 7 7 7"/></svg>';
 const PENCIL_SVG = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 20h4L19 9a2.8 2.8 0 0 0-4-4L4 16v4z"/><path d="M13.5 6.5l4 4"/></svg>';
 function topBar(label, onBack, badge, name, tabs, onEdit) {
  const bar = el("header", "tr-topbar"), back = btn("tr-topbar-back", "", onBack);
  back.innerHTML = BACK_SVG; back.setAttribute("aria-label", label); back.title = label;
  bar.append(back);
  if (badge) bar.append(badge);
  const who = el("span", "tr-topbar-who"); who.append(el("strong", "tr-topbar-name", name));
  if (onEdit) { const pen = btn("tr-topbar-edit", "", onEdit); pen.innerHTML = PENCIL_SVG; pen.setAttribute("aria-label", "Editar equipa"); pen.title = "Editar equipa"; who.append(pen); }
  bar.append(who);
  if (tabs) bar.append(tabs);
  return bar;
 }
 // Separadores da equipa (20/12/2026: sai «Relatórios» — cada separador gera o seu relatório).
 // 21/12/2026: Visão geral = agenda da equipa; o dashboard antropométrico passa para a Antropometria.
 const TABS = [["overview", "Visão geral"], ["roster", "Plantel"], ["moments", "Antropometria"], ["hydration", "Hidratação"], ["meals", "Menus e refeições"], ["supply", "Suplementação"]];
 const REPORT_TAB = {anthropometry: "moments", hydration: "hydration"};
 function renderTeam() {
  const d = S.data, root = el("div", "tr is-team");
  panel.classList.add("is-team-view");
  const badge = el("span", "tr-emblem is-small", initials(d.team.club));
  if (d.team.has_emblem) loadEmblem(d.team.id, badge);
  // O sublinhado só anima quando se muda de separador (não a cada atualização da página).
  const entering = S.shownTab !== S.tab; S.shownTab = S.tab;
  const tabs = el("nav", "tr-utabs"); tabs.setAttribute("aria-label", "Área da equipa");
  for (const [k, l] of TABS) {
   const b = btn("tr-utab", l, () => { if (S.tab !== k || S.reportFor) { if (S.reportFor) dropScroll(); S.tab = k; S.reportFor = null; renderTeam(); } }); if (S.tab === k) { b.setAttribute("aria-current", "page"); if (entering) b.classList.add("is-entering"); } tabs.append(b);
  }
  const head = el("section", "tr-page-head");
  const copy = el("div", "tr-page-head-copy");
  const tabName = TABS.find(t => t[0] === S.tab)[1];
  copy.append(el("h2", "", S.reportFor ? "Relatório · " + tabName : tabName), el("p", "tr-muted", (S.tab === "meals" && window.TmTeamMeals?.summary?.()) || (S.tab === "supply" && window.TmTeamSupply?.summary()) || d.squad + (d.squad === 1 ? " jogador" : " jogadores") + " no plantel"));
  const acts = el("div", "tr-actions");
  const H = window.TmTeamHydration;
  // Ações só onde fazem sentido: Visão geral e Plantel ficam limpos; cada separador gera o seu relatório.
  if (!S.reportFor) {
   if (S.tab === "roster") {
    const search = el("input", "tr-search"); search.type = "search"; search.placeholder = "Pesquisar jogador"; search.setAttribute("aria-label", "Pesquisar jogador"); search.value = S.search || "";
    S.rosterSearch = search;
    acts.append(search, actBtn("primary", "plus", "Adicionar jogador", () => playerDialog().catch(e => say(message(e), true))));
   }
   if (S.tab === "hydration" && H) acts.append(...H.headActions(() => { pushScroll(); S.reportFor = "hydration"; renderTeam(); }));
   if (S.tab === "meals" && window.TmTeamMeals) acts.append(...window.TmTeamMeals.headActions());
   if (S.tab === "supply" && window.TmTeamSupply) acts.append(...window.TmTeamSupply.headActions());
   if (S.tab === "moments") acts.append(actBtn("secondary", "report", "Gerar relatório", () => { pushScroll(); S.reportFor = "anthropometry"; renderTeam(); }), actBtn("primary", "plus", "Avaliação coletiva", () => momentDialog(null)));
  }
  head.append(copy); if (acts.childNodes.length) head.append(acts);
  // A seta volta à página anterior: do relatório para o separador; do separador para a lista de equipas.
  const back = S.reportFor ? ["Voltar a " + tabName, () => { S.reportFor = null; renderTeam(); popScroll(); }] : ["Voltar a Equipas", () => showList().then(popScroll).catch(e => say(message(e), true))];
  root.append(topBar(back[0], back[1], badge, teamTitle(), tabs, () => teamDialog(d.team)), head);
  const body = el("div", "tr-body");
  const hydration = b => { if (H) H.render(b); else b.append(el("p", "tr-muted tm-loading", "A carregar a hidratação…")); };
  const meals = b => { if (window.TmTeamMeals) window.TmTeamMeals.render(b); else b.append(el("p", "tr-muted tm-loading", "A carregar os menus e refeições…")); };
  const supply = b => { if (window.TmTeamSupply) window.TmTeamSupply.render(b); else b.append(el("p", "tr-muted tm-loading", "A carregar a suplementação…")); };
  if (S.reportFor) renderReports(body);
  else ({overview: renderAgenda, roster: renderRoster, moments: renderAnthro, hydration, meals, supply})[S.tab](body);
  root.append(body, toast);
  app.replaceChildren(root);
  // No telemóvel os separadores deslizam: o ativo fica sempre à vista.
  const cur = tabs.querySelector('[aria-current="page"]'); if (cur && tabs.scrollWidth > tabs.clientWidth) tabs.scrollLeft = cur.offsetLeft - (tabs.clientWidth - cur.offsetWidth) / 2;
 }

 /* ---------- Antropometria: Dashboard · Avaliações (como na Hidratação) ---------- */
 function renderAnthro(body) {
  S.asub = S.asub || "dashboard";
  const nav = el("div", "tr-segment th-sub"); nav.setAttribute("role", "group"); nav.setAttribute("aria-label", "Antropometria");
  for (const [v, l] of [["dashboard", "Dashboard"], ["moments", "Avaliações"]]) { const b = btn("tr-chip", l, () => { S.asub = v; renderTeam(); }); b.setAttribute("aria-pressed", String(S.asub === v)); nav.append(b); }
  if (S.asub === "moments" && S.data.moments.length) { body.append(nav); renderMoments(body); }
  else renderOverview(body, nav);
 }

 /* ---------- Visão geral: agenda da equipa (21/12/2026) ----------
    Por agora só a agenda, no estilo do Início: o dia escolhido e os próximos dias, com jogos,
    viagens, aniversários, avaliações antropométricas e testes de hidratação do plantel. */
 const AG_ICONS = {
  game: '<circle cx="12" cy="12" r="9"/><path d="M12 7.5l4 2.9-1.5 4.7h-5L8 10.4z"/>',
  travel: '<path d="M10.5 13.5L4 11l1.5-1.5 7 1 4-4a2 2 0 0 1 3 3l-4 4 1 7L18 22l-2.5-6.5L12 19v3l-1.5-1-1-3-3-1-1-1.5h3z"/>',
  event: '<rect x="4" y="5" width="16" height="15" rx="3"/><path d="M4 10h16M9 3v4M15 3v4"/>',
  assessment: '<path d="M4 19l6-7 4 4 6-9"/><path d="M4 5v14h16"/>',
  hydration: '<path d="M12 3s6 6.5 6 11a6 6 0 0 1-12 0c0-4.5 6-11 6-11z"/>',
  training: '<path d="M6.5 6.5l11 11M4 9l5-5M15 20l5-5M3 10.5l1.5 1.5M10.5 3l1.5 1.5M12 19.5l1.5 1.5M19.5 12l1.5 1.5"/>',
  birthday: '<path d="M4 20h16v-7H4zM6 13V9h12v4M12 9V6"/><path d="M12 3.5c.8.8.8 1.7 0 2.5-.8-.8-.8-1.7 0-2.5z"/>'};
 const agFmtLong = new Intl.DateTimeFormat("pt-PT", {timeZone: "UTC", weekday: "long", day: "numeric", month: "long", year: "numeric"});
 const agFmtShort = new Intl.DateTimeFormat("pt-PT", {timeZone: "UTC", weekday: "short", day: "numeric", month: "short"});
 const agShift = (d, n) => { const x = new Date(d + "T12:00:00Z"); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };
 function agRow(it) {
  const go = it.kind === "assessment" ? () => { S.tab = "moments"; S.asub = "moments"; S.selMoment = it.ref; if (S.moment !== it.ref) { S.moment = it.ref; S.compare = null; reload().catch(e => say(message(e), true)); } else renderTeam(); }
   : it.kind === "hydration" && window.TmTeamHydration ? () => { S.tab = "hydration"; window.TmTeamHydration.openTest(it.ref); }
   : (it.kind === "game" || it.kind === "training") && it.ref ? () => teamEntryView(it) : null;
  const row = go ? btn("tr-ag-row is-" + it.kind, "", go) : el("div", "tr-ag-row is-" + it.kind);
  const ic = el("span", "tr-ag-icon"); ic.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + (AG_ICONS[it.kind] || AG_ICONS.event) + "</svg>";
  const copy = el("span", "tr-ag-copy"); copy.append(el("strong", "", it.title));
  if (it.detail) copy.append(el("span", "tr-muted", it.detail));
  if (it.people && it.people.length) row.title = it.people.join(", ");
  row.append(ic, copy);
  const when = it.time || it.moment; if (when) row.append(el("span", "tr-ag-when", when));
  return row;
 }
 function renderAgenda(body) {
  const day = S.agendaDay || today();
  const grid = el("div", "tr-ag");
  const main = el("section", "tr-card tr-ag-main"); main.setAttribute("aria-label", "Agenda do dia");
  const head = el("div", "tr-ag-head");
  const title = el("div"); title.append(el("h3", "", agFmtLong.format(new Date(day + "T12:00:00Z"))), el("p", "tr-muted", day === today() ? "Hoje" : ""));
  const nav = el("div", "tr-ag-nav"); nav.setAttribute("role", "group"); nav.setAttribute("aria-label", "Navegar entre dias");
  const prev = btn("tr-ag-arrow", "", () => { S.agendaDay = agShift(day, -1); renderTeam(); }); prev.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M14.5 6.5L9 12l5.5 5.5"/></svg>'; prev.setAttribute("aria-label", "Dia anterior");
  const next = btn("tr-ag-arrow", "", () => { S.agendaDay = agShift(day, 1); renderTeam(); }); next.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M9.5 6.5L15 12l-5.5 5.5"/></svg>'; next.setAttribute("aria-label", "Dia seguinte");
  const todayBtn = btn("tr-ag-today", "Hoje", () => { S.agendaDay = today(); renderTeam(); }); todayBtn.disabled = day === today();
  nav.append(prev, todayBtn, next);
  // + como no Início: jogo ou treino para todo o plantel (é daqui que os estágios vão buscar os jogos).
  const tools = el("div", "tr-ag-tools"); tools.append(nav, addMenu(day));
  head.append(title, tools);
  const list = el("div", "tr-ag-list"); list.setAttribute("aria-live", "polite"); list.append(el("p", "tr-muted tm-loading", "A carregar a agenda…"));
  main.append(head, list);
  const side = el("section", "tr-card tr-ag-side"); side.setAttribute("aria-label", "Próximos dias");
  const sh = el("div", "tr-card-head"); sh.append(el("h3", "", "Próximos dias"), el("span", "tr-muted", "14 dias")); side.append(sh);
  const upcoming = el("div", "tr-ag-upcoming"); side.append(upcoming);
  grid.append(main, side); body.append(grid);
  api("/" + encodeURIComponent(S.team) + "/agenda?date=" + day + "&days=15").then(d => {
   const mine = d.items.filter(i => i.date === day), later = d.items.filter(i => i.date > day);
   list.replaceChildren(...(mine.length ? mine.map(agRow) : [el("p", "tr-ag-empty", "Sem jogos, avaliações ou acontecimentos neste dia.")]));
   if (!later.length) upcoming.replaceChildren(el("p", "tr-ag-empty", "Nada marcado nos próximos dias."));
   else {
    const groups = [];
    for (const it of later) { let g = groups.at(-1); if (!g || g.date !== it.date) { g = {date: it.date, items: []}; groups.push(g); } g.items.push(it); }
    upcoming.replaceChildren(...groups.map(g => { const box = el("div", "tr-ag-day"); const lab = btn("tr-ag-daylabel", agFmtShort.format(new Date(g.date + "T12:00:00Z")), () => { S.agendaDay = g.date; renderTeam(); }); box.append(lab, ...g.items.map(agRow)); return box; }));
   }
  }).catch(e => list.replaceChildren(el("p", "tr-error", message(e))));
 }

 function addMenu(day) {
  const wrap = el("div", "tr-ag-addwrap"), add = btn("tr-ag-add", "");
  add.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M12 5.5v13M5.5 12h13"/></svg>';
  add.setAttribute("aria-label", "Adicionar"); add.title = "Adicionar"; add.setAttribute("aria-haspopup", "menu"); add.setAttribute("aria-expanded", "false");
  const menu = el("div", "tr-ag-addmenu"); menu.setAttribute("role", "menu"); menu.hidden = true;
  const close = () => { menu.hidden = true; add.setAttribute("aria-expanded", "false"); document.removeEventListener("click", outside, true); };
  const outside = e => { if (!wrap.contains(e.target)) close(); };
  for (const [k, l] of [["game", "Novo jogo"], ["training", "Novo treino"]]) { const b = btn("tr-ag-additem", l, () => { close(); teamEntryDialog(k, day); }); b.setAttribute("role", "menuitem"); menu.append(b); }
  add.addEventListener("click", e => { e.stopPropagation(); if (!menu.hidden) return close(); menu.hidden = false; add.setAttribute("aria-expanded", "true"); document.addEventListener("click", outside, true); menu.querySelector("button")?.focus(); });
  menu.addEventListener("keydown", e => { if (e.key === "Escape") { close(); add.focus(); } });
  wrap.append(add, menu); return wrap;
 }
 const ENTRY_ERR = {empty_squad_on_date: "Não há jogadores no plantel nesse dia.", invalid_match_time: "Hora inválida (ex.: 18:00).", invalid_opponent: "Adversário inválido.", invalid_title: "Escreve o nome do treino.", invalid_event: "Escolhe manhã ou tarde."};
 function teamEntryDialog(kind, day) {
  const ui = dialog(kind === "game" ? "Novo jogo" : "Novo treino");
  ui.fields.append(el("p", "tr-muted", "Fica no calendário de todos os jogadores do plantel nesse dia" + (kind === "game" ? " e aparece na lista de jogos dos planos de estágio." : ".")));
  const date = field(ui.fields, "Data", input("date", day));
  let time, opp, venue, session, title;
  if (kind === "game") {
   const row = el("div", "tr-ag-fields"); time = field(row, "Hora", input("time", "")); venue = field(row, "Local", select([["", "—"], ["home", "Casa"], ["away", "Fora"]], "")); ui.fields.append(row);
   opp = field(ui.fields, "Adversário", input("text", "", {maxLength: 80}));
  } else {
   session = field(ui.fields, "Sessão", select([["morning", "Manhã"], ["afternoon", "Tarde"]], "morning"));
   title = field(ui.fields, "Nome", input("text", "Treino", {maxLength: 100}));
  }
  submitWith(ui, "Adicionar", async () => {
   const body = kind === "game" ? {kind, date: date.value, time: time.value, opponent: opp.value, venue: venue.value} : {kind, date: date.value, session: session.value, title: title.value};
   let out;
   try { out = await api("/" + encodeURIComponent(S.team) + "/calendar", "POST", body); } catch (e) { throw Error(ENTRY_ERR[e.message] ? ENTRY_ERR[e.message] : e.message); }
   window.TmTeamMeals?.reset?.();
   S.agendaDay = date.value; renderTeam();
   say((kind === "game" ? "Jogo" : "Treino") + " adicionado a " + out.created + (out.created === 1 ? " jogador" : " jogadores") + (out.skipped.length ? " · já tinham " + (kind === "game" ? "jogo" : "treino") + " nesse dia: " + out.skipped.join(", ") : "") + ".");
  });
 }
 function teamEntryView(it) {
  const ui = dialog(it.title);
  ui.fields.append(el("p", "tr-muted", agFmtLong.format(new Date(it.date + "T12:00:00Z")) + (it.time ? " · " + it.time : it.moment ? " · " + it.moment : "")), el("p", "", (it.people || []).join(", ")));
  const del = btn("tr-ghost is-danger", "Apagar para o plantel", async () => {
   if (!confirm("Apagar " + (it.kind === "game" ? "este jogo" : "este treino") + " do calendário de todos os jogadores do plantel?")) return;
   try { await api("/" + encodeURIComponent(S.team) + "/calendar", "DELETE", it.ref); window.TmTeamMeals?.reset?.(); ui.dlg.close(); renderTeam(); say("Apagado."); } catch (e) { ui.error.textContent = message(e); }
  });
  ui.actions.append(del, btn("tr-primary", "Fechar", () => ui.dlg.close()));
  ui.dlg.showModal();
 }

 /* ---------- Visão geral (dashboard antropométrico, agora em Antropometria › Dashboard) ---------- */
 function twoLineSelect(caption, options, value, onChange) {
  const label = el("label", "tr-select2");
  label.append(el("span", "tr-muted", caption));
  const sel = el("select"); sel.setAttribute("aria-label", caption);
  for (const [v, l] of options) { const o = el("option", "", l); o.value = v; sel.append(o); }
  sel.value = value || ""; sel.addEventListener("change", () => onChange(sel.value));
  label.append(sel); return label;
 }
 const momentOf = id => S.data.evolution.find(m => m.id === id);
 function renderOverview(body, nav) {
  const d = S.data;
  if (!d.moments.length) {
   if (nav) body.append(nav);
   const empty = el("section", "tr-card tr-empty");
   empty.append(el("h3", "", "Ainda não há avaliações coletivas"), el("p", "tr-muted", "Cria uma avaliação coletiva (os dias em que o plantel é avaliado). As avaliações de cada jogador ficam também na ficha individual."),
    btn("tr-ghost tr-pill-btn", "+ Avaliação coletiva", () => momentDialog(null)));
   body.append(empty); return;
  }
  const cur = momentOf(d.current), cmp = d.compare ? momentOf(d.compare) : null;
  const bar = el("section", "tr-toolbar");
  if (nav) bar.append(nav);
  bar.append(twoLineSelect("Avaliação coletiva", d.moments.slice().reverse().map(m => [m.id, m.name + " · " + span(m.started_on, m.ended_on)]), d.current, v => { S.moment = v; S.compare = null; reload().catch(e => say(message(e), true)); }));
  const earlier = d.moments.filter(m => m.started_on < cur.started_on).reverse();
  if (earlier.length) bar.append(twoLineSelect("Comparar com", earlier.map(m => [m.id, m.name + " · " + span(m.started_on, m.ended_on)]), d.compare, v => { S.compare = v; reload().catch(e => say(message(e), true)); }));
  bar.append(pill(cur.assessed + " de " + cur.eligible + " avaliados", cur.assessed === cur.eligible ? "ok" : "warn"));
  body.append(bar);
  if (!cur.assessed) { const c = el("section", "tr-card tr-empty"); c.append(el("p", "tr-muted", "Ainda não há avaliações publicadas nesta avaliação coletiva."), btn("tr-ghost", "Ver avaliações", () => { S.tab = "moments"; S.asub = "moments"; S.selMoment = cur.id; renderTeam(); })); body.append(c); return; }
  // Cartões: os 4 indicadores principais da ficha, em média do plantel.
  const kpis = el("section", "tr-kpis"); kpis.setAttribute("aria-label", "Médias do plantel");
  for (const [k, [label, unit, dir]] of Object.entries(METRICS)) {
   const now = cur.metrics[k], before = cmp ? cmp.metrics[k] : null, on = S.metric === k;
   const card = btn("tr-kpi", "", () => { S.metric = k; renderTeam(); }); card.setAttribute("aria-pressed", String(on));
   card.append(el("small", "", label + " · média"), el("strong", "", fmt(now.mean) + " " + unit));
   const delta = before && before.n && now.n ? now.mean - before.mean : null;
   const em = el("em", "", delta == null ? (cmp ? "Sem comparação" : "Primeira avaliação coletiva") : (Math.abs(delta) < 0.05 ? "→ " : delta > 0 ? "↑ +" : "↓ −") + fmt(Math.abs(delta)) + " " + unit + " vs. " + cmp.name.toLocaleLowerCase("pt-PT"));
   if (delta != null && dir && Math.abs(delta) >= 0.05) em.classList.add(delta * dir > 0 ? "is-good" : "is-bad");
   card.append(em, el("span", "tr-muted", now.n > 1 ? "P25–P75 · " + fmt(now.p25) + "–" + fmt(now.p75) : "n = " + now.n));
   kpis.append(card);
  }
  body.append(kpis);
  const grid = el("div", "tr-grid");
  grid.append(distributionCard());
  const side = el("div", "tr-stack");
  side.append(evolutionCard());
  if (S.metric === "sum_8") side.append(cutoffsCard(cur, cmp));
  grid.append(side); body.append(barsCard(), grid, playersTable());
 }
 const valueOf = (p, k) => p.values ? p.values[k] : null;
 const dotColor = (p, k) => k === "sum_8" && p.category != null ? cutColor(p.category) : "var(--tr-brand)";
 function distributionCard() {
  const k = S.metric, [label, unit] = METRICS[k], done = S.data.players.filter(p => valueOf(p, k) != null);
  const card = el("section", "tr-card tr-dist");
  const h = el("div", "tr-card-head"); h.append(el("h3", "", "Distribuição · " + label.toLocaleLowerCase("pt-PT")), el("span", "tr-muted", "cada ponto é um jogador · caixa P25–P75 · traço = mediana"));
  card.append(h);
  const vals = done.map(p => valueOf(p, k)), lo = Math.floor(Math.min(...vals) - 2), hi = Math.ceil(Math.max(...vals) + 2), x = v => ((v - lo) / (hi - lo || 1) * 100) + "%";
  for (const [g, list] of [["Plantel", done], ...GROUPS.map(g => [g, done.filter(p => p.group === g)])]) {
   if (g !== "Plantel" && !list.length) continue;
   const row = el("div", "tr-dist-row");
   const lab = el("div", "tr-dist-label"); lab.append(el("strong", "", g), el("span", "tr-muted", "n = " + list.length));
   const track = el("div", "tr-track" + (g === "Plantel" ? " is-squad" : ""));
   if (S.pos && g !== "Plantel" && g !== S.pos) track.classList.add("is-dim");
   const vs = list.map(p => valueOf(p, k)), a = quantile(vs, .25), b = quantile(vs, .75), md = quantile(vs, .5);
   if (list.length > 1) { const box = el("span", "tr-box"); box.style.left = x(a); box.style.width = "calc(" + x(b) + " - " + x(a) + ")"; track.append(box); }
   const med = el("span", "tr-median"); med.style.left = x(md); track.append(med);
   list.forEach((p, j) => {
    const dot = btn("tr-dot", "", () => openPlayer(p.athlete_id));
    const t = p.name + " · " + (p.position || "—") + " · " + fmt(valueOf(p, k)) + " " + unit;
    dot.title = t; dot.setAttribute("aria-label", t);
    dot.style.left = x(valueOf(p, k)); dot.style.top = (j % 2 ? 64 : 36) + "%"; dot.style.background = dotColor(p, k);
    if (S.pos && g === "Plantel") dot.classList.toggle(p.group === S.pos ? "is-on" : "is-dim", true);
    track.append(dot);
   });
   row.append(lab, track, el("span", "tr-num", fmt(md) + " " + unit));
   card.append(row);
  }
  const axis = el("div", "tr-dist-row tr-axis"); const ticks = el("div", "tr-ticks");
  for (let t = 0; t <= 4; t++) ticks.append(el("span", "", fmt(lo + (hi - lo) * t / 4, 0)));
  axis.append(el("span"), ticks, el("span", "tr-muted", "mediana")); card.append(axis);
  if (k === "sum_8") {
   const legend = el("div", "tr-legend"); legend.append(el("span", "", hasTeamCutoffs() ? "Cor = pontos de corte da equipa para a posição:" : "Cor = pontos de corte da ficha de cada jogador (a equipa ainda não tem os seus):"));
   CUT_NAMES.forEach((l, n) => { const s = el("span", "tr-legend-item"); const i = el("i"); i.style.background = cutColor(n); s.append(i, l); legend.append(s); });
   card.append(legend);
  }
  return card;
 }
 function evolutionCard() {
  const k = S.metric, [label, unit] = METRICS[k];
  const card = el("section", "tr-card");
  const h = el("div", "tr-card-head"); h.append(el("h3", "", "Evolução do plantel"), el("span", "tr-muted", "mediana e faixa P25–P75 por avaliação coletiva")); card.append(h);
  const pts = S.data.evolution.filter(m => m.metrics[k].n);
  if (pts.length < 2) { card.append(el("p", "tr-muted", pts.length ? "A evolução aparece a partir da 2.ª avaliação coletiva." : "Sem dados.")); return card; }
  const W = 520, H = 190, all = pts.flatMap(m => [m.metrics[k].p25 ?? m.metrics[k].median, m.metrics[k].p75 ?? m.metrics[k].median]);
  const lo = Math.min(...all), hi = Math.max(...all), pad = (hi - lo || Math.abs(hi) * .05 || 1) * .2;
  const X = i => 40 + i * (W - 80) / (pts.length - 1), Y = v => 165 - (v - (lo - pad)) / ((hi + pad) - (lo - pad)) * 140;
  const wrap = el("div", "tr-evo");
  const svg = svgEl("svg", {viewBox: "0 0 " + W + " " + H, role: "img", "aria-label": "Evolução da mediana de " + label.toLocaleLowerCase("pt-PT")});
  for (let t = 0; t < 4; t++) svg.append(svgEl("line", {x1: 20, x2: W - 20, y1: 25 + t * 46, y2: 25 + t * 46, stroke: "currentColor", opacity: ".13", "stroke-dasharray": "3 5"}));
  const band = pts.filter(m => m.metrics[k].p25 != null);
  if (band.length > 1) svg.append(svgEl("path", {d: "M" + band.map(m => X(pts.indexOf(m)) + " " + Y(m.metrics[k].p75)).join(" L") + " L" + band.slice().reverse().map(m => X(pts.indexOf(m)) + " " + Y(m.metrics[k].p25)).join(" L") + "Z", fill: "var(--tr-brand)", opacity: ".18"}));
  svg.append(svgEl("polyline", {points: pts.map((m, i) => X(i) + "," + Y(m.metrics[k].median)).join(" "), fill: "none", stroke: "var(--tr-brand)", "stroke-width": 2.3, "stroke-linejoin": "round"}));
  pts.forEach((m, i) => { svg.append(svgEl("circle", {cx: X(i), cy: Y(m.metrics[k].median), r: 4.5, fill: "var(--tm-ui-card)", stroke: "var(--tr-brand)", "stroke-width": 2.3})); const t = svgEl("text", {x: X(i), y: Y(m.metrics[k].median) - 11, "text-anchor": "middle", "font-size": 12, "font-weight": 600, fill: "currentColor"}); t.textContent = fmt(m.metrics[k].median) + " " + unit; svg.append(t); });
  wrap.append(svg); card.append(wrap);
  const axis = el("div", "tr-evo-axis");
  for (const m of pts) { const s = el("span"); s.append(el("span", "", m.name), el("span", "tr-muted", "n = " + m.metrics[k].n)); axis.append(s); }
  card.append(axis);
  return card;
 }
 const hasTeamCutoffs = () => Object.values(S.data.cutoffs.current).some(Boolean);
 function cutoffsCard(cur, cmp) {
  const card = el("section", "tr-card");
  const head = el("div", "tr-card-head"); head.append(el("h3", "", "Pontos de corte · soma de 8 pregas"), btn("tr-ghost tr-small", hasTeamCutoffs() ? "Ajustar" : "Definir por posição", () => cutoffsDialog()));
  card.append(head);
  const total = cur.categories.reduce((a, b) => a + b, 0) || 1;
  const bar = el("div", "tr-cutbar");
  cur.categories.forEach((n, i) => { const s = el("span"); s.style.flex = String(n || 0.0001); s.style.background = cutColor(i); s.title = CUT_NAMES[i] + ": " + n; if (!n) s.style.display = "none"; bar.append(s); });
  const grid = el("div", "tr-cutgrid");
  cur.categories.forEach((n, i) => {
   const c = el("div"); const l = el("span", "tr-legend-item"); const dot = el("i"); dot.style.background = cutColor(i); l.append(dot, CUT_NAMES[i]);
   const v = el("strong", "", n); if (cmp && cmp.assessed) { const diff = n - cmp.categories[i]; v.append(el("small", "tr-muted", " " + (diff > 0 ? "+" : diff < 0 ? "−" : "±") + Math.abs(diff) + " vs. " + cmp.name.toLocaleLowerCase("pt-PT"))); }
   c.append(l, v); grid.append(c);
  });
  card.append(bar, grid);
  // Pontos de corte da equipa em vigor, por posição.
  const now = S.data.cutoffs.current, list = el("div", "tr-cut-positions");
  for (const g of GROUPS) {
   const c = now[g], row = el("span", "tr-cut-position");
   row.append(el("strong", "", g), el("span", c ? "" : "tr-muted", c ? "≤ " + fmt(c.dark_max, 0) + " · ≥ " + fmt(c.yellow_min, 0) + " · ≥ " + fmt(c.red_min, 0) + " mm" : "da ficha"));
   list.append(row);
  }
  card.append(list);
  card.title = Math.round(cur.categories[0] / total * 100) + "% em verde escuro";
  return card;
 }
 /* ---------- soma de 8 pregas por jogador (barras) ---------- */
 // Um grupo por cada conjunto de pontos de corte: posições com os mesmos pontos ficam juntas;
 // GR primeiro. Cada grupo tem o fundo nas 4 cores (suave, em degradê) dos seus pontos de corte.
 function cutGroups(players) {
  const map = new Map();
  for (const p of players.filter(q => q.values && q.values.sum_8 != null && q.cutoffs)) {
   const c = p.cutoffs, key = [c.dark_max, c.yellow_min, c.red_min].join("|");
   if (!map.has(key)) map.set(key, {cutoffs: c, rows: [], groups: new Set()});
   const g = map.get(key); g.rows.push(p); g.groups.add(p.group || "Sem posição");
  }
  const order = name => { const i = GROUPS.indexOf(name); return i < 0 ? 99 : i; };
  return [...map.values()].map(g => {
   const names = [...g.groups].sort((a, b) => order(a) - order(b));
   return {cutoffs: g.cutoffs, title: names.join(" · "), rank: order(names[0]), rows: g.rows.sort((a, b) => b.values.sum_8 - a.values.sum_8)};
  }).sort((a, b) => a.rank - b.rank || b.rows.length - a.rows.length);
 }
 function barScale(groups) {
  const vals = groups.flatMap(g => g.rows.map(p => p.values.sum_8)), cuts = groups.flatMap(g => [g.cutoffs.dark_max, g.cutoffs.red_min]);
  const lo = Math.max(0, Math.floor((Math.min(...vals, ...cuts) - 6) / 5) * 5), hi = Math.ceil((Math.max(...vals, ...cuts) + 6) / 5) * 5;
  return {lo, hi, pct: v => Math.max(0, Math.min(100, (v - lo) / (hi - lo) * 100))};
 }
 const rgba = (hex, a) => "rgba(" + parseInt(hex.slice(1, 3), 16) + "," + parseInt(hex.slice(3, 5), 16) + "," + parseInt(hex.slice(5, 7), 16) + "," + a + ")";
 function bandGradient(cutoffs, scale, dir, mode, alpha) {
  const w = 1.5, P = [0, 1, 2, 3].map(i => cutColor(i, mode)), at = v => scale.pct(v).toFixed(2) + "%", c = cutoffs;
  // Na impressão, cores sólidas (já misturadas com o branco): alguns browsers imprimem as
  // transparências como cor cheia.
  const tint = mode === "print" ? (hex, a) => mixWhite(hex, a) : rgba;
  const stops = [tint(P[0], alpha) + " 0%", tint(P[0], alpha) + " " + at(c.dark_max - w), tint(P[1], alpha) + " " + at(c.dark_max + w), tint(P[1], alpha) + " " + at(c.yellow_min - w),
   tint(P[2], alpha) + " " + at(c.yellow_min + w), tint(P[2], alpha) + " " + at(c.red_min - w), tint(P[3], alpha) + " " + at(c.red_min + w), tint(P[3], alpha) + " 100%"];
  return "linear-gradient(" + dir + "," + stops.join(",") + ")";
 }
 const mixWhite = (hex, a) => "rgb(" + [1, 3, 5].map(i => Math.round(parseInt(hex.slice(i, i + 2), 16) * a + 255 * (1 - a))).join(",") + ")";
 const groupMean = g => g.rows.reduce((t, p) => t + p.values.sum_8, 0) / g.rows.length;
 const cutsText = c => "Ótimo ≤ " + fmt(c.dark_max, 0) + " · Aceitável ≥ " + fmt(c.yellow_min, 0) + " · A melhorar ≥ " + fmt(c.red_min, 0) + " mm";
 function barsCard() {
  const card = el("section", "tr-card tr-bars");
  const groups = cutGroups(S.data.players);
  const cur = momentOf(S.data.current), cmp = S.data.compare ? momentOf(S.data.compare) : null;
  const head = el("div", "tr-card-head");
  const title = el("div"); title.append(el("h3", "", "Soma de 8 pregas por jogador"), el("span", "tr-muted", cur.name + " · " + span(cur.started_on, cur.ended_on) + (groups.length > 1 ? " · um gráfico por cada conjunto de pontos de corte" : "")));
  const mean = el("div", "tr-bars-mean"); mean.append(el("span", "tr-muted", "média do plantel"), el("strong", "", fmt(cur.metrics.sum_8.mean) + " mm"));
  if (cmp && cmp.metrics.sum_8.n) { const d = cur.metrics.sum_8.mean - cmp.metrics.sum_8.mean; mean.append(el("em", Math.abs(d) < 0.05 ? "" : d < 0 ? "is-good" : "is-bad", (Math.abs(d) < 0.05 ? "→ " : d > 0 ? "↑ +" : "↓ −") + fmt(Math.abs(d)) + " mm vs. " + cmp.name.toLocaleLowerCase("pt-PT"))); }
  head.append(title, mean); card.append(head);
  if (!groups.length) { card.append(el("p", "tr-muted", "Sem avaliações publicadas nesta avaliação coletiva.")); return card; }
  const legend = el("div", "tr-legend is-top");
  CUT_NAMES.forEach((l, n) => { const s = el("span", "tr-legend-item"); const i = el("i"); i.style.background = cutColor(n); s.append(i, l); legend.append(s); });
  card.append(legend);
  const scale = barScale(groups), alpha = document.documentElement.dataset.adminTheme === "light" ? 0.16 : 0.13;
  const chart = el("div", "tr-vbars");
  const axis = el("div", "tr-vbars-axis");
  for (let t = Math.ceil(scale.lo / 10) * 10; t <= scale.hi; t += 10) { const s = el("span", "", t); s.style.bottom = scale.pct(t) + "%"; axis.append(s); }
  chart.append(axis);
  const wrap = el("div", "tr-vbars-groups");
  for (const g of groups) {
   const col = el("div", "tr-vbars-group"); col.style.flex = g.rows.length + " 1 0"; col.style.maxWidth = (g.rows.length * 62 + 12) + "px";
   const plot = el("div", "tr-vbars-plot"); plot.style.background = bandGradient(g.cutoffs, scale, "to top", null, alpha);
   const names = el("div", "tr-vbars-names");
   for (const p of g.rows) {
    const i = p.category ?? window.TmBodyFigures.cutIndex(p.values.sum_8, g.cutoffs);
    const slot = btn("tr-vbar", "", () => openPlayer(p.athlete_id));
    const t = p.name + " · " + fmt(p.values.sum_8) + " mm · " + CUT_NAMES[i]; slot.title = t; slot.setAttribute("aria-label", t);
    const bar = el("span", "tr-vbar-fill"); bar.style.height = scale.pct(p.values.sum_8) + "%"; bar.style.background = cutColor(i);
    slot.append(el("span", "tr-vbar-value", fmt(p.values.sum_8)), bar); plot.append(slot);
    const n = el("span", "tr-vbar-name"); n.append(el("span", "", p.name)); names.append(n);
   }
   const mean = groupMean(g), line = el("span", "tr-mean-line"); line.style.bottom = scale.pct(mean) + "%";
   line.append(el("span", "", "média " + fmt(mean))); line.title = "Média deste gráfico: " + fmt(mean) + " mm"; plot.append(line);
   col.append(el("strong", "tr-vbars-title", g.title), plot, names, el("span", "tr-muted tr-vbars-cuts", cutsText(g.cutoffs)));
   wrap.append(col);
  }
  chart.append(wrap); card.append(chart);
  return card;
 }
 function stateOf(p) { return p.status === "published" ? ["Publicada", "ok"] : p.status === "draft" ? ["Rascunho", "neutral"] : ["Por avaliar", "warn"]; }
 function playersTable() {
  const k = S.metric, dir = METRICS[k][2];
  const card = el("section", "tr-card");
  const h = el("div", "tr-card-head"); h.append(el("h3", "", "Jogadores nesta avaliação"), el("span", "tr-muted", "clica num jogador para abrir a ficha individual")); card.append(h);
  const dOf = p => p.values && p.previous && p.values.sum_8 != null && p.previous.sum_8 != null ? Math.round((p.values.sum_8 - p.previous.sum_8) * 10) / 10 : null;
  const vOf = (p, k) => p.values ? p.values[k] : null;
  const cols = [colName(p => p.name), colPos(p => p.position),
   {key: "sum", label: "Soma 8 pregas", cls: "num", sort: p => vOf(p, "sum_8"), text: p => vOf(p, "sum_8") == null ? "—" : fmt(vOf(p, "sum_8")) + " mm"},
   {key: "delta", label: "vs. anterior", cls: "num", sort: dOf, text: p => dOf(p) == null ? "—" : (dOf(p) > 0 ? "+" : dOf(p) < 0 ? "−" : "") + fmt(Math.abs(dOf(p)))},
   {key: "fat", label: "Gordura", cls: "num", sort: p => vOf(p, "body_fat"), text: p => vOf(p, "body_fat") == null ? "—" : fmt(vOf(p, "body_fat")) + " %"},
   {key: "weight", label: "Peso", cls: "num", sort: p => vOf(p, "weight"), text: p => vOf(p, "weight") == null ? "—" : fmt(vOf(p, "weight")) + " kg"},
   {key: "smi", label: "IMM", cls: "num", sort: p => vOf(p, "smi"), text: p => vOf(p, "smi") == null ? "—" : fmt(vOf(p, "smi"))},
   {key: "state", label: "Estado", sort: p => ["pending", "draft", "published"].indexOf(p.status), text: p => stateOf(p)[0]}];
  const table = smartTable("overview", cols, S.data.players, p => {
   const v = p.values, prev = p.previous, delta = v && prev && v.sum_8 != null && prev.sum_8 != null ? v.sum_8 - prev.sum_8 : null;
   const name = btn("tr-link", p.name, () => openPlayer(p.athlete_id));
   const sum = el("span", "tr-sum"); const dot = el("i"); if (p.category != null) dot.style.background = cutColor(p.category); sum.append(dot, v ? fmt(v.sum_8) + " mm" : "—");
   const dl = el("span", delta == null ? "tr-muted" : delta < 0 ? "is-good" : delta > 0 ? "is-bad" : "", delta == null ? "—" : (delta > 0 ? "+" : delta < 0 ? "−" : "") + fmt(Math.abs(delta)));
   const [st, kind] = stateOf(p);
   return {cells: [name, p.position || "—", sum, dl, v ? fmt(v.body_fat) + " %" : "—", v ? fmt(v.weight) + " kg" : "—", v ? fmt(v.smi) : "—", pill(st, kind)], dim: S.pos && p.group !== S.pos};
  }, {sort: "pos"});
  card.append(table); return card;
 }
 function tableOf(headers, rows) {
  const wrap = el("div", "tr-table-wrap"), table = el("table", "tr-table"), thead = el("thead"), hr = el("tr");
  for (const hd of headers) { const [t, cls] = Array.isArray(hd) ? hd : [hd, ""]; hr.append(el("th", cls, t)); }
  thead.append(hr); table.append(thead);
  const tbody = el("tbody");
  for (const r of rows) {
   const tr = el("tr"); if (r.dim) tr.classList.add("is-dim");
   // Linha inteira clicável (exceto botões e menus dentro dela).
   if (r.open) { tr.classList.add("is-clickable"); tr.addEventListener("click", e => { if (!e.target.closest("button, a, input, select, .tr-more")) r.open(); }); }
   r.cells.forEach((c, i) => { const td = el("td", Array.isArray(headers[i]) ? headers[i][1] : ""); if (c instanceof Node) td.append(c); else td.textContent = c ?? "—"; tr.append(td); });
   tbody.append(tr);
  }
  table.append(tbody); wrap.append(table); return wrap;
 }

 /* ---------- Tabelas: ordenar e filtrar em cada coluna (canvas «Tabelas e filtros», F3) ----------
    cols: [{key, label, cls, sort: item => valor para ordenar (número, texto ou null), text: item => rótulo do filtro}]
    O estado (ordem e filtros) fica por tabela em S.tables[id] e mantém-se ao atualizar a página. */
 const CHEV = '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg>';
 const cmpVal = (a, b) => a == null && b == null ? 0 : a == null ? 1 : b == null ? -1 : typeof a === "number" && typeof b === "number" ? a - b : String(a).localeCompare(String(b), "pt-PT", {numeric: true, sensitivity: "base"});
 function smartTable(id, cols, items, rowOf, opts = {}) {
  S.tables = S.tables || {};
  const st = S.tables[id] || (S.tables[id] = {sort: opts.sort || null, dir: 1, hide: {}});
  const labelOf = (c, it) => { const t = c.text ? c.text(it) : c.sort(it); return t == null || t === "" ? "—" : String(t); };
  const wrap = el("div", "tr-smart");
  const draw = () => {
   let list = items.filter(it => cols.every(c => !(st.hide[c.key] && st.hide[c.key].size) || !st.hide[c.key].has(labelOf(c, it))));
   if (st.sort) { const c = cols.find(x => x.key === st.sort); if (c) list = list.slice().sort((a, b) => { const x = c.sort(a), y = c.sort(b); if (x == null || y == null) return cmpVal(x, y); return cmpVal(x, y) * st.dir; }); }
   const table = tableOf(cols.map(c => [c.label, c.cls || ""]).concat(opts.extra || []), list.map(rowOf));
   if (opts.cls) table.querySelector("table").classList.add(opts.cls);
   table.querySelectorAll("thead th").forEach((th, i) => {
    const c = cols[i]; if (!c) return;
    const sorted = st.sort === c.key, filtered = !!(st.hide[c.key] && st.hide[c.key].size);
    th.textContent = ""; th.setAttribute("aria-sort", sorted ? (st.dir > 0 ? "ascending" : "descending") : "none");
    const b = btn("tr-th" + (sorted || filtered ? " is-on" : ""), "", () => colMenu(b, c));
    b.setAttribute("aria-haspopup", "menu"); b.setAttribute("aria-label", c.label + " · ordenar e filtrar");
    b.append(el("span", "", c.label));
    if (filtered) b.append(el("i", "tr-th-dot"));
    const ic = el("span", "tr-th-ic"); ic.innerHTML = sorted ? (st.dir > 0 ? "↑" : "↓") : CHEV; b.append(ic);
    th.append(b);
   });
   const shown = list.length, total = items.length, any = Object.values(st.hide).some(x => x && x.size);
   const parts = [table];
   if (!total) parts.splice(0, 1, el("p", "tr-muted", opts.empty || "Sem dados."));
   else if (any) { const f = el("p", "tr-muted tr-note tr-smart-foot", "A mostrar " + shown + " de " + total + " · "); f.append(btn("tr-link-muted", "Limpar filtros", () => { st.hide = {}; draw(); })); parts.push(f); }
   wrap.replaceChildren(...parts);
  };
  function colMenu(anchor, c) {
   document.querySelectorAll(".tr-colmenu").forEach(m => m.remove());
   const menu = el("div", "tr-colmenu"); menu.setAttribute("role", "menu"); menu.setAttribute("aria-label", c.label);
   const close = () => { menu.remove(); document.removeEventListener("click", outside, true); document.removeEventListener("keydown", esc); window.removeEventListener("scroll", onScroll, true); };
   const outside = e => { if (!menu.contains(e.target) && !anchor.contains(e.target)) close(); };
   const esc = e => { if (e.key === "Escape") { close(); anchor.focus(); } };
   const onScroll = e => { if (!menu.contains(e.target)) close(); };
   const vals = [...new Map(items.map(it => [labelOf(c, it), c.sort(it)])).entries()].sort((a, b) => cmpVal(a[1], b[1])).map(x => x[0]);
   const num = items.some(it => typeof c.sort(it) === "number");
   const asc = num ? "Do menor para o maior" : "De A a Z", desc = num ? "Do maior para o menor" : "De Z a A";
   for (const [txt, dir, arrow] of [[asc, 1, "↑"], [desc, -1, "↓"]]) {
    const on = st.sort === c.key && st.dir === dir;
    const b = btn("tr-colmenu-item" + (on ? " is-on" : ""), "", () => { st.sort = c.key; st.dir = dir; draw(); close(); });
    b.setAttribute("role", "menuitemradio"); b.setAttribute("aria-checked", String(on)); b.append(el("span", "tr-colmenu-arrow", arrow), txt); menu.append(b);
   }
   if (st.sort === c.key) menu.append(btn("tr-colmenu-item is-muted", "Sem ordenação", () => { st.sort = null; draw(); close(); }));
   menu.append(el("span", "tr-colmenu-sep"));
   const hide = st.hide[c.key] || (st.hide[c.key] = new Set());
   const listBox = el("div", "tr-colmenu-list");
   const all = el("label", "tr-colmenu-check is-all"); const allCb = el("input"); allCb.type = "checkbox";
   all.append(allCb, el("span", "", "Selecionar tudo"));
   const sync = () => { allCb.checked = hide.size === 0; allCb.indeterminate = hide.size > 0 && hide.size < vals.length; };
   allCb.addEventListener("change", () => { if (allCb.checked) hide.clear(); else vals.forEach(v => hide.add(v)); listBox.querySelectorAll("input").forEach(x => { x.checked = allCb.checked; }); sync(); draw(); });
   let search = null;
   if (vals.length > 8) { search = el("input", "tr-colmenu-search"); search.type = "search"; search.placeholder = "Pesquisar"; search.setAttribute("aria-label", "Pesquisar em " + c.label); menu.append(search); }
   menu.append(all);
   for (const v of vals) {
    const row = el("label", "tr-colmenu-check"); const cb = el("input"); cb.type = "checkbox"; cb.checked = !hide.has(v);
    cb.addEventListener("change", () => { if (cb.checked) hide.delete(v); else hide.add(v); sync(); draw(); });
    row.append(cb, el("span", "", v)); row.dataset.v = v.toLocaleLowerCase("pt-PT"); listBox.append(row);
   }
   if (search) search.addEventListener("input", () => { const q = search.value.trim().toLocaleLowerCase("pt-PT"); listBox.querySelectorAll("label").forEach(l => { l.hidden = q && !l.dataset.v.includes(q); }); });
   menu.append(listBox); sync();
   panel.append(menu);
   const r = anchor.getBoundingClientRect(), w = 260;
   menu.style.left = Math.max(8, Math.min(window.innerWidth - w - 8, r.left - 6)) + "px";
   const below = window.innerHeight - r.bottom;
   if (below < 320 && r.top > below) { menu.style.bottom = (window.innerHeight - r.top + 6) + "px"; menu.style.maxHeight = (r.top - 16) + "px"; menu.classList.add("is-up"); }
   else { menu.style.top = (r.bottom + 6) + "px"; menu.style.maxHeight = (below - 16) + "px"; }
   setTimeout(() => { document.addEventListener("click", outside, true); document.addEventListener("keydown", esc); window.addEventListener("scroll", onScroll, true); }, 0);
   (search || menu.querySelector("button")).focus();
  }
  draw();
  return wrap;
 }
 // Colunas comuns: jogador (A–Z), posição (GR · DC · DL · MED · AV) e estado.
 const colName = get => ({key: "name", label: "Jogador", sort: x => get(x)});
 const colPos = get => ({key: "pos", label: "Posição", sort: x => { const g = get(x); return g ? posRank(GROUP[String(g).toUpperCase()] || g) : null; }, text: x => get(x) || "—"});
 // Hora local (do computador de quem vê) de um carimbo em segundos; só quando foi no próprio dia.
 const hhmm = secs => { if (!secs) return ""; const d = new Date(Number(secs) * (secs > 1e12 ? 1 : 1000)); return String(d.getHours()).padStart(2, "0") + ":" + String(d.getMinutes()).padStart(2, "0"); };
 const sameDay = (secs, iso) => { if (!secs || !iso) return false; const d = new Date(Number(secs) * (secs > 1e12 ? 1 : 1000)); return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0") === iso; };
 function dayTime(iso, secs) { const s = el("span", "tr-daytime"); s.append(iso ? dayLabel(iso) : "—"); if (iso && sameDay(secs, iso)) s.append(el("span", "tr-muted", " " + hhmm(secs))); return s; }

 /* ---------- ficha individual (a mesma dos clientes) ---------- */
 const GROUP = {GR: "GR", DC: "DC", DD: "DL", DE: "DL", DL: "DL", MDC: "MED", MC: "MED", MOC: "MED", MED: "MED", ED: "AV", EE: "AV", PL: "AV", AV: "AV"};
 // Pontos de corte da equipa em vigor para a posição do jogador (sem eles, a ficha usa os seus).
 function cutoffsFor(person) {
  const member = S.members.find(m => m.athlete_id === person.athlete_id);
  const group = GROUP[String(person.field_position || (member && member.position) || "").toUpperCase()];
  const c = group && S.data.cutoffs.current[group];
  return c ? {cutoffs: c, label: group} : null;
 }
 function openPlayer(athleteId, selectedId) {
  if (!window.TmAssessments || !window.TmAssessments.openEmbedded) { say("A ficha individual ainda não carregou. Tenta de novo.", true); return; }
  pushScroll();
  const holder = el("div", "tr-person");
  app.replaceChildren(holder);
  window.TmAssessments.openEmbedded({mount: holder, key: "a:" + athleteId, selectedId, backLabel: teamTitle(), team: {evolution: S.data.evolution, cutoffsFor},
   onBack: () => reload().then(popScroll).catch(e => say(message(e), true))});
  panel.scrollIntoView({block: "start"});
 }

 /* ---------- Plantel ---------- */
 // Ordem das tabelas: posição (GR, DC, DL, MED, AV, sem posição) e depois nome de A a Z.
 const posRank = g => { const i = GROUPS.indexOf(g); return i < 0 ? 99 : i; };
 const byPosName = (ga, na, gb, nb) => posRank(ga) - posRank(gb) || na.localeCompare(nb, "pt-PT");
 const memberGroup = m => { const c = m.field_position || m.position; return GROUPS.includes(c) ? c : null; };
 // Filtro de posições (várias de uma vez) nas tabelas do Plantel e das Avaliações.
 const posMatch = g => !S.posSel || !S.posSel.size || S.posSel.has(g || "none");
 function posChips() {
  if (!S.posSel) S.posSel = new Set();
  const chips = el("div", "tr-chips tr-pos-chips"); chips.setAttribute("role", "group"); chips.setAttribute("aria-label", "Filtrar posições");
  for (const [v, l] of [["", "Todas"], ...GROUPS.map(g => [g, g]), ["none", "Sem posição"]]) {
   const b = btn("tr-chip", l, () => { if (!v) S.posSel.clear(); else if (S.posSel.has(v)) S.posSel.delete(v); else S.posSel.add(v); renderTeam(); });
   b.setAttribute("aria-pressed", String(v ? S.posSel.has(v) : !S.posSel.size)); chips.append(b);
  }
  return chips;
 }
 // Menu «…» com as ações de uma linha.
 function moreMenu(label, items) {
  const wrap = el("div", "tr-more"), trigger = btn("tr-more-btn", "");
  trigger.setAttribute("aria-label", label); trigger.setAttribute("aria-haspopup", "menu"); trigger.setAttribute("aria-expanded", "false");
  trigger.innerHTML = '<svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><circle cx="5" cy="12" r="1.8"/><circle cx="12" cy="12" r="1.8"/><circle cx="19" cy="12" r="1.8"/></svg>';
  const menu = el("div", "tr-more-menu"); menu.setAttribute("role", "menu"); menu.hidden = true;
  const close = () => { menu.hidden = true; trigger.setAttribute("aria-expanded", "false"); document.removeEventListener("click", outside, true); document.removeEventListener("keydown", esc); };
  const outside = e => { if (!wrap.contains(e.target)) close(); };
  const esc = e => { if (e.key === "Escape") { close(); trigger.focus(); } };
  for (const [text, fn, danger] of items) {
   const b = btn("tr-more-item" + (danger ? " is-danger" : ""), text, () => { close(); fn(); }); b.setAttribute("role", "menuitem"); menu.append(b);
  }
  trigger.addEventListener("click", e => {
   e.stopPropagation();
   if (!menu.hidden) return close();
   document.querySelectorAll("#team-report-panel .tr-more-menu:not([hidden])").forEach(m => { m.hidden = true; });
   menu.hidden = false; trigger.setAttribute("aria-expanded", "true");
   // Posição fixa: a tabela tem scroll horizontal e cortaria o menu.
   const r = trigger.getBoundingClientRect(), up = window.innerHeight - r.bottom < 40 + items.length * 40;
   menu.classList.toggle("is-up", up);
   menu.style.right = Math.max(8, window.innerWidth - r.right) + "px";
   menu.style.top = up ? "" : (r.bottom + 4) + "px"; menu.style.bottom = up ? (window.innerHeight - r.top + 4) + "px" : "";
   document.addEventListener("click", outside, true); document.addEventListener("keydown", esc);
   window.addEventListener("scroll", close, {once: true, capture: true});
   menu.querySelector("button")?.focus();
  });
  wrap.append(trigger, menu); return wrap;
 }
 function accountType(m) { return m.team_only ? ["Só equipa", "neutral"] : m.service_mode === "consulta" ? ["Consulta", "brand"] : ["Acompanhamento", "ok"]; }
 function currentMembers() {
  const t = today(), by = new Map();
  for (const m of S.members) if (m.started_on <= t && (!m.ended_on || m.ended_on >= t)) by.set(m.athlete_id, m);
  return [...by.values()];
 }
 function renderRoster(body) {
  // Sem título repetido: a tabela começa no cabeçalho; pesquisa e «+ Adicionar jogador» ficam ao lado do título da página.
  const card = el("section", "tr-card tr-roster");
  const list = currentMembers();
  const search = S.rosterSearch || el("input");
  const host = el("div");
  const cols = [colName(m => m.name), colPos(m => m.field_position || m.position),
   {key: "since", label: "Na equipa desde", sort: m => m.started_on, text: m => dayLabel(m.started_on)},
   {key: "birth", label: "Data de nascimento", sort: m => m.birth_date || null, text: m => m.birth_date ? dayLabel(m.birth_date) : "—"},
   {key: "weight", label: "Peso", cls: "num", sort: m => m.last_weight_kg ?? null, text: m => m.last_weight_kg != null ? fmt(m.last_weight_kg) + " kg" : "—"},
   {key: "height", label: "Altura", cls: "num", sort: m => m.last_height_cm ?? null, text: m => m.last_height_cm != null ? fmt(m.last_height_cm, 0) + " cm" : "—"},
   {key: "last", label: "Última avaliação", sort: m => m.last_assessed || null, text: m => m.last_assessed ? dayLabel(m.last_assessed) : "—"}];
  const draw = () => {
   const q = S.search.trim().toLocaleLowerCase("pt-PT");
   const found = list.filter(m => !q || m.name.toLocaleLowerCase("pt-PT").includes(q));
   host.replaceChildren(found.length ? smartTable("roster", cols, found, m => {
    const menu = moreMenu("Ações de " + m.name, [["Editar", () => profileDialog(m)], ["Saída", () => exitDialog(m), true]]);
    return {open: () => openPlayer(m.athlete_id), cells: [btn("tr-link", m.name, () => openPlayer(m.athlete_id)), m.field_position || m.position || "—", dayLabel(m.started_on), m.birth_date ? dayLabel(m.birth_date) : "—",
     m.last_weight_kg != null ? fmt(m.last_weight_kg) + " kg" : "—", m.last_height_cm != null ? fmt(m.last_height_cm, 0) + " cm" : "—", m.last_assessed ? dayLabel(m.last_assessed) : "—", menu]};
   }, {extra: [["", ""]], sort: "pos"}) : el("p", "tr-muted", list.length ? "Ninguém encontrado." : "Ainda não há jogadores no plantel."));
  };
  search.addEventListener("input", () => { S.search = search.value; draw(); });
  draw();
  card.append(host, el("p", "tr-muted tr-note", "Carrega num jogador para abrir a ficha; em «…» › Editar alteras o perfil (posição, data de nascimento, altura e pontos de medição), que é o mesmo da ficha do cliente. Peso e altura são os da avaliação publicada mais recente."));
  const past = S.members.filter(m => m.ended_on && m.ended_on < today() && !list.some(x => x.athlete_id === m.athlete_id));
  if (past.length) { const d = el("details", "tr-past"); d.append(el("summary", "", "Saíram do plantel · " + past.length)); d.append(tableOf(["Jogador", "Entrada", "Saída"], past.map(m => ({cells: [m.name, dayLabel(m.started_on), dayLabel(m.ended_on)]})))); card.append(d); }
  body.append(card);
 }

 /* ---------- Avaliações coletivas ---------- */
 function renderMoments(body) {
  const d = S.data;
  if (!d.moments.length) { renderOverview(body); return; }
  const layout = el("div", "tr-moments");
  const list = el("section", "tr-moment-list"); list.setAttribute("aria-label", "Avaliações coletivas");
  for (const m of d.evolution.slice().reverse()) {
   const b = btn("tr-card tr-moment", "", async () => { S.selMoment = m.id; if (S.moment !== m.id) { S.moment = m.id; S.compare = null; await reload(); } else renderTeam(); });
   b.setAttribute("aria-pressed", String(S.selMoment === m.id));
   const top = el("span", "tr-moment-top"); top.append(el("strong", "", m.name), el("span", "tr-muted", m.assessed + "/" + m.eligible));
   const prog = el("span", "tr-progress"); const fill = el("span"); fill.style.width = (m.eligible ? m.assessed / m.eligible * 100 : 0) + "%"; if (m.assessed === m.eligible) fill.classList.add("is-ok"); prog.append(fill);
   b.append(top, el("span", "tr-muted", span(m.started_on, m.ended_on)), prog);
   list.append(b);
  }
  const m = d.moments.find(x => x.id === S.selMoment) || d.moments.at(-1);
  const detail = el("section", "tr-card tr-moment-detail");
  if (m.id !== d.current) { detail.append(el("p", "tr-muted tm-loading", "A carregar…")); S.moment = m.id; reload().catch(e => say(message(e), true)); layout.append(list, detail); body.append(layout); return; }
  const players = d.players, pending = players.filter(p => p.status === "pending").length, drafts = players.filter(p => p.status === "draft");
  const head = el("div", "tr-card-head tr-moment-head");
  const pub = players.filter(p => p.status === "published").length;
  // Estado em texto (sem botões); filtra-se no cabeçalho da coluna «Estado».
  const copy = el("div"); copy.append(el("h3", "", m.name), el("p", "tr-muted", span(m.started_on, m.ended_on) + " · " + pub + (pub === 1 ? " publicada" : " publicadas") + " · " + drafts.length + " rascunho · " + pending + " por avaliar"));
  head.append(copy);
  head.append(btn("tr-ghost", "Editar datas", () => momentDialog(m)));
  if (drafts.length) head.append(btn("tr-primary", "Publicar rascunhos (" + drafts.length + ")", () => publishDrafts(drafts)));
  detail.append(head);
  const vOf = (p, k) => p.values ? p.values[k] : null;
  const cols = [colName(p => p.name), colPos(p => p.position),
   {key: "when", label: "Data e hora", sort: p => p.assessed_on ? p.assessed_on + (sameDay(p.saved_at, p.assessed_on) ? " " + hhmm(p.saved_at) : "") : null, text: p => p.assessed_on ? dayLabel(p.assessed_on) : "—"},
   {key: "weight", label: "Peso", cls: "num", sort: p => vOf(p, "weight"), text: p => vOf(p, "weight") == null ? "—" : fmt(vOf(p, "weight")) + " kg"},
   {key: "sum", label: "Soma 8 pregas", cls: "num", sort: p => vOf(p, "sum_8"), text: p => vOf(p, "sum_8") == null ? "—" : fmt(vOf(p, "sum_8")) + " mm"},
   {key: "state", label: "Estado", sort: p => ["pending", "draft", "published"].indexOf(p.status), text: p => stateOf(p)[0]}];
  const table = smartTable("moment:" + m.id, cols, players, p => {
   const [st, kind] = stateOf(p);
   // Linha inteira: abre a avaliação na ficha (ou regista, se ainda não há). «…»: editar ou apagar.
   const go = p.status === "pending" ? () => registerFor(p, null) : p.status === "draft" ? () => registerFor(p, p.record_id) : () => openPlayer(p.athlete_id, p.record_id);
   const action = el("div", "tr-row-actions");
   if (p.status === "pending") action.append(btn("tr-primary tr-small", "Registar", go));
   else action.append(moreMenu("Ações da avaliação de " + p.name, [["Editar", () => registerFor(p, p.record_id)], ["Apagar", () => deleteAssessment(p), true]]));
   return {open: go, cells: [btn("tr-link", p.name, go), p.position || "—", dayTime(p.assessed_on, p.saved_at), p.values ? fmt(p.values.weight) + " kg" : "—", p.values ? fmt(p.values.sum_8) + " mm" : "—", pill(st, kind), action]};
  }, {extra: [["", "num"]], sort: "pos"});
  detail.append(table,
   el("p", "tr-muted tr-note", "Carrega num jogador para abrir a avaliação. «Registar» abre a mesma janela de avaliação dos clientes, com a data limitada aos dias desta avaliação coletiva. A hora é a do momento em que a avaliação foi guardada. Clica num cabeçalho para ordenar ou filtrar."));
  layout.append(list, detail); body.append(layout);
 }
 async function registerFor(p, recordId) {
  if (!window.TmAssessments) return;
  const [start, end] = p.window, t = today();
  try {
   await window.TmAssessments.openTeamAssessment({athleteId: p.athlete_id, recordId, start, end, day: t < start ? start : t > end ? end : t, mount: panel,
    saved: async () => { await reload(); }});
  } catch (e) { say(message(e), true); }
 }
 async function deleteAssessment(p) {
  if (!confirm("Apagar a avaliação de " + p.name + (p.assessed_on ? " (" + dayLabel(p.assessed_on) + ")" : "") + "? Sai também da ficha e da app e não pode ser anulado.")) return;
  try { await request("/api/v2/body-assessments/" + encodeURIComponent(p.record_id) + "/delete", {method: "POST", body: "{}"}); await reload(); say("Avaliação apagada."); }
  catch (e) { say(message(e), true); }
 }
 async function publishDrafts(drafts) {
  let ok = 0, missing = 0;
  for (const p of drafts) {
   try {
    const a = (await request("/api/v2/body-assessments/" + encodeURIComponent(p.record_id))).assessment;
    await request("/api/v2/body-assessments/" + encodeURIComponent(p.record_id), {method: "PUT", body: JSON.stringify({version: a.version, status: "published"})});
    ok++;
   } catch (e) { missing++; }
  }
  await reload();
  say(ok + (ok === 1 ? " avaliação publicada." : " avaliações publicadas.") + (missing ? " " + missing + " por completar (são precisas as 8 pregas)." : ""), !!missing);
 }

 /* ---------- diálogos ---------- */
 function dialog(title) {
  const dlg = el("dialog", "tr-dialog"); const form = el("form", "tr-dialog-inner"); form.method = "dialog";
  const head = el("div", "tr-dialog-head"); head.append(el("h3", "", title), btn("tr-close", "×", () => dlg.close()));
  head.querySelector(".tr-close").setAttribute("aria-label", "Fechar");
  const fields = el("div", "tr-fields"), error = el("p", "tr-error"); error.setAttribute("role", "status");
  const actions = el("div", "tr-dialog-actions");
  form.append(head, fields, error, actions); dlg.append(form); panel.append(dlg);
  dlg.addEventListener("close", () => dlg.remove());
  return {dlg, form, fields, error, actions};
 }
 function field(host, label, input, hint) {
  const l = el("label", "tr-field"); l.append(el("span", "tr-muted", label), input); if (hint) l.append(hint); host.append(l); return input;
 }
 function input(type, value, attrs = {}) { const i = el("input", "tr-input"); i.type = type; if (value != null) i.value = value; Object.assign(i, attrs); return i; }
 function select(options, value) { const s = el("select", "tr-input"); for (const [v, l] of options) { const o = el("option", "", l); o.value = v; s.append(o); } if (value != null) s.value = value; return s; }
 function submitWith(ui, label, fn, extra) {
  const cancel = btn("tr-ghost", "Cancelar", () => ui.dlg.close());
  const ok = el("button", "tr-primary", label); ok.type = "submit";
  if (extra) ui.actions.append(extra);
  ui.actions.append(cancel, ok);
  ui.form.addEventListener("submit", async e => { e.preventDefault(); ok.disabled = true; ui.error.textContent = ""; try { await fn(); ui.dlg.close(); } catch (err) { ui.error.textContent = message(err); } finally { ok.disabled = false; } });
  ui.dlg.showModal();
 }
 // Emblemas e fotografias: reduz no browser para PNG (máx. 512 px), aceitando também SVG e
 // imagens grandes; o servidor recebe sempre um ficheiro leve e num formato que aceita.
 const shrinkImage = (file, errorCode) => new Promise((resolve, reject) => {
  if (!file) return resolve(null);
  if (!/^image\//.test(file.type) && !/\.(svg|png|jpe?g|webp|gif|avif|heic)$/i.test(file.name)) return reject(Error(errorCode));
  const url = URL.createObjectURL(file), img = new Image();
  img.onload = () => {
   try {
    const w = img.naturalWidth || 512, h = img.naturalHeight || 512;
    // 1) Desenha em tamanho de trabalho; 2) corta as margens transparentes (o emblema fica
    // sempre centrado e do mesmo tamanho); 3) reduz para no máximo 512 px.
    const k0 = Math.min(1, 1024 / Math.max(w, h)), src = document.createElement("canvas");
    src.width = Math.max(1, Math.round(w * k0)); src.height = Math.max(1, Math.round(h * k0));
    const sx = src.getContext("2d"); sx.drawImage(img, 0, 0, src.width, src.height);
    let box = {x: 0, y: 0, w: src.width, h: src.height};
    try {
     const px = sx.getImageData(0, 0, src.width, src.height).data;
     let x0 = src.width, y0 = src.height, x1 = -1, y1 = -1;
     for (let y = 0; y < src.height; y++) for (let x = 0; x < src.width; x++) if (px[(y * src.width + x) * 4 + 3] > 8) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
     if (x1 >= x0 && y1 >= y0) box = {x: x0, y: y0, w: x1 - x0 + 1, h: y1 - y0 + 1};
    } catch {}
    const k = Math.min(1, 512 / Math.max(box.w, box.h)), canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(box.w * k)); canvas.height = Math.max(1, Math.round(box.h * k));
    canvas.getContext("2d").drawImage(src, box.x, box.y, box.w, box.h, 0, 0, canvas.width, canvas.height);
    resolve(canvas.toDataURL("image/png").split(",")[1]);
   } catch { reject(Error(errorCode)); } finally { URL.revokeObjectURL(url); }
  };
  img.onerror = () => { URL.revokeObjectURL(url); reject(Error(errorCode)); };
  img.src = url;
 });
 const readImage = file => new Promise((resolve, reject) => { if (!file) return resolve(null); const r = new FileReader(); r.onload = () => resolve(String(r.result).split(",")[1]); r.onerror = () => reject(Error("invalid_photo")); r.readAsDataURL(file); });
 function teamDialog(team) {
  const ui = dialog(team ? "Editar equipa" : "Adicionar equipa");
  const club = field(ui.fields, "Clube", input("text", team ? team.club : "", {required: true, maxLength: 120}));
  const name = field(ui.fields, "Equipa", input("text", team ? team.name : "", {required: true, maxLength: 120, placeholder: "Ex.: Sub-19"}));
  const file = field(ui.fields, "Emblema", input("file", null, {accept: "image/*,.svg"}), el("span", "tr-muted tr-note", "PNG, JPG, WebP ou SVG. Imagens grandes são reduzidas automaticamente."));
  submitWith(ui, "Guardar", async () => {
   const emblem = await shrinkImage(file.files[0], "invalid_emblem");
   if (team) { await api("/" + encodeURIComponent(team.id), "PUT", {club: club.value, name: name.value, emblem: emblem ?? undefined}); emblemVersion[team.id] = Date.now(); await reload(); }
   else { const r = await api("", "POST", {club: club.value, name: name.value, emblem: emblem ?? undefined}); await openTeam(r.id, "roster"); }
  });
 }
 function momentDialog(m) {
  const ui = dialog(m ? "Editar avaliação coletiva" : "Nova avaliação coletiva");
  const name = field(ui.fields, "Nome", input("text", m ? m.name : "", {required: true, maxLength: 120, placeholder: "Ex.: Pré-época"}));
  const row = el("div", "tr-field-row"); ui.fields.append(row);
  const start = field(row, "Primeiro dia", input("date", m ? m.started_on : today(), {required: true}));
  const end = field(row, "Último dia", input("date", m ? m.ended_on : today(), {required: true}));
  start.addEventListener("change", () => { if (end.value < start.value) end.value = start.value; });
  const del = m ? btn("tr-ghost is-danger", "Apagar", async () => {
   if (!confirm("Apagar a avaliação coletiva «" + m.name + "»? As avaliações dos jogadores continuam nas fichas.")) return;
   try { await api("/" + encodeURIComponent(S.team) + "/moments/" + encodeURIComponent(m.id), "DELETE"); ui.dlg.close(); S.moment = null; S.selMoment = null; await reload(); } catch (e) { ui.error.textContent = message(e); }
  }) : null;
  submitWith(ui, m ? "Guardar" : "Criar", async () => {
   const body = {name: name.value, start: start.value, end: end.value}, base = "/" + encodeURIComponent(S.team) + "/moments";
   if (m) await api(base + "/" + encodeURIComponent(m.id), "PUT", body);
   else { const r = await api(base, "POST", body); S.moment = r.id; S.selMoment = r.id; S.compare = null; S.tab = "moments"; S.asub = "moments"; }
   await reload();
  }, del);
 }
 function cutoffsDialog() {
  const ui = dialog("Pontos de corte da equipa");
  const view = S.data.cutoffs;
  ui.fields.append(el("p", "tr-muted", "Soma de 8 pregas, por posição. Definem as cores desta equipa (gráficos, tabela e relatórios) a partir da data escolhida; as avaliações anteriores mantêm os pontos que estavam em vigor."));
  const day = field(ui.fields, "Em vigor a partir de", input("date", today(), {required: true}));
  const grid = el("div", "tr-cut-matrix");
  grid.append(el("span"), ...[0, 2, 3].map((n, i) => { const h = el("span", "tr-cut-col"); const dot = el("i"); dot.style.background = cutColor(n); h.append(dot, ["Ótimo até", "Aceitável a partir de", "A melhorar a partir de"][i]); return h; }));
  const inputs = {};
  for (const g of GROUPS) {
   const base = view.current[g] || view.suggested[g];
   grid.append(el("strong", "", g));
   inputs[g] = ["dark_max", "yellow_min", "red_min"].map(k => { const i = input("text", String(base[k]).replace(".", ","), {inputMode: "decimal", required: true}); i.setAttribute("aria-label", g + " · " + k); grid.append(i); return i; });
  }
  ui.fields.append(grid);
  const copy = btn("tr-ghost tr-small", "Copiar DC para DL, MED e AV", () => { for (const g of ["DL", "MED", "AV"]) inputs[g].forEach((i, n) => { i.value = inputs.DC[n].value; }); });
  ui.fields.append(copy);
  submitWith(ui, "Guardar", async () => {
   const positions = {};
   for (const g of GROUPS) {
    const [d, y, r] = inputs[g].map(i => Number(i.value.replace(",", ".").trim()));
    if (![d, y, r].every(Number.isFinite) || !(d < y && y < r)) throw Error(g + ": os valores têm de subir (verde escuro < amarelo < vermelho).");
    positions[g] = {dark_max: d, yellow_min: y, red_min: r};
   }
   await api("/" + encodeURIComponent(S.team) + "/cutoffs", "PUT", {effective_on: day.value, positions});
   await reload(); say("Pontos de corte da equipa guardados.");
  });
 }
 // Perfil do jogador (o mesmo da ficha): dados pessoais, posição e pontos de medição.
 function profileDialog(m) {
  const ui = dialog(m.name);
  const [t] = accountType(m);
  ui.fields.append(el("p", "tr-muted", "No plantel desde " + dayLabel(m.started_on) + " · " + t + (m.last_assessed ? " · última avaliação a " + dayLabel(m.last_assessed) : " · ainda sem avaliações")));
  const c = {};
  c.name = field(ui.fields, "Nome", input("text", m.name, {required: true, maxLength: 120}));
  const r1 = el("div", "tr-field-row"); ui.fields.append(r1);
  c.sex = field(r1, "Sexo", select([["", "Escolher"], ["M", "Masculino"], ["F", "Feminino"]], m.sex || "")); c.sex.required = true;
  c.birth_date = field(r1, "Data de nascimento", input("date", m.birth_date || "", {required: true}));
  const r2 = el("div", "tr-field-row"); ui.fields.append(r2);
  c.position = field(r2, "Posição", select([["", "Por definir"], ...FIELD_POS], m.field_position || m.position || ""));
  c.ethnicity = field(r2, "Etnia", select([["none", "Sem indicação"], ["african", "Africana"], ["asian", "Asiática"]], m.ethnicity || "none"));
  c.height_cm = field(ui.fields, "Altura inicial (cm)", input("text", m.height_cm != null ? String(m.height_cm).replace(".", ",") : "", {inputMode: "decimal"}));
  const pts = el("div", "tr-field-row"); ui.fields.append(pts);
  const dist = (d, point) => d != null ? d : point != null ? Math.round(point * 20) / 10 : null;
  for (const [k, label, pointLabel, d] of [["arm_distance", "Distância do braço (cm)", "Ponto do braço", dist(m.arm_distance, m.arm_point)], ["thigh_distance", "Distância da coxa (cm)", "Ponto da coxa", dist(m.thigh_distance, m.thigh_point)]]) {
   const out = el("strong", "tr-point");
   const inp = field(pts, label, input("text", d != null ? String(d).replace(".", ",") : "", {inputMode: "decimal"}), out);
   const paint = () => { const v = Number(inp.value.replace(",", ".").trim()); out.textContent = pointLabel + ": " + (inp.value.trim() && Number.isFinite(v) && v > 0 ? fmt(Math.round(v / 2 * 10) / 10) + " cm" : "—"); };
   inp.addEventListener("input", paint); paint(); c[k] = inp;
  }
  const ficha = btn("tr-ghost", "Abrir ficha", () => { ui.dlg.close(); openPlayer(m.athlete_id); });
  submitWith(ui, "Guardar", async () => {
   const payload = {}; for (const [k, x] of Object.entries(c)) payload[k] = x.value;
   await api("/" + encodeURIComponent(S.team) + "/players/" + encodeURIComponent(m.athlete_id), "PUT", payload);
   await reload(); say("Perfil guardado.");
  }, ficha);
 }
 function exitDialog(m) {
  const ui = dialog("Saída do plantel");
  ui.fields.append(el("p", "tr-muted", m.name + " · as avaliações e o histórico mantêm-se."));
  const day = field(ui.fields, "Último dia no plantel", input("date", today(), {required: true}));
  submitWith(ui, "Guardar saída", async () => { await api("/" + encodeURIComponent(S.team) + "/members/" + encodeURIComponent(m.athlete_id), "PUT", {started_on: m.started_on, ended_on: day.value}); await reload(); });
 }
 async function playerDialog() {
  const ui = dialog("Adicionar jogador");
  const mode = el("div", "tr-segment"); mode.setAttribute("role", "group");
  let current = "new";
  const body = el("div", "tr-fields");
  const roster = (await request("/api/v2/athletes?include_team_only=1")).athletes;
  const inTeam = new Set(currentMembers().map(m => m.athlete_id));
  let controls = {};
  const paint = () => {
   body.replaceChildren(); controls = {};
   for (const b of mode.children) b.setAttribute("aria-pressed", String(b.dataset.mode === current));
   if (current === "existing") {
    controls.athlete_id = field(body, "Cliente", select([["", "Escolher cliente"], ...roster.filter(a => !inTeam.has(a.id)).map(a => [a.id, a.name])]));
    controls.athlete_id.required = true;
    controls.position = field(body, "Posição (se a ficha ainda não tiver)", select([["", "A da ficha"], ...FIELD_POS]));
   } else {
    controls.name = field(body, "Nome", input("text", "", {required: true, maxLength: 120}));
    const r1 = el("div", "tr-field-row"); body.append(r1);
    controls.sex = field(r1, "Sexo", select([["", "Escolher"], ["M", "Masculino"], ["F", "Feminino"]])); controls.sex.required = true;
    controls.birth_date = field(r1, "Data de nascimento", input("date", "", {required: true}));
    const r2 = el("div", "tr-field-row"); body.append(r2);
    controls.position = field(r2, "Posição", select([["", "Por definir"], ...FIELD_POS]));
    controls.ethnicity = field(r2, "Etnia", select([["none", "Sem indicação"], ["african", "Africana"], ["asian", "Asiática"]]));
    controls.height_cm = field(body, "Altura inicial (cm)", input("text", "", {required: true, inputMode: "decimal", placeholder: "Ex.: 178"}));
    // Distâncias medidas uma vez; na ficha fica o ponto médio (metade), fixo em todas as avaliações.
    const pts = el("div", "tr-field-row"); body.append(pts);
    for (const [k, label, pointLabel] of [["arm_distance", "Distância do braço (cm)", "Ponto do braço"], ["thigh_distance", "Distância da coxa (cm)", "Ponto da coxa"]]) {
     const out = el("strong", "tr-point", pointLabel + ": —");
     const inp = field(pts, label, input("text", "", {inputMode: "decimal"}), out);
     inp.addEventListener("input", () => { const v = Number(inp.value.replace(",", ".").trim()); out.textContent = pointLabel + ": " + (inp.value.trim() && Number.isFinite(v) && v > 0 ? fmt(Math.round(v / 2 * 10) / 10) + " cm" : "—"); });
     controls[k] = inp;
    }
    body.append(el("p", "tr-muted tr-note", "Braço: acrómio–olecrânio. Coxa: prega inguinal–rótula. O ponto (metade da distância) fica na ficha e aparece em todas as avaliações como referência do local de medição."));
    controls.photo = field(body, "Fotografia (opcional)", input("file", null, {accept: "image/*"}));
   }
   controls.started_on = field(body, "Entrada no plantel", input("date", today(), {required: true}));
  };
  for (const [v, l] of [["new", "Novo jogador"], ["existing", "Cliente existente"]]) { const b = btn("tr-chip", l, () => { current = v; paint(); }); b.dataset.mode = v; mode.append(b); }
  ui.fields.append(mode, body); paint();
  submitWith(ui, "Adicionar", async () => {
   const base = "/" + encodeURIComponent(S.team);
   if (current === "existing") await api(base + "/members", "POST", {athlete_id: controls.athlete_id.value, started_on: controls.started_on.value, position: controls.position.value || null});
   else {
    const payload = {};
    for (const [k, c] of Object.entries(controls)) payload[k] = k === "photo" ? await shrinkImage(c.files[0], "invalid_photo") : c.value;
    await api(base + "/new-player", "POST", payload);
   }
   await reload();
  });
 }

 /* ---------- Relatórios ---------- */
 const COLLECTIVE = {cover: ["Capa", 1], summary: ["Resumo do plantel", 1], bars: ["Soma de pregas por jogador", 1], dist: ["Distribuição por posição", 1], cuts: ["Pontos de corte", 1], evo: ["Evolução", 1], table: ["Tabela de jogadores", 1], sheets: ["Fichas individuais", 0], history: ["Evolução da soma de pregas (última página)", 1]};
 const INDIVIDUAL = {cover: ["Capa", 1], main: ["Indicadores e evolução", 1], body: ["Pregas e perímetros", 1], team: ["Comparação com a equipa", 1]};
 function renderReports(body) {
  const d = S.data, R = S.report;
  // O relatório abre a partir do próprio separador (Antropometria ou Hidratação).
  if (S.reportFor === "hydration" && window.TmTeamHydration) { window.TmTeamHydration.renderReport(body, null); return; }
  if (!d.moments.length) { const c = el("section", "tr-card tr-report-options"); c.append(el("p", "tr-muted", "Ainda não há avaliações coletivas.")); body.append(c); return; }
  const layout = el("div", "tr-report");
  const opts = el("section", "tr-card tr-report-options"); opts.setAttribute("aria-label", "Opções do relatório");
  const seg = el("div", "tr-segment is-wide"); seg.setAttribute("role", "group"); seg.setAttribute("aria-label", "Tipo de relatório");
  for (const [v, l] of [["collective", "Coletivo"], ["individual", "Individual"]]) { const b = btn("tr-chip", l, () => { R.kind = v; renderTeam(); }); b.setAttribute("aria-pressed", String(R.kind === v)); seg.append(b); }
  opts.append(seg);
  const assessed = d.players.filter(p => p.values);
  if (R.kind === "individual") {
   if (!assessed.some(p => p.athlete_id === R.player)) R.player = assessed[0]?.athlete_id || "";
   opts.append(field(el("div"), "Jogador", select(assessed.map(p => [p.athlete_id, p.name + " · " + (p.position || "—")]), R.player)).parentNode);
   opts.lastChild.querySelector("select").addEventListener("change", e => { R.player = e.target.value; renderTeam(); });
  }
  opts.append(twoLineSelect("Avaliação coletiva", d.moments.slice().reverse().map(m => [m.id, m.name + " · " + span(m.started_on, m.ended_on)]), d.current, v => { S.moment = v; S.compare = null; reload().catch(e => say(message(e), true)); }));
  const cur = momentOf(d.current), earlier = d.moments.filter(m => m.started_on < cur.started_on).reverse();
  if (earlier.length) opts.append(twoLineSelect("Comparar com", earlier.map(m => [m.id, m.name + " · " + span(m.started_on, m.ended_on)]), d.compare, v => { S.compare = v; reload().catch(e => say(message(e), true)); }));
  const set = R.kind === "individual" ? INDIVIDUAL : COLLECTIVE;
  const secs = el("div", "tr-sections"); secs.append(el("span", "tr-muted", "Secções"));
  for (const [k, [label, n]] of Object.entries(set)) {
   const on = !R.off[k];
   const row = el("label", "tr-check"); const cb = input("checkbox"); cb.checked = on;
   cb.addEventListener("change", () => { R.off = {...R.off, [k]: !cb.checked}; renderTeam(); });
   row.append(cb, el("span", "", label), el("span", "tr-muted", k === "sheets" ? assessed.length + " pág." : n + " pág."));
   secs.append(row);
  }
  opts.append(secs);
  const preview = el("section", "tr-report-preview"); preview.setAttribute("aria-label", "Pré-visualização");
  const ph = el("div", "tr-card-head"); ph.append(el("h3", "", "Pré-visualização · A4"), el("span", "tr-muted", "sempre em fundo claro, para imprimir"));
  const pagesHost = el("div", "tr-pages"); preview.append(ph, pagesHost);
  const exportBtn = btn("tr-primary tr-export", "Exportar PDF", () => printPages(sheet));
  opts.append(exportBtn);
  layout.append(opts, preview); body.append(layout);
  let sheet = null;
  buildReport().then(pages => {
   sheet = pages; exportBtn.textContent = "Exportar PDF · " + pages.length + (pages.length === 1 ? " página" : " páginas");
   for (const p of pages) { const thumb = el("div", "tr-thumb" + (p.classList.contains("is-landscape") ? " is-land" : "")); const clone = p.cloneNode(true); thumb.append(clone); pagesHost.append(thumb); }
   if (!pages.length) pagesHost.append(el("p", "tr-muted", "Escolhe pelo menos uma secção."));
  }).catch(e => { pagesHost.append(el("p", "tr-error", "Não foi possível preparar o relatório: " + message(e))); });
 }
 function printPages(pages) {
  if (!pages || !pages.length) return;
  document.getElementById("tr-print-sheet")?.remove();
  const sheet = el("div", "trp-sheet"); sheet.id = "tr-print-sheet";
  for (const p of pages) sheet.append(p.cloneNode(true));
  document.body.append(sheet);
  window.addEventListener("afterprint", () => sheet.remove(), {once: true});
  window.print();
 }
 // Páginas A4 (794 × 1123 px a 96 ppp), as mesmas na pré-visualização e na impressão.
 // Relatórios em português e inglês: o português primeiro, o inglês a seguir em itálico.
 const EN = {sum_8: "Sum of 8 skinfolds", body_fat: "Body fat", weight: "Body mass", smi: "Skeletal muscle index"};
 const CUT_EN = ["Optimal", "Good", "Acceptable", "Needs improvement"];
 const bi = (pt, en) => { const s = el("span", "trp-bi"); s.append(el("span", "", pt), el("em", "trp-en", en)); return s; };
 const h3 = (pt, en, lead) => { const h = el("h3"); if (lead) h.append(lead); h.append(el("span", "", pt), el("em", "trp-en", en)); return h; };
 const vsName = m => m.name.toLocaleLowerCase("pt-PT");
 // Nomes das avaliações coletivas em inglês (meses e pré-época); o resto fica como foi escrito.
 const PT_EN = {"janeiro": "January", "fevereiro": "February", "março": "March", "abril": "April", "maio": "May", "junho": "June", "julho": "July", "agosto": "August",
  "setembro": "September", "outubro": "October", "novembro": "November", "dezembro": "December", "pré-época": "Pre-season", "pre-época": "Pre-season", "pré-temporada": "Pre-season"};
 const nameEn = name => String(name || "").replace(/pr[ée]-(?:época|temporada)|[a-zà-ú]+/gi, w => PT_EN[w.toLocaleLowerCase("pt-PT")] || w);
 const vsNameEn = m => nameEn(m.name);
 // Datas do relatório em números (28/11/2026): servem às duas línguas.
 const dnum = d => d ? d.slice(8, 10) + "/" + d.slice(5, 7) + "/" + d.slice(0, 4) : "";
 const momentDate = m => !m ? "" : m.started_on === m.ended_on || !m.ended_on ? dnum(m.started_on)
  : m.started_on.slice(0, 7) === m.ended_on.slice(0, 7) ? m.started_on.slice(8, 10) + "–" + dnum(m.ended_on) : dnum(m.started_on) + "–" + dnum(m.ended_on);
 const spanNum = (a, b) => !a ? "" : !b || a === b ? dnum(a) : dnum(a) + "–" + dnum(b);
 // Época desportiva: de junho a maio (ex.: 28/11/2026 → 2026/27).
 const seasonOf = d => { const y = +d.slice(0, 4), m = +d.slice(5, 7), a = m >= 6 ? y : y - 1; return a + "/" + String(a + 1).slice(2); };
 function page(title, sub, titleEn, subEn) {
  const p = el("section", "trp-page");
  // Topo de todas as páginas: equipa à esquerda; número da página e emblema à direita.
  const top = el("div", "trp-top"), right = el("span", "trp-top-right"), badge = el("span", "trp-badge");
  const t = S.data.team;
  if (t.has_emblem) { const img = el("img"); img.src = emblemUrl(t.id); img.alt = ""; badge.append(img); } else badge.textContent = initials(t.club);
  right.append(el("span", "trp-num"), badge);
  const curM = S.data.evolution.find(m => m.id === S.data.current), season = seasonOf(curM ? curM.started_on : today());
  top.append(el("span", "", teamTitle() + " · " + season), right);
  p.append(top);
  // Cada texto e a sua tradução ficam juntos (a tradução na linha logo abaixo).
  if (title) { const g = el("div", "trp-pair is-inline"); g.append(el("h1", "", title)); if (titleEn) g.append(el("p", "trp-en trp-en-title", titleEn)); p.append(g); }
  if (sub) { const g = el("div", "trp-pair is-inline"); g.append(el("p", "trp-sub", sub)); if (subEn) g.append(el("p", "trp-sub trp-en", subEn)); p.append(g); }
  return p;
 }
 // Boneco das pregas: média de cada prega no plantel e, entre parênteses, a diferença face à
 // avaliação coletiva anterior (descer é bom). Os valores ficam escritos ao lado de cada ponto.
 const FOLD_EN = {subscapular: "Subscapular", triceps: "Triceps", biceps: "Biceps", suprailiac: "Iliac crest", supraspinal: "Supraspinale", abdominal: "Abdominal", thigh: "Front thigh", calf: "Medial calf"};
 function trpFoldMap(cur, cmp) {
  const F = window.TmBodyFigures, now = cur.skinfolds || {}, before = cmp && cmp.skinfolds ? cmp.skinfolds : {};
  if (!F || !F.SKIN_SITE || !Object.values(now).some(v => v != null)) return null;
  const fig = F.figureFor("M"), svg = F.skinfoldMap(fig, now, "#4f6f93", {});
  svg.classList.add("trp-fold-map"); svg.setAttribute("viewBox", "-190 -8 740 368");
  svg.setAttribute("aria-label", "Média de cada prega no plantel");
  const NS = "http://www.w3.org/2000/svg", mk = (tag, attrs, text) => { const n = document.createElementNS(NS, tag); for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v); if (text != null) n.textContent = text; return n; };
  const sides = {left: [], right: []};
  for (const [key, site] of Object.entries(F.SKIN_SITE)) {
   const v = now[key]; if (v == null) continue;
   const [x, y] = fig.sites[site];
   sides[x < 180 ? "left" : "right"].push({key, x, y, v, d: before[key] != null ? v - before[key] : null});
  }
  for (const [side, list] of Object.entries(sides)) {
   list.sort((a, b) => a.y - b.y);
   let last = -100;
   for (const it of list) { it.ly = Math.max(it.y, last + 34); last = it.ly; }
   for (const it of list) {
    const lx = side === "left" ? -14 : 374, anchor = side === "left" ? "end" : "start";
    svg.append(mk("path", {d: `M${it.x} ${it.y} L${side === "left" ? lx + 4 : lx - 4} ${it.ly - 4}`, class: "trp-fold-lead"}));
    const t = mk("text", {x: lx, y: it.ly - 1, "text-anchor": anchor, class: "trp-fold-value"});
    t.append(mk("tspan", {}, fmt(it.v) + " mm"));
    if (it.d != null) t.append(mk("tspan", {class: Math.abs(it.d) < 0.05 ? "trp-fold-eq" : it.d < 0 ? "trp-fold-good" : "trp-fold-bad"}, " (" + (Math.abs(it.d) < 0.05 ? "±" : it.d > 0 ? "+" : "−") + fmt(Math.abs(it.d)) + ")"));
    svg.append(t, mk("text", {x: lx, y: it.ly + 12, "text-anchor": anchor, class: "trp-fold-name"}, (F.SKIN_LABEL[it.key] || it.key) + " · " + FOLD_EN[it.key]));
   }
  }
  return svg;
 }
 function trpKpis(items) {
  const g = el("div", "trp-kpis");
  for (const [label, value, delta, cls] of items) { const c = el("div", "trp-kpi"); const sm = el("small"); if (Array.isArray(label)) sm.append(bi(label[0], label[1])); else sm.textContent = label; c.append(sm, el("strong", "", value)); if (delta) c.append(el("em", cls || "", delta)); g.append(c); }
  return g;
 }
 // num = índices das colunas numéricas (cabeçalho e valores alinhados à direita).
 function trpTable(headers, rows, num = []) {
  const t = el("table", "trp-table"), h = el("tr"); headers.forEach((x, i) => { const th = el("th", num.includes(i) ? "num" : ""); if (Array.isArray(x)) th.append(bi(x[0], x[1])); else th.textContent = x; h.append(th); }); const thead = el("thead"); thead.append(h); t.append(thead);
  const b = el("tbody"); for (const r of rows) { const tr = el("tr"); r.forEach((c, i) => { const td = el("td", num.includes(i) ? "num" : ""); if (c instanceof Node) td.append(c); else td.textContent = c; tr.append(td); }); b.append(tr); } t.append(b); return t;
 }
 const deltaText = (now, before, unit, dir) => { if (now == null || before == null) return ["", ""]; const dl = now - before; return [(Math.abs(dl) < 0.05 ? "→ " : dl > 0 ? "↑ +" : "↓ −") + fmt(Math.abs(dl)) + " " + unit, dir && Math.abs(dl) >= 0.05 ? (dl * dir > 0 ? "is-good" : "is-bad") : ""]; };
 function catDot(cat) { const i = el("i", "trp-dot"); if (cat != null) i.style.background = cutColor(cat, "print"); return i; }
 function trpDistribution(players, k) {
  const [, unit] = METRICS[k], done = players.filter(p => valueOf(p, k) != null);
  const box = el("div", "trp-dist");
  if (!done.length) return box;
  const vals = done.map(p => valueOf(p, k)), lo = Math.floor(Math.min(...vals) - 2), hi = Math.ceil(Math.max(...vals) + 2), x = v => ((v - lo) / (hi - lo || 1) * 100) + "%";
  for (const [g, list] of [["Plantel", done], ...GROUPS.map(g => [g, done.filter(p => p.group === g)])]) {
   if (!list.length) continue;
   // Posição (Plantel com a tradução a cinzento) e, na linha de baixo, o número de jogadores.
   const row = el("div", "trp-dist-row"), lab = el("div", "trp-dist-label"), nm = el("strong", "", g);
   if (g === "Plantel") nm.append(el("em", "trp-en", " · Squad"));
   lab.append(nm, el("span", "trp-dist-n", "n = " + list.length)); row.append(lab);
   const track = el("div", "trp-track"); const vs = list.map(p => valueOf(p, k));
   if (list.length > 1) { const b = el("span", "trp-box"); b.style.left = x(quantile(vs, .25)); b.style.width = "calc(" + x(quantile(vs, .75)) + " - " + x(quantile(vs, .25)) + ")"; track.append(b); }
   const md = el("span", "trp-median"); md.style.left = x(quantile(vs, .5)); track.append(md);
   list.forEach((p, j) => { const d = el("span", "trp-pt"); d.style.left = x(valueOf(p, k)); d.style.top = (j % 2 ? 64 : 36) + "%"; d.style.background = k === "sum_8" && p.category != null ? cutColor(p.category, "print") : "#4f6f93"; track.append(d); });
   row.append(track, el("span", "trp-val", fmt(quantile(vs, .5)) + " " + unit)); box.append(row);
  }
  const ax = el("div", "trp-dist-row trp-axis"); const ticks = el("div", "trp-ticks"); for (let t = 0; t <= 4; t++) ticks.append(el("span", "", fmt(lo + (hi - lo) * t / 4, 0))); ax.append(el("span"), ticks, el("span")); box.append(ax);
  return box;
 }
 function trpEvolution(k) {
  const pts = S.data.evolution.filter(m => m.metrics[k].n && m.started_on <= momentOf(S.data.current).started_on);
  const wrap = el("div", "trp-evo"); const [label, unit] = METRICS[k];
  wrap.append(h3(label, EN[k]));
  if (pts.length < 2) { wrap.append(el("p", "trp-sub", pts.length ? fmt(pts[0].metrics[k].median) + " " + unit + " (mediana / median) · só uma avaliação coletiva / only one team assessment" : "Sem dados / No data")); return wrap; }
  const W = 680, H = 150, all = pts.flatMap(m => [m.metrics[k].p25 ?? m.metrics[k].median, m.metrics[k].p75 ?? m.metrics[k].median]), lo = Math.min(...all), hi = Math.max(...all), pad = (hi - lo || 1) * .2;
  const X = i => 50 + i * (W - 100) / (pts.length - 1), Y = v => 125 - (v - (lo - pad)) / ((hi + pad) - (lo - pad)) * 100;
  const svg = svgEl("svg", {viewBox: "0 0 " + W + " " + H, width: "100%"});
  const band = pts.filter(m => m.metrics[k].p25 != null);
  if (band.length > 1) svg.append(svgEl("path", {d: "M" + band.map(m => X(pts.indexOf(m)) + " " + Y(m.metrics[k].p75)).join(" L") + " L" + band.slice().reverse().map(m => X(pts.indexOf(m)) + " " + Y(m.metrics[k].p25)).join(" L") + "Z", fill: "#4f6f93", opacity: ".15"}));
  svg.append(svgEl("polyline", {points: pts.map((m, i) => X(i) + "," + Y(m.metrics[k].median)).join(" "), fill: "none", stroke: "#4f6f93", "stroke-width": 2}));
  pts.forEach((m, i) => { svg.append(svgEl("circle", {cx: X(i), cy: Y(m.metrics[k].median), r: 4, fill: "#fff", stroke: "#4f6f93", "stroke-width": 2}));
   const t = svgEl("text", {x: X(i), y: Y(m.metrics[k].median) - 9, "text-anchor": "middle", "font-size": 11, "font-weight": 600, fill: "#1e1e20"}); t.textContent = fmt(m.metrics[k].median);
   // Unidade ao lado do valor: mais pequena, peso normal e cor neutra.
   const tu = svgEl("tspan", {"font-size": 9, "font-weight": 400, fill: "#8e8e93", dx: 2}); tu.textContent = unit; t.append(tu); svg.append(t);
   const l = svgEl("text", {x: X(i), y: 145, "text-anchor": "middle", "font-size": 10, fill: "#636366"}); l.textContent = momentDate(m) + " · n=" + m.metrics[k].n; svg.append(l); });
  wrap.append(svg); return wrap;
 }
 async function buildReport() {
  const d = S.data, R = S.report, cur = momentOf(d.current), cmp = d.compare ? momentOf(d.compare) : null;
  const pages = [], off = R.off, sub = momentDate(cur) + (cmp ? " · comparação com " + momentDate(cmp) : ""); const subEn = momentDate(cur) + (cmp ? " · compared with " + momentDate(cmp) : "");
  const cover = (title, line, titleEn) => { const p = page(); p.classList.add("is-cover"); const b = el("div", "trp-cover"); const badge = el("div", "trp-emblem", initials(d.team.club)); if (d.team.has_emblem) { const img = el("img"); img.src = emblemUrl(d.team.id); img.alt = ""; badge.replaceChildren(img); } const tp = el("div", "trp-pair"); tp.append(el("h1", "", title), el("p", "trp-en trp-en-title", titleEn));
   const lines = el("div", "trp-pair"); lines.append(el("p", "trp-sub", line));
   b.append(badge, tp, lines); p.append(b); return p; };
  if (R.kind === "collective") {
   const done = d.players.filter(p => p.values);
   if (!off.cover) pages.push(cover("Relatório de composição corporal", teamTitle() + " · " + spanNum(cur.started_on, cur.ended_on), "Body composition report"));
   if (!off.summary) {
    const p = page("Resumo do plantel", cur.assessed + " de " + cur.eligible + " jogadores avaliados · médias" + (cmp ? " e variação vs. " + momentDate(cmp) : ""),
     "Squad summary", cur.assessed + " of " + cur.eligible + " players assessed · means" + (cmp ? " and change vs. " + momentDate(cmp) : ""));
    p.append(trpKpis(Object.entries(METRICS).map(([k, [l, u, dir]]) => { const [dt, cls] = deltaText(cur.metrics[k].mean, cmp && cmp.metrics[k].n ? cmp.metrics[k].mean : null, u, dir); return [[l, EN[k]], fmt(cur.metrics[k].mean) + " " + u, dt, cls]; })));
    const folds = trpFoldMap(cur, cmp);
    if (folds) p.append(h3("Pregas · média do plantel" + (cmp ? " (diferença vs. " + momentDate(cmp) + ")" : ""), "Skinfolds · squad mean" + (cmp ? " (change vs. " + momentDate(cmp) + ")" : "")), folds);
    p.append(h3("Por posição (mediana)", "By position (median)"));
    p.append(trpTable([["Posição", "Position"], "n", ["Soma 8 pregas", "Sum of 8 skinfolds"], ["Gordura", "Body fat"], ["Peso", "Body mass"], ["IMM", "SMI"]], GROUPS.filter(g => cur.groups[g].sum_8.n).map(g => [g, String(cur.groups[g].sum_8.n), fmt(cur.groups[g].sum_8.median) + " mm", fmt(cur.groups[g].body_fat.median) + " %", fmt(cur.groups[g].weight.median) + " kg", fmt(cur.groups[g].smi.median)]), [1, 2, 3, 4, 5]));
    pages.push(p);
   }
   if (!off.bars) pages.push(barsPage(d, cur, cmp));
   if (!off.dist) { const p = page("Distribuição por posição", "Cada ponto é um jogador · caixa P25–P75 · traço = mediana", "Distribution by position", "Each dot is a player · box P25–P75 · line = median"); p.append(h3("Soma de 8 pregas", "Sum of 8 skinfolds"), trpDistribution(d.players, "sum_8"), h3("Gordura corporal", "Body fat"), trpDistribution(d.players, "body_fat")); pages.push(p); }
   if (!off.cuts) {
    const p = page("Pontos de corte", "Soma de 8 pregas · " + (hasTeamCutoffs() ? "pontos de corte da equipa por posição" : "pontos de corte da ficha de cada jogador"),
     "Cut-offs", "Sum of 8 skinfolds · " + (hasTeamCutoffs() ? "team cut-offs by position" : "each player's own cut-offs"));
    p.append(trpTable([["Posição", "Position"], ["Ótimo até", "Optimal up to"], ["Aceitável a partir de", "Acceptable from"], ["A melhorar a partir de", "Needs improvement from"]], GROUPS.map(g => { const c = d.cutoffs.current[g]; return [g, c ? fmt(c.dark_max, 0) + " mm" : "da ficha / player's", c ? fmt(c.yellow_min, 0) + " mm" : "—", c ? fmt(c.red_min, 0) + " mm" : "—"]; }), [1, 2, 3]));
    p.append(trpKpis(CUT_NAMES.map((l, i) => { const diff = cmp && cmp.assessed ? cur.categories[i] - cmp.categories[i] : null; return [[l, CUT_EN[i]], String(cur.categories[i]), diff == null ? "" : (diff > 0 ? "+" : diff < 0 ? "−" : "±") + Math.abs(diff) + " vs. " + momentDate(cmp), ""]; })));
    for (const [i, l] of CUT_NAMES.entries()) { const list = done.filter(x => x.category === i); if (!list.length) continue; p.append(h3(l, CUT_EN[i], catDot(i)), el("p", "trp-names", list.map(x => x.name + " (" + fmt(x.values.sum_8) + ")").join(" · "))); }
    pages.push(p);
   }
   if (!off.evo) { const p = page("Evolução", "Mediana e faixa P25–P75 em cada avaliação coletiva", "Progression", "Median and P25–P75 band at each team assessment"); for (const k of Object.keys(METRICS)) p.append(trpEvolution(k)); pages.push(p); }
   if (!off.table) {
    const rows = d.players.slice().sort((a, b) => byPosName(a.group, a.name, b.group, b.name)).map(x => { const v = x.values, pv = x.previous; const s = el("span"); s.append(catDot(x.category), " " + (v ? fmt(v.sum_8) : "—")); return [x.name, x.position || "—", s, v && pv ? (v.sum_8 - pv.sum_8 > 0 ? "+" : "−") + fmt(Math.abs(v.sum_8 - pv.sum_8)) : "—", v ? fmt(v.body_fat) : "—", v ? fmt(v.weight) : "—", v ? fmt(v.smi) : "—"]; });
    for (let i = 0; i < Math.max(rows.length, 1); i += 28) { const p = page(i ? "Tabela de jogadores (cont.)" : "Tabela de jogadores", sub, i ? "Player table (cont.)" : "Player table", subEn); p.append(trpTable([["Jogador", "Player"], ["Posição", "Position"], ["Soma 8 pregas (mm)", "Sum of 8 skinfolds (mm)"], ["vs. anterior", "vs. previous"], ["Gordura (%)", "Body fat (%)"], ["Peso (kg)", "Body mass (kg)"], ["IMM", "SMI"]], rows.slice(i, i + 28), [2, 3, 4, 5, 6])); pages.push(p); }
   }
   if (!off.sheets) for (const x of done) pages.push(sheetPage(x, cur, cmp));
   if (!off.history) pages.push(...historyPages(d));
  } else {
   const x = d.players.find(p => p.athlete_id === R.player);
   if (!x) return [];
   if (!off.cover) pages.push(cover("Relatório individual\n" + x.name, teamTitle() + " · " + (x.position || "") + " · avaliação de / assessment on " + dnum(x.assessed_on), "Individual report"));
   const view = await request("/api/v2/body-assessments/person?key=" + encodeURIComponent("a:" + x.athlete_id));
   const list = view.assessments.filter(a => a.status === "published" && a.assessed_on <= x.assessed_on), a = list.find(r => r.id === x.record_id) || list.at(-1), prev = list[list.indexOf(a) - 1];
   if (!off.main) {
    const p = page(x.name + " · " + (x.position || ""), "Avaliação de " + dnum(a.assessed_on), null, "Assessment on " + dnum(a.assessed_on));
    const v = r => ({sum_8: r.results.sum8, body_fat: r.results.fat_pct, weight: r.measures.weight_kg, smi: r.results.smi});
    const cv = v(a), pv = prev ? v(prev) : null;
    p.append(trpKpis(Object.entries(METRICS).map(([k, [l, u, dir]]) => { const [dt, cls] = deltaText(cv[k], pv ? pv[k] : null, u, dir); return [[l, EN[k]], fmt(cv[k]) + " " + u, dt ? dt + " vs. anterior / previous" : "", cls]; })));
    p.append(h3("Evolução", "Progression"), trpTable([["Data", "Date"], ["Peso (kg)", "Body mass (kg)"], ["Soma 8 pregas (mm)", "Sum of 8 skinfolds (mm)"], ["Gordura (%)", "Body fat (%)"], ["IMM", "SMI"], ["Soma perímetros (cm)", "Sum of girths (cm)"]], list.slice(-10).map(r => [dnum(r.assessed_on), fmt(r.measures.weight_kg), fmt(r.results.sum8), fmt(r.results.fat_pct), fmt(r.results.smi), fmt(r.results.girth_sum)]), [1, 2, 3, 4, 5]));
    pages.push(p);
   }
   if (!off.body && window.TmBodyFigures) {
    const p = page("Pregas e perímetros", "Avaliação de " + dnum(a.assessed_on) + " · pontos de medição: braço " + fmt(view.person.arm_point_cm) + " cm, coxa " + fmt(view.person.thigh_point_cm) + " cm",
     "Skinfolds and girths", "Assessment on " + dnum(a.assessed_on) + " · measurement sites: arm " + fmt(view.person.arm_point_cm) + " cm, thigh " + fmt(view.person.thigh_point_cm) + " cm");
    const F = window.TmBodyFigures, fig = F.figureFor(view.person.sex), cat = F.skinfoldCategory(a.results.sum8, view.person.cutoffs);
    const g = el("div", "trp-figures");
    const c1 = el("div"); c1.append(h3("Pregas · soma " + fmt(a.results.sum8) + " mm", "Skinfolds · sum " + fmt(a.results.sum8) + " mm"), F.skinfoldMap(fig, a.measures, cat ? cat.color : null, {}));
    const c2 = el("div"); c2.append(h3("Perímetros · soma muscular " + fmt(a.results.girth_sum) + " cm", "Girths · muscle sum " + fmt(a.results.girth_sum) + " cm"), F.perimeterMap(fig, a.measures, {}));
    g.append(c1, c2); p.append(g); pages.push(p);
   }
   if (!off.team) {
    const p = page("Comparação com a equipa", momentDate(cur) + " · mediana do plantel e da posição (" + (x.group || "—") + ")", "Comparison with the team", momentDate(cur) + " · squad and position median (" + (x.group || "—") + ")");
    p.append(trpTable([["Indicador", "Indicator"], ["Jogador", "Player"], ["Mediana do plantel", "Squad median"], ["Mediana " + (x.group || "posição"), (x.group || "Position") + " median"], ["P25–P75 do plantel", "Squad P25–P75"]], Object.entries(METRICS).map(([k, [l, u]]) => [bi(l, EN[k]), fmt(x.values[k]) + " " + u, fmt(cur.metrics[k].median) + " " + u, x.group ? fmt(cur.groups[x.group][k].median) + " " + u : "—", cur.metrics[k].n > 1 ? fmt(cur.metrics[k].p25) + "–" + fmt(cur.metrics[k].p75) : "—"]), [1, 2, 3, 4]));
    p.append(h3("Soma de 8 pregas no plantel", "Sum of 8 skinfolds in the squad"), trpDistribution(d.players.map(q => q.athlete_id === x.athlete_id ? q : {...q, category: null}), "sum_8"));
    pages.push(p);
   }
  }
  pages.forEach((p, i) => { const n = p.querySelector(".trp-num"); if (n) n.textContent = String(i + 1); });
  return pages;
 }
 // Legenda das cores em parágrafo, no fim da página: cor, nome e intervalo de cada grupo
 // de pontos de corte (ex.: «Ótimo · GR ≤ 50 · Restantes ≤ 45 mm»).
 const fmtCut = v => fmt(v, Number.isInteger(Math.round(v * 10) / 10) ? 0 : 1);
 const cutRange = (i, c) => [`≤ ${fmtCut(c.dark_max)}`, `${fmtCut(c.dark_max)}–${fmtCut(c.yellow_min)}`, `${fmtCut(c.yellow_min)}–${fmtCut(c.red_min)}`, `≥ ${fmtCut(c.red_min)}`][i];
 function cutLegend(groups, note) {
  const box = el("div", "trp-cut-legend");
  box.append(h3("Legenda", "Legend"));
  const named = groups.length === 2 && groups.some(g => g.title === "GR");
  // Cada grupo: nome (em inglês a cinzento, quando é traduzido) e intervalo.
  const label = g => groups.length === 1 ? null : named ? (g.title === "GR" ? ["GR"] : ["Restantes", "Others"]) : [g.title];
  CUT_NAMES.forEach((name, i) => {
   const line = el("p"), dot = el("i"); dot.style.background = cutColor(i, "print");
   const what = el("span", "trp-cut-name"); what.append(el("span", "", name), el("em", "trp-en", " · " + CUT_EN[i]));
   const ranges = el("span", "trp-cut-ranges");
   groups.forEach((g, n) => {
    if (n) ranges.append(el("span", "trp-cut-sep", " · "));
    const l = label(g);
    if (l) { ranges.append(l[0]); if (l[1]) ranges.append(el("em", "trp-en", " / " + l[1])); ranges.append(" "); }
    ranges.append(cutRange(i, g.cutoffs));
   });
   ranges.append(" mm");
   line.append(dot, what, ranges);
   box.append(line);
  });
  if (note) box.append(el("p", "trp-sub", note));
  return box;
 }
 // Última página: soma de 8 pregas de todos os jogadores em todas as avaliações coletivas,
 // com a cor da categoria no fundo. Com muitas avaliações a página passa a horizontal.
 function historyPages(d) {
  const moms = d.evolution.filter(m => m.assessed), rows = d.sum8_history || [];
  if (!moms.length || !rows.length) return [];
  // Tudo numa só página: a altura das linhas ajusta-se ao número de jogadores.
  const land = moms.length > 8, height = land ? 682 : 1011, perPage = rows.length;
  const rowH = Math.max(13, Math.min(26, Math.floor((height - 215) / (rows.length + 1))));
  const deltaOf = r => { const seq = moms.map(m => r.values[m.id]).filter(Boolean).map(v => v.sum_8); return seq.length > 1 ? seq.at(-1) - seq[0] : null; };
  const maxDelta = Math.max(0, ...rows.map(r => Math.abs(deltaOf(r) ?? 0)));
  const out = [];
  for (let i = 0; i < rows.length; i += perPage) {
   const p = page("Evolução da soma de 8 pregas" + (i ? " (cont.)" : ""), null, "Sum of 8 skinfolds over time" + (i ? " (cont.)" : ""));
   const t = el("table", "trp-table trp-history"), hr = el("tr"); t.style.setProperty("--row", rowH + "px");
   // Coluna dos nomes só com a largura dos nomes, para ficarem perto dos valores.
   const nameW = Math.min(190, Math.max(110, Math.max(...rows.map(r => r.name.length)) * 6.6 + 14));
   const th0 = el("th"); th0.style.width = nameW + "px"; hr.append(th0);
   for (const m of moms) hr.append(el("th", "", momentDate(m)));
   const thv = el("th"); thv.append(bi("Variação", "Change")); hr.append(thv);
   const thead = el("thead"); thead.append(hr); t.append(thead);
   const body = el("tbody");
   for (const r of rows.slice(i, i + perPage)) {
    const tr = el("tr"); const name = el("td", "trp-history-name", r.name); if (!r.active) { name.classList.add("is-past"); name.title = "Já não está no plantel"; }
    tr.append(name);
    const seq = [];
    for (const m of moms) {
     const v = r.values[m.id], td = el("td", "trp-history-cell", v ? fmt(v.sum_8) : "");
     if (v) { seq.push(v.sum_8); if (v.category != null) td.style.background = mixWhite(cutColor(v.category, "print"), .55); }
     tr.append(td);
    }
    const dl = seq.length > 1 ? seq.at(-1) - seq[0] : null;
    // Variação com barra de dados: parte do zero (ao centro) para a esquerda quando desce e para
    // a direita quando sobe; o comprimento é proporcional à maior variação da tabela.
    const td = el("td", "trp-history-delta");
    if (dl == null) { td.textContent = "—"; td.classList.add("is-empty"); }
    else {
     const track = el("span", "trp-dbar"), bar = el("i"), w = maxDelta ? Math.abs(dl) / maxDelta * 50 : 0;
     bar.style.width = w + "%"; bar.style.left = dl < 0 ? (50 - w) + "%" : "50%"; track.append(bar);
     // O número fica junto ao zero, do lado oposto ao crescimento da barra.
     const lab = el("span", "trp-dbar-value " + (dl > 0 ? "is-left" : "is-right"), Math.abs(dl) < 0.05 ? "± 0" : (dl > 0 ? "+" : "−") + fmt(Math.abs(dl)));
     track.append(lab); td.append(track);
    }
    tr.append(td);
    body.append(tr);
   }
   t.append(body); p.append(t);
   const end = el("div", "trp-pair trp-foot");
   end.append(el("p", "trp-sub", "Variação = última avaliação com dados menos a primeira. Nomes a cinzento: jogadores que já saíram do plantel."),
    el("p", "trp-sub trp-en", "Change = last assessment with data minus the first. Names in grey: players who have left the squad."));
   p.append(end);
   if (land) { const inner = el("div", "trp-land"); inner.append(...p.childNodes); p.append(inner); p.classList.add("is-landscape"); }
   out.push(p);
  }
  return out;
 }
 // Página do PDF: barras horizontais por jogador, uma secção por conjunto de pontos de corte.
 function barsPage(d, cur, cmp) {
  const p = page();
  const head = el("div", "trp-bars-head");
  const t = el("div", "trp-pair is-inline"); t.append(el("h1", "", "Soma de 8 pregas por jogador"), el("p", "trp-en trp-en-title", "Sum of 8 skinfolds by player"));
  const metric = el("div", "trp-bars-metric");
  // Só a data por baixo do título (o título já diz o que é); a média fica à direita.
  const m1 = el("div", "trp-bars-date"); m1.append(el("span", "trp-sub", spanNum(cur.started_on, cur.ended_on)));
  const m2 = el("div", "trp-bars-mean"); const ml = el("span", "trp-sub", "média"); ml.append(el("em", "trp-en", " · average")); m2.append(ml);
  const mv = el("strong", "", fmt(cur.metrics.sum_8.mean) + " mm"); m2.append(mv);
  // Valor e, entre parênteses, a diferença face à avaliação anterior.
  if (cmp && cmp.metrics.sum_8.n) { const dl = cur.metrics.sum_8.mean - cmp.metrics.sum_8.mean; mv.append(el("span", "trp-bars-diff" + (Math.abs(dl) < 0.05 ? "" : dl < 0 ? " is-good" : " is-bad"), " (" + (Math.abs(dl) < 0.05 ? "±" : dl > 0 ? "+" : "−") + fmt(Math.abs(dl)) + ")")); }
  // Título com a data logo por baixo, à esquerda; média à direita, na mesma faixa.
  head.append(t, m1); metric.append(head); p.append(metric); // a média já está nos gráficos e no resumo do plantel
  const groups = cutGroups(d.players);
  if (!groups.length) { p.append(el("p", "trp-sub", "Sem avaliações publicadas / No published assessments.")); return p; }
  const scale = barScale(groups), rows = groups.reduce((a, g) => a + g.rows.length, 0);
  // Altura das linhas: o gráfico e a legenda cabem sempre na página.
  const rowH = Math.max(10, Math.min(28, Math.floor((660 - groups.length * 30) / rows)));
  const box = el("div", "trp-hbars"); box.style.setProperty("--row", rowH + "px");
  // Nomes alinhados à esquerda com o resto da página; coluna só com a largura dos nomes.
  // Largura medida do nome mais comprido: o gráfico começa logo a seguir.
  const ctx = document.createElement("canvas").getContext("2d"); ctx.font = '500 ' + Math.min(11, rowH - 2) + 'px "Inter Tight", Arial, sans-serif';
  const longest = Math.max(...groups.flatMap(g => g.rows.map(x => ctx.measureText(x.name).width)));
  box.style.setProperty("--names", Math.ceil(Math.min(190, longest + 2)) + "px");
  for (const g of groups) {
   const sec = el("div", "trp-hbars-group");
   const cap = el("div", "trp-hbars-cap"); cap.append(el("strong", "", g.title));
   const grid = el("div", "trp-hbars-grid");
   const names = el("div", "trp-hbars-names"), plot = el("div", "trp-hbars-plot");
   plot.style.background = bandGradient(g.cutoffs, scale, "to right", "print", 0.16);
   for (const x of g.rows) {
    const i = x.category ?? window.TmBodyFigures.cutIndex(x.values.sum_8, g.cutoffs);
    names.append(el("span", "", x.name));
    const row = el("div", "trp-hbar"); const bar = el("span", "trp-hbar-fill"); bar.style.width = scale.pct(x.values.sum_8) + "%"; bar.style.background = cutColor(i, "print");
    // Valor e, entre parênteses, a diferença face à avaliação anterior (quando existe).
    const val = el("span", "trp-hbar-value", fmt(x.values.sum_8));
    if (x.previous && x.previous.sum_8 != null) { const dd = x.values.sum_8 - x.previous.sum_8; val.append(el("span", "trp-hbar-diff", " (" + (Math.abs(dd) < 0.05 ? "±" : dd > 0 ? "+" : "−") + fmt(Math.abs(dd)) + ")")); }
    row.append(bar, val); plot.append(row);
   }
   const mean = groupMean(g), line = el("span", "trp-mean-line"); line.style.left = scale.pct(mean) + "%"; const lt = el("span", "", "média "); lt.append(el("em", "trp-en", "· avg. "), fmt(mean)); line.append(lt); plot.append(line);
   grid.append(names, plot); sec.append(cap, grid); box.append(sec);
  }
  const ax = el("div", "trp-hbars-axis"); const ticks = el("div");
  for (let t = Math.ceil(scale.lo / 10) * 10; t <= scale.hi; t += 10) { const s = el("span", "", t); s.style.left = scale.pct(t) + "%"; ticks.append(s); }
  ax.append(el("span"), ticks); box.append(ax);
  p.append(box, cutLegend(groups));
  return p;
 }
 function sheetPage(x, cur, cmp) {
  const p = page(x.name, (x.position || "—") + " · avaliação de " + dnum(x.assessed_on), null, "Assessment on " + dnum(x.assessed_on));
  p.append(trpKpis(Object.entries(METRICS).map(([k, [l, u, dir]]) => { const [dt, cls] = deltaText(x.values[k], x.previous ? x.previous[k] : null, u, dir); return [[l, EN[k]], fmt(x.values[k]) + " " + u, dt ? dt + (cmp ? " vs. " + momentDate(cmp) : "") : "", cls]; })));
  const cat = el("p", "trp-sub"); cat.append(catDot(x.category), " " + (x.category != null ? CUT_NAMES[x.category] + " / " + CUT_EN[x.category] : "Sem categoria / No category") + " · pontos de corte / cut-offs " + fmt(x.cutoffs.dark_max, 0) + " / " + fmt(x.cutoffs.yellow_min, 0) + " / " + fmt(x.cutoffs.red_min, 0) + " mm");
  p.append(cat, h3("No plantel", "Within the squad"), trpTable([["Indicador", "Indicator"], ["Jogador", "Player"], ["Mediana do plantel", "Squad median"], ["Mediana " + (x.group || "posição"), (x.group || "Position") + " median"]], Object.entries(METRICS).map(([k, [l, u]]) => [bi(l, EN[k]), fmt(x.values[k]) + " " + u, fmt(cur.metrics[k].median) + " " + u, x.group ? fmt(cur.groups[x.group][k].median) + " " + u : "—"]), [1, 2, 3]));
  return p;
 }

 // Troca de tema: o gráfico de barras e as cores da visão geral seguem o modo claro/escuro.
 new MutationObserver(() => {
  if (S.data && ((S.tab === "moments" && S.asub !== "moments") || S.tab === "hydration") && !S.reportFor && app.querySelector(".tr.is-team") && !app.querySelector(".tm-as")) renderTeam();
 }).observe(document.documentElement, {attributes: true, attributeFilter: ["data-admin-theme"]});

 // Ferramentas partilhadas com a Hidratação (admin-team-hydration.js): mesmo aspeto, diálogos e relatórios.
 window.TmTeamKit = {S, API, GROUPS, el, btn, actBtn, svgEl, fmt, api, say, message, pill, today, initials, tableOf, dialog, field, input, select, submitWith,
  moreMenu, twoLineSelect, byPosName, posMatch, posChips, page, bi, h3, trpKpis, trpTable, printPages, dnum, teamTitle, emblemUrl, cutColor, mixWhite, rgba, seasonOf,
  renderTeam, topBar, pushScroll, popScroll, smartTable, colName, colPos, hhmm, sameDay, panel, app, get data() { return S.data; }, get members() { return S.members; }};

 /* ---------- entrada pela navegação ---------- */
 window.tmOpenTeamReports = async aid => {
  try {
   if (window.TmAssessments && window.TmAssessments.leaveEmbed && app.querySelector(".tm-as")) window.TmAssessments.leaveEmbed();
   scrollStack.length = 0;
   if (!aid) return await showList();
   const d = await api("/client-directory");
   const member = d.clients.find(r => r.id === aid);
   if (!member) return await showList();
   await openTeam(member.team_id, "overview");
   openPlayer(aid);
  } catch (e) { app.replaceChildren(el("p", "tr-error", "Não foi possível carregar as equipas: " + message(e))); }
 };
})();
