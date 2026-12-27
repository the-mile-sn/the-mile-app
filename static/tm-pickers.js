"use strict";
/* Seletores próprios do backoffice no telemóvel (27/12/2026, canvas aprovado pela Raquel).
   Em ecrãs de toque, os campos de hora e de data deixam de abrir a roda/calendário nativo do iPhone
   e abrem um painel nosso que sobe de baixo:
   - hora: duas rodas (horas e minutos de 5 em 5);
   - data: calendário do mês com «Hoje» e «Ontem» e escolha rápida do ano;
   - peso (campos com data-tm-wheel="weight"): rodas de kg e gramas, como na app dos jogadores.
   O campo continua a ser o mesmo <input> (mesmo valor, mesmos eventos input/change), por isso todo o
   código que já o lê continua a funcionar. No computador nada muda (escreve-se com o teclado). */
(() => {
 if (window.tmPickers) return;
 const touch = () => window.matchMedia && window.matchMedia("(pointer: coarse)").matches;
 const MONTHS = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];
 const WD = ["S", "T", "Q", "Q", "S", "S", "D"];
 const ROW = 44;
 const pad = n => String(n).padStart(2, "0");
 const iso = d => d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate());
 const parseIso = s => { const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s || ""); return m ? new Date(+m[1], +m[2] - 1, +m[3]) : null; };
 const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = String(text); return n; };

 function kind(input) {
  if (!input || input.tagName !== "INPUT" || input.disabled || input.readOnly) return "";
  if (input.closest("[data-tm-native]")) return "";
  if (input.type === "time") return "time";
  if (input.type === "date") return "date";
  if (input.dataset.tmWheel === "weight") return "weight";
  return "";
 }
 function labelFor(input) {
  if (input.getAttribute("aria-label")) return input.getAttribute("aria-label");
  const own = input.id && document.querySelector('label[for="' + CSS.escape(input.id) + '"]');
  const lab = own || input.closest("label");
  const text = lab ? (lab.querySelector("span")?.textContent || lab.textContent) : "";
  return (text || "").replace(/\s+/g, " ").trim() || ({time: "Hora", date: "Data", weight: "Peso"})[kind(input)];
 }
 function commit(input, value) {
  if (input.value === value) return;
  input.value = value;
  input.dispatchEvent(new Event("input", {bubbles: true}));
  input.dispatchEvent(new Event("change", {bubbles: true}));
 }

 /* ---------- painel ---------- */
 let open = null;
 function sheet(input, title, build) {
  close();
  const scrim = el("div", "tm-pk-scrim");
  const box = el("section", "tm-pk-sheet"); box.setAttribute("role", "dialog"); box.setAttribute("aria-modal", "true"); box.setAttribute("aria-label", title);
  box.append(el("span", "tm-pk-grip"));
  const head = el("div", "tm-pk-head"); const h = el("h2", "", title); const val = el("strong", "tm-pk-value");
  head.append(h, val); box.append(head);
  const body = el("div", "tm-pk-body"); box.append(body);
  const foot = el("div", "tm-pk-foot");
  const cancel = el("button", "tm-pk-btn", "Cancelar"); cancel.type = "button";
  const ok = el("button", "tm-pk-btn is-ok", "Confirmar"); ok.type = "button";
  foot.append(cancel, ok); box.append(foot);
  const api = build(body, text => { val.textContent = text; }, extra => { if (extra) foot.prepend(extra); });
  const done = () => close();
  cancel.addEventListener("click", done);
  scrim.addEventListener("click", done);
  ok.addEventListener("click", () => { const v = api.value(); close(); if (v != null) commit(input, v); });
  const onKey = e => { if (e.key === "Escape") { e.preventDefault(); done(); } };
  document.addEventListener("keydown", onKey, true);
  document.body.append(scrim, box);
  document.documentElement.classList.add("tm-pk-open");
  open = {scrim, box, onKey, input};
  requestAnimationFrame(() => { box.classList.add("is-in"); scrim.classList.add("is-in"); api.ready && api.ready(); ok.focus({preventScroll: true}); });
 }
 function close() {
  if (!open) return;
  document.removeEventListener("keydown", open.onKey, true);
  open.scrim.remove(); open.box.remove(); open = null;
  document.documentElement.classList.remove("tm-pk-open");
 }

 /* ---------- rodas ---------- */
 function wheel(caption, values, selected, onChange) {
  const col = el("div", "tm-pk-col");
  col.append(el("div", "tm-pk-col-label", caption));
  const view = el("div", "tm-pk-wheel"); view.setAttribute("role", "listbox"); view.setAttribute("aria-label", caption); view.tabIndex = 0;
  const rail = el("div", "tm-pk-rail");
  rail.append(el("div", "tm-pk-pad"));
  const items = values.map((v, i) => { const o = el("div", "tm-pk-opt", v.label); o.setAttribute("role", "option"); o.dataset.i = i; rail.append(o); return o; });
  rail.append(el("div", "tm-pk-pad"));
  view.append(rail); col.append(view);
  let index = Math.max(0, values.findIndex(v => v.value === selected));
  const paint = () => items.forEach((o, i) => { const d = Math.abs(i - index); o.classList.toggle("is-on", d === 0); o.classList.toggle("is-near", d === 1); o.setAttribute("aria-selected", String(d === 0)); });
  let t = null;
  view.addEventListener("scroll", () => {
   const i = Math.min(values.length - 1, Math.max(0, Math.round(view.scrollTop / ROW)));
   if (i !== index) { index = i; paint(); onChange(values[index].value); }
   clearTimeout(t); t = setTimeout(() => { view.scrollTo({top: index * ROW, behavior: "smooth"}); }, 120);
  }, {passive: true});
  items.forEach((o, i) => o.addEventListener("click", () => view.scrollTo({top: i * ROW, behavior: "smooth"})));
  view.addEventListener("keydown", e => {
   if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
   e.preventDefault(); view.scrollTo({top: Math.min(values.length - 1, Math.max(0, index + (e.key === "ArrowDown" ? 1 : -1))) * ROW, behavior: "smooth"});
  });
  paint();
  return {col, ready: () => { view.scrollTop = index * ROW; }, get: () => values[index].value};
 }
 function wheels(body, cols) {
  const group = el("div", "tm-pk-wheels");
  group.append(el("div", "tm-pk-band"));
  for (const c of cols) group.append(c.col);
  body.append(group);
  return () => cols.forEach(c => c.ready());
 }

 function timeSheet(input) {
  const step = Math.max(1, Math.round((Number(input.step) || 300) / 60)) || 5;
  const minStep = step > 1 && step <= 30 ? step : 5;
  const m = /^(\d{1,2}):(\d{2})/.exec(input.value || "");
  const now = new Date();
  let hh = m ? +m[1] : now.getHours();
  let mm = m ? +m[2] : Math.round(now.getMinutes() / minStep) * minStep % 60;
  const hours = [...Array(24)].map((_, h) => ({value: h, label: pad(h)}));
  const mins = [];
  for (let x = 0; x < 60; x += minStep) mins.push({value: x, label: pad(x)});
  if (!mins.some(x => x.value === mm)) { mins.push({value: mm, label: pad(mm)}); mins.sort((a, b) => a.value - b.value); }
  sheet(input, labelFor(input), (body, show) => {
   const upd = () => show(pad(hh) + ":" + pad(mm));
   const ready = wheels(body, [wheel("Horas", hours, hh, v => { hh = v; upd(); }), wheel("Minutos", mins, mm, v => { mm = v; upd(); })]);
   upd();
   return {ready, value: () => pad(hh) + ":" + pad(mm)};
  });
 }

 function weightSheet(input) {
  const min = Number(input.min) || 20, max = Number(input.max) || 250;
  const cur = Number(String(input.value || "").replace(",", "."));
  const start = Number.isFinite(cur) && cur >= min ? cur : Number(input.dataset.tmWheelStart) || 70;
  let kg = Math.floor(start), g = Math.round((start - kg) * 10) * 100;
  if (g === 1000) { kg++; g = 0; }
  const kgs = []; for (let k = Math.floor(min); k <= Math.floor(max); k++) kgs.push({value: k, label: String(k)});
  const gs = []; for (let x = 0; x < 1000; x += 100) gs.push({value: x, label: String(x)});
  const fmt = () => (kg + g / 1000).toFixed(1).replace(".", ",") + " kg";
  sheet(input, labelFor(input), (body, show) => {
   const upd = () => show(fmt());
   const ready = wheels(body, [wheel("kg", kgs, kg, v => { kg = v; upd(); }), wheel("g", gs, g, v => { g = v; upd(); })]);
   upd();
   return {ready, value: () => (kg + g / 1000).toFixed(1)};
  });
 }

 function dateSheet(input) {
  const min = parseIso(input.min), max = parseIso(input.max);
  const today = new Date(); today.setHours(0, 0, 0, 0);
  let sel = parseIso(input.value);
  let view = new Date((sel || (max && max < today ? max : today)).getFullYear(), (sel || (max && max < today ? max : today)).getMonth(), 1);
  const allowed = d => (!min || d >= min) && (!max || d <= max);
  const short = d => d.getDate() + " " + MONTHS[d.getMonth()].slice(0, 3);
  sheet(input, labelFor(input), (body, show, addFoot) => {
   const nav = el("div", "tm-pk-cal-nav");
   const prev = el("button", "tm-pk-round", "‹"); prev.type = "button"; prev.setAttribute("aria-label", "Mês anterior");
   const next = el("button", "tm-pk-round", "›"); next.type = "button"; next.setAttribute("aria-label", "Mês seguinte");
   const title = el("button", "tm-pk-cal-title"); title.type = "button"; title.setAttribute("aria-label", "Escolher o ano");
   nav.append(prev, title, next);
   const grid = el("div", "tm-pk-cal"); grid.setAttribute("role", "grid");
   const years = el("div", "tm-pk-years"); years.hidden = true;
   const chips = el("div", "tm-pk-chips");
   body.append(nav, grid, years, chips);
   const ok = () => body.closest(".tm-pk-sheet").querySelector(".tm-pk-btn.is-ok");
   const upd = () => { show(sel ? short(sel) + " " + sel.getFullYear() : "—"); const b = ok(); if (b) b.disabled = !sel && input.required; };
   const draw = () => {
    title.textContent = MONTHS[view.getMonth()].replace(/^./, c => c.toUpperCase()) + " " + view.getFullYear();
    grid.replaceChildren();
    for (const w of WD) grid.append(el("span", "tm-pk-wd", w));
    const first = (view.getDay() + 6) % 7;
    for (let i = 0; i < first; i++) grid.append(el("span"));
    const days = new Date(view.getFullYear(), view.getMonth() + 1, 0).getDate();
    for (let d = 1; d <= days; d++) {
     const day = new Date(view.getFullYear(), view.getMonth(), d);
     const b = el("button", "tm-pk-day", d); b.type = "button";
     if (+day === +today) b.classList.add("is-today");
     if (sel && +day === +sel) { b.classList.add("is-on"); b.setAttribute("aria-pressed", "true"); }
     b.disabled = !allowed(day);
     b.setAttribute("aria-label", d + " de " + MONTHS[day.getMonth()] + " de " + day.getFullYear());
     b.addEventListener("click", () => { sel = day; draw(); upd(); });
     grid.append(b);
    }
    prev.disabled = !!min && new Date(view.getFullYear(), view.getMonth(), 0) < min;
    next.disabled = !!max && new Date(view.getFullYear(), view.getMonth() + 1, 1) > max;
   };
   prev.addEventListener("click", () => { view = new Date(view.getFullYear(), view.getMonth() - 1, 1); draw(); });
   next.addEventListener("click", () => { view = new Date(view.getFullYear(), view.getMonth() + 1, 1); draw(); });
   // Ano: lista para saltar depressa (útil na data de nascimento).
   title.addEventListener("click", () => {
    if (!years.hidden) { years.hidden = true; grid.hidden = false; return; }
    years.replaceChildren();
    const lo = min ? min.getFullYear() : today.getFullYear() - 90, hi = max ? max.getFullYear() : today.getFullYear() + 5;
    for (let y = hi; y >= lo; y--) {
     const b = el("button", "tm-pk-year" + (y === view.getFullYear() ? " is-on" : ""), y); b.type = "button";
     b.addEventListener("click", () => { view = new Date(y, view.getMonth(), 1); years.hidden = true; grid.hidden = false; draw(); });
     years.append(b);
    }
    grid.hidden = true; years.hidden = false;
    years.querySelector(".is-on")?.scrollIntoView({block: "center"});
   });
   const chip = (label, d) => { if (!allowed(d)) return; const b = el("button", "tm-pk-chip", label); b.type = "button"; b.addEventListener("click", () => { sel = d; view = new Date(d.getFullYear(), d.getMonth(), 1); draw(); upd(); }); chips.append(b); };
   const yest = new Date(today); yest.setDate(today.getDate() - 1);
   const tomorrow = new Date(today); tomorrow.setDate(today.getDate() + 1);
   chip("Hoje", today); chip("Ontem", yest); if (!max || max > today) chip("Amanhã", tomorrow);
   if (!input.required && input.value) {
    const clear = el("button", "tm-pk-btn is-clear", "Limpar"); clear.type = "button";
    clear.addEventListener("click", () => { close(); commit(input, ""); });
    addFoot(clear);
   }
   draw();
   return {ready: upd, value: () => sel ? iso(sel) : (input.required ? null : "")};
  });
 }

 function openFor(input) {
  const k = kind(input);
  if (k === "time") timeSheet(input);
  else if (k === "date") dateSheet(input);
  else if (k === "weight") weightSheet(input);
 }

 /* ---------- ligar aos campos (todos, incluindo os criados depois) ---------- */
 // Um toque (sem arrastar) num campo de hora/data/peso abre o nosso painel e impede o nativo.
 let tStart = null;
 document.addEventListener("touchstart", e => {
  const t = e.touches[0]; tStart = t ? {x: t.clientX, y: t.clientY, target: e.target} : null;
 }, {passive: true, capture: true});
 document.addEventListener("touchend", e => {
  if (!touch() || !tStart) return;
  const t = e.changedTouches[0];
  if (Math.abs(t.clientX - tStart.x) > 10 || Math.abs(t.clientY - tStart.y) > 10) return;
  let input = e.target.closest ? e.target.closest("input") : null;
  if (!input) { const lab = e.target.closest && e.target.closest("label"); input = lab && (lab.control || null); }
  if (!kind(input)) return;
  e.preventDefault();
  if (document.activeElement && document.activeElement !== document.body && document.activeElement.blur) document.activeElement.blur();
  openFor(input);
 }, {capture: true});
 // Se o campo ganhar foco por outro caminho (Tab, leitor de ecrã), abre também o nosso painel.
 document.addEventListener("focusin", e => {
  if (!touch() || open) return;
  const input = e.target;
  if (!kind(input)) return;
  input.blur(); openFor(input);
 }, true);

 window.tmPickers = {open: openFor, close};
})();
