import {profiles,validateLadder,bandRanges,parseRules,classify} from './bands.js'
import {createReview} from './review.js'
import {letter,name} from './layout.js'
import {presets,savePreset,presetOptions,projectPreset,applyCalls} from './presets.js'

const $=id=>document.getElementById(id)
const blankRule=()=>({bp:'',label:''})
let previous=null
export function resetAnalysis(row) {
  for(const [i,old] of Object.entries(row.autoCalls||{})){
    if(row.cells[i]?.[1]===old)row.cells[i][1]=''
  }
  delete row.autoCalls
  delete row.review
  delete row.analysis
}

// A narrow view following the center of the lane. Coordinates in this view
// start at the well and increase downwards, like the numerical profiles.
export function strip(g,lane){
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

export function openAnalysis(g,k,{dialog,esc,record,done,direct,icon,total}){
  const row=g.rows[k]
  if(!row)return
  const lanes=profiles(g,k)
  const original=lanes.map(l=>l.bands)
  const images=lanes.map(l=>strip(g,l))
  const saved=row.analysis
  const draft=structuredClone(saved||{ladders:[],rules:[blankRule(),blankRule()],limits:{},noBandLabel:'',warning:2,edits:{}})
  const syncBands=()=>lanes.forEach((lane,i)=>lane.bands=draft.edits[i]??original[i])
  syncBands()
  const ladders=draft.ladders
  let active=ladders[0],step=0,results=[],selection=new Set()
  let stripObserver,reviewedDraft,parsed,review
  const laneName=i=>name(k,i)
  const isManual=i=>row.cells[i][1].trim()&&row.autoCalls?.[i]!==row.cells[i][1]
  const find=i=>ladders.find(l=>l.i===i)
  const error=message=>{
    $('analysisError').textContent=message
    if(message)$('analysisError').scrollIntoView({block:'nearest'})
    return false
  }
  function commit(calls){
    record()
    resetAnalysis(row)
    if(ladders.length||calls){
      if(calls) {
        applyCalls(row,draft,review.results,selection)
        Object.assign(g,review.tone)
        previous=structuredClone({rules:draft.rules,limits:draft.limits,noBandLabel:draft.noBandLabel,warning:draft.warning})
      }else{
        row.analysis=structuredClone(draft)
        row.autoCalls={}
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
      if(!ladders.length&&!draft.noBandLabel.trim())return error('Enter a label for wells with no detected band.')
      try{parsed=parseRules(ladders.length?draft.rules:[],draft.limits,draft.noBandLabel,draft.warning)} catch(e){return error(e.message)}
      const key=JSON.stringify(draft)
      if(key!==reviewedDraft){
        reviewedDraft=key
        results=classify(lanes,ladders,parsed)

        selection=new Set()
        const unchanged=key===JSON.stringify(saved)
        results.forEach((r,i)=>{
          if(!r.label||isManual(i))return
          if(unchanged&&row.review?.[i]?.decision==='blank')return
          // Reuse only the same choices for the same draft.
          if(r.faint||r.boundary||draft.edits[i]){
            if(unchanged&&row.autoCalls?.[i]===r.label)selection.add(i)
            return
          }
          // An unused well and an undetected band can look identical.
          const accepted=unchanged&&row.autoCalls?.[i]===r.label
          if(r.why!=='No band'||row.cells[i][0].trim()||accepted)selection.add(i)
        })
        review=createReview({g,k,lanes,images,original,draft,parsed,results,selection,esc,icon,isManual,unchanged,total,
          edited:()=>{reviewedDraft=JSON.stringify(draft)},
          navigate:n=>{step=n;render()},
          exportAs:which=>{
            commit(true)
            $('modal').addEventListener('close',()=>$(which).click(),{once:true})
            $('modal').close()
          }})
      }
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
    $('content').scrollTop=0
    $('modal').classList.toggle('workbench',step>=2)
    $('analysisNav').hidden=step>=2
    $('previousStep').textContent=step===3?'Back to review':step===2?'Back to rules':'Back'
    $('analysisNav').innerHTML=['Ladders','Rules','Review'].map((s,i)=>'<span class="'+(i===step?'current':'')+'">'+(i+1)+' &nbsp;'+s+'</span>').join('')
    $('previousStep').hidden=!step
    $('ladderOnly').hidden=step!==0||!ladders.length&&!saved
    $('ladderOnly').textContent=ladders.length?'Save ladders only':'Clear rules & auto calls'
    $('accept').classList.toggle('primary',step<2)
    if($('pendingNotice'))$('pendingNotice').hidden=step<2
    $('accept').textContent=['Continue to rules','Estimate genotypes','Apply selected'][step]
    if(step===0)reference()
    if(step===1)ruleForm()
    if(step>=2)review.mount(step===3)
  }
  function reference(){
    const list=presets()
    $('analysisBody').innerHTML=(list.length?'<div class="presetLine"><select id="presetChoice" aria-label="Saved preset">'+presetOptions(list,esc)+'</select><button id="usePreset">Load preset</button></div>':'')+
      '<p>Select the DNA ladder columns. Click a selected column to edit its sizes.</p>'+
      '<div id="lanePicker"></div><div id="ladderDetail"></div>'+
      (saved&&Object.keys(row.autoCalls||{}).length?'<p class="fine">Saving ladders only clears earlier automatic calls for this row. Manual labels are kept.</p>':'')
    if(list.length)$('usePreset').onclick=()=>{
      const p=list[+$('presetChoice').value]
      try{
        const projected=projectPreset(p,lanes.map((l,i)=>({...l,bands:original[i]})))
        ladders.splice(0,ladders.length,...projected.ladders)
        Object.assign(draft,projected,{ladders,edits:draft.edits})
        for(const l of ladders)delete draft.edits[l.i]
        active=ladders[0]
        syncBands()
        reviewedDraft=undefined
        if(!active){step=1;render()}else drawLadder()
      }catch(e){error(e.message+'. Set ladders manually, then load the rules in the next step.')}
    }
    $('lanePicker').onclick=e=>{
      const button=e.target.closest('button')
      if(!button)return
      const i=+button.dataset.ref
      if(!find(i)){
        delete draft.edits[i]
        syncBands()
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
      '<div class="fine">Click image or enter position below well.</div>'+
      '<div class="ladderPosition"><input aria-label="Ladder pixel below well" id="ladderPx" type="number" required min="0" step="any" max="'+lane.length+'" placeholder="0–'+lane.length+' px"><button id="addLadderMark">Add</button></div></div>'+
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
        const d='M0 '+ys[j]+'H'+(.58*w)+'L'+(.69*w)+' '+labels[j]
        return '<g class="'+cls+'" data-dot="'+j+'"><path class="backing" d="'+d+'"/><path d="'+d+'"/>'+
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
    function addMarker(d){
      let m=ref.marks.find(t=>Math.abs(t.d-d)<2)
      if(!m){
        m={d,bp:''}
        ref.marks.push(m);ref.marks.sort((a,b)=>b.d-a.d)
        custom();table()
      }
      $('markTable').querySelectorAll('input')[ref.marks.indexOf(m)]?.focus()
    }
    $('strip').onclick=e=>{
      const bounds=$('strip').getBoundingClientRect()
      addMarker((e.clientY-bounds.top)*lane.length/bounds.height)
    }
    $('addLadderMark').onclick=()=>{
      if($('ladderPx').reportValidity())addMarker($('ladderPx').valueAsNumber)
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
    const list=presets().filter(p=>sized||p.noBandLabel)
    $('analysisBody').innerHTML='<div class="ruleTitle"><strong>'+(sized?'Match band patterns to genotypes':'Label wells without a detected band')+'</strong>'+
      (previous&&(sized||previous.noBandLabel.trim())?'<button id="reuse">Use last rules</button>':'')+'</div>'+
      (sized?'<p>Enter a size in bp or use a plus sign for a pattern that requires both bands, such as <b>200 + 300</b>.</p>'+
      '<div id="rules"></div><button id="another">+ Add rule</button>'+
      '<section id="bandRanges" hidden><div class="ruleTitle"><strong>Accepted ranges (bp)</strong><button class="plain" id="resetRanges">Reset ranges</button></div>'+
      '<div id="rangeRows"></div><p class="fine">Edit a lower limit to move a shared boundary. The higher band includes that value. Set an upper limit separately to leave a gap.</p>'+
      '<label class="warningDistance">Review within <input type="number" min="0" step="any" id="warningBp" value="'+esc(draft.warning)+'"> bp of a limit · 0 turns warnings off</label></section>':'')+
      '<div class="noBandRule"><div class="ruleRow"><label for="noBandLabel">No band detected</label>'+
      '<input id="noBandLabel" aria-describedby="noBandHint" type="text" placeholder="'+(sized?'Optional label':'Enter a label')+'" value="'+esc(draft.noBandLabel)+'">'+
      '<button class="plain" id="clearNoBand" aria-label="Clear no-band label" title="Clear no-band label">×</button></div>'+
      '<p class="fine" id="noBandHint">'+(sized?'Leave empty to skip this rule. ':'')+'For this rule, wells with an ID are preselected. You can select other wells in Review.</p></div>'+
      '<div class="presetLine">'+(list.length?'<select id="ruleChoice" aria-label="Rule preset">'+presetOptions(list,esc)+'</select><button id="useRules">Load rules</button>':'')+
      '<input id="presetName" maxlength="60" placeholder="Preset name" aria-label="Preset name"><button id="savePreset">Save preset</button></div><p id="presetStatus" class="fine" role="status">Presets include rules and ladder sizes. Check each new image before applying.</p>'
    if(sized)$('warningBp').oninput=e=>{draft.warning=e.target.value;error('')}
    if(list.length)$('useRules').onclick=()=>{
      const {rules,limits,noBandLabel,warning}=list[+$('ruleChoice').value]
      Object.assign(draft,{rules,limits,noBandLabel,warning})
      error('');ruleForm()
    }
    $('savePreset').onclick=()=>{
      try{
        savePreset($('presetName').value,draft)
        error('');ruleForm()
        $('presetStatus').textContent='Preset saved on this device.'
      }catch(e){error(e.message)}
    }
    if($('reuse'))$('reuse').onclick=()=>{
      if(sized)Object.assign(draft,structuredClone(previous))
      else draft.noBandLabel=previous.noBandLabel
      error('');ruleForm()
    }
    $('noBandLabel').oninput=e=>{draft.noBandLabel=e.target.value;error('')}
    $('clearNoBand').onclick=()=>{draft.noBandLabel=$('noBandLabel').value='';$('noBandLabel').focus();error('')}
    if(!sized){$('noBandLabel').focus();return}
    $('resetRanges').onclick=()=>{draft.limits={};error('');drawRanges()}
    function drawRanges(){
      const ranges=bandRanges(draft.rules,draft.limits)
      $('bandRanges').hidden=!ranges.length
      const field=(r,key,label)=>'<input type="number" min="1" max="10000000" data-bp="'+r.bp+'" data-limit="'+key+'" aria-label="'+label+' for '+r.bp+' bp" value="'+esc(draft.limits[r.bp]?.[key]??r[key])+'">'
      $('rangeRows').innerHTML=ranges.map(r=>
        '<div class="rangeRow"><b>'+r.bp+' bp</b>'+field(r,'from','Minimum')+'<span></span>'+field(r,'to','Maximum')+'</div>'
      ).join('')
      function endpoints(){
        const current=bandRanges(draft.rules,draft.limits)
        $('rangeRows').querySelectorAll('.rangeRow').forEach((el,i)=>{
          const r=current[i]
          if(draft.limits[r.bp]?.to==null)el.querySelector('[data-limit="to"]').value=r.to||''
          el.querySelector('span').textContent=r.to===current[i+1]?.from?'to <':'through'
        })
      }
      $('rangeRows').oninput=e=>{
        const {bp,limit}=e.target.dataset
        draft.limits[bp]??={}
        draft.limits[bp][limit]=e.target.value
        error('');endpoints()
      }
      endpoints()
    }
    $('another').onclick=()=>{draft.rules.push(blankRule());drawRules();$('rules').lastElementChild.querySelector('input').focus()}
    function drawRules(){
      $('rules').innerHTML='<div class="ruleRow ruleLabels"><span>Required band sizes (bp)</span><span>Genotype</span></div>'+
        draft.rules.map((r,i)=>'<div class="ruleRow"><input type="text" aria-label="Rule '+(i+1)+' bp" placeholder="'+(['200','300','200 + 300'][i]||'Band sizes')+'" value="'+esc(r.bp)+'"><input aria-label="Rule '+(i+1)+' genotype" placeholder="'+(['+/+','Cre'][i]||'Label')+'" value="'+esc(r.label)+'"><button class="plain" aria-label="Remove rule '+(i+1)+'" data-delete="'+i+'">×</button></div>').join('')
      $('rules').querySelectorAll('input').forEach((el,i)=>el.oninput=()=>{
        draft.rules[i>>1][i%2?'label':'bp']=el.value
        error('')
        if(i%2===0)drawRanges()
      })
      $('rules').querySelectorAll('button').forEach(btn=>btn.onclick=()=>{draft.rules.splice(+btn.dataset.delete,1);if(!draft.rules.length)draft.rules.push(blankRule());drawRules()})
      drawRanges()
    }
    drawRules()
  }
  if(direct&&row.review&&(ladders.length||draft.noBandLabel.trim())){
    step=1
    render()
    submit()
  }else render()
}
