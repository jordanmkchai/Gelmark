import {rotateInto} from './geometry.js'
import {straighten,thumbnail} from './straighten.js'
import {openAnalysis,resetAnalysis} from './genotypes.js'
import {Upload,RotateCw,ChartNoAxesColumn,Download,CircleHelp,Image as Picture,Images,CalendarDays,Eye,EyeOff,Minus,Plus,Maximize,Minimize,SlidersHorizontal,ClipboardPaste,LockKeyhole,X,ScanLine,Trash2,Check,ChevronLeft,ChevronRight,createElement} from 'lucide'
import {clamp,letter,name,count,center,box,photoBounds,labelUnit,layout,cropImage,preview} from './layout.js'
import {saveJpg} from './jpeg.js'
const icons={Upload,RotateCw,ChartNoAxesColumn,Download,CircleHelp,Image:Picture,Images,CalendarDays,Eye,EyeOff,Minus,Plus,Maximize,Minimize,SlidersHorizontal,ClipboardPaste,LockKeyhole,X,ScanLine,Trash2,Check,ChevronLeft,ChevronRight}
const $=id=>document.getElementById(id)
const icon=n=>{const el=createElement(icons[n]);el.setAttribute('class','ico');el.setAttribute('aria-hidden','true');return el.outerHTML}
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
  const g={name:file.name,file,small:corrected,w:corrected.width,h:corrected.height,angle,autoAngle:angle,bg,light,rows:rows.map(emptyRow),crop,auto:rows,trim:true,date:'',manual:false}
  g.detectedFrame={w:g.w,h:g.h,crop}
  thumbnail(g)
  return g
}
function controls(){
  $('upload').disabled=$('browse').disabled=busy
  $('export').disabled=busy||!gels.length
  $('workspace').hidden=!gels.length
  $('empty').hidden=!!gels.length
  $('upload').hidden=$('export').hidden=!gels.length
  $('divider').hidden=!gels.length
}
async function addFiles(input){
  const files=Array.from(input)
  if(!files.length||busy||$('modal').open)return
  busy=true;controls()
  const failed=[]
  let added=0
  try{
    for(let i=0;i<files.length;i++){
      inform('Opening image '+(i+1)+' of '+files.length+' · Detecting wells',0)
      try{
        const next=await load(files[i])
        gels.push(next)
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
    $('toast').hidden=true
  }
  if(failed.length){
    const details=failed.map(f=>'<p>'+esc(f)+'</p>').join('')
    if(!$('modal').open)dialog('Could not open '+plural(failed.length,'image'),details,'Close')
    else inform(failed.join(' · '),10000)
  }else if(added&&!gel.rows.length&&!$('modal').open)adjust()
  else if(added)inform(plural(added,'image')+' added. Check alignment with Adjust wells.')
}
function pick(){
  if(busy||$('modal').open)return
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
  if(e.ctrlKey&&e.key.toLowerCase()==='s'&&!$('modal').open){e.preventDefault();$('export').click()}
})
window.ondragover=e=>{e.preventDefault();if(!busy&&!$('modal').open)$('drop').hidden=false}
window.ondragleave=e=>{if(!e.relatedTarget)$('drop').hidden=true}
window.ondrop=e=>{e.preventDefault();$('drop').hidden=true;addFiles(e.dataTransfer.files)}
window.addEventListener('paste',e=>{if(e.clipboardData.files.length&&!$('modal').open){e.preventDefault();addFiles(e.clipboardData.files)}})
function setDirty(value){
  if(dirty===value)return
  dirty=value
  if(DESKTOP)window.chrome.webview.postMessage(value?'dirty':'clean')
}
if(!DESKTOP)window.addEventListener('beforeunload',e=>{if(dirty){e.preventDefault();e.returnValue=''}})

function gallery(){
  $('total').textContent=gels.length
  $('gallery').innerHTML=gels.map((g,i)=>'<div class="thumb '+(g===gel?'active':'')+'"><button class="tile" data-index="'+i+'" title="'+esc(g.name)+'"><img alt="'+esc(g.name)+'" src="'+g.thumb+'"><span class="index">'+(i+1)+'</span></button>'+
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
      const [removed]=gels.splice(i,1)
      if(!gels.length){
        gel=null;setDirty(false);controls()
        $('gallery').replaceChildren();$('list').replaceChildren();$('overlay').replaceChildren()
        $('photo').width=1;$('filename').textContent=''
        return
      }
      if(removed===gel)selectImage(gels[Math.min(i,gels.length-1)])
      else gallery()
    })
  }
}
function selectImage(g){
  if(!g)return
  if(gel){gel.last=[ri,wi]}
  gel=g;[ri,wi]=g.last||[0,0];zoom=1;visible=true
  $('filename').textContent=g.name;$('filename').title=g.name
  refresh();gallery();resize()
  revealHorizontal($('gallery'),document.querySelector('.thumb.active'))
}
function revealHorizontal(strip,item){
  if(!item)return
  const outer=strip.getBoundingClientRect(),inner=item.getBoundingClientRect()
  if(inner.left<outer.left)strip.scrollLeft-=outer.left-inner.left+4
  else if(inner.right>outer.right)strip.scrollLeft+=inner.right-outer.right+4
}
function refresh(){
  const b=box(gel,gel.trim)
  cropImage(gel.small,gel,b,$('photo'))
  $('straighten').innerHTML=icon('RotateCw')+'<span>Straighten</span>'+(gel.angle?' '+gel.angle+'°':'')
  $('found').innerHTML=icon('ScanLine')+(gel.rows.length?plural(count(gel),'well')+(gel.manual?'':' detected')+'<b></b><span>'+plural(gel.rows.length,'row')+'</span>':'No wells detected')
  $('date').innerHTML=icon('CalendarDays')+'<span>'+(gel.date||'Add date')+'</span>'
  $('date').title=gel.date?'Change or remove date':'Add date'
  $('date').setAttribute('aria-label',$('date').title)
  $('labels').innerHTML=icon(visible?'Eye':'EyeOff')
  $('labels').setAttribute('aria-pressed',visible)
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
  if(e.key==='Escape'&&!$('modal').open&&document.body.classList.contains('expanded'))$('expand').click()
})
$('labels').onclick=()=>{visible=!visible;$('labels').innerHTML=icon(visible?'Eye':'EyeOff');$('labels').setAttribute('aria-pressed',visible);draw()}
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
      if(visible&&ri===k&&i===wi)under+='<rect x="'+(x-p*.485)+'" y="'+t+'" width="'+p*.97+'" height="'+h+'" rx="'+u*.12+'" fill="#8177ff" fill-opacity=".17" stroke="#9b94ff" stroke-width="1.6" vector-effect="non-scaling-stroke"/>'
      targets+='<rect data-row="'+k+'" data-well="'+i+'" x="'+(x-p*.49)+'" y="'+t+'" width="'+p*.98+'" height="'+h+'" fill="transparent"><title>'+name(k,i)+'</title></rect>'
    }
    if(visible&&r.x-b.x>p*.85){
      const x=r.x-b.x-.87*p,y=r.y-b.y
      under+='<text x="'+x+'" y="'+y+'" fill="'+(gel.light?'#515662':'#BCC0CC')+'" font-size="'+u*.24+'" font-weight="600">'+letter(k)+'</text>'
    }
  })
  if(visible)for(const {cx,cy,size,value,color,id} of layout(gel,b)){
    text+='<text data-label="'+id+'" x="'+cx+'" y="'+cy+'" fill="'+color+'" font-size="'+size+'" font-family="Arial,sans-serif" font-weight="bold">'+esc(value)+'</text>'
  }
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
  $('analyze').innerHTML=icon('ChartNoAxesColumn')+'Ladders &amp; genotypes'+(row?.analysis?.ladders.length?' · '+row.analysis.ladders.length+' set':'')
  $('tabs').hidden=!row
  $('tabs').innerHTML=gel.rows.map((r,k)=>'<button data-tab="'+k+'" class="'+(ri===k?'sel':'')+'" aria-pressed="'+(ri===k)+'">Row '+letter(k)+' <small>'+r.n+'</small></button>').join('')
  revealHorizontal($('tabs'),$('tabs').querySelector('.sel'))
  $('list').innerHTML=row?row.cells.slice(0,row.n).map((c,i)=>
    '<div class="cells entry '+(row.analysis?.ladders.some(l=>l.i===i)?'ladder ':'')+(row.autoCalls?.[i]?'called ':'')+(wi===i?'sel':'')+'" data-i="'+i+'"><span class="num">'+name(ri,i)+'</span>'+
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
  setDirty(true)
  visible=true;$('labels').innerHTML=icon('Eye');$('labels').setAttribute('aria-pressed',true)
  progress();draw()
}
$('list').oninput=e=>{
  const i=selectInput(e)
  const r=gel.rows[ri]
  const col=+e.target.dataset.col
  r.cells[i][col]=e.target.value
  if(col&&r.autoCalls){delete r.autoCalls[i];e.target.parentElement.classList.remove('called')}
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
  '<p><strong>1. Add your images.</strong> Drop PNG, JPEG, WebP or TIFF files onto the page. TIFF files use the first page.</p>'+
  '<p><strong>2. Check the wells.</strong> Detection works best on horizontal rows with evenly spaced, visible slots. Use Adjust wells to change a row, correct the count, or restore trimmed camera margins.</p>'+
  '<p><strong>3. Add labels.</strong> Click a lane or a field. The sample ID appears above the well and the genotype below it. Leave any field blank. Press Tab to switch fields or Enter to move down. Paste two spreadsheet columns for faster entry.</p>'+
  '<p><strong>4. Check genotypes.</strong> Select a row and open Ladders &amp; genotypes. Verify ladder sizes to match bands by size. Optionally enter a label for No band detected. Check the suggestions against the image before applying them. Repeat for each row.</p>'+
  '<p><strong>5. Export.</strong> Add a date if needed. Export JPG saves each gel and its labels as a 1920 × 1080 image. Selection outlines and row letters stay in the editor.</p>'+
  '<p>Files stay on your device. Export before closing to keep your work.</p>','Got it')

