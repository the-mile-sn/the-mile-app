const test=require("node:test"),assert=require("node:assert/strict"),fs=require("node:fs");
const js=fs.readFileSync("static/admin-assessments.js","utf8");
const consult=fs.readFileSync("static/admin-consultations.js","utf8");
const app=fs.readFileSync("app.py","utf8");
test("Avaliações writes only direct measurements and always reads calculated results",()=>{
 assert.match(js,/api\("\/preview", "POST", \{person: key, measures: m, equation, assessed_on: assessedOn\}\)/);
 assert.doesNotMatch(js,/fat_pct\s*:/,"results are never sent from the browser");
 assert.match(js,/publish\.disabled = FIELDS\.skinfolds\.some/);
});
test("equations that do not apply are shown locked, with the reason",()=>{
 assert.match(js,/o\.disabled = !e\.available/);
 assert.match(consult,/o\.disabled = e\.available === false/);
});
test("skin fold colours come from the person's cutoffs, only when switched on for that person",()=>{
 assert.match(js,/p\.skinfold_colors \? skinfoldCategory\(sum, p\.cutoffs\) : null/);
 assert.match(js,/"\/person\/cutoffs\?key="/);
});
test("new static files are served by the admin site",()=>{
 for(const f of ["admin-assessments.js","admin-assessments.css","admin-body-figures.js","admin-body-figures.css"])assert.ok(app.includes("'/"+f+"': '"+f+"'"),f);
});
test("Evolução keeps the chart approved on 02/12 (series, mean, expand, stacked dates, equal spacing)",()=>{
 assert.match(js,/const PRIMARY = \["weight", "sum_8", "body_fat", "muscle_index"\]/);
 assert.match(js,/tm-assessment-series-v1/);
 assert.match(js,/"Média"/);assert.match(js,/Expandir gráfico/);
 assert.match(js,/left \+ edgeGap \+ \(right - left - 2 \* edgeGap\) \* i \/ \(rows\.length - 1\)/);
 assert.match(js,/\["Jan", "Fev", "Mar", "Abr", "Mai", "Jun", "Jul", "Ago", "Set", "Out", "Nov", "Dez"\]/);
 assert.match(js,/s\.key === "sum_8" && p\.skinfold_colors \? \(\(skinfoldCategory\(v, p\.cutoffs\)/);
});
