import {extraShapes,vertices} from './shapes.mjs'
import {stabilized} from './palette.mjs'
const NS='http://www.w3.org/2000/svg'
export function el(name,attrs={}){const node=document.createElementNS(NS,name);for(const [k,v] of Object.entries(attrs))node.setAttribute(k,v);return node}
// Each segment has round ends. Direction changes and overlapping loops stay filled.
const batchSize=32;
function nibPath(points,o){
 const samples=stabilized(points,o.smoothing),path=[];
 const fmt=n=>Number(n.toFixed(3));
 for(let i=0;i<samples.length;i++){
  const [x,y,pressure]=samples[i],[u,v,q]=samples[Math.min(i+1,samples.length-1)];
  const dx=u-x,dy=v-y,len=Math.hypot(dx,dy);
  if(!len&&samples.length>1)continue;
  const tilt=len?Math.abs(dx-dy)/(len*Math.SQRT2):.5;
  const r=fmt(o.width*(o.nib==='fountain'?.23+.30*(pressure+q)/2+.52*tilt:.27+.45*(pressure+q)/2));
  const nx=len?-dy*r/len:r,ny=len?dx*r/len:0;
  path.push('M',fmt(x+nx),fmt(y+ny),'L',fmt(u+nx),fmt(v+ny),'A',r,r,0,0,0,fmt(u-nx),fmt(v-ny),'L',fmt(x-nx),fmt(y-ny),'A',r,r,0,0,0,fmt(x+nx),fmt(y+ny),'Z');
 }
 return path.join(' ');
}
export function paintPen(group,o,state){
 if(state.count===o.points.length)return;
 state.count=o.points.length;
 state.tip?.remove();
 const batch=(points)=>el('path',{d:nibPath(points,o),fill:o.color});
 while(o.points.length-state.start>batchSize){
  group.append(batch(o.points.slice(state.start,state.start+batchSize+1)));state.start+=batchSize;
 }
 state.tip=batch(o.points.slice(state.start));group.append(state.tip);
}
export function shape(o){
 if(o.tool==='Pen'&&o.inkVersion===2){const group=el('g');paintPen(group,o,{start:0});return group}
 const {tool,x,y,ex,ey,width,color}=o
 const l=Math.min(x,ex),t=Math.min(y,ey),w=Math.abs(x-ex),h=Math.abs(y-ey)
 const ink={stroke:color,'stroke-width':width,fill:'none','stroke-linecap':'round','stroke-linejoin':'round'}
 if(tool==='Pen'||tool==='Highlighter'){
  const p=stabilized(o.points,o.smoothing)
  if(tool==='Highlighter')return el('polyline',{...ink,points:p.map(v=>v.slice(0,2).join(',')).join(' '),'stroke-width':width*4,opacity:.44,style:'mix-blend-mode:multiply'})
  const group=el('g',{fill:color})
  // A pressure-sensitive outline with round ends keeps each stroke a single selectable object.
  const left=[],right=[]
  for(let i=0;i<p.length;i++){
   const a=p[Math.max(0,i-1)],b=p[Math.min(p.length-1,i+1)],dx=b[0]-a[0],dy=b[1]-a[1],d=Math.hypot(dx,dy)||1
   const [px,py,pressure]=p[i],r=width*(o.nib==='fountain' ? .12+.25*pressure+1.45*Math.abs((dx-dy)/(d*Math.SQRT2)) : .24+.58*pressure)
   left.push([px-dy/d*r,py+dx/d*r]);right.push([px+dy/d*r,py-dx/d*r])
   if(i===0||i===p.length-1)group.append(el('circle',{cx:px,cy:py,r}))
  }
  group.append(el('polygon',{points:left.concat(right.reverse()).map(v=>v.join(',')).join(' ')}));return group
 }
 if(extraShapes.includes(tool))return el('polyline',{...ink,points:vertices(o).map(p=>p.join(',')).join(' ')})
 if(tool==='Line')return el('line',{...ink,x1:x,y1:y,x2:ex,y2:ey})
 if(tool==='Ellipse')return el('ellipse',{...ink,cx:l+w/2,cy:t+h/2,rx:w/2,ry:h/2})
 if(tool==='Image')return el('image',{x:l,y:t,width:w,height:h,href:o.src})
 if(tool==='Text'){
  const group=el('g'),size=o.emoji?42:Math.max(20,width*5),lines=o.text.split('\n');
  if(o.sticky&&o.pad){group.append(el('rect',{x,y,width:210,height:160,rx:8,fill:'#ffe696',stroke:'#caa74a','stroke-width':1}));return group}
  if(o.sticky)group.append(el('rect',{x:x-8,y:y-size,rx:5,width:Math.max(120,...lines.map(l=>l.length*size*.72))+16,height:lines.length*size*1.25+12,fill:'#ffe9a1'}));
  const n=el('text',{x,y,fill:o.sticky?'#222b38':color,'font-family':'sans-serif','font-size':size});
  for(const [i,line] of lines.entries()){const span=el('tspan',{x,y:y+i*size*1.25});span.textContent=line; n.append(span)}group.append(n);return group
 }
 return el('rect',{...ink,x:l,y:t,width:Math.max(w,2),height:Math.max(h,2),fill:tool==='Tape'?color:'none',opacity:tool==='Tape'&&o.revealed?.12:1})
}
export function pageSVG(p){
 const svg=el('svg',{xmlns:NS,viewBox:'0 0 '+p.w+' '+p.h,width:p.w,height:p.h})
 svg.append(el('rect',{width:'100%',height:'100%',fill:p.color||'#fff'}))
 if(p.bg)svg.append(el('image',{href:p.bg,width:p.w,height:p.h}))
 else if(p.paper!=='Blank'){
  const step=p.paper==='Dotted'||p.paper==='Grid'?24:36
  const defs=el('defs'),id='paper'+crypto.randomUUID(),pattern=el('pattern',{id,width:step,height:step,patternUnits:'userSpaceOnUse'})
  pattern.append(p.paper==='Dotted'?el('circle',{cx:2,cy:2,r:1.3,fill:'#b9c9c1'}):el('path',{d:'M0 .6H'+step+(p.paper==='Grid'?'M.6 0V'+step:''),fill:'none',stroke:'#cbd9d2'}))
  defs.append(pattern);svg.append(defs,el('rect',{width:p.w,height:p.h,fill:'url(#'+id+')'}))
  if(p.paper==='Cornell')svg.append(el('path',{d:'M'+p.w*.28+' 0V'+p.h*.8+'M0 '+p.h*.8+'H'+p.w,stroke:'#a67170','stroke-width':2,fill:'none'}))
 }
 p.items.forEach((o,i)=>{const n=shape(o);n.dataset.item=i;svg.append(n)});return svg
}
