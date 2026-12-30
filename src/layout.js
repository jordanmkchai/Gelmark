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
// Cache a small luminance map per image. The display filter is evaluated
// separately so it never affects the pixels or colours of a saved JPG.
const maps=new WeakMap()
function sampleLight(photo,x,y,brightness,contrast){
  let pixels=maps.get(photo)
  const n=128
  if(!pixels){
    const c=document.createElement('canvas')
    c.width=c.height=n
    const ctx=c.getContext('2d')
    ctx.drawImage(photo,0,0,n,n)
    pixels=ctx.getImageData(0,0,n,n).data
    maps.set(photo,pixels)
  }
  const j=4*(clamp(Math.floor(y*n),0,n-1)*n+clamp(Math.floor(x*n),0,n-1))
  const luma=.2126*pixels[j]+.7152*pixels[j+1]+.0722*pixels[j+2]
  return (luma*brightness/100-127.5)*contrast/100+127.5>129
}
const fitText=(value,w,sz)=>Math.min(sz,w*91/Math.max(1,metric.measureText(value).width))
// Keep the ID itself at its well. Prefer a space or a separator near the
// middle, then split an unbroken ID without separating a grapheme.
const graphemes=new Intl.Segmenter(undefined,{granularity:'grapheme'})
function wrapID(value,w,sz){
  const single=fitText(value,w,sz)
  if(single>=.68*sz||value.length>256)return [value]
  const breaks=Array.from(graphemes.segment(value),part=>part.index).slice(1)
  const mid=value.length/2
  const cost=i=>Math.abs(i-mid)+(/[\s_./-]/.test(value[i-1])?0:mid*.45)
  const at=breaks.sort((a,b)=>cost(a)-cost(b))[0]
  if(!at)return [value]
  const pair=[value.slice(0,at),value.slice(at)]
  return pair.every(line=>fitText(line.trim(),w,sz*.77)>single)?pair:[value]
}
export function layout(gel,b,display=false) {
  const items=[]
  function text(value,cx,cy,w,sz,genotype,id){
    if(!value) return
    const light=sampleLight(gel.small,(cx+b.x)/gel.w,(cy+b.y)/gel.h,
      display?gel.brightness??100:100,display?gel.contrast??100:100)
    const color=genotype?(light?'#004B56':'#82F1D1'):(light?'#131824':'#FFFFFF')
    const halo=light?'#FFFFFF':'#101220'
    const sample=id.endsWith(' ID')
    const lines=sample?wrapID(value,w,sz):[value]
    const size=Math.min(...lines.map(line=>fitText(line.trim(),w,lines.length===2?sz*.77:sz)))
    const key=id.split(' ')[0],keySize=fitText(key,w,sz)
    const needsKey=size<.64*sz&&size<keySize&&id!=='Date'
    const short=needsKey&&!sample
    items.push({value,cx,cy,w,size,color,halo,id,short,needsKey,key,keySize,
      lines:lines.map((text,i)=>({text,y:cy+(i-(lines.length-1)/2)*size*1.1}))})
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
      text(id,cx,cy-u*.412,p*.92,u*.294,false,name(k,i)+' ID')
      text(gt,cx,cy+u*.4,p*.92,u*.255,true,name(k,i)+' genotype')
    }
  })
  if(gel.date) {
    const sz=dateSize(gel),w=sz*5.85
    text(gel.date,b.w-w/2-sz*.78,sz*1.2,w,sz,false,'Date')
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
// A separate key keeps the original photo clear. If the key cannot fit,
// preserve the full inline text and warn before saving.
function legend(items){
  const lines=[]
  metric.font='bold 100px Arial'
  for(const item of items.filter(t=>t.needsKey)){
    const chunks=[]
    let chunk=''
    for(const ch of item.value){
      if(metric.measureText(chunk+ch).width*.2>440){chunks.push(chunk);chunk=''}
      chunk+=ch
      if(chunks.length>40)return null
    }
    lines.push({id:item.id,chunks:[...chunks,chunk]})
  }
  return lines.reduce((y,l)=>y+42+l.chunks.length*25,70)>HEIGHT-20?null:lines
}
export function preview(gel,b,photo,canvas) {
  const width=canvas.width=WIDTH,height=canvas.height=HEIGHT
  const items=layout(gel,b),lines=legend(items)
  const c=canvas.getContext('2d'),{x,y,scale}=placement(b,width-(lines?.length?500:0),height)
  const refs=!!lines?.length
  c.fillStyle='black';c.fillRect(0,0,width,height)
  c.save()
  c.translate(x,y);c.scale(scale,scale)
  c.imageSmoothingQuality="high"
  c.drawImage(photo,0,0,b.w,b.h)
  c.textBaseline='middle';c.textAlign='center'
  c.lineJoin='round'
  for(const t of items){
    const size=refs&&t.short?t.keySize:t.size
    const lines=refs&&t.short?[{text:t.key,y:t.cy}]:t.lines
    c.fillStyle=t.color
    c.font='bold '+size+'px Arial'
    c.lineWidth=size*.18
    c.strokeStyle=t.halo
    for(const {text,y} of lines){
      c.strokeText(text.trim(),t.cx,y)
      c.fillText(text.trim(),t.cx,y)
    }
  }
  c.restore()
  if(refs){
    const left=width-470
    c.fillStyle='#131420';c.fillRect(width-500,0,500,height)
    c.fillStyle='white';c.font='bold 26px Arial';c.fillText('Label key',left,46)
    let y=76
    for(const line of lines){
      c.fillStyle='#B6C6FF';c.font='bold 18px Arial';c.fillText(line.id,left,y+16)
      c.fillStyle='white';c.font='bold 20px Arial'
      y+=42
      for(const chunk of line.chunks){c.fillText(chunk,left,y);y+=25}
    }
  }
  return !lines?'Too many long labels for a key. Some labels will be small. Export Excel for full text.':
    refs?'The JPG key also lists long labels in full.':''
}
