/* The Mile Backoffice — barra de navegação em baixo no telemóvel (09/12/2026).
   Só no telemóvel (≤830px). Não muda destinos: cada botão usa as ligações que
   já existem na barra lateral (mesmos eventos), com recurso ao endereço. */
(()=>{'use strict';
 if(window.__tmTabbar)return;window.__tmTabbar=true;
 const mq=window.matchMedia('(max-width:830px)');
 const $=id=>document.getElementById(id);
 const svg=p=>'<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">'+p+'</svg>';
 const ICON={
  home:svg('<path d="M4 10.5 12 4l8 6.5V19a1 1 0 0 1-1 1h-4v-6h-6v6H5a1 1 0 0 1-1-1z"/>'),
  clients:svg('<circle cx="9" cy="8" r="3.2"/><path d="M3.5 19c.8-3.2 3-5 5.5-5s4.7 1.8 5.5 5"/><circle cx="17" cy="9" r="2.4"/><path d="M16 14c2.2.2 3.8 1.8 4.5 4.5"/>'),
  agenda:svg('<rect x="3.5" y="5" width="17" height="15" rx="3"/><path d="M8 3v4M16 3v4M3.5 10h17"/>'),
  // Mesmo ícone de Consultas da barra lateral do computador.
  nutrition:svg('<path d="M9 4H7.5C5.6 4 4 5.6 4 7.5v11C4 20.4 5.6 22 7.5 22h9c1.9 0 3.5-1.6 3.5-3.5v-11C20 5.6 18.4 4 16.5 4H15"/><path d="M9 4c0-1.1.9-2 2-2h2c1.1 0 2 .9 2 2s-.9 2-2 2h-2c-1.1 0-2-.9-2-2z"/><path d="m8.5 14 2 2 5-5"/>'),
  more:svg('<circle cx="6" cy="12" r="1.3"/><circle cx="12" cy="12" r="1.3"/><circle cx="18" cy="12" r="1.3"/>'),
  chev:'<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M6.5 9.5 12 15l5.5-5.5"/></svg>'
 };
 const NUTRITION=[['planning','Planeamento','/?nav=planning'],['consultations','Consultas','/admin-consultas'],['create-plan','Planos','/?nav=create-plan'],['food-library','Biblioteca','/food-library']];
 const LIBRARY=[['foods','Alimentos','Base nutricional','/?nav=food-library'],['nutrition-supplements','Suplementos','Catálogo e doses','/?nav=nutrition-supplements'],['visual-portions','Porções visuais','Fotos de referência','/?nav=visual-portions'],['dishes','Pratos','Pratos do chef','/?nav=dishes'],['recipe-library','Receitas','Receitas e categorias','/?nav=recipe-library'],['equivalents','Equivalentes','Hidratos equivalentes','/?nav=equivalents']];
 const MORE=[['assessments','Avaliações','/?nav=assessments'],['teams','Equipas','/?nav=teams'],['translations','Traduções','/?nav=translations'],['settings','Definições','/?nav=settings'],['account','Minha conta','/?nav=account']];
 const TITLES={players:'Clientes','create-plan':'Planos',appointments:'Agenda'};
 // «+» com escolha (Agendamentos): abre um menu com as ações originais da página.
 const ADD_MENU={appointments:[['#tm-appt-new-booking','Nova marcação','Consulta para um cliente'],['#tm-work-new-event','Evento','Reunião, formação, deslocação']]};
 const ADD={foods:'#new','food-library':'#new','nutrition-supplements':'#supp-library-new',dishes:'#dish-add-toggle','recipe-library':'#recipe-add',equivalents:'#eq-new',players:'#tm-players-new','create-plan':'#entry-create-mobile'};
 const TAB_OF={dashboard:'home',players:'clients',appointments:'agenda','create-plan':'nutrition',planning:'nutrition',consultations:'nutrition','food-library':'nutrition',foods:'nutrition','nutrition-supplements':'nutrition','visual-portions':'nutrition',dishes:'nutrition','recipe-library':'nutrition',equivalents:'nutrition',assessments:'more',teams:'more',translations:'more',settings:'more',account:'more',forms:'nutrition'};
 const LIB_KEYS=new Set(LIBRARY.map(l=>l[0]).concat('food-library'));
 const linkFor=key=>$('tm-admin-nav-'+key)||document.querySelector('.tm-admin-nav-link[href="/?nav='+key+'"]');
 function go(key,href){
  if(key==='foods'||key==='food-library'){if(window.tmOpenAdminFoodLibrary){window.tmOpenAdminFoodLibrary('foods');return}}
  if(key==='nutrition-supplements'&&window.tmOpenAdminFoodLibrary){window.tmOpenAdminFoodLibrary('supplements');return}
  if(key==='visual-portions'&&window.tmOpenAdminFoodLibrary){window.tmOpenAdminFoodLibrary('portions');return}
  if(key==='recipe-library'&&window.tmOpenAdminRecipeLibrary){window.tmOpenAdminRecipeLibrary();return}
  if(key==='dishes'&&window.tmOpenAdminMenusRecipes){window.tmOpenAdminMenusRecipes();return}
  if(key==='equivalents'&&window.tmOpenAdminEquivalents){window.tmOpenAdminEquivalents();return}
  const el=linkFor(key);
  if(el&&!el.hidden&&document.getElementById('admin-workspace')){el.click();return}
  window.location.href=href;
 }
 function activeKey(){
  const path=window.location.pathname;
  if(path.startsWith('/admin-appointments'))return 'appointments';
  if(path.startsWith('/admin-consultas'))return 'consultations';
  if(path.startsWith('/create-plan'))return 'create-plan';
  if(path.startsWith('/food-library'))return 'foods';
  const nodes=document.querySelectorAll('.tm-admin-sidebar .tm-admin-nav-link.is-active,.tm-admin-sidebar .tm-admin-nav-link[aria-current="page"],.tm-admin-sidebar .tm-admin-subnav-link.is-active,.tm-admin-sidebar .tm-admin-subnav-link[aria-current="page"]');
  let key='';
  for(const n of nodes){const k=(n.id||'').replace('tm-admin-nav-','');if(LIB_KEYS.has(k)&&k!=='food-library')return k;if(k&&TAB_OF[k])key=key||k}
  return key||'dashboard';
 }
 let bar,nutri,nutriHead,libBtn,head,titleEl,actions,sheet,lastKey='';
 function closeSheet(){if(sheet){sheet.hidden=true;document.documentElement.classList.remove('tm-tabbar-sheet-open')}}
 function openSheet(items,current,anchor){
  if(!sheet){sheet=document.createElement('div');sheet.className='tm-tabbar-sheet';sheet.hidden=true;sheet.setAttribute('role','menu');document.body.append(sheet);
   document.addEventListener('pointerdown',e=>{if(sheet&&!sheet.hidden&&!sheet.contains(e.target)&&!e.target.closest('.tm-tabbar-more,.tm-tabbar-lib,.tm-tabbar-add-menu,.tm-tabbar-plan-switch'))closeSheet()});
   document.addEventListener('keydown',e=>{if(e.key==='Escape')closeSheet()});}
  sheet.replaceChildren();sheet.dataset.anchor=anchor;sheet.style.removeProperty('top');
  for(const [key,label,sub,href,fn] of items){
   if(key==='-'){const hr=document.createElement('hr');hr.className='tm-tabbar-sheet-sep';hr.setAttribute('aria-hidden','true');sheet.append(hr);continue}
   const b=document.createElement('button');b.type='button';b.setAttribute('role','menuitem');if(key===current)b.classList.add('is-current');
   b.innerHTML='<span></span>'+(sub?'<small></small>':'');b.querySelector('span').textContent=label;if(sub)b.querySelector('small').textContent=sub;
   if(key==='translations'&&window.tmTranslationsPending>0)b.dataset.tmBadge=String(window.tmTranslationsPending);
   b.addEventListener('click',()=>{closeSheet();fn?fn():go(key,href)});sheet.append(b);
  }
  sheet.hidden=false;document.documentElement.classList.add('tm-tabbar-sheet-open');
 }
 // Planeamento (09/12/2026): jogador e secção numa só linha. As abas originais
 // (#backoffice-nav) ficam escondidas no telemóvel; esta pill abre-as numa lista em vidro.
 let planBtn;
 function planningSwitch(){
  const nav=document.getElementById('backoffice-nav');
  const header=nav&&nav.closest('.tm-planning-unified-header');
  if(!header){if(planBtn)planBtn.hidden=true;return}
  if(!planBtn){
   planBtn=document.createElement('button');planBtn.type='button';planBtn.className='tm-tabbar-plan-switch';planBtn.setAttribute('aria-haspopup','menu');
   planBtn.addEventListener('click',()=>{
    if(sheet&&!sheet.hidden&&sheet.dataset.anchor==='plan'){closeSheet();return}
    const tabs=[...nav.querySelectorAll('button[data-view]')].filter(b=>!b.hidden&&getComputedStyle(b).display!=='none');
    const cur=tabs.find(b=>b.classList.contains('active')||b.getAttribute('aria-selected')==='true'||b.getAttribute('aria-pressed')==='true');
    const items=tabs.map(b=>[b.dataset.view,b.textContent.trim(),'','',()=>{b.click();setTimeout(planningSwitch,50)}]);
    // Ficha (30/12/2026): no fim, separada das áreas por um traço.
    const fx=nav.querySelector('.tm-fx-tab:not([hidden])');
    if(fx)items.push(['-','','','',null],['ficha',fx.textContent.trim(),'','',()=>fx.click()]);
    openSheet(items,cur&&cur.dataset.view,'plan');
    sheet.style.top=Math.round(planBtn.getBoundingClientRect().bottom+6)+'px';
   });
   new MutationObserver(()=>planningSwitch()).observe(nav,{attributes:true,subtree:true,attributeFilter:['class','aria-selected','aria-pressed','hidden']});
  }
  if(planBtn.parentElement!==header)header.append(planBtn);
  planBtn.hidden=false;
  const tabs=[...nav.querySelectorAll('button[data-view]')];
  const cur=tabs.find(b=>b.classList.contains('active')||b.getAttribute('aria-selected')==='true'||b.getAttribute('aria-pressed')==='true')||tabs[0];
  const label=cur?cur.textContent.trim():'Secção';
  if(planBtn.dataset.label!==label){planBtn.dataset.label=label;planBtn.innerHTML='<span></span>'+ICON.chev;planBtn.querySelector('span').textContent=label;planBtn.setAttribute('aria-label','Secção: '+label)}
 }
 function build(){
  bar=document.createElement('nav');bar.className='tm-tabbar';bar.setAttribute('aria-label','Navegação principal');
  const tabs=[['home','Início',()=>go('dashboard','/')],['clients','Clientes',()=>go('players','/?nav=players')],['nutrition','Nutrição',()=>{const item=NUTRITION[0];go(item[0],item[2])}],
   ['agenda','Agenda',()=>go('appointments','/admin-appointments')],
   ['more','Mais',()=>{if(sheet&&!sheet.hidden&&sheet.dataset.anchor==='more'){closeSheet();return}openSheet(MORE.map(m=>[m[0],m[1],'',m[2]]).filter(m=>m[0]!=='teams'||linkFor('teams')||!document.getElementById('admin-workspace')),activeKey(),'more')}]];
  for(const [id,label,fn] of tabs){const b=document.createElement('button');b.type='button';b.dataset.tab=id;if(id==='more')b.classList.add('tm-tabbar-more');b.innerHTML=ICON[id]+'<span>'+label+'</span>';b.addEventListener('click',fn);bar.append(b)}
  document.body.append(bar);
  nutri=document.createElement('div');nutri.className='tm-tabbar-nutrition';nutri.hidden=true;
  const seg=document.createElement('div');seg.className='tm-tabbar-seg';seg.setAttribute('role','group');seg.setAttribute('aria-label','Nutrição');
  for(const [key,label,href] of NUTRITION){const b=document.createElement('button');b.type='button';b.dataset.key=key;b.textContent=label;b.addEventListener('click',()=>{try{localStorage.setItem('tm-tabbar-nutrition',key)}catch(_){}go(key,href)});seg.append(b)}
  libBtn=document.createElement('button');libBtn.type='button';libBtn.className='tm-tabbar-lib';libBtn.setAttribute('aria-haspopup','menu');libBtn.hidden=true;
  libBtn.addEventListener('click',()=>{if(sheet&&!sheet.hidden&&sheet.dataset.anchor==='lib'){closeSheet();return}openSheet(LIBRARY,activeKey(),'lib');if(searchRow&&libBtn.parentElement!==head)sheet.style.top=Math.round(libBtn.getBoundingClientRect().bottom+6)+'px'});
  head=document.createElement('div');head.className='tm-tabbar-head';
  titleEl=document.createElement('h1');titleEl.className='tm-tabbar-title';
  actions=document.createElement('div');actions.className='tm-tabbar-actions';
  head.append(libBtn,titleEl,actions);
  // 30/12/2026 (Raquel, canvas «Páginas · títulos uniformes», opção A): a Nutrição também tem título,
  // com o «+» de cada área à direita, como Clientes e Agenda.
  nutriHead=document.createElement('div');nutriHead.className='tm-tabbar-nutri-head';
  const nutriTitle=document.createElement('h1');nutriTitle.className='tm-tabbar-title';nutriTitle.textContent='Nutrição';
  nutriHead.append(nutriTitle);
  nutri.append(nutriHead,seg);
  const host=document.querySelector('.tm-admin-sidebar');
  (host&&host.parentNode?host.parentNode:document.body).insertBefore(nutri,host?host.nextSibling:document.body.firstChild);
  nutri.after(head);
 }
 function refresh(){
  if(!bar)return;
  // No ecrã de início de sessão não há navegação (10/12/2026).
  const login=document.getElementById('admin-login-panel');
  const on=mq.matches&&!(login&&!login.hidden);document.documentElement.classList.toggle('tm-tabbar-on',on);
  bar.hidden=!on;if(!on){nutri.hidden=true;head.hidden=true;unplaceHead();if(planBtn)planBtn.hidden=true;for(const el of document.querySelectorAll('.tm-tabbar-proxied'))el.classList.remove('tm-tabbar-proxied');closeSheet();return}
  const key=activeKey(),tab=TAB_OF[key]||'home';
  for(const b of bar.querySelectorAll('button'))b.classList.toggle('is-active',b.dataset.tab===tab);
  const isNut=tab==='nutrition';nutri.hidden=!isNut;
  if(isNut){
   const nkey=LIB_KEYS.has(key)?'food-library':(key==='forms'?'planning':key);
   try{localStorage.setItem('tm-tabbar-nutrition',nkey)}catch(_){}
   for(const b of nutri.querySelectorAll('.tm-tabbar-seg button'))b.classList.toggle('is-active',b.dataset.key===nkey);
   const lib=LIBRARY.find(l=>l[0]===key);libBtn.hidden=!LIB_KEYS.has(key);
   if(!libBtn.hidden){libBtn.innerHTML='<span></span>'+ICON.chev;libBtn.querySelector('span').textContent=lib?lib[1]:'Alimentos'}
  }
  renderHead(key,isNut);
  placeHead(isNut);
  planningSwitch();
  if(key!==lastKey){lastKey=key;closeSheet();setTimeout(refresh,500);setTimeout(refresh,1500)}
 }
 // 28/12/2026 (Raquel): na Nutrição não há título; o seletor da Biblioteca e o «+» passam para a linha
 // da pesquisa, que fica à mesma altura em Planeamento, Consultas, Planos e Biblioteca.
 let searchRow=null;
 function unplaceHead(){
  if(searchRow){const host=searchRow.firstElementChild;if(host&&host!==head)searchRow.before(host);searchRow.remove();searchRow=null}
  if(head&&nutri&&head.previousElementSibling!==nutri)nutri.after(head);
  if(head&&libBtn&&libBtn.parentElement!==head)head.prepend(libBtn);
  if(head&&actions&&actions.parentElement!==head)head.append(actions);
 }
 function placeHead(isNut){
  if(!isNut||head.hidden){unplaceHead();return}
  const input=[...document.querySelectorAll('input')].find(e=>e.offsetParent!==null&&/^Pesquisar/.test(e.placeholder||''));
  const host=input?.closest('.tm-search-host');
  if(searchRow&&searchRow.isConnected&&host&&searchRow.firstElementChild===host&&searchRow.contains(head)&&(libBtn.hidden||searchRow.nextElementSibling===libBtn)){if(nutriHead&&actions.parentElement!==nutriHead)nutriHead.append(actions);return}
  unplaceHead();
  if(!host){if(!isLibKey())head.hidden=true;return}
  searchRow=document.createElement('div');searchRow.className='tm-tabbar-searchrow';
  host.before(searchRow);searchRow.append(host,head);
  if(nutriHead)nutriHead.append(actions);
  // O seletor da Biblioteca (Alimentos, Pratos…) fica logo por baixo, junto aos filtros da página.
  if(!libBtn.hidden)searchRow.after(libBtn);
 }
 function isLibKey(){return LIB_KEYS.has(activeKey())}
 // Título grande e ações («+», traduzir) na mesma linha, no telemóvel.
 // Os botões originais ficam escondidos no telemóvel e são acionados por estes.
 function proxy(orig,cls,label){
  const b=document.createElement('button');b.type='button';b.className=cls;b.setAttribute('aria-label',label);
  const icon=orig.querySelector('svg');if(icon&&cls.includes('translate'))b.append(icon.cloneNode(true));
  b.addEventListener('click',()=>orig.click());return b;
 }
 function renderHead(key,isNut){
  for(const el of document.querySelectorAll('.tm-tabbar-proxied,.tm-tabbar-empty-row'))el.classList.remove('tm-tabbar-proxied','tm-tabbar-empty-row');
  const isLib=LIB_KEYS.has(key);const title=TITLES[key];
  head.hidden=!(isLib||title);if(head.hidden)return;
  libBtn.hidden=!isLib;titleEl.hidden=isLib||isNut;titleEl.textContent=title||'';
  actions.replaceChildren();
  const add=ADD[key]?[...document.querySelectorAll(ADD[key])].find(e=>e.offsetParent!==null||e.classList.contains('tm-tabbar-proxied')):null;
  // No telemóvel as Traduções ficam só em «Mais»: o atalho de cada página esconde-se (CSS).
  const tr=null;
  if(add){actions.append(proxy(add,'tm-tabbar-act tm-tabbar-add',(add.getAttribute('aria-label')||add.textContent||'Novo').trim()));add.classList.add('tm-tabbar-proxied')}
  const menu=(ADD_MENU[key]||[]).map(([sel,label,sub])=>[document.querySelector(sel),label,sub]).filter(x=>x[0]);
  if(!add&&menu.length){
   const b=document.createElement('button');b.type='button';b.className='tm-tabbar-act tm-tabbar-add tm-tabbar-add-menu';
   b.setAttribute('aria-label','Adicionar');b.setAttribute('aria-haspopup','menu');
   b.addEventListener('click',()=>{if(sheet&&!sheet.hidden&&sheet.dataset.anchor==='add'){closeSheet();return}
    openSheet(menu.map(([el,label,sub])=>['',label,sub,'',()=>el.click()]),'','add')});
   actions.append(b);
  }
  // A linha onde estavam estes botões fica vazia: esconde-se também (sem espaço em branco).
  for(const el of [add,tr]){let row=el?.parentElement;
   for(let depth=0;row&&depth<2&&row.id!=='admin-workspace';depth++){
    const others=[...row.children].filter(c=>!c.classList.contains('tm-tabbar-proxied')&&!c.classList.contains('tm-tabbar-empty-row')&&c.offsetParent!==null&&c.getBoundingClientRect().height>0);
    if(others.length)break;row.classList.add('tm-tabbar-empty-row');row=row.parentElement;}}
 }
 function init(){
  if(bar)return;build();refresh();
  const side=document.querySelector('.tm-admin-sidebar');
  let t=0;const schedule=()=>{if(t)return;t=requestAnimationFrame(()=>{t=0;refresh()})};
  if(side)new MutationObserver(schedule).observe(side,{subtree:true,attributes:true,attributeFilter:['class','aria-current','hidden']});
  // Atalhos que chegam depois (ex.: traduzir) também entram no cabeçalho.
  const ws=document.getElementById('admin-workspace');let wt=0;
  if(ws)new MutationObserver(muts=>{if(!mq.matches)return;if(!muts.some(m=>[...m.addedNodes].some(n=>n.nodeType===1&&(n.matches?.('.tm-i18n-library-link,.tm-action-new')||n.querySelector?.('.tm-i18n-library-link,.tm-action-new')))))return;clearTimeout(wt);wt=setTimeout(refresh,150)}).observe(ws,{childList:true,subtree:true});
  const loginPanel=document.getElementById('admin-login-panel');
  if(loginPanel)new MutationObserver(refresh).observe(loginPanel,{attributes:true,attributeFilter:['hidden']});
  mq.addEventListener?.('change',refresh);window.addEventListener('popstate',refresh);
 }
 if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',()=>setTimeout(init,0));else setTimeout(init,0);
})();

