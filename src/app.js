// Copyright (c) 2026 Jordan Chai
import {editTemplates,gelTemplateFields} from './template-editor.js'
import {benchPlanner,linkedPlans} from './planner.js'
import {openProjectFile,saveProject} from './project.js'
import {saveMessage} from './project-file.js'
import {library,planSettings,useProjectTemplates} from './templates.js'
import {FolderOpen,Save} from 'lucide'
import {rotateInto} from './geometry.js'
import {straighten,thumbnail} from './straighten.js'
import {openAnalysis,resetAnalysis,strip} from './genotypes.js'
import {batchDialog} from './presets.js'
import {historyStack,recent,writeDraft,readDraft,forget} from './session.js'
import {saveExcel} from './workbook.js'
import {ArrowRight,TriangleAlert,Table2,Undo2,Redo2,Sun,Layers} from 'lucide'
import {Upload,RotateCw,ChartNoAxesColumn,Download,CircleHelp,Image as Picture,Images,CalendarDays,Eye,EyeOff,Minus,Plus,Maximize,Minimize,SlidersHorizontal,ClipboardPaste,LockKeyhole,X,ScanLine,Trash2,Check,ChevronLeft,ChevronRight,createElement} from 'lucide'
import {clamp,letter,name,count,center,box,photoBounds,labelUnit,layout,cropImage,preview} from './layout.js'
import {saveJpg} from './jpeg.js'
import {setupBrowser,jpgArchive} from './web.js'
const icons={Upload,RotateCw,ChartNoAxesColumn,Download,CircleHelp,Image:Picture,Images,CalendarDays,Eye,EyeOff,Minus,Plus,Maximize,Minimize,SlidersHorizontal,ClipboardPaste,LockKeyhole,X,ScanLine,Trash2,Check,ChevronLeft,ChevronRight}
const $=id=>document.getElementById(id)
const icon=n=>{const el=createElement(icons[n]);el.setAttribute('class','ico');el.setAttribute('aria-hidden','true');return el.outerHTML}
Object.assign(icons,{FolderOpen,Save,ArrowRight,TriangleAlert,Table2,Undo2,Redo2,Sun,Layers})
document.querySelectorAll('[data-icon]').forEach(i=>i.outerHTML=icon(i.dataset.icon))
const esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))
const canvas=()=>document.createElement('canvas')
const blank=()=>['','']
const emptyRow=(r)=>({...r,cells:Array.from({length:r.n},blank)})
const plural=(v,s)=>v+' '+s+(v===1?'':'s')
let gel,gels=[],zoom=1,visible=true,dirty=false,busy=false,ri=0,wi=0,toastTimer
const workerURL=URL.createObjectURL(new Blob([WORKER_CODE],{type:'text/javascript'}))
function inform(text,delay=3400){
  clearTimeout(toastTimer);$('toast').textContent=text;$('toast').hidden=false
  if(delay)toastTimer=setTimeout(()=>$('toast').hidden=true,delay)
}
const decoderURL=URL.createObjectURL(new Blob([DECODER_CODE],{type:'text/javascript'}))
function job(url,data,transfer=[],timeout=30000){
  return new Promise((resolve,reject)=>{
    const worker=new Worker(url)
    const timer=setTimeout(()=>end(null,'Processing timed out. Try a smaller image.'),timeout)
    function end(value,problem){
      clearTimeout(timer)
      worker.terminate()
      if(problem)reject(Error(problem))
      else resolve(value)
    }
    worker.onmessage=e=>end(e.data,e.data?.problem)
    worker.onerror=e=>{e.preventDefault();end(null,'Image processing stopped. Try a PNG copy.')}
    worker.onmessageerror=()=>end(null,'The image could not be transferred.')
    try {worker.postMessage(data,transfer)} catch(e){end(null,e.message)}
  })
}
async function decode(file,preview=false){
  return (await job(decoderURL,{file,preview})).image
}
async function load(file){
  if(file.url){
    // The Windows host serves only user-selected files, each at a one-use address.
    const response=await fetch(file.url,{cache:'no-store',signal:AbortSignal.timeout(60000)})
    if(!response.ok)throw Error(response.status===413?'File exceeds 128 MB.':'Windows could not read this file.')
    file=new File([await response.blob()],file.name)
  }
  const src=await decode(file,true)
  const small=canvas()
  const w=small.width=src.width,h=small.height=src.height
  const ctx=small.getContext('2d',{willReadFrequently:true})
  try{ctx.drawImage(src,0,0)}finally{src.close()}
  const pixels=ctx.getImageData(0,0,w,h)
  let detected
  try {detected=await job(workerURL,pixels,[pixels.data.buffer],12000)}
  catch {detected={crop:{x:0,y:0,w,h},rows:[]}}
  const {rows,crop,light,angle=0,bg='#000'}=detected
  const corrected=angle?rotateInto(small,canvas(),angle,bg):small
  const g={imageId:crypto.randomUUID(),name:file.name,file,small:corrected,w:corrected.width,h:corrected.height,angle,autoAngle:angle,bg,light,rows:rows.map(emptyRow),crop,auto:rows,trim:true,date:'',manual:false}
  g.detectedFrame={w:g.w,h:g.h,crop}
  thumbnail(g)
  return g
}
function controls(){
  $('gelCombined').disabled=$('gelLadder').disabled=$('gelRules').disabled=busy
  $('openProject').disabled=$('switchProject').disabled=$('saveProject').disabled=busy
  $('openTemplate').disabled=$('openTemplates').disabled=$('openBench').disabled=$('matchBench').disabled=$('upload').disabled=$('browse').disabled=busy
  $('export').disabled=$('batch').disabled=$('excel').disabled=busy||!gels.length
  $('workspace').hidden=!gels.length
  $('empty').hidden=!!gels.length
  $('saveProject').hidden=$('upload').hidden=$('export').hidden=$('excel').hidden=!gels.length
  $('divider').hidden=!gels.length
}
async function addFiles(input,plan=null,number){
  const files=Array.from(input)
  if(!files.length||busy||document.querySelector('dialog[open]'))return
  if(files.some(f=>/\.gelmark$/i.test(f.name))){
    if(files.length!==1||files[0].url)return inform('Use Open project to choose one .gelmark file.',6000)
    return openPortable(files[0])
  }
  busy=true;controls()
  const failed=[],opened=[]
  let added=0
  try{
    for(let i=0;i<files.length;i++){
      inform('Opening image '+(i+1)+' of '+files.length+' · Detecting wells',0)
      try{
        const next=await load(files[i])
        if(!added){
          if(gels.length)record()
          else{edits.reset();sessionId=crypto.randomUUID()}
        }
        if(plan){
          next.planCode=plan.code
          next.seriesSize=1+(plan.extraGels?.length||0)
        }
        gels.push(next);opened.push(next)
        controls()
        if(!added)selectImage(next)
        else gallery()
        added++
      }catch(e){
        failed.push(files[i].name+' — '+e.message)
      }
    }
  }finally{
    busy=false;controls()
    if(added)setDirty(true)
    $('toast').hidden=true
  }
  if(failed.length){
    const details=failed.map(f=>'<p>'+esc(f)+'</p>').join('')
    if(!document.querySelector('dialog[open]'))dialog('Could not open '+plural(failed.length,'image'),details,'Close')
    else inform(failed.join(' · '),10000)
  }else if(added&&plan)bench.match(gel,plan,false,opened.length===1?number:null,opened.slice(1))
  else if(added&&!gel.rows.length&&!document.querySelector('dialog[open]'))adjust()
  else if(added){
    $('viewNote').textContent=plural(added,'image')+' added · Check alignment with Adjust wells'
    if(!modal.open&&(added===1||bench.hasSeries(gel)))bench.match(gel,null,true,null,opened.slice(1))
  }
}
function pick(){
  if(busy||document.querySelector('dialog[open]'))return
  if(DESKTOP)window.chrome.webview.postMessage('open')
  else $('files').click()
}
if(DESKTOP)window.chrome.webview.addEventListener('message',({data})=>{
  if(data?.type==='images'){
    if(data.problem)inform(data.problem,8000)
    else addFiles(data.files)
  }
})
$('files').onchange=e=>{addFiles(e.target.files);e.target.value=''}
$('upload').onclick=$('browse').onclick=pick
document.addEventListener('keydown',e=>{
  if(e.ctrlKey&&e.key.toLowerCase()==='o'){e.preventDefault();pick()}
  if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='s'){
    e.preventDefault()
    if(!document.querySelector('dialog[open]')&&gels.length)$('saveProject').click()
    else if(document.querySelector('.libraryDialog[open]'))$('templateProject').click()
    else if($('modal').open&&$('planProject')&&$('modal').classList.contains('benchDialog'))$('planProject').click()
  }
})
window.ondragover=e=>{e.preventDefault();if(!busy&&!document.querySelector('dialog[open]'))$('drop').hidden=false}
window.ondragleave=e=>{if(!e.relatedTarget)$('drop').hidden=true}
window.ondrop=e=>{e.preventDefault();$('drop').hidden=true;addFiles(e.dataTransfer.files)}
window.addEventListener('paste',e=>{if(e.clipboardData.files.length&&!document.querySelector('dialog[open]')){e.preventDefault();addFiles(e.clipboardData.files)}})
function setDirty(value){
  markChanged(value)
  autosave()
}
function markChanged(value){
  if(dirty===value)return
  dirty=value
  if(DESKTOP)window.chrome.webview.postMessage(value?'dirty':'clean')
}
if(!DESKTOP)window.addEventListener('beforeunload',e=>{if(dirty){e.preventDefault();e.returnValue=''}})

