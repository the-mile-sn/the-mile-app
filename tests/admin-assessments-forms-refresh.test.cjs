const test=require("node:test"),assert=require("node:assert/strict"),fs=require("node:fs");
const html=fs.readFileSync("static/admin-microcycles.html","utf8");
const js=fs.readFileSync("static/admin-microcycles.js","utf8");
const dashboard=fs.readFileSync("static/admin-dashboard.js","utf8");
const css=fs.readFileSync("static/admin-microcycles.css","utf8");
test("Avaliações is one common page, mounted by its own module",()=>{
 assert.match(html,/<section id="tm-assessments-page" class="tm-clinical-page" hidden aria-label="Avaliações de jogadores e clientes">/);
 assert.match(html,/admin-body-figures\.js\?v=\d+/);assert.match(html,/admin-assessments\.js\?v=\d+/);
 for(const id of ["assessments-admin-panel","assessment-review-form","assessment-excel","tm-assessment-registry"])assert.equal(html.split('id="'+id+'"').length-1,0,id+" (old editor) must be gone");
 assert.doesNotMatch(js,/loadAssessmentsAdmin|refreshAssessmentRegistry|\/api\/v2\/athletes\/"\+encodeURIComponent\(athleteId\)\+"\/assessments/);
 assert.match(dashboard,/window\.TmAssessments\.open\(aid\?\{athleteId:aid\}:\{\}\)/);
});
test("post match matrix preserves unanswered values and existing record operations",()=>{
 assert.match(js,/tm-postmatch-matrix/);
 assert.match(js,/Não preenchido/);
 assert.match(js,/deleteMonitoringGame\(record\.match_id,record\.match_date\)/);
 assert.match(js,/deleteMonitoringWeight\(record\.weigh_date\)/);
 assert.match(js,/monitoring-game-cancel/);
});
test("clinical account endpoints stay intact",()=>{
 for(const key of ["admin-account-panel","profile-monitoring","monitoring-game-form","monitoring-weight-form"])assert.equal(html.split('id="'+key+'"').length-1,1);
});
