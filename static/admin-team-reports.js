(()=>{
let trData=null,trView="now",trGeneration=0;
const trBase="/api/v2/team-reports";
function trOption(select,value,label){const o=document.createElement("option");o.value=value;o.textContent=label;select.append(o);}
function trFill(select,items,preferred){select.replaceChildren();for(const [v,l] of items)trOption(select,v,l);if(items.some(x=>x[0]===preferred))select.value=preferred;}
function trError(e){$("tr-status").textContent="Não foi possível concluir: "+e.message;const status=$("tr-visible-error");if(status){status.hidden=false;status.textContent=$("tr-status").textContent;}}
async function trInit(prefer){
  const d=await request(trBase);
  trFill($("tr-team"),d.teams.map(t=>[t.id,t.club+" · "+t.name]),prefer||$("tr-team").value);

  const roster=await request("/api/v2/athletes?include_team_only=1");
  trFill($("tr-athlete"),roster.athletes.map(a=>[a.id,a.name]),$("tr-athlete").value);
  trFill($("tr-indicator"),Object.values(d.fields).flat().map(([k,l,u])=>[k,l+(u?" ("+u+")":"")]),$("tr-indicator").value||"sum_8");
  const today=isoDay(new Date());
  if(!$("tr-entry").value)$("tr-entry").value=today;
  if(!$("tr-end").value)$("tr-end").value=today;
  if(!$("tr-start").value)$("tr-start").value=(Number(today.slice(0,4))-(Number(today.slice(5,7))<7?1:0))+"-07-01";
  trFill($("tr-ref-indicator"),Array.from($("tr-indicator").options).map(o=>[o.value,o.textContent]),$("tr-indicator").value);
  await trMembers();
}
function trPath(){if(!$("tr-team").value)throw Error("Seleciona uma equipa");return trBase+"/"+encodeURIComponent($("tr-team").value);}
const trBandColors={1:"#d1e3cb",2:"#e1ebd9",3:"#f4e4b0",4:"#efd0cb"};
function trTable(root,headers,rows){
  const wrap=document.createElement("div");wrap.className="tr-table-wrap";wrap.style.overflowX="auto";
  const table=document.createElement("table"),head=document.createElement("thead"),hr=document.createElement("tr");
  headers.forEach(x=>{const th=document.createElement("th");th.textContent=x;hr.append(th);});head.append(hr);table.append(head);
  const body=document.createElement("tbody");
  rows.forEach(row=>{const tr=document.createElement("tr");row.forEach(x=>{const td=document.createElement("td");if(x&&typeof x==="object"){if(x.action){const b=document.createElement("button");b.type="button";b.className="tm-action-secondary";b.textContent=x.text;b.onclick=x.action;td.append(b);}else td.textContent=x.text??"—";if(trBandColors[x.band]){td.style.background=trBandColors[x.band];td.style.color="#242824";td.title="Faixa "+x.band;}}else td.textContent=x??"—";tr.append(td);});body.append(tr);});
  table.append(body);wrap.append(table);root.append(wrap);
}
async function trMembers(){
  const root=$("tr-members");root.replaceChildren();trData=null;trGeneration++;$("tr-result").replaceChildren();
  $("tr-emblem-preview").hidden=true;$("tr-emblem-preview").removeAttribute("src");
  if(!$("tr-team").value){$("tr-status").textContent="Cria uma equipa para começar.";return;}
  const path=trPath();const d=await request(path+"/members");if(path!==trPath())return;
  trRoster=d.members;trRenderRoster();trRenderHomeRoster();
  trFill($("tr-individual-player"),[...new Map(d.members.map(m=>[m.athlete_id,m.name])).entries()],$("tr-individual-player").value);
  const details=await request(path);if(!$("tr-team").value||path!==trPath())return;
  $("tr-detail-title").textContent=details.team.club+" · "+details.team.name;
  if(details.team.image_base64){$("tr-emblem-preview").src="data:image/png;base64,"+details.team.image_base64;$("tr-emblem-preview").hidden=false;}
  await trSettings(path);
  $("tr-status").textContent="Seleciona o período e consulta os resultados.";
}
const trFmt=x=>x==null?"—":Number(x).toLocaleString("pt-PT",{maximumFractionDigits:1});
function trTitle(root,label){const h=document.createElement("h3");h.textContent=label;root.append(h);}
function trStats(root,groups){
  trTable(root,["Grupo","n","Média","Mediana","DP","Mín.","Máx.","P10","P25","P75","P90"],groups.map(([l,s])=>[l,s.n,...[s.mean,s.median,s.sd,s.min,s.max,s.percentiles["10"],s.percentiles["25"],s.percentiles["75"],s.percentiles["90"]].map(trFmt)]));
}
function trBoxes(root,groups){
  const valid=groups.filter(([,s])=>s.n>0);if(!valid.length)return;
  const lo=Math.min(...valid.map(([,s])=>s.min)),hi=Math.max(...valid.map(([,s])=>s.max)),span=hi-lo||1;
  const ns="http://www.w3.org/2000/svg", svg=document.createElementNS(ns,"svg");
  svg.setAttribute("viewBox","0 0 660 "+(valid.length*42+35));svg.style.width="100%";svg.style.maxWidth="850px";
  svg.setAttribute("role","img");svg.setAttribute("aria-label","Diagramas de caixa e bigodes; mínimo e máximo");
  const x=v=>185+(v-lo)/span*440;
  function shape(tag,attrs,label){const el=document.createElementNS(ns,tag);Object.entries(attrs).forEach(([k,v])=>el.setAttribute(k,v));if(label!=null)el.textContent=label;svg.append(el);}
  valid.forEach(([label,s],i)=>{const y=24+i*42;
    shape("text",{x:4,y:y+4,fill:"currentColor","font-size":11},label.slice(0,25)+" (n="+s.n+")");
    if(s.boxplot){const [a,b,c,d,e]=s.boxplot;
      shape("line",{x1:x(a),x2:x(e),y1:y,y2:y,stroke:"currentColor"});
      for(const v of [a,e])shape("line",{x1:x(v),x2:x(v),y1:y-8,y2:y+8,stroke:"currentColor"});
      shape("rect",{x:x(b),y:y-12,width:Math.max(1,x(d)-x(b)),height:24,fill:"#8da99b",stroke:"#567b68"});
      shape("line",{x1:x(c),x2:x(c),y1:y-12,y2:y+12,stroke:"#233e30","stroke-width":2});
    }
    shape("circle",{cx:x(s.mean),cy:y,r:3.5,fill:"#6c91bb"});
  });
  for(let i=0;i<=4;i++){const v=lo+(hi-lo)*i/4;shape("text",{x:x(v),y:valid.length*42+12,fill:"currentColor","font-size":10,"text-anchor":"middle"},trFmt(v));}
  root.append(svg);const legend=document.createElement("p");legend.className="hint";legend.textContent="Caixa: P25–P75; linha: mediana; ponto: média; bigodes: mínimo e máximo. Grupos pequenos exigem cautela.";root.append(legend);
}
function trRender(){
  const root=$("tr-result");root.replaceChildren();if(!trData)return;
  const collective=$("tr-context").value==="moments";
  const history=collective?trData.moments.map(m=>({...m,date:m.name+" · "+m.started_on})):trData.history;
  const current=collective?(history.find(m=>m.id===$("tr-stat-moment").value)||history.at(-1)||null):trData.current;
  if(!current&&trView==="now"){trTitle(root,"Sem momentos coletivos no período.");return;}
  const d={...trData,history},cur=current;
  $("tr-now").setAttribute("aria-pressed",String(trView==="now"));$("tr-history").setAttribute("aria-pressed",String(trView==="history"));
  if(trView==="now"){
    trTitle(root,(collective?cur.name+" · "+cur.started_on+" a "+cur.ended_on:"Último valor disponível no período")+" · "+cur.rows.length+"/"+cur.eligible+" jogadores");
    const groups=[["Plantel",cur.statistics.squad],...Object.entries(cur.statistics.positions)];
    trBoxes(root,groups);trStats(root,groups);
    trTitle(root,"Distribuição individual");trBars(root,cur.rows);
    trTable(root,["Jogador","Posição","Data","Valor","Percentil plantel","Percentil posição"],[...cur.rows].sort((a,b)=>b.value-a.value).map(r=>{const s=cur.statistics.individual[r.athlete_id];return [r.name,r.position,r.assessed_on,{text:trFmt(r.value),band:r.reference_band},trFmt(s.squad_percentile),trFmt(s.position_percentile)];}));
  }else{
    const names=new Map();d.history.forEach(h=>h.rows.forEach(r=>names.set(r.athlete_id,r.name)));
    trTitle(root,collective?"Distribuição por momento coletivo":"Distribuição por data de avaliação");const moments=d.history.map(h=>[h.date,h.statistics.squad]);trBoxes(root,moments);trStats(root,moments);
    trTitle(root,"Matriz comparativa");trTable(root,["Jogador",...d.history.map(h=>h.date)],[...names].map(([id,name])=>[name,...d.history.map(h=>{const r=h.rows.find(r=>r.athlete_id===id);return {text:trFmt(r?.value),band:r?.reference_band};})]));
    if(collective)trTitle(root,"Estatística de todos os registos do período (não limitada aos momentos)");
    trTitle(root,"Variabilidade individual");const individual=Object.entries(d.overview.individual).map(([id,s])=>[names.get(id)||id,s]);trBoxes(root,individual);trStats(root,individual);
    trTitle(root,"Overview");const overview=[["Todas as avaliações",d.overview.all_assessments],["Médias individuais",d.overview.athlete_means]];trBoxes(root,overview);trStats(root,overview);
    trTitle(root,"Evolução por posição");trTrend(root,d.history);trTable(root,["Data","GR","DC","DL","MED","AV"],d.history.map(h=>[h.date,...["GR","DC","DL","MED","AV"].map(p=>trFmt(h.statistics.positions[p].mean))]));
  }
}
async function trLoad(){
  const generation=++trGeneration;trData=null;$("tr-result").replaceChildren();
  const params=new URLSearchParams({indicator:$("tr-indicator").value,start:$("tr-start").value,end:$("tr-end").value,formula_note:$("tr-method").value});
  const d=await request(trPath()+"/statistics?"+params);if(generation!==trGeneration||$("team-report-panel").hidden)return;
  trData=d;trFill($("tr-method"),[...new Set(["",...d.available_formula_notes])].map(n=>[n,n||"Sem nota (método não confirmado)"]),d.formula_note);
  $("tr-status").textContent="Avaliações publicadas · "+d.start+" a "+d.end+" · "+(d.method_sensitive?(d.formula_note||"Método não confirmado"):"Medições comparáveis")+".";
  trRender();
}
function trAction(id,fn){$(id).addEventListener("click",async()=>{const b=$(id);b.disabled=true;try{await fn();}catch(e){trError(e);}finally{b.disabled=false;}});}

trAction("tr-add",async()=>{await request(trPath()+"/members",{method:"POST",body:JSON.stringify({athlete_id:$("tr-athlete").value,position:$("tr-position").value||null,started_on:$("tr-entry").value,ended_on:$("tr-exit").value||null})});await trMembers();});
trAction("tr-load",trLoad);
$("tr-team").addEventListener("change",()=>trMembers().catch(trError));
for(const id of ["tr-indicator","tr-start","tr-end","tr-method"])$(id).addEventListener("change",()=>{trGeneration++;trData=null;$("tr-result").replaceChildren();$("tr-status").textContent="Carrega em Consultar para atualizar.";});
$("tr-now").addEventListener("click",()=>trShowEvaluation().catch(trError));
$("tr-stat-moment").addEventListener("change",()=>trShowEvaluation().catch(trError));
$("tr-history").addEventListener("click",()=>{trView="history";trLoad().catch(trError);});

async function trSettings(path){
  const [refs,moments]=await Promise.all([request(path+"/references"),request(path+"/moments")]);
  if(!$("tr-team").value||path!==trPath())return;
  trReferenceRows=refs.references;
  trStatMoments=moments.moments;
  trFill($("tr-stat-moment"),trStatMoments.map(m=>[m.id,m.name+" · "+trDay(m.started_on)]),trStatMoments.some(m=>m.id===$("tr-stat-moment").value)?$("tr-stat-moment").value:trStatMoments.at(-1)?.id);
  $("tr-refs").replaceChildren();$("tr-moments").replaceChildren();
  trTable($("tr-refs"),["Indicador","Grupo","Vigência","Limites"],refs.references.map(r=>[r.indicator,r.cohort==="FIELD"?"Campo (geral)":r.cohort,r.effective_on,[r.low,r.middle,r.high].map(trFmt).join(" / ")]));
  $("tr-moment-roster").hidden=true;
  trRenderHomeMoment(path,moments.moments);
  for(const m of moments.moments){
    const b=document.createElement("button");b.type="button";b.className="tm-action-secondary tr-moment-link";b.textContent=m.name+" · "+m.started_on+(m.started_on===m.ended_on?"":" a "+m.ended_on);
    b.onclick=()=>trMomentRoster(path,m.id).catch(trError);$("tr-moments").append(b);
  }
  for(const id of ["tr-ref-date","tr-moment-start","tr-moment-end"])if(!$(id).value)$(id).value=isoDay(new Date());
}
let trReferenceRows=[],trStatMoments=[];
const trRefPositions=["GR","DC","DL","MED","AV"];
let trRefInitial={},trRefInputs={},trRefOutputs={},trRefAsked="";
function trRefValues(p){return trRefInputs[p].map(i=>i.value.trim());}
function trRefValid(v){return v.every(x=>x!=="")&&v.every(x=>Number.isFinite(Number(x)))&&Number(v[0])<Number(v[1])&&Number(v[1])<Number(v[2]);}
function trRefSync(changed){
 let invalid=false,dirty=false;
 for(const p of trRefPositions){
  const v=trRefValues(p);
  trRefOutputs[p].forEach((o,i)=>o.textContent=v[i]===""?"—":v[i].replace(".",","));
  const touched=JSON.stringify(v)!==JSON.stringify(trRefInitial[p]);
  dirty=dirty||touched;
  if(touched&&!trRefValid(v))invalid=true;
 }
 const dc=trRefValues("DC"),signature=JSON.stringify(dc);
 if(changed==="DC"){
  if(trRefValid(dc)&&signature!==JSON.stringify(trRefInitial.DC)&&signature!==trRefAsked)$("tr-ref-copy").hidden=false;
  else $("tr-ref-copy").hidden=true;
 }
 $("tr-ref-save").disabled=invalid||!dirty||!$("tr-ref-date").value||!$("tr-ref-indicator").value;
 $("tr-ref-feedback").textContent=invalid?"Preenche os três limites por ordem crescente em cada posição alterada.":"";
}
function trRefLoad(){
 const root=$("tr-ref-matrix");root.replaceChildren();trRefInitial={};trRefInputs={};trRefOutputs={};trRefAsked="";$("tr-ref-copy").hidden=true;
 const table=document.createElement("table"),head=document.createElement("thead"),hr=document.createElement("tr");
 for(const title of ["Classificação",...trRefPositions]){const th=document.createElement("th");th.textContent=title;hr.append(th);}head.append(hr);table.append(head);
 for(const p of trRefPositions){
  const rows=trReferenceRows.filter(r=>r.indicator===$("tr-ref-indicator").value&&r.effective_on<=$("tr-ref-date").value);
  const latest=cohort=>rows.filter(r=>r.cohort===cohort).sort((a,b)=>b.effective_on.localeCompare(a.effective_on))[0];
  const row=latest(p)||(p!=="GR"?latest("FIELD"):null);
  trRefInitial[p]=["low","middle","high"].map(k=>row?String(row[k]):"");trRefInputs[p]=[];trRefOutputs[p]=[];
 }
 const body=document.createElement("tbody");
 for(const [i,label] of ["Ótimo","Bom","Aceitável","A melhorar"].entries()){
  const row=document.createElement("tr"),th=document.createElement("th"),pill=document.createElement("span");pill.className="tr-ref-pill";pill.textContent=label;th.className=["tr-ref-opt","tr-ref-good","tr-ref-ok","tr-ref-bad"][i];th.append(pill);row.append(th);
  for(const p of trRefPositions){
   const td=document.createElement("td"),cell=document.createElement("div");cell.className="tr-ref-cell";
   const hint=document.createElement("span");hint.className="tr-ref-bound";
   if(i===0)hint.textContent="<";
   else{const output=document.createElement("output");trRefOutputs[p].push(output);hint.append(output,document.createTextNode(i===3?" < valor":i===2?" ≤ valor ≤":" ≤ valor <"));}
   cell.append(hint);
   if(i<3){const input=document.createElement("input");input.type="number";input.step="any";input.placeholder="—";input.value=trRefInitial[p][i];input.setAttribute("aria-label",p+" · limite de "+label);trRefInputs[p].push(input);input.addEventListener("input",()=>trRefSync(p));cell.append(input);}
   td.append(cell);row.append(td);
  }body.append(row);
 }table.append(body);root.append(table);trRefSync();
}
$("tr-ref-copy-yes").onclick=()=>{const v=trRefValues("DC");if(!trRefValid(v))return;for(const p of ["DL","MED","AV"])trRefInputs[p].forEach((input,i)=>input.value=v[i]);trRefAsked=JSON.stringify(v);$("tr-ref-copy").hidden=true;trRefSync();};
$("tr-ref-copy-no").onclick=()=>{trRefAsked=JSON.stringify(trRefValues("DC"));$("tr-ref-copy").hidden=true;};
for(const id of ["tr-ref-indicator","tr-ref-date"])$(id).addEventListener("change",trRefLoad);
$("tr-ref-save").onclick=async()=>{
 trRefSync();const button=$("tr-ref-save");if(button.disabled)return;
 if(!$("tr-ref-copy").hidden){$("tr-ref-feedback").textContent="Escolhe se pretendes aplicar os limites de DC às restantes posições.";return;}
 const positions={};for(const p of trRefPositions){const v=trRefValues(p);if(JSON.stringify(v)!==JSON.stringify(trRefInitial[p]))positions[p]=v.map(Number);}
 const path=trPath();button.disabled=true;
 try{await request(path+"/references",{method:"POST",body:JSON.stringify({indicator:$("tr-ref-indicator").value,effective_on:$("tr-ref-date").value,positions})});$("tr-refs-dialog").close();await trMembers();}
 catch(e){$("tr-ref-feedback").textContent="Não foi possível guardar: "+e.message;button.disabled=false;}
};
trAction("tr-moment-save",async()=>{
  await request(trPath()+"/moments",{method:"POST",body:JSON.stringify({name:$("tr-moment-name").value,start:$("tr-moment-start").value,end:$("tr-moment-end").value})});
  $("tr-moment-name").value="";$("tr-moment-dialog").close();await trMembers();
});
$("tr-context").addEventListener("change",trRender);

async function trShowEvaluation(){
 const moment=trStatMoments.find(m=>m.id===$("tr-stat-moment").value);
 if(!moment){$("tr-result").textContent="Ainda não existem momentos de avaliação.";return;}
 const path=trPath(),generation=++trGeneration,root=$("tr-result");
 trView="now";trData=null;root.textContent="A carregar avaliação…";
 $("tr-now").setAttribute("aria-pressed","true");$("tr-history").setAttribute("aria-pressed","false");
 const previous=trStatMoments.filter(m=>m.started_on<moment.started_on).at(-1);
 const indicator=$("tr-indicator").value||"sum_8";
 const params=new URLSearchParams({indicator,start:previous?.started_on||moment.started_on,end:moment.ended_on,formula_note:$("tr-method").value});
 const [data,roster]=await Promise.all([request(path+"/statistics?"+params),request(path+"/moments/"+encodeURIComponent(moment.id)+"/roster")]);
 if(generation!==trGeneration||path!==trPath()||$("team-report-panel").hidden)return;
 trData=data;const current=data.moments.find(m=>m.id===moment.id);
 if(!current){root.textContent="Sem resultados disponíveis.";return;}
 root.replaceChildren();$("tr-status").textContent="";
 const card=document.createElement("section");card.className="tr-evaluation-chart";root.append(card);
 const head=document.createElement("div");head.className="tr-eval-head";card.append(head);
 const heading=document.createElement("div");trReportText(heading,"h3",moment.name+" · "+trDay(moment.started_on));trReportText(heading,"p",$("tr-indicator").selectedOptions[0]?.textContent||"Soma de pregas");head.append(heading);
 const avg=document.createElement("div");avg.className="tr-eval-average";trReportText(avg,"span","Média do plantel");trReportText(avg,"strong",trFmt(current.statistics.squad.mean));head.append(avg);
 const prior=data.moments.find(m=>m.id===previous?.id);
 if(prior){const pairs=current.rows.map(r=>[r.value,prior.rows.find(p=>p.athlete_id===r.athlete_id)?.value]).filter(p=>p.every(Number.isFinite));if(pairs.length){const before=pairs.reduce((n,p)=>n+p[1],0),now=pairs.reduce((n,p)=>n+p[0],0);if(before!==0)trReportText(avg,"small",(now>=before?"+":"")+trFmt((now-before)/before*100)+"% · n="+pairs.length);}}
 const colors={1:"#5C963F",2:"#95C67E",3:"#FFD768",4:"#F4AE65"},max=Math.max(1,...current.rows.map(r=>r.value)),scale=Math.ceil(max/10)*10||10;
 for(const [label,players] of [["Guarda-redes",roster.players.filter(p=>p.position==="GR")],["Jogadores de campo",roster.players.filter(p=>p.position!=="GR")]]){
 if(!players.length)continue;const group=document.createElement("div");group.className="tr-eval-group";card.append(group);trReportText(group,"h4",label);
 const rows=players.map(p=>({p,r:current.rows.find(r=>r.athlete_id===p.athlete_id)})).sort((a,b)=>(b.r?.value??-Infinity)-(a.r?.value??-Infinity)||a.p.name.localeCompare(b.p.name,"pt"));
 for(const {p,r} of rows){const row=document.createElement("div");row.className="tr-eval-row";group.append(row);trReportText(row,"span",p.name,"tr-eval-name");const track=document.createElement("div");track.className="tr-eval-track";row.append(track);if(Number.isFinite(r?.value)){const bar=document.createElement("div");bar.className="tr-eval-bar";bar.style.width=Math.max(0,r.value/scale*100)+"%";bar.style.background=colors[r.reference_band]||"#A2A7B0";track.append(bar);}trReportText(row,"span",trFmt(r?.value),"tr-eval-value");}
 }
 const legend=document.createElement("div");legend.className="tr-eval-legend";for(const [i,label] of ["Ótimo","Bom","Aceitável","A melhorar","Sem referência"].entries()){const item=document.createElement("span"),dot=document.createElement("i");dot.style.background=colors[i+1]||"#A2A7B0";item.append(dot,document.createTextNode(label));legend.append(item);}card.append(legend);
}
function trBars(root,rows){
 const sorted=[...rows].sort((a,b)=>b.value-a.value);
 if(!sorted.length)return;
 const lo=Math.min(0,...sorted.map(r=>r.value)),hi=Math.max(0,...sorted.map(r=>r.value)),span=hi-lo||1;
 const chart=document.createElement("div");chart.className="tr-bars";
 for(const r of sorted){
  const row=document.createElement("div");row.style.cssText="display:grid;grid-template-columns:minmax(90px,1fr) 2fr 65px;gap:8px;align-items:center;margin:7px 0";
  const name=document.createElement("span");name.textContent=r.name+(r.position?" · "+r.position:"");
  const track=document.createElement("div");track.style.cssText="height:16px;position:relative;background:#9992;border-radius:3px";
  const bar=document.createElement("div");bar.style.cssText="position:absolute;height:100%;border-radius:3px";
  bar.style.left=(Math.min(0,r.value)-lo)/span*100+"%";bar.style.width=Math.abs(r.value)/span*100+"%";bar.style.background=trBandColors[r.reference_band]||"#8da99b";track.append(bar);
  const value=document.createElement("span");value.textContent=trFmt(r.value);row.append(name,track,value);chart.append(row);
 }root.append(chart);
 const legend=document.createElement("p");legend.className="hint";legend.textContent="Cores: faixas de referência configuradas à data da avaliação; neutro quando não definido.";root.append(legend);
}
function trTrend(root,history){
 const keys=["Plantel","GR","DC","DL","MED","AV"],colors=["#9a9a9a","#b9a276","#719b8b","#7495c1","#9985b0","#ca9672"];
 const values=history.map(h=>[h.statistics.squad.mean,...keys.slice(1).map(p=>h.statistics.positions[p].mean)]);
 const all=values.flat().filter(v=>v!=null);if(!all.length)return;
 const min=Math.min(...all),max=Math.max(...all),pad=(max-min||1)*.12,lo=min-pad,hi=max+pad;
 const width=Math.max(660,history.length*80),ns="http://www.w3.org/2000/svg",svg=document.createElementNS(ns,"svg");
 svg.setAttribute("viewBox","0 0 "+width+" 250");svg.style.width=width+"px";svg.style.maxWidth="none";svg.setAttribute("role","img");svg.setAttribute("aria-label","Evolução das médias do plantel e posições");
 const x=i=>55+i*(width-100)/Math.max(1,history.length-1),y=v=>190-(v-lo)/(hi-lo)*160;
 function shape(tag,attrs,label){const el=document.createElementNS(ns,tag);Object.entries(attrs).forEach(([k,v])=>el.setAttribute(k,v));if(label!=null)el.textContent=label;svg.append(el);}
 for(let i=0;i<=4;i++){const v=lo+(hi-lo)*i/4;shape("line",{x1:45,x2:width-30,y1:y(v),y2:y(v),stroke:"currentColor",opacity:.15});shape("text",{x:40,y:y(v)+4,"text-anchor":"end",fill:"currentColor","font-size":10},trFmt(v));}
 keys.forEach((key,k)=>{let prev=null;values.forEach((row,i)=>{const v=row[k];if(v==null){prev=null;return;}if(prev)shape("line",{x1:prev[0],y1:prev[1],x2:x(i),y2:y(v),stroke:colors[k],"stroke-width":2});shape("circle",{cx:x(i),cy:y(v),r:3,fill:colors[k]});prev=[x(i),y(v)];});shape("text",{x:55+k*90,y:240,fill:colors[k],"font-size":12},key);});
 history.forEach((h,i)=>shape("text",{x:x(i),y:210,fill:"currentColor","font-size":10,"text-anchor":"middle"},(h.started_on||h.date).slice(0,10)));
 const wrap=document.createElement("div");wrap.style.overflowX="auto";wrap.append(svg);root.append(wrap);
}
function trPrint(){
 if(!$("tr-result").children.length){trError(Error("Consulta primeiro os resultados"));return;}
 const root=$("tr-result"),groups=[];let group=null;
 for(const child of root.children){if(child.tagName==="H3"){group={title:child.textContent,nodes:[]};groups.push(group);}if(group)group.nodes.push(child);}
 const dialog=document.createElement("dialog"),form=document.createElement("form");form.method="dialog";
 const heading=document.createElement("h3");heading.textContent="Selecionar conteúdo do relatório";form.append(heading);
 const selections=groups.map(g=>{const label=document.createElement("label"),check=document.createElement("input");check.type="checkbox";check.checked=true;label.style.display="block";label.append(check,document.createTextNode(" "+g.title));form.append(label);return check;});
 const cancel=document.createElement("button");cancel.value="cancel";cancel.textContent="Cancelar";const ok=document.createElement("button");ok.value="print";ok.textContent="Imprimir / Guardar PDF";form.append(cancel,ok);dialog.append(form);document.body.append(dialog);

 cancel.type="button";cancel.addEventListener("click",()=>dialog.close());
 ok.type="button";ok.addEventListener("click",()=>{
  if(!selections.some(c=>c.checked)){trError(Error("Seleciona pelo menos uma secção"));return;}
  const old=document.getElementById("tr-print-sheet");if(old)old.remove();
  const sheet=document.createElement("article");sheet.id="tr-print-sheet";
  const title=document.createElement("h1");title.textContent="the mile. · "+$("tr-team").selectedOptions[0].textContent;sheet.append(title);const emblem=$("tr-emblem-preview");if(!emblem.hidden&&emblem.src){const img=emblem.cloneNode();img.removeAttribute("id");img.style.cssText="width:48px;height:48px;object-fit:contain;float:right";sheet.prepend(img);}
  const subtitle=document.createElement("p");subtitle.textContent=$("tr-indicator").selectedOptions[0].textContent+" · "+$("tr-status").textContent;sheet.append(subtitle);
  groups.forEach((g,i)=>{if(selections[i].checked)g.nodes.forEach(n=>sheet.append(n.cloneNode(true)));});
  const style=document.createElement("style");style.textContent="@page{size:A4 landscape;margin:12mm}@media screen{#tr-print-sheet{display:none!important}}@media print{html,body{background:white!important;color:#222!important;width:auto!important;height:auto!important;overflow:visible!important}body> :not(#tr-print-sheet){display:none!important}#tr-print-sheet{display:block!important;position:static!important;width:100%!important;color:#222!important;background:white!important;font:500 11px Inter Tight,system-ui,sans-serif}#tr-print-sheet h1{font-size:20px;color:#222!important}#tr-print-sheet h3{font-size:15px;color:#222!important;margin:20px 0 8px;break-after:avoid}#tr-print-sheet table{width:100%;border-collapse:collapse;font-size:10px;table-layout:auto}#tr-print-sheet td,#tr-print-sheet th{padding:5px;border-bottom:1px solid #ccc;text-align:left;color:#222!important}#tr-print-sheet thead{display:table-header-group}#tr-print-sheet tr{break-inside:avoid}#tr-print-sheet div{overflow:visible!important}#tr-print-sheet svg{max-width:100%!important;height:auto;break-inside:avoid}#tr-print-sheet .hint{color:#555!important}#tr-print-sheet *{print-color-adjust:exact;-webkit-print-color-adjust:exact}}";document.head.append(style);document.body.append(sheet);
  const cleanup=()=>{sheet.remove();style.remove();};window.addEventListener("afterprint",cleanup,{once:true});
  dialog.close();
  window.print();
 });
 dialog.addEventListener("close",()=>dialog.remove());dialog.showModal();
}
$("tr-print").addEventListener("click",trPrint);

function trContextParams(){
 return new URLSearchParams({indicator:$("tr-indicator").value,start:$("tr-start").value,end:$("tr-end").value,formula_note:$("tr-method").value,collective:$("tr-context").value==="moments"?"1":"0"});
}
async function trSummary(){
 const generation=++trGeneration,path=trPath(),params=trContextParams();
 const d=await request(path+"/summary?"+params);
 if(generation!==trGeneration||$("team-report-panel").hidden||path!==trPath())return;
 const root=$("tr-result");root.replaceChildren();
 $("tr-status").textContent="Resumo antropométrico · "+params.get("start")+" a "+params.get("end")+" · "+(params.get("formula_note")||"Método não confirmado");
 trAnatomy(root,d.summary);
 for(const [key,label] of [["resumo","Resumo antropométrico"],["pregas","Pregas cutâneas"],["perimetros","Perímetros"]]){
  trTitle(root,label);
  trTable(root,["Indicador","n / elegíveis","Média","Mediana","Anterior","Diferença"],d.summary[key].map(r=>[r.label+(r.unit?" ("+r.unit+")":""),r.statistics.n+" / "+r.eligible,trFmt(r.statistics.mean),trFmt(r.statistics.median),trFmt(r.previous.mean),trFmt(r.statistics.mean!=null&&r.previous.mean!=null?r.statistics.mean-r.previous.mean:null)]));
 }
}
async function trIndividual(){
 const athlete=$("tr-individual-player").value;if(!athlete)throw Error("Seleciona um jogador");
 const generation=++trGeneration,path=trPath(),params=trContextParams();params.set("athlete_id",athlete);
 const d=await request(path+"/individual?"+params);
 if(generation!==trGeneration||$("team-report-panel").hidden||path!==trPath()||athlete!==$("tr-individual-player").value)return;
 const root=$("tr-result");root.replaceChildren();const name=$("tr-individual-player").selectedOptions[0].textContent;
 $("tr-status").textContent="Análise individual · "+name+" · "+params.get("start")+" a "+params.get("end")+" · "+(params.get("formula_note")||"Método não confirmado");
 trTitle(root,"Contextualização atual · "+name);
 const c=d.current;
 if(c){
  trTable(root,["Valor atual","Posição","Data","Percentil posição","Percentil plantel"],[[trFmt(c.value),c.position,c.assessed_on,trFmt(c.position_percentile),trFmt(c.squad_percentile)]]);
  const groups=[["Histórico individual",d.individual_history],...(c.position_stats?[[c.position,c.position_stats]]:[]),["Plantel",c.squad]];
  trBoxes(root,groups);trStats(root,groups);
 }else{const p=document.createElement("p");p.textContent="Sem avaliação disponível neste contexto.";root.append(p);}
 trTitle(root,"Evolução comparativa e percentis");
 trTable(root,["Momento","Valor","Média posição","Média plantel","P posição","P plantel"],d.history.map(h=>[h.name||h.date,trFmt(h.comparison?.value),trFmt(h.comparison?.position_stats?.mean),trFmt(h.comparison?.squad?.mean),trFmt(h.comparison?.position_percentile),trFmt(h.comparison?.squad_percentile)]));
 trIndividualTrend(root,d.history,false);trIndividualTrend(root,d.history,true);
}
function trIndividualTrend(root,history,percentiles){
 const values=history.map(h=>percentiles?[h.comparison?.position_percentile,h.comparison?.squad_percentile]:[h.comparison?.value,h.comparison?.position_stats?.mean,h.comparison?.squad?.mean]);
 const all=values.flat().filter(v=>v!=null);if(!all.length)return;
 const min=Math.min(...all),max=Math.max(...all),pad=(max-min||1)*.12,lo=percentiles?0:min-pad,hi=percentiles?100:max+pad;
 const labels=percentiles?["Posição","Plantel"]:["Jogador","Posição","Plantel"],colors=percentiles?["#7495c1","#999999"]:["#719b8b","#7495c1","#999999"];
 trTitle(root,percentiles?"Evolução dos percentis":"Evolução dos valores");
 const width=Math.max(660,history.length*80),ns="http://www.w3.org/2000/svg",svg=document.createElementNS(ns,"svg");
 svg.setAttribute("viewBox","0 0 "+width+" 250");svg.style.width=width+"px";
 const x=i=>55+i*(width-100)/Math.max(1,history.length-1),y=v=>190-(v-lo)/(hi-lo)*160;
 function shape(tag,attrs,label){const el=document.createElementNS(ns,tag);Object.entries(attrs).forEach(([k,v])=>el.setAttribute(k,v));if(label!=null)el.textContent=label;svg.append(el);}
 for(let i=0;i<=4;i++){const v=lo+(hi-lo)*i/4;shape("line",{x1:45,x2:width-30,y1:y(v),y2:y(v),stroke:"currentColor",opacity:.15});shape("text",{x:40,y:y(v)+4,"text-anchor":"end",fill:"currentColor","font-size":10},trFmt(v));}
 labels.forEach((label,k)=>{let prev=null;values.forEach((row,i)=>{const v=row[k];if(v==null){prev=null;return;}if(prev)shape("line",{x1:prev[0],y1:prev[1],x2:x(i),y2:y(v),stroke:colors[k],"stroke-width":2});shape("circle",{cx:x(i),cy:y(v),r:3,fill:colors[k]});prev=[x(i),y(v)];});shape("text",{x:55+k*105,y:240,fill:colors[k],"font-size":12},label);});
 history.forEach((h,i)=>shape("text",{x:x(i),y:210,fill:"currentColor","font-size":10,"text-anchor":"middle"},h.date));
 const wrap=document.createElement("div");wrap.style.overflowX="auto";wrap.append(svg);root.append(wrap);
}
trAction("tr-summary",trSummary);
trAction("tr-individual",trIndividual);
$("tr-individual-player").addEventListener("change",()=>{trGeneration++;$("tr-result").replaceChildren();});

async function trRefreshClientTeams(){
 const d=await request("/api/v2/team-reports");

}


function trAnatomy(root,summary){
 trTitle(root,"Mapa antropométrico coletivo");
 const fields=new Map(Object.values(summary).flat().map(r=>[r.indicator,r]));
 const ns="http://www.w3.org/2000/svg",svg=document.createElementNS(ns,"svg");
 svg.setAttribute("viewBox","0 0 760 440");svg.setAttribute("role","img");svg.setAttribute("aria-label","Mapa esquemático das médias de pregas e perímetros");svg.style.width="100%";svg.style.maxWidth="850px";
 function shape(tag,attrs,label){const el=document.createElementNS(ns,tag);Object.entries(attrs).forEach(([k,v])=>el.setAttribute(k,v));if(label!=null)el.textContent=label;svg.append(el);return el;}
 for(const [cx,label] of [[250,"Anterior"],[510,"Posterior"]]){
  shape("text",{x:cx,y:22,"text-anchor":"middle",fill:"currentColor","font-size":13},label);
  shape("circle",{cx,cy:61,r:23,fill:"#b2bcb5",stroke:"#72867a"});
  shape("path",{d:"M "+(cx-13)+" 85 L "+(cx-15)+" 97 L "+(cx-48)+" 108 L "+(cx-65)+" 197 L "+(cx-61)+" 243 L "+(cx-47)+" 243 L "+(cx-40)+" 169 L "+(cx-29)+" 157 L "+(cx-32)+" 225 L "+(cx-39)+" 268 L "+(cx-33)+" 396 L "+(cx-12)+" 396 L "+cx+" 277 L "+(cx+12)+" 396 L "+(cx+33)+" 396 L "+(cx+39)+" 268 L "+(cx+32)+" 225 L "+(cx+29)+" 157 L "+(cx+40)+" 169 L "+(cx+47)+" 243 L "+(cx+61)+" 243 L "+(cx+65)+" 197 L "+(cx+48)+" 108 L "+(cx+15)+" 97 L "+(cx+13)+" 85 Z",fill:"#b2bcb5",stroke:"#72867a","stroke-width":1.5});
 }
 const marks=[["biceps",210,151,12,125],["chest",250,126,12,170],["waist",250,192,12,215],["abdominal_skin",259,205,12,260],["thigh_skin",231,300,12,305],["calf_right",270,357,12,350],["back",498,135,595,115],["triceps",556,153,595,160],["suprailiac",536,192,595,205],["supraspinal",530,210,595,250],["thigh_right",530,300,595,295],["calf_skin",530,355,595,340]];
 for(const [key,x,y,tx,ty] of marks){const r=fields.get(key);if(!r)continue;
  const left=tx<200,edge=left?180:590;
  shape("path",{d:"M "+x+" "+y+" L "+edge+" "+ty+" L "+(left?tx+155:tx)+" "+ty,fill:"none",stroke:"currentColor",opacity:.55});
  shape("circle",{cx:x,cy:y,r:3.5,fill:"#567b68"});
  shape("text",{x:tx,y:ty-5,fill:"currentColor","font-size":11},r.label);
  shape("text",{x:tx,y:ty+14,fill:"currentColor","font-size":13,"font-weight":600},trFmt(r.statistics.mean)+(r.statistics.mean==null?"":" "+r.unit)+" · n="+r.statistics.n);
 }
 root.append(svg);const note=document.createElement("p");note.className="hint";note.textContent="Representação esquemática; cada média utiliza apenas os valores disponíveis. Consultar a tabela para todos os indicadores.";root.append(note);
}

async function trReadEmblem(input){
 const file=input.files?.[0];if(!file)return null;
 if(file.size>2000000)throw Error("Emblema: máximo 2 MB");
 if(!["image/png","image/jpeg","image/webp"].includes(file.type))throw Error("Escolhe PNG, JPG ou WebP");
 const bytes=new Uint8Array(await file.arrayBuffer());let text="";
 for(let i=0;i<bytes.length;i+=8192)text+=String.fromCharCode(...bytes.subarray(i,i+8192));
 return btoa(text);
}
trAction("tr-edit",async()=>{
 const path=trPath(),d=await request(path);if(path!==trPath())return;
 const dialog=document.createElement("dialog"),form=document.createElement("form");form.method="dialog";
 const heading=document.createElement("h3");heading.textContent="Editar equipa";form.append(heading);
 function field(label,type,value){const wrap=document.createElement("label"),input=document.createElement("input");input.type=type;wrap.textContent=label;wrap.style.display="block";if(type!=="file")input.value=value||"";wrap.append(input);form.append(wrap);return input;}
 const club=field("Clube","text",d.team.club),name=field("Equipa","text",d.team.name),file=field("Novo emblema","file");file.accept="image/png,image/jpeg,image/webp";club.required=name.required=true;club.maxLength=name.maxLength=120;
 if(d.team.image_base64){const image=document.createElement("img");image.src="data:image/png;base64,"+d.team.image_base64;image.alt="Emblema atual";image.style.cssText="width:64px;height:64px;object-fit:contain";form.append(image);}
 const remove=field("Remover emblema","checkbox");remove.value="1";
 const msg=document.createElement("p");msg.setAttribute("role","status");form.append(msg);
 const cancel=document.createElement("button"),save=document.createElement("button");cancel.type="button";cancel.textContent="Cancelar";save.type="submit";save.textContent="Guardar";form.append(cancel,save);dialog.append(form);document.body.append(dialog);
 cancel.onclick=()=>dialog.close();dialog.addEventListener("close",()=>dialog.remove());
 form.addEventListener("submit",async e=>{e.preventDefault();save.disabled=true;try{const emblem=remove.checked?"":await trReadEmblem(file);await request(path,{method:"PUT",body:JSON.stringify({club:club.value,name:name.value,emblem})});dialog.close();await trInit(d.team.id);}catch(err){msg.textContent=err.message;}finally{save.disabled=false;}});
 dialog.showModal();
});

async function trList(){
 trTab("home");
 $("tr-detail-view").hidden=true;$("tr-list-view").hidden=false;trGeneration++;trData=null;
 const root=$("tr-team-list");root.replaceChildren();$("tr-list-status").textContent="";
 try{
  const d=await request(trBase);
  if(!d.teams.length)return;
  const table=document.createElement("table");table.className="tm-as-table tr-list-table";
  const head=document.createElement("thead"),hr=document.createElement("tr");
  for(const title of ["Clube","Equipa",""]){const th=document.createElement("th");th.textContent=title;hr.append(th);}head.append(hr);table.append(head);
  const body=document.createElement("tbody");
  for(const t of d.teams){
   const row=document.createElement("tr");row.tabIndex=0;row.setAttribute("role","link");
   const open=async()=>{ $("tr-list-view").hidden=true;$("tr-detail-view").hidden=false;$("tr-detail-title").textContent=t.club+" · "+t.name;try{await trInit(t.id);}catch(e){trError(e);}};
   row.onclick=open;row.onkeydown=e=>{if(e.key==="Enter"||e.key===" "){e.preventDefault();open();}};
   for(const value of [t.club,t.name,"›"]){const td=document.createElement("td");td.textContent=value;row.append(td);}body.append(row);
  }table.append(body);root.append(table);
 }catch(e){$("tr-list-status").textContent="Não foi possível carregar equipas: "+e.message;}
}
$("tr-new").onclick=()=>{$("tr-create-form").reset();$("tr-create-error").textContent="";$("tr-create-dialog").showModal();};
$("tr-cancel").onclick=()=>$("tr-create-dialog").close();
$("tr-back").onclick=trList;
$("tr-create-form").addEventListener("submit",async e=>{
 e.preventDefault();const button=$("tr-create");button.disabled=true;
 try{const emblem=await trReadEmblem($("tr-emblem-file"));await request(trBase,{method:"POST",body:JSON.stringify({club:$("tr-club").value,name:$("tr-name").value,emblem})});$("tr-create-dialog").close();await trList();}
 catch(err){$("tr-create-error").textContent=err.message;}finally{button.disabled=false;}
});

$("tr-add-player").onclick=()=>{
 const path=trPath(),dialog=document.createElement("dialog");dialog.className="tm-clients-choice-dialog tr-player-dialog";
 const form=document.createElement("form");form.className="tm-clients-choice-inner";dialog.append(form);document.body.append(dialog);
 const title=document.createElement("h2");title.textContent="Adicionar jogador";form.append(title);
 const mode=document.createElement("select");for(const [v,l] of [["existing","Associar cliente existente"],["new","Criar novo jogador"]])trOption(mode,v,l);form.append(mode);
 const fields=document.createElement("div");fields.className="tr-player-fields";form.append(fields);
 const msg=document.createElement("p");msg.setAttribute("role","status");form.append(msg);
 const actions=document.createElement("div");actions.className="tr-modal-actions";const cancel=document.createElement("button"),save=document.createElement("button");cancel.type="button";cancel.textContent="Cancelar";save.type="submit";save.textContent="Guardar";actions.append(cancel,save);form.append(actions);
 let controls={};
 function field(key,label,type,opts){const wrap=document.createElement("label");wrap.textContent=label;const input=document.createElement(type==="select"?"select":"input");if(type==="select"){trOption(input,"","Selecionar");for(const [v,l] of opts)trOption(input,v,l);}else input.type=type;wrap.append(input);fields.append(wrap);controls[key]=input;return input;}
 function paint(){
 fields.replaceChildren();controls={};
 if(mode.value==="existing"){const a=field("athlete_id","Cliente","select",Array.from($("tr-athlete").options).filter(o=>o.value).map(o=>[o.value,o.textContent]));a.required=true;}
 else{
 field("name","Nome","text").required=true;
 field("photo","Fotografia","file").accept="image/png,image/jpeg,image/webp";
 field("ethnicity","Etnia","select",[["none","C0"],["african","N1"]]).required=true;
 field("sex","Sexo","select",[["M","Homem · H1"],["F","Mulher · M0"]]).required=true;
 field("birth_date","Data de nascimento","date").required=true;
 for(const [key,label] of [["height_m","Altura (m)"],["arm_distance","Distância braço (cm)"],["arm_point","Ponto braço (cm)"],["thigh_distance","Distância coxa (cm)"],["thigh_point","Ponto coxa (cm)"]]){const n=field(key,label,"number");n.step="0.01";n.min="0";n.required=key==="height_m";}
 }
 field("position","Posição em campo","select",[["GR","Guarda-redes"],["DC","Defesa central"],["DL","Defesa lateral"],["MED","Médio"],["AV","Avançado"]]).required=true;
 const start=field("started_on","Data de entrada","date");start.value=isoDay(new Date());start.required=true;
 }
 mode.onchange=paint;paint();cancel.onclick=()=>dialog.close();dialog.addEventListener("close",()=>dialog.remove());
 form.onsubmit=async e=>{e.preventDefault();save.disabled=true;msg.textContent="";try{
 const payload={};for(const [key,input] of Object.entries(controls))payload[key]=key==="photo"?await trReadEmblem(input):input.value;
 await request(path+(mode.value==="new"?"/new-player":"/members"),{method:"POST",body:JSON.stringify(payload)});dialog.close();await trInit($("tr-team").value);
 }catch(err){msg.textContent=err.message;}finally{save.disabled=false;}};
 dialog.showModal();
};
async function trMomentRoster(path,id){
 const data=await request(path+"/moments/"+encodeURIComponent(id)+"/roster");if(path!==trPath())return;
 const root=$("tr-moment-roster");root.hidden=false;root.replaceChildren();
 trTitle(root,data.moment.name);
 const count=data.players.filter(p=>p.status==="published").length;
 const progress=document.createElement("p");progress.textContent=count+" de "+data.players.length+" jogadores avaliados";root.append(progress);
 const bar=document.createElement("progress");bar.max=Math.max(1,data.players.length);bar.value=count;bar.style.width="100%";root.append(bar);
 const labels={published:"Avaliado",draft:"Rascunho",pending:"Por avaliar"};
 const open=async(p,record)=>{
  try{const today=isoDay(new Date());await window.TmAssessments.openTeamAssessment({athleteId:p.athlete_id,recordId:record?.id,start:p.start,end:p.end,day:today<p.start?p.start:today>p.end?p.end:today,mount:$("team-report-panel"),saved:async()=>{await trMomentRoster(path,id);const d=await request(path+"/moments");await trRenderHomeMoment(path,d.moments);}});}
  catch(e){trError(e);}
 };
 const rows=data.players.map(p=>[p.name,p.position,labels[p.status],{text:p.assessments.length?"Editar avaliação":"Avaliar",action:()=>open(p,p.assessments.find(a=>a.status==="published")||p.assessments[0])}]);
 trTable(root,["Jogador","Posição","Estado",""],rows);
}

let trRoster=[];
function trTab(tab){
 const stale=$("tr-print-sheet");if(stale)stale.remove();if($("tr-visible-error"))$("tr-visible-error").hidden=true;
 for(const node of document.querySelectorAll("#team-report-panel [data-tr-view]"))node.hidden=node.dataset.trView!==tab;
 for(const b of document.querySelectorAll("#team-report-panel [data-tr-tab]"))b.setAttribute("aria-pressed",String(b.dataset.trTab===tab));
}
for(const b of document.querySelectorAll("#team-report-panel [data-tr-tab],#team-report-panel [data-tr-go]"))b.onclick=()=>{const tab=b.dataset.trTab||b.dataset.trGo;trTab(tab);if(tab==="stats")trShowEvaluation().catch(trError);};
for(const b of document.querySelectorAll("#team-report-panel [data-tr-close]"))b.onclick=()=>$(b.dataset.trClose).close();
$("tr-settings").onclick=()=>$("tr-settings-dialog").showModal();
$("tr-open-refs").onclick=()=>{$("tr-settings-dialog").close();trRefLoad();$("tr-refs-dialog").showModal();};
$("tr-moment-new").onclick=()=>{$("tr-moment-name").value="";$("tr-moment-dialog").showModal();};
const trDay=v=>v&&/^\d{4}-\d{2}-\d{2}$/.test(v)?v.split("-").reverse().join("/"):v||"—";
function trActive(){const today=isoDay(new Date());return trRoster.filter(m=>m.started_on<=today&&(!m.ended_on||m.ended_on>=today));}
function trRenderRoster(){
 const root=$("tr-members");root.replaceChildren();
 const term=$("tr-roster-search").value.toLocaleLowerCase("pt-PT"),position=$("tr-roster-position").value;
 const rows=trRoster.filter(m=>m.name.toLocaleLowerCase("pt-PT").includes(term)&&(!position||m.position===position));
 trTable(root,["Jogador","Data nascimento","Etnia","Sexo","Altura (m)","Dist. braço (cm)","Ponto braço (cm)","Dist. coxa (cm)","Ponto coxa (cm)","Posição","Entrada","Saída"],rows.map(m=>[m.name,trDay(m.birth_date),m.ethnicity==="none"?"C0":m.ethnicity==="african"?"N1":m.ethnicity||"—",m.sex==="M"?"H1":m.sex==="F"?"M0":"—",trFmt(m.height_cm==null?null:m.height_cm/100),trFmt(m.arm_distance),trFmt(m.arm_point),trFmt(m.thigh_distance),trFmt(m.thigh_point),m.position,trDay(m.started_on),trDay(m.ended_on)]));
}
$("tr-roster-search").oninput=trRenderRoster;$("tr-roster-position").onchange=trRenderRoster;
function trRenderHomeRoster(){
 const rows=trActive(),root=$("tr-home-roster");root.replaceChildren();$("tr-team-subtitle").textContent=rows.length+" jogadores";
 const count=document.createElement("strong");count.className="tr-big-number";count.textContent=rows.length;root.append(count);
 const label=document.createElement("p");label.textContent="Jogadores no plantel";root.append(label);
 const pos=$("tr-home-positions");pos.replaceChildren();
 const line=document.createElement("div");line.className="tr-position-strip";
 for(const p of ["GR","DC","DL","MED","AV"]){const cell=document.createElement("div"),name=document.createElement("span"),n=document.createElement("strong");name.textContent=p;n.textContent=rows.filter(m=>m.position===p).length;cell.append(name,n);line.append(cell);}pos.append(line);
}
async function trRenderHomeMoment(path,moments){
 const root=$("tr-home-moment"),statsRoot=$("tr-home-stats");root.replaceChildren();statsRoot.replaceChildren();
 const m=moments.at(-1);if(!m){root.textContent="Sem momentos coletivos.";statsRoot.textContent="Sem avaliações publicadas.";return;}
 try{const d=await request(path+"/moments/"+encodeURIComponent(m.id)+"/roster");if(path!==trPath())return;
 const title=document.createElement("p");title.className="tr-moment-title";title.textContent=m.name+" · "+trDay(m.started_on);root.append(title);
 const n=d.players.filter(p=>p.status==="published").length;
 const count=document.createElement("strong");count.className="tr-big-number";count.textContent=n+" / "+d.players.length;root.append(count);
 const bar=document.createElement("progress");bar.max=Math.max(1,d.players.length);bar.value=n;root.append(bar);
 const hint=document.createElement("p");hint.textContent="Jogadores avaliados";root.append(hint);
 if(!n){statsRoot.textContent="Sem avaliações publicadas neste momento.";return;}
 const params=new URLSearchParams({start:m.started_on,end:m.ended_on,collective:"1",formula_note:""});
 const summary=await request(path+"/summary?"+params);if(path!==trPath())return;
 const metrics=Object.values(summary.summary).flat().filter(r=>["sum_8","weight","body_fat","bmi"].includes(r.indicator));
 const grid=document.createElement("div");grid.className="tr-kpis";
 for(const r of metrics){const card=document.createElement("div");const label=document.createElement("span");label.textContent=r.label;const value=document.createElement("strong");value.textContent=trFmt(r.statistics.mean)+(r.statistics.mean==null?"":" "+r.unit);const note=document.createElement("small");note.textContent=r.statistics.n?r.statistics.n+" avaliados":"Sem dados comparáveis";card.append(label,value,note);grid.append(card);}statsRoot.append(grid);
 }catch(e){statsRoot.textContent="Não foi possível consultar as estatísticas: "+e.message;}
}
let trReportMoments=[],trPreparedReport=null;
function trReportDates(){
 const root=$("tr-report-dates");root.replaceChildren();trPreparedReport=null;$("tr-report-run").textContent="Preparar relatório";
 const current=trReportMoments.find(m=>m.id===$("tr-report-moment").value);
 for(const m of trReportMoments.filter(m=>current&&m.started_on<=current.started_on)){
  const label=document.createElement("label"),input=document.createElement("input");input.type="checkbox";input.value=m.id;input.checked=true;input.addEventListener("change",trInvalidateReport);label.append(input,document.createTextNode(m.name+" · "+trDay(m.started_on)));root.append(label);
 }
}
function trInvalidateReport(){trPreparedReport=null;$("tr-report-run").textContent="Preparar relatório";}
$("tr-report-kind").onchange=()=>{$("tr-report-player-field").hidden=$("tr-report-kind").value!=="individual";trInvalidateReport();};
$("tr-report-player").onchange=trInvalidateReport;$("tr-report-moment").onchange=trReportDates;
$("tr-report-all").onclick=()=>{const checks=Array.from($("tr-report-dates").querySelectorAll("input"));const next=checks.some(c=>!c.checked);checks.forEach(c=>c.checked=next);trInvalidateReport();};
$("tr-home-report").onclick=async()=>{
 try{
 const path=trPath(),d=await request(path+"/moments");if(path!==trPath())return;
 trReportMoments=d.moments;trFill($("tr-report-moment"),d.moments.map(m=>[m.id,m.name+" · "+trDay(m.started_on)]),d.moments.at(-1)?.id);
 trFill($("tr-report-player"),Array.from($("tr-individual-player").options).map(o=>[o.value,o.textContent]),$("tr-individual-player").value);
 $("tr-report-kind").value="collective";$("tr-report-player-field").hidden=true;$("tr-report-error").textContent="";trReportDates();$("tr-report-dialog").showModal();
 }catch(e){trError(e);}
};
function trReportText(root,tag,value,cls){const node=document.createElement(tag);node.textContent=value;if(cls)node.className=cls;root.append(node);return node;}
function trReportTable(root,headers,rows){
 trTable(root,headers,rows);root.lastElementChild.className="tr-pdf-table";
}
function trBuildReport(config,metrics,rosters){
 const sheet=document.createElement("article");sheet.id="tr-print-sheet";sheet.className="tr-three-page-report";
 function page(title,sub){const p=document.createElement("section");p.className="tr-pdf-page";sheet.append(p);trReportText(p,"div",config.team,"tr-pdf-team");trReportText(p,"h1",title);if(sub)trReportText(p,"p",sub,"tr-pdf-sub");return p;}
 const cover=page("Relatório de avaliação antropométrica",config.kind==="individual"?config.playerName:"Relatório coletivo");cover.classList.add("tr-pdf-cover");
 const emblem=$("tr-emblem-preview");if(!emblem.hidden&&emblem.src){const img=emblem.cloneNode();img.removeAttribute("id");img.className="tr-pdf-emblem";cover.prepend(img);}
 trReportText(cover,"h2",config.moment.name);trReportText(cover,"p",trDay(config.moment.started_on)+(config.moment.ended_on!==config.moment.started_on?" — "+trDay(config.moment.ended_on):""));trReportText(cover,"div","the mile.","tr-pdf-brand");
 const current=page("Resumo da avaliação selecionada",config.moment.name+" · "+trDay(config.moment.started_on));
 current.classList.add("tr-pdf-current");
 const heading=current.querySelector("h1");heading.textContent=config.moment.id===trReportMoments.at(-1)?.id?"Resumo da avaliação mais recente":"Resumo da avaliação selecionada";
 const translation=document.createElement("p");translation.className="tr-pdf-translation";translation.textContent=config.moment.id===trReportMoments.at(-1)?.id?"Summary of the most recent assessment":"Summary of the selected assessment";heading.after(translation);
 if(!emblem.hidden&&emblem.src){const img=emblem.cloneNode();img.removeAttribute("id");img.className="tr-pdf-corner-emblem";current.prepend(img);}
 const filter=p=>config.kind!=="individual"||p.athlete_id===config.player;
 const people=rosters[config.moment.id].players.filter(filter);
 const fmt=v=>v==null?"—":trFmt(v);
 const lookup=(metric,moment,aid)=>metric.data.moments.find(m=>m.id===moment)?.rows.find(r=>r.athlete_id===aid);
 const metric=metrics.find(m=>m.data.indicator==="sum_8");
 if(metric){
 const chart=document.createElement("div");chart.className="tr-pdf-bar-chart";current.append(chart);
 const title=document.createElement("div");title.className="tr-pdf-chart-header";chart.append(title);
 const label=document.createElement("div");trReportText(label,"h2","Soma de pregas");trReportText(label,"p","Sum of skinfolds","tr-pdf-translation");title.append(label);
 const values=people.map(p=>lookup(metric,config.moment.id,p.athlete_id)?.value).filter(Number.isFinite);
 const average=values.length?values.reduce((a,b)=>a+b,0)/values.length:null;
 const avg=document.createElement("div");avg.className="tr-pdf-mean";trReportText(avg,"span","média/average");trReportText(avg,"strong",fmt(average)+(average==null?"":" mm"));title.append(avg);
 const prev=[...metric.data.moments].filter(m=>m.started_on<config.moment.started_on).sort((a,b)=>b.started_on.localeCompare(a.started_on))[0];
 if(prev&&average!=null){
 const paired=people.map(p=>[lookup(metric,config.moment.id,p.athlete_id)?.value,lookup(metric,prev.id,p.athlete_id)?.value]).filter(pair=>pair.every(Number.isFinite));
 if(paired.length){const now=paired.reduce((v,p)=>v+p[0],0)/paired.length,before=paired.reduce((v,p)=>v+p[1],0)/paired.length;if(before!==0){const delta=(now-before)/before*100;trReportText(avg,"small",(delta>0?"+":"")+fmt(delta)+"% · n="+paired.length,"tr-pdf-change");}}
 }
 const max=Math.max(10,...values),scale=Math.ceil(max/10)*10;
 const colors={1:"#5C963F",2:"#95C67E",3:"#FFD768",4:"#F4AE65"};
 const groups=[people.filter(p=>p.position==="GR"),people.filter(p=>p.position!=="GR")];
 const rowHeight=Math.min(8,Math.max(4.4,190/Math.max(1,people.length)));
 chart.style.setProperty("--tr-bar-row",rowHeight+"mm");
 for(const group of groups){if(!group.length)continue;const box=document.createElement("div");box.className="tr-pdf-bar-group";chart.append(box);
 const sorted=group.map(p=>({p,r:lookup(metric,config.moment.id,p.athlete_id)})).sort((a,b)=>(b.r?.value??-Infinity)-(a.r?.value??-Infinity)||a.p.name.localeCompare(b.p.name,"pt"));
 for(const {p,r} of sorted){const row=document.createElement("div");row.className="tr-pdf-bar-row";box.append(row);trReportText(row,"span",p.name,"tr-pdf-bar-name");const track=document.createElement("div");track.className="tr-pdf-bar-track";row.append(track);if(Number.isFinite(r?.value)){const fill=document.createElement("div");fill.className="tr-pdf-bar-fill";fill.style.width=Math.max(0,r.value/scale*100)+"%";fill.style.backgroundColor=colors[r.reference_band]||"#B7BEC5";track.append(fill);trReportText(fill,"span",fmt(r.value),"tr-pdf-bar-value");}else trReportText(track,"span","—","tr-pdf-bar-missing");}
 }
 const axis=document.createElement("div");axis.className="tr-pdf-bar-axis";chart.append(axis);for(let n=0;n<=5;n++)trReportText(axis,"span",fmt(scale*n/5));
 const legend=document.createElement("div");legend.className="tr-pdf-bar-legend";for(const [i,label] of ["Ótimo","Bom","Aceitável","A melhorar"].entries()){const item=document.createElement("span"),dot=document.createElement("i");dot.style.backgroundColor=colors[i+1];item.append(dot,document.createTextNode(label));legend.append(item);}chart.append(legend);
 }else trReportText(current,"p","Sem indicador de soma de pregas disponível.");
 const history=page("Evolução geral",config.selected.map(m=>trDay(m.started_on)).join(" · ")||"Sem momentos históricos selecionados");
 const persons=new Map();for(const m of config.selected)for(const p of rosters[m.id].players.filter(filter))persons.set(p.athlete_id,p.name);
 for(const metric of metrics){
 trReportText(history,"h3",metric.label);
 trReportTable(history,["Jogador",...config.selected.map(m=>trDay(m.started_on))],Array.from(persons,([id,name])=>[name,...config.selected.map(m=>{const r=lookup(metric,m.id,id);return {text:fmt(r?.value),band:r?.reference_band};})]));
 }
 trReportText(history,"p","— Sem valor publicado e comparável. Cores segundo a referência vigente na data.","tr-pdf-sub");
 return sheet;
}
$("tr-report-run").onclick=async()=>{
 const button=$("tr-report-run"),error=$("tr-report-error");
 if(trPreparedReport){
  const old=$("tr-print-sheet");if(old)old.remove();const sheet=trPreparedReport;trPreparedReport=null;
  document.body.append(sheet);window.addEventListener("afterprint",()=>sheet.remove(),{once:true});$("tr-report-dialog").close();window.print();return;
 }
 const moment=trReportMoments.find(m=>m.id===$("tr-report-moment").value),kind=$("tr-report-kind").value,player=$("tr-report-player").value;
 if(!moment||(kind==="individual"&&!player)){error.textContent="Seleciona a avaliação e, se aplicável, o jogador.";return;}
 const ids=new Set(Array.from($("tr-report-dates").querySelectorAll("input:checked"),c=>c.value));
 const selected=trReportMoments.filter(m=>ids.has(m.id)),all=[...new Map([moment,...selected].map(m=>[m.id,m])).values()];
 const config={kind,player,playerName:$("tr-report-player").selectedOptions[0]?.textContent,team:$("tr-team").selectedOptions[0].textContent,moment,selected};
 button.disabled=true;error.textContent="";
 try{
 const path=trPath(),start=all.map(m=>m.started_on).sort()[0],end=moment.ended_on;
 const rosters={};for(const m of all){rosters[m.id]=await request(path+"/moments/"+encodeURIComponent(m.id)+"/roster");}
 const wanted=["sum_8","weight","body_fat","bmi","muscle_index","sum_perimeters"];
 const metrics=[];
 for(const indicator of wanted){const option=Array.from($("tr-indicator").options).find(o=>o.value===indicator);if(!option)continue;const data=await request(path+"/statistics?"+new URLSearchParams({indicator,start,end,formula_note:""}));metrics.push({label:option.textContent,data});}
 if(path!==trPath())return;
 trPreparedReport=trBuildReport(config,metrics,rosters);button.textContent="Imprimir / Guardar PDF";
 }catch(e){error.textContent="Não foi possível preparar o relatório: "+e.message;}finally{button.disabled=false;}
};
window.tmOpenTeamReports=async aid=>{
 if(!aid)return trList();
 try{const d=await request(trBase+"/client-directory");const member=d.clients.find(r=>r.id===aid);if(!member)return trList();
 $("tr-list-view").hidden=true;$("tr-detail-view").hidden=false;await trInit(member.team_id);$("tr-individual-player").value=aid;trTab("stats");
 }catch(e){trError(e);}
};
})();