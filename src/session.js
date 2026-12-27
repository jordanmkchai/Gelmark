// Keep original files and immutable rendering surfaces by reference. Only
// editable data needs copying to make a history step independent.
function snapshot(g){
  const {small,file,thumb,...meta}=g
  return {...structuredClone(meta),small,file,thumb}
}
export function historyStack(changed){
  const past=[],future=[]
  let group
  return {
    record(state,field){
      if(!field||group!==field){
        past.push({...state,gels:state.gels.map(snapshot)})
        if(past.length>40)past.shift()
      }
      group=field
      future.length=0
      changed(past.length,future.length)
    },
    separate(){group=null},
    reset(){past.length=future.length=0;group=null;changed(0,0)},
    move(state,redo){
      const [source,target]=redo?[future,past]:[past,future]
      if(!source.length)return
      group=null
      target.push({...state,gels:state.gels.map(snapshot)})
      const next=source.pop()
      changed(past.length,future.length)
      return next
    }
  }
}

let database,storedId,storedFiles=[]
const stores=['index','sessions','files']
function connect(){
  if(!database)database=new Promise((resolve,reject)=>{
    const open=indexedDB.open('Gelmark work',1)
    open.onupgradeneeded=()=>{
      for(const key of stores)open.result.createObjectStore(key)
    }
    open.onsuccess=()=>resolve(open.result)
    open.onerror=()=>reject(open.error)
  })
  return database
}
async function transaction(mode,run){
  const db=await connect()
  return new Promise((resolve,reject)=>{
    const tx=db.transaction(stores,mode)
    tx.onabort=()=>reject(tx.error||Error('Draft save stopped.'))
    try{
      const request=run(...stores.map(key=>tx.objectStore(key)))
      tx.oncomplete=()=>resolve(typeof request==='function'?request():request?.result)
    }catch(e){tx.abort();reject(e)}
  })
}
export async function recent(){
  // Looking for older drafts should not create an empty database on a fresh device.
  if(!database&&indexedDB.databases&&!(await indexedDB.databases()).some(db=>db.name==='Gelmark work'))return []
  return transaction('readonly',index=>index.getAll())
}
export async function readDraft(id){
  const [state,files]=await transaction('readonly',(_,sessions,images)=>{
    const s=sessions.get(id),f=images.get(id)
    return ()=>[s.result,f.result]
  })
  if(!state||files?.length!==state.gels.length)throw Error('Incomplete session.')
  state.gels.forEach((g,i)=>g.file=files[i])
  return state
}
export const forget=id=>transaction('readwrite',(index,sessions,files)=>{
  index.delete(id)
  sessions.delete(id)
  files.delete(id)
})
// File blobs, parameters and labels are committed atomically. Preview canvases
// are regenerated from the original bytes when reopening a session.
export async function writeDraft(id,state){
  const gels=state.gels.map(({small,thumb,file,...rest})=>rest)
  const files=state.gels.map(g=>g.file)
  const changed=id!==storedId||files.length!==storedFiles.length||files.some((f,i)=>f!==storedFiles[i])
  const summary={id,title:gels[0]?.name,count:gels.length,time:Date.now()}
  await transaction('readwrite',(index,sessions,images)=>{
    index.put(summary,id)
    sessions.put({...state,gels},id)
    if(changed)images.put(files,id)
  })
  storedId=id
  storedFiles=files
}
