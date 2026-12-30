// Copyright (c) 2026 Jordan Chai
import {saveProject} from './project.js'
import {saveMessage} from './project-file.js'
import {library,configuration,saveTemplate,renameSaved,localType,ladderSpec,ladderSteps,useProjectTemplates,sizeText,partOptions,planSettings} from './templates.js'
import {ruleInputs,bindRuleInputs} from './rule-inputs.js'

export function templateOptions(items,esc,index=-1){
  return items.map((t,j)=>'<option value="'+j+'" '+(index===j?'selected':'')+'>'+esc(t.title)+'</option>').join('')
}

export function editTemplates(esc,onSave=()=>{},fromFile=false,initialPart=null){
  const modal=document.createElement('dialog')
  modal.className='libraryDialog'
  modal.setAttribute('aria-labelledby','libraryTitle')
  modal.innerHTML='<div class="heading"><h2 id="libraryTitle">Ladder &amp; rule templates</h2><button id="libraryClose" aria-label="Close templates" class="plain square">×</button></div>'+
    '<div class="libraryBody"><div class="libraryFields"><label>Available templates<select id="libraryList"></select></label>'+
    '<label>Template name<input id="templateName" maxlength="60" placeholder="Name this template" autocomplete="off"></label>'+
    '<button id="renameTemplate" hidden>Rename</button></div>'+
    '<div class="libraryTypes"><label><input type="checkbox" id="withLadder" checked> Ladder sizes</label>'+
    '<label><input type="checkbox" id="withRules"> Genotype rules</label></div>'+
    '<section id="sizesSection"><div class="libraryFields"><label>Ladder spacing<select id="templateSpacing">'+
    '<option value="0">Custom sizes</option>'+ladderSteps.map(n=>'<option value="'+n+'">'+n+' bp</option>').join('')+'</select></label>'+
    '<label id="countField" hidden>Number of bands<input id="templateCount" type="number" min="2" max="4096" step="1" placeholder="Enter band count"></label></div>'+
    '<div id="customSizes"><label for="templateSizes"><b>Band sizes in bp · bottom to top</b></label>'+
    '<textarea rows="2" id="templateSizes" placeholder="Enter sizes separated by commas, spaces or lines"></textarea>'+
    '<p class="fine">Enter at least two increasing sizes. Use a dash for an unknown marker.</p></div>'+
    '<p class="fine" id="spacingHint" hidden>Fixed spacing starts at the first step. Check the sizes against your ladder chart. For uneven steps, choose Custom sizes.</p>'+
    '<div id="sizePreview" role="status"></div></section>'+
    '<section id="ruleSection" hidden></section></div>'+
    '<div class="libraryFooter"><div role="status" id="libraryMessage"></div><button id="libraryDone">Done</button><button id="templateProject">Save template file</button><button id="storeTemplate" class="primary">Save template</button></div>'
  document.body.append(modal)
  const $=id=>modal.querySelector('#'+id)
  let items=[],draft,dirty=false,current='',edited=false
  function message(s,bad=false){
    $('libraryMessage').textContent=s
    $('libraryMessage').classList.toggle('warning',bad)
  }
  function readSizes(){
    const step=+$('templateSpacing').value
    if(step){
      const count=$('templateCount').valueAsNumber
      if(!Number.isInteger(count)||count<2||count>4096)throw Error('Enter a whole number of bands from 2 to 4096.')
      return ladderSpec({sizes:Array.from({length:count},(_,i)=>(i+1)*step),step})
    }
    const raw=$('templateSizes').value.trim()
    if(!raw)throw Error('Enter the ladder sizes first.')
    if(/(^|,)\s*(,|$)/.test(raw))throw Error('Use a dash for an unknown marker.')
    const sizes=raw.split(/[,\s]+/).map(t=>/^[-–—]$/.test(t)?'':t)
    return ladderSpec({sizes})
  }
  function preview(){
    let text=''
    const fixed=+$('templateSpacing').value>0
    $('countField').hidden=$('spacingHint').hidden=!fixed
    $('customSizes').hidden=fixed
    if(fixed?$('templateCount').value:$('templateSizes').value.trim()){
      try{
        const spec=readSizes()
        text=spec.sizes.length+' markers · '+sizeText(spec)+' bp'
      }catch(e){text=e.message}
    }
    $('sizePreview').textContent=text
  }
  function toggle(){
    $('sizesSection').hidden=!$('withLadder').checked
    $('ruleSection').hidden=!$('withRules').checked
    $('storeTemplate').disabled=$('sizesSection').hidden&&$('ruleSection').hidden
  }
  function open(t){
    dirty=edited=false
    items=library()
    current=String(items.findIndex(item=>item.title===t?.title))
    $('libraryList').innerHTML='<option value="-1">New template</option>'+templateOptions(items,esc)
    $('libraryList').value=current
    $('templateName').value=t?.title||''
    $('withLadder').checked=t?!!t.ladder:initialPart!=='ruleset'
    $('withRules').checked=t?!!t.ruleset:initialPart==='ruleset'||initialPart==='combined'
    $('templateSpacing').value=String(t?.ladder?.step||0)
    $('templateCount').value=t?.ladder?.sizes.length||''
    $('templateSizes').value=t?.ladder?sizeText(t.ladder):''
    $('renameTemplate').hidden=!t||!localType(t.title)
    nameControls()
    draft=structuredClone(t?.ruleset||{rules:[{bp:'',label:''},{bp:'',label:''}],limits:{},warning:2,noBandLabel:''})
    $('ruleSection').innerHTML=ruleInputs(draft,true,esc)
    bindRuleInputs($('ruleSection'),draft,true,esc,s=>message(s,!!s))
    toggle();preview()
    message(t?localType(t.title)?'Edit the name to rename or save a copy.':'Available in this window. Save a copy to keep it on this device.':'Save ladder sizes and rules together in one .gelmark file.')
    modal.querySelector('.libraryBody').scrollTop=0
  }
  function nameControls(){
    const t=items[current],changed=t&&$('templateName').value.trim()!==t.title
    $('renameTemplate').disabled=!changed||edited
    $('storeTemplate').textContent=changed?'Save as new':t&&localType(t.title)==='template'?'Update template':'Save template'
  }
  $('renameTemplate').onclick=()=>{
    try{
      const title=renameSaved(items[current].title,$('templateName').value)
      open(library().find(t=>t.title===title))
      message('Renamed to “'+title+'”. Saved projects keep their original settings.')
    }catch(e){message(e.message,true)}
  }
  function canLeave(){
    return !dirty||confirm('Leave without saving these template edits?')
  }
  $('libraryList').onchange=e=>{
    if(canLeave())open(items[+e.target.value])
    else e.target.value=current
  }
  $('templateCount').oninput=$('templateSizes').oninput=preview
  $('templateSpacing').onchange=()=>{
    preview()
    if(+$('templateSpacing').value)$('templateCount').select()
  }
  $('withRules').onchange=$('withLadder').onchange=toggle
  modal.oninput=e=>{
    if(e.target===$('libraryList'))return
    if(e.target!==$('templateName'))edited=true
    dirty=true;nameControls();message('')
  }
  $('ruleSection').onclick=e=>{if(e.target.closest('button')){dirty=edited=true;nameControls()}}
  $('templateProject').onclick=async()=>{
    try{
      const item=configuration({title:$('templateName').value.trim(),ladder:$('withLadder').checked?readSizes():null,ruleset:$('withRules').checked?draft:null})
      modal.inert=true
      const result=await saveProject({templates:[item]},item.title)
      if(result!=='cancelled'){
        useProjectTemplates([item],true)
        dirty=false
      }
      message(saveMessage(result).replace('Project','Template')+(result!=='cancelled'?' · Available in this window.':''))
    }catch(e){message(e.message,true)}
    finally{modal.inert=false}
  }
  $('storeTemplate').onclick=()=>{
    try{
      const item=saveTemplate($('templateName').value,$('withLadder').checked?readSizes():null,$('withRules').checked?draft:null)
      open(item);onSave(item)
      message('Saved “'+item.title+'” on this device.')
    }catch(e){message(e.message,true)}
  }
  $('libraryClose').onclick=$('libraryDone').onclick=()=>{if(canLeave())modal.close()}
  modal.oncancel=e=>{if(!canLeave())e.preventDefault()}
  modal.onclose=()=>modal.remove()
  if(fromFile){
    const choices=library()
    open(choices.find(t=>JSON.stringify(t)===JSON.stringify(fromFile))||
      choices.find(t=>t.fileTitle===fromFile.title&&JSON.stringify(configuration({...t,title:t.fileTitle}))===JSON.stringify(fromFile))||
      choices.find(t=>t.title===fromFile.title))
  }else open()
  modal.showModal()
}

