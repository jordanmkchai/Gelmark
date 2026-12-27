// Copyright (c) 2026 Jordan Chai
import {parseRules,validateLadder} from './bands.js'

const storage='gelmark.analysisTemplates.v1'
export const presetKey='gelmark.presets.v1'
export function readList(key){
  try{
    const list=JSON.parse(localStorage.getItem(key)||'[]')
    if(Array.isArray(list))return list
  }catch{}
  throw Error('Cannot read saved templates on this device. Check browser storage.')
}
function available(key){
  try{return readList(key)}catch{return []}
}
export function uniqueName(title){
  title=title.trim()
  if(!title||title.length>60)throw Error('Enter a template name up to 60 characters.')
  if([...readList(storage),...readList(presetKey),...library()].some(p=>typeof p?.title==='string'&&p.title.trim().toLowerCase()===title.toLowerCase()))
    throw Error('That name is in use. Choose a new name.')
  return title
}
export function storeList(key,items){
  try{localStorage.setItem(key,JSON.stringify(items))}
  catch{throw Error('Cannot save on this device. Check available browser storage.')}
}

// Ladder templates contain a sequence only. A dash is an explicit unknown band,
// which must occupy a place in the new image, just like a known size.
export function ladderSpec({sizes,step=0}){
  if(!Array.isArray(sizes)||sizes.some(s=>s!==''&&!/^\d+$/.test(String(s))))throw Error('Enter whole bp sizes. Use a dash for an unknown band.')
  const values=sizes.map(s=>s===''?'':Number(s))
  const problem=validateLadder({marks:values.map((bp,j)=>({bp,d:-j}))})
  if(problem)throw Error(problem)
  const uniform=[25,50,100,200,500,1000].includes(step)&&values.every((v,i)=>v===step*(i+1))
  return {sizes:values,step:uniform?step:0}
}
export const fromRef=ref=>ladderSpec({sizes:ref.marks.map(m=>m.bp),step:ref.step})
export const sizeText=ladder=>ladder.sizes.map(s=>s===''?'–':s).join(', ')
export function ruleSpec({rules,limits={},noBandLabel='',warning=2},sized=true){
  const rows=sized?rules.map(({bp,label})=>({bp:bp.trim(),label:label.trim()})).filter(r=>r.bp||r.label):[]
  const parsed=parseRules(rows,limits,noBandLabel,warning)
  // Keep user overrides for current patterns only. Shared endpoints remain linked.
  const bounds={}
  for(const {bp} of parsed.ranges){
    const source=limits[bp]
    if(!source)continue
    const pair={}
    if(source.from!=null)pair.from=source.from
    if(source.to!=null)pair.to=source.to
    bounds[bp]=pair
  }
  return {rules:rows.length?rows:[{bp:'',label:''}],limits:bounds,noBandLabel:noBandLabel.trim(),warning:parsed.warning}
}
export function configuration({title,ladder,ruleset}){
  if(typeof title!=='string'||!title.trim()||(!ladder&&!ruleset))throw Error('Add a ladder or genotype rules.')
  return {title,ladder:ladder?ladderSpec(ladder):null,ruleset:ruleset?ruleSpec(ruleset):null}
}
export function saveTemplate(title,ladder,ruleset){
  const item=configuration({title:uniqueName(title),ladder,ruleset})
  storeList(storage,[...readList(storage),item])
  return item
}
// Existing fixed-column presets also offer their component parts for other gels.
export function library(){
  const items=[]
  for(const t of available(storage)){
    try{items.push(configuration(t))}catch{/* Skip a damaged record without rewriting storage. */}
  }
  for(const p of available(presetKey)){
    try{
      const ruleset=ruleSpec(p,!!p.refs.length)
      const distinct=new Map()
      for(const ref of p.refs){
        const ladder=ladderSpec(ref)
        if(!distinct.has(JSON.stringify(ladder.sizes)))distinct.set(JSON.stringify(ladder.sizes),{i:ref.i,ladder})
      }
      if(distinct.size<=1)items.push(configuration({title:p.title,ladder:[...distinct.values()][0]?.ladder,ruleset}))
      else{
        items.push(configuration({title:p.title,ruleset}))
        for(const {i,ladder} of distinct.values())items.push(configuration({title:p.title+' · column '+(i+1),ladder}))
      }
    }catch{/* Keep valid templates usable if a legacy record is damaged. */}
  }
  return items
}

export function assignSizes(ref,ladder){
  const {sizes,step}=ladderSpec(ladder)
  if(ref.marks.length!==sizes.length)
    throw Error('Template has '+sizes.length+' bands. This well has '+ref.marks.length+'. Adjust markers or choose a different ladder.')
  const marks=ref.marks.map(({d},i)=>({d,bp:sizes[i]}))
  const problem=validateLadder({marks})
  if(problem)throw Error(problem)
  Object.assign(ref,{marks,step,confirmed:false})
}

// Store copies in plans so a later library change cannot alter a printed run.
export function planSettings(source){
  if(!source)return null
  const result={}
  for(const key of ['ladder','ruleset']){
    const item=source[key]
    if(!item)continue
    const {title}=item
    const valid=configuration({title,[key]:item[key]})
    result[key]={title,[key]:valid[key]}
  }
  return result.ladder||result.ruleset?result:null
}
