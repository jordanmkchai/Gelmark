// Work on a bounded-resolution copy. All returned coordinates refer to that copy.
const clamp = (n, a, b) => Math.min(b, Math.max(a, n))
const median = a => a.sort((x,y)=>x-y)[a.length >> 1]

function frame(gray, w, h) {
  // Trim large uniform camera margins only if we see a broad gel rectangle.
  const full = {x:0,y:0,w,h}
  const corners=[]
  for (let y of [0,h-1]) for(let x of [0,w-1]) {
    for (let i=0;i<10;i++) corners.push(gray[Math.abs(y-i)*w+Math.abs(x-i)])
  }
  const bg=median(corners)
  const threshold=Math.max(6, 5*median(corners.map(c=>Math.abs(c-bg))))
  const xs=new Uint32Array(w), ys=new Uint32Array(h)
  for(let i=0;i<gray.length;i++) if(Math.abs(gray[i]-bg)>threshold) {
    xs[i%w]++; ys[Math.floor(i/w)]++
  }
  function range(hist,cut) {
    let a=hist.findIndex(v=>v>cut), b=hist.findLastIndex(v=>v>cut)
    return [a,b+1]
  }
  let [l,r]=range(xs,h*.06), [t,b]=range(ys,w*.1)
  if (r-l<w*.4 || b-t<h*.16 || b-t<(r-l)*.15) return full
  let coverage=0
  for(let j=t;j<b;j++) if(ys[j]>(r-l)*.55) coverage++
  if(coverage < (b-t)*.65) return full
  const pad=Math.ceil((r-l)*.025)
  l=Math.max(0,l-pad); r=Math.min(w,r+pad)
  t=Math.max(0,t-pad); b=Math.min(h,b+pad)
  if((r-l)*(b-t)>.89*w*h) return full
  return {x:l,y:t,w:r-l,h:b-t}
}

