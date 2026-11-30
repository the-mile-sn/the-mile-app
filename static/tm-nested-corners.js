/*
 * The Mile — cantos aninhados (concêntricos)
 *
 * Regras do guia visual (29/11/2026):
 *  1. Partilhar o centro: raio interior = raio exterior − distância à aresta
 *     (padding). Ex.: cartão 12, padding 4 → elemento 8.
 *  2. Contar a borda: a distância mede-se a partir da aresta EXTERIOR do
 *     contentor, por isso a borda (mesmo de 1 px) também é subtraída.
 *  3. Exceção para espaçamentos grandes: o raio interior nunca desce abaixo de
 *     metade do raio do contentor; a partir de uma distância igual ao raio do
 *     contentor o elemento regressa gradualmente ao seu próprio raio, que
 *     recupera por completo a 2× o raio do contentor.
 *  4. Uniformidade: quando um canto é ajustado, os quatro cantos do elemento
 *     passam a ter esse mesmo raio.
 *
 * Só altera elementos que já têm cantos arredondados (nunca arredonda o que é
 * quadrado) e ignora pills e círculos. Não toca em dados nem em eventos.
 */
(function (root) {
  'use strict';

  var CORNERS = [
    ['borderTopLeftRadius', 'border-top-left-radius', 'left', 'top'],
    ['borderTopRightRadius', 'border-top-right-radius', 'right', 'top'],
    ['borderBottomRightRadius', 'border-bottom-right-radius', 'right', 'bottom'],
    ['borderBottomLeftRadius', 'border-bottom-left-radius', 'left', 'bottom']
  ];

  /* Raio de um canto interior para um contentor de raio `outer`, à distância
     `gap` (medida da aresta exterior do contentor) e com raio próprio `own`. */
  function nestedRadius(outer, gap, own) {
    if (!(outer > 0) || !(own > 0) || gap < 0) return own;
    var half = outer / 2;
    if (gap >= outer * 2) return own;
    if (gap <= half) return outer - gap;
    if (gap <= outer) return half;
    var t = (gap - outer) / outer; // 0 → 1 entre 1× e 2× o raio do contentor
    return half + (own - half) * t;
  }

  if (typeof module === 'object' && module.exports) {
    module.exports = { nestedRadius: nestedRadius };
  }
  if (!root || !root.document) return;

  var doc = root.document;
  var originals = new WeakMap();
  var scheduled = false;
  var applying = false;

  function px(value) {
    var n = parseFloat(value);
    return isFinite(n) ? n : 0;
  }

  function hasSurface(cs) {
    var bg = cs.backgroundColor;
    if (bg && bg !== 'transparent' && !/rgba\([^)]*,\s*0\)$/.test(bg)) return true;
    if (cs.backgroundImage && cs.backgroundImage !== 'none') return true;
    if (px(cs.borderTopWidth) || px(cs.borderLeftWidth)) return true;
    if (cs.boxShadow && cs.boxShadow !== 'none') return true;
    return false;
  }

  function signature(el) {
    return (el.getAttribute('class') || '') + '|' + (el.hasAttribute('open') ? 'o' : '');
  }

  /* Lê (e memoriza) o raio original de cada canto, antes de qualquer ajuste. */
  function originalOf(el) {
    var sig = signature(el);
    var rec = originals.get(el);
    if (rec && rec.sig === sig) return rec;
    if (rec) restore(el, rec);
    var inline = CORNERS.map(function (c) {
      return [el.style.getPropertyValue(c[1]), el.style.getPropertyPriority(c[1])];
    });
    var cs = root.getComputedStyle(el);
    rec = { sig: sig, inline: inline, radii: CORNERS.map(function (c) { return px(cs[c[0]]); }), touched: false };
    originals.set(el, rec);
    return rec;
  }

  function restore(el, rec) {
    if (!rec.touched) return;
    CORNERS.forEach(function (c, i) {
      var prev = rec.inline[i];
      if (prev[0]) el.style.setProperty(c[1], prev[0], prev[1]);
      else el.style.removeProperty(c[1]);
    });
    rec.touched = false;
  }

  function apply() {
    scheduled = false;
    if (!doc.body) return;
    applying = true;
    var targets = new Map();
    var writes = [];
    var all = doc.body.querySelectorAll('*');
    for (var i = 0; i < all.length; i++) {
      var el = all[i];
      if (el.namespaceURI !== 'http://www.w3.org/1999/xhtml') continue;
      var rec = originalOf(el);
      var max = Math.max.apply(null, rec.radii);
      if (!(max > 0)) continue;
      var rect = el.getBoundingClientRect();
      if (!rect.width || !rect.height) continue;
      var limit = Math.min(rect.width, rect.height) / 2;
      // Pills e círculos mantêm-se.
      if (max >= limit - 0.5) { targets.set(el, rec.radii); continue; }

      var parent = el.parentElement;
      var parentRadii = null;
      var parentRect = null;
      while (parent && parent !== doc.body) {
        var prec = targets.get(parent) || originalOf(parent).radii;
        if (Math.max.apply(null, prec) > 0 && hasSurface(root.getComputedStyle(parent))) {
          parentRadii = prec;
          parentRect = parent.getBoundingClientRect();
          break;
        }
        parent = parent.parentElement;
      }
      if (!parentRadii) { targets.set(el, rec.radii); continue; }

      var next = rec.radii.map(function (own, k) {
        var outer = parentRadii[k];
        if (!(own > 0) || !(outer > 0)) return own;
        var c = CORNERS[k];
        var gx = c[2] === 'left' ? rect.left - parentRect.left : parentRect.right - rect.right;
        var gy = c[3] === 'top' ? rect.top - parentRect.top : parentRect.bottom - rect.bottom;
        if (gx < -0.5 || gy < -0.5) return own;
        var value = nestedRadius(outer, Math.max(gx, gy, 0), own);
        return Math.round(Math.min(value, limit) * 2) / 2;
      });
      // Regra 4 (30/11): se um canto foi ajustado, os quatro cantos do elemento
      // ficam com esse valor, para o elemento continuar uniforme. Só vale para
      // elementos com os quatro cantos iguais (formas assimétricas mantêm-se).
      var uniform = rec.radii.every(function (r) { return Math.abs(r - rec.radii[0]) < 0.25; });
      var adjusted = next.filter(function (v, k) { return Math.abs(v - rec.radii[k]) > 0.25; });
      if (uniform && adjusted.length) {
        var one = Math.min.apply(null, adjusted);
        next = next.map(function () { return one; });
      }
      targets.set(el, next);
      writes.push([el, rec, next]);
    }
    for (var w = 0; w < writes.length; w++) {
      var item = writes[w];
      var changed = item[2].some(function (v, k) { return Math.abs(v - item[1].radii[k]) > 0.25; });
      if (!changed) { restore(item[0], item[1]); continue; }
      CORNERS.forEach(function (c, k) {
        item[0].style.setProperty(c[1], item[2][k] + 'px', 'important');
      });
      item[1].touched = true;
    }
    applying = false;
  }

  function schedule() {
    if (scheduled || applying) return;
    scheduled = true;
    root.requestAnimationFrame(function () { root.setTimeout(apply, 60); });
  }

  function start() {
    schedule();
    new MutationObserver(function () { if (!applying) schedule(); })
      .observe(doc.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['class', 'open', 'hidden'] });
    root.addEventListener('resize', schedule, { passive: true });
    root.addEventListener('orientationchange', schedule, { passive: true });
    doc.addEventListener('toggle', schedule, true);
    doc.addEventListener('transitionend', schedule, true);
    if (doc.fonts && doc.fonts.ready) doc.fonts.ready.then(schedule);
  }

  root.tmNestedCorners = { nestedRadius: nestedRadius, refresh: schedule };
  if (doc.readyState === 'loading') doc.addEventListener('DOMContentLoaded', start);
  else start();
})(typeof window !== 'undefined' ? window : null);
