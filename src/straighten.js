import {rotateInto,changeFrame} from './geometry.js'
const canvas=()=>document.createElement('canvas')
export function thumbnail(g){
  const {crop,small}=g
  const thumb=canvas()
  const ratio=Math.min(240/crop.w,160/crop.h)
  thumb.width=Math.max(1,Math.round(crop.w*ratio));thumb.height=Math.max(1,Math.round(crop.h*ratio))
  thumb.getContext('2d').drawImage(small,crop.x,crop.y,crop.w,crop.h,0,0,thumb.width,thumb.height)
  g.thumb=thumb.toDataURL('image/jpeg',.88)
}
export async function straighten(g,{dialog,decode,record,active,apply}){
  const original=await decode(g.file,true)
  if(!active()){original.close();return}
  const calibrated=g.rows.some(r=>r.analysis)
  const $=id=>document.getElementById(id)
  dialog('Straighten gel',
    '<p>Align the wells with the horizontal guides. The original image stays unchanged.</p>'+
    '<div id="anglePreview"><canvas id="turned"></canvas></div>'+
    '<div class="angle-line"><button id="original">Original</button><input aria-label="Rotation" type="range" id="angleRange" min="-25" max="25" step="0.1" value="'+g.angle+'">'+
    '<input type="number" id="degrees" aria-label="Rotation in degrees" min="-25" max="25" step="0.1" required value="'+g.angle+'">°'+
    '<button id="autoAngle">Auto · '+g.autoAngle+'°</button></div>'+
    (calibrated?'<p class="warning">Changing the angle clears ladder calibration and automatic calls. Manually entered labels stay in place.</p>':''),
    'Apply rotation',()=>{
      if(!$('degrees').reportValidity())return false
      const angle=+$('degrees').value
      if(angle===g.angle)return
      const small=rotateInto(original,canvas(),angle,g.bg)
      const dims={w:small.width,h:small.height}
      const frame=changeFrame(g,dims,angle-g.angle)
      // Reproject the first crop to avoid growing the margins on every edit.
      const crop=changeFrame(g.detectedFrame,dims,angle-g.autoAngle).crop
      const rows=g.rows.map(frame.row)
      if(rows.some(r=>r.x2<=r.x)){
        $('degrees').setCustomValidity('Choose an angle that keeps the first well to the left of the last well.')
        $('degrees').reportValidity()
        return false
      }
      record()
      Object.assign(g,{angle,small,...dims,crop,rows,auto:g.auto.map(frame.row)})
      // Clear analysis on the transformed rows, which now own the labels.
      thumbnail(g)
      apply()
    },true)
  function update(n){
    $('degrees').setCustomValidity('')
    $('angleRange').value=n
    rotateInto(original,$('turned'),+$('angleRange').value,g.bg)
  }
  $('degrees').oninput=e=>update(+e.target.value)
  const sync=v=>{ $('degrees').value=v;update(v) }
  $('angleRange').oninput=e=>sync(e.target.value)
  $('original').onclick=()=>sync(0)
  $('autoAngle').onclick=()=>sync(g.autoAngle)
  update(g.angle)
  $('modal').addEventListener('close',()=>original.close(),{once:true})
}
