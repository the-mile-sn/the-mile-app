/* Equipas · Hidratação (20/12/2026): como aprovado no canvas «Equipas · Hidratação».
   Funciona como a Antropometria: Dashboard (gráficos coletivos), Testes (registo direto na tabela),
   ficha de hidratação de cada jogador e relatórios coletivo e individual (PDF, PT · EN).
   Cálculos e pontos de corte vêm do servidor (team_hydration_v2.py); aqui repetem-se só para o
   registo mostrar a perda, a taxa de sudação e o estado enquanto se escreve. */
(() => {
 const K = () => window.TmTeamKit;
 const H = {team: null, data: null, test: null, compare: null, metric: "usg", pos: "", sub: "dashboard", sel: null, edits: {}, loading: null,
  report: {kind: "collective", player: "", off: {}}};
 const MET = {usg: ["Densidade urinária", "", 3], urine_color: ["Cor da urina", "", 1], loss_pct: ["Perda de peso", "%", 1], sweat_lph: ["Taxa de sudação", "L/h", 2]};
 const EN = {usg: "Urine specific gravity", urine_color: "Urine colour", loss_pct: "Body mass loss", sweat_lph: "Sweat rate"};
 // Escala de cor da urina (1 = muito clara … 8 = muito escura).
 const URINE = ["#F6F3C2", "#F1EC9E", "#EEE27A", "#E9D45A", "#E2C33F", "#D7AE2D", "#C79426", "#A97A22"];
 const RED = {dark: "#E8817A", light: "#C9524B", print: "#C24A43"};
 const ERR = {duplicate_hydration_test: "Já há um teste neste dia com este momento.", invalid_hydration_test: "Confirma a data e o momento.",
  invalid_session_minutes: "Duração da sessão inválida (em minutos).", invalid_temperature: "Temperatura inválida.",
  invalid_usg: "Densidade inválida (entre 1.000 e 1.050, ex.: 1.018).", invalid_urine_color: "Cor da urina inválida (1 a 8).",
  invalid_weight: "Peso inválido (em kg).", invalid_fluids: "Líquidos inválidos (em litros).", invalid_weight_change: "A diferença entre o peso pré e pós parece errada (mais de 10 %).",
  invalid_hydration_settings: "Confirma os pontos de corte (o nível «muito desidratado» tem de ser acima do primeiro).", invalid_note: "A nota é demasiado longa."};
 const msg = e => ERR[e.message] || K().message(e);
 const mode = () => document.documentElement.dataset.adminTheme === "light" ? "light" : "dark";
 const green = m => K().cutColor(0, m || mode()), orange = m => K().cutColor(3, m || mode()), red = m => RED[m || mode()];
 const fu = v => v == null || !Number.isFinite(Number(v)) ? "—" : Number(v).toFixed(3);
 const fm = (k, v, unit = true) => v == null ? "—" : k === "usg" ? fu(v) : K().fmt(v, MET[k][2]) + (unit && MET[k][1] ? " " + MET[k][1] : "");
 const dnum = d => K().dnum(d);
 const tlabel = t => dnum(t.tested_on) + " · " + t.moment;
 const num = v => { if (v == null || v === "") return null; const n = parseFloat(String(v).replace(",", ".")); return Number.isFinite(n) ? n : null; };
 const base = () => "/" + encodeURIComponent(K().S.team) + "/hydration";
 const statusOf = v => !v || v.status == null ? ["Por testar", "neutral"] : v.status === "hydrated" ? ["Hidratado", "ok"] : v.status === "severe" ? ["Muito desidratado", "danger"] : ["Desidratado", "warn"];
 const colorFor = (status, m) => status === "hydrated" ? green(m) : status === "severe" ? red(m) : status ? orange(m) : "transparent";
 // Dentro (verde) / acima (laranja) do ponto de corte de cada métrica; a taxa de sudação não tem.
 function bad(k, v) {
  if (!v || v[k] == null) return null;
  if (k === "usg") return v.status !== "hydrated";
  if (k === "urine_color") return !v.color_ok;
  if (k === "loss_pct") return !v.loss_ok;
  return null;
 }
 const cutOf = k => { const c = H.data.settings; return k === "usg" ? c.usg_max : k === "urine_color" ? c.color_max : k === "loss_pct" ? c.loss_max : null; };

 /* ---------- dados ---------- */
 async function load() {
  const S = K().S, team = S.team, q = new URLSearchParams();
  if (H.team === team) { if (H.test) q.set("test", H.test); if (H.compare) q.set("compare", H.compare); }
  const p = K().api(base() + (q.toString() ? "?" + q : ""));
  H.loading = p;
  try {
   const d = await p;
   if (H.loading !== p || K().S.team !== team) return;
   if (H.team !== team) { H.edits = {}; H.pos = ""; H.sel = null; }
   H.team = team; H.data = d; H.test = d.current; H.compare = d.compare;
   if (!H.sel || !d.tests.some(t => t.id === H.sel)) H.sel = d.current;
  } catch (e) { K().say(msg(e), true); }
  finally { if (H.loading === p) H.loading = null; }
  if (K().S.tab === "hydration") K().renderTeam();
 }
 const reload = () => load();
 function ready(body) {
  if (H.team === K().S.team && H.data) return true;
  body.append(K().el("p", "tr-muted tm-loading", "A carregar a hidratação…"));
  if (!H.loading) load();
  return false;
 }
 const testOf = id => H.data.tests.find(t => t.id === id);

 /* ---------- cabeçalho e separadores ---------- */
 function headActions(openReport) {
  const {actBtn} = K();
  return [actBtn("tertiary", "sliders", "Pontos de corte", () => settingsDialog()), actBtn("secondary", "report", "Gerar relatório", openReport), actBtn("primary", "plus", "Teste de hidratação", () => testDialog(null))];
 }
 function render(body) {
  const {el, btn} = K();
  if (!ready(body)) return;
  const nav = el("div", "tr-segment th-sub"); nav.setAttribute("role", "group"); nav.setAttribute("aria-label", "Hidratação");
  for (const [v, l] of [["dashboard", "Dashboard"], ["tests", "Testes"]]) { const b = btn("tr-chip", l, () => { H.sub = v; K().renderTeam(); }); b.setAttribute("aria-pressed", String(H.sub === v)); nav.append(b); }
  if (!H.data.tests.length) {
   body.append(nav);
   const c = el("section", "tr-card tr-empty");
   c.append(el("h3", "", "Ainda não há testes de hidratação"), el("p", "tr-muted", "Cria um teste (dia e momento da recolha) e regista a densidade urinária, a cor da urina e, se houver sessão, as pesagens antes e depois."),
    btn("tr-ghost tr-pill-btn", "+ Teste de hidratação", () => testDialog(null)));
   body.append(c); return;
  }
  // Dashboard · Testes: segmento à esquerda da barra de filtros (no Dashboard) ou por cima do registo.
  if (H.sub === "tests") { body.append(nav); renderTests(body); } else renderDashboard(body, nav);
 }

 /* ---------- Dashboard ---------- */
 function renderDashboard(body, nav) {
  const {el, btn, pill, twoLineSelect, GROUPS} = K();
  const d = H.data, cur = testOf(d.current), cmp = d.compare ? testOf(d.compare) : null;
  const bar = el("section", "tr-toolbar");
  if (nav) bar.append(nav);
  bar.append(twoLineSelect("Teste", d.tests.slice().reverse().map(t => [t.id, tlabel(t)]), d.current, v => { H.test = v; H.compare = null; H.sel = v; reload(); }));
  const earlier = d.tests.filter(t => (t.tested_on + t.created_at) < (cur.tested_on + cur.created_at)).reverse();
  if (earlier.length) bar.append(twoLineSelect("Comparar com", earlier.map(t => [t.id, tlabel(t)]), d.compare, v => { H.compare = v; reload(); }));
  if (cur.session_minutes) bar.append(pill("Sessão " + cur.session_minutes + " min" + (cur.temperature_c != null ? " · " + K().fmt(cur.temperature_c, 0) + " °C" : "")));
  bar.append(pill(cur.tested + " de " + cur.eligible + " testados", cur.tested === cur.eligible ? "ok" : "warn"));
  const chips = el("div", "tr-chips"); chips.setAttribute("role", "group"); chips.setAttribute("aria-label", "Filtrar posição");
  for (const [v, l] of [["", "Todas"], ...GROUPS.map(g => [g, g])]) { const b = btn("tr-chip", l, () => { H.pos = v; K().renderTeam(); }); b.setAttribute("aria-pressed", String(H.pos === v)); chips.append(b); }
  bar.append(chips); body.append(bar);
  if (!cur.tested) {
   const c = el("section", "tr-card tr-empty"); c.append(el("p", "tr-muted", "Ainda não há resultados neste teste."), btn("tr-ghost", "Registar resultados", () => { H.sub = "tests"; H.sel = cur.id; K().renderTeam(); }));
   body.append(c); return;
  }
  // Cartões: média de cada métrica (clicar escolhe a métrica dos gráficos).
  const kpis = el("section", "tr-kpis"); kpis.setAttribute("aria-label", "Médias do plantel");
  const vals = d.players.map(p => p.values).filter(Boolean);
  for (const [k, [label]] of Object.entries(MET)) {
   const now = cur[k], before = cmp ? cmp[k] : null, on = H.metric === k;
   const card = K().btn("tr-kpi", "", () => { H.metric = k; K().renderTeam(); }); card.setAttribute("aria-pressed", String(on));
   card.append(el("small", "", label + " · média"), el("strong", "", now.n ? fm(k, now.mean) : "—"));
   const dl = now.n && before && before.n ? now.mean - before.mean : null;
   let txt = "";
   if (dl == null) txt = !now.n ? (cur.session_minutes ? "Sem dados" : "Sem sessão neste teste") : cmp ? "Sem comparação" : "Primeiro teste";
   else if (k === "usg") { const pts = Math.round(dl * 1000); txt = (pts === 0 ? "→ " : pts > 0 ? "↑ +" : "↓ −") + Math.abs(pts) + " pts vs. " + dnum(cmp.tested_on); }
   else txt = (Math.abs(dl) < Math.pow(10, -MET[k][2]) / 2 ? "→ " : dl > 0 ? "↑ +" : "↓ −") + fm(k, Math.abs(dl)) + " vs. " + dnum(cmp.tested_on);
   const em = el("em", "", txt);
   if (dl != null && k !== "sweat_lph" && Math.abs(dl) > 1e-9) em.classList.add(dl < 0 ? "is-good" : "is-bad");
   card.append(em);
   if (k === "sweat_lph") card.append(el("span", "tr-muted", now.n > 1 ? "P25–P75 · " + K().fmt(now.p25, 2) + "–" + K().fmt(now.p75, 2) + " L/h" : "n = " + now.n));
   else { const n = vals.filter(v => v[k] != null).length, ok = vals.filter(v => bad(k, v) === false).length; card.append(el("span", n ? "th-ok" : "tr-muted", n ? ok + " de " + n + " dentro do ponto de corte" : "—")); }
   kpis.append(card);
  }
  body.append(kpis, barsCard(cur));
  const grid = el("div", "th-grid");
  grid.append(stateCard(cur, cmp), evolutionCard(), watchCard());
  body.append(grid, playersTable(cur));
 }
 // Escala vertical de cada métrica (as barras começam no mínimo da escala).
 function scaleOf(k, values) {
  const mx = Math.max(...values, 0), cut = cutOf(k), sev = k === "usg" ? H.data.settings.usg_severe : null;
  const [lo, hi, step] = k === "usg" ? [1.000, Math.max(1.035, Math.ceil((mx + 0.003) * 200) / 200, (sev || 0) + 0.005), 0.005]
   : k === "urine_color" ? [0, 8, 1] : k === "loss_pct" ? [0, Math.max(3.5, Math.ceil(mx + 0.5)), 0.5] : [0, Math.max(2, Math.ceil(mx * 2 + 0.5) / 2), 0.5];
  return {lo, hi, step, cut, sev, pct: v => Math.max(0, Math.min(100, (v - lo) / (hi - lo) * 100))};
 }
 function bands(sc, dir, m, alpha) {
  if (sc.cut == null) return null;
  const tint = m === "print" ? (hex, a) => K().mixWhite(hex, a) : (hex, a) => K().rgba(hex, a);
  const w = 0.8, c = sc.pct(sc.cut), g = tint(green(m), alpha), o = tint(orange(m), alpha);
  const stops = [g + " 0%", g + " " + Math.max(0, c - w).toFixed(2) + "%", o + " " + Math.min(100, c + w).toFixed(2) + "%"];
  if (sc.sev != null) { const s = sc.pct(sc.sev), r = tint(red(m), alpha); stops.push(o + " " + Math.max(0, s - w).toFixed(2) + "%", r + " " + Math.min(100, s + w).toFixed(2) + "%", r + " 100%"); }
  else stops.push(o + " 100%");
  return "linear-gradient(" + dir + "," + stops.join(",") + ")";
 }
 const tick = (k, t) => k === "usg" ? t.toFixed(3) : K().fmt(t, k === "sweat_lph" || k === "loss_pct" ? 1 : 0);
 function barColor(k, v, m) { const b = bad(k, v); return b == null ? (m === "print" ? "#4f6f93" : "var(--tr-brand)") : k === "usg" ? colorFor(v.status, m) : b ? orange(m) : green(m); }
 // GR primeiro, depois jogadores de campo (cada grupo ordenado do valor mais alto para o mais baixo).
 function barGroups(k) {
  const rows = H.data.players.filter(p => p.values && p.values[k] != null);
  const gr = rows.filter(p => p.group === "GR"), field = rows.filter(p => p.group !== "GR");
  const srt = l => l.sort((a, b) => b.values[k] - a.values[k]);
  return [["GR", srt(gr)], ["Jogadores de campo", srt(field)]].filter(([, l]) => l.length);
 }
 function barsCard(cur) {
  const {el, btn} = K(), k = H.metric, [label] = MET[k];
  const card = el("section", "tr-card tr-bars");
  const head = el("div", "tr-card-head"), title = el("div");
  title.append(el("h3", "", label + " por jogador"), el("span", "tr-muted", tlabel(cur) + " · GR primeiro, depois jogadores de campo"));
  const mean = el("div", "tr-bars-mean"); mean.append(el("span", "tr-muted", "média do plantel"), el("strong", "", fm(k, cur[k].mean)));
  head.append(title, mean); card.append(head);
  const groups = barGroups(k);
  if (!groups.length) { card.append(el("p", "tr-muted", k === "loss_pct" || k === "sweat_lph" ? "Este teste não tem pesagens antes e depois da sessão." : "Sem resultados neste teste.")); return card; }
  const sc = scaleOf(k, groups.flatMap(([, l]) => l.map(p => p.values[k])));
  const legend = el("div", "tr-legend is-top");
  const item = (color, text) => { const s = el("span", "tr-legend-item"), i = el("i"); i.style.background = color; s.append(i, text); legend.append(s); };
  if (sc.cut == null) item("var(--tr-brand)", "Sem ponto de corte");
  else { item(green(), (k === "usg" ? "Hidratado" : "Dentro") + " · ≤ " + fm(k, sc.cut)); item(orange(), (k === "usg" ? "Desidratado" : "Acima do ponto de corte") + (sc.sev != null ? " · até " + fu(sc.sev) : "")); if (sc.sev != null) item(red(), "Muito desidratado · > " + fu(sc.sev)); }
  card.append(legend);
  const alpha = mode() === "light" ? 0.16 : 0.13;
  const chart = el("div", "tr-vbars"), axis = el("div", "tr-vbars-axis" + (k === "usg" || k === "sweat_lph" || k === "loss_pct" ? " th-axis-wide" : ""));
  for (let t = sc.lo; t <= sc.hi + 1e-9; t += sc.step * (k === "usg" ? 2 : k === "urine_color" ? 2 : 1)) { const s = el("span", "", tick(k, t)); s.style.bottom = sc.pct(t) + "%"; axis.append(s); }
  chart.append(axis);
  const wrap = el("div", "tr-vbars-groups");
  for (const [name, list] of groups) {
   const col = el("div", "tr-vbars-group"); col.style.flex = list.length + " 1 0"; col.style.maxWidth = (list.length * 62 + 12) + "px";
   const plot = el("div", "tr-vbars-plot"); const bg = bands(sc, "to top", null, alpha); plot.style.background = bg || "var(--tm-ui-subcard)";
   const names = el("div", "tr-vbars-names");
   for (const p of list) {
    const v = p.values[k], slot = btn("tr-vbar", "", () => openPlayer(p.athlete_id));
    const t = p.name + " · " + (p.position || "—") + " · " + fm(k, v); slot.title = t; slot.setAttribute("aria-label", t);
    if (H.pos && p.group !== H.pos) slot.classList.add("th-dim");
    const fill = el("span", "tr-vbar-fill"); fill.style.height = sc.pct(v) + "%"; fill.style.background = barColor(k, p.values);
    slot.append(el("span", "tr-vbar-value", fm(k, v, false)), fill); plot.append(slot);
    const n = el("span", "tr-vbar-name"); n.append(el("span", "", p.name)); names.append(n);
   }
   if (sc.cut != null) { const line = el("span", "th-cut-line"); line.style.bottom = sc.pct(sc.cut) + "%"; line.title = "Ponto de corte da equipa: " + fm(k, sc.cut); plot.append(line); }
   col.append(el("strong", "tr-vbars-title", name), plot, names); wrap.append(col);
  }
  chart.append(wrap); card.append(chart);
  return card;
 }
 function stateCard(cur, cmp) {
  const {el, GROUPS} = K(), k = MET[H.metric] && cutOf(H.metric) != null ? H.metric : "usg";
  const card = el("section", "tr-card th-state");
  const h = el("div", "tr-card-head"); h.append(el("h3", "", "Estado do plantel"), el("span", "tr-muted", MET[k][0])); card.append(h);
  const rows = H.data.players.filter(p => p.values && p.values[k] != null);
  const ok = rows.filter(p => !bad(k, p.values)).length, no = rows.length - ok;
  let pok = null;
  if (cmp && k === "usg") pok = [cmp.hydrated, cmp.dehydrated];
  const names = k === "usg" ? ["Hidratados", "Desidratados"] : ["Dentro", "Acima"];
  const strip = el("div", "tr-cutbar");
  for (const [n, c] of [[ok, green()], [no, orange()]]) { const s = el("span"); s.style.flex = Math.max(n, 0.001) + " 1 0"; s.style.background = c; strip.append(s); }
  const g = el("div", "th-state-grid");
  [[names[0], ok, green(), pok && pok[0]], [names[1], no, orange(), pok && pok[1]]].forEach(([l, n, c, before]) => {
   const box = el("div"), lab = el("span", "tr-legend-item"), i = el("i"); i.style.background = c; lab.append(i, l);
   const strong = el("strong", "", n); if (before != null) strong.append(el("small", "tr-muted", " " + (n - before > 0 ? "+" : n - before < 0 ? "−" : "±") + Math.abs(n - before) + " vs. " + dnum(cmp.tested_on)));
   box.append(lab, strong); g.append(box);
  });
  card.append(strip, g);
  const by = el("div", "th-bypos");
  for (const pos of GROUPS) {
   const l = rows.filter(p => p.group === pos); if (!l.length) continue;
   const o = l.filter(p => !bad(k, p.values)).length;
   const row = el("div", "th-bypos-row"), track = el("div", "th-bypos-track");
   const a = el("span"); a.style.flex = Math.max(o, 0.001) + " 1 0"; a.style.background = green();
   const b = el("span"); b.style.flex = Math.max(l.length - o, 0.001) + " 1 0"; b.style.background = orange();
   track.append(a, b); row.append(el("strong", "", pos), track, el("span", "tr-muted tr-num", o + "/" + l.length)); by.append(row);
  }
  card.append(by);
  return card;
 }
 function evolutionCard() {
  const {el, svgEl} = K(), k = H.metric, [label] = MET[k];
  const card = el("section", "tr-card th-evo");
  const h = el("div", "tr-card-head"); h.append(el("h3", "", "Evolução · " + label.toLocaleLowerCase("pt-PT")), el("span", "tr-muted", "média por teste")); card.append(h);
  const cur = testOf(H.data.current);
  const list = H.data.tests.filter(t => (t.tested_on + t.created_at) <= (cur.tested_on + cur.created_at)).slice(-6);
  const pts = list.map((t, i) => ({t, i, v: t[k].mean})).filter(p => p.v != null);
  if (!pts.length) { card.append(el("p", "tr-muted", "Sem dados.")); return card; }
  const W = 360, Hh = 170, X = i => list.length === 1 ? W / 2 : 30 + i * (W - 60) / (list.length - 1);
  const vs = pts.map(p => p.v).concat(cutOf(k) != null ? [cutOf(k)] : []);
  const lo = Math.min(...vs), hi = Math.max(...vs), pad = (hi - lo || (k === "usg" ? 0.004 : 1)) * 0.35;
  const Y = v => 140 - (v - (lo - pad)) / ((hi + pad) - (lo - pad)) * 110;
  const svg = svgEl("svg", {viewBox: "0 0 " + W + " " + Hh, role: "img", "aria-label": "Evolução da média de " + label.toLocaleLowerCase("pt-PT")});
  if (cutOf(k) != null) svg.append(svgEl("path", {d: "M10 " + Y(cutOf(k)).toFixed(1) + "H" + (W - 10), stroke: orange(), "stroke-width": 1.4, "stroke-dasharray": "5 4", fill: "none"}));
  if (pts.length > 1) svg.append(svgEl("polyline", {points: pts.map(p => X(p.i) + "," + Y(p.v).toFixed(1)).join(" "), fill: "none", stroke: "var(--tr-brand)", "stroke-width": 2.3, "stroke-linejoin": "round"}));
  for (const p of pts) {
   svg.append(svgEl("circle", {cx: X(p.i), cy: Y(p.v), r: 4.5, fill: "var(--tr-brand)"}));
   const t = svgEl("text", {x: X(p.i), y: Y(p.v) - 10, "text-anchor": "middle", "font-size": 12, "font-weight": 600, fill: "currentColor"}); t.textContent = fm(k, p.v, false); svg.append(t);
  }
  list.forEach((t, i) => {
   const a = svgEl("text", {x: X(i), y: 158, "text-anchor": "middle", "font-size": 11, fill: "var(--tm-ui-muted)"}); a.textContent = dnum(t.tested_on).slice(0, 5); svg.append(a);
   const b = svgEl("text", {x: X(i), y: 170, "text-anchor": "middle", "font-size": 10, fill: "var(--tm-ui-muted)"}); b.textContent = t.tested ? Math.round(t.hydrated / t.tested * 100) + "% hidratados" : "—"; svg.append(b);
  });
  card.append(svg); return card;
 }
 function watchCard() {
  const {el, btn} = K(), runs = H.data.settings.watch_runs;
  const card = el("section", "tr-card th-watch");
  const h = el("div", "tr-card-head"); h.append(el("h3", "", "A acompanhar"), el("span", "tr-muted", "acima do ponto de corte em " + runs + (runs === 1 ? " teste" : " testes seguidos"))); card.append(h);
  const list = H.data.players.filter(p => p.run >= runs).sort((a, b) => b.run - a.run || a.name.localeCompare(b.name, "pt-PT"));
  if (!list.length) card.append(el("p", "tr-muted", "Ninguém, neste momento."));
  for (const p of list) {
   const row = btn("th-watch-row", "", () => openPlayer(p.athlete_id));
   const i = el("i"); i.style.background = orange();
   const who = el("span", "th-watch-name"); who.append(el("strong", "", p.name), el("span", "tr-muted", " · " + (p.position || "—")));
   row.append(i, who, el("span", "tr-muted tr-num", p.run + " seguidos · " + fu(p.values && p.values.usg)));
   card.append(row);
  }
  return card;
 }
 function playersTable(cur) {
  const {el, btn, pill, tableOf, byPosName, fmt} = K();
  const card = el("section", "tr-card");
  const h = el("div", "tr-card-head"); h.append(el("h3", "", "Jogadores neste teste"), el("span", "tr-muted", "clica num jogador para abrir a ficha de hidratação")); card.append(h);
  const ses = !!cur.session_minutes;
  const {smartTable, colName, colPos} = K();
  const V = (p, k) => p.values ? p.values[k] : null;
  const dlOf = p => { const v = p.values, pv = p.previous; return v && pv && v.usg != null && pv.usg != null ? Math.round((v.usg - pv.usg) * 1000) : null; };
  const numCol = (key, label, k, f) => ({key, label, cls: "num", sort: p => V(p, k), text: p => V(p, k) == null ? "—" : f(V(p, k))});
  const cols = [colName(p => p.name), colPos(p => p.position), timeCol(),
   numCol("usg", "Densidade", "usg", fu),
   {key: "delta", label: "vs. anterior", cls: "num", sort: dlOf, text: p => dlOf(p) == null ? "—" : (dlOf(p) > 0 ? "+" : dlOf(p) < 0 ? "−" : "±") + Math.abs(dlOf(p))},
   numCol("cor", "Cor", "urine_color", String)].concat(ses ? [numCol("pre", "Peso pré", "weight_pre", v => fmt(v) + " kg"), numCol("post", "Peso pós", "weight_post", v => fmt(v) + " kg"),
   numCol("loss", "Perda", "loss_pct", v => fmt(v) + " %"), numCol("fl", "Líquidos", "fluids_l", v => fmt(v) + " L"), numCol("sweat", "Taxa sudação", "sweat_lph", v => fmt(v, 2) + " L/h"), numCol("rep", "Repor", "replace_l", v => fmt(v) + " L")] : [])
   .concat([{key: "state", label: "Estado", sort: p => ({hydrated: 0, dehydrated: 1, severe: 2})[p.values && p.values.status] ?? 3, text: p => statusOf(p.values)[0]}]);
  const rowOf = p => {
   const v = p.values, pv = p.previous, go = () => openPlayer(p.athlete_id);
   const usg = el("span", "tr-sum"); const dot = el("i"); dot.style.background = v ? colorFor(v.status) : "transparent"; usg.append(dot, fu(v && v.usg));
   const dl = v && pv && v.usg != null && pv.usg != null ? Math.round((v.usg - pv.usg) * 1000) : null;
   const dEl = el("span", dl == null ? "tr-muted" : dl < 0 ? "is-good" : dl > 0 ? "is-bad" : "", dl == null ? "—" : (dl > 0 ? "+" : dl < 0 ? "−" : "±") + Math.abs(dl));
   const cor = el("span", "th-cor"); if (v && v.urine_color) { const c = el("i"); c.style.background = URINE[v.urine_color - 1]; cor.append(c, String(v.urine_color)); } else cor.textContent = "—";
   const [st, kind] = statusOf(v);
   const cells = [btn("tr-link", p.name, go), p.position || "—", timeCell(p), usg, dEl, cor];
   if (ses) { const loss = el("span", v && v.loss_ok === false ? "is-bad" : "", v && v.loss_pct != null ? fmt(v.loss_pct) + " %" : "—");
    cells.push(v && v.weight_pre != null ? fmt(v.weight_pre) + " kg" : "—", v && v.weight_post != null ? fmt(v.weight_post) + " kg" : "—", loss,
     v && v.fluids_l != null ? fmt(v.fluids_l) + " L" : "—", v && v.sweat_lph != null ? fmt(v.sweat_lph, 2) + " L/h" : "—", v && v.replace_l != null ? fmt(v.replace_l) + " L" : "—"); }
   cells.push(pill(st, kind));
   return {open: go, cells, dim: H.pos && p.group !== H.pos};
  };
  card.append(smartTable("hyd:" + cur.id, cols, H.data.players, rowOf, {sort: "pos"}));
  if (ses) card.append(el("p", "tr-muted tr-note", "Taxa de sudação = (peso pré − peso pós + líquidos ingeridos) ÷ duração da sessão. «Repor» = " + H.data.settings.replace_pct + " % do peso perdido."));
  return card;
 }

 // Hora de cada registo: a da primeira gravação (automática), no fuso de quem vê.
 const recTime = p => p.values && p.values.recorded_at ? K().hhmm(p.values.recorded_at) : null;
 function timeCol() { return {key: "time", label: "Hora", sort: p => recTime(p), text: p => recTime(p) || "—"}; }
 function timeCell(p) { return K().el("span", recTime(p) ? "" : "tr-muted", recTime(p) || "—"); }

 /* ---------- Testes (registo) ---------- */
 function localDerive(r, test) {
  const c = H.data.settings, usg = num(r.usg), color = num(r.urine_color), pre = num(r.weight_pre), post = num(r.weight_post), fl = num(r.fluids_l);
  const lost = pre != null && post != null ? pre - post : null, loss = lost != null && pre ? lost / pre * 100 : null;
  const sweat = lost != null && test.session_minutes ? (lost + (fl || 0)) / (test.session_minutes / 60) : null;
  const status = usg == null ? null : c.usg_severe != null && usg > c.usg_severe ? "severe" : usg > c.usg_max ? "dehydrated" : "hydrated";
  return {usg, color, loss, sweat, status, loss_ok: loss == null ? null : loss <= c.loss_max};
 }
 const FIELDS = ["usg", "urine_color", "weight_pre", "weight_post", "fluids_l"];
 const shown = (v, f) => v == null ? "" : f === "usg" ? Number(v).toFixed(3) : f === "urine_color" ? String(v) : Number(v).toFixed(f === "fluids_l" ? 2 : 1).replace(/0$/, f === "fluids_l" ? "" : "0").replace(".", ",");
 function renderTests(body) {
  const {el, btn, pill, fmt, byPosName} = K();
  const d = H.data;
  const layout = el("div", "tr-moments");
  const list = el("section", "tr-moment-list"); list.setAttribute("aria-label", "Testes de hidratação");
  for (const t of d.tests.slice().reverse()) {
   const b = btn("tr-card tr-moment", "", () => { if (dirty() && !confirm("Há alterações por guardar neste teste. Mudar de teste sem guardar?")) return; H.edits = {}; H.sel = t.id; if (H.test !== t.id) { H.test = t.id; H.compare = null; reload(); } else K().renderTeam(); });
   b.setAttribute("aria-pressed", String(H.sel === t.id));
   const top = el("span", "tr-moment-top"); top.append(el("strong", "", dnum(t.tested_on)), el("span", "tr-muted", t.tested + "/" + t.eligible));
   const prog = el("span", "tr-progress"), fill = el("span"); fill.style.width = (t.eligible ? t.tested / t.eligible * 100 : 0) + "%"; if (t.tested === t.eligible && t.eligible) fill.classList.add("is-ok"); prog.append(fill);
   b.append(top, el("span", "tr-muted", t.moment + (t.session_minutes ? " · sessão " + t.session_minutes + " min" : "")), prog); list.append(b);
  }
  const t = testOf(H.sel) || testOf(d.current);
  const detail = el("section", "tr-card tr-moment-detail");
  if (t.id !== d.current) { detail.append(el("p", "tr-muted tm-loading", "A carregar…")); H.test = t.id; H.compare = null; reload(); layout.append(list, detail); body.append(layout); return; }
  const pending = d.players.filter(p => !p.values || p.values.usg == null).length;
  const head = el("div", "tr-card-head tr-moment-head"), copy = el("div");
  copy.append(el("h3", "", tlabel(t)), el("p", "tr-muted", t.session_minutes ? "Densidade, cor e pesagens antes e depois da sessão" : "Densidade urinária e cor da urina"));
  const pend = pill(pending ? pending + " por testar" : "Completo", pending ? "warn" : "ok");
  const save = btn("tr-primary", "Guardar", () => saveTest(t, save));
  head.append(copy, pend, btn("tr-ghost", "Editar teste", () => testDialog(t)), save);
  detail.append(head);
  const chips = el("div", "th-chips");
  const chip = (k, v) => { const s = el("span", "th-chip"); s.append(el("span", "tr-muted", k), v); chips.append(s); };
  chip("Data", dnum(t.tested_on)); chip("Momento", t.moment);
  if (t.session_minutes) { chip("Sessão", t.session_minutes + " min"); if (t.temperature_c != null) chip("Temperatura", fmt(t.temperature_c, 0) + " °C"); } else chip("Sessão", "sem pesagens");
  detail.append(chips);
  const ses = !!t.session_minutes;
  const {smartTable, colName, colPos} = K();
  const V = (p, k) => p.values ? p.values[k] : null;
  const nc = (key, label, k, f) => ({key, label, cls: "num", sort: p => V(p, k), text: p => V(p, k) == null ? "—" : f(V(p, k))});
  const cols = [colName(p => p.name), colPos(p => p.group), timeCol(), nc("usg", "Densidade", "usg", fu), nc("cor", "Cor (1–8)", "urine_color", String)]
   .concat(ses ? [nc("pre", "Peso pré (kg)", "weight_pre", v => fmt(v)), nc("post", "Peso pós (kg)", "weight_post", v => fmt(v)), nc("fl", "Líquidos (L)", "fluids_l", v => fmt(v)), nc("loss", "Perda", "loss_pct", v => fmt(v) + " %"), nc("sweat", "Taxa sudação", "sweat_lph", v => fmt(v, 2) + " L/h")] : [])
   .concat([{key: "state", label: "Estado", sort: p => ({hydrated: 0, dehydrated: 1, severe: 2})[p.values && p.values.status] ?? 3, text: p => statusOf(p.values)[0]}]);
  const rows = d.players;
  const rowOf = p => {
   const key = f => t.id + "." + p.athlete_id + "." + f;
   const val = f => key(f) in H.edits ? H.edits[key(f)] : shown(p.values ? p.values[f] : null, f);
   const name = btn("tr-link", p.name, () => openPlayer(p.athlete_id));
   const cells = [name, el("span", "tr-muted", p.group || "—"), timeCell(p)];
   const calc = {loss: el("span"), sweat: el("span"), state: el("span"), chip: el("i", "th-cor-chip")};
   const refresh = () => {
    const r = localDerive(Object.fromEntries(FIELDS.map(f => [f, val(f)])), t);
    calc.loss.textContent = r.loss == null ? "—" : fmt(r.loss) + " %"; calc.loss.className = r.loss_ok === false ? "is-bad" : "";
    calc.sweat.textContent = r.sweat == null ? "—" : fmt(r.sweat, 2) + " L/h";
    const [st, kind] = r.status ? statusOf({status: r.status}) : ["Por testar", "neutral"];
    calc.state.replaceChildren(pill(st, kind));
    calc.chip.style.background = r.color >= 1 && r.color <= 8 ? URINE[Math.round(r.color) - 1] : "transparent";
    pend.textContent = (() => { const n = rows.filter(q => { const k = t.id + "." + q.athlete_id + ".usg"; const v = k in H.edits ? H.edits[k] : (q.values ? q.values.usg : null); return v == null || v === ""; }).length; pend.className = "tr-pill is-" + (n ? "warn" : "ok"); return n ? n + " por testar" : "Completo"; })();
    save.textContent = dirty() ? "Guardar alterações" : "Guardar";
   };
   const inputCell = (f, w, mode, ph) => { const i = el("input", "th-cell"); i.inputMode = mode; i.value = val(f); i.placeholder = ph || "—"; if (w) i.style.width = w + "px";
    i.addEventListener("input", () => { H.edits[key(f)] = i.value; refresh(); }); return i; };
   const usg = inputCell("usg", 80, "decimal", "1.0__"); usg.setAttribute("aria-label", "Densidade urinária de " + p.name);
   const corBox = el("span", "th-cor"); const cor = inputCell("urine_color", 52, "numeric"); cor.setAttribute("aria-label", "Cor da urina de " + p.name); corBox.append(calc.chip, cor);
   cells.push(usg, corBox);
   if (ses) {
    const pre = inputCell("weight_pre", 78, "decimal"); pre.setAttribute("aria-label", "Peso pré de " + p.name);
    const post = inputCell("weight_post", 78, "decimal"); post.setAttribute("aria-label", "Peso pós de " + p.name);
    const fl = inputCell("fluids_l", 64, "decimal"); fl.setAttribute("aria-label", "Líquidos ingeridos por " + p.name);
    cells.push(pre, post, fl, calc.loss, calc.sweat);
   }
   cells.push(calc.state);
   setTimeout(refresh, 0);
   return {cells};
  };
  const wrap = smartTable("hydtest:" + t.id, cols, rows, rowOf, {sort: "pos", cls: "th-entry"});
  const table = wrap;
  // Enter passa para a linha de baixo, na mesma coluna (como numa folha de cálculo).
  table.addEventListener("keydown", e => {
   if (e.key !== "Enter" || !e.target.matches("input.th-cell")) return;
   e.preventDefault();
   const td = e.target.closest("td"), idx = [...td.parentNode.children].indexOf(td), next = td.parentNode.nextElementSibling;
   const n = next && next.children[idx] && next.children[idx].querySelector("input"); if (n) { n.focus(); n.select(); }
  });
  detail.append(wrap, el("p", "tr-muted tr-note", "Escreve diretamente na tabela (Tab passa à célula seguinte, Enter à linha de baixo). Perda, taxa de sudação e estado calculam-se ao escrever, com os pontos de corte da equipa. Uma linha vazia apaga o registo desse jogador."));
  layout.append(list, detail); body.append(layout);
 }
 const dirty = () => Object.keys(H.edits).length > 0;
 async function saveTest(t, button) {
  const changed = new Set(Object.keys(H.edits).filter(k => k.startsWith(t.id + ".")).map(k => k.split(".")[1]));
  if (!changed.size) { K().say("Não há alterações por guardar."); return; }
  const results = [...changed].map(aid => {
   const p = H.data.players.find(x => x.athlete_id === aid), out = {athlete_id: aid};
   for (const f of FIELDS) { const k = t.id + "." + aid + "." + f; const v = k in H.edits ? H.edits[k] : (p && p.values ? p.values[f] : null); out[f] = v === "" ? null : v; }
   return out;
  });
  button.disabled = true;
  try {
   await K().api(base() + "/tests/" + encodeURIComponent(t.id) + "/results", "PUT", {results});
   H.edits = {}; K().say(results.length + (results.length === 1 ? " jogador guardado." : " jogadores guardados.")); await reload();
  } catch (e) { K().say(msg(e), true); button.disabled = false; }
 }

 /* ---------- diálogos ---------- */
 function testDialog(t) {
  const {el, dialog, field, input, submitWith, btn, today} = K();
  const ui = dialog(t ? "Editar teste de hidratação" : "Novo teste de hidratação");
  const day = field(ui.fields, "Data", input("date", t ? t.tested_on : today(), {required: true}));
  const moments = H.data ? H.data.moments : ["Manhã em jejum", "Pré-treino", "Pré-jogo", "Pós-treino", "Outro"];
  let moment = t ? t.moment : "Pré-treino";
  const segWrap = el("div", "tr-field"); segWrap.append(el("span", "tr-muted", "Momento da recolha"));
  const seg = el("div", "tr-segment th-moments"); seg.setAttribute("role", "group"); seg.setAttribute("aria-label", "Momento da recolha");
  const other = input("text", moments.includes(moment) ? "" : moment, {maxLength: 60, placeholder: "Qual?"}); other.hidden = moments.includes(moment) && moment !== "Outro";
  const chooseOther = !moments.includes(moment);
  for (const m of moments) { const b = btn("tr-chip", m, () => { moment = m; seg.querySelectorAll(".tr-chip").forEach(x => x.setAttribute("aria-pressed", String(x === b))); other.hidden = m !== "Outro"; ses.checked = m !== "Manhã em jejum"; sync(); }); b.setAttribute("aria-pressed", String(m === moment || (chooseOther && m === "Outro"))); seg.append(b); }
  segWrap.append(seg, other); ui.fields.append(segWrap);
  const sesRow = el("label", "tr-check th-switch"); const ses = input("checkbox"); ses.checked = t ? !!t.session_minutes : moment !== "Manhã em jejum";
  const sesCopy = el("span"); sesCopy.append(el("strong", "", "Pesagens antes e depois da sessão"), el("span", "tr-muted", "Perda de peso, líquidos ingeridos e taxa de sudação"));
  sesRow.append(ses, sesCopy); ui.fields.append(sesRow);
  const row = el("div", "tr-field-row"); ui.fields.append(row);
  const minutes = field(row, "Duração da sessão (min)", input("number", t && t.session_minutes ? t.session_minutes : 90, {min: 5, max: 600, step: 1}));
  const temp = field(row, "Temperatura (opcional, °C)", input("number", t && t.temperature_c != null ? t.temperature_c : "", {min: -20, max: 55, step: 1}));
  const sync = () => { row.hidden = !ses.checked; };
  ses.addEventListener("change", sync); sync();
  if (t && t.session_minutes && t.tested) ui.fields.append(el("p", "tr-muted tr-note", "Se tirares as pesagens, os pesos já registados neste teste deixam de contar."));
  const del = t ? btn("tr-ghost is-danger", "Apagar", async () => {
   if (!confirm("Apagar o teste de " + tlabel(t) + "? Os resultados dos jogadores neste teste também são apagados e não pode ser anulado.")) return;
   try { await K().api(base() + "/tests/" + encodeURIComponent(t.id), "DELETE"); ui.dlg.close(); H.test = null; H.sel = null; H.edits = {}; await reload(); } catch (e) { ui.error.textContent = msg(e); }
  }) : null;
  submitWith(ui, t ? "Guardar" : "Criar e registar", async () => {
   const mo = moment === "Outro" && other.value.trim() ? other.value.trim() : moment;
   const body = {tested_on: day.value, moment: mo, session_minutes: ses.checked ? minutes.value : null, temperature_c: ses.checked ? temp.value : null};
   try {
    if (t) await K().api(base() + "/tests/" + encodeURIComponent(t.id), "PUT", body);
    else { const r = await K().api(base() + "/tests", "POST", body); H.test = r.id; H.sel = r.id; H.compare = null; H.sub = "tests"; K().S.tab = "hydration"; }
   } catch (e) { throw Error(msg(e)); }
   await reload();
  }, del);
 }
 function settingsDialog() {
  const {el, dialog, field, input, submitWith, btn} = K();
  if (!H.data) return;
  const c = H.data.settings, ui = dialog("Pontos de corte · Hidratação");
  ui.fields.append(el("p", "tr-muted", "Valem para todos os jogadores desta equipa: gráficos, tabelas, ficha de hidratação e relatórios. Sugestão The Mile: densidade 1.020."));
  const bar = el("div", "th-scale");
  const usg = input("text", Number(c.usg_max).toFixed(3), {inputMode: "decimal", required: true});
  const sev = input("text", c.usg_severe != null ? Number(c.usg_severe).toFixed(3) : "", {inputMode: "decimal", placeholder: "—"});
  const row1 = el("div", "tr-field-row"); ui.fields.append(el("strong", "", "Densidade urinária"), bar, row1);
  field(row1, "Hidratado até (verde)", usg);
  const sevField = field(row1, "Muito desidratado acima de (opcional)", sev);
  const drawBar = () => {
   const a = num(usg.value) ?? 1.020, b = num(sev.value), at = v => Math.max(0, Math.min(100, (v - 1) / 0.04 * 100));
   bar.replaceChildren(); const seg = (w, col) => { const s = el("span"); s.style.flex = Math.max(w, 0.01) + " 1 0"; s.style.background = col; bar.append(s); };
   if (b != null && b > a) { seg(at(a), green()); seg(at(b) - at(a), orange()); seg(100 - at(b), red()); } else { seg(at(a), green()); seg(100 - at(a), orange()); }
  };
  usg.addEventListener("input", drawBar); sev.addEventListener("input", drawBar); drawBar();
  ui.fields.append(el("span", "tr-muted tr-note th-hint", "«Muito desidratado» é opcional: vazio, ficam só dois níveis (verde e laranja)."));
  const row2 = el("div", "tr-field-row"); ui.fields.append(row2);
  const color = field(row2, "Cor da urina · hidratado até (1–8)", input("number", c.color_max, {min: 1, max: 8, step: 1, required: true}));
  const loss = field(row2, "Perda de peso · laranja acima de (%)", input("text", K().fmt(c.loss_max, 1), {inputMode: "decimal", required: true}));
  const row3 = el("div", "tr-field-row"); ui.fields.append(row3);
  const repl = field(row3, "Repor (% do peso perdido)", input("number", c.replace_pct, {min: 50, max: 300, step: 5, required: true}));
  const runs = field(row3, "A acompanhar após N testes acima", input("number", c.watch_runs, {min: 1, max: 10, step: 1, required: true}));
  const reset = btn("tr-ghost", "Repor sugestão", () => { usg.value = "1.020"; sev.value = ""; color.value = 3; loss.value = "2,0"; repl.value = 150; runs.value = 2; drawBar(); });
  submitWith(ui, "Guardar", async () => {
   try { await K().api(base() + "/settings", "PUT", {usg_max: usg.value, usg_severe: sev.value || null, color_max: color.value, loss_max: loss.value, replace_pct: repl.value, watch_runs: runs.value}); }
   catch (e) { throw Error(msg(e)); }
   await reload(); K().say("Pontos de corte guardados.");
  }, reset);
 }

 /* ---------- ficha de hidratação do jogador ---------- */
 async function openPlayer(aid) {
  const {el, btn, pill, fmt, svgEl, app, panel, tableOf, teamTitle} = K();
  K().pushScroll();
  let d;
  try { d = await K().api(base() + "/players/" + encodeURIComponent(aid)); } catch (e) { K().popScroll(); K().say(msg(e), true); return; }
  const root = el("div", "tr is-team th-player");
  root.append(K().topBar("Voltar a " + teamTitle() + " · Hidratação", () => { K().renderTeam(); K().popScroll(); }, el("span", "tr-emblem is-small", K().initials(d.name)), d.name || "—"));
  const head = el("section", "tr-page-head"), copy = el("div", "tr-page-head-copy");
  copy.append(el("h2", "", "Hidratação"), el("p", "tr-muted", (d.position || "Sem posição") + " · " + teamTitle() + " · pontos de corte da equipa"));
  const acts = el("div", "tr-actions"); acts.append(btn("tr-primary", "Relatório individual", () => { H.report.kind = "individual"; H.report.player = aid; K().S.reportFor = "hydration"; K().S.tab = "hydration"; K().renderTeam(); }));
  head.append(copy, acts); root.append(head);
  const hist = d.history, last = hist.at(-1);
  if (!last) root.append(el("section", "tr-card tr-empty", "Ainda não há testes de hidratação para este jogador."));
  else {
   const lastSes = hist.filter(h => h.values.loss_pct != null).at(-1), prevSes = lastSes ? hist.filter(h => h.values.loss_pct != null && h !== lastSes).at(-1) : null;
   const prevUsg = hist.slice(0, -1).filter(h => h.values.usg != null).at(-1);
   const kpis = el("section", "tr-kpis"); kpis.setAttribute("aria-label", "Último teste");
   const card = (label, value, color, delta, cls) => { const c = el("div", "tr-kpi th-kpi"); const s = el("strong"); if (color) { const i = el("i", "th-dot"); i.style.background = color; s.append(i); } s.append(value); c.append(el("small", "", label), s, el("em", cls || "", delta || "")); kpis.append(c); };
   const v = last.values;
   const du = v.usg != null && prevUsg ? Math.round((v.usg - prevUsg.values.usg) * 1000) : null;
   card("Densidade · " + dnum(last.test.tested_on), fu(v.usg), colorFor(v.status), du == null ? "" : (du === 0 ? "→ igual a " : (du > 0 ? "↑ +" : "↓ −") + Math.abs(du) + " pts vs. ") + dnum(prevUsg.test.tested_on), du ? (du < 0 ? "is-good" : "is-bad") : "");
   card("Cor da urina · " + dnum(last.test.tested_on), v.urine_color != null ? String(v.urine_color) : "—", v.urine_color != null ? (v.color_ok ? green() : orange()) : null, "hidratado até " + d.settings.color_max);
   if (lastSes) {
    const s = lastSes.values, ps = prevSes && prevSes.values, dl = ps ? s.loss_pct - ps.loss_pct : null, dsw = ps ? s.sweat_lph - ps.sweat_lph : null;
    card("Perda de peso · " + dnum(lastSes.test.tested_on), fmt(s.loss_pct) + " %", s.loss_ok ? green() : orange(), dl == null ? fmt(s.lost_kg) + " kg na sessão" : (Math.abs(dl) < 0.05 ? "→ igual a " : (dl > 0 ? "↑ +" : "↓ −") + fmt(Math.abs(dl)) + " % vs. ") + dnum(prevSes.test.tested_on), dl && Math.abs(dl) >= 0.05 ? (dl < 0 ? "is-good" : "is-bad") : "");
    card("Taxa de sudação · " + dnum(lastSes.test.tested_on), fmt(s.sweat_lph, 2) + " L/h", null, s.replace_l != null ? "repor ≈ " + fmt(s.replace_l) + " L" : "");
   }
   root.append(kpis);
   const grid = el("div", "tr-grid");
   // Densidade: linha com fundo verde/laranja no ponto de corte.
   const c1 = el("section", "tr-card th-evo"); const h1 = el("div", "tr-card-head"); h1.append(el("h3", "", "Densidade urinária"), el("span", "tr-muted", "ponto de corte da equipa · " + fu(d.settings.usg_max))); c1.append(h1);
   const pts = hist.filter(h => h.values.usg != null).slice(-8), W = 460, HH = 200;
   const vs = pts.map(h => h.values.usg).concat([d.settings.usg_max]), lo = Math.min(1.000, ...vs), hi = Math.max(1.035, ...vs) + 0.002;
   const Y = u => 12 + (hi - u) / (hi - lo) * 158, X = i => pts.length === 1 ? W / 2 : 40 + i * (W - 80) / (pts.length - 1);
   const svg = svgEl("svg", {viewBox: "0 0 " + W + " " + HH, role: "img", "aria-label": "Evolução da densidade urinária de " + d.name});
   const cy = Y(d.settings.usg_max), a = mode() === "light" ? 0.16 : 0.13;
   svg.append(svgEl("rect", {x: 0, y: 12, width: W, height: cy - 12, fill: K().rgba(orange(), a)}), svgEl("rect", {x: 0, y: cy, width: W, height: 170 - cy, fill: K().rgba(green(), a)}),
    svgEl("path", {d: "M0 " + cy.toFixed(1) + "H" + W, stroke: orange(), "stroke-width": 1.4, "stroke-dasharray": "5 4", fill: "none"}));
   if (pts.length > 1) svg.append(svgEl("polyline", {points: pts.map((h, i) => X(i) + "," + Y(h.values.usg).toFixed(1)).join(" "), fill: "none", stroke: "currentColor", "stroke-width": 2, opacity: .7}));
   pts.forEach((h, i) => {
    svg.append(svgEl("circle", {cx: X(i), cy: Y(h.values.usg), r: 6, fill: "var(--tm-ui-card)", stroke: colorFor(h.values.status), "stroke-width": 3}));
    const t = svgEl("text", {x: X(i), y: Y(h.values.usg) - 12, "text-anchor": "middle", "font-size": 12, "font-weight": 600, fill: "currentColor"}); t.textContent = fu(h.values.usg); svg.append(t);
    const l = svgEl("text", {x: X(i), y: 188, "text-anchor": "middle", "font-size": 11, fill: "var(--tm-ui-muted)"}); l.textContent = dnum(h.test.tested_on).slice(0, 5); svg.append(l);
   });
   c1.append(svg); grid.append(c1);
   const sesList = hist.filter(h => h.values.loss_pct != null).slice(-8);
   const c2 = el("section", "tr-card th-loss"); const h2 = el("div", "tr-card-head"); h2.append(el("h3", "", "Perda de peso na sessão"), el("span", "tr-muted", "ponto de corte · " + fmt(d.settings.loss_max) + " %")); c2.append(h2);
   if (!sesList.length) c2.append(el("p", "tr-muted", "Ainda não há testes com pesagens."));
   else {
    const top = Math.max(3.5, ...sesList.map(h => h.values.loss_pct + 0.5)), plot = el("div", "th-loss-plot");
    const cut = el("span", "th-cut-line"); cut.style.bottom = (d.settings.loss_max / top * 100) + "%"; plot.append(cut);
    const labels = el("div", "th-loss-labels");
    for (const h of sesList) {
     const col = el("div", "th-loss-col"), b = el("span", "th-loss-bar"); b.style.height = Math.max(0, h.values.loss_pct) / top * 100 + "%"; b.style.background = h.values.loss_ok ? green() : orange();
     col.append(el("span", "th-loss-value", fmt(h.values.loss_pct) + " %"), b); plot.append(col);
     const lab = el("span"); lab.append(dnum(h.test.tested_on).slice(0, 5), el("br"), fmt(h.values.sweat_lph, 2) + " L/h"); labels.append(lab);
    }
    c2.append(plot, labels);
   }
   grid.append(c2); root.append(grid);
   const tc = el("section", "tr-card"); const th = el("div", "tr-card-head"); th.append(el("h3", "", "Histórico de testes")); tc.append(th);
   tc.append(tableOf(["Data", "Momento", ["Densidade", "num"], ["Cor", "num"], ["Peso pré", "num"], ["Peso pós", "num"], ["Perda", "num"], ["Líquidos", "num"], ["Taxa sudação", "num"], ["Repor", "num"], "Estado"],
    hist.slice().reverse().map(h => { const x = h.values, [st, kind] = statusOf(x); return {cells: [dnum(h.test.tested_on), h.test.moment + (h.test.session_minutes ? " · " + h.test.session_minutes + " min" : ""), fu(x.usg), x.urine_color ?? "—",
     x.weight_pre != null ? fmt(x.weight_pre) + " kg" : "—", x.weight_post != null ? fmt(x.weight_post) + " kg" : "—", el("span", x.loss_ok === false ? "is-bad" : "", x.loss_pct != null ? fmt(x.loss_pct) + " %" : "—"),
     x.fluids_l != null ? fmt(x.fluids_l) + " L" : "—", x.sweat_lph != null ? fmt(x.sweat_lph, 2) + " L/h" : "—", x.replace_l != null ? fmt(x.replace_l) + " L" : "—", pill(st, kind)]}; })));
   root.append(tc);
  }
  const nc = el("section", "tr-card th-note"); nc.append(el("h3", "", "Notas de hidratação"));
  const ta = el("textarea", "tr-input th-textarea"); ta.rows = 3; ta.maxLength = 2000; ta.value = d.note || ""; ta.setAttribute("aria-label", "Notas de hidratação (aparecem no relatório individual)");
  const saveNote = btn("tr-ghost tr-small", "Guardar nota", async () => { try { await K().api(base() + "/players/" + encodeURIComponent(aid) + "/note", "PUT", {note: ta.value}); K().say("Nota guardada."); } catch (e) { K().say(msg(e), true); } });
  nc.append(el("span", "tr-muted tr-note", "Aparece no relatório individual."), ta, saveNote); root.append(nc);
  const toast = document.querySelector("#team-report-panel .tr-toast"); if (toast) root.append(toast);
  app.replaceChildren(root);
  panel.scrollIntoView({block: "start"});
 }

 /* ---------- Relatórios ---------- */
 const COLL = {cover: ["Capa", 1], summary: ["Resumo do teste", 1], usg: ["Densidade por jogador", 1], session: ["Perda de peso e taxa de sudação", 1], evo: ["Evolução", 1], table: ["Tabela de jogadores", 1]};
 const INDIV = {cover: ["Capa", 1], main: ["Último teste, evolução e histórico", 1]};
 function renderReport(body, area) {
  const {el, btn, field, select, input, twoLineSelect} = K();
  if (!ready(body)) return;
  const d = H.data, R = H.report;
  const layout = el("div", "tr-report");
  const opts = el("section", "tr-card tr-report-options"); opts.setAttribute("aria-label", "Opções do relatório");
  if (area) opts.append(area);
  if (!d.tests.length) { opts.append(el("p", "tr-muted", "Ainda não há testes de hidratação.")); body.append(opts); return; }
  opts.prepend(el("h3", "", "Opções"));
  const seg = el("div", "tr-segment is-wide"); seg.setAttribute("role", "group"); seg.setAttribute("aria-label", "Tipo de relatório");
  for (const [v, l] of [["collective", "Coletivo"], ["individual", "Individual"]]) { const b = btn("tr-chip", l, () => { R.kind = v; K().renderTeam(); }); b.setAttribute("aria-pressed", String(R.kind === v)); seg.append(b); }
  opts.append(seg);
  const tested = d.players.filter(p => p.values);
  if (R.kind === "individual") {
   const pool = d.players.slice().sort((a, b) => a.name.localeCompare(b.name, "pt-PT"));
   if (!pool.some(p => p.athlete_id === R.player)) R.player = (tested[0] || pool[0] || {}).athlete_id || "";
   const s = select(pool.map(p => [p.athlete_id, p.name + " · " + (p.position || "—")]), R.player);
   s.addEventListener("change", () => { R.player = s.value; K().renderTeam(); });
   opts.append(field(el("div"), "Jogador", s).parentNode);
  }
  opts.append(twoLineSelect("Teste", d.tests.slice().reverse().map(t => [t.id, tlabel(t)]), d.current, v => { H.test = v; H.compare = null; reload(); }));
  const cur = testOf(d.current), earlier = d.tests.filter(t => (t.tested_on + t.created_at) < (cur.tested_on + cur.created_at)).reverse();
  if (earlier.length && R.kind === "collective") opts.append(twoLineSelect("Comparar com", earlier.map(t => [t.id, tlabel(t)]), d.compare, v => { H.compare = v; reload(); }));
  const set = R.kind === "individual" ? INDIV : COLL;
  const secs = el("div", "tr-sections"); secs.append(el("span", "tr-muted", "Secções"));
  for (const [k, [label, n]] of Object.entries(set)) {
   if (k === "session" && !cur.session_minutes) continue;
   const row = el("label", "tr-check"), cb = input("checkbox"); cb.checked = !R.off[R.kind + k];
   cb.addEventListener("change", () => { R.off = {...R.off, [R.kind + k]: !cb.checked}; K().renderTeam(); });
   row.append(cb, el("span", "", label), el("span", "tr-muted", n + " pág.")); secs.append(row);
  }
  opts.append(secs);
  const preview = el("section", "tr-report-preview"); preview.setAttribute("aria-label", "Pré-visualização");
  const ph = el("div", "tr-card-head"); ph.append(el("h3", "", "Pré-visualização · A4"), el("span", "tr-muted", "sempre em fundo claro, para imprimir"));
  const host = el("div", "tr-pages"); preview.append(ph, host);
  let sheet = null;
  const exp = btn("tr-primary tr-export", "Exportar PDF", () => K().printPages(sheet)); opts.append(exp);
  layout.append(opts, preview); body.append(layout);
  buildReport().then(pages => {
   sheet = pages; exp.textContent = "Exportar PDF · " + pages.length + (pages.length === 1 ? " página" : " páginas");
   for (const p of pages) { const th = el("div", "tr-thumb"); th.append(p.cloneNode(true)); host.append(th); }
   if (!pages.length) host.append(el("p", "tr-muted", "Escolhe pelo menos uma secção."));
  }).catch(e => host.append(el("p", "tr-error", "Não foi possível preparar o relatório: " + msg(e))));
 }
 // Barras horizontais do PDF (mesmo desenho das da soma de pregas).
 function hbars(k, groups, cur, budget = 560) {
  const {el} = K();
  const sc = scaleOf(k, groups.flatMap(([, l]) => l.map(p => p.values[k])));
  const rows = groups.reduce((a, [, l]) => a + l.length, 0), rowH = Math.max(10, Math.min(26, Math.floor((budget - groups.length * 30) / Math.max(rows, 1))));
  const box = el("div", "trp-hbars"); box.style.setProperty("--row", rowH + "px");
  const ctx = document.createElement("canvas").getContext("2d"); ctx.font = '500 ' + Math.min(11, rowH - 2) + 'px "Inter Tight", Arial, sans-serif';
  box.style.setProperty("--names", Math.ceil(Math.min(190, Math.max(...groups.flatMap(([, l]) => l.map(p => ctx.measureText(p.name + " · " + (p.group || "—")).width))) + 2)) + "px");
  for (const [name, list] of groups) {
   const sec = el("div", "trp-hbars-group"), cap = el("div", "trp-hbars-cap"); cap.append(el("strong", "", name));
   const grid = el("div", "trp-hbars-grid"), names = el("div", "trp-hbars-names"), plot = el("div", "trp-hbars-plot");
   const bg = bands(sc, "to right", "print", 0.16); if (bg) plot.style.background = bg; else plot.style.background = "#f2f4f7";
   for (const p of list) {
    names.append(el("span", "", p.name + " · " + (p.group || "—")));
    const row = el("div", "trp-hbar"), bar = el("span", "trp-hbar-fill"); bar.style.width = sc.pct(p.values[k]) + "%"; bar.style.background = barColor(k, p.values, "print");
    const val = el("span", "trp-hbar-value", fm(k, p.values[k], false));
    if (k === "usg" && p.previous && p.previous.usg != null) { const dd = Math.round((p.values.usg - p.previous.usg) * 1000); val.append(el("span", "trp-hbar-diff", " (" + (dd === 0 ? "±" : dd > 0 ? "+" : "−") + Math.abs(dd) + ")")); }
    row.append(bar, val); plot.append(row);
   }
   const mean = list.reduce((t, p) => t + p.values[k], 0) / list.length, line = el("span", "trp-mean-line"); line.style.left = sc.pct(mean) + "%";
   const lt = el("span", "", "média "); lt.append(el("em", "trp-en", "· avg. "), fm(k, mean, false)); line.append(lt); plot.append(line);
   grid.append(names, plot); sec.append(cap, grid); box.append(sec);
  }
  const ax = el("div", "trp-hbars-axis"), ticks = el("div");
  for (let t = sc.lo; t <= sc.hi + 1e-9; t += sc.step * (k === "usg" ? 2 : k === "urine_color" ? 2 : 1)) { const s = el("span", "", tick(k, t)); s.style.left = sc.pct(t) + "%"; ticks.append(s); }
  ax.append(el("span"), ticks); box.append(ax);
  return box;
 }
 function legendBox(k) {
  const {el, h3} = K(), c = H.data.settings, box = el("div", "trp-cut-legend");
  box.append(h3("Legenda", "Legend"));
  const line = (color, pt, en, range) => { const p = el("p"), i = el("i"); i.style.background = color; const nm = el("span", "trp-cut-name"); nm.append(el("span", "", pt), el("em", "trp-en", " · " + en)); p.append(i, nm, el("span", "", range)); box.append(p); };
  if (k === "usg") { line(green("print"), "Hidratado", "Hydrated", "≤ " + fu(c.usg_max)); line(orange("print"), "Desidratado", "Dehydrated", "> " + fu(c.usg_max) + (c.usg_severe != null ? " até / up to " + fu(c.usg_severe) : "")); if (c.usg_severe != null) line(red("print"), "Muito desidratado", "Severely dehydrated", "> " + fu(c.usg_severe)); }
  else if (k === "loss_pct") { line(green("print"), "Dentro do ponto de corte", "Within cut-off", "≤ " + K().fmt(c.loss_max) + " %"); line(orange("print"), "Acima do ponto de corte", "Above cut-off", "> " + K().fmt(c.loss_max) + " %"); }
  return box;
 }
 async function buildReport() {
  const {el, page, bi, h3, trpKpis, trpTable, fmt, teamTitle, initials, emblemUrl, byPosName, GROUPS} = K();
  const d = H.data, R = H.report, S = K().S, cur = testOf(d.current), cmp = d.compare ? testOf(d.compare) : null, off = k => !!R.off[R.kind + k];
  const pages = [], sub = tlabel(cur) + (cmp ? " · comparação com " + dnum(cmp.tested_on) : ""), subEn = dnum(cur.tested_on) + (cmp ? " · compared with " + dnum(cmp.tested_on) : "");
  const cover = (title, line, titleEn) => { const p = page(); p.classList.add("is-cover"); const b = el("div", "trp-cover"), badge = el("div", "trp-emblem", initials(S.data.team.club));
   if (S.data.team.has_emblem) { const img = el("img"); img.src = emblemUrl(S.data.team.id); img.alt = ""; badge.replaceChildren(img); }
   const tp = el("div", "trp-pair"); tp.append(el("h1", "", title), el("p", "trp-en trp-en-title", titleEn)); const ln = el("div", "trp-pair"); ln.append(el("p", "trp-sub", line));
   b.append(badge, tp, ln); p.append(b); return p; };
  const kd = (k, now, before) => { if (now == null || before == null) return ["", ""]; if (k === "usg") { const p = Math.round((now - before) * 1000); return [(p === 0 ? "→ " : p > 0 ? "↑ +" : "↓ −") + Math.abs(p) + " pts", p ? (p < 0 ? "is-good" : "is-bad") : ""]; }
   const dl = now - before; return [(Math.abs(dl) < 0.05 ? "→ " : dl > 0 ? "↑ +" : "↓ −") + fm(k, Math.abs(dl)), k === "sweat_lph" || Math.abs(dl) < 0.05 ? "" : dl < 0 ? "is-good" : "is-bad"]; };
  if (R.kind === "collective") {
   const done = d.players.filter(p => p.values);
   if (!off("cover")) pages.push(cover("Relatório de hidratação", teamTitle() + " · " + tlabel(cur), "Hydration report"));
   if (!off("summary")) {
    const p = page("Resumo do teste", cur.tested + " de " + cur.eligible + " jogadores testados · médias" + (cmp ? " e variação vs. " + dnum(cmp.tested_on) : ""), "Test summary", cur.tested + " of " + cur.eligible + " players tested · means" + (cmp ? " and change vs. " + dnum(cmp.tested_on) : ""));
    p.append(trpKpis([[["Hidratados", "Hydrated"], cur.hydrated + " de " + cur.tested, cmp ? (cur.hydrated - cmp.hydrated >= 0 ? "+" : "−") + Math.abs(cur.hydrated - cmp.hydrated) + " vs. " + dnum(cmp.tested_on) : "", ""]]
     .concat(Object.entries(MET).filter(([k]) => cur[k].n).map(([k, [l]]) => { const [dt, cls] = kd(k, cur[k].mean, cmp && cmp[k].n ? cmp[k].mean : null); return [[l + " · média", EN[k] + " · mean"], fm(k, cur[k].mean), dt, cls]; })).slice(0, 4)));
    p.append(h3("Por posição", "By position"));
    p.append(trpTable([["Posição", "Position"], "n", ["Hidratados", "Hydrated"], ["Densidade média", "Mean USG"], ["Cor média", "Mean colour"]].concat(cur.session_minutes ? [["Perda média", "Mean loss"], ["Taxa de sudação", "Sweat rate"]] : []),
     GROUPS.map(g => { const l = done.filter(x => x.group === g); if (!l.length) return null; const m = k => { const xs = l.map(x => x.values[k]).filter(v => v != null); return xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null; };
      return [g, String(l.length), l.filter(x => x.values.status === "hydrated").length + " de " + l.filter(x => x.values.usg != null).length, fu(m("usg")), fmt(m("urine_color"))].concat(cur.session_minutes ? [m("loss_pct") != null ? fmt(m("loss_pct")) + " %" : "—", m("sweat_lph") != null ? fmt(m("sweat_lph"), 2) + " L/h" : "—"] : []); }).filter(Boolean),
     cur.session_minutes ? [1, 2, 3, 4, 5, 6] : [1, 2, 3, 4]));
    const watch = d.players.filter(x => x.run >= d.settings.watch_runs);
    if (watch.length) p.append(h3("A acompanhar · " + d.settings.watch_runs + " testes seguidos acima do ponto de corte", "To monitor · " + d.settings.watch_runs + " consecutive tests above cut-off"), el("p", "trp-names", watch.map(x => x.name + " (" + fu(x.values && x.values.usg) + ")").join(" · ")));
    pages.push(p);
   }
   if (!off("usg")) {
    const p = page("Densidade urinária por jogador", sub, "Urine specific gravity by player", subEn);
    const g = barGroups("usg"); if (g.length) p.append(hbars("usg", g, cur), legendBox("usg")); else p.append(el("p", "trp-sub", "Sem resultados / No results."));
    pages.push(p);
   }
   if (!off("session") && cur.session_minutes) {
    const p = page("Perda de peso e taxa de sudação", tlabel(cur) + " · sessão de " + cur.session_minutes + " min", "Body mass loss and sweat rate", dnum(cur.tested_on) + " · " + cur.session_minutes + " min session");
    const g1 = barGroups("loss_pct"), g2 = barGroups("sweat_lph");
    if (g1.length) p.append(h3("Perda de peso (%)", "Body mass loss (%)"), hbars("loss_pct", [["Plantel", g1.flatMap(([, l]) => l)]], cur, g2.length ? 330 : 600));
    if (g2.length) p.append(h3("Taxa de sudação (L/h)", "Sweat rate (L/h)"), hbars("sweat_lph", [["Plantel", g2.flatMap(([, l]) => l).sort((a, b) => b.values.sweat_lph - a.values.sweat_lph)]], cur, g1.length ? 330 : 600));
    if (!g1.length && !g2.length) p.append(el("p", "trp-sub", "Sem pesagens / No weighings."));
    p.append(legendBox("loss_pct"));
    pages.push(p);
   }
   if (!off("evo")) {
    const p = page("Evolução", "Média de cada teste e % de jogadores hidratados", "Progression", "Mean at each test and % of hydrated players");
    const list = d.tests.filter(t => (t.tested_on + t.created_at) <= (cur.tested_on + cur.created_at)).slice(-8);
    p.append(trpTable([["Teste", "Test"], ["Momento", "Moment"], "n", ["Hidratados", "Hydrated"], ["Densidade", "USG"], ["Cor", "Colour"], ["Perda", "Loss"], ["Taxa de sudação", "Sweat rate"]],
     list.map(t => [dnum(t.tested_on), t.moment, String(t.tested), t.tested ? Math.round(t.hydrated / t.tested * 100) + " %" : "—", fu(t.usg.mean), fmt(t.urine_color.mean), t.loss_pct.n ? fmt(t.loss_pct.mean) + " %" : "—", t.sweat_lph.n ? fmt(t.sweat_lph.mean, 2) + " L/h" : "—"]), [2, 3, 4, 5, 6, 7]));
    p.append(evoSvg(list));
    pages.push(p);
   }
   if (!off("table")) {
    const rows = d.players.slice().sort((a, b) => byPosName(a.group, a.name, b.group, b.name)).map(x => { const v = x.values || {}; const s = el("span"); const i = el("i", "trp-dot"); i.style.background = colorFor(v.status, "print"); s.append(i, " " + fu(v.usg));
     return [x.name, x.position || "—", s, v.urine_color != null ? String(v.urine_color) : "—"].concat(cur.session_minutes ? [v.loss_pct != null ? fmt(v.loss_pct) : "—", v.fluids_l != null ? fmt(v.fluids_l) : "—", v.sweat_lph != null ? fmt(v.sweat_lph, 2) : "—", v.replace_l != null ? fmt(v.replace_l) : "—"] : []); });
    const heads = [["Jogador", "Player"], ["Posição", "Position"], ["Densidade", "USG"], ["Cor", "Colour"]].concat(cur.session_minutes ? [["Perda (%)", "Loss (%)"], ["Líquidos (L)", "Fluids (L)"], ["Taxa sudação (L/h)", "Sweat rate (L/h)"], ["Repor (L)", "Replace (L)"]] : []);
    for (let i = 0; i < Math.max(rows.length, 1); i += 28) { const p = page(i ? "Tabela de jogadores (cont.)" : "Tabela de jogadores", sub, i ? "Player table (cont.)" : "Player table", subEn); p.append(trpTable(heads, rows.slice(i, i + 28), cur.session_minutes ? [2, 3, 4, 5, 6, 7] : [2, 3])); pages.push(p); }
   }
  } else {
   const x = d.players.find(p => p.athlete_id === R.player);
   if (!x) return [];
   const view = await K().api(base() + "/players/" + encodeURIComponent(x.athlete_id));
   const hist = view.history.filter(h => (h.test.tested_on + h.test.created_at) <= (cur.tested_on + cur.created_at)), last = hist.at(-1);
   if (!off("cover")) pages.push(cover("Relatório de hidratação\n" + x.name, teamTitle() + " · " + (x.position || "") + (last ? " · último teste / last test " + dnum(last.test.tested_on) : ""), "Individual hydration report"));
   if (!off("main")) {
    const p = page(x.name + " · " + (x.position || ""), last ? "Último teste " + tlabel(last.test) : "Sem testes", null, last ? "Last test " + dnum(last.test.tested_on) : "No tests");
    if (last) {
     const v = last.values, prev = hist.slice(0, -1).filter(h => h.values.usg != null).at(-1), ses = hist.filter(h => h.values.loss_pct != null).at(-1);
     const [du, cu] = kd("usg", v.usg, prev ? prev.values.usg : null);
     const items = [[["Densidade", "USG"], fu(v.usg), du ? du + " vs. " + dnum(prev.test.tested_on) : "corte / cut-off " + fu(view.settings.usg_max), cu],
      [["Cor da urina", "Urine colour"], v.urine_color != null ? String(v.urine_color) : "—", "corte / cut-off " + view.settings.color_max, ""]];
     if (ses) items.push([["Perda de peso", "Body mass loss"], fmt(ses.values.loss_pct) + " %", fmt(ses.values.lost_kg) + " kg · " + dnum(ses.test.tested_on), ses.values.loss_ok ? "" : "is-bad"],
      [["Taxa de sudação", "Sweat rate"], fmt(ses.values.sweat_lph, 2) + " L/h", ses.values.replace_l != null ? "repor / replace ≈ " + fmt(ses.values.replace_l) + " L" : "", ""]);
     p.append(trpKpis(items));
     const st = el("p", "trp-sub"); const i = el("i", "trp-dot"); i.style.background = colorFor(v.status, "print"); const [sn] = statusOf(v);
     st.append(i, " " + sn + " / " + ({hydrated: "Hydrated", dehydrated: "Dehydrated", severe: "Severely dehydrated"}[v.status] || "—")); p.append(st);
     p.append(h3("Evolução da densidade urinária", "Urine specific gravity"), playerSvg(hist, view.settings));
     p.append(h3("Histórico de testes", "Test history"), trpTable([["Data", "Date"], ["Momento", "Moment"], ["Densidade", "USG"], ["Cor", "Colour"], ["Perda", "Loss"], ["Líquidos", "Fluids"], ["Taxa sudação", "Sweat rate"]],
      hist.slice().reverse().slice(0, 12).map(h => [dnum(h.test.tested_on), h.test.moment + (h.test.session_minutes ? " · " + h.test.session_minutes + " min" : ""), fu(h.values.usg), h.values.urine_color != null ? String(h.values.urine_color) : "—",
       h.values.loss_pct != null ? fmt(h.values.loss_pct) + " %" : "—", h.values.fluids_l != null ? fmt(h.values.fluids_l) + " L" : "—", h.values.sweat_lph != null ? fmt(h.values.sweat_lph, 2) + " L/h" : "—"]), [2, 3, 4, 5, 6]));
     if (view.note) { const n = el("div", "trp-kpi th-trp-note"); const sm = el("small"); sm.append(bi("Notas", "Notes")); n.append(sm, el("p", "", view.note)); p.append(n); }
    }
    pages.push(p);
   }
  }
  pages.forEach((p, i) => { const n = p.querySelector(".trp-num"); if (n) n.textContent = String(i + 1); });
  return pages;
 }
 function evoSvg(list) {
  const {svgEl} = K(), pts = list.filter(t => t.usg.n);
  const W = 680, HH = 170, svg = svgEl("svg", {viewBox: "0 0 " + W + " " + HH, width: "100%"});
  if (pts.length < 1) return svg;
  const X = i => pts.length === 1 ? W / 2 : 50 + i * (W - 100) / (pts.length - 1), cut = H.data.settings.usg_max;
  const vs = pts.map(t => t.usg.mean).concat([cut]), lo = Math.min(...vs) - 0.003, hi = Math.max(...vs) + 0.003, Y = v => 130 - (v - lo) / (hi - lo) * 100;
  svg.append(svgEl("rect", {x: 0, y: 20, width: W, height: Y(cut) - 20, fill: K().mixWhite(orange("print"), 0.16)}), svgEl("rect", {x: 0, y: Y(cut), width: W, height: 130 - Y(cut), fill: K().mixWhite(green("print"), 0.16)}));
  if (pts.length > 1) svg.append(svgEl("polyline", {points: pts.map((t, i) => X(i) + "," + Y(t.usg.mean)).join(" "), fill: "none", stroke: "#4f6f93", "stroke-width": 2}));
  pts.forEach((t, i) => { svg.append(svgEl("circle", {cx: X(i), cy: Y(t.usg.mean), r: 4, fill: "#fff", stroke: "#4f6f93", "stroke-width": 2}));
   const a = svgEl("text", {x: X(i), y: Y(t.usg.mean) - 9, "text-anchor": "middle", "font-size": 11, "font-weight": 600, fill: "#1e1e20"}); a.textContent = fu(t.usg.mean); svg.append(a);
   const b = svgEl("text", {x: X(i), y: 152, "text-anchor": "middle", "font-size": 10, fill: "#636366"}); b.textContent = dnum(t.tested_on) + " · " + Math.round(t.hydrated / t.tested * 100) + "%"; svg.append(b); });
  return svg;
 }
 function playerSvg(hist, cfg) {
  const {svgEl} = K(), pts = hist.filter(h => h.values.usg != null).slice(-8);
  const W = 680, HH = 200, svg = svgEl("svg", {viewBox: "0 0 " + W + " " + HH, width: "100%"});
  if (!pts.length) return svg;
  const vs = pts.map(h => h.values.usg).concat([cfg.usg_max]), lo = Math.min(1.000, ...vs), hi = Math.max(1.035, ...vs) + 0.002;
  const Y = u => 10 + (hi - u) / (hi - lo) * 160, X = i => pts.length === 1 ? W / 2 : 60 + i * (W - 120) / (pts.length - 1), cy = Y(cfg.usg_max);
  svg.append(svgEl("rect", {x: 0, y: 10, width: W, height: cy - 10, fill: K().mixWhite(orange("print"), 0.16)}), svgEl("rect", {x: 0, y: cy, width: W, height: 170 - cy, fill: K().mixWhite(green("print"), 0.16)}));
  if (pts.length > 1) svg.append(svgEl("polyline", {points: pts.map((h, i) => X(i) + "," + Y(h.values.usg)).join(" "), fill: "none", stroke: "#1e1e20", "stroke-width": 1.6, opacity: .6}));
  pts.forEach((h, i) => { svg.append(svgEl("circle", {cx: X(i), cy: Y(h.values.usg), r: 5.5, fill: "#fff", stroke: colorFor(h.values.status, "print"), "stroke-width": 3}));
   const a = svgEl("text", {x: X(i), y: Y(h.values.usg) - 11, "text-anchor": "middle", "font-size": 11, "font-weight": 600, fill: "#1e1e20"}); a.textContent = fu(h.values.usg); svg.append(a);
   const b = svgEl("text", {x: X(i), y: 190, "text-anchor": "middle", "font-size": 10, fill: "#636366"}); b.textContent = dnum(h.test.tested_on); svg.append(b); });
  return svg;
 }

 // Abrir um teste a partir da agenda da Visão geral.
 function openTest(id) { H.sub = "tests"; H.sel = id; H.edits = {}; if (H.team === K().S.team && H.test === id && H.data) { K().renderTeam(); return; } H.test = id; H.compare = null; if (H.team !== K().S.team) H.team = null; K().renderTeam(); load(); }
 window.TmTeamHydration = {render, renderReport, headActions, openPlayer, openTest, reset: () => { H.team = null; H.data = null; }};
})();
