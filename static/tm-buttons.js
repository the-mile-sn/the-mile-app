/*
 * The Mile — botões de ação ao estilo iOS (30/11/2026).
 * - Botão principal (cheio): azul #4A6F99 no escuro (#3F526F no claro), texto branco, semibold.
 *   É reconhecido pela cor antiga (#6E8DB0) ou por [data-tm-btn="primary"].
 * - Botão secundário (tingido): [data-tm-btn="tinted"] — fundo azul suave e texto azul.
 * - Estados: rato por cima ligeiramente mais claro; ao pressionar escurece e encolhe para 97%;
 *   desativado a 40%.
 */
(function () {
  'use strict';
  var doc = document;
  var OLD = ['rgb(110, 141, 176)', 'rgb(125, 154, 187)'];
  var TINTED = '.plan-finish-meal';
  var PRIMARY = '#add-food,#add-note,.plan-add-submit,#plan-finish,.plan-popup-save,[data-finish-publish],.plan-add-trigger.plan-contrast';
  function set(el, k, v) { el.style.setProperty(k, v, 'important'); }

  function paint(el) {
    var kind = el.getAttribute('data-tm-btn');
    if (el.__tmAct) kind = 'action'; // guardar/eliminar têm cor própria
    if (kind === 'primary') { set(el, 'background', 'var(--tm-btn-primary)'); set(el, 'color', 'var(--tm-btn-primary-ink)'); }
    else if (kind === 'tinted') { set(el, 'background', el.__tmPress ? 'var(--tm-btn-tinted-press)' : el.__tmHover ? 'var(--tm-btn-tinted-hover)' : 'var(--tm-btn-tinted-bg)'); set(el, 'color', 'var(--tm-btn-tinted-ink)'); set(el, 'border', '0'); }
    set(el, 'font-weight', '600');
    set(el, 'transition', 'transform .12s ease, filter .12s ease, background-color .12s ease, opacity .12s ease');
    var off = el.disabled || el.getAttribute('aria-disabled') === 'true';
    set(el, 'opacity', off ? '.4' : '1');
    set(el, 'transform', el.__tmPress && !off ? 'scale(.97)' : 'none');
    var f = 'none';
    if (!off && kind === 'primary') f = el.__tmPress ? 'brightness(.88)' : el.__tmHover ? 'var(--tm-hover-filter, brightness(1.08))' : 'none';
    set(el, 'filter', f);
  }

  function wire(el, kind) {
    if (!el.hasAttribute('data-tm-btn')) el.setAttribute('data-tm-btn', kind);
    if (el.__tmBtn) { paint(el); return; }
    el.__tmBtn = true;
    var press = function (v) { return function () { el.__tmPress = v; paint(el); }; };
    el.addEventListener('pointerdown', press(true));
    ['pointerup', 'pointerleave', 'pointercancel', 'blur'].forEach(function (t) { el.addEventListener(t, press(false)); });
    el.addEventListener('pointerenter', function (e) { if (e.pointerType === 'mouse') { el.__tmHover = true; paint(el); } });
    el.addEventListener('pointerleave', function () { el.__tmHover = false; paint(el); });
    new MutationObserver(function () { paint(el); }).observe(el, { attributes: true, attributeFilter: ['disabled', 'aria-disabled'] });
    paint(el);
  }

  function scan() {
    doc.querySelectorAll(TINTED).forEach(function (el) { wire(el, 'tinted'); });
    doc.querySelectorAll(PRIMARY).forEach(function (el) { if (!el.hasAttribute('data-tm-btn')) wire(el, 'primary'); });
    doc.querySelectorAll('[data-tm-btn]').forEach(function (el) { wire(el, el.getAttribute('data-tm-btn')); });
    doc.querySelectorAll('button,a[role="button"],a.tm-action-new,input[type="submit"]').forEach(function (el) {
      if (el.__tmBtn || el.hasAttribute('data-tm-btn') || !el.offsetParent) return;
      if (el.closest('[data-tm-btn-off]')) return;
      var bg = getComputedStyle(el).backgroundColor;
      if (OLD.indexOf(bg) >= 0) wire(el, 'primary');
    });
  }

  // Ações com cor própria em todo o backoffice (19/12/2026): verificar (guardar, confirmar, fechar consulta)
  // a verde suave; eliminar (eliminar, remover, apagar, descartar) a vermelho suave.
  var SAVE = /^(guardar|confirmar|fechar consulta)\b/i, DANGER = /^(eliminar|remover|apagar|descartar)\b/i;
  var SKIP = '.tm-row-menu,.tm-select-panel,[data-tm-action-off],#tm-pf-app .tm-pf-seg';
  function action(el) {
    if (el.closest(SKIP)) return;
    var text = (el.textContent || el.value || '').replace(/\s+/g, ' ').trim();
    if (el.__tmActText === text) return;
    el.__tmActText = text;
    var kind = SAVE.test(text) ? 'save' : DANGER.test(text) ? 'danger' : '';
    if (!kind) { if (el.__tmAct) { ['background', 'color', 'box-shadow', 'border-color'].forEach(function (k) { el.style.removeProperty(k); }); el.removeAttribute('data-tm-action'); el.__tmAct = ''; } return; }
    el.__tmAct = kind; el.setAttribute('data-tm-action', kind);
    set(el, 'background', 'var(--tm-act-' + kind + '-bg)'); set(el, 'color', 'var(--tm-act-' + kind + '-ink)');
    set(el, 'box-shadow', 'none'); set(el, 'border-color', 'transparent');
  }
  function actions() { doc.querySelectorAll('button,input[type="submit"]').forEach(action); }

  var pending = false;
  function schedule() { if (pending) return; pending = true; requestAnimationFrame(function () { pending = false; scan(); actions(); }); }
  function start() {
    scan(); actions();
    new MutationObserver(schedule).observe(doc.body, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ['hidden', 'class'] });
    new MutationObserver(function () { doc.querySelectorAll('[data-tm-btn]').forEach(paint); }).observe(doc.documentElement, { attributes: true, attributeFilter: ['data-admin-theme'] });
  }
  window.tmButtons = { refresh: schedule };
  if (doc.readyState === 'loading') doc.addEventListener('DOMContentLoaded', start); else start();
})();