/* Computador (09/12/2026): o «+» (e o atalho de tradução ao lado) fica na mesma linha dos
   filtros e da pesquisa. Move a linha de ações para junto do painel de filtros, num
   invólucro em flex; no telemóvel (≤830px) devolve tudo ao sítio original. */
(()=>{
 if(window.__tmFilterDock)return;window.__tmFilterDock=true;
 const SPECS=[
  ['#tm-players-page > .tm-players-heading','#tm-players-filter-panel'],
  ['#tm-food-library-page .food-library-top','#tm-food-library-page .tm-food-filter-panel'],
  ['.tm-supp-library-toolbar','.tm-supp-library-search-panel'],
  ['.dish-catalog-surface > .dish-catalog-filters','#dish-outside-filters'],
  ['#recipe-library-toolbar','#recipe-external-filters'],
  ['#plan-entry .plan-library-actions','#plan-entry .plan-library-filters']
 ];
 const desk=window.matchMedia('(min-width:831px)');
 const docked=new Map();
 function dock(){
  for(const [rs,ps] of SPECS){
   const row=document.querySelector(rs),panel=document.querySelector(ps);
   if(!row||!panel||docked.has(row)||row.contains(panel)||panel.contains(row))continue;
   const mark=document.createComment('tm-filter-dock');row.before(mark);
   const wrap=document.createElement('div');wrap.className='tm-filter-dock';
   const cs=getComputedStyle(panel);
   wrap.style.marginTop=cs.marginTop;wrap.style.marginBottom=cs.marginBottom;
   panel.before(wrap);wrap.append(panel,row);
   panel.classList.add('tm-filter-dock-panel');row.classList.add('tm-filter-dock-actions');
   docked.set(row,{mark,wrap,panel});
  }
 }
 function undock(){
  for(const [row,{mark,wrap,panel}] of docked){
   wrap.before(panel);mark.replaceWith(row);wrap.remove();
   panel.classList.remove('tm-filter-dock-panel');row.classList.remove('tm-filter-dock-actions');
  }
  docked.clear();
 }
 // A altura do «+» acompanha a dos filtros (36–48px, conforme a página).
 function size(){for(const {wrap,panel} of docked.values()){const ctl=[...panel.querySelectorAll('input,.tm-select-shell,.tm-search-host,label')].find(e=>e.offsetParent);const h=Math.round((ctl||panel).getBoundingClientRect().height);if(h>=32&&h<=52)wrap.style.setProperty('--tm-dock-h',h+'px')}}
 let t=0;
 const run=()=>{clearTimeout(t);t=setTimeout(()=>{desk.matches?(dock(),size()):undock()},60)};
 function init(){
  run();
  desk.addEventListener?.('change',run);
  const ws=document.getElementById('admin-workspace')||document.body;
  new MutationObserver(()=>{if(desk.matches)run()}).observe(ws,{childList:true,subtree:true});
 }
 if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',()=>setTimeout(init,0));else setTimeout(init,0);
})();


