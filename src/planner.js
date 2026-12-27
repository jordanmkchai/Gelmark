// Copyright (c) 2026 Jordan Chai
import {planTemplateFields} from './template-editor.js'
import {planSettings} from './templates.js'
import {roles,hasGel,hasPlate,grid,mapPlan,fits,dims,stamp,linkedEntry} from './bench.js'
import {printSheets} from './sheet-layout.js'
import {downloadPlan} from './plan-pdf.js'
import {name,center} from './layout.js'

const $=id=>document.getElementById(id)
const prefix='gelmark.bench.v1.'
function plans(){
  try{
    const items=[]
    for(const key of Object.keys(localStorage).filter(key=>key.startsWith(prefix))){
      try{
        const p=JSON.parse(localStorage.getItem(key))
        if(!/^[A-F0-9]{8}$/.test(p.code)||key!==prefix+p.code||!p.samples||!p.roles||!p.direct||
          !Number.isInteger(p.rows)||p.rows<1||p.rows>24||!Number.isInteger(p.lanes)||p.lanes<2||p.lanes>96||
          ![12,24].includes(p.width)||p.height!==p.width*2/3||!['gel','plate','both'].includes(p.mode)||
          ![p.title,p.date,...Object.values(p.samples),...Object.values(p.direct)].every(s=>typeof s==='string')||
          Object.values(p.roles).some(r=>!Object.hasOwn(roles,r)))continue
        // An unreadable optional template must not hide a valid bench map.
        try{p.analysisTemplates=planSettings(p.analysisTemplates)}
        catch{p.analysisTemplates=null}
        items.push(p)
      }catch{/* A damaged entry must not hide the other saved plans. */}
    }
    return items.sort((a,b)=>b.saved-a.saved)
  }catch{return []}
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

export function benchPlanner({dialog,esc,addFiles,active,apply,adjust,busy,inform}){
  const modal=$('modal')
  const input=$('planFile')
  function upload(p){
    if(busy())return
    input.onchange=()=>{
      const files=[...input.files]
      input.value=''
      if(files.length){
        modal.close()
        addFiles(files,p)
      }
    }
    input.click()
  }
  function home(){
    const list=plans(),area=$('planShelf')
    area.innerHTML=list.length?'<h2>Saved bench plans</h2>'+list.slice(0,3).map((p,i)=>
      '<div><button class="plain" data-plan="'+i+'"><strong>'+esc(p.title)+'</strong><span>'+p.code+' · '+dims(p)+'</span></button>'+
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
    let p=start||fresh(),changed=false
    dialog('Plate & gel planner','', 'Save plan',()=>{save();return false},true)
    modal.className='benchDialog'
    $('buttons').innerHTML='<span id="benchMessage" role="status"></span><button id="planSave">Save plan</button><div class="pdfControls"><select aria-label="PDF paper size" title="PDF paper size" id="planPaper"><option>A4</option><option>Letter</option></select><button id="planPdf">Download PDF</button></div><button id="planPrint">Print template</button><button id="planUpload" class="primary">Upload gel</button>'
    const message=(s,warning=false)=>{
      $('benchMessage').textContent=s
      $('benchMessage').classList.toggle('warning',warning)
    }
    function touch(){
      $('benchPaper').replaceChildren()
      if(!changed)message('Unsaved changes · Saves as a new plan')
      changed=true
    }
    function save(){
      if(!changed&&p.code)return true
      if(!$('planTitle').reportValidity()||!$('planDate').reportValidity())return false
      if(!p.title.trim()){message('Enter a plan name.',true);$('planTitle').focus();return false}
      const next={...p,title:p.title.trim(),saved:Date.now(),code:crypto.randomUUID().slice(0,8).toUpperCase()}
      try{
        if(localStorage.getItem(prefix+next.code))throw Error()
        localStorage.setItem(prefix+next.code,JSON.stringify(next))
      }catch{message('Could not save locally. Check browser storage.',true);return false}
      Object.assign(p,next);changed=false;home();updatePicker()
      message('Saved on this device · '+p.code)
      return true
    }
    $('planSave').onclick=save
    $('planUpload').onclick=()=>{if(save())upload(p)}
    let exporting=false
    $('planPdf').onclick=async()=>{
      if(exporting||!save())return
      exporting=true
      const buttons=[$('close'),...$('buttons').querySelectorAll('button,select')]
      buttons.forEach(b=>b.disabled=true)
      $('content').inert=true
      message('Preparing PDF…')
      try{
        const ok=await downloadPlan(p,$('planPaper').value)
        message((ok?(DESKTOP?'PDF saved':'PDF download started'):'PDF save cancelled')+' · '+p.code)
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
      message('Saved on this device · '+p.code)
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
        p=q||fresh();changed=false;render()
      }
    }
    function render(){
      $('benchPaper').replaceChildren()
      $('content').innerHTML='<div class="benchBar"><label>Saved on this device<select id="planPicker"></select></label>'+
        '<label>Plan name<input id="planTitle" required maxlength="54" placeholder="Experiment or run" value="'+esc(p.title)+'"></label>'+
        '<label>Date<input type="date" required id="planDate" value="'+esc(p.date)+'"></label><button id="reuseLayout" class="plain">Reuse layout</button></div>'+
        '<div class="benchBar benchSetup"><label>Template<select id="planMode">'+select({both:'Plate + gel',gel:'Gel only',plate:'Plate only'},p.mode)+'</select></label>'+
        '<label data-plate>Plate<select id="plateSize">'+select({'12':'96 wells','24':'384 wells'},String(p.width))+'</select></label>'+
        '<label data-both>Plate order<select id="planOrder">'+select({row:'Across rows',column:'Down columns',pairs:'Paired columns',reverse:'Reverse'},p.order)+'</select></label>'+
        '<label data-gel>Gel rows<input type="number" min="1" max="24" id="gelRows" value="'+p.rows+'"></label>'+
        '<label data-gel>Lanes / row<input type="number" min="2" max="96" id="gelLanes" value="'+p.lanes+'"></label>'+
        '<label data-both class="pack"><input type="checkbox" id="compact" '+(p.compact?'checked':'')+'> Skip unused wells</label></div>'+
        '<section data-gel id="planAnalysis"></section>'+
        '<div id="benchSummary" role="status"></div>'+
        '<section data-plate><h3>Plate map</h3><p>Type IDs or paste a spreadsheet column or grid into a well. Empty positions keep their place unless skipped.</p><div class="benchScroll" id="plateGrid"></div></section>'+
        '<section data-gel><h3>Gel map</h3><p id="gelTip"></p><div class="benchScroll" id="gelGrid"></div></section>'
      updatePicker()
      planTemplateFields($('planAnalysis'),p,esc,touch)
      $('reuseLayout').onclick=()=>{
        if(!abandon())return
        const {mode,width,height,rows,lanes,order,compact,roles}=p
        p={...fresh(),mode,width,height,rows,lanes,order,compact,roles:{...roles},analysisTemplates:structuredClone(p.analysisTemplates)}
        changed=false;render();touch()
        message('New copy · Layout kept, sample IDs cleared')
        $('planTitle').focus()
      }
      message(p.code?'Saved on this device · '+p.code:'Print or upload saves a local copy.')
      $('planTitle').oninput=e=>{p.title=e.target.value;touch()}
      $('planDate').oninput=e=>{p.date=e.target.value;touch()}
      $('planMode').onchange=e=>{p.mode=e.target.value;touch();draw()}
      $('plateSize').onchange=e=>{
        const w=+e.target.value,h=w*2/3
        if(Object.keys(p.samples).some(k=>p.samples[k]&&!grid(h,w).includes(k))){
          message('Plate too small for entered IDs. Clear extra wells first.',true);e.target.value=p.width;return
        }
        p.width=w;p.height=h;touch();draw()
      }
      for(const [key,el] of [['lanes',$('gelLanes')],['rows',$('gelRows')]]){
        el.onchange=()=>{
          if(!el.value||!el.validity.valid){el.value=p[key];message('Use 1–24 rows and 2–96 lanes.',true);return}
          const next={...p,[key]:+el.value},allowed=new Set(grid(next.rows,next.lanes))
          if([...Object.keys(p.direct),...Object.keys(p.roles)].some(k=>(p.direct[k]||p.roles[k])&&!allowed.has(k))){
            message('Clear assigned lanes outside the new layout first.',true);el.value=p[key];return
          }
          p[key]=+el.value;touch();draw()
        }
      }
      $('planOrder').onchange=e=>{p.order=e.target.value;touch();update()}
      $('compact').onchange=e=>{p.compact=e.target.checked;touch();update()}
      draw()
    }
    function field(w,values){
      return '<label>'+w+'<input maxlength="96" autocomplete="off" aria-label="'+(values===p.samples?'Plate ':'Gel ')+w+'" data-well="'+w+'" value="'+esc(values[w]||'')+'"></label>'
    }
    function draw(){
      for(const [key,show] of [['plate',hasPlate(p)],['gel',hasGel(p)],['both',p.mode==='both']]){
        $('content').querySelectorAll('[data-'+key+']').forEach(el=>el.hidden=!show)
      }
      $('planUpload').hidden=!hasGel(p)
      const plate=$('plateGrid'),gel=$('gelGrid')
      plate.style.setProperty('--n',p.width)
      plate.innerHTML=hasPlate(p)?grid(p.height,p.width).map(w=>field(w,p.samples)).join(''):''
      $('gelTip').textContent=hasPlate(p)?'Reserved lanes skip the plate sequence. Check the updated order before printing.':'Paste or type sample IDs. Use the menus to reserve individual lanes.'
      gel.style.setProperty('--n',p.lanes)
      gel.innerHTML=hasGel(p)?grid(p.rows,p.lanes).map(w=>
        '<div data-slot="'+w+'"><select aria-label="Role '+w+'" data-role="'+w+'">'+select({sample:'Sample',...roles},p.roles[w]||'sample')+'</select>'+
        (hasPlate(p)?'<b>'+w+'<span></span></b><output></output>':field(w,p.direct))+'</div>').join(''):''
      update()
    }
    function update(){
      const {lanes,unplaced}=mapPlan(p)
      const filled=lanes.filter(l=>l.role==='sample'&&l.id).length
      const ids=hasPlate(p)?Object.values(p.samples).filter(Boolean):lanes.filter(l=>l.role==='sample'&&l.id).map(l=>l.id)
      const repeats=ids.length-new Set(ids).size
      $('benchSummary').textContent=[hasPlate(p)&&ids.length+' plate ID'+(ids.length===1?'':'s'),hasGel(p)&&filled+' / '+lanes.filter(l=>l.role==='sample').length+' sample lanes filled',
        unplaced.length&&hasGel(p)&&unplaced.length+' unassigned ('+unplaced.slice(0,4).join(', ')+(unplaced.length>4?'…':'')+')',repeats&&repeats+' repeated ID'+(repeats===1?'':'s')].filter(Boolean).join('   ·   ')
      $('benchSummary').classList.toggle('attention',!!(hasGel(p)&&unplaced.length||repeats))
      for(const [i,el] of Array.from($('gelGrid').children).entries()){
        const {from,id,role}=lanes[i]
        el.dataset.kind=role
        if(hasPlate(p)){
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
      if(p.direct[w]&&!hasPlate(p)&&e.target.value!=='sample'){
        e.target.value='sample';message('Clear this ID before reserving its lane.',true);return
      }
      if(e.target.value==='sample')delete p.roles[w]
      else p.roles[w]=e.target.value
      touch();update()
    }
    $('content').oninput=e=>{
      const w=e.target.dataset.well
      if(!w)return
      const values=hasPlate(p)?p.samples:p.direct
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
      const out=plate?p.samples:p.direct,positions=grid(rows,cols)
      const table=raw.split('\n').map(s=>s.split('\t'))
      const isList=!raw.includes('\t'),start=positions.indexOf(first),edits=[]
      for(const [r,line] of table.entries())for(const [c,value] of line.entries()){
        const index=isList?start+r:start+r*cols+c
        const w=positions[index]
        if(!w||(!isList&&start%cols+c>=cols)||value.length>96||(!plate&&p.roles[w]&&value.trim())){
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

  function match(g,preferred,automatic=false){
    const items=plans().filter(hasGel)
    if(!items.length){if(!automatic)editor();return}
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
    let p=preferred||(compatible.length===1?compatible[0]:null),slots=[],first=-1
    const rows=g.rows.flatMap((r,k)=>Array.from({length:r.n},(_,i)=>({r,k,i,well:name(k,i)})))
    dialog('Match a bench plan',
      '<div class="matchChoose"><label>Printed plan<select id="matchPlan"><option value="">Choose by name or printed code</option>'+plansFor(ordered,esc)+'</select></label>'+
      '<div><strong id="imageName"></strong><p id="imageSize"></p></div></div>'+
      '<div id="matchStatus" role="status"></div><div class="matchPhoto"><canvas id="benchOverlay"></canvas></div>'+
      '<div id="matchActions"><p>Select two positions to swap them. Include empty lanes. Check sample order against your printed sheet.</p><button id="restorePlan">Reset order</button></div>'+
      '<div class="benchScroll" id="matchGrid"></div><p id="mapChanges"></p>', 'Apply labels',()=>{
        if(!p||!fits(p,g)||$('accept').disabled||active()!==g)return false
        apply(g,p,slots)
      },true)
    modal.className='benchDialog matchDialog'
    $('buttons').insertAdjacentHTML('afterbegin','<button id="matchAdjust" class="plain">Adjust wells</button>')
    $('matchAdjust').onclick=()=>{
      modal.close()
      adjust(p)
    }
    $('matchPlan').value=p?.code||''
    $('imageName').textContent=g.name
    $('imageSize').textContent=g.rows.length?'Image · '+g.rows.length+' rows · '+g.rows.map(r=>r.n).join(' / ')+' lanes':'No wells detected'
    $('matchPlan').onchange=e=>{
      p=items.find(a=>a.code===e.target.value)
      reset()
    }
    function reset(){
      first=-1
      slots=p?mapPlan(p).lanes:[]
      paint()
    }
    function paint(){
      const ok=p&&fits(p,g),area=$('matchGrid')
      const occupied=ok&&rows.some(({r,i},j)=>{
        const old=r.bench?.[i],id=r.cells[i][0]
        return id&&id!==slots[j].id&&!(old?.code===p.code&&old.id===id)
      })
      $('matchStatus').textContent=!p?(compatible.length>1?'Several plans fit. Choose the code on your sheet.':'Select the plan you used at the bench.'):
        !ok?'Layout differs. Plan expects '+p.rows+' rows of '+p.lanes+'. Check Adjust wells or choose another plan.':
        occupied?'Existing sample IDs conflict. Check the plan or edit the IDs first.':
        'Layout fits · Check the plan code and left-to-right order. The image cannot confirm sample identity.'
      $('matchStatus').classList.toggle('attention',!ok||occupied)
      $('accept').disabled=!ok||occupied||first!==-1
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
    $('restorePlan').onclick=reset
    // Reopening an applied layout should start with the bench corrections intact.
    const previous=rows.map(({r,i})=>r.bench?.[i])
    if(p&&fits(p,g)&&previous.every(a=>a?.code===p.code)&&new Set(previous.map(a=>a.well)).size===rows.length){
      slots=previous.map(({id,well,role,from})=>({id,well,role,from}))
      paint()
    }else reset()
  }
  function status(g){
    const rows=g.rows.flatMap((r,k)=>r.cells.slice(0,r.n).map((_,i)=>linkedEntry(g,k,i)))
    const first=rows.find(Boolean)
    $('matchBench').textContent=first?'Plan '+first.code:'Match plan'
    $('matchBench').title=first?first.title+' · '+first.code:'Match this image to a saved plan'
    $('matchBench').classList.toggle('needsCheck',!!first&&rows.some(x=>!x||x.changed))
    if($('matchBench').classList.contains('needsCheck'))$('matchBench').textContent='Check plan'
  }
  $('openBench').onclick=()=>editor()
  $('matchBench').onclick=()=>{
    const g=active()
    if(busy()||!g)return
    const key=g.rows.find(r=>r.bench)?.bench?.[0]?.code
    if(!plans().some(hasGel)){inform('Create a gel layout and save it, then choose Match plan.',5000);editor();return}
    match(g,plans().find(p=>p.code===key))
  }
  home()
  return {match,status}
}
