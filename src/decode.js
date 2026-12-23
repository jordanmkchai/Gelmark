import UTIF from 'utif'

// Each decode has a fresh worker. Only a bounded bitmap crosses back to the UI.
function dimensions(w,h,limit=48000000) {
  if(!Number.isInteger(w)||!Number.isInteger(h)||w<30||h<30) throw Error('Image is missing or too small.')
  if(w*h>limit||Math.max(w,h)>32768)
    throw Error('This image is too large. Save a smaller PNG copy of the gel.')
}
async function read(file,preview) {
  if(file.size>128*1024*1024)throw Error('The file exceeds 128 MB. Export a single image first.')
  const head=new DataView(await file.slice(0,32).arrayBuffer())
  if(head.byteLength<24)throw Error('File is empty or incomplete.')
  const sig=head.getUint32(0)
  let source
  if(sig===0x49492a00||sig===0x4d4d002a) {
    const buf=await file.arrayBuffer()
    const frame=UTIF.decode(buf).find(f=>f.t256&&f.t257)
    if(!frame)throw Error('No readable TIFF page.')
    dimensions(frame.t256[0],frame.t257[0],32000000)
    const depth=frame.t258?.[0]||1
    if(depth>16||(frame.t277?.[0]||1)>4) throw Error('Use an 8-bit or 16-bit TIFF or export a PNG copy.')
    UTIF.decodeImage(buf,frame)
    const rgba=UTIF.toRGBA8(frame)
    source=await createImageBitmap(new ImageData(new Uint8ClampedArray(rgba.buffer,rgba.byteOffset,rgba.length),frame.width,frame.height))
  } else {
    if(sig===0x89504e47)dimensions(head.getUint32(16),head.getUint32(20))
    else if(head.getUint16(0)===0x424d && head.byteLength>=26 && head.getUint32(14,true)>=40)
      dimensions(head.getUint32(18,true),Math.abs(head.getInt32(22,true)))
    else if(head.getUint16(0)!==0xffd8&&sig!==0x52494646)throw Error('Unsupported format. Try PNG, JPEG, TIFF, BMP or WebP.')
    source=await createImageBitmap(file)
    dimensions(source.width,source.height)
  }
  const ratio=preview?Math.min(1,1000/source.width,1600/source.height):Math.min(1,4096/Math.max(source.width,source.height))
  if(ratio===1)return source
  const w=Math.floor(source.width*ratio),h=Math.floor(source.height*ratio)
  dimensions(w,h)
  const resized=await createImageBitmap(source,{resizeWidth:w,resizeHeight:h,resizeQuality:'high'})
  source.close()
  return resized
}
self.onmessage=async ({data})=>{
  try {
    const image=await read(data.file,data.preview)
    self.postMessage({image},[image])
  }catch(err){
    self.postMessage({problem:err.name==='Error'?err.message:'Could not decode this image. Try a PNG copy.'})
  }
}
