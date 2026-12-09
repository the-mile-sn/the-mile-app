/* Cores das profissionais na agenda (08/12/2026). Um só sítio para a paleta.
   Cada profissional guarda uma cor (appt_professionals.color); sem cor escolhida,
   a Raquel, a Juliana e a Beatriz mantêm as de sempre e as outras ficam a cinzento. */
(function(){
 "use strict";
 const PALETTE=[
  ["violet","Violeta"],["green","Verde"],["blue","Azul"],["orange","Laranja"],
  ["pink","Rosa"],["teal","Turquesa"],["amber","Mostarda"],["red","Vermelho"]
 ];
 const byName=new Map();
 const norm=name=>String(name||"").normalize("NFD").replace(/[̀-ͯ]/g,"").trim().toLowerCase();
 function fallback(name){
  const n=norm(name);
  return n.startsWith("raquel")?"violet":n.startsWith("juliana")?"green":n.startsWith("beatriz")?"blue":"";
 }
 function key(name){const k=byName.get(norm(name));return k!==undefined&&k!==""?k:fallback(name);}
 window.TMProColors={
  palette:PALETTE,
  set(list){for(const p of list||[])byName.set(norm(p.name),p.color||"");document.dispatchEvent(new CustomEvent("tm:pro-colors"));},
  key,
  defaultKey(name){return fallback(name);},
  cls(name){const k=key(name);return k?"is-c-"+k:"is-c-none";}
 };
})();
