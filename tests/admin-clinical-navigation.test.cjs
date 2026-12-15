const test=require("node:test"),assert=require("node:assert/strict"),fs=require("node:fs");
const html=fs.readFileSync("static/admin-microcycles.html","utf8");
const dashboard=fs.readFileSync("static/admin-dashboard.js","utf8");
const nav=fs.readFileSync("static/admin-nav-shell.js","utf8");
const admin=fs.readFileSync("static/admin-microcycles.js","utf8");
test("main navigation has real clinical pages",()=>{
 for(const key of ["assessments","forms"]){assert.equal(nav.split('id=\\"tm-admin-nav-'+key+'\\"').length-1,1);assert.match(html,new RegExp('id="tm-'+key+'-page"'));}
 assert.match(html,/id="tm-forms-player"/); // Avaliações tem pesquisa própria (jogadores e clientes).
});
test("shared editors stay singular, not duplicated",()=>{
 for(const id of ["profile-monitoring","monitoring-weight-form","monitoring-game-form"])assert.equal(html.split('id="'+id+'"').length-1,1,id);
 assert.match(dashboard,/\$\("tm-forms-slot"\)\.append\(monitoringPanel\)/);
 assert.doesNotMatch(dashboard,/assessmentHome|monitoringHome/);
 assert.match(dashboard,/tm-forms-slot/);
});
test("player identity remains tied to existing model selection",()=>{
 assert.match(dashboard,/original\.value=selected\.value/);
 assert.match(dashboard,/if\(!selected\.value\)\{/);
 assert.match(dashboard,/if\(aid\)\{openClinical\("forms",aid\);\}/);
 assert.match(dashboard,/if\(typeof loadModel==="function"\)await loadModel\(\)/);
 assert.match(dashboard,/if\(token!==clinicalToken\)return/);
});
test("legacy clinical and account functions remain available",()=>{
 for(const name of ['admin-account-panel','athlete-weight-panel','backoffice-nav','admin-access-panel'])assert.match(html,new RegExp('id="'+name+'"'));
 assert.match(admin,/function showBackofficeView\(view\)/);
 assert.match(admin,/async function openMonitoring\(kind\)/);
});

test("dashboard shortcuts target clinical main pages, not legacy planning",()=>{
 assert.match(dashboard,/window\.tmOpenAdminAssessments=aid=>openClinical\("assessments",aid\)/);
 assert.match(dashboard,/\$\("tm-admin-nav-assessments"\)\.addEventListener\("click",\(\)=>openClinical\("assessments"\)\)/);
 assert.match(dashboard,/openClinical\("forms",item\.athlete_id,kind==="pitch"\?"game":"weight"/);
 assert.match(dashboard,/row\.dataset\.monitoringDate===recordDate/);
 assert.doesNotMatch(html,/Os formulários ainda não estão ativos/);
});


test("Planeamento has only planning tabs; migrated controls remain single and usable elsewhere",()=>{
 const match=html.match(/<nav class="calendar-panel" id="backoffice-nav"[^>]*>([\s\S]*?)<\/nav>/);
 assert.ok(match,"Planning navigation is present");
 const tabs=[...match[1].matchAll(/data-view="([^"]+)"/g)].map(v=>v[1]);
 // 09/12/2026: Formulários passam a separador do Planeamento (registos do jogador escolhido).
 assert.deepEqual(tabs,["calendar","supplements","matrix","menus","consumption","forms"]);
 for(const id of ["athlete-weight-panel","profile-monitoring","admin-account-toggle","admin-access-panel"]){
  assert.equal(html.split('id="'+id+'"').length-1,1,id+" must remain mounted once");
 }
 assert.match(dashboard,/function ensurePlanningOnlyView\(\)/);
 assert.equal(dashboard.split("ensurePlanningOnlyView();").length-1,3,"all entry points (Planeamento, jogador, Formulários) should normalize the Planning view");
 assert.match(dashboard,/if\(monitoringKind\)return openClinical\("forms",aid,monitoringKind,day\)/);
 assert.doesNotMatch(admin,/button\.dataset\.view==="assessments"/);
 assert.doesNotMatch(admin,/admin-access-panel"\)\.hidden=view!==/);
 assert.match(dashboard,/settingsAdmin\.append\(adminList,inviteForm,activationPanel\)/);
 assert.match(dashboard,/activationPanel\.hidden=true/);
 assert.match(html,/admin-microcycles\.css\?v=\d+/);
});

test("Clinical editors remain in their definitive homes without reparenting or account fetches",()=>{
 assert.equal(dashboard.split('$("tm-forms-slot").append(monitoringPanel)').length-1,1);
 assert.doesNotMatch(dashboard,/showBackofficeView\("profile"\)/);
 assert.doesNotMatch(admin,/assessments:\["assessments-admin-panel"\]/);
 assert.doesNotMatch(admin,/if\(view==="assessments"&&model\)loadAssessmentsAdmin/);
 assert.match(dashboard,/monitoringPanel.hidden=false/);
});


test("Avaliações opens the common page (list, or the player's file when one is given)",()=>{
 assert.match(dashboard,/if\(kind==="assessments"\)\{[\s\S]*?window\.TmAssessments\.open\(aid\?\{athleteId:aid\}:\{\}\)[\s\S]*?return;\s*\}/);
 assert.match(dashboard,/monitoringPanel\.hidden=false/); // Formulários unchanged.
 assert.match(html,/admin-dashboard\.js\?v=\d+/);
});
test("Modelo legend and matrix stay scoped to their Planning tab, including athlete refresh",()=>{
 const vm=require("node:vm");
 const legend=null;
 assert.equal(legend,null);
 assert.doesNotMatch(html,/id="model-legend"/);
 assert.equal(html.split('id="model-legend"').length-1,0);
 assert.match(html,/admin-microcycles\.js\?v=\d+/);
 const elements={athlete:{value:"test"}};
 for(const id of ["athlete-weight-panel","calendar-section","consumption-panel","plan-import-panel","peri-panel","supplements-panel","matrix","scenario-editor","menus-panel","player-preview-panel"]){
  elements[id]={hidden:true};
 }
 const tabs=["calendar","plans","supplements","matrix","menus","player-preview"].map(view=>({dataset:{view},setAttribute(k,v){this[k]=v;}}));
 const ctx={
  $:id=>elements[id],
  document:{querySelectorAll:()=>tabs},
  model:{athlete:{id:"test"},classifications:[],meals:[],colors:[]},
  backofficeView:"calendar",
  planningColorCanLeave:()=>true, menuCanLeave:()=>true, // guard behaviour tested separately below
  loadCalendar:async()=>{},loadV2Access:async()=>{},loadSupplementEditor:async()=>{},
  loadPeriImports:async()=>{},loadMenus:async()=>{},loadScenarioEditor:()=>{},
  showPlayerView:async()=>{},playerView:"overview",status:()=>{}
 };
 const start=admin.indexOf("function showBackofficeView(view){");
 const end=admin.indexOf('\n}\nfor(const button of document.querySelectorAll("#backoffice-nav [data-view]"))',start);
 assert.ok(start>=0&&end>start,"View controller found");
 const show=vm.runInNewContext(admin.slice(start,end+2)+"\nshowBackofficeView",ctx);
 show("plans");
 assert.equal(elements["plan-import-panel"].hidden,false);
 assert.equal(elements.matrix.hidden,true);
 assert.equal(elements.matrix.hidden,true);
 show("matrix");
 assert.equal(elements.matrix.hidden,false);
 assert.equal(elements.matrix.hidden,false);
 assert.equal(elements["scenario-editor"].hidden,false);
 show("menus");
 assert.equal(elements.matrix.hidden,true);
 assert.equal(elements.matrix.hidden,true);
 assert.equal(elements["menus-panel"].hidden,false);
 const renderAt=admin.indexOf("function render(){"),renderEnd=admin.indexOf('\n$("filipe-activate")',renderAt);
 assert.ok(renderAt>=0&&renderEnd>renderAt);
 const renderSource=admin.slice(renderAt,renderEnd);
 const node=()=>({children:[],setAttribute(){},append(...children){this.children.push(...children);},appendChild(child){this.children.push(child);}});
 elements.matrix={...node(),hidden:true,replaceChildren(){this.children=[];}};
 ctx.document.createElement=()=>node();
 const render=vm.runInNewContext(renderSource+"\nrender",ctx);
 ctx.backofficeView="plans";
 render();
 assert.equal(elements.matrix.hidden,true,"model refresh must not flash matrix inside Planos");
 ctx.backofficeView="matrix";
 render();
 assert.equal(elements.matrix.hidden,false,"model refresh remains visible in Modelo");
});


test("Microciclos loads the calendar once per athlete refresh and never exposes it in other tabs",async()=>{
 const vm=require("node:vm");
 const start=admin.indexOf("async function loadModel(){"),end=admin.indexOf("\nasync function runScenarioPreview()",start);
 assert.ok(start>=0&&end>start,"loadModel must exist");
 const source=admin.slice(start,end);
 assert.match(admin,/\$\("calendar-section"\)\.hidden=backofficeView!=="calendar";/);
 assert.doesNotMatch(admin,/\$\("calendar-section"\)\.hidden=false;\s*\n}/);
 assert.match(html,/admin-microcycles\.js\?v=\d+/);
 for(const view of ["calendar","plans","supplements","matrix","menus","player-preview","assessments"]){
  const calls=[];
  const ctx={
   backofficeView:view,selectedCalendarDay:"previous",selectedNutritionWeek:"previous",
   model:null,profileEditing:true,
   $:id=>id==="athlete"?{value:"athlete-1"}:null,
   resetPlanReviewForAthlete:aid=>calls.push("reset:"+aid),
   resetMenusForAthlete:aid=>calls.push("reset-menus:"+aid),
   resetSupplementForAthlete:aid=>calls.push("reset-supplements:"+aid),
   resetPlayerPreviewForAthlete:aid=>calls.push("reset-preview:"+aid),
   resetPeriForAthlete:aid=>calls.push("reset-peri:"+aid),
   updatePlanningPlayerControls:()=>calls.push("picker"),
   request:async path=>{calls.push("model");assert.match(path,/\/api\/v2\/athletes\/athlete-1\/microcycles/);return {athlete:{id:"athlete-1"},classifications:[],meals:[],colors:[]};},
   render:()=>calls.push("matrix"),
   renderProfileSummary:()=>calls.push("profile"),
   loadPlanDrafts:async()=>calls.push("plans"),
   loadCalendar:async()=>calls.push("calendar"),
   showBackofficeView:chosen=>{calls.push("show:"+chosen);if(chosen==="calendar")return ctx.loadCalendar();return null;}
  };
  const fn=vm.runInNewContext(source+"\nloadModel",ctx);
  await fn();
  assert.equal(calls.filter(x=>x==="calendar").length,1,view+" should load calendar exactly once");
  assert.equal(calls.filter(x=>x==="show:"+view).length,1,view+" should restore selected area");
  assert.equal(ctx.selectedCalendarDay,null);
  assert.equal(ctx.selectedNutritionWeek,null);
  assert.equal(ctx.model.athlete.id,"athlete-1");
  assert.ok(calls.indexOf("plans")<calls.indexOf("calendar"),view+" plans must initialize before calendar");
 }
});


test("Planos clears stale player reviews and ignores late replies from another athlete",()=>{
 assert.match(admin,/function resetPlanReviewForAthlete\(athleteId\)/);
 assert.match(admin,/selectedPlanId=null;selectedPlanMode="consult";[\s\S]*?\$\("import-review"\)\.replaceChildren\(\)/);
 assert.match(admin,/resetPlanReviewForAthlete\(athleteId\);[\s\S]*?const nextModel=await request/);
 assert.match(admin,/if\(\$\("athlete"\)\.value!==athleteId\)return;/);
 assert.match(admin,/const stillCurrent=\(\)=>revision===planDraftReadRevision&&stillOnAthlete\(\)/);
 assert.match(admin,/const data=await request\(path\+"\/plan-imports"\);\s*if\(!stillCurrent\(\)\)return/);
 assert.match(admin,/const historyData=await request\(path\+"\/plan-imports\/publication-history"\);\s*if\(!stillCurrent\(\)\)return/);
 assert.match(admin,/const result=await request\(path\+"\/plan-imports\/"\+encodeURIComponent\(latest.id\)\);\s*if\(!stillOnAthlete\(\)\)return/);
});


test("Menus loads and saves only for its selected athlete and current week",()=>{
 assert.match(admin,/function resetMenusForAthlete\(athleteId\)/);
 assert.match(admin,/resetMenusForAthlete\(athleteId\);[\s\S]*?const nextModel=await request/);
 assert.match(admin,/const athleteId=model\.athlete\.id;\s*resetMenusForAthlete\(athleteId\)/);
 assert.match(admin,/const stillCurrent=\(\)=>menusLoadRevision===revision&&menusAthleteId===athleteId/);
 assert.match(admin,/const data=await request\(base\+"\/menus\?start="\+begin\+"&end="\+end\);\s*if\(!stillCurrent\(\)\)return/);
 assert.match(admin,/const calendarData=await request\(base\+"\/calendar\?start="\+begin\+"&end="\+end\);\s*if\(!stillCurrent\(\)\)return/);
 assert.match(admin,/function menuStage\(editor,date,meal,entry\)/);
 assert.match(admin,/const write=\(\)=>request\(editor\.base\+"\/menus\/batch",\{method:"PUT",body:JSON\.stringify\(\{items\}\)\}\)/);
 assert.match(admin,/\$\("save-menu-week"\)\.addEventListener\("click",saveMenuDraft\)/);
 // Only menu planning is moving away from autosave. Other independent editors
 // intentionally retain their existing autosave contract.
 const menuStart=admin.indexOf('let menuDisplayMode='),menuEnd=admin.indexOf('let simulationDay=',menuStart);
 assert.ok(menuStart>=0&&menuEnd>menuStart,"menu planning code found");
 const menuSource=admin.slice(menuStart,menuEnd);
 assert.doesNotMatch(menuSource,/menuDraftFlushers|Guardado automaticamente|As alterações são guardadas automaticamente/);
 assert.doesNotMatch(admin,/menuDraftFlushers/);
 assert.match(html,/admin-microcycles\.js\?v=\d+/);
});

test("Suplementação invalidates old-player reads and binds publication to the selected player",()=>{
 assert.match(admin,/function resetSupplementForAthlete\(athleteId\)/);
 assert.match(admin,/resetSupplementForAthlete\(athleteId\);[\s\S]*?const nextModel=await request/);
 assert.match(admin,/const revision=\+\+supplementLoadRevision/);
 assert.match(admin,/const stillCurrent=\(\)=>supplementLoadRevision===revision&&supplementAthleteId===athleteId/);
 assert.match(admin,/const draft=await request\(base\+"\/supplements"\);\s*if\(!stillCurrent\(\)\)return/);
 assert.match(admin,/const calendar=await request\(base\+"\/calendar\?start="/);
 assert.match(admin,/if\(!stillCurrent\(\)\)return;\s*supplementDraft=draft/);
 assert.match(admin,/if\(!supplementEditorReady\|\|!athleteId\|\|!stillCurrent\(\)\)return/);
 assert.match(admin,/await request\("\/api\/v2\/athletes\/"\+encodeURIComponent\(athleteId\)\+"\/supplements",\{method:"PUT"/);
 assert.match(html,/admin-microcycles\.js\?v=\d+/);
});


test("Vista jogador ignores delayed reads after changing athlete, day, week or tab",()=>{
 assert.match(admin,/function resetPlayerPreviewForAthlete\(athleteId\)/);
 assert.match(admin,/resetPlayerPreviewForAthlete\(athleteId\);[\s\S]*?const nextModel=await request/);
 assert.match(admin,/playerSelectedPlan=null;publishedSimulation=\{\}/);
 for(const fn of ["playerShowPlans","playerShowMenus","loadPlayerSimulation"]){
  assert.match(admin,new RegExp("async function "+fn+"\\(\\)\\{[\\s\\S]*?const athleteId=model\\.athlete\\.id,revision=\\+\\+playerPreviewRevision"));
 }
 assert.match(admin,/if\(!current\(\)\)return;\s*publishedSimulation=plans\.options_by_color/);
 assert.match(admin,/async function showPlayerView\(view\)\{\s*playerView=view;\+\+playerPreviewRevision/);
 assert.match(admin,/isoDay\(weekStart\(playerMenuWeek\)\)===begin/);
 assert.match(admin,/isoDay\(simulationDay\)===d/);
 assert.match(html,/admin-microcycles\.js\?v=\d+/);
});

test("Peri-treino and Peri-jogo remain scoped to the selected player",()=>{
 assert.match(admin,/function resetPeriForAthlete\(athleteId\)/);
 assert.match(admin,/resetPeriForAthlete\(athleteId\);[\s\S]*?const nextModel=await request/);
 assert.match(admin,/const result=await request\(periEndpoint\(athleteId\)\);\s*if\(revision!==periLoadRevision\|\|!periIsCurrent\(athleteId\)\)return/);
 assert.match(admin,/function renderPeriDraft\(draft,editing=false,athleteId=periAthleteId\)/);
 assert.match(admin,/if\(!periIsCurrent\(athleteId\)\)return;\s*const root=\$\("peri-review"\)/);
 assert.match(admin,/confirmation:"PUBLICAR",athlete_id:athleteId/);
 assert.match(admin,/await request\(periEndpoint\(athleteId\)\+"\/"\+encodeURIComponent\(draft.id\)\+"\/option"/);
 assert.match(admin,/if\(!periIsCurrent\(athleteId\)\)return;\s*const result=await request\(periEndpoint\(athleteId\),\{method:"POST"/);
 assert.match(html,/admin-microcycles\.js\?v=\d+/);
});


test("Appearance is in Definições, uses locally persisted two-state control, and preserves dark CSS",()=>{
 const css=require("node:fs").readFileSync("static/admin-microcycles.css","utf8");
 const light=require("node:fs").readFileSync("static/admin-light-theme.css","utf8");
 assert.match(html,/id="tm-settings-appearance"/);
 assert.match(html,/data-admin-theme-choice="dark" aria-pressed="true"/);
 assert.match(html,/data-admin-theme-choice="light" aria-pressed="false"/);
 assert.match(html,/\/admin-light-theme\.css\?v=\d+/);
 assert.match(html,/\/admin-dashboard\.js\?v=\d+/);
 assert.match(dashboard,/tm-admin-theme/);
 assert.match(dashboard,/window\.localStorage\.getItem\(key\)/);
 assert.match(dashboard,/window\.localStorage\.setItem\(key,theme\)/);
 assert.match(dashboard,/document\.documentElement\.dataset\.adminTheme=theme/);
 assert.match(dashboard,/button\.setAttribute\("aria-pressed"/);
 assert.match(css,/:root\{color-scheme:dark/);
 assert.match(light,/html\[data-admin-theme="light"\]/);
 assert.doesNotMatch(light,/:root\s*\{/);
 assert.match(light,/\.tm-dashboard/);
 assert.match(light,/#tm-admin-legacy/);
});


test("The Backoffice serves its opt-in light stylesheet from the exact HTML URL",()=>{
 const backend=require("node:fs").readFileSync("app.py","utf8");
 assert.match(html,/href="\/admin-light-theme\.css\?v=\d+"/);
 assert.match(backend,/['"]\/admin-light-theme\.css['"]:\s*['"]admin-light-theme\.css['"]/);
 assert.match(backend,/path in \([\s\S]*?['"]\/admin-light-theme\.css['"]/);
});


test("Player profile uses a top-left back arrow outside the detail card",()=>{
 assert.match(html,/id="tm-players-profile-nav" class="tm-subpage-nav" hidden/);
 assert.ok(html.indexOf('id="tm-players-profile-back"')<html.indexOf('id="tm-players-profile"'));
 assert.match(html,/id="tm-players-profile-back" class="tm-subpage-back tm-action-secondary" aria-label="Voltar à lista de clientes"/);
 assert.match(dashboard,/profileNav\.hidden=true;playersHeader\.hidden=false;/);
 assert.match(dashboard,/playersHeader\.hidden=true;profileNav\.hidden=false;/);
 assert.match(dashboard,/\$\("tm-players-profile-back"\)\.addEventListener\("click",closePlayerProfile\)/);
 const css=require("node:fs").readFileSync("static/admin-microcycles.css","utf8");
 assert.match(css,/\.tm-subpage-nav\[hidden\]/);
});
test("Light Formulários panel has dedicated contrast styles",()=>{
 const css=require("node:fs").readFileSync("static/admin-light-theme.css","utf8");
 assert.match(css,/html\[data-admin-theme="light"\] :is\(#tm-forms-page,#planning-forms-panel\) #profile-monitoring\{/);
 assert.match(css,/:is\(#tm-forms-page,#planning-forms-panel\) #profile-monitoring \.monitoring-weight-chart/);
 assert.match(html,/admin-light-theme\.css\?v=\d+/);
});

test("Brand wordmark preserves original aspect ratio and provides navigation home",()=>{
 assert.match(html,/viewBox="0 0 1605 244" role="img" aria-label="The Mile"/);
 assert.doesNotMatch(html,/class="tm-admin-brand-mark"/);
 assert.match(nav,/toButton\(brand,"tm-admin-brand-home"\)/);
 assert.match(nav,/brandButton\.setAttribute\("aria-label","Voltar ao Início"\)/);
 assert.match(html,/id="tm-dashboard-return" class="tm-subpage-nav tm-dashboard-return"[^>]*hidden/);
 assert.match(html,/id="tm-dashboard-return-button"/);
 assert.match(dashboard,/dashboardReturnButton\.addEventListener\("click",\(\)=>\{\s*if\(planDetailVisible\(\)\)\{\s*window\.tmReturnToPlanLibrary\?\.\(\);\s*return;\s*\}\s*openDashboard\(\)/);
 assert.match(dashboard,/\$\("tm-admin-brand-home"\)\.addEventListener\("click",openDashboard\)/);
 assert.match(dashboard,/dashboardReturn\.hidden=target===dash/);
 assert.match(dashboard,/dashboardReturn\.hidden=true/);
 assert.match(html,/admin-dashboard\.js\?v=\d+/);
});

test("The Mile wordmark aligns optically with navigation icon artwork",()=>{
 const css=require("node:fs").readFileSync("static/admin-microcycles.css","utf8");
 assert.match(css,/#admin-workspace \.tm-admin-brand\{padding:12px 15px 30px\}/);
 assert.match(css,/@media\(max-width:830px\)\{#admin-workspace \.tm-admin-brand\{padding:6px 11px 10px\}\}/);
 assert.match(html,/admin-microcycles\.css\?v=\d+/);
});

test("Jogadores profile has birth date, follow-up plan, renewal and private photo editing",()=>{
 assert.match(html,/id="tm-players-profile-photo-upload"/);
 assert.match(html,/accept="image\/jpeg,image\/png,image\/webp"/);
 assert.match(dashboard,/\["Data de nascimento","birth_date","date"\]/);
 assert.match(dashboard,/\["Plano de acompanhamento","followup_plan","followup"\]/);
 assert.match(dashboard,/\["Data de renovação do acompanhamento","followup_renewal_date","date"\]/);
 assert.match(dashboard,/const \[data,additional\]=await Promise\.all\(/);
 assert.match(dashboard,/playerPhotoData=value/);
 assert.match(dashboard,/followup_renewal_date:get\("followup_renewal_date"\)/);
 assert.match(dashboard,/selectedToken!==profileLoadToken/);
 assert.match(html,/admin-dashboard\.js\?v=\d+/);
});

test("Jogadores follow-up is a select with Pro and Elite only",()=>{
 assert.match(dashboard,/type==="sex"\|\|type==="ethnicity"\|\|type==="position"\|\|type==="followup"\?el\("select"\):el\("input"\)/);
 assert.match(dashboard,/type==="followup"\)\{for\(const v of \["","Pro","Elite"\]\)/);
 assert.match(dashboard,/followup_plan:get\("followup_plan"\)/);
});

test("Plan option lines support insertion and reorder with durable payload order",()=>{
 assert.match(admin,/function movePlanEditorLine\(edits,edit,direction\)/);
 assert.match(admin,/function insertPlanEditorLine\(edits,afterEdit,edit\)/);
 assert.match(admin,/const up=tool\("↑","meal-line-move"/);
 assert.match(admin,/const down=tool\("↓","meal-line-move"/);
 assert.match(admin,/const insert=tool\("\+ Inserir abaixo","meal-line-insert"/);
 assert.match(admin,/if\(addLine\)form\.insertBefore\(box,addLine\)/);
 assert.match(admin,/const entries=edits\.map\(edit=>\{/);
 assert.match(admin,/edit\.legend\.textContent="Linha "\+\(index\+1\)/);
 assert.match(admin,/const pending=saveChain;planPendingSaves\.push\(pending\)/);
});

test("opening imported option editor does not reference obsolete index parameter",()=>{
 const start=admin.indexOf("const addPlanLine=(item,afterEdit=null)=>{");
 const end=admin.indexOf("  (option.items||[]).filter(item=>item.kind!==\"title\").forEach",start);
 assert.ok(start>=0&&end>start);
 const block=admin.slice(start,end);
 assert.doesNotMatch(block,/\bindex\+1\b/);
 assert.match(block,/remove\.setAttribute\("aria-label","Remover linha"\)/);
 assert.match(admin,/edit\.legend\.textContent="Linha "\+\(index\+1\)/);
});

test("Menus includes CT and Estágio in selector and API allowlist",()=>{
 const app=require("node:fs").readFileSync("app.py","utf8");
 assert.match(admin,/const categoryNames=\[[^\]]*"CT","Estágio"\]/);
 assert.match(app,/if kind==\x27category\x27 and value(?:\.strip\(\))? not in \([^\)]*\x27CT\x27,\x27Estágio\x27\)/);
});

test("Modelo places effective colors before grouped post-match scenarios and hides diagnostic UI",()=>{
 const first=html.indexOf('id="matrix"'),second=html.indexOf('id="scenario-editor"');
 assert.ok(first>=0&&second>first);
 assert.match(html,/class="scenario-diagnostics" hidden/);
 assert.match(admin,/className="scenario-day-group"/);
 assert.match(admin,/className="scenario-variant-row"/);
 assert.match(admin,/className="scenario-meal-cell"/);
 assert.match(admin,/classification:type,scenario,meal,color:next/);
 assert.match(admin,/if\(model\?\.athlete\?\.id!==athleteId\)return/);
 assert.match(admin,/select\.dataset\.color=savedColor\|\|base\|\|"none"/);
 assert.doesNotMatch(admin,/heading\.textContent="Modelo efetivo"/);
 const css=fs.readFileSync("static/admin-microcycles.css","utf8");
 assert.match(css,/#matrix \.model-effective-matrix tr:nth-child\(even\) td/);
 assert.match(css,/#scenario-editor \.microcycle-color-select\[data-color=green\]/);
});

test("Model uses actual minute ranges and has no redundant guidance",()=>{
 assert.match(admin,/\["very_low","0 min · Não jogou"\]/);
 assert.match(admin,/\["low","1–29 min"\]/);
 assert.match(admin,/\["medium","30–59 min"\]/);
 assert.doesNotMatch(html,/High utiliza o modelo atual/);
 assert.doesNotMatch(html,/id="model-legend"/);
 assert.doesNotMatch(html,/class="scenario-cells gridbox"/);
});

test("meal selectors fill both effective and post-match matrix cells",()=>{
 const css=fs.readFileSync("static/admin-microcycles.css","utf8");
 assert.match(css,/#matrix \.model-effective-matrix td:not\(:first-child\)/);
 assert.match(css,/#scenario-editor \.scenario-day-matrix tbody td/);
 assert.match(css,/#matrix \.model-effective-matrix td \.microcycle-color-select,/);
 assert.match(css,/#scenario-editor \.scenario-day-matrix tbody td \.microcycle-color-select/);
 assert.match(css,/width:100%!important;/);
 assert.match(css,/min-height:40px!important;/);
});

test("VP (most intense green, palette 07/12) and compact high-visibility meal controls apply to both matrices",()=>{
 const css=fs.readFileSync("static/admin-microcycles.css","utf8");
 assert.match(css,/#matrix \.microcycle-color-select\[data-color="vp"\],/);
 assert.match(css,/#scenario-editor \.microcycle-color-select\[data-color="vp"\]/);
 assert.match(css,/background:#00D438!important/);
 assert.match(css,/\.meal-green\{background:#80CB83!important/);
 const palette=fs.readFileSync("static/tm-design-system.css","utf8");
 assert.match(palette,/--tm-plan-green:#80CB83;--tm-plan-vp:#00D438/);
 assert.match(css,/#matrix \.model-effective-matrix,\s*#scenario-editor \.scenario-day-matrix/);
 assert.match(css,/max-width:1380px!important/);
 assert.match(css,/min-height:46px!important/);
});

test("Calendar day editing keeps the color endpoint, current nutrition and scoped option browser",()=>{
 const start=admin.indexOf("function renderDayPreview(day,host){");
 const end=admin.indexOf("let dayWeightReferences={};",start);
 assert.ok(start>=0&&end>start);
 const section=admin.slice(start,end);
 assert.doesNotMatch(section,/calendar\/meal-color/,"changing a select must not persist the colour");
 assert.match(section,/planningColorStage\(day,entry\.meal,choose\.value\)/);
 assert.match(section,/planningColorStage\(day,entry\.meal,""\)/);
 const save=admin.slice(admin.indexOf("async function planningColorSave(){"),admin.indexOf('$("planning-color-save")?.addEventListener'));
 assert.match(save,/calendar\/meal-color/);
 assert.match(save,/color:change\.value\|\|null/);
 assert.match(section,/previewNutritionOption\(day\.date,entry\.meal,liveMeal\)/);
 assert.match(section,/const newAverage=\(liveMeal\?\.status==="ok"\|\|liveMeal\?\.status==="provisional"\)\?\(selectedOption\?\.nutrition\|\|liveMeal\.nutrition\):null/);
 assert.match(section,/const liveDay=liveCalendarPlans\[day\.date\]/);
 assert.match(section,/else if\(liveDay\.state!=="complete"\)/);
 assert.match(section,/else nutritionCards\(currentBlock,effectiveLiveDayNutrition\(day\.date,liveDay\),dayWeightReferences\?\.\[day\.date\]\?\.weight_kg\)/);
 assert.match(section,/Não são usados valores antigos como substituição/);
 assert.match(section,/button\.textContent="Ver opções";button\.setAttribute\("aria-expanded","false"\)/);
 assert.match(section,/button\.addEventListener\("click",\(\)=>toggleOptions\(entry\.meal\)\)/);
 assert.match(section,/renderLiveMealOptions\(day,meal\)/);
 assert.match(admin,/const editable=Boolean\(mealChoiceAssignments\.enabled&&model\?\.athlete\?\.meal_option_selection_enabled&&record\?\.status==="ok"&&record\?\.publication_state==="published"\)/);
 assert.doesNotMatch(section,/opções disponíveis/);
 assert.doesNotMatch(section,/Pré-visualização administrativa/);
 assert.match(section,/className="day-meal-nutrients calendar-live-meal-nutrients"/);
});
test("Calendar month events remain editable under a collapsed summary",()=>{
 assert.match(html,/<details class="calendar-event-list" id="calendar-month-events">/);
 assert.match(html,/id="calendar-matches"/);
 assert.match(admin,/list\.append\(renderUnifiedEvent\(ev\)\)/);
 assert.match(admin,/\$\("calendar-month-count"\)\.textContent=monthEventCount/);
 assert.match(html,/id="calendar-peri-flags"/);
 assert.doesNotMatch(html,/<h2>Calendário<\/h2>/);
});

test("Weekly average is outside month-event accordion and meal controls stay editable",()=>{
 assert.match(html,/id="calendar-month-events"[\s\S]*?<\/details>[\s\S]*?<\/div>\s*<section id="nutrition-weekly-summary"/);
 assert.match(admin,/const weekly=\$\("nutrition-weekly-summary"\)/);
 assert.match(admin,/colorShell\.append\(choose,colorCaret\);colorBar\.append\(colorShell\)/);
 assert.match(admin,/className="day-meal-nutrients calendar-live-meal-nutrients"/);
 assert.match(admin,/const complete=weeklyData\.days\.length===7&&fullDays===7/);
 assert.match(admin,/const fullDays=liveEntries\.filter\(x=>x\.state==="complete"\)\.length/);
 assert.match(admin,/if\(complete\)\{[\s\S]*?effectiveLiveDayNutrition\(weeklyData\.days\[index\]\.date,day,weeklyChoices\)\[key\]/);
 assert.match(admin,/map\(\(\[key,value\]\)=>\[key,value\/7\]\)/);
 assert.match(admin,/Média semanal indisponível:[^"]*Não são usados valores antigos/);
 assert.match(admin,/nutritionCards\(weekly,average,null,relativeMeans\)/);
 assert.match(admin,/calendar\/meal-color/);
});

test("Light mode Planning picker keeps readable surfaces",()=>{
 const light=fs.readFileSync("static/admin-light-theme.css","utf8");
 const start=light.indexOf("/* Light theme: assessment editor surfaces and Planning's searchable player list.");
 assert.ok(start>=0,"Scoped light theme fixes are present");
 const rules=light.slice(start);
 for(const selector of [
  '#tm-admin-legacy .tm-planning-results',
  '#tm-admin-legacy .tm-planning-result[aria-selected="true"]',
  '#tm-admin-legacy .tm-planning-result-empty'
 ])assert.ok(rules.includes(selector),selector);
 assert.match(rules,/html\[data-admin-theme="light"\]/);
 assert.match(rules,/background:var\(--tm-light-surface\)/);
 assert.match(rules,/background:#e9eef5/);
 assert.match(html,/admin-light-theme\.css\?v=\d+/);
 assert.match(html,/id="tm-planning-results"/);
});

test("archived players have their own collapsible card below the active list",()=>{
 const list=html.indexOf('id="tm-players-body"');
 const end=html.indexOf('id="tm-players-error"');
 const archive=html.indexOf('id="tm-players-archived-panel"');
 assert.ok(list>=0&&end>list&&archive>end,"archive card follows the player table");
 assert.equal(html.split('id="tm-players-archived-box"').length-1,1);
 assert.match(html,/id="tm-players-archived-panel" class="tm-players-panel tm-players-archived-panel"/);
 assert.match(dashboard,/async function loadArchivedPlayers\(\)/);
 assert.match(dashboard,/tm-players-archived-box/);
 const dark=fs.readFileSync("static/admin-microcycles.css","utf8");
 const light=fs.readFileSync("static/admin-light-theme.css","utf8");
 assert.match(dark,/\.tm-players-archived-panel\{margin-top:18px/);
 assert.match(dark,/\.tm-archived-row\{/);
 assert.match(dark,/#tm-players-page:has\(#tm-players-profile:not\(\[hidden\]\)\)/);
 assert.match(light,/tm-players-archived-box\[open\]/);
});

test("Player Gerir acesso uses approved hierarchy and preserves secure actions",()=>{
 const profileStart=html.indexOf('id="tm-players-profile"'),profileEnd=html.indexOf('id="tm-players-filter-panel"',profileStart);
 assert.ok(profileStart>=0&&profileEnd>profileStart);
 const profile=html.slice(profileStart,profileEnd);
 assert.match(profile,/Gerir acesso/);
 assert.doesNotMatch(profile,/Dados do jogador · geridos em Jogadores|Oculta o jogador das listas|Utilizador: @|Acesso à App do Jogador/);
 for(const id of ["tm-players-archive","tm-players-access-toggle","tm-players-password-toggle","tm-players-password-new","tm-players-password-confirm","tm-players-password-save","tm-players-password-cancel"])
   assert.equal(profile.split('id="'+id+'"').length-1,1,id);
 assert.ok(profile.indexOf('id="tm-players-archive"')>profile.indexOf('id="tm-players-access-management"'));
 for(const id of ["tm-players-password-new","tm-players-password-confirm"]){
  assert.match(profile,new RegExp('id="'+id+'" type="password" minlength="12" maxlength="256" autocomplete="new-password" required'));
 }
 assert.equal((profile.match(/class="tm-access-visibility-toggle"/g)||[]).length,2);
 assert.match(dashboard,/resetPasswordForm\(\)/);
 assert.match(dashboard,/dataset\.passwordTarget/);
 assert.match(dashboard,/accessToggle\.classList\.toggle\("is-unblocking"/);
 assert.match(dashboard,/confirmation:"ARQUIVAR"/);
 assert.match(dashboard,/password-reset/);
 const css=fs.readFileSync("static/admin-microcycles.css","utf8");
 const light=fs.readFileSync("static/admin-light-theme.css","utf8");
 for(const selector of [".tm-access-archive",".tm-access-block",".tm-access-password-form",".tm-access-password-actions"])assert.ok(css.includes(selector));
 assert.match(light,/\.tm-access-archive/);
 assert.match(light,/\.tm-access-password-form/);
});

test("Player access loader never uses removed identity element",()=>{
 assert.doesNotMatch(dashboard,/accessIdentity|tm-players-access-identity/);
 assert.match(dashboard,/playerAccess=data\.access;paintPlayerAccess\(\)/);
 assert.match(dashboard,/accessToggle\.hidden=!playerAccess/);
 assert.match(dashboard,/\$\("tm-players-password-toggle"\)\.hidden=!playerAccess/);
 assert.match(dashboard,/if\(playerAccess\)\{accessToggle\.querySelector/);
 assert.match(dashboard,/accessFeedback\.textContent="Não foi possível consultar o acesso:/);
});

test("Dashboard uses photo metadata, with initials fallback, and MD-green game events",()=>{
 const py=fs.readFileSync("dashboard_v2.py","utf8");
 const dark=fs.readFileSync("static/admin-microcycles.css","utf8");
 const lightCss=fs.readFileSync("static/admin-light-theme.css","utf8");
 assert.match(py,/u\.photo IS NOT NULL/);
 assert.match(py,/week_rows\.append\(\{"id": aid,[\s\S]*?"has_photo": False/);
 assert.match(dashboard,/if\(player\.has_photo&&player\.id\)/);
 assert.ok(dashboard.includes('img.src=player.user_id?"/api/players/"+encodeURIComponent(player.user_id)+"/photo?thumb=1":"/api/v2/athletes/"+encodeURIComponent(player.id)+"/profile-photo?thumb=1"'));
 assert.match(dashboard,/img\.addEventListener\("error",\(\)=>img\.remove\(\)\)/);
 assert.match(dashboard,/item\.classification==="MD"\?" tm-db-match"/);
 assert.match(dark,/\.tm-db-cell\.tm-db-match\{background:#193126!important/);
 assert.match(lightCss,/\.tm-db-cell\.tm-db-match\{\s*background:#e5f3e9!important/);
 assert.match(html,/admin-dashboard\.js\?v=\d+/);
});

test("Player picker photos support both account and client photos while retaining initials fallback",()=>{
 const app=fs.readFileSync("app.py","utf8");
 const css=fs.readFileSync("static/admin-microcycles.css","utf8");
 assert.match(app,/athlete\['has_photo'\] = bool\(linked and linked\['has_photo'\] or not linked and athlete\['id'\] in pending_photos\)/);
 assert.ok(admin.includes('chosen.dataset.userId?"/api/players/"+encodeURIComponent(chosen.dataset.userId)+"/photo?thumb=1":"/api/v2/athletes/"+encodeURIComponent(chosen.value)+"/profile-photo?thumb=1"'));
 assert.ok(dashboard.includes('option.dataset.userId?"/api/players/"+encodeURIComponent(option.dataset.userId)+"/photo":"/api/v2/athletes/"+encodeURIComponent(option.value)+"/profile-photo"'));
 assert.match(admin,/o\.dataset\.userId=a\.user_id\|\|""/);
 assert.match(admin,/chosen\?\.dataset\.hasPhoto==="true"/);
 assert.match(dashboard,/o\.dataset\.userId=option\.dataset\.userId\|\|""/);
 assert.match(dashboard,/option\?\.dataset\.hasPhoto==="true"/);
 assert.match(dashboard,/avatar\.textContent=name\.trim\(\)/);
 assert.match(css,/\.tm-picker-photo\{/);
 assert.match(css,/#tm-dashboard \.tm-db-avatar\{width:38px/);
 assert.match(css,/#tm-players-page \.tm-p-avatar\{width:46px/);
 assert.match(html,/admin-microcycles\.js\?v=\d+/);
});


// Exercise the real draft functions without touching real athletes or HTTP.
function planningDraftHarness(desktop=false){
 const vm=require("node:vm");
 const elements={athlete:{value:"athlete-a"},"planning-color-toast":{textContent:""},"planning-color-saved":{textContent:""}};
 let toastCallback=null;
 for(const id of ["planning-color-actions","planning-color-summary","planning-color-count","planning-color-save","planning-color-undo","planning-color-feedback","day-preview"])elements[id]={hidden:true};
 const requests=[],statuses=[];
 const ctx={
  csrf:"stale-token",
  $:id=>elements[id],model:{athlete:{id:"athlete-a"},classifications:[{name:"Geral",meals:{breakfast:"yellow",lunch:"green"}}]},
  dayColorOverrides:{"2026-12-07|breakfast":"blue"},
  selectedCalendarDay:null,window:{confirm:()=>false,currentNutritionDay:null,matchMedia:()=>({matches:desktop}),setTimeout:(fn,ms)=>{assert.equal(ms,3000);toastCallback=fn;return 1;},clearTimeout:()=>{toastCallback=null;}},
  document:{querySelectorAll:()=>[]},status:(...args)=>statuses.push(args),
  request:async(path,opts)=>path==="/api/me"?{user:{id:"admin-a",role:"admin"},csrf:"fresh-token"}:requests.push({path,body:JSON.parse(opts.body)}),
  loadCalendar:async()=>{},renderDayPreview:()=>{}
 };
 const start=admin.indexOf("const planningColorDraft=new Map();");
 const end=admin.indexOf('$("planning-color-save")?.addEventListener',start);
 assert.ok(start>=0&&end>start,"draft implementation found");
 vm.runInNewContext(admin.slice(start,end),ctx);
 vm.runInNewContext('planningAdminSessionId="admin-a"',ctx);
 return {ctx,elements,requests,statuses,stage:ctx.planningColorStage,save:ctx.planningColorSave,
  discard:ctx.planningColorDiscard,pending:ctx.planningColorPending,canLeave:ctx.planningColorCanLeave,expireToast:()=>toastCallback?.()};
}
test("Meal colour draft spans dates, previews reset and persists only on Guardar",async()=>{
 const h=planningDraftHarness(),monday={date:"2026-12-07",classification:"Geral"},tuesday={date:"2026-12-08",classification:"Geral"};
 h.stage(monday,"breakfast",""); // restore the previously customised meal
 h.stage(tuesday,"lunch","orange");
 assert.equal(h.requests.length,0);
 assert.equal(h.ctx.planningColorDisplay(monday,"breakfast","blue"),"yellow");
 assert.equal(h.elements["planning-color-count"].textContent,"2 alterações · 2 dias");
 assert.equal(h.elements["planning-color-actions"].hidden,false);
 await h.save();
 assert.deepEqual(h.requests.map(r=>r.body),[{date:monday.date,meal:"breakfast",color:null},{date:tuesday.date,meal:"lunch",color:"orange"}]);
 assert.ok(h.requests.every(r=>r.path==="/api/v2/athletes/athlete-a/calendar/meal-color"));
 // O cartão fica visível a confirmar «Alterações guardadas» até o aviso expirar.
 assert.equal(h.elements["planning-color-actions"].hidden,false);h.expireToast();assert.equal(h.elements["planning-color-actions"].hidden,true);
});
test("Meal colour undo, original selection and cancelled exit never write",()=>{
 const h=planningDraftHarness(),day={date:"2026-12-07",classification:"Geral"};
 h.stage(day,"breakfast","green");
 h.stage(day,"breakfast","blue");
 assert.equal(h.pending(day.date,"breakfast"),undefined);
 h.stage(day,"breakfast","");
 assert.equal(h.canLeave(),false);
 assert.equal(h.pending(day.date,"breakfast").value,"");
 h.discard();
 assert.equal(h.pending(day.date,"breakfast"),undefined);
 assert.equal(h.requests.length,0);
 h.stage(day,"breakfast","green");
 h.ctx.window.confirm=()=>true;
 assert.equal(h.canLeave(),true);
 assert.equal(h.pending(day.date,"breakfast"),undefined);
});
test("Partial meal colour save keeps unsuccessful entries and reports failure",async()=>{
 const h=planningDraftHarness(),a={date:"2026-12-07"},b={date:"2026-12-08"};
 h.stage(a,"breakfast","orange");h.stage(b,"lunch","blue");
 let attempts=0;
 h.ctx.request=async(path)=>{if(path==="/api/me")return {user:{id:"admin-a",role:"admin"},csrf:"fresh-token"};if(++attempts===2)throw Error("test network failure");};
 await h.save();
 assert.equal(h.pending(a.date,"breakfast"),undefined);
 assert.equal(h.pending(b.date,"lunch").value,"blue");
 assert.equal(h.elements["planning-color-actions"].hidden,false);
 assert.equal(h.elements["planning-color-count"].textContent,"1 alteração · 1 dia");
 assert.match(h.elements["planning-color-feedback"].textContent,/Guardadas: 1 de 2/);
 assert.equal(h.statuses.at(-1)[1],"warn");
});


test("Colour actions remain a single inline row as days open and close",()=>{
 const h=planningDraftHarness();
 const bar=h.elements["planning-color-actions"];
 const fallback={append(node){node.parent=this;}},day={append(node){node.parent=this;}};
 h.elements["planning-color-fallback"]=fallback;
 h.ctx.planningColorPlaceBar();
 assert.equal(bar.parent,fallback);
 h.stage({date:"2026-12-07"},"breakfast","green");
 h.ctx.planningColorPlaceBar(day);
 assert.equal(bar.parent,day);
 assert.equal(bar.hidden,false);
 h.ctx.planningColorPlaceBar();
 assert.equal(bar.parent,fallback);
 assert.equal(bar.hidden,false);
 assert.equal(html.split('id="planning-color-actions"').length-1,1);
 assert.match(admin,/host\.append\(mealsHead,grid,optionsPanel\);\s*planningColorPlaceBar\(host\);\s*const suppSection=renderDaySupplements/);
 assert.match(admin,/function renderDayPreview\(day,host\)\{\s*planningColorPlaceBar\(\);\s*host\.replaceChildren/);
 assert.match(admin,/if\(wasSelected\)\{[^}]*planningColorPlaceBar\(\);/);
 const css=fs.readFileSync("static/admin-surface-palette.css","utf8");
 assert.match(css,/#planning-color-actions\{[^}]*position:static!important/);
 assert.match(css,/#calendar-days\.has-planning-selection \.calendar-day>\.planning-selection-count\{[^}]*grid-row:5/);
 assert.match(admin,/days\.classList\.toggle\("has-planning-selection",!!\(choices\.enabled&&model\?\.athlete\?\.meal_option_selection_enabled\)\)/);
});


test("Clean meal cards use consistent selectors and understated option links",()=>{
 const css=fs.readFileSync("static/admin-surface-palette.css","utf8");
 const clean=css.slice(css.indexOf("/* Clean day meal cards:"));
 assert.match(clean,/--tm-meal-select-size:166px;--tm-meal-select-height:35px/);
 assert.match(clean,/grid-template-columns:minmax\(0,1fr\) var\(--tm-meal-select-size\)/);
 assert.match(clean,/\.day-meal-header\{[^}]*background:transparent!important/);
 assert.match(clean,/\.day-color-select-shell\{[^}]*background:var\(--tm-meal-accent,var\(--tm-meal-inner\)\)/);
 assert.match(clean,/\.day-color-select\{[^}]*padding:5px 29px 5px 14px!important;white-space:nowrap/);
 assert.match(clean,/\.calendar-options-trigger\{[^}]*border-radius:0!important[^}]*justify-content:flex-start!important[^}]*background:transparent!important/);
 assert.match(clean,/\.calendar-options-trigger\[aria-expanded="true"\]::after/);
 assert.match(clean,/@container\(max-width:226px\)/);
 assert.match(clean,/@media\(max-width:680px\)\{\s*[^{}]*\.day-meals\{\s*grid-template-columns:minmax\(0,1fr\)!important/);
 assert.match(clean,/--tm-meal-select-height:40px/);
});


test("Mobile meal options stay immediately after the active meal; desktop keeps the full-width panel",()=>{
 const vm=require("node:vm");
 const a=admin.indexOf(" function placeOptionsPanel(){");
 const b=admin.indexOf("\n const optionsLayout=",a);
 assert.ok(a>=0&&b>a);
 const panel={},moves=[];
 const cell={after(node){moves.push(["meal",node]);}};
 const grid={after(node){moves.push(["grid",node]);}};
 let mobile=true;
 const context={window:{matchMedia:()=>({matches:mobile})},optionButtons:new Map([["lunch",{closest:()=>cell}]]),expandedMeal:"lunch",optionsPanel:panel,grid};
 const place=vm.runInNewContext(admin.slice(a,b)+"\nplaceOptionsPanel",context);
 place();
 assert.deepEqual(moves.pop(),["meal",panel]);
 mobile=false;place();
 assert.deepEqual(moves.pop(),["grid",panel]);
 assert.match(admin,/optionsPanel\.replaceChildren\(\);placeOptionsPanel\(\)/);
 assert.match(admin,/host\.contains\(grid\)&&!optionsPanel\.hidden/);
 const css=fs.readFileSync("static/admin-surface-palette.css","utf8");
 const clean=css.slice(css.indexOf("/* Clean day meal cards:"));
 assert.match(clean,/\.day-meal-label\{[^}]*font-size:14px!important/);
 assert.match(clean,/\.calendar-options-trigger\{[^}]*justify-content:flex-start!important;[^}]*background:transparent!important/);
 assert.match(clean,/\.day-color-select-shell\{\s*justify-self:end;/);
 assert.match(clean,/\.day-meals>\.calendar-wide-options\{\s*grid-column:1\/-1/);
});


test("Mobile day header and draft controls are compact without changing desktop placement",()=>{
 const css=fs.readFileSync("static/admin-surface-palette.css","utf8");
 const refinements=css.slice(css.indexOf("/* Planning detail refinements:"));
 assert.match(refinements,/\.calendar-option-accordion:last-child\{\s*border-radius:16px!important/);
 assert.match(refinements,/\.calendar-wide-options-close\{[^}]*border-radius:50%!important/);
 assert.match(refinements,/@media\(max-width:680px\)\{/);
 assert.match(refinements,/grid-template-areas:"date close" "classification classification"/);
 assert.match(refinements,/\.calendar-day-header-actions\{\s*display:contents!important/);
 assert.match(refinements,/\.calendar-day-classification-trigger\{[^}]*border-radius:999px!important/);
 assert.match(refinements,/#planning-color-actions:not\(\[hidden\]\)\{\s*position:fixed!important/);
 assert.match(refinements,/env\(safe-area-inset-bottom,0px\)/);
 assert.match(refinements,/#calendar-section:has\(#planning-color-actions:not\(\[hidden\]\)\):not\(\[hidden\]\)\{\s*padding-bottom:/);
 assert.match(css,/#planning-color-actions\[hidden\]\{display:none!important\}/);
 assert.equal(html.split('id="planning-color-actions"').length-1,1);
});


test("Mobile polish hides the classification caption, adds meal padding and emphasises draft actions",()=>{
 const css=fs.readFileSync("static/admin-surface-palette.css","utf8");
 const clean=css.slice(css.indexOf("/* Clean day meal cards:"));
 const mobile=css.slice(css.indexOf("/* Planning detail refinements:"));
 assert.match(clean,/--tm-meal-select-height:40px;padding:16px 16px!important/);
 assert.match(mobile,/\.calendar-day-classification-caption\{\s*display:none!important/);
 assert.match(mobile,/\.planning-color-reset\{[^}]*justify-content:flex-start!important[^}]*background:transparent!important[^}]*color:var\(--tm-meal-fg\)!important/);
 assert.match(mobile,/#planning-color-actions:not\(\[hidden\]\)\{[^}]*calc\(24px \+ env\(safe-area-inset-bottom,0px\)\)[^}]*border:0!important[^}]*animation:tmPlanningDraftEnter/);
 assert.match(mobile,/@keyframes tmPlanningDraftEnter\{/);
 assert.match(mobile,/@media\(prefers-reduced-motion:reduce\)\{/);
 assert.match(css,/#planning-color-actions\[hidden\]\{display:none!important\}/);
});


test("Colour drafts preview the selected published meal, never the previous colour",()=>{
 const start=admin.indexOf(" for(const entry of mealColorsForDay(day)){",admin.indexOf("function renderDayPreview(day,host){"));
 const end=admin.indexOf(" host.append(mealsHead,grid,optionsPanel);",start);
 assert.ok(start>=0&&end>start);
 const section=admin.slice(start,end);
 assert.match(section,/stateText\.textContent="Por guardar"/);
 assert.doesNotMatch(section,/Valores e opções atualizados após guardar|Atuais · /);
 assert.match(section,/const liveMeal=pending\?calendarColorPreview\(day\.date,displayColor,entry\.meal\):savedMeal/);
 assert.match(section,/macros\.textContent=calendarCompactNutrition\(newAverage\)/);
 assert.match(section,/if\(pending\)\{macros\.title="Pré-visualização da cor selecionada/);
 assert.match(section,/unavailable\.textContent=pending\?\(displayColor==="none"\?"—":"Valores por confirmar"\)/);
 assert.ok(section.indexOf("identity.append(note)")<section.indexOf("cell.append(macros)"));
 assert.match(section,/note\.setAttribute\("role","status"\)/);
 assert.match(section,/clock\.setAttribute\("aria-hidden","true"\)/);
 assert.doesNotMatch(section,/actions\.append\(note\)/);
 assert.ok(section.indexOf("if(pending){if(actions.childElementCount)cell.append(actions);grid.appendChild(cell);continue;}")<section.indexOf('button.textContent="Ver opções"'));
 assert.match(admin,/include_food_plans=1&include_color_previews=1/);
 assert.match(admin,/liveColorPreviews=data\.live_food_plans\?\.color_previews\|\|\{\}/);
 const css=fs.readFileSync("static/admin-surface-palette.css","utf8");
 assert.match(css,/\.planning-color-meal-actions>\.planning-color-reset\{[^}]*justify-content:flex-start!important[^}]*background:transparent!important[^}]*font:600 13px/);
 assert.match(css,/\.day-meal-identity\{[^}]*flex-direction:column/);
 assert.match(css,/\.planning-color-pending\{[^}]*cursor:default[^}]*color:#86551b!important/);
 assert.match(css,/html\[data-admin-theme="dark"\][^\n]*\.planning-color-pending\{color:#e4b46b!important\}/);
 assert.match(css,/@media\(min-width:681px\)\{\s*[^{}]*\.day-meals>\.day-meal\{padding:17px!important\}/);
});


test("Colour save refreshes the same admin session and retries a pre-write CSRF rejection only once",async()=>{
 const h=planningDraftHarness(),day={date:"2026-12-07"};
 h.stage(day,"breakfast","orange");
 let reads=0,writes=0;
 h.ctx.request=async(path,opts)=>{
  if(path==="/api/me"){
   assert.equal(opts.cache,"no-store");
   return {user:{id:"admin-a",role:"admin"},csrf:"token-"+(++reads)};
  }
  ++writes;assert.equal(h.ctx.csrf,"token-"+reads);
  if(writes===1)throw Error("csrf");
  assert.equal(JSON.parse(opts.body).color,"orange");
 };
 await h.save();
 assert.equal(reads,2);assert.equal(writes,2);
 assert.equal(h.pending(day.date,"breakfast"),undefined);
 // O cartão fica visível a confirmar «Alterações guardadas» até o aviso expirar.
 assert.equal(h.elements["planning-color-actions"].hidden,false);h.expireToast();assert.equal(h.elements["planning-color-actions"].hidden,true);
});

test("Changed, expired or repeatedly rejected admin sessions retain colour drafts",async()=>{
 for(const mode of ["changed","expired","csrf"]){
  const h=planningDraftHarness(),day={date:"2026-12-07"};
  h.stage(day,"breakfast","orange");
  let reads=0,writes=0;
  h.ctx.request=async(path)=>{
   if(path==="/api/me"){
    ++reads;
    if(mode==="expired")return {user:null,csrf:null};
    return {user:{id:mode==="changed"?"admin-b":"admin-a",role:"admin"},csrf:"fresh-token"};
   }
   ++writes;throw Error("csrf");
  };
  await h.save();
  assert.equal(writes,mode==="csrf"?2:0);
  assert.equal(reads,mode==="csrf"?2:1);
  assert.equal(h.pending(day.date,"breakfast").value,"orange");
  assert.equal(h.elements["planning-color-actions"].hidden,false);
  assert.match(h.elements["planning-color-feedback"].textContent,/Guardadas: 0 de 1/);
 }
});


test("Meal actions share one footer with options left and model reset right",()=>{
 const start=admin.indexOf(" for(const entry of mealColorsForDay(day)){",admin.indexOf("function renderDayPreview(day,host){"));
 const end=admin.indexOf(" host.append(mealsHead,grid,optionsPanel);",start);
 assert.ok(start>=0&&end>start);
 const section=admin.slice(start,end);
 assert.match(section,/actions\.append\(reset\)/);
 assert.match(section,/optionButtons\.set\(entry\.meal,button\);actions\.prepend\(button\);cell\.append\(actions\)/);
 assert.match(section,/if\(pending\)\{if\(actions\.childElementCount\)cell\.append\(actions\);grid\.appendChild\(cell\);continue;\}/);
 const css=fs.readFileSync("static/admin-surface-palette.css","utf8");
 const row=css.slice(css.indexOf("/* Day meal actions:"));
 assert.match(row,/\.planning-color-meal-actions\{[^}]*flex-flow:row nowrap[^}]*justify-content:space-between/);
 assert.match(row,/\.planning-color-meal-actions>\.calendar-options-trigger\{[^}]*width:auto!important/);
 assert.match(row,/\.planning-color-meal-actions>\.planning-color-reset\{[^}]*margin:0 0 0 auto!important[^}]*justify-content:flex-end!important/);
 assert.match(row,/@container\(max-width:205px\)/);
});

test("Colour save confirmation is temporary and independent of persistent errors",async()=>{
 const h=planningDraftHarness(),day={date:"2026-12-07"};
 h.stage(day,"breakfast","orange");await h.save();
 assert.equal(h.elements["planning-color-toast"].textContent,"Alterações guardadas");
 assert.equal(h.statuses.at(-1)[0],"");
 h.expireToast();assert.equal(h.elements["planning-color-toast"].textContent,"");
 h.ctx.showPlanningColorToast();h.ctx.clearPlanningColorToast();
 assert.equal(h.elements["planning-color-toast"].textContent,"");
 h.stage(day,"lunch","blue");
 h.ctx.request=async()=>{throw Error("test failure");};
 await h.save();
 assert.equal(h.elements["planning-color-toast"].textContent,"");
 assert.match(h.elements["planning-color-feedback"].textContent,/test failure/);
 assert.equal(h.statuses.at(-1)[1],"warn");
 assert.match(admin,/if\(model&&String\(model\.athlete\.id\)!==athleteId\)clearPlanningColorToast\(\)/);
 assert.match(html,/id="planning-color-toast" role="status" aria-live="polite" aria-atomic="true"/);
});
test("Mobile monthly tiles shorten the fallback label and increase horizontal inset",()=>{
 const css=fs.readFileSync("static/admin-microcycles.css","utf8");
 assert.match(admin,/day\.classification\|\|"Por definir"/);
 assert.match(admin,/prefix\.className="calendar-fallback-prefix";prefix\.textContent="Geral · "/);
 assert.match(css,/@media\(max-width:680px\)\{\s*[^{}]*\.calendar-day\{padding-inline:5px!important\}/);
 assert.match(css,/\.calendar-fallback-prefix\{display:none!important\}/);
 assert.match(css,/#planning-color-toast\{\s*position:fixed/);
});

test("The action card itself confirms the save for three seconds on desktop and mobile",async()=>{
 for(const desktop of [true,false]){
  const h=planningDraftHarness(desktop),day={date:"2026-12-07"};
  h.stage(day,"breakfast","orange");await h.save();
  assert.equal(h.elements["planning-color-saved"].textContent,"Alterações guardadas");
  assert.equal(h.elements["planning-color-toast"].textContent,"Alterações guardadas");
  assert.equal(h.elements["planning-color-actions"].hidden,false);
  assert.equal(h.elements["planning-color-save"].disabled,true);
  assert.equal(h.elements["planning-color-undo"].disabled,true);
  h.expireToast();
  assert.equal(h.elements["planning-color-saved"].textContent,"");
  assert.equal(h.elements["planning-color-actions"].hidden,true);
  h.ctx.showPlanningColorToast();
  h.stage(day,"lunch","blue");
  assert.equal(h.elements["planning-color-saved"].textContent,"");
  assert.equal(h.elements["planning-color-actions"].hidden,false);
  assert.equal(h.elements["planning-color-save"].disabled,false);
 }
 const css=fs.readFileSync("static/admin-microcycles.css","utf8");
 assert.match(html,/id="planning-color-saved" role="status" aria-live="polite" aria-atomic="true"/);
 assert.match(css,/@media\(min-width:681px\)\{\s*#planning-color-toast\{display:none!important\}/);
 assert.match(css,/#planning-color-saved:not\(:empty\)\{[^}]*min-height:36px/);
});
