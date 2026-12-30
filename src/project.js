// Copyright (c) 2026 Jordan Chai
import {validateSeries,layouts,gelLimit,extendedPlan} from './bench.js'
import {planSettings,configuration} from './templates.js'
import {validateLadder,parseRowRules} from './bands.js'
import {saveProjectFile} from './project-file.js'

// A fixed header, UTF-8 manifest and the unmodified image bytes in order.
// Hashes catch accidental damage. A project is neither encrypted nor signed.
const magic='GELMARK\n',encoder=new TextEncoder(),decoder=new TextDecoder('utf-8',{fatal:true})
const headerSize=48,MB=1024*1024,maxBytes=1024*MB,maxManifest=16*MB
const digest=async bytes=>new Uint8Array(await crypto.subtle.digest('SHA-256',bytes))
const imageHash=async file=>Array.from(await digest(await file.arrayBuffer()),b=>b.toString(16).padStart(2,'0')).join('')
function check(ok,message='Invalid or incomplete Gelmark project.'){
  if(!ok)throw Error(message)
}
const text=s=>typeof s==='string'
const date=s=>text(s)&&/^\d{4}-\d\d-\d\d$/.test(s)
const code=s=>text(s)&&/^[0-9A-F]{8}$/.test(s)
const num=n=>Number.isFinite(n)&&Math.abs(n)<100000
const count=(n,max)=>Number.isInteger(n)&&n>=0&&n<=max
const list=(v,n)=>Array.isArray(v)&&v.length<=n
const object=x=>x!==null&&typeof x==='object'&&!Array.isArray(x)
const coords=o=>object(o)&&[o.x,o.x2,o.y,o.y2].every(num)&&o.x2>o.x&&count(o.n,96)&&o.n>=2
const frame=o=>object(o)&&count(o.w,3000)&&count(o.h,3000)&&o.w>0&&o.h>0&&object(o.crop)&&
  [o.crop.x,o.crop.y,o.crop.w,o.crop.h].every(num)&&o.crop.w>0&&o.crop.h>0&&o.crop.w<=3000&&o.crop.h<=3000
