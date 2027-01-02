"use strict";

/* The Mile Backoffice appearance is local to this browser, never to a player account. */
(() => {
 const key="tm-admin-theme";
 const buttons=[...document.querySelectorAll("[data-admin-theme-choice]")];
 const apply=(value,save=false)=>{
  const theme=value==="light"?"light":"dark";
  document.documentElement.dataset.adminTheme=theme;
  for(const button of buttons)button.setAttribute("aria-pressed",String(button.dataset.adminThemeChoice===theme));
  if(save){try{window.localStorage.setItem(key,theme);}catch(_error){/* Private browsing keeps the theme for this page. */}}
 };
 let saved="dark";
 try{saved=window.localStorage.getItem(key)||"dark";}catch(_error){/* Storage may be disabled. */}
 apply(saved);
 for(const button of buttons){
  button.addEventListener("click",()=>apply(button.dataset.adminThemeChoice,true));
 }
})();
(()=> {
 const $=id=>document.getElementById(id);
 const section=$("tm-dashboard"),legacy=$("tm-admin-legacy"),playersPage=$("tm-players-page"),dash=$("tm-admin-nav-dashboard"),playersBtn=$("tm-admin-nav-players"),planningBtn=$("tm-admin-nav-planning"),recipesBtn=$("tm-admin-nav-menus-recipes"),recipesSubnav=$("tm-admin-recipes-subnav"),recipesPage=$("tm-menu-recipes-page"),recipeLibraryPage=$("tm-recipe-library-page"),dishesBtn=$("tm-admin-nav-dishes"),recipeLibraryBtn=$("tm-admin-nav-recipe-library"),foodLibraryBtn=$("tm-admin-nav-food-library"),foodLibraryPage=$("tm-food-library-page"),foodSubnav=$("tm-admin-food-subnav"),foodFoodsBtn=$("tm-admin-nav-foods"),foodPortionsBtn=$("tm-admin-nav-visual-portions"),foodSupplementsBtn=$("tm-admin-nav-nutrition-supplements"),supplementLibraryPage=$("tm-supplement-library-page"),plansBtn=$("tm-admin-nav-create-plan"),plansPage=$("tm-plan-page"),equivalentsBtn=$("tm-admin-nav-equivalents"),equivalentsPage=$("tm-equivalents-page");
 if(!section||!legacy||!dash)return;
 const translationsPage=$("tm-admin-translations-page"),translationsBtn=$("tm-admin-nav-translations");
 const meals=["breakfast","lunch","snack","dinner","supper"];
 const icons=["coffee","restaurant","veg","restaurant","moon"];
 const iconPaths={"cake":["M4 15.5V20.5H20V15.5C20 12.6716 20 11.2574 19.1213 10.3787C18.2426 9.5 16.8284 9.5 14 9.5H10C7.17157 9.5 5.75736 9.5 4.87868 10.3787C4 11.2574 4 12.6716 4 15.5Z","M19.7324 14C19.3866 14.5978 18.7403 15 18 15C16.8954 15 16 14.1046 16 13C16 14.1046 15.1046 15 14 15C12.8954 15 12 14.1046 12 13C12 14.1046 11.1046 15 10 15C8.89544 15 8.00001 14.1046 8.00001 13C8.00001 14.1046 7.10458 15 6.00001 15C5.25973 15 4.61339 14.5978 4.26758 14","M2 20.5H22","M13 3.5C12.6667 3.66667 12 4.3 12 5.5"],"airplane01":["M15.8667 3.7804C16.7931 3.03188 17.8307 2.98644 18.9644 3.00233C19.5508 3.01055 19.844 3.01467 20.0792 3.10588C20.4524 3.2506 20.7494 3.54764 20.8941 3.92081C20.9853 4.15601 20.9894 4.4492 20.9977 5.03557C21.0136 6.16926 20.9681 7.20686 20.2196 8.13326C19.5893 8.91337 18.5059 9.32101 17.9846 10.1821C17.5866 10.8395 17.772 11.5203 17.943 12.2209L19.2228 17.4662C19.4779 18.5115 19.2838 19.1815 18.5529 19.9124C18.164 20.3013 17.8405 20.2816 17.5251 19.779L13.6627 13.6249L11.8181 15.0911C11.1493 15.6228 10.8149 15.8886 10.6392 16.2627C10.2276 17.1388 10.4889 18.4547 10.5022 19.4046C10.5096 19.9296 10.0559 20.9644 9.41391 20.9993C9.01756 21.0209 8.88283 20.5468 8.75481 20.2558L7.52234 17.4544C7.2276 16.7845 7.21552 16.7724 6.54556 16.4777L3.74415 15.2452C3.45318 15.1172 2.97914 14.9824 3.00071 14.5861C3.03565 13.9441 4.07036 13.4904 4.59536 13.4978C5.54532 13.5111 6.86122 13.7724 7.73734 13.3608C8.11142 13.1851 8.37724 12.8507 8.90888 12.1819L10.3751 10.3373L4.22103 6.47489C3.71845 6.15946 3.69872 5.83597 4.08755 5.44715C4.8185 4.7162 5.48851 4.52214 6.53377 4.77718L11.7791 6.05703C12.4797 6.22798 13.1605 6.41343 13.8179 6.0154C14.679 5.49411 15.0866 4.41074 15.8667 3.7804Z"],"chartEvaluation":["M21 21H10C6.70017 21 5.05025 21 4.02513 19.9749C3 18.9497 3 17.2998 3 14V3","M17.7048 9.33333L14.8311 13.9845C14.4123 14.6623 13.9369 15.686 13.0749 15.5344C12.0611 15.356 11.5742 13.8449 10.7026 13.3445C9.99285 12.9371 9.47971 13.4281 9.06475 14M5 20L7.52632 16.2667M19.1465 7L21 4"],"calendar03":["M16 2V6M8 2V6","M13 4H11C7.22876 4 5.34315 4 4.17157 5.17157C3 6.34315 3 8.22876 3 12V14C3 17.7712 3 19.6569 4.17157 20.8284C5.34315 22 7.22876 22 11 22H13C16.7712 22 18.6569 22 19.8284 20.8284C21 19.6569 21 17.7712 21 14V12C21 8.22876 21 6.34315 19.8284 5.17157C18.6569 4 16.7712 4 13 4Z","M3 10H21","M12.1258 14H12.0008M12.1258 18H12.0008M7.625 14H7.5M7.625 18H7.5M16.625 14H16.5M12.2508 14C12.2508 14.1381 12.1389 14.25 12.0008 14.25C11.8628 14.25 11.7508 14.1381 11.7508 14C11.7508 13.8619 11.8628 13.75 12.0008 13.75C12.1389 13.75 12.2508 13.8619 12.2508 14ZM12.2508 18C12.2508 18.1381 12.1389 18.25 12.0008 18.25C11.8628 18.25 11.7508 18.1381 11.7508 18C11.7508 17.8619 11.8628 17.75 12.0008 17.75C12.1389 17.75 12.2508 17.8619 12.2508 18ZM7.75 14C7.75 14.1381 7.63807 14.25 7.5 14.25C7.36193 14.25 7.25 14.1381 7.25 14C7.25 13.8619 7.36193 13.75 7.5 13.75C7.63807 13.75 7.75 13.8619 7.75 14ZM7.75 18C7.75 18.1381 7.63807 18.25 7.5 18.25C7.36193 18.25 7.25 18.1381 7.25 18C7.25 17.8619 7.36193 17.75 7.5 17.75C7.63807 17.75 7.75 17.8619 7.75 18ZM16.75 14C16.75 14.1381 16.6381 14.25 16.5 14.25C16.3619 14.25 16.25 14.1381 16.25 14C16.25 13.8619 16.3619 13.75 16.5 13.75C16.6381 13.75 16.75 13.8619 16.75 14Z"],"football":["M22 12C22 17.5228 17.5228 22 12 22C6.47715 22 2 17.5228 2 12C2 6.47715 6.47715 2 12 2C17.5228 2 22 6.47715 22 12Z","M11.7077 9.34893C11.882 9.21702 12.118 9.21702 12.2923 9.34893L14.545 11.054C14.7193 11.1859 14.7922 11.4197 14.7256 11.6332L13.8652 14.3921C13.7986 14.6055 13.6077 14.75 13.3923 14.75H10.6077C10.3923 14.75 10.2014 14.6055 10.1348 14.3921L9.27437 11.6332C9.20781 11.4197 9.28073 11.1859 9.45499 11.054L11.7077 9.34893Z","M12 9V5M15 11L19 9.5M14 15L16 18M10 14.5L8 17M9 11.5L5 10.5","M9 2.5L12.0165 4.62241L15 2.5M2 12.7998L5.19655 10.4388L3.55548 6.72045M19.4703 18.8531L15.6158 18.1555L14.2655 22M20.0298 6.19586L18.8035 9.38978L22 11.7507M8.00992 21.4059L8.05142 17.1665L4.00331 17.21"],"pitch":["M2 8.57143C2 6.41644 2 5.33894 2.58579 4.66947C3.17157 4 4.11438 4 6 4H18C19.8856 4 20.8284 4 21.4142 4.66947C22 5.33894 22 6.41644 22 8.57143V15.4286C22 17.5836 22 18.6611 21.4142 19.3305C20.8284 20 19.8856 20 18 20H6C4.11438 20 3.17157 20 2.58579 19.3305C2 18.6611 2 17.5836 2 15.4286V8.57143Z","M12 10V5M12 14V19","M22 9H19.5C18.9477 9 18.5 9.44772 18.5 10V14C18.5 14.5523 18.9477 15 19.5 15H22","M2 9H4.5C5.05228 9 5.5 9.44772 5.5 10V14C5.5 14.5523 5.05228 15 4.5 15H2"],"scale":["M6.68262 5C5.31812 5.06167 4.47505 5.2536 3.87868 5.851C3 6.73119 3 8.14783 3 10.9811V15.9897C3 18.823 3 20.2396 3.87868 21.1198C4.75736 22 6.17157 22 9 22H15C17.8284 22 19.2426 22 20.1213 21.1198C21 20.2396 21 18.823 21 15.9897V10.9811C21 8.14783 21 6.73119 20.1213 5.851C19.5249 5.2536 18.6819 5.06167 17.3174 5","M7.02532 6.54026C6.54474 4.66034 6.30445 3.72039 6.69501 3.03089C6.79898 2.84733 6.93184 2.68092 7.08871 2.53776C7.67799 2 8.66873 2 10.6502 2H13.3498C15.3313 2 16.322 2 16.9113 2.53776C17.0682 2.68092 17.201 2.84733 17.305 3.03089C17.6955 3.72039 17.4553 4.66034 16.9747 6.54026C16.5915 8.03898 16.4 8.78834 15.8877 9.28153C15.7483 9.41576 15.5936 9.5339 15.4266 9.63362C14.8131 10 14.0233 10 12.4436 10H11.5564C9.97674 10 9.18689 10 8.5734 9.63362C8.40642 9.5339 8.2517 9.41576 8.11228 9.28153C7.60002 8.78834 7.40846 8.03898 7.02532 6.54026Z","M10 18H14","M11.5 10L12.5 7"],"coffee":["M17 11H18C18.9319 11 19.3978 11 19.7654 11.1522C20.2554 11.3552 20.6448 11.7446 20.8478 12.2346C21 12.6022 21 13.0681 21 14C21 14.9319 21 15.3978 20.8478 15.7654C20.6448 16.2554 20.2554 16.6448 19.7654 16.8478C19.3978 17 18.9319 17 18 17H17","M15 9H5C4.05719 9 3.58579 9 3.29289 9.29289C3 9.58579 3 10.0572 3 11V14C3 16.8089 3 18.2134 3.67412 19.2223C3.96596 19.659 4.34096 20.034 4.77772 20.3259C5.78661 21 7.19108 21 10 21C12.8089 21 14.2134 21 15.2223 20.3259C15.659 20.034 16.034 19.659 16.3259 19.2223C17 18.2134 17 16.8089 17 14V11C17 10.0572 17 9.58579 16.7071 9.29289C16.4142 9 15.9428 9 15 9Z","M10 3V5","M14 3V5","M6 3V5"],"veg":["M17 13.2308C17 13.2308 16.0909 12.7693 15.1818 12.7693C13.8182 12.7693 12 14.6154 12 17.3846C12 20.1537 14.4896 22 17 22C19.5104 22 22 20.1537 22 17.3846C22 14.6154 20.1818 12.7693 18.8182 12.7693C17.9091 12.7693 17 13.2308 17 13.2308ZM17 13.2308C17 11.8462 17.9091 10 19.7273 10","M10.655 5C11.5512 5 12.2778 4.32843 12.2778 3.5C12.2778 2.67157 11.5512 2 10.655 2H5.24561C4.34936 2 3.6228 2.67157 3.6228 3.5C3.6228 4.32843 4.34936 5 5.24561 5M11.1693 4.92311C12.1247 6.68943 12.9095 8.28337 13.3888 10C13.4279 10.1401 13.465 10.281 13.5 10.4229M10.428 22H6.32748C2.74721 22 2 21.3093 2 18V13.7771C2 10.3773 3.09757 7.88562 4.70467 4.91465"],"restaurant":["M4 21.001L7.00071 18","M15 10.001L14 11.001","M17.9999 3.00098L14.9999 6.00098C14.4547 6.54623 14.1821 6.81885 14.0363 7.11295C13.759 7.6725 13.759 8.32945 14.0363 8.88901C14.1821 9.1831 14.4547 9.45573 14.9999 10.001C15.5452 10.5462 15.8178 10.8189 16.1119 10.9646C16.6715 11.2419 17.3284 11.2419 17.888 10.9646C18.1821 10.8189 18.4547 10.5462 18.9999 10.001L21.9999 7.00098","M20 5L17 8","M20 21L12 13M12 13L2 3C2 6.84174 3.52612 10.5261 6.24264 13.2426L9 16L12 13Z"],"moon":["M21.5 14.0784C20.3003 14.7189 18.9301 15.0821 17.4751 15.0821C12.7491 15.0821 8.91792 11.2509 8.91792 6.52485C8.91792 5.06986 9.28105 3.69968 9.92163 2.5C5.66765 3.49698 2.5 7.31513 2.5 11.8731C2.5 17.1899 6.8101 21.5 12.1269 21.5C16.6849 21.5 20.503 18.3324 21.5 14.0784Z"]};
 function hugeIcon(kind,cls=""){const svg=document.createElementNS("http://www.w3.org/2000/svg","svg");svg.setAttribute("viewBox","0 0 24 24");svg.setAttribute("fill","none");svg.setAttribute("stroke","currentColor");svg.setAttribute("stroke-width","1.5");svg.setAttribute("stroke-linecap","round");svg.setAttribute("stroke-linejoin","round");svg.setAttribute("aria-hidden","true");svg.setAttribute("class","tm-hugeicon "+cls);for(const path of iconPaths[kind]||[]){const el=document.createElementNS("http://www.w3.org/2000/svg","path");el.setAttribute("d",path);svg.append(el);}if(kind==="pitch"||kind==="cake"){const circle=document.createElementNS("http://www.w3.org/2000/svg","circle");circle.setAttribute("cx","12");circle.setAttribute("cy",kind==="cake"?"7.5":"12");circle.setAttribute("r","2");svg.append(circle);}return svg;}

 let weekMonday,seq=0,cache=null;
 const dashboardScope=$("tm-db-client-scope");
 const rosterScope=$("tm-players-care-scope");
 let clientScope="mine";
 window.tmDashboardClientScope=()=>clientScope;
 const playerScope=()=>rosterScope?.value==="mine"?"mine":"all";
 dashboardScope?.addEventListener("click",event=>{
  const button=event.target.closest("button[data-client-scope]");
  if(!button||!dashboardScope.contains(button))return;
  const next=button.dataset.clientScope;
  if(!["all","mine"].includes(next)||next===clientScope)return;
  clientScope=next;
  for(const choice of dashboardScope.querySelectorAll("button[data-client-scope]")){
   choice.setAttribute("aria-pressed",String(choice.dataset.clientScope===clientScope));
  }
  load().catch(showError);window.tmDashboardAgendaRefresh?.(true);
  document.dispatchEvent(new Event("tm:client-scope-changed"));
 });
 rosterScope?.addEventListener("change",()=>loadPlayers().catch(e=>{$("tm-players-error").textContent="Não foi possível carregar os jogadores: "+e.message;}));
 document.addEventListener("tm:care-team-updated",()=>{
  if(!section.hidden){load().catch(showError);window.tmDashboardAgendaRefresh?.();}
 });

 function dateParts(date){const parts=new Intl.DateTimeFormat("en-GB",{timeZone:"Europe/Lisbon",year:"numeric",month:"2-digit",day:"2-digit"}).formatToParts(date);const obj=Object.fromEntries(parts.map(x=>[x.type,x.value]));return obj.year+"-"+obj.month+"-"+obj.day;}
 function monday(dateString){const d=new Date(dateString+"T12:00:00Z");const day=(d.getUTCDay()+6)%7;d.setUTCDate(d.getUTCDate()-day);return d.toISOString().slice(0,10);}
 function shifted(iso,delta){const d=new Date(iso+"T12:00:00Z");d.setUTCDate(d.getUTCDate()+delta);return d.toISOString().slice(0,10);}
 function formatDay(d){return /^\d{4}-\d{2}-\d{2}$/.test(String(d))?d.slice(8,10)+"/"+d.slice(5,7):"—";}
 function dateLabel(d){return new Intl.DateTimeFormat("pt-PT",{day:"numeric",month:"short",timeZone:"UTC"}).format(new Date(d+"T12:00:00Z"));}
 function safe(s){return String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));}
 function el(tag,cls,text){const node=document.createElement(tag);if(cls)node.className=cls;if(text!==undefined)node.textContent=text;return node;}
 const settingsPage=$("tm-admin-settings"),settingsAdmin=$("tm-settings-admins"),dashboardReturn=$("tm-dashboard-return");
 const dashboardReturnButton=$("tm-dashboard-return-button");
 function planDetailVisible(){return !!(plansPage&&!plansPage.hidden&&$("plan-entry")?.hidden);}
 function syncDashboardReturn(){
  if(!dashboardReturnButton)return;
  const detailed=planDetailVisible();
  // 03/12: na ficha de uma avaliação, a seta volta a «Todas as avaliações» (uma só seta).
  const assessment=!detailed&&!!window.TmAssessments?.inPerson?.();
  // 01/12: dentro de um plano a seta «‹ Planos» aparece sempre, mesmo que antes
  // se tenha aberto a ficha de um cliente (a seta de baixo está escondida no desktop).
  if(detailed&&dashboardReturn)dashboardReturn.hidden=false;
  dashboardReturnButton.querySelector("span").textContent=detailed?"Planos":assessment?"Avaliações":"Início";
  dashboardReturnButton.setAttribute("aria-label",detailed?"Voltar à lista de Planos":assessment?"Voltar a todas as avaliações":"Voltar ao início · Dashboard");
  dashboardReturnButton.title=dashboardReturnButton.getAttribute("aria-label"); // a seta é só ícone: o destino aparece ao passar o rato
 }
 document.addEventListener("tm:plan-view-changed",syncDashboardReturn);
 document.addEventListener("tm:assessment-view-changed",syncDashboardReturn);
 const accountPanel=$("admin-account-panel"),activationPanel=$("admin-access-panel");
 const adminList=$("admin-users-list"),inviteForm=$("admin-invite-form");
 // Keep the existing administrator controls in Settings at all times.
 // Navigation only changes visibility; it must never return these to Minha conta.
 if(settingsAdmin&&adminList&&inviteForm&&activationPanel){
  settingsAdmin.append(adminList,activationPanel);
  activationPanel.hidden=true; // Legacy single-user activation link is no longer shown.
  // 19/12/2026: os administradores aparecem em Equipa; o convite abre numa janela a partir de «+ Novo administrador».
  const inviteDialog=$("tm-admin-invite-dialog");
  if(inviteDialog){inviteDialog.append(inviteForm);inviteForm.querySelector("[data-invite-cancel]")?.addEventListener("click",()=>inviteDialog.close());}
  else settingsAdmin.append(inviteForm);
 }
 function moveAdminControls(){/* Existing controls remain mounted in Settings. */}
 function navActive(target){
  // Navigation selected during startup must not be overridden by late data loading.
  window.tmAdminNavigationVersion=(window.tmAdminNavigationVersion||0)+1;
  const id=target?.id,accountView=id==="tm-admin-nav-account",settingsView=id==="tm-admin-nav-settings";
  moveAdminControls(settingsView);
  if(settingsPage)settingsPage.hidden=!settingsView;
  if(translationsPage)translationsPage.hidden=true;
  if($("team-report-panel"))$("team-report-panel").hidden=target?.id!=="tm-admin-nav-teams";
  if(translationsBtn){translationsBtn.classList.remove("is-active");translationsBtn.removeAttribute("aria-current");}
  if(foodLibraryPage)foodLibraryPage.hidden=target!==foodLibraryBtn;
  if(supplementLibraryPage)supplementLibraryPage.hidden=true;
  if(foodSubnav)foodSubnav.hidden=target!==foodLibraryBtn;
  if(foodLibraryBtn)foodLibraryBtn.setAttribute("aria-expanded",String(target===foodLibraryBtn));
  if(target!==foodLibraryBtn)for(const b of [foodFoodsBtn,foodPortionsBtn,foodSupplementsBtn]){if(b){b.classList.remove("is-active");b.removeAttribute("aria-current");}}
  if(plansPage)plansPage.hidden=target!==plansBtn;
  if(recipesPage)recipesPage.hidden=target!==recipesBtn;
  if(recipeLibraryPage)recipeLibraryPage.hidden=true;
  if(recipesSubnav)recipesSubnav.hidden=target!==recipesBtn;
  if(recipesBtn)recipesBtn.setAttribute("aria-expanded",String(target===recipesBtn));
  if(dishesBtn){dishesBtn.classList.toggle("is-active",target===recipesBtn);if(target===recipesBtn)dishesBtn.setAttribute("aria-current","page");else dishesBtn.removeAttribute("aria-current");}
  if(recipeLibraryBtn){recipeLibraryBtn.classList.remove("is-active");recipeLibraryBtn.removeAttribute("aria-current");}
  if(equivalentsPage)equivalentsPage.hidden=true;
  if(equivalentsBtn){equivalentsBtn.classList.remove("is-active");equivalentsBtn.removeAttribute("aria-current");}
  legacy.classList.toggle("tm-account-only",accountView);
  if(dashboardReturn)dashboardReturn.hidden=target===dash||!$("tm-players-profile").hidden;
  syncDashboardReturn();
  for(const b of document.querySelectorAll(".tm-admin-nav-link")){b.classList.toggle("is-active",b===target);if(b===target)b.setAttribute("aria-current","page");else b.removeAttribute("aria-current");}
  // Mobile: make the newly selected tab visible without changing the current page.
  if(window.matchMedia("(max-width: 830px)").matches&&target?.closest(".tm-admin-mobile-nav-track")){
   target.scrollIntoView({block:"nearest",inline:"nearest",behavior:"smooth"});
  }
 }
 const clinicalPages={assessments:$("tm-assessments-page"),forms:$("tm-forms-page")};
 const monitoringPanel=$("profile-monitoring");
 // Clinical editors have a single permanent home outside Planeamento.
 // Avaliações (02/12) tem a sua própria página (admin-assessments.js): jogadores e clientes.
 $("tm-forms-slot").append(monitoringPanel);
 let clinicalToken=0;
 function closeClinical(){
  ++clinicalToken;
  for(const page of Object.values(clinicalPages))page.hidden=true;
  // Hide the destinations, without moving their existing editor nodes.
 }
 function syncClinicalSelectors(){
  const original=$("athlete");
  for(const kind of ["forms"]){
   const select=$("tm-"+kind+"-player"),value=select.value;select.replaceChildren();
   const empty=document.createElement("option");empty.value="";empty.textContent="Selecionar jogador";select.append(empty);
   for(const option of original.options){const o=document.createElement("option");o.value=option.value;o.textContent=option.textContent;o.dataset.userId=option.dataset.userId||"";o.dataset.hasPhoto=option.dataset.hasPhoto||"false";select.append(o);}
   select.value=value&&Array.from(select.options).some(o=>o.value===value)?value:"";
   syncClinicalPicker(kind);
  }
 }
 const normalizedClinicalName=value=>String(value||"").normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLocaleLowerCase("pt-PT").trim();
 function syncClinicalPicker(kind){
  const select=$("tm-"+kind+"-player"),search=$("tm-"+kind+"-search"),avatar=$("tm-"+kind+"-avatar");
  const name=select.value?(select.selectedOptions[0]?.textContent||""):"";
  search.value=name;search.placeholder="Pesquisar cliente";avatar.textContent=name.trim().split(/\s+/).filter(Boolean).slice(0,2).map(w=>w[0]).join("").toLocaleUpperCase("pt-PT")||"—";
  const option=select.selectedOptions[0];if(option?.dataset.hasPhoto==="true"&&option.dataset.userId){const img=el("img","tm-picker-photo");img.src="/api/players/"+encodeURIComponent(option.dataset.userId)+"/photo";img.alt="";img.addEventListener("error",()=>img.remove());avatar.append(img);}
  $("tm-"+kind+"-results").hidden=true;search.setAttribute("aria-expanded","false");
 }
 function drawClinicalResults(kind){
  const select=$("tm-"+kind+"-player"),list=$("tm-"+kind+"-results"),search=$("tm-"+kind+"-search"),query=normalizedClinicalName(search.value);
  const words=query.split(/\s+/).filter(Boolean);list.replaceChildren();
  for(const option of select.options){
   if(!option.value)continue;
   if(!words.every(w=>normalizedClinicalName(option.textContent).split(/\s+/).some(part=>part.startsWith(w))))continue;
   const btn=el("button","tm-clinical-option",option.textContent);btn.type="button";btn.setAttribute("role","option");
   btn.setAttribute("aria-selected",String(option.value===select.value));
   btn.onmousedown=e=>e.preventDefault();
   btn.onclick=()=>{if(select.value!==option.value){select.value=option.value;select.dispatchEvent(new Event("change",{bubbles:true}));}syncClinicalPicker(kind);};
   list.append(btn);
  }
  if(!list.children.length)list.append(el("div","tm-clinical-empty","Nenhum jogador encontrado."));
  list.hidden=false;search.setAttribute("aria-expanded","true");
 }
 for(const kind of ["forms"]){
  const search=$("tm-"+kind+"-search");
  search.addEventListener("focus",()=>{if($("tm-"+kind+"-player").value&&search.value===$("tm-"+kind+"-player").selectedOptions[0]?.textContent)search.select();drawClinicalResults(kind);});
  search.addEventListener("input",()=>{
   if(!search.value.trim()&&$("tm-"+kind+"-player").value){
    $("tm-"+kind+"-player").value="";
    syncClinicalPicker(kind);
    $("profile-monitoring").hidden=true;
    $("tm-"+kind+"-error").textContent="";
    return;
   }
   drawClinicalResults(kind);
  });
  search.addEventListener("keydown",e=>{if(e.key==="Escape"){syncClinicalPicker(kind);}else if(e.key==="Enter"){const first=$("tm-"+kind+"-results").querySelector("button");if(first&&!$("tm-"+kind+"-results").hidden){e.preventDefault();first.click();}}});
 }
 document.addEventListener("pointerdown",e=>{for(const kind of ["forms"]){if(!e.target.closest('[data-clinical-picker="'+kind+'"]')){$("tm-"+kind+"-results").hidden=true;$("tm-"+kind+"-search").setAttribute("aria-expanded","false");}}});
 async function openClinical(kind,aid,monitoringKind,recordDate){
  if($("admin-workspace").hidden)return;
  closeClinical();const token=++clinicalToken;
  section.hidden=true;playersPage.hidden=true;legacy.hidden=true;
  const page=clinicalPages[kind],feedback=$("tm-"+kind+"-error");page.hidden=false;navActive($("tm-admin-nav-"+kind));if(feedback)feedback.textContent="";
  // On phones, position the newly opened view before async data loads.
  // Never scroll the viewport after the user may have focused its search.
  const mobileClinical=window.matchMedia("(max-width: 830px)").matches;
  if(mobileClinical&&!aid&&!recordDate)window.scrollTo({top:0,behavior:"instant"});
  if(kind==="forms"){
   // Formulários vivem agora no Planeamento (separador «Formulários» do jogador).
   page.hidden=true;
   return openPlanningForms(aid,monitoringKind,recordDate,token);
  }
  if(kind==="assessments"){
   // Avaliações: lista comum (jogadores e clientes); com jogador indicado abre a ficha dele.
   if(window.TmAssessments)await window.TmAssessments.open(aid?{athleteId:aid}:{});
   if(token===clinicalToken&&!mobileClinical)window.scrollTo({top:0,behavior:"smooth"});
   return;
  }
  if(window.tmAdminRosterReady)await window.tmAdminRosterReady;
  if(token!==clinicalToken)return;
  syncClinicalSelectors();const original=$("athlete");
  const selected=$("tm-"+kind+"-player");
  if(aid&&Array.from(original.options).some(o=>o.value===aid))selected.value=aid;
  syncClinicalPicker(kind);
  if(!selected.value){feedback.textContent="";return;}
  original.value=selected.value;
  let deepLinked=false;
  try{
   if(typeof loadModel==="function")await loadModel();
   if(token!==clinicalToken)return;
   {
    // No legacy profile switch or account fetch is needed for Formulários.
    monitoringPanel.hidden=false;
    const selectedKind=monitoringKind==="game"?"game":"weight";
    if(typeof openMonitoring==="function")await openMonitoring(selectedKind);
    if(token!==clinicalToken)return;
    if(recordDate){
     const content=$("monitoring-"+selectedKind+"-content");
     const entry=Array.from(content?.querySelectorAll("[data-monitoring-date]")||[]).find(row=>row.dataset.monitoringDate===recordDate);
     if(entry){entry.classList.add("tm-monitoring-target");entry.scrollIntoView({behavior:"smooth",block:"center"});deepLinked=true;}
    }
   }
  }catch(err){if(token===clinicalToken)feedback.textContent="Não foi possível carregar: "+err.message;}
  if(token===clinicalToken&&!deepLinked&&!mobileClinical)window.scrollTo({top:0,behavior:"smooth"});
 }
 async function openPlanningForms(aid,monitoringKind,recordDate,token){
  // Mesmo caminho que abrir o Planeamento de um jogador (openPlayers).
  section.hidden=true;playersPage.hidden=true;legacy.hidden=false;
  navActive($("tm-admin-nav-planning")||$("tm-admin-nav-forms"));
  if(typeof ensurePlanningOnlyView==="function")ensurePlanningOnlyView();
  if(window.tmAdminRosterReady)await window.tmAdminRosterReady;
  if(token!==clinicalToken)return;
  const original=$("athlete");
  if(aid&&original&&Array.from(original.options).some(o=>o.value===aid))original.value=aid;
  if(typeof window.tmEnsureAdminPlanning==="function")await window.tmEnsureAdminPlanning();
  if(token!==clinicalToken)return;
  if(monitoringKind){for(const k of ["weight","game"])$("monitoring-"+k+"-button")?.setAttribute("aria-pressed",String(k===(monitoringKind==="game"?"game":"weight")));}
  if(typeof showBackofficeView==="function")await showBackofficeView("forms");
  if(recordDate){
   const kind=monitoringKind==="game"?"game":"weight";
   if(typeof openMonitoring==="function")await openMonitoring(kind);
   const entry=Array.from($("monitoring-"+kind+"-content")?.querySelectorAll("[data-monitoring-date]")||[]).find(row=>row.dataset.monitoringDate===recordDate);
   if(entry){entry.classList.add("tm-monitoring-target");entry.scrollIntoView({behavior:"smooth",block:"center"});}
  }
 }
 $("tm-admin-nav-assessments").addEventListener("click",()=>openClinical("assessments"));
 $("tm-admin-nav-forms").addEventListener("click",()=>openClinical("forms"));
 // 09/12/2026: Formulários vivem no Planeamento; a entrada própria sai da barra (o link /?nav=forms continua a funcionar).
 $("tm-admin-nav-forms").hidden=true;
 $("tm-forms-player").addEventListener("change",e=>{const aid=e.target.value;if(aid){openClinical("forms",aid);}});
 window.tmOpenAdminAssessments=aid=>openClinical("assessments",aid);
 window.tmOpenAdminForms=aid=>openClinical("forms",aid);
 function openDashboard(){closeClinical();if($("admin-workspace").hidden)return;legacy.hidden=true;playersPage.hidden=true;section.hidden=false;navActive(dash);load().catch(err=>showError(err));window.tmDashboardAgendaRefresh?.();window.scrollTo({top:0,behavior:"smooth"});}
 window.tmOpenAdminDashboard=openDashboard;
 const teamsBtn=document.createElement("button");teamsBtn.type="button";teamsBtn.id="tm-admin-nav-teams";teamsBtn.className="tm-admin-nav-link";
 const icon=document.createElement("span");icon.className="tm-admin-nav-icon";icon.setAttribute("aria-hidden","true");
 icon.innerHTML="<svg class=\"tm-admin-side-icon\" data-hugeicons=\"UserGroup03Icon\" aria-hidden=\"true\" width=\"20\" height=\"20\" viewBox=\"0 0 24 24\" fill=\"none\" xmlns=\"http://www.w3.org/2000/svg\">\n<path d=\"M18.0003 21C18.0003 19.0567 18.0003 18.085 17.6949 17.3226C17.374 16.5211 16.8218 15.8695 16.1306 15.4764C15.4731 15.1025 14.5003 15 12.92 15.0044L11.0799 15C9.50027 15 8.5465 15.0916 7.89721 15.4525C7.18422 15.8489 6.62044 16.5129 6.29586 17.3386C6.00028 18.0906 6.00028 19.0604 6.00027 21\" stroke=\"currentColor\" stroke-width=\"1.5\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/>\n<path d=\"M7.00027 12C5.33783 12.0611 4.50661 12.0916 3.86749 12.4525C3.16567 12.8489 2.61072 13.5129 2.29123 14.3386C2.00028 15.0906 2.00028 16.0604 2.00027 18\" stroke=\"currentColor\" stroke-width=\"1.5\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/>\n<path d=\"M17.0003 12C18.6755 12.0655 19.513 12.0982 20.1602 12.4724C20.8404 12.8657 21.3839 13.5179 21.6998 14.3199C22.0003 15.0829 22.0003 16.0553 22.0003 18\" stroke=\"currentColor\" stroke-width=\"1.5\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/>\n<path d=\"M15.0003 9C15.0003 10.6569 13.6571 12 12.0003 12C10.3434 12 9.00027 10.6569 9.00027 9C9.00027 7.34315 10.3434 6 12.0003 6C13.6571 6 15.0003 7.34315 15.0003 9Z\" stroke=\"currentColor\" stroke-width=\"1.5\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/>\n<path d=\"M10.0003 3.76389C9.46952 3.28885 8.76863 3 8.00027 3C6.34342 3 5.00027 4.34315 5.00027 6C5.00027 7.04349 5.53303 7.96254 6.34138 8.5\" stroke=\"currentColor\" stroke-width=\"1.5\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/>\n<path d=\"M14.002 3.76365C14.5328 3.28861 15.2337 2.99976 16.002 2.99976C17.6589 2.99976 19.002 4.3429 19.002 5.99976C19.002 7.04324 18.4693 7.9623 17.6609 8.49976\" stroke=\"currentColor\" stroke-width=\"1.5\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/>\n</svg>";teamsBtn.append(icon,el("span","","Equipas"));
 $("tm-admin-nav-forms").after(teamsBtn);
 teamsBtn.addEventListener("click",()=>{closeClinical();section.hidden=true;playersPage.hidden=true;legacy.hidden=true;navActive(teamsBtn);window.tmOpenTeamReports?.();});
 window.tmOpenTeamClient=async aid=>{closeClinical();section.hidden=true;playersPage.hidden=true;legacy.hidden=true;navActive(teamsBtn);await window.tmOpenTeamReports?.(aid);};

 // 03/12: na ficha de uma avaliação, a seta volta a «Todas as avaliações» (antes do regresso ao início).
 dashboardReturnButton.addEventListener("click",e=>{
  if(!planDetailVisible()&&window.TmAssessments?.inPerson?.()){e.stopImmediatePropagation();window.TmAssessments.backToList();}
 });
 dashboardReturnButton.addEventListener("click",()=>{
  if(planDetailVisible()){
   window.tmReturnToPlanLibrary?.();
   return;
  }
  openDashboard();
 });
 $("tm-admin-brand-home").addEventListener("click",openDashboard);
