import {profiles,validateLadder,parseRowRules,groupAt,classify} from './bands.js'
import {wellRules} from './well-rules.js'
import {saveProject} from './project.js'
import {saveMessage} from './project-file.js'
import {ruleInputs,bindRuleInputs} from './rule-inputs.js'
import {editTemplates,templateOptions} from './template-editor.js'
import {library,assignSizes,fromRef,ruleSpec,saveTemplate,sizeText,partOptions,templateTitle,renameSaved,ladderSteps,useProjectTemplates} from './templates.js'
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
  const defaults=row.analysisTemplates
  let pendingLadder=null,loadedRules='',notice=''
  const draft=structuredClone(saved||{ladders:[],rules:[blankRule(),blankRule()],limits:{},noBandLabel:'',warning:2,edits:{}})
  const syncBands=()=>lanes.forEach((lane,i)=>lane.bands=draft.edits[i]??original[i])
  syncBands()
  const ladders=draft.ladders
  let current=draft,presetName=''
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
  function loadRules(t,sized=true,set=draft){
    if(sized)Object.assign(set,structuredClone(t.ruleset))
    else set.noBandLabel=t.ruleset.noBandLabel
    reviewedDraft=undefined
    if(set===draft){loadedRules=t.title;current=draft}
    else set.title=t.title.slice(0,60)
  }
  function addRef(i){
    const assigned=groupAt(draft,i)
    if(assigned){
      if(!confirm(laneName(i)+' will become a ladder and leave “'+assigned.title+'”. Continue?'))return active
      assigned.wells=assigned.wells.filter(j=>j!==i)
      if(!assigned.wells.length){
        draft.ruleGroups=draft.ruleGroups.filter(g=>g!==assigned)
        if(!draft.ruleGroups.length)delete draft.ruleGroups
        if(current===assigned)current=draft
      }
    }
    delete draft.edits[i]
    syncBands()
    const ref={i,step:0,confirmed:false,marks:lanes[i].bands.map(b=>({d:b.d,bp:''}))}
    ladders.push(ref)
    if(pendingLadder){
      try{assignSizes(ref,pendingLadder.ladder)}
      catch(e){notice=laneName(i)+' · '+e.message}
    }
    return ref
  }
  function addMappedLadders(){
    for(const [i,slot] of (row.bench||[]).entries()){
      if(slot?.role==='ladder'&&!slot.recheck&&i<lanes.length)addRef(i)
    }
    active=ladders[0]
  }
  function useDefaults(){
    if(defaults.ladder){
      // Keep existing markers on an edited row. New rows use the confirmed map.
      if(!ladders.length){
        pendingLadder=defaults.ladder
        addMappedLadders()
      }else{
        // A failed reload leaves every existing ladder and rule untouched.
        const next=structuredClone(ladders)
        for(const ref of next){
          try{assignSizes(ref,defaults.ladder.ladder)}
          catch(e){throw Error(laneName(ref.i)+' · '+e.message)}
        }
        pendingLadder=defaults.ladder
        ladders.splice(0,ladders.length,...next)
      }
      active=ladders[0]
      reviewedDraft=undefined
    }
    if(defaults.ruleset)loadRules(defaults.ruleset)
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
  function submit(skipRules=false){
    if(step===0){
      if(!validate())return false
      step=1
      if(!skipRules){render();return false}
    }
    if(step===1){
      if(!ladders.length&&!draft.noBandLabel.trim())return error('Enter a label for wells with no detected band.')
      try{parsed=parseRowRules(draft,row.n)}catch(e){
        if(skipRules)render()
        return error(e.message)
      }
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
  $('buttons').insertAdjacentHTML('beforeend','<button id="genotypeNow" class="primary" hidden>Estimate genotypes</button>')
  $('genotypeNow').onclick=()=>submit(true)
  $('previousStep').onclick=()=>{step--;render()}
  $('ladderOnly').onclick=()=>{
    if((!ladders.length&&saved)||validate()){
      if(ladders.length&&draft.ruleGroups?.length){
        try{parseRowRules(draft,row.n)}catch(e){return error(e.message)}
      }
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
    $('genotypeNow').hidden=true
    $('accept').classList.toggle('primary',step<2)
    if($('pendingNotice'))$('pendingNotice').hidden=step<2
    $('accept').textContent=['Continue to rules','Estimate genotypes','Apply selected'][step]
    if(step===0)reference()
    if(step===1)ruleForm()
    if(step>=2)review.mount(step===3)
  }
  function reference(){
    const list=presets()
    const linked=[defaults?.ladder&&'Ladder · '+defaults.ladder.title,defaults?.ruleset&&'Rules · '+defaults.ruleset.title].filter(Boolean)
    $('analysisBody').innerHTML='<div class="templateHeader"><span>'+(linked.length?'Gel defaults · '+esc(linked.join(' / ')):'Reuse ladder sizes in any well')+'</span>'+
      (linked.length?'<button id="loadPlanAnalysis" class="plain">Load gel settings</button>':'')+
      '<button id="manageTemplates" class="plain">Analysis templates</button></div>'+
      (list.length?'<div class="presetLine"><select id="presetChoice" aria-label="Saved preset">'+presetOptions(list,esc)+'</select><button id="usePreset">Load preset</button><button id="renamePreset">Rename</button></div>'+
        '<div class="presetLine" id="renameLine" hidden><input id="newPresetName" aria-label="New preset name" maxlength="60"><button id="applyRename">Save name</button></div>':'')+
      (saved&&linked.length?'<p class="fine">This row has a saved analysis. Load gel settings to try the selected templates before applying changes.</p>':'')+
      '<p>Select the DNA ladder columns. Click a selected column to edit its sizes.</p>'+
      '<div id="lanePicker"></div><p id="loadedRuleSummary" class="templateHint" hidden></p><div id="ladderDetail"></div>'+
      (saved&&Object.keys(row.autoCalls||{}).length?'<p class="fine">Saving ladders only clears earlier automatic calls for this row. Manual labels are kept.</p>':'')
    $('manageTemplates').onclick=()=>{
      editTemplates(esc)
      document.querySelector('.libraryDialog').addEventListener('close',reference,{once:true})
    }
    if(list.length){
      const selected=()=>list[+$('presetChoice').value]
      $('presetChoice').onchange=()=>{$('renameLine').hidden=true}
      $('renamePreset').onclick=()=>{
        $('renameLine').hidden=false
        $('newPresetName').value=selected().title
        $('newPresetName').select()
      }
      $('applyRename').onclick=()=>{
        try{
          const old=selected().title,index=$('presetChoice').value
          const title=renameSaved(old,$('newPresetName').value)
          if(presetName===old)presetName=title
          if(loadedRules===old)loadedRules=title
          reference()
          $('presetChoice').value=index
        }catch(e){error(e.message)}
      }
    }
    if($('loadPlanAnalysis'))$('loadPlanAnalysis').onclick=()=>{
      try{useDefaults();drawLadder()}catch(e){error(e.message)}
    }
    if(list.length)$('usePreset').onclick=()=>{
      const p=list[+$('presetChoice').value]
      try{
        const projected=projectPreset(p,lanes.map((l,i)=>({...l,bands:original[i]})))
        if(draft.ruleGroups?.length&&!confirm('Replace the current well assignments with this preset?'))return
        delete draft.ruleGroups
        current=draft;presetName=p.title
        ladders.splice(0,ladders.length,...projected.ladders)
        Object.assign(draft,projected,{ladders,edits:draft.edits})
        for(const l of ladders)delete draft.edits[l.i]
        active=ladders[0]
        pendingLadder=null;loadedRules=p.title
        syncBands()
        reviewedDraft=undefined
        if(!active){step=1;render()}else drawLadder()
      }catch(e){error(e.message+'. Set ladders manually, then load the rules in the next step.')}
    }
    $('lanePicker').onclick=e=>{
      const button=e.target.closest('button')
      if(!button)return
      const i=+button.dataset.ref
      active=find(i)||addRef(i)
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
    const quick=!!(loadedRules&&ladders.length)
    $('genotypeNow').hidden=!quick
    $('accept').textContent=quick?'Edit rules':'Continue to rules'
    $('accept').classList.toggle('primary',!quick)
    $('loadedRuleSummary').hidden=!quick
    if(quick){
      const groups=draft.ruleGroups?.length?' · '+(draft.ruleGroups.length+1)+' rule sets':''
      $('loadedRuleSummary').textContent='Rules loaded · '+loadedRules+groups+'. Check the ladder sizes, then estimate genotypes or edit rules by well.'
    }
    const target=$('ladderDetail')
    if(!active){
      target.innerHTML=(pendingLadder?'<p class="templateHint">'+esc(pendingLadder.title)+' · Select the ladder well to use these sizes.</p>':'')+
        '<p class="hint">Select a ladder to match bands by size. If you only need to label wells with no detected band, you can skip calibration.</p>'+
        '<button id="skipLadder">Use no-band rule only</button>'
      $('skipLadder').onclick=()=>{
        if(draft.ruleGroups?.length&&!confirm('Clear rule groups to use only a no-band rule?'))return
        delete draft.ruleGroups;current=draft
        step=1;render()
      }
      return
    }
    const ref=active,lane=lanes[ref.i]
    const {list:options,index:selected}=partOptions(library(),'ladder',pendingLadder)
    target.innerHTML='<div class="refHeading"><strong>'+laneName(ref.i)+' · DNA ladder</strong>'+
      '<button class="plain" id="unmark">Remove ladder</button></div>'+
      (options.length?'<div class="presetLine sizeChoices"><select aria-label="Ladder template" id="ladderChoice">'+templateOptions(options,esc,selected)+'</select>'+
        '<button id="useLadder">Load sizes</button><button id="useBoth">Load sizes &amp; rules</button></div><p id="sizeSummary" class="fine"></p>':'')+
      '<div class="calibration"><div><div id="strip" title="Click a band to add a marker"><img alt="Enlarged ladder" src="'+images[ref.i]+'"><svg id="marks" aria-hidden="true"></svg></div>'+
      '<div class="fine">Click image or enter position below well.</div>'+
      '<div class="ladderPosition"><input aria-label="Ladder pixel below well" id="ladderPx" type="number" required min="0" step="any" max="'+lane.length+'" placeholder="0–'+lane.length+' px"><button id="addLadderMark">Add</button></div></div>'+
      '<div class="calRight"><div class="spacing"><label>Band spacing <select id="stepSize">'+[0,...ladderSteps].map(n=>'<option value="'+n+'" '+(n===ref.step?'selected':'')+'>'+(n?n+' bp':'Custom')+'</option>').join('')+'</select></label>'+
      '<span id="refCount"></span></div>'+
      '<p class="fine">Fixed spacing starts at the first step and assumes no missing bands. Check sizes against your ladder chart. Leave unknown bands empty.</p>'+
      '<div id="markTable"></div><label class="check verified"><input type="checkbox" id="verified">I checked the band sizes for '+laneName(ref.i)+'</label></div></div>'+
      '<div class="presetLine"><input id="ladderName" maxlength="60" placeholder="Ladder template name" aria-label="Ladder template name"><button id="saveLadder">Save ladder template</button></div>'+
      '<p role="status" id="ladderStatus" class="fine"></p>'
    if(options.length){
      const choice=()=>options[+$('ladderChoice').value]
      const describe=()=>{
        const t=choice()
        $('useBoth').hidden=!t.ruleset
        $('sizeSummary').textContent=t.ladder.sizes.length+' markers · '+sizeText(t.ladder)+' bp · bottom to top'
      }
      $('ladderChoice').onchange=describe
      describe()
      function useSizes(both){
        const t=choice()
        try{
          assignSizes(ref,t.ladder)
          if(both)loadRules(t)
          reviewedDraft=undefined
          drawLadder()
          $('ladderChoice').value=String(options.indexOf(t))
          $('ladderChoice').onchange()
          $('ladderStatus').textContent=t.title+' · '+(both?'Sizes and rules':'Sizes')+' loaded. Check '+laneName(ref.i)+'.'
        }catch(e){error(e.message)}
      }
      $('useLadder').onclick=()=>useSizes(false)
      $('useBoth').onclick=()=>useSizes(true)
    }
    $('saveLadder').onclick=()=>{
      try{
        const t=saveTemplate($('ladderName').value,fromRef(ref),null)
        drawLadder()
        const sel=$('ladderChoice')
        sel.value=String([...sel.options].findIndex(o=>o.textContent===t.title))
        sel.onchange()
        $('ladderStatus').textContent='Saved “'+t.title+'”. Select another ladder well to reuse it.'
      }catch(e){error(e.message)}
    }
    if(notice){error(notice);notice=''}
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
    const preferred=current===draft?defaults?.ruleset:null
    const source=current===draft?loadedRules:current.title
    const {list,index}=partOptions(library().filter(p=>sized||p.ruleset?.noBandLabel),'ruleset',
      sized||preferred?.ruleset.noBandLabel?preferred:null)
    const chosen=source===preferred?.title?index:list.findIndex(t=>t.title===source)
    $('analysisBody').innerHTML=(sized?'<section id="wellRules"></section>':'')+
      '<div class="ruleTitle"><strong>'+(sized?'Match band patterns to genotypes':'Label wells without a detected band')+'</strong>'+
      (previous&&(sized||previous.noBandLabel.trim())?'<button id="reuse">Use last rules</button>':'')+'</div>'+
      (list.length?'<div class="presetLine"><select id="ruleChoice" aria-label="Rule preset">'+templateOptions(list,esc,chosen)+'</select><button id="useRules">Load rules</button></div>':'')+
      ruleInputs(current,sized,esc)+
      '<div class="presetLine">'+
      '<input id="presetName" maxlength="60" placeholder="Preset name" aria-label="Preset name"><button id="saveRuleTemplate">Save rules only</button><button id="savePreset">Save preset</button>'+
      (sized?(ladders.length>1?'<select id="fileLadder" aria-label="Ladder for template file">'+ladders.map((l,j)=>'<option value="'+j+'">Ladder '+laneName(l.i)+'</option>').join('')+'</select>':'')+
      '<button id="saveCombined" class="primary">Save template file</button>':'')+'</div>'+
      '<p id="presetStatus" class="fine" role="status"></p>'
    if(sized)wellRules($('wellRules'),draft,row,k,current,esc,set=>{
      current=set;error('');ruleForm()
    })
    $('presetName').value=presetName
    $('presetName').oninput=e=>{presetName=e.target.value}
    $('presetStatus').textContent=(source?'Editing “'+source+'”. ':'')+(sized?
      'Template file includes the selected ladder and active rules. Save preset keeps the whole row setup on this device.':
      'Save these no-band rules on this device.')
    if(sized)$('saveCombined').onclick=async()=>{
      const modal=$('modal')
      try{
        const title=templateTitle(presetName||source||'')
        const item={title,ladder:fromRef(ladders[+($('fileLadder')?.value||0)]),ruleset:ruleSpec(current)}
        modal.inert=true
        error('')
        const result=await saveProject({templates:[item]},title)
        if(result!=='cancelled')useProjectTemplates([item],true)
        $('presetStatus').textContent=saveMessage(result).replace('Project','Template')
      }catch(e){error(e.message)}
      finally{modal.inert=false}
    }
    if(list.length)$('useRules').onclick=()=>{
      const item=list[+$('ruleChoice').value]
      loadRules(item,sized,current)
      error('');ruleForm()
      $('presetStatus').textContent='Loaded “'+item.title+'”. Shared ladder unchanged.'
    }
    $('saveRuleTemplate').onclick=()=>{
      try{
        const item=saveTemplate($('presetName').value,null,ruleSpec(current,sized))
        if(current===draft)loadedRules=item.title
        else current.title=item.title
        error('');ruleForm()
        $('presetStatus').textContent='Rules saved on this device.'
      }catch(e){error(e.message)}
    }
    $('savePreset').onclick=()=>{
      try{
        const item=savePreset($('presetName').value,draft,row.n)
        presetName=item.title
        error('');ruleForm()
        $('presetStatus').textContent='Preset saved on this device.'
      }catch(e){error(e.message)}
    }
    if($('reuse'))$('reuse').onclick=()=>{
      if(current===draft)loadedRules=''
      if(sized)Object.assign(current,structuredClone(previous))
      else current.noBandLabel=previous.noBandLabel
      error('');ruleForm()
    }
    bindRuleInputs($('analysisBody'),current,sized,esc,error)
  }
  if(!saved){
    if(defaults)useDefaults()
    if(!defaults?.ladder)addMappedLadders()
  }
  if(direct&&row.review&&(ladders.length||draft.noBandLabel.trim())){
    step=1
    render()
    submit()
  }else render()
}
