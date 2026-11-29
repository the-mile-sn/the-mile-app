const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const js=fs.readFileSync('static/admin-dashboard.js','utf8');
const css=fs.readFileSync('static/admin-surface-palette.css','utf8');
const source=js.slice(js.indexOf(' function placeColumns(items,pixelsPerMinute){'),js.indexOf(' function applyTimelineScale('));
const pack=vm.runInNewContext(source+'\nplaceColumns');
test('staggered overlap groups never place cards on top of each other',()=>{
 const items=[{start:900,end:960},{start:930,end:990},{start:960,end:1020},{start:960,end:1020},{start:1080,end:1140}];
 pack(items,1.05);
 assert.deepEqual(items.map(x=>x.cols),[3,3,3,3,1]);
 assert.deepEqual(items.map(x=>x.col),[0,1,0,2,0]);
});
test('very short displayed events reserve enough space at condensed scale',()=>{
 const items=[{start:600,end:605},{start:606,end:611}];
 pack(items,.63);
 assert.equal(items[0].cols,2);
 assert.equal(items[1].col,1);
});
test('full civil day and bounded viewport remain accessible',()=>{
 assert.match(js,/const first=0,last=24\*60/);
 assert.match(js,/m<=last/);
 assert.match(js,/viewport\.tabIndex=0/);
 assert.match(js,/touchmove/);
 assert.match(js,/tm-admin-timeline-scale/);
 assert.match(css,/\.tm-db-tl-viewport\{\s*max-height:min\(540px,60dvh\)/);
});
