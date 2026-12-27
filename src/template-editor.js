// Copyright (c) 2026 Jordan Chai
import {library,saveTemplate,ladderSpec,sizeText} from './templates.js'
import {ruleInputs,bindRuleInputs} from './rule-inputs.js'

export function templateOptions(items,esc,index=-1){
  return items.map((t,j)=>'<option value="'+j+'" '+(index===j?'selected':'')+'>'+esc(t.title)+'</option>').join('')
}

export function editTemplates(esc,onSave=()=>{}){
  const modal=document.createElement('dialog')
  modal.className='libraryDialog'
  modal.setAttribute('aria-labelledby','libraryTitle')
  modal.innerHTML='<div class="heading"><h2 id="libraryTitle">Analysis templates</h2><button id="libraryClose" aria-label="Close templates" class="plain square">×</button></div>'+
    '<div class="libraryBody"><div class="libraryFields"><label>Saved on this device<select id="libraryList"></select></label>'+
    '<label>Template name<input id="templateName" maxlength="60" placeholder="Name this template" autocomplete="off"></label></div>'+
    '<div class="libraryTypes"><label><input type="checkbox" id="withLadder" checked> Ladder sizes</label>'+
    '<label><input type="checkbox" id="withRules"> Genotype rules</label></div>'+
    '<section id="sizesSection"><label for="templateSizes"><b>Band sizes in bp · bottom to top</b></label>'+
    '<textarea rows="3" id="templateSizes" placeholder="Enter sizes separated by commas, spaces or lines"></textarea>'+
    '<p class="fine">Enter at least two increasing sizes. Use a dash for an unknown marker. Each image keeps its own positions.</p><div id="sizePreview"></div></section>'+
    '<section id="ruleSection" hidden></section></div>'+
    '<div class="libraryFooter"><div role="status" id="libraryMessage"></div><button id="libraryDone">Done</button><button id="storeTemplate" class="primary">Save template</button></div>'
  document.body.append(modal)
  const $=id=>modal.querySelector('#'+id)
  let items=[],draft,dirty=false,current=''
  function message(s,bad=false){
    $('libraryMessage').textContent=s
    $('libraryMessage').classList.toggle('warning',bad)
  }
  function readSizes(){
    const raw=$('templateSizes').value.trim()
    if(!raw)throw Error('Enter the ladder sizes first.')
    if(/(^|,)\s*(,|$)/.test(raw))throw Error('Use a dash for an unknown marker.')
    const sizes=raw.split(/[,\s]+/).map(t=>/^[-–—]$/.test(t)?'':t)
    return ladderSpec({sizes})
  }
  function preview(){
    let text=''
    if($('templateSizes').value.trim()){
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
    dirty=false
    items=library()
    current=String(items.findIndex(item=>item.title===t?.title))
    $('libraryList').innerHTML='<option value="-1">New template</option>'+templateOptions(items,esc)
    $('libraryList').value=current
    $('templateName').value=t?.title||''
    $('withLadder').checked=!t||!!t.ladder
    $('withRules').checked=!!t?.ruleset
    $('templateSizes').value=t?.ladder?sizeText(t.ladder):''
    $('storeTemplate').textContent=t?'Save as new':'Save template'
    draft=structuredClone(t?.ruleset||{rules:[{bp:'',label:''},{bp:'',label:''}],limits:{},warning:2,noBandLabel:''})
    $('ruleSection').innerHTML=ruleInputs(draft,true,esc)
    bindRuleInputs($('ruleSection'),draft,true,esc,s=>message(s,!!s))
    toggle();preview()
    message(t?'Use a new name to save changes. The original stays available.':'Choose one or both. Reuse them on any gel.')
    modal.querySelector('.libraryBody').scrollTop=0
  }
  function canLeave(){
    return !dirty||confirm('Leave without saving these template edits?')
  }
  $('libraryList').onchange=e=>{
    if(canLeave())open(items[+e.target.value])
    else e.target.value=current
  }
  $('templateSizes').oninput=preview
  $('withRules').onchange=$('withLadder').onchange=toggle
  modal.oninput=e=>{
    if(e.target!==$('libraryList')){dirty=true;message('')}
  }
  $('ruleSection').onclick=e=>{if(e.target.closest('button'))dirty=true}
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
  open()
  modal.showModal()
}

export function planTemplateFields(target,plan,esc,changed){
  target.innerHTML='<div class="benchBar"><label>Ladder template<select id="planLadder"></select></label>'+
    '<label>Genotype rules<select id="planRules"></select></label><button id="newTemplate">Analysis templates</button></div>'+
    '<p>Optional · Mark ladder lanes on the gel map. Check each ladder again on the uploaded image.</p>'
  function populate(){
    const items=library()
    for(const [key,id] of [['ladder','planLadder'],['ruleset','planRules']]){
      const field=target.querySelector('#'+id),saved=plan.analysisTemplates?.[key]
      const list=items.filter(item=>item[key])
      // Keep a saved plan independent of the library, including on older plans.
      let index=list.findIndex(item=>item.title===saved?.title&&JSON.stringify(item[key])===JSON.stringify(saved[key]))
      if(saved&&index<0){index=list.length;list.push(saved)}
      field.innerHTML='<option value="-1">None</option>'+templateOptions(list,esc,index)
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
