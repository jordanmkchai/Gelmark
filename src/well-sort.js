// Copyright (c) 2026 Jordan Chai
import {layouts,mapPlan,slotKey} from './bench.js'

function exchange(values,a,b){
  const next={...values}
  for(const [to,from] of [[a,b],[b,a]]){
    if(Object.hasOwn(values,from))next[to]=values[from]
    else delete next[to]
  }
  return next
}

// Swap contents, never the printed addresses. Keep the original objects for
// undo. The planner ends the undo chain when other plan data changes.
export function swapWells(plan,plate,index,a,b){
  if(a===b)return
  const accepted=plan.repeatOK
  const previous=plan.samples
  const gel=layouts(plan)[index]
  const {roles,direct}=gel,links=plan.links
  if(plate){
    if((previous[a]||'')===(previous[b]||''))return
    plan.samples=exchange(previous,a,b)
  }else{
    const linked=plan.mode==='both'
    const before=linked?mapPlan(plan).byGel[index]:null
    const left=before?.find(l=>l.well===a),right=before?.find(l=>l.well===b)
    const roleChange=roles[a]!==roles[b]
    if(!roleChange&&(!linked?(direct[a]||'')===(direct[b]||''):left.from===right.from))return
    // A reservation moves with its role. Preserve the other mode's hidden
    // IDs and links when a saved plan switches between gel and plate views.
    if(!linked||roleChange)gel.direct=exchange(direct,a,b)
    if(roleChange)gel.roles=exchange(roles,a,b)
    const key=w=>slotKey(index+1,w)
    if(linked){
      const next={...links}
      delete next[key(a)]
      delete next[key(b)]
      // Moving a reservation changes how automatic assignment counts sample
      // lanes. Pin affected sources so no third lane changes silently.
      const after=mapPlan({...plan,links:next}).byGel[index]
      for(const [i,lane] of after.entries()){
        if(lane.role!=='sample')continue
        const wanted=lane.well===a?right:lane.well===b?left:before[i]
        if(lane.from!==wanted.from)next[key(lane.well)]=wanted.from
      }
      plan.links=next
    }else if(roleChange&&links)plan.links=exchange(links,key(a),key(b))
  }
  return ()=>{
    plan.samples=previous
    Object.assign(gel,{roles,direct})
    plan.links=links
    plan.repeatOK=accepted
  }
}

// Pointer capture keeps mouse, pen and touch on the same path. A tap on
// each address also works with a keyboard or a screen reader.
export function bindWellMoves(modal,swap){
  const controller=new AbortController(),signal=controller.signal
  let pick=null,drag=null,frame=0,over=null
  const cell=el=>el?.closest('[data-place]')
  const handle=el=>el.querySelector('[data-move]')
  function highlight(next){
    if(over===next)return
    over?.classList.remove('dropHere')
    over=next
    over?.classList.add('dropHere')
  }
  function cancel(){
    cancelAnimationFrame(frame)
    if(pick)handle(pick).setAttribute('aria-pressed','false')
    drag?.chip?.remove()
    pick=null;drag=null;highlight(null)
    modal.classList.remove('movingWell')
  }
  function select(source){
    cancel()
    pick=source
    handle(pick).setAttribute('aria-pressed','true')
  }
  function drop(dest){
    const source=pick
    cancel()
    if(!source||!dest||source===dest||source.parentElement!==dest.parentElement)return
    const grid=source.parentElement,to=dest.dataset.place
    swap(grid.id==='plateGrid',source.dataset.place,to)
    grid.querySelector('[data-move="'+to+'"]')?.focus({preventScroll:true})
  }
  function aim(){
    const target=cell(document.elementFromPoint(drag.x,drag.y))
    highlight(target&&target!==pick&&target.parentElement===pick.parentElement?target:null)
  }
  function scroll(){
    const grid=pick.parentElement,area=modal.querySelector('#content')
    const box=grid.getBoundingClientRect(),view=area.getBoundingClientRect()
    const {x,y}=drag
    const speed=(p,start,end)=>p<start+26?-10:p>end-26?10:0
    if(x>=box.left-24&&x<=box.right+24&&y>=view.top-20&&y<=view.bottom+20){
      const dx=speed(x,box.left,box.right)
      const dy=speed(y,Math.max(box.top,view.top),Math.min(box.bottom,view.bottom))
      const prior=grid.scrollTop
      if(dx)grid.scrollLeft+=dx
      if(dy)grid.scrollTop+=dy
      if(dy&&grid.scrollTop===prior)area.scrollTop+=speed(y,view.top,view.bottom)
      if(dx||dy)aim()
    }
    frame=requestAnimationFrame(scroll)
  }
  function move(e){
    if(!drag||e.pointerId!==drag.id)return
    drag.x=e.clientX;drag.y=e.clientY
    if(!drag.chip){
      if(Math.hypot(drag.x-drag.startX,drag.y-drag.startY)<5)return
      const source=drag.source
      if(pick)handle(pick).setAttribute('aria-pressed','false')
      pick=source
      handle(pick).setAttribute('aria-pressed','true')
      drag.chip=document.createElement('div')
      drag.chip.className='dragWell'
      drag.chip.setAttribute('aria-hidden','true')
      drag.chip.textContent=pick.dataset.place+'  '+(pick.querySelector('input')?.value||pick.querySelector('output')?.textContent||pick.querySelector('input')?.placeholder||'')
      modal.append(drag.chip)
      modal.classList.add('movingWell')
      frame=requestAnimationFrame(scroll)
    }
    const {chip,x,y}=drag
    chip.style.left=Math.max(4,Math.min(x+12,innerWidth-chip.offsetWidth-4))+'px'
    chip.style.top=Math.max(4,y-chip.offsetHeight-10)+'px'
    aim()
  }
  modal.addEventListener('pointerdown',e=>{
    const button=e.target.closest('[data-move]')
    if(!button||!e.isPrimary||e.button!==0||drag)return
    button.setPointerCapture(e.pointerId)
    drag={id:e.pointerId,source:cell(button),startX:e.clientX,startY:e.clientY}
  },{signal})
  modal.addEventListener('pointermove',move,{signal})
  modal.addEventListener('pointerup',e=>{
    if(!drag||drag.id!==e.pointerId)return
    const {source,chip}=drag
    if(chip){move(e);drop(over)}
    else{
      drag=null
      if(pick&&pick.parentElement===source.parentElement)drop(source)
      else select(source)
    }
  },{signal})
  modal.addEventListener('click',e=>{
    if(e.detail!==0||!e.target.closest('[data-move]'))return
    const source=cell(e.target)
    if(pick&&pick.parentElement===source.parentElement)drop(source)
    else select(source)
  },{signal})
  for(const type of ['pointercancel','lostpointercapture'])modal.addEventListener(type,e=>{
    if(drag?.id===e.pointerId)cancel()
  },{signal})
  modal.addEventListener('keydown',e=>{
    if(e.key==='Escape'&&(drag||pick)){e.preventDefault();cancel()}
  },{signal})
  window.addEventListener('blur',cancel,{signal})
  modal.addEventListener('close',()=>{cancel();controller.abort()},{once:true})
  return cancel
}
