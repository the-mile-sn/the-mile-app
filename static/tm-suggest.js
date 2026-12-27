"use strict";
/* Pesquisa com sugestões (27/12/2026, canvas aprovado pela Raquel).
   Ao escrever numa pesquisa de pessoas, aparece logo por baixo uma lista para escolher:
   iniciais, nome com a parte encontrada a negrito e uma linha de contexto.
   Toque ou Enter abre a pessoa; ↑ ↓ percorrem; Esc fecha. A pesquisa continua a filtrar a página como antes.
   Uso: window.tmSuggest(input, {items: () => [{label, meta, key}], pick: item => {...}}). */
(() => {
 if (window.tmSuggest) return;
 const norm = s => (s || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLocaleLowerCase("pt-PT");
 const initials = name => (name || "?").split(/\s+/).filter(Boolean).slice(0, 2).map(w => w[0].toUpperCase()).join("");
 const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = String(text); return n; };
 let uid = 0;
 function highlight(label, q) {
  const frag = document.createDocumentFragment();
  // Letra a letra, para a posição bater certo com acentos (ex.: «tome» encontra «Tomé»).
  const flat = [...label].map(ch => norm(ch).slice(0, 1) || ch).join("");
  const i = q ? flat.indexOf(norm(q)) : -1;
  if (i < 0) { frag.append(label); return frag; }
  frag.append(label.slice(0, i), el("b", "", label.slice(i, i + q.length)), label.slice(i + q.length));
  return frag;
 }
 window.tmSuggest = function (input, opts) {
  if (!input || input.dataset.tmSuggest) return;
  input.dataset.tmSuggest = "1";
  const max = opts.max || 8;
  const panel = el("div", "tm-sg-panel"); panel.id = "tm-sg-" + (++uid); panel.setAttribute("role", "listbox"); panel.hidden = true;
  panel.setAttribute("aria-label", opts.label || "Sugestões");
  document.body.append(panel);
  input.setAttribute("role", "combobox"); input.setAttribute("aria-autocomplete", "list"); input.setAttribute("aria-expanded", "false"); input.setAttribute("aria-controls", panel.id);
  let items = [], active = 0;
  const place = () => {
   const r = input.getBoundingClientRect();
   const w = Math.max(r.width, Math.min(360, window.innerWidth - 24));
   const left = Math.min(Math.max(12, r.left), window.innerWidth - w - 12);
   panel.style.left = left + "px"; panel.style.top = (r.bottom + 6) + "px"; panel.style.width = w + "px";
   panel.style.maxHeight = Math.max(160, window.innerHeight - r.bottom - 24) + "px";
  };
  const close = () => { if (panel.hidden) return; panel.hidden = true; input.setAttribute("aria-expanded", "false"); input.removeAttribute("aria-activedescendant"); };
  const mark = () => {
   [...panel.querySelectorAll(".tm-sg-item")].forEach((b, i) => { b.classList.toggle("is-on", i === active); b.setAttribute("aria-selected", String(i === active)); if (i === active) { input.setAttribute("aria-activedescendant", b.id); b.scrollIntoView({block: "nearest"}); } });
  };
  const choose = it => { close(); opts.pick(it); };
  let seq = 0, timer = null;
  const render = () => {
   const q = input.value.trim();
   if (!q || document.activeElement !== input) { close(); return; }
   // Fonte assíncrona (ex.: pesquisa no servidor): espera um pouco e ignora respostas antigas.
   if (opts.remote) {
    const mine = ++seq; clearTimeout(timer);
    timer = setTimeout(() => Promise.resolve(opts.items(q)).then(list => { if (mine === seq && input.value.trim() === q) show(q, list || []); }).catch(() => {}), 180);
    return;
   }
   show(q, opts.items(q) || []);
  };
  const show = (q, source) => {
   if (document.activeElement !== input) { close(); return; }
   const nq = norm(q);
   const all = source.filter(it => it && it.label);
   // Primeiro os que começam pelo texto, depois os que o contêm (no nome ou em qualquer palavra).
   const starts = [], has = [];
   for (const it of all) { const n = norm(it.label); if (n.startsWith(nq) || n.split(/\s+/).some(w => w.startsWith(nq))) starts.push(it); else if (n.includes(nq)) has.push(it); }
   items = starts.concat(has).slice(0, max);
   panel.replaceChildren();
   if (!items.length) { panel.append(el("p", "tm-sg-empty", "Sem resultados para «" + q + "»")); }
   items.forEach((it, i) => {
    const b = el("button", "tm-sg-item"); b.type = "button"; b.id = panel.id + "-" + i; b.setAttribute("role", "option"); b.tabIndex = -1;
    const av = el("span", "tm-sg-avatar", it.initials || initials(it.label));
    const copy = el("span", "tm-sg-copy");
    const name = el("span", "tm-sg-name"); name.append(highlight(it.label, q));
    copy.append(name);
    if (it.meta) copy.append(el("span", "tm-sg-meta", it.meta));
    b.append(av, copy);
    if (i === 0 && !window.matchMedia("(pointer: coarse)").matches) b.append(el("span", "tm-sg-enter", "Enter"));
    b.addEventListener("pointerdown", e => e.preventDefault());
    b.addEventListener("click", () => choose(it));
    panel.append(b);
   });
   if (items.length && !window.matchMedia("(pointer: coarse)").matches) panel.append(el("p", "tm-sg-hint", "↑ ↓ para escolher · Enter para abrir · Esc para fechar"));
   active = 0; place(); panel.hidden = false; input.setAttribute("aria-expanded", "true"); mark();
  };
  input.addEventListener("input", render);
  input.addEventListener("focus", render);
  input.addEventListener("blur", () => setTimeout(close, 120));
  input.addEventListener("keydown", e => {
   if (panel.hidden || !items.length) { if (e.key === "Escape") close(); return; }
   if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); e.stopImmediatePropagation(); active = (active + (e.key === "ArrowDown" ? 1 : -1) + items.length) % items.length; mark(); }
   else if (e.key === "Enter") { e.preventDefault(); e.stopImmediatePropagation(); choose(items[active]); }
   else if (e.key === "Escape") { e.preventDefault(); e.stopImmediatePropagation(); close(); }
  }, true);
  window.addEventListener("resize", () => { if (!panel.hidden) place(); });
  window.addEventListener("scroll", () => { if (!panel.hidden) place(); }, true);
  return {close, refresh: render};
 };
})();
