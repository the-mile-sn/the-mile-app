"use strict";
/* 30/12/2026 · Idiomas ativos e tradução automática.
   - Traduções: escolha da língua, «Para confirmar», áreas e «Traduzir…».
   - Definições › Idiomas: línguas ativas, tradução automática, confirmações e glossário.
   Só para administradores; não mexe na revisão manual existente do inglês. */
(()=>{
 const API="/api/v2/admin/i18n/auto";
 const NAMES={en:"Inglês",es:"Espanhol"};
 const REASON_CLASS={numbers:"is-risk",personal:"is-risk",error:"is-risk",review:"is-review",source_typo:"is-risk"};
 let csrf="",language="en",view=null,poll=0,settingsCache=null,mode="texts",legacy=false,area="",query="",page=1,reasonFilter="";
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
  // A vista antiga (importar, histórico) só aparece a pedido, e só em inglês.
  legacy=false;
  app.classList.toggle("is-auto-lang",!legacy);
  app.classList.add("has-auto");
  const job=view.job,rjob=view.review_job;
  const busy=(job&&job.state==="running")||(rjob&&rjob.state==="running");
  const name=(NAMES[language]||language).toLowerCase();
  // Cabeçalho: língua e menu à direita.
  const head=el("div","i18n-auto-head");
  const tools=el("div","i18n-auto-tools");
  if(langs.length>1){
   const seg=el("div","i18n-auto-seg");seg.setAttribute("role","group");seg.setAttribute("aria-label","Língua");
   for(const l of langs){const b=btn(l===language?"is-on":"",NAMES[l]||l,()=>{if(language===l)return;language=l;page=1;load();});b.setAttribute("aria-pressed",String(l===language));seg.append(b);}
   tools.append(seg);
  }
  tools.append(moreMenu(busy));
  head.append(tools);box.append(head);
  const feedback=el("p","i18n-auto-feedback");feedback.setAttribute("role","status");
  box._feedback=feedback;
  if(mode==="glossary"){box.append(feedback);glossaryCard(box,feedback);return;}
  // Linha de estado.
  const k=view.kpi;
  const strip=el("div","i18n-auto-strip");const ring=el("span","i18n-auto-ring");
  const words=el("div","i18n-auto-strip-text");let title,meta,action=null;
  const last=Math.max(view.checked_at||0,job&&job.finished_at||0);
  const checked=view.settings.auto&&view.key_configured&&last?" · verificado "+since(last):"";
  if(job&&job.state==="running"){ring.classList.add("is-busy");title="A traduzir · "+fmt(job.done)+" de "+fmt(job.total);meta="Podes continuar a trabalhar.";}
  else if(rjob&&rjob.state==="running"){ring.classList.add("is-busy");title="A rever · "+fmt(rjob.done)+" de "+fmt(rjob.total);meta="O que tiver problemas aparece em «Para confirmar».";}
  else if(k.flagged>0){ring.classList.add("is-warn");title=fmt(k.flagged)+" para confirmar";meta=fmt(k.approved)+" textos traduzidos"+checked;}
  else if(k.missing>0){ring.classList.add("is-warn");title=fmt(k.missing)+" por traduzir";meta=fmt(k.approved)+" textos traduzidos"+checked;
   if(view.key_configured)action=btn("i18n-auto-run",k.approved===0?"Traduzir tudo para "+name:"Traduzir o que falta",run);}
  else{title="Tudo traduzido";meta=fmt(k.approved)+" textos em "+name+checked;}
  if(!view.key_configured)meta+=" · tradução automática por ligar";
  else if(!view.settings.auto)meta+=" · tradução automática desligada";
  words.append(el("strong","",title),el("span","",meta));
  strip.append(ring,words);if(action)strip.append(action);
  box.append(strip,feedback);
  if(job&&job.state==="failed"&&job.error)say(feedback,errorText(job.error),true);
  else if(rjob&&rjob.state==="failed"&&rjob.error)say(feedback,errorText(rjob.error),true);
  if(view.confirm.length)box.append(confirmCard(feedback));
  box.append(textsCard(feedback));
  clearTimeout(poll);
  if(busy)poll=setTimeout(load,3000);
 }
 /* Textos: procurar e corrigir, por área. */
 function textsCard(feedback){
  const card=el("section","i18n-auto-card i18n-auto-texts");
  card.append(el("h3","","Textos"));
  const chips=el("div","i18n-auto-chips");chips.setAttribute("role","group");chips.setAttribute("aria-label","Área");
  const search=el("label","i18n-auto-search");const q=el("input");q.type="search";q.placeholder="Pesquisar em português ou "+(NAMES[language]||"").toLowerCase();q.value=query;q.setAttribute("aria-label","Pesquisar textos");
  search.append(el("span","i18n-auto-search-icon"),q);
  const list=el("div","i18n-auto-tlist");const more=el("div","i18n-auto-pager");
  card.append(chips,search,list,more);
  let timer=0;
  q.addEventListener("input",()=>{clearTimeout(timer);timer=setTimeout(()=>{query=q.value;page=1;fill();},250);});
  async function fill(){
   list.replaceChildren(el("p","tm-loading","A carregar…"));
   let data;
   try{data=await send(API+"/texts?language="+language+"&area="+encodeURIComponent(area)+(query?"&query="+encodeURIComponent(query):"")+"&page="+page);}
   catch(e){list.replaceChildren(el("p","tm-load-error",errorText(e)));return;}
   if(!area&&data.areas.length){area=data.areas[0].kind;return fill();}
   chips.replaceChildren(...data.areas.map(a=>{const b=btn(a.kind===area?"is-on":"","",()=>{if(area===a.kind)return;area=a.kind;page=1;fill();});b.append(el("span","",a.label),el("i","",fmt(a.total)));b.setAttribute("aria-pressed",String(a.kind===area));return b;}));
   list.replaceChildren();
   if(!data.items.length){list.append(el("p","i18n-auto-empty",query?"Nada encontrado.":"Sem textos nesta área."));}
   else{
    const head=el("div","i18n-auto-trow is-head");head.append(el("span","","Português"),el("span","",NAMES[language]||language),el("span"));list.append(head);
    for(const it of data.items)list.append(textRow(it,feedback));
   }
   more.replaceChildren();
   const pages=Math.ceil(data.total/data.page_size);
   if(pages>1){
    const prev=btn("i18n-auto-ghost","Anterior",()=>{page--;fill();card.scrollIntoView({block:"start",behavior:"smooth"});});prev.disabled=page<=1;
    const next=btn("i18n-auto-ghost","Seguinte",()=>{page++;fill();card.scrollIntoView({block:"start",behavior:"smooth"});});next.disabled=page>=pages;
    more.append(prev,el("span","",fmt(page)+" de "+fmt(pages)),next);
   }
  }
  fill();
  return card;
 }
 function textRow(it,feedback){
  const row=el("div","i18n-auto-trow");
  const pt=el("div","i18n-auto-tpt");pt.append(el("span","",it.source_text),el("small","",[it.label,it.context!==it.source_text?it.context:""].filter(Boolean).join(" · ")));
  const tr=el("div","i18n-auto-ttr");
  const show=()=>{tr.replaceChildren(el("span","",it.text||"—"));
   if(it.state==="flagged")tr.append(el("span","i18n-auto-tag","Para confirmar"));
   else if(it.state==="missing")tr.append(el("span","i18n-auto-tag","Por traduzir"));};
  show();
  const pen=btn("i18n-auto-pen","",()=>{
   const input=el("textarea","i18n-auto-input is-editing");input.rows=1;input.value=it.text;input.setAttribute("aria-label","Tradução");
   const fit=()=>{input.style.height="auto";input.style.height=input.scrollHeight+"px";};input.addEventListener("input",fit);
   const cancel=btn("i18n-auto-ghost","Cancelar",()=>{show();pen.hidden=false;});
   const save=btn("i18n-auto-ok","Guardar",async()=>{
    const value=input.value.trim();if(!value){input.focus();return;}
    save.disabled=true;
    try{await send(API+"/confirm",{entity_kind:it.entity_kind,entity_id:it.entity_id,field_path:it.field_path,language,expected_source_hash:it.source_hash,translated_text:value});
     it.text=value;it.state="approved";show();pen.hidden=false;say(feedback,"Guardada.");}
    catch(err){say(feedback,errorText(err),true);save.disabled=false;}
   });
   input.addEventListener("keydown",e=>{if(e.key==="Enter"&&!e.shiftKey){e.preventDefault();save.click();}if(e.key==="Escape")cancel.click();});
   const acts=el("div","i18n-auto-acts");acts.append(cancel,save);
   tr.replaceChildren(input,acts);pen.hidden=true;requestAnimationFrame(()=>{fit();input.focus();});
  });
  pen.setAttribute("aria-label","Editar tradução");
  pen.innerHTML='<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 20h4L19 9l-4-4L4 16v4zM14 6l4 4"/></svg>';
  row.append(pt,tr,pen);return row;
 }
 /* Glossário: termos que ficam sempre iguais. */
 async function glossaryCard(box,feedback){
  const card=el("section","i18n-auto-card");box.append(card);
  card.append(el("p","tm-loading","A carregar…"));
  try{settingsCache=await send(API+"/settings");}
  catch(e){card.replaceChildren(el("p","tm-load-error",errorText(e)));return;}
  const draw=()=>{card.replaceChildren(glossaryBlock(feedback,draw));};
  draw();
 }
 function moreMenu(busy){
  // Mesmo menu ⋯ do resto do backoffice (tm-row-menu).
  const trigger=btn("i18n-auto-more-btn","",()=>{if(document.querySelector(".i18n-auto-menu")){closeMenu();return;}openMenu();});
  trigger.setAttribute("aria-label","Mais opções");trigger.setAttribute("aria-haspopup","menu");trigger.setAttribute("aria-expanded","false");
  trigger.innerHTML='<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="6" cy="12" r="1.6"/><circle cx="12" cy="12" r="1.6"/><circle cx="18" cy="12" r="1.6"/></svg>';
  const ICONS={
   review:'<path d="M20 12a8 8 0 1 1-2.3-5.6M20 4v4.5h-4.5"/>',
   glossary:'<path d="M5 4.5h10.5a2.5 2.5 0 0 1 2.5 2.5v12.5H7.5A2.5 2.5 0 0 1 5 17V4.5zM5 17a2.5 2.5 0 0 1 2.5-2.5H18"/>',
   back:'<path d="M15 5l-7 7 7 7"/>',
   settings:'<circle cx="12" cy="12" r="3"/><path d="M12 3v2.5M12 18.5V21M3 12h2.5M18.5 12H21M5.6 5.6l1.8 1.8M16.6 16.6l1.8 1.8M5.6 18.4l1.8-1.8M16.6 7.4l1.8-1.8"/>'};
  function closeMenu(){document.querySelector(".i18n-auto-menu")?.remove();trigger.setAttribute("aria-expanded","false");}
  function openMenu(){
   const menu=el("div","tm-row-menu i18n-auto-menu");menu.setAttribute("role","menu");
   const item=(icon,label,fn,disabled)=>{const b=btn("tm-row-menu-item",null,()=>{closeMenu();fn();});b.setAttribute("role","menuitem");b.disabled=!!disabled;
    b.innerHTML='<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+ICONS[icon]+'</svg>';
    b.append(el("span","",label));menu.append(b);};
   if(view.key_configured)item("review",busy?"A rever…":"Rever traduções",startReview,busy);
   if(mode==="glossary")item("back","Voltar aos textos",()=>{mode="texts";render();});
   else item("glossary","Glossário",()=>{mode="glossary";render();});
   if($("tm-admin-nav-settings"))item("settings","Definições",openSettings);
   document.body.append(menu);
   const r=trigger.getBoundingClientRect();menu.style.top=(r.bottom+6)+"px";menu.style.left=Math.max(8,r.right-menu.offsetWidth)+"px";
   trigger.setAttribute("aria-expanded","true");menu.querySelector("button:not(:disabled)")?.focus();
  }
  if(!window.__i18nMenuWired){window.__i18nMenuWired=true;
   document.addEventListener("click",e=>{if(!e.target.closest?.(".i18n-auto-menu,.i18n-auto-more-btn"))document.querySelector(".i18n-auto-menu")?.remove();});
   document.addEventListener("keydown",e=>{if(e.key==="Escape")document.querySelector(".i18n-auto-menu")?.remove();});
   window.addEventListener("scroll",()=>document.querySelector(".i18n-auto-menu")?.remove(),{passive:true,capture:true});
  }
  return trigger;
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
  const groups=[["","Todos",()=>true],["doubt","Dúvidas",x=>x.reason==="doubt"],["numbers","Números",x=>x.reason==="numbers"],["review","Revisão",x=>x.reason==="review"],["source_typo","Gralhas",x=>x.reason==="source_typo"],["other","Outros",x=>!["doubt","numbers","review","source_typo"].includes(x.reason)]];
  const present=groups.filter(([k,,f])=>!k||view.confirm.some(f));
  if(present.length>2){
   const chips=el("div","i18n-auto-chips");
   for(const [k,label,f] of present){const b=btn(k===reasonFilter?"is-on":"","",()=>{reasonFilter=k;render();});b.append(el("span","",label),el("i","",fmt(view.confirm.filter(f).length)));b.setAttribute("aria-pressed",String(k===reasonFilter));chips.append(b);}
   card.append(chips);
  }
  const keep=(present.find(([k])=>k===reasonFilter)||groups[0])[2];
  const list=el("div","i18n-auto-list");
  for(const item of view.confirm.filter(keep)){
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
   s=el("section","calendar-panel tm-settings-appearance tm-settings-languages");s.id="tm-settings-languages";s.setAttribute("aria-labelledby","tm-settings-languages-title");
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
  rows.append(row("Português","Língua base da app",el("span","tm-lang-base","Base")));
  for(const code of Object.keys(settingsCache.supported||NAMES)){
   rows.append(row(NAMES[code]||code,st.languages.includes(code)?"Aparece na app":"Não aparece na app",sw(st.languages.includes(code),NAMES[code]||code,on=>{
    const langs=on?[...st.languages,code]:st.languages.filter(l=>l!==code);saveSettings({languages:langs},feedback);
   })));
  }
  s.append(rows);
  const auto=el("div","tm-lang-block");
  auto.append(row("Tradução automática",(settingsCache.key_configured?"Traduz sozinha o que é novo ou mudou":"Ligação ao Claude por configurar")+" · pede confirmação só quando há dúvidas",sw(st.auto,"Tradução automática",on=>saveSettings({auto:on},feedback))));
  const gl=btn("tm-lang-link","",()=>{const go=window.tmOpenAdminTranslations;mode="glossary";if(typeof go==="function")go();else render();});
  const t=el("span","tm-lang-name");t.append(el("span","","Glossário"),el("small","",fmt(settingsCache.glossary.length)+" termos · nas Traduções"));
  gl.append(t,el("span","tm-lang-chev","›"));
  auto.append(gl);s.append(auto,feedback);
 }
 function glossaryBlock(feedback,redraw){
  redraw=redraw||renderSettings;
  const block=el("div","tm-lang-glossary");
  const head=el("div","tm-lang-glossary-head");
  const back=btn("i18n-auto-ghost","‹ Textos",()=>{mode="texts";render();});
  const title=el("div","tm-lang-glossary-title");title.append(el("h3","","Glossário · "+fmt(settingsCache.glossary.length)),el("small","","Termos da casa que a tradução usa sempre da mesma forma. Os nomes de marca ficam sempre como estão."));
  head.append(back,title);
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
    try{const saved=await send(API+"/glossary",body);if(term){Object.assign(term,saved);}else{settingsCache.glossary.push(saved);redraw();}}
    catch(e){say(feedback,errorText(e),true);}
   };
   for(const i of [src,...outs.map(x=>x[1])]){i.addEventListener("keydown",e=>{if(e.key==="Enter"){e.preventDefault();i.blur();}if(e.key==="Escape"){i.blur();}});i.addEventListener("change",save);}
   const del=btn("tm-lang-del","×",async()=>{
    if(!term){r.remove();return;}
    try{await send(API+"/glossary/delete",{id:term.id});settingsCache.glossary=settingsCache.glossary.filter(t=>t.id!==term.id);redraw();}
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
