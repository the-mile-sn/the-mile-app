/* Verificação em dois passos da equipa (backoffice).
   Login: código ou ativação em 3 passos (QR, confirmar, códigos de recuperação).
   Minha conta: estado, ativar/desligar e repor a de colegas (só administradores). */
(function(){
  "use strict";
  const $=id=>document.getElementById(id);
  const el=(tag,props={},kids=[])=>{const n=document.createElement(tag);for(const[k,v]of Object.entries(props)){if(k==="text")n.textContent=v;else if(k==="cls")n.className=v;else n.setAttribute(k,v);}for(const c of[].concat(kids))if(c!=null&&c!==false)n.append(c);return n;};
  const MSG={
    two_factor_code:"Código incorreto. Confirma os 6 números na app e tenta outra vez.",
    two_factor_ticket:"O pedido expirou. Volta a iniciar sessão.",
    rate_limit:"Demasiadas tentativas. Espera alguns minutos.",
    two_factor_required:"A verificação em dois passos é obrigatória e não pode ser desligada.",
    two_factor_self:"Não podes repor a tua própria verificação. Pede a outro administrador.",
    generic:"Não foi possível concluir. Tenta outra vez."
  };
  const say=e=>MSG[e&&e.message]||MSG.generic;
  async function post(path,body,csrf){
    const headers={"Content-Type":"application/json"};if(csrf)headers["X-CSRF-Token"]=csrf;
    const r=await fetch(path,{method:"POST",credentials:"same-origin",headers,body:JSON.stringify(body||{})});
    let d={};try{d=await r.json();}catch(e){}
    if(!r.ok)throw Error(d.error||"generic");
    return d;
  }
  const SVGNS="http://www.w3.org/2000/svg";
  function chevron(){const s=document.createElementNS(SVGNS,"svg");s.setAttribute("viewBox","0 0 24 24");s.setAttribute("fill","none");s.setAttribute("stroke","currentColor");s.setAttribute("stroke-width","2");s.setAttribute("stroke-linecap","round");s.setAttribute("stroke-linejoin","round");s.setAttribute("aria-hidden","true");const p=document.createElementNS(SVGNS,"path");p.setAttribute("d","M15 6l-6 6 6 6");s.append(p);return s;}
  const btn=(text,cls,onclick,type)=>{const b=el("button",{type:type||"button",cls:"tm2fa-btn "+(cls||""),text});if(onclick)b.onclick=onclick;return b;};
  const primary=(text,type,onclick)=>{const b=el("button",{type:type||"button",cls:"tm-admin-login-submit",text});if(onclick)b.onclick=onclick;return b;};
  const link=(text,onclick)=>{const b=el("button",{type:"button",cls:"tm2fa-link",text});b.onclick=onclick;return b;};
  const backLink=(text,onclick)=>{const b=el("button",{type:"button",cls:"tm2fa-link"},[chevron(),document.createTextNode(text)]);b.onclick=onclick;return b;};
  const steps=n=>el("div",{cls:"tm2fa-steps","aria-label":"Passo "+n+" de 3",role:"img"},[1,2,3].map(i=>el("span",{cls:i<=n?"on":""})));
  function qr(svg){const box=el("div",{cls:"tm2fa-qr",role:"img","aria-label":"Código QR para a app de códigos"});box.innerHTML=svg;const s=box.querySelector("svg");if(s&&!s.getAttribute("viewBox")){const w=s.getAttribute("width"),h=s.getAttribute("height");if(w&&h){s.setAttribute("viewBox","0 0 "+parseFloat(w)+" "+parseFloat(h));s.removeAttribute("width");s.removeAttribute("height");}}return box;}
  function keyPill(secret){
    const copy=btn("Copiar","",async()=>{try{await navigator.clipboard.writeText(secret.replace(/\s/g,""));copy.textContent="Copiada";}catch(e){copy.textContent="Seleciona e copia";}});
    return el("div",{cls:"tm2fa-key"},[el("span",{text:secret}),copy]);
  }
  function codeInput(id,login,recovery){
    const input=el("input",{id,type:"text",required:"",autocomplete:recovery?"off":"one-time-code",inputmode:recovery?"text":"numeric",maxlength:recovery?"9":"6",spellcheck:"false",autocapitalize:recovery?"characters":"none"});
    const label=recovery?"Código de recuperação":"Código de 6 números";
    const field=login?el("label",{cls:"tm-admin-login-field"},[el("span",{cls:"tm-admin-login-caption",text:label}),input])
                     :el("label",{cls:"tm-field-two-line tm2fa-code-field"},[el("span",{cls:"tm-field-caption",text:label}),input]);
    return[field,input];
  }
  /* Os 3 passos da ativação, iguais no login e em Minha conta. */
  function setupFlow(box,{login,load,confirm,done,cancel,feedback}){
    const show=(...kids)=>{box.replaceChildren(...kids.filter(Boolean));};
    const go=(text,type,onclick)=>login?primary(text,type,onclick):btn(text,"",onclick,type);
    let data=null;
    async function step1(){
      show(steps(1),el("p",{cls:"tm2fa-text",text:"A preparar…"}));
      try{data=data||await load();}catch(x){feedback(say(x));show(cancel?el("div",{cls:"tm2fa-links start"},[backLink("Voltar",cancel)]):null);return;}
      show(steps(1),el("p",{cls:"tm2fa-title",text:"Ler o código QR"}),
        el("p",{cls:"tm2fa-text",text:"No iPhone, abre a app Palavras-passe, escolhe a entrada da The Mile e toca em «Configurar código de verificação»."}),
        qr(data.qr_svg),
        el("p",{cls:"tm2fa-small",text:"Não dá para ler? Escreve esta chave na app:"}),keyPill(data.secret),
        el("div",{cls:"tm2fa-actions"+(login?"":" row")},[go("Continuar","button",step2)]),
        cancel?el("div",{cls:"tm2fa-links start"},[login?backLink("Voltar",cancel):link("Cancelar",cancel)]):null);
    }
    function step2(){
      const[field,input]=codeInput("tm-2fa-new-code",login,false);
      const form=el("form",{},[field,el("div",{cls:"tm2fa-actions"+(login?"":" row")},[btn("Ativar","go",null,"submit")])]);
      form.onsubmit=async e=>{e.preventDefault();feedback("");const sb=form.querySelector("button[type=submit]");sb.disabled=true;
        try{const r=await confirm(input.value.trim());step3(r.recovery_codes||[]);}
        catch(x){feedback(say(x));if(x.message==="two_factor_ticket"&&cancel)cancel();input.select();}
        finally{sb.disabled=false;}};
      show(steps(2),el("p",{cls:"tm2fa-title",text:"Confirmar o código"}),
        el("p",{cls:"tm2fa-text",text:"Escreve os 6 números que a app mostra agora para a The Mile."}),form,
        el("div",{cls:"tm2fa-links start"},[backLink("Voltar ao código QR",step1)]));
      input.focus();
    }
    function step3(codes){
      feedback("");
      const copy=btn("Copiar todos","",async()=>{try{await navigator.clipboard.writeText(codes.join("\n"));copy.textContent="Copiados";}catch(e){copy.textContent="Seleciona e copia à mão";}});
      show(steps(3),el("p",{cls:"tm2fa-title",text:"Guarda estes 8 códigos"}),
        el("p",{cls:"tm2fa-text",text:"Servem para entrar se perderes o telemóvel. Cada um funciona uma vez e não voltam a aparecer."}),
        el("ul",{cls:"tm2fa-codes"},codes.map(c=>el("li",{text:c}))),
        el("div",{cls:"tm2fa-actions"+(login?"":" row")},[copy,btn("Já os guardei","go",done)]));
    }
    step1();
  }

  /* ---------- login ---------- */
  const showForm=(f,on)=>{if(!f)return;f.hidden=!on;f.style.display=on?"":"none";};
  function begin(data,onDone){
    const panel=$("admin-login-panel"),content=panel&&panel.querySelector(".tm-admin-login-content"),loginForm=$("admin-login-form"),err=$("admin-login-error");
    if(!content||!loginForm){onDone();return;}
    const old=$("tm-2fa-step");if(old)old.remove();
    showForm(loginForm,false);if(err)err.textContent="";
    const box=el("div",{id:"tm-2fa-step",cls:"tm2fa"});content.insertBefore(box,err||null);
    const feedback=t=>{if(err)err.textContent=t;};
    const back=()=>{box.remove();showForm(loginForm,true);feedback("");};
    const finish=()=>{box.remove();showForm(loginForm,true);onDone();};
    if(data.two_factor==="verify")verifyStep(box,data.ticket,finish,back,feedback);
    else setupFlow(box,{login:true,load:()=>post("/api/login/2fa/setup",{ticket:data.ticket}),
      confirm:code=>post("/api/login/2fa/enable",{ticket:data.ticket,code}),done:finish,cancel:back,feedback});
  }
  function verifyStep(box,ticket,finish,back,feedback){
    let recovery=false;
    const render=()=>{
      const[field,input]=codeInput("tm-2fa-code",true,recovery);
      const sw=el("button",{type:"button",cls:"tm-switch",role:"switch","aria-checked":"true","aria-labelledby":"tm-2fa-remember-label"},[el("i",{"aria-hidden":"true"})]);
      sw.onclick=()=>sw.setAttribute("aria-checked",sw.getAttribute("aria-checked")==="true"?"false":"true");
      const remember=el("div",{cls:"tm2fa-remember"},[el("span",{id:"tm-2fa-remember-label",text:"Lembrar este dispositivo 30 dias"}),sw]);
      const form=el("form",{},[field,remember,primary("Entrar","submit")]);
      form.onsubmit=async e=>{e.preventDefault();feedback("");const sb=form.querySelector("button[type=submit]");sb.disabled=true;
        try{await post("/api/login/2fa",{ticket,code:input.value.trim(),remember:sw.getAttribute("aria-checked")==="true"});finish();}
        catch(x){feedback(say(x));if(x.message==="two_factor_ticket")back();input.select();}
        finally{sb.disabled=false;}};
      box.replaceChildren(el("p",{cls:"tm2fa-title",text:recovery?"Código de recuperação":"Código de verificação"}),
        el("p",{cls:"tm2fa-text",text:recovery?"Escreve um dos teus códigos de recuperação (XXXX-XXXX). Cada um só serve uma vez.":"Abre a app Palavras-passe e escreve os 6 números da The Mile."}),
        form,el("div",{cls:"tm2fa-links"},[link(recovery?"Usar o código da app":"Usar um código de recuperação",()=>{recovery=!recovery;render();}),backLink("Voltar",back)]));
      input.focus();
    };
    render();
  }

  /* ---------- Minha conta ---------- */
  async function account(){
    const panel=$("admin-account-panel"),anchor=$("admin-signout");if(!panel||!anchor)return;
    let section=$("tm-2fa-account");if(!section){section=el("section",{id:"tm-2fa-account",cls:"tm2fa","aria-label":"Verificação em dois passos"});panel.insertBefore(section,anchor);}
    let me,st;
    try{me=await(await fetch("/api/me",{credentials:"same-origin",cache:"no-store"})).json();
      const r=await fetch("/api/me/2fa",{credentials:"same-origin",cache:"no-store"});if(!r.ok){section.hidden=true;return;}st=await r.json();}
    catch(e){section.hidden=true;return;}
    if(!st.available){section.hidden=true;return;}
    section.hidden=false;const csrf=me.csrf;
    const feedback=el("p",{cls:"tm2fa-feedback",role:"status","aria-live":"polite"});
    const say2=t=>{feedback.textContent=t;};
    const pill=on=>el("span",{cls:"tm2fa-pill "+(on?"ok":"off"),text:on?"Ativa":"Por ativar"});
    function paint(){
      const head=el("div",{cls:"tm2fa-head"},[el("h3",{cls:"tm2fa-title",text:"Verificação em dois passos"}),el("span",{cls:"tm2fa-pill "+(st.enabled?"ok":"off"),text:st.enabled?"Ativa":(st.required?"Obrigatória":"Desligada")})]);
      const text=el("p",{cls:"tm2fa-text",text:st.enabled?"Num dispositivo novo, o Back Office pede o código da app. Num dispositivo lembrado, só de 30 em 30 dias.":(st.required?"Vai ser pedida no próximo início de sessão.":"Recomendado ativar: protege os dados dos clientes se a palavra-passe for descoberta.")});
      const actions=el("div",{cls:"tm2fa-actions row"});
      if(!st.enabled)actions.append(btn("Ativar","go",startSetup));
      else if(!st.required)actions.append(btn("Desligar","",askDisable));
      section.replaceChildren(...[head,text,actions.childNodes.length?actions:null,feedback].filter(Boolean));
      team();
    }
    function startSetup(){
      say2("");
      const box=el("div",{cls:"tm2fa"});
      section.replaceChildren(el("h3",{cls:"tm2fa-title",text:"Ativar a verificação em dois passos"}),box,feedback);
      setupFlow(box,{login:false,load:()=>post("/api/me/2fa/setup",{},csrf),confirm:code=>post("/api/me/2fa/enable",{code},csrf),
        done:()=>{st.enabled=true;paint();say2("Verificação ativada.");},cancel:paint,feedback:say2});
    }
    function askDisable(){
      say2("");
      const[field,input]=codeInput("tm-2fa-off-code",false,false);
      input.removeAttribute("maxlength");input.setAttribute("inputmode","text");
      const form=el("form",{},[el("p",{cls:"tm2fa-text",text:"Para desligar, escreve um código da app (ou um código de recuperação)."}),field,
        el("div",{cls:"tm2fa-actions row"},[btn("Cancelar","",paint),btn("Desligar","",null,"submit")])]);
      form.onsubmit=async e=>{e.preventDefault();try{await post("/api/me/2fa/disable",{code:input.value.trim()},csrf);st.enabled=false;paint();say2("Verificação desligada.");}catch(x){say2(say(x));}};
      section.replaceChildren(el("h3",{cls:"tm2fa-title",text:"Desligar a verificação"}),form,feedback);input.focus();
    }
    async function team(){
      let d;try{const r=await fetch("/api/admin/staff-2fa",{credentials:"same-origin",cache:"no-store"});if(!r.ok)return;d=await r.json();}catch(e){return;}
      const members=d.team||[];if(members.length<2)return;
      const list=el("div",{cls:"tm2fa-team"});
      for(const m of members){
        const self=m.id===me.user.id;
        const right=el("div",{cls:"tm2fa-right"},[pill(m.enabled)]);
        if(m.enabled&&!self){
          const more=btn("⋯","small tm2fa-more",null);more.setAttribute("aria-label","Opções de "+m.name);more.setAttribute("aria-expanded","false");
          more.onclick=()=>{
            const open=right.querySelector(".tm2fa-reset");if(open){open.remove();more.setAttribute("aria-expanded","false");return;}
            const reset=btn("Repor verificação","small tm2fa-reset",async()=>{
              if(!window.confirm("Repor a verificação de "+m.name+"? Vai ter de a ativar de novo no próximo início de sessão."))return;
              try{await post("/api/admin/staff-2fa/"+encodeURIComponent(m.id)+"/reset",{},csrf);paint();say2("Verificação de "+m.name+" reposta.");}catch(x){say2(say(x));}});
            right.insertBefore(reset,right.firstChild);more.setAttribute("aria-expanded","true");};
          right.append(more);
        }
        list.append(el("div",{cls:"tm2fa-row"},[el("span",{text:m.name+(self?" (tu)":"")}),right]));
      }
      section.insertBefore(el("p",{cls:"tm2fa-cap",text:"Equipa"}),feedback);
      section.insertBefore(el("div",{cls:"tm2fa-divider"}),section.querySelector(".tm2fa-cap"));
      section.insertBefore(list,feedback);
    }
    paint();
  }
  window.tmStaff2fa={begin,account};
  document.addEventListener("DOMContentLoaded",()=>{
    const t=$("admin-account-toggle");if(t)t.addEventListener("click",()=>{const p=$("admin-account-panel");if(p&&!p.hidden)account();});
    const nav=$("tm-admin-nav-account");if(nav)nav.addEventListener("click",()=>setTimeout(()=>{const p=$("admin-account-panel");if(p&&!p.hidden&&!$("tm-2fa-account"))account();},50));
  });
})();
