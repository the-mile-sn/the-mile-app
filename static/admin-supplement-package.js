/* Biblioteca › Suplementos: embalagem (31/12/2026).
   Tipo, quantidade e unidade por embalagem no editor, e o resumo por baixo da dose na lista.
   O editor continua a gravar como sempre; aqui só se juntam os três campos ao mesmo pedido,
   para que a ficha e a embalagem fiquem guardadas numa única gravação. */
(() => {
 "use strict";
 const PATH = "/api/v2/supplement-library", $ = id => document.getElementById(id);
 const kind = $("supp-lib-pack-kind"), size = $("supp-lib-pack-size"), unit = $("supp-lib-pack-unit"), list = $("supp-lib-list"), dialog = $("supp-library-dialog");
 if (!kind || !size || !unit || !list || !dialog) return;
 const COUNTED = {"cáps.": ["cápsula", "cápsulas"], "comp.": ["comprimido", "comprimidos"], saquetas: ["saqueta", "saquetas"], gotas: ["gota", "gotas"], pastilhas: ["pastilha", "pastilhas"], "un.": ["unidade", "unidades"]};
 let items = [];
 const number = v => Number(String(v).trim().replace(",", "."));
 const text = i => { const n = i.package_size, u = COUNTED[i.package_unit]; return i.package_kind[0].toUpperCase() + i.package_kind.slice(1) + " de " + Number(n).toLocaleString("pt-PT", {maximumFractionDigits: 3}) + " " + (u ? u[n === 1 ? 0 : 1] : i.package_unit); };
 const set = (node, value) => { node.value = value; node.dispatchEvent(new Event("change", {bubbles: true})); };
 function fill(item) {
  set(kind, item?.package_kind || "embalagem"); set(unit, item?.package_unit || "g");
  size.value = item?.package_size ? String(item.package_size).replace(".", ",") : "";
 }
 // Cada linha da lista encontra o seu suplemento pelo nome e, se houver repetidos, pela dose.
 function itemOf(row) {
  const name = row?.querySelector(".tm-supp-table-name strong")?.textContent, same = items.filter(i => i.name === name);
  return same.length > 1 ? same.find(i => i.dose === row.cells[1]?.firstChild?.textContent) || same[0] : same[0];
 }
 function label() {
  for (const row of list.rows) {
   const box = row.cells[1], item = itemOf(row); if (!box) continue;
   const want = item?.package_size ? text(item) : ""; let note = box.querySelector(".tm-supp-table-pack");
   if (!want) { note?.remove(); continue; }
   if (!note) { note = document.createElement("small"); note.className = "tm-supp-table-pack"; box.append(note); }
   if (note.textContent !== want) note.textContent = want;
  }
 }
 new MutationObserver(label).observe(list, {childList: true, subtree: true});
 list.addEventListener("click", e => { const b = e.target.closest(".tm-supp-library-edit"); if (b) fill(itemOf(b.closest("tr"))); }, true);
 $("supp-library-new")?.addEventListener("click", () => fill(null), true);
 const invalid = () => { const v = size.value.trim(); if (!v) return false; const n = number(v); return !(n > 0 && n <= 100000) || (!!COUNTED[unit.value] && !Number.isInteger(n)); };
 $("supp-lib-save").addEventListener("click", e => {
  if (!invalid()) return;
  e.preventDefault(); e.stopImmediatePropagation();
  $("supp-lib-feedback").textContent = "Quantidade por embalagem inválida (ex.: 500)."; size.focus();
 }, true);

 const send = window.fetch;
 window.fetch = async function (url, options) {
  const path = typeof url === "string" ? url.split("?")[0] : "", method = (options?.method || "GET").toUpperCase();
  if (path !== PATH) return send.apply(this, arguments);
  if (method === "POST" && dialog.open && typeof options.body === "string") {
   const body = JSON.parse(options.body);
   if (!("package_size" in body)) options = {...options, body: JSON.stringify({...body, package_kind: kind.value, package_size: size.value.trim() ? number(size.value) : null, package_unit: unit.value})};
  }
  const answer = await send.call(this, url, options);
  if (method === "GET" && answer.ok) answer.clone().json().then(d => { items = d.items || []; label(); }).catch(() => {});
  return answer;
 };
})();