function gallery(){
  $('total').textContent=gels.length
  $('gallery').innerHTML=gels.map((g,i)=>'<div class="thumb '+(g===gel?'active':'')+'"><button class="tile" data-index="'+i+'" title="'+esc(g.name)+' · ID '+esc(g.imageId.slice(0,8))+'"><img alt="'+esc(g.name)+'" src="'+g.thumb+'"><span class="index">'+(i+1)+'</span></button>'+
    ('<button class="remove plain square" aria-label="Remove '+esc(g.name)+'" data-remove="'+i+'">'+icon('X')+'</button>')+'</div>').join('')+
    '<button id="more">'+icon('Plus')+'Add images</button>'
  $('more').onclick=pick
}
$('gallery').onclick=e=>{
  const btn=e.target.closest('button')
  if(!btn)return
  if(btn.dataset.index!=null)selectImage(gels[+btn.dataset.index])
  if(btn.dataset.remove!=null&&!busy){
    const i=+btn.dataset.remove
    dialog('Remove image?', '<p>Remove <strong>'+esc(gels[i].name)+'</strong> and its annotations from this session?</p>', 'Remove',async()=>{
      record()
      const [removed]=gels.splice(i,1)
      if(!gels.length){
        gel=null;setDirty(false);controls()
        $('gallery').replaceChildren();$('list').replaceChildren();$('overlay').replaceChildren()
        $('photo').width=1;$('filename').textContent=''
        return
      }
      if(removed===gel)selectImage(gels[Math.min(i,gels.length-1)])
      else gallery()
      setDirty(true)
    })
  }
}
function selectImage(g){
  if(!g)return
  if(gel){gel.last=[ri,wi]}
  gel=g;[ri,wi]=g.last||[0,0];zoom=1;visible=true
  $('filename').textContent=g.name+(gels.filter(item=>item.name===g.name).length>1?' · '+g.imageId.slice(0,8):'')
  $('filename').title=g.name+' · ID '+g.imageId
  refresh();gallery();resize()
  revealHorizontal($('gallery'),document.querySelector('.thumb.active'))
}
function revealHorizontal(strip,item){
  if(!item)return
  const outer=strip.getBoundingClientRect(),inner=item.getBoundingClientRect()
  if(inner.left<outer.left)strip.scrollLeft-=outer.left-inner.left+4
  else if(inner.right>outer.right)strip.scrollLeft+=inner.right-outer.right+4
}
// Keep the existing project format. Each image has its own starting values,
// separate from the calibration and reviewed results saved on each row.
function gelDefaults(g){
  return g.rows.find(r=>r.analysisTemplates!==undefined)?.analysisTemplates
}
function setGelDefaults(rows,settings){
  for(const row of rows)row.analysisTemplates=structuredClone(settings)
}
function showGelDefaults(){
  const g=gel
  $('gelSettings').hidden=!g?.rows.length
  if(!g?.rows.length)return
  gelTemplateFields($('gelSettings'),gelDefaults(g),esc,(settings,quick)=>applySettings(g,settings,quick))
}
function applySettings(g,settings,quick=false){
  if(g!==gel||busy)return
  record()
  setGelDefaults(g.rows,settings)
  setDirty(true)
  showGelDefaults()
  // Only begin a fresh analysis. Saved calls require an explicit reload.
  if(quick&&g.rows[ri]&&!g.rows[ri].analysis)analyse(false)
  else if(g.rows.some(row=>row.analysis))
    inform('Saved rows unchanged. Open Ladders & genotypes to update a row.',5500)
}
$('analysisFile').onchange=async e=>{
  const file=e.target.files[0],g=gel
  e.target.value=''
  if(!file||!g||busy)return
  projectBusy(true)
  let settings
  try{
    const data=await openProjectFile(file),item=data.templates[0]
    if(data.plans.length||data.gels.length||data.templates.length!==1||!item?.ladder||!item.ruleset)
      throw Error('Choose a template with both ladder sizes and rules. For other files, use Open project.')
    settings=planSettings({ladder:item,ruleset:item})
    useProjectTemplates([item],true)
  }catch(err){inform(err.message,7000)}
  finally{projectBusy(false)}
  if(settings)applySettings(g,settings,true)
}
function refresh(){
  bench.status(gel)
  showGelDefaults()
  updateTone()
  const b=box(gel,gel.trim)
  cropImage(gel.small,gel,b,$('photo'))
  $('straighten').innerHTML=icon('RotateCw')+'<span>Straighten</span>'+(gel.angle?' '+gel.angle+'°':'')
  $('found').innerHTML=icon('ScanLine')+(gel.rows.length?plural(count(gel),'well')+(gel.manual?'':' detected')+'<b></b><span>'+plural(gel.rows.length,'row')+'</span>':'No wells detected')
  $('date').innerHTML=icon('CalendarDays')+'<span>'+(gel.date||'Add date')+'</span>'
  $('date').title=gel.date?'Change or remove date':'Add date'
  $('date').setAttribute('aria-label',$('date').title)
  viewMode()
  $('paste').disabled=!gel.rows.length
  resize();list();draw()
}
function size(){
  const b=box(gel,gel.trim),v=$('viewport')
  const fit=Math.min(v.clientWidth/b.w,v.clientHeight/b.h)
  const w=fit*b.w*zoom,h=fit*b.h*zoom
  Object.assign($('stage').style,{width:w+'px',height:h+'px',left:Math.max(0,(v.clientWidth-w)/2)+'px',top:Math.max(0,(v.clientHeight-h)/2)+'px'})
  $('scale').textContent=Math.round(zoom*100)+'%'
  $('minus').disabled=zoom<=1;$('plus').disabled=zoom>=4
}
function resize(){
  if(!gel)return
  const w=$('viewport').clientWidth
  const b=box(gel,gel.trim)
  const height=clamp(w*b.h/b.w,Math.min(w*.58,320),Math.max(w*.51,window.innerHeight-370))
  $('viewport').style.height=Math.round(height)+'px'
  size()
  if(!document.body.classList.contains('expanded')){
    const left=document.querySelector('.left')
    document.querySelector('.annotations').style.height=Math.min(left.offsetHeight-7,Math.max(520,window.innerHeight-124))+'px'
  }
}
window.addEventListener('resize',resize)
function setZoom(z){
  const v=$('viewport')
  const fx=(v.scrollLeft+v.clientWidth/2)/v.scrollWidth,fy=(v.scrollTop+v.clientHeight/2)/v.scrollHeight
  zoom=clamp(z,1,4);size()
  v.scrollLeft=v.scrollWidth*fx-v.clientWidth/2;v.scrollTop=v.scrollHeight*fy-v.clientHeight/2
}
$('plus').onclick=()=>setZoom(zoom+.25)
$('minus').onclick=()=>setZoom(zoom-.25)
$('scale').onclick=()=>setZoom(1)
$('expand').onclick=()=>{
  const large=document.body.classList.toggle('expanded')
  $('expand').innerHTML=icon(large?'Minimize':'Maximize')
  $('expand').title=large?'Exit expanded view':'Expand image'
  $('expand').setAttribute('aria-label',$('expand').title);resize()
}
document.addEventListener('keydown',e=>{
  if(e.key==='Escape'&&!document.querySelector('dialog[open]')&&document.body.classList.contains('expanded'))$('expand').click()
})
function viewMode(){
  $('labels').setAttribute('aria-pressed',visible)
  $('originalView').setAttribute('aria-pressed',!visible)
  $('photo').style.filter=visible?'':'none'
  $('tone').disabled=!visible
  $('tonePanel').hidden=!visible||$('tone').getAttribute('aria-expanded')!=='true'
  $('viewNote').textContent=visible?'View only · Original pixels preserved':'Labels and adjustments hidden'
}
$('originalView').onclick=()=>{visible=false;viewMode();draw();resize()}
$('labels').onclick=()=>{visible=true;viewMode();draw();resize()}
function draw(){
  const b=box(gel,gel.trim)
  const svg=$('overlay')
  svg.setAttribute('viewBox',[0,0,b.w,b.h].join(' '))
  let under='',targets='',text=''
  gel.rows.forEach((r,k)=>{
    const p=(r.x2-r.x)/(r.n-1)
    const u=labelUnit(gel,r)
    const next=gel.rows[k+1]
    for(let i=0;i<r.n;i++){
      const [cx,cy]=center(r,i)
      const x=cx-b.x,y=cy-b.y
      const t=Math.max(1,y-.635*u)
      const bottom=next?next.y+(next.y2-next.y)*i/(r.n-1)-b.y-labelUnit(gel,next)*.69:Math.min(gel.crop.y+gel.crop.h-b.y-u*.16,y+gel.crop.h/gel.rows.length*.86)
      const h=Math.max(1.24*u,bottom-t)
      if(visible&&ri===k&&i===wi){
        const rect='<rect x="'+(x-p*.485)+'" y="'+t+'" width="'+p*.97+'" height="'+h+'" rx="'+u*.12+'" vector-effect="non-scaling-stroke"'
        under+=rect+' fill="#263ce1" fill-opacity=".10" stroke="#11131d" stroke-width="4"/>'+
          rect+' fill="none" stroke="#B6C6FF" stroke-width="2"/>'
      }
      targets+='<rect data-row="'+k+'" data-well="'+i+'" x="'+(x-p*.49)+'" y="'+t+'" width="'+p*.98+'" height="'+h+'" fill="transparent"><title>'+name(k,i)+(r.cells[i]?.[0]?' · '+esc(r.cells[i][0]):'')+'</title></rect>'
    }
    if(visible&&r.x-b.x>p*.85){
      const x=Math.max(u*.16,r.x-b.x-.87*p),y=r.y-b.y
      under+='<text x="'+x+'" y="'+y+'" fill="'+(gel.light?'#131420':'#FFFFFF')+'" stroke="'+(gel.light?'white':'#131420')+'" paint-order="stroke" stroke-width="'+u*.05+'" font-size="'+u*.27+'" font-weight="600">'+letter(k)+'</text>'
    }
  })
  const items=visible?layout(gel,b,true):[]
  for(const t of items){
    const size=t.short?t.keySize:t.size
    const label=t.lines.length===1?esc(t.short?t.key:t.value):
      t.lines.map(line=>'<tspan x="'+t.cx+'" y="'+line.y+'">'+esc(line.text)+'</tspan>').join('')
    text+='<text data-label="'+t.id+'" x="'+t.cx+'" y="'+t.cy+'" fill="'+t.color+'" font-size="'+size+'" font-family="Arial,sans-serif" font-weight="bold" paint-order="stroke" stroke="'+t.halo+'" stroke-width="'+size*.18+'" stroke-linejoin="round">'+label+'</text>'
  }
  const long=items.filter(t=>t.needsKey)
  $('labelKey').hidden=!long.length
  $('labelKey').querySelector('div').innerHTML=long.map(t=>'<p><strong>'+t.id+'</strong> · '+esc(t.value)+'</p>').join('')
  svg.innerHTML='<g text-anchor="middle" dominant-baseline="central">'+under+text+'</g>'+(visible?targets:'')
}
$('overlay').onclick=e=>{
  const t=e.target.closest('[data-well]')
  if(!t)return
  if(document.body.classList.contains('expanded'))$('expand').click()
  choose(+t.dataset.row,+t.dataset.well,0)
}
function progress(){
  const done=gel.rows.reduce((sum,r)=>sum+r.cells.slice(0,r.n).filter((c,i)=>c.some(t=>t.trim())||r.analysis?.ladders.some(l=>l.i===i)).length,0)
  $('progress').textContent=done+' of '+count(gel)+' labeled'
}
function list(){
  const row=gel.rows[ri]
  $('analyze').disabled=!row
  $('reviewRow').hidden=!row?.review
  $('analyze').innerHTML=icon('ChartNoAxesColumn')+'Ladders &amp; genotypes'+(row?.analysis?.ladders.length?' · '+row.analysis.ladders.length+' set':'')
  $('tabs').hidden=!row
  $('tabs').innerHTML=gel.rows.map((r,k)=>'<button data-tab="'+k+'" class="'+(ri===k?'sel':'')+'" aria-pressed="'+(ri===k)+'">Row '+letter(k)+' <small>'+r.n+'</small></button>').join('')
  revealHorizontal($('tabs'),$('tabs').querySelector('.sel'))
  $('list').innerHTML=row?row.cells.slice(0,row.n).map((c,i)=>
    '<div class="cells entry '+(row.analysis?.ladders.some(l=>l.i===i)?'ladder ':'')+(row.autoCalls?.[i]?'called ':'')+(wi===i?'sel':'')+'" data-i="'+i+'"><span class="num">'+name(ri,i)+(row.autoCalls?.[i]?'<small>Auto</small>':'')+'</span>'+
    c.map((s,j)=>'<input type="text" autocomplete="off" spellcheck="false" aria-label="'+name(ri,i)+(j?' genotype':' sample ID')+'" data-col="'+j+'" value="'+esc(s)+'">').join('')+'</div>').join(''):
    '<p style="padding:24px">Use <strong>Adjust wells</strong> to place a row on this image.</p>'
  $('list').scrollTop=Math.max(0,(wi-2)*($('list').children[0]?.offsetHeight||0))
  progress()
}
function choose(r,i,col){
  if(!gel.rows[r]||i<0||i>=gel.rows[r].n)return
  const changed=ri!==r
  ri=r;wi=i
  if(changed)list()
  else{
    $('list').querySelector('.sel')?.classList.remove('sel')
    $('list').children[i].classList.add('sel')
  }
  draw()
  if(col!=null){
    const field=$('list').children[i].querySelectorAll('input')[col]
    field.focus({preventScroll:true});field.select()
    field.scrollIntoView({block:'nearest'})
  }
}
$('tabs').onclick=e=>{
  const btn=e.target.closest('button')
  if(btn)choose(+btn.dataset.tab,0)
}
function selectInput(e){
  const i=+e.target.closest('.entry').dataset.i
  if(wi!==i)choose(ri,i)
  return i
}
$('list').addEventListener('focusin',selectInput)
$('list').onclick=e=>{
  if(e.target.tagName!=='INPUT'&&e.target.closest('.entry'))choose(ri,+e.target.closest('.entry').dataset.i,0)
}
function edited(){
  if(gel.rows.some(r=>r.bench))bench.status(gel)
  setDirty(true)
  visible=true;viewMode()
  progress();draw()
}
$('list').oninput=e=>{
  record(e.target)
  const i=selectInput(e)
  const r=gel.rows[ri]
  const col=+e.target.dataset.col
  r.cells[i][col]=e.target.value
  if(col&&r.autoCalls){delete r.autoCalls[i];e.target.parentElement.classList.remove('called');e.target.parentElement.querySelector('.num small')?.remove()}
  edited()
}
$('list').onkeydown=e=>{
  if(e.isComposing)return
  selectInput(e)
  const col=+e.target.dataset.col
  const end=wi===gel.rows[ri].n-1
  if(['Enter','ArrowDown','ArrowUp'].includes(e.key)){
    e.preventDefault()
    const down=e.key!=='ArrowUp'&&!e.shiftKey
    if(down&&end)choose(ri+1,0,col)
    else if(!down&&wi===0&&ri)choose(ri-1,gel.rows[ri-1].n-1,col)
    else choose(ri,wi+(down?1:-1),col)
  }else if(e.key==='Tab'){
    if(!e.shiftKey&&col===1&&end&&ri+1<gel.rows.length){e.preventDefault();choose(ri+1,0,0)}
    if(e.shiftKey&&col===0&&!wi&&ri){e.preventDefault();choose(ri-1,gel.rows[ri-1].n-1,1)}
  }
}
function pasteTable(text,r,i,col){
  const lines=text.replace(/\r\n?/g,'\n').replace(/\n$/,'').split('\n')
  if(!text)return false
  record()
  let n=0
  for(const line of lines){
    if(!gel.rows[r])break
    const split=line.split('\t')
    const cell=gel.rows[r].cells[i]
    if(gel.rows[r].autoCalls&&(split.length>1||col===1||line===''))delete gel.rows[r].autoCalls[i]
    if(split.length>1){cell[0]=split[0];cell[1]=split[1]}
    else {cell[col]=line;if(line==='')cell[1-col]=''}
    n++
    if(++i>=gel.rows[r].n){r++;i=0}
  }
  list();edited()
  inform(plural(n,'well')+' updated'+(lines.length>n?' · '+(lines.length-n)+' extra rows skipped':''))
}
$('list').onpaste=e=>{
  const text=e.clipboardData.getData('text/plain')
  if(/[\t\n\r]/.test(text)){e.preventDefault();pasteTable(text,ri,selectInput(e),+e.target.dataset.col)}
}
const modal=$('modal')
function close(){modal.close()}
$('close').onclick=close
function dialog(title,body,action,accept,large=false){
  modal.className=large?'big':''
  $('modal-title').textContent=title
  $('content').innerHTML=body
  $('buttons').innerHTML=(accept?'<button id="cancel">Cancel</button>':'')+'<button id="accept" class="primary">'+action+'</button>'
  if(accept)$('cancel').onclick=close
  modal.oncancel=null
  $('accept').onclick=async()=>{if(!accept||await accept()!==false)close()}
  modal.showModal()
}
$('paste').onclick=()=>{
  dialog('Paste annotations','<p>Copy two columns from your spreadsheet, with sample ID first and genotype second. Omit the headers. Empty lines leave a well blank.</p><div class="inline"><label for="start">Start at</label><select id="start">'+gel.rows.map((r,k)=>r.cells.slice(0,r.n).map((c,i)=>'<option value="'+k+','+i+'" '+(ri===k&&wi===i?'selected':'')+'>'+name(k,i)+'</option>').join('')).join('')+'</select></div><textarea id="table" rows="7" placeholder="101&#9;WT&#10;102&#9;Het&#10;&#10;104&#9;KO"></textarea><p style="margin-top:10px;font-size:13px">Pasted values replace existing entries and continue into the next row.</p>','Apply',()=>{
    const [r,i]=$('start').value.split(',').map(Number)
    ri=r;wi=i
    return pasteTable($('table').value,r,i,0)
  })
  $('table').focus()
}
$('date').onclick=()=>{
  dialog('Image date','<p>Show a date in the top-right corner of the image and exported JPG.</p><div class="inline"><input type="date" id="dateInput" aria-label="Image date" min="0001-01-01" max="9999-12-31" value="'+gel.date+'"><button id="today">Today</button></div>'+
    (gels.length>1?'<label class="check"><input type="checkbox" id="allDates">Apply to all '+gels.length+' images</label>':''),'Apply',()=>{
      const d=$('dateInput')
      if(!d.reportValidity())return false
      record()
      for(const g of ($('allDates')?.checked?gels:[gel]))g.date=d.value
      visible=true;setDirty(true);refresh()
    })
  $('today').onclick=()=>{
    const now=new Date()
    $('dateInput').value=new Date(now-now.getTimezoneOffset()*60000).toISOString().slice(0,10)
  }
  if(gel.date){
    $('buttons').insertAdjacentHTML('afterbegin','<button class="plain" id="clearDate">Remove date</button>')
    $('clearDate').onclick=()=>{$('dateInput').value='';$('accept').click()}
  }
}
$('help').onclick=()=>dialog('How to use Gelmark',
  '<p><strong>Before the bench.</strong> Open Plate &amp; gel planner. Paste IDs or import a CSV or Excel sample sheet. Set the gel count and reserve lanes. Drag a well number onto another one to swap contents, or select two numbers. Check the maps and choose Download PDF or Print template. Each map fits one A4 landscape page. Save project makes a portable .gelmark file. Save plan keeps a copy in this profile. When you return, use Upload gel beside the plan or include its printed code in the image filename. Choose the correct gel number for each image. Check the proposed labels and swap positions if needed. Confirm with Apply labels.</p>'+
  '<p><strong>Analysis templates.</strong> On Home, choose Set up ladder &amp; rules. Pick a spacing and band count or enter custom sizes, then save both parts in one .gelmark file. Open template on the start screen reopens saved plans and templates. Plan choices are optional. After upload, select the row and choose a template in Ladder + rules. Confirm the ladder markers, then choose Estimate genotypes to go straight to Review. Edit rules lets you change settings or assign wells first. Set manually lets you enter values in Ladders &amp; genotypes. Check each ladder before estimating genotypes. Saved rows keep their settings until you load and apply changes. Save template keeps a copy in this profile. Save template file creates a file you can open on another computer.</p>'+
  '<p><strong>1. Add your images.</strong> Drop PNG, JPEG, WebP or TIFF files onto the page. TIFF files use the first page.</p>'+
  '<p><strong>2. Check the wells.</strong> Detection works best on horizontal rows with evenly spaced, visible slots. Use Adjust wells to change a row, correct the count, or restore trimmed camera margins.</p>'+
  '<p><strong>3. Add labels.</strong> Click a lane or a field. The sample ID appears above the well and the genotype below it. Leave any field blank. Press Tab to switch fields or Enter to move down. Paste two spreadsheet columns for faster entry.</p>'+
  '<p><strong>4. Check genotypes.</strong> Open Ladders &amp; genotypes for each row. Verify ladder sizes, enter the rules and adjust the accepted ranges. At a shared limit, the higher band wins. For a mixed row, choose Add rule set, select the wells and enter or load rules. The remaining wells use Default. Check each faint suggestion against the image and tick Use to approve it. You can also label wells with no detected band.</p>'+
  '<p><strong>5. Export.</strong> Add a date if needed. Export JPG saves each gel and its labels as a 1920 × 1080 image. Selection outlines and row letters stay in the editor.</p>'+
    '<p><strong>6. Review and reuse.</strong> Review shows the selected lane beside the gel. Approve &amp; next moves to the next flagged well. Edit bands in the inspector. Apply decisions to save your work. Save a preset in Rules, then use Batch analysis to check the same row across images. The sun icon adjusts the view only.</p>'+
    '<p><strong>7. Keep your work.</strong> Save project (Ctrl+S) includes original images, applied edits, linked plans and their settings. Open project restores them here or on another computer. Files contain sample IDs and are unencrypted. Keep them in a trusted folder. Autosave drafts is off by default. Turn it on for a recovery copy in this profile. Anyone using this profile may see it. Clearing site data can erase it. Excel exports all wells. Ctrl+Z and Ctrl+Y undo and redo edits.</p>','Got it')

