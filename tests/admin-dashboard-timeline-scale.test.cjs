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

test('hidden initial layout cannot save midnight and anchors once visible',()=>{
 const frame=[],observers=[];
 const source=js.slice(js.indexOf(' function visibleTimeline(view){'),js.indexOf(' function placeColumns('));
 const ctx=vm.createContext({
  timelineDay:'today',timelineTop:null,day:'today',timelineView:null,
  requestAnimationFrame:fn=>frame.push(fn),
  ResizeObserver:class{constructor(fn){this.fn=fn;observers.push(this);}observe(){}disconnect(){this.disconnected=true;}}
 });
 vm.runInContext(source,ctx);
 const view={viewport:{isConnected:true,clientHeight:0,clientWidth:0,scrollHeight:0,scrollTop:0},ppm:1.05,positioned:false};
 ctx.timelineView=view;
 ctx.positionTimeline(view,840);
 frame.shift()();
 ctx.rememberTimeline();
 assert.equal(ctx.timelineTop,null);
 assert.equal(view.positioned,false);
 Object.assign(view.viewport,{clientHeight:490,clientWidth:300,scrollHeight:1512});
 observers[0].fn();
 assert.equal(view.viewport.scrollTop,882);
 assert.equal(view.positioned,true);
 assert.equal(observers[0].disconnected,true);
 view.viewport.scrollTop=0;
 ctx.rememberTimeline();
 assert.equal(ctx.timelineTop,0,'intentional navigation to midnight still preserved');
 ctx.resetTimelinePosition();
 ctx.rememberTimeline();
 assert.equal(ctx.timelineTop,null,'reentry must use current hour, not previous scroll');
});
test('dashboard entry resets position, while scope refresh preserves it',()=>{
 assert.match(js,/if\(!preserveDay\)\{resetTimelinePosition\(\);day=today\(\);\}/);
 // 19/12/2026: com marcações, abre na primeira hora que interessa; sem marcações, centrado na hora atual.
 assert.match(js,/const initialMinute=emptyGrid\?\(day===today\(\)\?Math\.max\(0,lisbonMinutes\(\)-emptyHeight\/2\/ppm\(\)\):9\*60\):\s*fitFrom;/);
});
