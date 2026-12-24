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
  if(document.getElementById("tm-admin-preview-style"))return;
  const s=document.createElement("style");
  s.id="tm-admin-preview-style";
  s.textContent=
   ".tm-admin-preview-pill{position:fixed;left:50%;top:calc(env(safe-area-inset-top,0px) + 8px);transform:translateX(-50%);"+
   "z-index:2147483000;pointer-events:none;padding:6px 14px;border-radius:999px;font:600 12px/1.3 'Inter Tight','Inter',system-ui,sans-serif;"+
   "letter-spacing:.01em;color:#3a3a3c;background:rgba(244,244,245,.82);-webkit-backdrop-filter:blur(14px);backdrop-filter:blur(14px);"+
   "box-shadow:0 4px 18px rgba(0,0,0,.08);white-space:nowrap;transition:background .2s,color .2s}"+
   ".tm-admin-preview-pill.is-blocked{background:rgba(63,82,111,.92);color:#fff}"+
   "@media (prefers-color-scheme:dark){.tm-admin-preview-pill{color:#e5e5ea;background:rgba(44,44,46,.82)}}"+
   "body.tm-admin-preview button[type=submit]:not(.tm-preview-allow){opacity:.45;cursor:not-allowed}";
  document.head.append(s);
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
