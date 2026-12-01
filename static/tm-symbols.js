/*
 * The Mile — conjunto único de ícones (01/12/2026), desenhado pelas regras dos SF Symbols:
 * grelha 24, traço redondo que acompanha o peso do texto, contorno por defeito, preenchido para seleção.
 * Não usa os SF Symbols da Apple (licença só para apps nativas); os desenhos são nossos.
 *   tmSymbol("trash")               → string <svg> (1em, cor do texto)
 *   <span data-tm-symbol="trash">   → preenchido automaticamente
 * Também troca os caracteres usados como ícone (⋯ × ‹ › ⌄ ⌃ ✓ ⠿) pelo desenho correspondente,
 * quando são o único conteúdo de um botão ou marcador.
 */
(function () {
  'use strict';
  if (window.tmSymbol) return;
  var D = {
    'chevron.down': '<path d="M6.5 9.5 12 15l5.5-5.5"/>',
    'chevron.up': '<path d="M6.5 14.5 12 9l5.5 5.5"/>',
    'chevron.right': '<path d="M9.5 6.5 15 12l-5.5 5.5"/>',
    'chevron.left': '<path d="M14.5 6.5 9 12l5.5 5.5"/>',
    'xmark': '<path d="M7 7l10 10M17 7 7 17"/>',
    'xmark.circle.fill': '<circle cx="12" cy="12" r="9" fill="currentColor" stroke="none" opacity=".45"/><path d="M9.2 9.2l5.6 5.6M14.8 9.2l-5.6 5.6"/>',
    'trash': '<path d="M4.5 6.5h15M9.5 6.5V5a1 1 0 0 1 1-1h3a1 1 0 0 1 1 1v1.5M6.5 6.5l.8 12a1.5 1.5 0 0 0 1.5 1.4h6.4a1.5 1.5 0 0 0 1.5-1.4l.8-12M10 10.5v6M14 10.5v6"/>',
    'pencil': '<path d="M14.5 5.5l4 4M5 19l1-4L16 5a1.4 1.4 0 0 1 2 0l1 1a1.4 1.4 0 0 1 0 2L9 18Z"/>',
    'ellipsis': '<circle cx="6" cy="12" r="1.6" fill="currentColor" stroke="none"/><circle cx="12" cy="12" r="1.6" fill="currentColor" stroke="none"/><circle cx="18" cy="12" r="1.6" fill="currentColor" stroke="none"/>',
    'checkmark': '<path d="M5.5 12.5 10 17l8.5-10"/>',
    'plus': '<path d="M12 5.5v13M5.5 12h13"/>',
    'magnifyingglass': '<circle cx="10.5" cy="10.5" r="6"/><path d="m15 15 4.5 4.5"/>',
    'line.3.horizontal': '<path d="M5 8.5h14M5 12h14M5 15.5h14"/>',
    'arrow.triangle.2.circlepath': '<path d="M6 9.5a6.5 6.5 0 0 1 11.4-3M18 14.5a6.5 6.5 0 0 1-11.4 3M17.6 3.5v3.3h-3.3M6.4 20.5v-3.3h3.3"/>',
    'lock': '<rect x="5.5" y="10.5" width="13" height="9.5" rx="2.2"/><path d="M8.5 10.5V8a3.5 3.5 0 0 1 7 0v2.5"/>',
    'lock.open': '<rect x="5.5" y="10.5" width="13" height="9.5" rx="2.2"/><path d="M8.5 10.5V8a3.5 3.5 0 0 1 6.6-1.6"/>',
    'bell': '<path d="M6.5 16.5h11l-1.3-2.2V10a4.2 4.2 0 0 0-8.4 0v4.3ZM10 19.5a2.1 2.1 0 0 0 4 0"/>',
    'calendar': '<rect x="4.5" y="5.5" width="15" height="14" rx="2.5"/><path d="M8.5 3.8v3.2M15.5 3.8v3.2M4.5 10h15"/>',
    'eye': '<path d="M3 12s3.3-6 9-6 9 6 9 6-3.3 6-9 6-9-6-9-6Z"/><circle cx="12" cy="12" r="2.6"/>',
    'eye.slash': '<path d="M3 12s3.3-6 9-6c1.6 0 3 .5 4.2 1.1M21 12s-3.3 6-9 6c-1.6 0-3-.5-4.2-1.1M9.9 13.9a2.6 2.6 0 0 1 3.9-3.6M4.5 19.5l15-15"/>',
    'exclamationmark.triangle': '<path d="M12 4.5 20.5 19h-17ZM12 10v4M12 16.6v.1"/>',
    'square.and.arrow.down': '<path d="M12 4v10m-3.5-3.5L12 14l3.5-3.5M6 12.5v5A2.5 2.5 0 0 0 8.5 20h7a2.5 2.5 0 0 0 2.5-2.5v-5"/>',
    'square.and.arrow.up': '<path d="M12 14V4M8.5 7.5 12 4l3.5 3.5M6 12.5v5A2.5 2.5 0 0 0 8.5 20h7a2.5 2.5 0 0 0 2.5-2.5v-5"/>'
  };
  function tmSymbol(name, opt) {
    opt = opt || {};
    var inner = D[name]; if (!inner) return '';
    var w = opt.weight || 1.8, size = opt.size || '1em';
    return '<svg class="tm-symbol tm-symbol-' + name.replace(/\./g, '-') + (opt.cls ? ' ' + opt.cls : '') + '" viewBox="0 0 24 24" width="' + size + '" height="' + size + '" fill="none" stroke="currentColor" stroke-width="' + w + '" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">' + inner + '</svg>';
  }
  tmSymbol.names = Object.keys(D);
  window.tmSymbol = tmSymbol;

  // caracteres usados como ícone → desenho (só quando são o único conteúdo do elemento)
  var GLYPH = { '⋯': ['ellipsis', 1.15], '…': null, '×': ['xmark', .95], '✕': ['xmark', .9], '‹': ['chevron.left', 1], '›': ['chevron.right', 1], '⌄': ['chevron.down', 1], '⌃': ['chevron.up', 1], '✓': ['checkmark', 1], '⠿': ['line.3.horizontal', 1.05] };
  var SKIP = 'script,style,textarea,input,select,option,[contenteditable],svg,.tm-no-symbol';
  function upgrade(el) {
    if (!el || el.nodeType !== 1 || el.childNodes.length !== 1) return;
    var t = el.firstChild; if (t.nodeType !== 3) return;
    var g = GLYPH[t.nodeValue.trim()]; if (!g) return;
    if (el.closest(SKIP)) return;
    var tag = el.tagName;
    // só botões, ligações e marcadores decorativos (aria-hidden ou classes de seta/fecho)
    if (!(tag === 'BUTTON' || tag === 'A' || el.getAttribute('aria-hidden') === 'true' || /chevron|arrow|caret|close|toggle|more|handle|check|tick|mark/i.test(el.className || ''))) return;
    el.setAttribute('data-tm-glyph', t.nodeValue.trim());
    el.innerHTML = tmSymbol(g[0], { size: g[1] + 'em' });
  }
  function scan(root) {
    if (!root || root.nodeType !== 1) return;
    upgrade(root);
    var all = root.querySelectorAll('button,a,span,div,i,b,summary');
    for (var i = 0; i < all.length; i++) upgrade(all[i]);
  }
  function fill(root) { (root.querySelectorAll ? root : document).querySelectorAll('[data-tm-symbol]:empty').forEach(function (el) { el.innerHTML = tmSymbol(el.getAttribute('data-tm-symbol')); }); }
  function start() {
    scan(document.body); fill(document);
    new MutationObserver(function (list) {
      for (var i = 0; i < list.length; i++) {
        var m = list[i];
        if (m.type === 'characterData') { upgrade(m.target.parentNode); continue; }
        if (m.type === 'childList') { if (m.target.nodeType === 1) upgrade(m.target); m.addedNodes.forEach(function (n) { if (n.nodeType === 1) { scan(n); fill(n); } }); }
      }
    }).observe(document.body, { childList: true, subtree: true, characterData: true });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
})();

/* 01/12: botões de retroceder só com a seta, e botões de idioma com o mesmo tamanho do «Editar». */
(function () {
  'use strict';
  var BACK = 'button.back,a.back,.plan-back,.tm-subpage-back,.recipe-reader-back,.food-library-back,.tm-cc-back,.tm-back-button';
  var CH = /^[\s‹←<]+/;
  function backIcon(el) {
    if (!(el instanceof Element) || el.closest('.tm-admin-sidebar')) return;
    var text = (el.textContent || '').replace(CH, '').trim();
    var label = text ? 'Voltar a ' + text : 'Voltar';
    if (!el.getAttribute('aria-label')) el.setAttribute('aria-label', label);
    if (!el.title) el.title = el.getAttribute('aria-label');
    // Só classes e atributos: o texto fica no DOM (escondido por CSS) para não lutar com quem o escreve.
    if (!el.classList.contains('tm-back-icon')) {
      el.classList.add('tm-back-icon');
      var st = function (k, v) { el.style.setProperty(k, v, 'important'); };
      st('width', '44px'); st('min-width', '44px'); st('height', '44px'); st('min-height', '44px'); st('padding', '0'); st('margin-left', '-12px');
      st('align-items', 'center'); st('justify-content', 'center'); st('font-size', '0'); st('gap', '0');
      st('background', 'transparent'); st('border', '0'); st('box-shadow', 'none');
    }
    var noSvg = !el.querySelector('svg');
    if (el.classList.contains('tm-back-glyph') !== noSvg) el.classList.toggle('tm-back-glyph', noSvg);
  }
  function lang(el) {
    if (!(el instanceof Element) || !el.offsetParent) return;
    var hasText = !!(el.textContent || '').trim();
    var set = function (k, v) { el.style.setProperty(k, v, 'important'); };
    // Mesma altura do botão ao lado (ex.: «Editar», «+ Novo alimento»); sem vizinho, 40 px.
    var h = 40;
    if (el.parentElement) [].forEach.call(el.parentElement.children, function (sib) { if (sib !== el && sib.tagName === 'BUTTON' && sib.offsetHeight > 30 && !sib.matches('.tm-i18n-library-link')) h = Math.round(sib.getBoundingClientRect().height); });
    if (!h || h < 36 || h > 52) h = 40;
    set('height', h + 'px'); set('min-height', h + 'px'); set('min-width', h + 'px'); set('border-radius', '12px');
    set('padding', hasText ? '0 14px' : '0'); set('box-sizing', 'border-box');
    if (!hasText) set('width', h + 'px');
    el.querySelectorAll('svg').forEach(function (s) { s.style.setProperty('width', '18px', 'important'); s.style.setProperty('height', '18px', 'important'); });
  }
  var LANG = '.tm-i18n-library-link,#tm-plan-preview-language,#preview-edit,.plan-preview-edit';
  function scan(root) {
    if (!(root instanceof Element)) return;
    if (root.matches(BACK)) backIcon(root); root.querySelectorAll(BACK).forEach(backIcon);
    if (root.matches(LANG)) lang(root); root.querySelectorAll(LANG).forEach(lang);
    var b = root.closest && root.closest(BACK); if (b && b !== root) backIcon(b);
    var l = root.closest && root.closest(LANG); if (l && l !== root) lang(l);
  }
  function start() {
    scan(document.body);
    new MutationObserver(function (recs) {
      recs.forEach(function (r) {
        if (r.type === 'characterData') { var p = r.target.parentElement; if (p) scan(p); return; }
        if (r.target.nodeType === 1 && r.target.matches(BACK)) backIcon(r.target);
        r.addedNodes.forEach(function (n) { if (n.nodeType === 1) scan(n); });
      });
    }).observe(document.body, { childList: true, subtree: true, characterData: true });
    // páginas que aparecem (hidden → visível): voltar a medir os botões de idioma
    var t = 0; new MutationObserver(function () { clearTimeout(t); t = setTimeout(function () { document.querySelectorAll(LANG).forEach(lang); }, 60); }).observe(document.body, { attributes: true, subtree: true, attributeFilter: ['hidden'] });
    window.addEventListener('resize', function () { document.querySelectorAll(LANG).forEach(lang); }, { passive: true });
    document.addEventListener('click', function () { setTimeout(function () { document.querySelectorAll(LANG).forEach(lang); }, 350); }, true);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
})();