function adjust(after){
  const b=gel.crop
  const rows=structuredClone(gel.rows)
  function newRow(){
    const n=rows.at(-1)?.n||15
    const y=b.y+b.h*(rows.length?Math.min(.91,(rows.at(-1).y-b.y)/b.h+.38):.16)
    rows.push(emptyRow({n,x:b.x+.09*b.w,y,x2:b.x+b.w*.91,y2:y}))
  }
  if(!rows.length)newRow()
  dialog('Adjust wells','<p>Drag the circles to the first and last well, or Tab to a circle and use the arrow keys. Shift moves 10 pixels. Count blank wells too.</p>'+
    '<svg id="editview"></svg><div id="rowControls" class="inline"></div><div id="trim"></div><p class="warning" id="loss"></p>','Save changes',()=>{
      if(!rows.length)return false
      if([...$('rowControls').querySelectorAll('input')].some(el=>!el.reportValidity()))return false
      if($('loss').textContent&&!$('confirmLoss')?.checked)return false
      record()
      const changed=rows.length!==gel.rows.length||rows.some((r,k)=>['x','y','x2','y2','n'].some(key=>r[key]!==gel.rows[k][key]))
      if(changed)rows.forEach(resetAnalysis)
      for(const r of rows){
        r.cells=r.cells.slice(0,r.n)
        if(r.bench){
          r.bench=r.bench.slice(0,r.n)
          if(changed)for(const item of r.bench)item.recheck=true
        }
      }
      const settings=gelDefaults(gel)
      if(settings!==undefined)setGelDefaults(rows,settings)
      gel.rows=rows;gel.manual=true
      gel.trim=$('autoTrim')?.checked??true
      ri=wi=0;visible=true;setDirty(true);zoom=1;refresh()
      if(typeof after==='function')modal.addEventListener('close',after,{once:true})
    },true)
  const svg=$('editview')
  if(b.w!==gel.w||b.h!==gel.h){
    $('trim').innerHTML='<label class="check"><input id="autoTrim" type="checkbox" '+(gel.trim?'checked':'')+'>Trim detected camera margins</label>'
    $('autoTrim').onchange=paint
  }
  function view(){return photoBounds(gel,$('autoTrim')?.checked??true)}
  const href=gel.small.toDataURL()
  function paint(){
    const a=view()
    svg.setAttribute('viewBox',[a.x,a.y,a.w,a.h].join(' '))
    const unit=Math.max(a.w/svg.clientWidth,a.h/svg.clientHeight)
    let markup='<image href="'+href+'" width="'+gel.w+'" height="'+gel.h+'"/>'
    for(const [k,r] of rows.entries()){
      const color=['#B6C6FF','#82F1D1','#FFE2AA','#9DDFFF'][k%4]
      const p=(r.x2-r.x)/(r.n-1)
      // Pair each colour with a dark edge to keep targets visible over
      // light, dark and mixed images without changing the source pixels.
      function outline(tag,shape,width,extra=''){
        return '<'+tag+' class="edge" '+shape+' stroke="#11131d" stroke-width="'+(width+2.5)*unit+'" fill="none" pointer-events="none"/>'+
          '<'+tag+' '+shape+' stroke="'+color+'" stroke-width="'+width*unit+'" '+extra+'/>'
      }
      markup+=outline('path','d="M'+r.x+' '+r.y+'L'+r.x2+' '+r.y2+'" stroke-dasharray="'+4*unit+' '+4*unit+'"',1.5,'fill="none"')
      for(let i=0;i<r.n;i++){
        const [x,y]=center(r,i)
        if(i===0||i===r.n-1){
          const label='Row '+letter(k)+(i?' last':' first')+' well, '+Math.round(x)+', '+Math.round(y)
          markup+=outline('circle','cx="'+x+'" cy="'+y+'" r="'+unit*11+'"',3,
            'class="handle" tabindex="0" role="button" aria-label="'+label+'" data-row="'+k+'" data-end="'+i+'" fill="#131420" fill-opacity=".22"')
        }else markup+=outline('rect','x="'+(x-p*.34)+'" y="'+(y-p*.16)+'" width="'+p*.68+'" height="'+p*.32+'" rx="'+unit*3+'"',1.8,'fill="'+color+'" fill-opacity=".1"')
      }
      const y=r.y-a.y<32*unit?r.y+28*unit:r.y-17*unit
      markup+='<text x="'+r.x+'" y="'+y+'" text-anchor="middle" stroke="#11131d" stroke-width="'+unit*3+'" paint-order="stroke" stroke-linejoin="round" fill="'+color+'" font-weight="bold" font-size="'+14*unit+'">'+letter(k)+'</text>'
    }
    svg.innerHTML=markup
  }
  let drag=null
  svg.onpointerdown=e=>{
    if(!e.target.matches('.handle'))return
    drag={r:rows[+e.target.dataset.row],end:+e.target.dataset.end}
    svg.setPointerCapture(e.pointerId)
  }
  svg.onpointermove=e=>{
    if(!drag)return
    const {r,end}=drag
    moveEnd(r,end,new DOMPoint(e.clientX,e.clientY).matrixTransform(svg.getScreenCTM().inverse()))
  }
  svg.onkeydown=e=>{
    const key=e.key
    if(!e.target.matches('.handle')||!['ArrowLeft','ArrowRight','ArrowUp','ArrowDown'].includes(key))return
    e.preventDefault()
    const {row,end}=e.target.dataset,r=rows[row],step=e.shiftKey?10:1
    const x=+end?r.x2:r.x,y=+end?r.y2:r.y
    moveEnd(r,+end,{x:x+step*((key==='ArrowRight')-(key==='ArrowLeft')),y:y+step*((key==='ArrowDown')-(key==='ArrowUp'))})
    svg.querySelector('.handle[data-row="'+row+'"][data-end="'+end+'"]').focus({preventScroll:true})
  }
  function moveEnd(r,end,pt){
    const a=view()
    const y=clamp(pt.y,a.y,a.y+a.h)
    if(end){r.x2=clamp(pt.x,r.x+a.w*.08,a.x+a.w*.985);r.y2=y}
    else {r.x=clamp(pt.x,a.x+a.w*.015,r.x2-a.w*.08);r.y=y}
    paint()
  }
  svg.onlostpointercapture=()=>drag=null
  if(gel.rows.some(r=>r.analysis))$('trim').insertAdjacentHTML('beforeend','<p class="warning">Moving or changing wells clears ladder calibration and automatic calls. Manual entries stay in their columns.</p>')
  const original=countLabels(gel.rows)
  function countLabels(rows){return rows.reduce((s,r)=>s+r.cells.slice(0,r.n).filter(c=>c.some(Boolean)).length,0)}
  function warn(){
    $('loss').innerHTML=countLabels(rows)<original?'<label class="check"><input type="checkbox" id="confirmLoss">Discard labels from removed wells</label>':''
  }
  function controls(){
    $('rowControls').innerHTML=rows.map((r,k)=>'<div class="row-control">Row '+letter(k)+' <input aria-label="Row '+letter(k)+' well count" type="number" min="2" max="96" required value="'+r.n+'"> wells<button class="plain" aria-label="Remove row '+letter(k)+'" '+(rows.length===1?'disabled':'')+'>'+icon('Trash2')+'</button></div>').join('')+'<button id="addRow" '+(rows.length>=24?'disabled':'')+'>'+icon('Plus')+'Add row</button>'
    $('rowControls').querySelectorAll('.row-control').forEach((el,k)=>{
      const input=el.querySelector('input')
      input.oninput=()=>{
        if(!input.validity.valid)return
        const r=rows[k];r.n=+input.value
        while(r.cells.length<r.n)r.cells.push(blank())
        paint();warn()
      }
      el.querySelector('button').onclick=()=>{rows.splice(k,1);controls()}
    })
    $('addRow').onclick=()=>{newRow();controls()}
    paint();warn()
  }
  if(gel.auto.length){
    $('buttons').insertAdjacentHTML('afterbegin','<button class="plain" id="resetWells">Reset to detected</button>')
    $('resetWells').onclick=()=>{
      const restored=gel.auto.map((r,k)=>{
        const item=emptyRow(r)
        const previous=structuredClone(gel.rows[k])
        if(previous)resetAnalysis(previous)
        if(previous?.bench)item.bench=previous.bench.slice(0,item.n)
        for(let j=0;j<item.n;j++)item.cells[j]=previous?.cells[j]||blank()
        return item
      })
      rows.splice(0,rows.length,...restored)
      controls()
    }
  }
  controls()
}
$('adjust').onclick=adjust
$('straighten').onclick=async()=>{
  const g=gel
  $('straighten').disabled=true
  try {
    await straighten(g,{dialog,decode,record,active:()=>g===gel&&!modal.open,apply:()=>{
      g.rows.forEach(resetAnalysis)
      for(const row of g.rows)for(const item of row.bench||[])item.recheck=true
      setDirty(true);zoom=1
      refresh();gallery()
    }})
  } catch (err){inform(err.message)}
  finally{$('straighten').disabled=false}
}
$('analyze').onclick=()=>analyse(false)
$('reviewRow').onclick=()=>analyse(true)
function analyse(direct){
  const row=gel.rows[ri]
  if(!row)return
  const next=gel.rows[ri+1]
  if(row.x2-row.x<row.n||Math.abs(row.y2-row.y)>(row.x2-row.x)*.25||
    (next&&(next.y<=row.y||next.y2<=row.y2))){
    inform('Check row order and alignment using Straighten and Adjust wells before measuring bands.',7000)
    return
  }
  // A template saved during analysis is available even if the row draft is cancelled.
  modal.addEventListener('close',showGelDefaults,{once:true})
  openAnalysis(gel,ri,{dialog,esc,record,direct,icon,total:gels.length,done:()=>{visible=true;setDirty(true);refresh()}})
}
$('export').onclick=()=>{
  const saveLabel=icon('Download')+(gels.length>1?(DESKTOP?'Save all JPGs':'Download ZIP'):'Save JPG')
  let index=gels.indexOf(gel)
  const total=gels.length
  dialog('Export JPG','<div class="pager"><span id="slideName"></span><button id="prev" class="square plain" aria-label="Previous image">'+icon('ChevronLeft')+'</button><div id="page"></div><button id="next" class="square plain" aria-label="Next image">'+icon('ChevronRight')+'</button></div>'+
    '<div id="preview"><canvas id="slideView"></canvas></div><p>1920 × 1080 pixels · 16∶9 widescreen. Labels are part of the image.'+(total>1?(DESKTOP?' Choose a folder for all '+total+' JPGs. Existing files are kept.':' Download all '+total+' JPGs in one ZIP file.'):'')+'</p>'+
    '<p class="warning" id="exportKey"></p><p class="warning" id="exportError"></p>',saveLabel,async()=>{
      $('exportError').textContent=''
      const buttons=modal.querySelectorAll('button')
      buttons.forEach(b=>b.disabled=true)
      modal.oncancel=e=>e.preventDefault()
      let saved=0
      try{
        const archive=!DESKTOP&&total>1?jpgArchive():null
        const frame=canvas()
        const out=canvas()
        for(const [i,g] of gels.entries()){
          $('accept').textContent='Preparing '+(i+1)+' of '+total+'…'
          const image=await decode(g.file)
          const b=box(g,g.trim)
          const rotated=g.angle?rotateInto(image,canvas(),g.angle,g.bg):image
          cropImage(rotated,g,b,out);image.close?.()
          if(g.angle)rotated.width=1
          preview(g,b,out,frame)
          out.width=1
          if(archive)archive.append(frame,g.name,i)
          else if(!await saveJpg(frame,g.name,i,total))return false
          saved++
        }
        archive?.download()
        if(autosaveOn())setDirty(false)
        inform(plural(total,'JPG')+' exported')
      }catch(e){
        console.warn(e)
        $('exportError').textContent=(DESKTOP&&saved?saved+' of '+total+' saved. ':'')+'Could not save '+(gels[saved]?.name??'the ZIP')+'. '+e.message
        return false
      }finally{
        buttons.forEach(b=>b.disabled=false)
        $('accept').innerHTML=saveLabel
        modal.oncancel=null
        update()
      }
    },true)
  function update(){
    const g=gels[index],b=box(g,g.trim)
    $('slideName').textContent=g.name+(total>1?' · ID '+g.imageId.slice(0,8):'')
    $('page').textContent='Image '+(index+1)+' of '+total
    $('prev').disabled=index===0;$('next').disabled=index===total-1
    $('exportKey').textContent=preview(g,b,cropImage(g.small,g,b,canvas()),$('slideView'))
  }
  $('prev').onclick=()=>{index--;update()}
  $('next').onclick=()=>{index++;update()}
  update()
}
const edits=historyStack((past,future)=>{
  $('history').hidden=!(past||future)
  $('undo').disabled=!past
  $('redo').disabled=!future
})
const state=()=>({gels,index:gels.indexOf(gel),ri,wi}) // Undo keeps references to the original files.
function record(field){edits.record(state(),field)}
$('list').addEventListener('focusout',()=>edits.separate())
function showState(next){
  gels=next.gels
  gel=null
  controls()
  if(!gels.length)return
  const active=gels[next.index]||gels[0]
  active.last=[next.ri,next.wi]
  selectImage(active)
}
function replay(redo){
  if(busy||modal.open)return
  const next=edits.move(state(),redo)
  if(!next)return
  showState(next)
  setDirty(!!gels.length)
  inform(redo?'Redone':'Undone',1300)
}
$('undo').onclick=()=>replay(false)
$('redo').onclick=()=>replay(true)
document.addEventListener('keydown',e=>{
  if(!(e.ctrlKey||e.metaKey)||e.altKey||e.isComposing)return
  const key=e.key.toLowerCase()
  if(key!=='z'&&key!=='y')return
  const redo=key==='y'||e.shiftKey
  if(modal.open){
    if(!$('undoBand')||e.target.matches('input:not([type=checkbox]),textarea'))return
    e.preventDefault();$(redo?'redoBand':'undoBand').click()
  }else{e.preventDefault();replay(redo)}
})
function updateTone(){
  const {brightness=100,contrast=100}=gel
  $('brightness').value=brightness
  $('contrast').value=contrast
  $('brightValue').value=brightness+'%'
  $('contrastValue').value=contrast+'%'
  document.documentElement.style.setProperty('--tone','brightness('+brightness+'%) contrast('+contrast+'%)')
}
$('tone').onclick=()=>{
  $('tonePanel').hidden=!$('tonePanel').hidden
  $('tone').setAttribute('aria-expanded',!$('tonePanel').hidden)
  resize()
}
for(const key of ['brightness','contrast']){
  $(key).oninput=e=>{
    record(e.target)
    gel[key]=+e.target.value
    updateTone();draw()
    setDirty(true)
  }
  $(key).onchange=()=>edits.separate()
}
$('resetTone').onclick=()=>{
  record()
  gel.brightness=gel.contrast=100
  updateTone();draw();setDirty(true)
}
$('batch').onclick=()=>batchDialog(gels,ri,{dialog,esc,strip,record,done:n=>{
  visible=true;setDirty(true);refresh()
  inform('Batch applied to '+plural(n,'image')+'. Check pending wells in Review.',6000)
}})
$('excel').onclick=async()=>{
  $('excel').disabled=true
  try{if(await saveExcel(gels))inform('Excel workbook exported')}
  catch(e){inform('Could not save workbook. '+e.message,8000)}
  finally{$('excel').disabled=!gels.length||busy}
}

