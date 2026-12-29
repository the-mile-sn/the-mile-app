/* Pedido de refeições (28/12/2026): formulário público das Equipas, aberto por link em themile.pt.
   Nome → uma opção por refeição → confirmar → enviado. Vale sempre a última resposta. */
(() => {
 "use strict";
 const token = new URLSearchParams(location.search).get("t") || "";
 const app = document.getElementById("app");
 const MONTH = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];
 const WEEK = ["domingo", "segunda", "terça", "quarta", "quinta", "sexta", "sábado"];
 const ERR = {order_closed: "O prazo para responder já terminou.", order_form_not_found: "Este link não está disponível.",
  order_person_not_found: "Não encontrámos o teu nome. Volta atrás e escolhe-o de novo.", invalid_order_choice: "O menu mudou entretanto. Recarrega a página e escolhe de novo.",
  incomplete_order: "Falta escolher uma opção.", too_many_order_people: "Não foi possível juntar o teu nome. Fala com o nutricionista da equipa."};
 const CHECK = '<svg viewBox="0 0 14 14" fill="none" stroke="#fff" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2.5 7.5l3 3 6-7"/></svg>';
 const BACK = '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 5l-7 7 7 7"/></svg>';
 let data = null;
 const fresh = () => ({step: 0, query: "", names: [], who: null, adding: false, picks: {}, note: "", review: false, sending: false, error: ""});
 let s = fresh(), shown = null;

 const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };
 const btn = (cls, text, fn) => { const b = el("button", cls, text); b.type = "button"; b.addEventListener("click", fn); return b; };
 const svg = (cls, markup, size) => { const n = el("span", cls); n.innerHTML = markup; if (size) { n.firstChild.setAttribute("width", size); n.firstChild.setAttribute("height", size); } n.setAttribute("aria-hidden", "true"); return n; };
 const url = (path, query) => "pedido/" + path + "?" + new URLSearchParams({t: token, ...query});
 async function api(path, query, body) {
  let r, j = {};
  try { r = await fetch(url(path, query), body ? {method: "POST", headers: {"Content-Type": "application/json"}, body: JSON.stringify(body)} : {}); j = await r.json(); }
  catch (e) { throw Error("Sem ligação. Confirma a internet e tenta outra vez."); }
  if (!r.ok) throw Error(ERR[j.error] || "Não foi possível concluir. Tenta outra vez.");
  return j;
 }
 const day = iso => { const [y, m, d] = iso.split("-").map(Number); return WEEK[new Date(Date.UTC(y, m - 1, d)).getUTCDay()] + ", " + String(d).padStart(2, "0") + "/" + String(m).padStart(2, "0"); };
 // «terça, 29 dezembro 2026» (com ano) ou «terça, 29 dezembro».
 const longDay = (iso, year) => { const [y, m, d] = iso.split("-").map(Number); return day(iso).split(",")[0] + ", " + d + " " + MONTH[m - 1] + (year ? " " + y : ""); };
 const upper = t => t.charAt(0).toLocaleUpperCase("pt-PT") + t.slice(1);
 const deadline = () => longDay(data.closes_on) + ", " + data.closes_time;
 const heading = () => data.game && data.game.opponent ? data.club + " x " + data.game.opponent : data.title;
 const chosen = m => m.options.find(o => o.id === s.picks[m.id]);
 const photo = (o, lazy) => { if (!o || !o.photo) return el("span", "blank"); const i = el("img"); i.alt = ""; if (lazy) i.loading = "lazy"; i.src = url("foto", {id: o.id}); i.addEventListener("error", () => i.replaceWith(el("span", "blank"))); return i; };
 const go = change => { Object.assign(s, {error: ""}, change); render(); };

 function message(title, text) { const d = el("div", "done"), c = el("div"); c.append(el("h1", "", title), el("p", "muted", text)); d.append(c); app.replaceChildren(d); }

 /* ---------- nome ---------- */
 let timer = null, turn = 0;
 function start() {
  const root = el("div", "start"), intro = el("div");
  // Hierarquia: convite a escolher → jogo → dia e hora → prazo.
  const g = data.game, h = el("h2");
  if (g && g.opponent) h.append(data.club + " ", el("span", "versus", "x"), "\u00a0" + g.opponent); else h.textContent = data.title;
  intro.className = "cover";
  intro.append(el("h1", "", "Escolhe as tuas refeições"), h, el("p", "when", g ? upper(longDay(g.date, true)) + (g.time ? ", " + g.time : "") : "Entrega " + longDay(data.deliver_on, true) + ", " + data.deliver_time));
  const field = el("label", "float"), input = el("input");
  input.autocomplete = "off"; input.placeholder = " "; input.maxLength = 80; input.value = s.query; field.append(input, el("span", "", "O meu nome"));
  const clear = btn("clear", null, () => { input.value = ""; input.dispatchEvent(new Event("input")); input.focus(); });
  clear.innerHTML = '<svg viewBox="0 0 22 22" width="22" height="22" aria-hidden="true"><circle cx="11" cy="11" r="9.5"/><path d="M7.6 7.6l6.8 6.8M14.4 7.6l-6.8 6.8"/></svg>'; clear.setAttribute("aria-label", "Limpar nome");
  // O campo cresce: os resultados abrem dentro da mesma peça.
  const combo = el("div", "combo"), drop = el("div", "drop"), list = el("div", "names"); drop.append(list); combo.append(field, clear, drop);
  const add = el("div", "start-add"), other = btn("help", "", () => { s.adding = !s.adding; paint(); });
  const paint = () => {
   list.replaceChildren(...(s.adding ? [] : s.names).map(n => { const b = btn("", null, () => enter({key: n.key, name: n.name, division: n.division})); b.append(el("strong", "", n.name), el("span", "", n.division)); return b; }));
   drop.classList.toggle("open", !!list.children.length); clear.hidden = !input.value;
   add.replaceChildren(); add.hidden = !s.adding; other.textContent = s.adding ? "Já estás na lista? Procura o teu nome" : "Não estás na lista? Adiciona o teu nome";
   if (s.adding) {
    const f = el("label", "field", "A tua divisão"), sel = el("select");
    for (const d of data.divisions) { const o = el("option", "", d.name); o.value = d.id; sel.append(o); }
    f.append(sel);
    const err = el("p", "error"); err.setAttribute("role", "alert");
    add.append(f, err, btn("main", "Continuar", () => {
     const name = input.value.trim().replace(/\s+/g, " ");
     if (name.length < 3) { err.textContent = "Escreve o teu nome completo."; input.focus(); return; }
     enter({name, division_id: sel.value, division: sel.selectedOptions[0].textContent});
    }));
   }
  };
  input.addEventListener("input", () => {
   s.query = input.value; clear.hidden = !input.value; clearTimeout(timer);
   if (s.query.trim().length < 2 && s.names.length) { turn++; s.names = []; paint(); }
   timer = setTimeout(async () => {
    const mine = ++turn, q = s.query.trim();
    try { const r = q.length > 1 ? await api("nomes", {q}) : {names: []}; if (mine === turn && s.step === 0) { s.names = r.names; paint(); } } catch (e) { /* tenta na próxima letra */ }
   }, 220);
  });
  paint(); root.append(intro, combo, add, other, el("p", "until", "Responde até " + deadline()));
  if (data.emblem) { const box = el("div", "emblem"), i = el("img"); i.alt = data.club; i.src = url("emblema", {v: 2});
   // Topo com a cor do clube, tirada do emblema.
   const band = el("div", "band"); if (data.color) band.style.setProperty("--club", data.color);
   i.addEventListener("error", () => { box.remove(); band.remove(); root.classList.remove("club"); }); box.append(i); root.classList.add("club"); root.prepend(band, box); }
  app.replaceChildren(root);
 }
 const enter = who => { turn++; go({who, step: 1, picks: {}, note: "", review: false, adding: false}); };

 /* ---------- opções ---------- */
 const total = () => data.meals.length + 1;
 function header(title, sub) {
  const h = el("header", "head"), row = el("div", "steps"), bars = el("div", "bars");
  const back = btn("back", null, () => go({step: s.step - 1})); back.innerHTML = BACK; back.setAttribute("aria-label", "Voltar");
  bars.setAttribute("role", "img"); bars.setAttribute("aria-label", "Passo " + s.step + " de " + total());
  for (let i = 1; i <= total(); i++) bars.append(el("i", i <= s.step ? "on" : ""));
  row.append(back, bars); h.append(row, el("h1", "", title)); if (sub) h.append(el("p", "muted", sub));
  return h;
 }
 const allergens = o => !data.allergens ? "" : o.allergens ? "Contém " + o.allergens : "Sem alergénios indicados";
 // Valores por porção: kcal, proteína, hidratos e gordura.
 const num = n => Number(n).toLocaleString("pt-PT", {maximumFractionDigits: 1});
 function facts(n) {
  const r = el("span", "nut");
  for (const [v, l] of [[num(n.kcal), "kcal"], [num(n.protein) + " g", "Proteína"], [num(n.carbs) + " g", "HC"], [num(n.fat) + " g", "Gordura"]]) { const x = el("span"); x.append(el("strong", "", v), el("span", "", l)); r.append(x); }
  return r;
 }
 function choose(m) {
  const body = el("div", "body" + (shown !== s.step ? " enter" : "")); body.setAttribute("role", "radiogroup"); body.setAttribute("aria-label", m.name);
  const next = btn("main", "", () => go({step: s.review ? total() : s.step + 1}));
  const paint = () => { for (const b of body.children) b.setAttribute("aria-checked", String(b.dataset.id === s.picks[m.id])); next.disabled = !chosen(m); next.textContent = chosen(m) ? "Continuar" : "Escolhe uma opção"; };
  for (const o of m.options) {
   const b = btn("option", null, () => { s.picks[m.id] = o.id; paint(); }); b.dataset.id = o.id; b.setAttribute("role", "radio");
   const copy = el("span", "copy"); copy.append(el("strong", "", o.name)); if (o.sides) copy.append(el("span", "", o.sides)); if (allergens(o)) copy.append(el("span", "", allergens(o)));
   const row = el("span", "row"); row.append(photo(o, true), copy); b.append(row);
   if (o.nutrition) b.append(facts(o.nutrition));
   b.append(svg("check", CHECK, 13)); body.append(b);
  }
  paint();
  const foot = el("div", "foot"); foot.append(next);
  app.replaceChildren(header("Que " + m.name.toLocaleLowerCase("pt-PT") + " preferes?"), body, foot);
 }
 function confirm() {
  const body = el("div", "body" + (shown !== s.step ? " enter" : ""));
  data.meals.forEach((m, i) => {
   const o = chosen(m), box = el("div", "review"), row = el("div"), p = el("p"); p.append(el("span", "muted", m.name), el("strong", "", o.name));
   const change = btn("", "Alterar", () => go({step: i + 1, review: true})); change.setAttribute("aria-label", "Alterar " + m.name);
   row.append(p, change); if (o.photo) box.append(photo(o)); box.append(row); body.append(box);
  });
  if (data.notes) { const f = el("label", "field", "Nota para a cozinha"), t = el("textarea"); t.rows = 2; t.maxLength = 200; t.placeholder = "Opcional. Ex.: sem cebola, alergia a frutos secos"; t.value = s.note; t.addEventListener("input", () => { s.note = t.value; }); f.append(t); body.append(f); }
  const foot = el("div", "foot");
  if (s.error) { const e = el("p", "error", s.error); e.setAttribute("role", "alert"); foot.append(e); }
  const send = btn("main", s.sending ? "A enviar…" : "Enviar escolhas", submit); send.disabled = s.sending; foot.append(send);
  app.replaceChildren(header("Confirma e envia", s.who.name + " · " + s.who.division), body, foot);
 }
 async function submit() {
  if (s.sending) return;
  go({sending: true});
  const mine = s;
  try { await api("enviar", {}, {key: s.who.key, name: s.who.name, division_id: s.who.division_id, choices: s.picks, note: s.note}); if (mine === s) go({sending: false, step: total() + 1}); }
  catch (e) { if (mine === s) { s.sending = false; s.error = e.message; render(); } }
 }
 function done() {
  const root = el("div", "done"), copy = el("div"), sum = el("div", "sum"), end = el("div", "end");
  copy.append(el("h1", "", "Escolhas enviadas, " + s.who.name.split(" ")[0]), el("p", "muted", "As tuas refeições vêm identificadas com o teu nome."));
  for (const m of data.meals) { const o = chosen(m), row = el("div"), p = el("p"); p.append(el("span", "muted", m.name), el("strong", "", o.name)); if (o.photo) row.append(photo(o)); row.append(p); sum.append(row); }
  // Alterar fica no cartão da refeição; responder por outra pessoa é raro e fica discreto, no fundo.
  sum.append(btn("change", data.meals.length > 1 ? "Alterar escolhas" : "Alterar escolha", () => go({step: total(), review: true})));
  end.append(el("p", "until", "Podes alterar até " + deadline()), btn("quiet", "Escolher por outra pessoa", () => { s = fresh(); render(); }));
  root.append(svg("tick", CHECK, 34), copy, sum, end); app.replaceChildren(root);
 }
 function render() {
  if (s.step === 0) start(); else if (s.step <= data.meals.length) choose(data.meals[s.step - 1]); else if (s.step === total()) confirm(); else done();
  if (shown !== s.step) scrollTo(0, 0);
  shown = s.step;
 }

 api("dados", {}).then(d => {
  data = d; document.title = heading() + " · Refeições";
  if (d.state === "closed") return message("O prazo já terminou", "Este pedido fechou " + deadline() + ". Se precisares de alterar alguma coisa, fala com o nutricionista da equipa.");
  if (d.state === "not_ready") return message("Ainda não há opções", "O nutricionista está a preparar este pedido. Volta a abrir o link mais tarde.");
  render();
 }).catch(e => message("Não foi possível abrir", e.message));
})();
