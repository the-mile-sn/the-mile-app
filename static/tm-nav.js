/*
 * The Mile — navegação lateral por categorias (30/11/2026, opção C aprovada no canvas).
 * Desktop (≥ 831 px): Início · Clientes (Clientes, Avaliações) · Nutrição (Planos, Planeamento, Biblioteca)
 * · Marcações (Consultas, Agendamentos) · ⋯ Mais (Formulários, Traduções).
 * A Biblioteca e o «Mais» abrem por clique um painel ao lado; nada abre ao passar o rato.
 * Mobile: navegação horizontal inalterada. Também alinha a cor do topo do ecrã com a página (iOS).
 */
(function () {
  'use strict';
  var doc = document;
  var desk = window.matchMedia('(min-width:831px)');
  var ORDER = { dashboard: 10, players: 21, assessments: 22, 'create-plan': 31, planning: 32, 'food-library': 33, consultations: 41, appointments: 42, forms: 90, translations: 91, teams: 92 };
  var HEADS = [['Clientes', 20], ['Nutrição', 30], ['Marcações', 40]];
  var DOTS = '<svg class="tm-admin-side-icon" viewBox="0 0 24 24" width="20" height="20" fill="none" aria-hidden="true"><circle cx="5.5" cy="12" r="1.5" fill="currentColor"/><circle cx="12" cy="12" r="1.5" fill="currentColor"/><circle cx="18.5" cy="12" r="1.5" fill="currentColor"/></svg>';
  var CHEV = '<svg stroke-linecap="round" stroke-linejoin="round" class="tm-admin-nav-chevron" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="M9.5 6.5 15 12l-5.5 5.5"/></svg>';

  /* Topo do ecrã no iOS: a cor por trás da barra de estado passa a ser a da página. */
  function syncTopColor() {
    var bg = getComputedStyle(doc.body).backgroundColor;
    if (!bg || bg === 'rgba(0, 0, 0, 0)') return;
    doc.documentElement.style.setProperty('background-color', bg, 'important');
    var meta = doc.querySelector('meta[name="theme-color"]');
    if (!meta) { meta = doc.createElement('meta'); meta.name = 'theme-color'; doc.head.appendChild(meta); }
    meta.content = bg;
  }

  function setup() {
    var sidebar = doc.querySelector('.tm-admin-sidebar');
    var side = sidebar && sidebar.querySelector('.tm-admin-side-nav');
    if (!side || side.__tmNav) return !!side;
    side.__tmNav = true;
    sidebar.classList.add('tm-nav-grouped');
    var stamp = function () { Object.keys(ORDER).forEach(function (k) { var el = side.querySelector('#tm-admin-nav-' + k); if (el && el.getAttribute('data-tm-nav-order') != ORDER[k]) el.setAttribute('data-tm-nav-order', ORDER[k]); }); };
    stamp(); new MutationObserver(stamp).observe(side, { childList: true });
    var food = side.querySelector('#tm-admin-food-subnav');
    if (food) { food.setAttribute('data-tm-nav-order', 34); food.classList.add('tm-admin-nav-flyout'); }
    HEADS.forEach(function (h) {
      var d = doc.createElement('div'); d.className = 'tm-admin-nav-heading'; d.setAttribute('data-tm-nav-order', h[1]); d.setAttribute('aria-hidden', 'true');
      d.innerHTML = '<span>' + h[0] + '</span>'; side.appendChild(d);
    });
    // «Mais»: Formulários e Traduções (atalhos para os botões originais, que continuam no mobile).
    var more = doc.createElement('button');
    more.type = 'button'; more.id = 'tm-admin-nav-more-desk'; more.className = 'tm-admin-nav-link tm-admin-nav-more-desk';
    more.setAttribute('data-tm-nav-order', 50); more.setAttribute('aria-haspopup', 'true'); more.setAttribute('aria-expanded', 'false'); more.setAttribute('aria-controls', 'tm-admin-more-flyout'); more.title = 'Mais'; more.setAttribute('aria-label', 'Mais');
    more.innerHTML = '<span class="tm-admin-nav-icon" aria-hidden="true">' + DOTS + '</span><span>Mais</span>' + CHEV;
    var panel = doc.createElement('div'); panel.id = 'tm-admin-more-flyout'; panel.className = 'tm-admin-nav-flyout tm-admin-more-flyout'; panel.hidden = true; panel.setAttribute('data-tm-nav-order', 51);
    // Os botões originais podem ser substituídos (link → botão) depois deste arranque: procurar sempre pelo id.
    var origOf = function (k) { return side.querySelector('#tm-admin-nav-' + k); };
    var proxies = ['forms', 'translations', 'teams'].map(function (k) {
      var orig = origOf(k); if (!orig) return null;
      var b = doc.createElement('button'); b.type = 'button'; b.className = 'tm-admin-subnav-link'; b.setAttribute('data-tm-proxy', k);
      b.textContent = (orig.querySelector('span:not(.tm-admin-nav-icon)') || orig).textContent.trim();
      if (k === 'teams' || k === 'translations') { var ic = orig.querySelector('.tm-admin-nav-icon'); if (ic) b.prepend(ic.cloneNode(true)); }
      b.addEventListener('click', function () { close(); var o = origOf(k); if (o) o.click(); });
      panel.appendChild(b); return { k: k, b: b };
    }).filter(Boolean);
    var syncProxies = function () {
      proxies.forEach(function (p) {
        var o = origOf(p.k), h = !o || o.hidden; if (p.b.hidden !== h) p.b.hidden = h;
        p.b.classList.toggle('is-active', !!o && (o.classList.contains('is-active') || o.getAttribute('aria-current') === 'page'));
      });
    };
    syncProxies();
    new MutationObserver(function (list) { if (list.some(function (m) { return !panel.contains(m.target); })) syncProxies(); }).observe(side, { subtree: true, childList: true, attributes: true, attributeFilter: ['hidden', 'class', 'aria-current'] });
    side.appendChild(more); side.appendChild(panel);
    var foodBtn = side.querySelector('#tm-admin-nav-food-library');
    if (foodBtn && !foodBtn.querySelector('.tm-admin-nav-chevron')) foodBtn.insertAdjacentHTML('beforeend', CHEV);
    var flyouts = [{ id: 'tm-admin-nav-food-library', panel: food }, { btn: more, panel: panel }].filter(function (f) { return f.panel; });
    flyouts.forEach(function (f) { if (f.id) Object.defineProperty(f, 'btn', { get: function () { return side.querySelector('#' + f.id) || doc.createElement('i'); } }); });
    var userOpen = null;

    function place(f) {
      var s = sidebar.getBoundingClientRect(), b = f.btn.getBoundingClientRect();
      f.panel.style.setProperty('left', Math.round(s.right - 2) + 'px', 'important');
      var top = Math.max(8, b.top - 6);
      f.panel.style.setProperty('top', top + 'px', 'important');
      requestAnimationFrame(function () { var h = f.panel.offsetHeight; if (top + h > innerHeight - 8) f.panel.style.setProperty('top', Math.max(8, innerHeight - 8 - h) + 'px', 'important'); });
    }
    function open(f) { flyouts.forEach(function (o) { if (o !== f) { o.panel.hidden = true; o.btn.setAttribute('aria-expanded', 'false'); } }); userOpen = f; f.panel.hidden = false; f.btn.setAttribute('aria-expanded', 'true'); place(f); }
    function close() { userOpen = null; flyouts.forEach(function (o) { o.panel.hidden = true; o.btn.setAttribute('aria-expanded', 'false'); }); }
    window.tmNavCloseFlyouts = close;

    window.addEventListener('click', function (e) {
      if (!desk.matches || !side.contains(e.target)) return;
      var f = flyouts.find(function (o) { return o.btn.contains(e.target); });
      if (f) { e.preventDefault(); e.stopImmediatePropagation(); if (userOpen === f) close(); else open(f); return; }
      if (e.target.closest('.tm-admin-nav-flyout .tm-admin-subnav-link,.tm-admin-nav-flyout a')) setTimeout(close, 0);
    }, true);
    doc.addEventListener('pointerdown', function (e) { if (userOpen && desk.matches && !userOpen.panel.contains(e.target) && !userOpen.btn.contains(e.target)) close(); }, true);
    doc.addEventListener('keydown', function (e) { if (e.key === 'Escape' && userOpen && desk.matches) { var b = userOpen.btn; close(); b.focus(); } });
    sidebar.addEventListener('transitionend', function () { if (userOpen) place(userOpen); });
    window.addEventListener('resize', function () { if (userOpen) place(userOpen); }, { passive: true });
    // O ecrã pode mostrar a lista da Biblioteca (ex.: ao entrar em Pratos); no desktop ela só abre por clique.
    flyouts.forEach(function (f) {
      new MutationObserver(function () { if (desk.matches && !f.panel.hidden && userOpen !== f) { f.panel.hidden = true; f.btn.setAttribute('aria-expanded', 'false'); } }).observe(f.panel, { attributes: true, attributeFilter: ['hidden'] });
      if (desk.matches) f.panel.hidden = true;
    });
    // Barra fechada (só ícones): os títulos das categorias passam a separadores.
    var compact = function () { sidebar.classList.toggle('tm-nav-compact', sidebar.getBoundingClientRect().width < 140); };
    compact(); if (window.ResizeObserver) new ResizeObserver(compact).observe(sidebar);
    desk.addEventListener && desk.addEventListener('change', function () { close(); });
    return true;
  }

  function start() {
    syncTopColor();
    new MutationObserver(syncTopColor).observe(doc.documentElement, { attributes: true, attributeFilter: ['data-admin-theme', 'class'] });
    if (!setup()) { var mo = new MutationObserver(function () { if (setup()) mo.disconnect(); }); mo.observe(doc.body, { childList: true, subtree: true }); }
  }
  if (doc.readyState === 'loading') doc.addEventListener('DOMContentLoaded', start); else start();
})();
