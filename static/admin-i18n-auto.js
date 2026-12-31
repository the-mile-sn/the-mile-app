"use strict";
/* 30/12/2026 · Idiomas ativos e tradução automática.
   - Traduções: escolha da língua, «Para confirmar», áreas e «Traduzir…».
   - Definições › Idiomas: línguas ativas, tradução automática, confirmações e glossário.
   Só para administradores; não mexe na revisão manual existente do inglês. */
(()=>{
 const API="/api/v2/admin/i18n/auto";
 const NAMES={en:"Inglês",es:"Espanhol"};
 const REASON_CLASS={numbers:"is-risk",personal:"is-risk",error:"is-risk",review:"is-review",source_typo:"is-risk"};
 let csrf="",language="en",view=null,poll=0,settingsCache=null;
 const $=id=>document.getElementById(id);
 const el=(tag,cls,text)=>{const n=document.createElement(tag);if(cls)n.className=cls;if(text!=null)n.textContent=String(text);return n;};
 const btn=(cls,text,fn)=>{const b=el("button",cls,text);b.type="button";if(fn)b.addEventListener("click",fn);return b;};
 const fmt=n=>Number(n||0).toLocaleString("pt-PT");
 const MESSAGES={
  translation_key_missing:"A ligação ao Claude ainda não está configurada.",
  translation_key_invalid:"A chave do Claude não é válida.",
  translation_credits:"Acabaram os créditos do Claude.",
  translation_rate_limited:"O Claude pediu para esperar. Tenta daqui a pouco.",
  translation_api_unreachable:"Não foi possível falar com o Claude.",
  translation_already_running:"Já está a traduzir ou a rever. Espera que termine.",
  translation_flag_not_found:"Já foi tratada entretanto.",
  translation_numbers_changed:"Os números ou as unidades não batem certo com o português.",
  translation_source_changed:"O português mudou entretanto. Atualiza a página.",
  glossary_term_exists:"Esse termo já está no glossário."
 };
 const say=(node,msg,error)=>{if(!node)return;node.textContent=msg||"";node.dataset.error=error?"1":"0";};
 const errorText=e=>MESSAGES[e?.message]||MESSAGES[e]||"Não foi possível concluir.";
 async function session(){
  if(csrf)return csrf;
  const r=await fetch("/api/me",{credentials:"same-origin"});const d=await r.json().catch(()=>({}));
  csrf=d.csrf||"";return csrf;
 }
 async function send(path,body){
  const opt={method:body===undefined?"GET":"POST",credentials:"same-origin",headers:{"Accept":"application/json"}};
  if(body!==undefined){opt.headers["Content-Type"]="application/json";opt.headers["X-CSRF-Token"]=await session();opt.body=JSON.stringify(body);}
  const r=await fetch(path,opt);let d={};try{d=await r.json();}catch(_){}
  if(!r.ok)throw Error(d.error||"http_"+r.status);
  return d;
 }

 /* ---------------- Traduções ---------------- */
 function host(){
  const app=$("i18n-app");if(!app)return null;
  let box=$("i18n-auto");
  if(!box){box=el("section","i18n-auto");box.id="i18n-auto";box.setAttribute("aria-label","Tradução automática");
   const fb=$("i18n-feedback");if(fb)fb.before(box);else app.prepend(box);}
  return box;
 }
 function since(ts){
  if(!ts)return "";
  const m=Math.max(0,Math.round((Date.now()/1000-ts)/60));
  return m<1?"agora":m<60?"há "+m+" min":m<1440?"há "+Math.round(m/60)+" h":"há "+Math.round(m/1440)+" dias";
 }
 async function load(){
  const box=host();if(!box)return;
  try{view=await send(API+"?language="+language);}
  catch(e){if(e.message==="http_404"||e.message==="not_found"){box.hidden=true;return;}box.replaceChildren(el("p","tm-load-error",errorText(e)));return;}
  render();
 }
 function render(){
  const box=host();if(!box||!view)return;
  box.hidden=false;box.replaceChildren();
  const app=$("i18n-app");
  const langs=(view.settings.languages||[]);
  if(!langs.includes(language)&&langs.length){language=langs[0];}
  app.classList.toggle("is-auto-lang",language!=="en");
  app.classList.add("has-auto");
  // Cabeçalho: estado à esquerda; língua e mais opções à direita (como no canvas).
  const head=el("div","i18n-auto-head");
  const job=view.job,rjob=view.review_job;
  const busy=(job&&job.state==="running")||(rjob&&rjob.state==="running");
  const status=el("span","i18n-auto-status");
  const dot=el("i","i18n-auto-dot");
  let text;
  if(job&&job.state==="running"){dot.classList.add("is-busy");text="A traduzir · "+fmt(job.done)+" de "+fmt(job.total);}
  else if(rjob&&rjob.state==="running"){dot.classList.add("is-busy");text="A rever · "+fmt(rjob.done)+" de "+fmt(rjob.total);}
  else if(!view.key_configured){dot.classList.add("is-off");text="Tradução automática por ligar";}
  else if(!view.settings.auto){dot.classList.add("is-off");text="Tradução automática desligada";}
  else text="Tradução automática ligada"+(job&&job.finished_at?" · última "+since(job.finished_at):"");
  status.append(dot,el("span","",text));
  head.append(status);
  const tools=el("div","i18n-auto-tools");
  const missing=view.kpi.missing;
  if(view.key_configured&&missing>0&&!busy){
   const first=view.kpi.approved===0;
   tools.append(btn("i18n-auto-run",first?"Traduzir tudo para "+(NAMES[language]||language).toLowerCase():"Traduzir o que falta",run));
  }
  if(langs.length>1){
   const seg=el("div","i18n-auto-seg");seg.setAttribute("role","group");seg.setAttribute("aria-label","Língua");
   for(const l of langs){const b=btn(l===language?"is-on":"",NAMES[l]||l,()=>{if(language===l)return;language=l;load();});b.setAttribute("aria-pressed",String(l===language));seg.append(b);}
   tools.append(seg);
  }
  tools.append(moreMenu(busy));
  head.append(tools);
  box.append(head);
  const feedback=el("p","i18n-auto-feedback");feedback.setAttribute("role","status");box.append(feedback);
  box._feedback=feedback;
  if(job&&job.state==="failed"&&job.error)say(feedback,errorText(job.error),true);
  else if(rjob&&rjob.state==="failed"&&rjob.error)say(feedback,errorText(rjob.error),true);
  // Contadores: nas línguas novas; o inglês mantém os seus (por rever, desatualizadas).
  if(language!=="en"){
   const k=el("div","i18n-auto-kpis");
   for(const [n,l,c] of [[view.kpi.approved,"Traduzidas"],[view.kpi.automatic,"Automáticas"],[view.kpi.flagged,"Para confirmar",view.kpi.flagged?"is-warn":""],[missing,"Por traduzir"]]){
    const card=el("div","i18n-auto-kpi "+(c||""));card.append(el("strong","",fmt(n)),el("span","",l));k.append(card);
   }
   box.append(k);
  }
  if(view.confirm.length)box.append(confirmCard(feedback));
  if(language!=="en"){
   const card=el("section","i18n-auto-card");card.append(el("h3","","Áreas"));
   const grid=el("div","i18n-auto-areas");
   for(const a of view.areas){
    if(!a.total)continue;
    const item=el("div","i18n-auto-area");const pct=a.total?Math.round(a.approved*100/a.total):0;
    const bar=el("div","i18n-auto-bar");const fill=el("i");fill.style.width=pct+"%";bar.append(fill);
    item.append(el("strong","",a.label),el("small","",fmt(a.total)+(a.kind==="plan"?" textos de planos":" textos")),bar,
     el("small","",a.flagged?fmt(a.flagged)+" para confirmar":pct+"% traduzido"));
    grid.append(item);
   }
   card.append(grid);box.append(card);
  }
  clearTimeout(poll);
  if(busy)poll=setTimeout(load,3000);
 }
 function moreMenu(busy){
  const wrap=el("div","i18n-auto-more");
  const trigger=btn("i18n-auto-more-btn","",()=>{const open=list.hidden;list.hidden=!open;trigger.setAttribute("aria-expanded",String(open));});
  trigger.setAttribute("aria-label","Mais opções");trigger.setAttribute("aria-haspopup","menu");trigger.setAttribute("aria-expanded","false");
  trigger.innerHTML='<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="6" cy="12" r="1.6"/><circle cx="12" cy="12" r="1.6"/><circle cx="18" cy="12" r="1.6"/></svg>';
  const list=el("div","i18n-auto-menu");list.setAttribute("role","menu");list.hidden=true;
  const item=(label,fn,disabled)=>{const b=btn("",label,()=>{list.hidden=true;fn();});b.setAttribute("role","menuitem");b.disabled=!!disabled;list.append(b);};
  if(view.key_configured)item("Rever traduções em "+(NAMES[language]||language).toLowerCase(),startReview,busy);
  if($("tm-admin-nav-settings"))item("Definições das traduções",openSettings);
  if(!list.children.length)return el("span");
  document.addEventListener("click",e=>{if(!wrap.contains(e.target)){list.hidden=true;trigger.setAttribute("aria-expanded","false");}});
  list.addEventListener("keydown",e=>{if(e.key==="Escape"){list.hidden=true;trigger.focus();}});
  wrap.append(trigger,list);return wrap;
 }
 async function startReview(){
  const fb=host()?._feedback;
  try{await send(API+"/review",{language});say(fb,"A rever as traduções. Podes continuar a trabalhar.");await load();}
  catch(e){say(fb,errorText(e),true);}
 }
 function openSettings(){
  $("tm-admin-nav-settings")?.click();
  const go=()=>{const s=$("tm-settings-languages");if(s){s.scrollIntoView({behavior:"smooth",block:"start"});return true;}return false;};
  if(!go()){let n=0;const t=setInterval(()=>{if(go()||++n>20)clearInterval(t);},150);}
 }
 function confirmCard(feedback){
  const card=el("section","i18n-auto-card");
  const head=el("div","i18n-auto-card-head");head.append(el("h3","","Para confirmar · "+fmt(view.kpi.flagged)));
  if(view.confirm.some(x=>["dose","plan_note","recipe"].includes(x.reason)&&x.candidate))
   head.append(btn("i18n-auto-ghost","Confirmar os de baixo risco",async e=>{
    e.currentTarget.disabled=true;
    try{const r=await send(API+"/confirm-low-risk",{language});say(feedback,fmt(r.approved)+" confirmadas.");await load();}
    catch(err){say(feedback,errorText(err),true);e.currentTarget.disabled=false;}
   }));
  card.append(head);
  const list=el("div","i18n-auto-list");
  for(const item of view.confirm){
   const row=el("div","i18n-auto-row");
   const where=el("div","i18n-auto-where");where.append(el("strong","",item.area_label),el("small","",item.label+(item.context?" · "+item.context:"")));
   const pt=el("div","i18n-auto-pt",item.source_text);
   const tr=el("div","i18n-auto-tr");
   const input=el("textarea","i18n-auto-input");input.rows=1;input.value=item.candidate||"";input.setAttribute("aria-label","Tradução");input.placeholder=item.reason==="personal"?"Escrever a tradução":"";
   const fit=()=>{input.style.height="auto";input.style.height=input.scrollHeight+"px";};
   input.addEventListener("input",fit);requestAnimationFrame(fit);
   const chip=el("span","i18n-auto-reason "+(REASON_CLASS[item.reason]||""),item.reason_label);
   tr.append(input,chip);
   if(item.reason==="source_typo")tr.append(el("small","i18n-auto-detail","Corrigir no original: «"+item.detail+"»"));
   else if(item.detail)tr.append(el("small","i18n-auto-detail",item.detail));
   if(item.reason==="review"&&item.current)tr.append(el("small","i18n-auto-detail","Atual: "+item.current));
   if(item.reason==="source_typo")input.readOnly=true;
   const ok=btn("i18n-auto-ok","Confirmar",async()=>{
    const value=input.value.trim();if(!value){input.focus();return;}
    ok.disabled=true;
    try{await send(API+"/confirm",{entity_kind:item.entity_kind,entity_id:item.entity_id,field_path:item.field_path,language,expected_source_hash:item.source_hash,translated_text:value});
     row.remove();view.kpi.flagged--;say(feedback,"Confirmada.");}
    catch(err){say(feedback,errorText(err),true);ok.disabled=false;}
   });
   input.addEventListener("keydown",e=>{if(e.key==="Enter"&&!e.shiftKey&&!e.altKey){e.preventDefault();ok.click();}if(e.key==="Escape"){input.value=item.candidate||"";input.blur();}});
   const acts=el("div","i18n-auto-acts");
   const reviewing=item.reason==="review"||item.reason==="source_typo";
   if(reviewing){
    const keep=btn("i18n-auto-ghost","Manter",async()=>{
     keep.disabled=true;
     try{await send(API+"/dismiss",{entity_kind:item.entity_kind,entity_id:item.entity_id,field_path:item.field_path,language});row.remove();view.kpi.flagged--;say(feedback,"Mantida a tradução atual.");}
     catch(err){say(feedback,errorText(err),true);keep.disabled=false;}
    });
    keep.title=item.reason==="source_typo"?"Fechar depois de corrigir o português":"Manter a tradução atual";
    acts.append(keep);
   }else acts.append(btn("i18n-auto-ghost","Editar",()=>{input.focus();input.select();}));
   if(item.reason!=="source_typo")acts.append(ok);
   row.append(where,pt,tr,acts);list.append(row);
  }
  card.append(list);return card;
 }
 async function run(e){
  const b=e.currentTarget;b.disabled=true;
  try{await send(API+"/run",{language});await load();}
  catch(err){b.disabled=false;say(document.querySelector("#i18n-auto .i18n-auto-feedback"),errorText(err),true);}
 }

 /* ---------------- Definições › Idiomas ---------------- */
 function settingsHost(){
  const page=$("tm-admin-settings");if(!page)return null;
  let s=$("tm-settings-languages");
  if(!s){
   s=el("section","calendar-panel tm-settings-languages");s.id="tm-settings-languages";s.setAttribute("aria-labelledby","tm-settings-languages-title");
   const after=$("tm-settings-appearance");if(after)after.after(s);else page.append(s);
  }
  return s;
 }
 function sw(on,label,fn,locked){
  const b=btn("tm-switch",null,()=>{if(locked)return;fn(!(b.getAttribute("aria-checked")==="true"));});
  b.setAttribute("role","switch");b.setAttribute("aria-checked",String(!!on));b.setAttribute("aria-label",label);b.append(el("i"));
  if(locked){b.disabled=true;b.classList.add("is-locked");}
  return b;
 }
 async function loadSettings(){
  const s=settingsHost();if(!s)return;
  try{settingsCache=await send(API+"/settings");}
  catch(e){s.hidden=true;return;}
  s.hidden=false;renderSettings();
 }
 async function saveSettings(patch,feedback){
  const next={...settingsCache.settings,...patch};
  try{const r=await send(API+"/settings",{languages:next.languages,auto:next.auto,confirm:next.confirm});settingsCache.settings=r.settings;renderSettings();}
  catch(e){say(feedback,errorText(e),true);}
 }
 function renderSettings(){
  const s=settingsHost();if(!s||!settingsCache)return;
  const st=settingsCache.settings;
  s.replaceChildren(el("h3","","Idiomas"));
  const feedback=el("p","tm-lang-feedback");feedback.setAttribute("role","status");
  const rows=el("div","tm-lang-list");
  const row=(title,sub,control)=>{const r=el("div","tm-appearance-row tm-lang-row");const t=el("span","tm-lang-name");t.append(el("span","",title));if(sub)t.append(el("small","",sub));r.append(t,control);return r;};
  rows.append(row("Português","Língua base",sw(true,"Português",null,true)));
  for(const code of Object.keys(settingsCache.supported||NAMES)){
   rows.append(row(NAMES[code]||code,null,sw(st.languages.includes(code),NAMES[code]||code,on=>{
    const langs=on?[...st.languages,code]:st.languages.filter(l=>l!==code);saveSettings({languages:langs},feedback);
   })));
  }
  s.append(rows);
  const auto=el("div","tm-lang-block");
  auto.append(row("Tradução automática",settingsCache.key_configured?"Ligação ao Claude configurada":"Ligação ao Claude por configurar",sw(st.auto,"Tradução automática",on=>saveSettings({auto:on},feedback))));
  const conf=el("div","tm-lang-confirm");conf.append(el("span","tm-lang-label","Pedir sempre confirmação em"));
  for(const [k,label] of [["supplement_doses","Doses e instruções de suplementos"],["plan_notes","Notas escritas nos planos"],["recipes","Receitas"]]){
   const lab=el("label","tm-lang-check");const box=el("input");box.type="checkbox";box.checked=!!st.confirm[k];
   box.addEventListener("change",()=>saveSettings({confirm:{...st.confirm,[k]:box.checked}},feedback));
   lab.append(box,el("span","",label));conf.append(lab);
  }
  auto.append(conf);s.append(auto);
  s.append(glossaryBlock(feedback),feedback);
 }
 function glossaryBlock(feedback){
  const block=el("div","tm-lang-block tm-lang-glossary");
  const head=el("div","tm-lang-glossary-head");head.append(el("span","tm-lang-label","Glossário · "+fmt(settingsCache.glossary.length)+" termos"));
  const langs=Object.keys(settingsCache.supported||NAMES);
  const table=el("div","tm-lang-table");
  const header=el("div","tm-lang-trow is-head");header.append(el("span","","Português"),...langs.map(l=>el("span","",NAMES[l]||l)),el("span"));table.append(header);
  const line=(term)=>{
   const r=el("div","tm-lang-trow");
   const src=el("input","tm-lang-input");src.value=term?term.source_text:"";src.placeholder="Termo em português";src.setAttribute("aria-label","Termo em português");
   const outs=langs.map(l=>{const i=el("input","tm-lang-input");i.value=term?term.translations[l]||"":"";i.setAttribute("aria-label",NAMES[l]||l);return [l,i];});
   const save=async()=>{
    if(!src.value.trim())return;
    const body={source_text:src.value.trim(),translations:Object.fromEntries(outs.map(([l,i])=>[l,i.value.trim()]))};
    if(term&&term.id)body.id=term.id;
    if(term&&term.source_text===body.source_text&&langs.every(l=>(term.translations[l]||"")===body.translations[l]))return;
    try{const saved=await send(API+"/glossary",body);if(term){Object.assign(term,saved);}else{settingsCache.glossary.push(saved);renderSettings();}}
    catch(e){say(feedback,errorText(e),true);}
   };
   for(const i of [src,...outs.map(x=>x[1])]){i.addEventListener("keydown",e=>{if(e.key==="Enter"){e.preventDefault();i.blur();}if(e.key==="Escape"){i.blur();}});i.addEventListener("change",save);}
   const del=btn("tm-lang-del","×",async()=>{
    if(!term){r.remove();return;}
    try{await send(API+"/glossary/delete",{id:term.id});settingsCache.glossary=settingsCache.glossary.filter(t=>t.id!==term.id);renderSettings();}
    catch(e){say(feedback,errorText(e),true);}
   });del.setAttribute("aria-label","Remover termo");
   r.append(src,...outs.map(x=>x[1]),del);return r;
  };
  for(const t of settingsCache.glossary)table.append(line(t));
  head.append(btn("tm-lang-add","+ Termo",()=>{const r=line(null);table.append(r);r.querySelector("input").focus();}));
  block.append(head,table);return block;
 }

 /* ---------------- arranque ---------------- */
 function watch(id,fn){
  const node=$(id);if(!node)return;
  const go=()=>{if(!node.hidden)fn();};
  new MutationObserver(go).observe(node,{attributes:true,attributeFilter:["hidden"]});go();
 }
 function boot(){
  if($("tm-admin-translations-page"))watch("tm-admin-translations-page",load);
  else if($("i18n-app"))load();
  watch("tm-admin-settings",loadSettings);
 }
 if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",boot);else boot();
})();
