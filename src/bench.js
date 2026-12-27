// Copyright (c) 2026 Jordan Chai
import {letter,name} from './layout.js'

export const roles={ladder:'Ladder',positive:'Control +',negative:'Control −',blank:'Empty'}
export const hasPlate=p=>p.mode!=='gel'
export const hasGel=p=>p.mode!=='plate'
const axis=n=>Array.from({length:n},(_,i)=>i)
export const grid=(rows,cols)=>axis(rows).flatMap(r=>axis(cols).map(c=>name(r,c)))
export function plateOrder(p){
  if(!hasPlate(p))return []
  const wells=grid(p.height,p.width)
  const column=w=>Number(w.slice(1))-1
  const row=w=>w.charCodeAt(0)-65
  if(p.order==='column')wells.sort((a,b)=>column(a)-column(b))
  if(p.order==='pairs'){
    const order=w=>Math.floor(column(w)/2)*p.height*2+row(w)*2+column(w)%2
    wells.sort((a,b)=>order(a)-order(b))
  }
  if(p.order==='reverse')wells.reverse()
  return wells
}

// One experiment shares a plate and gel dimensions. Each uploaded image
// keeps its own analysis settings. The first layout stays compatible with single-gel plans.
export const gelLimit=24
export const layouts=p=>[p,...(p.extraGels||[])]
export const extendedPlan=p=>!!(p.extraGels?.length||Object.keys(p.links||{}).length)
export const slotKey=(number,well)=>number+':'+well
export const location=l=>'G'+l.gelNumber+' '+l.well

export function validateSeries(p){
  const bad=()=>{throw Error('Invalid gel layouts or plate assignments.')}
  if(p.extraGels!=null&&(!Array.isArray(p.extraGels)||p.extraGels.length>=gelLimit))bad()
  const addresses=new Set(grid(p.rows,p.lanes)),plate=new Set(grid(p.height,p.width))
  const all=layouts(p)
  for(const layout of all){
    if(!layout||!layout.roles||!layout.direct||typeof layout.roles!=='object'||typeof layout.direct!=='object'||
      Array.isArray(layout.roles)||Array.isArray(layout.direct))bad()
    for(const [w,v] of Object.entries(layout.roles))if(!addresses.has(w)||!Object.hasOwn(roles,v))bad()
    for(const [w,v] of Object.entries(layout.direct))if(typeof v!=='string'||(v&&!addresses.has(w)))bad()
  }
  if(p.links!=null&&(typeof p.links!=='object'||Array.isArray(p.links)))bad()
  for(const [key,source] of Object.entries(p.links||{})){
    const [n,w]=key.split(':')
    if(!Number.isInteger(+n)||+n<1||+n>all.length||!addresses.has(w)||slotKey(+n,w)!==key||
      typeof source!=='string'||(source&&!plate.has(source))||all[n-1].roles[w])bad()
  }
}

// Allocate once across the whole series. Overrides replace specific positions
// after allocation, so a deliberate repeat never pushes every later ID along.
export function mapPlan(p){
  const plate=plateOrder(p),assigned=new Set()
  const source=p.compact?plate.filter(w=>p.samples[w]):plate
  let cursor=0
  const byGel=hasGel(p)?layouts(p).map((layout,i)=>grid(p.rows,p.lanes).map(well=>{
    const role=layout.roles[well]||'sample'
    const gelNumber=i+1,key=slotKey(gelNumber,well)
    const automatic=role==='sample'&&hasPlate(p)?source[cursor++]||'':''
    const from=role==='sample'&&hasPlate(p)?p.links?.[key]??automatic:''
    if(from)assigned.add(from)
    const id=role==='sample'?(hasPlate(p)?p.samples[from]:layout.direct[well]):role==='blank'?'':roles[role]
    return {well,role,from,id:id||'',gelNumber}
  })):[]
  const lanes=byGel.flat()
  const ids=new Map()
  for(const l of lanes)if(l.role==='sample'&&l.id){
    if(!ids.has(l.id))ids.set(l.id,[])
    ids.get(l.id).push(location(l))
  }
  const repeats=[...ids].filter(([,positions])=>positions.length>1)
  return {lanes,byGel,repeats,unplaced:plate.filter(w=>p.samples[w]&&!assigned.has(w))}
}
export const fits=(p,g)=>hasGel(p)&&g.rows.length===p.rows&&g.rows.every(r=>r.n===p.lanes)
export const dims=p=>[hasPlate(p)&&p.height*p.width+' wells',hasGel(p)&&(layouts(p).length>1?layouts(p).length+' gels · ':'')+p.rows+' × '+p.lanes+' lanes'].filter(Boolean).join('  ·  ')
export const stamp=p=>p.title+'  ·  '+p.code
export function linkedEntry(g,k,i){
  const a=g.rows[k].bench?.[i]
  if(!a)return null
  return {...a,changed:!!a.recheck||a.id!==g.rows[k].cells[i][0]||a.actual!==name(k,i)}
}

