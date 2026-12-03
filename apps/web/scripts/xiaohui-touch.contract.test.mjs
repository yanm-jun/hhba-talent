import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
const source=readFileSync(new URL('../public/xiaohui/companion.js',import.meta.url),'utf8');
function harness({mobile=true}={}){
 let now=0,seq=0,storage=null;
 const timers=new Map(),frames=new Map();
 const setTimeout=(fn,delay=0)=>{const id=++seq;timers.set(id,{fn,at:now+delay});return id;};
 const clearTimeout=id=>timers.delete(id);
 function advance(ms){const end=now+ms;for(;;){const next=[...timers.entries()].filter(([,t])=>t.at<=end).sort((a,b)=>a[1].at-b[1].at)[0];if(!next)break;now=next[1].at;timers.delete(next[0]);next[1].fn();}now=end;}
 function node(){const events=new Map();return {dataset:{},style:{setProperty(){}},hidden:false,offsetWidth:mobile?102:156,clientWidth:mobile?390:1200,clientHeight:844,addEventListener(k,fn){if(!events.has(k))events.set(k,new Set());events.get(k).add(fn);},removeEventListener(k,fn){events.get(k)?.delete(fn);},fire(k,e={}){for(const fn of [...(events.get(k)||[])])fn(e);},matches(){return false;},setPointerCapture(){this.captured=true;},hasPointerCapture(){return !!this.captured;},releasePointerCapture(){this.captured=false;},getBoundingClientRect(){const n=this.style.transform?.match(/translate3d\((-?[\d.]+)px,(-?[\d.]+)px/);return {left:Number(n?.[1]||0),top:Number(n?.[2]||0),width:this.offsetWidth,height:this.offsetWidth};},remove(){this.removed=true;}};}
 const root=node(),pet=node(),stage=node(),hit=node(),close=node(),image=node(),canvas=node(),document=node(),window=node();
 root.firstElementChild=pet;root.querySelector=k=>({'.hhba-pet-stage':stage,'.hhba-pet-hit':hit,'.hhba-pet-close':close,'img':image,'canvas':canvas}[k]);
 pet.contains=t=>[pet,stage,hit,close,image,canvas].includes(t);
 image.complete=true;image.naturalWidth=1254;
 document.createElement=()=>root;document.querySelector=()=>null;document.body={append(){}};document.hidden=false;
 const ctx={window,document,localStorage:{getItem:()=>storage,setItem:(_,v)=>{storage=v;}},setTimeout,clearTimeout,requestAnimationFrame:fn=>{const id=++seq;frames.set(id,fn);return id;},cancelAnimationFrame:id=>frames.delete(id),matchMedia:q=>({matches:q.includes('any-hover')&&!mobile}),performance:{now:()=>now},URL};
 vm.runInNewContext(source,ctx);const handle=window.HHBASiteCompanion.mount({image:'original.png'});
 for(let i=0;i<2;i++){const batch=[...frames];frames.clear();for(const [,fn] of batch)fn(now);}
 advance(350);
 const ev=(type,x=345,y=650)=>({pointerType:type,pointerId:1,isPrimary:true,button:0,clientX:x,clientY:y,target:hit,preventDefault(){}});
 const dragTo=(type,x,y=650)=>{hit.fire('pointerdown',ev(type,mobile?340:1100,650));hit.fire('pointermove',ev(type,x,y));hit.fire('pointerup',ev(type,x,y));};
 return {root,pet,hit,close,document,window,advance,ev,dragTo,handle,storage:()=>JSON.parse(storage||'{}')};
}
test('touch drag to either edge hides immediately, hidden mascot can be dragged across',()=>{const h=harness();assert.equal(h.pet.dataset.hidden,'false');h.dragTo('touch',10);assert.equal(h.pet.dataset.side,'left');assert.equal(h.pet.dataset.hidden,'true');h.hit.fire('pointerdown',h.ev('touch',15));h.hit.fire('pointermove',h.ev('touch',380));h.hit.fire('pointerup',h.ev('touch',380));assert.equal(h.pet.dataset.side,'right');assert.equal(h.pet.dataset.hidden,'true');});
test('touching close-button area does not suspend idle; 30s hides',()=>{const h=harness();h.hit.fire('pointerdown',h.ev('touch'));h.hit.fire('pointerup',h.ev('touch'));assert.equal(h.close.hidden,false);h.close.fire('pointerenter',h.ev('touch'));h.advance(30001);assert.equal(h.pet.dataset.hidden,'true');assert.equal(h.close.hidden,true);});
test('touch outside hides; tap exposed pet reveals and shows close; close persists',()=>{const h=harness();h.document.fire('pointerdown',{...h.ev('touch'),target:{}});assert.equal(h.pet.dataset.hidden,'true');h.hit.fire('pointerdown',h.ev('touch'));h.hit.fire('pointerup',h.ev('touch'));assert.equal(h.pet.dataset.hidden,'false');assert.equal(h.close.hidden,false);h.close.fire('click');assert.equal(h.storage().disabled,true);assert.equal(h.root.removed,true);});
test('desktop real mouse hover pauses idle until pointer leaves',()=>{const h=harness({mobile:false});h.hit.fire('pointerenter',h.ev('mouse'));h.advance(31000);assert.equal(h.pet.dataset.hidden,'false');h.hit.fire('pointerleave',h.ev('mouse'));h.advance(30001);assert.equal(h.pet.dataset.hidden,'true');});
test('touchscreen synthetic mouse hover does not block idle',()=>{const h=harness();h.close.fire('pointerenter',h.ev('mouse'));h.advance(30001);assert.equal(h.pet.dataset.hidden,'true');});
test('window pointerup clears drag even when capture is lost',()=>{const h=harness();h.hit.fire('pointerdown',h.ev('touch'));h.hit.fire('pointermove',h.ev('touch',12));h.window.fire('pointerup',h.ev('touch',12));assert.equal(h.pet.dataset.dragging,'false');assert.equal(h.pet.dataset.hidden,'true');});

test('guide temporarily keeps XiaoHui visible and restores ordinary 30-second idle',()=>{
 const h=harness({mobile:false});
 const observed=[];
 const unwatch=h.handle.subscribe(state=>observed.push({...state}));
 h.handle.setGuideActive(true);
 assert.equal(h.pet.dataset.speaking,'true');
 h.advance(31000);
 assert.equal(h.pet.dataset.hidden,'false','narration must not hide before the visitor can read');
 h.handle.setGuideActive(false);
 h.advance(30001);
 assert.equal(h.pet.dataset.hidden,'true');
 assert.ok(observed.some(state=>state.hidden===true));
 unwatch();
});
test('click can replay the explanation but edge drag never counts as a spoken tap',()=>{
 const h=harness({mobile:false});
 let replay=0;
 const unbind=h.handle.onActivate(()=>{replay++;});
 h.hit.fire('pointerdown',h.ev('mouse',1100));
 h.hit.fire('pointerup',h.ev('mouse',1100));
 assert.equal(replay,1);
 h.dragTo('mouse',10);
 assert.equal(replay,1,'dragging must not retrigger the guide');
 unbind();
});
test('guide subscriber is notified when user disables the mascot and existing preference is preserved',()=>{
 const h=harness({mobile:true});
 let disposed=false;
 h.handle.subscribe(state=>{if(state.dead)disposed=true;});
 h.handle.setGuideActive(true);
 h.close.fire('click');
 assert.equal(h.storage().disabled,true);
 assert.equal(disposed,true);
});

test('touch interactions inside guide bubble do not hide XiaoHui or block Next',()=>{
 const h=harness();
 h.handle.setGuideActive(true);
 const bubbleButton={closest(selector){return selector==='.hhba-xiaohui-guide'?{}:null;}};
 h.document.fire('pointerdown',{...h.ev('touch'),target:bubbleButton});
 assert.equal(h.pet.dataset.hidden,'false','guide touch must not trigger outside-tap dismissal');
});
