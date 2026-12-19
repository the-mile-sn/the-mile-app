/*
 * The Mile — ações das listas num único ⋯ (01/12/2026).
 * Nas bibliotecas (Alimentos, Suplementos, Pratos, Receitas) os botões de editar e apagar
 * deixam de estar sempre visíveis: ficam num menu ⋯ por linha. Os botões originais continuam
 * no DOM (escondidos) e são eles que fazem a ação, por isso nada muda no comportamento.
 */
(function () {
  'use strict';
  var CELLS = '.tm-food-mobile-actions,.dish-mobile-actions,.tm-recipe-mobile-actions,.tm-supp-mobile-actions,td.food-edit-cell,td.tm-supp-table-actions,td.dish-table-actions,td.recipe-row-actions,[data-tm-row-menu]';
  var EDIT = /^(editar|edit)\b/i, DEL = /^(eliminar|apagar|remover|delete)\b/i;
  var open = null;
  function sym(n) { return window.tmSymbol ? window.tmSymbol(n, { size: '17px' }) : ''; }
  function label(b) { return (b.getAttribute('aria-label') || b.title || '').trim(); }
  function actions(cell) {
    return [].slice.call(cell.querySelectorAll('button')).filter(function (b) {
      if (b.classList.contains('tm-row-more') || b.closest('.tm-row-menu')) return false;
      if ((b.textContent || '').trim()) return false;
      var l = label(b); return EDIT.test(l) || DEL.test(l);
    });
  }
  function close() { if (!open) return; open.menu.remove(); open.btn.setAttribute('aria-expanded', 'false'); open = null; }
  function show(btn, cell) {
    if (open && open.btn === btn) { close(); return; }
    close();
    // 19/12/2026: uma ação bloqueada (ex.: apagar, para as nutricionistas) aparece no menu, mas bloqueada.
    var list = actions(cell);
    if (!list.some(function (b) { return !b.disabled; })) return;
    var menu = document.createElement('div'); menu.className = 'tm-row-menu'; menu.setAttribute('role', 'menu');
    list.sort(function (a, b) { return DEL.test(label(a)) - DEL.test(label(b)); }).forEach(function (orig) {
      var del = DEL.test(label(orig));
      var it = document.createElement('button'); it.type = 'button'; it.setAttribute('role', 'menuitem');
      it.className = 'tm-row-menu-item' + (del ? ' is-danger' : '');
      it.innerHTML = sym(del ? 'trash' : 'pencil') + '<span>' + (del ? 'Apagar' : 'Editar') + '</span>';
      if (orig.disabled) { it.disabled = true; it.setAttribute('aria-disabled', 'true'); it.title = orig.title || ''; }
      it.addEventListener('click', function (e) { e.stopPropagation(); if (orig.disabled) return; close(); orig.click(); });
      menu.appendChild(it);
    });
    document.body.appendChild(menu);
    var r = btn.getBoundingClientRect(), w = menu.offsetWidth, h = menu.offsetHeight;
    var left = Math.min(innerWidth - w - 8, Math.max(8, r.right - w));
    var top = r.bottom + 6; if (top + h > innerHeight - 8) top = Math.max(8, r.top - h - 6);
    menu.style.left = left + 'px'; menu.style.top = top + 'px';
    btn.setAttribute('aria-expanded', 'true'); open = { btn: btn, menu: menu };
    var first = menu.querySelector('button'); if (first) first.focus({ preventScroll: true });
  }
  function upgrade(cell) {
    if (!(cell instanceof Element)) return;
    var list = actions(cell);
    var more = cell.querySelector(':scope > .tm-row-more');
    if (!list.length) { if (more) more.hidden = true; return; }
    list.forEach(function (b) { b.classList.add('tm-row-action-hidden'); b.style.setProperty('display', 'none', 'important'); });
    if (!more) {
      more = document.createElement('button'); more.type = 'button'; more.className = 'tm-row-more';
      more.setAttribute('aria-haspopup', 'menu'); more.setAttribute('aria-expanded', 'false');
      var name = label(list[0]).replace(EDIT, '').replace(DEL, '').trim();
      more.setAttribute('aria-label', 'Ações' + (name ? ' de ' + name : '')); more.title = 'Ações';
      more.innerHTML = sym('ellipsis');
      more.addEventListener('click', function (e) { e.preventDefault(); e.stopPropagation(); show(more, cell); });
      cell.appendChild(more);
    }
    more.hidden = false;
  }
  function scan(root) {
    if (!(root instanceof Element)) return;
    if (root.matches(CELLS)) upgrade(root);
    root.querySelectorAll(CELLS).forEach(upgrade);
    var c = root.closest && root.closest(CELLS); if (c) upgrade(c);
  }
  function start() {
    scan(document.body);
    new MutationObserver(function (recs) {
      for (var i = 0; i < recs.length; i++) {
        var t = recs[i].target; if (t.closest && t.closest('.tm-row-menu')) continue;
        recs[i].addedNodes.forEach(function (n) { if (n.nodeType === 1 && !n.classList.contains('tm-row-menu')) scan(n); });
        if (t.nodeType === 1 && t.matches(CELLS)) upgrade(t);
      }
    }).observe(document.body, { childList: true, subtree: true });
    document.addEventListener('pointerdown', function (e) { if (open && !open.menu.contains(e.target) && !open.btn.contains(e.target)) close(); }, true);
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && open) { var b = open.btn; close(); b.focus(); } });
    window.addEventListener('resize', close, { passive: true });
    window.addEventListener('scroll', close, { passive: true, capture: true });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
})();
