// A widescreen presentation is 13 1/3 by 7 1/2 inches at 144 pixels/inch.
export const WIDTH=1920, HEIGHT=1080
export function jpeg(canvas){
  const url=canvas.toDataURL('image/jpeg',.97)
  if(!url.startsWith('data:image/jpeg;base64,'))throw Error('Could not encode the image as a JPG.')
  const data=url.split(',')[1]
  // Only rewrite the density fields of a standard JFIF header.
  const head=atob(data.slice(0,32))
  if(head.slice(2,4)==='\xff\xe0'&&head.slice(6,11)==='JFIF\0'){
    return btoa(head.slice(0,13)+'\x01\0\x90\0\x90'+head.slice(18))+data.slice(32)
  }
  return data
}

export function saveJpg(canvas,file,index,count){
  const name=(file.replace(/\.[^.]*$/,'').slice(0,120)||'Gelmark')+' - annotated.jpg'
  const data=jpeg(canvas)
  if(!DESKTOP){
    const link=document.createElement('a')
    link.download=name
    link.href='data:image/jpeg;base64,'+data
    link.click()
    return true
  }
  const bridge=window.chrome.webview
  return new Promise((resolve,reject)=>{
    function onResult({data}){
      if(data?.type!=='save')return
      bridge.removeEventListener('message',onResult)
      if(data.problem)reject(Error(data.problem))
      else resolve(data.saved)
    }
    bridge.addEventListener('message',onResult)
    try{bridge.postMessage('jpg:'+JSON.stringify({name,index,count,data}))}
    catch(err){bridge.removeEventListener('message',onResult);reject(err)}
  })
}
