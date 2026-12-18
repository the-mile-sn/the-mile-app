"use strict";
/* Clientes is a shared account list. Filter the existing underlying account types;
   do not change database roles or create consultation credentials. */
(() => {
  const page=document.getElementById("tm-players-page");
  const selector=document.getElementById("tm-clients-type-filter");
  const value=document.getElementById("tm-clients-type-value");
  const chooser=document.getElementById("tm-clients-create-choice");
  const newButton=document.getElementById("tm-players-new");
  const panel=document.getElementById("tm-players-filter-panel");
  const list=document.getElementById("tm-clients-account-list");
  const players=document.getElementById("tm-players-body");
  const chefsList=document.getElementById("tm-chef-accounts");
  const archive=document.getElementById("tm-players-archived-panel");
  const profile=document.getElementById("tm-players-profile");
  const chefProfile=document.getElementById("tm-clients-chef-profile");
  const heading=page?.querySelector(".tm-players-heading");
  // Use the very same return control and location as the Player profile.
  const sharedProfileNav=document.getElementById("tm-players-profile-nav");
  const sharedBackButton=document.getElementById("tm-players-profile-back");
  const dashboardReturn=document.getElementById("tm-dashboard-return");
  const consultations=document.getElementById("tm-clients-consultations-panel");
  const chefsPanel=document.getElementById("tm-clients-chefs-panel");
  const search=document.getElementById("tm-players-filter");
  const status=document.getElementById("tm-players-access");
  if(!page||!selector||!value||!chooser||!newButton||!panel||!list||!players||!chefsList||!archive||!profile||!chefProfile||!sharedProfileNav||!sharedBackButton||!dashboardReturn||!consultations||!chefsPanel||!search||!status)return;

  const validTypes=new Set(["all","acompanhamento","consulta","chef","teams"]);
  let selected="all";
  const detailVisible=()=>!profile.hidden||!chefProfile.hidden;
  window.tmClientsCurrentType=()=>selected;
  const filterChefs=()=>window.tmFilterChefAccounts?.();

  // Chef creation shares one native modal on desktop and mobile.
  // Move the real form rather than clone it to retain validation and API handlers.
  const chefModal=document.getElementById("tm-clients-chef-create-dialog");
  const chefSlot=document.getElementById("tm-clients-chef-modal-slot");
  function closeChefModal(){if(chefModal?.open)chefModal.close();}
  function openChefDialog(details){
    if(!chefModal||!chefSlot)return false;
    details.open=true;
    chefSlot.appendChild(details);
    chefModal.showModal();
    return true;
  }
  chefModal?.addEventListener("close",()=>{
    const details=chefSlot.querySelector("#tm-chef-management");
    if(details){
      details.open=false;
      chefsPanel.appendChild(details);
    }
  });
  document.getElementById("tm-clients-chef-close")?.addEventListener("click",closeChefModal);
  document.getElementById("tm-clients-chef-cancel")?.addEventListener("click",closeChefModal);
  chefModal?.addEventListener("click",event=>{
    if(event.target!==chefModal)return;
    const rect=chefModal.getBoundingClientRect();
    if(event.clientX<rect.left||event.clientX>rect.right||event.clientY<rect.top||event.clientY>rect.bottom)closeChefModal();
  });


  const teamList=document.createElement("div");teamList.className="tm-players-card-list";teamList.hidden=true;list.append(teamList);
  const teamFilter=document.createElement("select");teamFilter.setAttribute("aria-label","Filtrar por equipa");teamFilter.hidden=true;panel.append(teamFilter);
  let teamRows=[],teamLoad=0;
  function renderTeamClients(){
    teamList.replaceChildren();
    if(selected!=="teams"||detailVisible())return;
    const norm=v=>String(v||"").normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase();
    const term=norm(search.value);
    const grouped=new Map();
    for(const r of teamRows){if(teamFilter.value&&r.team_id!==teamFilter.value)continue;if(term&&!norm(r.name+" "+r.club+" "+r.team_name).includes(term))continue;
      if(!grouped.has(r.id))grouped.set(r.id,{name:r.name,teams:[]});grouped.get(r.id).teams.push(r.club+" · "+r.team_name+(r.position?" · "+r.position:""));
    }
    for(const [id,r] of grouped){const card=document.createElement("article");card.className="tm-player-card";const identity=document.createElement("div");identity.className="tm-player-card-identity";const link=document.createElement("button");link.type="button";link.className="tm-p-player";const avatar=document.createElement("span");avatar.className="tm-p-avatar";avatar.textContent=r.name.split(/\s+/).slice(0,2).map(w=>w[0]).join("").toUpperCase();const person=document.createElement("span");person.className="tm-p-identity";const name=document.createElement("strong");name.textContent=r.name;const details=document.createElement("small");details.textContent=r.teams.join(" / ");person.append(name,details);link.append(avatar,person);link.onclick=()=>window.tmOpenTeamClient?.(id);identity.append(link);card.append(identity);teamList.append(card);}
    if(!grouped.size){const p=document.createElement("p");p.className="tm-p-empty";p.textContent="Nenhum cliente corresponde aos filtros.";teamList.append(p);}
  }
  async function loadTeamClients(){const token=++teamLoad;try{const d=await request("/api/v2/team-reports/client-directory");if(token!==teamLoad||selected!=="teams")return;teamRows=d.clients;const previous=teamFilter.value;teamFilter.replaceChildren(new Option("Todas as equipas",""));for(const [id,label] of new Map(teamRows.map(r=>[r.team_id,r.club+" · "+r.team_name])))teamFilter.add(new Option(label,id));if(Array.from(teamFilter.options).some(o=>o.value===previous))teamFilter.value=previous;renderTeamClients();}catch(e){if(selected==="teams")teamList.textContent="Não foi possível carregar jogadores: "+e.message;}}
  teamFilter.onchange=renderTeamClients;search.addEventListener("input",renderTeamClients);
  function selectType(type){
    if(!validTypes.has(type))return;
    selected=type;
    const scope=document.getElementById("tm-players-care-scope");
    /* «Todos os clientes / Os meus clientes» deixou de aparecer em Clientes (09/12/2026): a lista mostra sempre todos. */if(scope&&scope.value!=="all"){scope.value="all";scope.dispatchEvent(new Event("change"));}
    selector.value=type;window.tmRefreshAdminSelect?.(selector);
    value.textContent=selector.options[selector.selectedIndex]?.textContent||"Todos";
    const isProfile=detailVisible();
    if(heading)heading.hidden=isProfile;
    panel.hidden=isProfile;
    // Consultas: os mesmos cartões de pessoas; a triagem (por confirmar, por associar) fica à parte, por baixo.
    list.hidden=isProfile;
    teamList.hidden=isProfile||type!=="teams";teamFilter.hidden=isProfile||type!=="teams";
    if(!isProfile&&type==="teams"&&!page.hidden)loadTeamClients();
    players.hidden=isProfile||(type!=="all"&&type!=="acompanhamento"&&type!=="consulta");
    chefsList.hidden=isProfile||(type!=="all"&&type!=="chef");
    archive.hidden=isProfile||(type!=="all"&&type!=="acompanhamento"&&type!=="chef");
    const archivedPlayers=document.getElementById("tm-players-archived-list");
    const archivedPlayersFeedback=document.getElementById("tm-players-archived-feedback");
    if(archivedPlayers)archivedPlayers.hidden=type==="chef";
    if(archivedPlayersFeedback)archivedPlayersFeedback.hidden=type==="chef";
    window.tmSyncArchivedChefVisibility?.();
    consultations.hidden=isProfile||type!=="consulta";
    consultations.classList.toggle("is-triage",type==="consulta");
    chefsPanel.hidden=isProfile||type!=="chef";
    // Actual Chef accounts appear within the same list of cards; management stays in Clientes.
    if(!isProfile&&!page.hidden&&(type==="all"||type==="chef")&&!window.tmStaffUser) {
      Promise.resolve(window.tmRefreshChefAccounts?.()).catch(error=>{
        const feedback=document.getElementById("tm-chef-account-feedback");
        if(feedback)feedback.textContent="Não foi possível carregar as contas Chef: "+error.message;
      });
    }
    window.tmRefreshPlayerCards?.();
    filterChefs();
  }
  selector.addEventListener("change",()=>selectType(selector.value));
  search.addEventListener("input",filterChefs);
  status.addEventListener("change",filterChefs);
  function closeChoice(){if(chooser.open)chooser.close();}
  function openChoice(){if(!chooser.open)chooser.showModal();}
  // Preserve the real athlete creation form and all its field validations.
  newButton.addEventListener("click",event=>{
    event.preventDefault();event.stopImmediatePropagation();
    // Nutricionista: só cria clientes de consulta (ficam dela); abre logo a «Nova consulta».
    if(window.tmStaffUser){selectType("consulta");window.tmOpenConsultCreate?.();return;}
    openChoice();
  },true);
  document.getElementById("tm-clients-choice-close")?.addEventListener("click",closeChoice);
  chooser.addEventListener("click",event=>{
    if(event.target!==chooser)return;
    const rect=chooser.getBoundingClientRect();
    if(event.clientX<rect.left||event.clientX>rect.right||event.clientY<rect.top||event.clientY>rect.bottom)closeChoice();
  });
  for(const button of chooser.querySelectorAll("[data-new-client-type]")){
    button.addEventListener("click",()=>{
      const type=button.dataset.newClientType;
      closeChoice();
      selectType(type);
      if(type==="acompanhamento"){
        if(typeof window.tmOpenPlayerCreate==="function")window.tmOpenPlayerCreate();
      }else if(type==="chef"){
        const details=document.getElementById("tm-chef-management");
        if(details)openChefDialog(details);
      }else if(type==="consulta"){
        consultations.scrollIntoView({behavior:"smooth",block:"nearest"});
        window.tmOpenConsultCreate?.();
      }
    });
  }
  function syncProfileVisibility(){
    if(detailVisible()){
      panel.hidden=true;list.hidden=true;archive.hidden=true;teamFilter.hidden=true;teamList.hidden=true;
      chefsPanel.hidden=true;consultations.hidden=true;
      if(heading)heading.hidden=true;
    }else{
      selectType(selected==="consulta"?"all":selected);
    }
  }
  new MutationObserver(syncProfileVisibility).observe(profile,{attributes:true,attributeFilter:["hidden"]});
  new MutationObserver(syncProfileVisibility).observe(chefProfile,{attributes:true,attributeFilter:["hidden"]});
  window.tmClientsShowChefProfile=()=>{
    chefProfile.hidden=false;
    // Match the Player profile exactly: hide the generic "Início" breadcrumb
    // and show the shared "Clientes" control above the profile content.
    dashboardReturn.hidden=true;
    sharedProfileNav.hidden=false;
    selectType(selected);
  };
  window.tmClientsCloseChefProfile=()=>{
    chefProfile.hidden=true;
    sharedProfileNav.hidden=true;
    dashboardReturn.hidden=false;
    selectType(selected);
  };
  // The Player profile also listens to this button. Intercept only while a Chef
  // is open; leave the Player's original click handler completely unchanged.
  sharedBackButton.addEventListener("click",event=>{
    if(chefProfile.hidden)return;
    event.preventDefault();
    event.stopImmediatePropagation();
    window.tmDismissChefProfile?.();
    window.tmClientsCloseChefProfile();
  },true);
  // Re-entering Clientes shows the full client list, not a separate account tab.
  document.getElementById("tm-admin-nav-players")?.addEventListener("click",()=>{
    window.tmDismissChefProfile?.();
    chefProfile.hidden=true;
    sharedProfileNav.hidden=true;
    selectType("all");
  },true);
  new MutationObserver(()=>{
    if(page.hidden){
      closeChefModal();
      window.tmDismissChefProfile?.();
      chefProfile.hidden=true;
      sharedProfileNav.hidden=true;
    }
    if(!page.hidden&&!detailVisible())selectType(selected);
  }).observe(page,{attributes:true,attributeFilter:["hidden"]});
  window.tmSelectClientType=selectType;
  selectType("all");
})();