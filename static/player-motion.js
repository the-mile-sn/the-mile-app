/*
 * The Mile — transições entre ecrãs (29/11/2026)
 *
 * Três transições de referência (o elemento tocado transforma-se no ecrã seguinte):
 *  1. Cartão → ecrã inteiro: o ecrã novo cresce a partir do cartão tocado e, ao
 *     voltar, encolhe de regresso ao mesmo cartão.
 *  2. Recolhido → completo: as folhas de baixo crescem a partir do cartão da
 *     refeição em vez de subirem sem ligação.
 *  3. Grelha → página: a fotografia do prato voa da linha dos Menus até ao topo
 *     da página do prato.
 *
 * Só visual: não altera dados, pedidos nem a navegação. Com «Reduzir movimento»
 * ativo no iPhone, ou num browser sem Web Animations, tudo muda como antes.
 */
(function () {
  'use strict';
  var EASE = 'cubic-bezier(.32,.72,0,1)'; // curva de mola semelhante à do iOS
  var DURATION = 440;
  var SOURCES = '.menu-week-row,.day-widget,.plans-widget-item,.progress-tile,.progress-list-row,' +
    '.daily-meal,.peri-meal,.match-intra-card,.daily-event-card,.weekly-meal,[data-motion-source]';
  var last = null;

  function reduced() {
    return !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  }
  function supported() { return typeof Element !== 'undefined' && typeof Element.prototype.animate === 'function'; }
  function radiusOf(el) { return parseFloat(getComputedStyle(el).borderTopLeftRadius) || 0; }
  function box(r) { return { top: r.top, left: r.left, right: r.right, bottom: r.bottom, width: r.width, height: r.height }; }
  function snapshot(el) {
    var img = el.querySelector('img');
    var image = null;
    if (img && (img.currentSrc || img.src)) {
      var ir = img.getBoundingClientRect();
      if (ir.width) image = { src: img.currentSrc || img.src, rect: box(ir), radius: radiusOf(img.parentElement || img) };
    }
    return { el: el, rect: box(el.getBoundingClientRect()), radius: radiusOf(el), color: solidColor(el), image: image, at: performance.now() };
  }
  function record(event) {
    var el = event.target && event.target.closest && event.target.closest(SOURCES);
    if (el) last = snapshot(el);
  }
  document.addEventListener('pointerdown', record, { capture: true, passive: true });
  document.addEventListener('keydown', function (event) {
    if (event.key === 'Enter' || event.key === ' ') record(event);
  }, { capture: true, passive: true });

  function freshSource() {
    if (!last || performance.now() - last.at > 1500) return null;
    return last;
  }
  function inset(rect, box, radius) {
    return 'inset(' + (rect.top - box.top) + 'px ' + (box.right - rect.right) + 'px ' +
      (box.bottom - rect.bottom) + 'px ' + (rect.left - box.left) + 'px round ' + radius + 'px)';
  }
  function visibleBox(box) {
    return { top: Math.max(box.top, 0), left: box.left, right: box.right,
      bottom: Math.min(box.bottom, window.innerHeight), width: box.width,
      height: Math.min(box.bottom, window.innerHeight) - Math.max(box.top, 0) };
  }
  function solidColor(el) {
    for (var n = el; n && n !== document.documentElement; n = n.parentElement) {
      var bg = getComputedStyle(n).backgroundColor;
      if (bg && bg !== 'transparent' && !/rgba\([^)]*,\s*0\)$/.test(bg)) return bg;
    }
    return getComputedStyle(document.body).backgroundColor || '#0d0d10';
  }
  /* Superfície simples (cor e cantos do cartão), independente dos estilos do ecrã de origem. */
  function surface(rect, color, radius) {
    var el = document.createElement('div');
    el.className = 'tm-motion-surface';
    el.setAttribute('aria-hidden', 'true');
    var s = el.style;
    s.position = 'fixed'; s.left = rect.left + 'px'; s.top = rect.top + 'px';
    s.width = rect.width + 'px'; s.height = rect.height + 'px'; s.borderRadius = radius + 'px';
    s.background = color; s.pointerEvents = 'none'; s.zIndex = '1002'; s.transformOrigin = '0 0';
    document.body.appendChild(el);
    return el;
  }
  function flyImage(from, toEl) {
    if (!from || !toEl) return;
    var a = from.rect, b = toEl.getBoundingClientRect();
    if (!a.width || !b.width) return;
    var img = document.createElement('img');
    img.src = from.src; img.alt = ''; img.setAttribute('aria-hidden', 'true');
    img.className = 'tm-motion-image';
    var s = img.style;
    s.position = 'fixed'; s.left = b.left + 'px'; s.top = b.top + 'px'; s.width = b.width + 'px'; s.height = b.height + 'px';
    s.objectFit = 'cover'; s.zIndex = '1003'; s.pointerEvents = 'none'; s.transformOrigin = '0 0';
    document.body.appendChild(img);
    var sx = a.width / b.width, sy = a.height / b.height;
    var anim = img.animate([
      { transform: 'translate(' + (a.left - b.left) + 'px,' + (a.top - b.top) + 'px) scale(' + sx + ',' + sy + ')',
        borderRadius: (from.radius / sx) + 'px / ' + (from.radius / sy) + 'px' },
      { transform: 'none', borderRadius: radiusOf(toEl) + 'px' }
    ], { duration: DURATION, easing: EASE });
    anim.onfinish = function () {
      img.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 180, easing: 'ease-out' }).onfinish = function () { img.remove(); };
    };
  }

  /* 1 + 3. Abre um ecrã a partir do cartão tocado. Chamar depois de o ecrã estar visível. */
  function enter(dest, options) {
    options = options || {};
    var source = options.snapshot || (options.source ? snapshot(options.source) : freshSource());
    if (!dest) return;
    dest._tmReturn = { el: source && source.el, selector: options.returnSelector || null };
    if (!supported() || dest.hidden) return;
    if (reduced()) { dest.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 180, easing: 'ease-out' }); return; }
    if (!source) {
      dest.animate([{ opacity: 0, transform: 'translateY(12px)' }, { opacity: 1, transform: 'none' }], { duration: 320, easing: EASE });
      return;
    }
    var box = dest.getBoundingClientRect();
    if (!box.width || !box.height) return;
    dest.getAnimations().forEach(function (a) { a.cancel(); });
    dest.animate([
      { clipPath: inset(source.rect, box, source.radius) },
      { clipPath: 'inset(0px 0px 0px 0px round 0px)' }
    ], { duration: DURATION, easing: EASE });
    dest.animate([{ opacity: 0 }, { opacity: 0, offset: 0.15 }, { opacity: 1 }], { duration: DURATION * 0.8, easing: 'ease-out' });
    // O cartão original desvanece enquanto se estica até ao ecrã novo.
    var ghost = surface(source.rect, source.color, source.radius), target = visibleBox(box);
    var sx = target.width / source.rect.width, sy = target.height / source.rect.height;
    var g = ghost.animate([
      { transform: 'none', opacity: 1 },
      { transform: 'translate(' + (target.left - source.rect.left) + 'px,' + (target.top - source.rect.top) + 'px) scale(' + sx + ',' + sy + ')', opacity: 0 }
    ], { duration: DURATION * 0.55, easing: EASE, fill: 'forwards' });
    g.onfinish = function () { ghost.remove(); };
    if (options.imageTo && source.image) flyImage(source.image, dest.querySelector(options.imageTo));
  }

  /* 1. Ao voltar: o ecrã encolhe até ao cartão de onde veio. Chamar ANTES de fechar. */
  function exit(dest) {
    if (!dest || dest.hidden || !supported() || reduced()) return;
    var box = dest.getBoundingClientRect();
    if (!box.width) return;
    // Já animado pelo gesto de voltar (deslize a partir da margem): o ecrã está deslocado.
    for (var n = dest; n && n !== document.body; n = n.parentElement) {
      if (/translate3d\((?!0px,)/.test(n.style.transform || '')) return;
    }
    var info = dest._tmReturn || {};
    var color = solidColor(dest);
    var full = { top: 0, left: 0, width: window.innerWidth, height: window.innerHeight };
    var layer = surface(full, color, 0);
    var started = performance.now();
    var find = function () {
      var t = info.el && info.el.isConnected ? info.el : (info.selector ? document.querySelector(info.selector) : null);
      var r = t && t.getBoundingClientRect();
      return r && r.width ? t : null;
    };
    var run = function () {
      var target = find();
      // O ecrã anterior pode ainda estar a ser desenhado (ex.: voltar da Semana ao dia).
      if (!target && performance.now() - started < 700) { requestAnimationFrame(run); return; }
      var rect = target && target.getBoundingClientRect();
      if (!rect || !rect.width || rect.bottom < 0 || rect.top > window.innerHeight) {
        layer.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 200, easing: 'ease-out' }).onfinish = function () { layer.remove(); };
        return;
      }
      var sx = rect.width / full.width, sy = rect.height / full.height;
      var a = layer.animate([
        { transform: 'none', borderRadius: '0px', background: color, opacity: 1 },
        { background: solidColor(target), opacity: 1, offset: 0.75 },
        { transform: 'translate(' + rect.left + 'px,' + rect.top + 'px) scale(' + sx + ',' + sy + ')',
          borderRadius: (radiusOf(target) / sx) + 'px / ' + (radiusOf(target) / sy) + 'px', background: solidColor(target), opacity: 0 }
      ], { duration: DURATION * 0.85, easing: EASE, fill: 'forwards' });
      a.onfinish = function () { layer.remove(); };
      target.animate([{ opacity: 0.4 }, { opacity: 1 }], { duration: DURATION * 0.8, easing: 'ease-out' });
    };
    // Espera que o ecrã anterior volte a estar na posição de scroll original.
    requestAnimationFrame(function () { requestAnimationFrame(function () { setTimeout(run, 0); }); });
  }

  /* 2. Folha de baixo que cresce a partir do cartão tocado. Devolve true se tratou da abertura. */
  function sheet(sheetEl, backdrop, host) {
    if (!sheetEl || !supported() || reduced()) return false;
    var card = host && host.closest ? host.closest(SOURCES) : null;
    var source = card ? snapshot(card) : freshSource();
    if (!source) return false;
    sheetEl.style.transition = 'none';
    sheetEl.classList.add('is-open');
    if (backdrop) backdrop.classList.add('is-open');
    var box = sheetEl.getBoundingClientRect();
    var top = parseFloat(getComputedStyle(sheetEl).borderTopLeftRadius) || 24;
    var a = sheetEl.animate([
      { clipPath: inset(source.rect, box, source.radius) },
      { clipPath: 'inset(0px 0px 0px 0px round ' + top + 'px ' + top + 'px 0px 0px)' }
    ], { duration: DURATION, easing: EASE });
    var content = sheetEl.children;
    for (var i = 0; i < content.length; i++) {
      content[i].animate([{ opacity: 0, transform: 'translateY(8px)' }, { opacity: 0, offset: 0.25 }, { opacity: 1, transform: 'none' }],
        { duration: DURATION, easing: 'ease-out' });
    }
    a.onfinish = a.oncancel = function () { sheetEl.style.transition = ''; };
    return true;
  }

  function capture(el) { return el ? snapshot(el) : null; }
  window.tmMotion = { enter: enter, exit: exit, sheet: sheet, capture: capture, reduced: reduced };
})();