const key=k=>/^[A-Z]\d\d$/.test(k)
function validatePlan(p){
  check(object(p)&&code(p.code)&&text(p.title)&&p.title.trim()&&date(p.date)&&Number.isFinite(p.saved))
  check(['both','gel','plate'].includes(p.mode)&&['row','column','reverse','pairs'].includes(p.order)&&typeof p.compact==='boolean')
  check([12,24].includes(p.width)&&p.height===p.width*2/3&&count(p.rows,24)&&p.rows&&count(p.lanes,96)&&p.lanes>=2)
  for(const field of [p.samples,p.direct,p.roles])check(object(field)&&Object.keys(field).every(key)&&Object.values(field).every(text))
  check(Object.values(p.roles).every(r=>['positive','negative','blank','ladder'].includes(r)))
  validateSeries(p)
  if(p.analysisTemplates)p.analysisTemplates=planSettings(p.analysisTemplates)
}
function validateRow(r){
  check(coords(r)&&list(r.cells,96)&&r.cells.length===r.n&&r.cells.every(c=>list(c,2)&&c.length===2&&c.every(text)))
  if(r.bench)check(list(r.bench,r.n)&&r.bench.every(b=>object(b)&&code(b.code)&&date(b.date)&&
    (b.gelNumber==null||count(b.gelNumber,gelLimit)&&b.gelNumber>0)&&
    [b.title,b.well,b.actual,b.id,b.from,b.role].every(text)&&key(b.well)&&key(b.actual)&&(!b.from||key(b.from))))
  if(r.analysisTemplates)r.analysisTemplates=planSettings(r.analysisTemplates)
  if(r.autoCalls)check(object(r.autoCalls)&&Object.values(r.autoCalls).every(text))
  if(r.review)check(list(r.review,r.n)&&r.review.every(v=>object(v)&&text(v.why)&&list(v.values,4096)&&
    v.values.every(n=>n==null||Number.isFinite(n))&&(!v.sizes||list(v.sizes,4096)&&v.sizes.every(Number.isFinite))&&(!v.label||text(v.label))))
  const a=r.analysis
  if(!a)return
  check(list(a.ladders,r.n)&&list(a.rules,4096)&&object(a.edits)&&text(a.noBandLabel)&&object(a.limits))
  check(a.rules.every(o=>text(o.bp)&&text(o.label)))
  // A saved ladder may intentionally have no rules or calls yet.
  if(a.ruleGroups!=null){
    check(list(a.ruleGroups,r.n)&&a.ruleGroups.every(g=>object(g)&&list(g.rules,4096)&&
      g.rules.every(o=>object(o)&&text(o.bp)&&text(o.label))&&text(g.noBandLabel)&&object(g.limits)))
  }
  if(r.review||a.ruleGroups?.length)parseRowRules(a,r.n)
  for(const ref of a.ladders){
    check(count(ref.i,r.n-1)&&list(ref.marks,4096)&&ref.marks.every(m=>num(m.d)&&(m.bp===''||/^\d+$/.test(String(m.bp))&&(text(m.bp)||Number.isFinite(m.bp)))))
    check(!validateLadder(ref))
  }
  for(const [i,bands] of Object.entries(a.edits))check(count(+i,r.n-1)&&list(bands,4096)&&bands.every(b=>num(b.d)))
}
function validate(data){
  check(object(data)&&list(data.gels,512)&&list(data.plans,512)&&list(data.templates,512))
  check(data.gels.length||data.plans.length||data.templates.length,'There is nothing to save yet.')
  data.plans.forEach(validatePlan)
  check(new Set(data.plans.map(p=>p.code)).size===data.plans.length)
  data.templates=data.templates.map(configuration)
  if(!data.gels.length)return
  check(count(data.index,data.gels.length-1)&&count(data.ri,255)&&count(data.wi,96))
  for(const g of data.gels){
    const linked=data.plans.find(p=>p.code===g.planCode)
    if(g.gelNumber!=null)check(count(g.gelNumber,linked?layouts(linked).length:gelLimit)&&g.gelNumber>0)
    check(frame(g)&&frame(g.detectedFrame)&&num(g.angle)&&num(g.autoAngle)&&text(g.bg)&&text(g.name)&&
      text(g.imageId)&&/^[a-f0-9-]{36}$/i.test(g.imageId)&&(g.date===''||date(g.date)))
    check(!g.last||list(g.last,2)&&count(g.last[0],255)&&count(g.last[1],96))
    check(list(g.rows,256)&&list(g.auto,256)&&g.auto.every(coords))
    check([g.brightness,g.contrast].every(v=>v==null||num(v)))
    g.rows.forEach(validateRow)
    check(count(g.bytes,128*MB)&&g.bytes>0&&text(g.hash)&&text(g.mime)&&Number.isFinite(g.modified))
  }
}
export async function packProject({gels=[],plans=[],templates=[],index=0,ri=0,wi=0}){
  const files=gels.map(g=>g.file)
  const size=files.reduce((sum,f)=>sum+f.size,0)
  check(size<maxBytes,'Projects can be up to 1 GB. Save fewer images together.')
  // Capture this exact revision before waiting for file reads.
  const data=structuredClone({version:GELMARK_VERSION,plans,templates,index,ri,wi,
    gels:gels.map(({small,thumb,file,...g})=>({...g,bytes:file.size,mime:file.type,modified:file.lastModified}))})
  for(const [i,f] of files.entries())data.gels[i].hash=await imageHash(f)
  validate(data)
  const bytes=encoder.encode(JSON.stringify(data))
  check(bytes.length<=maxManifest&&bytes.length+headerSize+size<=maxBytes,'Project too large. Save fewer images together.')
  const header=new Uint8Array(headerSize),view=new DataView(header.buffer)
  header.set(encoder.encode(magic))
  // Older preview builds must never mistake a series for a single gel.
  // Older versions would reanalyse a mixed row using just its default rules.
  const mixed=data.gels.some(g=>g.rows.some(r=>r.analysis?.ruleGroups?.length))
  view.setUint32(8,mixed?3:data.plans.some(extendedPlan)||data.gels.some(g=>g.gelNumber>1)?2:1)
  view.setUint32(12,bytes.length)
  header.set(await digest(bytes),16)
  return new Blob([header,bytes,...files],{type:'application/octet-stream'})
}
export async function openProjectFile(file){
  check(file.size>=headerSize&&file.size<=maxBytes,'Choose a complete .gelmark file up to 1 GB.')
  const header=new Uint8Array(await file.slice(0,headerSize).arrayBuffer()),view=new DataView(header.buffer)
  check(decoder.decode(header.slice(0,8))===magic,'Choose a Gelmark project (.gelmark).')
  check([1,2,3].includes(view.getUint32(8)),'This project needs a different version of Gelmark.')
  const n=view.getUint32(12)
  check(n>0&&n<=maxManifest&&headerSize+n<=file.size)
  const bytes=await file.slice(headerSize,headerSize+n).arrayBuffer()
  check((await digest(bytes)).every((v,i)=>v===header[16+i]),'Project data damaged. Try another copy.')
  const data=JSON.parse(decoder.decode(bytes),(k,v)=>{
    check(!['__proto__','prototype','constructor'].includes(k))
    return v
  })
  validate(data)
  let offset=headerSize+n
  for(const g of data.gels){
    const {bytes,hash,mime,modified}=g
    check(offset+bytes<=file.size)
    // Detach from the source path so saving over the same file works on Windows.
    const blob=file.slice(offset,offset+bytes)
    const image=new File([await blob.arrayBuffer()],g.name,{type:mime,lastModified:modified})
    check(await imageHash(image)===hash,'Image data damaged. Try another copy.')
    delete g.bytes;delete g.hash;delete g.mime;delete g.modified
    g.file=image
    offset+=bytes
  }
  check(offset===file.size)
  return data
}
export function saveProject(data,title){
  return saveProjectFile(()=>packProject(data),title)
}
