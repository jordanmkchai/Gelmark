// Copyright (c) 2026 Jordan Chai
import {bindWellMoves,swapWells} from './well-sort.js'
import {planTemplateFields} from './template-editor.js'
import {planSettings} from './templates.js'
import {importSamples} from './sample-import.js'
import {roles,gelLimit,layouts,slotKey,location as laneLocation,validateSeries,extendedPlan,hasGel,hasPlate,grid,mapPlan,fits,dims,stamp,linkedEntry} from './bench.js'
import {printSheets} from './sheet-layout.js'
import {saveProject} from './project.js'
import {saveMessage} from './project-file.js'
import {downloadPlan} from './plan-pdf.js'
import {name,center} from './layout.js'

const $=id=>document.getElementById(id)
const prefixes=['gelmark.bench.v1.','gelmark.bench.v2.']
const planKey=p=>prefixes[extendedPlan(p)?1:0]+p.code
function localPlans(){
  try{
    const items=[]
    for(const key of Object.keys(localStorage).filter(key=>prefixes.some(prefix=>key.startsWith(prefix)))){
      try{
        const p=JSON.parse(localStorage.getItem(key))
        if(!/^[A-F0-9]{8}$/.test(p.code)||key!==planKey(p)||!p.samples||!p.roles||!p.direct||
          !Number.isInteger(p.rows)||p.rows<1||p.rows>24||!Number.isInteger(p.lanes)||p.lanes<2||p.lanes>96||
          ![12,24].includes(p.width)||p.height!==p.width*2/3||!['gel','plate','both'].includes(p.mode)||
          ![p.title,p.date,...Object.values(p.samples),...Object.values(p.direct)].every(s=>typeof s==='string')||
          Object.values(p.roles).some(r=>!Object.hasOwn(roles,r)))continue
        validateSeries(p)
        // An unreadable optional template must not hide a valid bench map.
        try{p.analysisTemplates=planSettings(p.analysisTemplates)}
        catch{p.analysisTemplates=null}
        items.push(p)
      }catch{/* A damaged entry must not hide the other saved plans. */}
    }
    return items.sort((a,b)=>b.saved-a.saved)
  }catch{return []}
}
// File imports and unsaved snapshots live only for this window. Do not silently
// replace a local plan with a different experiment bearing the same code.
const temporary=new Map()
function plans(){
  const disk=localPlans()
  return [...[...temporary.values()].reverse().map(p=>structuredClone(p)),...disk.filter(p=>!temporary.has(p.code))]
}
function snapshot(p){
  const {saved,analysisTemplates,...rest}=p
  return JSON.stringify({...rest,analysisTemplates:analysisTemplates||null})
}
function restore(items){
  const previous=plans()
  for(const p of items){
    const old=previous.find(o=>o.code===p.code)
    if(old&&snapshot(old)!==snapshot(p))throw Error('Another plan already uses code '+p.code+'. Open this file in a fresh profile.')
  }
  for(const p of items)if(!previous.some(o=>o.code===p.code))temporary.set(p.code,structuredClone(p))
}
export function linkedPlans(gels){
  const codes=new Set()
  for(const gel of gels){
    if(gel.planCode)codes.add(gel.planCode)
    for(const row of gel.rows)for(const position of row.bench||[])if(position)codes.add(position.code)
  }
  return plans().filter(p=>codes.has(p.code))
}
function fresh(){
  const d=new Date()
  return {title:'',date:[d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-'),
    mode:'both',width:12,height:8,rows:2,lanes:12,order:'row',compact:false,samples:{},direct:{},roles:{}}
}
const select=(opts,active)=>Object.entries(opts).map(([key,label])=>'<option value="'+key+'"'+(key===active?' selected':'')+'>'+label+'</option>').join('')
function plansFor(items,esc){
  return items.map(p=>'<option value="'+p.code+'">'+esc(stamp(p))+' · '+dims(p)+'</option>').join('')
}

export function benchPlanner({dialog,esc,addFiles,active,images,selectImage,apply,adjust,busy,inform,autosaveOn}){
  const modal=$('modal')
  const input=$('planFile')
  function upload(p,number){
    if(busy())return
    input.multiple=layouts(p).length>1
    input.onchange=()=>{
      const files=[...input.files]
      input.value=''
      if(files.length){
        modal.close()
        addFiles(files,p,number)
      }
    }
    input.click()
  }
  function home(){
    const list=plans(),area=$('planShelf')
    area.innerHTML=list.length?'<h2>Saved bench plans</h2>'+list.slice(0,3).map((p,i)=>
      '<div><button class="plain" data-plan="'+i+'"><strong>'+esc(p.title)+'</strong><span>'+p.code+' · '+dims(p)+(temporary.has(p.code)?' · This window':'')+'</span></button>'+
      (hasGel(p)?'<button data-load="'+i+'">Upload gel</button>':'')+'</div>').join(''):''
    area.onclick=e=>{
      if(busy())return
      const b=e.target.closest('button')
      if(b?.dataset.plan!=null)editor(list[b.dataset.plan])
      if(b?.dataset.load!=null)upload(list[b.dataset.load])
    }
  }
  function editor(start){
    if(busy())return
    let p=structuredClone(start||fresh()),changed=false,current=0,allRoles=!start||layouts(start).length===1
    const layout=()=>layouts(p)[current]
    const hasLinks=()=>Object.keys(p.links||{}).length>0
    const allowReflow=()=>!hasLinks()||confirm('Changing this layout resets manual well assignments. Continue?')
    function changeCount(n){
      const existing=layouts(p)
      if(n===existing.length)return
      if(n<existing.length&&existing.slice(n).some(l=>Object.values(l.direct).some(Boolean))){
        message('Clear IDs on the gels you want to remove first.',true)
        $('gelCount').value=existing.length
        return
      }
      if(n<existing.length&&!confirm('Remove the last '+(existing.length-n)+' gel layout(s) and their reservations from this plan?')){
        $('gelCount').value=existing.length
        return
      }
      p.extraGels=existing.slice(1,n)
      while(p.extraGels.length<n-1)p.extraGels.push({roles:{...p.roles},direct:{}})
      for(const key of Object.keys(p.links||{}))if(+key.split(':')[0]>n)delete p.links[key]
      current=Math.min(current,n-1)
      $('gelCount').value=n
      touch();draw()
    }
    dialog('Plate & gel planner','', 'Save plan',()=>{save();return false},true)
    modal.className='benchDialog'
    $('buttons').innerHTML='<div class="planNotice"><span id="benchMessage" role="status"></span><button id="undoSwap" class="plain" hidden>Undo swap</button></div><button id="planSave" title="Keep this plan in this browser or app profile">Save plan</button><button id="planProject" title="Save this plan and its settings to a .gelmark file">Save project</button><button id="planPdf" title="One A4 landscape page per map">Download PDF</button><button id="planPrint" title="One A4 landscape page per map">Print template</button><button id="planUpload" class="primary">Upload gel</button>'
    const message=(s,warning=false)=>{
      $('benchMessage').textContent=s
      $('benchMessage').classList.toggle('warning',warning)
    }
    const moves=[]
    const cancelMove=bindWellMoves(modal,(plate,a,b)=>{
      const undo=swapWells(p,plate,current,a,b)
      if(!undo)return
      moves.push({undo,index:current,plate,a,b})
      if(moves.length>40)moves.shift()
      touch(true);draw()
      message((plate?'Plate':'Gel '+(current+1))+' · Swapped '+a+' and '+b)
    })
    $('undoSwap').onclick=()=>{
      const move=moves.pop()
      if(!move)return
      move.undo()
      if(!move.plate)current=move.index
      touch(true);draw()
      message('Undid swap · '+move.a+' and '+move.b)
    }
    function clearMoves(){
      cancelMove()
      moves.length=0
      $('undoSwap').hidden=true
    }
    function touch(moving=false){
      if(moving!==true)clearMoves()
      $('undoSwap').hidden=!moves.length
      if($('sourcePicker'))$('sourcePicker').hidden=true
      $('benchPaper').replaceChildren()
      if(!changed)message('Unsaved changes · Saves as a new plan')
      changed=true
    }
    function save(persist=autosaveOn()){
      if(!changed&&p.code&&(!persist||!temporary.has(p.code)))return true
      if(!$('planTitle').reportValidity()||!$('planDate').reportValidity())return false
      if(!p.title.trim()){message('Enter a plan name.',true);$('planTitle').focus();return false}
      const next=changed||!p.code?{...p,title:p.title.trim(),saved:Date.now(),code:crypto.randomUUID().slice(0,8).toUpperCase()}:p
      if(next!==p&&plans().some(item=>item.code===next.code)){message('Please save again to generate a new code.',true);return false}
      if(persist){
        try{
          if(prefixes.some(prefix=>localStorage.getItem(prefix+next.code)))throw Error()
          localStorage.setItem(planKey(next),JSON.stringify(next))
          temporary.delete(next.code)
        }catch{message('Cannot save in this profile. Use Save project for a file.',true);return false}
      }else temporary.set(next.code,structuredClone(next))
      Object.assign(p,next);changed=false;home();updatePicker()
      message(locationNote())
      return true
    }
    function locationNote(){
      return temporary.has(p.code)?'This window only · '+p.code+' · Save project to keep a file.':'Saved on this device · '+p.code
    }
    $('planSave').onclick=()=>save(true)
    $('planUpload').onclick=()=>{if(save())upload(p,current+1)}
    $('planProject').onclick=async()=>{
      if(exporting||!save(false))return
      exporting=true
      modal.inert=true
      try{
        const result=await saveProject({plans:[p]},p.title+' - '+p.code)
        message(saveMessage(result)+' · '+p.code)
      }catch(e){message('Could not save project. '+e.message,true)}
      finally{modal.inert=false;exporting=false;$('planProject').focus()}
    }
    let exporting=false
    $('planPdf').onclick=async()=>{
      if(exporting||!save())return
      exporting=true
      const buttons=[$('close'),...$('buttons').querySelectorAll('button,select')]
      buttons.forEach(b=>b.disabled=true)
      $('content').inert=true
      message('Preparing PDF…')
      try{
        const ok=await downloadPlan(p)
        message((ok?(DESKTOP?'PDF saved':'PDF download started'):'PDF save cancelled')+' · '+(temporary.has(p.code)?'Save project to keep your plan.':p.code))
      }catch(e){
        message('Could not save PDF. '+e.message,true)
      }finally{
        $('content').inert=false
        buttons.forEach(b=>b.disabled=false)
        exporting=false
        $('planPdf').focus()
      }
    }
    $('planPrint').onclick=()=>{
      if(exporting||!save())return
      message(locationNote())
      $('benchPaper').innerHTML=printSheets(p,esc)
      window.print()
    }
    const printShortcut=e=>{
      if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='p'){
        e.preventDefault();$('planPrint').click()
      }
    }
    modal.addEventListener('keydown',printShortcut)
    modal.addEventListener('close',()=>{
      modal.removeEventListener('keydown',printShortcut)
      $('benchPaper').replaceChildren()
      $('close').onclick=()=>modal.close()
    },{once:true})
    const abandon=()=>!changed||confirm('Leave this plan without saving your changes?')
    $('close').onclick=()=>{if(abandon())modal.close()}
    modal.oncancel=e=>{if(exporting||!abandon())e.preventDefault()}
    function updatePicker(){
      const items=plans()
      $('planPicker').innerHTML='<option value="">New plan</option>'+plansFor(items,esc)
      $('planPicker').value=p.code||''
      $('reuseLayout').hidden=!p.code
      $('planPicker').onchange=()=>{
        const q=items.find(q=>q.code===$('planPicker').value)
        if(!abandon()){$('planPicker').value=p.code||'';return}
        p=structuredClone(q||fresh());current=0;allRoles=false;changed=false;render()
      }
    }
    function render(){
      clearMoves()
      $('benchPaper').replaceChildren()
      $('content').innerHTML='<div class="benchBar"><label>Available plans<select id="planPicker"></select></label>'+
        '<label>Plan name<input id="planTitle" required maxlength="54" placeholder="Experiment or run" value="'+esc(p.title)+'"></label>'+
        '<label>Date<input type="date" required id="planDate" value="'+esc(p.date)+'"></label><button id="reuseLayout" class="plain">Reuse layout</button></div>'+
        '<div class="benchBar benchSetup"><label>Template<select id="planMode">'+select({both:'Plate + gel',gel:'Gel only',plate:'Plate only'},p.mode)+'</select></label>'+
        '<label data-plate>Plate<select id="plateSize">'+select({'12':'96 wells','24':'384 wells'},String(p.width))+'</select></label>'+
        '<label data-both>Plate order<select id="planOrder">'+select({row:'Across rows',column:'Down columns',pairs:'Paired columns',reverse:'Reverse'},p.order)+'</select></label>'+
        '<label data-gel>Gels<input type="number" min="1" max="'+gelLimit+'" id="gelCount" value="'+layouts(p).length+'"></label>'+
        '<label data-gel>Rows per gel<input type="number" min="1" max="24" id="gelRows" value="'+p.rows+'"></label>'+
        '<label data-gel>Lanes / row<input type="number" min="2" max="96" id="gelLanes" value="'+p.lanes+'"></label>'+
        '<label data-both class="pack"><input type="checkbox" id="compact" '+(p.compact?'checked':'')+'> Skip unused wells</label></div>'+
        '<section data-gel id="planAnalysis"></section>'+
        '<div class="experimentActions"><input type="file" id="sampleSheet" accept=".csv,.xlsx,.tsv" hidden><button id="importSamples">Import Excel / CSV</button>'+
        '<button id="fitSeries" data-both>Fit plate to gels</button><button id="resetSources" hidden>Reset assignments</button>'+
        '<span id="benchSummary" role="status"></span></div>'+
        '<p class="mapTools">Print &amp; PDF · One landscape A4 page per map</p>'+
        '<div id="repeatNotice" hidden><span></span><button id="approveRepeats">Confirm repeats</button></div>'+
        '<details data-plate class="platePanel" open><summary>Plate map</summary><p>Drag a well number onto another to move or swap IDs. You can also select two numbers.</p><div class="benchScroll" id="plateGrid"></div></details>'+
        '<section data-gel><div class="seriesHeading"><h3 id="gelHeading">Gel map</h3><label id="scopeChoice" class="localChoice"><input id="allRoles" type="checkbox" '+(allRoles?'checked':'')+'> Apply role menus to all gels</label></div>'+
        '<div id="gelTabs" aria-label="Gel maps"></div><p id="gelTip"></p><div id="sourcePicker" hidden></div><div class="benchScroll" id="gelGrid"></div></section>'
      updatePicker()
      planTemplateFields($('planAnalysis'),p,esc,touch)
      $('importSamples').onclick=()=>$('sampleSheet').click()
      $('sampleSheet').onchange=async e=>{
        const file=e.target.files[0]
        e.target.value=''
        if(!file)return
        const source=p
        $('importSamples').disabled=true
        try{
          await importSamples(p,file,esc,(next,n)=>{
            if(!modal.open||p!==source)return
            p.samples=next.samples;p.direct=next.direct;p.extraGels=next.extraGels
            touch();draw()
            message(n+' IDs imported · Check the map before saving.')
          },()=>modal.open&&source===p)
        }catch(err){message('Import failed. '+err.message,true)}
        finally{if($('importSamples'))$('importSamples').disabled=false}
      }
      $('gelCount').onchange=e=>{
        if(!e.target.value||!e.target.validity.valid){e.target.value=layouts(p).length;message('Use 1–'+gelLimit+' gels.',true);return}
        changeCount(+e.target.value)
      }
      $('fitSeries').onclick=()=>{
        const available=p.rows*p.lanes-Object.keys(p.roles).length
        const size=p.compact?Object.values(p.samples).filter(Boolean).length:p.width*p.height
        const free=mapPlan(p).lanes.filter(l=>l.role==='sample').length
        if(!size||free>=size){message('Current gels have enough slots. Check any manual assignments.');return}
        const n=layouts(p).length+Math.ceil((size-free)/available)
        if(available<=0||n>gelLimit){message('Increase the number of sample lanes per gel first.',true);return}
        changeCount(n)
        message(n+' gels · New gels use Gel 1 reservations. Check the order.')
      }
      $('allRoles').onchange=e=>allRoles=e.target.checked
      $('gelTabs').onclick=e=>{
        const button=e.target.closest('button')
        if(!button)return
        current=+button.dataset.gel
        draw()
        $('gelTabs').children[current].focus({preventScroll:true})
      }
      $('resetSources').onclick=()=>{
        if(!confirm('Return all manual positions to automatic plate order?'))return
        delete p.links;touch();draw()
      }
      $('approveRepeats').onclick=()=>{
        const repeats=mapPlan(p).repeats
        p.repeatOK=JSON.stringify(repeats)===p.repeatOK?'':JSON.stringify(repeats)
        touch();update()
      }
      $('gelGrid').onclick=e=>{
        const button=e.target.closest('[data-assign]')
        if(button)chooseSource(button.dataset.assign)
      }
      $('reuseLayout').onclick=()=>{
        if(!abandon())return
        const {mode,width,height,rows,lanes,order,compact,roles}=p
        p={...fresh(),mode,width,height,rows,lanes,order,compact,roles:{...roles},extraGels:(p.extraGels||[]).map(g=>({roles:{...g.roles},direct:{}})),links:{...p.links},analysisTemplates:structuredClone(p.analysisTemplates)}
        current=0
        changed=false;render();touch()
        message('New copy · Layout kept, sample IDs cleared')
        $('planTitle').focus()
      }
      message(p.code?locationNote():'Save plan keeps a local copy in this profile. Save project creates a file.')
      $('planTitle').oninput=e=>{p.title=e.target.value;touch()}
      $('planDate').oninput=e=>{p.date=e.target.value;touch()}
      $('planMode').onchange=e=>{p.mode=e.target.value;touch();draw()}
      $('plateSize').onchange=e=>{
        const w=+e.target.value,h=w*2/3
        if(Object.keys(p.samples).some(k=>p.samples[k]&&!grid(h,w).includes(k))){
          message('Plate too small for entered IDs. Clear extra wells first.',true);e.target.value=p.width;return
        }
        if(!allowReflow()){e.target.value=p.width;return}
        delete p.links
        p.width=w;p.height=h;touch();draw()
      }
      for(const [key,el] of [['lanes',$('gelLanes')],['rows',$('gelRows')]]){
        el.onchange=()=>{
          if(!el.value||!el.validity.valid){el.value=p[key];message('Use 1–24 rows and 2–96 lanes.',true);return}
          const next={...p,[key]:+el.value},allowed=new Set(grid(next.rows,next.lanes))
          if(layouts(p).some(l=>[...Object.keys(l.direct),...Object.keys(l.roles)].some(k=>(l.direct[k]||l.roles[k])&&!allowed.has(k)))){
            message('Clear assigned lanes outside the new layout first.',true);el.value=p[key];return
          }
          if(!allowReflow()){el.value=p[key];return}
          delete p.links
          p[key]=+el.value;touch();draw()
        }
      }
      $('planOrder').onchange=e=>{
        if(!allowReflow()){e.target.value=p.order;return}
        delete p.links;p.order=e.target.value;touch();draw()
      }
      $('compact').onchange=e=>{
        if(!allowReflow()){e.target.checked=p.compact;return}
        delete p.links;p.compact=e.target.checked;touch();draw()
      }
      draw()
    }
    function grip(w,kind){
      return '<button type="button" data-move="'+w+'" aria-label="Move '+kind+' '+w+'" aria-pressed="false" title="Drag or select two well numbers to swap">'+w+'</button>'
    }
    function field(w,values){
      return '<input maxlength="96" autocomplete="off" aria-label="'+(values===p.samples?'Plate ':'Gel ')+w+'" data-well="'+w+'" value="'+esc(values[w]||'')+'">'
    }
    function chooseSource(well){
      const {lanes}=mapPlan(p),slot=lanes.find(l=>l.gelNumber===current+1&&l.well===well)
      if(!slot||slot.role!=='sample')return
      const panel=$('sourcePicker')
      panel.hidden=false
      panel.innerHTML='<b>'+laneLocation(slot)+'</b><label>Plate well<select id="chosenSource"><option value="">Leave empty</option>'+
        grid(p.height,p.width).map(w=>'<option value="'+w+'">'+w+' · '+esc(p.samples[w]||'Blank')+'</option>').join('')+
        '</select></label><button id="swapSource">Move or swap</button><button id="copySource">Repeat here</button><button class="plain" id="closeSource">Cancel</button>'
      $('chosenSource').value=slot.from
      $('chosenSource').focus()
      $('closeSource').onclick=()=>panel.hidden=true
      function assign(repeat){
        const from=$('chosenSource').value
        if(from===slot.from){panel.hidden=true;return}
        const others=from?lanes.filter(l=>l.from===from):[]
        if(repeat&&(!others.length||!p.samples[from])){message('Choose a sample already assigned to another lane.',true);return}
        if(!repeat&&others.length>1){message('This well appears more than once. Clear extra copies first or use Repeat here.',true);return}
        p.links??={}
        if(others.length&&!repeat){
          const other=others[0]
          p.links[slotKey(other.gelNumber,other.well)]=slot.from
        }
        p.links[slotKey(slot.gelNumber,well)]=from
        touch();draw()
        message('Changed '+laneLocation(slot)+' · Check any unassigned wells or repeats.')
      }
      $('swapSource').onclick=()=>assign(false)
      $('copySource').onclick=()=>assign(true)
    }
    function draw(){
      cancelMove()
      for(const [key,show] of [['plate',hasPlate(p)],['gel',hasGel(p)],['both',p.mode==='both']]){
        $('content').querySelectorAll('[data-'+key+']').forEach(el=>el.hidden=!show)
      }
      $('planUpload').hidden=!hasGel(p)
      const multi=layouts(p).length>1
      $('sourcePicker').hidden=true
      $('gelHeading').textContent=multi?'Gel '+(current+1)+' of '+layouts(p).length:'Gel map'
      $('scopeChoice').hidden=$('gelTabs').hidden=!multi
      $('planUpload').textContent=multi?'Upload gels':'Upload gel'
      $('planUpload').title=multi?'Choose one image for Gel '+(current+1)+' or several images to match one by one.':'Choose a gel image.'
      $('resetSources').hidden=!hasLinks()||p.mode!=='both'
      const plate=$('plateGrid'),gel=$('gelGrid')
      plate.style.setProperty('--n',p.width)
      plate.innerHTML=hasPlate(p)?grid(p.height,p.width).map(w=>
        '<div data-place="'+w+'">'+grip(w,'plate')+field(w,p.samples)+'</div>').join(''):''
      $('gelTip').textContent='Drag a lane number or select two numbers to swap on this gel. '+
        (hasPlate(p)?'Select a sample ID to assign or repeat a plate well.':'Type or paste IDs. Use the menus to reserve lanes.')
      gel.style.setProperty('--n',p.lanes)
      gel.innerHTML=hasGel(p)?grid(p.rows,p.lanes).map(w=>
        '<div data-slot="'+w+'" data-place="'+w+'">'+grip(w,'lane')+'<select aria-label="Role '+w+'" data-role="'+w+'">'+select({sample:'Sample',...roles},layout().roles[w]||'sample')+'</select>'+
        (hasPlate(p)?'<button class="laneSource" data-assign="'+w+'" aria-label="Assign '+w+'"><span></span><output></output></button>':field(w,layout().direct))+'</div>').join(''):''
      update()
    }
    function update(){
      const {lanes,byGel,unplaced,repeats}=mapPlan(p)
      const filled=lanes.filter(l=>l.role==='sample'&&l.id).length
      const ids=hasPlate(p)?Object.values(p.samples).filter(Boolean):[]
      const duplicateIDs=ids.length-new Set(ids).size
      const approved=repeats.length&&p.repeatOK===JSON.stringify(repeats)
      if(!approved)delete p.repeatOK
      const notice=$('repeatNotice')
      notice.hidden=!repeats.length
      if(!notice.hidden){
        notice.classList.toggle('accepted',!!approved)
        notice.querySelector('span').textContent=(approved?'Intentional repeats · ':'Check repeats · ')+repeats.map(([id,v])=>id+' ('+v.join(', ')+')').join(' · ')
        $('approveRepeats').textContent=approved?'Recheck':'Confirm repeats'
      }
      $('benchSummary').textContent=[hasPlate(p)&&ids.length+' plate ID'+(ids.length===1?'':'s'),byGel.length>1&&byGel.length+' gels',hasGel(p)&&filled+' / '+lanes.filter(l=>l.role==='sample').length+' sample lanes filled',
        unplaced.length&&hasGel(p)&&unplaced.length+' unassigned ('+unplaced.slice(0,4).join(', ')+(unplaced.length>4?'…':'')+')',duplicateIDs&&duplicateIDs+' repeated ID'+(duplicateIDs===1?'':'s')].filter(Boolean).join('   ·   ')
      $('benchSummary').classList.toggle('attention',!!(hasGel(p)&&unplaced.length||!approved&&(repeats.length||duplicateIDs)))
      const unmapped=new Set(unplaced)
      for(const el of $('plateGrid').children)el.classList.toggle('unplaced',hasGel(p)&&unmapped.has(el.querySelector('input').dataset.well))
      if(byGel.length>1){
        $('gelTabs').innerHTML=byGel.map((group,i)=>{
          const free=group.filter(l=>l.role==='sample')
          return '<button data-gel="'+i+'" aria-pressed="'+(current===i)+'">Gel '+(i+1)+' <span>'+free.filter(l=>l.id).length+'/'+free.length+'</span></button>'
        }).join('')
      }
      for(const [i,el] of Array.from($('gelGrid').children).entries()){
        const {from,id,role}=byGel[current][i]
        el.dataset.kind=role
        if(hasPlate(p)){
          el.querySelector('.laneSource').disabled=role!=='sample'
          el.classList.toggle('assigned',Object.hasOwn(p.links||{},slotKey(current+1,el.dataset.slot)))
          el.querySelector('span').textContent=from?'← '+from:''
          el.querySelector('output').textContent=id||'—'
        }else{
          const field=el.querySelector('input')
          field.disabled=role!=='sample';field.placeholder=role==='sample'?'':roles[role]
        }
      }
    }
    $('content').onchange=e=>{
      const w=e.target.dataset.role
      if(!w)return
      const targets=allRoles?layouts(p):[layout()]
      if(targets.some(l=>l.direct[w])&&e.target.value!=='sample'){
        e.target.value=layout().roles[w]||'sample';message('Clear the assigned IDs before reserving this lane.',true);return
      }
      if(!allowReflow()){e.target.value=layout().roles[w]||'sample';return}
      delete p.links
      for(const l of targets){
        if(e.target.value==='sample')delete l.roles[w]
        else l.roles[w]=e.target.value
      }
      $('sourcePicker').hidden=$('resetSources').hidden=true
      touch();update()
    }
    $('content').oninput=e=>{
      const w=e.target.dataset.well
      if(!w)return
      const values=hasPlate(p)?p.samples:layout().direct
      values[w]=e.target.value.trim()
      touch();update()
    }
    $('content').onpaste=e=>{
      const first=e.target.dataset.well
      if(!first)return
      const raw=e.clipboardData.getData('text/plain').replace(/\r\n?/g,'\n').replace(/\n$/,'')
      if(!/[\t\n]/.test(raw)&&raw.length<=96)return
      e.preventDefault()
      const plate=hasPlate(p),rows=plate?p.height:p.rows,cols=plate?p.width:p.lanes
      const out=plate?p.samples:layout().direct,positions=grid(rows,cols)
      const table=raw.split('\n').map(s=>s.split('\t'))
      const isList=!raw.includes('\t'),start=positions.indexOf(first),edits=[]
      for(const [r,line] of table.entries())for(const [c,value] of line.entries()){
        const index=isList?start+r:start+r*cols+c
        const w=positions[index]
        if(!w||(!isList&&start%cols+c>=cols)||value.length>96||(!plate&&layout().roles[w]&&value.trim())){
          message('Paste does not fit. Check size, reserved lanes and ID length (96).',true);return
        }
        edits.push([w,value.trim()])
      }
      if(edits.some(([w,id])=>out[w]&&out[w]!==id)&&!confirm('Replace existing IDs in the pasted area?'))return
      Object.assign(out,Object.fromEntries(edits));touch();draw()
    }
    modal.addEventListener('close',()=>{
      $('content').onchange=$('content').oninput=$('content').onpaste=null
    },{once:true})
    render()
  }

  function match(g,preferred,automatic=false,preferredNumber=null,queue=[]){
    const items=plans().filter(hasGel)
    if(!items.length){
      if(!automatic)editor()
      return
    }
    const compatible=items.filter(p=>fits(p,g))
    // A code supplied in the filename distinguishes visually identical layouts.
    const codes=g.name.toUpperCase().split(/[^A-Z0-9]+/)
    const named=items.filter(p=>codes.includes(p.code))
    if(automatic&&!preferred&&named.length===1)preferred=named[0]
    if(automatic&&!preferred&&!compatible.length){
      $('viewNote').textContent='No matching layout · Check Match plan or Adjust wells'
      return
    }
    const ordered=[...compatible,...items.filter(p=>!fits(p,g))]
    let p=preferred||(compatible.length===1?compatible[0]:null),slots=[],first=-1,number=0
    function claimed(n){
      return p&&layouts(p).length>1&&images().some(other=>other!==g&&other.rows.some(row=>row.bench?.some(b=>b.code===p.code&&(b.gelNumber||1)===n)))
    }
    function options(hint){
      const list=p?layouts(p):[]
      const existing=g.rows.find(r=>r.bench?.length)?.bench[0]
      const named=g.name.match(/(?:^|[^a-z0-9])g(?:el)?[-_ ]?0*(\d{1,2})(?=$|[^a-z0-9])/i)
      const previous=existing?.code===p?.code?existing?.gelNumber:0
      const fileNumber=Number(named?.[1])||0
      const suggested=previous||(hint&&fileNumber&&hint!==fileNumber?0:hint||fileNumber)
      number=list.length===1?1:suggested>0&&suggested<=list.length&&!claimed(suggested)?suggested:0
      $('gelChoice').hidden=list.length<2
      $('matchGel').innerHTML='<option value="0">Choose gel number</option>'+list.map((_,i)=>
        '<option value="'+(i+1)+'" '+(claimed(i+1)?'disabled':'')+'>Gel '+(i+1)+(claimed(i+1)?' · matched':'')+'</option>').join('')
      $('matchGel').value=String(number)
    }
    const rows=g.rows.flatMap((r,k)=>Array.from({length:r.n},(_,i)=>({r,k,i,well:name(k,i)})))
    dialog('Match a bench plan',
      '<div class="matchChoose"><label>Printed plan<select id="matchPlan"><option value="">Choose by name or printed code</option>'+plansFor(ordered,esc)+'</select></label>'+
      '<label id="gelChoice" hidden>Gel map<select id="matchGel"></select></label>'+
      '<div><strong id="imageName"></strong><p id="imageSize"></p></div></div>'+
      '<div id="matchStatus" role="status"></div><div class="matchPhoto"><canvas id="benchOverlay"></canvas></div>'+
      '<div id="matchActions"><p>Select two positions to swap them. Include empty lanes. Check sample order against your printed sheet.</p><button id="restorePlan">Reset order</button></div>'+
      '<div class="benchScroll" id="matchGrid"></div><p id="mapChanges"></p>', 'Apply labels',()=>{
        if(!p||!number||claimed(number)||!fits(p,g)||$('accept').disabled||active()!==g)return false
        apply(g,p,slots)
        if(queue.length&&layouts(p).length>1){
          const [next,...remaining]=queue
          modal.addEventListener('close',()=>{
            if(!images().includes(next))return
            selectImage(next)
            match(next,p,false,null,remaining)
          },{once:true})
        }
      },true)
    modal.className='benchDialog matchDialog'
    $('buttons').insertAdjacentHTML('afterbegin','<button id="matchAdjust" class="plain">Adjust wells</button>')
    $('matchAdjust').onclick=()=>{
      modal.close()
      adjust(p,number,queue)
    }
    $('matchPlan').value=p?.code||''
    options(preferredNumber)
    $('matchGel').onchange=e=>{number=+e.target.value;reset(true)}
    $('imageName').textContent=g.name
    $('imageSize').textContent=g.rows.length?'Image · '+g.rows.length+' rows · '+g.rows.map(r=>r.n).join(' / ')+' lanes':'No wells detected'
    $('matchPlan').onchange=e=>{
      p=items.find(a=>a.code===e.target.value)
      options(null)
      reset(true)
    }
    function reset(restore=false){
      first=-1
      slots=p&&number?mapPlan(p).byGel[number-1]:[]
      const previous=rows.map(({r,i})=>r.bench?.[i])
      if(restore&&p&&number&&fits(p,g)&&previous.every(a=>a?.code===p.code&&(a.gelNumber||1)===number)&&new Set(previous.map(a=>a.well)).size===rows.length)
        slots=previous.map(({id,well,role,from})=>({id,well,role,from,gelNumber:number}))
      paint()
    }
    function paint(){
      const ok=p&&number&&!claimed(number)&&fits(p,g),area=$('matchGrid')
      const occupied=ok&&rows.some(({r,i},j)=>{
        const old=r.bench?.[i],id=r.cells[i][0]
        return id&&id!==slots[j].id&&!(old?.code===p.code&&old.id===id)
      })
      $('matchStatus').textContent=!p?(compatible.length>1?'Several plans fit. Choose the code on your sheet.':'Select the plan you used at the bench.'):
        !number?'Select the gel number on your printed map. Each gel can be matched to one image in this session.':
        !ok?'Layout differs. Plan expects '+p.rows+' rows of '+p.lanes+'. Check Adjust wells or choose another plan.':
        occupied?'Existing sample IDs conflict. Check the plan or edit the IDs first.':
        'Layout fits · Check the plan code and left-to-right order. The image cannot confirm sample identity.'
      $('matchStatus').classList.toggle('attention',!ok||occupied)
      $('accept').disabled=!ok||occupied||first!==-1
      $('accept').textContent=queue.length&&p&&layouts(p).length>1?'Apply & next ('+queue.length+' left)':'Apply labels'
      $('matchActions').hidden=area.hidden=!ok
      const changed=ok?rows.filter(({well},j)=>slots[j].well!==well):[]
      $('mapChanges').textContent=first!==-1?'Select a second position, or click again to cancel.':
        changed.length?changed.length+' positions differ from the printed plan.':''
      area.style.setProperty('--n',p?.lanes||1)
      area.innerHTML=ok?rows.map(({well},j)=>{
        const a=slots[j]
        return '<button data-pos="'+j+'" aria-pressed="'+(first===j)+'" class="'+(a.well===well?'':'moved')+'"><b>'+well+(a.well!==well?' ← '+a.well:'')+'</b><strong>'+esc(a.id||'—')+'</strong><span>'+(a.from?'Plate '+a.from:a.role==='blank'?'Empty':'')+'</span></button>'
      }).join(''):''
      // Draw only on a disposable canvas. Measured pixels and exports stay untouched.
      const canvas=$('benchOverlay'),ctx=canvas.getContext('2d')
      canvas.width=g.w;canvas.height=g.h
      ctx.drawImage(g.small,0,0)
      ctx.textAlign='center'
      for(const [j,{r,i,well}] of rows.entries()){
        const [x,y]=center(r,i),w=(r.x2-r.x)/(r.n-1)*.95
        const font=Math.max(4,Math.min(w*.24,g.h*.04))
        const h=font*1.45,top=Math.max(0,y-h*1.25)
        const left=Math.max(0,Math.min(g.w-w,x-w/2))
        ctx.fillStyle=first===j?'#b84903':'#253cd9'
        ctx.fillRect(left,top,w,h)
        ctx.fillStyle='white';ctx.font='bold '+font+'px Arial'
        ctx.fillText(ok&&slots[j].id?slots[j].id:well,left+w/2,top+font*1.1,w*.92)
      }
    }
    $('matchGrid').onclick=e=>{
      const b=e.target.closest('button')
      if(!b)return
      const j=+b.dataset.pos
      if(first===-1)first=j
      else{
        const a=slots[first];slots[first]=slots[j];slots[j]=a
        first=-1
      }
      paint()
      $('matchGrid').children[j].focus({preventScroll:true})
    }
    $('restorePlan').onclick=()=>reset()
    reset(true)
  }
  function status(g){
    const rows=g.rows.flatMap((r,k)=>r.cells.slice(0,r.n).map((_,i)=>linkedEntry(g,k,i)))
    const first=rows.find(Boolean)
    const multi=g.seriesSize>1
    $('matchBench').textContent=first?(multi?'Gel '+(first.gelNumber||1)+' · ':'Plan ')+first.code:multi?'Choose gel':'Match plan'
    $('matchBench').title=first?first.title+' · '+first.code:'Match this image to a saved plan'
    $('matchBench').classList.toggle('needsCheck',!!first&&rows.some(x=>!x||x.changed))
    if($('matchBench').classList.contains('needsCheck'))$('matchBench').textContent='Check plan'
  }
  $('openBench').onclick=()=>editor()
  $('matchBench').onclick=()=>{
    const g=active()
    if(busy()||!g)return
    const key=g.rows.find(r=>r.bench)?.bench?.[0]?.code||g.planCode
    if(!plans().some(hasGel)){inform('Create a gel layout and save it, then choose Match plan.',5000);editor();return}
    match(g,plans().find(p=>p.code===key))
  }
  home()
  return {match,status,plans,hasSeries:g=>plans().some(p=>layouts(p).length>1&&fits(p,g)),restore(items){
    restore(items)
    home()
  },openPlan:p=>editor(structuredClone(p))}
}
