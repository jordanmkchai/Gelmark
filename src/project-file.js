// Copyright (c) 2026 Jordan Chai
// Offer a native picker before awaiting any reads so the click stays active.
export async function saveProjectFile(build,title){
  const stem=(title||'Gelmark').replace(/[<>:"/\\|?*\x00-\x1F]/g,'-').trim().slice(0,90)||'Gelmark'
  const name=stem+'.gelmark'
  if(DESKTOP)return saveWindows(await build(),name)
  if(window.showSaveFilePicker){
    let handle
    try{
      handle=await window.showSaveFilePicker({suggestedName:name,types:[{description:'Gelmark project',accept:{'application/octet-stream':['.gelmark']}}]})
    }catch(e){
      if(e.name==='AbortError')return 'cancelled'
      if(e.name!=='SecurityError'&&e.name!=='NotAllowedError')throw e
    }
    if(handle){
      if(!/\.gelmark$/i.test(handle.name))throw Error('Choose a filename ending in .gelmark.')
      const file=await build()
      const out=await handle.createWritable()
      try{await out.write(file);await out.close()}catch(e){await out.abort().catch(()=>{});throw e}
      return 'saved'
    }
  }
  const a=document.createElement('a')
  a.href=URL.createObjectURL(await build())
  a.download=name
  a.click()
  setTimeout(()=>URL.revokeObjectURL(a.href),60000)
  return 'download'
}
function request(message){
  const bridge=window.chrome.webview
  return new Promise((resolve,reject)=>{
    function answer({data}){
      if(data?.type!=='project')return
      bridge.removeEventListener('message',answer)
      if(data.problem)reject(Error(data.problem))
      else resolve(data.status)
    }
    bridge.addEventListener('message',answer)
    try{bridge.postMessage(message)}catch(e){bridge.removeEventListener('message',answer);reject(e)}
  })
}
async function saveWindows(blob,name){
  // One acknowledged block at a time. Never base64-encode an entire experiment.
  const status=await request('project:start:'+blob.size+':'+name)
  if(status==='cancelled')return status
  if(status!=='ready')throw Error('Windows could not start the save.')
  try{
    const block=768*1024
    for(let i=0;i<blob.size;i+=block){
      const data=await new Promise((resolve,reject)=>{
        const reader=new FileReader()
        reader.onload=()=>resolve(reader.result.split(',')[1])
        reader.onerror=()=>reject(reader.error)
        reader.readAsDataURL(blob.slice(i,i+block))
      })
      if(await request('project:data:'+data)!=='ready')throw Error('Incomplete project write.')
    }
    return await request('project:finish')
  }catch(e){window.chrome.webview.postMessage('project:abort');throw e}
}
export const saveMessage=result=>result==='saved'?'Project saved':result==='download'?'Project download started':'Save cancelled'
