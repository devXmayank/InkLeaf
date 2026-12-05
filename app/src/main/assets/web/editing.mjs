export function shifted(o,dx,dy){
 const moved={...o,x:o.x+dx,y:o.y+dy,ex:o.ex+dx,ey:o.ey+dy};
 if(o.points)moved.points=o.points.map(([x,y,p])=>[x+dx,y+dy,p]);
 return moved;
}
export function bindChoices(select,host,renderIcon){
 const group=document.createElement('div');group.className='buttonChoices';group.setAttribute('role','group');
 group.setAttribute('aria-label',select.getAttribute('aria-label')||select.parentElement.firstChild.textContent.trim()||select.id);
 function refresh(){
  group.replaceChildren();
  for(const option of select.options){
   if(!option.value&&select.id!=='folder')continue;
   const b=document.createElement('button');b.type='button';b.textContent=option.text;b.title=option.text;
   renderIcon?.(b,option);b.setAttribute('aria-label',option.text);b.setAttribute('aria-pressed',option.selected);
   b.onclick=e=>{e.preventDefault();select.value=option.value;select.dispatchEvent(new Event('change',{bubbles:true}));refresh()};
   group.append(b);
  }
 }
 select.hidden=true;host.append(group);refresh();select.addEventListener('change',refresh);
 new MutationObserver(refresh).observe(select,{childList:true});return group;
}
export function cropEditor(obj,onCommit){
 const dialog=document.getElementById('cropEditor'),image=document.getElementById('cropPhoto'),frame=document.getElementById('cropFrame');
 let crop=[0,0,1,1],start=null;
 function show(){const [x,y,w,h]=crop;Object.assign(frame.style,{left:x*100+'%',top:y*100+'%',width:w*100+'%',height:h*100+'%'})}
 function point(e){const r=image.getBoundingClientRect();return [Math.max(0,Math.min(1,(e.clientX-r.left)/r.width)),Math.max(0,Math.min(1,(e.clientY-r.top)/r.height))]}
 image.src=obj.src;show();dialog.returnValue='';dialog.showModal();
 image.onpointerdown=e=>{start=point(e);image.setPointerCapture(e.pointerId)};
 image.onpointermove=e=>{if(!start)return;const [x,y]=point(e);crop=[Math.min(start[0],x),Math.min(start[1],y),Math.abs(x-start[0]),Math.abs(y-start[1])];show()};
 image.onpointerup=image.onpointercancel=()=>{start=null};
 document.getElementById('cropReset').onclick=()=>{crop=[0,0,1,1];show()};
 dialog.onclose=()=>{if(dialog.returnValue!=='apply'||!image.naturalWidth||crop[2]<.005||crop[3]<.005)return;
 const [x,y,w,h]=crop,c=document.createElement('canvas');c.width=Math.max(1,Math.round(image.naturalWidth*w));c.height=Math.max(1,Math.round(image.naturalHeight*h));c.getContext('2d').drawImage(image,image.naturalWidth*x,image.naturalHeight*y,image.naturalWidth*w,image.naturalHeight*h,0,0,c.width,c.height);
 const dw=obj.ex-obj.x,dh=obj.ey-obj.y;onCommit({...obj,src:c.toDataURL(),x:obj.x+x*dw,y:obj.y+y*dh,ex:obj.x+(x+w)*dw,ey:obj.y+(y+h)*dh});
 };
}
