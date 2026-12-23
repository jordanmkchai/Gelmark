const rad=Math.PI/180
export function rotationSize(w,h,angle){
  const c=Math.abs(Math.cos(angle*rad)),s=Math.abs(Math.sin(angle*rad))
  return [Math.ceil(w*c+h*s),Math.ceil(w*s+h*c)]
}
export function rotateInto(src,out,angle,bg){
  const [w,h]=rotationSize(src.width,src.height,angle)
  out.width=w;out.height=h
  const c=out.getContext('2d',{willReadFrequently:true})
  c.fillStyle=bg;c.fillRect(0,0,w,h)
  c.translate(w/2,h/2);c.rotate(angle*rad)
  c.drawImage(src,-src.width/2,-src.height/2)
  c.resetTransform()
  return out
}
export function changeFrame(from,to,delta){
  const c=Math.cos(delta*rad),s=Math.sin(delta*rad)
  const point=(x,y)=>[to.w/2+c*(x-from.w/2)-s*(y-from.h/2),to.h/2+s*(x-from.w/2)+c*(y-from.h/2)]
  const row=r=>{
    const [x,y]=point(r.x,r.y),[x2,y2]=point(r.x2,r.y2)
    return {...r,x,y,x2,y2}
  }
  const b=from.crop
  let crop={x:0,y:0,w:to.w,h:to.h}
  if(b.w!==from.w||b.h!==from.h){
    const pts=[point(b.x,b.y),point(b.x+b.w,b.y),point(b.x,b.y+b.h),point(b.x+b.w,b.y+b.h)]
    const xs=pts.map(t=>t[0]),ys=pts.map(t=>t[1])
    const x=Math.max(0,Math.floor(Math.min(...xs))),y=Math.max(0,Math.floor(Math.min(...ys)))
    crop={x,y,w:Math.min(to.w,Math.ceil(Math.max(...xs)))-x,h:Math.min(to.h,Math.ceil(Math.max(...ys)))-y}
  }
  return {row,crop}
}

// Project vertical edges onto candidate horizontal axes, favouring edges
// that align across many columns. Use the detected well rows for refinement.
export function estimateTilt({data,width:w,height:h}){
  const points=[]
  const step=Math.max(2,Math.ceil(w/340))
  for(let y=2;y<h-2;y+=2) for(let x=2;x<w-2;x+=step){
    const i=4*(w*y+x)+1
    const gy=data[i+w*8]-data[i-w*8]
    const gx=data[i+8]-data[i-8]
    if(Math.abs(gy)<5||Math.abs(gy)<Math.abs(gx))continue
    points.push(x-w/2,y,Math.sign(gy)*Math.min(25,Math.abs(gy)))
  }
  if(points.length<150)return 0
  const line=new Float32Array(h+w+6)
  const score=angle=>{
    line.fill(0)
    const slope=Math.tan(angle*rad)
    for(let j=0;j<points.length;j+=3){
      const k=points[j+1]-points[j]*slope+w*.5
      const idx=k|0,v=points[j+2]
      line[idx]+=(idx+1-k)*v
      line[idx+1]+=(k-idx)*v
    }
    let total=0
    for(let i=1;i<line.length-1;i++) total+=(line[i-1]+line[i]+line[i+1])**2
    return total
  }
  let best=0,max=0,average=0
  for(let i=-40;i<=40;i++){
    const s=score(i/2)
    if(s>max){best=i/2;max=s}
    average+=s/81
  }
  if(max<average*1.65)return 0
  const around=best
  for(let i=-5;i<=5;i++){
    const s=score(around+i*.1)
    if(s>max){best=around+i*.1;max=s}
  }
  return best
}