function ensurePlanningOnlyView(){
 // Clinical and personal panels are mounted in dedicated sidebar areas, not Planeamento.
 if(typeof backofficeView!=="undefined"&&(backofficeView==="profile"||backofficeView==="assessments")&&typeof showBackofficeView==="function"){
  showBackofficeView("calendar");
 }
}
 async function openPlayers(aid,day,monitoringKind){
  if(monitoringKind)return openClinical("forms",aid,monitoringKind,day);
  closeClinical();
 section.hidden=true;playersPage.hidden=true;legacy.hidden=false;navActive(planningBtn);
  ensurePlanningOnlyView();
 try{
  if(window.tmAdminRosterReady)await window.tmAdminRosterReady;
  if(aid&&$("athlete")){
   const choice=$("athlete");
   // Planeamento lista só acompanhamentos; um cliente aberto de outro sítio entra na lista na mesma.
   if(![...choice.options].some(o=>o.value===aid)&&typeof loadAthletes==="function")await loadAthletes(aid,false);
   if([...choice.options].some(o=>o.value===aid))choice.value=aid;
  }
  if(typeof window.tmEnsureAdminPlanning==="function")await window.tmEnsureAdminPlanning();
  if(day){
   const d=new Date(day+"T12:00:00Z");
   if(typeof calendarMonth!=="undefined")calendarMonth=new Date(d.getUTCFullYear(),d.getUTCMonth(),1);
   if(typeof selectedCalendarDay!=="undefined")selectedCalendarDay=day;
   if(typeof showBackofficeView==="function")await showBackofficeView("calendar");
   const preview=$("day-preview");
   if(preview&&!preview.hidden&&preview.querySelector(".day-meals")){
    preview.scrollIntoView({behavior:"smooth",block:"center"});
    return;
   }
   const calendar=$("calendar-section");
   if(calendar)calendar.scrollIntoView({behavior:"smooth",block:"start"});
   return;
  }
 }catch(err){if(typeof status==="function")status("Não foi possível abrir o jogador: "+err.message,"warn");}
 window.scrollTo({top:0,behavior:"smooth"});
 }
 dash.addEventListener("click",openDashboard);
 playersBtn.addEventListener("click",openPlayersList);
 function openPlanning(){
  if($("admin-workspace").hidden)return;
  closeClinical();
  // Return from all three library destinations to the permanent planning panel.
  if(foodLibraryPage)foodLibraryPage.hidden=true;
  if(supplementLibraryPage)supplementLibraryPage.hidden=true;
  if(plansPage)plansPage.hidden=true;
  if(recipesPage)recipesPage.hidden=true;
  if(recipeLibraryPage)recipeLibraryPage.hidden=true;
  section.hidden=true;
  playersPage.hidden=true;
  legacy.hidden=false;
  navActive(planningBtn);
  // Keep the current planning tab, but recover a valid tab after leaving a library.
  const current=typeof backofficeView==="string"?backofficeView:"calendar";
  if(typeof showBackofficeView==="function"){
   const view=["calendar","plans","supplements","matrix","menus","player-preview","forms"].includes(current)?current:"calendar";
   Promise.resolve(showBackofficeView(view)).catch(err=>{if(typeof status==="function")status("Não foi possível apresentar o Planeamento: "+err.message,"warn");});
  }
  ensurePlanningOnlyView();
  if(typeof window.tmEnsureAdminPlanning==="function")window.tmEnsureAdminPlanning().catch(err=>{if(typeof status==="function")status("Não foi possível carregar o Planeamento: "+err.message,"warn");});
  $("admin-account-panel").hidden=true;
  $("admin-account-toggle").setAttribute("aria-expanded","false");
  window.scrollTo({top:0,behavior:"smooth"});
 }
 planningBtn.addEventListener("click",openPlanning);
 window.tmOpenAdminPlanning=openPlanning;
 function openMenusRecipes(){
  if($("admin-workspace").hidden)return;
  closeClinical();section.hidden=true;playersPage.hidden=true;legacy.hidden=true;
  navActive(foodLibraryBtn);
  if(foodLibraryPage)foodLibraryPage.hidden=true;
  if(recipesPage)recipesPage.hidden=false;
  for(const btn of [foodFoodsBtn,foodPortionsBtn,foodSupplementsBtn,recipeLibraryBtn])if(btn){btn.classList.remove("is-active");btn.removeAttribute("aria-current");}
  if(dishesBtn){dishesBtn.classList.add("is-active");dishesBtn.setAttribute("aria-current","page");}
  if(recipeLibraryPage)recipeLibraryPage.hidden=true;
  const feedback=$("dish-catalog-feedback");
  if(typeof window.tmLoadDishLibrary==="function"){
   window.tmLoadDishLibrary().catch(err=>{if(feedback&&recipesPage&&!recipesPage.hidden)feedback.textContent="Não foi possível carregar a biblioteca: "+err.message;});
  }
  window.scrollTo({top:0,behavior:"smooth"});
 }
 if(dishesBtn)dishesBtn.addEventListener("click",openMenusRecipes);
 window.tmOpenAdminMenusRecipes=openMenusRecipes;
 function openRecipeLibrary(){
  if($("admin-workspace").hidden)return;
  closeClinical();section.hidden=true;playersPage.hidden=true;legacy.hidden=true;
  navActive(foodLibraryBtn);
  if(foodLibraryPage)foodLibraryPage.hidden=true;
  recipesPage.hidden=true;
  recipeLibraryPage.hidden=false;
  for(const btn of [foodFoodsBtn,foodPortionsBtn,foodSupplementsBtn,dishesBtn])if(btn){btn.classList.remove("is-active");btn.removeAttribute("aria-current");}
  recipeLibraryBtn.classList.add("is-active");recipeLibraryBtn.setAttribute("aria-current","page");
  const loadPromise=typeof window.tmLoadRecipeLibrary==="function"?window.tmLoadRecipeLibrary():Promise.resolve();
  window.scrollTo({top:0,behavior:"smooth"});
  return loadPromise;
 }
 if(recipeLibraryBtn)recipeLibraryBtn.addEventListener("click",openRecipeLibrary);
 window.tmOpenAdminRecipeLibrary=openRecipeLibrary;
 function openFoodLibrary(which="foods"){
  if($("admin-workspace").hidden)return;
  const selected=which==="portions"?"portions":which==="supplements"?"supplements":"foods";
  closeClinical();section.hidden=true;playersPage.hidden=true;legacy.hidden=true;
  navActive(foodLibraryBtn);
  if(foodLibraryPage)foodLibraryPage.hidden=selected==="supplements";
  if(supplementLibraryPage)supplementLibraryPage.hidden=selected!=="supplements";
  for(const [b,active] of [[foodFoodsBtn,selected==="foods"],[foodPortionsBtn,selected==="portions"],[foodSupplementsBtn,selected==="supplements"],[dishesBtn,false],[recipeLibraryBtn,false]]){
   if(!b)continue;b.classList.toggle("is-active",active);
   if(active)b.setAttribute("aria-current","page");else b.removeAttribute("aria-current");
  }
  if(selected!=="supplements")window.tmShowAdminFoodLibrarySection?.(selected);
  if(selected==="supplements"&&typeof window.tmLoadSupplementLibrary==="function")window.tmLoadSupplementLibrary().catch(err=>{const feedback=$("supp-lib-feedback");if(feedback)feedback.textContent="Não foi possível carregar os suplementos: "+err.message;});
  if(selected==="foods"&&typeof window.tmEnsureAdminFoodLibrary==="function"){
   window.tmEnsureAdminFoodLibrary().catch(err=>{
    const feedback=foodLibraryPage?.querySelector("#feedback");
    if(feedback)feedback.textContent="Não foi possível carregar a Biblioteca Alimentar: "+err.message;
   });
  }
  window.scrollTo({top:0,behavior:"smooth"});
 }
 if(foodLibraryBtn)foodLibraryBtn.addEventListener("click",()=>openFoodLibrary("foods"));
 if(foodFoodsBtn)foodFoodsBtn.addEventListener("click",()=>openFoodLibrary("foods"));
 if(foodPortionsBtn)foodPortionsBtn.addEventListener("click",()=>openFoodLibrary("portions"));
 if(foodSupplementsBtn)foodSupplementsBtn.addEventListener("click",()=>openFoodLibrary("supplements"));
 window.tmOpenAdminFoodLibrary=openFoodLibrary;
 // Biblioteca › Equivalentes (02/01/2027).
 function openEquivalents(){
  if($("admin-workspace").hidden||!equivalentsPage)return;
  closeClinical();section.hidden=true;playersPage.hidden=true;legacy.hidden=true;
  navActive(foodLibraryBtn);
  if(foodLibraryPage)foodLibraryPage.hidden=true;
  if(recipesPage)recipesPage.hidden=true;
  if(recipeLibraryPage)recipeLibraryPage.hidden=true;
  equivalentsPage.hidden=false;
  for(const btn of [foodFoodsBtn,foodPortionsBtn,foodSupplementsBtn,dishesBtn,recipeLibraryBtn])if(btn){btn.classList.remove("is-active");btn.removeAttribute("aria-current");}
  if(equivalentsBtn){equivalentsBtn.classList.add("is-active");equivalentsBtn.setAttribute("aria-current","page");}
  window.tmLoadEquivalents?.();
  window.scrollTo({top:0,behavior:"smooth"});
 }
 if(equivalentsBtn)equivalentsBtn.addEventListener("click",openEquivalents);
 window.tmOpenAdminEquivalents=openEquivalents;
 let translationsAssetLoad=null;
 const loadTranslationsAssets=()=>{
  if(translationsAssetLoad)return translationsAssetLoad;
  const load=(element)=>new Promise((resolve,reject)=>{
   element.addEventListener("load",resolve,{once:true});
   element.addEventListener("error",()=>reject(Error("recurso de traduções indisponível")),{once:true});
   document.head.append(element);
  });
  // 28/12/2026: CSS e scripts descarregam em paralelo (async=false mantém a ordem de execução).
  translationsAssetLoad=(async()=>{
   const css=document.createElement("link");css.rel="stylesheet";
   css.href="/admin-translations-embedded.css?v=35";
   const scripts=["/admin-translations.js?v=25","/admin-translations-plans.js?v=20"].map(src=>{
    const script=document.createElement("script");script.src=src;script.async=false;return script;
   });
   await Promise.all([css,...scripts].map(load));
   loadAutoTranslationAssets();
  })().catch(err=>{translationsAssetLoad=null;throw err;});
  return translationsAssetLoad;
 };
 // 30/12/2026: idiomas ativos e tradução automática (Traduções e Definições › Idiomas).
 // Rota só de administrador e atrás do mesmo interruptor do módulo; sem ele, nada aparece.
 let autoAssetLoad=null;
 function loadAutoTranslationAssets(){
  if(autoAssetLoad)return autoAssetLoad;
  const css=document.createElement("link");css.rel="stylesheet";css.href="/admin-i18n-auto.css?v=4";
  const script=document.createElement("script");script.src="/admin-i18n-auto.js?v=6";script.async=false;
  autoAssetLoad=Promise.all([css,script].map(element=>new Promise(resolve=>{
   element.addEventListener("load",resolve,{once:true});
   element.addEventListener("error",()=>{element.remove();resolve();},{once:true});
   document.head.append(element);
  })));
  return autoAssetLoad;
 }
 if(settingsPage){
  const settingsAuto=()=>{if(!settingsPage.hidden)loadAutoTranslationAssets();};
  new MutationObserver(settingsAuto).observe(settingsPage,{attributes:true,attributeFilter:["hidden"]});
  settingsAuto();
 }
 async function openTranslations(kind){
  if($("admin-workspace").hidden||!translationsPage)return;
  closeClinical();section.hidden=true;playersPage.hidden=true;legacy.hidden=true;
  // Traduções is a first-level Admin destination, not a Biblioteca subsection.
  // navActive alone clears any active library submenu and drives mobile selection.
  navActive(translationsBtn);
  if(foodLibraryPage)foodLibraryPage.hidden=true;
  if(supplementLibraryPage)supplementLibraryPage.hidden=true;
  if(recipesPage)recipesPage.hidden=true;
  if(recipeLibraryPage)recipeLibraryPage.hidden=true;
  translationsPage.hidden=false;
  window.scrollTo({top:0,behavior:"smooth"});
  try{
   await loadTranslationsAssets();
   if(translationsPage.hidden)return;
   window.dispatchEvent(new CustomEvent("mile:translations-open",{detail:{kind}}));
  }catch(error){
   const feedback=$("i18n-feedback");
   if(feedback){feedback.textContent="Não foi possível abrir as traduções. Confirma a sessão e a ativação do módulo.";feedback.dataset.error="1";}
  }
 }
 if(translationsBtn)translationsBtn.addEventListener("click",()=>openTranslations());
 window.tmOpenAdminTranslations=openTranslations;
 window.tmOpenPlanTranslationReview=async draftId=>{
   await loadTranslationsAssets();
   if(window.tmCurrentPlanTranslationDraft?.()!==draftId)return;
   return window.tmI18nPlans.openDraft(draftId);
 };
 function openPlans(){
  if($("admin-workspace").hidden)return;
  closeClinical();section.hidden=true;playersPage.hidden=true;legacy.hidden=true;
  navActive(plansBtn);
  if(plansPage)plansPage.hidden=false;
  if(typeof window.tmEnsureAdminPlans==="function")window.tmEnsureAdminPlans().catch(err=>{
   const feedback=plansPage?.querySelector("#tm-plan-status");
   if(feedback)feedback.textContent="Não foi possível carregar Planos: "+err.message;
  });
  window.scrollTo({top:0,behavior:"smooth"});
 }
 if(plansBtn)plansBtn.addEventListener("click",openPlans);
 window.tmOpenAdminPlans=openPlans;
 document.addEventListener("click",event=>{
  if(!plansPage||plansPage.hidden)return;
  const destination=event.target.closest(".tm-admin-sidebar .tm-admin-nav-link, #tm-admin-brand-home, #tm-dashboard-return-button, #admin-signout");
  if(!destination||destination===plansBtn)return;
  // The contextual top Back action returns within Planos, not to Dashboard.
  // It performs its own unsaved-changes check; do not double-confirm here.
  if(destination===dashboardReturnButton&&planDetailVisible())return;
  if(typeof window.tmPlanCanLeave==="function"&&!window.tmPlanCanLeave()){
   event.preventDefault();event.stopImmediatePropagation();
  }
 },true);
 const syncPlansTheme=()=>{if(plansPage)plansPage.dataset.adminTheme=document.documentElement.dataset.adminTheme==="light"?"light":"dark"};
 syncPlansTheme();
 if(plansPage)new MutationObserver(syncPlansTheme).observe(document.documentElement,{attributes:true,attributeFilter:["data-admin-theme"]});
 const chooseSettings=$("tm-admin-nav-settings");if(chooseSettings)chooseSettings.addEventListener("click",()=>{closeClinical();section.hidden=true;playersPage.hidden=true;legacy.hidden=true;navActive(chooseSettings);if(typeof loadAdminAccounts==="function")loadAdminAccounts().catch(()=>{});});
 const chooseAccount=$("tm-admin-nav-account");if(chooseAccount)chooseAccount.addEventListener("click",()=>{closeClinical();section.hidden=true;playersPage.hidden=true;legacy.hidden=false;navActive(chooseAccount);});
 let playerProfile=null,playerProfileEditing=false,profileLoadToken=0,playerAccess=null,playerDetails=null,playerPhotoData=null,playerAccessReady=false;
 const accessToggle=$("tm-players-access-toggle"),accessFeedback=$("tm-players-access-feedback");
 function paintPlayerAccess(){
  accessToggle.hidden=!playerAccess;
  $("tm-players-enter-app").hidden=!(playerAccess?.active&&playerDetails?.user_id);
  $("tm-players-password-toggle").hidden=!playerAccess;
  if(playerAccess){accessToggle.querySelector(".tm-access-action-text").textContent=playerAccess.active?"Bloquear acesso":"Reativar acesso";accessToggle.classList.toggle("is-unblocking",!playerAccess.active);}
  window.tmProfileLayout?.(profileState());
 }
 async function loadPlayerAccess(aid,token){
  accessFeedback.textContent="";accessToggle.hidden=true;$("tm-players-enter-app").hidden=true;$("tm-players-password-toggle").hidden=true;resetPasswordForm();playerAccess=null;
  try{
   const data=await request("/api/v2/athletes/"+encodeURIComponent(aid)+"/access");
   if(token!==profileLoadToken||profilePanel.hidden)return;
   playerAccess=data.access;playerAccessReady=true;paintPlayerAccess();
  }catch(e){if(token===profileLoadToken&&!profilePanel.hidden){accessFeedback.textContent="Não foi possível consultar o acesso: "+e.message;playerAccessReady=true;window.tmProfileLayout?.(profileState());}}
 }
 accessToggle.addEventListener("click",async()=>{
  if(!playerProfile||!playerAccess)return;
  const athleteId=playerProfile.id,accessId=playerAccess.id,active=!Boolean(playerAccess.active);
  if(!window.confirm((active?"Reativar":"Bloquear")+" o acesso de "+playerProfile.name+" à App do Jogador?"+(active?"":" As sessões ativas serão terminadas.")))return;
  const token=profileLoadToken;accessToggle.disabled=true;accessFeedback.textContent="";
  try{
   const data=await request("/api/v2/athletes/"+encodeURIComponent(athleteId)+"/access",{method:"PUT",body:JSON.stringify({active})});
   if(token!==profileLoadToken||playerProfile?.id!==athleteId||playerAccess?.id!==accessId)return;
   playerAccess=data.access;paintPlayerAccess();accessFeedback.textContent=active?"Acesso reativado.":"Acesso bloqueado; sessões terminadas.";
   loadPlayers().catch(()=>{});
  }catch(e){if(token===profileLoadToken)accessFeedback.textContent="Não foi possível alterar o acesso: "+e.message;}
  finally{accessToggle.disabled=false;}
 });

 const passwordForm=$("tm-players-password-form");
 $("tm-players-password-toggle").addEventListener("click",()=>{passwordForm.hidden=!passwordForm.hidden;if(!passwordForm.hidden)$("tm-players-password-new").focus();});
 function resetPasswordForm(){passwordForm.reset();passwordForm.hidden=true;for(const button of passwordForm.querySelectorAll(".tm-access-visibility-toggle")){const input=$(button.dataset.passwordTarget);input.type="password";button.setAttribute("aria-pressed","false");button.setAttribute("aria-label","Mostrar "+button.dataset.passwordLabel);}}
  $("tm-players-password-cancel").addEventListener("click",resetPasswordForm);
  for(const button of passwordForm.querySelectorAll(".tm-access-visibility-toggle"))button.addEventListener("click",()=>{const input=$(button.dataset.passwordTarget),visible=input.type==="password";input.type=visible?"text":"password";button.setAttribute("aria-pressed",String(visible));button.setAttribute("aria-label",(visible?"Ocultar ":"Mostrar ")+button.dataset.passwordLabel);});
 passwordForm.addEventListener("submit",async e=>{
  e.preventDefault();if(!playerProfile||!playerAccess)return;
  const pwd=$("tm-players-password-new").value,confirmPwd=$("tm-players-password-confirm").value;
  if(pwd.length<12||pwd.length>256||pwd!==confirmPwd){accessFeedback.textContent="Confirma uma palavra-passe igual, com 12 a 256 caracteres.";return;}
  if(!window.confirm("Alterar a palavra-passe de "+playerProfile.name+"? Todas as sessões existentes serão terminadas."))return;
  const aid=playerProfile.id,token=profileLoadToken,btn=$("tm-players-password-save");btn.disabled=true;accessFeedback.textContent="";
  try{await request("/api/v2/athletes/"+encodeURIComponent(aid)+"/password-reset",{method:"POST",body:JSON.stringify({password:pwd})});
   if(token!==profileLoadToken||playerProfile?.id!==aid)return;
   resetPasswordForm();accessFeedback.textContent="Palavra-passe alterada; sessões anteriores terminadas.";
  }catch(err){if(token===profileLoadToken)accessFeedback.textContent="Não foi possível alterar: "+err.message;}
  finally{btn.disabled=false;}
 });
 async function enterPlayerApp(uid,button,feedback){
  if(!uid)return;
  const tab=window.open("about:blank","_blank");
  if(!tab){feedback.textContent="Permite pop-ups deste site para abrir a app do jogador.";return;}
  tab.document.title="The Mile · Acesso de visualização";
  tab.document.body.textContent="A preparar acesso de visualização…";
  button.disabled=true;
  try{
   const response=await request("/api/admin/player-preview",{
    method:"POST",body:JSON.stringify({user_id:uid})
   });
   const url=new URL(response.url);
   if(url.origin!=="https://app.themile.pt"||url.pathname!=="/preview-entry")throw Error("Destino inesperado.");
   tab.location.replace(url.href);
   feedback.textContent="";
  }catch(err){
   tab.close();
   feedback.textContent="Não foi possível abrir a app do jogador: "+err.message;
  }finally{button.disabled=false;}
 }
 $("tm-players-enter-app").addEventListener("click",()=>{
  if(!playerAccess?.active||!playerDetails?.user_id)return;
  enterPlayerApp(playerDetails.user_id,$("tm-players-enter-app"),accessFeedback);
 });
 $("tm-players-archive").addEventListener("click",async()=>{
  if(!playerProfile)return;const aid=playerProfile.id,name=playerProfile.name,token=profileLoadToken;
  if(!window.confirm("Arquivar "+name+"? Vai desaparecer das listas e perder acesso à App. Os seus dados serão preservados."))return;
  if(window.prompt("Para confirmar, escreve ARQUIVAR:")!=="ARQUIVAR")return;
  const btn=$("tm-players-archive");btn.disabled=true;
  try{await request("/api/v2/athletes/"+encodeURIComponent(aid)+"/archive",{method:"POST",body:JSON.stringify({confirmation:"ARQUIVAR"})});
   if(token!==profileLoadToken||playerProfile?.id!==aid)return;
   closePlayerProfile();await loadPlayers();await loadArchivedPlayers();
  }catch(err){if(token===profileLoadToken)$("tm-players-profile-feedback").textContent="Não foi possível arquivar: "+err.message;}
  finally{btn.disabled=false;}
 });
 async function loadArchivedPlayers(){
  const list=$("tm-players-archived-list");list.replaceChildren();
  const response=await request("/api/v2/admin/archived-players");
  if(!response.players?.length){list.append(el("p","hint","Sem jogadores arquivados."));return;}
  for(const player of response.players){
   const row=el("div","tm-archived-row"),button=el("button","tm-players-control","Restaurar");button.type="button";
   row.append(el("span","",player.name),button);
   button.addEventListener("click",async()=>{
    if(!window.confirm("Restaurar "+player.name+"? O acesso ficará bloqueado até ser reativado."))return;
    button.disabled=true;
    try{await request("/api/v2/athletes/"+encodeURIComponent(player.id)+"/restore",{method:"POST",body:"{}"});
     await Promise.all([loadPlayers(),loadArchivedPlayers()]);
     $("tm-players-archived-feedback").textContent="Jogador restaurado. Acesso à App ainda bloqueado.";
    }catch(err){$("tm-players-archived-feedback").textContent="Erro: "+err.message;}
    finally{button.disabled=false;}
   });list.append(row);
  }
 }
 $("tm-players-archived-box").addEventListener("toggle",event=>{
  if(event.target.open)loadArchivedPlayers().catch(err=>{$("tm-players-archived-feedback").textContent=err.message;});
 });
 const profilePanel=$("tm-players-profile"),playersTable=playersPage.querySelector(".tm-players-panel:not(#tm-players-profile)"),profileNav=$("tm-players-profile-nav"),playersHeader=playersPage.querySelector(".tm-players-heading-minimal");
 // Etnia: entra nas equações de Evans e de Lee (Avaliações).
 const ETHNICITY_LABELS={none:"Caucasiana/outra",african:"Afrodescendente",asian:"Asiática"};
 const profileFields=[["Nome","name","text"],["Sexo","sex","sex"],["Etnia (cálculos das avaliações)","ethnicity","ethnicity"],["Peso inicial (kg)","weight_kg","number"],["Altura inicial (cm)","height_cm","number"],["Posição em campo","field_position","position"],["Ponto braço (cm)","arm_point","number"],["Ponto coxa (cm)","thigh_point","number"],["Data de nascimento","birth_date","date"],["Plano de acompanhamento","followup_plan","followup"],["Data de renovação do acompanhamento","followup_renewal_date","date"],["Notas internas","profile_notes","textarea"]];
 let loadingPhotoPreviewSeq=0,stagedLoadingPhoto=null,playerLoadingPhotoEditing=false;
 function updateLoadingPhotoSaveState(){
  const button=$("tm-player-loading-photo-save");
  button.disabled=!stagedLoadingPhoto;
  button.classList.remove("is-saved");
  button.textContent="Guardar imagem";
 }
 function temporaryLoadingPhotoMessage(message){
  const feedback=$("tm-player-loading-photo-feedback"),token=profileLoadToken;
  feedback.textContent=message;
  window.setTimeout(()=>{if(token===profileLoadToken&&feedback.textContent===message)feedback.textContent="";},4000);
 }
 function refreshPlayerLoadingPhoto(){
  const seq=++loadingPhotoPreviewSeq,uid=playerDetails?.user_id;
  const box=$("tm-player-loading-photo-preview"),remove=$("tm-player-loading-photo-delete"),input=$("tm-player-loading-photo-input"),feedback=$("tm-player-loading-photo-feedback");
  stagedLoadingPhoto=null;updateLoadingPhotoSaveState();
  $("tm-player-loading-photo-edit").hidden=playerLoadingPhotoEditing||!uid;
  $("tm-player-loading-photo-actions").hidden=!playerLoadingPhotoEditing;
  box.replaceChildren();remove.hidden=true;input.disabled=!uid;
  if(!uid){box.append(el("span","","Este jogador ainda não tem conta associada."));feedback.textContent="";return;}
  box.append(el("span","","A verificar fotografia…"));
  // The image must load eagerly while detached; a detached lazy image never fires onload.
  const image=el("img");image.alt="Fotografia de carregamento";image.loading="eager";image.decoding="async";
  image.onload=()=>{
   if(seq!==loadingPhotoPreviewSeq||playerDetails?.user_id!==uid)return;
   box.replaceChildren(image);remove.hidden=false;
   updateLoadingPhotoSaveState();
  };
  image.onerror=()=>{
   if(seq!==loadingPhotoPreviewSeq||playerDetails?.user_id!==uid)return;
   box.replaceChildren(el("span","","Sem fotografia de carregamento"));remove.hidden=true;
   updateLoadingPhotoSaveState();
  };
  image.src="/api/players/"+encodeURIComponent(uid)+"/loading-photo?v="+Date.now();
 }
 async function resizePlayerLoadingPhoto(file){
  if(!["image/jpeg","image/png","image/webp"].includes(file.type))throw Error("Escolhe uma imagem JPG, PNG ou WebP.");
  if(file.size>15*1024*1024)throw Error("A fotografia original deve ter até 15 MB.");
  // Already optimized WebP files (including the supplied Dalot photo) must not
  // be re-encoded: some browsers can display WebP but cannot export WebP from canvas.
  if(file.type==="image/webp"&&file.size<=3*1024*1024){
   return await new Promise((resolve,reject)=>{
    const reader=new FileReader();
    reader.onload=()=>resolve(String(reader.result||""));
    reader.onerror=()=>reject(Error("Não foi possível ler a fotografia."));
    reader.readAsDataURL(file);
   });
  }
  const picture=await new Promise((resolve,reject)=>{
   const img=new Image(),url=URL.createObjectURL(file);
   img.onload=()=>{URL.revokeObjectURL(url);resolve(img);};
   img.onerror=()=>{URL.revokeObjectURL(url);reject(Error("Não foi possível ler a fotografia."));};
   img.src=url;
  });
  const canvas=document.createElement("canvas");canvas.width=900;canvas.height=1600;
  const ctx=canvas.getContext("2d");if(!ctx)throw Error("Não foi possível otimizar a fotografia.");
  const scale=Math.max(900/picture.naturalWidth,1600/picture.naturalHeight);
  const width=picture.naturalWidth*scale,height=picture.naturalHeight*scale;
  ctx.drawImage(picture,(900-width)/2,(1600-height)/2,width,height);
  let data=canvas.toDataURL("image/webp",.79);
  // JPEG fallback is supported by the private endpoint and all target browsers.
  if(!data.startsWith("data:image/webp;"))data=canvas.toDataURL("image/jpeg",.77);
  if(!data.startsWith("data:image/webp;")&&!data.startsWith("data:image/jpeg;"))throw Error("Não foi possível otimizar a fotografia neste navegador.");
  if(data.length>4*1024*1024)throw Error("A imagem otimizada é demasiado grande.");
  return data;
 }
 $("tm-player-loading-photo-edit").addEventListener("click",()=>{
  if(!playerDetails?.user_id)return;
  playerLoadingPhotoEditing=true;
  $("tm-player-loading-photo-edit").hidden=true;
  $("tm-player-loading-photo-actions").hidden=false;
 });
 $("tm-player-loading-photo-cancel").addEventListener("click",()=>{
  playerLoadingPhotoEditing=false;
  $("tm-player-loading-photo-feedback").textContent="";
  refreshPlayerLoadingPhoto();
 });
 $("tm-player-loading-photo-input").addEventListener("change",async event=>{
  const file=event.target.files?.[0];if(!file)return;
  const uid=playerDetails?.user_id,token=profileLoadToken,feedback=$("tm-player-loading-photo-feedback");
  event.target.disabled=true;feedback.textContent="A preparar imagem…";
  try{
   if(!uid)throw Error("O jogador ainda não tem uma conta associada.");
   const photo=await resizePlayerLoadingPhoto(file);
   if(profileLoadToken!==token||playerDetails?.user_id!==uid)return;
   stagedLoadingPhoto={uid,photo};
   const preview=$("tm-player-loading-photo-preview");
   const image=el("img");image.alt="Imagem App selecionada";image.src=photo;
   preview.replaceChildren(image);
   $("tm-player-loading-photo-delete").hidden=true;
   feedback.textContent="";
   updateLoadingPhotoSaveState(false);
  }catch(e){if(profileLoadToken===token)feedback.textContent="Não foi possível preparar: "+e.message;}
  finally{event.target.value="";event.target.disabled=!playerDetails?.user_id;}
 });
 $("tm-player-loading-photo-save").addEventListener("click",async()=>{
  const selected=stagedLoadingPhoto,token=profileLoadToken,feedback=$("tm-player-loading-photo-feedback");
  if(!selected||selected.uid!==playerDetails?.user_id)return;
  const button=$("tm-player-loading-photo-save");
  button.disabled=true;feedback.textContent="A guardar imagem…";
  try{
   await request("/api/players/"+encodeURIComponent(selected.uid)+"/loading-photo",{method:"PUT",body:JSON.stringify({photo:selected.photo})});
   if(profileLoadToken===token&&playerDetails?.user_id===selected.uid){
    playerLoadingPhotoEditing=false;refreshPlayerLoadingPhoto();
    temporaryLoadingPhotoMessage("Imagem guardada.");
   }
  }catch(e){
   if(profileLoadToken===token){feedback.textContent="Não foi possível guardar: "+e.message;button.disabled=false;}
  }
 });
 $("tm-player-loading-photo-delete").addEventListener("click",async()=>{
  const uid=playerDetails?.user_id,token=profileLoadToken,feedback=$("tm-player-loading-photo-feedback");
  if(!uid||!window.confirm("Remover a Imagem App deste jogador?"))return;
  const button=$("tm-player-loading-photo-delete");button.disabled=true;feedback.textContent="A eliminar…";
  try{await request("/api/players/"+encodeURIComponent(uid)+"/loading-photo",{method:"DELETE"});if(token===profileLoadToken&&playerDetails?.user_id===uid){playerLoadingPhotoEditing=false;refreshPlayerLoadingPhoto();temporaryLoadingPhotoMessage("Imagem removida.");}}
  catch(e){if(token===profileLoadToken)feedback.textContent="Erro: "+e.message;}
  finally{button.disabled=false;}
 });
 function mountCareTeam(slot,athleteId,token){
  if(!athleteId)return;
  const section=el("section","tm-player-language-default tm-player-care-team");
  const heading=el("div","tm-player-permissions-heading");
  heading.append(el("h4","tm-player-permissions-title","Equipa da cliente"));
  const body=el("div","tm-player-language-default-body");
  const feedback=el("p","tm-player-settings-feedback","A carregar…");feedback.setAttribute("role","status");
  section.append(heading,body,feedback);slot.append(section);
  const path="/api/v2/athletes/"+encodeURIComponent(athleteId)+"/care-team";
  const current=()=>token===profileLoadToken&&section.isConnected&&playerProfile?.id===athleteId;
  const paint=data=>{
   if(!current())return;
   body.replaceChildren();
   let primary=data.primary_id||"",extras=[...(data.additional_ids||[])],busy=false;
   const names=new Map([...(data.professionals||[]).map(p=>[p.id,p.name]),...(data.members||[]).map(p=>[p.staff_id,p.name+(p.active?"":" (inativo)")])]);
   const label=el("label","tm-care-field");label.append(el("span","","Nutricionista responsável"));
   const select=el("select","tm-care-select");select.setAttribute("aria-label","Nutricionista responsável");
   select.append(new Option("Por atribuir",""));
   for(const p of data.professionals||[])select.append(new Option(p.name,p.id));
   if(primary&&!Array.from(select.options).some(o=>o.value===primary))select.append(new Option(names.get(primary)||"Profissional inativo",primary));
   select.value=primary;label.append(select);
   const extraLabel=el("p","tm-care-caption","Profissionais adicionais");
   const extraList=el("div","tm-care-members");
   const add=el("select","tm-care-select");add.setAttribute("aria-label","Adicionar profissional");
   const actions=el("div","tm-player-language-default-actions");
   const save=el("button","tm-player-settings-save","Guardar equipa");save.type="button";
   actions.append(save);
   const sync=()=>{
    extraList.replaceChildren();
    if(!extras.length)extraList.append(el("p","tm-care-empty","Sem profissionais adicionais"));
    for(const id of extras){
     const row=el("div","tm-care-member");row.append(el("span","",names.get(id)||"Profissional"));
     const remove=el("button","","×");remove.type="button";remove.disabled=busy;
     remove.setAttribute("aria-label","Remover "+(names.get(id)||"profissional"));
     remove.onclick=()=>{extras=extras.filter(x=>x!==id);sync();};row.append(remove);extraList.append(row);
    }
    add.replaceChildren(new Option("Adicionar profissional…",""));
    for(const p of data.professionals||[])if(p.id!==primary&&!extras.includes(p.id))add.append(new Option(p.name,p.id));
    add.disabled=busy||!primary||add.options.length<2;
    select.disabled=busy;
    const changed=primary!==(data.primary_id||"")||JSON.stringify([...extras].sort())!==JSON.stringify([...(data.additional_ids||[])].sort());
    save.disabled=busy||(!primary&&extras.length>0);save.hidden=!changed&&!busy;
    // Conta de nutricionista (18/12/2026): a Equipa fica visível mas só os administradores a alteram.
    if(window.tmStaffUser){
     select.disabled=true;add.hidden=true;save.hidden=true;
     extraList.querySelectorAll("button").forEach(b=>b.hidden=true);
     if(!body.querySelector(".tm-care-locked"))body.append(el("p","tm-care-caption tm-care-locked","Só os administradores alteram a equipa."));
    }
   };
   select.onchange=()=>{primary=select.value;extras=extras.filter(id=>id!==primary);sync();};
   add.onchange=()=>{if(add.value)extras.push(add.value);sync();};
   save.onclick=async()=>{
    if(busy)return;busy=true;sync();feedback.textContent="";
    try{
     const result=await request(path,{method:"PUT",body:JSON.stringify({primary_id:primary||null,additional_ids:extras,expected_primary_id:data.primary_id,expected_additional_ids:data.additional_ids})});
     if(!current())return;
     paint(result);feedback.textContent="Equipa guardada.";
     document.dispatchEvent(new Event("tm:care-team-updated"));
    }catch(e){if(current())feedback.textContent="Não foi possível guardar a equipa: "+e.message;}
    finally{if(current()&&save.isConnected){busy=false;sync();}}
   };
   body.append(label,extraLabel,extraList,add,actions);feedback.textContent="";sync();
  };
  request(path).then(paint).catch(()=>{if(current())feedback.textContent="Não foi possível consultar a equipa.";});
 }
 function displayPlayerProfile(){
  if(!playerProfile)return;
  const athlete={...playerProfile,...(playerDetails||{})},host=$("tm-players-profile-fields");host.replaceChildren();
  const settingsSlot=$("tm-players-settings-slot");
  settingsSlot.querySelector(".tm-player-permissions")?.remove();
  settingsSlot.querySelector(".tm-player-language-default")?.remove();
  settingsSlot.querySelector(".tm-player-care-team")?.remove();
  mountCareTeam(settingsSlot,athlete.id,profileLoadToken);

  const photoHost=$("tm-players-profile-photo");photoHost.replaceChildren();
  const accountId=playerDetails?.user_id;
  const avatar=el("span","tm-player-photo-placeholder",(athlete.name||"").split(/\s+/).slice(0,2).map(x=>x[0]).join("").toUpperCase());
  // Com ou sem conta na app (17/12/2026): a fotografia vem da ficha.
  if(playerDetails?.has_photo){
   const img=el("img","tm-player-photo-preview");img.src=(accountId?"/api/players/"+encodeURIComponent(accountId)+"/photo":"/api/v2/athletes/"+encodeURIComponent(athlete.id)+"/photo")+"?reload="+Date.now();img.alt="Fotografia de "+athlete.name;img.onerror=()=>img.remove();avatar.append(img);
  }
  photoHost.append(avatar);
  refreshPlayerLoadingPhoto();
  const photoControl=$("tm-players-profile-photo-upload");
  photoControl.hidden=!playerProfileEditing;
  photoControl.closest(".tm-player-photo-control").hidden=!playerProfileEditing;
  photoControl.disabled=!accountId;
  $("tm-players-profile-title").textContent=athlete.name;
  // Ficha por grupos (11/12/2026). Os pontos braço/coxa editam-se em Avaliações:
  // ficam fora da vista, mas continuam no formulário (escondidos) para nunca se
  // perderem ao guardar. Em Consulta, o grupo Acompanhamento só aparece a editar.
  host.removeAttribute("style");
  const isConsulta=athlete.service_mode==="consulta";
  const age=d=>{if(!d)return "";const b=new Date(d+"T00:00:00"),n=new Date();let y=n.getFullYear()-b.getFullYear();if(n.getMonth()<b.getMonth()||(n.getMonth()===b.getMonth()&&n.getDate()<b.getDate()))y--;return y>=0&&y<130?" · "+y+" anos":"";};
  const shownValue=(key,v)=>v==null||v===""?"Por preencher":key==="sex"?(v==="F"?"Feminino":v==="M"?"Masculino":"Por definir"):key==="ethnicity"?(ETHNICITY_LABELS[v]||ETHNICITY_LABELS.none):key==="birth_date"?new Date(v+"T00:00:00").toLocaleDateString("pt-PT",{day:"numeric",month:"short",year:"numeric"}).replace(/\./g,"")+age(v):key==="followup_renewal_date"?new Date(v+"T00:00:00").toLocaleDateString("pt-PT",{day:"numeric",month:"short",year:"numeric"}).replace(/\./g,""):key==="field_position"?({GR:"Guarda-redes",DC:"Defesa central",DL:"Defesa lateral",MED:"Médio",AV:"Avançado"}[v]||String(v)):String(v)+(key==="weight_kg"?" kg":key==="height_cm"?" cm":"");
  const groups=[
   ["Dados pessoais",["name","sex","birth_date"],true],
   ["Medidas de base",["height_cm","weight_kg","ethnicity"],true],
   ["Acompanhamento",["followup_plan","followup_renewal_date","field_position"],!isConsulta],
   ["Notas internas",["profile_notes"],true]
  ];
  const labels={name:"Nome",sex:"Sexo",birth_date:"Data de nascimento",height_cm:"Altura (cm)",weight_kg:"Peso de referência (kg)",ethnicity:"Etnia",followup_plan:"Plano de acompanhamento",followup_renewal_date:"Renovação",field_position:"Posição em campo",profile_notes:"Notas internas"};
  const viewLabels={height_cm:"Altura",weight_kg:"Peso de referência"};
  const byKey=Object.fromEntries(profileFields.map(f=>[f[1],f]));
  for(const [title,keys,visible] of groups){
   const group=el("section","tm-pf-group"+(keys[0]==="profile_notes"?" tm-pf-notes":""));group.hidden=!visible;
   const head=el("div","tm-pf-group-head");head.append(el("h5","tm-pf-group-title",title));
   if(keys[0]==="profile_notes")head.append(el("span","tm-pf-chip","Só a equipa vê"));
   const grid=el("div","tm-pf-grid");group.append(head,grid);
   for(const key of keys){
    const [,,type]=byKey[key];
    const wrapper=el("label","profile-info-card tm-pf-field");
    if(key!=="profile_notes")wrapper.append(el("small","",playerProfileEditing?labels[key]:(viewLabels[key]||labels[key])));
    if(!playerProfileEditing){
     wrapper.append(el(key==="profile_notes"?"p":"strong",key==="profile_notes"?"tm-pf-note":"",key==="profile_notes"&&!athlete[key]?"Sem notas.":shownValue(key,athlete[key])));
    }else{
     const field=type==="textarea"?el("textarea"):type==="sex"||type==="ethnicity"||type==="position"||type==="followup"?el("select"):el("input");
     if(type==="sex"){for(const [v,t] of [["","Por definir"],["F","Feminino"],["M","Masculino"]]){const o=el("option","",t);o.value=v;field.append(o);}}
     else if(type==="ethnicity"){for(const [v,t] of Object.entries(ETHNICITY_LABELS)){const o=el("option","",t);o.value=v;field.append(o);}}
     else if(type==="position"){for(const [v,t] of [["","Por definir"],["GR","Guarda-redes"],["DC","Defesa central"],["DL","Defesa lateral"],["MED","Médio"],["AV","Avançado"]]){const o=el("option","",t);o.value=v;field.append(o);}}
     else if(type==="followup"){for(const v of ["","Pro","Elite"]){const o=el("option","",v||"Por definir");o.value=v;field.append(o);}}
     else if(type!=="textarea"){field.type=type;if(type==="number"){field.min=key==="weight_kg"?"20":"0";field.max=key==="weight_kg"?"250":"230";field.step="0.1";}}
     field.value=athlete[key]??(key==="ethnicity"?"none":"");field.dataset.playerProfileField=key;field.style.width="100%";
     if(key==="profile_notes")field.setAttribute("aria-label","Notas internas");
     wrapper.append(field);
    }
    grid.append(wrapper);
   }
   host.append(group);
  }
  if(playerProfileEditing){
   for(const key of ["arm_point","thigh_point"]){
    const keep=el("input");keep.type="hidden";keep.value=athlete[key]??"";keep.dataset.playerProfileField=key;host.append(keep);
   }
  }

  // Account settings use the existing profile GET/PUT contract. The two
  // permissions remain opt-in and only change when "Guardar definições" is used.
  function permissionGlyph(parts){
   const ns="http://www.w3.org/2000/svg";
   const svg=document.createElementNS(ns,"svg");
   svg.setAttribute("viewBox","0 0 24 24");svg.setAttribute("fill","none");
   svg.setAttribute("stroke","currentColor");svg.setAttribute("stroke-width","1.7");
   svg.setAttribute("stroke-linecap","round");svg.setAttribute("stroke-linejoin","round");
   svg.setAttribute("aria-hidden","true");
   for(const pathData of parts){
    const p=document.createElementNS(ns,"path");p.setAttribute("d",pathData);svg.append(p);
   }
   return svg;
  }
  const permissions=el("section","tm-player-permissions");
  permissions.setAttribute("aria-labelledby","tm-player-permissions-title");
  const permissionHeading=el("div","tm-player-permissions-heading");
  const shield=el("span","tm-player-permissions-shield");
  shield.append(permissionGlyph(["M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"]));
  const heading=el("h4","tm-player-permissions-title","Permissões e definições da conta");
  heading.id="tm-player-permissions-title";
  permissionHeading.append(shield,heading);
  permissions.append(permissionHeading);
  const permissionList=el("div","tm-player-permissions-list");
  function permissionRow({key,title,description,enabled,activeText,inactiveText,paths,ariaLabel}){
   const row=el("div","tm-player-permission-row"+(enabled?" is-enabled":""));
   const icon=el("span","tm-player-permission-icon");
   icon.append(permissionGlyph(paths));
   const copy=el("div","tm-player-permission-copy");
   copy.append(el("strong","tm-player-permission-name",title));
   copy.append(el("p","tm-player-permission-description",description));
   const actions=el("div","tm-player-permission-actions");
   const switchLabel=el("label","tm-player-permission-switch");
   const input=el("input","tm-player-permission-input");
   input.type="checkbox";input.checked=!!enabled;
   input.disabled=playerProfileEditing;
   input.setAttribute("aria-label",ariaLabel);
   input.dataset.playerPermissionField=key;
   const track=el("span","tm-player-permission-track");
   track.setAttribute("aria-hidden","true");
   switchLabel.append(input,track);
   const badge=el("span","tm-player-permission-state",enabled?activeText:inactiveText);
   badge.setAttribute("aria-live","polite");
   input.addEventListener("change",()=>{
    row.classList.toggle("is-enabled",input.checked);
    badge.textContent=input.checked?activeText:inactiveText;
    reflectPermissionChanges();
   });
   actions.append(switchLabel,badge);
   row.append(icon,copy,actions);
   permissionList.append(row);
  }
  permissionRow({
   key:"meal_option_selection_enabled",
   title:"Seleção de opções pelo nutricionista",
   description:"Permite definir opções específicas por refeição e data no Planeamento.",
   enabled:athlete.meal_option_selection_enabled,
   activeText:"Ativada",inactiveText:"Desativada",
   ariaLabel:"Ativar seleção de opções alimentares pelo nutricionista",
   paths:["M9 6h12","M9 12h12","M9 18h12","m3 6 2 2 3-4","m3 12 2 2 3-4","m3 18 2 2 3-4"]
  });
  permissionRow({
   key:"visual_portions_enabled",
   title:"Porções visuais",
   description:"Referências fotográficas para Almoço e Jantar.",
   enabled:athlete.visual_portions_enabled,
   activeText:"Ativadas",inactiveText:"Desativadas",
   ariaLabel:"Ativar porções visuais para este jogador",
   paths:["M4 5h13a2 2 0 0 1 2 2v11a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2z","M7 2h13a2 2 0 0 1 2 2v12","m3 17 5-5 4 4 3-3 4 4","M7 9h.01"]
  });
  permissions.append(permissionList);
  const settingsActions=el("div","tm-player-settings-actions");
  const settingsSave=el("button","tm-player-settings-save","Guardar definições");
  const settingsCancel=el("button","tm-player-settings-cancel","Cancelar");
  settingsSave.type="button";settingsCancel.type="button";
  settingsActions.append(settingsSave,settingsCancel);
  settingsActions.hidden=true;
  const settingsFeedback=el("p","tm-player-settings-feedback");
  settingsFeedback.setAttribute("role","status");
  settingsFeedback.setAttribute("aria-live","polite");
  permissions.append(settingsActions,settingsFeedback);
  settingsSlot.prepend(permissions);

  // Only a starting preference: the player's own PT/EN choice always wins.
  // Keep this separate from editing clinical data and account permissions.
  const languageSection=el("section","tm-player-language-default");
  languageSection.setAttribute("aria-labelledby","tm-player-initial-language-title");
  const languageHeading=el("div","tm-player-permissions-heading");
  const languageGlyph=el("span","tm-player-permissions-shield");
  languageGlyph.append(permissionGlyph(["M4 5h16","M9 3v2","M15 3v2","M5 9h14","M7 14h4","M7 18h7"]));
  const languageTitle=el("h4","tm-player-permissions-title","Idioma inicial da app");
  languageTitle.id="tm-player-initial-language-title";
  languageHeading.append(languageGlyph,languageTitle);
  languageSection.append(languageHeading);
  const languageBody=el("div","tm-player-language-default-body");
  languageBody.append(el("p","tm-player-language-default-description",
    "Define o idioma inicial do jogador. Se escolher outro idioma na app, essa escolha prevalece."));
  if(!accountId){
   languageBody.append(el("p","tm-player-language-default-unlinked",
     "Disponível quando este cliente tiver uma conta de jogador associada."));
  }else{
   const initialLanguage=["en","es"].includes(athlete.initial_language)?athlete.initial_language:"pt";
   let savedLanguage=initialLanguage,savingLanguage=false;
   // 01/01/2027 (Raquel): lista em vez de botões (cabem mais idiomas); guarda logo ao escolher.
   const options=el("div","tm-player-language-default-options is-select");
   const select=el("select","tm-player-language-default-select");
   select.setAttribute("aria-label","Idioma inicial da app");
   for(const [value,label] of [["pt","Português"],["en","English"],["es","Español"]])select.append(new Option(label,value));
   select.value=initialLanguage;
   options.append(select);
   const feedback=el("p","tm-player-settings-feedback");
   feedback.setAttribute("role","status");feedback.setAttribute("aria-live","polite");
   function syncLanguageControls(){select.disabled=savingLanguage||playerProfileEditing;}
   select.addEventListener("change",async()=>{
    const language=select.value;
    if(savingLanguage||playerProfileEditing||language===savedLanguage){select.value=savedLanguage;return;}
    const token=profileLoadToken,athleteId=playerProfile.id;
    savingLanguage=true;feedback.textContent="";syncLanguageControls();
    try{
     const result=await request("/api/v2/athletes/"+encodeURIComponent(athleteId)+"/initial-language",{
      method:"PUT",body:JSON.stringify({language})});
     if(token!==profileLoadToken||playerProfile?.id!==athleteId)return;
     savedLanguage=result.language;
     if(playerDetails)playerDetails.initial_language=result.language;
    }catch(e){
     if(token===profileLoadToken){select.value=savedLanguage;feedback.textContent="Não foi possível guardar: "+e.message;}
    }finally{
     if(token===profileLoadToken&&playerProfile?.id===athleteId){
      savingLanguage=false;syncLanguageControls();
     }
    }
   });
   syncLanguageControls();
   languageBody.append(options,feedback);
  }
  languageSection.append(languageBody);
  permissions.after(languageSection);
  // Equivalentes por (02/01/2027): hidratos ou energia. Sem escolha própria, segue o valor
  // por defeito do tipo de cliente (Biblioteca › Equivalentes). Guarda logo ao escolher.
  const equivSection=el("section","tm-player-language-default tm-player-equivalents");
  const equivHeading=el("div","tm-player-permissions-heading");
  const equivTitle=el("h4","tm-player-permissions-title","Equivalentes por");
  equivTitle.id="tm-player-equivalents-title";
  equivHeading.append(equivTitle);equivSection.append(equivHeading);
  equivSection.setAttribute("aria-labelledby","tm-player-equivalents-title");
  const equivBody=el("div","tm-player-language-default-body");
  const equivOptions=el("div","tm-player-language-default-options is-select");
  const equivSelect=el("select","tm-player-equivalents-select");
  equivSelect.setAttribute("aria-label","Equivalentes por");
  for(const [value,label] of [["carbs","Hidratos"],["kcal","Energia"]])equivSelect.append(new Option(label,value));
  const equivDefault=athlete.equivalents_basis_default==="kcal"?"kcal":"carbs";
  let equivSaved=athlete.equivalents_basis==="kcal"||athlete.equivalents_basis==="carbs"?athlete.equivalents_basis:equivDefault,equivSaving=false;
  equivSelect.value=equivSaved;
  const equivFeedback=el("p","tm-player-settings-feedback");
  equivFeedback.setAttribute("role","status");equivFeedback.setAttribute("aria-live","polite");
  const syncEquiv=()=>{equivSelect.disabled=equivSaving||playerProfileEditing;};
  equivSelect.addEventListener("change",async()=>{
   const value=equivSelect.value;
   if(equivSaving||playerProfileEditing||value===equivSaved){equivSelect.value=equivSaved;return;}
   const token=profileLoadToken,athleteId=playerProfile.id;
   equivSaving=true;equivFeedback.textContent="";syncEquiv();
   try{
    const result=await request("/api/v2/athletes/"+encodeURIComponent(athleteId)+"/equivalents-basis",{
     method:"PUT",body:JSON.stringify({basis:value===equivDefault?null:value})});
    if(token!==profileLoadToken||playerProfile?.id!==athleteId)return;
    equivSaved=result.effective;
    if(playerDetails)playerDetails.equivalents_basis=result.basis;
   }catch(e){
    if(token===profileLoadToken){equivSelect.value=equivSaved;equivFeedback.textContent="Não foi possível guardar: "+e.message;}
   }finally{
    if(token===profileLoadToken&&playerProfile?.id===athleteId){equivSaving=false;syncEquiv();}
   }
  });
  syncEquiv();
  equivOptions.append(equivSelect);
  equivBody.append(equivOptions,equivFeedback);
  equivSection.append(equivBody);
  equivSection.hidden=!accountId;
  languageSection.after(equivSection);
  // Tipo de cliente (01/12/2026): Acompanhamento ou Consulta. Só muda a versão da
  // app; os dados ficam nos mesmos sítios. Passar a Consulta liga (ou cria) o
  // perfil de Consulta desta pessoa. O Chef é outro tipo de conta.
  const typeSection=el("section","tm-player-language-default tm-player-client-type");
  typeSection.setAttribute("aria-labelledby","tm-player-client-type-title");
  const typeHeading=el("div","tm-player-permissions-heading");
  const typeGlyph=el("span","tm-player-permissions-shield");
  typeGlyph.append(permissionGlyph(["M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2","M9 7a4 4 0 1 0 0 .01","M22 21v-2a4 4 0 0 0-3-3.87","M16 3.13a4 4 0 0 1 0 7.75"]));
  const typeTitle=el("h4","tm-player-permissions-title","Tipo de cliente");
  typeTitle.id="tm-player-client-type-title";
  typeHeading.append(typeGlyph,typeTitle);typeSection.append(typeHeading);
  const typeBody=el("div","tm-player-language-default-body");
  typeBody.append(el("p","tm-player-language-default-description",
    "Define a versão da app que o cliente vê. Planos, consumos, pesos e avaliações continuam os mesmos."));
  let savedType=athlete.service_mode==="consulta"?"consulta":"acompanhamento",selectedType=savedType,savingType=false;
  const typeOptions=el("div","tm-player-language-default-options");
  typeOptions.setAttribute("role","group");typeOptions.setAttribute("aria-label","Escolher tipo de cliente");
  const typeButtons=[];
  for(const [value,label] of [["acompanhamento","Acompanhamento"],["consulta","Consulta"]]){
   const button=el("button","tm-player-language-default-choice",label);
   button.type="button";button.dataset.clientType=value;
   button.addEventListener("click",()=>{if(savingType||playerProfileEditing)return;selectedType=value;typeFeedback.textContent="";syncTypeControls();});
   typeButtons.push(button);typeOptions.append(button);
  }
  const typeActions=el("div","tm-player-language-default-actions");
  const saveType=el("button","tm-player-settings-save","Guardar tipo de cliente");saveType.type="button";
  const typeFeedback=el("p","tm-player-settings-feedback");
  typeFeedback.setAttribute("role","status");typeFeedback.setAttribute("aria-live","polite");
  const consultLink=el("button","tm-player-settings-cancel tm-pf-consult-link","Abrir perfil de Consulta");consultLink.type="button";
  consultLink.addEventListener("click",()=>{const cid=playerDetails?.consult_client_id;if(cid)window.tmOpenConsultClient?.(cid);});
  // Marcar consulta: usa (ou cria) o perfil de Consulta e abre o Agendamento já ligado a ele.
  const bookConsult=el("button","tm-player-settings-cancel tm-pf-book","Marcar consulta");bookConsult.type="button";
  bookConsult.addEventListener("click",async()=>{
   if(!playerProfile)return;
   bookConsult.disabled=true;typeFeedback.textContent="";
   try{
    const result=await request("/api/v2/athletes/"+encodeURIComponent(playerProfile.id)+"/consult-profile",{method:"POST",body:"{}"});
    window.location.href="/admin-appointments?new=1&client="+encodeURIComponent(result.consult_client_id);
   }catch(e){typeFeedback.textContent="Não foi possível abrir o agendamento: "+e.message;bookConsult.disabled=false;}
  });
  typeActions.append(saveType,consultLink,bookConsult);
  // Nutricionista: mudar o tipo de cliente só com «Criar clientes: Consulta e acompanhamento»;
  // sem isso os botões ficam visíveis mas bloqueados (19/12/2026: antes voltavam a ficar ativos aqui).
  const typeLocked=!!window.tmStaffUser&&(window.tmStaffUser.access||{}).criar!=="ambos";
  function syncTypeControls(){
   for(const button of typeButtons){
    button.setAttribute("aria-pressed",String(button.dataset.clientType===selectedType));
    button.disabled=savingType||playerProfileEditing||typeLocked;
   }
   saveType.hidden=selectedType===savedType||playerProfileEditing;saveType.disabled=savingType;
   consultLink.hidden=!playerDetails?.consult_client_id||selectedType!==savedType;
  }
  saveType.addEventListener("click",async()=>{
   if(savingType||selectedType===savedType||playerProfileEditing||!playerProfile)return;
   if(selectedType==="consulta"&&!confirm("Passar este cliente a Consulta? O acesso à app fica ativo enquanto houver uma próxima consulta agendada."))return;
   const token=profileLoadToken,athleteId=playerProfile.id,mode=selectedType;
   savingType=true;typeFeedback.textContent="";syncTypeControls();
   try{
    // Envia os últimos valores GUARDADOS do perfil, nunca dados por guardar.
    const a={...playerProfile,...(playerDetails||{})};
    const result=await request("/api/v2/athletes/"+encodeURIComponent(athleteId)+"/profile",{method:"PUT",body:JSON.stringify({
     name:a.name,sex:a.sex||null,weight_kg:a.weight_kg??null,height_cm:a.height_cm??null,
     profile_notes:a.profile_notes??"",field_position:a.field_position??null,
     arm_point:a.arm_point??null,thigh_point:a.thigh_point??null,
     followup_plan:a.followup_plan??null,followup_renewal_date:a.followup_renewal_date??null,
     service_mode:mode
    })});
    if(token!==profileLoadToken||playerProfile?.id!==athleteId)return;
    savedType=result.athlete.service_mode;selectedType=savedType;
    playerProfile.service_mode=savedType;
    playerDetails={...playerDetails,service_mode:savedType,consult_client_id:result.athlete.consult_client_id||null};
    typeFeedback.textContent=savedType==="consulta"?"Tipo guardado: Consulta. Perfil de Consulta ligado.":"Tipo guardado: Acompanhamento.";
   }catch(e){if(token===profileLoadToken)typeFeedback.textContent="Não foi possível guardar: "+e.message;}
   finally{if(token===profileLoadToken&&playerProfile?.id===athleteId){savingType=false;syncTypeControls();}}
  });
  syncTypeControls();
  typeBody.append(typeOptions,typeActions,typeFeedback);
  typeSection.append(typeBody);
  permissions.before(typeSection);
  let savedSettings={
   meal_option_selection_enabled:!!athlete.meal_option_selection_enabled,
   visual_portions_enabled:!!athlete.visual_portions_enabled
  };
  const permissionInputs=[...permissionList.querySelectorAll("[data-player-permission-field]")];
  function readPermissions(){
   return {
    meal_option_selection_enabled:permissionInputs.find(i=>i.dataset.playerPermissionField==="meal_option_selection_enabled").checked,
    visual_portions_enabled:permissionInputs.find(i=>i.dataset.playerPermissionField==="visual_portions_enabled").checked
   };
  }
  function reflectPermissionChanges(){
   const values=readPermissions();
   settingsActions.hidden=playerProfileEditing||Object.keys(savedSettings).every(key=>savedSettings[key]===values[key]);
   settingsFeedback.textContent="";
  }
  settingsCancel.addEventListener("click",()=>{
   permissionInputs.forEach(input=>{
    input.checked=savedSettings[input.dataset.playerPermissionField];
    input.dispatchEvent(new Event("change"));
   });
  });
  settingsSave.addEventListener("click",async()=>{
   if(!playerProfile||playerProfileEditing)return;
   const selectedId=playerProfile.id,selectedToken=profileLoadToken,flags=readPermissions();
   settingsSave.disabled=true;settingsCancel.disabled=true;
   permissionInputs.forEach(input=>input.disabled=true);
   try{
    // The profile endpoint requires core fields. Send the last SAVED values,
    // never unsaved personal data; images and access are excluded.
    const a={...playerProfile,...(playerDetails||{})};
    await request("/api/v2/athletes/"+encodeURIComponent(selectedId)+"/profile",{method:"PUT",body:JSON.stringify({
     name:a.name,sex:a.sex||null,weight_kg:a.weight_kg??null,height_cm:a.height_cm??null,
     profile_notes:a.profile_notes??"",field_position:a.field_position??null,
     arm_point:a.arm_point??null,thigh_point:a.thigh_point??null,
     followup_plan:a.followup_plan??null,followup_renewal_date:a.followup_renewal_date??null,
     ...flags
    })});
    if(selectedToken!==profileLoadToken||playerProfile?.id!==selectedId)return;
    savedSettings={...flags};
    Object.assign(playerProfile,flags);
    playerDetails={...playerDetails,...flags};
    settingsActions.hidden=true;
    settingsFeedback.textContent="Definições guardadas.";
    window.setTimeout(()=>{if(selectedToken===profileLoadToken&&settingsFeedback.textContent==="Definições guardadas.")settingsFeedback.textContent="";},4000);
   }catch(e){if(selectedToken===profileLoadToken)settingsFeedback.textContent="Não foi possível guardar: "+e.message;}
   finally{
    if(selectedToken===profileLoadToken&&playerProfile?.id===selectedId){
     permissionInputs.forEach(input=>input.disabled=playerProfileEditing);
     settingsSave.disabled=false;settingsCancel.disabled=false;
    }
   }
  });
  $("tm-players-profile-edit").hidden=playerProfileEditing;
  $("tm-players-profile-save").hidden=!playerProfileEditing;
  $("tm-players-profile-cancel").hidden=!playerProfileEditing;
  window.tmProfileLayout?.(profileState());
 }
 // Estado só de leitura para a disposição da ficha (admin-profile.js).
 window.tmProfileState=()=>profileState();
 function profileState(){return {athlete:playerProfile?{...playerProfile,...(playerDetails||{})}:null,access:playerAccess,accessReady:playerAccessReady,editing:playerProfileEditing};}
 function closePlayerProfile(){
  ++profileLoadToken;
  profileNav.hidden=true;playersHeader.hidden=false;
  if(dashboardReturn)dashboardReturn.hidden=false;
  profilePanel.hidden=true;playersTable.hidden=false;playerProfile=null;playerDetails=null;playerPhotoData=null;playerProfileEditing=false;playerLoadingPhotoEditing=false;stagedLoadingPhoto=null;playerAccess=null;accessToggle.hidden=true;$("tm-players-password-toggle").hidden=true;resetPasswordForm();
  $("tm-players-profile-feedback").textContent="";
 }
 async function openPlayerProfile(aid){
  const token=++profileLoadToken;
  playersHeader.hidden=true;profileNav.hidden=false;
  if(dashboardReturn)dashboardReturn.hidden=true;
  // Ficha nova: fica escondida até ter os dados (sem mostrar a ficha anterior nem passos intermédios).
  window.tmProfileLoading?.();
  playersTable.hidden=true;profilePanel.hidden=false;playerProfileEditing=false;playerLoadingPhotoEditing=false;stagedLoadingPhoto=null;playerDetails=null;playerPhotoData=null;playerAccess=null;playerAccessReady=false;
  $("tm-player-loading-photo-feedback").textContent="";
  window.scrollTo({top:0,behavior:"smooth"});
  $("tm-players-profile-title").textContent="A carregar perfil…";$("tm-players-profile-fields").replaceChildren();
  $("tm-players-profile-feedback").textContent="";
  try{
   const [data,additional]=await Promise.all([request("/api/v2/athletes/"+encodeURIComponent(aid)+"/microcycles"),request("/api/v2/athletes/"+encodeURIComponent(aid)+"/profile")]);
   if(profilePanel.hidden||token!==profileLoadToken)return;
   playerProfile=data.athlete;playerDetails=additional.details;displayPlayerProfile();loadPlayerAccess(aid,token);
  }catch(e){if(token===profileLoadToken)$("tm-players-profile-feedback").textContent="Não foi possível carregar o perfil: "+e.message;}
 }
 $("tm-players-profile-back").addEventListener("click",closePlayerProfile);
 $("tm-players-profile-edit").addEventListener("click",()=>{
  if(!playerProfile)return;
  if(stagedLoadingPhoto){$("tm-player-loading-photo-feedback").textContent="Guarda ou cancela a Imagem App antes de editar os dados.";return;}
  playerProfileEditing=true;playerPhotoData=null;displayPlayerProfile();
 });
 $("tm-players-profile-photo-upload").addEventListener("change",async event=>{
  const file=event.target.files?.[0];if(!file)return;
  const feedback=$("tm-players-profile-feedback");
  if(!["image/jpeg","image/png","image/webp"].includes(file.type)||file.size>3*1024*1024){feedback.textContent="Usa uma fotografia JPG, PNG ou WebP até 3 MB.";event.target.value="";return;}
  try{
   const value=await new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(reader.result);reader.onerror=()=>reject(new Error("Não foi possível ler a fotografia."));reader.readAsDataURL(file);});
   if(!playerProfileEditing)return;
   playerPhotoData=value;feedback.textContent="Fotografia pronta. Guarda o perfil para aplicar.";
  }catch(e){feedback.textContent=e.message;}
 });
 $("tm-players-profile-cancel").addEventListener("click",()=>{playerProfileEditing=false;playerPhotoData=null;$("tm-players-profile-photo-upload").value="";displayPlayerProfile();});
 $("tm-players-profile-save").addEventListener("click",async()=>{
  if(!playerProfile)return;
  const button=$("tm-players-profile-save");button.disabled=true;
  const get=k=>profilePanel.querySelector('[data-player-profile-field="'+k+'"]').value;
  const rawWeight=get("weight_kg");
  try{
   const selectedId=playerProfile.id,selectedToken=profileLoadToken;
   const result=await request("/api/v2/athletes/"+encodeURIComponent(selectedId)+"/profile",{method:"PUT",body:JSON.stringify({
    name:get("name").trim(),sex:get("sex")||null,weight_kg:rawWeight===""?null:Number(rawWeight),height_cm:get("height_cm")===""?null:Number(get("height_cm")),profile_notes:get("profile_notes"),field_position:get("field_position"),arm_point:get("arm_point")===""?null:Number(get("arm_point")),thigh_point:get("thigh_point")===""?null:Number(get("thigh_point")),birth_date:get("birth_date"),ethnicity:get("ethnicity")||"none",followup_plan:get("followup_plan"),followup_renewal_date:get("followup_renewal_date"),meal_option_selection_enabled:!!playerDetails?.meal_option_selection_enabled,visual_portions_enabled:!!playerDetails?.visual_portions_enabled,...(playerPhotoData?{photo:playerPhotoData}:{}),...(p=>p?{consult:p}:{})(window.tmProfileConsultPayload?.())
   })});
   if(selectedToken!==profileLoadToken||playerProfile?.id!==selectedId)return;
   playerProfile=result.athlete;playerDetails={...playerDetails,birth_date:result.athlete.birth_date,ethnicity:result.athlete.ethnicity,followup_plan:result.athlete.followup_plan,followup_renewal_date:result.athlete.followup_renewal_date,meal_option_selection_enabled:result.athlete.meal_option_selection_enabled,visual_portions_enabled:result.athlete.visual_portions_enabled,has_photo:result.athlete.has_photo,user_id:result.athlete.user_id};
   playerProfileEditing=false;playerPhotoData=null;$("tm-players-profile-photo-upload").value="";displayPlayerProfile();
   // 28/12/2026: o botão «Guardar» desaparece ao guardar; a confirmação vem no aviso verde flutuante
   // (o mesmo do Planeamento), em vez de uma linha solta no fundo do cartão.
   $("tm-players-profile-feedback").textContent="";savedToast("Perfil guardado","profile");
   if(typeof window.tmSyncPlanningAthleteProfile==="function")window.tmSyncPlanningAthleteProfile(playerProfile);
   loadPlayers().catch(e=>{$("tm-players-error").textContent="Atualiza a lista de jogadores: "+e.message;});
  }catch(e){$("tm-players-profile-feedback").textContent="Não foi possível guardar: "+e.message;}
  finally{button.disabled=false;}
 });
 function savedToast(text,source){
  const toast=$("planning-color-toast");if(!toast)return;
  if(toast.parentElement!==document.body)document.body.append(toast);/* fica visível fora do Planeamento */
  clearTimeout(savedToast.t);toast.dataset.source=source;toast.textContent="";void toast.offsetWidth;toast.textContent=text;
  savedToast.t=setTimeout(()=>{if(toast.textContent===text)toast.textContent="";},3000);
 }
 let playersData=[],playersLoaded=false,selectedPlayerId=null;
 const playerSearchInput=$("tm-players-filter"),playerSearchClear=$("tm-players-search-clear");
 const playerSearchHost=$("tm-players-search-combobox");
 const playerSearchOptions=el("div","tm-player-search-list");
 playerSearchOptions.id="tm-players-search-options";
 playerSearchOptions.setAttribute("role","listbox");
 playerSearchOptions.setAttribute("aria-label","Escolher jogador");
 playerSearchOptions.hidden=true;
 document.body.append(playerSearchOptions);
 let playerSearchOpen=false,playerSearchMatches=[],playerSearchActive=-1;
 function normalized(s){return String(s||"").normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLocaleLowerCase("pt-PT").trim();}
 function matchesName(name,query){const words=normalized(name).split(/\s+/).filter(Boolean);return normalized(query).split(/\s+/).filter(Boolean).every(part=>words.some(word=>word.startsWith(part)));}
 function matchesPlayerSearch(player,query){
  const text=String(query||"").trim().replace(/^@/,"");
  return matchesName(player.name,text)||normalized(player.username).startsWith(normalized(text));
 }
 function filteredPlayerOptions(){
  const access=$("tm-players-access").value;
  return playersData.filter(player=>(access==="all"||player.access_status===access)&&matchesPlayerSearch(player,playerSearchInput.value));
 }
 function positionPlayerSuggestions(){
  if(!playerSearchOpen)return;
  const rect=playerSearchInput.getBoundingClientRect();
  const width=Math.min(rect.width,document.documentElement.clientWidth-16);
  const left=Math.max(8,Math.min(rect.left,document.documentElement.clientWidth-width-8));
  const below=window.innerHeight-rect.bottom-12,above=rect.top-12;
  const showAbove=below<175&&above>below;
  const space=Math.max(90,showAbove?above:below);
  const height=Math.min(320,space);
  playerSearchOptions.style.width=width+"px";
  playerSearchOptions.style.left=left+"px";
  playerSearchOptions.style.maxHeight=height+"px";
  playerSearchOptions.style.top=(showAbove?Math.max(8,rect.top-6-Math.min(height,playerSearchOptions.scrollHeight)):rect.bottom+6)+"px";
 }
 function closePlayerSuggestions(){
  playerSearchOpen=false;playerSearchOptions.hidden=true;playerSearchActive=-1;
  playerSearchInput.setAttribute("aria-expanded","false");
  playerSearchInput.removeAttribute("aria-activedescendant");
 }
 function highlightPlayerSuggestion(index){
  if(!playerSearchMatches.length)return;
  playerSearchActive=(index+playerSearchMatches.length)%playerSearchMatches.length;
  for(const [i,item] of [...playerSearchOptions.querySelectorAll('[role="option"]')].entries()){
   const active=i===playerSearchActive;
   item.classList.toggle("is-active",active);
   item.setAttribute("aria-selected",String(active));
   if(active){
    playerSearchInput.setAttribute("aria-activedescendant",item.id);
    item.scrollIntoView({block:"nearest"});
   }
  }
 }
 function choosePlayerSuggestion(player){
  selectedPlayerId=player.id;
  playerSearchInput.value=player.name;
  playerSearchClear.hidden=false;
  closePlayerSuggestions();
  playerSearchInput.blur();
  renderPlayers();
 }
 function renderPlayerSuggestions(){
  if(!playerSearchOpen)return;
  playerSearchOptions.replaceChildren();
  playerSearchMatches=filteredPlayerOptions();
  playerSearchActive=-1;
  playerSearchInput.removeAttribute("aria-activedescendant");
  if(!playerSearchMatches.length){
   playerSearchOptions.append(el("p","tm-player-search-empty",playersLoaded?"Nenhum cliente encontrado.":"A carregar clientes…"));
  }
  for(const [index,player] of playerSearchMatches.entries()){
   const option=el("button","tm-player-search-option");
   option.type="button";option.id="tm-player-search-option-"+index;
   option.setAttribute("role","option");option.setAttribute("aria-selected","false");
   const avatar=el("span","tm-player-search-avatar",String(player.name||"").split(/\s+/).slice(0,2).map(part=>part[0]||"").join("").toUpperCase());
   if(player.has_photo&&player.user_id){
    const image=el("img");image.src="/api/players/"+encodeURIComponent(player.user_id)+"/photo?thumb=1";
    image.alt="";image.loading="lazy";image.addEventListener("error",()=>image.remove());avatar.append(image);
   }
   const copy=el("span","tm-player-search-copy");
   copy.append(el("strong","",player.name),el("small","",player.username?"@"+player.username:"Conta ainda não criada"));
   option.append(avatar,copy);
   option.addEventListener("click",()=>choosePlayerSuggestion(player));
   playerSearchOptions.append(option);
  }
  positionPlayerSuggestions();
 }
 function openPlayerSuggestions(){
  if(playersPage.hidden||!profilePanel.hidden||["chef","consulta","teams"].includes(window.tmClientsCurrentType?.()))return;
  playerSearchOpen=true;playerSearchOptions.hidden=false;
  playerSearchInput.setAttribute("aria-expanded","true");
  renderPlayerSuggestions();
 }
 // Pointerdown records the previous open state BEFORE the browser focuses
 // the input; otherwise a first tap would open then immediately close it.
 let wasPlayerSearchOpenAtPointerDown=false;
 playerSearchInput.addEventListener("pointerdown",()=>{
  wasPlayerSearchOpenAtPointerDown=playerSearchOpen;
 });
 playerSearchInput.addEventListener("focus",()=>{
  if(!wasPlayerSearchOpenAtPointerDown)openPlayerSuggestions();
 });
 playerSearchInput.addEventListener("click",()=>{
  if(wasPlayerSearchOpenAtPointerDown)closePlayerSuggestions();
  else if(!playerSearchOpen)openPlayerSuggestions();
  wasPlayerSearchOpenAtPointerDown=false;
 });
 playerSearchInput.addEventListener("input",()=>{
  selectedPlayerId=null;
  playerSearchClear.hidden=!playerSearchInput.value;
  renderPlayers();
  openPlayerSuggestions();
 });
 playerSearchInput.addEventListener("keydown",event=>{
  if(event.key==="Escape"){if(playerSearchOpen){event.preventDefault();closePlayerSuggestions();}return;}
  if(event.key==="Tab"){closePlayerSuggestions();return;}
  if(event.key==="ArrowDown"||event.key==="ArrowUp"){
   event.preventDefault();
   if(!playerSearchOpen)openPlayerSuggestions();
   if(playerSearchMatches.length)highlightPlayerSuggestion(playerSearchActive+(event.key==="ArrowDown"?1:-1));
  }else if(event.key==="Enter"&&playerSearchOpen&&playerSearchActive>=0){
   event.preventDefault();choosePlayerSuggestion(playerSearchMatches[playerSearchActive]);
  }
 });
 playerSearchClear.addEventListener("click",()=>{
  selectedPlayerId=null;playerSearchInput.value="";playerSearchClear.hidden=true;
  closePlayerSuggestions();renderPlayers();
 });
 // Capture outside taps before other components re-render the page.
 // The suggestions live in a document.body portal, not inside the input.
 document.addEventListener("pointerdown",event=>{
  if(playerSearchOpen&&!playerSearchHost.contains(event.target)&&!playerSearchOptions.contains(event.target))closePlayerSuggestions();
 },true);
 document.addEventListener("focusin",event=>{
  if(playerSearchOpen&&!playerSearchHost.contains(event.target)&&!playerSearchOptions.contains(event.target))closePlayerSuggestions();
 });
 document.addEventListener("keydown",event=>{
  if(event.key==="Escape"&&playerSearchOpen)closePlayerSuggestions();
 });
 document.addEventListener("visibilitychange",()=>{
  if(document.hidden&&playerSearchOpen)closePlayerSuggestions();
 });
 window.addEventListener("resize",positionPlayerSuggestions);
 window.addEventListener("scroll",positionPlayerSuggestions,true);
 const playerStatus={active:"Ativo",no_account:"Sem conta",inactive:"Inativo"};
 const fullDate=d=>d&&/^\d{4}-\d{2}-\d{2}$/.test(d)?d.slice(8,10)+"/"+d.slice(5,7)+"/"+d.slice(0,4):"—";
 function renderPlayers(){
  const body=$("tm-players-body");body.replaceChildren();
  const term=playerSearchInput.value,filter=$("tm-players-access").value;
  playerSearchClear.hidden=!term;
  // «Tipo de conta»: Acompanhamentos mostra só quem está em acompanhamento; Todos mostra também quem está em Consulta.
  const clientType=window.tmClientsCurrentType?.()||"all";
  const items=playersData.filter(p=>(filter==="all"||p.access_status===filter)&&(clientType!=="acompanhamento"||p.service_mode!=="consulta")&&(clientType!=="consulta"||p.service_mode==="consulta")&&(selectedPlayerId!==null?p.id===selectedPlayerId:matchesPlayerSearch(p,term)));
  for(const p of items){
   const card=el("article","tm-player-card");card.setAttribute("role","listitem");
   // Show a genuine press state on touch (including iOS Safari). This does not
   // alter navigation or the independent Entrar na app button.
   card.addEventListener("pointerdown",event=>{
    if(event.pointerType==="mouse"&&event.button!==0)return;
    if(event.target.closest(".tm-player-card-actions"))return;
    card.classList.add("is-pressing");
   });
   for(const type of ["pointerup","pointercancel","pointerleave"]){
    card.addEventListener(type,()=>card.classList.remove("is-pressing"));
   }
   const identity=el("div","tm-player-card-identity");
   const link=el("button","tm-p-player");link.type="button";link.setAttribute("aria-label","Abrir perfil de "+p.name);
   const avatar=el("span","tm-p-avatar",p.name.split(/\s+/).slice(0,2).map(part=>part[0]||"").join("").toUpperCase());
   if(p.has_photo){
    const img=el("img");img.src=(p.user_id?"/api/players/"+encodeURIComponent(p.user_id)+"/photo":"/api/v2/athletes/"+encodeURIComponent(p.id)+"/photo")+"?thumb=1";img.alt="";img.loading="lazy";img.addEventListener("error",()=>img.remove());avatar.append(img);
   }
   const person=el("span","tm-p-identity");person.append(el("strong","",p.name),el("small","",p.username?"@"+p.username:"Conta ainda não criada"));
   const isConsult=p.service_mode==="consulta",typeLabel=isConsult?"Consulta":"Acompanhamento",typeClass=isConsult?"tm-client-type-consulta":"tm-client-type-acompanhamento";
   person.append(el("span","tm-client-type-pill tm-client-type-pill-mobile "+typeClass,typeLabel));
   link.append(avatar,person);link.addEventListener("click",()=>openPlayerProfile(p.id));identity.append(link);
   const clientType=el("div","tm-client-type-cell");
   clientType.append(el("span","tm-client-type-pill "+typeClass,typeLabel));
   const status=el("div","tm-player-card-status");
   status.append(el("span","tm-p-status tm-p-"+p.access_status,playerStatus[p.access_status]||"—"));
   const renewal=el("div","tm-player-card-renewal");
   renewal.append(el("span","tm-player-card-meta-label","Renovação"));
   const renewalDate=el("time","tm-p-renewal",fullDate(p.renewal_date));
   if(p.renewal_date)renewalDate.dateTime=p.renewal_date;
   renewal.append(renewalDate);
   const action=el("div","tm-player-card-actions");
   const actions=el("div","tm-p-actions-wrap");
   const app=el("button","tm-p-icon-action tm-p-app-action");app.type="button";
   app.title="Entrar na app";app.setAttribute("aria-label","Entrar na app de "+p.name);
   app.innerHTML='<svg viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="6" y="2" width="12" height="20" rx="3"/><path d="M11 18h2"/></svg>';
   app.disabled=p.access_status!=="active"||!p.user_id;
   app.title=app.disabled?"Jogador sem acesso ativo":"Entrar na app";
   app.addEventListener("click",()=>enterPlayerApp(p.user_id,app,$("tm-players-error")));
   actions.append(app);action.append(actions);
   card.append(identity,clientType,status,renewal,action);
   // A semantic button stretches over the card; the App action remains independent.
   body.append(card);
  }
  if(!items.length&&window.tmClientsCurrentType?.()!=="all")
    body.append(el("p","tm-p-empty","Nenhum cliente corresponde aos filtros."));
 }
 async function loadPlayers(){
  const data=await request("/api/v2/admin/players-overview?scope="+playerScope());
  playersData=data.players||[];playersLoaded=true;
  if(selectedPlayerId!==null&&!playersData.some(player=>player.id===selectedPlayerId)){
   selectedPlayerId=null;playerSearchInput.value="";
  }
  renderPlayers();renderPlayerSuggestions();
 }
 window.tmRefreshPlayersList=()=>loadPlayers();
 // Aberto a partir do perfil de Consulta («Abrir perfil da app»).
 window.tmOpenPlayerProfile=async aid=>{
  window.tmDashboardOpenClientsPage?.();
  await new Promise(resolve=>setTimeout(resolve,0));
  window.tmSelectClientType?.("acompanhamento");
  return openPlayerProfile(aid);
 };
 window.tmRefreshPlayerCards=()=>renderPlayers();
 function openPlayersList(){closeClinical();
  if($("admin-workspace").hidden)return;
  section.hidden=true;legacy.hidden=true;playersPage.hidden=false;navActive(playersBtn);
  closePlayerProfile();
  $("tm-players-error").textContent="";
  loadPlayers().catch(e=>{$("tm-players-error").textContent="Não foi possível carregar os jogadores: "+e.message;});
  window.scrollTo({top:0,behavior:"smooth"});
 }
 // Move the existing create button beside search on small screens only.
 // Keep its original listener and restore the exact desktop DOM on resize.
 const playersMobileQuery=window.matchMedia("(max-width: 830px)");
 const playersCreateButton=$("tm-players-new");
 const playersCreateHome=playersCreateButton.parentNode;
 const playersCreateAnchor=document.createComment("tm-players-create-original-position");
 playersCreateHome.insertBefore(playersCreateAnchor,playersCreateButton);
 const playersSearchCell=$("tm-players-filter-panel");
 function arrangeMobilePlayerSearch(){
  if(playersMobileQuery.matches){
   if(playersCreateButton.parentNode!==playersSearchCell)playersSearchCell.append(playersCreateButton);
  }else if(playersCreateButton.parentNode!==playersCreateHome){
   playersCreateHome.insertBefore(playersCreateButton,playersCreateAnchor.nextSibling);
  }
  if(!playersPage.hidden&&!profilePanel.hidden)return;
  if(!playersPage.hidden)renderPlayers();
 }
 playersMobileQuery.addEventListener("change",arrangeMobilePlayerSearch);
 arrangeMobilePlayerSearch();
 $("tm-players-access").addEventListener("change",()=>{
  if(selectedPlayerId!==null){
   selectedPlayerId=null;playerSearchInput.value="";playerSearchClear.hidden=true;
  }
  closePlayerSuggestions();
  const selector=$("tm-players-access");
  $("tm-players-access-value").textContent=selector.options[selector.selectedIndex]?.textContent||"Todos";
  renderPlayers();
 });
 $("tm-players-new").addEventListener("click",()=>{
  if(typeof window.tmOpenPlayerCreate==="function")window.tmOpenPlayerCreate();
 });
 function showError(err){$("tm-db-error").textContent="Não foi possível consultar o Dashboard: "+err.message;}
 // The daily list is loaded independently for the selected date. Recent
 // submissions always describe the last seven days, regardless of day navigation.
 window.tmDashboardActivityIcon=kind=>hugeIcon(kind,"tm-db-activity-svg");
 window.tmDashboardOpenActivity=(athleteId,day)=>openPlayers(athleteId,day);
 window.tmDashboardOpenClientsPage=()=>openPlayersList();
 // Like the daily events, recent forms have a natural height on short lists.
 // Long lists scroll after two whole responses on mobile or four on desktop.
 const recentHost=$("tm-db-recent");
 let recentMeasureQueued=false;
 const recentObserver=typeof ResizeObserver==="function"
  ?new ResizeObserver(()=>scheduleRecentMeasure()):null;
 function resetRecentScroll(){
  recentHost.classList.remove("is-scrollable");
  recentHost.style.removeProperty("--tm-db-recent-max-height");
  recentHost.removeAttribute("tabindex");
  recentHost.removeAttribute("role");
  recentHost.removeAttribute("aria-label");
 }
 function scheduleRecentMeasure(){
  if(recentMeasureQueued)return;
  recentMeasureQueued=true;
  requestAnimationFrame(()=>{recentMeasureQueued=false;measureRecentHeight();});
 }
 function measureRecentHeight(){
  if(!recentHost.offsetWidth)return;
  const items=Array.from(recentHost.children).filter(node=>node.classList.contains("tm-db-form-answer"));
  const visibleCount=window.matchMedia("(max-width:650px)").matches?2:4;
  resetRecentScroll();
  if(items.length<=visibleCount)return;
  const heights=items.slice(0,visibleCount).map(node=>node.getBoundingClientRect().height);
  if(heights.some(height=>height<=0))return;
  const gap=Number.parseFloat(getComputedStyle(recentHost).rowGap)||0;
  const max=Math.ceil(heights.reduce((sum,height)=>sum+height,0)+(visibleCount-1)*gap+1);
  recentHost.style.setProperty("--tm-db-recent-max-height",max+"px");
  recentHost.classList.add("is-scrollable");
  recentHost.setAttribute("tabindex","0");
  recentHost.setAttribute("role","region");
  recentHost.setAttribute("aria-label","Formulários recentes; desliza para consultar os restantes");
 }
 window.addEventListener("resize",scheduleRecentMeasure,{passive:true});
 document.fonts?.ready.then(scheduleRecentMeasure);
 function paintEvents(data){
  recentObserver?.disconnect();
  resetRecentScroll();
  recentHost.replaceChildren();
  recentHost.scrollTop=0;
  const t=data.today_events||{};
  const recent=t.recent_responses||[];
  if(!recent.length)recentHost.append(el("p","tm-db-none","Sem respostas recentes."));
  else for(const item of recent){
   const btn=el("button","tm-db-event tm-db-form-answer");btn.type="button";
   const kind=item.kind==="post_match"?"pitch":"scale";
   const iconSlot=el("span","tm-db-form-icon");iconSlot.append(hugeIcon(kind));
   const details=el("span","tm-db-form-details");
   const detail=kind==="pitch"?"Jogo de "+formatDay(item.match_date):Number(item.weight_kg).toLocaleString("pt-PT",{minimumFractionDigits:1,maximumFractionDigits:1})+" kg · "+formatDay(item.weigh_date);
   const shortTime=new Date(item.timestamp*1000).toLocaleDateString("pt-PT",{day:"2-digit",month:"2-digit"});
   details.append(el("span","tm-db-form-player",item.name),el("small","tm-db-form-sub",detail));
   const time=el("time","tm-db-form-time",shortTime);
   time.dateTime=new Date(item.timestamp*1000).toISOString();
   btn.setAttribute("aria-label",item.name+" · "+(kind==="pitch"?"Formulário pós-jogo":"Registo de peso")+" · "+detail+" · submetido em "+shortTime);
   btn.append(iconSlot,details,time);
   btn.addEventListener("click",()=>openClinical("forms",item.athlete_id,kind==="pitch"?"game":"weight",kind==="pitch"?item.match_date:item.weigh_date));
   recentHost.append(btn);
  }
  if(recentObserver){
   for(const entry of recentHost.children){
    if(entry.classList.contains("tm-db-form-answer"))recentObserver.observe(entry);
   }
  }
  scheduleRecentMeasure();
 }
 const normalizeSearch=value=>String(value||"").normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLocaleLowerCase("pt-PT").trim();
 const matchesPlayer=(fullName,query)=>{
  const words=normalizeSearch(fullName).split(/\s+/).filter(Boolean);
  return normalizeSearch(query).split(/\s+/).filter(Boolean).every(term=>words.some(word=>word.startsWith(term)));
 };
 let playerQuery="";

 // In-table search uses the entire first header cell and a portal dropdown,
 // so suggestions are never clipped by the weekly grid's scroll container.
 let dashboardPickerCleanup=null;
 function setupDashboardPlayerPicker(search,players,applyPlayerFilter){
  const results=el("div","tm-db-player-results");results.id="tm-db-player-results";
  results.setAttribute("role","listbox");results.setAttribute("aria-label","Filtrar jogador no microciclo");
  results.hidden=true;document.body.append(results);
  let choices=[],active=-1;
  const close=()=>{
   results.hidden=true;search.setAttribute("aria-expanded","false");
   search.removeAttribute("aria-activedescendant");active=-1;
  };
  const position=()=>{
   if(results.hidden)return;
   const rect=search.getBoundingClientRect();
   const vw=document.documentElement.clientWidth;
   const width=Math.min(Math.max(rect.width,268),Math.max(180,vw-16));
   results.style.width=width+"px";
   results.style.left=Math.max(8,Math.min(rect.left,vw-width-8))+"px";
   const below=window.innerHeight-rect.bottom-10;
   const above=rect.top-10;
   const abovePreferred=below<200&&above>below;
   const room=Math.max(100,abovePreferred?above:below);
   const height=Math.min(320,room);
   results.style.maxHeight=height+"px";
   results.style.top=(abovePreferred?Math.max(8,rect.top-6-Math.min(height,results.scrollHeight)):rect.bottom+6)+"px";
  };
  const choose=value=>{
   playerQuery=value;search.value=value;applyPlayerFilter();close();search.blur();
  };
  const highlight=index=>{
   if(!choices.length)return;
   active=(index+choices.length)%choices.length;
   for(const [i,node] of [...results.querySelectorAll('[role="option"]')].entries()){
    const selected=i===active;node.classList.toggle("is-active",selected);
    node.setAttribute("aria-selected",String(selected));
    if(selected){
     search.setAttribute("aria-activedescendant",node.id);
     node.scrollIntoView({block:"nearest"});
    }
   }
  };
  const open=()=>{
   const query=search.value.trim();
   choices=[{value:"",title:"Todos os jogadores",detail:"Mostrar o microciclo completo"}];
   for(const player of players||[]){
    if(matchesPlayer(player.name,query))choices.push({
     value:player.name,title:player.name,detail:"Filtrar microciclo semanal"
    });
   }
   results.replaceChildren();active=-1;search.removeAttribute("aria-activedescendant");
   for(const [i,item] of choices.entries()){
    const btn=el("button","tm-db-player-option");btn.type="button";
    btn.id="tm-db-player-option-"+i;
    btn.setAttribute("role","option");btn.setAttribute("aria-selected","false");
    btn.append(el("strong","tm-db-player-option-title",item.title),el("small","tm-db-player-option-detail",item.detail));
    btn.addEventListener("mousedown",event=>event.preventDefault());
    btn.addEventListener("click",()=>choose(item.value));
    results.append(btn);
   }
   if(choices.length===1&&query){
    results.append(el("p","tm-db-player-option-empty","Nenhum jogador encontrado."));
   }
   results.hidden=false;search.setAttribute("aria-expanded","true");position();
  };
  search.addEventListener("focus",open);
  search.addEventListener("click",open);
  search.addEventListener("input",()=>{
   playerQuery=search.value;applyPlayerFilter();open();
  });
  search.addEventListener("keydown",event=>{
   if(event.key==="Escape"){if(!results.hidden){event.preventDefault();close();}return;}
   if(event.key==="Tab"){close();return;}
   if(event.key==="ArrowDown"||event.key==="ArrowUp"){
    event.preventDefault();if(results.hidden)open();
    highlight(active+(event.key==="ArrowDown"?1:-1));
   }else if(event.key==="Enter"&&!results.hidden&&active>=0){
    event.preventDefault();choose(choices[active].value);
   }
  });
  const outside=event=>{
   if(!results.hidden&&event.target!==search&&!results.contains(event.target))close();
  };
  const onScroll=event=>{
   if(!results.hidden&&event.target!==results&&!results.contains(event.target))close();
  };
  document.addEventListener("pointerdown",outside);
  document.addEventListener("scroll",onScroll,true);
  window.addEventListener("resize",position);
  dashboardPickerCleanup=()=>{
   document.removeEventListener("pointerdown",outside);
   document.removeEventListener("scroll",onScroll,true);
   window.removeEventListener("resize",position);results.remove();
  };
 }
 function renderTable(data){dashboardPickerCleanup?.();dashboardPickerCleanup=null;const head=$("tm-db-thead"),body=$("tm-db-tbody");head.replaceChildren();body.replaceChildren();const today=data.today;const header=el("tr");const name=el("th","tm-db-name-cell");const searchWrap=el("div","tm-db-search-wrap");const glyph=el("span","tm-db-search-glyph");
 glyph.setAttribute("aria-hidden","true");glyph.innerHTML='<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="10.5" cy="10.5" r="6"/><path d="m15 15 4.5 4.5"/></svg>';
 const search=el("input","tm-db-search");search.type="search";search.placeholder="Pesquisar cliente";
 search.setAttribute("role","combobox");search.setAttribute("aria-autocomplete","list");
 search.setAttribute("aria-haspopup","listbox");search.setAttribute("aria-controls","tm-db-player-results");
 search.setAttribute("aria-expanded","false");search.setAttribute("aria-label","Filtrar jogadores da matriz");
 search.autocomplete="off";search.value=playerQuery;
 searchWrap.append(glyph,search);name.append(searchWrap);header.append(name);
 const days=Array.from({length:7},(_,i)=>shifted(weekMonday,i));for(const [i,day] of days.entries()){const th=el("th",day===today?"tm-db-today":"");const lab=el("div","tm-db-date",["Seg","Ter","Qua","Qui","Sex","Sáb","Dom"][i]);const d=el("div","tm-db-day",dateLabel(day));const ico=el("div","tm-db-five-cols tm-db-icon-row");for(const kind of icons){const slot=el("span");slot.append(hugeIcon(kind));ico.append(slot);}th.append(lab,d,ico);header.append(th);}head.append(header);
 for(const player of data.players||[]){const tr=el("tr");tr.dataset.name=player.name;const first=el("td","tm-db-name-cell");const btn=el("button","tm-db-player-name");const avatar=el("span","tm-db-avatar");avatar.setAttribute("aria-hidden","true");avatar.textContent=player.name.split(/\s+/).slice(0,2).map(n=>n[0]||"").join("").toUpperCase();if(player.has_photo&&(player.user_id||player.photo_url)){const img=el("img","tm-db-avatar-photo");img.src=player.photo_url||"/api/players/"+encodeURIComponent(player.user_id)+"/photo?thumb=1";img.alt="";img.loading="lazy";img.addEventListener("error",()=>img.remove());avatar.append(img);}btn.append(avatar,el("span","tm-db-player-text",player.name));btn.addEventListener("click",()=>openPlayers(player.id));first.append(btn);tr.append(first);for(const item of player.days){const td=el("td",item.date===today?"tm-db-today":"");const isOff=Boolean(item.is_off)||["Off","Off (+1)","Off (+2)"].includes(item.classification);
 const state=item.classification==="MD"?" tm-db-match":isOff?" tm-db-off":item.classification==="Geral"?" tm-db-general":"";
 const pendingGeneral=Boolean(item.needs_confirmation)&&item.classification==="Geral";
 const cell=el("button","tm-db-cell"+state+(pendingGeneral?" tm-db-general-pending":""));cell.type="button";
 cell.setAttribute("aria-label",player.name+", "+item.date+", "+(pendingGeneral?"Geral, por definir":item.classification||"sem MD"));
 if(pendingGeneral){
  const stateHeading=el("span","tm-db-pending-state");
  stateHeading.append(el("span","tm-db-md","Geral"),el("span","tm-db-pending-hint","por definir"));
  cell.append(stateHeading);
 }else cell.append(el("span","tm-db-md",item.classification||"—"));const dots=el("span","tm-db-five-cols tm-db-dots");for(const meal of meals){const value=item.colors?.[meal];const dot=el("span","tm-db-dot "+(value?("tm-db-"+value):"tm-db-none-dot"));dot.title=({breakfast:"Pequeno-almoço",lunch:"Almoço",snack:"Lanche",dinner:"Jantar",supper:"Ceia"}[meal]||meal)+": "+(value||"não prescrito");dots.append(dot);}cell.append(dots);cell.addEventListener("click",()=>openPlayers(player.id,item.date));td.append(cell);tr.append(td);}body.append(tr);}
 const applyPlayerFilter=()=>{
  let count=0;
  for(const tr of body.children){
   tr.hidden=!matchesPlayer(tr.dataset.name,playerQuery);
   if(!tr.hidden)count++;
  }
  $("tm-db-count").textContent=count+" jogador"+(count===1?"":"es");
 };
 setupDashboardPlayerPicker(search,data.players||[],applyPlayerFilter);
 applyPlayerFilter();
 $("tm-db-week-title").textContent=dateLabel(days[0])+" – "+dateLabel(days[6]);
 renderMobileWeek(data,days,today);
 }
 /* Telemóvel: escolhe-se o dia e cada jogador mostra a classificação com as
    cores das refeições (mesmos dados e cliques da grelha do computador). */
 let mobileDay=null,mobileQuery="";
 function renderMobileWeek(data,days,today){
  const grid=document.querySelector("#tm-dashboard .tm-db-grid-scroll");
  if(!grid)return;
  let host=$("tm-db-mobile-week");
  if(!host){host=el("div","tm-db-mobile-week");host.id="tm-db-mobile-week";grid.after(host);}
  if(!days.includes(mobileDay))mobileDay=days.includes(today)?today:days[0];
  host.replaceChildren();
  const chips=el("div","tm-db-mw-days");chips.setAttribute("role","tablist");chips.setAttribute("aria-label","Dia da semana");
  for(const [i,day] of days.entries()){
   const chip=el("button","tm-db-mw-day"+(day===today?" is-today":""));chip.type="button";chip.setAttribute("role","tab");
   chip.setAttribute("aria-selected",String(day===mobileDay));
   chip.append(el("span","",["Seg","Ter","Qua","Qui","Sex","Sáb","Dom"][i]),el("small","",day.slice(8,10)));
   chip.addEventListener("click",()=>{mobileDay=day;renderMobileWeek(data,days,today);});
   chips.append(chip);
  }
  const tools=el("div","tm-db-mw-tools");
  const search=el("input","tm-db-mw-search");search.type="search";search.placeholder="Pesquisar cliente";search.value=mobileQuery;
  search.setAttribute("aria-label","Filtrar jogadores");
  const iconRow=el("div","tm-db-mw-icons");
  for(const kind of icons){const slot=el("span");slot.append(hugeIcon(kind));iconRow.append(slot);}
  tools.append(search,iconRow);
  const list=el("div","tm-db-mw-list");
  const paintRows=()=>{
   list.replaceChildren();
   for(const player of data.players||[]){
    if(!matchesPlayer(player.name,mobileQuery))continue;
    const item=(player.days||[]).find(x=>x.date===mobileDay);
    if(!item)continue;
    const row=el("div","tm-db-mw-row");
    const who=el("button","tm-db-mw-who");who.type="button";
    const avatar=el("span","tm-db-avatar");avatar.setAttribute("aria-hidden","true");
    avatar.textContent=player.name.split(/\s+/).slice(0,2).map(n=>n[0]||"").join("").toUpperCase();
    if(player.has_photo&&(player.user_id||player.photo_url)){const img=el("img","tm-db-avatar-photo");img.src=player.photo_url||"/api/players/"+encodeURIComponent(player.user_id)+"/photo?thumb=1";img.alt="";img.loading="lazy";img.addEventListener("error",()=>img.remove());avatar.append(img);}
    who.append(avatar,el("span","tm-db-mw-name",player.name));
    who.addEventListener("click",()=>openPlayers(player.id));
    const isOff=Boolean(item.is_off)||["Off","Off (+1)","Off (+2)"].includes(item.classification);
    const state=item.classification==="MD"?" tm-db-match":isOff?" tm-db-off":item.classification==="Geral"?" tm-db-general":"";
    const pending=Boolean(item.needs_confirmation)&&item.classification==="Geral";
    const cell=el("button","tm-db-cell tm-db-mw-cell"+state+(pending?" tm-db-general-pending":""));cell.type="button";
    cell.setAttribute("aria-label",player.name+", "+item.date+", "+(pending?"Geral, por definir":item.classification||"sem MD"));
    const label=el("span","tm-db-mw-label");
    label.append(el("span","tm-db-md",pending?"Geral":(item.classification||"—")));
    if(pending)label.append(el("span","tm-db-pending-hint","por definir"));
    const dots=el("span","tm-db-five-cols tm-db-dots");
    for(const meal of meals){const value=item.colors?.[meal];dots.append(el("span","tm-db-dot "+(value?("tm-db-"+value):"tm-db-none-dot")));}
    cell.append(label,dots);
    cell.addEventListener("click",()=>openPlayers(player.id,item.date));
    row.append(who,cell);list.append(row);
   }
   if(!list.childNodes.length)list.append(el("p","tm-db-none","Sem jogadores."));
  };
  search.addEventListener("input",()=>{mobileQuery=search.value;paintRows();});
  paintRows();
  host.append(chips,tools,list);
 }
 async function load(){const id=++seq;if(!weekMonday)weekMonday=monday(dateParts(new Date()));$("tm-db-error").textContent="";$("tm-db-recent").replaceChildren(el("p","tm-loading","A carregar respostas…"));const res=await request("/api/v2/admin/dashboard?week="+encodeURIComponent(weekMonday)+"&scope="+window.tmDashboardClientScope());if(id!==seq)return;cache=res;renderTable(res);paintEvents(res);}
 $("tm-db-prev").addEventListener("click",()=>{weekMonday=shifted(weekMonday,-7);load().catch(showError);});
 $("tm-db-next").addEventListener("click",()=>{weekMonday=shifted(weekMonday,7);load().catch(showError);});
 $("tm-db-go-today").addEventListener("click",()=>{weekMonday=monday(dateParts(new Date()));load().catch(showError);});
})();

