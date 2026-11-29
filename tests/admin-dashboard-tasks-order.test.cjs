const test=require("node:test");
const assert=require("node:assert/strict");
const fs=require("node:fs");
const html=fs.readFileSync("static/admin-microcycles.html","utf8");
const css=fs.readFileSync("static/admin-work.css","utf8");
const layout=fs.readFileSync("static/admin-microcycles.css","utf8");

const dashboard=html.slice(html.indexOf('<section id="tm-dashboard"'),html.indexOf('<section class="tm-db-panel"><div class="tm-db-heading tm-db-week-heading"'));
const side=dashboard.slice(dashboard.indexOf('<div class="tm-db-today-side">'));
test("Today contains a task disclosure; forms remain in the right column and chat in its own dialog",()=>{
 const main=dashboard.slice(dashboard.indexOf('<div class="tm-db-today-main"'),dashboard.indexOf('<div class="tm-db-today-side">'));
 assert.match(main,/<details class="tm-db-today-tasks tm-db-tasks-inline">/);
 assert.match(side,/<section class="tm-db-today-recent"/);
 assert.doesNotMatch(side,/<section class="tm-db-today-tasks"/);
 assert.match(dashboard,/<dialog id="tm-db-chat-drawer"/);
 assert.match(layout,/#tm-dashboard \.tm-db-today-side\{\s*display:flex;flex-direction:column/);
});
test("New task is available in Today quick actions and Ver todas remains in the disclosure",()=>{
 const tasks=dashboard.slice(dashboard.indexOf('<details class="tm-db-today-tasks'),dashboard.indexOf('</details>'));
 assert.match(dashboard,/data-work-quick="task"/);
 assert.match(tasks,/<summary class="tm-db-tasks-summary"/);
 assert.match(tasks,/id="tm-db-task-pending-count"/);
 assert.match(tasks,/id="tm-db-tasks-list"/);
 assert.match(tasks,/id="tm-db-tasks-open"[^>]*>Ver todas<\/button>/);
 assert.ok(tasks.indexOf('id="tm-db-tasks-open"')>tasks.indexOf('id="tm-db-tasks-list"'));
 assert.match(css,/#tm-dashboard \.tm-db-tasks-footer\{[\s\S]*?justify-content:flex-end/);
});
test("no duplicate IDs, no altered functionality, no forced card height",()=>{
 for(const id of ["tm-db-tasks-add","tm-db-tasks-open","tm-db-tasks-list","tm-db-recent","tm-db-miniagenda"]){
  const matches=[...html.matchAll(new RegExp('id="'+id+'"','g'))];
  assert.equal(matches.length,1,id+" must appear once");
 }
 assert.match(html,/admin-work\.css\?v=7/);
 assert.match(html,/admin-work\.js\?v=8/);
 assert.doesNotMatch(css,/#tm-dashboard \.tm-db-today-tasks\{[^}]*min-height/);
});


test("all four Today subcards retain matching inner padding and aligned title tops",()=>{
 assert.match(layout,/#tm-dashboard \.tm-db-today-main,\s*#tm-dashboard \.tm-db-today-recent,\s*#tm-dashboard \.tm-db-today-chat\{[\s\S]*?padding:19px 17px/);
 assert.match(css,/#tm-dashboard \.tm-db-today-tasks\{[\s\S]*?padding:19px 17px/);
 assert.match(layout,/#tm-dashboard \.tm-db-today-chat\{padding:14px;margin:0\}/);
 assert.match(css,/#tm-dashboard \.tm-db-today-tasks\{padding:14px\}/);
 assert.match(layout,/#tm-dashboard \.tm-db-miniagenda-toolbar h3\{\s*margin:0;align-self:flex-start/);
 assert.match(css,/#tm-dashboard \.tm-db-tasks-header h3\{margin:0;align-self:flex-start/);
 assert.match(html,/admin-microcycles\.css\?v=214/);
 assert.match(html,/admin-work\.css\?v=7/);
});
