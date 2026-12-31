/* Equipas · Pedidos (28/12/2026): como aprovado no canvas «Equipas — Pedidos de refeições».
   Dashboard (escolhas, quem falta, respostas e extras), Formulário (opções com fotografia e link)
   e Divisões. O relatório para o catering e as etiquetas são gerados no browser (A4), como nos
   estágios. Usa as ferramentas partilhadas das Equipas (window.TmTeamKit). */
(() => {
 const K = () => window.TmTeamKit;
 const el = (...a) => K().el(...a), btn = (...a) => K().btn(...a);
 const ERR = {order_option_in_use: "Já há quem tenha escolhido este prato. Altera primeiro essas respostas.", order_closes_after_delivery: "O fecho das respostas tem de ser antes da entrega.",
  invalid_order_time: "Hora inválida (ex.: 12:00).", invalid_order_title: "Dá um título ao formulário.", invalid_order_option: "Dá um nome a cada prato.", order_text_too_long: "Texto demasiado comprido (máximo de 300 caracteres).", invalid_order_meals: "Cada refeição precisa de um nome diferente.",
  invalid_order_image: "Não foi possível ler a fotografia. Usa PNG, JPG ou WebP.", duplicate_order_division: "Já existe uma divisão com esse nome.", invalid_order_division: "Dá um nome à divisão.",
  order_division_not_empty: "Retira primeiro as pessoas desta divisão.", order_squad_division: "Os jogadores vêm do Plantel.", duplicate_order_person: "Essa pessoa já está nesta divisão.", invalid_order_person: "Escreve o nome da pessoa.",
  incomplete_order: "Escolhe pelo menos uma refeição.", invalid_order_qty: "Quantidade inválida (de 1 a 50).", order_no_divisions: "Tem de haver pelo menos uma divisão a receber o formulário.", order_form_not_found: "Este formulário já não existe.", invalid_date: "Data inválida.", empty_order: "Esta encomenda ainda não tem pedidos.", invalid_order_nutrition: "Há um valor nutricional inválido. Usa só números.", incomplete_order_nutrition: "Preenche os quatro valores ou deixa-os todos vazios.", duplicate_order_library: "Já existe uma refeição com esse nome.", order_library_not_found: "Esta refeição já não está na biblioteca.", too_many_order_library: "A biblioteca chegou ao limite de 300 refeições.", invalid_order_game: "Não foi possível ler o jogo. Escolhe-o de novo."};
 const msg = e => ERR[e.message] || K().message(e);
 const fail = e => K().say(msg(e), true);
 const O = {team: null, sub: "dash", list: null, id: null, view: null, meal: null, pick: null, div: null, kind: "marmita", find: "", saved: ""};
 const base = () => "/" + encodeURIComponent(K().S.team) + "/orders";
 const api = (p, m, b) => K().api(base() + p, m, b);
 // Vive em Menus e refeições › Encomendas (31/12/2026).
 const here = () => K().S.tab === "meals" && window.TmTeamMeals?.sub() === "orders";
 const rerender = () => { if (here()) K().renderTeam(); };
 const WD = ["domingo", "segunda", "terça", "quarta", "quinta", "sexta", "sábado"];
 const p2 = n => String(n).padStart(2, "0");
 const wday = iso => WD[new Date(iso + "T12:00:00Z").getUTCDay()];
 const dmy = iso => iso.split("-").reverse().join("/");
 const dayShort = iso => wday(iso).slice(0, 3) + ", " + dmy(iso);
 const stamp = s => { const d = new Date(s * 1000); return p2(d.getDate()) + "/" + p2(d.getMonth() + 1) + " " + p2(d.getHours()) + ":" + p2(d.getMinutes()); };
 const plural = (n, one, many) => n + " " + (n === 1 ? one : many);
 const uid = () => Array.from(crypto.getRandomValues(new Uint8Array(8)), x => "abcdefghijklmnopqrstuvwxyz012345"[x & 31]).join("");
 const contains = o => o.allergens ? "Contém " + o.allergens : "Sem alergénios indicados";
 const photoUrl = o => o.image_id ? "/api/v2/team-reports/" + encodeURIComponent(K().S.team) + "/orders/images/" + o.image_id : o.dish_id ? "/api/v2/dishes/image/" + encodeURIComponent(o.dish_id) + "?thumb=1" : "";
 function photo(o, cls) {
  const src = photoUrl(o); if (!src) return el("span", cls + " is-empty");
  const i = el("img", cls); i.alt = ""; i.src = src; i.addEventListener("error", () => i.replaceWith(el("span", cls + " is-empty"))); return i;
 }
 const meals = () => O.view.form.meals;
 const optionOf = (m, id) => m.options.find(o => o.id === id) || null;
 const nameOf = (m, row) => optionOf(m, row.choices[m.id])?.name || null;
 const missing = () => O.view.roster.filter(p => !p.answered);

 /* ---------- dados ---------- */
 let loading = null;
 async function load(id) {
  const team = K().S.team, list = await api("");
  let view = null; const key = id || (list.forms.some(f => f.id === O.id) && O.team === team ? O.id : (list.forms.at(0) || {}).id);
  if (key) view = await api("/" + key);
  if (K().S.team !== team) return;
  Object.assign(O, {team, list, id: key || null, view, pick: null, saved: SAVED}); dirty = false;
  if (view && !view.form.meals.some(m => m.id === O.meal)) O.meal = view.form.meals[0].id;
  if (!list.divisions.some(d => d.id === O.div)) O.div = list.divisions[0].id;
 }
 const open = id => load(id).then(rerender).catch(fail);
 const setView = v => { O.view = v; rerender(); };
 // Enquanto o Dashboard está aberto, vai buscar respostas novas de 30 em 30 segundos.
 setInterval(async () => {
  if (!window.TmTeamKit || !here() || O.sub !== "dash" || !O.view || O.view.form.closed || document.hidden || K().S.team !== O.team || !K().panel.offsetParent || K().panel.querySelector("dialog[open],.tr-colmenu,.tr-more-menu:not([hidden])") || document.querySelector(".tr-colmenu,.tml-preview")) return;
  const id = O.id;
  try { const v = await api("/" + id); if (O.id === id && O.sub === "dash" && JSON.stringify([v.rows, v.roster, v.form]) !== JSON.stringify([O.view.rows, O.view.roster, O.view.form])) setView(v); } catch (e) { /* tenta na próxima */ }
 }, 30000);

 /* Guardar: tudo se guarda sozinho e o botão «Guardar» confirma-o. O estado só diz «Tudo guardado»
    depois de o servidor responder; se falhar, diz «Por guardar» e o ecrã nunca finge o contrário. */
 let saveTimer = null, queue = Promise.resolve(), dirty = false;
 const SAVED = "Tudo guardado";
 function paintSave(t) { O.saved = t; dirty = t !== SAVED; document.querySelectorAll("#team-report-panel .tor-save").forEach(n => { n.textContent = t; n.classList.toggle("is-bad", t === "Por guardar"); }); }
 function put() {
  const id = O.id, form = O.view.form; clearTimeout(saveTimer); saveTimer = null; paintSave("A guardar…");
  const job = queue.then(async () => {
   try {
    const v = await api("/" + id, "PUT", form);
    if (O.id !== id) return;
    Object.assign(O.view, {rows: v.rows, roster: v.roster}); form.closed = v.form.closed;
    const f = O.list.forms.find(x => x.id === id); if (f) Object.assign(f, {title: form.title, deliver_on: form.deliver_on, closed: v.form.closed});
    paintStatus(); if (!saveTimer) paintSave(SAVED);
   } catch (e) { if (O.id === id) paintSave("Por guardar"); throw e; }
  });
  queue = job.catch(() => {}); return job;
 }
 function save() { paintSave("A guardar…"); clearTimeout(saveTimer); saveTimer = setTimeout(() => put().catch(fail), 700); }
 // Alteração à estrutura (pratos, refeições): se o servidor recusar, desfaz-se no ecrã.
 async function change(apply, undo) { apply(); try { await put(); } catch (e) { undo(); if (saveTimer === null) put().catch(() => {}); throw e; } finally { rerender(); } }
 const settled = () => (saveTimer ? put().catch(fail) : queue);
 window.addEventListener("beforeunload", e => { if (dirty && O.view) e.preventDefault(); });

 /* ---------- cabeçalho ---------- */
 function headActions() {
  if (O.team !== K().S.team || !O.list) return [];
  if (O.sub === "lib") return [K().actBtn("primary", "plus", "Nova refeição", () => libraryDialog(null, {kind: O.kind}))];
  const acts = [];
  if (O.view && meals().some(m => m.options.length)) acts.push(K().actBtn("secondary", "report", "Gerar PDF", () => reportFlow(preview)), K().actBtn("secondary", "mail", "Gerar email", () => reportFlow(mailDialog)), K().actBtn("secondary", "plus", "Pedido extra", extraDialog));
  acts.push(K().actBtn("primary", "plus", "Novo formulário", formDialog));
  return acts;
 }
 async function copy(text, done) {
  try { await navigator.clipboard.writeText(text); K().say(done); }
  catch (e) { const ui = K().dialog("Copiar texto"); const t = el("textarea", "tr-input tor-copy"); t.value = text; t.readOnly = true; ui.fields.append(t); ui.actions.append(btn("tr-primary", "Fechar", () => ui.dlg.close())); ui.dlg.showModal(); t.select(); }
 }
 const statusText = () => { const f = O.view.form; return f.closed ? "Fechado desde " + dayShort(f.closes_on).slice(0, -5) + ", " + f.closes_time : "Aberto até " + dayShort(f.closes_on).slice(0, -5) + ", " + f.closes_time; };
 function paintStatus() { document.querySelectorAll("#team-report-panel .tor-status").forEach(n => { n.textContent = statusText(); n.classList.toggle("is-ok", !O.view.form.closed); }); }
 function saveBox(live) {
  const box = el("div", "tor-savebox"), note = el("span", "tr-muted tor-save" + (O.saved === "Por guardar" ? " is-bad" : ""), O.saved); if (live) note.setAttribute("role", "status");
  const b = btn("tr-primary", "Guardar", async () => { b.disabled = true; try { await put(); K().say("Formulário guardado."); } catch (e) { fail(e); } finally { b.disabled = false; } });
  box.append(note, b); return box;
 }
 function render(body) {
  if (O.team !== K().S.team || !O.list) {
   body.append(el("p", "tr-muted tm-loading", "A carregar as encomendas…"));
   if (!loading) loading = load().then(() => { loading = null; rerender(); }).catch(e => { loading = null; fail(e); });
   return;
  }
  const bar = el("div", "tr-toolbar tor-bar"), nav = el("div", "tor-nav"); nav.setAttribute("role", "group"); nav.setAttribute("aria-label", "Encomendas");
  for (const [v, l] of [["dash", "Dashboard"], ["form", "Formulário"], ["lib", "Refeições"], ["divs", "Divisões"]]) { const b = btn("tr-chip", l, async () => { await settled(); O.sub = v; if (v === "dash" && O.id && !dirty) open(O.id); else rerender(); }); b.setAttribute("aria-pressed", String(O.sub === v)); nav.append(b); }
  bar.append(nav);
  if (O.view && O.sub !== "divs" && O.sub !== "lib") {
   const s = K().select(O.list.forms.map(f => [f.id, f.title + " · " + dayShort(f.deliver_on)]), O.id); s.classList.add("tor-pick"); s.setAttribute("aria-label", "Formulário"); s.addEventListener("change", async () => { await settled(); open(s.value); });
   const st = K().pill(statusText(), O.view.form.closed ? "" : "ok"); st.classList.add("tor-status");
   const link = btn("tr-link tor-linkbtn", "Copiar link", () => copy(O.view.form.url, "Link copiado."));
   bar.append(s, st, link);
   if (O.sub === "form") bar.append(saveBox(true));
  }
  body.append(bar);
  if (O.sub === "divs") return renderDivisions(body);
  if (O.sub === "lib") return renderLibrary(body);
  if (!O.view) { const c = el("section", "tr-card tr-empty"); c.append(el("p", "tr-muted", "Ainda não há formulários. Cria o primeiro, junta refeições da biblioteca e envia o link à equipa."), btn("tr-primary", "Novo formulário", formDialog)); body.append(c); return; }
  if (O.sub === "form") renderForm(body); else renderDash(body);
 }

 /* ---------- Dashboard ---------- */
 function renderDash(body) {
  const v = O.view, f = v.form, all = meals(), withOpts = all.filter(m => m.options.length);
  if (!withOpts.length) { const c = el("section", "tr-card tr-empty"); c.append(el("p", "tr-muted", "Este formulário ainda não tem pratos."), btn("tr-primary", "Escolher pratos", () => { O.sub = "form"; rerender(); })); body.append(c); return; }
  const m = withOpts.find(x => x.id === O.meal) || withOpts[0], pick = O.pick || {};
  const inDiv = r => !pick.div || r.division === pick.div;
  const counted = m.options.map(o => ({o, n: v.rows.filter(r => inDiv(r) && r.choices[m.id] === o.id).length})), max = Math.max(1, ...counted.map(x => x.n));
  const grid = el("div", "tor-top"), left = el("section", "tr-card tor-dishes"), head = el("div", "tor-head"), seg = el("div", "tr-segment");
  seg.setAttribute("role", "group"); seg.setAttribute("aria-label", "Refeição");
  for (const x of withOpts) { const b = btn("tr-chip", x.name, () => { O.meal = x.id; if (O.pick) O.pick = O.pick.div ? {div: O.pick.div} : null; rerender(); }); b.setAttribute("aria-pressed", String(x === m)); seg.append(b); }
  head.append(el("h3", "", "O que foi escolhido")); if (withOpts.length > 1) head.append(seg); left.append(head);
  for (const {o, n} of counted) {
   const on = pick.opt === o.id, b = btn("tor-dish", "", () => { O.pick = on ? (pick.div ? {div: pick.div} : null) : {...pick, opt: o.id, meal: m.id}; rerender(); }); b.setAttribute("aria-pressed", String(on));
   const copyBox = el("span", "tor-dish-copy"), track = el("span", "tor-track"), fill = el("span"); fill.style.width = (n / max * 100) + "%"; track.append(fill); copyBox.append(el("strong", "", o.name), track);
   b.append(photo(o, "tor-thumb"), copyBox, el("strong", "tor-n", n)); left.append(b);
  }
  const right = el("section", "tr-card tor-missing"), miss = missing(), rh = el("div", "tor-head"); rh.append(el("h3", "", f.closed ? "Não responderam" : "Por responder"), el("strong", "tor-n", miss.length)); right.append(rh);
  const list = el("div", "tor-missing-list");
  for (const p of miss) { const row = el("div", "tor-person"), c = el("span"); c.append(el("strong", "", p.name), el("span", "tr-muted", p.division)); const b = btn("tr-link", "Escolher", () => answerDialog(p.name, p.key, {}, "")); b.setAttribute("aria-label", "Escolher por " + p.name); row.append(c, b); list.append(row); }
  right.append(list);
  const foot = el("div", "tor-missing-foot");
  if (!miss.length) foot.append(el("p", "tor-okay", v.roster.length ? "Todos responderam." : "Ainda não há pessoas nas divisões que recebem este formulário."));
  else {
   foot.append(el("p", "tr-muted", f.random ? (f.closed ? plural(miss.length, "refeição extra ao acaso, sem nome, já está no pedido.", "refeições extra ao acaso, sem nome, já estão no pedido.") : "No fecho " + (miss.length === 1 ? "entra 1 refeição extra" : "entram " + miss.length + " refeições extra") + " ao acaso, sem nome.") : "Quem não responder fica fora da encomenda."));
   if (!f.closed) foot.append(btn("tr-ghost", "Copiar lembrete para enviar", () => copy("Falta a tua escolha de refeições (" + f.title + "). Responde até " + wday(f.closes_on) + ", " + dmy(f.closes_on).slice(0, 5) + ", às " + f.closes_time + ": " + f.url, "Lembrete copiado.")));
  }
  right.append(foot); grid.append(left, right); body.append(grid);

  const cards = el("section", "tor-divs"); cards.setAttribute("aria-label", "Pedidos por divisão");
  for (const name of divisionOrder(v.roster.map(p => p.division))) {
   const people = v.roster.filter(p => p.division === name), rows = v.rows.filter(r => r.division === name), answered = people.filter(p => p.answered).length, more = rows.length - answered, on = pick.div === name;
   const b = btn("tr-card tor-div", "", () => { O.pick = on ? (pick.opt ? {opt: pick.opt, meal: pick.meal} : null) : {...pick, div: name}; rerender(); }); b.setAttribute("aria-pressed", String(on));
   const n = el("strong", "", people.length ? answered : rows.length); n.append(el("span", "tr-muted", people.length ? " de " + people.length + (more ? " +" + more : "") : rows.length === 1 ? " pedido" : " pedidos"));
   const track = el("span", "tor-track"), fill = el("span"); fill.style.width = (people.length ? answered / people.length * 100 : 100) + "%"; track.append(fill); b.append(el("span", "tr-muted", name), n, track); cards.append(b);
  }
  body.append(cards);

  const order = divisionOrder([]), shown = v.rows.filter(r => inDiv(r) && (!pick.opt || r.choices[pick.meal] === pick.opt)), card = el("section", "tr-card tor-table");
  if (O.pick) { const p = el("p", "tr-muted tor-filter", "A mostrar " + shown.length + " de " + v.rows.length + " · "); p.append(btn("tr-link", "Limpar filtros", () => { O.pick = null; rerender(); })); card.append(p); }
  const cols = [{key: "name", label: "Nome", sort: r => r.name}, {key: "div", label: "Divisão", sort: r => p2(order.indexOf(r.division) + 1 || 99) + r.division, text: r => r.division},
   ...withOpts.map(x => ({key: x.id, label: x.name, sort: r => nameOf(x, r)})), {key: "note", label: "Nota para a cozinha", sort: r => r.note || null}, {key: "at", label: "Hora", sort: r => r.recorded_at, text: r => stamp(r.recorded_at)}];
  card.append(K().smartTable("orders-" + O.id, cols, shown, r => {
   const nm = el("span", "tor-name"); nm.append(el("strong", "", r.name)); if (r.source === "extra" && !r.unnamed) nm.append(K().pill("Extra")); if (r.source === "draw") nm.append(K().pill("Ao acaso"));
   const label = r.source === "extra" ? "Retirar pedido extra" : "Apagar resposta";
   const more = r.key ? K().moreMenu("Ações de " + r.name, [["Alterar escolha", () => answerDialog(r.name, r.key, r.choices, r.note, r.source === "extra")], [label, () => { if (confirm(label + " de " + r.name + "?")) api("/" + O.id + "/answers", "DELETE", {key: r.key}).then(setView).catch(fail); }, true]]) : "";
   return {cells: [nm, el("span", "tr-muted", r.division), ...withOpts.map(x => nameOf(x, r) || "—"), r.note || "—", el("span", "tr-muted", stamp(r.recorded_at)), more]};
  }, {sort: "div", empty: "Ainda não há respostas.", extra: [["", "tor-act"]]}));
  body.append(card);
 }
 function divisionOrder(extra) {
  const known = O.list.divisions.map(d => d.name), used = new Set([...extra, ...O.view.rows.map(r => r.division)]);
  return [...known.filter(n => used.has(n)), ...[...used].filter(n => !known.includes(n) && n !== "Extras").sort(), ...(used.has("Extras") ? ["Extras"] : [])];
 }
 function choiceFields(ui, choices, optional) {
  const sel = {};
  for (const m of meals()) if (m.options.length) sel[m.id] = K().field(ui.fields, m.name, K().select([["", optional ? "Sem " + m.name.toLocaleLowerCase("pt-PT") : "Escolher…"], ...m.options.map(o => [o.id, o.name])], choices[m.id] || ""));
  return () => Object.fromEntries(Object.entries(sel).map(([k, s]) => [k, s.value || null]));
 }
 const run = fn => async () => { try { await fn(); } catch (e) { throw Error(msg(e)); } };
 function answerDialog(name, key, choices, note, optional) {
  const ui = K().dialog("Escolha de " + name), read = choiceFields(ui, choices, optional), n = K().field(ui.fields, "Nota para a cozinha", K().input("text", note, {maxLength: 200}));
  K().submitWith(ui, "Guardar", run(async () => {
   const c = read(); if (!optional && Object.values(c).some(x => !x)) throw Error("Falta escolher uma refeição.");
   setView(await api("/" + O.id + "/answers", "PUT", {key, choices: c, note: n.value})); K().say("Escolha guardada.");
  }));
 }
 function extraDialog() {
  const ui = K().dialog("Pedido extra"), name = K().input("text", "", {maxLength: 80, placeholder: "Sem nome"}); K().field(ui.fields, "Nome (opcional)", name);
  const row = el("div", "tr-field-row"), div = K().field(row, "Divisão", K().select([["", "Extras (sem divisão)"], ...O.list.divisions.map(d => [d.id, d.name])], "")), qty = K().field(row, "Quantidade", K().input("number", "1", {min: 1, max: 50, step: 1})); ui.fields.append(row);
  name.addEventListener("input", () => { qty.disabled = !!name.value.trim(); if (qty.disabled) qty.value = "1"; });
  const read = choiceFields(ui, {}, true), note = K().field(ui.fields, "Nota para a cozinha", K().input("text", "", {maxLength: 200, placeholder: "Opcional"}));
  K().submitWith(ui, "Adicionar", run(async () => { const v = await api("/" + O.id + "/extras", "POST", {name: name.value, division_id: div.value, qty: qty.value, choices: read(), note: note.value}); O.sub = "dash"; O.pick = null; setView(v); K().say("Pedido extra adicionado."); }));
 }

 /* ---------- Formulário ---------- */
 const shift = (iso, n) => { const d = new Date(iso + "T12:00:00Z"); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
 const club = () => K().S.data?.team?.club || K().teamTitle();
 const loadGames = async () => { try { return (await K().api("/" + encodeURIComponent(K().S.team) + "/meals/games")).games; } catch (e) { return []; } };
 const toGame = g => g ? {opponent: g.opponent || "", date: g.match_date || g.date, time: (g.match_time ?? g.time ?? "").slice(0, 5)} : null;
 const gameLabel = g => [g.opponent || "Adversário por definir", dayShort(g.date).replace(/\/\d{4}$/, "") + (g.time ? ", " + g.time : "")].join(" · ");
 async function formDialog() {
  const games = await loadGames();
  const ui = K().dialog("Novo formulário"), day = shift(K().today(), 3);
  const game = games.length ? K().field(ui.fields, "Jogo (opcional)", K().select([["", "Sem jogo"], ...games.map((g, i) => [String(i), gameLabel(toGame(g))])], "")) : null;
  const title = K().field(ui.fields, "Título que a equipa vê", K().input("text", "", {maxLength: 120, required: true, placeholder: "Ex.: Deslocação J17"}));
  const r1 = el("div", "tr-field-row"), don = K().field(r1, "Entrega", K().input("date", day, {required: true})), dt = K().field(r1, "Hora", K().input("time", "10:30", {required: true}));
  const place = K().input("text", O.view?.form.place || "", {maxLength: 160}); ui.fields.append(r1); K().field(ui.fields, "Local de entrega", place);
  const r2 = el("div", "tr-field-row"), con = K().field(r2, "Respostas até", K().input("date", shift(day, -2), {required: true})), ct = K().field(r2, "Hora", K().input("time", "12:00", {required: true})); ui.fields.append(r2);
  const from = O.list.forms.length ? K().field(ui.fields, "Pratos", K().select([["", "Começar do zero"], ...O.list.forms.slice(0, 20).map(f => [f.id, "Aproveitar de «" + f.title + "»"])], "")) : null;
  don.addEventListener("change", () => { if (don.value && con.value > don.value) con.value = shift(don.value, -1); });
  if (game) game.addEventListener("change", () => { const g = games[Number(game.value)]; if (game.value === "" || !g) return; don.value = g.match_date; con.value = shift(g.match_date, -2) < K().today() ? K().today() : shift(g.match_date, -2); if (!title.value) title.value = g.opponent ? club() + " x " + g.opponent : "Dia de jogo"; });
  K().submitWith(ui, "Criar", run(async () => { const r = await api("", "POST", {title: title.value, deliver_on: don.value, deliver_time: dt.value, place: place.value, closes_on: con.value, closes_time: ct.value, copy_from: from?.value || null, game: game && game.value !== "" ? toGame(games[Number(game.value)]) : null}); O.sub = "form"; await load(r.id); rerender(); }));
 }
 function renderForm(body) {
  const f = O.view.form, grid = el("div", "tor-form"), main = el("div", "tor-form-main"), side = el("aside", "tor-form-side");
  const facts = el("section", "tr-card tor-facts");
  const bind = (label, type, key, attrs) => { const i = K().field(facts, label, K().input(type, f[key], attrs || {})); i.addEventListener("change", () => { if (type !== "text" && !i.value) { i.value = f[key]; return; } if (key === "title" && !i.value.trim()) { i.value = f[key]; return; } f[key] = i.value; save(); }); };
  bind("Título que a equipa vê", "text", "title", {maxLength: 120}); bind("Local de entrega", "text", "place", {maxLength: 160});
  // Jogo mostrado na capa do link: «Clube x Adversário», dia e hora do calendário da equipa.
  const pickGame = K().field(facts, "Jogo na capa do link", K().select([["", "Sem jogo (mostra o título)"], ...(f.game ? [["now", gameLabel(f.game)]] : [])], f.game ? "now" : ""));
  let choices = [];
  loadGames().then(gs => { const same = g => f.game && g.date === f.game.date && g.opponent === f.game.opponent; choices = gs.map(toGame); choices.forEach((g, i) => { if (same(g)) return; const o = el("option", "", gameLabel(g)); o.value = String(i); pickGame.append(o); }); });
  const first = f.game;
  pickGame.addEventListener("change", () => { f.game = pickGame.value === "" ? null : pickGame.value === "now" ? first : choices[Number(pickGame.value)]; save(); });
  bind("Entrega", "date", "deliver_on"); bind("Hora da entrega", "time", "deliver_time"); bind("Respostas até", "date", "closes_on"); bind("Hora de fecho", "time", "closes_time");
  main.append(facts);
  f.meals.forEach((m, mi) => {
   const card = el("section", "tr-card tor-meal"), h = el("div", "tor-head"), name = K().input("text", m.name, {maxLength: 40}); name.classList.add("tor-meal-name"); name.setAttribute("aria-label", "Nome da refeição");
   name.addEventListener("change", () => { if (!name.value.trim()) { name.value = m.name; return; } m.name = name.value.trim(); save(); });
   const tools = el("div", "tor-tools"); tools.append(el("span", "tr-muted", plural(m.options.length, "opção", "opções")));
   if (f.meals.length > 1) tools.append(K().moreMenu("Ações de " + m.name, [["Retirar refeição", async () => { if (m.options.length && !confirm("Retirar «" + m.name + "» e as suas opções?")) return; try { await change(() => f.meals.splice(mi, 1), () => f.meals.splice(mi, 0, m)); } catch (e) { fail(e); } }, true]]));
   h.append(name, tools); card.append(h);
   const tiles = el("div", "tor-tiles");
   m.options.forEach((o, i) => {
    const t = el("div", "tor-tile"), face = btn("tor-face", "", () => { const item = shelf().find(x => x.id === o.library_id); if (item) libraryDialog(item); else optionDialog(m, o); }); face.setAttribute("aria-label", "Abrir prato: " + o.name); face.append(photo(o, "tor-photo"));
    const x = btn("tor-x", "", async () => { x.disabled = true; try { await change(() => m.options.splice(i, 1), () => m.options.splice(i, 0, o)); } catch (e) { fail(e); } }); x.setAttribute("aria-label", "Retirar " + o.name); x.innerHTML = '<svg width="12" height="12" viewBox="0 0 12 12" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M2 2l8 8M10 2l-8 8"/></svg>';
    t.append(face, x, el("strong", "", o.name)); if (o.sides) t.append(el("span", "tr-muted", o.sides)); t.append(el("span", "tr-muted", contains(o))); if (o.nutrition) t.append(el("span", "tr-muted", num(o.nutrition.kcal) + " kcal")); tiles.append(t);
   });
   card.append(tiles); if (m.options.length < 10) card.append(btn("tr-ghost tor-add", "+ Prato", () => pickDialog(m))); main.append(card);
  });
  const end = el("div", "tor-end"); main.append(end);
  if (f.meals.length < 4) end.append(btn("tr-ghost tor-add", "+ Refeição", async () => { let n = "Nova refeição", i = 2; while (f.meals.some(m => m.name === n)) n = "Nova refeição " + i++; const x = {id: uid(), name: n, options: []}; try { await change(() => f.meals.push(x), () => f.meals.splice(f.meals.indexOf(x), 1)); } catch (e) { fail(e); } }));

  end.append(saveBox());
  const link = el("section", "tr-card tor-link"); link.append(el("h3", "", "Link para enviar"), el("p", "tor-url", f.url), btn("tr-primary", "Copiar link", () => copy(f.url, "Link copiado.")));
  const see = el("a", "tr-ghost", "Ver como a equipa vê"); see.href = f.url; see.target = "_blank"; see.rel = "noopener"; link.append(see, el("p", "tr-muted", "Abre sem conta nem palavra-passe e deixa de aceitar respostas à hora de fecho."));
  const who = el("section", "tr-card tor-checks"); who.append(el("h3", "", "Quem recebe"));
  const check = (host, label, on, fn, count) => { const l = el("label", "tor-check"), c = el("input"); c.type = "checkbox"; c.checked = on; c.addEventListener("change", () => { fn(c.checked); save(); }); l.append(c, el("span", "", label)); if (count != null) l.append(el("span", "tr-muted", count)); host.append(l); };
  for (const d of O.list.divisions) check(who, d.name, !f.off.includes(d.id), on => { f.off = on ? f.off.filter(x => x !== d.id) : [...f.off, d.id]; }, d.people.length);
  const rules = el("section", "tr-card tor-checks"); rules.append(el("h3", "", "No formulário"));
  check(rules, "Mostrar alergénios", f.allergens, on => { f.allergens = on; }); check(rules, "Mostrar informação nutricional", f.nutrition !== false, on => { f.nutrition = on; }); check(rules, "Campo de notas para a cozinha", f.notes, on => { f.notes = on; }); check(rules, "Pedir um extra ao acaso por quem não responder", f.random, on => { f.random = on; });
  const del = btn("tr-ghost is-danger", "Apagar formulário", async () => { if (!confirm("Apagar «" + f.title + "» e as suas " + plural(O.view.rows.length, "resposta", "respostas") + "? Não dá para recuperar.")) return; try { clearTimeout(saveTimer); saveTimer = null; await api("/" + O.id, "DELETE"); O.id = null; await load(); rerender(); K().say("Formulário apagado."); } catch (e) { fail(e); } });
  side.append(link, who, rules, del); grid.append(main, side); body.append(grid);
 }
 const shrink = file => new Promise((resolve, reject) => {
  const url = URL.createObjectURL(file), img = new Image();
  img.onload = () => { try { const k = Math.min(1, 1400 / Math.max(img.naturalWidth, img.naturalHeight)), cv = document.createElement("canvas"); cv.width = Math.max(1, Math.round(img.naturalWidth * k)); cv.height = Math.max(1, Math.round(img.naturalHeight * k)); const x = cv.getContext("2d"); x.fillStyle = "#fff"; x.fillRect(0, 0, cv.width, cv.height); x.drawImage(img, 0, 0, cv.width, cv.height); resolve(cv.toDataURL("image/jpeg", .88).split(",")[1]); } catch (e) { reject(Error("invalid_order_image")); } finally { URL.revokeObjectURL(url); } };
  img.onerror = () => { URL.revokeObjectURL(url); reject(Error("invalid_order_image")); }; img.src = url;
 });
 function optionDialog(m, o) {
  const ui = K().dialog("Editar prato"), prev = el("div", "tor-prev"); prev.append(photo(o, "tor-photo")); ui.fields.append(prev);
  const file = K().field(ui.fields, "Fotografia", K().input("file", null, {accept: "image/png,image/jpeg,image/webp"})); let url = null;
  file.addEventListener("change", () => { const x = file.files[0]; if (!x) return; if (url) URL.revokeObjectURL(url); url = URL.createObjectURL(x); const i = el("img", "tor-photo"); i.alt = ""; i.src = url; prev.replaceChildren(i); });
  ui.dlg.addEventListener("close", () => { if (url) URL.revokeObjectURL(url); });
  const name = K().field(ui.fields, "Nome", K().input("text", o.name, {maxLength: 300, required: true})), sides = K().field(ui.fields, "Acompanhamentos", K().input("text", o.sides, {maxLength: 300, placeholder: "Ex.: Arroz e brócolos"})), al = K().field(ui.fields, "Alergénios", K().input("text", o.allergens, {maxLength: 300, placeholder: "Ex.: peixe, leite"}));
  K().submitWith(ui, "Guardar", run(async () => {
   if (!name.value.trim()) throw Error("Dá um nome ao prato.");
   // Só fecha depois de o servidor guardar; se recusar, o motivo aparece aqui e nada se perde.
   const old = {...o}, next = {name: name.value.trim(), sides: sides.value.trim(), allergens: al.value.trim()};
   if (file.files[0]) next.image_id = (await api("/images", "POST", {image: await shrink(file.files[0])})).id;
   await change(() => Object.assign(o, next), () => Object.assign(o, old));
   K().say("Prato guardado.");
  }));
 }
 // Opções do formulário: vêm só da biblioteca de refeições desta equipa.
 function pickDialog(m) {
  const kind = /snack|lanche/.test(norm(m.name)) ? "snack" : "marmita", ui = K().dialog("Adicionar a " + m.name), list = el("div", "tor-lib"), find = el("div", "tor-find");
  const q = K().input("search", "", {placeholder: "Procurar refeição"}); q.setAttribute("aria-label", "Procurar refeição"); find.append(q); ui.fields.append(find, list);
  const has = i => m.options.some(x => x.library_id === i.id || norm(x.name) === norm(i.name));
  const add = async (i, b) => {
   const o = fromShelf(i); if (b) b.disabled = true; ui.error.textContent = "";
   try { await change(() => m.options.push(o), () => m.options.splice(m.options.indexOf(o), 1)); K().say("«" + i.name + "» está no formulário."); } catch (e) { ui.error.textContent = msg(e); }
   if (m.options.length >= 10) ui.dlg.close(); else { panelHost(ui.dlg); paint(); }
  };
  const paint = () => {
   const words = norm(q.value).split(/\s+/).filter(Boolean), hit = shelf().filter(i => !has(i) && words.every(w => norm(i.name + " " + i.sides).includes(w))).sort((x, y) => (y.kind === kind) - (x.kind === kind));
   list.replaceChildren(...hit.map(i => { const b = btn("tor-lib-row", "", () => add(i, b)), c = el("span"); c.append(el("strong", "", i.name), el("span", "tr-muted", (i.kind === "snack" ? "Snack" : "Marmita") + (i.nutrition ? " · " + num(i.nutrition.kcal) + " kcal" : ""))); b.append(photo(i, "tor-thumb"), c); return b; }));
   if (!hit.length) list.append(el("p", "tr-muted", !shelf().length ? "A biblioteca desta equipa ainda está vazia. Cria a primeira refeição." : words.length ? "Nenhuma refeição encontrada." : "Todas as refeições da biblioteca já estão aqui."));
  };
  q.addEventListener("input", paint); q.addEventListener("keydown", e => { if (e.key === "Enter") e.preventDefault(); }); paint();
  ui.actions.append(btn("tr-ghost", "Nova refeição", () => { const n = q.value.trim(); ui.dlg.close(); libraryDialog(null, {kind, name: n, then: async i => { const o = fromShelf(i); await change(() => m.options.push(o), () => m.options.splice(m.options.indexOf(o), 1)); }}); }), btn("tr-primary", "Concluir", () => ui.dlg.close())); ui.dlg.showModal();
 }
 // O ecrã volta a desenhar-se ao guardar: a janela aberta tem de continuar no painel.
 function panelHost(dlg) { if (!dlg.isConnected) { K().panel.append(dlg); dlg.removeAttribute("open"); dlg.showModal(); } }

 /* ---------- Refeições (29/12/2026): biblioteca de cada equipa, com valores por porção ---------- */
 const norm = t => t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
 const num = n => Number(n).toLocaleString("pt-PT", {maximumFractionDigits: 1});
 const shelf = () => O.list?.library || [];
 const fromShelf = i => ({id: uid(), library_id: i.id, name: i.name, sides: i.sides, allergens: i.allergens, dish_id: i.dish_id, image_id: i.image_id, nutrition: i.nutrition});
 const FACTS = [["kcal", "Energia", "kcal"], ["protein", "Proteína", "g"], ["carbs", "HC", "g"], ["fat", "Gordura", "g"]];
 function factsRow(n) { const r = el("div", "tor-nut"); for (const [k, label, u] of FACTS) { const c = el("div"); c.append(el("strong", "", num(n[k]) + (u === "g" ? " g" : "")), el("span", "tr-muted", k === "kcal" ? "kcal" : label)); r.append(c); } return r; }
 function renderLibrary(body) {
  const bar = el("div", "tr-toolbar tor-libbar"), seg = el("div", "tr-segment"), q = K().input("search", O.find, {placeholder: "Procurar refeição"}), grid = el("div", "tor-shelf");
  seg.setAttribute("role", "group"); seg.setAttribute("aria-label", "Tipo de refeição");
  for (const [v, l] of [["marmita", "Marmitas"], ["snack", "Snacks"]]) { const b = btn("tr-chip", l, () => { O.kind = v; rerender(); }); b.setAttribute("aria-pressed", String(O.kind === v)); seg.append(b); }
  q.setAttribute("aria-label", "Procurar refeição"); const find = el("div", "tor-find"); find.append(q); bar.append(seg, find);
  if (!shelf().length) {
   const c = el("section", "tr-card tr-empty"), used = O.list.used.length; c.append(el("p", "tr-muted", "Esta equipa ainda não tem refeições. Cria cada uma uma vez, com foto, alergénios e valores por porção, e usa-a em todos os formulários."));
   const acts = el("div", "tor-chips"); acts.append(btn("tr-primary", "Nova refeição", () => libraryDialog(null, {kind: O.kind})));
   if (used) { const b = btn("tr-ghost", used === 1 ? "Trazer o prato já usado" : "Trazer os " + used + " pratos já usados", async () => { b.disabled = true; try { const r = await api("/library/import", "POST", {}); O.list.library = r.library; rerender(); K().say(plural(r.id, "refeição adicionada.", "refeições adicionadas.") + " Falta preencher os valores."); } catch (e) { b.disabled = false; fail(e); } }); acts.append(b); }
   c.append(acts); body.append(c); return;
  }
  const paint = () => {
   const words = norm(q.value).split(/\s+/).filter(Boolean), hit = shelf().filter(i => i.kind === O.kind && words.every(w => norm(i.name + " " + i.sides + " " + i.allergens).includes(w)));
   grid.replaceChildren(...hit.map(i => {
    const b = btn("tr-card tor-item", "", () => libraryDialog(i)), t = el("div", "tor-item-copy"); b.setAttribute("aria-label", "Editar refeição: " + i.name);
    t.append(el("strong", "", i.name)); if (i.sides) t.append(el("span", "tr-muted", i.sides)); t.append(el("span", "tr-muted", contains(i)));
    b.append(photo(i, "tor-item-photo"), t, i.nutrition ? factsRow(i.nutrition) : el("div", "tor-nut is-empty tr-muted", "Sem valores nutricionais")); return b;
   }));
   if (!hit.length) grid.append(el("p", "tr-muted", words.length ? "Nenhuma refeição encontrada." : O.kind === "snack" ? "Ainda não há snacks." : "Ainda não há marmitas."));
  };
  q.addEventListener("input", () => { O.find = q.value; paint(); }); paint(); body.append(bar, grid);
 }
 function libraryDialog(item, preset = {}) {
  const x = item || {kind: preset.kind || "marmita", name: preset.name || "", sides: "", allergens: "", dish_id: null, image_id: null, nutrition: null};
  const ui = K().dialog(item ? "Editar refeição" : "Nova refeição"); ui.dlg.classList.add("tml-wide");
  const top = el("div", "tor-meal-top"), left = el("div", "tor-meal-photo"), right = el("div", "tor-meal-fields"), prev = el("div"); prev.append(photo(x, "tor-photo"));
  const file = K().input("file", null, {accept: "image/png,image/jpeg,image/webp"}); let url = null;
  left.append(prev); K().field(left, "Fotografia", file);
  file.addEventListener("change", () => { const f = file.files[0]; if (!f) return; if (url) URL.revokeObjectURL(url); url = URL.createObjectURL(f); const i = el("img", "tor-photo"); i.alt = ""; i.src = url; prev.replaceChildren(i); });
  ui.dlg.addEventListener("close", () => { if (url) URL.revokeObjectURL(url); });
  const name = K().field(right, "Nome", K().input("text", x.name, {maxLength: 300, required: true})), kind = K().field(right, "Tipo", K().select([["marmita", "Marmita"], ["snack", "Snack"]], x.kind));
  const sides = K().field(right, "Acompanhamento", K().input("text", x.sides, {maxLength: 300, placeholder: "Ex.: Brócolos e cenoura"})), al = K().field(right, "Alergénios", K().input("text", x.allergens, {maxLength: 300, placeholder: "Ex.: peixe, leite"}));
  top.append(left, right);
  const facts = el("div", "tor-facts4"), hint = el("p", "tr-muted tor-hint"), inputs = {}; hint.setAttribute("role", "status");
  for (const [k, label, u] of FACTS) { inputs[k] = K().field(facts, label + " (" + u + ")", K().input("text", x.nutrition ? String(x.nutrition[k]).replace(".", ",") : "", {maxLength: 7})); inputs[k].inputMode = "decimal"; }
  const val = k => { const t = inputs[k].value.trim().replace(",", "."); return t === "" ? null : Number(t); };
  // Energia calculada pelos macros (4, 4 e 9 kcal por grama), para apanhar enganos.
  const check = () => {
   const [e, p, c, f] = FACTS.map(([k]) => val(k)); hint.classList.remove("is-bad");
   if ([p, c, f].some(v => v === null || Number.isNaN(v))) { hint.textContent = "Porção standard. Sem valores, o jogador não vê esta informação."; return; }
   const sum = Math.round(p * 4 + c * 4 + f * 9), off = e !== null && Math.abs(sum - e) > Math.max(30, sum * .1);
   hint.textContent = "Pelos macros dá cerca de " + num(sum) + " kcal." + (off ? " Confirma os valores." : ""); hint.classList.toggle("is-bad", off);
  };
  for (const k in inputs) inputs[k].addEventListener("input", check); check();
  ui.fields.append(top, el("h4", "tor-h4", "Por porção"), facts, hint);
  const settle = async r => { O.list.library = r.library; if (O.id) { const id = O.id, v = await api("/" + id); if (O.id === id) O.view = v; } };
  const del = item && btn("tr-ghost is-danger", "Apagar", async () => { if (!confirm("Apagar «" + item.name + "» da biblioteca? Os formulários que já a têm não mudam.")) return; try { await settled(); await settle(await api("/library/" + item.id, "DELETE")); ui.dlg.close(); rerender(); K().say("Refeição apagada."); } catch (e) { ui.error.textContent = msg(e); } });
  K().submitWith(ui, "Guardar", run(async () => {
   if (!name.value.trim()) throw Error("Dá um nome à refeição.");
   const n = {}; for (const [k] of FACTS) { n[k] = val(k); if (Number.isNaN(n[k])) throw Error("invalid_order_nutrition"); }
   await settled();
   const next = {kind: kind.value, name: name.value, sides: sides.value, allergens: al.value, dish_id: x.dish_id, image_id: x.image_id, nutrition: n};
   if (file.files[0]) x.image_id = next.image_id = (await api("/images", "POST", {image: await shrink(file.files[0])})).id;
   const r = await api("/library" + (item ? "/" + item.id : ""), item ? "PUT" : "POST", next);
   if (preset.then) { O.list.library = r.library; await preset.then(r.library.find(i => i.id === r.id)); } else { await settle(r); O.kind = kind.value; }
   rerender(); K().say(item ? "Refeição guardada." : "Refeição criada.");
  }), del || undefined);
 }

 /* ---------- Divisões ---------- */
 const GRIP = '<svg viewBox="0 0 24 24" width="16" height="16" fill="currentColor" aria-hidden="true"><circle cx="9" cy="6" r="1.6"/><circle cx="15" cy="6" r="1.6"/><circle cx="9" cy="12" r="1.6"/><circle cx="15" cy="12" r="1.6"/><circle cx="9" cy="18" r="1.6"/><circle cx="15" cy="18" r="1.6"/></svg>';
 const setDivs = r => { O.list.divisions = r.divisions; if (!r.divisions.some(d => d.id === O.div)) O.div = r.divisions[0].id; rerender(); };
 function renderDivisions(body) {
  const divs = O.list.divisions, d = divs.find(x => x.id === O.div) || divs[0], grid = el("div", "tor-divgrid"), left = el("section", "tr-card tor-divlist"), rows = el("div", "tor-divrows");
  const reorder = (from, to) => { if (to < 0 || to >= divs.length || from === to) return; const [x] = divs.splice(from, 1); divs.splice(to, 0, x); rerender(); api("/divisions", "PUT", {ids: divs.map(v => v.id)}).then(setDivs).catch(fail); };
  divs.forEach((x, i) => {
   const r = el("div", "tor-divrow" + (x === d ? " is-on" : "")), g = btn("tml-grip", ""); g.innerHTML = GRIP; g.setAttribute("aria-label", "Mudar a ordem de " + x.name + " (arrastar, ou setas ↑ ↓ do teclado)"); g.title = "Arrastar para mudar a ordem";
   g.addEventListener("keydown", e => { if (e.key !== "ArrowUp" && e.key !== "ArrowDown") return; e.preventDefault(); const to = i + (e.key === "ArrowUp" ? -1 : 1); reorder(i, to); K().app.querySelectorAll(".tor-divrow .tml-grip")[to]?.focus(); });
   g.addEventListener("pointerdown", e => {
    if (e.button > 0) return; e.preventDefault(); r.classList.add("is-dragging");
    const items = () => [...rows.children], move = ev => { for (const o of items()) { if (o === r) continue; const b = o.getBoundingClientRect(), mid = b.top + b.height / 2, after = r.compareDocumentPosition(o) & Node.DOCUMENT_POSITION_FOLLOWING; if (after && ev.clientY > mid) { o.after(r); return; } if (!after && ev.clientY < mid) { o.before(r); return; } } };
    const up = () => { window.removeEventListener("pointermove", move); window.removeEventListener("pointerup", up); window.removeEventListener("pointercancel", up); r.classList.remove("is-dragging"); reorder(i, items().indexOf(r)); };
    window.addEventListener("pointermove", move); window.addEventListener("pointerup", up); window.addEventListener("pointercancel", up);
   });
   const b = btn("tor-divname", x.name, () => { O.div = x.id; rerender(); }); b.setAttribute("aria-pressed", String(x === d)); r.append(g, b, el("span", "tr-muted", plural(x.people.length, "pessoa", "pessoas"))); rows.append(r);
  });
  left.append(rows, btn("tr-ghost", "+ Nova divisão", () => { const ui = K().dialog("Nova divisão"), n = K().field(ui.fields, "Nome", K().input("text", "", {maxLength: 60, required: true, placeholder: "Ex.: Formação"})); K().submitWith(ui, "Criar", run(async () => { const r = await api("/divisions", "POST", {name: n.value}); O.div = r.id; setDivs(r); })); }));
  const right = el("section", "tr-card tor-divdetail"), h = el("div", "tr-field-row"), name = K().field(h, "Nome da divisão", K().input("text", d.name, {maxLength: 60})); right.append(h);
  name.addEventListener("change", () => api("/divisions/" + d.id, "PUT", {name: name.value}).then(setDivs).catch(e => { name.value = d.name; fail(e); }));
  if (!d.squad && !d.people.length) h.append(btn("tr-ghost is-danger tor-divdel", "Apagar divisão", () => api("/divisions/" + d.id, "DELETE").then(setDivs).catch(fail)));
  right.append(el("p", "tr-muted", d.squad ? "Os jogadores vêm do Plantel: quem entra ou sai é atualizado aqui." : d.people.length ? "Cada refeição desta divisão sai identificada com o nome da pessoa." : "Ainda não tem pessoas."));
  const chips = el("div", "tor-chips");
  for (const p of d.people) { const c = el("span", "tor-chip"); c.append(el("span", "", p.name)); if (!d.squad) c.append(K().moreMenu("Ações de " + p.name, [["Mudar nome ou divisão", () => personDialog(p, d)], ["Retirar", () => { if (confirm("Retirar " + p.name + " de " + d.name + "?")) api("/people/" + p.id, "DELETE").then(setDivs).catch(fail); }, true]])); chips.append(c); }
  right.append(chips);
  if (!d.squad) {
   const f = el("form", "tor-newperson"), i = K().input("text", "", {maxLength: 80, placeholder: "Nome da pessoa"}), go = el("button", "tr-primary", "Adicionar"); i.setAttribute("aria-label", "Nome da pessoa"); go.type = "submit"; f.append(i, go);
   f.addEventListener("submit", async e => { e.preventDefault(); if (!i.value.trim()) return i.focus(); go.disabled = true; try { setDivs(await api("/divisions/" + d.id + "/people", "POST", {name: i.value})); K().app.querySelector(".tor-newperson input")?.focus(); } catch (x) { fail(x); go.disabled = false; } }); right.append(f);
  }
  grid.append(left, right); body.append(grid);
 }
 function personDialog(p, d) {
  const ui = K().dialog("Editar pessoa"), n = K().field(ui.fields, "Nome", K().input("text", p.name, {maxLength: 80, required: true})), s = K().field(ui.fields, "Divisão", K().select(O.list.divisions.filter(x => !x.squad).map(x => [x.id, x.name]), d.id));
  K().submitWith(ui, "Guardar", run(async () => setDivs(await api("/people/" + p.id, "PUT", {name: n.value, division_id: s.value}))));
 }

 /* ---------- relatório para o catering e etiquetas (A4) ---------- */
 async function reportFlow(next) {
  try { const v = await api("/" + O.id); O.view = v; rerender(); } catch (e) { return fail(e); }
  const n = missing().length; if (!O.view.form.closed && n) {
   const ui = K().dialog(n === 1 ? "Falta 1 resposta" : "Faltam " + n + " respostas");
   ui.fields.append(el("p", "tr-muted", O.view.form.random ? "Se fechares agora, o link deixa de aceitar respostas e entra uma refeição extra ao acaso por cada pessoa em falta." : "Se fechares agora, o link deixa de aceitar respostas e quem falta fica fora da encomenda."));
   ui.actions.append(btn("tr-ghost", "Gerar só com as respostas", () => { ui.dlg.close(); next(); }), btn("tr-primary", "Fechar e gerar", async () => { try { const v = await api("/" + O.id + "/close", "POST"); ui.dlg.close(); setView(v); next(); } catch (e) { ui.error.textContent = msg(e); } }));
   ui.dlg.showModal(); return;
  }
  if (!O.view.rows.length) return K().say("Esta encomenda ainda não tem pedidos.", true);
  next();
 }
 // Email para o catering (31/12/2026). Um link de email não leva anexos: no telemóvel e no Mac usa-se a
 // folha de partilha; no resto, um rascunho (.eml) que abre na aplicação de email do computador.
 async function mailDialog() {
  const id = O.id, path = "/api/v2/team-reports/" + encodeURIComponent(K().S.team) + "/orders/" + id;
  let info; try { info = await api("/" + id + "/email"); } catch (e) { return fail(e); }
  const ui = K().dialog("Gerar email"), box = el("div", "tor-mail"), subj = el("div", "tor-mail-row"), text = el("p", "tor-mail-text", info.body), att = el("div", "tor-mail-row"), hint = el("p", "tr-muted tor-hint");
  const say = el("span"); say.append(el("span", "tr-muted", "Assunto"), el("strong", "", info.subject)); subj.append(say, btn("tr-link", "Copiar", () => copy(info.subject, "Assunto copiado.")));
  const file = el("span"); file.append(el("span", "tr-muted", "Anexo"), el("strong", "", info.filename)); att.append(file); box.append(subj, text, att); hint.setAttribute("role", "status"); ui.fields.append(box, hint);
  const go = btn("tr-primary", "Abrir no email", () => {}), plain = btn("tr-ghost", "Abrir sem anexo", () => { location.href = "mailto:?subject=" + encodeURIComponent(info.subject) + "&body=" + encodeURIComponent(info.body.replace(/\n/g, "\r\n")); });
  const sheetOk = /iPhone|iPad|Android|Macintosh/.test(navigator.userAgent) && !!navigator.canShare;
  const get = async kind => { const r = await fetch(path + "/" + kind, {credentials: "same-origin"}); if (!r.ok) throw Error("load"); return r.blob(); };
  const save = (blob, name) => { const a = el("a"), u = URL.createObjectURL(blob); a.href = u; a.download = name; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(u), 60000); };
  go.disabled = true; hint.textContent = "A preparar o PDF…"; ui.actions.append(plain, go); ui.dlg.showModal();
  try {
   let pdf = null; if (sheetOk) { pdf = new File([await get("pdf")], info.filename, {type: "application/pdf"}); if (!navigator.canShare({files: [pdf]})) pdf = null; }
   if (pdf) {
    hint.textContent = "Escolhe a tua aplicação de email na lista. O PDF já vai anexado.";
    go.onclick = async () => { try { await navigator.share({files: [pdf], title: info.subject, text: info.body}); } catch (e) { if (e.name !== "AbortError") ui.error.textContent = "Não foi possível abrir a partilha. Tenta outra vez."; } };
   } else {
    const mail = await get("eml"); hint.textContent = "Descarrega um rascunho com o PDF anexado. Abre esse ficheiro e ele aparece na tua aplicação de email, pronto a enviar.";
    go.onclick = () => { save(mail, info.filename.replace(/pdf$/, "eml")); hint.textContent = "Rascunho descarregado. Abre o ficheiro para o veres na tua aplicação de email."; };
   }
   go.disabled = false;
  } catch (e) { hint.textContent = ""; ui.error.textContent = "Não foi possível preparar o PDF. Fecha e tenta outra vez."; }
 }
 const usedMeals = () => meals().filter(m => O.view.rows.some(r => r.choices[m.id]));
 const sorted = name => O.view.rows.filter(r => r.division === name).sort((a, b) => a.unnamed - b.unnamed || (a.unnamed ? 0 : a.name.localeCompare(b.name, "pt-PT")));
 const mealName = (m, n) => { const w = m.name.toLocaleLowerCase("pt-PT"); return n + " " + w + (n !== 1 && /[aeiouáéãõkt]$/.test(w) && !/ /.test(w) ? "s" : n !== 1 && /[rz]$/.test(w) ? "es" : ""); };
 const teamLine = () => K().teamTitle();
 function sheet(cls) { const p = el("div", "tml-page tor-page" + (cls ? " " + cls : "")); p.body = el("div", "tor-pbody"); p.append(p.body); return p; }
 const cell = (tr, tag, cls, text) => { const c = el(tag, cls); if (text instanceof Node) c.append(text); else c.textContent = text; tr.append(c); return c; };
 function matrix(m, divs) {
  const box = el("div", "tor-matrix"), t = el("table"), head = el("tr"), rows = O.view.rows.filter(r => r.choices[m.id]), opts = m.options; box.append(el("h4", "", mealName(m, rows.length)), t);
  const th = el("thead"), tb = el("tbody"), tf = el("tfoot"); cell(head, "th", "tor-c0", ""); for (const o of opts) { const c = cell(head, "th", "c", photo(o, "tor-pphoto")); c.append(el("span", "", o.name)); } cell(head, "th", "c tor-ct", "Total"); th.append(head);
  const line = (host, label, list) => { const tr = el("tr"); cell(tr, "th", "", label); for (const o of opts) { const n = list.filter(r => r.choices[m.id] === o.id).length; cell(tr, "td", "c", n || (host === tf ? "0" : "")); } cell(tr, "td", "c tot", list.length); host.append(tr); };
  for (const d of divs) { const l = rows.filter(r => r.division === d); if (l.length) line(tb, d, l); } line(tf, "Total", rows); t.append(th, tb, tf); return box;
 }
 function reportPages() {
  const v = O.view, f = v.form, divs = divisionOrder([]), ms = usedMeals(), pages = [], probe = el("div", "tor-probe"); document.body.append(probe);
  // O rodapé entra logo ao criar a página: a altura livre para as linhas já o desconta.
  const add = () => { const p = sheet(), ft = el("div", "tor-pfoot"); ft.append(el("span", "", teamLine() + " · Nutrição · " + f.title), el("span", "tor-pno", "1 de 1")); p.append(ft); probe.append(p); pages.push(p); return p; }, over = p => p.body.scrollHeight > p.body.clientHeight + 1; let p = add();
  const push = n => { p.body.append(n); if (over(p) && p.body.children.length > 1) { n.remove(); p = add(); p.body.append(n); } };
  const top = el("div", "tor-ptop"), a = el("div"), b = el("div", "tor-pwhen"); a.append(el("h3", "", "Encomenda de refeições"), el("p", "", teamLine() + " · " + f.title)); b.append(el("strong", "", "Entrega " + dayShort(f.deliver_on) + ", " + f.deliver_time), el("p", "", f.place)); top.append(a, b); p.body.append(top);
  for (const m of ms) push(matrix(m, divs));
  const notes = v.rows.filter(r => r.note), draws = v.rows.filter(r => r.source === "draw").length, tail = el("div", "tor-ptail");
  if (notes.length) { const n = el("div", "tor-pnotes"); n.append(el("strong", "", "Atenção na cozinha. ")); notes.forEach((r, i) => n.append(i ? "; " : "", el("strong", "", r.name), " (" + r.division + "): " + r.note)); tail.append(n); }
  if (draws) tail.append(el("p", "tor-pmuted", plural(draws, "pedido extra é", "pedidos extra são") + " de quem não respondeu, com pratos escolhidos ao acaso."));
  if (tail.children.length) push(tail);
  if (pages.length === 1) p = add();
  for (const d of divs) {
   const list = sorted(d), counts = ms.map(m => mealName(m, list.filter(r => r.choices[m.id]).length)).join(" · ");
   const block = cont => { const box = el("div", "tor-pdiv"), h = el("div", "tor-pdiv-h"), t = el("table"), hr = el("tr"), th = el("thead"), tb = el("tbody"); h.append(el("h4", "", d + (cont ? " (continuação)" : "")), el("span", "", cont ? "" : counts)); cell(hr, "th", "tor-cb", ""); cell(hr, "th", "tor-cn", "Nome"); for (const m of ms) cell(hr, "th", "", m.name); cell(hr, "th", "tor-cx", "Nota"); th.append(hr); t.append(th, tb); box.append(h, t); box.tb = tb; return box; };
   const line = r => { const tr = el("tr"); cell(tr, "td", "", el("i", "tor-box")); cell(tr, "th", "", r.name); for (const m of ms) cell(tr, "td", "", nameOf(m, r) || "—"); cell(tr, "td", "tor-note", r.note); return tr; };
   // A divisão fica inteira numa página; só se parte quando não cabe numa página só dela.
   let box = block(false); box.tb.append(...list.map(line)); push(box);
   if (!over(p)) continue;
   box.tb.replaceChildren();
   for (const [i, r] of list.entries()) { const tr = line(r); box.tb.append(tr); if (i && over(p)) { tr.remove(); p = add(); box = block(true); p.body.append(box); box.tb.append(tr); } }
  }
  pages.forEach((x, i) => { x.querySelector(".tor-pno").textContent = (i + 1) + " de " + pages.length; });
  probe.remove(); return pages;
 }
 function labelPages() {
  const f = O.view.form, items = [];
  for (const m of usedMeals()) for (const d of divisionOrder([])) items.push(...sorted(d).filter(r => r.choices[m.id]).map(r => ({r, m, o: optionOf(m, r.choices[m.id])})).sort((a, b) => a.r.unnamed - b.r.unnamed || (a.r.unnamed ? 0 : m.options.indexOf(a.o) - m.options.indexOf(b.o))));
  const pages = [];
  for (let i = 0; i < items.length; i += 24) {
   const p = el("div", "tml-page tor-page is-labels");
   for (const {r, m, o} of items.slice(i, i + 24)) { const x = el("div", "tor-label"), ft = el("span", "tor-lfoot"); ft.append(el("span", "", m.name + " · " + dmy(f.deliver_on)), el("strong", "", r.note)); x.append(el("strong", "tor-lname" + (r.name.length > 19 ? " is-long" : ""), r.name), el("span", "", r.unnamed ? "Extra · " + contains(o).replace(/^./, c => c.toLowerCase()) : r.division), el("strong", "tor-ldish" + (o.name.length > 70 ? " is-long" : ""), o.name), ft); p.append(x); }
   pages.push(p);
  }
  return pages;
 }
 function preview() {
  const names = {report: "Encomenda_refeicoes", labels: "Etiquetas"}, make = {report: reportPages, labels: labelPages}, ov = el("div", "tml-preview"); let kind = "report";
  const file = () => names[kind] + "_" + (O.view.form.title + "_" + O.view.form.deliver_on).normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^\w-]+/g, "_");
  ov.setAttribute("role", "dialog"); ov.setAttribute("aria-modal", "true"); ov.setAttribute("aria-label", "Pré-visualização da encomenda");
  const bar = el("div", "tml-preview-bar"), seg = el("div", "tor-pseg"), title = el("strong", "", ""), host = el("div", "tml-preview-pages"), close = () => { ov.remove(); document.removeEventListener("keydown", esc); }, esc = e => { if (e.key === "Escape") close(); };
  const paint = () => { host.replaceChildren(...make[kind]()); host.scrollTop = 0; title.textContent = file() + ".pdf"; for (const b of seg.children) b.setAttribute("aria-pressed", String(b.dataset.k === kind)); };
  for (const [k, l] of [["report", "Encomenda"], ["labels", "Etiquetas"]]) { const b = btn("", l, () => { kind = k; paint(); }); b.dataset.k = k; seg.append(b); }
  bar.append(seg, title, btn("tr-ghost", "Fechar", close), btn("tr-primary", "Gerar PDF", () => print([...host.children], file()))); ov.append(bar, host); document.body.append(ov); document.addEventListener("keydown", esc); paint(); seg.firstChild.focus();
 }
 function print(pages, name) {
  document.getElementById("tml-print-sheet")?.remove(); const s = el("div"); s.id = "tml-print-sheet"; for (const p of pages) s.append(p.cloneNode(true)); document.body.append(s);
  const old = document.title; document.title = name; window.addEventListener("afterprint", () => { s.remove(); document.title = old; }, {once: true});
  Promise.all([...s.querySelectorAll("img")].map(i => i.complete ? null : new Promise(r => { i.onload = i.onerror = r; }))).then(() => window.print());
 }

 const summary = () => { if (O.team === K().S.team && O.list && O.sub === "lib") { const n = k => shelf().filter(i => i.kind === k).length; return plural(n("marmita"), "marmita", "marmitas") + " · " + plural(n("snack"), "snack", "snacks"); } if (O.team !== K().S.team || !O.view || O.sub === "divs") return ""; const n = O.view.roster.filter(p => p.answered).length, x = O.view.rows.filter(r => r.source === "extra").length; return n + " de " + O.view.roster.length + " responderam" + (x ? " · " + plural(x, "pedido extra", "pedidos extra") : ""); };
 window.TmTeamOrders = {render, headActions, summary, reset: () => { O.team = null; O.list = null; }};
})();