/* Dashboard Hoje — a single daily view of the two existing sources:
   Agendamentos provides booking times; Planeamento/Clientes provide athlete
   activities. This component never writes or duplicates booking validation. */
(()=>{
 const $=id=>document.getElementById(id);
 if(!$("tm-db-miniagenda"))return;
 const lisbon=new Intl.DateTimeFormat("en-GB",{timeZone:"Europe/Lisbon",year:"numeric",month:"2-digit",day:"2-digit"});
 const titleFmt=new Intl.DateTimeFormat("pt-PT",{timeZone:"UTC",day:"numeric",month:"long",year:"numeric"});
 const longFmt=new Intl.DateTimeFormat("pt-PT",{timeZone:"UTC",weekday:"long",day:"numeric",month:"long",year:"numeric"});
 function today(){
  const p=Object.fromEntries(lisbon.formatToParts(new Date()).map(x=>[x.type,x.value]));
  return p.year+"-"+p.month+"-"+p.day;
 }
 function toDate(day){return new Date(day+"T12:00:00Z");}
 function shift(day,amount){
  const date=toDate(day);date.setUTCDate(date.getUTCDate()+amount);
  return date.toISOString().slice(0,10);
 }
 function fullDate(day){
  const bits=Object.fromEntries(longFmt.formatToParts(toDate(day)).map(x=>[x.type,x.value]));
  return bits.weekday+", "+bits.day+" "+bits.month+" "+bits.year;
 }
 function el(tag,cls,text){
  const element=document.createElement(tag);
  if(cls)element.className=cls;
  if(text!==undefined)element.textContent=String(text);
  return element;
 }
 function bookingsLink(day,create=false){
  const query=new URLSearchParams({date:day,view:"day"});
  if(create)query.set("new","1");
  return "/admin-appointments?"+query.toString()+"#agenda";
 }
 const iconNames={appointment:"calendar03",assessment:"chartEvaluation",game:"football",travel:"airplane01",other:"calendar03",birthday:"cake",meeting:"calendar03",training:"chartEvaluation","internal-other":"calendar03"};
 let day=today(),loading=false,sequence=0,rows=[],failures=[];
 function merge(bookings,activity,internalEvents=[],clientBirthdays=[]){
  const merged=[];
  for(const b of bookings){
   if(b.status!=="scheduled"||b.date!==day)continue;
   const isAssessment=b.service_category==="Avaliações" || (
    !b.service_category && /avalia[çc][ãa]o|antropometr/i.test(b.service_name||"")
   );
   merged.push({
    type:isAssessment?"assessment":"appointment",
    title:b.service_name||"Marcação",
    person:b.display_name||b.customer_name||"Cliente",
    professional:b.professional_name||"",
    time:b.start||"",end:b.end||"",
    label:b.confirmed?"Confirmada":"Agendada",
    href:bookingsLink(day),lane:"agenda"
   });
  }
  for(const match of activity.games||[]){
   merged.push({type:"game",title:"Jogo",person:match.name,athleteId:match.athlete_id,
    time:match.time||"",label:"",lane:"players"});
  }
  for(const event of activity.events||[]){
   const type=event.kind==="travel"?"travel":"other";
   merged.push({type,title:event.title||(type==="travel"?"Viagem":"Evento"),
    person:event.name,athleteId:event.athlete_id,
    time:"",moment:event.session==="morning"?"Manhã":event.session==="afternoon"?"Tarde":"",label:"",lane:"players"});
  }
  for(const person of activity.birthdays||[]){
   merged.push({type:"birthday",title:"Aniversário",
    person:person.name,athleteId:person.athlete_id,time:"",moment:"Dia todo",label:"",lane:"players"});
  }
  // Aniversários de clientes de consulta: coluna Agenda, dia todo; abre o perfil.
  for(const client of clientBirthdays){
   merged.push({type:"birthday",title:client.age?"Aniversário · "+client.age+" anos":"Aniversário",
    person:client.name,clientId:client.id,time:"",moment:"Dia todo",label:"",lane:"agenda"});
  }
  const eventKinds={meeting:"Reunião",training:"Formação",travel:"Deslocação",other:"Evento"};
  for(const event of internalEvents){
   merged.push({
    type:event.kind==="other"?"internal-other":event.kind,
    title:event.title,
    context:[eventKinds[event.kind]||"Evento",(event.block_professional_names||[]).length?"agenda bloqueada":event.participants].filter(Boolean).join(" · "),
    professional:(event.block_professional_names||[]).join(", "),
    blocking:(event.block_professional_names||[]).length>0,
    time:event.starts_at||"",end:event.ends_at||"",
    label:"",lane:"agenda",
    href:"/admin-appointments?"+new URLSearchParams({date:day,view:"day"})+"#agenda"
   });
  }
  merged.sort((a,b)=>{
   const at=/^[0-9]{2}:[0-9]{2}$/.test(a.time||"")?a.time:"99:99";
   const bt=/^[0-9]{2}:[0-9]{2}$/.test(b.time||"")?b.time:"99:99";
   return at.localeCompare(bt)||a.title.localeCompare(b.title,"pt");
  });
  return merged;
 }
 function row(item){
  const target=item.href?el("a","tm-db-activity-row"):el("button","tm-db-activity-row");
  target.classList.add("is-"+item.type);
  if(item.href)target.href=item.href;
  else{
   target.type="button";
   target.addEventListener("click",()=>item.clientId
    ?window.tmOpenConsultClient?.(item.clientId)
    :window.tmDashboardOpenActivity?.(item.athleteId,day));
  }
  const icon=el("span","tm-db-activity-icon");
  const svg=window.tmDashboardActivityIcon?.(iconNames[item.type]);
  if(svg)icon.append(svg);

  // One hierarchy for every event: person first, then service/type and
  // (only when available) the responsible professional. When an event has
  // no associated person, keep its real title instead of inventing one.
  const hasPerson=Boolean(item.person);
  const details=el("span","tm-db-activity-copy");
  details.append(el("strong","tm-db-activity-name",item.person||item.title));
  if(hasPerson&&item.title)details.append(el("span","tm-db-activity-service",item.title));
  if(!hasPerson&&item.context)details.append(el("span","tm-db-activity-service",item.context));
  if(item.professional)details.append(el("small","tm-db-activity-professional",item.professional));

  // Time/moment is secondary information, not a fixed-width left column.
  // Informational status pills belong exclusively to bookings (including
  // scheduled assessments), never to games, birthdays or other events.
  const meta=el("span","tm-db-activity-meta");
  const whenText=item.time+(item.end?"–"+item.end:"")||item.moment||"";
  if(whenText)meta.append(el("span","tm-db-activity-time",whenText));
  const isBooking=item.type==="appointment"||item.type==="assessment";
  if(isBooking&&item.label){
   const status=el("span","tm-db-activity-status",item.label);
   // Confirmada só quando o cliente confirma ou a equipa assinala; o pagamento não conta.
   status.dataset.state=item.label==="Confirmada"?"positive":
    item.label==="Agendada"||item.label==="Por confirmar"?"pending":"neutral";
   meta.append(status);
  }
  target.append(icon,details);
  if(meta.childNodes.length){
   target.classList.add("has-meta");
   target.append(meta);
  }
  target.setAttribute("aria-label",
   [item.person||item.title,hasPerson?item.title:item.context||"",item.professional,whenText,
    isBooking?item.label:""].filter(Boolean).join(" · "));
  return target;
 }
 // Cap only a long list, at the measured height of complete event cards.
 // Show three full cards on mobile or four on desktop, with no wasted space.
 let activityMeasureQueued=false;
 const activityObserver=typeof ResizeObserver==="function"
  ?new ResizeObserver(()=>scheduleActivityMeasure()):null;
 function scheduleActivityMeasure(){
  if(activityMeasureQueued)return;
  activityMeasureQueued=true;
  requestAnimationFrame(()=>{activityMeasureQueued=false;measureActivityHeight();});
 }
 function measureActivityHeight(){
  const host=$("tm-db-miniagenda-bookings");
  if(!host||!host.offsetWidth||host.classList.contains("tm-db-timeline-host"))return;
  const items=Array.from(host.children).filter(node=>node.classList.contains("tm-db-activity-row"));
  const count=window.matchMedia("(max-width:650px)").matches?3:4;
  host.classList.remove("is-scrollable");
  host.style.removeProperty("--tm-db-activity-max-height");
  host.removeAttribute("tabindex");
  host.removeAttribute("aria-label");
  if(items.length<=count)return;
  const heights=items.slice(0,count).map(node=>node.getBoundingClientRect().height);
  if(heights.some(height=>height<=0))return;
  const gap=Number.parseFloat(getComputedStyle(host).rowGap)||0;
  // Rounded-up fractional text geometry keeps the bottom border fully visible.
  const max=Math.ceil(heights.reduce((total,height)=>total+height,0)+(count-1)*gap+1);
  host.style.setProperty("--tm-db-activity-max-height",max+"px");
  host.classList.add("is-scrollable");
  host.setAttribute("tabindex","0");
  host.setAttribute("aria-label","Acontecimentos do dia; desliza para consultar os restantes");
 }
 window.addEventListener("resize",scheduleActivityMeasure,{passive:true});
 document.fonts?.ready.then(scheduleActivityMeasure);
 /* Linha do tempo do Início: Agenda (marcações e reuniões) | Jogadores.
    Só desenha os mesmos dados; não cria nem valida marcações. */
 let activeLane="agenda";
 const minutesOf=value=>{const m=/^([0-9]{2}):([0-9]{2})$/.exec(value||"");return m?Number(m[1])*60+Number(m[2]):null;};
 function lisbonMinutes(){
  const p=Object.fromEntries(new Intl.DateTimeFormat("en-GB",{timeZone:"Europe/Lisbon",hour:"2-digit",minute:"2-digit",hourCycle:"h23"}).formatToParts(new Date()).map(x=>[x.type,x.value]));
  return Number(p.hour)*60+Number(p.minute);
 }
 // Only local presentation state; scale never changes event times or payloads.
 const scaleKey="tm-admin-timeline-scale";
 const minScale=.6,maxScale=2.2;
 const clampScale=value=>Math.max(minScale,Math.min(maxScale,value));
 let timelineScale=1;
 try{const saved=Number(localStorage.getItem(scaleKey));if(saved>0&&Number.isFinite(saved))timelineScale=clampScale(saved);}catch(_e){}
 let timelineView=null,timelineDay=null,timelineTop=null;
 const basePpm=()=>window.matchMedia("(max-width:650px)").matches?1.05:1.3;
 const ppm=()=>basePpm()*timelineScale;
 function storeScale(){try{localStorage.setItem(scaleKey,String(timelineScale));}catch(_e){}}
 function visibleTimeline(view){
  return Boolean(view?.viewport.isConnected&&view.viewport.clientHeight>0&&view.viewport.clientWidth>0&&view.viewport.scrollHeight>view.viewport.clientHeight);
 }
 function rememberTimeline(){
  if(timelineView?.positioned&&visibleTimeline(timelineView)&&timelineDay===day)
   timelineTop=timelineView.viewport.scrollTop/timelineView.ppm;
 }
 function resetTimelinePosition(){
  timelineDay=null;timelineTop=null;
 }
 function positionTimeline(view,minute){
  // A hidden dashboard has no scroll geometry. Never save its initial
  // zero as a deliberate scroll position, or consume the requested anchor.
  const attempt=()=>{
   if(timelineView!==view||!view.viewport.isConnected){view.positionObserver?.disconnect();return;}
   if(view.positioned||!visibleTimeline(view))return;
   view.viewport.scrollTop=minute*view.ppm;
   view.positioned=true;
   view.positionObserver?.disconnect();
  };
  if(typeof ResizeObserver==="function"){
   view.positionObserver=new ResizeObserver(attempt);
   view.positionObserver.observe(view.viewport);
  }
  requestAnimationFrame(attempt);
 }
 function placeColumns(items,pixelsPerMinute){
  // Pack connected groups using the actual displayed height, including
  // the minimum hit area of very short items. Keep columns consistent
  // across a group so staggered cards cannot overlap horizontally.
  let group=[],ends=[],groupEnd=-1;
  const finish=()=>{for(const it of group)it.cols=ends.length;};
  for(const it of items){
   const displayEnd=it.start+Math.max(it.end-it.start,28/pixelsPerMinute);
   if(it.start>=groupEnd){finish();group=[];ends=[];groupEnd=-1;}
   let col=ends.findIndex(end=>end<=it.start);
   if(col<0){col=ends.length;ends.push(displayEnd);}else ends[col]=displayEnd;
   it.col=col;group.push(it);groupEnd=Math.max(groupEnd,displayEnd);
  }
  finish();
 }
 function applyTimelineScale(view,value,anchorY,anchorMinute){
  if(!view||!view.viewport.isConnected)return;
  const old=view.ppm;
  const y=Number.isFinite(anchorY)?anchorY:view.viewport.clientHeight/2;
  const minute=Number.isFinite(anchorMinute)?anchorMinute:(view.viewport.scrollTop+y)/old;
  timelineScale=clampScale(value);view.ppm=ppm();
  view.holder.style.setProperty("--tl-ppm",view.ppm+"px");
  for(const items of Object.values(view.lanes)){
   placeColumns(items,view.ppm);
   for(const x of items){
    x.slot.style.setProperty("--tl-col",String(x.col));
    x.slot.style.setProperty("--tl-cols",String(x.cols));
    x.slot.classList.toggle("is-narrow",x.cols>1);
    x.slot.classList.toggle("is-compact",(x.end-x.start)*view.ppm<60);
    x.slot.classList.toggle("is-tiny",(x.end-x.start)*view.ppm<43);
   }
  }
  if(view.fit)view.holder.style.setProperty("--tl-fit-h",Math.round((view.fit[1]-view.fit[0])*view.ppm+18)+"px");
  if(view.emptyNote){
   const t=day===today()?Math.max(0,lisbonMinutes()-view.emptyHeight/2/view.ppm):9*60;
   view.emptyNote.style.setProperty("top",Math.round(t*view.ppm+view.emptyHeight/2-48)+"px");
  }
  view.minus.disabled=timelineScale<=minScale+.001;
  view.plus.disabled=timelineScale>=maxScale-.001;
  view.viewport.scrollTop=Math.max(0,minute*view.ppm-y);
 }
 function bindTimelinePinch(view){
  const viewport=view.viewport;
  let pinch=null,blockClickUntil=0;
  const distance=t=>Math.hypot(t[0].clientX-t[1].clientX,t[0].clientY-t[1].clientY);
  const center=t=>(t[0].clientY+t[1].clientY)/2-viewport.getBoundingClientRect().top;
  viewport.addEventListener("touchstart",event=>{
   if(event.touches.length!==2)return;
   const d=distance(event.touches);if(d<8)return;
   const y=center(event.touches);
   pinch={distance:d,scale:timelineScale,minute:(viewport.scrollTop+y)/view.ppm};
   if(event.cancelable)event.preventDefault();
  },{passive:false});
  viewport.addEventListener("touchmove",event=>{
   if(!pinch||event.touches.length!==2)return;
   if(event.cancelable)event.preventDefault();
   applyTimelineScale(view,pinch.scale*distance(event.touches)/pinch.distance,center(event.touches),pinch.minute);
  },{passive:false});
  const finish=event=>{
   if(!pinch||event.touches.length>=2)return;
   pinch=null;blockClickUntil=Date.now()+350;storeScale();
  };
  viewport.addEventListener("touchend",finish);
  viewport.addEventListener("touchcancel",finish);
  viewport.addEventListener("click",event=>{
   if(pinch||Date.now()<blockClickUntil){event.preventDefault();event.stopPropagation();}
  },true);
 }
 // Início › Hoje (27/12/2026, canvas aprovado): um só calendário do dia, como o Google Calendar. As marcações,
 // reuniões e coisas dos jogadores ficam na mesma coluna; cada nutricionista na sua cor (a de Agendamentos),
 // os jogadores a verde, os aniversários em cima («todo o dia»). Na legenda, tocar numa nutricionista mostra ou
 // esconde a sua agenda (fica guardado neste navegador).
 const hiddenProsKey="tm-db-hidden-pros";
 function hiddenPros(){try{return new Set(JSON.parse(localStorage.getItem(hiddenProsKey)||"[]"));}catch(_e){return new Set();}}
 function setHiddenPros(set){try{localStorage.setItem(hiddenProsKey,JSON.stringify([...set]));}catch(_e){}}
 function toneOf(item){
  if(item.lane!=="agenda")return "players";
  if(item.type==="birthday")return "birthday";
  if((item.type==="appointment"||item.type==="assessment")&&item.professional)return window.TMProColors?.key(item.professional)||"none";
  return "none";
 }
 function timeline(holder){
  const hidden=hiddenPros();
  // 27/12/2026 (Raquel): todas as agendas aparecem sempre na legenda (como no Google Calendar), mesmo sem nada
  // marcado nesse dia; tocar mostra ou esconde. «Jogadores» também se pode esconder.
  const pros=[...new Set([...agendaNames,...rows.filter(x=>(x.type==="appointment"||x.type==="assessment")&&x.professional).map(x=>x.professional)])].sort((a,b)=>a.localeCompare(b,"pt"));
  const PLAYERS="__jogadores";
  const shown=rows.filter(x=>!((x.type==="appointment"||x.type==="assessment")&&x.professional&&hidden.has(x.professional))&&!(x.lane!=="agenda"&&hidden.has(PLAYERS)));
  const timed=[],allDay=[];
  for(const item of shown){
   const start=minutesOf(item.time);
   if(start===null){allDay.push(item);continue;}
   let end=minutesOf(item.end);
   if(end===null||end<=start)end=start+60;
   timed.push({item,start,end});
  }
  const lanes={all:timed};
  // The entire civil day remains available, even without events.
  const first=0,last=24*60;
  // 19/12/2026: no computador, a grelha mostra só as horas que interessam (1 h antes da
  // primeira marcação até 1 h depois da última); sem nada marcado fica baixa, só com a
  // linha da hora atual e uma frase. As horas e os dados das marcações não mudam.
  // 27/12/2026 (Raquel): o calendário fica sempre igual, mesmo num dia sem nada — mostra as horas do dia
  // à volta da hora atual; o «sem marcações» diz-se no resumo.
  const emptyGrid=false,emptyDay=false;
  let fitFrom,fitTo;
  if(timed.length){
   fitFrom=Math.max(first,Math.floor(Math.min(...timed.map(x=>x.start))/60)*60-60);
   fitTo=Math.min(last,Math.ceil(Math.max(...timed.map(x=>x.end))/60)*60+60);
  }else{
   // Mesma altura de um dia normal: 4 horas (a partir de 1 h antes da hora atual; noutro dia, das 9:00 às 13:00).
   // As outras horas continuam a um deslize de distância.
   fitFrom=day===today()?Math.min(last-4*60,Math.max(first,Math.floor(lisbonMinutes()/60)*60-60)):9*60;
   fitTo=fitFrom+4*60;
  }
  const emptyHeight=170;
  const initialMinute=emptyGrid?(day===today()?Math.max(0,lisbonMinutes()-emptyHeight/2/ppm()):9*60):
   fitFrom;
  holder.classList.toggle("is-empty-grid",emptyGrid);
  holder.classList.toggle("is-fitted",!emptyGrid);
  holder.classList.add("tm-db-timeline-host","is-one-lane");
  holder.style.setProperty("--tl-first",String(first));
  holder.style.setProperty("--tl-span",String(last-first));
  const tabs=document.querySelector("#tm-db-miniagenda .tm-db-lane-tabs");
  if(tabs)tabs.hidden=true;
  // Legenda: uma pílula por nutricionista com marcações neste dia (toca para mostrar/esconder) e os jogadores.
  const legend=el("div","tm-db-tl-legend");legend.setAttribute("role","group");legend.setAttribute("aria-label","Agendas visíveis");
  for(const name of pros){
   const on=!hidden.has(name);
   const chip=el("button","tm-db-tl-key is-c-"+(window.TMProColors?.key(name)||"none"));chip.type="button";
   chip.setAttribute("aria-pressed",String(on));chip.title=on?"Esconder a agenda de "+name:"Mostrar a agenda de "+name;
   chip.append(el("span","tm-db-tl-dot"),document.createTextNode(name));
   chip.addEventListener("click",()=>{const set=hiddenPros();if(set.has(name))set.delete(name);else set.add(name);setHiddenPros(set);rememberTimeline();paint();});
   legend.append(chip);
  }
  {
   const on=!hidden.has(PLAYERS);
   const k=el("button","tm-db-tl-key is-players");k.type="button";
   k.setAttribute("aria-pressed",String(on));k.title=on?"Esconder os jogadores":"Mostrar os jogadores";
   k.append(el("span","tm-db-tl-dot"),document.createTextNode("Jogadores"));
   k.addEventListener("click",()=>{const set=hiddenPros();if(set.has(PLAYERS))set.delete(PLAYERS);else set.add(PLAYERS);setHiddenPros(set);rememberTimeline();paint();});
   legend.append(k);
  }
  holder.append(legend);
  const controls=el("div","tm-db-tl-scale");
  controls.setAttribute("role","group");controls.setAttribute("aria-label","Escala horária");
  const minus=el("button","","−"),plus=el("button","","+");
  minus.type=plus.type="button";
  minus.setAttribute("aria-label","Condensar horas");minus.title="Condensar horas";
  plus.setAttribute("aria-label","Expandir horas");plus.title="Expandir horas";
  controls.append(minus,plus);legend.append(controls);

  const paintTone=(card,item)=>{card.classList.add("tm-db-tone","is-c-"+toneOf(item));return card;};
  if(allDay.length){
   const strip=el("div","tm-db-tl-allday");
   strip.append(el("span","tm-db-tl-gutter","todo o dia"));
   const cell=el("div","tm-db-tl-allday-lane");cell.dataset.lane="all";
   for(const item of allDay)cell.append(paintTone(row(item),item));
   strip.append(cell);
   holder.append(strip);
  }
  const grid=el("div","tm-db-tl-grid");
  const gutter=el("div","tm-db-tl-gutter tm-db-tl-hours");
  for(let m=first;m<=last;m+=60){
   const label=el("span","tm-db-tl-hour",String(m/60).padStart(2,"0")+":00");
   label.style.setProperty("--tl-at",String(m-first));
   gutter.append(label);
  }
  grid.append(gutter);
  {
   const lane=el("div","tm-db-tl-lane");lane.dataset.lane="all";
   const items=lanes.all.sort((a,b)=>a.start-b.start||a.end-b.end);
   placeColumns(items,ppm());
   for(const x of items){
    const slot=el("div","tm-db-tl-item");
    slot.style.setProperty("--tl-at",String(x.start-first));
    slot.style.setProperty("--tl-len",String(x.end-x.start));
    slot.style.setProperty("--tl-col",String(x.col));
    slot.style.setProperty("--tl-cols",String(x.cols));
    if(x.end-x.start<60)slot.classList.add("is-short");
    if(x.cols>1)slot.classList.add("is-narrow");
    const card=paintTone(row(x.item),x.item);
    if(x.item.blocking)card.classList.add("is-blocking");
    x.slot=slot;slot.append(card);lane.append(slot);
   }
   grid.append(lane);
  }
  let emptyNote=null;
  if(emptyDay){emptyNote=el("p","tm-db-tl-allempty","Sem eventos nem marcações");grid.append(emptyNote);}
  if(day===today()){
   const now=lisbonMinutes();
   if(now>=first&&now<=last){
    const line=el("div","tm-db-tl-now");
    line.style.setProperty("--tl-at",String(now-first));
    const nowLabel=el("span","tm-db-tl-now-label","");line.append(nowLabel);
    grid.append(line);
    /* 01/12: como no Calendário do iOS, a hora do eixo que ficaria por baixo da hora atual esconde-se (ex.: 14:15 esconde 14:00). */
    const paintNow=()=>{
     if(line.__started&&!line.isConnected){clearInterval(line.__tick);return;}
     line.__started=line.isConnected||line.__started;
     const t=lisbonMinutes();
     if(t<first||t>last){line.hidden=true;return;}
     line.hidden=false;line.style.setProperty("--tl-at",String(t-first));
     nowLabel.textContent=String(Math.floor(t/60)).padStart(2,"0")+":"+String(t%60).padStart(2,"0");
     gutter.querySelectorAll(".tm-db-tl-hour").forEach(h=>{const at=Number(h.style.getPropertyValue("--tl-at"))+first;h.classList.toggle("is-near-now",Math.abs(at-t)<20);});
    };
    paintNow();line.__tick=setInterval(paintNow,30000);
   }
  }
  // Telemóvel (09/12/2026): lista compacta por ordem de hora (o CSS escolhe lista ou grelha).
  // 27/12/2026: uma só lista, com as mesmas cores do calendário.
  const list=el("div","tm-db-tl-list");
  {
   const lane=el("div","tm-db-tl-list-lane");lane.dataset.lane="all";
   for(const item of allDay)lane.append(paintTone(row(item),item));
   const items=[...timed].sort((a,b)=>a.start-b.start||a.end-b.end);
   const nowAt=day===today()?lisbonMinutes():null;
   let nowPlaced=nowAt===null;
   for(const x of items){
    if(!nowPlaced&&x.start>nowAt){lane.append(el("div","tm-db-tl-list-now"));nowPlaced=true;}
    const card=paintTone(row(x.item),x.item);if(x.item.blocking)card.classList.add("is-blocking");
    lane.append(card);
   }
   if(!nowPlaced&&items.length)lane.append(el("div","tm-db-tl-list-now"));
   // 28/12/2026: dia sem nada → quatro horas da grelha (como no computador), sem frase repetida.
   if(!items.length&&!allDay.length){
    lane.classList.add("is-free");
    const startH=nowAt===null?9:Math.min(20,Math.floor(nowAt/60));
    let hideNext=false;
    for(let h=startH;h<startH+4;h++){
     const hourRow=el("div","tm-db-tl-list-hour");hourRow.append(el("span","tm-db-tl-list-hour-label",String(h).padStart(2,"0")+":00"));
     if(hideNext){hourRow.classList.add("is-near-now");hideNext=false;}
     if(nowAt!==null&&Math.floor(nowAt/60)===h){
      const m=nowAt%60;if(m<20)hourRow.classList.add("is-near-now");else if(m>40)hideNext=true;
      const now=el("div","tm-db-tl-list-now is-free-now");now.style.setProperty("--tl-min",String(m));
      now.append(el("span","tm-db-tl-list-now-label",String(h).padStart(2,"0")+":"+String(m).padStart(2,"0")));
      hourRow.append(now);
     }
     lane.append(hourRow);
    }
   }
   list.append(lane);
  }
  holder.append(list);
  const viewport=el("div","tm-db-tl-viewport");
  viewport.tabIndex=0;viewport.setAttribute("role","region");
  viewport.setAttribute("aria-label","Horas do dia, das 00:00 às 24:00");
  viewport.append(grid);holder.append(viewport);
  const view={holder,viewport,lanes,minus,plus,ppm:ppm(),positioned:false,fit:fitTo===null?null:[fitFrom,fitTo],emptyGrid,emptyNote,emptyHeight};
  timelineView=view;
  if(emptyGrid)controls.hidden=true;
  const top=emptyGrid?initialMinute:timelineDay===day&&timelineTop!==null?timelineTop:initialMinute;
  timelineDay=day;timelineTop=null;
  applyTimelineScale(view,timelineScale,0,top);
  positionTimeline(view,top);
  minus.addEventListener("click",()=>{applyTimelineScale(view,timelineScale/1.25);storeScale();});
  plus.addEventListener("click",()=>{applyTimelineScale(view,timelineScale*1.25);storeScale();});
  bindTimelinePinch(view);
 }
 window.addEventListener("resize",()=>{
  const view=timelineView;if(!view?.viewport.isConnected||Math.abs(view.ppm-ppm())<.001)return;
  applyTimelineScale(view,timelineScale);
 },{passive:true});
 document.querySelectorAll("#tm-db-miniagenda .tm-db-lane-tabs [data-lane]").forEach(tab=>{
  tab.addEventListener("click",()=>{
   activeLane=tab.dataset.lane;
   const host=$("tm-db-miniagenda-bookings");
   if(host)host.dataset.activeLane=activeLane;
   tab.parentElement.querySelectorAll("[data-lane]").forEach(x=>x.setAttribute("aria-selected",String(x===tab)));
  });
 });
 function paint(){
  const headerParts=Object.fromEntries(titleFmt.formatToParts(toDate(day)).map(part=>[part.type,part.value]));
  const dateTitle=$("tm-db-miniagenda-selected-date");
  const isToday=day===today();
  const fullTitle=isToday?"Hoje":headerParts.day+" "+headerParts.month+" "+headerParts.year;
  const shortTitle=isToday?"Hoje":new Intl.DateTimeFormat("pt-PT",{day:"numeric",month:"short",timeZone:"UTC"}).format(toDate(day)).replace(/ de /g," ");
  dateTitle.replaceChildren(el("span","tm-db-date-full",fullTitle),el("span","tm-db-date-short",shortTitle));
  dateTitle.setAttribute("aria-label",isToday?"Hoje":fullDate(day));dateTitle.title=fullTitle;
  dateTitle.classList.toggle("is-today",isToday);
  // Telemóvel: o navegador mantém o tamanho; noutro dia mostra a data no lugar de «Hoje» (o toque volta a hoje).
  const todayBtn=$("tm-db-miniagenda-today");
  todayBtn.replaceChildren(el("span","tm-db-today-label","Hoje"),el("span","tm-db-today-day",isToday?"Hoje":new Intl.DateTimeFormat("pt-PT",{weekday:"short",day:"numeric",month:"numeric",timeZone:"UTC"}).format(toDate(day)).replace(".","").replace(",","")));
  todayBtn.setAttribute("aria-label",isToday?"Hoje":"Voltar a hoje ("+fullDate(day)+")");
  $("tm-db-miniagenda-prev").setAttribute("aria-label","Dia anterior a "+fullDate(day));
  $("tm-db-miniagenda-next").setAttribute("aria-label","Dia seguinte a "+fullDate(day));
  $("tm-db-miniagenda-new").dataset.bookingHref=bookingsLink(day,true);
  $("tm-db-miniagenda-new").dataset.date=day;

  const holder=$("tm-db-miniagenda-bookings");
  activityObserver?.disconnect();
  holder.classList.remove("is-scrollable");
  holder.style.removeProperty("--tm-db-activity-max-height");
  holder.removeAttribute("tabindex");
  holder.removeAttribute("aria-label");
  timelineView?.positionObserver?.disconnect();
  timelineView=null;
  holder.replaceChildren();
  holder.scrollTop=0;
  holder.setAttribute("aria-busy",String(loading));
  holder.classList.remove("tm-db-timeline-host");
  if(loading){
   holder.append(el("p","tm-db-activity-message tm-loading","A carregar acontecimentos…"));
   return;
  }
  if(failures.length){
   holder.append(el("p","tm-db-activity-message",
    "Não foi possível consultar "+failures.join(" e ")+"."));
  }
  timeline(holder);
  if(activityObserver){
   for(const item of holder.children){
    if(item.classList.contains("tm-db-activity-row"))activityObserver.observe(item);
   }
  }
  scheduleActivityMeasure();
 }
 // Resumo do dia debaixo do nome (27/12/2026): «Hoje: 2 consultas · 1 jogo · 1 aniversário».
 function paintDaySummary(list){
  const title=$("tm-db-greeting-title");if(!title)return;
  let line=$("tm-db-greeting-summary");
  if(!line){line=el("p","tm-db-greeting-summary");line.id="tm-db-greeting-summary";title.after(line);}
  const n=t=>list.filter(x=>t.includes(x.type)).length;
  const parts=[[n(["appointment","assessment"]),"consulta","consultas"],[n(["game"]),"jogo","jogos"],[n(["birthday"]),"aniversário","aniversários"],
   [n(["meeting","training","internal-other"]),"reunião","reuniões"]].filter(([k])=>k>0);
  line.replaceChildren();
  if(!parts.length){line.textContent="Hoje: sem marcações";return;}
  line.append("Hoje: ");
  parts.forEach(([k,one,many],i)=>{if(i)line.append(" · ");line.append(el("b","",k+" "+(k===1?one:many)));});
 }
 // Cores das profissionais (as de Agendamentos): carregam uma vez; sem acesso à agenda ficam as de sempre.
 var proColorsAsked=false,agendaNames=[];
 function loadProColors(){
  if(proColorsAsked||!window.TMProColors)return;proColorsAsked=true;
  fetch("/api/v2/admin/appointments/catalog",{credentials:"same-origin",cache:"no-store",headers:{Accept:"application/json"}})
   .then(r=>r.ok?r.json():null).then(d=>{if(d&&Array.isArray(d.professionals)){agendaNames=d.professionals.filter(p=>p.active!==false).map(p=>p.name).filter(Boolean);window.TMProColors.set(d.professionals);}}).catch(()=>{});
 }
 document.addEventListener("tm:pro-colors",()=>{if(!loading){rememberTimeline();paint();}});
 async function load(){
  rememberTimeline();
  loadProColors();
  const current=day,id=++sequence;loading=true;rows=[];failures=[];paint();
  const appointmentsQuery=new URLSearchParams({from:current,to:current,status:"scheduled"});
  const responses=await Promise.allSettled([
   fetch("/api/v2/admin/appointments/bookings?"+appointmentsQuery,{
    credentials:"same-origin",cache:"no-store",headers:{Accept:"application/json"}
   }).then(async res=>{if(!res.ok)throw Error("bookings");return res.json();}),
   fetch("/api/v2/admin/dashboard/activity?date="+encodeURIComponent(current)+"&scope="+(window.tmDashboardClientScope?.()||"all"),{
    credentials:"same-origin",cache:"no-store",headers:{Accept:"application/json"}
   }).then(async res=>{if(!res.ok)throw Error("activity");return res.json();}),
   fetch("/api/v2/admin/work/events?"+new URLSearchParams({from:current,to:current}),{
    credentials:"same-origin",cache:"no-store",headers:{Accept:"application/json"}
   }).then(async res=>{if(!res.ok)throw Error("internalEvents");return res.json();}),
   fetch("/api/v2/admin/consult-clients/birthdays?date="+encodeURIComponent(current),{
    credentials:"same-origin",cache:"no-store",headers:{Accept:"application/json"}
   }).then(async res=>{if(!res.ok)throw Error("clientBirthdays");return res.json();})
  ]);
  if(id!==sequence||day!==current)return;
  let bookings=[],activity={games:[],events:[],birthdays:[]};
  if(responses[0].status==="fulfilled"&&Array.isArray(responses[0].value?.bookings)){
   bookings=responses[0].value.bookings;
  }else failures.push("Agenda");
  if(responses[1].status==="fulfilled"&&Array.isArray(responses[1].value?.games)){
   activity=responses[1].value;
  }else failures.push("Planeamento");
  const internalEvents=responses[2].status==="fulfilled"&&Array.isArray(responses[2].value?.events)?
   responses[2].value.events:[];
  if(responses[2].status!=="fulfilled")failures.push("Eventos internos");
  const clientBirthdays=responses[3].status==="fulfilled"&&Array.isArray(responses[3].value?.birthdays)?
   responses[3].value.birthdays:[];
  rows=merge(bookings,activity,internalEvents,clientBirthdays);loading=false;paint();
  if(current===today())paintDaySummary(rows);
  window.tmDashboardWorkRefresh?.();
 }
 // Month picker is local navigation, not a booking action.
 const monthTrigger=$("tm-db-miniagenda-open");
 const monthDialog=el("dialog","tm-db-month-picker");
 monthDialog.setAttribute("aria-label","Escolher dia");
 const monthHead=el("div","tm-db-month-head");
 const monthPrev=el("button","","‹"),monthNext=el("button","","›"),monthTitle=el("strong");
 monthPrev.type=monthNext.type="button";
 monthPrev.setAttribute("aria-label","Mês anterior");monthNext.setAttribute("aria-label","Mês seguinte");
 monthTitle.setAttribute("aria-live","polite");
 monthHead.append(monthPrev,monthTitle,monthNext);
 const monthGrid=el("div","tm-db-month-grid");
 const monthToday=el("button","tm-db-month-today","Hoje");monthToday.type="button";
 monthDialog.append(monthHead,monthGrid,monthToday);
 $("tm-db-miniagenda").append(monthDialog);
 const monthFormat=new Intl.DateTimeFormat("pt-PT",{month:"long",year:"numeric",timeZone:"UTC"});
 let shownMonth;
 function monthStart(value){const d=toDate(value);d.setUTCDate(1);return d;}
 function chooseDay(value){
  resetTimelinePosition();day=value;monthDialog.close();
  load().catch(()=>{loading=false;failures=["a agenda"];paint();});
 }
 function paintMonth(){
  monthTitle.textContent=monthFormat.format(shownMonth);
  monthGrid.replaceChildren();
  for(const label of ["S","T","Q","Q","S","S","D"])monthGrid.append(el("span","tm-db-month-weekday",label));
  const offset=(shownMonth.getUTCDay()+6)%7;
  const count=new Date(Date.UTC(shownMonth.getUTCFullYear(),shownMonth.getUTCMonth()+1,0)).getUTCDate();
  for(let i=0;i<offset;i++)monthGrid.append(el("span"));
  for(let n=1;n<=count;n++){
   const date=new Date(shownMonth);date.setUTCDate(n);
   const iso=date.toISOString().slice(0,10);
   const btn=el("button","",n);btn.type="button";
   btn.setAttribute("aria-label",fullDate(iso));
   btn.setAttribute("aria-pressed",String(iso===day));
   if(iso===today())btn.setAttribute("aria-current","date");
   btn.addEventListener("click",()=>chooseDay(iso));monthGrid.append(btn);
  }
 }
 function changeMonth(delta){shownMonth.setUTCMonth(shownMonth.getUTCMonth()+delta);paintMonth();}
 monthPrev.addEventListener("click",()=>changeMonth(-1));monthNext.addEventListener("click",()=>changeMonth(1));
 monthToday.addEventListener("click",()=>chooseDay(today()));
 monthTrigger.addEventListener("click",()=>{shownMonth=monthStart(day);paintMonth();if(!monthDialog.open)monthDialog.showModal();});
 monthDialog.addEventListener("click",event=>{if(event.target===monthDialog){const r=monthDialog.getBoundingClientRect();if(event.clientX<r.left||event.clientX>r.right||event.clientY<r.top||event.clientY>r.bottom)monthDialog.close();}});
 $("tm-db-miniagenda-prev").addEventListener("click",()=>{
  day=shift(day,-1);load().catch(()=>{loading=false;failures=["a agenda"];paint();});
 });
 $("tm-db-miniagenda-next").addEventListener("click",()=>{
  day=shift(day,1);load().catch(()=>{loading=false;failures=["a agenda"];paint();});
 });
 $("tm-db-miniagenda-today").addEventListener("click",()=>{
  resetTimelinePosition();day=today();load().catch(()=>{loading=false;failures=["a agenda"];paint();});
 });
 window.tmDashboardAgendaRefresh=(preserveDay=false)=>{
  if(!preserveDay){resetTimelinePosition();day=today();}
  return load().catch(()=>{loading=false;failures=["a agenda"];paint();});
 };
 paint();
})();