// Change one part at a time. A combined template never replaces the other choice.
export function gelTemplateFields(target,settings,esc,onChange){
  const items=library()
  const both=items.filter(t=>t.ladder&&t.ruleset)
  const combo=target.querySelector('#gelCombined')
  const match=both.findIndex(t=>['ladder','ruleset'].every(key=>{
    const saved=settings?.[key]
    return saved&&(t.title===saved.title||t.fileTitle===saved.title)&&JSON.stringify(t[key])===JSON.stringify(saved[key])
  }))
  combo.innerHTML='<option value="-1" disabled>Choose a template</option>'+templateOptions(both,esc,match)+
    '<option value="file">Open .gelmark template…</option>'
  combo.value=String(match)
  combo.onchange=()=>{
    if(combo.value==='file'){
      combo.value=String(match)
      document.getElementById('analysisFile').click()
      return
    }
    const item=both[+combo.value]
    if(item)onChange(planSettings({ladder:item,ruleset:item}),true)
  }
  for(const [key,id,create] of [['ladder','gelLadder','New ladder…'],['ruleset','gelRules','New rules…']]){
    const field=target.querySelector('#'+id)
    const {list,index}=partOptions(items,key,settings?.[key])
    field.innerHTML='<option value="-1">Set manually</option>'+templateOptions(list,esc,index)+
      '<option value="new">'+create+'</option>'
    field.title=field.selectedOptions[0].textContent+' · Starting value for new rows on this image'
    function choose(item){
      if(item&&!item[key])return
      onChange(planSettings({...settings,[key]:item}))
    }
    field.onchange=()=>{
      if(field.value==='new'){
        field.value=String(index)
        editTemplates(esc,choose,false,key)
      }else choose(list[+field.value])
    }
  }
}

