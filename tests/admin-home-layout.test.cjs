const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const read=p=>fs.readFileSync(p,'utf8');
const html=read('static/admin-microcycles.html'),js=read('static/admin-dashboard.js'),chat=read('static/admin-chat-v2.js'),work=read('static/admin-work.js'),notify=read('static/admin-notifications-preview.js');
test('home shortcuts open existing gated services and messages use Chef mail icon',()=>{
 assert.match(html,/id="tm-db-chat-open"[^>]*hidden/);
 assert.doesNotMatch(html,/id="tm-db-notify-open"/);
 assert.match(html,/id="tm-notify-preview-card"[^>]*hidden/);
 assert.match(chat,/trigger.hidden=false/);
 assert.match(chat,/badge.hidden=count===0/);
 assert.match(chat,/card.showModal\(\)/);
 assert.match(notify,/card.hidden=data.enabled!==true/);
 assert.match(notify,/open.addEventListener\("click"/);
 assert.match(html,/M2 6L8\.91302 9\.91697/);
});
test('calendar is a local month picker and tasks use existing editor',()=>{
 assert.match(html,/<button type="button" id="tm-db-miniagenda-open"/);
 assert.match(js,/monthDialog.showModal\(\)/);
 assert.match(js,/chooseDay\(iso\)/);
 assert.doesNotMatch(js,/miniagenda-open"\)\.href=/);
 assert.match(html,/<section class="tm-db-today-tasks"/);
 assert.match(html,/data-work-quick="task"/);
 assert.match(work,/data-work-quick=task.*openTask\(\)/);
});
test('shared scope remains applied to dashboard matrix and form submissions',()=>{
 assert.match(js,/dashboard\?week=.*scope=.*tmDashboardClientScope/);
 assert.match(js,/cache=res;renderTable\(res\);paintEvents\(res\)/);
 assert.match(read('dashboard_v2.py'),/if athlete_ids is not None:/);
 assert.match(read('dashboard_v2.py'),/recent_scope=.*a.id IN/);
});

test('mobile zoom uses pinch only and desktop controls remain available',()=>{
 const css=read('static/admin-surface-palette.css');
 assert.match(css,/@media\(max-width:650px\)\{\s*#tm-dashboard \.tm-db-tl-viewport\{[^}]+\}\s*#tm-dashboard \.tm-db-tl-scale\{display:none!important\}/);
 assert.match(js,/bindTimelinePinch\(view\)/);
 assert.match(js,/minus.addEventListener\("click"/);
 assert.match(js,/plus.addEventListener\("click"/);
});