/* One scroll-aware affordance shared by the daily agenda and recent forms.
   The existing complete-row max-height measurements remain the only source
   of scroll limits; this helper only indicates and advances hidden content. */
(()=>{
 const pairs=[
  ["tm-db-miniagenda-bookings","tm-db-miniagenda-more"],
  ["tm-db-recent","tm-db-recent-more"],
  ["tm-notify-recent","tm-notify-recent-more"]
 ];
 for(const [listId,hintId] of pairs){
  const list=document.getElementById(listId);
  const hint=document.getElementById(hintId);
  if(!list||!hint)continue;
  let queued=false;
  function syncHint(){
   queued=false;
   hint.hidden=!(list.offsetWidth&&list.classList.contains("is-scrollable")&&
    list.scrollHeight-list.clientHeight-list.scrollTop>3);
  }
  function scheduleHint(){
   if(queued)return;
   queued=true;
   requestAnimationFrame(syncHint);
  }
  list.addEventListener("scroll",scheduleHint,{passive:true});
  hint.addEventListener("click",()=>{
   list.scrollBy({
    top:Math.max(1,list.clientHeight-12),
    behavior:window.matchMedia("(prefers-reduced-motion: reduce)").matches?"auto":"smooth"
   });
  });
  new MutationObserver(scheduleHint).observe(list,{
   attributes:true,attributeFilter:["class","style"]
  });
  window.addEventListener("resize",scheduleHint,{passive:true});
  document.fonts?.ready.then(scheduleHint);
  scheduleHint();
 }
})();

