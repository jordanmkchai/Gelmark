import {detect} from './detect.js'
import {estimateTilt,rotationSize,rotateInto,changeFrame} from './geometry.js'
function scan(pixels){
  const w=pixels.width,h=pixels.height
  const tilt=estimateTilt(pixels)
  const corners=[0,w-1,w*(h-1),w*h-1].map(i=>pixels.data[i*4+1]).sort((a,b)=>a-b)
  const bg='rgb('+Array(3).fill(corners[1]).join(',')+')'
  let rough=Math.abs(tilt)>3.4?-tilt:0
  function find(angle){
    if(!angle)return detect(pixels)
    const src=new OffscreenCanvas(w,h)
    src.getContext('2d').putImageData(pixels,0,0)
    const out=rotateInto(src,new OffscreenCanvas(1,1),angle,bg)
    return detect(out.getContext('2d').getImageData(0,0,out.width,out.height))
  }
  let result=find(rough)
  if(rough&&!result.rows.length){rough=0;result=find(0)}
  const lines=result.rows.filter(r=>r.n>=4&&(r.x2-r.x)>result.crop.w*.38)
  const angles=lines.map(r=>Math.atan2(r.y2-r.y,r.x2-r.x)*180/Math.PI)
  const correction=angles.reduce((a,b)=>a+b,0)/angles.length
  const valid=angles.length&&angles.every(a=>Math.abs(a-correction)<1.2)&&Math.abs(correction)<5.5
  const angle=valid?Math.round((rough-correction)*10)/10:0
  const final=Math.abs(angle)<.3?0:angle
  if(!valid&&rough){rough=0;result=find(0)}
  if(final!==rough){
    const [ow,oh]=rotationSize(w,h,rough),[tw,th]=rotationSize(w,h,final)
    const frame=changeFrame({w:ow,h:oh,crop:result.crop},{w:tw,h:th},final-rough)
    result.crop=frame.crop
    result.rows=result.rows.map(frame.row)
  }
  return {...result,angle:final,bg}
}
onmessage=e=>postMessage(scan(e.data))
