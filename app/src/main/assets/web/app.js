import {bindChoices,shifted,cropEditor} from './editing.mjs'
import {readPages} from './imports.mjs'
import {cutInk,makePageStack} from './study.mjs'
import {icon,laserNode} from './palette.mjs'
import {eraseHit} from './erase.mjs'
import {tabletNavigation} from './navigation.mjs'
import {tools,papers,freshPage,validBook} from './model.mjs'
import {el,shape,pageSVG,paintPen} from './draw.mjs'
const $=id=>document.getElementById(id),status=s=>{$('status').textContent=s;if($('busyDialog').open&&s)$('busyText').textContent=s}
const opt=(label,value)=>new Option(label,value??label)
let db,book=null,page=0,tool='Pen',favorite=false,undo=[],redo=[],gesture=null,queue=Promise.resolve(),dirty=false,failed=false,revision=0,recorder=null,recordDone=null,startingMic=false
let selected=[],clipboard=[],findTerm=''
let reading=false,objectIndex=-1,movingSelection=null,hoverMark=null;
const current=()=>book.pages[page]
let penSeen=false;
const fingerWrites=()=>$('inputMode').value==='finger'||($('inputMode').value==='auto'&&!penSeen);
$('desk').addEventListener('pointerdown',e=>{if(e.pointerType==='pen')penSeen=true},true);
$('inputMode').addEventListener('change',()=>{penSeen=false});
const layoutSheet=tabletNavigation($('desk'),$('sheet'),$('zoom'),()=>tool==='Hand',fingerWrites,()=>{if(gesture){gesture=null;render()}})
const clone=structuredClone
function read(method,...args){return new Promise((resolve,reject)=>{const r=db.transaction('books').objectStore('books')[method](...args);r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error)})}
function summary(b){return {id:b.id,version:b.version,updated:b.updated,name:b.name,folder:b.folder,tags:b.tags,favorite:b.favorite,count:b.pages.length}}
function write(snapshot,expected,remove=false){return new Promise((resolve,reject)=>{
 const tx=db.transaction(['books','summaries'],'readwrite'),s=tx.objectStore('books'),r=expected?s.index('revision').getKey([snapshot.id,expected]):s.getKey(snapshot.id)
 let conflict=false
 r.onsuccess=()=>{if(expected?r.result!==snapshot.id:r.result!==undefined){conflict=true;tx.abort();return}const meta=tx.objectStore('summaries');if(remove){s.delete(snapshot.id);meta.delete(snapshot.id)}else{s.put(snapshot);meta.put(summary(snapshot))}}
 tx.oncomplete=resolve;tx.onabort=()=>reject(Error(conflict?'Changed in another tab. Download an editable backup before reloading.':'Storage write failed. Download an editable backup.'))
})}
function save(){
 dirty=true;const id=book.id,rev=++revision
 queue=queue.then(async()=>{if(book?.id!==id||rev!==revision)return
 const snapshot={...book},before=book.version;snapshot.version=before+1;snapshot.updated=Date.now()
 try{await write(snapshot,before);book.version=snapshot.version;failed=false;if(rev===revision){dirty=false;$('saved').textContent=''}}
 catch(e){failed=true;$('saved').textContent=e.message}
 });return queue
}
window.addEventListener('beforeunload',e=>{if(dirty||recorder||startingMic){e.preventDefault();e.returnValue=''}})
function history(){undo.push(current().items.slice());if(undo.length>40)undo.shift();redo=[]}
let historyPages=new WeakMap();
const stack=makePageStack($('sheet'),$('desk'),pageSVG,i=>{if(book&&!gesture&&page!==i)activate(i)});
function activate(i){
 if(page!==i){movingSelection=null;historyPages.set(current(),[undo,redo]);page=i;[undo,redo]=historyPages.get(current())||[[],[]]}
 stack.activate(i);selected=[];selectionBar();syncControls()
}
function render(){stack.sync(book.pages,page);layoutSheet();syncControls()}
function syncRail(){
 const n=book.pages.length,slider=$('pageScrub');
 $('pageRail').hidden=n<2;
 const hint='Page '+(page+1)+' of '+n;slider.setAttribute('aria-valuetext',hint);$('pageBubble').value=hint;
 syncThumb()
}
function syncThumb(){
 const desk=$('desk'),range=desk.scrollHeight-desk.clientHeight;
 if(!railHeld)$('pageScrub').value=range>0?desk.scrollTop/range*10000:0;
 $('pageRail').style.setProperty('--progress',Number($('pageScrub').value)/10000);
}
let railHeld=false,railFrame=0,railTimer=0;
function revealRail(){
 if(!book||$('pageRail').hidden)return;
 $('pageRail').classList.add('scrolling');
 clearTimeout(railTimer);
 if(!railHeld)railTimer=setTimeout(()=>$('pageRail').classList.remove('scrolling'),800);
}
$('pageScrub').onfocus=()=>{if($('pageScrub').matches(':focus-visible'))revealRail()};

$('pageScrub').max=10000;$('pageScrub').min=0;
$('pageScrub').oninput=()=>{
 if(!railFrame)railFrame=requestAnimationFrame(()=>{
  railFrame=0;if(!book)return;
  const desk=$('desk');desk.scrollTop=(desk.scrollHeight-desk.clientHeight)*(Number($('pageScrub').value)/10000);
 });
};
$('desk').addEventListener('scroll',()=>{syncThumb();revealRail()},{passive:true});
$('pageScrub').onpointerdown=()=>{railHeld=true;revealRail();closePanel();documentPanel(false)};
for(const name of ['pointerup','pointercancel','lostpointercapture'])$('pageScrub').addEventListener(name,()=>{if(railHeld){railHeld=false;revealRail()}});
function syncControls(){
 syncRail();
 objectIndex=-1;$('objectActions').hidden=true;
 selected=[];selectionBar()
 const p=current();$('paperColor').value=p.color||'#ffffff';$('paperColor').disabled=!!p.bg;$('title').textContent=book.name;
 if($('pages').options.length!==book.pages.length)$('pages').replaceChildren(...book.pages.map((_,i)=>opt('Page '+(i+1)+' / '+book.pages.length,i)));$('pages').value=page
 $('paper').value=p.paper;for(const n of document.querySelectorAll('[aria-label="Paper template"].buttonChoices button'))n.setAttribute('aria-pressed',n.title===p.paper);$('paper').disabled=!!p.bg;$('prev').disabled=!page;$('next').disabled=page===book.pages.length-1
 $('undo').disabled=!undo.length;$('redo').disabled=!redo.length
}
function go(i){movingSelection=null;closePanel();gesture=null;page=i;[undo,redo]=historyPages.get(current())||[[],[]];render();stack.jump()}
function openBook(b){for(const pg of b.pages){if(pg.bg&&!Object.hasOwn(pg,'pdfText')){pg.items.unshift({tool:'Image',color:'#000000',width:1,x:0,y:0,ex:pg.w,ey:pg.h,src:pg.bg});delete pg.bg}}
 setMode(false);wakeTools();documentPanel(false);historyPages=new WeakMap();book=b;failed=false;dirty=false;revision=0;$('home').hidden=true;$('editor').hidden=false;$('saved').textContent='';go(0);audioList()}
