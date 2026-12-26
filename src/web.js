import {zipSync} from 'fflate'
import {jpeg} from './jpeg.js'
import example from './example.cjs'

export function setupBrowser(addFiles){
  const logo=document.querySelector('header .logo')
  const home=document.createElement('a')
  home.className='projectLink'
  home.href=location.protocol==='file:'?'https://jordanchaibuilds.com/gelmark':'/gelmark'
  home.title='Back to Gelmark on Jordan Chai Builds'
  home.setAttribute('aria-label',home.title)
  logo.replaceWith(home)
  home.append(logo)
  const button=document.createElement('button')
  button.textContent='Try a sample gel'
  button.id='trySample'
  document.querySelector('#browse').after(button)
  button.onclick=()=>{
    button.disabled=true
    example().toBlob(async blob=>{
      try{
        if(blob)await addFiles([new File([blob],'Gelmark synthetic sample.png',{type:'image/png'})])
      }finally{button.disabled=false}
    })
  }
  document.querySelector('#empty .privacy').lastChild.textContent=' Images stay in this browser. Drafts autosave locally.'
}

// A single download avoids browsers blocking successive files. Numbering
// also keeps different uploads with the same filename distinct.
export function jpgArchive(){
  const files={}
  return {
    append(frame,name,index){
      const base=name.replace(/\.[^.]*$/,'').replace(/[\\/:*?"<>|\x00-\x1f]/g,'_').slice(0,110)||'Gelmark'
      const path=String(index+1).padStart(3,'0')+' - '+base+' - annotated.jpg'
      files[path]=Uint8Array.from(atob(jpeg(frame)),ch=>ch.charCodeAt(0))
    },
    download(){
      const a=document.createElement('a')
      a.href=URL.createObjectURL(new Blob([zipSync(files,{level:0})],{type:'application/zip'}))
      a.download='Gelmark annotated images.zip'
      a.click()
      setTimeout(()=>URL.revokeObjectURL(a.href),30000)
    }
  }
}
