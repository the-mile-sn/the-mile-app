/* The Mile Select — only dropdown implementation for the admin. */
(()=>{'use strict';
const IDS=['plan-finish-player','plan-finish-type','tm-players-access','tm-clients-type-filter','category','tm-portion-category','dish-category-filter','new-dish-category','recipe-filter-category','recipe-filter-type','recipe-filter-status','recipe-category','recipe-type','recipe-pdf-category','library-player-filter','library-type-filter','search-plan-type','plan-player','plan-type','supp-lib-moment','supp-lib-rule','supp-lib-pack-kind','supp-lib-pack-unit','i18n-status','i18n-fields','tm-notify-preview-kind','tm-notify-history-recipient','tm-notify-menu-change','tm-notify-template-kind',
 // Agendamentos (09/12/2026)
 'tm-appt-bookings-professional','tm-appt-bookings-service','tm-appt-preview-service','tm-appt-preview-mode','tm-appt-rule-start','tm-appt-rule-buffer','tm-appt-rule-hold','tm-appt-rule-max','tm-appt-rule-notice','tm-appt-service-category','tm-appt-booking-service',
 // Planeamento, diálogos e Porções (09/12/2026)
 'calendar-new-kind','calendar-new-session','menu-picker-category','import-color','peri-kind','monitoring-weight-menstruation','monitoring-game-match','monitoring-game-minutes','tm-work-task-status','tm-work-task-responsible','new-sex','recipe-visibility','tm-portion-preview-athlete','tm-portion-preview-plan','tm-portion-preview-meal','tm-portion-preview-option','monitoring-weight-period','monitoring-weight-month'];
const instances=new Map();
const SEARCH_ALWAYS=['library-player-filter','plan-player','plan-finish-player'];
const SHORT_CAPTIONS={'Tipo de conta':'Tipo','Tipo de plano':'Tipo'}; // no telemóvel
const PILL_IDS=['calendar-new-kind','calendar-new-session','menu-picker-category','recipe-filter-category','recipe-filter-type','recipe-filter-status','dish-category-filter','tm-portion-category','tm-players-access','tm-clients-type-filter','library-player-filter','library-type-filter'];
// Opção vazia («Tipo», «Categoria»…) mostra «Todos/Todas» em vez de repetir o título.
function optText(state,opt){const t=(opt?.textContent||'').trim();const c=state.pillCaption;if(!c||!opt||opt.value!=='')return t;{const m=t.match(/^(tod[oa]s)\b/i);if(m)return m[1][0].toUpperCase()+m[1].slice(1).toLowerCase();}if(t.toLocaleLowerCase('pt-PT')!==c.toLocaleLowerCase('pt-PT')&&t!=='')return t;return /a$/i.test(c)?'Todas':'Todos'}
function setup(select){
 if(select.id==='dish-category-filter'&&select.closest('#dish-filter-parking'))return;
 if(instances.has(select)||select.classList.contains('tm-select-native')||select.hidden||select.getAttribute('aria-hidden')==='true'||select.tabIndex===-1||select.closest('.tm-select-shell'))return;
 const shell=document.createElement('span');shell.className='tm-select-shell';
 const trigger=document.createElement('button');trigger.type='button';trigger.className='tm-select-trigger';
 trigger.setAttribute('aria-haspopup','listbox');trigger.setAttribute('aria-expanded','false');
 const label=document.createElement('span');label.className='tm-select-value';
 const arrow=document.createElement('span');arrow.className='tm-select-chevron';arrow.setAttribute('aria-hidden','true');arrow.innerHTML='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M6.5 9.5 12 15l5.5-5.5"/></svg>';
 trigger.append(label,arrow);
 const panel=document.createElement('div');panel.className='tm-select-panel';panel.hidden=true;
 const list=document.createElement('div');list.className='tm-select-options';list.setAttribute('role','listbox');
 panel.append(list);
 const legacy=select.closest('.tm-two-line-select');if(legacy){legacy.classList.add('tm-select-legacy-preserved');legacy.append(shell);shell.append(select,trigger,panel);shell.classList.add('tm-select-preserve-field');}else{select.parentNode.insertBefore(shell,select);shell.append(select,trigger,panel)}
 select.classList.add('tm-select-native');select.style.setProperty('display','none','important');select.style.setProperty('position','absolute','important');select.style.setProperty('width','0px','important');select.style.setProperty('height','0px','important');
 // Filtros das bibliotecas: pílula de uma linha, como nas Marcações (08/12/2026).
 let pillCaption='';
 if(PILL_IDS.includes(select.id)||(select.id==='category'&&select.closest('.tm-food-filter-field'))){
  const host=legacy||shell.parentElement;
  const capEl=legacy?legacy.querySelector(':scope > .tm-select-caption'):[...host.children].find(c=>c!==shell&&(c.tagName==='SPAN'||c.tagName==='LABEL'));
  pillCaption=(capEl?.textContent||'').trim();
  shell.classList.add('tm-pill');host.classList.add('tm-pill-host');
  if(pillCaption){const cap=document.createElement('span');cap.className='tm-select-cap';const short=SHORT_CAPTIONS[pillCaption];if(short){const l=document.createElement('span');l.className='tm-cap-long';l.textContent=pillCaption;const sh=document.createElement('span');sh.className='tm-cap-short';sh.textContent=short;cap.append(l,sh)}else cap.textContent=pillCaption;trigger.prepend(cap)}
 }
 const state={select,shell,trigger,label,panel,list,search:null,pillCaption,notification:!!select.closest('#tm-notify-preview-dialog')};
 instances.set(select,state);
 trigger.setAttribute('aria-label',select.getAttribute('aria-label')||select.labels?.[0]?.textContent?.trim()||'Selecionar opção');
 const close=()=>{panel.hidden=true;trigger.setAttribute('aria-expanded','false');shell.classList.remove('tm-select-open')};
 const render=()=>{
  label.textContent=optText(state,select.options[select.selectedIndex])||'Selecionar';
  if(legacy){const existing=legacy.querySelector(':scope > .tm-select-value');if(existing)existing.textContent=label.textContent;}
  trigger.disabled=select.disabled;
  if(panel.hidden)return;
  const current=state.search?.value?.toLocaleLowerCase('pt-PT')||'';
  list.replaceChildren();
  [...select.options].forEach((opt,index)=>{
   if(opt.hidden||!opt.textContent.toLocaleLowerCase('pt-PT').includes(current))return;
   const item=document.createElement('button');item.type='button';item.className='tm-select-option';
   item.setAttribute('role','option');item.setAttribute('aria-selected',String(opt.selected));
   item.disabled=opt.disabled;item.textContent=optText(state,opt);
   
   item.addEventListener('click',()=>{select.selectedIndex=index;select.dispatchEvent(new Event('input',{bubbles:true}));select.dispatchEvent(new Event('change',{bubbles:true}));close();render();trigger.focus()});
   list.append(item);
  });
  if(!list.childElementCount){const empty=document.createElement('span');empty.className='tm-select-empty';empty.textContent='Sem resultados';list.append(empty)}
 };
 const open=()=>{
  instances.forEach((other)=>{if(other!==state){other.panel.hidden=true;other.trigger.setAttribute('aria-expanded','false');other.shell.classList.remove('tm-select-open')}});
  panel.hidden=false;trigger.setAttribute('aria-expanded','true');shell.classList.add('tm-select-open');
  // Jogador/cliente nos Planos (19/12/2026): sempre com pesquisa — vão ser muitos.
  if((select.options.length>10||SEARCH_ALWAYS.includes(select.id))&&!state.search){
   const input=document.createElement('input');
   input.className='tm-select-search';
   const category=['category','recipe-filter-category','recipe-category'].includes(select.id);
   input.type=category?'text':'search';
   input.placeholder=SEARCH_ALWAYS.includes(select.id)?'Pesquisar nome':'Pesquisar...';
   input.setAttribute('aria-label','Pesquisar opções');
   input.autocomplete='off';
   if(category||state.notification){
    // CSP blocks dynamically injected style elements. Use the served stylesheet.
    input.inputMode='search';
    if(category)input.classList.add('tm-select-category-search');
    panel.insertBefore(input,list);
   }else{
    panel.insertBefore(input,list);
    for(const [property,value] of Object.entries({
     display:'block','box-sizing':'border-box',width:'100%',
     height:'44px','min-height':'44px',padding:'0 14px',margin:'4px 0 10px',
     background:'var(--tm-glass-selected, rgba(15,20,30,.06))',border:'0',
     'border-radius':'999px',font:'400 14px/44px Inter Tight,-apple-system,BlinkMacSystemFont,Segoe UI,Roboto,sans-serif'
    }))input.style.setProperty(property,value,'important');
   }
   input.addEventListener('input',render);
   state.search=input;
  }
  if(state.search)state.search.value='';
  render();
  // Perto da margem direita, o painel abre alinhado à direita (não sai do ecrã).
  panel.classList.remove('tm-select-panel-end');const pr=panel.getBoundingClientRect();if(pr.right>window.innerWidth-8)panel.classList.add('tm-select-panel-end');
  if(!['category','recipe-filter-category','recipe-category'].includes(select.id))
   (state.search||list.querySelector('[aria-selected="true"]')||list.querySelector('button'))?.focus();
 };
 trigger.addEventListener('click',()=>panel.hidden?open():close());
 trigger.addEventListener('keydown',e=>{if(['ArrowDown','Enter',' '].includes(e.key)){e.preventDefault();open();return}
  // Escrever com a lista fechada abre-a já a pesquisar (listas com pesquisa).
  if(e.key.length===1&&!e.ctrlKey&&!e.metaKey&&!e.altKey&&(select.options.length>10||SEARCH_ALWAYS.includes(select.id))){e.preventDefault();open();if(state.search){state.search.value=e.key;render();state.search.focus()}}});
 shell.addEventListener('keydown',e=>{if(e.key==='Escape'){if(state.notification&&!panel.hidden){e.preventDefault();e.stopPropagation()}close();trigger.focus()}});
 state.render=render;
 select.addEventListener('change',render);
 // Valores definidos por código (ex.: abrir um popup já preenchido) também atualizam o botão.
 for(const prop of ['value','selectedIndex']){const d=Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype,prop);if(d&&d.set)Object.defineProperty(select,prop,{configurable:true,get(){return d.get.call(this)},set(v){d.set.call(this,v);render()}})}
 select.addEventListener('tm-refresh-select',render);
 // Limpar o formulário (form.reset) também atualiza o botão.
 if(select.form)select.form.addEventListener('reset',()=>setTimeout(render));
 const observer=new MutationObserver(()=>{if(!select.isConnected){observer.disconnect();instances.delete(select);return}render()});
 state.observer=observer;
 observer.observe(select,{childList:true,subtree:true,attributes:true,attributeFilter:['disabled','selected','label','value']});
 render();
}
window.tmRefreshAdminSelect=select=>{if(!instances.has(select)&&IDS.includes(select.id))setup(select);instances.get(select)?.render();};
// Ficha do cliente e do chef (19/12/2026): todas as listas passam às nossas (as do sistema não seguem o estilo).
const AUTO='#tm-players-profile select,#tm-clients-chef-profile select';
// 27/12/2026 (pedido da Raquel): todas as outras listas do backoffice passam também ao nosso seletor — no iPhone
// deixam de abrir a roda nativa. Ficam de fora as listas escondidas que já têm outro controlo à frente
// (hidden, aria-hidden, tabindex -1 ou escondidas por CSS), as de cores do Planeamento, as do editor de Planos (tem testes próprios) e as marcadas com data-tm-native.
const SKIP_CLASSES=['microcycle-color-select','day-color-select','tm-planning-native-select','tm-clinical-native-select','peri-timing-native','tm-select-native'];
function eligible(s){
 if(s.multiple||s.size>1||s.hidden||s.getAttribute('aria-hidden')==='true'||s.tabIndex===-1)return false;
 if(SKIP_CLASSES.some(c=>s.classList.contains(c))||s.closest('[data-tm-native],.tm-select-shell,#tm-plan-page'))return false;
 const cs=getComputedStyle(s);if(cs.display==='none'||cs.visibility==='hidden')return false;
 return true;
}
function init(){instances.forEach((state,select)=>{if(state.notification&&!select.isConnected){state.observer?.disconnect();instances.delete(select)}});IDS.forEach(id=>{const s=document.getElementById(id);if(s&&s.tagName==='SELECT')setup(s)});document.querySelectorAll(AUTO).forEach(s=>{if(!s.multiple&&!s.size)setup(s)});document.querySelectorAll('select').forEach(s=>{if(!instances.has(s)&&eligible(s))setup(s)})}
document.addEventListener('pointerdown',e=>{instances.forEach(v=>{if(!v.shell.contains(e.target)){v.panel.hidden=true;v.trigger.setAttribute('aria-expanded','false');v.shell.classList.remove('tm-select-open')}})});
// 28/12/2026: janelas criadas fora do #admin-workspace (ex.: prescrições de suplementos) pedem o mesmo seletor às linhas novas.
window.tmEnhanceSelects=init;
document.addEventListener('toggle',e=>{if(e.target&&e.target.tagName==='DIALOG')init()},true);
document.addEventListener('DOMContentLoaded',()=>{init();const root=document.getElementById('admin-workspace')||document.body;let scheduled=false;new MutationObserver(()=>{if(scheduled)return;scheduled=true;queueMicrotask(()=>{scheduled=false;init()})}).observe(root,{childList:true,subtree:true})});
if(document.readyState!=='loading')init();
})();