async function list(){
 const records=await new Promise((ok,fail)=>{const r=db.transaction('summaries').objectStore('summaries').getAll();r.onsuccess=()=>ok(r.result);r.onerror=()=>fail(r.error)});const books=records.sort((a,b)=>b.updated-a.updated),selected=$('folder').value
 $('folder').replaceChildren(opt('All folders',''),...Array.from(new Set(books.map(b=>b.folder).filter(Boolean))).sort().map(f=>opt(f)));$('folder').value=selected
 $('allBooks').setAttribute('aria-pressed',!favorite&&!$('folder').value&&!$('search').value);const query=$('search').value.trim().toLowerCase();$('books').replaceChildren()
 for(const b of books.filter(b=>(!favorite||b.favorite)&&(!$('folder').value||b.folder===$('folder').value)&&(b.name+' '+b.tags).toLowerCase().includes(query))){
 const card=document.createElement('button');card.className='book';const cover=document.createElement('span');cover.className='cover';cover.textContent=b.name.trim().slice(0,1).toUpperCase()
 const name=document.createElement('b'),meta=document.createElement('small');name.textContent=(b.favorite?'★ ':'')+b.name;meta.textContent=[b.folder,b.count+' '+(b.count===1?'page':'pages'),b.tags].filter(Boolean).join(' · ');card.append(cover,name,meta);card.onclick=()=>run(async()=>{$('busyText').textContent='Opening notebook…';$('busyDialog').showModal();try{await paintFrame();const latest=await read('get',b.id);if(latest)openBook(latest);else await list()}finally{$('busyDialog').close()}});const wrap=document.createElement('div');wrap.className='bookWrap';const remove=document.createElement('button');remove.textContent='Delete';remove.className='trash';remove.setAttribute('aria-label','Delete '+b.name);remove.onclick=()=>run(async()=>{if(confirm('Delete “'+b.name+'” from this device?')){await write(b,b.version,true);await list()}});wrap.append(card,remove);$('books').append(wrap)}
 $('empty').textContent=$('books').children.length?'':books.length?'No matching notebooks.':'Create your first notebook or import a PDF to write on.'
}
function form(edit){$('formTitle').textContent=edit?'Notebook details':'New notebook';for(const [id,key] of [['nameField','name'],['folderField','folder'],['tagsField','tags']])$(id).value=edit?book[key]:'';$('favField').checked=edit&&book.favorite;$('form').returnValue='';$('form').showModal();$('nameField').focus()}
function newBook(name){return {id:crypto.randomUUID(),name,folder:'',tags:'',favorite:false,version:0,updated:Date.now(),pages:[freshPage()],audio:[]}}
$('form').onclose=()=>{if($('form').returnValue!=='save')return;const name=$('nameField').value.trim()||book.name;if(!book)openBook(newBook(name));Object.assign(book,{name,folder:$('folderField').value.trim(),tags:$('tagsField').value.trim(),favorite:$('favField').checked});render();save()}
$('canvas').onclick=()=>{$('newMenu').close();openBook(newBook('Notebook · '+new Date().toLocaleString([], {day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'})));save()};$('details').onclick=()=>form(true)
$('search').oninput=list;$('folder').onchange=list;$('stars').onclick=()=>{favorite=!favorite;$('stars').setAttribute('aria-pressed',favorite);list()}
$('back').onclick=async()=>{if(startingMic)return;if(recorder)await stopAudio();await queue;if(failed){alert($('saved').textContent);return}if(!matchMedia('(prefers-reduced-motion: reduce)').matches){await $('stage').animate([{opacity:1},{opacity:.2}],{duration:95}).finished}book=null;$('editor').hidden=true;$('home').hidden=false;list()}
const panel=$('toolPanel');
function documentPanel(open){
 $('documentPanel').hidden=!open;
 $('documentToggle').setAttribute('aria-expanded',String(open));
 if(open)closePanel();
}
$('documentToggle').onclick=()=>documentPanel($('documentPanel').hidden);
$('desk').addEventListener('pointerdown',()=>documentPanel(false),true);
$('documentPanel').addEventListener('change',()=>documentPanel(false));
$('documentPanel').addEventListener('click',e=>{if(e.target.closest('button'))documentPanel(false)});
document.addEventListener('keydown',e=>{if(e.key==='Escape')documentPanel(false)});

const inks=new Map([['Highlighter','#ffdd44'],['Laser','#ef465a']]);
let hideTimer=0;
function wakeTools(){
 clearTimeout(hideTimer);hideTimer=0;$('dock').classList.remove('resting');$('wakeTools').hidden=true;
}
function startHideTimer(){
 if($('pin').getAttribute('aria-pressed')==='true'||hideTimer||$('dock').classList.contains('resting')||!+$('hideDelay').value)return;
 hideTimer=setTimeout(()=>{
  hideTimer=0;
  if(!book||!panel.hidden||!$('documentPanel').hidden||document.querySelector('dialog[open]'))return;
  $('dock').classList.add('resting');$('wakeTools').hidden=false;
 },1000*Number($('hideDelay').value));
}
$('desk').addEventListener('pointerdown',e=>{if((e.pointerType!=='touch'||fingerWrites())&&tool!=='Hand'&&e.target.closest('.leaf'))startHideTimer()},true);
$('desk').addEventListener('scroll',wakeTools,{passive:true});
$('dock').addEventListener('pointerdown',()=>{clearTimeout(hideTimer);hideTimer=0},true);
$('wakeTools').onclick=()=>{wakeTools();$('tools').querySelector('[aria-pressed=true]')?.focus({preventScroll:true})};
$('documentToggle').addEventListener('click',wakeTools);
$('hideDelay').addEventListener('change',wakeTools);
const laserSizes={Trail:[.25,32,.25,1.5],Ring:[1,120,1,12],Dot:[.5,80,.5,4]};
function laserSize(){
 const mode=$('laserMode').value,[min,max,step,fallback]=laserSizes[mode],s=$('laserRadius');
 s.min=min;s.max=max;s.step=step;s.value=localStorage.getItem('laser-size-'+mode)??(mode==='Ring'?localStorage.getItem('ink12-laserRadius'):null)??fallback;
 $('laserSizeLabel').textContent=mode==='Trail'?'Laser pen width':mode+' radius';$('radiusReadout').value=s.value;
}
$('laserRadius').oninput=()=>{const s=$('laserRadius');$('radiusReadout').value=s.value;localStorage.setItem('laser-size-'+$('laserMode').value,s.value)};

function closePanel(){panel.hidden=true}
function showPanel(name){
 documentPanel(false);
 const options=Array.from(panel.querySelectorAll('[data-for]'));
 const supported=options.some(label=>label.dataset.for.split(' ').includes(name));
 if(!supported){closePanel();return}
 $('panelTitle').textContent=name==='Settings'?'Workspace settings':name;
 options.forEach(label=>label.hidden=!label.dataset.for.split(' ').includes(name));
 panel.hidden=false;
}
for(const name of tools){
 const b=document.createElement('button');icon(b,name);b.setAttribute('aria-pressed',name===tool);
 b.onclick=()=>{
  hoverMark?.remove();hoverMark=null;objectIndex=-1;$('objectActions').hidden=true;movingSelection=null;const close=!panel.hidden&&$('panelTitle').textContent===name;
  if(name==='Image'){pick('image/png,image/jpeg,image/webp',insertImage);return}
  if(name==='Mic'){run(startAudio);return}
  guide.hidden=true;inks.set(tool,$('color').value);tool=name;$('color').value=inks.get(name)||'#000000';selectionBar();for(const n of $('tools').children)n.setAttribute('aria-pressed',n===b);
  $('sheet').classList.toggle('pan',tool==='Hand');if(close)closePanel();else showPanel(name);
 };$('tools').append(b);
}
for(const [id,name] of [['prefs','Settings'],['undo','Undo'],['redo','Redo']])icon($(id),name);
$('prefs').onclick=()=>panel.hidden||$('panelTitle').textContent!=='Workspace settings'?showPanel('Settings'):closePanel();
$('closePanel').onclick=closePanel;
$('desk').addEventListener('pointerdown',closePanel,true);
for(const id of ['highlightStyle','fling','eraseTypes','inputMode','laserColor','smooth','radius','laserMode','duration','gradient','hideDelay','eraseMode','angle','dockSide','deskColor']){
 const control=$(id),key='ink12-'+id;
 const stored=localStorage.getItem(key);if(stored!==null)control.value=stored;
 const apply=()=>{$('stage').dataset.gradient=$('gradient').value;$('radiusReadout').value=$('laserRadius').value;$('eraseReadout').value=$('radius').value;$('stage').dataset.side=$('dockSide').value;$('desk').style.backgroundColor=$('deskColor').value;$('stage').style.setProperty('--workspace-color',$('deskColor').value)};
 control.addEventListener('change',()=>{localStorage.setItem(key,control.value);apply()});apply();
}
laserSize();$('laserMode').addEventListener('change',laserSize);
$('paperColor').onchange=e=>{current().color=e.target.value;render();save()};
$('pages').onchange=e=>go(+e.target.value);$('prev').onclick=()=>go(page-1);$('next').onclick=()=>go(page+1);window.addEventListener('resize',()=>{if(book&&!gesture)render()})
$('paper').onchange=e=>{current().paper=e.target.value;render();save()}
$('addPage').onclick=()=>{book.pages.splice(page+1,0,freshPage());go(page+1);save()}
$('pageAct').onchange=e=>{const a=e.target.value;e.target.value='';const p=book.pages
 if(a==='Duplicate'){p.splice(page+1,0,clone(current()));go(page+1)}
 else if(a==='Delete page'){if(p.length===1||!confirm('Delete this page?'))return;p.splice(page,1);go(Math.min(page,p.length-1))}
 else{const i=page+(a==='Move earlier'?-1:1);if(i<0||i>=p.length)return;[p[i],p[page]]=[p[page],p[i]];go(i)}save()}
function travel(from,to){if(from.length){to.push(current().items.slice());current().items=from.pop();render();save()}}
$('undo').onclick=()=>travel(undo,redo);$('redo').onclick=()=>travel(redo,undo)
function coords(e){const matrix=gesture?.inverse||stack.active().firstChild.getScreenCTM().inverse();const pt={x:matrix.a*e.clientX+matrix.c*e.clientY+matrix.e,y:matrix.b*e.clientX+matrix.d*e.clientY+matrix.f};return [Math.round(Math.max(0,Math.min(current().w,pt.x))*10)/10,Math.round(Math.max(0,Math.min(current().h,pt.y))*10)/10,e.pressure||.5]}
function itemAt(e){const n=document.elementFromPoint(e.clientX,e.clientY)?.closest('[data-item]');return n?Number(n.dataset.item):-1}
const sheet=$('sheet')
sheet.onpointerdown=e=>{
 hoverMark?.remove();hoverMark=null;
 const tipEraser=e.pointerType==='pen'&&(e.button===5||(e.buttons&32));
 if(gesture||tool==='Hand'||(e.pointerType==='touch'&&!fingerWrites())||(e.button!==0&&!tipEraser))return
 if(reading&&tipEraser)return;
 const leaf=e.target.closest('.leaf');if(!leaf)return;if(page!==+leaf.dataset.page)activate(+leaf.dataset.page);
 const [x,y,pressure]=coords(e),idx=itemAt(e),p=current()
 if(!reading&&(tool==='Eraser'||tipEraser)){
  cursor(e);
  const targets=Array.from(stack.active().firstChild.querySelectorAll('[data-item]'),node=>({node,box:node.getBBox(),index:+node.dataset.item}));
  gesture={id:e.pointerId,erase:new Set(),pieces:new Map(),previews:new Map(),targets,last:[x,y]};sheet.setPointerCapture(e.pointerId);drag(e);return;
 }
 if(tool==='Lasso'){render();sheet.setPointerCapture(e.pointerId);const outline=el('polyline',{fill:'#77a98d33',stroke:'#366753','stroke-dasharray':'6 4','stroke-width':2});stack.active().firstChild.append(outline);gesture={id:e.pointerId,lasso:[[x,y]],outline};return}
 if(tool==='Reveal'){if(p.items[idx]?.tool==='Tape'){history();p.items[idx]={...p.items[idx],revealed:!p.items[idx].revealed};render();save()}return}
 if(tool==='Move'&&idx<0){objectIndex=-1;$('objectActions').hidden=true;return}
 if(tool==='Move'){objectIndex=idx;objectMenu()}
 if(reading&&tool!=='Laser')return
 if(tool==='Ruler')rulerAt(e);
 const o={tool:tool==='Shapes'?$('shapeType').value:tool==='Ruler'?'Line':tool,x,y,ex:x,ey:y,color:$('color').value,width:+$('width').value}
 if(['Text','Sticky','Emoji'].includes(tool)){
 const existing=p.items[idx];if(tool==='Emoji'){
 o.tool='Text';o.emoji=true;o.text=$('emojiChoice').value;gesture={id:e.pointerId,stamps:[],stamp:o,last:null};sheet.setPointerCapture(e.pointerId);drag(e);return}
 if(tool==='Sticky'){history();o.tool='Text';o.sticky=true;o.pad=true;o.text='';o.noteId=crypto.randomUUID();p.items.push(o);render();objectIndex=p.items.length-1;objectMenu();save();return}
 o.tool='Text';o.sticky=false;editText(existing?.tool==='Text'?existing:o,existing?.tool==='Text'?idx:-1);return
 }
 if(tool==='Fountain'){o.tool='Pen';o.nib='fountain'}
 if(o.tool==='Pen')o.inkVersion=2;
 if(o.tool==='Pen')o.smoothing=+$('smooth').value;
 if(o.tool==='Pen'||tool==='Highlighter'||tool==='Laser')o.points=[[x,y,pressure]]
 sheet.setPointerCapture(e.pointerId);gesture={id:e.pointerId,o,idx,inverse:stack.active().firstChild.getScreenCTM().inverse(),base:tool==='Move'?p.items[idx]:null,node:null}
 if(gesture.base){const ids=new Set(movingSelection?.includes(idx)?movingSelection:[idx]);
 for(const i of [...ids]){const pad=p.items[i];if(pad.pad)p.items.forEach((n,j)=>{if(n.parentNote===pad.noteId)ids.add(j)})}
 gesture.ids=[...ids];gesture.nodes=gesture.ids.map(i=>stack.active().firstChild.querySelector('[data-item="'+i+'"]'))}
 if(o.inkVersion===2)drag(e);
 if(tool==='Laser'){gesture.laser=$('laserMode').value;o.color=$('laserColor').value;drag(e)}
}
function drag(e){
 const g=gesture;if(!g||e.pointerId!==g.id)return;const [x,y,pr]=coords(e),o=g.o
 if(g.stamps){
  const stamp=(a,b)=>{const obj={...g.stamp,x:a,y:b,ex:a,ey:b},node=shape(obj);stack.active().firstChild.append(node);g.stamps.push([obj,node]);g.last=[a,b]};
  if(!g.last){stamp(x,y);return}
  const dx=x-g.last[0],dy=y-g.last[1],distance=Math.hypot(dx,dy),start=g.last;
  for(let n=36;n<=distance;n+=36)stamp(start[0]+dx*n/distance,start[1]+dy*n/distance);
  return
 }
 if(g.erase){
  const pos=[x,y],r=+$('radius').value/stack.active().firstChild.getScreenCTM().a;
  cursor(e);
  for(const {node,box,index} of g.targets){
   const original=current().items[index];
   const allowed=$('eraseTypes').value;
   if(!original.points&&(allowed==='ink'||(allowed==='shapes'&&['Image','Text','Tape'].includes(original.tool))))continue;
   if(!eraseHit(original,box,g.last,pos,r))continue;
   if(!original.points||$('eraseMode').value==='whole'){g.erase.add(index);node.style.visibility='hidden';continue}
   const before=g.pieces.get(index)||[original];
   const after=before.flatMap(fragment=>cutInk(fragment,g.last,pos,r));
   if(after.length===before.length&&after.every((part,i)=>part===before[i]))continue;
   g.erase.add(index);g.pieces.set(index,after);node.style.visibility='hidden';
   let preview=g.previews.get(index);if(!preview){preview=el('g');node.after(preview);g.previews.set(index,preview)}
   preview.replaceChildren(...after.map(shape));
  }
  g.last=pos;return;
 }
 if(g.lasso){g.lasso.push([x,y]);g.outline.setAttribute('points',g.lasso.map(p=>p.join(',')).join(' '));return}
 if(g.base){const now=e.timeStamp,dx=x-o.x,dy=y-o.y;
 if(e.type==='pointermove'){const dt=Math.max(8,now-(g.lastTime??now));g.vx=(dx-(g.dx||0))/dt;g.vy=(dy-(g.dy||0))/dt;g.lastTime=now}
 g.dx=dx;g.dy=dy;
 if(e.type==='pointerup'&&$('fling').value==='glide'&&now-g.lastTime<80&&Math.hypot(g.vx,g.vy)>.6){
 const extra=(v)=>Math.sign(v)*Math.min(80,Math.abs(v)*45);g.dx+=extra(g.vx);g.dy+=extra(g.vy);
 g.dx=Math.max(-o.x,Math.min(current().w-o.x,g.dx));g.dy=Math.max(-o.y,Math.min(current().h-o.y,g.dy))}
 for(const n of g.nodes)n?.setAttribute('transform','translate('+g.dx+' '+g.dy+')');return}
 o.ex=x;o.ey=y;
 if(tool==='Ruler'){const t=+$('angle').value*Math.PI/180,ux=Math.cos(t),uy=Math.sin(t),len=(x-o.x)*ux+(y-o.y)*uy;o.ex=o.x+ux*len;o.ey=o.y+uy*len}
 if(o.points&&o.points.length<100000){
  const samples=e.getCoalescedEvents?.()||[];
  for(const point of samples){if(o.points.length>=99999)break;const v=coords(point),last=o.points[o.points.length-1];if(last[0]!==v[0]||last[1]!==v[1])o.points.push(v)}
  const last=o.points[o.points.length-1];if(last[0]!==x||last[1]!==y)o.points.push([x,y,pr]);
 }
 if(o.tool==='Highlighter'&&$('highlightStyle').value==='row'){
  o.points=[[o.x,o.y,.5],[x,o.y,.5]];o.ey=o.y;
  const stripe=shape(o);if(g.node)g.node.replaceWith(stripe);else stack.active().firstChild.append(stripe);g.node=stripe;return
 }
 if(o.inkVersion===2){
  if(!g.node){g.node=el('g');g.paint={start:0};stack.active().firstChild.append(g.node)}
  if(e.type==='pointerup'){cancelAnimationFrame(g.frame);paintPen(g.node,o,g.paint)}
  else if(!g.frame)g.frame=requestAnimationFrame(()=>{g.frame=0;if(gesture===g)paintPen(g.node,o,g.paint)});
  return
 }
 if(o.points&&!g.laser){
  if(!g.node){g.node=el('g');stack.active().firstChild.append(g.node);g.tail=0}
  // Seal short segments and redraw only the unfinished tip during the gesture.
  g.tip?.remove();
  while(o.points.length-g.tail>32){g.node.append(shape({...o,points:o.points.slice(g.tail,g.tail+33)}));g.tail+=32}
  g.tip=shape({...o,points:o.points.slice(g.tail)});g.node.append(g.tip);return
 }
 if(g.laser==='Ring'){
  if(!g.node){g.node=el('g',{'pointer-events':'none'});stack.active().firstChild.append(g.node)}
  const radius=+$('laserRadius').value,spacing=Math.max(6,radius*.75);
  const stamp=(a,b)=>{g.node.append(laserNode('Ring',[[a,b]],o.color,radius));g.lastRing=[a,b]};
  if(!g.lastRing){stamp(x,y);return}
  const [a,b]=g.lastRing,dx=x-a,dy=y-b,d=Math.hypot(dx,dy);
  for(let n=spacing;n<=d;n+=spacing)stamp(a+dx*n/d,b+dy*n/d);
  return
 }
 const n=g.laser?laserNode(g.laser,o.points,o.color,+$('laserRadius').value):shape(o);if(g.node)g.node.replaceWith(n);else stack.active().firstChild.append(n);g.node=n
}
sheet.onpointermove=e=>{
 if(tool==='Laser'&&$('laserMode').value==='Ring'&&!gesture&&e.pointerType==='pen'&&!e.buttons){
 const svg=e.target.closest('.leaf svg');if(svg){const pt=new DOMPoint(e.clientX,e.clientY).matrixTransform(svg.getScreenCTM().inverse());
 if(!hoverMark||hoverMark.parentNode!==svg){hoverMark?.remove();hoverMark=laserNode('Ring',[[0,0]],$('laserColor').value,+$('laserRadius').value);svg.append(hoverMark)}
 hoverMark.setAttribute('transform','translate('+pt.x+' '+pt.y+')')}}
 if(tool==='Ruler'&&!gesture&&e.pointerType!=='touch')rulerAt(e);if(tool==='Eraser'&&e.pointerType!=='touch')cursor(e);drag(e)};sheet.onpointerleave=()=>{hoverMark?.remove();hoverMark=null;$('eraserCursor').hidden=true;guide.hidden=true};sheet.onpointercancel=e=>{if(gesture?.id===e.pointerId){gesture=null;$('eraserCursor').hidden=true;render()}}
sheet.onpointerup=e=>{if(gesture?.id!==e.pointerId)return;drag(e);const g=gesture;gesture=null;if(g.stamps){history();for(const [obj,node] of g.stamps)node.dataset.item=current().items.push(obj)-1;$('undo').disabled=false;$('redo').disabled=true;save();return}if(g.erase){$('eraserCursor').hidden=true;if(g.erase.size){history();const next=[];
 for(const {node,index} of g.targets){
 if(!g.erase.has(index)){node.dataset.item=next.length;next.push(current().items[index]);continue}
 const parts=g.pieces.get(index)||[],preview=g.previews.get(index);
 if(preview){for(const [k,child] of Array.from(preview.children).entries()){child.dataset.item=next.length;next.push(parts[k]);node.before(child)}preview.remove()}
 node.remove()
 }current().items=next;syncControls();save()}return}if(g.lasso){g.outline.remove();selectLasso(g.lasso);return}if(g.laser){const node=g.node,ms=1000*Number($('duration').value);node.style.setProperty('--laser-duration',ms+'ms');node.classList.add('laserFade');setTimeout(()=>node.remove(),ms+50);return}history();if(g.base){
 const items=current().items;for(const i of g.ids){let v=shifted(items[i],g.dx||0,g.dy||0);
 if(!v.pad&&['Image','Text'].includes(v.tool)&&!g.ids.some(k=>items[k].pad)){const pad=items.findLast(n=>n.pad&&v.x>=n.x&&v.x<n.x+210&&v.y>=n.y&&v.y<n.y+160);v.parentNote=pad?.noteId}
 items[i]=v}render();objectIndex=g.idx;objectMenu()
 }else{
 const index=current().items.push(g.o)-1;if(g.o.points&&g.o.inkVersion!==2){const ink=shape(g.o);g.node.replaceWith(ink);g.node=ink}g.node.dataset.item=index;
 $('undo').disabled=false;$('redo').disabled=true;
 }save()}
const guide=document.createElement('div');guide.id='rulerGuide';guide.hidden=true;document.body.append(guide);
function rulerAt(e){guide.hidden=false;guide.style.left=e.clientX+'px';guide.style.top=e.clientY+'px';guide.style.transform='rotate('+$('angle').value+'deg)'}
function cursor(e){const n=$('eraserCursor'),r=+$('radius').value;n.hidden=false;n.style.width=n.style.height=(2*r)+'px';n.style.left=e.clientX+'px';n.style.top=e.clientY+'px'}
function editText(obj,idx){
 const d=$('compose');$('composeTitle').textContent=obj.sticky?'Sticky note':'Text note';$('entry').value=obj.text||'';d.returnValue='';d.showModal();$('entry').focus();
 d.onclose=()=>{if(d.returnValue!=='save'||!$('entry').value.trim())return;history();const edited={...obj,text:$('entry').value};if(idx<0)current().items.push(edited);else current().items[idx]=edited;render();save()}
}
function objectMenu(){
 const obj=current().items[objectIndex];$('objectActions').hidden=!(obj?.pad||obj?.tool==='Image')||reading;
 $('cropObject').hidden=obj?.tool!=='Image';$('dropImage').hidden=$('dropText').hidden=!obj?.pad
}
$('cropObject').onclick=()=>{const idx=objectIndex,obj=current().items[idx];cropEditor(obj,next=>{history();current().items[idx]=next;render();save()})};
$('dropImage').onclick=()=>{const pad=current().items[objectIndex];pick('image/png,image/jpeg,image/webp',file=>insertImage(file,pad))};
$('dropText').onclick=()=>{const pad=current().items[objectIndex];editText({tool:'Text',text:'',parentNote:pad.noteId,x:pad.x+10,y:pad.y+28,ex:pad.x+10,ey:pad.y+28,width:4,color:'#202020'},-1)};
function selectionBar(){
 $('deleteItems').disabled=$('moveItems').disabled=!selected.length;
 $('selectBar').hidden=tool!=='Lasso';$('selection').textContent=selected.length?selected.length+' selected':'Loop around objects to select them'
 $('copyItems').disabled=$('cutItems').disabled=!selected.length;$('pasteItems').disabled=!clipboard.length
}
function selectLasso(poly){
 function contains(x,y){let inside=false;for(let i=0,j=poly.length-1;i<poly.length;j=i++){
  const [a,b]=poly[i],[c,d]=poly[j];if((b>y)!==(d>y)&&x<(c-a)*(y-b)/(d-b)+a)inside=!inside
 }return inside}
 for(const n of stack.active().firstChild.querySelectorAll('[data-item]')){
  const b=n.getBBox();if(!contains(b.x+b.width/2,b.y+b.height/2))continue
  selected.push(Number(n.dataset.item));stack.active().firstChild.append(el('rect',{x:b.x-3,y:b.y-3,width:b.width+6,height:b.height+6,fill:'none',stroke:'#44835f','stroke-width':2,'stroke-dasharray':'5 5','pointer-events':'none'}))
 }selectionBar()
}
$('deleteItems').onclick=()=>{if(!selected.length)return;history();current().items=current().items.filter((_,i)=>!selected.includes(i));render();save()};
$('moveItems').onclick=()=>{const ids=[...selected];$('tools').querySelector('[aria-label=Move]').click();movingSelection=ids;render()};
$('copyItems').onclick=()=>{clipboard=selected.map(i=>clone(current().items[i]));selectionBar()}
$('cutItems').onclick=()=>{$('copyItems').click();history();current().items=current().items.filter((_,i)=>!selected.includes(i));render();save()}
$('pasteItems').onclick=()=>{history();const p=current();for(const item of clipboard){const o=clone(item),dx=Math.min(18,p.w*.85-o.x),dy=Math.min(18,p.h*.85-o.y);o.x+=dx;o.y+=dy;o.ex+=dx;o.ey+=dy;if(o.points)o.points=o.points.map(([x,y,z])=>[x+dx,y+dy,z]);p.items.push(o)}render();save()}
function pick(accept,handler){const f=$('file');f.value='';f.accept=accept;f.onchange=()=>{const file=f.files[0];if(file)run(()=>handler(file))};f.click()}
async function run(fn){try{await fn()}catch(e){status(e.message||'Operation failed.');alert(e.message||'Operation failed.')}}
async function download(blob,name){
 const token=NativeFiles.begin(name,blob.type)
 if(!token)throw Error('Finish the previous export first.')
 try{
  for(let i=0;i<blob.size;i+=98304){
   const data=await asData(blob.slice(i,i+98304))
   if(!NativeFiles.append(token,data.slice(data.indexOf(',')+1)))throw Error('Export failed. Check device storage.')
  }
  NativeFiles.finish(token)
 }catch(error){NativeFiles.cancel(token);throw error}
}
function asData(blob){return new Promise((resolve,reject)=>{const r=new FileReader();r.onload=()=>resolve(r.result);r.onerror=()=>reject(r.error);r.readAsDataURL(blob)})}
async function readPdf(file){
 if(file.size>80*1024**2)throw Error('For tablet memory, split PDFs larger than 80 MB before importing.')
 const pdfjs=await import('./vendor/pdf.min.mjs');pdfjs.GlobalWorkerOptions.workerSrc=new URL('./vendor/pdf.worker.min.mjs',location.href).href
 const b=newBook(file.name.replace(/\.pdf$/i,'').slice(0,120)||'PDF notebook');b.pages=[]
 status('Opening PDF…')
 const task=pdfjs.getDocument({data:new Uint8Array(await file.arrayBuffer()),isEvalSupported:false,cMapUrl:'./vendor/cmaps/',cMapPacked:true,standardFontDataUrl:'./vendor/standard_fonts/',wasmUrl:'./vendor/wasm/',enableXfa:false})
 task.onPassword=update=>{const pass=prompt('Enter the PDF password');if(pass===null){task.destroy();status('Import cancelled.')}else update(pass)}
 const doc=await task.promise;let total=0
 try{for(let i=1;i<=doc.numPages;i++){
 status('Importing page '+i+' of '+doc.numPages+'…');const p=await doc.getPage(i),raw=p.getViewport({scale:1}),v=p.getViewport({scale:1500/Math.max(raw.width,raw.height)})
 const c=document.createElement('canvas');c.width=Math.max(1,Math.ceil(v.width));c.height=Math.max(1,Math.ceil(v.height));await p.render({canvasContext:c.getContext('2d'),viewport:v}).promise
 const bg=c.toDataURL('image/png');total+=bg.length;if(total>120e6)throw Error('This PDF expands beyond available working space. Split it into smaller sections.')
 const content=await p.getTextContent();const pdfText=content.items.map(item=>item.str||'').join(' ').slice(0,250000);
 b.pages.push({pdfText,w:c.width,h:c.height,paper:'Blank',bg,items:[]});p.cleanup();c.width=c.height=1
 }}finally{await doc.destroy()}
 return b
}
$('importPdf').onclick=()=>pick('application/pdf',f=>performImport(f,null,'last',null))
$('restore').onclick=()=>pick('.inkleaf,application/json',async f=>{if(f.size>300e6)throw Error('Backup too large for this importer.');const data=JSON.parse(await f.text());if(data.format!=='inkleaf-1'||!validBook(data.book))throw Error('This is not a supported Inkleaf backup.');const b=data.book;b.id=crypto.randomUUID();b.version=0;openBook(b);await save()})
async function insertImage(file,parent){
 const target=book.id,pg=current();if(file.size>24e6||!['image/jpeg','image/png','image/webp'].includes(file.type))throw Error('Choose a JPEG, PNG or WebP image under 24 MB.')
 const bitmap=await createImageBitmap(file),scale=Math.min(1,1800/Math.max(bitmap.width,bitmap.height)),c=document.createElement('canvas')
 c.width=Math.max(1,Math.round(bitmap.width*scale));c.height=Math.max(1,Math.round(bitmap.height*scale));c.getContext('2d').drawImage(bitmap,0,0,c.width,c.height);bitmap.close()
 if(book?.id!==target||current()!==pg)throw Error('Page changed. Insert the image again.')
 const fit=Math.min(pg.w*.7/c.width,pg.h*.7/c.height);history();pg.items.push({parentNote:parent?.noteId,tool:'Image',color:'#000000',width:1,x:parent?parent.x+8:30,y:parent?parent.y+8:30,ex:(parent?parent.x+8:30)+c.width*(parent?Math.min(194/c.width,144/c.height):fit),ey:(parent?parent.y+8:30)+c.height*(parent?Math.min(194/c.width,144/c.height):fit),src:c.toDataURL()});render();$('tools').querySelector('[aria-label=Move]').click();objectIndex=pg.items.length-1;objectMenu();save()
}
async function exportPNG(){const p=current(),svg=pageSVG(p),url=URL.createObjectURL(new Blob([new XMLSerializer().serializeToString(svg)],{type:'image/svg+xml'}));try{const img=new Image();img.src=url;await img.decode();const c=document.createElement('canvas');c.width=p.w;c.height=p.h;c.getContext('2d').drawImage(img,0,0);const blob=await new Promise(r=>c.toBlob(r));if(!blob)throw Error('PNG export failed.');await download(blob,book.name+'-page-'+(page+1)+'.png')}finally{URL.revokeObjectURL(url)}}
window.addEventListener('nativeMic',e=>{
 startingMic=false;
 if(e.detail==='started'){recorder={native:true};audioList();return}
 if(e.detail==='limit'){run(stopAudio);return}
 recorder=null;audioList();alert(e.detail==='denied'?'Microphone permission is required. Enable Microphone in Android app permissions to record.':'Recording failed. Check that the microphone is available.');
});
function audioList(){const area=$('recordings');area.replaceChildren();for(const clip of book.audio){const label=document.createElement('span'),a=document.createElement('audio');label.textContent=clip.name+' ';a.controls=true;a.preload='none';a.src=clip.src;area.append(label,a)}
 if(recorder){const b=document.createElement('button');b.textContent='● Recording · Stop and save';b.onclick=()=>run(stopAudio);area.append(b)}}
async function stopAudio(){
 if(recorder?.native){
  const length=NativeFiles.finishClip();let data='';
  try{if(!length)throw Error('No audio captured. Record for at least a second and check microphone access.');
  for(let offset=0;offset<length;offset+=98304){const chunk=NativeFiles.clipChunk(offset);if(!chunk)throw Error('Could not read the recording.');data+=chunk}
  book.audio.push({name:'Recording '+(book.audio.length+1),src:'data:audio/mp4;base64,'+data});await save()
  }finally{NativeFiles.discardClip();recorder=null;audioList()}return
 }
 if(recorder?.state==='recording')recorder.stop();await recordDone}
async function startAudio(){if(startingMic)return;if(recorder){await stopAudio();return}if(window.NativeFiles?.startClip){
 startingMic=true;NativeFiles.startClip();return
 }if(!navigator.mediaDevices?.getUserMedia||!window.MediaRecorder)throw Error('Recording is unavailable in this browser.')
 startingMic=true;const target=book;let stream
 try{stream=await navigator.mediaDevices.getUserMedia({audio:true});recorder=new MediaRecorder(stream)}catch(e){stream?.getTracks().forEach(t=>t.stop());throw e}finally{startingMic=false}
 const chunks=[],r=recorder;let bytes=0;r.ondataavailable=e=>{chunks.push(e.data);bytes+=e.data.size;if(bytes>=24e6&&r.state==='recording')r.stop()}
 recordDone=new Promise(resolve=>{r.onstop=async()=>{stream.getTracks().forEach(t=>t.stop());try{const src=await asData(new Blob(chunks,{type:r.mimeType}));target.audio.push({name:'Recording '+(target.audio.length+1),src});await save()}catch(e){status('Recording could not be saved.')}finally{recorder=null;audioList();resolve()}}})
 try{r.start(1000);audioList()}catch(e){stream.getTracks().forEach(t=>t.stop());recorder=null;recordDone=null;throw e}
}
$('actions').onchange=e=>{const action=e.target.value;e.target.value='';run(async()=>{
 if(action==='find'){openGrid();return}
 if(action==='pdf'){$('printout').replaceChildren(...book.pages.map(pageSVG));NativeFiles.printBook(book.name)}
 if(action==='png')await exportPNG()
 if(action==='backup')await download(new Blob([JSON.stringify({format:'inkleaf-1',book})],{type:'application/json'}),book.name+'.inkleaf')
 if(action==='image')pick('image/png,image/jpeg,image/webp',insertImage)
 if(action==='audio')await startAudio()
 if(action==='delete'&&!startingMic&&!recorder&&confirm('Delete “'+book.name+'” from this device?')){await queue;await write(book,book.version,true);book=null;dirty=false;$('home').hidden=false;$('editor').hidden=true;await list()}
})}
window.addEventListener('afterprint',()=>$('printout').replaceChildren())
async function init(){db=await new Promise((resolve,reject)=>{const r=indexedDB.open('inkleaf-notebooks',3);r.onupgradeneeded=()=>{const store=r.result.objectStoreNames.contains('books')?r.transaction.objectStore('books'):r.result.createObjectStore('books',{keyPath:'id'});if(!store.indexNames.contains('revision'))store.createIndex('revision',['id','version']);
 const meta=r.result.createObjectStore('summaries',{keyPath:'id'}),scan=store.openCursor();scan.onsuccess=()=>{const c=scan.result;if(c){meta.put(summary(c.value));c.continue()}}};r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error)});await list()
 status('Available offline')
}
$('sideFilters').append($('stars'),$('folder'),$('restore'))
$('allBooks').onclick=()=>{favorite=false;$('folder').value='';$('search').value='';$('stars').setAttribute('aria-pressed',false);list()}
$('storageHelp').onclick=()=>$('storage').showModal()
$('clearPage').onclick=()=>{if(current().items.length&&confirm('Clear every annotation on this page?')){history();current().items=[];render();save();closePanel()}};
const hold=$('holdPage');let holdTimer;
function stopHold(){clearTimeout(holdTimer);hold.classList.remove('holding')}
hold.onpointerdown=e=>{e.preventDefault();hold.setPointerCapture(e.pointerId);stopHold();hold.classList.add('holding');holdTimer=setTimeout(()=>{stopHold();book.pages.push(freshPage());go(book.pages.length-1);save()},1200)};
hold.onpointermove=e=>{const r=hold.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)stopHold()};
hold.onpointerup=hold.onpointercancel=hold.onlostpointercapture=stopHold;
hold.onkeydown=e=>{if(e.key==='Enter'){book.pages.push(freshPage());go(book.pages.length-1);save()}};
$('create').onclick=()=>$('newMenu').showModal();
$('newPdf').onclick=()=>{$('newMenu').close();$('importPdf').click()};
$('newText').onclick=()=>{$('canvas').click();editText({tool:'Text',width:4,color:'#192c4a',x:35,y:55,ex:35,ey:55},-1)};
$('newTxtFile').onclick=()=>{$('newMenu').close();pick('text/plain,.txt',async file=>{
 if(file.size>1024*1024)throw Error('Choose a text file under 1 MB.');
 const b=newBook(file.name.slice(0,120));const lines=(await file.text()).split(/\r?\n/).flatMap(line=>line.match(/.{1,65}/gu)||['']);
 b.pages=[];for(let i=0;i<lines.length;i+=38){const pg=freshPage();pg.items.push({tool:'Text',width:4,color:'#192c4a',x:35,y:55,ex:35,ey:55,text:lines.slice(i,i+38).join('\n')});b.pages.push(pg)}
 openBook(b);await save()})};
$('newPhoto').onclick=()=>{$('newMenu').close();pick('image/png,image/jpeg,image/webp',async f=>{openBook(newBook(f.name.slice(0,120)));await insertImage(f)})};
function greet(){const name=localStorage.getItem('profile-name')||'';$('nickname').value=name;$('greet').textContent=name?'Welcome back, '+name:'Welcome back';const pic=localStorage.getItem('profile-picture');$('avatar').hidden=!pic;if(pic)$('avatar').src=pic}
$('profile').onclick=()=>$('profileDialog').showModal();$('profileDialog').onclose=()=>run(async()=>{localStorage.setItem('profile-seen','1');if($('profileDialog').returnValue==='save'){
 localStorage.setItem('profile-name',$('nickname').value.trim());const f=$('photoFile').files[0];if(f){if(f.size>16e6)throw Error('Choose a smaller picture.');const img=await createImageBitmap(f),c=document.createElement('canvas');c.width=c.height=128;const size=Math.min(img.width,img.height);c.getContext('2d').drawImage(img,(img.width-size)/2,(img.height-size)/2,size,size,0,0,128,128);img.close();localStorage.setItem('profile-picture',c.toDataURL('image/jpeg',.85))}}
 $('photoFile').value='';greet()});
$('radius').oninput=()=>{$('eraseReadout').value=$('radius').value};
icon($('pin'),'Pin');$('pin').setAttribute('aria-label','Pin toolbar');$('pin').setAttribute('aria-pressed',localStorage.getItem('toolbar-pinned')==='yes');
$('pin').onclick=()=>{const on=$('pin').getAttribute('aria-pressed')!=='true';$('pin').setAttribute('aria-pressed',on);localStorage.setItem('toolbar-pinned',on?'yes':'no');wakeTools()};
for(const id of ['shapeType','laserMode','emojiChoice']){
 const select=$(id),label=select.closest('label'),group=document.createElement('div');group.className='iconChoices';group.setAttribute('role','group');group.setAttribute('aria-label',label.firstChild.textContent);
 for(const opt of select.options){const b=document.createElement('button');b.type='button';if(id==='emojiChoice')b.textContent=opt.value;else icon(b,opt.value);b.title=opt.value;b.setAttribute('aria-label',opt.value);b.setAttribute('aria-pressed',select.value===opt.value);b.onclick=e=>{e.preventDefault();select.value=opt.value;select.dispatchEvent(new Event('change'));for(const n of group.children)n.setAttribute('aria-pressed',n===b)};group.append(b)}
 select.hidden=true;label.after(group);group.dataset.for=label.dataset.for;
}
const paintFrame=()=>new Promise(r=>requestAnimationFrame(()=>setTimeout(r,0)));
let gridObserver,gridJob=0;
function setMode(on){
 reading=on;$('editor').classList.toggle('reading',on);$('modeToggle').textContent=on?'Edit':'Read';$('modeToggle').setAttribute('aria-pressed',on);
 $('modeToggle').title=on?'Return to editing':'Reading mode';
 $('tools').querySelector('[aria-label='+(on?'Laser':'Pen')+']')?.click();closePanel();wakeTools();$('objectActions').hidden=true;
}
$('modeToggle').onclick=()=>setMode(!reading);

function openGrid(){documentPanel(false);$('gridSearch').value='';$('gridDialog').showModal();gridList()}
async function gridList(){
 const job=++gridJob;$('gridProgress').textContent='Finding pages…';await paintFrame();if(job!==gridJob||!$('gridDialog').open)return;
 gridObserver?.disconnect();const wrap=$('gridCards'),q=$('gridSearch').value.trim().toLowerCase();wrap.replaceChildren();
 gridObserver=new IntersectionObserver(entries=>{if(job!==gridJob||!book)return;for(const e of entries){const preview=e.target;if(e.isIntersecting&&!preview.firstChild){preview.append(pageSVG(book.pages[+preview.dataset.index]))}else if(!e.isIntersecting)preview.replaceChildren()}},{root:wrap,rootMargin:'80px'});
 for(let i=0;i<book.pages.length;i++){if(i&&i%20===0){await paintFrame();if(job!==gridJob)return}const pg=book.pages[i];const searchable=[String(i+1),'page '+(i+1),pg.pdfText||'',...pg.items.map(o=>o.text||'')].join(' ').toLowerCase();if(q&&!searchable.includes(q))continue;
 const card=document.createElement('article'),btn=document.createElement('button'),preview=document.createElement('span');preview.className='gridPreview';preview.dataset.index=i;btn.append(preview,'Page '+(i+1));if(i===page){card.classList.add('currentPage');btn.setAttribute('aria-current','page');btn.append(' · Current')}btn.onclick=()=>{$('gridDialog').close();go(i)};card.append(btn);
 if(!reading){const actions=document.createElement('div');actions.className='gridActions';for(const [name,symbol] of [['Duplicate','⧉'],['Move earlier','↑'],['Move later','↓'],['Delete page','×']]){
 const button=document.createElement('button');button.textContent=symbol;button.title=name;button.setAttribute('aria-label',name+' '+(i+1));button.onclick=()=>{$('gridDialog').close();go(i);$('pageAct').value=name;$('pageAct').dispatchEvent(new Event('change'))};actions.append(button)}card.append(actions)}
 wrap.append(card);gridObserver.observe(preview)}
 $('gridProgress').textContent='';
 if(!wrap.children.length)wrap.textContent='No matching pages.';else if(!q)wrap.querySelector('.currentPage')?.scrollIntoView({block:'center'});
}
$('gridExit').onclick=()=>$('gridDialog').close();$('openGrid').onclick=openGrid;$('gridSearch').oninput=gridList;$('gridDialog').onclose=()=>{++gridJob;gridObserver?.disconnect();$('gridCards').replaceChildren()};
$('openHelp').onclick=()=>$('helpDialog').showModal();
async function performImport(file,target,place,anchor){
 if($('busyDialog').open)throw Error('An import is already running.');
 $('busyText').textContent='Opening '+file.name+'…';$('busyDialog').showModal();
 try{const d=await readPages(file,readPdf);if(!d.pages.length)throw Error('No pages found.');
 if(book!==target)throw Error('Notebook changed. Please select the file again.');
 if(!target){const b=newBook((d.name||file.name).slice(0,120));b.pages=d.pages;b.audio=d.audio||[];openBook(b)}
 else{let i=target.pages.indexOf(anchor);if(i<0)throw Error('Original page is no longer present.');
 i=place==='first'?0:place==='last'?target.pages.length:i+(place==='after'?1:0);
 target.pages=target.pages.slice(0,i).concat(d.pages,target.pages.slice(i));target.audio=target.audio.concat(d.audio||[]);go(i)}
 await save();status('');
 }finally{$('busyDialog').close()}
}
$('busyDialog').oncancel=e=>e.preventDefault();
function showImport(){$('placement').parentElement.hidden=!book;$('placementButtons').hidden=!book;$('importDialog').showModal()}
$('homeImport').onclick=()=>{$('newMenu').close();showImport()};$('openImport').onclick=showImport;
$('chooseImport').onclick=()=>{const target=book,place=$('placement').value,anchor=book&&current();$('importDialog').close();pick('*/*',file=>performImport(file,target,place,anchor))};
const help=document.createElement('button');help.textContent='Help';help.onclick=$('openHelp').onclick;$('storageHelp').after(help);
const symbols={openGrid:'▦',openImport:'⇩',openHelp:'?',prev:'‹',next:'›',addPage:'＋',details:'ⓘ',paper:'▤',actions:'⋯',pageAct:'▧'};
function toolButton(b,symbol,title){b.textContent=symbol;b.title=title;b.setAttribute('aria-label',title);b.classList.add('sheetTool')}
for(const id of ['openGrid','openImport','openHelp','prev','next','addPage','details']){const b=$(id);toolButton(b,symbols[id],b.getAttribute('aria-label')||b.textContent)}
const mainBar=document.createElement('div');mainBar.className='sheetTools';mainBar.setAttribute('role','toolbar');mainBar.setAttribute('aria-label','Page tools');$('documentPanel').prepend(mainBar);
$('pages').hidden=true;
for(const id of ['prev','openGrid','next','addPage','openImport','details','openHelp'])mainBar.append($(id));
$('openImport').textContent='⇩ Import';
$('dock').insertBefore($('undo'),$('tools'));$('dock').insertBefore($('redo'),$('tools'));
for(const select of document.querySelectorAll('select:not([hidden])')){
 const parent=select.parentElement,insideDoc=!!select.closest('#documentPanel');
 if(insideDoc){
  const trigger=document.createElement('button');toolButton(trigger,symbols[select.id],select.getAttribute('aria-label'));trigger.dataset.source=select.id;mainBar.append(trigger);
  const g=bindChoices(select,parent);g.hidden=true;trigger.onclick=e=>{e.stopPropagation();const closed=g.hidden;for(const other of $('documentPanel').querySelectorAll('.buttonChoices'))other.hidden=true;g.hidden=!closed};select.onfocus=()=>trigger.focus();
 }else{
  const host=document.createElement('div');if(parent.tagName==='LABEL'){parent.after(host);if(parent.dataset.for)host.dataset.for=parent.dataset.for;if(parent.closest('#importDialog'))host.id='placementButtons'}
  else select.after(host);
  bindChoices(select,host);
 }
}
$('documentPanel').addEventListener('click',e=>{if(e.target.closest('.buttonChoices'))documentPanel(false)});
$('docPaste').onclick=()=>{if(clipboard.length)$('pasteItems').click();else status('Copy a lasso selection first.')};
$('docSearch').onclick=openGrid;
greet();
run(async()=>{
 try{await init()}finally{
  const splash=$('launchScreen');splash.classList.add('ready');
  if(!matchMedia('(prefers-reduced-motion: reduce)').matches)await splash.animate([{opacity:1},{opacity:0}],{duration:140}).finished;
  splash.remove()
 }
 if(!localStorage.getItem('profile-seen'))$('profileDialog').showModal()
})
