"use strict";
/* The Mile | Chef accounts live in Clientes; menu audit stays in Planeamento. */
(() => {
  const menusPanel=document.getElementById("menus-panel");
  const history=document.getElementById("menu-history");
  const clientsPanel=document.getElementById("tm-clients-chefs-panel");
  if(!menusPanel || !history || !clientsPanel) return;
  const section=document.createElement("details");
  section.id="tm-chef-management";section.className="tm-chef-management tm-menu-history-card";
  section.innerHTML=`
    <summary class="tm-chef-summary">Contas Chef</summary>
    <div class="tm-chef-content">
      <div class="tm-chef-head"><h3>Contas Chef</h3><p>Um chef pode planear para um jogador associado. As prescrições nutricionais continuam sob responsabilidade da The Mile.</p></div>
      <form id="tm-chef-create" class="tm-chef-form" novalidate>
        <label>Nome<input name="name" autocomplete="off" maxlength="120" required></label>
        <label>Username<input name="username" autocomplete="off" autocapitalize="none" spellcheck="false" minlength="4" maxlength="40" required></label>
        <label>Palavra-passe inicial<input name="password" type="password" autocomplete="new-password" minlength="12" maxlength="256" required></label>
        <label>Idioma<select name="language"><option value="pt">Português</option><option value="en">Inglês</option></select></label>
        <label>Jogador associado<select name="athlete_id" required><option value="">Selecionar jogador</option></select></label>
        <div class="tm-chef-create-actions"><button class="tm-action-primary" type="submit">Criar conta Chef</button></div>
        <p class="tm-chef-error" id="tm-chef-create-feedback" role="alert"></p>
      </form>
    </div>`;
  clientsPanel.append(section);
  const review=document.createElement("details");
  review.id="tm-chef-menu-review";review.className="tm-chef-management tm-menu-history-card";
  review.innerHTML=`
    <summary class="tm-menu-history-summary">
      <span class="tm-menu-accordion-title">
        <svg viewBox="0 0 24 24" width="21" height="21" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" data-hugeicons="ChefHatIcon"><path d="M18 13a4 4 0 1 0-2.225-7.325M6 13a4 4 0 1 1 2.225-7.325m7.55 0a4.002 4.002 0 0 0-7.55 0m7.55 0A4 4 0 0 1 15.874 8m-6.41-1a4 4 0 0 0-1.24-1.325"/><path d="M6 17.5c1.599-.622 3.7-1 6-1s4.401.378 6 1M5 21c1.866-.622 4.316-1 7-1s5.134.378 7 1m-1-9v8M6 12v8"/></svg>
        Alterações e execução
        <span id="tm-chef-pending" class="tm-chef-count" hidden></span>
      </span>
      <svg class="tm-menu-accordion-chevron" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6.5 9.5 12 15l5.5-5.5"/></svg>
    </summary>
    <div class="tm-chef-content tm-menu-history-inner">
      <nav class="tm-chef-activity-filters" aria-label="Filtrar alterações e execução">
        <button type="button" class="tm-chef-activity-filter" data-chef-activity-filter="all" aria-pressed="true">Todos</button>
        <button type="button" class="tm-chef-activity-filter" data-chef-activity-filter="menu" aria-pressed="false">Alterações de menu</button>
        <button type="button" class="tm-chef-activity-filter" data-chef-activity-filter="execution" aria-pressed="false">Execuções</button>
        <button type="button" class="tm-chef-activity-filter" data-chef-activity-filter="pending" aria-pressed="false">Por analisar</button>
      </nav>
      <div id="tm-chef-activity" class="tm-chef-activity"></div>
      <p id="tm-chef-feedback" role="status"></p>
    </div>`;
  history.insertAdjacentElement("beforebegin",review);
  const $=id=>document.getElementById(id);
  const form=$("tm-chef-create"),feedback=$("tm-chef-feedback"),accountFeedback=$("tm-chef-account-feedback");
  let admins=[],knownPlayers=[],csrf="";
  async function api(path,options={}){
    if(!csrf){
      const m=await fetch("/api/me",{cache:"no-store",credentials:"same-origin"});
      const d=await m.json();if(m.status!==200||d.user?.role!=="admin")throw Error("Sessão de administrador necessária.");
      csrf=d.csrf||"";
    }
    const response=await fetch(path,{credentials:"same-origin",cache:"no-store",...options,
      headers:{"Content-Type":"application/json",...(options.method&&options.method!=="GET"?{"X-CSRF-Token":csrf}:{}),...(options.headers||{})}});
    const data=await response.json().catch(()=>({}));
    if(!response.ok)throw Error(data.error||"Pedido indisponível");
    return data;
  }
  function node(tag,cls,value){
    const n=document.createElement(tag);
    if(cls)n.className=cls;
    if(value!==undefined)n.textContent=String(value);
    return n;
  }
  function button(text,handler,cls="tm-action-secondary"){
    const b=node("button",cls,text);b.type="button";b.onclick=handler;return b;
  }
  function option(value,label){
    const o=node("option","",label);o.value=value;return o;
  }
  function noteMessage(error){
    if(error?.message==="athlete_not_acompanhamento")return "Os chefs só podem cozinhar para clientes de Acompanhamento.";
    return error?.message==="username_exists"?"Username já utilizado.":error?.message==="invalid_chef"?
      "Verifica os campos: username com 4 a 40 letras minúsculas e palavra-passe com 12 ou mais caracteres.":
      "Não foi possível concluir: "+(error?.message||"erro desconhecido");
  }
  function fillSelect(select,items,emptyLabel){
    select.replaceChildren(option("",emptyLabel));
    for(const item of items)select.append(option(item.id,item.name));
  }
  async function loadPlayers(){
    const data=await api("/api/v2/athletes");
    // Chefs só cozinham para clientes de Acompanhamento.
    const overview=await api("/api/v2/admin/players-overview").catch(()=>({players:[]}));
    const consulta=new Set((overview.players||[]).filter(p=>p.service_mode==="consulta").map(p=>p.id));
    knownPlayers=(data.athletes||[]).filter(a=>!consulta.has(a.id));
    fillSelect(form.elements.athlete_id,knownPlayers,"Selecionar jogador");
  }
  // The chef card opens a profile subpage, like a player card. Account actions
  // live only in that profile; the phone control opens a read-only admin preview.
  let selectedChef=null;
  let pendingChefLanguage=null, savingChefLanguage=false, chefProfileToken=0;
  const chefProfile=$("tm-clients-chef-profile");
  const profileFeedback=$("tm-chef-profile-feedback");
  const passwordForm=$("tm-chef-profile-password-form");
  const passwordOpen=$("tm-chef-profile-password-open");
  const passwordInput=$("tm-chef-profile-new-password");
  function resetChefPasswordEditor(){
    passwordForm.reset();
    passwordForm.hidden=true;
    passwordOpen.setAttribute("aria-expanded","false");
  }
  const languageOptions=$("tm-chef-initial-language-options");
  const languageSave=$("tm-chef-initial-language-save");
  const languageFeedback=$("tm-chef-initial-language-feedback");
  function paintChefLanguage(){
    const saved=selectedChef?.initial_language||selectedChef?.language||"pt";
    for(const button of languageOptions.querySelectorAll("button[data-initial-language]")){
      button.setAttribute("aria-pressed",String(button.dataset.initialLanguage===(pendingChefLanguage||saved)));
      button.disabled=!selectedChef||savingChefLanguage;
    }
    languageSave.hidden=!selectedChef||!pendingChefLanguage||pendingChefLanguage===saved;
    languageSave.disabled=savingChefLanguage;
  }
  languageOptions.addEventListener("click",event=>{
    const button=event.target.closest("button[data-initial-language]");
    if(!button||!selectedChef||savingChefLanguage)return;
    pendingChefLanguage=button.dataset.initialLanguage;
    languageFeedback.textContent="";
    paintChefLanguage();
  });
  languageSave.addEventListener("click",async()=>{
    const item=selectedChef,token=chefProfileToken,language=pendingChefLanguage;
    if(!item||savingChefLanguage||!["pt","en"].includes(language)||language===(item.initial_language||item.language))return;
    savingChefLanguage=true;
    languageFeedback.textContent="";
    paintChefLanguage();
    try{
      const result=await api("/api/v2/admin/chefs/"+encodeURIComponent(item.id)+"/initial-language",{
        method:"PUT",body:JSON.stringify({language})
      });
      item.initial_language=result.language;
      if(token===chefProfileToken&&selectedChef===item){
        pendingChefLanguage=null;
        languageFeedback.textContent="Idioma inicial guardado.";
      }
      await loadAccounts();
    }catch(error){
      if(token===chefProfileToken&&selectedChef===item)languageFeedback.textContent=noteMessage(error);
    }finally{
      if(token===chefProfileToken&&selectedChef===item){
        savingChefLanguage=false;
        paintChefLanguage();
      }
    }
  });
  function paintChefProfile(){
    if(!selectedChef)return;
    const item=selectedChef;
    $("tm-chef-profile-name").textContent=item.name;
    $("tm-chef-profile-subtitle").textContent="@"+item.username;
    $("tm-chef-profile-avatar").textContent=item.name.split(/\s+/).slice(0,2)
      .map(part=>(part[0]||"").toLocaleUpperCase("pt-PT")).join("");
    $("tm-chef-profile-fullname").textContent=item.name;
    $("tm-chef-profile-username").textContent="@"+item.username;
    $("tm-chef-profile-player").textContent=item.athlete_name;
    paintChefLanguage();
    const state=$("tm-chef-profile-status");
    state.textContent=item.active?"Ativo":"Inativo";
    state.className="tm-p-status tm-p-"+(item.active?"active":"inactive");
    const accessToggle=$("tm-chef-profile-toggle");
    accessToggle.querySelector("span").textContent=item.active?"Bloquear acesso":"Ativar acesso";
    accessToggle.classList.toggle("is-unblocking",!item.active);
    const enter=$("tm-chef-profile-enter-app");
    enter.disabled=!item.active;
    enter.title=item.active?"Entrar na app Chef em modo de visualização":"Conta Chef inativa";
    layoutChefProfile(item);
  }
  /* Ficha de Chef (12/12/2026), como no canvas: «Cozinha para» (uma pessoa, com
     «Trocar») e «Alterações do chef» à esquerda; Conta e Gestão à direita. Os
     controlos existentes são movidos (mesmos ids e handlers). */
  let chefLayout=null,chefActivityToken=0;
  function buildChefLayout(){
    if(chefLayout)return chefLayout;
    const main=chefProfile.querySelector(".tm-chef-profile-main");
    const header=chefProfile.querySelector(".tm-chef-profile-header");
    if(!main||!header)return null;
    chefProfile.classList.add("tm-cf");
    const meta=node("div","tm-cf-meta");
    header.querySelector(".tm-chef-profile-heading")?.append(meta);
    const body=node("div","tm-cf-body"),left=node("div","tm-cf-main"),right=node("aside","tm-cf-side");
    header.after(body);body.append(left,right);
    const card=(host,title)=>{const c=node("section","tm-cf-card");const h=node("div","tm-cf-card-head");h.append(node("h4","tm-cf-card-title",title));c.append(h);host.append(c);return c;};
    const cook=card(left,"Cozinha para");
    const cookRow=node("div","tm-cf-person");
    const cookAvatar=node("span","tm-cf-avatar"),cookName=node("strong","tm-cf-person-name");
    const cookCopy=node("div","tm-cf-person-copy");cookCopy.append(cookName);
    const swap=node("button","tm-cf-btn","Trocar");swap.type="button";
    cookRow.append(cookAvatar,cookCopy,swap);
    const swapForm=node("div","tm-cf-swap");swapForm.hidden=true;
    const swapSelect=node("select");swapSelect.setAttribute("aria-label","Cozinha para");
    const swapSave=node("button","tm-cf-btn is-primary","Guardar");swapSave.type="button";
    const swapCancel=node("button","tm-cf-btn","Cancelar");swapCancel.type="button";
    const swapMsg=node("p","tm-cf-msg");
    swapForm.append(swapSelect,swapCancel,swapSave,swapMsg);
    cook.append(cookRow,swapForm);
    const changes=card(left,"Alterações do chef");
    const changesList=node("div","tm-cf-changes");changes.append(changesList);
    const account=card(right,"Conta");
    const row=(label)=>{const r=node("div","tm-cf-row");r.append(node("span","tm-cf-row-label",label));const v=node("div","tm-cf-row-value");r.append(v);account.append(r);return v;};
    const userValue=row("Utilizador");
    const langValue=row("Idioma da app");
    langValue.append($("tm-chef-initial-language-options"));
    const langActions=chefProfile.querySelector(".tm-chef-profile-password-actions");
    account.append(langActions,$("tm-chef-initial-language-feedback"));
    const pwValue=row("Password");
    pwValue.append($("tm-chef-profile-password-open"));
    account.append($("tm-chef-profile-password-form"));
    const accessValue=row("Acesso");
    accessValue.append($("tm-chef-profile-enter-app"),$("tm-chef-profile-toggle"));
    const manage=card(right,"Gestão");
    manage.append($("tm-chef-profile-archive"),$("tm-chef-profile-feedback"));
    for(const sec of main.querySelectorAll(":scope > .tm-chef-profile-section"))sec.hidden=true;
    swap.addEventListener("click",async()=>{
      const item=selectedChef;if(!item)return;
      if(!knownPlayers.length){try{await loadPlayers();}catch(error){swapMsg.textContent=noteMessage(error);}}
      swapSelect.replaceChildren();
      for(const p of knownPlayers){const o=option(p.id,p.name);swapSelect.append(o);}
      swapSelect.value=item.athlete_id;swapMsg.textContent="";
      swap.hidden=true;swapForm.hidden=false;swapSelect.focus();
    });
    swapCancel.addEventListener("click",()=>{swapForm.hidden=true;swap.hidden=false;});
    swapSave.addEventListener("click",async()=>{
      const item=selectedChef;if(!item||!swapSelect.value)return;
      if(swapSelect.value===item.athlete_id){swapForm.hidden=true;swap.hidden=false;return;}
      const name=swapSelect.selectedOptions[0]?.textContent||"";
      if(!window.confirm(item.name+" passa a cozinhar para "+name+". Continuar?"))return;
      swapSave.disabled=true;swapMsg.textContent="";
      try{
        const r=await api("/api/v2/admin/chefs/"+encodeURIComponent(item.id)+"/athlete",{method:"PUT",body:JSON.stringify({athlete_id:swapSelect.value})});
        item.athlete_id=r.chef.athlete_id;item.athlete_name=r.chef.athlete_name;
        swapForm.hidden=true;swap.hidden=false;paintChefProfile();loadAccounts().catch(()=>{});
      }catch(error){swapMsg.textContent=noteMessage(error);}
      finally{swapSave.disabled=false;}
    });
    chefLayout={meta,cookAvatar,cookName,changesList,userValue,swap,swapForm};
    return chefLayout;
  }
  function layoutChefProfile(item){
    const b=buildChefLayout();if(!b)return;
    b.meta.replaceChildren(node("span","tm-cf-pill is-chef","Chef"),
      node("span","tm-cf-pill "+(item.active?"is-ok":"is-warn"),item.active?"App ativa":"Acesso bloqueado"),
      node("span","tm-cf-meta-text","@"+item.username));
    b.userValue.textContent="@"+item.username;
    const pw=$("tm-chef-profile-password-open")?.querySelector("span");if(pw&&pw.textContent!=="Definir nova")pw.textContent="Definir nova";
    b.cookAvatar.textContent=(item.athlete_name||"").split(/\s+/).slice(0,2).map(x=>x[0]||"").join("").toUpperCase();
    b.cookName.textContent=item.athlete_name||"";
    const token=++chefActivityToken;
    if(b.changesList.dataset.for!==item.athlete_id){
      b.changesList.dataset.for=item.athlete_id;
      b.changesList.replaceChildren(node("p","tm-cf-empty tm-loading","A carregar…"));
      api("/api/v2/admin/chef-activity?athlete_id="+encodeURIComponent(item.athlete_id)+"&chef_only=1").then(data=>{
        if(token!==chefActivityToken)return;
        const items=(data.activity||[]).slice(0,8);
        b.changesList.replaceChildren();
        if(!items.length){b.changesList.append(node("p","tm-cf-empty","Sem alterações."));return;}
        for(const e of items){
          const r=node("div","tm-cf-change");
          r.append(node("small","",[activityCreatedDate(e.created_at),activityTitle(e)].filter(Boolean).join(" · ")),
            node("span","",activityDescription(e)));
          b.changesList.append(r);
        }
      }).catch(()=>{if(token===chefActivityToken)b.changesList.replaceChildren(node("p","tm-cf-empty","Não foi possível carregar as alterações."));});
    }
  }
  function openChefProfile(item){
    chefProfileToken++;
    pendingChefLanguage=null;
    savingChefLanguage=false;
    languageFeedback.textContent="";
    selectedChef=item;
    profileFeedback.textContent="";
    resetChefPasswordEditor();
    paintChefProfile();
    chefProfile.hidden=false;
    window.tmClientsShowChefProfile?.();
    window.scrollTo({top:0,behavior:"smooth"});
  }
  function dismissChefProfile(){
    chefProfileToken++;
    pendingChefLanguage=null;
    savingChefLanguage=false;
    selectedChef=null;
    resetChefPasswordEditor();
    profileFeedback.textContent="";
    chefProfile.hidden=true;
  }
  window.tmDismissChefProfile=dismissChefProfile;
  $("tm-chef-profile-toggle")?.addEventListener("click",async event=>{
    const item=selectedChef;
    if(!item)return;
    const active=!item.active;
    if(!window.confirm((active?"Ativar":"Bloquear")+" a conta de "+item.name+"?"))return;
    const btn=event.currentTarget;
    btn.disabled=true;
    profileFeedback.textContent="";
    try{
      await api("/api/v2/admin/chefs/"+encodeURIComponent(item.id),{
        method:"PUT",body:JSON.stringify({active})
      });
      item.active=active;
      paintChefProfile();
      profileFeedback.textContent="Estado da conta atualizado.";
      await loadAccounts();
    }catch(error){
      profileFeedback.textContent=noteMessage(error);
    }finally{btn.disabled=false;}
  });
  $("tm-chef-profile-enter-app")?.addEventListener("click",event=>{
    if(!selectedChef||!selectedChef.active)return;
    enterChefApp(selectedChef,event.currentTarget,profileFeedback);
  });
  $("tm-chef-profile-archive")?.addEventListener("click",async event=>{
    const chef=selectedChef;
    if(!chef)return;
    if(!window.confirm("Arquivar "+chef.name+"? Vai desaparecer das listas e perder acesso à App. Os dados serão preservados."))return;
    if(window.prompt("Para confirmar, escreve ARQUIVAR:")!=="ARQUIVAR")return;
    const btn=event.currentTarget;
    btn.disabled=true;
    profileFeedback.textContent="";
    try{
      await api("/api/v2/admin/chefs/"+encodeURIComponent(chef.id)+"/archive",{
        method:"POST",body:JSON.stringify({confirmation:"ARQUIVAR"})
      });
      dismissChefProfile();
      // Closing the profile refreshes the Chef list through the existing Clientes flow.
      window.tmClientsCloseChefProfile?.();
      accountFeedback.textContent="Conta Chef arquivada. Os dados foram preservados e o acesso revogado.";
    }catch(error){
      profileFeedback.textContent="Não foi possível arquivar a conta Chef: "+noteMessage(error);
    }finally{btn.disabled=false;}
  });
  passwordOpen?.addEventListener("click",()=>{
    passwordForm.hidden=!passwordForm.hidden;
    passwordOpen.setAttribute("aria-expanded",String(!passwordForm.hidden));
  });
  $("tm-chef-profile-password-cancel")?.addEventListener("click",resetChefPasswordEditor);
  passwordForm?.addEventListener("submit",async event=>{
    event.preventDefault();
    if(!selectedChef)return;
    const password=passwordInput.value;
    if(password.length<12||password.length>256){
      profileFeedback.textContent="A palavra-passe deve ter entre 12 e 256 caracteres.";
      return;
    }
    const button=passwordForm.querySelector('button[type="submit"]');
    button.disabled=true;
    profileFeedback.textContent="";
    try{
      await api("/api/v2/admin/chefs/"+encodeURIComponent(selectedChef.id)+"/password-reset",{
        method:"POST",body:JSON.stringify({password})
      });
      resetChefPasswordEditor();
      profileFeedback.textContent="Palavra-passe alterada e sessões anteriores terminadas.";
    }catch(error){profileFeedback.textContent=noteMessage(error);}
    finally{button.disabled=false;}
  });
  async function enterChefApp(item,button,targetFeedback=accountFeedback){
    const tab=window.open("about:blank","_blank");
    if(!tab){
      targetFeedback.textContent="Permite pop-ups deste site para abrir a app Chef.";
      return;
    }
    tab.document.title="The Mile · Visualização Chef";
    tab.document.body.textContent="A preparar visualização Chef…";
    button.disabled=true;
    targetFeedback.textContent="";
    try{
      const response=await api("/api/admin/chef-preview",{
        method:"POST",body:JSON.stringify({user_id:item.id})
      });
      const url=new URL(response.url);
      if(url.origin!=="https://app.themile.pt"||url.pathname!=="/preview-entry"||
         !url.searchParams.has("token"))throw new Error("Destino de visualização inesperado.");
      tab.location.replace(url.href);
    }catch(error){
      tab.close();
      targetFeedback.textContent="Não foi possível abrir a app Chef: "+noteMessage(error);
    }finally{button.disabled=false;}
  }
  function renderArchivedChefs(archived){
    const list=$("tm-chefs-archived-list");
    if(!list)return;
    list.replaceChildren();
    if(archived.length){
      list.append(node("h4","tm-chefs-archived-heading","Contas Chef"));
      for(const chef of archived){
        const row=node("div","tm-archived-row");
        const restore=button("Restaurar",async()=>{
          if(!window.confirm("Restaurar "+chef.name+"? O acesso continuará bloqueado até ser reativado."))return;
          restore.disabled=true;
          try{
            await api("/api/v2/admin/chefs/"+encodeURIComponent(chef.id)+"/restore",{
              method:"POST",body:"{}"
            });
            await loadAccounts();
            $("tm-chefs-archived-feedback").textContent="Conta Chef restaurada. O acesso continua bloqueado.";
          }catch(error){
            $("tm-chefs-archived-feedback").textContent="Não foi possível restaurar a conta Chef: "+noteMessage(error);
          }finally{restore.disabled=false;}
        },"tm-players-control");
        row.append(node("span","",chef.name+" (@"+chef.username+")"),restore);
        list.append(row);
      }
    }else{
      list.append(node("p","hint","Sem contas Chef arquivadas."));
    }
    syncArchivedChefVisibility(archived.length);
  }
  let archivedChefCount=0;
  function syncArchivedChefVisibility(count=archivedChefCount){
    archivedChefCount=count;
    const list=$("tm-chefs-archived-list");
    if(!list)return;
    const selected=$("tm-clients-type-filter")?.value||"all";
    list.hidden=selected==="acompanhamento"||selected==="consulta"||(selected==="all"&&count===0);
  }
  window.tmSyncArchivedChefVisibility=syncArchivedChefVisibility;
  async function loadAccounts(){
    const data=await api("/api/v2/admin/chefs");
    admins=data.chefs||[];
    renderArchivedChefs(data.archived_chefs||[]);
    const host=$("tm-chef-accounts");
    host.replaceChildren();
    if(!admins.length){
      host.append(node("p","tm-p-empty tm-chef-empty","Ainda não existem contas Chef."));
      window.tmFilterChefAccounts?.();
      return;
    }
    for(const item of admins){
      const row=node("article","tm-chef-account tm-client-account-row");
      row.setAttribute("role","listitem");
      row.dataset.search=[item.name,item.username,item.athlete_name].join(" ")
        .normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase();
      row.dataset.access=item.active?"active":"inactive";
      const info=node("div","tm-chef-account-info");
      info.append(node("strong","",item.name),
        node("small","","@"+item.username+" · "+item.athlete_name+" · "+item.language.toUpperCase()));
      info.append(node("span","tm-client-type-pill tm-client-type-pill-mobile tm-client-type-chef","Chef"));
      const typeCell=node("div","tm-client-type-cell");
      typeCell.append(node("span","tm-client-type-pill tm-client-type-chef","Chef"));
      const state=node("div","tm-chef-account-status");
      state.append(node("span","tm-p-status tm-p-"+(item.active?"active":"inactive"),
        item.active?"Ativo":"Inativo"));
      const action=node("div","tm-player-card-actions tm-chef-app-actions");
      const phone=node("button","tm-p-icon-action tm-p-app-action");
      phone.type="button";
      phone.title=item.active?"Entrar na app Chef (visualização)":"Conta Chef inativa";
      phone.setAttribute("aria-label","Entrar na app Chef de "+item.name+" em modo de visualização");
      phone.innerHTML='<svg viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="6" y="2" width="12" height="20" rx="3"/><path d="M11 18h2"/></svg>';
      phone.disabled=!item.active;
      phone.addEventListener("click",event=>{
        event.stopPropagation();
        enterChefApp(item,phone);
      });
      action.append(phone);
      // Full-card link is a genuine semantic button; phone remains independent.
      const open=node("button","tm-chef-card-open");
      open.type="button";
      open.setAttribute("aria-label","Abrir perfil Chef de "+item.name);
      open.addEventListener("click",()=>openChefProfile(item));
      row.append(info,typeCell,state,action,open);
      row.addEventListener("pointerdown",event=>{
        if(event.pointerType==="mouse"&&event.button!==0)return;
        if(event.target.closest(".tm-chef-app-actions"))return;
        row.classList.add("is-pressing");
      });
      for(const type of ["pointerup","pointercancel","pointerleave"]){
        row.addEventListener(type,()=>row.classList.remove("is-pressing"));
      }
      host.append(row);
    }
    window.tmFilterChefAccounts?.();
  }
  function filterChefAccounts(){
    const host=$("tm-chef-accounts");
    const query=String($("tm-players-filter")?.value||"").normalize("NFD")
      .replace(/[\u0300-\u036f]/g,"").toLowerCase().trim();
    const status=$("tm-players-access")?.value||"all";
    const type=$("tm-clients-type-filter")?.value||"all";
    let shown=0;
    for(const row of host.querySelectorAll(".tm-chef-account")){
      const matches=(type==="all"||type==="chef")&&(status==="all"||row.dataset.access===status)&&
        query.split(/\s+/).every(term=>!term||row.dataset.search.includes(term));
      row.hidden=!matches;
      if(matches)shown++;
    }
    host.querySelector(".tm-chef-empty")?.toggleAttribute("hidden",type!=="chef");
    let empty=host.querySelector(".tm-chef-filter-empty");
    if(!shown&&admins.length&&type==="chef"){
      if(!empty){empty=node("p","tm-p-empty tm-chef-filter-empty","Nenhuma conta Chef corresponde aos filtros.");host.append(empty);}
      empty.hidden=false;
    }else if(empty){empty.hidden=true;}
  }
  window.tmFilterChefAccounts=filterChefAccounts;
  window.tmRefreshChefAccounts=loadAccounts;
  function localDate(utc){
    const d=new Date(Number(utc)*1000);
    return Number.isFinite(d.getTime())?
      new Intl.DateTimeFormat("pt-PT",{day:"numeric",month:"short",year:"numeric",hour:"2-digit",minute:"2-digit"}).format(d):"";
  }
  const stateLabels={served_planned:"Servido conforme planeado",served_changed:"Servido com alterações",ate_out:"Jogador comeu fora",chef_off:"Chef de folga"};
  async function pickerForProposal(entry,container){
    const wrap=node("div","tm-chef-approve");
    const q=node("input","");q.type="search";q.placeholder="Pesquisar prato aprovado";q.setAttribute("aria-label","Pesquisar prato aprovado");q.maxLength=90;
    const select=node("select","");select.setAttribute("aria-label","Prato aprovado para associar");
    const hint=node("small","tm-chef-muted","Aprova associando a um prato já validado na Biblioteca. Se for novo, cria-o primeiro na Biblioteca de Pratos.");
    const approve=button("Aprovar com prato",async()=>{
      if(!select.value){feedback.textContent="Seleciona primeiro um prato aprovado.";return;}
      try{
        await api("/api/v2/admin/chef-reviews",{method:"POST",
          body:JSON.stringify({id:entry.id,decision:"approved",dish_id:select.value})});
        feedback.textContent="Proposta aprovada e integrada no planeamento.";await loadActivity();
      }catch(e){feedback.textContent=noteMessage(e);}
    },"tm-action-primary");
    wrap.append(q,select,hint,approve);container.append(wrap);
    let t;
    async function load(){
      try{
        const data=await api("/api/v2/admin/chef-dishes?q="+encodeURIComponent(q.value));
        select.replaceChildren(option("","Selecionar prato"));
        for(const dish of data.dishes||[])select.append(option(dish.id,dish.name_pt));
      }catch(e){feedback.textContent=noteMessage(e);}
    }
    q.oninput=()=>{clearTimeout(t);t=setTimeout(load,240);};
    await load();
  }
  // The same audit events are displayed for the player selected in Planeamento.
  // These entries are not themselves new menu versions and never confirm consumption.
  let activityRevision=0;
  let activityFilter="all";
  const activityFilters=Array.from(review.querySelectorAll("[data-chef-activity-filter]"));
  const activityHost=$("tm-chef-activity");
  const activityPending=$("tm-chef-pending");
  const pendingActivity=e=>e.event_type==="menu"&&
    (e.status==="pending_review"||e.status==="pending_validation");
  function activityDate(iso){
    if(!/^\d{4}-\d{2}-\d{2}$/.test(String(iso||"")))return String(iso||"");
    const d=new Date(iso+"T12:00:00");
    return new Intl.DateTimeFormat("pt-PT",{day:"numeric",month:"short"}).format(d);
  }
  function activityCreatedDate(stamp){
    const date=new Date(Number(stamp)*1000);
    return Number.isFinite(date.getTime())?
      new Intl.DateTimeFormat("pt-PT",{day:"numeric",month:"short"}).format(date):"";
  }
  function activityClock(stamp){
    const date=new Date(Number(stamp)*1000);
    return Number.isFinite(date.getTime())?
      new Intl.DateTimeFormat("pt-PT",{hour:"2-digit",minute:"2-digit"}).format(date):"";
  }
  function activityTitle(entry){
    if(entry.event_type==="execution")return "Execução registada";
    if(entry.action==="dish_proposal")return "Proposta de prato";
    if(entry.action==="proposal_approved")return "Proposta aprovada";
    if(entry.action==="plan_deleted")return "Menu removido";
    if(entry.action==="plan_updated")return entry.previous_kind?"Menu alterado":"Menu definido";
    return "Registo de menu";
  }
  function activityStatus(entry){
    if(entry.event_type==="execution")return {label:"Registado",tone:"positive"};
    const status={
      pending_review:["Por analisar","attention"],
      pending_validation:["A validar","pending"],
      reviewed:["Analisado","neutral"],
      approved:["Aprovada","positive"],
      rejected:["Rejeitada","error"],
      recorded:["Registado","neutral"]
    };
    const found=status[entry.status]||["Registado","neutral"];
    return {label:found[0],tone:found[1]};
  }
  function activityDescription(entry){
    if(entry.event_type==="execution"){
      const current=stateLabels[entry.state]||"Execução registada";
      return entry.state==="served_changed"&&entry.served_description?
        current+" · "+entry.served_description:current;
    }
    if(entry.action==="dish_proposal")return "Prato sugerido: "+(entry.new_value||"");
    if(entry.action==="plan_deleted")return "Menu removido";
    if(entry.new_value)return entry.new_value;
    return "Sem menu";
  }
  function addActivityField(parent,label,value){
    const item=node("div","tm-chef-activity-field");
    item.append(node("span","tm-chef-activity-field-label",label));
    item.append(node("span","tm-chef-activity-field-value",value));
    parent.append(item);
  }
  function activityRow(entry){
    const card=node("details","tm-chef-activity-card");
    card.dataset.eventType=entry.event_type;
    card.dataset.pending=String(pendingActivity(entry));
    const summary=node("summary","tm-chef-activity-row");
    const date=node("span","tm-chef-activity-date");
    date.append(node("strong","",activityCreatedDate(entry.created_at)));
    date.append(node("small","",activityClock(entry.created_at)));
    const body=node("span","tm-chef-activity-main");
    body.append(node("strong","tm-chef-activity-title",activityTitle(entry)));
    const meal=entry.meal==="lunch"?"Almoço":"Jantar";
    body.append(node("span","tm-chef-activity-subtitle",
      meal+" · "+activityDate(entry.menu_date)+" · "+activityDescription(entry)));
    const status=activityStatus(entry);
    const pill=node("span","tm-chef-activity-status",status.label);
    pill.dataset.tone=status.tone;
    const arrow=document.createElementNS("http://www.w3.org/2000/svg","svg");
    arrow.setAttribute("viewBox","0 0 24 24");
    arrow.setAttribute("aria-hidden","true");
    arrow.setAttribute("class","tm-chef-activity-chevron");
    const path=document.createElementNS("http://www.w3.org/2000/svg","path");
    path.setAttribute("d","M6.5 9.5 12 15l5.5-5.5");
    path.setAttribute("fill","none");path.setAttribute("stroke","currentColor");
    path.setAttribute("stroke-width","1.8");path.setAttribute("stroke-linecap","round");
    path.setAttribute("stroke-linejoin","round");arrow.append(path);
    summary.append(date,body,pill,arrow);
    const detail=node("div","tm-chef-activity-detail");
    detail.append(node("p","tm-chef-activity-by",
      "Por "+(entry.actor_name||"utilizador não identificado")+" · "+localDate(entry.created_at)));
    const fields=node("div","tm-chef-activity-values");
    if(entry.event_type==="execution"){
      addActivityField(fields,"Estado da execução",stateLabels[entry.state]||entry.state||"Registado");
      addActivityField(fields,"Menu planeado na altura do registo",entry.planned_value||"Sem menu definido");
      if(entry.served_description)addActivityField(fields,"Efetivamente servido",entry.served_description);
    }else{
      addActivityField(fields,"Menu anterior",entry.previous_value||"Sem menu");
      addActivityField(fields,
        entry.action==="dish_proposal"?"Prato proposto":"Menu novo",
        entry.action==="plan_deleted"?"Sem menu":entry.new_value||"Sem menu");
      if(entry.status==="pending_review"){
        detail.append(node("p","tm-chef-activity-notice",
          "Alteração já registada no planeamento; assinalar como analisada não equivale a aprová-la."));
      }
      if(entry.status==="pending_validation"){
        detail.append(node("p","tm-chef-activity-notice",
          "A proposta não aparece no menu do jogador antes da validação."));
      }
    }
    if(entry.note)addActivityField(fields,"Observações",entry.note);
    detail.append(fields);
    if(entry.status==="pending_review"&&entry.event_type==="menu"){
      const actions=node("div","tm-chef-activity-actions");
      actions.append(button("Assinalar como analisado",async()=>{
        try{
          await api("/api/v2/admin/chef-reviews",{method:"POST",body:JSON.stringify({id:entry.id,decision:"reviewed"})});
          feedback.textContent="Alteração analisada.";await loadActivity();
        }catch(error){feedback.textContent=noteMessage(error);}
      },"tm-action-secondary"));
      detail.append(actions);
    }
    if(entry.status==="pending_validation"&&entry.event_type==="menu"){
      const proposal=node("div","tm-chef-activity-proposal");
      detail.append(proposal);
      const actions=node("div","tm-chef-activity-actions");
      actions.append(button("Rejeitar proposta",async()=>{
        try{
          await api("/api/v2/admin/chef-reviews",{method:"POST",body:JSON.stringify({id:entry.id,decision:"rejected"})});
          feedback.textContent="Proposta rejeitada; planeamento preservado.";await loadActivity();
        }catch(error){feedback.textContent=noteMessage(error);}
      },"tm-action-secondary"));
      detail.append(actions);
      let pickerLoaded=false;
      card.addEventListener("toggle",()=>{
        if(!card.open||pickerLoaded)return;
        pickerLoaded=true;
        pickerForProposal(entry,proposal).catch(error=>{
          feedback.textContent=noteMessage(error);
          pickerLoaded=false;
        });
      });
    }
    card.append(summary,detail);
    return card;
  }
  function applyActivityFilter(){
    for(const button of activityFilters){
      button.setAttribute("aria-pressed",String(button.dataset.chefActivityFilter===activityFilter));
    }
    // 09/12/2026: mostra os 8 mais recentes e «Mostrar mais» (antes eram dezenas de cartões seguidos).
    let visible=0;
    for(const card of activityHost.querySelectorAll(".tm-chef-activity-card")){
      const show=activityFilter==="all"||
        (activityFilter==="menu"&&card.dataset.eventType==="menu")||
        (activityFilter==="execution"&&card.dataset.eventType==="execution")||
        (activityFilter==="pending"&&card.dataset.pending==="true");
      if(show)visible++;
      card.hidden=!show||visible>activityLimit;
    }
    const empty=activityHost.querySelector(".tm-chef-activity-filter-empty");
    if(empty)empty.hidden=visible!==0;
    let more=activityHost.querySelector(".tm-chef-activity-more");
    if(visible>activityLimit){
      if(!more){more=button("",()=>{activityLimit+=20;applyActivityFilter();},"tm-chef-activity-more");activityHost.append(more);}
      more.textContent="Mostrar mais ("+(visible-activityLimit)+")";more.hidden=false;activityHost.append(more);
    }else if(more)more.hidden=true;
  }
  let activityLimit=8;
  for(const filter of activityFilters)filter.addEventListener("click",()=>{
    activityFilter=filter.dataset.chefActivityFilter;activityLimit=8;
    applyActivityFilter();
  });
  async function loadActivity(){
    const athleteId=$("athlete")?.value||"";
    const revision=++activityRevision;
    if(!athleteId){
      activityHost.replaceChildren(node("p","tm-chef-muted","Seleciona um jogador no topo do Planeamento."));
      activityPending.hidden=true;
      return;
    }
    activityHost.replaceChildren(node("p","tm-chef-muted tm-loading","A carregar registos…"));
    // Só as alterações feitas pelo chef (as da equipa não entram nesta lista).
    const data=await api("/api/v2/admin/chef-activity?athlete_id="+encodeURIComponent(athleteId)+"&chef_only=1");
    if(revision!==activityRevision||$("athlete")?.value!==athleteId)return;
    loadChefInbox().catch(()=>{});
    const all=data.activity||[];
    const pending=all.filter(pendingActivity).length;
    activityPending.hidden=pending===0;
    activityPending.textContent=pending+" por analisar";
    activityHost.replaceChildren();
    if(!all.length){
      activityHost.append(node("p","tm-chef-muted","Ainda não existem alterações de menu ou registos de execução."));
      return;
    }
    for(const entry of all)activityHost.append(activityRow(entry));
    const empty=node("p","tm-chef-muted tm-chef-activity-filter-empty",
      "Não existem registos desta categoria.");
    empty.hidden=true;activityHost.append(empty);
    applyActivityFilter();
  }
  section.addEventListener("toggle",async()=>{
    if(!section.open)return;
    accountFeedback.textContent="";
    try{await loadPlayers();await loadAccounts();}
    catch(e){accountFeedback.textContent=noteMessage(e);}
  });
  review.addEventListener("toggle",async()=>{
    if(!review.open)return;
    feedback.textContent="";
    try{await loadActivity();}
    catch(e){feedback.textContent=noteMessage(e);}
  });
  // Carrega também com o cartão fechado: o cabeçalho mostra «N por analisar» sem abrir.
  $("athlete")?.addEventListener("change",()=>{
    activityLimit=8;
    feedback.textContent="";
    loadActivity().catch(e=>feedback.textContent=noteMessage(e));
  });
  // Início (10/12/2026): ícone do chef no canto superior direito (ao lado das Mensagens), com o
  // número do que está por analisar, de todos os jogadores. Abre uma gaveta com a lista; cada
  // alteração deixa de contar quando é analisada, aprovada ou rejeitada.
  let inboxRevision=0;
  // Abre como as Mensagens: no computador ocupa a coluna da direita do Início (no lugar dos
  // cartões); no telemóvel abre em ecrã inteiro. Só um dos dois fica aberto de cada vez.
  const chefDesktop=window.matchMedia("(min-width:1121px)");
  function chefInboxUI(){
    if(window.tmStaffUser||document.documentElement.classList.contains("tm-staff"))return null;   // Chefs: só administradores
    let button=$("tm-db-chef-open");
    const tools=document.querySelector("#tm-dashboard .tm-db-home-tools"),side=document.querySelector("#tm-dashboard .tm-db-today-side");
    if(button||!tools||!side)return button;
    button=node("button","tm-db-home-icon tm-db-chef-open");button.type="button";button.id="tm-db-chef-open";
    button.setAttribute("aria-haspopup","dialog");button.setAttribute("aria-controls","tm-db-chef-drawer");button.setAttribute("aria-expanded","false");
    button.setAttribute("aria-label","Alterações do chef");button.title="Alterações do chef";
    const hat=review.querySelector(".tm-menu-accordion-title svg");
    if(hat){const icon=hat.cloneNode(true);icon.removeAttribute("width");icon.removeAttribute("height");button.append(icon);}
    const badge=node("span","tm-db-home-unread tm-db-chef-badge");badge.id="tm-db-chef-badge";badge.hidden=true;button.append(badge);
    tools.insertBefore(button,$("tm-db-chat-open")||null);
    const drawer=document.createElement("dialog");drawer.id="tm-db-chef-drawer";drawer.className="tm-db-today-chat tm-db-home-drawer tm-db-chef-drawer";
    drawer.setAttribute("aria-labelledby","tm-db-chef-title");
    const head=node("div","tm-db-drawer-header");
    const title=node("h3","","Alterações do chef");title.id="tm-db-chef-title";title.tabIndex=-1;title.autofocus=true;
    const close=node("button","tm-db-chef-close");close.type="button";close.setAttribute("aria-label","Fechar alterações do chef");
    close.innerHTML='<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg>';
    head.append(title,close);
    const count=node("p","tm-db-chef-count");count.id="tm-db-chef-count";
    const list=node("div","tm-db-chef-list");list.id="tm-db-chef-list";list.setAttribute("aria-live","polite");
    drawer.append(head,count,list);side.append(drawer);
    const sideCards=$("tm-db-side-cards");
    const setOpen=open=>{
      side.classList.toggle("is-chef-open",open&&chefDesktop.matches);
      if(sideCards)sideCards.inert=open&&chefDesktop.matches;
      button.setAttribute("aria-expanded",String(open));
    };
    const closeDrawer=()=>{if(drawer.open)drawer.close();setOpen(false);};
    const openDrawer=()=>{
      const chat=$("tm-db-chat-drawer");if(chat?.open)$("tm-db-chat-close")?.click();
      if(chefDesktop.matches)drawer.show();else drawer.showModal();
      setOpen(true);title.focus({preventScroll:true});
      loadChefInbox().catch(()=>{});
    };
    close.addEventListener("click",closeDrawer);
    drawer.addEventListener("close",()=>setOpen(false));
    drawer.addEventListener("cancel",e=>{e.preventDefault();closeDrawer();});
    drawer.addEventListener("click",e=>{if(!chefDesktop.matches&&e.target===drawer)closeDrawer();});
    chefDesktop.addEventListener("change",closeDrawer);
    button.addEventListener("click",()=>drawer.open?closeDrawer():openDrawer());
    // Abrir as Mensagens fecha esta lista (e vice-versa).
    $("tm-db-chat-open")?.addEventListener("click",()=>{if(drawer.open)closeDrawer();},true);
    window.tmCloseChefInbox=closeDrawer;
    return button;
  }
  async function openChefReview(athleteId){
    const select=$("athlete");
    if(select&&select.value!==athleteId&&[...select.options].some(o=>o.value===athleteId)){
      select.value=athleteId;select.dispatchEvent(new Event("change",{bubbles:true}));
    }
    window.tmOpenAdminPlanning?.();
    if(typeof showBackofficeView==="function")await showBackofficeView("menus");
    activityFilter="pending";
    for(const b of review.querySelectorAll("[data-chef-activity-filter]"))b.setAttribute("aria-pressed",String(b.dataset.chefActivityFilter==="pending"));
    review.open=true;
    await loadActivity().catch(()=>{});
    setTimeout(()=>review.scrollIntoView({behavior:"smooth",block:"start"}),250);
  }
  async function loadChefInbox(){
    const button=chefInboxUI();if(!button)return;
    const revision=++inboxRevision;
    // Só o que está por analisar, sem o limite do histórico recente.
    const data=await api("/api/v2/admin/chef-activity?pending=1");
    if(revision!==inboxRevision)return;
    const pending=(data.activity||[]).filter(pendingActivity);
    const badge=$("tm-db-chef-badge");
    badge.hidden=!pending.length;badge.textContent=pending.length>9?"9+":String(pending.length);
    button.setAttribute("aria-label","Alterações do chef"+(pending.length?" · "+pending.length+" por analisar":""));
    $("tm-db-chef-count").textContent=pending.length?pending.length+(pending.length===1?" alteração por analisar":" alterações por analisar"):"Sem alterações por analisar.";
    const list=$("tm-db-chef-list");list.replaceChildren();
    for(const entry of pending){
      const row=node("button","tm-db-chef-row");row.type="button";
      const main=node("span","tm-db-chef-main");
      main.append(node("strong","",entry.athlete_name||"Jogador"));
      main.append(node("span","",(entry.meal==="lunch"?"Almoço":"Jantar")+" · "+activityDate(entry.menu_date)+" · "+activityTitle(entry)));
      main.append(node("small","",activityDescription(entry)));
      const when=node("span","tm-db-chef-when",activityCreatedDate(entry.created_at));
      row.append(main,when);
      row.setAttribute("aria-label",activityTitle(entry)+" para "+(entry.athlete_name||"jogador")+", "+activityDate(entry.menu_date)+". Abrir para analisar");
      row.addEventListener("click",()=>{window.tmCloseChefInbox?.();openChefReview(entry.athlete_id).catch(()=>{});});
      list.append(row);
    }
  }
  window.tmRefreshChefInbox=()=>loadChefInbox().catch(()=>{});
  loadChefInbox().catch(()=>{});
  $("tm-admin-nav-dashboard")?.addEventListener("click",()=>loadChefInbox().catch(()=>{}));
  document.addEventListener("visibilitychange",()=>{if(!document.hidden)loadChefInbox().catch(()=>{});});
  const workspace=$("admin-workspace");
  if(workspace)new MutationObserver(()=>{if(!workspace.hidden)loadChefInbox().catch(()=>{});}).observe(workspace,{attributes:true,attributeFilter:["hidden"]});
  form.onsubmit=async event=>{
    event.preventDefault();
    const err=$("tm-chef-create-feedback");err.textContent="";
    const data=new FormData(form);
    const payload={
      name:String(data.get("name")||"").trim(),
      username:String(data.get("username")||"").trim().toLowerCase(),
      password:String(data.get("password")||""),
      language:String(data.get("language")||"pt"),
      athlete_id:String(data.get("athlete_id")||"")
    };
    if(!/^[a-z]{4,40}$/.test(payload.username)){err.textContent="Username: 4 a 40 letras minúsculas.";return;}
    if(payload.password.length<12){err.textContent="Palavra-passe: mínimo de 12 caracteres.";return;}
    if(!payload.athlete_id){err.textContent="Seleciona um jogador associado.";return;}
    const submit=form.querySelector("button[type=submit]");submit.disabled=true;
    try{
      await api("/api/v2/admin/chefs",{method:"POST",body:JSON.stringify(payload)});
      err.textContent="Conta Chef criada.";
      form.reset();await loadAccounts();
    }catch(e){err.textContent=noteMessage(e);}
    finally{submit.disabled=false;}
  };
})();
