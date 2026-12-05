import {extraShapes,vertices} from './shapes.mjs'
export const tools = ['Pen','Fountain','Highlighter','Eraser','Shapes','Text','Sticky','Emoji','Tape','Reveal','Move','Lasso','Ruler','Image','Mic','Laser','Hand']
export const papers = ['Blank','Ruled','Grid','Dotted','Cornell']
export const freshPage = () => ({w:900,h:1200,paper:'Ruled',items:[]})
export function validBook(b){
 const str=(s,n)=>typeof s==='string'&&s.length<=n
 const coord=n=>Number.isFinite(n)&&Math.abs(n)<=50000
 const png=s=>typeof s==='string'&&s.startsWith('data:image/png;base64,')&&s.length<48e6
 const item=o=>{
  if(!o||![...extraShapes,'Pen','Highlighter','Line','Rectangle','Ellipse','Text','Tape','Image'].includes(o.tool)||!/^#[0-9a-f]{6}$/i.test(o.color)||!Number.isFinite(o.width)||o.width<1||o.width>24)return false
  if(![o.x,o.y,o.ex,o.ey].every(coord))return false
  if(['Pen','Highlighter'].includes(o.tool))return Array.isArray(o.points)&&o.points.length<=100000&&o.points.every(p=>Array.isArray(p)&&p.length===3&&p.every(coord)&&p[2]>=0&&p[2]<=1)
  if(o.tool==='Text')return str(o.text,4000)
  if(o.tool==='Image')return png(o.src)
  return true
 }
 return b&&str(b.name,120)&&b.name.trim()&&str(b.folder,100)&&str(b.tags,180)&&Array.isArray(b.pages)&&b.pages.length>0&&b.pages.every(p=>p&&[p.w,p.h].every(n=>Number.isFinite(n)&&n>=1&&n<=4000)&&papers.includes(p.paper)&&(!p.color||/^#[a-f0-9]{6}$/i.test(p.color))&&(!p.pdfText||str(p.pdfText,250000))&&(!p.bg||png(p.bg))&&Array.isArray(p.items)&&p.items.every(item))&&Array.isArray(b.audio)&&b.audio.every(a=>a&&str(a.name,120)&&typeof a.src==='string'&&/^data:audio\/(webm|ogg|mp4)(;codecs=[a-z0-9.,-]+)?;base64,/i.test(a.src))
}
