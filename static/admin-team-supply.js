/* Equipas · Suplementação (31/12/2026): como aprovado no canvas «Equipas — Suplementação».
   Parte 1: Stock (em embalagens; a saída faz-se ao deitar a embalagem fora) e Encomendas
   (nova, receção por partes). Os suplementos vêm sempre da base geral: não há biblioteca de
   equipa. Usa as ferramentas partilhadas das Equipas (window.TmTeamKit). */
(() => {
 const K = () => window.TmTeamKit;
 const el = (...a) => K().el(...a), btn = (...a) => K().btn(...a);
 const ERR = {invalid_supply_packages: "Quantidade inválida (embalagens inteiras, de 1 a 1000).", invalid_supply_size: "Indica a quantidade de cada embalagem.", invalid_package_size: "Quantidade por embalagem inválida.", invalid_supply_dose: "Dose inválida.",
  invalid_supply_price: "Preço inválido (ex.: 24,50).", incomplete_supply_product: "Preenche a embalagem e o preço de cada produto.", invalid_supply_expiry: "Validade inválida (ex.: 03/2028).", invalid_supply_lot: "O lote é demasiado comprido.",
  invalid_supply_supplier: "O nome do fornecedor é demasiado comprido.", supply_not_enough: "Não há tantas embalagens em stock.", supply_undo_used: "Não dá para anular: parte destas embalagens já saiu do stock.",
  supply_expected_before: "A entrega não pode ser antes da encomenda.", empty_supply_order: "Escolhe pelo menos um produto.", supply_order_received: "Esta encomenda já tem embalagens recebidas. Anula primeiro as entradas nos movimentos.",
  supply_receipt_too_many: "Chegou mais do que foi pedido. Confirma as quantidades.", empty_supply_receipt: "Indica o que chegou.", unknown_supply_move: "Este movimento já não existe.", unknown_supply_order: "Esta encomenda já não existe.",
  unknown_supplement: "Este suplemento já não está na base de dados.", unknown_athlete: "Este jogador já não está na equipa.", invalid_supplement_catalogue: "Confirma o nome e a dose do suplemento.", invalid_date: "Data inválida."};
 const msg = e => ERR[e.message] || K().message(e);
 const fail = e => say(msg(e), true);
 // Nos diálogos o erro aparece junto aos botões, já em português.
 const plain = fn => async () => { try { return await fn(); } catch (e) { throw Error(msg(e)); } };
 const fresh = () => ({ordered_on: K().today(), expected_on: "", supplier: "", lines: {}, find: ""});
 const Y = {team: null, sub: "stock", data: null, order: null, filter: null, adding: false, draft: null, got: {}};
 const base = () => "/" + encodeURIComponent(K().S.team) + "/supply";
 const here = () => K().S.tab === "supply";
 const rerender = () => { if (here()) K().renderTeam(); };
 async function call(path, method, body) {
  const team = K().S.team, d = await K().api(base() + path, method, body);
  if (K().S.team === team) { Y.team = team; Y.data = d; if (!d.orders.some(o => o.id === Y.order)) Y.order = d.orders[0]?.id || null; }
  return d;
 }

 /* ---------- texto ---------- */
 const MANY = {embalagem: "embalagens", saco: "sacos", frasco: "frascos", caixa: "caixas", tubo: "tubos", garrafa: "garrafas"};
 const UNITS = [["g", "Gramas (g)"], ["mg", "Miligramas (mg)"], ["ml", "Mililitros (ml)"], ["cáps.", "Cápsulas"], ["comp.", "Comprimidos"], ["saquetas", "Saquetas"], ["gotas", "Gotas"], ["pastilhas", "Pastilhas"], ["un.", "Unidades"]];
 const packs = (n, p) => n + " " + (Math.abs(n) === 1 ? p.package_kind : MANY[p.package_kind]);
 const plural = (n, one, many) => n + " " + (n === 1 ? one : many);
 const num = v => Number(v).toLocaleString("pt-PT", {maximumFractionDigits: 2});
 const money = cents => (cents / 100).toLocaleString("pt-PT", {style: "currency", currency: "EUR"});
 const dm = iso => iso.slice(8, 10) + "/" + iso.slice(5, 7), dmy = iso => iso.split("-").reverse().join("/");
 const size = p => p.package_size ? p.package_kind + " de " + num(p.package_size) + " " + p.unit : "";
 const fold = s => String(s || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
 const parse = v => { const n = Number(String(v ?? "").trim().replace(",", ".")); return Number.isFinite(n) ? n : 0; };
 const product = id => Y.data.products.find(p => p.id === id);
 const bySupp = sid => Y.data.products.find(p => p.supplement_id === sid);
 const lib = sid => Y.data.library.find(l => l.id === sid);
 // Um suplemento da base geral visto pela equipa: com a embalagem e o preço dela ou, à falta, a embalagem da base geral.
 const card = sid => bySupp(sid) || {supplement_id: sid, name: lib(sid).name, package_kind: lib(sid).package_kind, package_size: lib(sid).package_size, unit: lib(sid).unit || "g", dose: lib(sid).dose, price_cents: null, stock: 0, incoming: 0, used: false};
 const doses = p => p.dose && p.package_size ? Math.floor(p.stock * p.package_size / p.dose) : null;
 const state = p => p.stock <= 0 ? ["Sem stock", "warn"] : p.stock === 1 ? ["Última embalagem", "warn"] : ["Em stock", ""];
 const team = () => Y.data.products.filter(p => p.used);
 const urgent = (a, b) => Math.min(a.stock, 2) - Math.min(b.stock, 2) || a.name.localeCompare(b.name, "pt-PT");
 const total = o => o.lines.reduce((a, l) => a + l.packages * l.price_cents, 0);
 const left = o => o.lines.some(l => l.packages > l.received);

 /* ---------- peças ---------- */
 function stepper(value, onChange, label, {min = 0, max = 1000} = {}) {
  const box = el("span", "tsy-step"), i = el("input"); i.type = "text"; i.inputMode = "numeric"; i.value = value; i.setAttribute("aria-label", label);
  const set = v => { v = Math.max(min, Math.min(max, Math.round(parse(v)))); i.value = v; onChange(v); };
  const less = btn("", "−", () => set(parse(i.value) - 1)), more = btn("", "+", () => set(parse(i.value) + 1));
  less.setAttribute("aria-label", "Menos: " + label); more.setAttribute("aria-label", "Mais: " + label);
  i.addEventListener("change", () => set(i.value)); i.addEventListener("focus", () => i.select());
  box.append(less, i, more); return box;
 }
 // Aviso com «Anular»: fica 8 segundos e não interrompe o que se está a fazer.
 let undoTimer = null;
 const clearUndo = () => { document.querySelectorAll(".tsy-undo").forEach(n => n.remove()); clearTimeout(undoTimer); };
 const say = (t, bad) => { clearUndo(); K().say(t, bad); };
 function undoBar(text, fn) {
  clearUndo(); K().say("");
  const bar = el("div", "tsy-undo"); bar.setAttribute("role", "status"); bar.append(el("span", "", text), btn("", "Anular", async () => { bar.remove(); try { await fn(); rerender(); } catch (e) { fail(e); } }));
  K().panel.append(bar); undoTimer = setTimeout(clearUndo, 8000);
 }
 function field(host, label, node) { return K().field(host, label, node); }
 const row = (...n) => { const r = el("div", "tsy-row"); r.append(...n); return r; };
 function results(list, find, pick, note) {
  const q = fold(find).trim();
  const found = q ? Y.data.library.filter(l => fold(l.name).includes(q)).slice(0, 6) : [];
  list.replaceChildren(...found.map(l => { const b = btn("tsy-hit", "", () => pick(l.id)), t = el("span"); t.append(el("strong", "", l.name), el("span", "tr-muted", note(l))); b.append(t, el("span", "tsy-plus", "+")); return b; }));
  if (q && !found.length) list.append(el("p", "tr-muted tsy-none", "Não existe na base de dados."));
 }

 /* ---------- popups ---------- */
 // Mesmos dados do «Novo suplemento» da base geral; a marca junta-se ao nome, como já é hábito.
 function newSupplement(name, then) {
  const ui = K().dialog("Novo suplemento"), f = ui.fields;
  const n = field(f, "Nome", K().input("text", name || "", {maxLength: 80, required: true})), b = field(f, "Marca", K().input("text", "", {maxLength: 39, required: true}));
  const r1 = row(), dose = field(r1, "Dose habitual", K().input("text", "", {inputMode: "decimal", required: true})), unit = field(r1, "Unidade", K().select(UNITS, "g"));
  const r2 = row(), moment = field(r2, "Momento", K().select([["", "Sem associação"], ["breakfast", "Pequeno-almoço"], ["lunch_or_dinner", "Almoço ou jantar"], ["lunch", "Almoço"], ["dinner", "Jantar"], ["training", "Treino"], ["match", "Jogo"]], "")),
   rule = field(r2, "Frequência", K().select([["daily", "Todos os dias"], ["training", "Dias de treino"], ["match", "MD"], ["md-1", "MD-1"], ["md+1", "MD+1"]], "daily"));
  const pk = row(), r3 = row(), kind = field(pk, "Tipo de embalagem", K().select(Object.keys(MANY).map(k => [k, k[0].toUpperCase() + k.slice(1)]), "embalagem")), pack = field(r3, "Quantidade por embalagem", K().input("text", "", {inputMode: "decimal", placeholder: "Opcional"})), packUnit = field(r3, "Unidade", K().select(UNITS, "g"));
  f.append(r1, pk, r3, r2);
  const timing = field(f, "Momento ou condição (opcional)", K().input("text", "", {maxLength: 240, placeholder: "Ex.: 2 h antes do jogo"}));
  f.append(el("p", "tr-muted tsy-hint", "Fica na base de dados geral, disponível para todas as equipas."));
  K().submitWith(ui, "Guardar suplemento", plain(async () => {
   const full = (n.value.trim() + " " + b.value.trim()).trim(), amount = parse(dose.value);
   if (!n.value.trim() || !b.value.trim() || amount <= 0) throw Error("Preenche o nome, a marca e a dose habitual.");
   if (Y.data.library.some(l => fold(l.name) === fold(full))) throw Error("Este suplemento já existe na base de dados.");
   const one = amount === 1, units = {"cáps.": one ? "cápsula" : "cápsulas", "comp.": one ? "comprimido" : "comprimidos", saquetas: one ? "saqueta" : "saquetas", gotas: one ? "gota" : "gotas", pastilhas: one ? "pastilha" : "pastilhas", "un.": one ? "unidade" : "unidades"};
   const made = await request("/api/v2/supplement-library", {method: "POST", body: JSON.stringify({name: full, dose: num(amount) + " " + (units[unit.value] || unit.value), moment: moment.value, rule: rule.value, timing_text: timing.value.trim(), note: "", package_kind: kind.value, package_size: pack.value.trim(), package_unit: packUnit.value})});
   await call(""); then(made.id);
  }));
 }
 function packDialog(sid, then, {price = true} = {}) {
  const p = card(sid), ui = K().dialog("Embalagem" + (price ? " e preço" : "")), f = ui.fields;
  f.append(el("p", "tr-muted tsy-hint", p.name));
  const r1 = row(), kind = field(r1, "Embalagem", K().select(Object.keys(MANY).map(k => [k, k[0].toUpperCase() + k.slice(1)]), p.package_kind)), unit = field(r1, "Unidade", K().select(UNITS, p.unit));
  const r2 = row(), amount = field(r2, "Quantidade por embalagem", K().input("text", p.package_size ? num(p.package_size).replace(/\s/g, "") : "", {inputMode: "decimal", required: true})), dose = field(r2, "Dose habitual", K().input("text", p.dose ? num(p.dose) : "", {inputMode: "decimal"}));
  f.append(r1, r2);
  const cost = price ? field(f, "Preço por embalagem, com IVA (€)", K().input("text", p.price_cents ? num(p.price_cents / 100).replace(/\s/g, "") : "", {inputMode: "decimal", required: true})) : null;
  K().submitWith(ui, "Guardar", plain(async () => {
   await call("/products/" + encodeURIComponent(sid), "PUT", {package_kind: kind.value, unit: unit.value, package_size: amount.value, dose: dose.value, ...(cost ? {price: cost.value} : {})});
   then?.(); rerender();
  }));
 }
 function exitDialog(p) {
  const have = team().filter(x => x.stock > 0); if (!have.length) return say("Não há embalagens em stock.", true);
  const ui = K().dialog("Outra saída"), f = ui.fields; let n = 1;
  const who = field(f, "Produto", K().select(have.map(x => [x.id, x.name + " · " + packs(x.stock, x)]), p?.id || have[0].id));
  const reason = field(f, "Motivo", K().select(["Fora de validade", "Entregue a jogador", "Embalagem vazia", "Acerto de contagem"].map(x => [x, x]), "Fora de validade"));
  const athlete = field(f, "Jogador", K().select([["", "Escolher"], ...K().members.filter(m => !m.ended_on).map(m => [m.athlete_id, m.name])], ""));
  const box = athlete.closest(".tr-field"), show = () => { box.hidden = reason.value !== "Entregue a jogador"; }; reason.addEventListener("change", show); show();
  const q = el("div", "tr-field"); q.append(el("span", "tr-muted", "Embalagens"), stepper(1, v => { n = v; }, "Embalagens", {min: 1})); f.append(q);
  K().submitWith(ui, "Dar saída", plain(async () => { await call("/exits", "POST", {product_id: who.value, packages: n, reason: reason.value, athlete_id: box.hidden ? null : athlete.value || null}); say("Saída registada."); rerender(); }));
 }
 function orderDialog(o) {
  const ui = K().dialog("Editar encomenda"), f = ui.fields, r = row();
  const a = field(r, "Data da encomenda", K().input("date", o.ordered_on, {required: true})), b = field(r, "Entrega prevista", K().input("date", o.expected_on || "")); f.append(r);
  const s = field(f, "Fornecedor", supplierInput(o.supplier));
  K().submitWith(ui, "Guardar", plain(async () => { await call("/orders/" + o.id, "PUT", {ordered_on: a.value, expected_on: b.value, supplier: s.value}); rerender(); }));
 }
 function supplierInput(value) {
  const i = K().input("text", value || "", {maxLength: 80, placeholder: "Opcional"}); i.setAttribute("list", "tsy-suppliers");
  let d = document.getElementById("tsy-suppliers"); if (!d) { d = el("datalist"); d.id = "tsy-suppliers"; K().panel.append(d); }
  d.replaceChildren(...Y.data.suppliers.map(s => { const o = el("option"); o.value = s; return o; })); return i;
 }

 /* ---------- cabeçalho ---------- */
 const ready = () => Y.data && Y.team === K().S.team;
 function summary() {
  if (!ready()) return "";
  if (Y.sub === "new") return "O que a equipa já usa aparece primeiro";
  if (Y.sub === "orders") { const n = Y.data.orders.filter(left).length; return n ? plural(n, "encomenda por receber", "encomendas por receber") : "Nada por receber"; }
  const none = team().filter(p => p.stock <= 0).length, last = team().filter(p => p.stock === 1).length;
  if (!team().length) return "Ainda sem produtos";
  return [none ? plural(none, "produto sem stock", "produtos sem stock") : "", last ? plural(last, "na última embalagem", "na última embalagem") : ""].filter(Boolean).join(" · ") || "Tudo com mais de uma embalagem";
 }
 function headActions() {
  if (!ready()) return [];
  if (Y.sub === "new") return [btn("tr-ghost", "Cancelar", () => { Y.sub = "orders"; rerender(); })];
  const make = K().actBtn("primary", "plus", "Nova encomenda", () => startOrder());
  return Y.sub === "stock" ? [K().actBtn("secondary", "plus", "Adicionar ao stock", () => { Y.adding = {find: ""}; rerender(); K().panel.querySelector(".tsy-add input")?.focus(); }), make] : [make];
 }
 function startOrder(sid) {
  if (!Y.draft) Y.draft = fresh();
  Y.sub = "new"; Y.adding = false; clearUndo(); rerender();
  if (sid) setLine(sid, Math.max(1, Y.draft.lines[sid] || 0));
 }

 /* ---------- Stock ---------- */
 let busy = false;
 async function throwAway(p) {
  if (busy) return; busy = true;
  try { const d = await call("/exits", "POST", {product_id: p.id}); rerender(); undoBar("Saiu 1 " + p.package_kind + " de " + p.name + ".", () => call("/moves/" + d.id, "DELETE")); }
  catch (e) { fail(e); } finally { busy = false; }
 }
 function renderStock(body) {
  if (Y.adding) body.append(addCard());
  const items = team().sort(urgent);
  if (!items.length) {
   if (!Y.adding) { const c = el("section", "tr-card tr-empty"); c.append(el("p", "tr-muted", "Os produtos aparecem aqui quando dás entrada de uma encomenda. Se já têm embalagens no armário, começa por «Adicionar ao stock».")); body.append(c); }
   return;
  }
  const cardBox = el("section", "tr-card tsy-stock"); cardBox.setAttribute("aria-label", "Stock");
  const cols = [
   {key: "name", label: "Produto", sort: p => p.name},
   {key: "stock", label: "Em stock", cls: "num", sort: p => p.stock, text: p => packs(p.stock, p)},
   {key: "doses", label: "Doses, até", cls: "num", sort: doses, text: p => doses(p) == null ? "—" : num(doses(p))},
   {key: "state", label: "Estado", sort: p => Math.min(p.stock, 2), text: p => state(p)[0]},
   {key: "in", label: "A chegar", sort: p => p.incoming_on || (p.incoming ? "9999" : null), text: p => p.incoming ? packs(p.incoming, p) : "—"},
   {key: "exp", label: "Validade", sort: p => p.expires_on || null, text: p => p.expires_on ? p.expires_on.split("-").reverse().join("/") : "—"}];
  cardBox.append(K().smartTable("supply", cols, items, p => {
   const name = btn("tr-link tsy-name", "", () => { Y.filter = Y.filter === p.id ? null : p.id; rerender(); }); name.append(p.name, el("span", "tr-muted", size(p))); name.setAttribute("aria-pressed", String(Y.filter === p.id));
   const acts = el("div", "tr-row-actions");
   if (p.stock <= 1 && !p.incoming) acts.append(btn("tr-link tsy-buy", "Encomendar", () => startOrder(p.supplement_id)));
   const out = btn("tr-ghost tr-small", "Dar saída", () => throwAway(p)); out.disabled = p.stock <= 0; out.title = "Uma embalagem deitada fora"; out.setAttribute("aria-label", "Dar saída de 1 " + p.package_kind + " de " + p.name);
   acts.append(out, K().moreMenu("Ações de " + p.name, [["Encomendar", () => startOrder(p.supplement_id)], ["Embalagem, dose e preço", () => packDialog(p.supplement_id, null, {price: true})], ["Outra saída", () => exitDialog(p.stock > 0 ? p : null)]]));
   const [t, k] = state(p);
   return {cells: [name, packs(p.stock, p), doses(p) == null ? "—" : num(doses(p)), K().pill(t, k), p.incoming ? packs(p.incoming, p) + (p.incoming_on ? " · " + dm(p.incoming_on) : "") : "—", p.expires_on ? p.expires_on.split("-").reverse().join("/") : "—", acts]};
  }, {extra: [["", ""]], cls: "tsy-table"}));
  body.append(cardBox, movesCard());
 }
 function addCard() {
  const a = Y.adding, c = el("section", "tr-card tsy-add tsy-in"); c.setAttribute("aria-label", "Adicionar ao stock");
  const head = el("div", "tsy-head"); head.append(el("h3", "", "Adicionar ao stock"), el("p", "tr-muted tsy-hint", "Para o que não veio de uma encomenda.")); c.append(head);
  const acts = el("div", "tr-actions"), cancel = btn("tr-ghost", "Cancelar", () => { Y.adding = false; rerender(); });
  const make = btn("tr-ghost", "Novo suplemento", () => newSupplement(a.find, sid => { Y.adding = {find: "", sid}; rerender(); }));
  if (!a.sid) {
   const q = el("input", "tr-search tsy-find"), list = el("div", "tsy-hits"); q.type = "search"; q.placeholder = "Pesquisar por suplemento ou marca"; q.setAttribute("aria-label", q.placeholder); q.value = a.find;
   const draw = () => results(list, a.find, sid => { Y.adding = {find: a.find, sid}; rerender(); }, l => [size(card(l.id)), l.dose_text].filter(Boolean).join(" · "));
   q.addEventListener("input", () => { a.find = q.value; draw(); }); draw(); acts.append(cancel, make); c.append(q, list, acts); return c;
  }
  const p = card(a.sid), grid = el("div", "tsy-grid"); let n = a.n || 1;
  const pick = btn("tr-input tsy-picked", p.name, () => { Y.adding = {find: a.find}; rerender(); }); pick.title = "Escolher outro"; field(grid, "Suplemento", pick);
  const q = el("div", "tr-field"); q.append(el("span", "tr-muted", "Embalagens"), stepper(n, v => { n = a.n = v; }, "Embalagens", {min: 1})); grid.append(q);
  const need = !p.package_size; let kind, amount, unit;
  if (need) { kind = field(grid, "Tipo de embalagem", K().select(Object.keys(MANY).map(k => [k, k[0].toUpperCase() + k.slice(1)]), p.package_kind)); amount = field(grid, "Quantidade por embalagem", K().input("text", "", {inputMode: "decimal"})); unit = field(grid, "Unidade", K().select(UNITS, p.unit)); }
  const exp = field(grid, "Validade", K().input("text", "", {placeholder: "mm/aaaa", inputMode: "numeric"})), why = field(grid, "Origem", K().select(["Já tínhamos", "Oferta ou amostra", "Compra sem encomenda", "Acerto de contagem"].map(x => [x, x]), "Já tínhamos"));
  const err = el("p", "tr-error"); err.setAttribute("role", "status");
  const ok = btn("tr-primary", "Adicionar ao stock", async () => {
   ok.disabled = true; err.textContent = "";
   try { const d = await call("/stock", "POST", {supplement_id: a.sid, packages: n, expires_on: exp.value, reason: why.value, ...(need ? {package_kind: kind.value, package_size: amount.value, unit: unit.value} : {})}); Y.adding = false; rerender(); undoBar("Entrada feita: " + packs(n, bySupp(a.sid)) + " de " + p.name + ".", () => call("/moves/" + d.id, "DELETE")); }
   catch (e) { err.textContent = msg(e); ok.disabled = false; }
  });
  acts.append(ok, cancel); c.append(grid, err, acts); return c;
 }
 function movesCard() {
  const c = el("section", "tr-card tsy-moves"), f = product(Y.filter), all = Y.data.moves.filter(m => !f || m.product_id === f.id), shown = Y.allMoves ? all : all.slice(0, 8);
  const head = el("div", "tr-card-head"); head.append(el("h3", "", f ? "Movimentos de " + f.name : "Últimos movimentos"));
  const tools = el("div", "tsy-tools"); if (f) tools.append(btn("tr-link tsy-buy", "Ver todos os produtos", () => { Y.filter = null; rerender(); })); tools.append(btn("tr-link tsy-buy", "Outra saída", () => exitDialog(f?.stock > 0 ? f : null))); head.append(tools); c.append(head);
  if (!all.length) c.append(el("p", "tr-muted", "Ainda não há movimentos."));
  for (const m of shown) {
   const p = product(m.product_id), r = el("div", "tsy-move"), t = el("span", "tsy-move-copy");
   const why = m.reason === "Encomenda" ? "Encomenda de " + dm(m.order_on) : m.reason + (m.athlete ? " · " + m.athlete : "");
   t.append(el("strong", "", p.name), el("span", "tr-muted", [why, m.lot ? "lote " + m.lot : "", m.expires_on ? "validade " + m.expires_on.split("-").reverse().join("/") : ""].filter(Boolean).join(" · ")));
   r.append(el("span", "tr-muted tsy-date", dm(m.moved_on)), t, el("strong", "tsy-qty" + (m.packages > 0 ? " is-in" : ""), (m.packages > 0 ? "+" : "−") + packs(Math.abs(m.packages), p)),
    K().moreMenu("Ações do movimento de " + p.name, [["Anular", async () => { if (!confirm("Anular este movimento?" + (m.reason === "Encomenda" ? " As embalagens voltam a ficar por receber." : ""))) return; try { await call("/moves/" + m.id, "DELETE"); rerender(); } catch (e) { fail(e); } }, true]]));
   c.append(r);
  }
  if (all.length > 8) c.append(btn("tr-link tsy-buy tsy-more", Y.allMoves ? "Ver menos" : "Ver mais", () => { Y.allMoves = !Y.allMoves; rerender(); }));
  return c;
 }

 /* ---------- Encomendas ---------- */
 const status = o => !left(o) ? ["Recebida", "ok"] : o.lines.some(l => l.received) ? ["Recebida em parte", "warn"] : [o.expected_on ? "A chegar " + dm(o.expected_on) : "Por receber", ""];
 function renderOrders(body) {
  const orders = Y.data.orders;
  if (!orders.length) { const c = el("section", "tr-card tr-empty"); c.append(el("p", "tr-muted", "Ainda não há encomendas."), btn("tr-primary", "Nova encomenda", () => startOrder())); body.append(c); return; }
  const cur = orders.find(o => o.id === Y.order) || orders[0], split = el("div", "tsy-split"), list = el("section", "tr-card tsy-list"); list.setAttribute("aria-label", "Encomendas por data");
  for (const o of orders) {
   const b = btn("tsy-order", "", () => { Y.order = o.id; Y.got = {}; rerender(); }), t = el("span", "tsy-order-copy"), e = el("span", "tsy-order-end"), [s, k] = status(o); b.setAttribute("aria-pressed", String(o === cur));
   t.append(el("strong", "", dmy(o.ordered_on)), el("span", "tr-muted", [o.supplier, plural(o.lines.length, "produto", "produtos")].filter(Boolean).join(" · "))); e.append(el("strong", "", money(total(o))), K().pill(s, k)); b.append(t, e); list.append(b);
  }
  split.append(list, orderCard(cur)); body.append(split);
 }
 function orderCard(o) {
  const c = el("section", "tr-card tsy-detail"), head = el("div", "tsy-detail-head"), t = el("div"); t.append(el("h3", "", "Encomenda de " + dmy(o.ordered_on)), el("p", "tr-muted tsy-hint", [o.supplier, o.expected_on ? "entrega prevista a " + dmy(o.expected_on) : ""].filter(Boolean).join(" · ")));
  const menu = [["Editar datas e fornecedor", () => orderDialog(o)]];
  if (!o.lines.some(l => l.received)) menu.push(["Apagar encomenda", async () => { if (!confirm("Apagar a encomenda de " + dmy(o.ordered_on) + "?")) return; try { await call("/orders/" + o.id, "DELETE"); rerender(); } catch (e) { fail(e); } }, true]);
  head.append(t, el("strong", "tsy-total", money(total(o))), K().moreMenu("Ações da encomenda", menu)); c.append(head);
  const got = Y.got;
  for (const l of o.lines) {
   const p = product(l.product_id), miss = l.packages - l.received, r = el("div", "tsy-line"), n = el("div", "tsy-line-name");
   n.append(el("strong", "", p.name), el("span", "tr-muted", [size(p), money(l.price_cents)].filter(Boolean).join(" · ")), el("span", "tsy-line-count", l.received ? "Recebido " + l.received + " de " + l.packages : "Pedido " + l.packages)); r.append(n);
   if (miss <= 0) { r.append(K().pill("Completo", "ok")); c.append(r); continue; }
   const g = got[l.id] || (got[l.id] = {packages: miss, lot: "", expires_on: ""}); g.packages = Math.min(g.packages, miss);
   const q = el("div", "tr-field"); q.append(el("span", "tr-muted", "Chegou agora"), stepper(g.packages, v => { g.packages = v; paint(); }, "Chegou agora de " + p.name, {max: miss}));
   const lot = K().input("text", g.lot, {maxLength: 60}), exp = K().input("text", g.expires_on, {placeholder: "mm/aaaa", inputMode: "numeric"}); lot.addEventListener("input", () => { g.lot = lot.value; }); exp.addEventListener("input", () => { g.expires_on = exp.value; });
   r.append(q); field(r, "Lote", lot); field(r, "Validade", exp); c.append(r);
  }
  if (!left(o)) return c;
  const err = el("p", "tr-error"); err.setAttribute("role", "status");
  const ok = btn("tr-primary", "Dar entrada em stock", async () => {
   ok.disabled = true; err.textContent = "";
   try { await call("/orders/" + o.id + "/receive", "POST", {lines: o.lines.filter(l => got[l.id] && l.packages > l.received).map(l => ({id: l.id, ...got[l.id]}))}); Y.got = {}; rerender(); say("Entrada feita. O stock já está atualizado."); }
   catch (e) { err.textContent = msg(e); paint(); }
  });
  const paint = () => { ok.disabled = !o.lines.some(l => l.packages > l.received && got[l.id]?.packages > 0); }; paint();
  const foot = el("div", "tsy-foot"); foot.append(ok, el("span", "tr-muted tsy-hint", "O que não chegou fica por receber nesta encomenda.")); c.append(err, foot); return c;
 }

 /* ---------- Nova encomenda ---------- */
 let paintDraft = () => {};
 function setLine(sid, n) {
  const p = card(sid), set = v => { if (v > 0) Y.draft.lines[sid] = v; else delete Y.draft.lines[sid]; paintDraft(); };
  if (n > 0 && (!p.package_size || !p.price_cents)) { paintDraft(); return packDialog(sid, () => { Y.draft.lines[sid] = n; }); }
  set(n);
 }
 function renderNew(body) {
  const d = Y.draft || (Y.draft = fresh()), split = el("div", "tsy-split is-new"), left1 = el("section", "tr-card tsy-pick"), side = el("aside", "tr-card tsy-side");
  const head = el("div", "tsy-pick-head"), q = el("input", "tr-search tsy-find"), list = el("div", "tsy-rows"); q.type = "search"; q.placeholder = "Pesquisar suplemento ou marca"; q.setAttribute("aria-label", q.placeholder); q.value = d.find; head.append(el("h3", "", "Escolher produtos"), q);
  const note = el("span", "tr-muted tsy-hint"), foot = el("div", "tsy-foot"); foot.append(note, btn("tr-link tsy-buy", "Novo suplemento", () => newSupplement(d.find, sid => { d.find = lib(sid)?.name || ""; rerender(); })));
  left1.append(head, list, foot);
  side.append(el("h3", "", "Nova encomenda"));
  const on = field(side, "Data da encomenda", K().input("date", d.ordered_on)), sup = field(side, "Fornecedor", supplierInput(d.supplier)), exp = field(side, "Entrega prevista", K().input("date", d.expected_on));
  on.addEventListener("change", () => { d.ordered_on = on.value; }); exp.addEventListener("change", () => { d.expected_on = exp.value; }); sup.addEventListener("input", () => { d.supplier = sup.value; });
  const sum = el("div", "tsy-sum"), err = el("p", "tr-error"); err.setAttribute("role", "status");
  const ok = btn("tr-primary", "Guardar encomenda", async () => {
   ok.disabled = true; err.textContent = "";
   try { const r = await call("/orders", "POST", {ordered_on: d.ordered_on, expected_on: d.expected_on, supplier: d.supplier, lines: Object.entries(d.lines).map(([supplement_id, packages]) => ({supplement_id, packages}))}); Y.draft = null; Y.order = r.id; Y.got = {}; Y.sub = "orders"; rerender(); say("Encomenda guardada. Quando chegar, dá entrada aqui."); }
   catch (e) { err.textContent = msg(e); ok.disabled = false; }
  });
  side.append(sum, err, ok);
  const drawList = () => {
   const f = fold(d.find).trim(), used = team().sort(urgent).map(p => p.supplement_id).filter(lib);
   const ids = f ? Y.data.library.filter(l => fold(l.name).includes(f)).map(l => l.id).sort((a, b) => used.includes(b) - used.includes(a)).slice(0, 30) : [...used, ...Object.keys(d.lines).filter(x => !used.includes(x) && lib(x))];
   list.replaceChildren(...ids.map(sid => {
    const p = card(sid), r = el("div", "tsy-prod"), n = el("div", "tsy-line-name"), [t, k] = state(p);
    n.append(el("strong", "", p.name), el("span", "tr-muted", [size(p) || lib(sid).dose_text, p.incoming ? "a chegar " + packs(p.incoming, p) : ""].filter(Boolean).join(" · ")));
    const price = btn("tr-link tsy-buy tsy-price", p.price_cents ? money(p.price_cents) : "Pôr preço", () => packDialog(sid)); price.setAttribute("aria-label", "Embalagem e preço de " + p.name);
    r.append(n, p.used ? K().pill(p.stock > 1 ? packs(p.stock, p) + " em stock" : t, k) : el("span", "tr-muted tsy-hint", "Nunca encomendado"), price, stepper(d.lines[sid] || 0, v => setLine(sid, v), "Embalagens de " + p.name)); return r;
   }));
   if (!ids.length) list.append(el("p", "tr-muted tsy-none", f ? "Não existe na base de dados." : "Pesquisa o primeiro suplemento a encomendar."));
   note.textContent = f ? "Não encontras?" : "Pesquisa para encomendar outros suplementos.";
  };
  const drawSum = () => {
   const rows = Object.entries(d.lines), all = rows.reduce((a, [sid, n]) => a + n * (card(sid).price_cents || 0), 0);
   sum.replaceChildren(...rows.map(([sid, n]) => { const r = el("div", "tsy-sum-row"); r.append(el("span", "", n + " × " + card(sid).name), el("span", "", money(n * card(sid).price_cents))); return r; }));
   if (!rows.length) sum.append(el("p", "tr-muted tsy-hint", "Escolhe as embalagens na lista."));
   const t = el("div", "tsy-sum-total"); t.append(el("span", "tr-muted", "Total com IVA"), el("strong", "", money(all))); sum.append(t); ok.disabled = !rows.length;
  };
  paintDraft = drawSum;
  q.addEventListener("input", () => { d.find = q.value; drawList(); });
  drawList(); drawSum(); split.append(left1, side); body.append(split);
 }

 /* ---------- página ---------- */
 let loading = null;
 function render(body) {
  if (Y.team !== K().S.team) { if (Y.data) Object.assign(Y, {data: null, team: null, sub: "stock", order: null, filter: null, adding: false, draft: null, got: {}, allMoves: false}); }
  if (!Y.data) {
   body.append(el("p", "tr-muted tm-loading", "A carregar a suplementação…"));
   if (!loading) { const t = K().S.team; loading = call("").then(() => { loading = null; rerender(); }).catch(e => { loading = null; if (K().S.team !== t) return rerender(); body.replaceChildren(el("p", "tr-error", msg(e)), btn("tr-ghost", "Tentar de novo", rerender)); }); }
   return;
  }
  const nav = el("div", "tr-segment th-sub"); nav.setAttribute("role", "group"); nav.setAttribute("aria-label", "Suplementação");
  for (const [v, l] of [["stock", "Stock"], ["orders", "Encomendas"]]) { const b = btn("tr-chip", l, () => { Y.sub = v; Y.adding = false; clearUndo(); rerender(); }); b.setAttribute("aria-pressed", String(Y.sub === v || (Y.sub === "new" && v === "orders"))); nav.append(b); }
  body.append(nav); ({stock: renderStock, orders: renderOrders, new: renderNew})[Y.sub](body);
 }
 window.TmTeamSupply = {render, headActions, summary};
})();
