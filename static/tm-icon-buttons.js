/*
 * The Mile — botões só de ícone para editar / eliminar / remover (10/12/2026).
 * Marca-os com o atributo data-tm-ib (edit | delete | remove) para terem o mesmo aspeto em todo o backoffice:
 * círculos de 34 px, sem contorno; o lápis em cinzento suave, o lixo em vermelho ténue.
 * Só toca em botões sem texto visível (ícone ou «×») cujo nome acessível começa por
 * Editar, Eliminar, Apagar, Remover ou Excluir. O estilo está em admin-surface-palette.css.
 */
(function () {
  'use strict';
  if (window.__tmIconButtons) return;
  window.__tmIconButtons = true;
  var EDIT = /^(editar|alterar)\b/i;
  var DELETE = /^(eliminar|apagar|excluir)\b/i;
  var REMOVE = /^remover\b/i;
  var SEL = 'button,[role="button"]';

  function label(el) {
    return (el.getAttribute('aria-label') || el.getAttribute('title') || '').trim();
  }
  function iconOnly(el) {
    var text = (el.textContent || '').replace(/\s+/g, '');
    if (text === '' ) return !!el.querySelector('svg,img,i,.ti');
    return text === '×' || text === '✕';
  }
  function mark(el) {
    if (el.__tmIb === el.outerHTML.length) return;
    el.__tmIb = el.outerHTML.length;
    var name = label(el);
    // Limpar pesquisa e fechar têm o seu próprio desenho.
    // Botões escondidos de propósito (ex.: lápis de renomear refeição em Planos, tabindex=-1) não são tocados.
    if (el.getAttribute('tabindex') === '-1' || /(^|\s)[\w-]*hidden\b/.test(typeof el.className === 'string' ? el.className : '')) name = '';
    if (/clear|close/i.test(el.className && el.className.baseVal === undefined ? el.className : '') || el.closest('.tm-search-own,[data-tm-search]')) name = '';
    var kind = !name || !iconOnly(el) ? '' : EDIT.test(name) ? 'edit' : DELETE.test(name) ? 'delete' : REMOVE.test(name) ? 'remove' : '';
    // Atributo em vez de classes: não mexe no className de que outros scripts e testes dependem.
    if (kind) { if (el.getAttribute('data-tm-ib') !== kind) el.setAttribute('data-tm-ib', kind); }
    else if (el.hasAttribute('data-tm-ib')) el.removeAttribute('data-tm-ib');
  }
  function scan(root) {
    if (!root || !root.querySelectorAll) return;
    if (root.matches && root.matches(SEL)) mark(root);
    var list = root.querySelectorAll(SEL);
    for (var i = 0; i < list.length; i++) mark(list[i]);
  }
  var queued = false;
  function schedule() {
    if (queued) return;
    queued = true;
    requestAnimationFrame(function () { queued = false; scan(document.body); });
  }
  // Anel de foco só com o teclado: com o rato ou o dedo, o «×» e outros botões não ficam
  // marcados (alguns navegadores, como o Safari, mostram o anel ao abrir uma janela).
  var root = document.documentElement;
  document.addEventListener('keydown', function (e) { if (e.key === 'Tab') root.setAttribute('data-tm-keys', ''); }, true);
  document.addEventListener('pointerdown', function () { root.removeAttribute('data-tm-keys'); }, true);
  function start() {
    scan(document.body);
    new MutationObserver(schedule).observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ['aria-label', 'title'] });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
  else start();
})();
