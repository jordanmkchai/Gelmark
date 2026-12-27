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

// Map addresses, never sample strings. Repeated IDs and empty positions are distinct.
export function mapPlan(p){
  const plate=plateOrder(p),assigned=new Set()
  const source=p.compact?plate.filter(w=>p.samples[w]):plate
  let cursor=0
  const lanes=(hasGel(p)?grid(p.rows,p.lanes):[]).map(well=>{
    const role=p.roles[well]||'sample'
    const from=role==='sample'&&hasPlate(p)?source[cursor++]||'':''
    if(from)assigned.add(from)
    const id=role==='sample'?(hasPlate(p)?p.samples[from]:p.direct[well]):role==='blank'?'':roles[role]
    return {well,role,from,id:id||''}
  })
  return {lanes,unplaced:plate.filter(w=>p.samples[w]&&!assigned.has(w))}
}
export const fits=(p,g)=>hasGel(p)&&g.rows.length===p.rows&&g.rows.every(r=>r.n===p.lanes)
export const dims=p=>[hasPlate(p)&&p.height*p.width+' wells',hasGel(p)&&p.rows+' × '+p.lanes+' lanes'].filter(Boolean).join('  ·  ')
export const stamp=p=>p.title+'  ·  '+p.code
export function linkedEntry(g,k,i){
  const a=g.rows[k].bench?.[i]
  if(!a)return null
  return {...a,changed:!!a.recheck||a.id!==g.rows[k].cells[i][0]||a.actual!==name(k,i)}
}

// Keep print geometry independent of the scrollable editor. Large plates are tiled
// at physical addresses, and full long labels continue in a separate key.
export function benchSheets(p){
  const pages=[],key=[],{lanes,unplaced}=mapPlan(p)
  const links=new Map(lanes.filter(x=>x.from).map(x=>[x.from,x.well]))
  function tile(isPlate,rows,cols){
    const maxCols=isPlate?12:Math.ceil(cols/Math.ceil(cols/12)),maxRows=isPlate?8:7
    for(let y=0;y<rows;y+=maxRows)for(let x=0;x<cols;x+=maxCols){
      const n=Math.min(maxCols,cols-x),m=Math.min(maxRows,rows-y)
      const cell=(r,c)=>{
        const w=name(r,c),a=isPlate?null:lanes[r*cols+c]
        const id=isPlate?p.samples[w]||'':a.id
        let label=id
        if(id.length>10){
          key.push([isPlate?'Plate':'Gel',w,id])
          label='#'+key.length+' '+Array.from(id).slice(0,4).join('')+'…'
        }
        const sub=isPlate?(links.has(w)?'Gel '+links.get(w):id&&hasGel(p)?'Unassigned':''):a.from?'Plate '+a.from:''
        return {well:w,label,sub}
      }
      const cells=axis(m).flatMap(r=>axis(n).map(c=>cell(y+r,x+c)))
      const range=name(y,x)+' – '+name(y+m-1,x+n-1)
      pages.push({title:(isPlate?'Plate map':'Gel map')+'   /   '+range,cells,cols:n,rows:m,isPlate,
        unassigned:isPlate&&hasGel(p)?unplaced.length:0})
    }
  }
  if(hasPlate(p))tile(true,p.height,p.width)
  if(hasGel(p))tile(false,p.rows,p.lanes)
  for(let start=0;start<key.length;start+=9){
    pages.push({title:'Full sample IDs',entries:key.slice(start,start+9).map(([type,w,id],j)=>
      ({address:'#'+(start+j+1)+'  ·  '+type+' '+w,id}))})
  }
  return pages
}
