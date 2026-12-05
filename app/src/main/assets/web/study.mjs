// Preserve the surviving pieces of a pen stroke, including pressure at each cut.
export function cutInk(item,a,b,radius){
 const dx=b[0]-a[0],dy=b[1]-a[1],length=dx*dx+dy*dy;
 const inside=p=>{
  const t=length?Math.max(0,Math.min(1,((p[0]-a[0])*dx+(p[1]-a[1])*dy)/length)):0;
  return Math.hypot(p[0]-a[0]-t*dx,p[1]-a[1]-t*dy)<=radius;
 };
 const runs=[];let run=[],cut=false;
 function visit(p){if(inside(p)){cut=true;if(run.length)runs.push(run);run=[]}else run.push(p)}
 const pts=item.points;if(!pts.length)return [item];visit(pts[0]);
 for(let i=1;i<pts.length;i++){
  const p=pts[i-1],q=pts[i];
  if(Math.max(p[0],q[0])<Math.min(a[0],b[0])-radius||Math.min(p[0],q[0])>Math.max(a[0],b[0])+radius||Math.max(p[1],q[1])<Math.min(a[1],b[1])-radius||Math.min(p[1],q[1])>Math.max(a[1],b[1])+radius){visit(q);continue}
  const steps=Math.max(1,Math.ceil(Math.hypot(q[0]-p[0],q[1]-p[1])/Math.max(1,radius/3)));
  for(let j=1;j<=steps;j++)visit(p.map((n,k)=>n+(q[k]-n)*j/steps));
 }
 if(!cut)return [item];if(run.length)runs.push(run);
 return runs.map(points=>({...item,points,x:points[0][0],y:points[0][1],ex:points.at(-1)[0],ey:points.at(-1)[1]}));
}

export function makePageStack(root,desk,draw,onActive){
 let pages=[],nodes=[],index=0,raf=0;
 const observer=new IntersectionObserver(entries=>{
  for(const e of entries){
   const i=Number(e.target.dataset.page);
   if(e.target!==nodes[i])continue;
   if(e.isIntersecting&&!e.target.firstChild)e.target.append(draw(pages[i]));
   if(!e.isIntersecting&&i!==index)e.target.replaceChildren();
  }
 },{root:desk,rootMargin:'85% 0px'});
 function sync(next,i){
  index=i;
  if(next.length!==pages.length||next.some((p,k)=>p!==pages[k])){
   observer.disconnect();pages=[...next];nodes=pages.map((p,k)=>{
    const section=document.createElement('section');section.className='leaf';section.dataset.page=k;
    section.style.aspectRatio=p.w+' / '+p.h;section.setAttribute('aria-label','Page '+(k+1));return section;
   });root.replaceChildren(...nodes);nodes.forEach(n=>observer.observe(n));
  }
  nodes[i].replaceChildren(draw(next[i]));
 }
 function activate(i){index=i;if(!nodes[i].firstChild)nodes[i].append(draw(pages[i]));}
 desk.addEventListener('scroll',()=>{
  cancelAnimationFrame(raf);raf=requestAnimationFrame(()=>{
   if(!nodes.length||desk.clientHeight===0)return;
   const y=desk.getBoundingClientRect().top+desk.clientHeight*.42;
   let lo=0,hi=nodes.length-1;
   while(lo<hi){const m=(lo+hi)>>1;if(nodes[m].getBoundingClientRect().bottom<y)lo=m+1;else hi=m}
   if(lo!==index)onActive(lo);
  });
 },{passive:true});
 return {sync,activate,active:()=>nodes[index],jump:()=>{const n=nodes[index];desk.scrollTop+=n.getBoundingClientRect().top-desk.getBoundingClientRect().top-10;}};
}
