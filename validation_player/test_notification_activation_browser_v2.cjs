'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const path=require('node:path');
const source=fs.readFileSync(path.join(__dirname,'static/notification-activation-v2.js'),'utf8');
class Element{
 constructor(tag){this.tagName=tag;this.children=[];this.className='';this.attributes={};this.isConnected=true;this.hidden=false;this.textContent='';this.events={};this.offsetHeight=360;this.scrollTop=0;this.style={setProperty(){},removeProperty(){}};this.classList={add(){},remove(){}};}
 addEventListener(name,fn){this.events[name]=fn;}
 showModal(){this.open=true;}
 close(){this.open=false;}
 focus(){}
 append(...children){for(const child of children){child.parent=this;this.children.push(child);}}
 prepend(child){child.parent=this;this.children.unshift(child);}
 replaceChildren(){this.children=[];}
 remove(){this.isConnected=false;if(this.parent)this.parent.children=this.parent.children.filter(x=>x!==this);}
 setAttribute(k,v){this.attributes[k]=String(v);}
 querySelectorAll(selector){const result=[];for(const c of this.children){if(selector==='button'&&c.tagName==='button'||selector.startsWith('.')&&c.className.split(' ').includes(selector.slice(1)))result.push(c);result.push(...c.querySelectorAll(selector));}return result;}
 querySelector(selector){return this.querySelectorAll(selector)[0]||null;}
}
async function setup({missing=false,matching=false,active=true,prompted=true,promptEligible=true,audience,permission='granted'}={}){
 const next=Uint8Array.of(4,1,2),previous=Uint8Array.of(4,3,4);
 const body=new Element('body'),panel=new Element('section');
 const calls=[];let unsubscribe=0,subscribe=0;
 let subscription=missing?null:{options:{applicationServerKey:(matching?next:previous).buffer},
  async unsubscribe(){unsubscribe++;subscription=null;return true;},toJSON(){return {endpoint:'synthetic-old'};}};
 const pushManager={
  async getSubscription(){return subscription;},
  async subscribe(options){subscribe++;assert.deepEqual(Array.from(options.applicationServerKey),Array.from(next));subscription={options:{applicationServerKey:next.buffer},toJSON(){return {endpoint:'synthetic-new'};}};return subscription;}
 };
 const window={PushManager:function(){},scrollTo(){}};
 const events={};let server={active,prompted,promptEligible},reads=0;
 const document={createElement:t=>new Element(t),body,documentElement:new Element('html'),hidden:false,addEventListener:(name,fn)=>{events[name]=fn;}};
 const ctx={window,Notification:{permission},navigator:{serviceWorker:{async getRegistration(){return {active:true,pushManager};}}},
  document,localStorage:{getItem:()=> 'a'.repeat(32)},
  atob,Uint8Array,Array};
 vm.runInNewContext(source,ctx);
 const controller=window.tmNotificationActivation;
 await controller.start({audience,active:()=>true,language:()=>'en',request:async(url,method,data)=>{
  if(method==='GET'){reads++;return {...server,publicKey:Buffer.from(next).toString('base64url')};}
  calls.push(data);
  server={active:data.action==='activate',prompted:true};return server;
 }});
 await controller.mount(panel);
 return {calls,counts:()=>({unsubscribe,subscribe}),button:()=>panel.querySelector('.tm-notification-switch'),
  dialog:()=>body.querySelector('.tm-notification-activation-dialog'),reads:()=>reads,
  setServer:v=>{server={...server,...v};},visibility:async hidden=>{document.hidden=hidden;await events.visibilitychange();},
  mount:()=>controller.mount(panel),reset:()=>controller.reset()};
}
test('existing compatible subscription stays enabled without writing or subscribing',async()=>{
 const t=await setup({matching:true});
 assert.equal(t.button().attributes['aria-checked'],'true');
 assert.deepEqual(t.counts(),{unsubscribe:0,subscribe:0});
 assert.deepEqual(t.calls,[]);
});
test('old key requires two explicit activations before replacement',async()=>{
 const t=await setup();
 assert.equal(t.button().attributes['aria-checked'],'false');
 assert.deepEqual(t.counts(),{unsubscribe:0,subscribe:0});
 await t.button().onclick();
 assert.deepEqual(t.counts(),{unsubscribe:0,subscribe:0});
 assert.deepEqual(t.calls,[]);
 await t.button().onclick();
 assert.deepEqual(t.counts(),{unsubscribe:1,subscribe:1});
 assert.equal(t.calls.length,1);
 assert.equal(t.calls[0].action,'activate');
 assert.equal(t.button().attributes['aria-checked'],'true');
});
test('missing browser subscription can be recovered by one explicit activation',async()=>{
 const t=await setup({missing:true});
 assert.equal(t.button().attributes['aria-checked'],'false');
 assert.deepEqual(t.calls,[]);
 await t.button().onclick();
 assert.deepEqual(t.counts(),{unsubscribe:0,subscribe:1});
 assert.equal(t.calls[0].action,'activate');
});
test('turning off compatible push does not unsubscribe browser or touch legacy',async()=>{
 const t=await setup({matching:true});
 await t.button().onclick();
 assert.equal(t.calls[0].action,'deactivate');
 assert.deepEqual(t.counts(),{unsubscribe:0,subscribe:0});
 assert.equal(t.button().attributes['aria-checked'],'false');
});

