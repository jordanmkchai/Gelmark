// Artificial intensity profiles with known positions. All positions in this
// fixture are independent of Gelmark's image analysis implementation.
module.exports=async function gel(page,angle=0,light=false){
const png=await page.evaluate(({angle,light})=>{
const w=1000,h=610
const c=document.createElement('canvas');c.width=w;c.height=h
const ctx=c.getContext('2d')
const color=v=>{const y=light?255-v:v;return 'rgb('+[y,y,y].join(',')+')'}
ctx.fillStyle=color(36);ctx.fillRect(0,0,w,h)
for(let r=0;r<2;r++){
  for(let i=0;i<12;i++){
    const x=60+i*80,y=80+r*270
    ctx.fillStyle=color(12);ctx.fillRect(x-24,y-6,48,12)
    ctx.fillStyle=color(25);ctx.fillRect(x-16,y-1,32,4)
    ctx.fillStyle=color(49);ctx.fillRect(x-21,y+7,42,2)
    const ladder=r===0?[0,11].includes(i):i===2
    const bands=ladder?[100,200,300,400,500,600]:[[],[200],[300],[200,300],[],[400],[200],[150],[300],[200],[],[]][i]
    for(const bp of bands){
      const d=220-60*Math.log2(bp/100)+i*.45+r*10
      const g=ctx.createLinearGradient(x,y+d-7,x,y+d+7)
      g.addColorStop(0,color(36));g.addColorStop(.5,color(i===6?48:220));g.addColorStop(1,color(36))
      ctx.fillStyle=g;ctx.fillRect(x-24,y+d-7,48,14)
    }
  }
}
const a=angle*Math.PI/180
const out=document.createElement('canvas')
out.width=Math.ceil(w*Math.cos(a)+h*Math.abs(Math.sin(a)))+30
out.height=Math.ceil(h*Math.cos(a)+w*Math.abs(Math.sin(a)))+30
const dest=out.getContext('2d')
dest.fillStyle=color(8);dest.fillRect(0,0,out.width,out.height)
dest.translate(out.width/2,out.height/2);dest.rotate(a);dest.drawImage(c,-w/2,-h/2)
return out.toDataURL().split(',')[1]
},{angle,light})
return {name:'test-'+angle+'.png',buffer:Buffer.from(png,'base64'),mimeType:'image/png'}
}