export function planTemplateFields(target,plan,esc,changed){
  target.innerHTML='<div class="benchBar"><label>Ladder prefill (optional)<select id="planLadder"></select></label>'+
    '<label>Rule prefill (optional)<select id="planRules"></select></label><button id="newTemplate">Analysis templates</button></div>'+
    '<p>Mark ladder wells on the map. Choose or change the ladder and rules separately for each gel after upload.</p>'
  function populate(){
    const items=library()
    for(const [key,id] of [['ladder','planLadder'],['ruleset','planRules']]){
      const field=target.querySelector('#'+id),saved=plan.analysisTemplates?.[key]
      const {list,index}=partOptions(items,key,saved)
      field.innerHTML='<option value="-1">Choose after upload</option>'+templateOptions(list,esc,index)
      field.onchange=()=>{
        const item=list[+field.value]
        plan.analysisTemplates??={}
        if(item)plan.analysisTemplates[key]={title:item.title,[key]:structuredClone(item[key])}
        else delete plan.analysisTemplates[key]
        changed()
      }
    }
  }
  target.querySelector('#newTemplate').onclick=()=>editTemplates(esc,item=>{
    plan.analysisTemplates??={}
    for(const key of ['ladder','ruleset'])if(item[key])plan.analysisTemplates[key]={title:item.title,[key]:item[key]}
    changed();populate()
  })
  populate()
}