export function detect({data,width:w,height:h}) {
  const gray=new Uint8Array(w*h)
  const stride=w+1
  const integral=new Float64Array(stride*(h+1))
  for(let y=0,i=0;y<h;y++) {
    let sum=0
    for(let x=0;x<w;x++,i++) {
      const j=i*4
      sum+=gray[i]=Math.round((data[j]+2*data[j+1]+data[j+2])/4)
      const k=(y+1)*stride+x+1
      integral[k]=integral[k-stride]+sum
    }
  }
  const crop=frame(gray,w,h)
  function mean(x,y,a,b) {
    const x1=clamp(x-a,0,w), x2=clamp(x+a+1,0,w)
    const y1=clamp(y-b,0,h), y2=clamp(y+b+1,0,h)
    const u=y1*stride,v=y2*stride
    return (integral[v+x2]-integral[v+x1]-integral[u+x2]+integral[u+x1])/((x2-x1)*(y2-y1)||1)
  }
  const sign=mean(w>>1,h>>1,w>>1,h>>1)>135 ? -1 : 1
  // A well is a short horizontal slot, contrasted against both the local
  // background and the gaps on either side. Saturation keeps a single
  // high-contrast artifact from outweighing a row of faint, empty wells.
  function broad(x,y,p) {
    const a=Math.round(.206*p), b=Math.round(.061*p), gap=Math.round(.065*p)
    const dx=Math.round(.49*p), dy=Math.round(.24*p)
    const c=mean(x,y,a,b)
    const left=sign*(mean(x-dx,y,gap,b)-c),right=sign*(mean(x+dx,y,gap,b)-c)
    const up=sign*(mean(x,y-dy,a,b)-c),down=sign*(mean(x,y+dy,a,b)-c)
    let sides=Math.min(left,right)
    const ends=Math.min(up,down)
    if(ends<.82) return 0
    // Local vertical contrast cancels slowly varying streaks across a slot.
    if (sides<ends*.55) {
      const contrastAt=xx=>sign*((mean(xx,y-dy,gap,b)+mean(xx,y+dy,gap,b))*.5-mean(xx,y,gap,b))
      sides=Math.max(sides,ends-Math.max(contrastAt(x-dx),contrastAt(x+dx),0))
    }
    if(sides<.85)return 0
    const inner=Math.round(.12*p)
    const mid=mean(x,y,inner,b)
    const local=sign*((mean(x,y-dy,inner,b)+mean(x,y+dy,inner,b))*.5-mid)
    if(local<1.1 || sign*(mid-c)>sides) return 0
    // Avoid interpreting the gaps between luminous bands as dark slots.
    if(sign*(mid-c)<-ends*1.5 || Math.min(left,right)>ends*4) return 0
    const strength=Math.min(sides,ends,local)
    return strength/(strength+2.4)
  }
  function score(x,y,p) {
    const base=broad(x,y,p)
    if(base>.72)return base
    // Narrow slit inside a recessed well. Compare the central stripe to
    // its immediate neighbors, even against a bright local background.
    const b=Math.floor(.028*p),a=Math.round(.2*p),d=Math.round(.097*p)
    const c=mean(x,y,a,b)
    const up=sign*(mean(x,y-d,a,b)-c),down=sign*(mean(x,y+d,a,b)-c)
    const strength=Math.min(up,down)
    if(strength<1.15)return base
    const gap=Math.round(.084*p)
    const check=xx=>sign*(.5*(mean(xx,y-d,gap,b)+mean(xx,y+d,gap,b))-mean(xx,y,gap,b))
    const contrast=Math.min(strength,check(x)) - Math.max(0,check(x-Math.round(.5*p)),check(x+Math.round(.5*p)))
    if(contrast<1.15)return base
    return Math.max(base,contrast/(contrast+2.35))
  }
  // Scan pitch, phase and small tilts. Score evenly spaced runs, allowing
  // interruptions (e.g. glare, an overloaded lane, or a damaged slot).
  const hits=[]
  const startX=crop.x, startY=crop.y
  for(let p=Math.max(12,crop.w/40);p<=Math.min(crop.w/3.7,crop.h*.65);p*=1.021) {
    const step=p/10, nx=Math.floor(crop.w/step), ny=Math.floor(crop.h/step)
    const map=new Float32Array(nx*ny)
    for(let j=2;j<ny-2;j++) for(let i=4;i<nx-3;i++)
      map[j*nx+i]=score(Math.round(startX+i*step),Math.round(startY+j*step),p)
    const count=Math.ceil(nx/10)
    for(let slope=-4;slope<=4;slope++) {
      const offsets=Array.from({length:count},(_,k)=>Math.round(k*slope*.2))
      for(let phase=4;phase<14;phase++) {
        const n=Math.ceil((nx-3-phase)/10)
        if(n<4) continue
        for(let j=2;j<ny-2;j++) {
          let sum=0,best=0,first=0,last=0,from=0,good=0,bestGood=0
          for(let k=0;k<n;k++) {
            const v=map[(j+offsets[k])*nx+phase+k*10]||0
            if(v>.245) {sum+=v;good++} else sum-=.57
            if(sum<=0){sum=0;from=k+1;good=0}
            if(sum>best && good>=4) {best=sum;first=from;last=k;bestGood=good}
          }
          if(best<1.5 || bestGood<(last-first+1)*.60) continue
          const y=startY+(j+first*slope*.2)*step
          const x=startX+(phase+10*first)*step
          hits.push({x,y,p,m:slope*.02,n:last-first+1,s:best})
        }
      }
    }
  }
  hits.sort((a,b)=>b.s-a.s)
  const rows=[]
  const mid=o=>o.y+o.m*(crop.x+crop.w/2-o.x)
  if(hits.length) for(const hit of hits) {
    const top=hits[0]
    if(hit.s<Math.max(1.5,top.s*.5)) break
    if(Math.abs(hit.p/top.p-1)>.12 || rows.some(r=>Math.abs(mid(r)-mid(hit))<.85*top.p)) continue
    let {x,y,p,m,n}=hit
    const phaseOffset=Math.abs((x-top.x)/top.p-Math.round((x-top.x)/top.p))
    if(phaseOffset>.28 && n<top.n*.8 && hit.s<top.s*.76) continue
    // Refit individual slot centers to get sub-grid alignment.
    const pts=[]
    for(let i=0;i<n;i++) {
      const cx=x+p*i,cy=y+p*i*m
      let sx=0,sy=0,total=0
      for(let u=-5;u<=5;u++) for(let v=-4;v<=4;v++) {
        const xx=Math.round(cx+u*p*.03),yy=Math.round(cy+v*p*.035)
        const q=score(xx,yy,p)**3
        sx+=xx*q; sy+=yy*q; total+=q
      }
      if(total>1) pts.push([i,sx/total,sy/total])
    }
    if(pts.length>=3) {
      const avg=k=>pts.reduce((s,t)=>s+t[k],0)/pts.length
      const center=avg(0)
      const fit=k=>pts.reduce((s,t)=>s+(t[0]-center)*t[k],0)/pts.reduce((s,t)=>s+(t[0]-center)**2,0)
      p=fit(1);m=fit(2)/p;x=avg(1)-center*p;y=avg(2)-center*p*m
    }
    const extra=i=> {
      const xx=x+p*i,yy=y+p*i*m
      return xx>=startX+.38*p&&xx<startX+crop.w-.38*p&&
        Math.max(...[-.06,0,.06].map(d=>score(Math.round(xx),Math.round(yy+d*p),p)))>.265
    }
    while(extra(-1)) {x-=p;y-=p*m;n++}
    while(extra(n)) n++
    rows.push({x,y,p,m,n})
    if(rows.length>=12) break
  }
  rows.sort((a,b)=>mid(a)-mid(b))
  return {crop,light:sign<0,rows:rows.map(({x,y,p,m,n})=>({x,y,x2:x+(n-1)*p,y2:y+(n-1)*p*m,n}))}
}