/* Navigate from standalone nutrition pages to the corresponding Backoffice section. */
(()=>{
 const target=new URLSearchParams(window.location.search).get("nav");
 const allowed=new Set(["players","planning","create-plan","food-library","visual-portions","nutrition-supplements","menus-recipes","dishes","recipe-library","equivalents","assessments","forms","teams","dashboard","settings","account"]);
 if(!allowed.has(target)||target==="dashboard")return;
 const workspace=document.getElementById("admin-workspace");
 const open=()=>{if(workspace?.hidden)return false;const button=document.getElementById("tm-admin-nav-"+(target==="menus-recipes"?"dishes":target));if(!button)return false;
  if(target==="food-library")window.tmOpenAdminFoodLibrary?.("foods");
  else if(target==="menus-recipes"||target==="dishes")window.tmOpenAdminMenusRecipes?.();
  else if(target==="recipe-library")window.tmOpenAdminRecipeLibrary?.();
  else if(target==="visual-portions")window.tmOpenAdminFoodLibrary?.("portions");
  else if(target==="nutrition-supplements")window.tmOpenAdminFoodLibrary?.("supplements");
  else if(target==="equivalents")window.tmOpenAdminEquivalents?.();
  else button.click();
  // Mantém só a ligação a um plano vinda das Consultas (?plan= / ?newfor=); Planos limpa-a depois de a abrir.
  const keep=new URLSearchParams();const src=new URLSearchParams(window.location.search);
  if(target==="create-plan")for(const k of ["plan","newfor"])if(src.get(k))keep.set(k,src.get(k));
  window.history.replaceState(null,"",window.location.pathname+(keep.toString()?"?"+keep.toString():""));return true};
 if(open())return;
 const observer=new MutationObserver(()=>{if(open())observer.disconnect()});
 if(workspace)observer.observe(workspace,{attributes:true,attributeFilter:["hidden"]});
 window.addEventListener("load",()=>{if(open())observer.disconnect()},{once:true});
})();


