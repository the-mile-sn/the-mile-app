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
    built = { header, meta, actions, app, appPill, sections, userRow, userValue, pwRow, accRow, permHost, team, slot };
    return built;
  }

  // Muda só o texto do rótulo, mantendo o ícone e o handler do botão.
  const setText = (button, text) => { const span = button?.querySelector("span"); if (span && span.textContent !== text) span.textContent = text; };

  window.tmProfileLayout = state => {
    const b = build();
    if (!b || !state?.athlete) return;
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
})();
