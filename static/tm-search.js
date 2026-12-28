/*
 * The Mile — barras de pesquisa uniformes (guia visual, 30/11/2026, proposta A)
 *
 * Todas as barras de pesquisa do backoffice, ao estilo do campo de pesquisa do
 * iOS: cinzento translúcido, lupa e texto de ajuda cinzentos, × em círculo cheio.
 * Altura 36 px e texto 15 px (desktop) / 40 px e texto 17 px (mobile).
 *
 * Teclado (só quando a página não tratou a tecla):
 *  ↓ ↑   percorre os resultados visíveis (dá a volta)
 *  Enter escolhe o resultado destacado (ou o único)
 *  Esc   1.º fecha a lista · 2.º apaga o texto · 3.º sai do campo
 */
(function () {
  'use strict';
  var doc = document;
  var SELECTOR = 'input[type="search"],input[inputmode="search"],input[role="combobox"]:not([readonly]),input[placeholder^="Pesquisar"],input[placeholder^="Procurar"]';
  var mobile = window.matchMedia('(max-width:830px)');
  var OPTION = '[role="option"],button,a[href],li';

  function set(el, prop, value) { el.style.setProperty(prop, value, 'important'); }

  function isField(el) {
    if (!el || el.tagName !== 'INPUT') return false;
    if (el.closest('[data-tm-search-off]')) return false;
    var t = (el.getAttribute('type') || 'text').toLowerCase();
    return t === 'search' || t === 'text';
  }

  var LUPA = '<svg viewBox="0 0 16 16" width="15" height="15" aria-hidden="true"><path fill="currentColor" d="M6.75 1.5a5.25 5.25 0 0 1 4.2 8.4l3.33 3.32a.75.75 0 1 1-1.06 1.06L9.9 10.96A5.25 5.25 0 1 1 6.75 1.5Zm0 1.5a3.75 3.75 0 1 0 0 7.5 3.75 3.75 0 0 0 0-7.5Z"/></svg>';
  var XMARK = '<svg viewBox="0 0 20 20" width="17" height="17" aria-hidden="true"><circle cx="10" cy="10" r="9" fill="currentColor"/><path d="M7 7l6 6M13 7l-6 6" stroke="var(--tm-search-x-ink)" stroke-width="1.7" stroke-linecap="round"/></svg>';

  /* Estilo iOS: campo cinzento translúcido, lupa e texto de ajuda cinzentos, × em círculo cheio. */
  /* Backoffice: pílula como «Procurar cliente» das Marcações e as listas (08/12/2026).
     Fica como estava: o formulário de consulta (clientes). */
  function isPill(el) {
    if (doc.body && doc.body.classList.contains('tmf')) return false;
    // Planos incluídos desde 09/12/2026 (2.ª fase concluída).
    return true;
  }

  function styleInput(el) {
    var m = mobile.matches, h = m ? 40 : 36, pill = isPill(el);
    el.classList.toggle('tm-search-pill', pill);
    var hasClear = el.classList.contains('tm-has-search-clear') || el.classList.contains('tm-search-own-clear');
    set(el, 'box-sizing', 'border-box');
    set(el, 'height', h + 'px');
    set(el, 'min-height', h + 'px');
    set(el, 'padding', '0 ' + (hasClear ? 34 : 10) + 'px 0 ' + (pill ? 38 : 32) + 'px');
    set(el, 'border', '0');
    set(el, 'border-radius', pill ? '999px' : '10px');
    set(el, 'background', pill ? 'var(--tm-search-pill-bg)' : 'var(--tm-search-bg)');
    set(el, 'color', 'var(--tm-search-ink)');
    set(el, 'font-size', m ? (pill ? '16px' : '17px') : (pill ? '14px' : '15px'));
    set(el, 'line-height', '1.2');
    set(el, 'outline', 'none');
    set(el, 'box-shadow', 'none');
    set(el, 'width', '100%');
    set(el, 'max-width', '100%');
    set(el, '-webkit-appearance', 'none');
    set(el, 'appearance', 'none');
    placeIcon(el);
    placeClear(el);
  }

  /* Posição do campo relativa ao contentor posicionado do ícone/botão. */
  function relBox(el, child) {
    if (!el.offsetHeight) return null;
    var op = child.offsetParent;
    if (!op) return null;
    var r = el.getBoundingClientRect(), o = op.getBoundingClientRect();
    return { left: r.left - o.left - op.clientLeft + op.scrollLeft, top: r.top - o.top - op.clientTop + op.scrollTop, width: r.width, height: r.height, opWidth: o.width - op.clientLeft * 2 };
  }

  /* 28/12/2026: a lupa e o × voltam a ser colocados sempre que o campo muda de tamanho ou de sítio
     (secções que abrem e fecham, cartões que mudam de largura), para nunca ficarem por cima do texto. */
  var placeAll = function () { doc.querySelectorAll('.tm-search-input').forEach(function (x) { placeIcon(x); placeClear(x); }); };
  var resizeWatch = typeof ResizeObserver === 'function' ? new ResizeObserver(function (entries) {
    entries.forEach(function (en) { var x = en.target; if (x.classList && x.classList.contains('tm-search-input')) { placeIcon(x); placeClear(x); } });
  }) : null;
  function watch(el) { if (resizeWatch && !el.__tmSearchWatched) { el.__tmSearchWatched = true; resizeWatch.observe(el); } }

  /* A lupa é um elemento verdadeiro (o Safari ignora imagens de fundo em campos de pesquisa). */
  function placeIcon(el) {
    var p = el.parentElement;
    if (!p) return;
    var icon = el.__tmSearchIcon;
    if (!icon || icon.parentElement !== p) {
      if (icon) icon.remove();
      icon = doc.createElement('span');
      icon.className = 'tm-search-lupa';
      icon.setAttribute('aria-hidden', 'true');
      icon.innerHTML = LUPA;
      p.insertBefore(icon, el);
      el.__tmSearchIcon = icon;
      if (getComputedStyle(p).position === 'static') p.style.position = 'relative';
    }
    /* Ícones de lupa antigos ao lado do campo deixam de aparecer. */
    Array.prototype.forEach.call(p.children, function (c) {
      if (c === icon || c === el || c.tagName === 'BUTTON' || c.classList.contains('tm-search-hidden-caption')) return;
      if (c.tagName.toLowerCase() === 'svg' || (c.tagName === 'SPAN' && c.querySelector('svg') && !c.textContent.trim())) c.classList.add('tm-search-hidden-caption');
    });
    var props = { position: 'absolute', 'pointer-events': 'none', display: 'flex', 'align-items': 'center', color: 'var(--tm-search-muted)', margin: '0', padding: '0', transform: 'translateY(-50%)', 'z-index': '1', width: '15px', height: '15px' };
    for (var k in props) set(icon, k, props[k]);
    var box = relBox(el, icon);
    watch(el);
    if (box) {
      set(icon, 'left', (box.left + (el.classList.contains('tm-search-pill') ? 15 : 10)) + 'px');
      set(icon, 'top', (box.top + box.height / 2) + 'px');
    } else { set(icon, 'left', (el.classList.contains('tm-search-pill') ? 15 : 10) + 'px'); set(icon, 'top', '50%'); }
    set(icon, 'visibility', el.offsetHeight ? 'visible' : 'hidden');
  }

  /* Páginas sem botão de limpar (ex.: Traduções) recebem o seu. */
  function ensureClear(el) {
    if (!el.parentElement || el.classList.contains('tm-has-search-clear') || el.classList.contains('tm-search-own-clear')) return;
    if (el.parentElement.querySelector('.tm-search-clear')) return;
    var c = doc.createElement('button');
    c.type = 'button'; c.className = 'tm-search-clear'; c.setAttribute('aria-label', 'Limpar pesquisa'); c.title = 'Limpar pesquisa';
    c.hidden = !el.value;
    c.addEventListener('pointerdown', function (e) { e.preventDefault(); });
    c.addEventListener('click', function (e) { e.preventDefault(); el.value = ''; c.hidden = true; el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true })); el.focus(); });
    el.addEventListener('input', function () { c.hidden = !el.value; });
    el.insertAdjacentElement('afterend', c);
    el.classList.add('tm-has-search-clear');
    if (getComputedStyle(el.parentElement).position === 'static') el.parentElement.style.position = 'relative';
    styleInput(el);
  }

  /* O × (admin-mobile-nav.js) fica centrado na altura do campo, seja qual for o contentor. */
  function placeClear(el) {
    var c = el.nextElementSibling;
    if (!c || !(c.classList.contains('tm-search-clear') || c.classList.contains('tm-search-own-clear-button'))) {
      c = el.parentElement && el.parentElement.querySelector('.tm-search-own-clear-button');
      if (!c) return;
    }
    var props = { position: 'absolute', right: '4px', left: 'auto', bottom: 'auto', transform: 'translateY(-50%)', width: '28px', height: '28px', 'min-width': '0', 'min-height': '0', margin: '0', padding: '0', border: '0', 'border-radius': '99px', background: 'transparent', color: 'var(--tm-search-muted)', 'align-items': 'center', 'justify-content': 'center', 'box-shadow': 'none', opacity: '1', 'z-index': '1' };
    if (!c.__tmSearchX) { c.innerHTML = XMARK; c.__tmSearchX = true; }
    for (var k in props) set(c, k, props[k]);
    if (c.hidden) c.style.removeProperty('display'); else set(c, 'display', 'flex');
    if (!c.__tmSearchObs) {
      c.__tmSearchObs = new MutationObserver(function () { if (c.hidden) c.style.removeProperty('display'); else set(c, 'display', 'flex'); });
      c.__tmSearchObs.observe(c, { attributes: true, attributeFilter: ['hidden'] });
    }
    if (!c.style.getPropertyValue('top')) set(c, 'top', '50%');
    var svg = c.querySelector('svg'); if (svg) { set(svg, 'width', '17px'); set(svg, 'height', '17px'); }
    var box = relBox(el, c);
    if (!box) return;
    set(c, 'top', (box.top + box.height / 2) + 'px');
    var right = box.opWidth - box.left - box.width + 4;
    if (right >= 0) { set(c, 'left', 'auto'); set(c, 'right', right + 'px'); }
    else { set(c, 'right', 'auto'); set(c, 'left', (box.left + box.width - 32) + 'px'); }
  }

  /* O contentor «campo» (rótulo + texto) deixa de desenhar uma caixa à volta. */
  function hostOf(el) {
    var p = el.parentElement;
    if (!p || p === doc.body) return null;
    if (p.querySelectorAll('input,select,textarea').length > 1) return null;
    var cls = (p.className && p.className.baseVal === undefined ? p.className : '') || '';
    if (p.tagName === 'LABEL' || /search|field|filter/i.test(cls)) return p;
    return null;
  }

  /* Campos que já têm o seu próprio botão de limpar (ex.: Planeamento): não recebem um segundo ×. */
  function ownClear(el) {
    var p = el.parentElement;
    if (!p) return null;
    var list = p.querySelectorAll('button:not(.tm-search-clear)');
    for (var i = 0; i < list.length; i++) {
      var b = list[i], t = (b.id || '') + ' ' + (b.className && b.className.baseVal === undefined ? b.className : '') + ' ' + (b.getAttribute('aria-label') || '') + ' ' + (b.title || '');
      if (/clear|limpar|remover sele/i.test(t)) return b;
    }
    return null;
  }

  function upgrade(el) {
    if (!isField(el)) return;
    var own = ownClear(el);
    if (own) {
      el.setAttribute('data-tm-no-clear', '');
      var extra = el.parentElement.querySelectorAll('.tm-search-clear');
      for (var k = 0; k < extra.length; k++) extra[k].remove();
      el.classList.remove('tm-has-search-clear');
      el.classList.add('tm-search-own-clear');
      own.classList.add('tm-search-own-clear-button');
    }
    if (!el.dataset.tmSearch) {
      el.dataset.tmSearch = '1';
      el.classList.add('tm-search-input');
      if (el.getAttribute('inputmode') === 'search' && (el.getAttribute('type') || 'text') === 'text') el.setAttribute('type', 'search');
      if (el.placeholder) el.placeholder = el.placeholder.replace(/(\.\.\.|…)\s*$/, '');
      el.addEventListener('focus', function () { reopen(el); placeIcon(el); placeClear(el); });
      el.addEventListener('input', function () { reopen(el); clearActive(el); placeClear(el); });
      setTimeout(function () { ensureClear(el); }, 600);
    }
    var host = hostOf(el);
    if (host && !host.classList.contains('tm-search-host')) {
      {
        host.classList.add('tm-search-host');
        set(host, 'background', 'transparent');
        set(host, 'border', '0');
        set(host, 'box-shadow', 'none');
        set(host, 'outline', 'none');
        set(host, 'padding', '0');
        set(host, 'min-height', '0');
        set(host, 'height', 'auto');
        set(host, 'align-self', 'center');
        Array.prototype.forEach.call(host.children, function (c) {
          if (c === el || c.classList.contains('tm-search-lupa')) return;
          if (c.tagName === 'SPAN' || c.tagName === 'svg' || c.tagName === 'SVG') c.classList.add('tm-search-hidden-caption');
        });
      }
    }
    styleInput(el);
    stripLonelyPanel(el);
  }

  /* Cartões que só contêm a barra de pesquisa deixam de desenhar o cartão (30/11).
     Lista explícita, para nunca tirar o cartão a um painel com outros filtros. */
  var LONELY = '.tm-supp-library-search-panel,.tm-clinical-picker';
  function stripLonelyPanel(el) {
    var node = el.closest(LONELY);
    if (!node || node.classList.contains('tm-search-lonely-panel')) return;
    node.classList.add('tm-search-lonely-panel');
    set(node, 'background', 'transparent');
    set(node, 'box-shadow', 'none');
    set(node, 'border', '0');
    set(node, 'padding', '0');
  }
  /* Avaliações/Formulários: o seletor sobe para a linha do «‹ Início» (opção C, 30/11). */
  function layoutClinical() {
    var nav = doc.getElementById('tm-dashboard-return');
    ['tm-assessments-page', 'tm-forms-page'].forEach(function (id) {
      var page = doc.getElementById(id);
      var picker = page && page.querySelector('.tm-clinical-picker');
      if (!picker) return;
      if (mobile.matches || !nav || !nav.offsetHeight || !picker.offsetHeight) { picker.style.removeProperty('margin-top'); return; }
      picker.style.removeProperty('margin-top');
      var n = nav.getBoundingClientRect(), p = picker.getBoundingClientRect();
      var shift = (n.top + n.height / 2) - (p.top + p.height / 2);
      if (shift < 0) set(picker, 'margin-top', Math.round(shift) + 'px');
    });
  }

  function visibleBox(x) { var r = x.getBoundingClientRect(); return r.width > 0 && r.height > 0; }

  function scan(root) {
    var list = (root || doc).querySelectorAll ? (root || doc).querySelectorAll(SELECTOR) : [];
    for (var i = 0; i < list.length; i++) upgrade(list[i]);
  }

  /* ---------- resultados ---------- */
  function visible(el) {
    if (!el || el.hidden) return false;
    var r = el.getBoundingClientRect();
    if (!r.width || !r.height) return false;
    var cs = getComputedStyle(el);
    return cs.visibility !== 'hidden' && cs.display !== 'none';
  }

  function resultsOf(el) {
    var id = el.getAttribute('aria-controls') || el.getAttribute('aria-owns');
    if (id) { var byId = doc.getElementById(id); if (byId) return byId; }
    var scope = el.parentElement;
    for (var up = 0; up < 3 && scope; up++, scope = scope.parentElement) {
      var c = scope.querySelector('[role="listbox"],[id$="results"],[id$="-options"],[class*="results"],[class*="suggest"],[class*="dropdown"],[class*="options"]');
      if (c && !c.contains(el)) return c;
    }
    return null;
  }

  function optionsOf(box) {
    if (!box || !visible(box)) return [];
    var role = box.querySelectorAll('[role="option"]');
    var list = role.length ? role : box.querySelectorAll(OPTION);
    return Array.prototype.filter.call(list, function (o) {
      return visible(o) && !o.disabled && o.getAttribute('aria-disabled') !== 'true' && !(o.tagName === 'LI' && o.querySelector('button,a[href],[role="option"]'));
    });
  }

  var active = new WeakMap();
  function clearActive(el) {
    var cur = active.get(el);
    if (cur) { cur.classList.remove('tm-search-active'); cur.removeAttribute('aria-selected'); cur.style.removeProperty('background-color'); }
    active.delete(el);
    el.removeAttribute('aria-activedescendant');
  }
  function setActive(el, opt) {
    clearActive(el);
    if (!opt) return;
    opt.classList.add('tm-search-active');
    opt.setAttribute('aria-selected', 'true');
    set(opt, 'background-color', 'var(--tm-search-active)');
    if (opt.id) el.setAttribute('aria-activedescendant', opt.id);
    opt.scrollIntoView({ block: 'nearest' });
    active.set(el, opt);
  }

  var closed = new WeakMap();
  function reopen(el) {
    var box = closed.get(el);
    if (box) { box.style.removeProperty('display'); closed.delete(el); }
  }

  doc.addEventListener('keydown', function (e) {
    var el = e.target;
    if (!el || !el.dataset || !el.dataset.tmSearch || e.defaultPrevented || e.isComposing) return;
    var box = resultsOf(el);
    var opts = optionsOf(box);
    var cur = active.get(el);
    var idx = cur ? opts.indexOf(cur) : -1;
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      if (!opts.length) return;
      e.preventDefault();
      var next = e.key === 'ArrowDown' ? (idx + 1) % opts.length : (idx <= 0 ? opts.length - 1 : idx - 1);
      setActive(el, opts[next]);
    } else if (e.key === 'Enter') {
      var pick = idx >= 0 ? opts[idx] : (opts.length === 1 ? opts[0] : null);
      if (pick) { e.preventDefault(); clearActive(el); pick.click(); }
      else if (!opts.length && mobile.matches) el.blur();
    } else if (e.key === 'Escape') {
      if (opts.length) {
        e.preventDefault(); clearActive(el);
        set(box, 'display', 'none'); closed.set(el, box);
        el.setAttribute('aria-expanded', 'false');
      } else if (el.value) {
        e.preventDefault();
        el.value = '';
        el.dispatchEvent(new Event('input', { bubbles: true }));
        el.dispatchEvent(new Event('change', { bubbles: true }));
      } else {
        el.blur();
      }
    }
  });
  doc.addEventListener('mouseover', function (e) {
    var opt = e.target.closest && e.target.closest('.tm-search-active');
    if (opt) return;
    var host = e.target.closest && e.target.closest(OPTION);
    if (!host) return;
    var a = doc.activeElement;
    if (a && a.dataset && a.dataset.tmSearch && active.get(a) && optionsOf(resultsOf(a)).indexOf(host) >= 0) setActive(a, host);
  });

  var pending = false;
  function schedule() {
    if (pending) return; pending = true;
    requestAnimationFrame(function () { pending = false; scan(doc); layoutClinical(); });
  }
  function start() {
    scan(doc);
    new MutationObserver(schedule).observe(doc.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['hidden'] });
    window.addEventListener('resize', layoutClinical, { passive: true });
    window.addEventListener('resize', function () { doc.querySelectorAll('.tm-search-input').forEach(function (x) { placeIcon(x); placeClear(x); }); }, { passive: true });
    doc.addEventListener('toggle', function () { requestAnimationFrame(placeAll); }, true);
    doc.addEventListener('transitionend', function () { doc.querySelectorAll('.tm-search-input').forEach(function (x) { placeIcon(x); placeClear(x); }); }, true);
    doc.addEventListener('click', function () { requestAnimationFrame(function () { doc.querySelectorAll('.tm-search-input').forEach(function (x) { placeIcon(x); placeClear(x); }); }); }, true);
    if (mobile.addEventListener) mobile.addEventListener('change', function () { doc.querySelectorAll('.tm-search-input').forEach(styleInput); });
  }
  window.tmSearch = { refresh: schedule };
  if (doc.readyState === 'loading') doc.addEventListener('DOMContentLoaded', start); else start();
})();
