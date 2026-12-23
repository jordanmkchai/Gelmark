import {profiles,validateLadder,parseRules,classify} from './bands.js'
import {letter,name} from './layout.js'

const $=id=>document.getElementById(id)
const blankRule=()=>({bp:'',label:''})
let previous=null
export function resetAnalysis(row) {
  for(const [i,old] of Object.entries(row.autoCalls||{})){
    if(row.cells[i]?.[1]===old)row.cells[i][1]=''
  }
  delete row.autoCalls
  delete row.analysis
}

// A narrow view following the center of the lane. Coordinates in this view
// start at the well and increase downwards, like the numerical profiles.
function strip(g,lane){
  const c=document.createElement('canvas')
  const {x,y,pitch,length,slope}=lane
  c.width=Math.max(1,Math.round(pitch*.94))
  c.height=Math.max(1,length)
  const ctx=c.getContext('2d')
  ctx.transform(1,0,slope,1,c.width/2-x-slope*y,-y)
  ctx.drawImage(g.small,0,0)
  return c.toDataURL()
}

// Keep the text legible when several ladder bands are close together.
// Leader lines still point at the actual measured (or clicked) positions.
function spread(ys,h){
  const spacing=Math.min(16,(h-18)/Math.max(1,ys.length-1))
  const labels=[]
  for(let i=0;i<ys.length;i++){
    labels.push(Math.min(ys[i],i?labels[i-1]-spacing:h-9))
  }
  for(let i=ys.length-1;i>=0;i--){
    labels[i]=Math.max(labels[i],i===ys.length-1?9:labels[i+1]+spacing)
  }
  return labels
}

