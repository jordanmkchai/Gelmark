import {WIDTH,HEIGHT} from './jpeg.js'
export const clamp=(v,lo,hi)=>Math.max(lo,Math.min(hi,v))
export const letter=r=>String.fromCharCode(65+r)
export const name=(r,i)=>letter(r)+String(i+1).padStart(2,'0')
export const count=gel=>gel.rows.reduce((s,r)=>s+r.n,0)
export const photoBounds=(gel,trim=true)=>trim?gel.crop:{x:0,y:0,w:gel.w,h:gel.h}
const dateSize=gel=>Math.min(gel.crop.w*.020,gel.crop.h*.043)
export const labelUnit=(gel,r)=>Math.min((r.x2-r.x)/(r.n-1),gel.crop.h/gel.rows.length*.31,gel.crop.w*.083)
// Give tightly cropped images enough room on either side of the actual
// slots. Keep the same frame as the user types or clears annotations.
export function box(gel,trim=true){
  const raw=photoBounds(gel,trim)
  let top=raw.y,bottom=raw.y+raw.h
  for(const r of gel.rows){
    const clearance=.64*labelUnit(gel,r)
    top=Math.min(top,Math.floor(Math.min(r.y,r.y2)-clearance-(gel.date?dateSize(gel)*2.05:0)))
    bottom=Math.max(bottom,Math.ceil(Math.max(r.y,r.y2)+clearance))
  }
  return {...raw,y:top,h:bottom-top}
}
export function center(row,i){
  const t=i/(row.n-1)
  return [row.x+t*(row.x2-row.x),row.y+t*(row.y2-row.y)]
}
const metric=document.createElement('canvas').getContext('2d')
metric.font='bold 100px Arial'
export function layout(gel,b) {
  const items=[]
  const white=gel.light?'#131824':'#FFFFFF', mint=gel.light?'#004B56':'#82F1D1'
  function text(value,cx,cy,w,sz,color,id){
    if(!value) return
    const size=Math.min(sz,w*91/Math.max(1,metric.measureText(value).width))
    items.push({value,cx,cy,w,size,color,id})
  }
  gel.rows.forEach((r,k)=>{
    const p=(r.x2-r.x)/(r.n-1)
    const u=labelUnit(gel,r)
    for(let i=0;i<r.n;i++){
      const ref=r.analysis?.ladders.find(l=>l.i===i)
      const id=r.cells[i]?.[0].trim()||(ref?'M':'')
      const gt=r.cells[i]?.[1].trim()||(ref?.step?ref.step+' bp':'')
      if(!id&&!gt) continue
      const [x,y]=center(r,i)
      const cx=clamp(x-b.x,p*.46,b.w-p*.46)
      const cy=y-b.y
      text(id,cx,cy-u*.412,p*.92,u*.294,white,name(k,i)+' ID')
      text(gt,cx,cy+u*.4,p*.92,u*.255,mint,name(k,i)+' genotype')
    }
  })
  if(gel.date) {
    const sz=dateSize(gel),w=sz*5.85
    text(gel.date,b.w-w/2-sz*.78,sz*1.2,w,sz,white,'Date')
  }
  return items
}
export function cropImage(image,gel,b,out) {
  const sx=image.width/gel.w,sy=image.height/gel.h
  out.width=Math.max(1,Math.round(b.w*sx))
  out.height=Math.max(1,Math.round(b.h*sy))
  const ctx=out.getContext('2d'),raw=photoBounds(gel,gel.trim)
  ctx.fillStyle=gel.light?'#fff':'#000'
  ctx.fillRect(0,0,out.width,out.height)
  ctx.drawImage(image,raw.x*sx,raw.y*sy,raw.w*sx,raw.h*sy,0,(raw.y-b.y)*out.height/b.h,out.width,raw.h*out.height/b.h)
  return out
}
function placement(b,w,h) {
  const scale=Math.min(w/b.w,h/b.h)
  return {x:(w-b.w*scale)/2,y:(h-b.h*scale)/2,scale}
}
export function preview(gel,b,photo,canvas) {
  const width=canvas.width=WIDTH,height=canvas.height=HEIGHT
  const c=canvas.getContext('2d'),{x,y,scale}=placement(b,width,height)
  c.fillStyle='black';c.fillRect(0,0,width,height)
  c.translate(x,y);c.scale(scale,scale)
  c.imageSmoothingQuality="high"
  c.drawImage(photo,0,0,b.w,b.h)
  c.textBaseline='middle';c.textAlign='center'
  for(const {cx,cy,size,value,color} of layout(gel,b)){
    c.fillStyle=color
    c.font='bold '+size+'px Arial'
    c.fillText(value,cx,cy)
  }
}
