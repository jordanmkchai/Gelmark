// Copyright (c) 2026 Jordan Chai
import {grid,hasPlate,layouts,mapPlan,location} from './bench.js'
import {columnName,sampleSheets} from './sample-sheet.js'

const clean=s=>String(s||'').toLowerCase().replace(/[^a-z0-9]/g,'')
const ids=['id','sample','sampleid','samplename','specimenid','name','animalid','mouseid','identifier']
const wells=['well','platewell','wellid','position','wellposition','welladdress']
const requireValue=(ok,reason)=>{if(!ok)throw Error(reason)}
function cell(row,c,line){
  const value=row[c]??''
  if(typeof value!=='string')throw Error(columnName(c)+line+' · '+value.problem)
  requireValue(value.length<=96&&!/[\x00-\x1f]/.test(value),columnName(c)+line+' · Use a single line of up to 96 characters.')
  return value
}

// Collect all edits against a copy. A conflict, bad address or extra row never
// changes the open experiment, even when the problem is on the last line.
export function previewSamples(plan,table,{header,id,well,order}){
  const p=structuredClone(plan),rows=table.rows.slice(header?1:0)
  const plate=hasPlate(p),changes=[],used=new Set(),all=layouts(p)
  const targets=plate?grid(p.height,p.width):mapPlan(p).lanes.filter(l=>l.role==='sample')
  let blanks=0,overwrites=0
  function place(index,value,line){
    const target=targets[index]
    requireValue(target,'Row '+line+' exceeds the available '+(plate?'plate wells.':'sample lanes. Add a gel first.'))
    const at=plate?target:location(target)
    requireValue(!used.has(at),'Row '+line+' repeats '+at+'. Each position can only be imported once.')
    used.add(at)
    const data=plate?p.samples:all[target.gelNumber-1].direct,w=plate?target:target.well
    const previous=data[w]||''
    if(!value)blanks++
    if(previous&&previous!==value)overwrites++
    changes.push({at,value,line,previous})
    data[w]=value
  }
  if(order==='grid'){
    requireValue(plate,'Choose a plate for a grid.')
    const labels=rows.every((r,i)=>clean(r[0])===String.fromCharCode(97+i))
    const skip=labels&&(table.width===p.width+1||header&&!table.rows[0][0])?1:0
    requireValue(rows.length<=p.height&&table.width-skip<=p.width,'Grid does not fit. Check the header row and plate size.')
    for(const [i,row] of rows.entries())for(let j=skip;j<table.width;j++){
      const line=i+1+Number(header)
      place(i*p.width+j-skip,cell(row,j,line),line)
    }
  }else{
    requireValue(id>=0&&id<table.width&&id!==well,'Choose separate columns for sample ID and well.')
    for(const [i,row] of rows.entries()){
      const line=i+1+Number(header),value=cell(row,id,line)
      let index=i
      if(plate&&well>=0){
        const raw=cell(row,well,line)
        if(!raw&&!value)continue
        const m=/^([a-p])0?([1-9]|1[0-9]|2[0-4])$/i.exec(raw)
        requireValue(m,'Row '+line+' needs a plate well such as A01.')
        index=targets.indexOf(m[1].toUpperCase()+m[2].padStart(2,'0'))
        requireValue(index>=0,'Row '+line+' · '+raw+' is outside this plate.')
      }else if(plate&&order==='column')index=(i%p.height)*p.width+Math.floor(i/p.height)
      requireValue(i<targets.length||well>=0,'Row '+line+' exceeds capacity. Choose a larger plate or add gels.')
      place(index,value,line)
    }
  }
  requireValue(changes.length>blanks,'No sample IDs in this selection. Check the ID column and header.')
  const result=mapPlan(p),counts=new Map()
  const values=plate?Object.values(p.samples):result.lanes.filter(l=>l.role==='sample').map(l=>l.id)
  for(const value of values)if(value)counts.set(value,(counts.get(value)||0)+1)
  const duplicates=new Set([...counts.keys()].filter(k=>counts.get(k)>1))
  if(plate&&p.mode==='both'){
    const destinations=new Map()
    for(const lane of result.lanes)if(lane.from){
      if(!destinations.has(lane.from))destinations.set(lane.from,[])
      destinations.get(lane.from).push(location(lane))
    }
    for(const change of changes)change.lane=destinations.get(change.at)?.join(', ')||(change.value?'Unassigned':'')
  }
  return {p,changes,blanks,overwrites,duplicates,unplaced:p.mode==='both'?result.unplaced.length:0}
}

