const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const read=name=>fs.readFileSync('static/'+name,'utf8');
test('notification selectors reuse shared select and preserve original field IDs',()=>{
 const html=read('admin-microcycles.html');
 const js=read('tm-select.js');
 const modal=html.match(/<dialog id="tm-notify-preview-dialog"[\s\S]*?<\/dialog>/)[0];
 for(const id of ['tm-notify-preview-kind','tm-notify-history-recipient','tm-notify-menu-change']){
  assert.match(modal,new RegExp('<select id="'+id+'"'));
  assert.ok(js.includes("'"+id+"'"));
 }
 assert.ok(js.includes("'tm-notify-template-kind'"));
 assert.match(js,/select\.dispatchEvent\(new Event\('change',\{bubbles:true\}\)\)/);
});
test('grouped menu rows preserve one selection per recipient, request version and direct send',()=>{
 const js=read('admin-notifications-preview.js');
 assert.match(js,/menuGroups\.get\(item\.recipient_id\)/);
 assert.match(js,/selected\.set\(item\.recipient_id,item\)/);
 assert.match(js,/other\.dataset\.recipientId===item\.recipient_id/);
 assert.match(js,/version:item\.version\?\?null/);
 assert.match(js,/public_copy_confirmed:type!=="custom"/);
 assert.doesNotMatch(js,/publicCopy\.checked|Confirmar envio|details\.append\(preview\)/);
 assert.match(js,/body:JSON\.stringify\(pendingSend\)/);
 assert.match(js,/if\(!pendingSend\)/);
 assert.match(js,/request_id:requestId,confirmation:data\.confirmation/);
 assert.match(js,/tmRefreshAdminSelect\?\.\(selector\)/);
});
test('styles remain scoped and preserve approved pill geometry',()=>{
 const css=read('admin-notifications-preview.css');
 assert.match(css,/#tm-notify-preview-dialog #tm-notify-preview-list \.tm-notify-pill\{/);
 assert.match(css,/min-height:26px;height:26px;padding:0 9px;border-radius:999px/);
 assert.match(css,/font:400 11px\/1/);
 assert.match(css,/var\(--pill-ink\) 7%,transparent/);
 assert.match(css,/var\(--pill-ink\) 12%,transparent/);
 assert.match(css,/\.tm-select-trigger:focus-visible/);
});

test('direct send label and solid selection circles',()=>{
 const html=read('admin-microcycles.html'),css=read('admin-notifications-preview.css');
 assert.match(html,/id="tm-notify-prepare" disabled>Enviar<\/button>/);
 assert.match(css,/input\[type="checkbox"\]:checked::after\{content:none\}/);
});
