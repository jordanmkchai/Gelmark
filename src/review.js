import {classify,rulesAt,groupAt} from './bands.js'
import {box,cropImage,preview,letter,name,photoBounds} from './layout.js'
import {applyCalls} from './presets.js'

const $=id=>document.getElementById(id)
const size=v=>v==null?'?':String(+v.toFixed(2))
const percent=x=>100*x+'%'

// Decisions stay local until Apply. A rejected suggestion is distinct from one
// the user has not seen. Never put either on the annotated image.
export function createReview({g,k,lanes,images,original,draft,parsed,results,selection,
  esc,icon,isManual,unchanged,total,edited,navigate,exportAs}){
  const row=g.rows[k]
  const refs=new Map(draft.ladders.map(l=>[l.i,l]))
  const samples=lanes.map((_,i)=>i).filter(i=>!refs.has(i))
  const nameOf=i=>name(k,i)
  const tone={brightness:g.brightness??100,contrast:g.contrast??100}
  const past=[],future=[]
  const skipped=new Set()
  if(unchanged)results.forEach((r,i)=>{
    if(row.review?.[i]?.decision==='blank'&&!isManual(i))skipped.add(i)
  })
  const editedBand=i=>draft.edits[i]!=null
  const flagged=i=>{
    const r=results[i]
    if(refs.has(i)||isManual(i))return false
    if(r.faint||r.boundary||editedBand(i))return true
    if(r.why==='No band')return !!r.label&&!row.cells[i][0].trim()
    return !r.label&&r.why!=='Band detected'
  }
  const pending=i=>flagged(i)&&!selection.has(i)&&!skipped.has(i)
  const waiting=()=>samples.filter(pending)
  const value=i=>isManual(i)?row.cells[i][1]:selection.has(i)?results[i].label:''
  const label=i=>isManual(i)?row.cells[i][1]:results[i].label
  const reason=i=>refs.has(i)?'Ladder':isManual(i)?'Manual':(editedBand(i)?'Edited · ':'')+results[i].why
  const status=i=>skipped.has(i)?'Left blank':selection.has(i)&&flagged(i)?'Approved · '+reason(i):reason(i)
  const sizes=i=>refs.has(i)?refs.get(i).marks.filter(m=>m.bp).map(m=>m.bp):results[i].values.map(size)
  let current=waiting()[0]??samples[0]??0,raw=false,all=!waiting().length,printing=false
  let bounds,whole=g.rows.length===1
  function finalResults(){
    return results.map((r,i)=>({...r,decision:skipped.has(i)?'blank':selection.has(i)?'accepted':undefined}))
  }
  function snapshot(i){
    return {i,focus:current,bands:draft.edits[i],use:selection.has(i),skip:skipped.has(i)}
  }
  function change(i,state){
    past.push(snapshot(i))
    if(past.length>100)past.shift()
    future.length=0
    restore({i,bands:draft.edits[i],...state})
  }
  function restore({i,bands,use,skip}){
    if(draft.edits[i]!==bands){
      if(bands)draft.edits[i]=bands
      else delete draft.edits[i]
      lanes[i].bands=bands??original[i]
      results=classify(lanes,draft.ladders,parsed)
      edited()
    }
    if(use&&results[i].label&&!isManual(i)&&!refs.has(i))selection.add(i)
    else selection.delete(i)
    if(skip)skipped.add(i)
    else skipped.delete(i)
    current=i
  }
  function replay(from,to){
    const entry=from.pop()
    if(!entry)return
    to.push(snapshot(entry.i))
    restore(entry)
    current=entry.focus
    refresh()
  }
  function advance(){
    const rest=waiting()
    current=rest.find(i=>i>current)??rest[0]??current
    if(!rest.length)all=true
    refresh()
  }
  function decide(i,use,next){
    if(isManual(i)||refs.has(i)||use&&!results[i].label)return
    change(i,{use,skip:!use})
    if(next)advance()
    else refresh()
  }
  function select(i){
    if(printing){current=i;navigate(2);return}
    current=i
    refresh()
  }
  function changeBands(bands){
    if(raw)return
    change(current,{bands,use:false,skip:false})
    refresh()
  }
  function toneControls(){
    return '<div class="reviewTone">'+['brightness','contrast'].map(key=>
      '<label>'+key[0].toUpperCase()+key.slice(1)+'<input type="range" id="rv-'+key+'" min="20" max="400" value="'+tone[key]+'"><output for="rv-'+key+'"></output></label>').join('')+
      '<button class="plain" id="resetView">Reset</button></div>'
  }
  function adjust(){
    $('analysisBody').style.setProperty('--review-tone',raw?'none':'brightness('+tone.brightness+'%) contrast('+tone.contrast+'%)')
    $('reviewSurface').classList.toggle('raw',raw)
    $('inspectBand').classList.toggle('raw',raw)
    if($('editBands'))$('editBands').hidden=raw
    for(const key of ['brightness','contrast']){
      const el=$('rv-'+key)
      el.value=tone[key];el.disabled=raw
      el.nextElementSibling.value=tone[key]+'%'
      el.oninput=()=>{tone[key]=el.valueAsNumber;adjust()}
    }
    $('resetView').disabled=raw||tone.brightness===100&&tone.contrast===100
    $('resetView').onclick=()=>{tone.brightness=tone.contrast=100;adjust()}
    $('rvOriginal').setAttribute('aria-pressed',raw)
    $('rvAnnotated').setAttribute('aria-pressed',!raw)
  }
  // Draw the original continuous gel. The overlay uses the same source
  // coordinates as lane measurement, including row tilt and trimmed margins.
  function drawPhoto(){
    const b={...photoBounds(g,g.trim)}
    if(!whole){
      const top=Math.max(b.y,Math.floor(Math.min(...lanes.map(l=>l.y-l.pitch*.24))))
      b.h=Math.max(1,Math.min(b.y+b.h,Math.ceil(Math.max(...lanes.map(l=>l.y+l.length))))-top)
      b.y=top
    }
    const c=$('rowPhoto')
    c.width=b.w;c.height=b.h
    c.getContext('2d').drawImage(g.small,b.x,b.y,b.w,b.h,0,0,b.w,b.h)
    const pitch=lanes[0].pitch
    $('rowFrame').style.setProperty('--columns',Math.max(1,b.w/pitch))
    $('rowFrame').style.setProperty('--ratio',b.w/b.h)
    $('reviewLanes').innerHTML=lanes.map((l,i)=>{
      const center=(l.x-b.x)/b.w
      const width=Math.min(pitch/b.w,.95)
      const left=Math.max(0,Math.min(1-width,center-width/2))
      return '<button data-lane="'+i+'" aria-label="Inspect '+nameOf(i)+'" style="left:'+percent(left)+';width:'+percent(width)+'"><b>'+esc(row.cells[i][0].trim()||nameOf(i))+'</b><span></span></button>'
    }).join('')
    $('reviewLanes').onclick=e=>{
      const el=e.target.closest('[data-lane]')
      if(el)select(+el.dataset.lane)
    }
    bounds=b
  }
  function highlight(){
    const b=bounds
    const l=lanes[current]
    const y=l.y-b.y,x=l.x-b.x,w=l.pitch*.46,dx=-l.length*l.slope
    const polygon=[ [x-w,y],[x+w,y],[x+w+dx,y+l.length],[x-w+dx,y+l.length] ].map(p=>p.join(',')).join(' ')
    const ticks=(refs.get(current)?.marks||l.bands).map(band=>{
      const right=x+w-band.d*l.slope
      return '<path d="M'+right+' '+(y+band.d)+'h-'+w*.44+'" />'
    }).join('')
    $('laneOutline').setAttribute('viewBox','0 0 '+b.w+' '+b.h)
    $('laneOutline').innerHTML='<g class="outlineShadow"><polygon points="'+polygon+'"/>'+ticks+'</g><polygon points="'+polygon+'"/>'+ticks
    const buttons=$('reviewLanes').children
    for(let i=0;i<buttons.length;i++){
      const button=buttons[i]
      button.setAttribute('aria-pressed',current===i)
      const call=refs.has(i)?'M':pending(i)?'?':value(i)||'–'
      button.lastElementChild.textContent=call
      button.classList.toggle('flag',pending(i))
      button.title=[nameOf(i),row.cells[i][0],status(i),call].filter(Boolean).join(' · ')
    }
    const rail=$('reviewSurface'),active=buttons[current]
    const x0=active.offsetLeft,x1=x0+active.offsetWidth
    if(x0<rail.scrollLeft||x1>rail.scrollLeft+rail.clientWidth)rail.scrollLeft=x0-(rail.clientWidth-active.offsetWidth)/2
  }
  function explanation(i){
    const r=results[i]
    if(refs.has(i))return 'Verified sizes in bp, bottom to top. '+sizes(i).join(', ')
    if(isManual(i))return 'Your typed genotype stays in place. Edit it under Annotations.'
    if(skipped.has(i))return 'This well will stay blank unless you approve it.'
    if(selection.has(i))return 'Included when you apply this row.'
    if(r.why==='Outside ladder')return 'Outside the calibrated sizes. Check the ladder or enter a label in Annotations.'
    if(r.why==='Check alignment')return 'Check the row position in Adjust wells before measuring this lane.'
    if(!r.label&&r.why==='No band')return 'No signal detected. Inspect the image for a missed band.'
    if(!r.label)return 'Check the markers and rules. You can also enter a genotype in Annotations.'
    if(r.why==='No band')return 'An unused well can look empty. Confirm the sample was loaded.'
    if(r.boundary){
      const gap=Math.min(...r.values.flatMap(v=>rulesAt(parsed,i).ranges.flatMap(t=>[Math.abs(t.from-v),Math.abs(t.to-v)])))
      return (gap<.005?'At a range limit':size(gap)+' bp from a range limit')+'. Check the original before approving.'
    }
    return r.faint?'Check the weak signal against the original before approving.':'Check the marked positions before approving.'
  }
  function inspector(){
    const i=current,r=results[i],lane=lanes[i],bands=lane.bands
    const manual=isManual(i),ladder=refs.get(i),lock=manual||ladder
    const picked=selection.has(i),needs=pending(i)
    const title=nameOf(i)+(row.cells[i][0]?' / Sample '+esc(row.cells[i][0]):ladder?' / Ladder':'')
    const canEdit=!ladder&&lane.readable!==false&&lane.length>0
    const panel=$('inspectBand')
    panel.innerHTML='<div class="inspectorTop"><span class="eyebrow">Lane inspector</span><div class="stepPair">'+
      '<button id="prevLane" aria-label="Previous lane">'+icon('ChevronLeft')+'</button><button id="nextLane" aria-label="Next lane">'+icon('ChevronRight')+'</button></div></div>'+
      '<h2 id="currentWell" aria-live="polite">'+title+'</h2>'+
      (!ladder&&draft.ruleGroups?.length?'<p class="wellRuleName">Rules · '+esc(groupAt(draft,i)?.title||'Default')+'</p>':'')+
      '<section class="magnifier"><div id="bandZoom"><img alt="Enlarged '+nameOf(i)+'" src="'+images[i]+'">'+
      (ladder?.marks||bands).map((b,j)=>'<i style="top:'+percent(b.d/Math.max(1,lane.length))+'"></i>').join('')+'</div>'+
      '<dl><dt>Estimated size</dt><dd>'+esc(ladder?'Reference':r.values.length?sizes(i).join(' + ')+' bp':'–')+'</dd>'+
      '<dt>Matched rule</dt><dd>'+(r.sizes?r.sizes.join(' + ')+' bp':'–')+'</dd>'+
      '<dt>'+(picked||manual?'Genotype':'Suggested genotype')+'</dt><dd>'+esc(label(i)||'–')+'</dd></dl></section>'+
      '<section class="callNote '+(needs?'attention':picked?'positive':'')+'"><strong>'+icon(needs?'TriangleAlert':picked?'Check':'CircleHelp')+esc(status(i))+'</strong><p>'+esc(explanation(i))+'</p></section>'+
      (canEdit?'<details id="editBands"><summary>Edit bands · '+bands.length+'</summary>'+
      '<p>Click the strip to add a band or type a pixel position. Select a size below to remove it.</p><div id="bandTags">'+bands.map((b,j)=>'<button data-mark="'+j+'" aria-label="Remove band '+(j+1)+' from '+nameOf(i)+'">#'+(j+1)+' · '+size(r.values[j])+' bp ×</button>').join('')+'</div>'+
      '<div class="manualPosition"><label>Pixel below well <input id="manualPx" type="number" min="0" max="'+lane.length+'" step="any" required></label><button id="addAt">Add</button></div>'+
      '<button class="plain" id="resetBand" '+(editedBand(i)?'':'disabled')+'>Restore detection</button><p id="bandProblem" role="alert"></p></details>':'')+
      '<div class="decisionBar">'+(!lock&&r.label?'<label class="check"><input type="checkbox" id="useInspected" '+(picked?'checked':'')+'>Use '+esc(r.label)+' for '+nameOf(i)+'</label>':'')+
      '<div class="decisionActions">'+(!lock?(skipped.has(i)?'<button id="reopenWell">Reopen</button>':'<button id="leaveBlank">Leave blank</button>'):'')+
      (!lock&&r.label&&!picked?'<button class="primary" id="approveNext">Approve &amp; next '+icon('ArrowRight')+'</button>':
      '<button class="primary" id="nextFlag">'+(waiting().some(j=>j!==i)?'Next flag':'Export preview')+icon('ArrowRight')+'</button>')+'</div></div>'
    $('prevLane').onclick=()=>select((i+lanes.length-1)%lanes.length)
    $('nextLane').onclick=()=>select((i+1)%lanes.length)
    if($('approveNext'))$('approveNext').onclick=()=>decide(i,true,true)
    if($('reopenWell'))$('reopenWell').onclick=()=>{change(i,{use:false,skip:false});refresh()}
    if($('leaveBlank'))$('leaveBlank').onclick=()=>decide(i,false,true)
    if($('nextFlag'))$('nextFlag').onclick=()=>waiting().some(j=>j!==i)?advance():navigate(3)
    if($('useInspected'))$('useInspected').onchange=e=>decide(i,e.target.checked,false)
    if(!canEdit)return
    function add(d){
      if(bands.some(b=>Math.abs(b.d-d)<1)){
        $('editBands').open=true
        $('bandProblem').textContent='A marker already exists at this position.'
        return
      }
      changeBands([...bands,{d,manual:true}].sort((a,b)=>b.d-a.d))
    }
    $('bandZoom').onclick=e=>{
      if(raw||!$('editBands').open)return
      const rect=e.currentTarget.getBoundingClientRect()
      add((e.clientY-rect.top)*lane.length/rect.height)
    }
    $('addAt').onclick=()=>{if($('manualPx').reportValidity())add($('manualPx').valueAsNumber)}
    $('bandTags').onclick=e=>{
      const button=e.target.closest('[data-mark]')
      if(button)changeBands(bands.filter((_,j)=>j!==+button.dataset.mark))
    }
    $('resetBand').onclick=()=>changeBands(undefined)
  }
  function table(){
    const rest=waiting()
    $('remaining').textContent=rest.length+' remaining'
    $('queueTitle').textContent=printing?'Labels to export':'Review queue'
    $('jumpQueue').textContent=rest.length+' to review ↓'
    $('jumpQueue').hidden=printing
    $('jumpQueue').onclick=()=>{
      $('queueTitle').scrollIntoView({block:'start'})
      $('allWells').focus({preventScroll:true})
    }
    $('allWells').hidden=printing
    $('allWells').textContent=all?'Show flagged only':'All wells ('+lanes.length+')'
    $('allWells').setAttribute('aria-pressed',all)
    $('allWells').onclick=()=>{all=!all;table();$('allWells').focus()}
    $('undoBand').disabled=!past.length
    $('redoBand').disabled=!future.length
    $('undoBand').onclick=()=>replay(past,future)
    $('redoBand').onclick=()=>replay(future,past)
    $('callTable').innerHTML='<thead><tr>'+(!printing?'<th>Use</th>':'')+'<th>Well</th><th>Sample ID</th><th>Estimated bp</th>'+(refs.size?'<th>Rule (bp)</th>':'')+
      '<th>'+(printing?'Genotype':'Suggestion')+'</th><th>Status</th></tr></thead><tbody>'+
      results.map((r,i)=>{
        const eligible=!refs.has(i)&&!isManual(i)&&r.label
        return '<tr data-result="'+i+'" '+(!printing&&!all&&!pending(i)?'hidden':'')+' class="'+(i===current&&!printing?'inspecting':'')+'">'+
          (!printing?'<td>'+(eligible?'<input aria-label="Apply '+nameOf(i)+'" type="checkbox" data-pick="'+i+'" '+(selection.has(i)?'checked':'')+'>':'')+'</td>':'')+
          '<td><button class="plain" data-well-link="'+i+'" aria-label="Inspect well '+nameOf(i)+'">'+nameOf(i)+'</button></td><td>'+esc(row.cells[i][0]||'–')+'</td>'+
          '<td>'+esc(sizes(i).join(', ')||'–')+'</td>'+(refs.size?'<td>'+(r.sizes?.join(' + ')||'–')+'</td>':'')+
          '<td><strong>'+esc((printing?value(i):label(i))||'–')+'</strong>'+
          (!refs.has(i)&&draft.ruleGroups?.length?'<small class="wellRuleName">'+esc(groupAt(draft,i)?.title||'Default')+'</small>':'')+'</td><td><span class="reason '+(pending(i)?'review':selection.has(i)?'matched':'')+'">'+
          (pending(i)?icon('TriangleAlert'):selection.has(i)?icon('Check'):'')+esc(status(i))+'</span></td></tr>'
      }).join('')+'</tbody>'
    const headings=Array.from($('callTable').tHead.rows[0].cells,c=>c.textContent)
    for(const tr of $('callTable').tBodies[0].rows){
      for(const td of tr.cells)td.dataset.heading=headings[td.cellIndex]
    }
    $('emptyQueue').hidden=printing||all||!!rest.length
    $('resultsWrap').hidden=!$('emptyQueue').hidden
    $('callTable').onchange=e=>{
      if(e.target.matches('[data-pick]'))decide(+e.target.dataset.pick,e.target.checked,false)
    }
    $('callTable').onclick=e=>{
      if(e.target.closest('input'))return
      const tr=e.target.closest('[data-result]')
      if(tr){
        select(+tr.dataset.result)
        $('currentWell')?.scrollIntoView({block:'nearest'})
      }
    }
    const note=$('pendingNotice')
    const removed=Object.entries(row.autoCalls||{}).filter(([j,old])=>
      old&&row.cells[j]?.[1]===old&&!selection.has(+j)).length
    const warnings=[]
    if(rest.length)warnings.push(rest.length+' pending stay blank')
    if(removed)warnings.push('Removes '+removed+' automatic label'+(removed===1?'':'s'))
    note.hidden=!warnings.length
    note.textContent=warnings.join(' · ')
    $('accept').classList.toggle('primary',!printing&&!rest.length)
    $('accept').textContent='Apply '+selection.size+' selected'
  }
  function refresh(){
    if(printing){proof();table();return}
    const focused=document.activeElement,focusId=focused?.id
    const isEdit=$('editBands')?.open&&$('inspectBand').dataset.lane===String(current)
    $('inspectBand').dataset.lane=current
    const link=focused?.dataset.wellLink,pick=focused?.dataset.pick
    highlight()
    inspector()
    if($('editBands')&&isEdit)$('editBands').open=true
    table()
    adjust()
    const replacement=link!=null?document.querySelector('[data-well-link="'+link+'"]'):
      pick!=null?document.querySelector('[data-pick="'+pick+'"]'):focusId?$(focusId):null
    if(focused&&!focused.isConnected){
      const target=replacement?.getClientRects().length?replacement:($('approveNext')||$('nextFlag'))
      target?.focus({preventScroll:true})
    }
  }
  function proof(){
    // Project the draft onto cloned rows. Preview and export share the same
    // rendering functions, and no edit reaches the session before Apply.
    const target=structuredClone(row)
    for(const [i,old] of Object.entries(target.autoCalls||{})){
      if(target.cells[i]?.[1]===old)target.cells[i][1]=''
    }
    applyCalls(target,draft,finalResults(),selection)
    const copy={...g,rows:g.rows.map((r,j)=>j===k?target:r)}
    const b=box(copy,copy.trim)
    const keyNote=preview(copy,b,cropImage(g.small,copy,b,document.createElement('canvas')),$('proofCanvas'))
    $('proofKey').textContent=keyNote
    const n=samples.filter(i=>value(i)).length,p=waiting().length
    $('inspectBand').innerHTML='<div class="eyebrow">Row '+letter(k)+' · Summary</div><h2>Export preview</h2>'+
      '<div class="proofLine"><b>'+n+'</b> Labeled samples</div><div class="proofLine"><b>'+p+'</b> Pending review</div>'+
      '<div class="proofLine"><b>'+(samples.length-n-p)+'</b> Left blank</div><p>'+(p?'Pending calls stay off the JPG. ':'')+'Excel includes each review status.</p>'+
      '<p>Apply this row and export '+(total>1?'all '+total+' images':'this image')+'.</p>'+
      '<div class="decisionActions"><button id="proofExcel">Apply &amp; Excel</button><button id="proofJpg" class="primary">Apply &amp; JPG</button></div>'
    $('proofExcel').onclick=()=>exportAs('excel')
    $('proofJpg').onclick=()=>exportAs('export')
  }
  function mount(proofMode){
    printing=proofMode
    if(!$('pendingNotice'))$('cancel').insertAdjacentHTML('beforebegin','<span id="pendingNotice" role="status"></span>')
    const brand=document.querySelector('header .logo').outerHTML
    $('analysisBody').innerHTML='<div class="reviewHead">'+brand+'<span class="eyebrow">Row '+letter(k)+'</span><button class="plain" id="jumpQueue"></button>'+
      '<nav aria-label="Analysis"><button data-page="1">Rules</button><button data-page="2">Review</button><button data-page="3">Export preview</button></nav></div>'+
      '<div class="reviewGrid"><section class="reviewPhoto"><div class="reviewTitle"><div class="fileInfo"><h2>'+esc(g.name)+'</h2><span class="eyebrow">Row '+letter(k)+' · '+row.n+' lanes'+(total>1?' · ID '+esc(g.imageId.slice(0,8)):'')+'</span></div>'+
      (printing?'':(g.rows.length>1?'<button class="plain" id="wholeImage"></button>':'')+
      '<div class="modeSwitch"><button id="rvOriginal">Original</button><button id="rvAnnotated">Annotated</button></div>')+'</div>'+
      (printing?'<canvas id="proofCanvas" aria-label="Annotated JPG preview"></canvas><p class="fine">1920 × 1080 JPG · Original brightness and contrast</p><p class="warning" id="proofKey"></p>':
        '<div id="reviewSurface"><div id="rowFrame"><canvas id="rowPhoto" aria-label="Gel image for row '+letter(k)+'"></canvas>'+
        '<svg id="laneOutline" aria-hidden="true" preserveAspectRatio="none"></svg><div id="reviewLanes"></div></div></div>'+toneControls())+
      '</section><aside id="inspectBand" aria-label="Lane inspector"></aside></div>'+
      '<div class="queueHeader"><h3 id="queueTitle"></h3><span id="remaining" role="status"></span><button class="plain" id="allWells"></button>'+
      '<button class="plain" id="undoBand" aria-label="Undo review change">'+icon('Undo2')+'Undo</button>'+
      '<button class="plain" id="redoBand" aria-label="Redo review change">'+icon('Redo2')+'Redo</button></div>'+
      '<div id="resultsWrap"><table id="callTable" aria-labelledby="queueTitle"></table></div><p id="emptyQueue">All flagged wells reviewed.</p>'+
      '<p class="reviewHint">Manual entries stay in place. Apply replaces earlier automatic labels for this row. Unchecked suggestions stay blank.</p>'
    for(const btn of $('analysisBody').querySelectorAll('[data-page]')){
      btn.setAttribute('aria-pressed',+btn.dataset.page===(printing?3:2))
      btn.onclick=()=>navigate(+btn.dataset.page)
    }
    if(!printing){
      const setPhoto=()=>{
        if($('wholeImage'))$('wholeImage').textContent=whole?'Focus row':'Whole gel'
        drawPhoto()
        highlight()
      }
      if($('wholeImage'))$('wholeImage').onclick=()=>{whole=!whole;setPhoto()}
      $('rvOriginal').onclick=()=>{raw=true;adjust()}
      $('rvAnnotated').onclick=()=>{raw=false;adjust()}
      setPhoto()
    }
    refresh()
    $('content').scrollTop=0
    $('analysisBody').querySelector('[aria-pressed="true"][data-page]').focus({preventScroll:true})
  }
  return {mount,tone,get results(){return finalResults()}}
}