export function openAnalysis(g,k,{dialog,esc,done}){
  const row=g.rows[k]
  if(!row)return
  const lanes=profiles(g,k)
  const images=lanes.map(l=>strip(g,l))
  const saved=row.analysis
  const draft=structuredClone(saved||{ladders:[],rules:[blankRule(),blankRule()],tolerance:10,noBandLabel:''})
  const ladders=draft.ladders
  let active=ladders[0],step=0,results=[],selection=new Set()
  let stripObserver
  const laneName=i=>name(k,i)
  const isManual=i=>row.cells[i][1].trim()&&row.autoCalls?.[i]!==row.cells[i][1]
  const find=i=>ladders.find(l=>l.i===i)
  const error=message=>{ $('analysisError').textContent=message;return false }
  function commit(calls){
    resetAnalysis(row)
    if(ladders.length||calls){
      row.analysis=structuredClone(draft)
      row.autoCalls={}
      if(calls) {
        for(const i of selection){
          if(!results[i]?.label||row.cells[i][1].trim()||find(i))continue
          row.cells[i][1]=row.autoCalls[i]=results[i].label
        }
        previous=structuredClone({rules:draft.rules,tolerance:draft.tolerance,noBandLabel:draft.noBandLabel})
      }
    }
    done()
  }
  function validate(){
    if(!ladders.length)return error('Select at least one ladder column.')
    for(const l of ladders){
      const problem=validateLadder(l)
      if(problem||!l.confirmed){
        active=l;drawLadder()
        return error(laneName(l.i)+' · '+(problem||'Check the marked sizes and confirm this ladder.'))
      }
    }
    return true
  }
  function submit(){
    if(step===0){
      if(!validate())return false
      step=1
    }else if(step===1){
      let rules
      if(!ladders.length&&!draft.noBandLabel.trim())return error('Enter a label for wells with no detected band.')
      try{rules=parseRules(ladders.length?draft.rules:[],ladders.length?draft.tolerance:0,draft.noBandLabel)} catch(e){return error(e.message)}
      results=classify(lanes,ladders,rules,+draft.tolerance)
      selection=new Set()
      results.forEach((r,i)=>{
        if(!r.label||isManual(i))return
        // An unused well and an undetected band can look identical.
        // Keep anonymous lanes opt-in unless already accepted on this row.
        const accepted=saved?.noBandLabel?.trim()===row.autoCalls?.[i]&&!!row.autoCalls?.[i]
        if(r.why!=='No band'||row.cells[i][0].trim()||accepted)selection.add(i)
      })
      step=2
    }else{
      commit(true)
      return true
    }
    render()
    return false
  }
  dialog('Ladders & genotypes · Row '+letter(k),
    '<div id="analysisNav"></div><section id="analysisBody"></section><p role="alert" id="analysisError" class="warning"></p>',
    'Continue',submit,true)
  $('modal').classList.add('analysis')
  $('modal').addEventListener('close',()=>stripObserver?.disconnect(),{once:true})
  $('buttons').insertAdjacentHTML('afterbegin','<button class="plain" id="ladderOnly">Save ladders only</button><button id="previousStep">Back</button>')
  $('previousStep').onclick=()=>{step--;render()}
  $('ladderOnly').onclick=()=>{
    if((!ladders.length&&saved)||validate()){
      commit(false)
      $('modal').close()
    }
  }
  function render(){
    stripObserver?.disconnect()
    error('')
    $('modal').scrollTop=0
    $('analysisNav').innerHTML=['Ladders','Rules','Review'].map((s,i)=>'<span class="'+(i===step?'current':'')+'">'+(i+1)+' &nbsp;'+s+'</span>').join('')
    $('previousStep').hidden=!step
    $('ladderOnly').hidden=step!==0||!ladders.length&&!saved
    $('ladderOnly').textContent=ladders.length?'Save ladders only':'Clear rules & auto calls'
    $('accept').textContent=['Continue to rules','Estimate genotypes','Apply selected'][step]
    if(step===0)reference()
    if(step===1)ruleForm()
    if(step===2)review()
  }
  function reference(){
    $('analysisBody').innerHTML='<p>Select the DNA ladder columns. Click a selected column to edit its sizes.</p>'+
      '<div id="lanePicker"></div><div id="ladderDetail"></div>'+
      (saved&&Object.keys(row.autoCalls||{}).length?'<p class="fine">Saving ladders only clears earlier automatic calls for this row. Manual labels are kept.</p>':'')
    $('lanePicker').onclick=e=>{
      const button=e.target.closest('button')
      if(!button)return
      const i=+button.dataset.ref
      if(!find(i)){
        ladders.push({i,step:0,confirmed:false,marks:lanes[i].bands.map(b=>({d:b.d,bp:''}))})
      }
      active=find(i)
      drawLadder()
    }
    drawLadder()
  }
  function drawLadder(){
    stripObserver?.disconnect()
    error('')
    $('ladderOnly').hidden=!ladders.length&&!saved
    $('ladderOnly').textContent=ladders.length?'Save ladders only':'Clear rules & auto calls'
    $('lanePicker').innerHTML=images.map((url,i)=>'<button data-ref="'+i+'" aria-pressed="'+!!find(i)+'" class="'+(active?.i===i?'active':'')+'" aria-label="Ladder '+laneName(i)+'"><span>'+laneName(i)+'</span><img src="'+url+'" alt=""><small>'+(find(i)?.confirmed?'✓':find(i)?'M':'')+'</small></button>').join('')
    const target=$('ladderDetail')
    if(!active){
      target.innerHTML='<p class="hint">Select a ladder to match bands by size. If you only need to label wells with no detected band, you can skip calibration.</p>'+
        '<button id="skipLadder">Use no-band rule only</button>'
      $('skipLadder').onclick=()=>{step=1;render()}
      return
    }
    const ref=active,lane=lanes[ref.i]
    target.innerHTML='<div class="refHeading"><strong>'+laneName(ref.i)+' · DNA ladder</strong>'+
      '<button class="plain" id="unmark">Remove ladder</button></div>'+
      '<div class="calibration"><div><div id="strip" title="Click a band to add a marker"><img alt="Enlarged ladder" src="'+images[ref.i]+'"><svg id="marks" aria-hidden="true"></svg></div>'+
      '<div class="fine">Click the image to add a band.</div></div>'+
      '<div class="calRight"><div class="spacing"><label>Band spacing <select id="stepSize">'+[0,25,50,100,200,500,1000].map(n=>'<option value="'+n+'" '+(n===ref.step?'selected':'')+'>'+(n?n+' bp':'Custom')+'</option>').join('')+'</select></label>'+
      '<span id="refCount"></span></div>'+
      '<p class="fine">The preset assumes the lowest band is the first step and none are missing. Check against the manufacturer’s chart. Correct sizes or leave unknown bands empty.</p>'+
      '<div id="markTable"></div><label class="check verified"><input type="checkbox" id="verified">I checked the band sizes for '+laneName(ref.i)+'</label></div></div>'
    $('unmark').onclick=()=>{ladders.splice(ladders.indexOf(ref),1);active=ladders[0];drawLadder()}
    $('verified').checked=ref.confirmed
    $('verified').onchange=()=>{
      error('')
      const message=validateLadder(ref)
      if(message){$('verified').checked=false;error(message)}
      ref.confirmed=$('verified').checked
      $('lanePicker').querySelector('[data-ref="'+ref.i+'"] small').textContent=ref.confirmed?'✓':'M'
    }
    const invalidate=()=>{
      error('');ref.confirmed=false;$('verified').checked=false
      $('lanePicker').querySelector('[data-ref="'+ref.i+'"] small').textContent='M'
    }
    function custom(){
      invalidate()
      ref.step=0;$('stepSize').value='0'
    }
    function markers(){
      const h=$('strip').clientHeight,w=$('strip').clientWidth
      if(!h||!w)return
      const fields=$('markTable').querySelectorAll('input')
      const ys=ref.marks.map(m=>m.d/Math.max(1,lane.length)*h)
      const labels=spread(ys,h)
      $('marks').setAttribute('viewBox','0 0 '+w+' '+h)
      $('marks').innerHTML=ref.marks.map((m,j)=>{
        const cls=fields[j]===document.activeElement?'focused':''
        return '<g class="'+cls+'" data-dot="'+j+'"><path d="M0 '+ys[j]+'H'+(.58*w)+'L'+(.69*w)+' '+labels[j]+'"/>'+
          '<text x="'+(.71*w)+'" y="'+labels[j]+'" dominant-baseline="central">'+(m.bp?esc(m.bp):'#'+(j+1))+'</text></g>'
      }).join('')
    }
    function table(){
      markers()
      $('refCount').textContent=ref.marks.length+' bands'
      $('markTable').innerHTML=ref.marks.map((m,j)=>'<div class="bandSize"><span>#'+(j+1)+(j===0?' · bottom':'')+'</span><input aria-label="Band '+(j+1)+' size" type="number" min="1" max="10000000" placeholder="Size" value="'+esc(m.bp)+'"><span>bp</span><button class="plain" aria-label="Remove band '+(j+1)+'" data-del="'+j+'">×</button></div>').join('')||'<p class="fine">No peaks found. Click at least two known bands on the enlarged image.</p>'
      $('markTable').querySelectorAll('input').forEach((el,j)=>{
        el.oninput=()=>{custom();ref.marks[j].bp=el.value;markers()}
        el.onfocus=()=>$('marks').children[j]?.classList.add('focused')
        el.onblur=()=>$('marks').children[j]?.classList.remove('focused')
      })
    }
    $('markTable').onclick=e=>{
      if(e.target.dataset.del===undefined)return
      ref.marks.splice(+e.target.dataset.del,1);custom();table()
    }
    $('strip').onclick=e=>{
      const bounds=$('strip').getBoundingClientRect()
      const d=(e.clientY-bounds.top)*lane.length/bounds.height
      let m=ref.marks.find(t=>Math.abs(t.d-d)<2)
      if(!m){
        m={d,bp:''}
        ref.marks.push(m);ref.marks.sort((a,b)=>b.d-a.d)
        custom();table()
      }
      $('markTable').querySelectorAll('input')[ref.marks.indexOf(m)]?.focus()
    }
    $('stepSize').onchange=e=>{
      invalidate()
      ref.step=+e.target.value
      if(ref.step)ref.marks.forEach((m,j)=>m.bp=ref.step*(j+1))
      table()
    }
    table()
    const stripNode=$('strip')
    stripObserver=new ResizeObserver(()=>{if(stripNode.isConnected)markers()})
    stripObserver.observe(stripNode)
  }
  function ruleForm(){
    const sized=ladders.length>0
    $('analysisBody').innerHTML='<div class="ruleTitle"><strong>'+(sized?'Match band patterns to genotypes':'Label wells without a detected band')+'</strong>'+
      (previous&&(sized||previous.noBandLabel.trim())?'<button id="reuse">Use last rules</button>':'')+'</div>'+
      (sized?'<p>Enter a size in bp or use a plus sign for a pattern that requires both bands, such as <b>200 + 300</b>.</p>'+
      '<div id="rules"></div><div class="ruleFoot"><button id="another">+ Add rule</button>'+
      '<label>Tolerance &nbsp; ± <input id="tolerance" type="number" min="0" value="'+esc(draft.tolerance)+'"> bp</label></div>':'')+
      '<div class="noBandRule"><div class="ruleRow"><label for="noBandLabel">No band detected</label>'+
      '<input id="noBandLabel" aria-describedby="noBandHint" type="text" placeholder="'+(sized?'Optional label':'Enter a label')+'" value="'+esc(draft.noBandLabel)+'">'+
      '<button class="plain" id="clearNoBand" aria-label="Clear no-band label" title="Clear no-band label">×</button></div>'+
      '<p class="fine" id="noBandHint">'+(sized?'Leave empty to skip this rule. ':'')+'For this rule, wells with an ID are preselected. You can select other wells in Review.</p></div>'+
      '<p class="hint">'+(sized?'Band sizes must match one complete pattern. ':'')+'Faint, broad or unmatched bands do not count as missing. Check the image for weak signals before applying labels.</p>'
    if($('reuse'))$('reuse').onclick=()=>{
      if(sized)Object.assign(draft,structuredClone(previous))
      else draft.noBandLabel=previous.noBandLabel
      error('');ruleForm()
    }
    $('noBandLabel').oninput=e=>{draft.noBandLabel=e.target.value;error('')}
    $('clearNoBand').onclick=()=>{draft.noBandLabel=$('noBandLabel').value='';$('noBandLabel').focus();error('')}
    if(!sized){$('noBandLabel').focus();return}
    $('tolerance').oninput=e=>draft.tolerance=e.target.value
    $('another').onclick=()=>{draft.rules.push(blankRule());drawRules();$('rules').lastElementChild.querySelector('input').focus()}
    function drawRules(){
      $('rules').innerHTML='<div class="ruleRow ruleLabels"><span>Required band sizes (bp)</span><span>Genotype</span></div>'+
        draft.rules.map((r,i)=>'<div class="ruleRow"><input type="text" aria-label="Rule '+(i+1)+' bp" placeholder="'+(['200','300','200 + 300'][i]||'Band sizes')+'" value="'+esc(r.bp)+'"><input aria-label="Rule '+(i+1)+' genotype" placeholder="'+(['+/+','Cre'][i]||'Label')+'" value="'+esc(r.label)+'"><button class="plain" aria-label="Remove rule '+(i+1)+'" data-delete="'+i+'">×</button></div>').join('')
      $('rules').querySelectorAll('input').forEach((el,i)=>el.oninput=()=>draft.rules[i>>1][i%2?'label':'bp']=el.value)
      $('rules').querySelectorAll('button').forEach(btn=>btn.onclick=()=>{draft.rules.splice(+btn.dataset.delete,1);if(!draft.rules.length)draft.rules.push(blankRule());drawRules()})
    }
    drawRules()
  }
  function review(){
    const noBand=!!draft.noBandLabel.trim()
    $('analysisBody').innerHTML='<p>'+(noBand?'Check which wells were loaded. An unused well or a very weak signal can also look empty.':'Click a lane to check its results. Uncheck suggestions to leave them blank.')+' Manual entries are kept.</p>'+
      '<div id="reviewLanes">'+images.map((url,i)=>{
        const ref=find(i),lane=lanes[i]
        const ticks=(ref?ref.marks.filter(m=>m.bp):lane.bands).map(b=>'<i style="top:'+100*b.d/Math.max(1,lane.length)+'%"></i>').join('')
        return '<button data-lane="'+i+'" class="'+(ref?'ref':'')+'" title="Show '+laneName(i)+'"><span>'+laneName(i)+'</span>'+
          '<div><img src="'+url+'" alt="">'+ticks+'</div></button>'
      }).join('')+'</div>'+
      '<div id="resultsWrap"><table id="callTable"><thead><tr><th>Use</th><th>Well</th><th>Sample ID</th><th>Estimated bp</th><th>Genotype</th><th>Status</th></tr></thead><tbody>'+
      results.map((r,i)=>{
        const ladder=find(i),manual=isManual(i)
        const status=ladder?'Ladder':manual?'Manual':r.why
        const sizes=ladder?ladder.marks.filter(m=>m.bp).map(m=>m.bp):r.values.map(n=>n==null?'?':Math.round(n))
        return '<tr data-result="'+i+'"><td>'+(r.label&&!manual?'<input type="checkbox" aria-label="Apply '+laneName(i)+'" data-pick="'+i+'" '+(selection.has(i)?'checked':'')+'>':'')+'</td>'+
          '<td><b>'+laneName(i)+'</b></td><td>'+esc(row.cells[i][0]||'–')+'</td><td>'+esc(sizes.join(', ')||'–')+'</td>'+
          '<td><b>'+esc(manual?row.cells[i][1]:r.label||'–')+'</b></td><td><span class="reason '+(status==='Match'?'matched':ladder||manual||status==='No band'&&!r.label?'':'review')+'">'+status+'</span></td></tr>'
      }).join('')+'</tbody></table></div>'+
      '<p class="fine">Ticks mark measured bands. '+(ladders.length?'Estimates use log interpolation between verified markers. A question mark means the band is outside the calibrated range. ':'No ladder was selected, so no sizes are estimated. ')+'Applying replaces earlier automatic calls for this row.</p>'
    function highlight(index){
      for(const el of $('analysisBody').querySelectorAll('.inspecting'))el.classList.remove('inspecting')
      const lane=$('reviewLanes').children[index]
      const tr=$('callTable').tBodies[0].rows[index]
      lane.classList.add('inspecting')
      tr.classList.add('inspecting')
      return {lane,tr}
    }
    $('reviewLanes').onclick=e=>{
      const btn=e.target.closest('[data-lane]')
      if(!btn)return
      const {tr}=highlight(+btn.dataset.lane)
      const wrap=$('resultsWrap')
      wrap.scrollTop+=tr.getBoundingClientRect().top-wrap.getBoundingClientRect().top-wrap.clientHeight*.45
    }
    $('callTable').onpointerover=e=>{
      const tableRow=e.target.closest('[data-result]')
      if(!tableRow)return
      const {lane}=highlight(+tableRow.dataset.result)
      const wrap=$('reviewLanes')
      const rect=lane.getBoundingClientRect(),outer=wrap.getBoundingClientRect()
      if(rect.left<outer.left)wrap.scrollLeft+=rect.left-outer.left-3
      if(rect.right>outer.right)wrap.scrollLeft+=rect.right-outer.right+3
    }
    const update=()=>$('accept').textContent='Apply '+selection.size+' selected'
    $('callTable').onchange=e=>{
      const i=+e.target.dataset.pick
      if(e.target.checked)selection.add(i)
      else selection.delete(i)
      update()
    }
    update()
  }
  render()
}
