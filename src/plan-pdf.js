// Copyright (c) 2026 Jordan Chai
import {PDFDocument,StandardFonts,PageSizes,grayscale,PDFOperator,PDFName,PDFHexString} from 'pdf-lib'
import {fontName,sheetLayout,width,height} from './sheet-layout.js'
import {saveDocument} from './save-document.js'

// Only runs outside the standard PDF fonts need a system-font fallback.
// Preserve the Unicode label as ActualText alongside the high-resolution image.
async function drawLocalText(pdf,page,o,x,y,scale){
  const canvas=document.createElement('canvas'),ctx=canvas.getContext('2d')
  const factor=Math.max(4,Math.ceil(18/o.size)),size=o.size*factor
  ctx.font=fontName(size,o.bold)
  canvas.width=Math.ceil(ctx.measureText(o.value).width+size)
  canvas.height=Math.ceil(size*2)
  ctx.font=fontName(size,o.bold)
  ctx.fillText(o.value,size/2,size*1.35)
  const image=await pdf.embedPng(await new Promise((resolve,reject)=>{
    canvas.toBlob(blob=>blob?resolve(blob.arrayBuffer()):reject(Error('Could not render a label.')),'image/png')
  }))
  const props=pdf.context.obj({ActualText:PDFHexString.fromText(o.value)})
  page.pushOperators(PDFOperator.of('BDC',[PDFName.of('Span'),props]))
  page.drawImage(image,{x:x-o.size/2*scale,y:y-(canvas.height-size*1.35)/factor*scale,
    width:canvas.width/factor*scale,height:canvas.height/factor*scale})
  page.pushOperators(PDFOperator.of('EMC'))
}

export async function downloadPlan(plan){
  const pdf=await PDFDocument.create()
  pdf.setTitle(plan.title+' · '+plan.code)
  pdf.setCreator('Gelmark')
  const regular=await pdf.embedFont(StandardFonts.Helvetica)
  const bold=await pdf.embedFont(StandardFonts.HelveticaBold)
  const chars=new Set(regular.getCharacterSet())
  const [h,w]=PageSizes.A4
  const margin=10*72/25.4
  const scale=Math.min((w-2*margin)/width,(h-2*margin)/height)
  const X=x=>(w-width*scale)/2+x*scale,Y=y=>(h+height*scale)/2-y*scale
  for(const ops of sheetLayout(plan)){
    const page=pdf.addPage([w,h])
    for(const o of ops){
      const x=X(o.x),y=Y(o.y)
      if(o.value){
        if([...o.value].some(ch=>!chars.has(ch.codePointAt(0)))){
          await drawLocalText(pdf,page,o,x,y,scale)
          continue
        }
        const font=o.bold?bold:regular
        const size=Math.min(o.size,o.limit/font.widthOfTextAtSize(o.value,1))*scale
        page.drawText(o.value,{x,y,size,font})
      }else if(o.box){
        const edge=o.box*scale
        page.drawRectangle({x,y:y-edge,width:edge,height:edge,borderColor:grayscale(0),borderWidth:scale})
      }else{
        page.drawLine({start:{x,y},end:{x:X(o.x2),y:Y(o.y2)},thickness:o.weight*scale})
      }
    }
  }
  return saveDocument(await pdf.save(),plan.code)
}
