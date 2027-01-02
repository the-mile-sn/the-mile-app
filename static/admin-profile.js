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
    // 01/01/2027: «‹» no próprio cabeçalho, como em Planos. Usa o botão partilhado (mesmos handlers e guardas).
    const shared = $("tm-players-profile-back");
    if (shared) {
      const back = el("button", "tm-pf-back");
      back.type = "button";
      back.setAttribute("aria-label", shared.getAttribute("aria-label") || "Voltar à lista de clientes");
      back.title = back.getAttribute("aria-label");
      back.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14.5 6.5 9 12l5.5 5.5"/></svg>';
      back.addEventListener("click", () => shared.click());
      header.prepend(back);
    }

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
    app.append(sections, accessRows, $("tm-players-access-feedback"));
    // 02/01/2027 (Raquel): tudo o que personaliza a app do cliente fica num cartão próprio.
    const experience = card("tm-pf-experience", "Experiência na app");
    const expRows = el("div", "tm-pf-exp-rows");
    const langHost = el("div", "tm-pf-exp-lang"), equivHost = el("div", "tm-pf-exp-equiv");
    langHost.style.display = equivHost.style.display = "contents";
    expRows.append(langHost, photo, permHost, equivHost);
    experience.append(expRows);

    // 27/12/2026 (Raquel): Equipa e Gestão do perfil passam para a coluna da esquerda, num cartão por baixo
    // dos dados, para as duas colunas ficarem equilibradas (à direita fica só a App).
    const lower = el("div", "tm-pf-lower"); main.append(lower);
    const team = card("tm-pf-team", "Equipa"); lower.append(team);
    const manage = card("tm-pf-manage", "Gestão do perfil"); lower.append(manage);
    const manageActions = el("div", "tm-pf-manage-actions");
    manageActions.append($("tm-players-archive"));
    manage.append(manageActions);
    side.append(slot); // fica vazio: os blocos vêm para os cartões
    accessMgmt.hidden = true;
    const consultBox = el("div", "tm-pf-consult-app"); accessRows.after(consultBox);
    const manageExtra = el("div", "tm-pf-manage-extra"); manage.append(manageExtra);
    built = { header, meta, actions, app, appPill, sections, userRow, userValue, pwRow, accRow, permHost, team, slot, manage, manageExtra, consultBox, experience, langHost, equivHost };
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

  function info(target, text) {
    if (!target || !text || target.parentElement?.classList.contains("tm-pf-info-wrap")) return;
    const wrap = el("span", "tm-pf-info-wrap");
    target.replaceWith(wrap); wrap.append(target);
    const tip = el("button", "tm-pf-info", "i"); tip.type = "button";
    tip.dataset.tip = text; tip.setAttribute("aria-label", "Sobre " + target.textContent.trim() + ": " + text);
    wrap.append(tip);
  }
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
    const lang = b.slot.querySelector(".tm-player-language-default:not(.tm-player-client-type):not(.tm-player-care-team):not(.tm-player-equivalents)");
    const equiv = take(".tm-player-equivalents");
    const perms = take(".tm-player-permissions");
    const care = take(".tm-player-care-team");
    if (type) { b.sections.querySelector(".tm-player-client-type")?.remove(); b.sections.prepend(type); }
    if (lang) { lang.classList.add("tm-pf-lang"); b.langHost.replaceChildren(lang); }
    if (equiv) { equiv.classList.add("tm-pf-lang"); b.equivHost.replaceChildren(equiv); }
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
    const langNow = b.langHost.querySelector(".tm-pf-lang");
    if (langNow) langNow.hidden = !langNow.querySelector(".tm-player-language-default-options");
    $("tm-players-loading-photo-card").hidden = !a.user_id;
    setText($("tm-players-password-toggle"), "Definir nova");
    setText($("tm-players-enter-app"), "Entrar na app");
    const langTitle = $("tm-player-initial-language-title"); if (langTitle) langTitle.textContent = "Idioma da app";
    const photoTitle = $("tm-player-loading-photo-title"); if (photoTitle) photoTitle.textContent = "Imagem de entrada";
    // «i» com a explicação de cada opção (passar o rato ou tocar).
    info(langTitle, "Idioma com que a app abre. Se o cliente escolher outro na app, fica o dele.");
    info(photoTitle, "Fotografia que aparece no ecrã de entrada da app.");
    for (const row of b.permHost.querySelectorAll(".tm-player-permission-row")) {
      info(row.querySelector(".tm-player-permission-name"), row.querySelector(".tm-player-permission-description")?.textContent || "");
    }
    info($("tm-player-equivalents-title"), "Quantidades equivalentes dos acompanhamentos (arroz, massa, batata…) calculadas por hidratos ou por energia.");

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
  const ERRORS = {invalid_merge: "Não é possível juntar estes perfis.",
    assessment_same_day: "A outra ficha já tem uma avaliação nesse dia: não dá para mudar esta consulta.",
    client_archived: "Essa ficha está arquivada.", invalid_username: "O utilizador só pode ter letras.",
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
      // Consultas (27/12/2026, canvas aprovado): as consultas e os registos anteriores vivem na ficha de Consultas;
      // aqui fica um resumo com o atalho. As marcações (com histórico e «Mudar para outra ficha») continuam
      // disponíveis aqui, fechadas, em «Ver marcações».
      const [g, , head] = groupBox("Consultas", "tm-pf-bookings tm-pf-consult-summary");
      g.querySelector(".tm-pf-grid")?.remove();
      const today = new Date().toISOString().slice(0, 10);
      const live = (c.bookings || []).filter(bk => bk.status !== "cancelled");
      const next = live.filter(bk => bk.day >= today).sort((x, y) => x.day.localeCompare(y.day) || x.start_minute - y.start_minute)[0];
      const notesN = (c.history_notes || []).length;
      const line = [next ? `Próxima a ${fmtDay(next.day).replace(/ \d{4}$/, "")}` : "Sem consulta marcada",
        live.length ? `${live.length} ${live.length === 1 ? "marcação" : "marcações"}` : "",
        notesN ? `${notesN} ${notesN === 1 ? "registo anterior" : "registos anteriores"}` : ""].filter(Boolean).join(" · ");
      const go = el("a", "tm-pf-link", "Ver na ficha de Consultas ›"); go.href = "/admin-consultas?client=" + encodeURIComponent(c.id);
      head.append(go);
      g.append(el("p", "tm-pf-consult-line", line));
      const list = el("div", "tm-pf-booking-list"); list.hidden = true;
      if ((c.bookings || []).length) {
        const toggle = el("button", "tm-pf-btn tm-pf-bookings-toggle", `Ver marcações (${c.bookings.length})`); toggle.type = "button";
        toggle.setAttribute("aria-expanded", "false");
        toggle.addEventListener("click", () => { list.hidden = !list.hidden; toggle.setAttribute("aria-expanded", String(!list.hidden)); toggle.textContent = list.hidden ? `Ver marcações (${c.bookings.length})` : "Esconder marcações"; });
        g.append(toggle);
      }
      const entries = [...(c.bookings || [])].sort((x, y) => y.day.localeCompare(x.day) || y.start_minute - x.start_minute);
      for (const bk of entries) {
        const row = el("div", "tm-pf-booking" + (bk.day >= today && bk.status !== "cancelled" ? " is-next" : ""));
        const left = el("div", "tm-pf-booking-copy");
        left.append(el("strong", "", `${fmtDay(bk.day)} · ${fmtTime(bk.start_minute)}`),
          el("span", "", [bk.service_name, bk.mode === "online" ? "Online" : "Presencial", bk.professional_name].filter(Boolean).join(" · ")));
        const tag = bk.status === "cancelled" ? "Cancelada" : bk.no_show ? "Faltou" : bk.day >= today ? "Próxima" : (bk.kind === "shopify" ? "Paga no site" : "Marcada no backoffice");
        row.append(left, el("span", "tm-pf-pill" + (bk.status === "cancelled" ? " is-muted" : bk.no_show ? " is-missed" : bk.day >= today ? " is-ok" : ""), tag));
        // Histórico da marcação (faltas, reagendamentos…): abre ao tocar.
        const hist = el("div", "tm-pf-booking-history"); hist.hidden = true;
        const histBody = el("div"); hist.append(histBody);
        if (c.status !== "archived" && !document.documentElement.classList.contains("tm-staff")) hist.append(moveRow(c, bk));
        row.tabIndex = 0; row.setAttribute("role", "button"); row.setAttribute("aria-expanded", "false");
        const toggle = () => { hist.hidden = !hist.hidden; row.setAttribute("aria-expanded", String(!hist.hidden)); if (!hist.hidden && !histBody.dataset.loaded) loadHistory(bk, histBody); };
        row.addEventListener("click", toggle);
        row.addEventListener("keydown", e => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); toggle(); } });
        list.append(row, hist);
      }
      g.append(list);
      host.append(g);
    }
    paintAccess(b, state, c);
    paintManage(b, c);
  }

  // Mudar esta marcação para outra ficha (18/12/2026): o registo da consulta e a avaliação vão com ela.
  function moveRow(c, bk) {
    const box = el("div", "tm-pf-merge tm-pf-move");
    box.addEventListener("click", e => e.stopPropagation());
    const target = el("select"); target.setAttribute("aria-label", "Mudar esta marcação para outra ficha");
    target.append(new Option("Mudar para outra ficha…", ""));
    const go = el("button", "tm-pf-btn", "Mudar"); go.type = "button"; go.disabled = true;
    const msg = el("p", "tm-pf-msg");
    let loaded = false;
    target.addEventListener("focus", () => {
      if (loaded) return; loaded = true;
      api(`${API}?status=active`).then(d => { for (const o of (d.clients || []).filter(x => x.id !== c.id)) target.append(new Option(`${o.name}${o.email ? " · " + o.email : ""}`, o.id)); }).catch(() => { loaded = false; });
    });
    target.addEventListener("change", () => { go.disabled = !target.value; });
    go.addEventListener("click", async () => {
      const name = target.selectedOptions[0]?.textContent.split(" · ")[0] || "";
      if (!target.value || !confirm(`Passar a consulta de ${fmtDay(bk.day)} para a ficha de ${name}? O registo dessa consulta e a avaliação vão com ela.`)) return;
      go.disabled = true; msg.textContent = "";
      try { await api(`${API}/link`, {method: "POST", body: JSON.stringify({kind: bk.kind, booking_id: bk.id, client_id: target.value})}); refreshConsult(); }
      catch (e) { msg.textContent = e.message; go.disabled = false; }
    });
    box.append(target, go, msg);
    return box;
  }

  // Registo anterior: linha (abre as notas) e formulário (criar/editar).
  function refreshConsult() {
    cache = null;
    const host = $("tm-players-profile-fields");
    host?.querySelectorAll(".tm-pf-consult, .tm-pf-consult-field").forEach(n => n.remove());
    const st = window.tmProfileState?.(); if (st) window.tmProfileLayout(st);
  }
  const HIST = {created: "Marcada no backoffice", paid: "Paga no site", rescheduled: "Reagendada", cancelled: "Cancelada",
    refunded: "Reembolsada no Shopify", order_cancelled: "Encomenda cancelada no Shopify", confirmed: "Presença confirmada",
    no_show: "Faltou", renamed: "Nome na agenda", visit_kind: "Tipo de consulta"};
  async function loadHistory(bk, host) {
    host.dataset.loaded = "1"; host.replaceChildren(el("p", "tm-pf-empty tm-loading", "A carregar…"));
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
    const r = el("div", "tm-pf-row tm-pf-access-start"); r.append(el("span", "tm-pf-row-label", "Acesso à app"));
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
        if (!target.value || !confirm("As consultas deste perfil (marcações, registos, avaliações e formulário) passam para o perfil escolhido e este fica arquivado. Continuar?")) return;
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

/* Definições › Equipa (17-18/12/2026): contas do backoffice (administradores e nutricionistas),
   os acessos de cada nutricionista e a ligação de cada profissional da agenda à sua conta.
   Só administradores. Não envia emails: o link de ativação aparece aqui para ser enviado à mão. */
(() => {
  // Aspeto (19/12/2026): um interruptor «Modo escuro» em vez de dois botões (que continuam a fazer a troca).
  const themeSwitch = document.getElementById("tm-appearance-switch");
  if (themeSwitch && !themeSwitch.dataset.ready) {
    themeSwitch.dataset.ready = "1";
    const sync = () => themeSwitch.setAttribute("aria-checked", String(document.documentElement.dataset.adminTheme !== "light"));
    themeSwitch.addEventListener("click", () => {
      const next = document.documentElement.dataset.adminTheme === "light" ? "dark" : "light";
      document.querySelector(`[data-admin-theme-choice="${next}"]`)?.click();
      sync();
    });
    new MutationObserver(sync).observe(document.documentElement, {attributes: true, attributeFilter: ["data-admin-theme"]});
    sync();
  }
  const host = document.getElementById("tm-settings-team-list");
  const page = document.getElementById("tm-admin-settings");
  if (!host || !page) return;
  const feedback = document.getElementById("tm-settings-team-feedback");
  const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };
  const AREAS = [
    ["consultas", "Consultas", {none: "Sem acesso", own: "Só as suas", all: "Todas"}],
    ["agenda", "Agenda", {none: "Sem acesso", own: "Só a sua", all: "Todas"}],
    ["acompanhamentos", "Acompanhamentos", {none: "Sem acesso", own: "Só os atribuídos", all: "Todos"}],
    ["planeamento", "Planeamento", {none: "Sem acesso", own: "Só os atribuídos", all: "Todos"}],
    ["planos", "Planos alimentares", {none: "Sem acesso", own: "Só os seus", all: "Todos"}],
    ["avaliacoes", "Avaliações", {none: "Sem acesso", own: "Só as suas", all: "Todas"}],
    // «Formulários» saiu (18/12/2026): a anamnese segue Consultas e os formulários dos acompanhamentos seguem Planeamento.
    // O valor guardado mantém-se no servidor (volta quando houver formulários próprios para as clientes de consulta).
    ["mensagens", "Mensagens", {none: "Sem acesso", own: "Só as suas", all: "Todas"}],
    ["app", "Acesso à app das clientes", {none: "Sem acesso", own: "Só as suas", all: "Todas"}],
    ["criar", "Criar clientes", {none: "Não", consulta: "Consulta", ambos: "Consulta e acompanhamento"}],
  ];
  const ERR = {invalid_account: "Confirma o nome e o email.", email_exists: "Já existe uma conta com este email.",
    invalid_access: "Acessos inválidos.", forbidden: "Só administradores podem alterar a equipa."};
  let csrf = "", loading = false, state = {team: null, links: null, open: null, link: null};
  async function api(url, options = {}) {
    if (!csrf) { const me = await fetch("/api/me", {cache: "no-store", credentials: "same-origin"}); csrf = (await me.json().catch(() => ({}))).csrf || ""; }
    const write = options.method && options.method !== "GET";
    const res = await fetch(url, {credentials: "same-origin", cache: "no-store", ...options,
      headers: {"Accept": "application/json", ...(write ? {"Content-Type": "application/json", "X-CSRF-Token": csrf} : {})}});
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw Error(ERR[data.error] || "Não foi possível guardar. Tenta novamente.");
    return data;
  }
  const initials = n => (n || "?").split(/\s+/).filter(Boolean).slice(0, 2).map(w => w[0].toUpperCase()).join("");
  const pill = (text, cls) => el("span", "tm-team-pill " + cls, text);
  function seg(values, labels, current, onPick) {
    const box = el("div", "tm-team-seg"); box.setAttribute("role", "group");
    for (const v of values) {
      const b = el("button", v === current ? "is-on" : "", labels[v]); b.type = "button";
      b.setAttribute("aria-pressed", String(v === current));
      b.addEventListener("click", () => { if (v !== current) onPick(v); });
      box.append(b);
    }
    return box;
  }
  function accessEditor(acc) {
    const box = el("div", "tm-team-access");
    for (const [key, label, labels] of AREAS) {
      const row = el("div", "tm-team-access-row");
      row.append(el("span", "tm-team-access-label", label),
        seg(Object.keys(labels), labels, acc.access[key], async v => {
          feedback.textContent = "";
          try { state.team = await api(`/api/v2/admin/team/nutritionists/${encodeURIComponent(acc.id)}`, {method: "PUT", body: JSON.stringify({access: {...acc.access, [key]: v}})}); paint(); feedback.textContent = "Guardado."; }
          catch (e) { feedback.textContent = e.message; }
        }));
      box.append(row);
    }
    const actions = el("div", "tm-team-actions");
    if (!acc.activated && acc.active) {
      const link = el("button", "tm-team-btn", "Novo link de ativação"); link.type = "button";
      link.addEventListener("click", async () => {
        try { state.link = {id: acc.id, url: (await api(`/api/v2/admin/team/nutritionists/${encodeURIComponent(acc.id)}/activation`, {method: "POST", body: "{}"})).activation_url}; paint(); }
        catch (e) { feedback.textContent = e.message; }
      });
      actions.append(link);
    }
    const toggle = el("button", "tm-team-btn" + (acc.active ? " is-danger" : ""), acc.active ? "Desativar conta" : "Reativar conta"); toggle.type = "button";
    toggle.addEventListener("click", async () => {
      if (acc.active && !confirm(`Desativar a conta de ${acc.name}? Deixa de conseguir entrar.`)) return;
      try { state.team = await api(`/api/v2/admin/team/nutritionists/${encodeURIComponent(acc.id)}`, {method: "PUT", body: JSON.stringify({active: !acc.active})}); paint(); }
      catch (e) { feedback.textContent = e.message; }
    });
    actions.append(toggle);
    box.append(actions);
    return box;
  }
  function linkBox(url) {
    const box = el("div", "tm-team-link");
    box.append(el("span", "", "Link de ativação (válido 24 horas)"));
    const input = el("input"); input.readOnly = true; input.value = url; input.setAttribute("aria-label", "Link de ativação");
    const copy = el("button", "tm-team-btn", "Copiar"); copy.type = "button";
    copy.addEventListener("click", async () => { try { await navigator.clipboard.writeText(url); copy.textContent = "Copiado"; } catch { input.select(); } });
    box.append(input, copy);
    return box;
  }
  function newAccountMenu(btn) {
    const prev = document.querySelector(".tm-team-new-menu");
    if (prev) { prev.remove(); btn.setAttribute("aria-expanded", "false"); return; }
    const menu = el("div", "tm-row-menu tm-team-new-menu"); menu.setAttribute("role", "menu");
    const close = () => { menu.remove(); btn.setAttribute("aria-expanded", "false"); document.removeEventListener("click", outside, true); };
    const outside = event => { if (!menu.contains(event.target) && event.target !== btn) close(); };
    [["Administrador", openInvite, true], ["Nutricionista", openCreate, false]].forEach(([label, action, admin]) => {
      const item = el("button", "tm-row-menu-item", label); item.type = "button"; item.setAttribute("role", "menuitem");
      if (admin) item.dataset.adminInviteOpen = "";
      item.addEventListener("click", event => { event.stopPropagation(); close(); action(); });
      menu.append(item);
    });
    document.body.append(menu);
    const r = btn.getBoundingClientRect();
    menu.style.left = Math.min(innerWidth - menu.offsetWidth - 8, Math.max(8, r.right - menu.offsetWidth)) + "px";
    let top = r.bottom + 6; if (top + menu.offsetHeight > innerHeight - 8) top = Math.max(8, r.top - menu.offsetHeight - 6);
    menu.style.top = top + "px";
    btn.setAttribute("aria-expanded", "true");
    setTimeout(() => document.addEventListener("click", outside, true));
    menu.querySelector("button")?.focus({ preventScroll: true });
  }
  function accountsBlock() {
    const block = el("div", "tm-team-block");
    const head = el("div", "tm-team-head");
    head.append(el("h4", "", "Contas"));
    // 19/12/2026: um só «+ Nova conta» que pergunta se é administrador ou nutricionista
    // (antes eram dois botões, desalinhados no telemóvel). As ações são as mesmas de antes.
    const add = el("button", "tm-team-btn tm-team-new-account", "+ Nova conta"); add.type = "button";
    add.setAttribute("aria-haspopup", "menu"); add.setAttribute("aria-expanded", "false");
    add.addEventListener("click", event => { event.stopPropagation(); newAccountMenu(add); });
    const buttons = el("div", "tm-team-head-actions"); buttons.append(add);
    head.append(buttons);
    block.append(head);
    const pros = new Map((state.links?.professionals || []).map(p => [p.id, p.name]));
    for (const acc of state.team?.accounts || []) {
      const row = el("div", "tm-team-row tm-team-account");
      const who = el("div", "tm-team-who");
      who.append(el("span", "tm-team-avatar", initials(acc.name)));
      const copy = el("div", "tm-team-copy");
      const tags = el("div", "tm-team-tags");
      tags.append(pill(acc.role === "admin" ? "Administrador" : "Nutricionista", acc.role === "admin" ? "is-admin" : "is-nutri"));
      if (!acc.active) tags.append(pill("Desativada", "is-none"));
      else if (!acc.activated) tags.append(pill("Por ativar", "is-wait"));
      if (acc.professional_id && pros.get(acc.professional_id)) tags.append(pill("Agenda: " + pros.get(acc.professional_id), "is-none"));
      // Verificação em dois passos (27/12/2026): só aparece quando o servidor a tem configurada.
      if (acc.active && acc.activated && typeof acc.two_factor === "boolean") tags.append(pill(acc.two_factor ? "2 passos ativos" : "2 passos por ativar", acc.two_factor ? "is-linked" : "is-wait"));
      // Linha (27/12/2026, canvas aprovado): nome e email à esquerda, etiquetas à direita; as ações ficam no ⋯.
      copy.append(el("strong", "", acc.name), el("span", "tm-team-email", acc.email));
      who.append(copy);
      row.append(who, tags);
      if (acc.role !== "admin") {
        const open = el("button", "tm-team-more", "⋯"); open.type = "button";
        open.setAttribute("aria-label", (state.open === acc.id ? "Fechar acessos de " : "Acessos e ações de ") + acc.name);
        open.title = state.open === acc.id ? "Fechar" : "Acessos";
        open.setAttribute("aria-expanded", String(state.open === acc.id));
        open.addEventListener("click", () => { state.open = state.open === acc.id ? null : acc.id; paint(); });
        row.append(open);
      } else row.append(el("span", "tm-team-more-gap"));
      block.append(row);
      if (state.link?.id === acc.id) block.append(linkBox(state.link.url));
      if (state.open === acc.id) block.append(accessEditor(acc));
    }
    return block;
  }
  function prosBlock() {
    const block = el("div", "tm-team-block");
    block.append(el("h4", "", "Profissionais da agenda"));
    const data = state.links || {};
    const profs = (data.professionals || []).filter(p => p.active || p.user_id);
    if (!profs.length) block.append(el("p", "tm-team-empty", "Ainda não há profissionais na agenda."));
    for (const p of profs) {
      const row = el("div", "tm-team-row");
      const who = el("div", "tm-team-who");
      who.append(el("span", "tm-team-avatar", initials(p.name)));
      const copy = el("div", "tm-team-copy");
      copy.append(el("strong", "", p.name), el("span", "tm-team-email", p.user_id ? "Com conta ligada" : "Sem conta ligada"));
      who.append(copy);
      const label = el("label", "tm-team-field");
      label.append(el("span", "", "Conta"));
      const select = el("select", "tm-team-select");
      select.append(new Option("Sem conta", ""));
      for (const a of data.accounts || []) select.append(new Option(a.name || a.email || "Conta", a.id));
      select.value = p.user_id || "";
      select.addEventListener("change", async () => {
        select.disabled = true; feedback.textContent = "";
        try { state.links = await api("/api/v2/admin/team-links", {method: "PUT", body: JSON.stringify({professional_id: p.id, user_id: select.value || null})});
          state.team = await api("/api/v2/admin/team"); paint(); feedback.textContent = "Guardado."; }
        catch (e) { feedback.textContent = e.message; select.disabled = false; select.value = p.user_id || ""; }
      });
      label.append(select);
      row.append(who, label);
      block.append(row);
    }
    return block;
  }
  function paint() { host.replaceChildren(accountsBlock(), prosBlock()); }
  function openInvite() {
    const dlg = document.getElementById("tm-admin-invite-dialog");
    if (!dlg) return;
    const form = document.getElementById("admin-invite-form");
    if (form && !dlg.dataset.ready) {
      dlg.dataset.ready = "1";
      dlg.addEventListener("close", () => load(true));
    }
    if (form) {
      form.reset();
      for (const id of ["admin-invite-link-label", "admin-invite-copy"]) { const n = document.getElementById(id); if (n) n.hidden = true; }
      const fb = document.getElementById("admin-invite-feedback"); if (fb) fb.textContent = "";
    }
    dlg.showModal();
    document.getElementById("admin-invite-name")?.focus();
  }
  function openCreate() {
    const dlg = document.getElementById("tm-staff-create");
    if (!dlg) return;
    const form = dlg.querySelector("form"), msg = dlg.querySelector(".tm-staff-create-msg");
    form.reset(); msg.textContent = "";
    const sel = form.elements.professional_id;
    const taken = new Set((state.links?.professionals || []).filter(p => p.user_id).map(p => p.id));
    sel.replaceChildren(new Option("Sem ligação", ""), ...(state.links?.professionals || []).filter(p => p.active && !taken.has(p.id)).map(p => new Option(p.name, p.id)));
    if (!dlg.dataset.ready) {
      dlg.dataset.ready = "1";
      dlg.querySelector("[data-cancel]").addEventListener("click", () => dlg.close());
      form.addEventListener("submit", async ev => {
        ev.preventDefault();
        const submit = form.querySelector("[type=submit]"); submit.disabled = true; msg.textContent = "";
        try {
          const r = await api("/api/v2/admin/team/nutritionists", {method: "POST", body: JSON.stringify({
            name: form.elements.name.value.trim(), email: form.elements.email.value.trim(),
            professional_id: form.elements.professional_id.value || null, access: {}})});
          dlg.close();
          state.link = {id: r.id, url: r.activation_url}; state.open = r.id;
          await load(true);
        } catch (e) { msg.textContent = e.message; }
        finally { submit.disabled = false; }
      });
    }
    dlg.showModal();
    form.elements.name.focus();
  }
  async function load(force) {
    if ((loading || page.hidden) && !force) return;
    loading = true;
    try { [state.team, state.links] = await Promise.all([api("/api/v2/admin/team"), api("/api/v2/admin/team-links")]); paint(); }
    catch (e) { feedback.textContent = "Não foi possível carregar a equipa."; }
    finally { loading = false; }
  }
  new MutationObserver(() => load()).observe(page, {attributes: true, attributeFilter: ["hidden"]});
  load();
})();

/* Conta de nutricionista (18/12/2026): enquanto as zonas não abrem, um ecrã de espera simples. */
window.tmStaffWaiting = me => {
  const box = document.getElementById("tm-staff-waiting");
  if (!box) return;
  const first = (me.user.name || "").split(/\s+/)[0];
  document.getElementById("tm-staff-waiting-title").textContent = first ? `Olá, ${first}!` : "Olá!";
  box.hidden = false;
  const out = document.getElementById("tm-staff-waiting-logout");
  if (!out.dataset.ready) {
    out.dataset.ready = "1";
    out.addEventListener("click", async () => {
      await fetch("/api/logout", {method: "POST", credentials: "same-origin",
        headers: {"Content-Type": "application/json", "X-CSRF-Token": me.csrf || ""}, body: "{}"}).catch(() => null);
      location.replace("/");
    });
  }
};
