"use strict";
/* Backoffice library shortcuts only when i18n management is explicitly active.
   Existing library controls, forms, event handlers and data remain untouched. */
(()=>{
  const workspace=document.getElementById("admin-workspace");
  if(!workspace)return;
  let checked=false;
  const add=(id,kind,label)=>{
    const target=document.getElementById(id);
    const slot=kind==="plan"&&id==="entry-create-mobile"?"plan-mobile":kind;
    if(!target || document.getElementById("tm-i18n-library-"+slot))return;
    const a=document.createElement("a");
    a.id="tm-i18n-library-"+slot;
    a.className="tm-i18n-library-link tm-action-secondary";
    a.href="/?nav=translations&entity_kind="+encodeURIComponent(kind);
    a.addEventListener("click",event=>{
      if(typeof window.tmOpenAdminTranslations!=="function")return;
      event.preventDefault();
      window.tmOpenAdminTranslations(kind);
    });
    // Use exactly the translation icon already rendered in the Admin sidebar.
    // Avoid maintaining a second, slightly different hand-drawn SVG.
    const navGlyph=document.querySelector("#tm-admin-nav-translations .tm-admin-nav-icon svg");
    if(navGlyph){
      const glyph=navGlyph.cloneNode(true);
      glyph.setAttribute("width","18");
      glyph.setAttribute("height","18");
      glyph.setAttribute("aria-hidden","true");
      a.append(glyph);
    }else{
      const fallback=document.createElement("span");
      fallback.textContent="EN";
      fallback.setAttribute("aria-hidden","true");
      a.append(fallback);
    }
    a.setAttribute("aria-label","Abrir Traduções · "+({food:"Alimentos",dish:"Pratos",recipe:"Receitas",supplement:"Suplementação",plan:"Planos"}[kind]||"Conteúdos"));
    a.title=label;
    target.parentElement.insertBefore(a,target);
  };
  const activate=async()=>{
    if(workspace.hidden || checked)return;
    checked=true;
    try{
      const request=fetch("/api/v2/admin/i18n/overview",{
        credentials:"same-origin",headers:{"Accept":"application/json"}});
      // 28/12/2026: a página de Traduções espera por este mesmo pedido em vez de fazer outro.
      window.tmTranslationsOverviewRequest={at:Date.now(),promise:request.then(r=>r.ok?r.clone().json():null).catch(()=>null)};
      const response=await request;
      if(!response.ok)return; // Missing schema, disabled flag or lack of permission: inert.
      const nav=document.getElementById("tm-admin-nav-translations");
      if(nav)nav.hidden=false;
      // 09/12/2026: os atalhos de cada biblioteca deixam de se ver (CSS); as traduções por
      // tratar aparecem como aviso em «Traduções» e em «Mais».
      try{
        const overview=await response.json();
        window.tmTranslationsOverview={at:Date.now(),data:overview};
        const st=(overview&&overview.statuses)||{};
        const pending=["missing","outdated","pending","legacy_review"].reduce((n,k)=>n+(Number(st[k])||0),0);
        window.tmTranslationsPending=pending;
        document.dispatchEvent(new CustomEvent("tm:translations-pending",{detail:{pending}}));
      }catch(_){}
      // 28/12/2026: sem atalhos para as Traduções nas bibliotecas, na pré-visualização ou no editor
      // dos planos — fica só a zona de Traduções (menu) e o aviso de traduções por tratar.
    }catch(_){/* An unavailable opt-in service must not change current UI. */}
  };
  new MutationObserver(activate).observe(workspace,{attributes:true,attributeFilter:["hidden"]});
  activate();
})();
