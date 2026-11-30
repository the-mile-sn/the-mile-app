/*
 * The Mile — barras de pesquisa uniformes (guia visual, 30/11/2026, proposta A)
 *
 * Todas as barras de pesquisa do backoffice: uma linha, lupa à esquerda, sem
 * rótulo, × para limpar quando há texto, contorno de foco único.
 * Altura 44 px (desktop) / 48 px e texto 16 px (mobile, evita o zoom do iOS).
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

  function styleInput(el) {
    var m = mobile.matches;
    set(el, 'box-sizing', 'border-box');
    set(el, 'height', m ? '48px' : '44px');
    set(el, 'min-height', m ? '48px' : '44px');
    set(el, 'padding', '0 12px 0 44px');
    set(el, 'border', '0');
    set(el, 'border-radius', '12px');
    set(el, 'background-color', 'var(--tm-search-bg)');
    set(el, 'background-image', 'var(--tm-search-icon)');
    set(el, 'background-repeat', 'no-repeat');
    set(el, 'background-position', '14px 50%');
    set(el, 'background-size', '18px 18px');
    set(el, 'color', 'var(--tm-search-ink)');
    set(el, 'font-size', m ? '16px' : '15px');
    set(el, 'line-height', '1.2');
    set(el, 'outline', 'none');
    set(el, 'box-shadow', doc.activeElement === el ? '0 0 0 2px var(--tm-search-ring)' : 'none');
    set(el, 'width', '100%');
    set(el, 'max-width', '100%');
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

  function upgrade(el) {
    if (!isField(el)) return;
    if (!el.dataset.tmSearch) {
      el.dataset.tmSearch = '1';
      el.classList.add('tm-search-input');
      if (el.getAttribute('inputmode') === 'search' && (el.getAttribute('type') || 'text') === 'text') el.setAttribute('type', 'search');
      if (el.placeholder) el.placeholder = el.placeholder.replace(/(\.\.\.|…)\s*$/, '');
      el.addEventListener('focus', function () { set(el, 'box-shadow', '0 0 0 2px var(--tm-search-ring)'); reopen(el); });
      el.addEventListener('blur', function () { set(el, 'box-shadow', 'none'); });
      el.addEventListener('input', function () { reopen(el); clearActive(el); });
    }
    var host = hostOf(el);
    if (host && !host.classList.contains('tm-search-host')) {
      {
        host.classList.add('tm-search-host');
        set(host, 'background', 'transparent');
        set(host, 'border', '0');
        set(host, 'box-shadow', 'none');
        set(host, 'padding', '0');
        set(host, 'min-height', '0');
        set(host, 'height', 'auto');
        set(host, 'align-self', 'center');
        Array.prototype.forEach.call(host.children, function (c) {
          if (c === el) return;
          if (c.tagName === 'SPAN' || c.tagName === 'svg' || c.tagName === 'SVG') c.classList.add('tm-search-hidden-caption');
        });
      }
    }
    styleInput(el);
  }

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
    requestAnimationFrame(function () { pending = false; scan(doc); });
  }
  function start() {
    scan(doc);
    new MutationObserver(schedule).observe(doc.body, { childList: true, subtree: true });
    if (mobile.addEventListener) mobile.addEventListener('change', function () { doc.querySelectorAll('.tm-search-input').forEach(styleInput); });
  }
  window.tmSearch = { refresh: schedule };
  if (doc.readyState === 'loading') doc.addEventListener('DOMContentLoaded', start); else start();
})();
