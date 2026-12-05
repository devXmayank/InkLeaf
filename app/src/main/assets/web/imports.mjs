import {freshPage,validBook} from './model.mjs'
export function textPages(text){
 const lines=text.split(/\r?\n/).flatMap(line=>line.match(/.{1,65}/gu)||['']);
 const pages=[];
 for(let i=0;i<lines.length;i+=38){const pg=freshPage();pg.items.push({tool:'Text',width:4,color:'#192c4a',x:35,y:55,ex:35,ey:55,text:lines.slice(i,i+38).join('\n')});pages.push(pg)}
 return pages;
}
let zipLoader;
async function office(file,ext){
 zipLoader??=new Promise((resolve,reject)=>{const s=document.createElement('script');s.src='./vendor/jszip.min.js';s.onload=resolve;s.onerror=()=>{zipLoader=null;reject(Error('Office reader unavailable'))};document.head.append(s)});
 await zipLoader;const zip=await window.JSZip.loadAsync(file);
 const xml=s=>{const doc=new DOMParser().parseFromString(s,'application/xml');if(doc.querySelector('parsererror'))throw Error('Invalid Office document.');return doc};
 let budget=12e6;
 async function part(name){const entry=zip.file(name);if(!entry||entry._data.uncompressedSize>budget)throw Error('Missing or oversized Office content.');budget-=entry._data.uncompressedSize;return xml(await entry.async('string'))}
 let files=['word/document.xml'];
 if(ext==='pptx'){
 const rel=await part('ppt/_rels/presentation.xml.rels'),pres=await part('ppt/presentation.xml');
 const map=new Map(Array.from(rel.getElementsByTagNameNS('*','Relationship'),r=>[r.getAttribute('Id'),r.getAttribute('Target')]));
 files=Array.from(pres.getElementsByTagNameNS('*','sldId'),s=>{
 const target=map.get(s.getAttribute('r:id'));if(!/^\/?(?:ppt\/)?slides\/slide\d+\.xml$/.test(target))throw Error('Unsupported slide reference.');
 return 'ppt/'+target.replace(/^\/?(?:ppt\/)?/,'')});
 }
 const pages=[];for(const f of files){const doc=await part(f);const paragraphs=Array.from(doc.getElementsByTagNameNS('*','p'),p=>Array.from(p.getElementsByTagNameNS('*','t'),n=>n.textContent).join(''));
 pages.push(...textPages(paragraphs.join('\n')))}return pages
}
export async function readPages(file,readPdf){
 const ext=file.name.split('.').pop().toLowerCase();
 if(ext==='pdf')return readPdf(file);
 if(file.size>(ext==='inkleaf'?300e6:32e6))throw Error('File exceeds the tablet import size limit.');
 if(ext==='inkleaf'){const d=JSON.parse(await file.text());if(d.format!=='inkleaf-1'||!validBook(d.book))throw Error('Invalid Inkleaf backup.');return d.book}
 if(['doc','ppt'].includes(ext))throw Error('Save the file as DOCX, PPTX or PDF first.');
 if(['docx','pptx'].includes(ext))return {pages:await office(file,ext),audio:[]};
 if(['txt','md'].includes(ext)){if(file.size>1e6)throw Error('Text file exceeds 1 MB.');return {pages:textPages(await file.text()),audio:[]}}
 if(['png','jpg','jpeg','webp'].includes(ext)){const img=await createImageBitmap(file);try{const k=Math.min(1,1600/Math.max(img.width,img.height));const c=document.createElement('canvas');c.width=Math.max(1,Math.round(img.width*k));c.height=Math.max(1,Math.round(img.height*k));c.getContext('2d').drawImage(img,0,0,c.width,c.height);return {pages:[{w:c.width,h:c.height,paper:'Blank',items:[{tool:'Image',width:1,color:'#000000',x:0,y:0,ex:c.width,ey:c.height,src:c.toDataURL()}]}],audio:[]}}finally{img.close()}}
 throw Error('Choose a PDF, image, Inkleaf, TXT, MD, DOCX or PPTX file.')
}
