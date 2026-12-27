/* Verificação em dois passos da equipa (backoffice).
   Login: passo do código ou ativação com QR + códigos de recuperação.
   Minha conta: estado, ativar/desligar e repor a de colegas (só administradores). */
(function(){
  "use strict";
  const $=id=>document.getElementById(id);
  const el=(tag,props={},kids=[])=>{const n=document.createElement(tag);for(const[k,v]of Object.entries(props)){if(k==="text")n.textContent=v;else if(k==="cls")n.className=v;else n.setAttribute(k,v);}for(const c of[].concat(kids))if(c)n.append(c);return n;};
  const MSG={
    two_factor_code:"Código incorreto. Confirma os 6 números na app e tenta outra vez.",
    two_factor_ticket:"O pedido expirou. Volta a iniciar sessão.",
    rate_limit:"Demasiadas tentativas. Espera alguns minutos.",
    two_factor_required:"A verificação em dois passos é obrigatória e não pode ser desligada.",
    generic:"Não foi possível concluir. Tenta outra vez."
  };
  async function post(path,body,csrf){
    const headers={"Content-Type":"application/json"};if(csrf)headers["X-CSRF-Token"]=csrf;
    const r=await fetch(path,{method:"POST",credentials:"same-origin",headers,body:JSON.stringify(body||{})});
    let d={};try{d=await r.json();}catch(e){}
    if(!r.ok)throw Error(d.error||"generic");
    return d;
  }
  const say=e=>MSG[e&&e.message]||MSG.generic;
  function codeField(id,caption,recovery){
    const input=el("input",{id,type:"text",required:"",autocomplete:recovery?"off":"one-time-code",inputmode:recovery?"text":"numeric",maxlength:recovery?"9":"6",spellcheck:"false",autocapitalize:recovery?"characters":"none"});
    return [el("label",{cls:"tm-admin-login-field"},[el("span",{cls:"tm-admin-login-caption",text:caption}),input]),input];
  }
  function qrBox(svg){const box=el("div",{"aria-label":"Código QR para a app de códigos",role:"img"});box.innerHTML=svg;box.style.cssText="display:flex;justify-content:center;margin:6px 0 10px";const s=box.querySelector("svg");if(s){s.style.borderRadius="14px";s.style.maxWidth="180px";s.style.height="auto";}return box;}
  function recoveryList(codes,onDone){
    const wrap=el("div");
    wrap.append(el("p",{cls:"hint",text:"Servem para entrar se perderes o telemóvel. Cada um funciona uma vez e não voltam a aparecer. Guarda-os, por exemplo, na mesma entrada da app Palavras-passe."}));
    const list=el("ul");list.style.cssText="list-style:none;padding:0;margin:10px 0;display:grid;grid-template-columns:1fr 1fr;gap:6px;font-family:ui-monospace,Menlo,monospace";
    codes.forEach(c=>list.append(el("li",{text:c})));wrap.append(list);
    const copy=el("button",{type:"button",cls:"tm-action-secondary",text:"Copiar códigos"});
    copy.onclick=async()=>{try{await navigator.clipboard.writeText(codes.join("\n"));copy.textContent="Copiados";}catch(e){copy.textContent="Seleciona e copia à mão";}};
    const done=el("button",{type:"button",cls:"tm-action-primary",text:"Já os guardei"});done.onclick=onDone;
    const row=el("div");row.style.cssText="display:flex;gap:8px;flex-wrap:wrap;margin-top:6px";row.append(copy,done);wrap.append(row);
    return wrap;
  }

  /* ---------- login ---------- */
  const showForm=(f,on)=>{if(!f)return;f.hidden=!on;f.style.display=on?"":"none";};
  const quiet=b=>{b.style.cssText+=";border:none;background:transparent;box-shadow:none;color:inherit;opacity:.72;padding:8px 4px;font-size:13px;cursor:pointer";return b;};
  function begin(data,onDone){
    const panel=$("admin-login-panel"),content=panel&&panel.querySelector(".tm-admin-login-content"),loginForm=$("admin-login-form"),err=$("admin-login-error");
    if(!content||!loginForm){onDone();return;}
    const old=$("tm-2fa-step");if(old)old.remove();
    showForm(loginForm,false);if(err)err.textContent="";
    const box=el("div",{id:"tm-2fa-step"});content.insertBefore(box,err||null);
    const back=()=>{box.remove();showForm(loginForm,true);if(err)err.textContent="";};
    const backBtn=quiet(el("button",{type:"button",text:"Voltar"}));backBtn.onclick=back;
    if(data.two_factor==="verify")verifyStep(box,data.ticket,onDone,backBtn,err);else setupStep(box,data.ticket,onDone,backBtn,err);
  }
  function verifyStep(box,ticket,onDone,backBtn,err){
    let recovery=false;
    const render=()=>{
      box.replaceChildren();
      box.append(el("p",{cls:"tm-admin-login-caption",text:recovery?"Código de recuperação":"Código de verificação"}));
      box.append(el("p",{cls:"hint",text:recovery?"Escreve um dos códigos de recuperação (XXXX-XXXX).":"Abre a app Palavras-passe ou de códigos e escreve os 6 números da The Mile."}));
      const form=el("form");const[field,input]=codeField("tm-2fa-code",recovery?"Código de recuperação":"Código",recovery);
      const remember=el("input",{type:"checkbox",id:"tm-2fa-remember"});remember.checked=true;
      const rememberText=el("span",{text:"Lembrar este computador 30 dias"});rememberText.style.cursor="pointer";rememberText.onclick=()=>{remember.checked=!remember.checked;};const rememberLabel=el("div",{},[remember,rememberText]);rememberLabel.style.cssText="display:flex;gap:8px;align-items:center;justify-content:flex-start;font-size:13px;margin:6px 0 12px;opacity:.85";remember.style.cssText="width:auto;margin:0";
      const submit=el("button",{type:"submit",cls:"tm-admin-login-submit",text:"Entrar"});
      form.append(field,rememberLabel,submit);
      form.onsubmit=async e=>{e.preventDefault();submit.disabled=true;if(err)err.textContent="";
        try{await post("/api/login/2fa",{ticket,code:input.value.trim(),remember:remember.checked});box.remove();showForm($("admin-login-form"),true);onDone();}
        catch(x){if(err)err.textContent=say(x);if(x.message==="two_factor_ticket"){backBtn.click();}input.select();}
        finally{submit.disabled=false;}};
      const swap=quiet(el("button",{type:"button",text:recovery?"Usar o código da app":"Usar um código de recuperação"}));swap.onclick=()=>{recovery=!recovery;render();};
      const links=el("div",{},[swap,backBtn]);links.style.cssText="display:flex;justify-content:space-between;margin-top:6px";box.append(form,links);input.focus();
    };
    render();
  }
  async function setupStep(box,ticket,onDone,backBtn,err){
    box.replaceChildren(el("p",{cls:"hint",text:"A preparar…"}));
    let data;
    try{data=await post("/api/login/2fa/setup",{ticket});}
    catch(x){box.replaceChildren(backBtn);if(err)err.textContent=say(x);return;}
    box.replaceChildren();
    box.append(el("p",{cls:"tm-admin-login-caption",text:"Ativar a verificação em dois passos"}));
    box.append(el("p",{cls:"hint",text:"Para proteger os dados dos clientes, o Back Office pede agora um código do telemóvel. Lê este código QR com a app Palavras-passe do iPhone (ou outra app de códigos) e escreve os 6 números que aparecem."}));
    box.append(qrBox(data.qr_svg));
    const key=el("p",{cls:"hint",text:"Não dá para ler? Chave: "+data.secret});key.style.wordBreak="break-all";box.append(key);
    const form=el("form");const[field,input]=codeField("tm-2fa-new-code","Código de 6 números",false);
    const submit=el("button",{type:"submit",cls:"tm-admin-login-submit",text:"Ativar"});
    form.append(field,submit);
    form.onsubmit=async e=>{e.preventDefault();submit.disabled=true;if(err)err.textContent="";
      try{const d=await post("/api/login/2fa/enable",{ticket,code:input.value.trim()});
        box.replaceChildren(el("p",{cls:"tm-admin-login-caption",text:"Guarda estes códigos"}),recoveryList(d.recovery_codes||[],()=>{box.remove();showForm($("admin-login-form"),true);onDone();}));}
      catch(x){if(err)err.textContent=say(x);if(x.message==="two_factor_ticket")backBtn.click();input.select();}
      finally{submit.disabled=false;}};
    box.append(form,backBtn);input.focus();
  }

  /* ---------- Minha conta ---------- */
  async function account(){
    const panel=$("admin-account-panel"),anchor=$("admin-signout");if(!panel||!anchor)return;
    let section=$("tm-2fa-account");if(!section){section=el("section",{id:"tm-2fa-account","aria-label":"Verificação em dois passos"});panel.insertBefore(section,anchor);}
    let me,st;
    try{me=await (await fetch("/api/me",{credentials:"same-origin",cache:"no-store"})).json();
      const r=await fetch("/api/me/2fa",{credentials:"same-origin",cache:"no-store"});if(!r.ok){section.hidden=true;return;}st=await r.json();}
    catch(e){section.hidden=true;return;}
    if(!st.available){section.hidden=true;return;}
    section.hidden=false;const csrf=me.csrf;
    const feedback=el("p",{role:"status"});
    const paint=()=>{
      section.replaceChildren(el("h3",{text:"Verificação em dois passos"}));
      section.append(el("p",{cls:"hint",text:st.enabled?"Ativa. Ao entrar num computador novo, o Back Office pede o código da app.":(st.required?"Obrigatória: vai ser pedida no próximo início de sessão.":"Desligada. Recomendado ativar: protege os dados dos clientes se a palavra-passe for descoberta.")}));
      if(!st.enabled){const b=el("button",{type:"button",cls:"tm-action-primary",text:"Ativar"});b.onclick=startSetup;section.append(b);}
      else if(!st.required){const b=el("button",{type:"button",cls:"tm-action-danger",text:"Desligar"});b.onclick=disable;section.append(b);}
      section.append(feedback);team();
    };
    async function startSetup(){
      feedback.textContent="";let d;
      try{d=await post("/api/me/2fa/setup",{},csrf);}catch(x){feedback.textContent=say(x);return;}
      section.replaceChildren(el("h3",{text:"Ativar a verificação em dois passos"}),el("p",{cls:"hint",text:"Lê o código QR com a app Palavras-passe do iPhone (ou outra app de códigos) e escreve os 6 números."}),qrBox(d.qr_svg));
      const key=el("p",{cls:"hint",text:"Chave: "+d.secret});key.style.wordBreak="break-all";section.append(key);
      const form=el("form");const input=el("input",{type:"text",inputmode:"numeric",autocomplete:"one-time-code",maxlength:"6",required:""});
      form.append(el("label",{cls:"tm-field-two-line"},[el("span",{cls:"tm-field-caption",text:"Código de 6 números"}),input]));
      const save=el("button",{type:"submit",cls:"tm-action-primary",text:"Ativar"}),cancel=el("button",{type:"button",cls:"tm-action-ghost",text:"Cancelar"});cancel.onclick=paint;
      const row=el("div");row.style.cssText="display:flex;gap:8px;flex-wrap:wrap";row.append(cancel,save);form.append(row);
      form.onsubmit=async e=>{e.preventDefault();feedback.textContent="";
        try{const r=await post("/api/me/2fa/enable",{code:input.value.trim()},csrf);st.enabled=true;
          section.replaceChildren(el("h3",{text:"Guarda estes códigos"}),recoveryList(r.recovery_codes||[],paint));}
        catch(x){feedback.textContent=say(x);}};
      section.append(form,feedback);input.focus();
    }
    async function disable(){
      const code=window.prompt("Para desligar, escreve um código da app (ou de recuperação).");if(!code)return;
      try{await post("/api/me/2fa/disable",{code:code.trim()},csrf);st.enabled=false;paint();feedback.textContent="Verificação desligada.";}
      catch(x){feedback.textContent=say(x);}
    }
    async function team(){
      let d;try{const r=await fetch("/api/admin/staff-2fa",{credentials:"same-origin",cache:"no-store"});if(!r.ok)return;d=await r.json();}catch(e){return;}
      const others=(d.team||[]).filter(m=>m.id!==me.user.id);if(!others.length)return;
      const list=el("div");list.append(el("p",{cls:"tm-field-caption",text:"Equipa"}));
      for(const m of others){
        const row=el("div");row.style.cssText="display:flex;align-items:center;justify-content:space-between;gap:10px;padding:6px 0";
        row.append(el("span",{text:m.name+" · "+(m.enabled?"ativa":"por ativar")}));
        if(m.enabled){const b=el("button",{type:"button",cls:"tm-action-secondary",text:"Repor"});
          b.onclick=async()=>{if(!window.confirm("Repor a verificação de "+m.name+"? Vai ter de a ativar de novo no próximo início de sessão."))return;
            try{await post("/api/admin/staff-2fa/"+encodeURIComponent(m.id)+"/reset",{},csrf);m.enabled=false;paint();feedback.textContent="Verificação de "+m.name+" reposta.";}catch(x){feedback.textContent=say(x);}};row.append(b);}
        list.append(row);
      }
      section.append(list);
    }
    paint();
  }
  window.tmStaff2fa={begin,account};
  document.addEventListener("DOMContentLoaded",()=>{const t=$("admin-account-toggle");if(t)t.addEventListener("click",()=>{const p=$("admin-account-panel");if(p&&!p.hidden)account();});});
})();