function adjust(){
  const b=gel.crop
  const rows=structuredClone(gel.rows)
  function newRow(){
    const n=rows.at(-1)?.n||15
    const y=b.y+b.h*(rows.length?Math.min(.91,(rows.at(-1).y-b.y)/b.h+.38):.16)
    rows.push(emptyRow({n,x:b.x+.09*b.w,y,x2:b.x+b.w*.91,y2:y}))
  }
  if(!rows.length)newRow()
  dialog('Adjust wells','<p>Drag the circles to the first and last well in each row. Set the count including blank wells.</p>'+
    '<svg id="editview"></svg><div id="rowControls" class="inline"></div><div id="trim"></div><p class="warning" id="loss"></p>','Save changes',()=>{
      if(!rows.length)return false
      if([...$('rowControls').querySelectorAll('input')].some(el=>!el.reportValidity()))return false
      if($('loss').textContent&&!$('confirmLoss')?.checked)return false
      const changed=rows.length!==gel.rows.length||rows.some((r,k)=>['x','y','x2','y2','n'].some(key=>r[key]!==gel.rows[k][key]))
      if(changed)rows.forEach(resetAnalysis)
      for(const r of rows)r.cells=r.cells.slice(0,r.n)
      gel.rows=rows;gel.manual=true
      gel.trim=$('autoTrim')?.checked??true
      ri=wi=0;visible=true;setDirty(true);zoom=1;refresh()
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
      const color=['#afa8ff','#60ead5','#ffbd79','#80c6ff'][k%4]
      const p=(r.x2-r.x)/(r.n-1)
      markup+='<path d="M'+r.x+' '+r.y+'L'+r.x2+' '+r.y2+'" stroke="'+color+'" stroke-width="'+unit+'" stroke-dasharray="'+4*unit+' '+4*unit+'"/>'
      for(let i=0;i<r.n;i++){
        const [x,y]=center(r,i)
        if(i===0||i===r.n-1){
          markup+='<circle class="handle" data-row="'+k+'" data-end="'+i+'" cx="'+x+'" cy="'+y+'" r="'+unit*11+'" stroke="'+color+'" stroke-width="'+unit*3+'" fill="#151432" fill-opacity=".3"/>'
        }else markup+='<rect x="'+(x-p*.34)+'" y="'+(y-p*.16)+'" width="'+p*.68+'" height="'+p*.32+'" rx="'+unit*3+'" fill="'+color+'" fill-opacity=".1" stroke="'+color+'" stroke-width="'+unit*1.6+'"/>'
      }
      markup+='<text x="'+r.x+'" y="'+(r.y-17*unit)+'" text-anchor="middle" fill="'+color+'" font-weight="bold" font-size="'+14*unit+'">'+letter(k)+'</text>'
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
    const a=view()
    const pt=new DOMPoint(e.clientX,e.clientY).matrixTransform(svg.getScreenCTM().inverse())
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
    await straighten(g,{dialog,decode,active:()=>g===gel&&!modal.open,apply:()=>{
      g.rows.forEach(resetAnalysis)
      setDirty(true);zoom=1
      refresh();gallery()
    }})
  } catch (err){inform(err.message)}
  finally{$('straighten').disabled=false}
}
$('analyze').onclick=()=>{
  const row=gel.rows[ri]
  if(!row)return
  const next=gel.rows[ri+1]
  if(row.x2-row.x<row.n||Math.abs(row.y2-row.y)>(row.x2-row.x)*.25||
    (next&&(next.y<=row.y||next.y2<=row.y2))){
    inform('Check row order and alignment using Straighten and Adjust wells before measuring bands.',7000)
    return
  }
  openAnalysis(gel,ri,{dialog,esc,done:()=>{visible=true;setDirty(true);refresh()}})
}
$('export').onclick=()=>{
  const saveLabel=icon('Download')+(gels.length>1?'Save all JPGs':'Save JPG')
  let index=gels.indexOf(gel)
  const total=gels.length
  dialog('Export JPG','<div class="pager"><span id="slideName"></span><button id="prev" class="square plain" aria-label="Previous image">'+icon('ChevronLeft')+'</button><div id="page"></div><button id="next" class="square plain" aria-label="Next image">'+icon('ChevronRight')+'</button></div>'+
    '<div id="preview"><canvas id="slideView"></canvas></div><p>1920 × 1080 pixels · 16∶9 widescreen. Labels are part of the image.'+(total>1?' Choose a folder for all '+total+' JPGs. Existing files are kept.':'')+'</p>'+
    '<p class="warning" id="exportError"></p>',saveLabel,async()=>{
      $('exportError').textContent=''
      const buttons=modal.querySelectorAll('button')
      buttons.forEach(b=>b.disabled=true)
      modal.oncancel=e=>e.preventDefault()
      let saved=0
      try{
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
          if(!await saveJpg(frame,g.name,i,total))return false
          saved++
        }
        setDirty(false)
        inform(plural(total,'JPG')+' exported')
      }catch(e){
        console.warn(e)
        $('exportError').textContent=(saved?saved+' of '+total+' saved. ':'')+'Could not save '+gels[saved].name+'. '+e.message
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
    $('slideName').textContent=g.name
    $('page').textContent='Image '+(index+1)+' of '+total
    $('prev').disabled=index===0;$('next').disabled=index===total-1
    preview(g,b,cropImage(g.small,g,b,canvas()),$('slideView'))
  }
  $('prev').onclick=()=>{index--;update()}
  $('next').onclick=()=>{index++;update()}
  update()
}
controls()
document.fonts.ready.then(resize)