test('X only closes temporarily and rearms after an actual background-return cycle',async()=>{
 const t=await setup({active:false,prompted:false,missing:true});
 assert.ok(t.dialog());
 t.dialog().querySelector('.tm-notification-sheet-close').onclick();
 assert.equal(t.dialog(),null);
 await t.mount();await t.visibility(false);
 assert.equal(t.dialog(),null);assert.equal(t.reads(),1);
 await t.visibility(true);assert.equal(t.dialog(),null);
 await t.visibility(false);assert.ok(t.dialog());assert.equal(t.reads(),2);
 await t.visibility(false);assert.equal(t.reads(),2);
 assert.deepEqual(t.calls,[]);assert.deepEqual(t.counts(),{unsubscribe:0,subscribe:0});
});
test('a durable answer on another device blocks the invitation on resume',async()=>{
 const t=await setup({active:false,prompted:false,missing:true});
 t.dialog().querySelector('.tm-notification-sheet-close').onclick();
 t.setServer({active:false,prompted:true});
 await t.visibility(true);await t.visibility(false);
 assert.equal(t.dialog(),null);assert.deepEqual(t.calls,[]);
});
test('previously acknowledged players never see the invitation',async()=>{
 const t=await setup({active:false,prompted:true,missing:true});
 await t.visibility(true);await t.visibility(false);
 assert.equal(t.dialog(),null);assert.deepEqual(t.calls,[]);
});
test('Not now still acknowledges once, even after X and return',async()=>{
 const t=await setup({active:false,prompted:false,missing:true});
 t.dialog().querySelector('.tm-notification-sheet-close').onclick();
 await t.visibility(true);await t.visibility(false);
 await t.dialog().querySelectorAll('button').find(b=>b.textContent==='Not now').onclick();
 await t.visibility(true);await t.visibility(false);
 assert.equal(t.dialog(),null);assert.deepEqual(t.calls.map(c=>c.action),['acknowledge']);
});
test('reset invalidates temporary state and chef retains original invite',async()=>{
 const t=await setup({active:false,prompted:false,missing:true});
 t.dialog().querySelector('.tm-notification-sheet-close').onclick();
 t.reset();await t.visibility(true);await t.visibility(false);
 assert.equal(t.dialog(),null);assert.deepEqual(t.calls,[]);
 const chef=await setup({active:false,prompted:false,missing:true,audience:'chef'});
 assert.ok(chef.dialog());assert.equal(chef.dialog().querySelector('.tm-notification-sheet-close'),null);
});

test('new player sees no invite until eligible and returns to the app',async()=>{
 const t=await setup({active:false,prompted:false,promptEligible:false,missing:true});
 assert.equal(t.dialog(),null);
 assert.equal(t.button().disabled,false);
 await t.mount();await t.visibility(false);
 assert.equal(t.dialog(),null);assert.equal(t.reads(),1);
 await t.visibility(true);await t.visibility(false);
 assert.equal(t.dialog(),null);
 t.setServer({promptEligible:true});
 await t.mount();assert.equal(t.dialog(),null);
 await t.visibility(true);await t.visibility(false);
 assert.ok(t.dialog());assert.deepEqual(t.calls,[]);
});
test('manual activation before eligibility suppresses future invitations',async()=>{
 const t=await setup({active:false,prompted:false,promptEligible:false,missing:true});
 await t.button().onclick();
 assert.equal(t.calls[0].action,'activate');
 t.setServer({promptEligible:true});
 await t.visibility(true);await t.visibility(false);
 assert.equal(t.dialog(),null);
});
test('chef is unaffected by player eligibility',async()=>{
 const t=await setup({active:false,prompted:false,promptEligible:false,missing:true,audience:'chef'});
 assert.ok(t.dialog());
});

function touch(d,name,x,y,extra={}){
 const p={identifier:1,clientX:x,clientY:y};
 const e={target:d,touches:name==='touchend'?[]:[p],changedTouches:[p],cancelable:true,preventDefault(){this.prevented=true;},...extra};
 d.events[name](e);return e;
}
test('downward drag closes temporarily, follows finger and reappears only after return',async()=>{
 const t=await setup({active:false,prompted:false,missing:true});
 const d=t.dialog();touch(d,'touchstart',20,30);
 assert.equal(touch(d,'touchmove',22,150).prevented,true);
 assert.equal(d.style.transform,'translateY(120px)');
 touch(d,'touchend',22,150);
 assert.equal(t.dialog(),null);assert.deepEqual(t.calls,[]);
 await t.mount();assert.equal(t.dialog(),null);
 await t.visibility(true);await t.visibility(false);assert.ok(t.dialog());
});
test('short, horizontal, upward, cancelled and button-start gestures never dismiss',async()=>{
 const t=await setup({active:false,prompted:false,missing:true});const d=t.dialog();
 for(const [x,y] of [[1,30],[150,20],[1,-90]]){
  touch(d,'touchstart',0,0);touch(d,'touchmove',x,y);touch(d,'touchend',x,y);assert.equal(t.dialog(),d);
 }
 touch(d,'touchstart',0,0);touch(d,'touchmove',0,130);d.events.touchcancel();assert.equal(t.dialog(),d);
 touch(d,'touchstart',0,0,{target:{closest:()=>true}});touch(d,'touchmove',0,150);touch(d,'touchend',0,150);assert.equal(t.dialog(),d);
 d.scrollTop=10;touch(d,'touchstart',0,0);touch(d,'touchmove',0,150);touch(d,'touchend',0,150);assert.equal(t.dialog(),d);
 assert.deepEqual(t.calls,[]);
});