export async function importSamples(plan,file,esc,apply,active){
  const sheets=await sampleSheets(file),plate=hasPlate(plan)
  if(!active())return
  const modal=document.createElement('dialog')
  modal.className='importDialog'
  modal.setAttribute('aria-labelledby','importTitle')
  modal.innerHTML='<div class="heading"><h2 id="importTitle">Import samples</h2><button id="importCancel" class="plain square" aria-label="Close import">×</button></div>'+
    '<div class="importBody"><p>'+esc(file.name)+' · Read locally. Check each destination before applying.</p>'+
    '<div class="benchBar"><label>Worksheet<select id="importSheet">'+sheets.map((s,i)=>'<option value="'+i+'">'+esc(s.title)+'</option>').join('')+'</select></label>'+
    '<label class="pack"><input id="importHeader" type="checkbox"> First row has headers</label></div>'+
    '<div class="benchBar"><label>Sample ID<select id="importId"></select></label>'+
    (plate?'<label>Well column<select id="importWell"></select></label>':'')+
    '<label>Place samples<select id="importOrder">'+(plate?'<option value="row">Across plate rows</option><option value="column">Down plate columns</option><option value="grid">Plate grid</option>':'<option value="row">Across free gel lanes</option>')+'</select></label></div>'+
    '<p id="importNote"></p><div id="importSummary" role="status"></div><div id="importPreview"></div></div>'+
    '<div class="importFooter"><label class="localChoice" hidden><input id="importReplace" type="checkbox"><span></span></label>'+
    '<button id="importBack">Cancel</button><button class="primary" id="importApply">Apply IDs</button></div>'
  document.body.append(modal)
  const $=id=>modal.querySelector('#'+id)
  let data,proposal
  function enable(){
    $('importApply').disabled=!proposal||!!(proposal.overwrites&&!$('importReplace').checked)
  }
  function reset(){
    proposal=null
    $('importPreview').replaceChildren()
    $('importReplace').checked=false
    $('importReplace').parentElement.hidden=true
    $('importSummary').classList.add('warning')
    enable()
  }
  function update(){
    reset()
    if(!data)return
    const grid=$('importOrder').value==='grid',well=plate&&!grid?+$('importWell').value:-1
    if(well>=0)$('importOrder').value='row'
    $('importOrder').parentElement.hidden=well>=0&&!grid
    $('importId').disabled=grid
    if(plate)$('importWell').disabled=grid
    $('importNote').textContent=grid?'Use a rectangular plate grid. Optional A, B, C row labels are recognised.':
      well>=0?'Each ID goes to the well in its row. Positions outside this list stay unchanged.':
      plate?'Blank cells keep their position. Plate loading order is applied after import.':'Skips reserved lanes. Blank IDs keep their position.'
    try{
      proposal=previewSamples(plan,data,{header:$('importHeader').checked,id:+$('importId').value,well,order:$('importOrder').value})
      const {changes,duplicates,blanks,overwrites,unplaced}=proposal
      $('importSummary').textContent=[(changes.length-blanks)+' IDs',blanks&&blanks+' blank',duplicates.size&&duplicates.size+' repeated IDs',overwrites&&overwrites+' replacements',unplaced&&unplaced+' unassigned'].filter(Boolean).join(' · ')
      $('importSummary').classList.toggle('warning',!!(duplicates.size||overwrites||unplaced))
      const showLane=plate&&plan.mode==='both'
      $('importPreview').innerHTML='<table><thead><tr><th>Row</th><th>Sample ID</th><th>'+(plate?'Plate well':'Gel lane')+'</th>'+(showLane?'<th>Gel lane</th>':'')+'<th>Previous ID</th></tr></thead><tbody>'+
        changes.map(c=>'<tr><td>'+c.line+'</td><td>'+esc(c.value||'—')+(duplicates.has(c.value)?' <small>Repeated</small>':'')+'</td><td>'+esc(c.at)+'</td>'+(showLane?'<td>'+esc(c.lane)+'</td>':'')+'<td>'+esc(c.previous||'—')+'</td></tr>').join('')+'</tbody></table>'
      $('importReplace').parentElement.hidden=!overwrites
      $('importReplace').nextElementSibling.textContent='Replace '+overwrites+' existing IDs, including any cleared cells'
      enable()
    }catch(e){$('importSummary').textContent=e.message}
  }
  function columns(){
    if(!data)return
    const names=Array.from({length:data.width},(_,i)=>data.rows[0][i])
    const known=names.findIndex(name=>ids.includes(clean(name)))
    const well=plate?names.findIndex(name=>wells.includes(clean(name))):-1
    const choices=names.map((s,i)=>'<option value="'+i+'">'+columnName(i)+(typeof s==='string'&&s?' · '+esc(s.slice(0,60)):'')+'</option>').join('')
    $('importId').innerHTML=choices
    $('importId').value=known>=0?known:well===0&&names.length>1?1:0
    if(plate){
      $('importWell').innerHTML='<option value="-1">Use list order</option>'+choices
      $('importWell').value=well
    }
    $('importHeader').checked=known>=0||well>=0
    const looksGrid=plate&&[plan.width,plan.width+1].includes(data.width)&&data.rows.length<=plan.height+1&&known<0&&well<0
    $('importOrder').value=looksGrid?'grid':'row'
    if(looksGrid&&data.rows.length>1&&(data.rows.length>plan.height||!names[0]&&names.length===plan.width+1)&&
      names.slice(-plan.width).every((v,i)=>Number(v)===i+1))$('importHeader').checked=true
    update()
  }
  function read(){
    reset();data=null
    try{data=sheets[+$('importSheet').value].read();columns()}
    catch(e){$('importSummary').textContent=e.message}
  }
  $('importSheet').onchange=read
  for(const id of ['importId','importWell','importHeader','importOrder'])if($(id))$(id).onchange=update
  $('importReplace').onchange=enable
  $('importCancel').onclick=$('importBack').onclick=()=>modal.close()
  $('importApply').onclick=()=>{
    if(!proposal||$('importApply').disabled)return
    modal.close()
    apply(proposal.p,proposal.changes.length-proposal.blanks)
  }
  modal.onclose=()=>modal.remove()
  modal.showModal()
  read()
}
