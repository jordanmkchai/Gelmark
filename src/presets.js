import {parseRowRules,classify,profiles,validateLadder} from './bands.js'
import {letter} from './layout.js'
import {saveNamed,templateTitle,savedPresets as presets,presetKey as key,library} from './templates.js'
const $=id=>document.getElementById(id)

export {presets}
export function savePreset(title,draft,count){
  title=templateTitle(title)
  parseRowRules(draft,count)
  const {rules,limits,noBandLabel,warning}=draft
  // Never transfer pixel coordinates, user labels, edits or approvals.
  const refs=draft.ladders.map(({i,step,marks})=>({i,step,sizes:marks.map(m=>m.bp)}))
  const item={title,rules,limits,noBandLabel,warning,refs}
  if(draft.ruleGroups?.length){
    item.ruleGroups=draft.ruleGroups.map(({title,wells,rules,limits,noBandLabel,warning})=>
      ({title,wells,rules,limits,noBandLabel,warning}))
    item.wellCount=count
  }
  return saveNamed(key,item)
}
export function presetOptions(list,esc){
  return list.map((p,i)=>'<option value="'+i+'">'+esc(p.title)+'</option>').join('')
}
export function projectPreset(p,lanes){
  const {rules,limits,noBandLabel,warning}=p
  const ladders=p.refs.map(({i,step,sizes})=>{
    const lane=lanes[i]
    if(!lane?.readable)throw Error('Missing or unreadable ladder in column '+(i+1))
    if(lane.bands.length!==sizes.length)throw Error('Different ladder band count in column '+(i+1))
    const marks=lane.bands.map((b,j)=>({d:b.d,bp:sizes[j]}))
    const problem=validateLadder({marks})
    if(problem)throw Error(problem)
    return {i,step,marks,confirmed:false}
  })
  const draft=structuredClone({rules,limits,noBandLabel,warning,ladders,edits:{}})
  if(p.ruleGroups?.length){
    if(p.wellCount!==lanes.length)throw Error('This preset needs a row of '+p.wellCount+' wells')
    draft.ruleGroups=structuredClone(p.ruleGroups)
    parseRowRules(draft,lanes.length)
  }
  return draft
}
export function applyCalls(row,draft,results,selection){
  row.analysis=structuredClone(draft)
  row.autoCalls={}
  row.review=results
  for(const i of selection){
    if(!results[i]?.label||row.cells[i][1].trim()||draft.ladders.some(l=>l.i===i))continue
    row.cells[i][1]=row.autoCalls[i]=results[i].label
  }
}
export function batchDialog(gels,k,{dialog,esc,strip,record,done}){
  const list=presets(),all=library()
  const rulesets=all.filter(t=>t.ruleset),ladders=all.filter(t=>t.ladder)
  if(!list.length&&!rulesets.length){
    dialog('Batch analysis','<p>Save genotype rules in Analysis templates or save a preset on the Rules screen first.</p>','Close')
    return
  }
  let candidates=[]
  const count=Math.max(...gels.map(g=>g.rows.length))
  dialog('Batch analysis','<div class="batchControls"><label>Preset <select id="batchPreset">'+presetOptions(list,esc)+
    (rulesets.length?'<option value="custom">Choose templates…</option>':'')+'</select></label>'+
    '<label>Row <select id="batchRow">'+Array.from({length:count},(_,i)=>'<option value="'+i+'" '+(i===k?'selected':'')+'>'+letter(i)+'</option>').join('')+'</select></label></div>'+
    '<div class="batchControls" id="batchParts" hidden><label>Rules <select id="batchRules">'+presetOptions(rulesets,esc)+'</select></label>'+
    '<label>Ladder <select id="batchLadder">'+presetOptions(ladders,esc)+'<option value="none">None</option></select></label>'+
    '<label>Columns <input id="batchColumns" type="text" value="1" placeholder="1, 12" size="9"></label></div>'+
    '<p>Check each image before selecting it. Only empty genotype fields in unanalysed rows can be filled. Faint, near-cutoff and unmatched results stay blank for Review.</p>'+
    '<div id="batchRows"></div><p class="warning" id="batchError"></p>','Apply selected',()=>{
      const picked=candidates.filter(c=>c?.check.checked)
      if(!picked.length)return false
      record()
      for(const c of picked){
        c.draft.ladders.forEach(l=>l.confirmed=true)
        applyCalls(c.row,c.draft,c.results,c.selected)
      }
      done(picked.length)
    },true)
  function update(){
    const n=candidates.filter(c=>c?.check.checked).length
    $('accept').disabled=!n
    $('accept').textContent='Apply to '+n+(n===1?' image':' images')
  }
  function render(){
    const custom=$('batchPreset').value==='custom',j=+$('batchRow').value
    const target=$('batchRows')
    target.replaceChildren()
    candidates=[];update()
    $('batchError').textContent=''
    $('batchParts').hidden=!custom
    let p=list[+$('batchPreset').value]
    try{
      if(custom){
        const rule=rulesets[+$('batchRules').value].ruleset
        const ladder=ladders[+$('batchLadder').value]?.ladder
        $('batchColumns').disabled=!ladder
        const cols=$('batchColumns').value.trim().split(/[,\s]+/).map(Number)
        if(ladder&&(cols.some(n=>!Number.isInteger(n)||n<1||n>96)||new Set(cols).size!==cols.length))
          throw Error('Enter distinct ladder columns from 1 to 96.')
        if(!ladder&&rule.rules.some(r=>r.bp))throw Error('Choose a ladder for size-based rules.')
        p={...rule,refs:ladder?cols.map(n=>({i:n-1,...ladder})):[]}
      }
      parseRowRules({...p,ladders:p.refs},p.wellCount||96)
    }catch(e){$('batchError').textContent=e.message;return}
    candidates=gels.map((g,index)=>{
      const el=document.createElement('article')
      target.append(el)
      el.innerHTML='<img class="batchThumb" alt="" src="'+g.thumb+'"><div><strong>'+esc(g.name)+' · Row '+letter(j)+'</strong><div class="imageRef">Image '+(index+1)+' · ID '+esc(g.imageId.slice(0,8))+'</div><div class="batchDetails"></div></div>'
      const info=el.querySelector('.batchDetails')
      const row=g.rows[j],next=g.rows[j+1]
      try{
        if(!row)throw Error('Row missing')
        if(row.analysis)throw Error('Already analysed')
        if(row.x2-row.x<row.n||Math.abs(row.y2-row.y)>(row.x2-row.x)*.25||next&&(next.y<=row.y||next.y2<=row.y2))throw Error('Check alignment')
        const lanes=profiles(g,j)
        const draft=projectPreset(p,lanes)
        const results=classify(lanes,draft.ladders,parseRowRules(draft,lanes.length))
        const selected=[]
        let pending=0
        results.forEach((r,i)=>{
          if(row.cells[i][1].trim()||r.why==='Ladder')return
          if(r.label&&!r.faint&&!r.boundary&&(r.why!=='No band'||row.cells[i][0].trim()))selected.push(i)
          else if(r.why!=='No band'||r.label)pending++
        })
        info.innerHTML='<p>'+selected.length+' to fill · '+pending+' to review</p>'+draft.ladders.map(l=>
          '<div class="batchRef"><img src="'+strip(g,lanes[l.i])+'" alt="">Column '+(l.i+1)+' · bottom to top (bp) '+l.marks.map(m=>+m.bp||'–').join(', ')+'</div>').join('')+
          '<label class="check"><input type="checkbox">'+(p.refs.length?'I verified these ladder bands':'I checked the loaded wells')+'</label>'
        const check=info.querySelector('input')
        check.onchange=update
        return {check,draft,row,results,selected}
      }catch(err){info.textContent='Skipped · '+err.message}
    })
    update()
  }
  $('batchRow').onchange=$('batchPreset').onchange=$('batchLadder').onchange=render
  $('batchColumns').oninput=render
  $('batchRules').onchange=()=>{
    const rule=rulesets[+$('batchRules').value]
    const index=ladders.findIndex(t=>t===rule)
    if(index>=0)$('batchLadder').value=String(index)
    render()
  }
  render()
}