/* Computador (09/12/2026): título em todas as páginas, na linha da seta «‹»; sem títulos
   repetidos dentro da página; «+ Novo»/«+ Nova» (o nome completo fica no aria-label);
   aviso de traduções por tratar em «Traduções» e «Mais» (computador e telemóvel). */
(()=>{
 if(window.__tmPageChrome)return;window.__tmPageChrome=true;
 const TITLE={players:'Clientes',assessments:'Avaliações',foods:'Alimentos','food-library':'Alimentos','nutrition-supplements':'Suplementos','visual-portions':'Porções visuais',
  dishes:'Pratos','recipe-library':'Receitas',equivalents:'Equivalentes','create-plan':'Planos',planning:'Planeamento',forms:'Formulários',teams:'Equipas',translations:'Traduções',settings:'Definições',account:'Minha conta'};
 const NEW=[['#tm-players-new','+ Novo','Novo cliente'],['#new','+ Novo','Novo alimento'],['#supp-library-new','+ Novo','Novo suplemento'],['#dish-add-toggle','+ Novo','Novo prato'],
  ['#recipe-add','+ Nova','Nova receita'],['#eq-new','+ Nova','Nova fonte'],['.tm-as-new','+ Nova','Nova avaliação'],['.tr-new','+ Nova','Nova equipa']];
 // Planos: o botão tem o «+» num span próprio; muda só o texto.
 const PLAN_NEW=['#entry-create > span:not(.entry-icon)','Novo','Criar novo'];
 const desk=window.matchMedia('(min-width:831px)');
 function activeTitle(){
  // Subpáginas da Biblioteca (Suplementos, Pratos…) têm o seu próprio link ativo além de «Biblioteca».
  const links=[...document.querySelectorAll('.tm-admin-sidebar :is(.tm-admin-nav-link,.tm-admin-subnav-link):is([aria-current="page"],.is-active)')];
  if(!links.length)return '';
  const keyOf=l=>(l.id||'').replace(/^tm-admin-nav-/,'');
  const link=links.find(l=>{const k=keyOf(l);return k&&k!=='food-library'&&TITLE[k]})||links[0];
  const key=keyOf(link);
  return TITLE[key]||(link.querySelector('.tm-admin-nav-label')||link).textContent.trim();
 }
 let titleEl;
 function paint(){
  const nav=document.getElementById('tm-dashboard-return');
  if(nav){
   if(!titleEl){titleEl=document.createElement('h1');titleEl.className='tm-page-title';nav.append(titleEl)}
   const t=activeTitle();if(titleEl.textContent!==t)titleEl.textContent=t;
   // O mesmo título já escrito dentro da página (Avaliações, Equipas, Definições…) não se repete.
   for(const h of document.querySelectorAll('.tm-page-title-dup'))if(h.textContent.trim()!==t)h.classList.remove('tm-page-title-dup');
   if(t)for(const h of document.querySelectorAll('#admin-workspace .tm-admin-work-area :is(h1,h2):not(.tm-page-title)'))
    if(h.textContent.trim()===t&&!h.closest('dialog,.tm-admin-sidebar')&&!h.classList.contains('tm-page-title-dup'))h.classList.add('tm-page-title-dup');
  }
  for(const [sel,short,full] of NEW)for(const b of document.querySelectorAll(sel)){
   if(!b.dataset.tmFull){b.dataset.tmFull=b.textContent.trim()||full;if(!b.getAttribute('aria-label'))b.setAttribute('aria-label',full)}
   const want=desk.matches?short:b.dataset.tmFull;if(b.textContent!==want&&!b.querySelector('svg,img,span'))b.textContent=want;
  }
  for(const sp of document.querySelectorAll(PLAN_NEW[0])){const want=desk.matches?PLAN_NEW[1]:PLAN_NEW[2];if(sp.textContent!==want)sp.textContent=want;const b=sp.parentElement;if(b&&!b.getAttribute('aria-label'))b.setAttribute('aria-label','Novo plano')}
  const n=window.tmTranslationsPending||0;
  for(const el of document.querySelectorAll('#tm-admin-nav-translations,#tm-admin-nav-more-desk,#tm-admin-more-flyout [data-tm-proxy="translations"],.tm-tabbar [data-tab="more"]')){
   if(n>0){if(el.dataset.tmBadge!==String(n))el.dataset.tmBadge=String(n)}else if('tmBadge' in el.dataset)delete el.dataset.tmBadge;
  }
 }
 let t=0;const run=()=>{clearTimeout(t);t=setTimeout(paint,40)};
 function init(){
  run();desk.addEventListener?.('change',run);
  document.addEventListener('tm:translations-pending',run);
  const ws=document.getElementById('admin-workspace')||document.body;
  new MutationObserver(run).observe(ws,{childList:true,subtree:true,attributes:true,attributeFilter:['aria-current','hidden']});
 }
 if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',()=>setTimeout(init,0));else setTimeout(init,0);
})();
