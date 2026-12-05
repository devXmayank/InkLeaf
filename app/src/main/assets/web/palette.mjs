// Stroke icons share one view box so the floating palette stays compact.
const paths={
 Triangle:'M12 3l10 18H2z',Diamond:'M12 2l10 10-10 10L2 12z',Arrow:'M3 20L20 3M10 3h10v10',Star:'M12 2l3 7 7 1-5 5 1 7-6-4-6 4 1-7-5-5 7-1z',Hexagon:'M7 3h10l5 9-5 9H7l-5-9z',Trail:'M2 16q5-16 11-5t9-4',Dot:'M16 12a4 4 0 1 1-8 0 4 4 0 1 1 8 0',Ring:'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0',Pin:'M8 3h9l-2 5 4 5H6l4-5z M12 13v9',
 Shapes:'M3 12l5-9 5 9z M12 13h9v8h-9z', Sticky:'M3 4h17v11l-6 6H3z M14 21v-6h6',Emoji:'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0 M7 14q5 7 10 0 M8 9h1 M15 9h1',Ruler:'M2 15L16 2l6 6L8 22z M7 11l3 3 M11 7l3 3',Image:'M3 4h18v16H3z M4 17l5-6 4 4 3-4 5 6',Mic:'M9 5a3 3 0 0 1 6 0v7a3 3 0 0 1-6 0z M5 11a7 7 0 0 0 14 0 M12 18v4 M8 22h8',
 Pen:'M4 19l2-6L16 3l5 5L11 18l-7 2z M7 13l4 4 M14 5l5 5',
 Fountain:'M4 20l3-9 8-5 3 3-5 8-9 3z M4 20l6-6 M15 6l2-3 5 5-4 1',
 Highlighter:'M4 18l4-5 5 4-4 4H4z M8 13l8-10 5 4-8 10',
 Eraser:'M3 14l9-10q1-1 2 0l6 6q1 1 0 2l-8 8H9z M7 10l9 8 M12 20h9',
 Line:'M4 19L20 4',Rectangle:'M4 5h16v14H4z',Ellipse:'M21 12a9 7 0 1 1-18 0 9 7 0 1 1 18 0',
 Text:'M4 6V4h16v2 M12 4v16 M8 20h8',Tape:'M4 7l15-2 2 12-15 2z M8 9l2-1 M12 8l2-1',
 Reveal:'M2 12q10-14 20 0-10 14-20 0z M15 12a3 3 0 1 1-6 0 3 3 0 1 1 6 0',
 Move:'M12 2v20M2 12h20 M9 5l3-3 3 3 M9 19l3 3 3-3 M5 9l-3 3 3 3 M19 9l3 3-3 3',
 Lasso:'M6 16C0 10 6 3 13 4c13 1 9 13 0 14-8 1-10-6-6-6 5 0 2 9 0 10',
 Laser:'M4 20l9-9 2 2-9 9z M15 8l3-4 M18 10l4-1 M12 6V2',
 Hand:'M7 13V6q1-3 3 0v5-7q2-3 3 0v7-6q2-2 3 0v6-4q2-2 3 0v7c0 9-10 10-13 3l-3-4q0-3 2-2z',
 Settings:'M3 6h6m5 0h7 M3 12h12m5 0h2 M3 18h3m5 0h10 M9 3v6 M15 9v6 M7 15v6',
 Undo:'M4 9h10a6 6 0 0 1 0 12 M4 9l5-5 M4 9l5 5',
 Redo:'M20 9H10a6 6 0 0 0 0 12 M20 9l-5-5 M20 9l-5 5',
 Delete:'M4 6h16 M8 6V3h8v3 M6 6l1 15h10l1-15 M10 10v7 M14 10v7'
}
export function icon(button,name){
 const ns='http://www.w3.org/2000/svg',svg=document.createElementNS(ns,'svg'),path=document.createElementNS(ns,'path');
 svg.setAttribute('viewBox','0 0 24 24');svg.setAttribute('aria-hidden','true');
 path.setAttribute('d',paths[name]);svg.append(path);button.replaceChildren(svg);button.classList.add('iconButton');button.title=name;button.setAttribute('aria-label',name);
}
export function stabilized(points,level){
 if(!level||points.length<3)return points;
 const weight=level===2?.32:.18;
 return points.map((p,i)=>{
  if(!i||i===points.length-1)return p;
  const a=points[i-1],b=points[i+1];
  // Bound the correction so a long sample interval cannot round off a letter.
  const dx=(a[0]+b[0]-2*p[0])*weight,dy=(a[1]+b[1]-2*p[1])*weight;
  const factor=Math.min(1,(level===2?2.6:1.5)/(Math.hypot(dx,dy)||1));
  return [p[0]+dx*factor,p[1]+dy*factor,p[2]*(1-2*weight)+(a[2]+b[2])*weight];
 });
}
export function laserNode(mode,points,color,radius){
 const ns='http://www.w3.org/2000/svg',[x,y]=points[points.length-1];
 const node=document.createElementNS(ns,mode==='Trail'?'polyline':'circle');
 const attrs=mode==='Trail'?{points:points.map(p=>p.slice(0,2).join(',')).join(' '),fill:'none'}:{cx:x,cy:y,r:radius,fill:mode==='Ring'?'none':color};
 for(const [k,v] of Object.entries({...attrs,stroke:color,'stroke-width':mode==='Trail'?radius:mode==='Ring'?Math.max(1.5,radius*.12):0,'stroke-linecap':'round','stroke-linejoin':'round','pointer-events':'none'}))node.setAttribute(k,v);
 const group=document.createElementNS(ns,'g'),edge=node.cloneNode();
 edge.setAttribute('stroke','#ffffff');edge.setAttribute('stroke-width',Number(node.getAttribute('stroke-width'))+(mode==='Trail'?Math.min(1,radius*.28):2.4));
 group.style.color=color;group.classList.add('laserMark');group.append(edge,node);return group;
}
