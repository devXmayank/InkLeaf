import {extraShapes,vertices} from './shapes.mjs'
// A swept circle covers the entire interval between stylus samples.
function pointDistance(p,a,b){
 const dx=b[0]-a[0],dy=b[1]-a[1],len=dx*dx+dy*dy;
 const t=len?Math.max(0,Math.min(1,((p[0]-a[0])*dx+(p[1]-a[1])*dy)/len)):0;
 return Math.hypot(p[0]-a[0]-t*dx,p[1]-a[1]-t*dy);
}
function crosses(a,b,c,d,r){
 const cross=(p,q,k)=>(q[0]-p[0])*(k[1]-p[1])-(q[1]-p[1])*(k[0]-p[0]);
 if(cross(a,b,c)*cross(a,b,d)<0&&cross(c,d,a)*cross(c,d,b)<0)return true;
 return Math.min(pointDistance(a,c,d),pointDistance(b,c,d),pointDistance(c,a,b),pointDistance(d,a,b))<=r;
}
export function eraseHit(o,box,a,b,r){
 r+=o.tool==='Highlighter'?o.width*2:o.width;
 if(Math.max(a[0],b[0])+r<box.x||Math.min(a[0],b[0])-r>box.x+box.width||Math.max(a[1],b[1])+r<box.y||Math.min(a[1],b[1])-r>box.y+box.height)return false;
 if(extraShapes.includes(o.tool)){const pts=vertices(o);return pts.slice(1).some((v,i)=>crosses(a,b,pts[i],v,r))}
 if(o.points){return o.points.some((p,i)=>crosses(a,b,p,o.points[Math.max(0,i-1)],r));}
 if(o.tool==='Line')return crosses(a,b,[o.x,o.y],[o.ex,o.ey],r);
 const {x,y,width:w,height:h}=box;
 if(o.tool==='Ellipse'){
  const rim=t=>[x+w*(1+Math.cos(t))/2,y+h*(1+Math.sin(t))/2];
  for(let i=0;i<64;i++)if(crosses(a,b,rim(i*Math.PI/32),rim((i+1)*Math.PI/32),r))return true;
  return false;
 }
 const corners=[[x,y],[x+w,y],[x+w,y+h],[x,y+h]];
 if(o.tool!=='Rectangle'&&a[0]>=x&&a[0]<=x+w&&a[1]>=y&&a[1]<=y+h)return true;
 return corners.some((p,i)=>crosses(a,b,p,corners[(i+1)%4],r));
}