// Keep print geometry independent of the scrollable editor. Large plates are tiled
// at physical addresses, and full long labels continue in a separate key.
export function benchSheets(p){
  const pages=[],key=[],{lanes,byGel,unplaced}=mapPlan(p)
  const multi=byGel.length>1,links=new Map()
  for(const l of lanes)if(l.from){
    if(!links.has(l.from))links.set(l.from,[])
    links.get(l.from).push(multi?location(l):'Gel '+l.well)
  }
  function tile(isPlate,rows,cols,index=0){
    const gelName=multi?'Gel '+(index+1)+' of '+byGel.length:'Gel'
    // Wrap wide single-row gels into numbered strips, one sheet per gel up to 84 lanes.
    const wrap=!isPlate&&rows===1&&cols>12
    const maxCols=isPlate?12:wrap?84:Math.ceil(cols/Math.ceil(cols/12)),maxRows=isPlate?8:7
    for(let y=0;y<rows;y+=maxRows)for(let x=0;x<cols;x+=maxCols){
      const n=Math.min(maxCols,cols-x),m=Math.min(maxRows,rows-y)
      const cell=(r,c)=>{
        const w=name(r,c),a=isPlate?null:byGel[index][r*cols+c]
        const id=isPlate?p.samples[w]||'':a.id
        let label=id
        if(id.length>10){
          key.push([isPlate?'Plate':multi?'G'+(index+1):'Gel',w,id])
          label='#'+key.length+' '+Array.from(id).slice(0,4).join('')+'…'
        }
        const refs=links.get(w)
        let sub=isPlate?(refs?refs.join(', '):id&&hasGel(p)?'Unassigned':''):a.from?'Plate '+a.from:''
        if(isPlate&&sub.length>15){
          for(let j=0;j<refs.length;j+=12)key.push(['Plate',w,refs.slice(j,j+12).join(', ')])
          sub=refs.length+' lanes · key'
        }
        return {well:w,label,sub}
      }
      const cells=axis(m).flatMap(r=>axis(n).map(c=>cell(y+r,x+c)))
      const range=name(y,x)+' – '+name(y+m-1,x+n-1)
      const strips=wrap?Math.ceil(n/12):m
      const title=isPlate?'Plate map':multi?gelName:'Gel map'
      pages.push({title:title+'   /   '+range+(wrap?'   ·   One row, read across':''),
        cells,cols:wrap?Math.ceil(n/strips):n,rows:strips,isPlate,
        unassigned:isPlate&&hasGel(p)?unplaced.length:0})
    }
  }
  if(hasPlate(p))tile(true,p.height,p.width)
  for(const i of byGel.keys())tile(false,p.rows,p.lanes,i)
  for(let start=0;start<key.length;start+=9){
    pages.push({title:multi?'Full sample IDs and lane references':'Full sample IDs',entries:key.slice(start,start+9).map(([type,w,id],j)=>
      ({address:'#'+(start+j+1)+'  ·  '+type+' '+w,id}))})
  }
  return pages
}
