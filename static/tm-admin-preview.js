/* Read-only admin preview (Backoffice → "ver como jogador/chef").
   The server already refuses every write in a preview session. This module only
   makes that visible: a small pill at the top and a short notice whenever an
   action would have saved something. It never changes data or navigation. */
(function(){
 "use strict";
 let active=false,lang=()=> "pt",pill=null,timer=null;
 const copy={
  pt:{idle:"Pré-visualização · só de leitura",blocked:"Na pré-visualização nada é guardado"},
  en:{idle:"Preview · read only",blocked:"Nothing is saved in preview"}
 };
 const t=()=>copy[lang()==="en"?"en":"pt"];
 function style(){
  // The app's CSP only allows same-origin stylesheets, so the styles live in a file.
  if(document.getElementById("tm-admin-preview-style"))return;
  const link=document.createElement("link");
  link.id="tm-admin-preview-style";link.rel="stylesheet";link.href="/tm-admin-preview.css?v=1";
  document.head.append(link);
 }
 function render(){if(pill)pill.textContent=pill.classList.contains("is-blocked")?t().blocked:t().idle;}
 window.tmAdminPreview={
  enable(options={}){
   if(typeof options.language==="function")lang=options.language;
   active=true;style();
   document.body.classList.add("tm-admin-preview");
   if(!pill){pill=document.createElement("div");pill.className="tm-admin-preview-pill";pill.setAttribute("role","status");document.body.append(pill);}
   render();
  },
  disable(){
   active=false;clearTimeout(timer);
   document.body.classList.remove("tm-admin-preview");
   pill?.remove();pill=null;
  },
  isActive(){return active;},
  message(){return t().blocked;},
  blocked(){
   if(!active||!pill)return;
   pill.classList.add("is-blocked");render();
   clearTimeout(timer);
   timer=setTimeout(()=>{pill?.classList.remove("is-blocked");render();},2600);
  },
  refresh:render
 };
})();
