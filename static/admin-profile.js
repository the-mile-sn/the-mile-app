"use strict";
/* Ficha de cliente (11/12/2026): só disposição. Move os controlos que já existem
   (com os mesmos ids e handlers) para duas colunas: dados à esquerda; App, Equipa
   e Gestão do perfil à direita. Não cria pedidos nem altera dados. */
(() => {
  const panel = document.getElementById("tm-players-profile");
  if (!panel) return;
  const $ = id => document.getElementById(id);
  const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };

  let built = null;
  function build() {
    if (built) return built;
    const header = panel.querySelector(".tm-player-profile-header");
    const data = panel.querySelector(".tm-profile-data-section");
    const slot = $("tm-players-settings-slot");
    const photo = $("tm-players-loading-photo-card");
    const accessMgmt = $("tm-players-access-management");
    if (!header || !data || !slot || !photo || !accessMgmt) return null;
    panel.classList.add("tm-pf");

    const meta = el("div", "tm-pf-meta");
    header.querySelector(".tm-player-profile-identity-copy")?.append(meta);
    const actions = el("div", "tm-pf-head-actions");
    actions.append($("tm-players-profile-edit"));
    header.append(actions);

    const body = el("div", "tm-pf-body");
    const main = el("div", "tm-pf-main");
    const side = el("aside", "tm-pf-side");
    header.after(body); body.append(main, side);
    main.append(data);

    const card = (id, title) => {
      const c = el("section", "tm-pf-card"); c.id = id;
      const head = el("div", "tm-pf-card-head"); head.append(el("h4", "tm-pf-card-title", title));
      c.append(head); side.append(c); return c;
    };
    const app = card("tm-pf-app", "App");
    const appPill = el("span", "tm-pf-pill"); app.firstChild.append(appPill);
    const sections = el("div", "tm-pf-app-sections");
    const row = (label) => { const r = el("div", "tm-pf-row"); r.append(el("span", "tm-pf-row-label", label)); const v = el("div", "tm-pf-row-value"); r.append(v); return [r, v]; };
    const [userRow, userValue] = row("Utilizador");
    const [pwRow, pwValue] = row("Password");
    const [accRow, accValue] = row("Acesso");
    pwValue.append($("tm-players-password-toggle"));
    accValue.append($("tm-players-enter-app"), $("tm-players-access-toggle"));
    const pwForm = $("tm-players-password-form");
    const accessRows = el("div", "tm-pf-access-rows");
    accessRows.append(userRow, pwRow, pwForm, accRow);
    const permHost = el("div", "tm-pf-perm-host");
    app.append(sections, accessRows, photo, permHost, $("tm-players-access-feedback"));

    const team = card("tm-pf-team", "Equipa");
    const manage = card("tm-pf-manage", "Gestão do perfil");
    const manageActions = el("div", "tm-pf-manage-actions");
    manageActions.append($("tm-players-archive"));
    manage.append(manageActions);
    side.append(slot); // fica vazio: os blocos vêm para os cartões
    accessMgmt.hidden = true;
    const consultBox = el("div", "tm-pf-consult-app"); accessRows.after(consultBox);
    const manageExtra = el("div", "tm-pf-manage-extra"); manage.append(manageExtra);
    built = { header, meta, actions, app, appPill, sections, userRow, userValue, pwRow, accRow, permHost, team, slot, manage, manageExtra, consultBox };
    return built;
  }

  // Sem «piscar» (12/12/2026): a estrutura nova monta-se logo ao carregar a página, e a
  // ficha fica escondida enquanto carrega; aparece quando tem dados, acesso e Consulta.
  let revealTimer = 0;
  const reveal = () => { clearTimeout(revealTimer); panel.classList.remove("tm-pf-loading"); };
  window.tmProfileLoading = () => {
    build();
    cache = null; // dados da Consulta sempre atuais ao abrir
    panel.classList.add("tm-pf-loading");
    clearTimeout(revealTimer);
    revealTimer = setTimeout(reveal, 2500); // nunca fica escondida por um pedido lento
  };
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", () => build());
  else build();

  // Muda só o texto do rótulo, mantendo o ícone e o handler do botão.
  const setText = (button, text) => { const span = button?.querySelector("span"); if (span && span.textContent !== text) span.textContent = text; };

  window.tmProfileLayout = state => {
    const b = build();
    if (!b || !state?.athlete) return;
    const consultReady = paintConsulta(b, state);
    if (state.accessReady && consultReady !== false) requestAnimationFrame(reveal);
    const a = state.athlete, access = state.access;
    const consulta = a.service_mode === "consulta";
    panel.classList.toggle("is-consulta", consulta);
    panel.classList.toggle("is-editing", !!state.editing);

    // Blocos recriados a cada pintura: substituem os anteriores.
    const take = sel => b.slot.querySelector(sel);
    const type = take(".tm-player-client-type");
    const lang = b.slot.querySelector(".tm-player-language-default:not(.tm-player-client-type):not(.tm-player-care-team)");
    const perms = take(".tm-player-permissions");
    const care = take(".tm-player-care-team");
    if (type) { b.sections.querySelector(".tm-player-client-type")?.remove(); b.sections.prepend(type); }
    if (lang) { b.app.querySelector(".tm-pf-lang")?.remove(); lang.classList.add("tm-pf-lang"); b.accRow.after(lang); }
    if (perms) { b.permHost.replaceChildren(perms); }
    // Consulta: a seleção de opções pelo nutricionista não se usa (fica escondida; o valor mantém-se).
    const selection = b.permHost.querySelector('[aria-label="Ativar seleção de opções alimentares pelo nutricionista"]')?.closest(".tm-player-permission-row");
    if (selection) selection.hidden = consulta;
    if (care) { b.team.querySelector(".tm-player-care-team")?.remove(); b.team.append(care); }

    // Marcar consulta passa para o cabeçalho (Consulta), ao lado de Editar.
    const book = b.sections.querySelector(".tm-pf-book");
    if (book) { b.actions.querySelector(".tm-pf-book")?.remove(); if (consulta) b.actions.prepend(book); }

    const has = !!access, active = !!access?.active;
    b.appPill.textContent = !has ? "Sem app" : active ? "App ativa" : "Acesso bloqueado";
    b.appPill.className = "tm-pf-pill " + (!has ? "is-muted" : active ? "is-ok" : "is-warn");
    b.userValue.textContent = access?.username ? "@" + access.username : "";
    b.userRow.hidden = !access?.username;
    b.pwRow.hidden = !has; b.accRow.hidden = !has;
    // Sem conta na app: idioma e imagem de entrada não se aplicam (ficam escondidos).
    const langNow = b.app.querySelector(".tm-pf-lang");
    if (langNow) langNow.hidden = !langNow.querySelector(".tm-player-language-default-options");
    $("tm-players-loading-photo-card").hidden = !a.user_id;
    setText($("tm-players-password-toggle"), "Definir nova");
    setText($("tm-players-enter-app"), "Entrar na app");
    const langTitle = $("tm-player-initial-language-title"); if (langTitle) langTitle.textContent = "Idioma da app";
    const photoTitle = $("tm-player-loading-photo-title"); if (photoTitle) photoTitle.textContent = "Imagem de entrada";

    // Linha de contexto no cabeçalho: tipo · app · equipa/renovação.
    b.meta.replaceChildren();
    b.meta.append(el("span", "tm-pf-pill " + (consulta ? "is-consulta" : "is-acomp"), consulta ? "Consulta" : "Acompanhamento"));
    b.meta.append(el("span", "tm-pf-pill " + (!has ? "is-muted" : active ? "is-ok" : "is-warn"), b.appPill.textContent));
    const extra = [];
    if (!consulta && a.followup_plan) extra.push(a.followup_plan);
    if (!consulta && a.followup_renewal_date) extra.push("renova a " + new Date(a.followup_renewal_date + "T00:00:00").toLocaleDateString("pt-PT", { day: "numeric", month: "short" }).replace(/\./g, ""));
    if (extra.length) b.meta.append(el("span", "tm-pf-meta-text", extra.join(" · ")));
  };

  /* ---------- Ficha de Consulta na mesma ficha (12/12/2026) ----------
     Quem tem ficha de Consulta ligada vê aqui os contactos, o responsável, as
     consultas, «Juntar» e o histórico. Ao guardar, estes campos vão no mesmo
     pedido da ficha (campo «consult»); o servidor atualiza a ficha de Consulta. */
  const API = "/api/v2/admin/consult-clients";
  const MONTHS = ["jan","fev","mar","abr","mai","jun","jul","ago","set","out","nov","dez"];
  const fmtDay = d => { if (!d) return ""; const [y, m, day] = d.split("-"); return `${+day} ${MONTHS[+m - 1]} ${y}`; };
  const fmtTime = m => `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
  let csrf = "", professionals = null, cache = null, pending = null;
  async function api(path, options = {}) {
    if (!csrf) { const me = await fetch("/api/me", {cache: "no-store", credentials: "same-origin"}); csrf = (await me.json().catch(() => ({}))).csrf || ""; }
    const write = options.method && options.method !== "GET";
    const res = await fetch(path, {credentials: "same-origin", cache: "no-store", ...options,
      headers: {"Accept": "application/json", ...(write ? {"Content-Type": "application/json", "X-CSRF-Token": csrf} : {})}});
    const data = await res.json().catch(() => ({}));
    if (!res.ok) { const e = Error(ERRORS[data.error] || "Não foi possível concluir. Tenta novamente."); e.code = data.error; throw e; }
    return data;
  }
  const ERRORS = {invalid_merge: "Não é possível juntar estes perfis.", invalid_username: "O utilizador só pode ter letras.",
    username_taken: "Esse utilizador já existe.", invalid_password: "A palavra-passe tem de ter pelo menos 12 caracteres.",
    invalid_weight_kg: "Confirma o peso.", invalid_sex: "Escolhe o sexo."};

  const FIELDS = {
    contact: [["full_name", "Nome completo"], ["email", "Email", "email"], ["phone", "Telefone", "tel"]],
    guardian: [["guardian_name", "Nome"], ["guardian_relation", "Relação"], ["guardian_email", "Email", "email"], ["guardian_phone", "Telefone", "tel"]],
  };

  window.tmProfileConsultPayload = () => {
    const inputs = panel.querySelectorAll("[data-consult-field]");
    if (!inputs.length) return undefined;
    const out = {}; for (const i of inputs) out[i.dataset.consultField] = i.value.trim();
    cache = null; // volta a ler depois de guardar
    return out;
  };

  function fieldCard(key, label, value, editing, type, options) {
    const w = el("label", "profile-info-card tm-pf-field tm-pf-consult-field");
    w.append(el("small", "", label));
    if (!editing) { w.append(el("strong", "", value || "Por preencher")); return w; }
    let input;
    if (options) { input = el("select"); for (const [v, t] of options) { const o = el("option", "", t); o.value = v; input.append(o); } }
    else if (type === "textarea") input = el("textarea");
    else { input = el("input"); input.type = type || "text"; }
    input.value = value ?? ""; input.dataset.consultField = key; w.append(input); return w;
  }
  const groupBox = (title, cls) => {
    const g = el("section", "tm-pf-group tm-pf-consult " + (cls || ""));
    const h = el("div", "tm-pf-group-head"); h.append(el("h5", "tm-pf-group-title", title)); g.append(h);
    const grid = el("div", "tm-pf-grid"); g.append(grid); return [g, grid, h];
  };

  function paintConsulta(b, state) {
    const a = state.athlete, cid = a.consult_client_id;
    const host = $("tm-players-profile-fields");
    const consultLink = b.sections.querySelector(".tm-pf-consult-link");
    if (consultLink) consultLink.hidden = true; // tudo passa a estar nesta ficha
    if (!cid) { b.consultBox.replaceChildren(); b.manageExtra.replaceChildren(); return true; }
    if (cache?.id === cid) { if (!cache.failed) paint(b, state, cache, host); return true; }
    if (pending === cid) return false;
    pending = cid;
    Promise.all([api(`${API}/${encodeURIComponent(cid)}`), professionals ? null : api("/api/v2/admin/appointments/catalog").catch(() => ({}))])
      .then(([c, cat]) => { if (cat) professionals = cat.professionals || []; cache = c; })
      .catch(() => { cache = null; })
      .finally(() => { pending = null; const st = window.tmProfileState?.(); if (st?.athlete?.consult_client_id === cid) { if (!cache) cache = {id: cid, failed: true}; window.tmProfileLayout(st); } });
    return false;
  }

  function paint(b, state, c, host) {
    const editing = !!state.editing, a = state.athlete;
    if (!host.querySelector(".tm-pf-consult-field")) {
      // Dados pessoais: nome completo, email e telefone.
      const dados = host.querySelector(".tm-pf-group .tm-pf-grid");
      for (const [k, label, type] of FIELDS.contact) dados?.append(fieldCard(k, label, c[k], editing, type));
      // Responsável (quando a marcação é feita por outra pessoa).
      const hasGuardian = FIELDS.guardian.some(([k]) => c[k]);
      const notes = host.querySelector(".tm-pf-notes");
      if (hasGuardian || editing) {
        const [g, grid] = groupBox("Responsável", "tm-pf-guardian");
        for (const [k, label, type] of FIELDS.guardian) grid.append(fieldCard(k, label, c[k], editing, type));
        notes ? notes.before(g) : host.append(g);
      }
      // Notas escritas na ficha de Consulta: ficam junto às notas internas.
      if (c.notes || (editing && c.notes)) {
        notes?.querySelector(".tm-pf-grid")?.append(fieldCard("notes", "Da ficha de Consulta", c.notes, editing, "textarea"));
      }
      // Consultas: marcações. A nutricionista é a responsável da Equipa (17/12/2026): uma só atribuição.
      const [g, grid, head] = groupBox("Consultas", "tm-pf-bookings");
      head.append(el("span", "tm-pf-chip", `${c.bookings_count || 0} no total`));
      const list = el("div", "tm-pf-booking-list");
      const today = new Date().toISOString().slice(0, 10);
      // Registos de consultas anteriores (16/12/2026): só data e notas, na mesma lista.
      const addPast = el("button", "tm-pf-btn tm-pf-add-past", "+ Consulta anterior"); addPast.type = "button";
      head.append(addPast);
      const pastForm = noteForm(c, null); pastForm.hidden = true; g.append(pastForm);
      addPast.addEventListener("click", e => { e.stopPropagation(); pastForm.hidden = !pastForm.hidden; if (!pastForm.hidden) pastForm.querySelector("input")?.focus(); });
      const entries = [...(c.bookings || [])].map(bk => ({day: bk.day, min: bk.start_minute, bk}))
        .concat((c.history_notes || []).map(n => ({day: n.day, min: -1, n})))
        .sort((x, y) => y.day.localeCompare(x.day) || y.min - x.min);
      for (const {bk, n} of entries) {
        if (n) { list.append(...pastRow(c, n)); continue; }
        const row = el("div", "tm-pf-booking" + (bk.day >= today && bk.status !== "cancelled" ? " is-next" : ""));
        const left = el("div", "tm-pf-booking-copy");
        left.append(el("strong", "", `${fmtDay(bk.day)} · ${fmtTime(bk.start_minute)}`),
          el("span", "", [bk.service_name, bk.mode === "online" ? "Online" : "Presencial", bk.professional_name].filter(Boolean).join(" · ")));
        const tag = bk.status === "cancelled" ? "Cancelada" : bk.no_show ? "Faltou" : bk.day >= today ? "Próxima" : (bk.kind === "shopify" ? "Paga no site" : "Marcada no backoffice");
        row.append(left, el("span", "tm-pf-pill" + (bk.status === "cancelled" ? " is-muted" : bk.no_show ? " is-missed" : bk.day >= today ? " is-ok" : ""), tag));
        // Histórico da marcação (faltas, reagendamentos…): abre ao tocar.
        const hist = el("div", "tm-pf-booking-history"); hist.hidden = true;
        row.tabIndex = 0; row.setAttribute("role", "button"); row.setAttribute("aria-expanded", "false");
        const toggle = () => { hist.hidden = !hist.hidden; row.setAttribute("aria-expanded", String(!hist.hidden)); if (!hist.hidden && !hist.dataset.loaded) loadHistory(bk, hist); };
        row.addEventListener("click", toggle);
        row.addEventListener("keydown", e => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); toggle(); } });
        list.append(row, hist);
      }
      if (!list.childElementCount) list.append(el("p", "tm-pf-empty", "Sem consultas."));
      g.append(list);
      host.append(g);
    }
    paintAccess(b, state, c);
    paintManage(b, c);
  }

  // Registo anterior: linha (abre as notas) e formulário (criar/editar).
  function refreshConsult() {
    cache = null;
    const host = $("tm-players-profile-fields");
    host?.querySelectorAll(".tm-pf-consult, .tm-pf-consult-field").forEach(n => n.remove());
    const st = window.tmProfileState?.(); if (st) window.tmProfileLayout(st);
  }
  function noteForm(c, n) {
    const f = el("form", "tm-pf-past-form");
    const d = el("input"); d.type = "date"; d.required = true; d.max = new Date().toISOString().slice(0, 10); d.value = n ? n.day : ""; d.setAttribute("aria-label", "Data da consulta");
    const t = el("textarea"); t.rows = 4; t.required = true; t.placeholder = "Notas da consulta"; t.value = n ? n.note : ""; t.setAttribute("aria-label", "Notas da consulta");
    const acts = el("div", "tm-pf-form-actions");
    const msg = el("p", "tm-pf-msg");
    const cancel = el("button", "tm-pf-btn", "Cancelar"); cancel.type = "button";
    const save = el("button", "tm-pf-btn is-primary", "Guardar"); save.type = "submit";
    if (n) { const del = el("button", "tm-pf-btn is-danger", "Apagar"); del.type = "button"; acts.append(del);
      del.addEventListener("click", async () => { if (!confirm("Apagar este registo anterior?")) return; try { await api(`${API}/${c.id}/history-notes/${n.id}`, {method: "DELETE"}); refreshConsult(); } catch (e) { msg.textContent = e.message; } }); }
    acts.append(cancel, save);
    f.append(d, t, acts, msg);
    f.addEventListener("click", e => e.stopPropagation());
    cancel.addEventListener("click", () => { f.hidden = true; if (!n) { d.value = ""; t.value = ""; } msg.textContent = ""; });
    f.addEventListener("submit", async e => {
      e.preventDefault(); save.disabled = true; msg.textContent = "";
      try {
        const body = {day: d.value, note: t.value};
        if (n) await api(`${API}/${c.id}/history-notes/${n.id}`, {method: "PUT", body: JSON.stringify({...body, version: n.version})});
        else await api(`${API}/${c.id}/history-notes`, {method: "POST", body: JSON.stringify(body)});
        refreshConsult();
      } catch (err) { msg.textContent = err.code === "invalid_date" ? "Escolhe uma data até hoje." : err.code === "invalid_note" ? "Escreve as notas." : err.message; save.disabled = false; }
    });
    return f;
  }
  function pastRow(c, n) {
    const row = el("div", "tm-pf-booking is-past");
    const left = el("div", "tm-pf-booking-copy");
    left.append(el("strong", "", fmtDay(n.day)), el("span", "tm-pf-past-preview", n.note.split("\n")[0]));
    row.append(left, el("span", "tm-pf-pill is-past", "Registo anterior"));
    const box = el("div", "tm-pf-booking-history tm-pf-past-open"); box.hidden = true;
    const text = el("p", "tm-pf-past-text", n.note);
    const edit = el("button", "tm-pf-btn", "Editar"); edit.type = "button";
    const form = noteForm(c, n); form.hidden = true;
    edit.addEventListener("click", e => { e.stopPropagation(); form.hidden = false; text.hidden = true; edit.hidden = true; });
    box.append(text, edit, form);
    row.tabIndex = 0; row.setAttribute("role", "button"); row.setAttribute("aria-expanded", "false");
    const toggle = () => { box.hidden = !box.hidden; row.setAttribute("aria-expanded", String(!box.hidden)); };
    row.addEventListener("click", toggle);
    row.addEventListener("keydown", e => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); toggle(); } });
    return [row, box];
  }

  const HIST = {created: "Marcada no backoffice", paid: "Paga no site", rescheduled: "Reagendada", cancelled: "Cancelada",
    refunded: "Reembolsada no Shopify", order_cancelled: "Encomenda cancelada no Shopify", confirmed: "Presença confirmada",
    no_show: "Faltou", renamed: "Nome na agenda", visit_kind: "Tipo de consulta"};
  async function loadHistory(bk, host) {
    host.dataset.loaded = "1"; host.replaceChildren(el("p", "tm-pf-empty", "A carregar…"));
    try {
      const data = await api(`/api/v2/admin/appointments/bookings/${encodeURIComponent(bk.id)}/history?source=${bk.kind === "shopify" ? "shopify" : "manual"}`);
      host.replaceChildren();
      const w = x => x ? `${fmtDay(x.day)}, ${x.start}` : "";
      for (const e of data.events) {
        let text = HIST[e.action] || e.action;
        if (e.action === "rescheduled" && e.from && e.to) text += `: ${w(e.from)} → ${w(e.to)}`;
        if (e.action === "no_show" && e.to) text += ` (${w(e.to)})`;
        if (e.action === "renamed" && e.name) text += `: ${e.name}`;
        if (e.action === "visit_kind") text += `: ${e.first_visit ? "1.ª consulta" : "seguimento"}`;
        const at = new Date(e.at * 1000);
        const p = el("p", "tm-pf-history-row");
        p.append(el("span", "tm-pf-history-at", `${at.getDate()} ${MONTHS[at.getMonth()]} ${String(at.getHours()).padStart(2, "0")}:${String(at.getMinutes()).padStart(2, "0")}`), el("span", "", text + (e.by ? ` · ${e.by}` : "")));
        host.append(p);
      }
      if (!data.events.length) host.append(el("p", "tm-pf-empty", "Sem histórico."));
    } catch (err) { host.replaceChildren(el("p", "tm-pf-empty", err.message)); delete host.dataset.loaded; }
  }

  // Sem login: «Criar acesso» na própria ficha (mesmo pedido que a ficha de Consulta usava).
  function paintAccess(b, state, c) {
    b.consultBox.replaceChildren();
    if (state.access || c.status === "archived") return;
    const r = el("div", "tm-pf-row"); r.append(el("span", "tm-pf-row-label", "Acesso à app"));
    const v = el("div", "tm-pf-row-value"); r.append(v);
    const start = el("button", "tm-pf-btn", "Criar acesso"); start.type = "button"; v.append(start);
    const form = el("form", "tm-pf-access-form"); form.hidden = true;
    const add = (label, name, type) => { const l = el("label", "tm-pf-mini"); l.append(el("small", "", label)); const i = el("input"); i.name = name; i.type = type || "text"; if (name === "weight_kg") i.inputMode = "decimal"; l.append(i); form.append(l); return i; };
    add("Utilizador (só letras)", "username");
    add("Palavra-passe (mín. 12)", "password", "password");
    if (c.weight_kg == null || c.weight_kg === "") add("Peso inicial (kg)", "weight_kg");
    if (!c.sex) { const l = el("label", "tm-pf-mini"); l.append(el("small", "", "Sexo")); const s = el("select"); s.name = "sex"; for (const [vv, t] of [["", "—"], ["F", "Feminino"], ["M", "Masculino"]]) { const o = el("option", "", t); o.value = vv; s.append(o); } l.append(s); form.append(l); }
    const acts = el("div", "tm-pf-form-actions");
    const ok = el("button", "tm-pf-btn is-primary", "Criar acesso"); ok.type = "submit";
    const cancel = el("button", "tm-pf-btn", "Cancelar"); cancel.type = "button";
    const msg = el("p", "tm-pf-msg");
    acts.append(cancel, ok); form.append(acts, msg);
    start.addEventListener("click", () => { start.hidden = true; form.hidden = false; form.querySelector("input")?.focus(); });
    cancel.addEventListener("click", () => { start.hidden = false; form.hidden = true; msg.textContent = ""; });
    form.addEventListener("submit", async ev => {
      ev.preventDefault();
      const payload = {}; for (const i of form.querySelectorAll("[name]")) payload[i.name] = i.value.trim();
      if (payload.weight_kg != null) payload.weight_kg = payload.weight_kg.replace(",", ".");
      ok.disabled = true; msg.textContent = "";
      try { await api(`${API}/${c.id}/app-access`, {method: "POST", body: JSON.stringify(payload)}); cache = null; window.tmOpenPlayerProfile?.(state.athlete.id); }
      catch (e) { msg.textContent = e.message; ok.disabled = false; }
    });
    b.consultBox.append(r, form);
  }

  // Gestão: juntar a outro perfil de Consulta e histórico de alterações.
  function paintManage(b, c) {
    if (b.manageExtra.dataset.for === c.id + ":" + c.version) return;
    b.manageExtra.dataset.for = c.id + ":" + c.version;
    b.manageExtra.replaceChildren();
    if (c.status !== "archived") {
      const row = el("div", "tm-pf-merge");
      const target = el("select"); target.setAttribute("aria-label", "Juntar a outro perfil");
      target.append(new Option("Juntar a outro perfil…", ""));
      const go = el("button", "tm-pf-btn", "Juntar"); go.type = "button"; go.disabled = true;
      target.addEventListener("change", () => { go.disabled = !target.value; });
      api(`${API}?status=active`).then(d => { for (const o of (d.clients || []).filter(x => x.id !== c.id)) target.append(new Option(`${o.name}${o.email ? " · " + o.email : ""}`, o.id)); }).catch(() => {});
      const msg = el("p", "tm-pf-msg");
      go.addEventListener("click", async () => {
        if (!target.value || !confirm("As consultas deste perfil passam para o perfil escolhido e este fica arquivado. Continuar?")) return;
        go.disabled = true;
        try { await api(`${API}/${c.id}/merge`, {method: "POST", body: JSON.stringify({target_id: target.value})}); cache = null; location.href = "/admin-microcycles?nav=players"; }
        catch (e) { msg.textContent = e.message; go.disabled = false; }
      });
      row.append(target, go); b.manageExtra.append(row, msg);
    }
    const LABEL = {app_linked: "Ligado ao perfil da app", app_access_created: "Acesso à app criado", created: "Perfil criado", updated: "Dados alterados", status: "Estado alterado",
      merged_into: "Junto a outro perfil", merged_from: "Recebeu outro perfil", booking_linked: "Marcação associada", profile_created: "Perfil criado em Clientes", profile_replaced: "Perfil substituído"};
    if (c.events?.length) {
      const hist = el("details", "tm-pf-history"); hist.append(el("summary", "", "Histórico de alterações"));
      for (const ev of c.events) hist.append(el("p", "", `${new Date(ev.at * 1000).toLocaleString("pt-PT")} · ${LABEL[ev.action] || ev.action}${ev.actor === "system" ? " (automático)" : ""}`));
      b.manageExtra.append(hist);
    }
  }
})();

/* Ao editar a ficha (16/12/2026): «Guardar alterações» fica sempre à vista no fundo do ecrã
   e sair com alterações por guardar pede confirmação. */
(() => {
  const panel = document.getElementById("tm-players-profile");
  if (!panel) return;
  let dirty = false;
  const mark = e => { if (panel.classList.contains("is-editing") && e.target.closest?.("input,select,textarea")) dirty = true; };
  panel.addEventListener("input", mark, true);
  panel.addEventListener("change", mark, true);
  new MutationObserver(() => { if (!panel.classList.contains("is-editing")) dirty = false; })
    .observe(panel, {attributes: true, attributeFilter: ["class", "hidden"]});
  const guard = e => {
    if (!dirty || !panel.classList.contains("is-editing") || panel.hidden) return;
    if (confirm("Tens alterações por guardar. Sair sem guardar?")) { dirty = false; return; }
    e.preventDefault(); e.stopImmediatePropagation();
  };
  document.getElementById("tm-players-profile-back")?.addEventListener("click", guard, true);
  // Menu lateral e barra de baixo: mesma pergunta antes de mudar de área.
  document.addEventListener("click", e => {
    const nav = e.target.closest?.(".tm-admin-sidebar a, .tm-admin-sidebar button, .tm-tabbar a, .tm-tabbar > button, #tm-dashboard-return button");
    if (nav) guard(e);
  }, true);
  window.addEventListener("beforeunload", e => { if (dirty && panel.classList.contains("is-editing") && !panel.hidden) { e.preventDefault(); e.returnValue = ""; } });
})();

/* Definições › Equipa (17/12/2026): cada profissional da agenda ligada à sua conta do backoffice.
   Só administradores. Uma profissional ligada passa a ser a mesma pessoa na Equipa de cada cliente. */
(() => {
  const host = document.getElementById("tm-settings-team-list");
  const page = document.getElementById("tm-admin-settings");
  if (!host || !page) return;
  const feedback = document.getElementById("tm-settings-team-feedback");
  const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };
  let csrf = "", loading = false;
  async function api(options = {}) {
    if (!csrf) { const me = await fetch("/api/me", {cache: "no-store", credentials: "same-origin"}); csrf = (await me.json().catch(() => ({}))).csrf || ""; }
    const write = options.method && options.method !== "GET";
    const res = await fetch("/api/v2/admin/team-links", {credentials: "same-origin", cache: "no-store", ...options,
      headers: {"Accept": "application/json", ...(write ? {"Content-Type": "application/json", "X-CSRF-Token": csrf} : {})}});
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw Error("Não foi possível guardar. Tenta novamente.");
    return data;
  }
  const initials = n => (n || "?").split(/\s+/).filter(Boolean).slice(0, 2).map(w => w[0].toUpperCase()).join("");
  function paint(data) {
    host.replaceChildren();
    const profs = (data.professionals || []).filter(p => p.active || p.user_id);
    if (!profs.length) { host.append(el("p", "tm-team-empty", "Ainda não há profissionais na agenda.")); return; }
    for (const p of profs) {
      const row = el("div", "tm-team-row");
      const who = el("div", "tm-team-who");
      who.append(el("span", "tm-team-avatar", initials(p.name)));
      const copy = el("div", "tm-team-copy");
      copy.append(el("strong", "", p.name), el("span", "tm-team-pill " + (p.user_id ? "is-linked" : "is-none"), p.user_id ? "Com conta" : "Sem conta"));
      who.append(copy);
      const label = el("label", "tm-team-field");
      label.append(el("span", "", "Conta do backoffice"));
      const select = el("select", "tm-team-select");
      select.append(new Option("Sem conta", ""));
      for (const a of data.accounts || []) select.append(new Option(a.name || a.email || "Conta", a.id));
      select.value = p.user_id || "";
      select.addEventListener("change", async () => {
        select.disabled = true; feedback.textContent = "";
        try { paint(await api({method: "PUT", body: JSON.stringify({professional_id: p.id, user_id: select.value || null})})); feedback.textContent = "Guardado."; }
        catch (e) { feedback.textContent = e.message; select.disabled = false; select.value = p.user_id || ""; }
      });
      label.append(select);
      row.append(who, label);
      host.append(row);
    }
  }
  async function load() {
    if (loading || page.hidden) return;
    loading = true;
    try { paint(await api()); } catch (e) { feedback.textContent = "Não foi possível carregar a equipa."; }
    finally { loading = false; }
  }
  new MutationObserver(load).observe(page, {attributes: true, attributeFilter: ["hidden"]});
  load();
})();