let sessionId,revision=0,writing=false
const autosaveOn=()=>$('autosaveEditor').checked
for(const id of ['autosaveHome','autosaveEditor']){
  $(id).checked=false
  $(id).onchange=e=>{
    const enabled=e.target.checked
    $('autosaveHome').checked=$('autosaveEditor').checked=enabled
    if(gels.length)autosave()
    inform(enabled?'Drafts will save in this profile for this session.':'Autosave off. Existing drafts stay in this profile.',4500)
  }
}
function portableState(){
  return {...state(),plans:linkedPlans(gels)}
}
function status(text){
  $('draftStatus').classList.remove('warning')
  $('draftStatus').textContent=text
}
async function autosave(){
  ++revision
  if(!autosaveOn()){
    status(dirty?'Unsaved changes':'Autosave off')
    return
  }
  if(writing)return
  writing=true
  $('draftStatus').classList.remove('warning')
  $('draftStatus').textContent='Saving locally…'
  if(DESKTOP)window.chrome.webview.postMessage('savingDraft')
  try{
    // Coalesce typing and slider events while a larger file write is pending.
    let rev
    do{
      rev=revision
      await writeDraft(sessionId,portableState())
    }while(autosaveOn()&&rev!==revision)
    if(autosaveOn())status('Saved locally')
    if(!gels.length)showRecent()
  }catch{
    $('draftStatus').textContent='Autosave unavailable · Export before closing'
    $('draftStatus').classList.add('warning')
  }finally{
    writing=false
    if(DESKTOP)window.chrome.webview.postMessage('draftFinished')
  }
}
async function showRecent(){
  const area=$('recent')
  try{
    const list=(await recent()).filter(item=>item.count).sort((a,b)=>b.time-a.time)
    area.innerHTML=list.length?'<h2>Resume a session</h2>'+list.map((item,i)=>
      '<div class="recentItem"><button data-resume="'+i+'"><strong>'+esc(item.title)+'</strong><span>'+plural(item.count,'image')+' · '+new Date(item.time).toLocaleString()+'</span></button>'+
      '<button class="plain square" data-forget="'+i+'" aria-label="Forget session '+(i+1)+'" title="Forget session">'+icon('Trash2')+'</button></div>').join(''):''
    area.onclick=e=>{
      const button=e.target.closest('button')
      if(!button||busy||gels.length)return
      if(button.dataset.resume!=null)return resume(list[+button.dataset.resume].id)
      const item=list[+button.dataset.forget]
      dialog('Forget this session?','<p>Remove the local draft for '+esc(item.title)+' and its annotations? Original files and exports stay on disk.</p>','Forget',async()=>{
        try{await forget(item.id);await showRecent()}catch{inform('Could not remove this draft.')}
      })
    }
  }catch{area.textContent='Local recovery unavailable. Export before closing.'}
}
async function hydrate(next){
  for(const [i,g] of next.gels.entries()){
    inform('Restoring image '+(i+1)+' of '+next.gels.length,0)
    g.imageId??=crypto.randomUUID()
    const raw=await decode(g.file,true)
    try{
      g.small=rotateInto(raw,canvas(),g.angle,g.bg)
      if(g.w!==g.small.width||g.h!==g.small.height)throw Error('Image size changed.')
    }finally{raw.close()}
    thumbnail(g)
  }
  bench.restore(next.plans||[])
  const items=[...(next.templates||[])]
  for(const settings of [...(next.plans||[]).map(p=>p.analysisTemplates),...next.gels.map(gelDefaults)]){
    for(const part of Object.values(settings||{}))items.push(part)
  }
  useProjectTemplates(items,!next.gels.length&&!next.plans?.length)
}
async function resume(id){
  if(writing)return inform('Wait for the draft to finish saving.')
  busy=true;controls()
  try{
    const next=await readDraft(id)
    if(!next?.gels.length)throw Error('No images in draft.')
    await hydrate(next)
    edits.reset()
    sessionId=id
    showState(next)
    markChanged(false)
    status(autosaveOn()?'Saved locally':'Autosave off')
    inform('Session restored')
  }catch(e){inform('Could not resume. '+e.message,7000)}
  finally{busy=false;controls()}
}
function projectBusy(value){
  busy=value
  controls()
  $('workspace').inert=$('empty').inert=document.querySelector('header').inert=value
}
$('openProject').onclick=$('switchProject').onclick=()=>{
  if(!busy)$('projectFile').click()
}
$('projectFile').onchange=e=>{
  const file=e.target.files[0]
  e.target.value=''
  if(file)openPortable(file)
}
async function openPortable(file){
  if(busy||document.querySelector('dialog[open]'))return
  if(writing)return inform('Wait for the draft to finish saving.')
  projectBusy(true)
  try{
    inform('Checking project…',0)
    const next=await openProjectFile(file)
    if(next.gels.length&&gels.length&&dirty&&!confirm('Open this project and leave the current edits? Save project first to keep a copy.')){
      inform('Current project kept')
      return
    }
    await hydrate(next)
    if(next.gels.length){
      edits.reset()
      sessionId=crypto.randomUUID()
      showState(next)
      markChanged(false)
      status('Project opened')
      if(autosaveOn())autosave()
      inform('Project opened · '+plural(gels.length,'image'))
    }else{
      $('toast').hidden=true
      projectBusy(false)
      if(next.plans.length)bench.openPlan(next.plans[0])
      else{
        editTemplates(esc,undefined,next.templates[0])
        if(gel)document.querySelector('.libraryDialog').addEventListener('close',showGelDefaults,{once:true})
      }
    }
  }catch(e){inform('Could not open project. '+e.message,8000)}
  finally{projectBusy(false)}
}
$('saveProject').onclick=async()=>{
  if(!gels.length||busy||document.querySelector('dialog[open]'))return
  if(writing)return inform('Wait for the draft to finish saving.')
  projectBusy(true)
  try{
    inform('Preparing project…',0)
    const result=await saveProject(portableState(),gels[0].name.replace(/\.[^.]+$/,''))
    if(result==='saved')markChanged(false)
    if(result!=='cancelled')status(saveMessage(result))
    inform(result==='download'?'Project download started. Check your Downloads folder.':saveMessage(result))
  }catch(e){inform('Could not save project. '+e.message,8000)}
  finally{projectBusy(false)}
}
$('openTemplates').onclick=()=>editTemplates(esc,undefined,null,'combined')
$('openTemplate').onclick=()=>{
  const plans=bench.plans(),items=library()
  if(!plans.length&&!items.length)return $('projectFile').click()
  const section=(title,list,kind,detail)=>list.length?'<h3>'+title+'</h3>'+list.map((t,i)=>
    '<button data-'+kind+'="'+i+'"><span><strong>'+esc(t.title)+'</strong><small>'+esc(detail(t))+'</small></span>'+icon('ChevronRight')+'</button>').join(''):''
  dialog('Open template','<div id="templatePicker"><button id="browseTemplate">'+icon('FolderOpen')+'Open .gelmark file</button>'+
    section('Plate & gel plans',plans,'plan',p=>p.code+' · '+p.date)+
    section('Analysis templates',items,'template',t=>[t.ladder&&'Ladder',t.ruleset&&'Genotype rules'].filter(Boolean).join(' + '))+'</div>','Cancel')
  $('templatePicker').onclick=e=>{
    const button=e.target.closest('button')
    if(!button)return
    if(button.dataset.plan!=null)modal.addEventListener('close',()=>bench.openPlan(plans[button.dataset.plan]),{once:true})
    close()
    if(button.id==='browseTemplate')$('projectFile').click()
    else if(button.dataset.template!=null)editTemplates(esc,undefined,items[button.dataset.template])
  }
}
const bench=benchPlanner({dialog,esc,addFiles,autosaveOn,active:()=>gel,images:()=>gels,selectImage,busy:()=>busy,inform,
  adjust:(p,number,queue)=>adjust(()=>bench.match(gel,p,false,number,queue)),
  apply:(g,p,slots)=>{
    record()
    // A plan prefills an untouched image. Rematching must respect manual choices too.
    if(gelDefaults(g)===undefined)setGelDefaults(g.rows,p.analysisTemplates||null)
    g.planCode=p.code
    g.gelNumber=slots[0].gelNumber||1
    g.seriesSize=1+(p.extraGels?.length||0)
    let j=0
    for(const [k,row] of g.rows.entries()){
      row.bench=[]
      for(let i=0;i<row.n;i++){
        const slot=slots[j++]
        row.cells[i][0]=slot.id
        row.bench.push({...slot,actual:name(k,i),title:p.title,code:p.code,date:p.date})
      }
    }
    visible=true;setDirty(true);refresh()
    $('viewNote').textContent='Matched · '+p.code+' · Choose this gel’s ladder and rules above the rows'
  }
})
if(!DESKTOP){
  setupBrowser(addFiles)
  document.querySelector('.startLinks').prepend($('trySample'))
}
controls()
showRecent()
document.fonts.ready.then(resize)
