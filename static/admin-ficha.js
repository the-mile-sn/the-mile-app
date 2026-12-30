/* Ficha do acompanhamento (29/12/2026, canvas «Ficha em painel» aprovado).
   No Planeamento, o botão «Ficha» ao lado do nome abre um painel pela direita (ecrã inteiro no telemóvel)
   por cima do separador aberto: perfil e anamnese à esquerda; notas nutricionais, avaliações e planos
   publicados à direita. Fecha com ×, Esc ou clique fora e volta exatamente onde estava. */
(function () {
  "use strict";
  const $ = id => document.getElementById(id);
  const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };
  const MONTHS = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];
  const dayLabel = iso => { const [y, m, d] = String(iso || "").slice(0, 10).split("-"); return d ? Number(d) + " " + MONTHS[Number(m) - 1] + (y !== String(new Date().getFullYear()) ? " " + y : "") : ""; };
  const tsLabel = ts => { if (!ts) return ""; const d = new Date(ts * 1000); return dayLabel(d.toISOString().slice(0, 10)); };
  const num = (v, unit) => v == null || v === "" ? "" : String(Math.round(Number(v) * 10) / 10).replace(".", ",") + (unit ? " " + unit : "");
  let csrf = "", layer = null, lastFocus = null, current = null;

  async function api(url, opts) {
    if (opts && opts.method && opts.method !== "GET" && !csrf) csrf = (await fetch("/api/me", { credentials: "same-origin" }).then(r => r.json()).catch(() => ({}))).csrf || "";
    const r = await fetch(url, { credentials: "same-origin", ...opts, headers: { "Content-Type": "application/json", "X-CSRF-Token": csrf, ...(opts && opts.headers) } });
    const data = await r.json().catch(() => null);
    if (!r.ok) throw Error((data && (data.error || data.code)) || "HTTP " + r.status);
    return data || {};
  }
  const base = id => "/api/v2/athletes/" + encodeURIComponent(id) + "/ficha";

  function section(title) { const s = el("section", "tm-fx-psec"); s.append(el("h3", "", title)); return s; }
  function kv(pairs) {
    const dl = el("dl", "tm-fx-kv");
    for (const [k, v] of pairs) if (v) dl.append(el("dt", "", k), el("dd", "", v));
    return dl.childElementCount ? dl : null;
  }

  function profileCard(view) {
    const p = view.profile, form = view.form, g = form && form.glance, t = g && g.training;
    const card = el("aside", "tm-fx-card tm-fx-profile");
    const head = el("div", "tm-fx-who");
    const who = el("div");
    who.append(el("strong", "tm-fx-name", p.name));
    const meta = [p.age != null ? p.age + " anos" : "", ...((t && t.sports) || []), p.position].filter(Boolean).join(" · ");
    if (meta) who.append(el("p", "tm-fx-meta", meta));
    const pill = el("span", "tm-fx-pill", p.service_mode === "consulta" ? "Consulta" : "Acompanhamento");
    who.append(pill);
    head.append(who, menu(view));
    card.append(head);
    const filled = !!(form && form.has_answers);
    const an = el("button", "tm-fx-plink" + (filled ? "" : " is-pending"), filled ? "Anamnese ›" : "Anamnese por preencher");
    an.type = "button";
    an.addEventListener("click", () => filled ? showAnamnesis(view) : copyLink(view, an));
    if (!filled) an.title = "Copiar o link do formulário para enviar";
    card.append(an);
    const lang = form && {en: "Respondida em inglês", es: "Respondida em espanhol"}[form.lang];
    if (lang && filled) card.append(el("p", "tm-fx-muted", lang));
    const care = section("A ter em conta");
    if (g && g.alerts.length) care.append(el("p", "tm-fx-text", g.alerts.map(a => a.detail ? a.label + ": " + a.detail : a.label).join(" · ")));
    else care.append(el("p", "tm-fx-muted", g ? "Nada a assinalar." : "Fica preenchido com a anamnese."));
    card.append(care);
    const goals = section("Objetivos");
    goals.append(el("p", "tm-fx-text", g && g.goals.length ? g.goals.join(" · ") : "Por definir na anamnese"));
    if (g && g.motivation != null) { const m = el("p", "tm-fx-muted"); m.append("Motivação para mudar ", el("strong", "", g.motivation + "/10")); goals.append(m); }
    card.append(goals);
    if (g) {
      const r = g.routine;
      const list = kv([["Treino", t && t.activity ? t.activity : ""], ["Padrão", r.diet], ["Refeições", r.meals ? r.meals + " por dia" : ""],
        ["Água", r.water ? r.water + " por dia" : ""], ["Suplementos", (r.supplements || []).join(", ")], ["Não gosta de", r.disliked]]);
      if (list) { const rs = section("Rotina"); rs.append(list); card.append(rs); }
    }
    const contact = kv([["Email", /\.invalid$/i.test(p.email || "") ? "" : p.email]]); // contas internas sem email real
    if (contact) { const cs = section("Contacto"); cs.append(contact); card.append(cs); }
    return card;
  }

  function menu(view) {
    const wrap = el("div", "tm-fx-menu");
    const btn = el("button", "tm-fx-more", "⋯"); btn.type = "button"; btn.setAttribute("aria-label", "Mais opções"); btn.setAttribute("aria-expanded", "false");
    const list = el("div", "tm-fx-menu-list"); list.hidden = true;
    const item = el("button", "tm-fx-menu-item", view.form ? "Copiar link da anamnese" : "Criar link da anamnese"); item.type = "button";
    item.addEventListener("click", () => { list.hidden = true; copyLink(view, btn); });
    list.append(item);
    if (view.consult_client_id) {
      const go = el("a", "tm-fx-menu-item", "Abrir ficha de Consulta"); go.href = "/admin-consultas?client=" + encodeURIComponent(view.consult_client_id);
      list.append(go);
    }
    btn.addEventListener("click", e => { e.stopPropagation(); list.hidden = !list.hidden; btn.setAttribute("aria-expanded", String(!list.hidden)); });
    wrap.append(btn, list);
    return wrap;
  }

  async function copyLink(view, anchor) {
    try {
      const data = await api(base(view.profile.id) + "/form", { method: "POST", body: "{}" });
      const link = data.form && data.form.link;
      let copied = false;
      if (link) { try { await navigator.clipboard.writeText(link); copied = true; } catch (_) { copied = false; } }
      toast(copied ? "Link da anamnese copiado" : "Link da anamnese: " + link, copied ? 2200 : 9000);
      if (!view.form) load(view.profile.id);
    } catch (_) { toast("Não foi possível criar o link."); }
  }

  function toast(text, ms) {
    const t = el("div", "tm-fx-toast", text); t.setAttribute("role", "status");
    (layer || document.body).append(t); setTimeout(() => t.remove(), ms || 2200);
  }

  function notesCard(view) {
    const card = el("section", "tm-fx-card");
    const head = el("div", "tm-fx-chead"); head.append(el("h3", "", "Notas nutricionais"));
    const add = el("button", "tm-fx-add", "+ Nota"); add.type = "button";
    head.append(add); card.append(head);
    const editor = el("form", "tm-fx-note-editor"); editor.hidden = true;
    const tx = el("textarea"); tx.rows = 3; tx.maxLength = 4000; tx.placeholder = "Escreve a nota…"; tx.setAttribute("aria-label", "Nota nutricional");
    const acts = el("div", "tm-fx-note-acts");
    const cancel = el("button", "tm-fx-plain", "Cancelar"); cancel.type = "button";
    const save = el("button", "tm-fx-save", "Guardar"); save.type = "submit";
    acts.append(cancel, save); editor.append(tx, acts);
    let editing = null;
    const open = (note) => { editing = note; tx.value = note ? note.body : ""; editor.hidden = false; add.hidden = true; tx.focus(); };
    const close = () => { editing = null; editor.hidden = true; add.hidden = false; };
    add.addEventListener("click", () => open(null));
    cancel.addEventListener("click", close);
    editor.addEventListener("submit", async e => {
      e.preventDefault(); const body = tx.value.trim(); if (!body) return;
      save.disabled = true;
      try {
        const url = base(view.profile.id) + "/notes" + (editing ? "/" + encodeURIComponent(editing.id) : "");
        const data = await api(url, { method: editing ? "PUT" : "POST", body: JSON.stringify({ body }) });
        view.notes = data.notes || []; close(); renderNotes();
      } catch (_) { toast("Não foi possível guardar a nota."); }
      save.disabled = false;
    });
    card.append(editor);
    const list = el("div", "tm-fx-list"); card.append(list);
    function renderNotes() {
      list.replaceChildren();
      if (!view.notes.length) { list.append(el("p", "tm-fx-muted", "Sem notas.")); return; }
      for (const n of view.notes) {
        const row = el("div", "tm-fx-row");
        row.append(el("span", "tm-fx-date", tsLabel(n.created_at)));
        const body = el("div", "tm-fx-rbody"); body.append(el("p", "tm-fx-text tm-fx-pre", n.body));
        if (n.author_name) body.append(el("p", "tm-fx-muted", n.author_name));
        row.append(body);
        const more = el("div", "tm-fx-menu");
        const b = el("button", "tm-fx-more is-small", "⋯"); b.type = "button"; b.setAttribute("aria-label", "Ações da nota");
        const ml = el("div", "tm-fx-menu-list"); ml.hidden = true;
        const ed = el("button", "tm-fx-menu-item", "Editar"); ed.type = "button";
        ed.addEventListener("click", () => { ml.hidden = true; open(n); });
        const del = el("button", "tm-fx-menu-item is-danger", "Apagar"); del.type = "button";
        del.addEventListener("click", async () => {
          if (!del.classList.contains("is-confirming")) { del.classList.add("is-confirming"); del.textContent = "Apagar? Toca outra vez"; return; }
          try { const data = await api(base(view.profile.id) + "/notes/" + encodeURIComponent(n.id), { method: "DELETE" }); view.notes = data.notes || []; renderNotes(); }
          catch (_) { toast("Não foi possível apagar."); }
        });
        ml.append(ed, del);
        b.addEventListener("click", e => { e.stopPropagation(); ml.hidden = !ml.hidden; });
        more.append(b, ml); row.append(more);
        list.append(row);
      }
    }
    renderNotes();
    return card;
  }

  function assessmentsCard(view) {
    const card = el("section", "tm-fx-card");
    const head = el("div", "tm-fx-chead"); head.append(el("h3", "", "Avaliações"));
    if (view.assessments.length) head.append(el("span", "tm-fx-muted", "Última: " + dayLabel(view.assessments[0].date)));
    card.append(head);
    if (!view.assessments.length) { card.append(el("p", "tm-fx-muted", "Ainda sem avaliações.")); return card; }
    const list = el("div", "tm-fx-list");
    for (const a of view.assessments) {
      const row = el("div", "tm-fx-row");
      row.append(el("span", "tm-fx-date", dayLabel(a.date)));
      const vals = el("div", "tm-fx-vals");
      for (const [v, u] of [[a.weight_kg, "kg"], [a.fat_pct, "% MG"], [a.muscle_kg, "kg MM"]]) {
        if (v == null) continue; const s = el("span"); s.append(num(v), el("small", "", " " + u)); vals.append(s);
      }
      row.append(vals); list.append(row);
    }
    card.append(list);
    return card;
  }

  function publicationsCard(view) {
    const card = el("section", "tm-fx-card");
    const head = el("div", "tm-fx-chead"); head.append(el("h3", "", "Planos · publicações")); card.append(head);
    if (!view.publications.length) { card.append(el("p", "tm-fx-muted", "Ainda sem planos publicados.")); return card; }
    const list = el("div", "tm-fx-list");
    for (const p of view.publications) {
      const row = el("div", "tm-fx-row");
      row.append(el("span", "tm-fx-date", tsLabel(p.published_at)));
      const body = el("div", "tm-fx-rbody"); const line = el("p", "tm-fx-text");
      line.append(el("b", "", p.plan_type), document.createTextNode(p.state === "published" ? " · publicado" : ""));
      body.append(line);
      if (p.summary) body.append(el("p", "tm-fx-muted", p.summary));
      row.append(body); list.append(row);
    }
    card.append(list);
    return card;
  }

  function showAnamnesis(view) {
    const body = layer.querySelector(".tm-fx-body");
    const wrap = el("div", "tm-fx-anamnesis");
    const back = el("button", "tm-fx-plain tm-fx-back-link", "‹ Ficha"); back.type = "button";
    back.addEventListener("click", () => render(view));
    wrap.append(back);
    for (const sec of (view.form && view.form.sections) || []) {
      if (!sec.rows.length) continue;
      const card = el("section", "tm-fx-card"); card.append(el("h3", "", sec.title));
      const dl = el("dl", "tm-fx-kv tm-fx-kv-wide");
      for (const r of sec.rows) {
        if (r.type === "meals") {
          const v = (r.items || []).filter(i => i.time || i.text).map(i => i.label + (i.time ? " (" + i.time + ")" : "") + (i.text ? ": " + i.text : "")).join("\n");
          if (v) dl.append(el("dt", "", r.label), el("dd", "tm-fx-pre", v));
        } else dl.append(el("dt", "", r.label), el("dd", "tm-fx-pre", r.value));
      }
      card.append(dl); wrap.append(card);
    }
    body.replaceChildren(wrap); body.scrollTop = 0;
  }

  function render(view) {
    current = view;
    layer.querySelector(".tm-fx-title").textContent = "Ficha · " + view.profile.name;
    const body = layer.querySelector(".tm-fx-body");
    const grid = el("div", "tm-fx-grid");
    const main = el("div", "tm-fx-main");
    main.append(notesCard(view), assessmentsCard(view), publicationsCard(view));
    grid.append(profileCard(view), main);
    body.replaceChildren(grid);
  }

  async function load(athleteId) {
    const body = layer.querySelector(".tm-fx-body");
    if (!current) body.replaceChildren(el("p", "tm-fx-muted tm-fx-loading tm-loading", "A carregar ficha…"));
    try { render(await api(base(athleteId))); }
    catch (_) { body.replaceChildren(el("p", "tm-fx-muted tm-fx-loading", "Não foi possível abrir a ficha.")); }
  }

  function close() {
    if (!layer) return;
    layer.remove(); layer = null; current = null;
    document.documentElement.classList.remove("tm-fx-open");
    document.removeEventListener("keydown", onKey, true);
    if (lastFocus && lastFocus.focus) lastFocus.focus({ preventScroll: true });
  }
  function onKey(e) { if (e.key === "Escape") { e.preventDefault(); close(); } }

  function open() {
    const athleteId = $("athlete") && $("athlete").value;
    if (!athleteId) return;
    lastFocus = document.activeElement;
    close(); lastFocus = document.activeElement;
    layer = el("div", "tm-fx-layer");
    const panel = el("div", "tm-fx-panel"); panel.setAttribute("role", "dialog"); panel.setAttribute("aria-modal", "true"); panel.setAttribute("aria-labelledby", "tm-fx-title");
    const head = el("header", "tm-fx-head");
    const back = el("button", "tm-fx-back", "‹"); back.type = "button"; back.setAttribute("aria-label", "Voltar ao Planeamento");
    const title = el("strong", "tm-fx-title", "Ficha"); title.id = "tm-fx-title";
    const x = el("button", "tm-fx-close", "×"); x.type = "button"; x.setAttribute("aria-label", "Fechar a ficha");
    back.addEventListener("click", close); x.addEventListener("click", close);
    head.append(back, title, x);
    panel.append(head, el("div", "tm-fx-body"));
    layer.append(panel);
    layer.addEventListener("click", e => { if (e.target === layer) close(); else if (!e.target.closest(".tm-fx-menu")) layer.querySelectorAll(".tm-fx-menu-list").forEach(m => m.hidden = true); });
    document.body.append(layer);
    document.documentElement.classList.add("tm-fx-open");
    document.addEventListener("keydown", onKey, true);
    requestAnimationFrame(() => layer && layer.classList.add("is-in"));
    x.focus({ preventScroll: true });
    load(athleteId);
  }

  // 30/12/2026 (Raquel, canvas «Planeamento · Ficha no computador e no telemóvel»): a Ficha passa a ser a
  // última área do Planeamento, separada das outras por um traço (no telemóvel aparece no fim do menu de
  // áreas, pela barra de baixo). Tocar na fotografia do cliente também a abre. Sai o botão da linha do cliente.
  function mount() {
    const nav = $("backoffice-nav");
    const select = $("athlete");
    if (!nav || !select || $("tm-fx-open")) return;
    const sep = el("span", "tm-fx-sep"); sep.setAttribute("aria-hidden", "true");
    const btn = el("button", "tm-fx-tab", "Ficha"); btn.type = "button"; btn.id = "tm-fx-open";
    btn.setAttribute("aria-haspopup", "dialog");
    btn.addEventListener("click", open);
    nav.append(sep, btn);
    const avatar = $("tm-planning-avatar");
    if (avatar) {
      avatar.classList.add("tm-fx-photo");
      avatar.addEventListener("click", () => { if (select.value) open(); });
      avatar.addEventListener("keydown", e => { if ((e.key === "Enter" || e.key === " ") && select.value) { e.preventDefault(); open(); } });
    }
    const sync = () => {
      const on = !!select.value;
      btn.hidden = !on; sep.hidden = !on;
      if (avatar) {
        if (on) { avatar.setAttribute("role", "button"); avatar.tabIndex = 0; avatar.setAttribute("aria-label", "Abrir a ficha"); avatar.removeAttribute("aria-hidden"); }
        else { avatar.removeAttribute("role"); avatar.removeAttribute("tabindex"); avatar.removeAttribute("aria-label"); avatar.setAttribute("aria-hidden", "true"); }
      }
    };
    select.addEventListener("change", sync);
    new MutationObserver(sync).observe(select, { childList: true, attributes: true });
    setInterval(sync, 1500);
    sync();
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", mount); else mount();
  window.tmOpenAthleteFicha = open;
})();
