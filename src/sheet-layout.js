// Copyright (c) 2026 Jordan Chai
// Single drawing in points for the print dialog and offline PDF. Keep all
// positions independent of viewport width, display scaling and content zoom.
import {benchSheets} from './bench.js'

export const width=780,height=526
const context=document.createElement('canvas').getContext('2d')
export function fontName(size,bold){
  return (bold?'bold ':'')+size+'px Arial, sans-serif'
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
      context.font=fontName(size,bold)
      const valueWidth=context.measureText(value).width
      if(valueWidth>limit)size*=limit/valueWidth
      ops.push({value,x,y,size,bold,limit})
    }
    text('Gelmark',1,13,14,true)
    text('BENCH PLAN   /   '+plan.code,76,12,10,true)
    text(plan.date,568,12,10,false,116)
    text('Page '+(index+1)+' of '+pages.length,699,12,10,true,80)
    line(1,21,width-1,21,1.3)
    text(plan.title,1,44,18,true,width-2)
    text(page.title,1,64,11,true)
    text('Initials',515,64,10);line(549,65,614,65)
    text('Date',629,64,10);line(657,65,width-1,65)
    const top=76
    let bottom=top
    if(page.entries){
      // Reserve enough height for international and long identifiers.
      for(const {address,id} of page.entries){
        line(1,bottom,width-1,bottom)
        text(address,5,bottom+22,10,true,113)
        text(id,128,bottom+22,11,false,width-134)
        bottom+=40
      }
      line(1,bottom,width-1,bottom)
    }else{
      const {cols,rows,cells}=page
      const w=(width-2)/cols,h=page.isPlate?46:Math.min(70,Math.floor(366/rows))
      bottom=top+h*rows
      for(let j=0;j<=rows;j++)line(1,top+j*h,width-1,top+j*h,j===0||j===rows?1:.6)
      for(let j=0;j<=cols;j++)line(1+j*w,top,1+j*w,bottom,j===0||j===cols?1:.6)
      cells.forEach(({well,label,sub},j)=>{
        const x=1+(j%cols)*w,y=top+Math.floor(j/cols)*h
        text(well,x+4,y+12,9,true)
        const left=x+w-14
        ops.push({x:left,y:y+4,box:9})
        text(label,x+4,y+26,10,true,w-8)
        text(sub,x+4,y+h-5,8,false,w-8)
      })
    }
    if(page.unassigned)text(page.unassigned+' unassigned on this plate.',536,bottom+17,9,true)
    text('Notes / changes at the bench',1,bottom+17,10,true)
    const first=bottom+25
    if(!page.isPlate&&!page.entries&&height-first>=84){
      text('Position',5,first+13,9,true)
      text('Sample ID used',100,first+13,9,true)
      text('Notes',323,first+13,9,true)
      line(94,first,94,height-1)
      line(317,first,317,height-1)
      line(1,first,width-1,first)
      bottom=first+19
    }else bottom=first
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
