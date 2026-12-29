// Copyright (c) 2026 Jordan Chai
// Single drawing in points for the print dialog and offline PDF. Keep all
// positions independent of viewport width, display scaling and content zoom.
import {benchSheets} from './bench.js'

export const width=780,height=526
const context=document.createElement('canvas').getContext('2d')
export function fontName(size,bold){
  return (bold?'bold ':'')+size+'px Arial, sans-serif'
}

// Measure at a consistent size. Subpixel fonts may get rounded by a browser
// when a very dense map is measured at its final print size.
function measure(value,bold){
  context.font=fontName(100,bold)
  return context.measureText(value).width/100
}

export function sheetLayout(plan){
  const pages=benchSheets(plan)
  return pages.map((page,index)=>{
    const ops=[]
    function line(x,y,x2,y2,weight=.6){
      ops.push({x,y,x2,y2,weight})
    }
    function text(value,x,y,size,bold=false,limit=width-x){
      if(!value)return
      size=Math.min(size,limit/measure(value,bold))
      ops.push({value,x,y,size,bold,limit})
    }
    text('Gelmark',1,13,14,true)
    text('BENCH PLAN   /   '+plan.code,76,12,10,true)
    text(plan.date,568,12,10,false,116)
    text('Page '+(index+1)+' of '+pages.length,699,12,10,true,80)
    line(1,21,width-1,21,1.3)
    text(plan.title,1,44,18,true,width-2)
    const {cols,rows,cells,strips}=page
    const range=cells[0].well+' – '+cells.at(-1).well
    text(page.title+'   /   '+range,1,64,11,true,498)
    text('Initials',515,64,10);line(549,65,614,65)
    text('Date',629,64,10);line(657,65,width-1,65)
    const top=76,w=(width-2)/cols,pad=Math.min(4,w*.066),inner=w-pad*2
    // Give occasional long labels a key on this same sheet. When most
    // labels are long, use the available space inside every cell instead.
    const long=cells.filter(c=>measure(c.label,true)*5.8>inner*1.8||measure(c.sub,false)*5>inner*1.65)
    const key=long.length<=10?long:[]
    const keyCols=key.length>1?2:1,keyRows=Math.ceil(key.length/keyCols)
    const keyHeight=keyRows?keyRows*13+7:0
    const h=Math.min(page.isPlate?47:80,(height-top-46-keyHeight)/rows)
    const gridEnd=top+rows*h
    for(let j=0;j<=rows;j++){
      const boundary=j===0||j===rows||strips>1&&j%strips===0
      line(1,top+j*h,width-1,top+j*h,boundary?1:.45)
    }
    for(let j=0;j<=cols;j++)line(1+j*w,top,1+j*w,gridEnd,j===0||j===cols?1:.45)
    function fit(value,x,y,space,cap,bold){
      if(!value)return
      const ideal=Math.min(cap,space*.79)
      const count=Math.min(4,Math.max(1,Math.floor(space/6)),Math.ceil(measure(value,bold)*ideal/inner))
      if(count<2||measure(value,bold)*Math.min(6,ideal)<=inner){
        text(value,x,y+space*.5+Math.min(ideal,inner/measure(value,bold))*.34,ideal,bold,inner)
        return
      }
      const chars=Array.from(value),n=Math.ceil(chars.length/count)
      const lines=[]
      for(let i=0;i<chars.length;i+=n)lines.push(chars.slice(i,i+n).join(''))
      const step=space/lines.length
      const size=Math.min(cap,step*.79,...lines.map(s=>inner/measure(s,bold)))
      for(const [i,s] of lines.entries())text(s,x,y+(i+.5)*step+size*.34,size,bold,inner)
    }
    cells.forEach((cell,j)=>{
      const {well,label,sub,position=j}=cell
      const x=1+(position%cols)*w+pad,y=top+Math.floor(position/cols)*h
      const box=Math.min(10,h*.255,inner*.25),head=box+Math.min(6,h*.1)
      text(well,x,y+head*.8,Math.min(9.5,box*1.1),true,inner-box-pad)
      ops.push({x:x+inner-box,y:y+(head-box)*.5,box})
      const k=key.indexOf(cell),short=k>=0
      const space=h-head-Math.min(h*.055,3)
      const detail=short&&measure(sub,false)*5>inner?'See key':sub
      const subH=detail?Math.min(space*.43,12):0
      fit(short?'#'+(k+1):label,x,y+head,space-subH,Math.min(12,h*.32),true)
      if(detail)fit(detail,x,y+head+space-subH,subH,8,false)
    })
    for(const [j,{well,label,sub}] of key.entries()){
      const column=width/keyCols,x=(j%keyCols)*column+1,y=gridEnd+15+Math.floor(j/keyCols)*13
      text('#'+(j+1)+'  '+well,x,y,8,true,44)
      text([label,sub].filter(Boolean).join('   /   '),x+47,y,9,false,column-54)
    }
    let bottom=gridEnd+keyHeight
    if(page.unassigned)text(page.unassigned+' unassigned on this plate.',536,bottom+16,9,true)
    text('Notes / changes at the bench',1,bottom+16,10,true)
    bottom+=22
    if(!page.isPlate&&height-bottom>=80){
      text('Position',5,bottom+13,9,true)
      text('Sample ID used',100,bottom+13,9,true)
      text('Notes',323,bottom+13,9,true)
      line(94,bottom,94,height-1)
      line(317,bottom,317,height-1)
      line(1,bottom,width-1,bottom)
      bottom+=19
    }
    const n=Math.max(1,Math.floor((height-1-bottom)/23))
    for(let i=0;i<=n;i++){
      const y=bottom+(height-1-bottom)*i/n
      line(1,y,width-1,y,.45)
    }
    return ops
  })
}

export function printSheets(plan,esc){
  return sheetLayout(plan).map(ops=>{
    const shapes=ops.map(o=>{
      if(o.value)return '<text x="'+o.x+'" y="'+o.y+'" font-size="'+o.size+'" font-weight="'+(o.bold?700:400)+'">'+esc(o.value)+'</text>'
      if(o.box)return '<rect x="'+o.x+'" y="'+o.y+'" width="'+o.box+'" height="'+o.box+'" fill="none" stroke="black"/>'
      return '<line x1="'+o.x+'" y1="'+o.y+'" x2="'+o.x2+'" y2="'+o.y2+'" stroke="black" stroke-width="'+o.weight+'"/>'
    }).join('')
    return '<section class="benchPage"><svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 '+width+' '+height+'" font-family="Arial, sans-serif" xml:space="preserve">'+shapes+'</svg></section>'
  }).join('')
}
