/* Avaliações: bonecos (pregas e perímetros), campos e cores das pregas.
   Partilhado pelo separador Avaliações e pelo passo Avaliação das Consultas. */
(() => {
 const BODY_FIGURES={
 M:{
  half:"M80 8 C71 8 64.5 15 64.5 26 C64.5 36 68 43 71 46 L71 51 C64 55 52 57 44 59 C38 61 35 66 34 74 C32 84 30 92 29 100 C27 110 26 116 26 120 C25 136 23 152 22.5 164 C21 172 21 182 23 188 C25 193 30 193 32 190 C33 186 33 176 33 170 C34 164 35 160 36 156 C38 140 40 128 42 118 C44 108 46 96 48 87 L50 86 C51 104 53 120 52.6 134 C52 146 50 154 50 162 C50 180 51 196 52 208 C53 222 55 234 56 244 C55 252 53 260 53 268 C53 284 56 296 58.5 308 C57 314 52 320 53 324 C55 328 66 328 70 325 C71 318 70 312 69.6 308 C70 296 74 280 75 268 C75 258 73 250 73 242 C74 222 77 196 80 180",
  extra:'<ellipse cx="64.5" cy="28" rx="2.6" ry="5"/><ellipse cx="95.5" cy="28" rx="2.6" ry="5"/>',hair:"",
  front:"M63 59 Q70 56 77 59 M57 98 Q63 101 69 98 M33 116 L40 118",navel:[80,146],
  back:"M61 74 Q56 90 63 99 M33 116 L40 118",spine:"M80 98 L80 142",
  frontWear:"M50 155 Q80 151 110 155 L109.5 192 L84 196 L80 184 L76 196 L50.5 192 Z",
  backWear:"M50 155 Q80 151 110 155 L109.5 192 Q96 198 80 194 Q64 198 50.5 192 Z",straps:"",
  sites:{biceps:[39,100],abdominal_skin:[91,145],suprailiac:[55,138],supraspinal:[63,151],thigh_skin:[65,215],calf_skin:[72,268],triceps:[311,100],back:[284,108]},
  tapes:{arm_right_relaxed:[29,48,102],chest:[49,111,92],waist:[53,107,125],abdominal_perimeter:[51,109,146],thigh_right:[52,79,205],thigh_left:[81,108,205],calf_right:[53,75,268],calf_left:[85,107,268],hip:[49,111,172]}
 },
 F:{
  half:"M80 12 C72 12 67 19 67 30 C67 40 70 46 73 50 L71 56 C66 60 56 62 48 64 C43 66 41 70 40 76 C39 84 38 90 37 97 C36 108 35.5 118 35.3 126 C34.5 140 34 154 33.5 166 C32 174 32 182 34 188 C36 192 41 192 42 189 C43 184 43 176 42 170 C43 165 45 162 46 159 C48 146 49 134 50 124 C51 108 52 94 53.6 84 L55 82 C56 98 57 112 56 122 C55 134 50 146 48 158 C47 172 49 186 51 199 C53 214 56 226 57 236 C56 246 55 256 56.6 265 C57.5 280 61 292 62.8 302 C61 310 56 318 56 322 C57 326 68 327 72 324 C73 316 72 308 72.7 302 C74 290 77 276 76.7 265 C76.5 254 75 244 75.6 236 C76 216 78 192 80 174",
  extra:"",hair:"M80 6 C66 6 58 15 58 30 C58 42 56 50 52 55 C57 58 64 58 70 55 L80 55 Z",
  front:"M66 63 Q70 62 74 64 M63 236 Q67 241 72 237",navel:[80,146],
  back:"M63 238 Q67 235 72 238",spine:"M80 108 L80 150",
  frontWear:"M56 84 Q80 80 104 84 L104.5 104 Q92 109 80 103 Q68 109 55.5 104 Z M49 158 Q80 155 111 158 L111 174 Q96 178 84 188 L76 188 Q64 178 49 174 Z",
  backWear:"M56 92 L104 92 L104 104 L56 104 Z M49 158 Q80 155 111 158 L111 180 Q96 188 80 186 Q64 188 49 180 Z",straps:"M64 66 L64 92 M96 66 L96 92",
  sites:{biceps:[44.5,100],abdominal_skin:[91,145],suprailiac:[53,136],supraspinal:[61,150],thigh_skin:[64,210],calf_skin:[72,265],triceps:[305.5,100],back:[284,114]},
  tapes:{arm_right_relaxed:[37,53.6,102],chest:[54,106,92],waist:[56,104,122],abdominal_perimeter:[50,110,146],thigh_right:[51,79,200],thigh_left:[81,109,200],calf_right:[56.6,76.7,265],calf_left:[83.3,103.4,265],hip:[47,113,170]}
 }
};

 const SKIN_SITE = {subscapular:"back", triceps:"triceps", biceps:"biceps", suprailiac:"suprailiac", supraspinal:"supraspinal", abdominal:"abdominal_skin", thigh:"thigh_skin", calf:"calf_skin"};
 const TAPE_SITE = {arm_relaxed:"arm_right_relaxed", chest:"chest", waist:"waist", abdominal_girth:"abdominal_perimeter", hip:"hip", thigh_mid:"thigh_right", thigh_mid_left:"thigh_left", calf_girth:"calf_right", calf_girth_left:"calf_left"};
 const FIELDS = {
  basics: [["weight_kg","Peso","kg"],["height_cm","Altura","cm"]],
  skinfolds: [["subscapular","Costas (subescapular)","mm"],["triceps","Tricipital","mm"],["biceps","Bicipital","mm"],["suprailiac","Suprailíaca","mm"],
   ["supraspinal","Supraespinal","mm"],["abdominal","Abdominal","mm"],["thigh","Coxa (crural)","mm"],["calf","Gémeo (geminal)","mm"]],
  girths: [["arm_relaxed","Braço direito relaxado","cm"],["arm_flexed","Braço direito contraído","cm"],["chest","Peitoral","cm"],["waist","Cintura","cm"],
   ["abdominal_girth","Abdominal","cm"],["hip","Glúteo","cm"],["thigh_high","Coxa direita (alta)","cm"],["thigh_mid","Coxa direita (média)","cm"],
   ["thigh_low","Coxa direita (baixa)","cm"],["calf_girth","Gémeo direito","cm"]],
  girthsLeft: [["arm_relaxed_left","Braço esquerdo relaxado","cm"],["arm_flexed_left","Braço esquerdo contraído","cm"],
   ["thigh_high_left","Coxa esquerda (alta)","cm"],["thigh_mid_left","Coxa esquerda (média)","cm"],["thigh_low_left","Coxa esquerda (baixa)","cm"],
   ["calf_girth_left","Gémeo esquerdo","cm"]],
 };
 const SVGNS = "http://www.w3.org/2000/svg";
 const num = v => v == null || v === "" ? "" : String(Math.round(v * 10) / 10).replace(".", ",");
 function bodyShape(fig, offset, back) {
  const mirror = inner => inner + '<g transform="matrix(-1 0 0 1 160 0)">' + inner + '</g>';
  const [nx, ny] = fig.navel;
  return '<g transform="translate(' + offset + ',0)">'
   + '<g class="tm-cq-body-fill">' + mirror('<path fill-rule="evenodd" d="' + fig.half + ' Z"/>') + (fig.hair ? mirror('<path d="' + fig.hair + '"/>') : "") + fig.extra + '</g>'
   + '<g class="tm-cq-body-detail">' + mirror('<path d="' + (back ? fig.back : fig.front) + '"/>') + (back ? '<path d="' + fig.spine + '"/>' : '<ellipse cx="' + nx + '" cy="' + ny + '" rx="1.4" ry="1.9"/>') + '</g>'
   + '<path class="tm-cq-body-wear" d="' + (back ? fig.backWear : fig.frontWear) + '"/>'
   + (back && fig.straps ? '<path class="tm-cq-body-straps" d="' + fig.straps + '"/>' : "") + '</g>';
 }
 // D/E (lado direito/esquerdo da pessoa): de frente, o direito fica à esquerda de quem vê.
 function sideMarks(svg, offset, back) {
  const [l, r] = back ? ["E", "D"] : ["D", "E"];
  svg.append(svgEl("text", {x: offset + 34, y: 30, "text-anchor": "middle", class: "tm-cq-side"}, l));
  svg.append(svgEl("text", {x: offset + 126, y: 30, "text-anchor": "middle", class: "tm-cq-side"}, r));
 }
 function svgEl(tag, attrs, text) { const n = document.createElementNS(SVGNS, tag); for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v); if (text != null) n.textContent = text; return n; }
 // opts (opcional): {onPick(key), selected} — clicar num ponto escolhe essa medida (ex.: gráfico da Evolução).
 function pickable(node, key, opts) {
  if (!opts || !opts.onPick) return;
  node.addEventListener("click", () => opts.onPick(key));
  node.addEventListener("keydown", e => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); opts.onPick(key); } });
  if (opts.selected === key) node.classList.add("is-selected");
 }
 // Com opts.labels (fichas): os valores saem para colunas fora do corpo, com linha tracejada até ao ponto,
 // como nos perímetros. Sem labels (relatórios das Equipas) mantém-se o desenho compacto.
 function skinfoldMap(fig, m, color, opts) {
  const labels = !!(opts && opts.labels), BACK = labels ? 220 : 190, shift = BACK - 190;
  const svg = svgEl("svg", {viewBox: labels ? "-42 0 466 352" : "0 0 360 352", class: "tm-cq-body-map" + (labels ? " is-labelled" : ""), role: "img", "aria-label": "Pregas no corpo"});
  svg.innerHTML = bodyShape(fig, 0, false) + bodyShape(fig, BACK, true);
  const leads = svgEl("g", {class: "tm-cq-dot-leads"}); svg.append(leads);
  const cols = {};
  for (const [key, site] of Object.entries(SKIN_SITE)) {
   let [x, y] = fig.sites[site]; const back = x >= 190; if (back) x += shift;
   const v = m[key];
   if (!v) { svg.append(svgEl("circle", {cx: x, cy: y, r: 2.5, class: "tm-cq-body-empty"})); continue; }
   const r = Math.max(3.5, Math.min(9, 2.5 + v * 0.45));
   const dot = svgEl("circle", {cx: x, cy: y, r, class: "tm-cq-body-dot", tabindex: 0,
    role: "button", "aria-label": (SKIN_LABEL[key] || key) + ": " + num(v) + " mm"});
   if (color) dot.style.fill = color;
   // Ao passar o rato (ou com o teclado) aparece a prega e o valor junto ao ponto.
   const show = () => showDotLabel(svg, x, y, (SKIN_LABEL[key] || key) + " · " + num(v) + " mm", labels ? [-42, 424] : [0, 360]);
   dot.addEventListener("pointerenter", show); dot.addEventListener("focus", show);
   dot.addEventListener("pointerleave", () => hideDotLabel(svg)); dot.addEventListener("blur", () => hideDotLabel(svg));
   pickable(dot, key, opts);
   svg.append(dot);
   if (!labels) continue;
   const off = back ? BACK : 0, side = x < off + 80 ? "l" : "r", col = (back ? "b" : "f") + side;
   (cols[col] = cols[col] || {x: side === "l" ? off - 8 : off + 166, side, items: []}).items.push({x, y, r, v});
  }
  // Cada coluna: valores por ordem de altura, sem se sobreporem (mín. 14 entre linhas).
  for (const c of Object.values(cols)) {
   c.items.sort((p, q) => p.y - q.y); let prev = -Infinity;
   for (const it of c.items) {
    const ly = Math.max(it.y, prev + 14); prev = ly;
    const fromX = c.side === "l" ? it.x - it.r - 2 : it.x + it.r + 2, toX = c.side === "l" ? c.x + 4 : c.x - 4;
    leads.append(svgEl("path", {d: "M" + fromX + " " + it.y + " L" + toX + " " + ly, class: "tm-cq-tape-lead"}));
    svg.append(svgEl("text", {x: c.x, y: ly + 4, "text-anchor": c.side === "l" ? "end" : "start", class: "tm-cq-dot-value", "aria-hidden": "true"}, num(it.v)));
   }
  }
  if (labels) { sideMarks(svg, 0, false); sideMarks(svg, BACK, true); }
  svg.append(svgEl("text", {x: 80, y: 348, "text-anchor": "middle", class: "tm-cq-body-caption"}, "Frente"));
  svg.append(svgEl("text", {x: BACK + 80, y: 348, "text-anchor": "middle", class: "tm-cq-body-caption"}, "Costas"));
  return svg;
 }
 const SKIN_LABEL = Object.fromEntries(FIELDS.skinfolds.map(([k, l]) => [k, l.replace(/\s*\(.*\)$/, "")]));
 function hideDotLabel(svg) { svg.querySelector(".tm-cq-body-hover")?.remove(); }
 function showDotLabel(svg, x, y, text, bounds = [0, 360]) {
  hideDotLabel(svg);
  const w = Math.max(60, text.length * 6.2 + 16), h = 22;
  const lx = Math.max(bounds[0] + 2, Math.min(bounds[1] - 2 - w, x - w / 2)), ly = y - 14 - h < 2 ? y + 12 : y - 14 - h;
  const g = svgEl("g", {class: "tm-cq-body-hover", "pointer-events": "none"});
  g.append(svgEl("rect", {x: lx, y: ly, width: w, height: h, rx: 6}), svgEl("text", {x: lx + w / 2, y: ly + 15, "text-anchor": "middle"}, text));
  svg.append(g);
 }
 const TAPE_LABEL = {arm_relaxed: "Braço relaxado (dir.)", chest: "Peitoral", waist: "Cintura", abdominal_girth: "Abdominal", hip: "Glúteo",
  thigh_mid: "Coxa média (dir.)", thigh_mid_left: "Coxa média (esq.)", calf_girth: "Gémeo (dir.)", calf_girth_left: "Gémeo (esq.)"};
 function perimeterMap(fig, m, opts) {
  const svg = svgEl("svg", {viewBox: "0 0 360 335", class: "tm-cq-body-map", role: "img", "aria-label": "Perímetros no corpo"});
  const g = svgEl("g", {transform: "translate(100,0)"}); g.innerHTML = bodyShape(fig, 0, false); svg.append(g);
  const left = ["arm_relaxed", "thigh_mid", "calf_girth"], trunk = ["chest", "waist", "abdominal_girth", "hip"];
  for (const [key, site] of Object.entries(TAPE_SITE)) {
   const v = m[key]; if (!v) continue;
   const [x1, x2, y] = fig.tapes[site];
   const d = "M" + x1 + " " + y + " Q" + ((x1 + x2) / 2) + " " + (y + 3.5) + " " + x2 + " " + y;
   const tape = svgEl("path", {d, class: "tm-cq-tape"});
   g.append(tape);
   // Zona de toque mais larga que a fita: mostra o valor e, se houver opts, escolhe a medida.
   const hit = svgEl("path", {d, class: "tm-cq-tape-hit", tabindex: 0, role: "button", "aria-label": (TAPE_LABEL[key] || key) + ": " + num(v) + " cm"});
   const show = () => { tape.classList.add("is-hover"); showDotLabel(svg, 100 + (x1 + x2) / 2, y, (TAPE_LABEL[key] || key) + " · " + num(v) + " cm"); };
   const hide = () => { tape.classList.remove("is-hover"); hideDotLabel(svg); };
   hit.addEventListener("pointerenter", show); hit.addEventListener("focus", show);
   hit.addEventListener("pointerleave", hide); hit.addEventListener("blur", hide);
   pickable(hit, key, opts); if (opts && opts.selected === key) tape.classList.add("is-selected");
   g.append(hit);
   const isLeft = left.includes(key), isTrunk = trunk.includes(key);
   const tx = isLeft ? (key === "arm_relaxed" ? 100 + x1 - 6 : 100 + Math.min(x1, 52) - 8) : (isTrunk ? 238 : 100 + x2 + 8);
   if (isTrunk) svg.append(svgEl("path", {d: "M" + (100 + x2 + 2) + " " + y + " L" + (tx - 4) + " " + y, class: "tm-cq-tape-lead"}));
   svg.append(svgEl("text", {x: tx, y: y + 4, "text-anchor": isLeft ? "end" : "start", class: "tm-cq-tape-value"}, num(v)));
  }
  if (opts && opts.labels) sideMarks(svg, 100, false);
  return svg;
 }

 // Pontos de corte da soma das 8 pregas: 4 níveis com nomes e paleta únicos em todo o backoffice
 // (ficha, pregas, Equipas e relatórios). Tons afinados para modo escuro, claro e impressão.
 const CUT_LABELS = ["Ótimo", "Bom", "Aceitável", "A melhorar"];
 const CUT_PALETTE = {
  dark: ["#5FAE74", "#A6D48E", "#F1CF63", "#F2A067"],
  light: ["#3F8A57", "#8CC277", "#E9BF45", "#E2834A"],
  print: ["#3B7A4C", "#86BC6F", "#F0C94A", "#DE7A3F"]
 };
 const cutTheme = () => (document.documentElement && document.documentElement.dataset.adminTheme) === "light" ? "light" : "dark";
 const cutColors = mode => CUT_PALETTE[mode || cutTheme()] || CUT_PALETTE.dark;
 function cutIndex(sum, cutoffs) {
  if (sum == null || !cutoffs) return null;
  const {dark_max: d, yellow_min: y, red_min: r} = cutoffs;
  return sum >= r ? 3 : sum >= y ? 2 : sum > d ? 1 : 0;
 }
 // Categoria de uma soma: cor para traços/textos no tema atual e «fill» (tons claros, texto escuro
 // por cima) para cartões preenchidos.
 function skinfoldCategory(sum, cutoffs) {
  const i = cutIndex(sum, cutoffs);
  if (i == null) return null;
  const {dark_max: d, yellow_min: y, red_min: r} = cutoffs;
  const ranges = ["≤ " + num(d) + " mm", "> " + num(d) + " a < " + num(y) + " mm", num(y) + " a < " + num(r) + " mm", "≥ " + num(r) + " mm"];
  return {code: ["dark-green", "light-green", "yellow", "red"][i], index: i, color: cutColors()[i], fill: CUT_PALETTE.dark[i], label: CUT_LABELS[i] + " · " + ranges[i]};
 }
 const figureFor = sex => BODY_FIGURES[sex === "F" ? "F" : "M"];
 // Enter num campo de medição passa para o campo seguinte (o último não faz nada).
 function advanceOnEnter(root, selector) {
  root.addEventListener("keydown", e => {
   if (e.key !== "Enter" || e.shiftKey || e.isComposing || !e.target.matches || !e.target.matches(selector)) return;
   const fields = [...root.querySelectorAll(selector)].filter(x => !x.disabled && x.offsetParent !== null);
   const i = fields.indexOf(e.target);
   e.preventDefault();
   if (i >= 0 && i < fields.length - 1) { fields[i + 1].focus(); if (fields[i + 1].select) fields[i + 1].select(); }
  });
 }
 window.TmBodyFigures = {FIELDS, SKIN_SITE, SKIN_LABEL, figureFor, skinfoldMap, perimeterMap, skinfoldCategory, cutColors, cutIndex, CUT_LABELS, num, advanceOnEnter};
})();
