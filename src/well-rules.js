// Copyright (c) 2026 Jordan Chai
import {groupAt} from './bands.js'
import {name} from './layout.js'

// The row draft is the default set. Other sets own disjoint sample columns.
// Switching tabs only switches the editable rules. Calibration stays on the row.
export function wellRules(target,draft,row,k,current,esc,select){
  const groups=draft.ruleGroups||[]
  const refs=new Set(draft.ladders.map(l=>l.i))
  const wells=Array.from({length:row.n},(_,i)=>i)
  const owner=i=>groupAt(draft,i)||draft
  const number=set=>groups.indexOf(set)+2
  const title=set=>set===draft?'Default':set.title||'Set '+number(set)
  function paint(){
    const sets=[draft,...groups]
    const tab=set=>'<button data-set="'+number(set)+'" aria-pressed="'+(set===current)+'">'+esc(title(set))+
      ' · '+wells.filter(i=>!refs.has(i)&&owner(i)===set).length+'</button>'
    target.innerHTML='<div class="wellSetBar"><strong>Rules by well</strong>'+
      '<button id="addRuleSet" '+(sets.length>=row.n-refs.size?'disabled':'')+'>+ Add rule set</button></div>'+
      (groups.length?'<div class="setTabs" role="group" aria-label="Rule sets">'+sets.map(tab).join('')+'</div>'+
      (current===draft?'':'<div class="setName"><label>Rule set name<input id="ruleSetName" maxlength="60" value="'+esc(current.title)+'"></label>'+
      '<button class="plain" id="removeRuleSet">Remove set</button></div>')+
      '<p class="fine">Select wells for the active set. Select again to return them to Default. All sets share the same ladder.</p>'+
      '<div class="ruleWells" role="group" aria-label="Assign wells">'+wells.map(i=>{
        const ladder=refs.has(i),set=owner(i),id=name(k,i),sample=row.cells[i][0]
        const label=ladder?'Ladder':title(set)
        return '<button data-rule-well="'+i+'" title="'+esc([id,sample,label].filter(Boolean).join(' · '))+'" aria-pressed="'+
          (!ladder&&set===current)+'" '+(ladder?'disabled':'')+'><strong>'+id+'</strong><span>'+esc(sample||'–')+'</span><small>'+esc(label)+'</small></button>'
      }).join('')+'</div>':'<p class="fine">All sample wells use these rules. Add a set for wells that need different rules.</p>')
    const field=target.querySelector('#ruleSetName')
    if(field)field.oninput=()=>{
      current.title=field.value
      const label=title(current)
      target.querySelector('[aria-pressed="true"][data-set]').textContent=label+' · '+current.wells.length
      for(const button of target.querySelectorAll('[data-rule-well][aria-pressed="true"]')){
        button.querySelector('small').textContent=label
        const i=+button.dataset.ruleWell
        button.title=[name(k,i),row.cells[i][0],label].filter(Boolean).join(' · ')
      }
    }
  }
  target.onclick=e=>{
    const b=e.target.closest('button')
    if(!b||b.disabled)return
    if(b.id==='addRuleSet'){
      let n=groups.length+2
      while(groups.some(g=>g.title==='Set '+n))n++
      const group={title:'Set '+n,wells:[],rules:[{bp:'',label:''},{bp:'',label:''}],limits:{},warning:2,noBandLabel:''}
      groups.push(group);draft.ruleGroups=groups
      select(group)
      document.getElementById('ruleSetName').select()
    }else if(b.id==='removeRuleSet'){
      if(!confirm('Remove this set and return its wells to Default?'))return
      groups.splice(groups.indexOf(current),1)
      if(!groups.length)delete draft.ruleGroups
      select(draft)
    }else if(b.dataset.set)select(groups[+b.dataset.set-2]||draft)
    else if(b.dataset.ruleWell!=null){
      const i=+b.dataset.ruleWell,old=owner(i)
      if(old!==draft)old.wells=old.wells.filter(j=>j!==i)
      if(current!==old&&current!==draft){
        current.wells.push(i)
        current.wells.sort((a,b)=>a-b)
      }
      paint()
      target.querySelector('[data-rule-well="'+i+'"]').focus({preventScroll:true})
    }
  }
  paint()
}
