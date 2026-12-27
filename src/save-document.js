// Copyright (c) 2026 Jordan Chai
// The WebView host blocks generic downloads. Both native document writers use
// a save dialog and report cancellation separately from a failed write.
export async function saveDocument(bytes,planCode=null){
  const pdf=planCode!==null
  const mime=pdf?'application/pdf':'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
  if(!DESKTOP){
    const a=document.createElement('a')
    a.download=pdf?'Gelmark - '+planCode+'.pdf':'Gelmark annotations.xlsx'
    a.href=URL.createObjectURL(new Blob([bytes],{type:mime}))
    a.click()
    setTimeout(()=>URL.revokeObjectURL(a.href),30000)
    return true
  }
  const type=pdf?'pdf':'excel'
  const prefix=pdf?'pdf:'+planCode+':':'xlsx:'
  const bridge=window.chrome.webview
  const data=await new Promise((resolve,reject)=>{
    const reader=new FileReader()
    reader.onload=()=>resolve(reader.result.split(',')[1])
    reader.onerror=()=>reject(reader.error)
    reader.readAsDataURL(new Blob([bytes]))
  })
  return new Promise((resolve,reject)=>{
    function result({data}){
      if(data?.type!==type)return
      bridge.removeEventListener('message',result)
      if(data.problem)reject(Error(data.problem))
      else resolve(data.saved)
    }
    bridge.addEventListener('message',result)
    try{bridge.postMessage(prefix+data)}catch(e){bridge.removeEventListener('message',result);reject(e)}
  })
}