/* Native selects are intentionally not replaced with decorative wrappers.
   The previous global wrapper obscured meal colours, overlaid event controls
   and changed table filter heights in both admin themes. The Planos editor
   has its own independent presentation and is not affected here. */

/* Início: data e saudação com o primeiro nome da conta. */
(()=>{
 const title=document.getElementById("tm-db-greeting-title");
 const dateLine=document.getElementById("tm-db-greeting-date");
 if(!title||!dateLine)return;
 function paint(name){
  const now=new Date();
  const parts=Object.fromEntries(new Intl.DateTimeFormat("en-GB",{timeZone:"Europe/Lisbon",hour:"2-digit",hourCycle:"h23"}).formatToParts(now).map(x=>[x.type,x.value]));
  const hour=Number(parts.hour);
  const hello=hour<5?"Boa noite":hour<13?"Bom dia":hour<20?"Boa tarde":"Boa noite";
  title.textContent=name?hello+", "+name:hello;
  const text=new Intl.DateTimeFormat("pt-PT",{timeZone:"Europe/Lisbon",weekday:"long",day:"numeric",month:"long"}).format(now);
  dateLine.textContent=text.charAt(0).toUpperCase()+text.slice(1);
 }
 paint("");
 fetch("/api/me",{credentials:"same-origin",cache:"no-store",headers:{Accept:"application/json"}})
  .then(res=>res.ok?res.json():null)
  .then(data=>{const full=String(data?.user?.name||"").trim();paint(full.split(/\s+/)[0]||"");})
  .catch(()=>{});
 setInterval(()=>paint((title.textContent.split(", ")[1])||""),5*60*1000);
})();

