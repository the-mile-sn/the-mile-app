/* Formulário pré-consulta da The Mile (página oculta em themile.pt, aberta só pelo link). */
(function () {
  "use strict";
  var token = new URLSearchParams(location.search).get("t") || "";
  var app = document.getElementById("tmf-app");
  var shownToasts = {};
  var topInfo = document.getElementById("tmf-top-info");
  var data = null;          // resposta de /dados
  var answers = {};
  var current = 0;          // índice em data.steps (ecrãs)
  var mode = "fill";        // fill | review (depois de enviado)
  var saveTimer = null;
  var errors = {};
  var dailyPending = {};    // alimentos com «Todos» à espera de «quantas vezes por dia»
  var scrollTarget = null;
  var lastRendered = null;  // só anima quando muda de ecrã
  var progressFrom = null;  // onde a barra estava, para animar a partir daí

  // Língua do formulário (29/12/2026): pt por defeito, en ou es (escolhida no topo e guardada no link).
  var LANG = "pt";
  var UI = {en: {"A guardar…": "Saving…", "Guardado": "Saved", "Não foi possível guardar. Verifica a ligação.": "Couldn't save. Check your connection.", "Sem ligação. Tentamos de novo ao avançar.": "No connection. We'll try again when you continue.", "Nunca": "Never", "dias": "days", "Todos": "All", "os dias": "days", "Dia": "Day", "Mês": "Month", "Ano": "Year", "Esta data não existe. Confirma o dia e o mês.": "This date doesn't exist. Check the day and month.", "Indica uma data de nascimento válida.": "Enter a valid date of birth.", "(podes escolher mais do que uma)": "(you can choose more than one)", "(opcional)": "(optional)", "Indica um valor entre": "Enter a value between", "Como tratamos os teus dados": "How we handle your data", "Se a pessoa que vai à consulta for menor de 18 anos, és tu que dás este consentimento, como responsável.": "If the person attending is under 18, you give this consent as their guardian.", "Falta responder aos alimentos assinalados.": "Please answer the highlighted foods.", "Esta resposta é necessária.": "This answer is required.", "Altura em metros": "Height in metres", "Peso, quilos": "Weight, kilos", "Peso, décimas": "Weight, tenths", "Quantas vezes por dia?": "How many times a day?", "Outro": "Other", "Hora": "Time", "O que comes e bebes": "What you eat and drink", "Quantidades (ex.: 2 fatias de pão, 1 iogurte)": "Amounts (e.g.: 2 slices of bread, 1 yoghurt)", "– hora": "– time", "– o que comes": "– what you eat", "– quantidades": "– amounts", "Formulário pré-consulta": "Pre-appointment form", "Anamnese": "Intake form", "Olá": "Hello", "A tua nutricionista": "Your nutritionist", "Cerca de 15 minutos, em passos curtos": "About 15 minutes, in short steps", "Guarda sozinho. Podes parar e voltar a este link": "Saves automatically. You can stop and come back to this link", "Só a equipa de nutrição vê as respostas": "Only the nutrition team sees your answers", "Começar": "Start", "Não há respostas certas ou erradas. Responde como é hoje, não como gostavas que fosse.": "There are no right or wrong answers. Answer as things are today, not as you'd like them to be.", "Antes da consulta, precisamos de algumas informações sobre a tua saúde, o teu treino e a tua alimentação.": "Before the appointment, we need some information about your health, training and diet.", "vai lê-las para preparar a consulta e aproveitar melhor o tempo contigo.": "will read it to prepare the appointment and make the most of your time together.", "Bem-vindo": "Welcome", "Bem-vinda": "Welcome", "Preenche o seguinte formulário para conhecermos a tua rotina e os teus objetivos.": "Please fill in the following form so we can get to know your routine and your goals.", "Cerca de 10 minutos": "About 10 minutes", "Podes parar e continuar mais tarde": "You can stop and continue later", "Obrigada": "Thank you", "Obrigado": "Thank you", "Está tudo pronto.": "All done.", "As tuas respostas ficaram guardadas.": "Your answers have been saved.", "Até": "See you on", ", dia ": " ", "A tua consulta": "Your appointment", "Quando": "When", "Onde": "Where", "Com": "With", "Online (recebes o link por email)": "Online (you'll receive the link by email)", "Traz análises recentes e outros documentos que consideres importantes.": "Bring recent blood tests and any other documents you think are important.", "Aconselhamos roupa confortável para a avaliação antropométrica completa (ex.: calções e/ou top desportivo). Se preferires, podes trocar de roupa nas nossas instalações.": "We recommend comfortable clothing for the full body composition assessment (e.g.: shorts and/or a sports top). If you prefer, you can change at our premises.", "Para o dia": "On the day", "Adicionar ao calendário": "Add to calendar", "Rever as minhas respostas": "Review my answers", "Já vais a meio": "You're halfway there", "Faltam cerca de": "About", "minutos.": "minutes left.", "min.": "min left.", "Falta pouco": "Almost done", "Mais": "", "passo.": "step to go.", "passos.": "steps to go.", "Último passo!": "Last step!", "Bom ritmo!": "Good pace!", "Cerca de": "About", "Passo": "Step", "de": "of", "Secções": "Sections", "Já enviaste este formulário. As alterações que fizeres ficam guardadas e a equipa vê a versão mais recente.": "You've already submitted this form. Any changes you make are saved and the team sees the latest version.", "Arrasta ou toca nos números de cima e de baixo. O peso tem quilos e décimas em rodas separadas.": "Drag or tap the numbers above and below. Weight has kilos and tenths on separate wheels.", "Anterior": "Back", "Guardar alterações": "Save changes", "Enviar formulário": "Submit form", "Enviar": "Submit", "Seguinte": "Next", "Guardado automaticamente": "Saved automatically", "A enviar…": "Submitting…", "Não foi possível enviar. Tenta de novo.": "Couldn't submit. Please try again.", "Sem ligação. Tenta de novo.": "No connection. Please try again.", "Este link não está disponível.": "This link is not available.", "Pode ter expirado ou estar incompleto. Responde à mensagem em que recebeste o link e enviamos-te um novo.": "It may have expired or be incomplete. Reply to the message with the link and we'll send you a new one.", "Não foi possível abrir o formulário. Tenta de novo daqui a pouco.": "Couldn't open the form. Please try again shortly.", "Sem ligação à internet. Tenta de novo.": "No internet connection. Please try again.", "Língua": "Language", "Mês anterior": "Previous month", "Mês seguinte": "Next month", "Formulário The Mile": "The Mile form"}, es: {"A guardar…": "Guardando…", "Guardado": "Guardado", "Não foi possível guardar. Verifica a ligação.": "No se ha podido guardar. Comprueba la conexión.", "Sem ligação. Tentamos de novo ao avançar.": "Sin conexión. Lo intentaremos de nuevo al avanzar.", "Nunca": "Nunca", "dias": "días", "Todos": "Todos", "os dias": "los días", "Dia": "Día", "Mês": "Mes", "Ano": "Año", "Esta data não existe. Confirma o dia e o mês.": "Esta fecha no existe. Revisa el día y el mes.", "Indica uma data de nascimento válida.": "Indica una fecha de nacimiento válida.", "(podes escolher mais do que uma)": "(puedes elegir más de una)", "(opcional)": "(opcional)", "Indica um valor entre": "Indica un valor entre", "Como tratamos os teus dados": "Cómo tratamos tus datos", "Se a pessoa que vai à consulta for menor de 18 anos, és tu que dás este consentimento, como responsável.": "Si la persona que va a la consulta es menor de 18 años, eres tú quien da este consentimiento, como responsable.", "Falta responder aos alimentos assinalados.": "Falta responder a los alimentos señalados.", "Esta resposta é necessária.": "Esta respuesta es obligatoria.", "Altura em metros": "Altura en metros", "Peso, quilos": "Peso, kilos", "Peso, décimas": "Peso, décimas", "Quantas vezes por dia?": "¿Cuántas veces al día?", "Outro": "Otro", "Hora": "Hora", "O que comes e bebes": "Qué comes y bebes", "Quantidades (ex.: 2 fatias de pão, 1 iogurte)": "Cantidades (ej.: 2 rebanadas de pan, 1 yogur)", "– hora": "– hora", "– o que comes": "– qué comes", "– quantidades": "– cantidades", "Formulário pré-consulta": "Formulario previo a la consulta", "Anamnese": "Anamnesis", "Olá": "Hola", "A tua nutricionista": "Tu nutricionista", "Cerca de 15 minutos, em passos curtos": "Unos 15 minutos, en pasos cortos", "Guarda sozinho. Podes parar e voltar a este link": "Se guarda solo. Puedes parar y volver a este enlace", "Só a equipa de nutrição vê as respostas": "Solo el equipo de nutrición ve las respuestas", "Começar": "Empezar", "Não há respostas certas ou erradas. Responde como é hoje, não como gostavas que fosse.": "No hay respuestas correctas ni incorrectas. Responde como es hoy, no como te gustaría que fuera.", "Antes da consulta, precisamos de algumas informações sobre a tua saúde, o teu treino e a tua alimentação.": "Antes de la consulta, necesitamos información sobre tu salud, tu entrenamiento y tu alimentación.", "vai lê-las para preparar a consulta e aproveitar melhor o tempo contigo.": "la leerá para preparar la consulta y aprovechar mejor el tiempo contigo.", "Bem-vindo": "Bienvenido", "Bem-vinda": "Bienvenida", "Preenche o seguinte formulário para conhecermos a tua rotina e os teus objetivos.": "Rellena el siguiente formulario para que conozcamos tu rutina y tus objetivos.", "Cerca de 10 minutos": "Unos 10 minutos", "Podes parar e continuar mais tarde": "Puedes parar y seguir más tarde", "Obrigada": "Gracias", "Obrigado": "Gracias", "Está tudo pronto.": "Todo listo.", "As tuas respostas ficaram guardadas.": "Tus respuestas se han guardado.", "Até": "Hasta el", ", dia ": " ", "A tua consulta": "Tu consulta", "Quando": "Cuándo", "Onde": "Dónde", "Com": "Con", "Online (recebes o link por email)": "Online (recibirás el enlace por email)", "Traz análises recentes e outros documentos que consideres importantes.": "Trae análisis recientes y otros documentos que consideres importantes.", "Aconselhamos roupa confortável para a avaliação antropométrica completa (ex.: calções e/ou top desportivo). Se preferires, podes trocar de roupa nas nossas instalações.": "Te recomendamos ropa cómoda para la evaluación antropométrica completa (ej.: pantalón corto y/o top deportivo). Si lo prefieres, puedes cambiarte en nuestras instalaciones.", "Para o dia": "Para el día", "Adicionar ao calendário": "Añadir al calendario", "Rever as minhas respostas": "Revisar mis respuestas", "Já vais a meio": "Ya vas por la mitad", "Faltam cerca de": "Faltan unos", "minutos.": "minutos.", "min.": "min.", "Falta pouco": "Falta poco", "Mais": "", "passo.": "paso más.", "passos.": "pasos más.", "Último passo!": "¡Último paso!", "Bom ritmo!": "¡Buen ritmo!", "Cerca de": "Unos", "Passo": "Paso", "de": "de", "Secções": "Secciones", "Já enviaste este formulário. As alterações que fizeres ficam guardadas e a equipa vê a versão mais recente.": "Ya has enviado este formulario. Los cambios que hagas se guardan y el equipo ve la versión más reciente.", "Arrasta ou toca nos números de cima e de baixo. O peso tem quilos e décimas em rodas separadas.": "Arrastra o toca los números de arriba y de abajo. El peso tiene kilos y décimas en ruedas separadas.", "Anterior": "Anterior", "Guardar alterações": "Guardar cambios", "Enviar formulário": "Enviar formulario", "Enviar": "Enviar", "Seguinte": "Siguiente", "Guardado automaticamente": "Guardado automáticamente", "A enviar…": "Enviando…", "Não foi possível enviar. Tenta de novo.": "No se ha podido enviar. Inténtalo de nuevo.", "Sem ligação. Tenta de novo.": "Sin conexión. Inténtalo de nuevo.", "Este link não está disponível.": "Este enlace no está disponible.", "Pode ter expirado ou estar incompleto. Responde à mensagem em que recebeste o link e enviamos-te um novo.": "Puede haber caducado o estar incompleto. Responde al mensaje en el que recibiste el enlace y te enviaremos uno nuevo.", "Não foi possível abrir o formulário. Tenta de novo daqui a pouco.": "No se ha podido abrir el formulario. Inténtalo de nuevo en un rato.", "Sem ligação à internet. Tenta de novo.": "Sin conexión a internet. Inténtalo de nuevo.", "Língua": "Idioma", "Mês anterior": "Mes anterior", "Mês seguinte": "Mes siguiente", "Formulário The Mile": "Formulario The Mile"}};
  function T(text) { var d = UI[LANG]; return d && Object.prototype.hasOwnProperty.call(d, text) ? d[text] : text; }
  var CAL = {
    pt: {week: ["dom", "seg", "ter", "qua", "qui", "sex", "sáb"], month: ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"],
         months: ["Janeiro", "Fevereiro", "Março", "Abril", "Maio", "Junho", "Julho", "Agosto", "Setembro", "Outubro", "Novembro", "Dezembro"],
         long: ["domingo", "segunda-feira", "terça-feira", "quarta-feira", "quinta-feira", "sexta-feira", "sábado"]},
    en: {week: ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"], month: ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"],
         months: ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"],
         long: ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"]},
    es: {week: ["dom", "lun", "mar", "mié", "jue", "vie", "sáb"], month: ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"],
         months: ["Enero", "Febrero", "Marzo", "Abril", "Mayo", "Junio", "Julio", "Agosto", "Septiembre", "Octubre", "Noviembre", "Diciembre"],
         long: ["domingo", "lunes", "martes", "miércoles", "jueves", "viernes", "sábado"]}
  };
  var ADDRESS = "Largo das Hortas 220 N, Guimarães";
  var URINE = ["#fbf6d9", "#f7eeaa", "#f1df74", "#e9cc45", "#d9b22a", "#c4951c", "#a87a14"];
  // Frequência: primeiro os dias por semana; «Todos» abre «quantas vezes por dia» quando há mais do que uma opção.
  function weekly() { return [["never", T("Nunca"), ""], ["d1_2", "1–2", T("dias")], ["d3_4", "3–4", T("dias")], ["d5_6", "5–6", T("dias")], ["all", T("Todos"), T("os dias")]]; }
  var SECONDS_PER_SCREEN = 40;

  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  }
  function api(path, body) {
    var url = "formulario/" + path + "?t=" + encodeURIComponent(token);
    var opts = body ? {method: "POST", headers: {"Content-Type": "application/json"}, body: JSON.stringify(body)} : {};
    return fetch(url, opts).then(function (r) {
      return r.json().catch(function () { return {}; }).then(function (j) { return {ok: r.ok, status: r.status, body: j}; });
    });
  }
  function niceDate(iso, start) {
    var d = new Date(iso + "T12:00:00");
    var cal = CAL[LANG] || CAL.pt;
    return cal.week[d.getDay()] + ", " + d.getDate() + " " + cal.month[d.getMonth()] + (start ? " · " + start : "");
  }
  function matches(answer, value) {
    return Array.isArray(answer) ? answer.indexOf(value) >= 0 : answer === value;
  }
  function same(a, b) { return JSON.stringify(a == null ? null : a) === JSON.stringify(b); }
  function visible(item) {
    var when = item.when || {}, not = item.when_not || {};
    var ok = Object.keys(when).every(function (k) { return matches(answers[k], when[k]); });
    return ok && Object.keys(not).every(function (k) {
      return !not[k].some(function (h) { return same(answers[k], h); });
    });
  }
  function screens() { return data.steps.filter(visible); }
  function groups() {
    var out = [];
    screens().forEach(function (s) { if (out.indexOf(s.group) < 0) out.push(s.group); });
    return out;
  }
  function empty(v) {
    return v == null || v === "" || (Array.isArray(v) && !v.length) ||
      (typeof v === "object" && !Array.isArray(v) && Object.keys(v).length === 0);
  }
  function firstName() { return data.first_name ? " " + data.first_name : ""; }
  function prune() {
    // Respostas escondidas (ex.: saúde feminina num homem) não são enviadas.
    var out = {};
    data.steps.forEach(function (s) {
      var sv = visible(s);
      s.fields.forEach(function (f) {
        if (!sv || !visible(f) || empty(answers[f.id]) || errors[f.id] === true) return;
        out[f.id] = answers[f.id];
      });
    });
    return out;
  }

  // 29/12/2026: o estado de gravação aparece numa pílula fixa no topo (visível em qualquer ponto do ecrã),
  // só enquanto guarda e por instantes depois; os erros ficam até ao próximo guardar.
  function setSave(text, bad) {
    // Guardar: só um símbolo pequeno ao lado de «Passo X de Y» (a rodar → ✓). Erros: pílula no topo, com a mensagem.
    var mini = document.getElementById("tmf-save-mini");
    var live = document.getElementById("tmf-save");
    if (!live) {
      live = el("div", "tmf-save-pill"); live.id = "tmf-save";
      live.setAttribute("aria-live", "polite"); live.setAttribute("role", "status");
      document.body.append(live);
    }
    clearTimeout(setSave.timer);
    live.textContent = text;
    live.classList.toggle("is-error", !!bad);
    live.classList.toggle("is-on", !!bad);
    if (mini) {
      var done = !bad && text === T("Guardado");
      mini.className = "tmf-save-mini" + (bad ? "" : done ? " is-done" : " is-saving");
      if (done) setSave.timer = setTimeout(function () { mini.className = "tmf-save-mini"; }, 1800);
    }
  }
  function scheduleSave() {
    clearTimeout(saveTimer);
    setSave(T("A guardar…"));
    saveTimer = setTimeout(saveNow, 700);
  }
  function saveNow() {
    clearTimeout(saveTimer);
    return api("guardar", {answers: prune(), step: current, lang: LANG}).then(function (r) {
      if (r.ok) setSave(T("Guardado"));
      else setSave(T("Não foi possível guardar. Verifica a ligação."), true);
      return r;
    }, function () { setSave(T("Sem ligação. Tentamos de novo ao avançar."), true); });
  }

  // ---------- campos ----------
  function setAnswer(id, value, rerender, advanceFrom) {
    if (empty(value)) delete answers[id]; else answers[id] = value;
    delete errors[id];
    scheduleSave();
    if (advanceFrom) scrollTarget = advanceFrom;
    if (rerender) renderStep();
  }

  // Se alguma opção partir em 2 linhas, o grupo passa a lista (uma por linha) em vez de 2 a 2 (30/12/2026).
  function fitChoices() {
    document.querySelectorAll('.tmf-choices[data-fit="1"]').forEach(function (w) {
      w.classList.remove("is-list");
      var hs = Array.prototype.map.call(w.children, function (b) { return b.getBoundingClientRect().height; });
      if (!hs.length || !hs[0]) return;
      var min = Math.min.apply(null, hs), max = Math.max.apply(null, hs);
      if (max > min * 1.25) w.classList.add("is-list");
    });
  }
  window.addEventListener("resize", function () { requestAnimationFrame(fitChoices); });

  function choiceGroup(options, value, onPick, label, opts) {
    opts = opts || {};
    var multi = !!opts.multi;
    // Sim/Não lado a lado; «Não tenho a certeza» por baixo, discreto (29/12/2026).
    var yesNo = !multi && !opts.compact && options.length >= 2 && options.length <= 3 &&
      options[0][0] === "yes" && options[1][0] === "no" && (options.length === 2 || options[2][0] === "unsure");
    var wrap = el("div", "tmf-choices" + (opts.compact ? " is-compact" : "") + (yesNo ? " is-yesno" : ""));
    wrap.setAttribute("role", "group");
    if (label) wrap.setAttribute("aria-label", label);
    options.forEach(function (o, i) {
      var on = multi ? (value || []).indexOf(o[0]) >= 0 : value === o[0];
      var b = el("button", "tmf-choice" + (multi ? " is-multi" : "") + (yesNo && o[0] === "unsure" ? " is-aside" : ""), o[1]);
      b.type = "button";
      b.setAttribute("aria-pressed", String(on));
      if (opts.swatches && URINE[i]) {
        var sw = el("span", "tmf-swatch"); sw.style.setProperty("background", URINE[i]); b.prepend(sw);
      }
      b.addEventListener("click", function () {
        if (!multi) { onPick(on ? "" : o[0]); return; }
        var list = (value || []).slice();
        if (on) list = list.filter(function (x) { return x !== o[0]; });
        else list.push(o[0]);
        onPick(list.length ? list : "");
      });
      wrap.append(b);
    });
    if (!opts.compact && !yesNo && options.length > 1) {
      wrap.dataset.fit = "1";
      requestAnimationFrame(fitChoices);
    }
    if (opts.ends) {
      var ends = el("div", "tmf-ends");
      ends.append(el("span", "", opts.ends[0]), el("span", "", opts.ends[1]));
      var box = el("div", "tmf-scale"); box.append(wrap, ends); return box;
    }
    return wrap;
  }

  // Data de nascimento em três campos (Dia · Mês · Ano), 08/12/2026: no iPhone o
  // calendário nativo abre uma roldana que começa no dia de hoje e obriga a rodar décadas.
  // Sugestões por baixo de um campo de texto livre (29/12/2026): tocar junta a palavra ao texto
  // («Pão, Ovos»); tocar de novo tira-a. O texto continua livre para escrever o resto.
  function suggestions(f, input) {
    var row = el("div", "tmf-suggest");
    function parts() { return input.value.split(",").map(function (x) { return x.trim(); }).filter(Boolean); }
    function has(word) { return parts().some(function (x) { return x.toLowerCase() === word.toLowerCase(); }); }
    f.suggest.forEach(function (word) {
      var b = el("button", "tmf-suggest-chip", word); b.type = "button";
      b.setAttribute("aria-pressed", String(has(word)));
      b.addEventListener("click", function () {
        var list = parts();
        if (has(word)) list = list.filter(function (x) { return x.toLowerCase() !== word.toLowerCase(); });
        else list.push(word);
        input.value = list.join(", ");
        input.dispatchEvent(new Event("input"));
        row.querySelectorAll(".tmf-suggest-chip").forEach(function (c) { c.setAttribute("aria-pressed", String(has(c.textContent))); });
      });
      row.append(b);
    });
    input.addEventListener("input", function () {
      row.querySelectorAll(".tmf-suggest-chip").forEach(function (c) { c.setAttribute("aria-pressed", String(has(c.textContent))); });
    });
    return row;
  }

  // Calendário próprio (29/12/2026), com o desenho do formulário em vez do calendário do sistema:
  // mês a mês, semana a começar à segunda, sem datas futuras; tocar no dia escolhido limpa.
  function calendarField(f, v, id) {
    var cal = CAL[LANG] || CAL.pt;
    var today = new Date(); today.setHours(0, 0, 0, 0);
    var sel = /^(\d{4})-(\d{2})-(\d{2})$/.exec(v || "");
    var view = sel ? new Date(Number(sel[1]), Number(sel[2]) - 1, 1) : new Date(today.getFullYear(), today.getMonth(), 1);
    var wrap = el("div", "tmf-cal"); wrap.id = id;
    function iso(d) { return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0"); }
    function draw() {
      wrap.replaceChildren();
      var head = el("div", "tmf-cal-head");
      var prev = el("button", "tmf-cal-nav", "‹"); prev.type = "button"; prev.setAttribute("aria-label", T("Mês anterior"));
      var next = el("button", "tmf-cal-nav", "›"); next.type = "button"; next.setAttribute("aria-label", T("Mês seguinte"));
      next.disabled = view.getFullYear() === today.getFullYear() && view.getMonth() === today.getMonth();
      prev.addEventListener("click", function () { view = new Date(view.getFullYear(), view.getMonth() - 1, 1); draw(); });
      next.addEventListener("click", function () { if (!next.disabled) { view = new Date(view.getFullYear(), view.getMonth() + 1, 1); draw(); } });
      head.append(prev, el("span", "tmf-cal-title", cal.months[view.getMonth()] + " " + view.getFullYear()), next);
      var grid = el("div", "tmf-cal-grid"); grid.setAttribute("role", "grid");
      [1, 2, 3, 4, 5, 6, 0].forEach(function (w) { grid.append(el("span", "tmf-cal-wd", cal.week[w].slice(0, 1).toUpperCase())); });
      var first = (view.getDay() + 6) % 7;
      for (var i = 0; i < first; i++) grid.append(el("span", "tmf-cal-pad"));
      var days = new Date(view.getFullYear(), view.getMonth() + 1, 0).getDate();
      var current = answers[f.id] || "";
      for (var d = 1; d <= days; d++) {
        (function (date) {
          var key = iso(date);
          var b = el("button", "tmf-cal-day", String(date.getDate())); b.type = "button";
          b.setAttribute("aria-label", date.getDate() + " " + cal.months[date.getMonth()] + " " + date.getFullYear());
          b.setAttribute("aria-pressed", String(current === key));
          if (+date === +today) b.classList.add("is-today");
          if (date > today) b.disabled = true;
          b.addEventListener("click", function () { setAnswer(f.id, current === key ? "" : key); draw(); });
          grid.append(b);
        })(new Date(view.getFullYear(), view.getMonth(), d));
      }
      wrap.append(head, grid);
    }
    draw();
    return wrap;
  }

  function birthDateField(f, v, id, box) {
    // Três listas (Dia · Mês · Ano), sem escrever: só valores possíveis (08/12/2026).
    var parts = /^(\d{4})-(\d{2})-(\d{2})$/.exec(v || "") || [];
    var row = el("div", "tmf-dob");
    function select(cls, label, auto) {
      var s = el("select", "tmf-input " + cls);
      s.setAttribute("aria-label", label); s.autocomplete = auto;
      var o = el("option", "", label); o.value = ""; s.append(o);
      return s;
    }
    var day = select("tmf-dob-day", T("Dia"), "bday-day"); day.id = id;
    for (var d = 1; d <= 31; d++) { var od = el("option", "", String(d)); od.value = String(d); day.append(od); }
    var month = select("tmf-dob-month", T("Mês"), "bday-month");
    (CAL[LANG] || CAL.pt).months.forEach(function (name, i) { var om = el("option", "", name); om.value = String(i + 1); month.append(om); });
    var year = select("tmf-dob-year", T("Ano"), "bday-year");
    var thisYear = new Date().getFullYear();
    for (var y = thisYear; y >= 1920; y--) { var oy = el("option", "", String(y)); oy.value = String(y); year.append(oy); }
    day.value = parts[3] ? String(Number(parts[3])) : "";
    month.value = parts[2] ? String(Number(parts[2])) : "";
    year.value = parts[1] || "";
    var err = el("div", "tmf-error");
    function update() {
      var d = Number(day.value), m = Number(month.value), yy = Number(year.value);
      var complete = day.value && month.value && year.value;
      var msg = "";
      if (complete) {
        var dt = new Date(Date.UTC(yy, m - 1, d));
        if (dt.getUTCMonth() !== m - 1) msg = T("Esta data não existe. Confirma o dia e o mês.");
        else if (dt > new Date()) msg = T("Indica uma data de nascimento válida.");
      }
      err.textContent = msg;
      box.classList.toggle("is-invalid", !!msg);
      if (complete && !msg) setAnswer(f.id, yy + "-" + String(m).padStart(2, "0") + "-" + String(d).padStart(2, "0"));
      else setAnswer(f.id, "");
    }
    day.addEventListener("change", update);
    month.addEventListener("change", update);
    year.addEventListener("change", update);
    row.append(day, month, year);
    var wrap = el("div"); wrap.append(row, err);
    return wrap;
  }

  function fieldNode(f) {
    var box = el("div", "tmf-field");
    box.dataset.field = f.id;
    if (errors[f.id]) box.classList.add("is-invalid");
    if (!empty(answers[f.id]) && !errors[f.id]) box.classList.add("is-answered");
    var id = "tmf-" + f.id;
    if (f.type !== "check" && f.type !== "freq") {
      var block = f.type === "choice" || f.type === "multi" || f.type === "freq" || f.type === "meals" || f.type === "details";
      var label = el(block ? "div" : "label", "tmf-label", f.label);
      if (label.tagName === "LABEL") label.htmlFor = id;
      if (f.type === "multi") label.append(" ", el("small", "", T("(podes escolher mais do que uma)")));
      else if (!f.required && f.type !== "meals" && f.type !== "freq" && f.type !== "details" && !f.other_of) label.append(" ", el("small", "", T("(opcional)")));
      if (f.other_of) box.classList.add("is-other");
      box.append(label);
    }
    var hint = f.hint || (f.hint_other && answers.for_whom === "other" ? f.hint_other : "");
    if (hint) box.append(el("div", "tmf-hint", hint));
    var v = answers[f.id];
    if (f.type === "choice" && f.photos && data.portions && Object.keys(data.portions[f.id] || {}).length) {
      box.append(photoChoices(f, v));
    } else if (f.type === "choice" || f.type === "multi") {
      box.append(choiceGroup(f.options, v, function (x) {
        setAnswer(f.id, x, true, f.type === "choice" && x ? f.id : null);
      }, f.label, {multi: f.type === "multi", compact: f.compact, swatches: f.swatches, ends: f.ends}));
      if (f.unit) box.append(el("div", "tmf-hint", f.unit));
    } else if (f.type === "date" && f.id === "birth_date") {
      box.append(birthDateField(f, v, id, box));
    } else if (f.type === "date") {
      box.append(calendarField(f, v, id));
    } else if (f.type === "text" || f.type === "date") {
      var i = el("input", "tmf-input");
      i.id = id; i.type = f.type === "date" ? "date" : "text";
      if (f.type === "date") i.max = new Date().toISOString().slice(0, 10);
      if (f.max) i.maxLength = f.max;
      if (f.placeholder) i.placeholder = f.placeholder;
      i.value = v || "";
      i.enterKeyHint = "next";
      i.addEventListener("input", function () { setAnswer(f.id, i.value.trim() ? i.value : ""); });
      box.append(i);
      if (f.suggest) box.append(suggestions(f, i));
    } else if (f.type === "textarea") {
      var t = el("textarea", "tmf-textarea");
      t.id = id; if (f.max) t.maxLength = f.max;
      if (f.placeholder) t.placeholder = f.placeholder;
      t.value = v || "";
      t.addEventListener("input", function () { setAnswer(f.id, t.value.trim() ? t.value : ""); });
      box.append(t);
      if (f.suggest) box.append(suggestions(f, t));
    } else if (f.type === "number") {
      // 29/12/2026: altura e peso deixam as rodas e passam a campos simples (teclado numérico).
      var row = el("div", "tmf-unit");
      var n = el("input", "tmf-input");
      n.id = id; n.type = "text"; n.inputMode = "decimal"; n.autocomplete = "off"; n.enterKeyHint = "next";
      n.value = v == null ? "" : String(v).replace(".", ",");
      var err = el("div", "tmf-error");
      n.addEventListener("input", function () {
        var raw = n.value.trim().replace(",", ".");
        if (!raw) { setAnswer(f.id, ""); err.textContent = ""; box.classList.remove("is-invalid"); return; }
        var num = Number(raw);
        if (f.id === "height_cm" && num > 0.9 && num < 2.6) num = Math.round(num * 100);
        if (!isFinite(num) || num < f.min || num > f.max) {
          answers[f.id] = n.value; errors[f.id] = true;
          err.textContent = T("Indica um valor entre") + " " + f.min + " e " + f.max + " " + (f.unit || "") + ".";
          box.classList.add("is-invalid");
          return;
        }
        err.textContent = ""; box.classList.remove("is-invalid");
        setAnswer(f.id, num);
      });
      // Altura: quem escreve em metros («1,65» ou «1.65») passa automaticamente a centímetros (165).
      if (f.id === "height_cm") {
        n.inputMode = "numeric";
        n.addEventListener("blur", function () {
          var m = Number(n.value.trim().replace(",", "."));
          if (isFinite(m) && m > 0.9 && m < 2.6) { n.value = String(Math.round(m * 100)); n.dispatchEvent(new Event("input")); }
        });
      }
      if (f.placeholder) n.placeholder = f.placeholder;
      row.append(n, el("span", "", f.unit || ""));
      box.append(row, err);
    } else if (f.type === "check") {
      var lab = el("label", "tmf-check");
      var c = el("input");
      c.type = "checkbox"; c.checked = v === true;
      c.addEventListener("change", function () { setAnswer(f.id, c.checked ? true : ""); });
      var txt = el("span", "", f.label + " ");
      var link = el("a", "", T("Como tratamos os teus dados"));
      link.href = "https://themile.pt/policies/privacy-policy"; link.target = "_blank"; link.rel = "noopener";
      txt.append(link);
      lab.append(c, txt);
      box.append(lab);
      if (answers.for_whom === "other") box.append(el("div", "tmf-note", T("Se a pessoa que vai à consulta for menor de 18 anos, és tu que dás este consentimento, como responsável.")));
    } else if (f.type === "details") {
      box.append(detailsNode(f));
    } else if (f.type === "freq") {
      box.append(freqNode(f));
    } else if (f.type === "meals") {
      box.append(mealsNode(f));
    }
    if (errors[f.id] === "required") box.append(el("div", "tmf-error", f.type === "freq" ? T("Falta responder aos alimentos assinalados.") : T("Esta resposta é necessária.")));
    return box;
  }


  // Frequência: uma linha por alimento com os dias por semana; «Todos» pede quantas vezes por dia.
  function weeklyOf(value) {
    if (!value) return "";
    if (value === "never" || value === "d1_2" || value === "d3_4" || value === "d5_6") return value;
    return "all";
  }
  function freqNode(f) {
    var wrap = el("div", "tmf-freq");
    var g = Object.assign({}, answers[f.id] || {});
    var done = f.rows.filter(function (r) { return g[r[0]]; }).length;
    var groupTitles = {};
    (f.groups || []).forEach(function (x) { groupTitles[x[0]] = x[1]; });
    f.rows.forEach(function (r) {
      var key = r[0], opts = r[3], value = g[key];
      if (groupTitles[key]) wrap.append(el("div", "tmf-freq-group", groupTitles[key]));
      var row = el("div", "tmf-freq-row");
      row.dataset.row = key;
      if (value) row.classList.add("is-done");
      if (errors[f.id] === "required" && !value) row.classList.add("is-missing");
      var name = el("div", "tmf-freq-name", r[1]);
      name.append(el("span", "tmf-freq-n", (f.rows.indexOf(r) + 1) + " de " + f.rows.length));
      if (r[2]) name.append(el("small", "", r[2]));
      var week = weeklyOf(value) || (dailyPending[key] ? "all" : "");
      var perDay = opts.filter(function (x) { return weekly().every(function (w) { return w[0] !== x[0]; }); });
      var scale = el("div", "tmf-freq-scale");
      scale.setAttribute("role", "group"); scale.setAttribute("aria-label", r[1] + ", dias por semana");
      weekly().forEach(function (o) {
        var b = el("button", "tmf-dot");
        b.append(el("strong", "", o[1]));
        if (o[2]) b.append(el("small", "", o[2]));
        b.type = "button";
        b.setAttribute("aria-pressed", String(week === o[0]));
        b.setAttribute("aria-label", r[1] + ": " + (o[0] === "never" ? "nunca" : o[0] === "all" ? "todos os dias" : o[1] + " dias por semana"));
        b.addEventListener("click", function () {
          var next = Object.assign({}, answers[f.id] || {});
          if (o[0] === "all") {
            if (perDay.length === 1) { next[key] = perDay[0][0]; delete dailyPending[key]; setAnswer(f.id, next, true, "freq:" + key); }
            else if (weeklyOf(next[key]) !== "all") { delete next[key]; dailyPending[key] = true; setAnswer(f.id, next, true); }
            return;
          }
          delete dailyPending[key];
          next[key] = o[0];
          setAnswer(f.id, next, true, "freq:" + key);
        });
        scale.append(b);
      });
      row.append(name, scale);
      if (week === "all" && perDay.length > 1) {
        var more = el("div", "tmf-freq-more");
        more.append(el("span", "", T("Quantas vezes por dia?")));
        var chips = el("div", "tmf-freq-chips");
        perDay.forEach(function (x) {
          var c = el("button", "tmf-chip", x[1].replace(/^[^(]*\(|\)$/g, "").replace(/\/(dia|day|día)$/, ""));
          c.type = "button";
          c.setAttribute("aria-pressed", String(value === x[0]));
          c.addEventListener("click", function () {
            var next = Object.assign({}, answers[f.id] || {});
            next[key] = x[0]; delete dailyPending[key];
            setAnswer(f.id, next, true, "freq:" + key);
          });
          chips.append(c);
        });
        more.append(chips);
        row.append(more);
      }
      wrap.append(row);
    });
    return wrap;
  }

  // Porções com fotografias da biblioteca Porções visuais.
  function photoChoices(f, value) {
    var wrap = el("div", "tmf-photos");
    wrap.setAttribute("role", "group"); wrap.setAttribute("aria-label", f.label);
    var photos = data.portions[f.id] || {};
    f.options.forEach(function (o) {
      var b = el("button", "tmf-photo");
      b.type = "button";
      b.setAttribute("aria-pressed", String(value === o[0]));
      if (photos[o[0]]) {
        var img = el("img");
        img.src = "formulario/porcao?t=" + encodeURIComponent(token) + "&id=" + photos[o[0]];
        img.alt = o[1]; img.loading = "lazy";
        b.append(img);
      }
      b.append(el("span", "", o[1]));
      b.addEventListener("click", function () { setAnswer(f.id, value === o[0] ? "" : o[0], true, value === o[0] ? null : f.id); });
      wrap.append(b);
    });
    return wrap;
  }

  // Uma linha por suplemento escolhido: marca, dose e quando.
  function detailsNode(f) {
    var wrap = el("div", "tmf-details");
    var parent = data.steps.map(function (st) { return st.fields; }).reduce(function (a, b) { return a.concat(b); })
      .filter(function (x) { return x.id === f.of; })[0];
    var labels = {};
    parent.options.forEach(function (o) { labels[o[0]] = o[1]; });
    var info = Object.assign({}, answers[f.id] || {});
    (answers[f.of] || []).filter(function (k) { return k !== "none"; }).forEach(function (key) {
      var row = el("div", "tmf-detail-row");
      var name = key === "other" ? (answers[f.of + "_other"] || T("Outro")) : labels[key];
      row.append(el("div", "tmf-detail-name", name));
      var cells = el("div", "tmf-detail-cells");
      f.columns.forEach(function (c, i) {
        var lab = el("label", "tmf-detail-cell");
        var inp = el("input", "tmf-input");
        inp.type = "text"; inp.maxLength = 120; inp.id = "tmf-" + f.id + "-" + key + "-" + c[0];
        inp.placeholder = (f.placeholders || [])[i] || "";
        inp.value = ((info[key] || {})[c[0]]) || "";
        inp.addEventListener("input", function () {
          var cur = Object.assign({}, info[key] || {});
          if (inp.value.trim()) cur[c[0]] = inp.value; else delete cur[c[0]];
          if (Object.keys(cur).length) info[key] = cur; else delete info[key];
          setAnswer(f.id, Object.assign({}, info));
        });
        lab.append(el("span", "", c[1]), inp);
        cells.append(lab);
      });
      row.append(cells);
      wrap.append(row);
    });
    return wrap;
  }

  // Diário: primeiro escolhem-se as refeições; cada uma abre hora, o que come e quantidades.
  function mealsNode(f) {
    var wrap = el("div", "tmf-meals");
    var meals = Object.assign({}, answers[f.id] || {});
    var chosen = f.rows.filter(function (r) { return meals[r[0]]; }).map(function (r) { return r[0]; });
    wrap.append(choiceGroup(f.rows, chosen, function (list) {
      var next = {};
      (list || []).forEach(function (k) { next[k] = meals[k] || {time: "", text: "", qty: "", on: true}; });
      setAnswer(f.id, next, true);
    }, f.label, {multi: true, compact: true}));
    function update(key, part, value) {
      var cur = Object.assign({time: "", text: "", qty: "", on: true}, meals[key] || {});
      cur[part] = value;
      meals[key] = cur;
      setAnswer(f.id, Object.assign({}, meals));
    }
    f.rows.forEach(function (r) {
      if (!meals[r[0]]) return;
      var m = meals[r[0]];
      var card = el("div", "tmf-meal");
      var head = el("div", "tmf-meal-head");
      var time = el("input", "tmf-input tmf-time");
      time.type = "time"; time.value = m.time || ""; time.setAttribute("aria-label", r[1] + " " + T("– hora"));
      time.addEventListener("input", function () { update(r[0], "time", time.value); });
      var tl = el("label", "tmf-time-label");
      tl.append(el("span", "", T("Hora")), time);
      head.append(el("div", "tmf-meal-name", r[1]), tl);
      var text = el("textarea", "tmf-textarea");
      text.maxLength = 600; text.value = m.text || ""; text.rows = 2;
      text.placeholder = T("O que comes e bebes");
      text.setAttribute("aria-label", r[1] + " " + T("– o que comes"));
      text.addEventListener("input", function () { update(r[0], "text", text.value); });
      var qty = el("input", "tmf-input");
      qty.type = "text"; qty.maxLength = 300; qty.value = m.qty || "";
      qty.placeholder = T("Quantidades (ex.: 2 fatias de pão, 1 iogurte)");
      qty.setAttribute("aria-label", r[1] + " " + T("– quantidades"));
      qty.addEventListener("input", function () { update(r[0], "qty", qty.value); });
      card.append(head, text, qty);
      wrap.append(card);
    });
    return wrap;
  }

  var SVGNS = "http://www.w3.org/2000/svg";
  function icon(paths) {
    var svg = document.createElementNS(SVGNS, "svg");
    svg.setAttribute("viewBox", "0 0 24 24"); svg.setAttribute("width", "18"); svg.setAttribute("height", "18");
    svg.setAttribute("fill", "none"); svg.setAttribute("stroke", "currentColor"); svg.setAttribute("stroke-width", "1.8");
    svg.setAttribute("stroke-linecap", "round"); svg.setAttribute("stroke-linejoin", "round"); svg.setAttribute("aria-hidden", "true");
    paths.forEach(function (d) { var p = document.createElementNS(SVGNS, "path"); p.setAttribute("d", d); svg.append(p); });
    return svg;
  }
  var ICON_SAVE = ["M3 12a9 9 0 1 0 3-6.7", "M3 4v5h5"];
  var ICON_LOCK = ["M6 11h12v9H6z", "M8.5 11V8a3.5 3.5 0 0 1 7 0v3"];
  var ICON_CHECK = ["M5 12.5l4.5 4.5L19 7.5"];
  var ICON_CLOCK = ["M12 3.5a8.5 8.5 0 1 1 0 17a8.5 8.5 0 1 1 0-17", "M12 7.5V12l3 2"];
  var ICON_BOOKMARK = ["M7 4h10v16l-5-3.5L7 20z"];

  function setMode(kind) { document.body.dataset.screen = kind; }
  function toast(text, badge) {
    var t = document.getElementById("tmf-toast");
    t.replaceChildren();
    if (badge) t.append(el("b", "", badge));
    t.append(el("span", "", text));
    t.hidden = false;
    t.classList.remove("is-out");
    clearTimeout(toast.timer);
    toast.timer = setTimeout(function () { t.classList.add("is-out"); setTimeout(function () { t.hidden = true; }, 300); }, 4500);
  }
  function icsFile(b) {
    var start = b.date.replace(/-/g, "") + "T" + b.start.replace(":", "") + "00";
    var lines = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//The Mile//Consulta//PT", "BEGIN:VEVENT",
      "UID:" + token.slice(0, 12) + "@themile.pt",
      "DTSTART;TZID=Europe/Lisbon:" + start,
      "DURATION:PT90M",
      "SUMMARY:" + b.service + " · The Mile",
      "LOCATION:" + (b.mode === "online" ? "Online" : ADDRESS.replace(/,/g, "\\,")),
      "DESCRIPTION:Com " + b.professional,
      "END:VEVENT", "END:VCALENDAR"];
    return new Blob([lines.join("\r\n")], {type: "text/calendar"});
  }

  // ---------- ecrãs ----------
  function bookingTop() {
    var b = data.booking;
    // Acompanhamento (30/12/2026): só o logótipo, sem «Anamnese» ao lado.
    if (acomp()) { topInfo.textContent = ""; return; }
    // Consulta (30/12/2026): ao lado do logótipo só o nome da consulta (sem «Formulário pré-consulta» nem data).
    topInfo.textContent = b && b.service ? b.service : "";
  }

  function renderWelcome() {
    setMode("welcome");
    app.replaceChildren();
    var hero = el("section", "tmf-hero tmf-welcome tmf-enter");
    var b = data.booking;
    if (b) hero.append(el("span", "tmf-pill", b.service + " · " + niceDate(b.date, b.start)));
    if (acomp()) { renderWelcomeFollowup(hero); return; }
    var h = el("h1", "", T("Olá") + (firstName() ? "," + firstName() : ""));
    var who = b && b.professional ? (LANG === "pt" ? "A " : "") + b.professional.split(" ")[0] : T("A tua nutricionista");
    var facts = el("ul", "tmf-facts");
    [[el("b", "", "15'"), T("Cerca de 15 minutos, em passos curtos")],
     [icon(ICON_SAVE), T("Guarda sozinho. Podes parar e voltar a este link")],
     [icon(ICON_LOCK), T("Só a equipa de nutrição vê as respostas")]].forEach(function (x) {
      var li = el("li"); var ic = el("span", "tmf-fact-icon"); ic.append(x[0]);
      li.append(ic, el("span", "", x[1])); facts.append(li);
    });
    var go = el("button", "tmf-btn tmf-btn-primary", T("Começar"));
    go.type = "button";
    go.addEventListener("click", function () { current = 0; renderStep(); window.scrollTo(0, 0); });
    var foot = el("div", "tmf-welcome-foot");
    foot.append(go, el("p", "", T("Não há respostas certas ou erradas. Responde como é hoje, não como gostavas que fosse.")));
    hero.append(h,
      el("p", "tmf-welcome-lead", T("Antes da consulta, precisamos de algumas informações sobre a tua saúde, o teu treino e a tua alimentação.") + " " + who + " " + T("vai lê-las para preparar a consulta e aproveitar melhor o tempo contigo.")),
      facts, foot);
    app.append(hero);
  }

  // Acompanhamento (29/12/2026, canvas aprovado): já falámos antes, por isso quase sem introdução.
  function acomp() { return data && data.kind === "acompanhamento"; }
  function renderWelcomeFollowup(hero) {
    var welcome = data.sex === "F" ? T("Bem-vinda") : T("Bem-vindo");
    var h = el("h1", "", welcome + (data.first_name ? ", " + data.first_name : ""));
    var facts = el("ul", "tmf-facts");
    [[icon(ICON_CLOCK), T("Cerca de 10 minutos")], [icon(ICON_BOOKMARK), T("Podes parar e continuar mais tarde")]].forEach(function (x) {
      var li = el("li"); var ic = el("span", "tmf-fact-icon"); ic.append(x[0]);
      li.append(ic, el("span", "", x[1])); facts.append(li);
    });
    var go = el("button", "tmf-btn tmf-btn-primary", T("Começar"));
    go.type = "button";
    go.addEventListener("click", function () { current = 0; renderStep(); window.scrollTo(0, 0); });
    var foot = el("div", "tmf-welcome-foot"); foot.append(go);
    hero.append(h, el("p", "tmf-welcome-lead", T("Preenche o seguinte formulário para conhecermos a tua rotina e os teus objetivos.")), facts, foot);
    app.append(hero);
  }

  function renderDone() {
    setMode("done");
    app.replaceChildren();
    var hero = el("section", "tmf-hero tmf-done tmf-enter");
    var mark = el("div", "tmf-done-mark"); mark.append(icon(ICON_CHECK));
    hero.append(mark);
    hero.append(el("h1", "", T("Obrigada") + (data.first_name ? ", " + data.first_name : "") + ". " + T("Está tudo pronto.")));
    var b = data.booking;
    var until = "";
    if (b) { var d = new Date(b.date + "T12:00:00"); until = " " + T("Até") + " " + (CAL[LANG] || CAL.pt).long[d.getDay()] + T(", dia ") + d.getDate() + "."; }
    hero.append(el("p", "tmf-done-lead", T("As tuas respostas ficaram guardadas.") + until));
    if (b) {
      var box = el("div", "tmf-booking");
      box.append(el("strong", "", T("A tua consulta")));
      var dl = el("dl");
      [[T("Quando"), niceDate(b.date, b.start)],
       [T("Onde"), b.mode === "online" ? T("Online (recebes o link por email)") : ADDRESS],
       [T("Com"), b.professional]].forEach(function (x) { dl.append(el("dt", "", x[0]), el("dd", "", x[1])); });
      box.append(dl);
      hero.append(box);
    }
    var tips = el("ol", "tmf-tips");
    var list = [T("Traz análises recentes e outros documentos que consideres importantes.")];
    if (acomp()) list = [];
    else if (!b || b.mode !== "online") list.unshift(T("Aconselhamos roupa confortável para a avaliação antropométrica completa (ex.: calções e/ou top desportivo). Se preferires, podes trocar de roupa nas nossas instalações."));
    list.forEach(function (t) { tips.append(el("li", "", t)); });
    if (list.length) hero.append(el("div", "tmf-done-title", T("Para o dia")), tips);
    var actions = el("div", "tmf-done-actions");
    if (b) {
      var cal = el("a", "tmf-btn tmf-btn-primary", T("Adicionar ao calendário"));
      cal.href = URL.createObjectURL(icsFile(b)); cal.download = "consulta-the-mile.ics";
      actions.append(cal);
    }
    var review = el("button", "tmf-btn tmf-btn-ghost", T("Rever as minhas respostas"));
    review.type = "button";
    review.addEventListener("click", function () { mode = "review"; current = data.steps.indexOf(screens()[0]); renderStep(); window.scrollTo(0, 0); });
    actions.append(review);
    hero.append(actions);
    app.append(hero);
  }

  function milestone(pos, total) {
    if (mode === "review") return;
    var left = total - pos - 1;
    var mins = Math.max(1, Math.round(left * SECONDS_PER_SCREEN / 60));
    var pct = pos / total;
    var name = firstName() ? "," + firstName() : "";
    if (pct >= 0.5 && !shownToasts.half) { shownToasts.half = true; toast(T("Já vais a meio") + name + ". " + T("Faltam cerca de") + " " + mins + " " + T("minutos."), "½"); }
    else if (pct >= 0.8 && !shownToasts.end) { shownToasts.end = true; toast(T("Falta pouco") + name + ". " + (T("Mais") ? T("Mais") + " " : "") + left + " " + T(left === 1 ? "passo." : "passos."), "¾"); }
  }
  function cheer(pos, total) {
    var left = total - pos - 1;
    var mins = Math.max(1, Math.round(left * SECONDS_PER_SCREEN / 60));
    var pct = (pos + 1) / total;
    var name = firstName() ? "," + firstName() : "";
    if (pos === total - 1) return T("Último passo!");
    if (pct >= 0.75) return T("Falta pouco") + name + ". " + T("Cerca de") + " " + mins + " " + T("min.");
    if (pct >= 0.5) return T("Já vais a meio") + name + ". " + T("Faltam cerca de") + " " + mins + " " + T("min.");
    if (pct >= 0.25) return T("Bom ritmo!") + " " + T("Faltam cerca de") + " " + mins + " " + T("min.");
    return T("Faltam cerca de") + " " + mins + " " + T("min.");
  }

  function renderStep() {
    var list = screens();
    if (list.indexOf(data.steps[current]) < 0) current = data.steps.indexOf(list[0]);
    var step = data.steps[current];
    var pos = list.indexOf(step);
    var gs = groups(), gpos = gs.indexOf(step.group);
    var keepFocus = document.activeElement && document.activeElement.id;
    var scrollY = window.scrollY;
    setMode("step");
    app.replaceChildren();
    var progress = el("div", "tmf-progress");
    // Barra por secções (29/12/2026): um segmento por secção, do tamanho dos seus ecrãs; a secção atual
    // enche-se ecrã a ecrã e a barra anima a partir de onde estava. Sem texto «Passo X de Y».
    progress.setAttribute("role", "progressbar");
    progress.setAttribute("aria-valuemin", "1");
    progress.setAttribute("aria-valuemax", String(list.length));
    progress.setAttribute("aria-valuenow", String(pos + 1));
    progress.setAttribute("aria-label", T("Passo") + " " + (pos + 1) + " " + T("de") + " " + list.length);
    var track = el("div", "tmf-progress-segs");
    gs.forEach(function (g, i) {
      var inG = list.filter(function (s) { return s.group === g; });
      var seg = el("span", "tmf-seg" + (i < gpos ? " is-done" : i === gpos ? " is-current" : ""));
      seg.style.setProperty("flex", inG.length + " 1 0");
      var fillSeg = el("i");
      var target = i < gpos ? 100 : i === gpos ? Math.round((inG.indexOf(step) + 1) / inG.length * 100) : 0;
      var was = progressFrom && progressFrom.group === g ? progressFrom.pct : null;
      var from = i < gpos ? (was === null ? 100 : was) : i === gpos ? (was === null ? 0 : was) : 0;
      fillSeg.style.setProperty("width", from + "%");
      fillSeg.dataset.to = target;
      seg.append(fillSeg); track.append(seg);
    });
    var mini = el("span", "tmf-save-mini"); mini.id = "tmf-save-mini"; mini.setAttribute("aria-hidden", "true");
    var row = el("div", "tmf-progress-row"); row.append(track, mini);
    progress.append(row);
    var inCur = list.filter(function (s) { return s.group === step.group; });
    progressFrom = {group: step.group, pct: Math.round((inCur.indexOf(step) + 1) / inCur.length * 100)};
    requestAnimationFrame(function () { requestAnimationFrame(function () {
      track.querySelectorAll("i").forEach(function (f) { f.style.setProperty("width", f.dataset.to + "%"); });
    }); });

    var layout = el("div", "tmf-layout");
    var nav = el("nav", "tmf-steps");
    nav.setAttribute("aria-label", T("Secções"));
    gs.forEach(function (g, i) {
      var first = list.filter(function (s) { return s.group === g; })[0];
      var done = i < gpos || mode === "review";
      var b = el("button", "tmf-step-link" + (i === gpos ? " is-current" : done ? " is-done" : ""),
        (i < gpos ? "✓ " : "") + g);
      b.type = "button";
      if (i === gpos) b.setAttribute("aria-current", "step");
      b.addEventListener("click", function () { if (i <= gpos || mode === "review") go(data.steps.indexOf(first)); });
      nav.append(b);
    });
    var main = el("main", "tmf-main");
    var card = el("section", "tmf-card" + (lastRendered !== current ? " tmf-enter" : ""));
    lastRendered = current;
    var head = el("div");
    head.append(el("h1", "", step.group));
    card.append(head);
    // Frequência alimentar em 3 ecrãs: um traço por parte, preenchidos até à atual (29/12/2026).
    function isFreq(x) { return x.fields.some(function (f) { return f.id === "frequency"; }); }
    var same = isFreq(step) ? list.filter(isFreq) : [];
    if (same.length > 1) {
      var dashes = el("div", "tmf-freq-dashes");
      var here = same.indexOf(step);
      dashes.setAttribute("aria-label", (here + 1) + " / " + same.length);
      same.forEach(function (x, k) { dashes.append(el("i", k <= here ? "is-on" : "")); });
      card.append(dashes);
    }
    if (mode === "review") card.append(el("div", "tmf-banner", T("Já enviaste este formulário. As alterações que fizeres ficam guardadas e a equipa vê a versão mais recente.")));
    var pair = null;
    step.fields.filter(visible).forEach(function (f) {
      var node = fieldNode(f);
      if (f.id === "height_cm" || f.id === "weight_kg") {
        if (!pair) {
          pair = el("div", "tmf-pair"); card.append(pair);
        }
        pair.append(node);
      } else card.append(node);
    });
    var bar2 = el("div", "tmf-nav");
    var back = el("button", "tmf-btn tmf-btn-ghost", T("Anterior"));
    back.type = "button"; back.disabled = pos === 0;
    back.addEventListener("click", function () { go(data.steps.indexOf(list[pos - 1])); });
    var last = pos === list.length - 1;
    var next = el("button", "tmf-btn tmf-btn-primary" + (last ? " tmf-btn-send" : ""), last ? (mode === "review" ? T("Guardar alterações") : T("Enviar")) : T("Seguinte"));
    next.type = "button";
    next.id = "tmf-next";
    next.addEventListener("click", function () { advance(step, last, next); });
    function arrow(d) {
      var sp = el("span", "tmf-btn-arrow"); sp.setAttribute("aria-hidden", "true");
      sp.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="' + (d < 0 ? "m14 7-5 5 5 5" : "m10 7 5 5-5 5") + '"/></svg>';
      return sp;
    }
    back.prepend(arrow(-1));
    if (!last) next.append(arrow(1));
    bar2.append(back, next);
    // Anterior/Seguinte fora do cartão, no fundo da página (29/12/2026).
    main.append(progress, card, bar2);
    layout.append(nav, main);
    app.append(layout);

    window.scrollTo(0, scrollY);
    if (scrollTarget) { var t = scrollTarget; scrollTarget = null; flowTo(t); }
    else if (keepFocus && document.getElementById(keepFocus)) document.getElementById(keepFocus).focus({preventScroll: true});
  }

  // Depois de responder, leva suavemente à pergunta (ou ao alimento) seguinte.
  function flowTo(from) {
    var target = null;
    if (from.indexOf("freq:") === 0) {
      var rows = Array.prototype.slice.call(app.querySelectorAll(".tmf-freq-row"));
      var i = rows.findIndex(function (r) { return r.dataset.row === from.slice(5); });
      target = rows.slice(i + 1).filter(function (r) { return !r.classList.contains("is-done"); })[0];
    } else {
      var fields = Array.prototype.slice.call(app.querySelectorAll(".tmf-field"));
      var k = fields.findIndex(function (b) { return b.dataset.field === from; });
      target = fields.slice(k + 1).filter(function (b) { return !b.classList.contains("is-answered"); })[0];
    }
    if (!target) target = document.getElementById("tmf-next");
    if (!target) return;
    var rect = target.getBoundingClientRect();
    if (rect.bottom > window.innerHeight - 40 || rect.top < 60) {
      window.scrollTo({top: window.scrollY + rect.top - window.innerHeight * 0.3, behavior: "smooth"});
    }
  }

  function advance(step, last, button) {
    if (!validate(step)) { renderStep(); focusError(); return; }
    var list = screens(), pos = list.indexOf(step);
    if (last) submit(button); else go(data.steps.indexOf(list[pos + 1]));
  }

  function go(index) {
    current = index;
    saveNow();
    window.scrollTo(0, 0);
    renderStep();
    var list = screens();
    milestone(list.indexOf(data.steps[current]), list.length);
  }

  function validate(step) {
    var ok = true;
    step.fields.filter(visible).forEach(function (f) {
      if (errors[f.id] === true) ok = false;
      else if (f.required && empty(answers[f.id])) { errors[f.id] = "required"; ok = false; }
      else if (f.required && f.type === "freq" && f.rows.some(function (r) { return !(answers[f.id] || {})[r[0]]; })) {
        errors[f.id] = "required"; ok = false;
      }
    });
    return ok;
  }
  function focusError() {
    var bad = app.querySelector(".tmf-freq-row.is-missing, .tmf-field.is-invalid");
    if (bad) { bad.scrollIntoView({block: "center", behavior: "smooth"}); var i = bad.querySelector("input,textarea,button"); if (i) i.focus({preventScroll: true}); }
  }

  function submit(button) {
    var list = screens();
    for (var i = 0; i < list.length; i++) {
      if (!validate(list[i])) { current = data.steps.indexOf(list[i]); renderStep(); focusError(); return; }
    }
    button.disabled = true;
    setSave(T("A enviar…"));
    clearTimeout(saveTimer);
    api("enviar", {answers: prune(), step: current, lang: LANG}).then(function (r) {
      if (r.ok) { data.status = "submitted"; mode = "fill"; renderDone(); window.scrollTo(0, 0); return; }
      button.disabled = false;
      setSave(T("Não foi possível enviar. Tenta de novo."), true);
    }, function () {
      button.disabled = false;
      setSave(T("Sem ligação. Tenta de novo."), true);
    });
  }

  // Enter num campo curto passa ao passo seguinte.
  app.addEventListener("keydown", function (e) {
    if (e.key !== "Enter" || e.target.tagName !== "INPUT" || e.target.type === "checkbox") return;
    e.preventDefault();
    var n = document.getElementById("tmf-next");
    if (n) n.click();
  });

  function fail(text) {
    app.replaceChildren();
    var hero = el("section", "tmf-hero");
    hero.append(el("h1", "", T("Este link não está disponível.")),
      el("p", "", text || T("Pode ter expirado ou estar incompleto. Responde à mensagem em que recebeste o link e enviamos-te um novo.")));
    app.append(hero);
  }

  // ---------- língua (29/12/2026): lista com bandeiras, sempre visível no topo ----------
  var FLAGS = {
    pt: [["rect", {width: "12", height: "20", fill: "#046a38"}], ["rect", {x: "12", width: "18", height: "20", fill: "#da291c"}], ["circle", {cx: "12", cy: "10", r: "4", fill: "#ffe900"}]],
    en: [["rect", {width: "30", height: "20", fill: "#012169"}], ["path", {d: "M0 0L30 20M30 0L0 20", stroke: "#fff", "stroke-width": "4"}],
         ["path", {d: "M0 0L30 20M30 0L0 20", stroke: "#c8102e", "stroke-width": "1.6"}], ["path", {d: "M15 0V20M0 10H30", stroke: "#fff", "stroke-width": "6"}],
         ["path", {d: "M15 0V20M0 10H30", stroke: "#c8102e", "stroke-width": "3.4"}]],
    es: [["rect", {width: "30", height: "20", fill: "#aa151b"}], ["rect", {y: "5", width: "30", height: "10", fill: "#f1bf00"}]]
  };
  var LANG_NAMES = [["pt", "Português"], ["en", "English"], ["es", "Español"]];
  function flag(code) {
    var svg = document.createElementNS(SVGNS, "svg");
    svg.setAttribute("viewBox", "0 0 30 20"); svg.setAttribute("class", "tmf-flag"); svg.setAttribute("aria-hidden", "true");
    FLAGS[code].forEach(function (x) { var n = document.createElementNS(SVGNS, x[0]); Object.keys(x[1]).forEach(function (k) { n.setAttribute(k, x[1][k]); }); svg.append(n); });
    return svg;
  }
  function languagePicker() {
    var top = document.querySelector(".tmf-top");
    if (!top) return;
    // Seta igual às do backoffice (tm-chevron-down), embutida porque o formulário vive no domínio da loja.
    function chevron() {
      var sp = el("span", "tmf-lang-caret");
      sp.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="m7 10 5 5 5-5"/></svg>';
      return sp;
    }
    var old = document.getElementById("tmf-lang"); if (old) old.remove();
    var wrap = el("div", "tmf-lang"); wrap.id = "tmf-lang";
    var btn = el("button", "tmf-lang-btn"); btn.type = "button";
    btn.setAttribute("aria-haspopup", "listbox"); btn.setAttribute("aria-expanded", "false"); btn.setAttribute("aria-label", T("Língua"));
    btn.append(flag(LANG), el("span", "", LANG.toUpperCase()), chevron());
    var list = el("div", "tmf-lang-list"); list.setAttribute("role", "listbox"); list.hidden = true;
    LANG_NAMES.forEach(function (x) {
      var o = el("button", "tmf-lang-item" + (x[0] === LANG ? " is-current" : "")); o.type = "button";
      o.setAttribute("role", "option"); o.setAttribute("aria-selected", String(x[0] === LANG)); o.lang = x[0];
      o.append(flag(x[0]), el("span", "", x[1]));
      if (x[0] === LANG) o.append(el("span", "tmf-lang-check", "✓"));
      o.addEventListener("click", function () { close(); if (x[0] !== LANG) changeLanguage(x[0]); });
      list.append(o);
    });
    function close() { list.hidden = true; btn.setAttribute("aria-expanded", "false"); document.removeEventListener("click", outside, true); }
    function outside(e) { if (!wrap.contains(e.target)) close(); }
    btn.addEventListener("click", function () {
      var open = list.hidden; list.hidden = !open; btn.setAttribute("aria-expanded", String(open));
      if (open) document.addEventListener("click", outside, true); else close();
    });
    wrap.addEventListener("keydown", function (e) { if (e.key === "Escape") { close(); btn.focus(); } });
    wrap.append(btn, list);
    top.append(wrap);
  }
  function changeLanguage(code) {
    LANG = code;
    document.documentElement.lang = code === "pt" ? "pt-PT" : code;
    document.title = T("Formulário The Mile");
    var screen = document.body.dataset.screen;
    api("guardar", {answers: prune(), step: current, lang: LANG}).then(function () { return api("dados"); }).then(function (r) {
      if (r && r.ok) data.steps = r.body.steps;
      languagePicker(); bookingTop();
      if (screen === "welcome") renderWelcome();
      else if (screen === "done") renderDone();
      else if (screen === "step") renderStep();
    });
  }

  if (!token) { fail(); return; }
  api("dados").then(function (r) {
    if (!r.ok) { fail(r.status === 404 ? null : T("Não foi possível abrir o formulário. Tenta de novo daqui a pouco.")); return; }
    data = r.body;
    LANG = UI[data.lang] || data.lang === "pt" ? data.lang : "pt";
    document.documentElement.lang = LANG === "pt" ? "pt-PT" : LANG;
    document.title = T("Formulário The Mile");
    languagePicker();
    answers = data.answers || {};
    current = Math.min(data.step || 0, data.steps.length - 1);
    bookingTop();
    if (data.status === "submitted") renderDone();
    else if (Object.keys(answers).length === 0) renderWelcome();
    else renderStep();
  }, function () { fail(T("Sem ligação à internet. Tenta de novo.")); });
})();
