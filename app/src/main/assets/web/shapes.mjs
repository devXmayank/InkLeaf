export const extraShapes=['Triangle','Diamond','Arrow','Star','Hexagon'];
export function vertices(o){
 const {x,y,ex,ey}=o,l=Math.min(x,ex),t=Math.min(y,ey),w=Math.abs(ex-x),h=Math.abs(ey-y);
 if(o.tool==='Arrow'){const theta=Math.atan2(ey-y,ex-x),length=Math.min(24,Math.hypot(ex-x,ey-y)*.35);
 const wing=a=>[ex-length*Math.cos(theta+a),ey-length*Math.sin(theta+a)];return [[x,y],[ex,ey],wing(.55),[ex,ey],wing(-.55)]}
 let pts;
 if(o.tool==='Triangle')pts=[[.5,0],[1,1],[0,1]];
 if(o.tool==='Diamond')pts=[[.5,0],[1,.5],[.5,1],[0,.5]];
 if(o.tool==='Hexagon')pts=[[.25,0],[.75,0],[1,.5],[.75,1],[.25,1],[0,.5]];
 if(o.tool==='Star')pts=Array.from({length:10},(_,i)=>{const a=i*Math.PI/5-Math.PI/2,r=i%2?.22:.5;return [.5+r*Math.cos(a),.5+r*Math.sin(a)]});
 return [...pts,pts[0]].map(([a,b])=>[l+w*a,t+h*b])
}