/* Início › Novidades (27/12/2026, canvas aprovado): um só sino à direita do Todos/Meus, com o total.
   Ao abrir mostra «Mensagens» e «Alterações dos chefs» (só as que existem para esta conta), cada uma com o
   seu número; cada linha abre o painel lateral de sempre (os botões antigos ficam no DOM, escondidos, e
   continuam a ser eles a abrir os painéis e a receber os números). */
(()=>{
 const tools=document.querySelector("#tm-dashboard .tm-db-home-tools");
 if(!tools)return;
 const el=(tag,cls,text)=>{const n=document.createElement(tag);if(cls)n.className=cls;if(text!==undefined)n.textContent=text;return n;};
 const wrap=el("div","tm-db-bell");
 const bell=el("button","tm-db-home-icon tm-db-bell-btn");bell.type="button";bell.id="tm-db-bell";
 bell.setAttribute("aria-haspopup","menu");bell.setAttribute("aria-expanded","false");bell.setAttribute("aria-label","Novidades");bell.title="Novidades";
 bell.innerHTML='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 16v-5a6 6 0 0 1 12 0v5l1.5 2h-15z"/><path d="M10 20.5a2 2 0 0 0 4 0"/></svg>';
 const badge=el("span","tm-db-home-unread tm-db-bell-badge");badge.hidden=true;bell.append(badge);
 const menu=el("div","tm-db-bell-menu");menu.setAttribute("role","menu");menu.hidden=true;
 wrap.append(bell,menu);tools.append(wrap);
 const sources=[["tm-db-chat-open","tm-db-chat-unread","Mensagens","nova","novas"],["tm-db-chef-open","tm-db-chef-badge","Alterações dos chefs","por rever","por rever"]];
 const num=node=>{if(!node||node.hidden)return 0;const t=(node.textContent||"").trim();return t==="9+"?10:(parseInt(t,10)||0);};
 // Um botão de origem existe quando foi criado e não está escondido pela sua própria lógica (ex.: chat desligado).
 const available=id=>{const b=document.getElementById(id);return b&&!b.hidden&&b.style.display!=="none"?b:null;};
 function sync(){
  for(const [id] of sources){const b=document.getElementById(id);if(b&&!b.classList.contains("tm-db-bell-source"))b.classList.add("tm-db-bell-source");}
  const any=sources.some(([id])=>available(id));
  if(wrap.hidden!==!any)wrap.hidden=!any;
  const total=sources.reduce((t,[id,badgeId])=>t+(available(id)?num(document.getElementById(badgeId)):0),0);
  const text=total>9?"9+":String(total);
  if(badge.hidden!==!total)badge.hidden=!total;
  if(badge.textContent!==text)badge.textContent=text;
  bell.setAttribute("aria-label","Novidades"+(total?" · "+(total>9?"mais de 9":total)+" por ver":""));
  if(!menu.hidden)paintMenu();
 }
 function paintMenu(){
  menu.replaceChildren();
  for(const [id,badgeId,label,one,many] of sources){
   const src=available(id);if(!src)continue;
   const n=num(document.getElementById(badgeId));
   const item=el("button","tm-db-bell-item");item.type="button";item.setAttribute("role","menuitem");
   item.append(el("span","tm-db-bell-label",label));
   if(n)item.append(el("span","tm-db-bell-count"+(id==="tm-db-chef-open"?" is-review":""),(n>9?"9+":n)+" "+(n===1?one:many)));
   item.addEventListener("click",()=>{close();src.click();});
   menu.append(item);
  }
 }
 const outside=e=>{if(!wrap.contains(e.target))close();};
 function close(){menu.hidden=true;bell.setAttribute("aria-expanded","false");document.removeEventListener("click",outside,true);}
 bell.addEventListener("click",()=>{
  if(!menu.hidden){close();return;}
  paintMenu();menu.hidden=false;bell.setAttribute("aria-expanded","true");
  document.addEventListener("click",outside,true);
  menu.querySelector("button")?.focus();
 });
 wrap.addEventListener("keydown",e=>{if(e.key==="Escape"&&!menu.hidden){close();bell.focus();}});
 // Os números chegam aos botões antigos; as mudanças dentro do próprio sino não contam (evita voltas).
 new MutationObserver(list=>{if(list.some(m=>!wrap.contains(m.target)))sync();}).observe(tools,{subtree:true,childList:true,characterData:true,attributes:true,attributeFilter:["hidden","style"]});
 sync();
})();
