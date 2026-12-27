import {build} from 'esbuild'
import fs from 'node:fs'
const read=f=>fs.readFileSync(f,'utf8')
const dep=f=>read('node_modules/'+f)
const licenses=['lucide/LICENSE','@fontsource-variable/inter/LICENSE','utif/LICENSE','pako/LICENSE','fflate/LICENSE',
  'pdf-lib/LICENSE.md','@pdf-lib/standard-fonts/LICENSE.md','@pdf-lib/upng/LICENSE',
  'tslib/LICENSE.txt','tslib/CopyrightNotice.txt'].map(f=>f+'\n'+dep(f)).join('\n')
const font=fs.readFileSync('node_modules/@fontsource-variable/inter/files/inter-latin-wght-normal.woff2').toString('base64')
const bundle=async args=>(await build({bundle:true,write:false,format:'iife',minify:true,...args})).outputFiles[0].text
const worker=await bundle({entryPoints:['src/scan-worker.js']})
const decoder=await bundle({entryPoints:['src/decode.js']})
const desktop=process.argv.includes('--windows')
const js=await bundle({entryPoints:['src/app.js'],define:{GELMARK_VERSION:JSON.stringify(JSON.parse(read('package.json')).version),DECODER_CODE:JSON.stringify(decoder),DESKTOP:String(desktop),WORKER_CODE:JSON.stringify(worker)}})
const html=read('src/index.html').replace('/*CSS*/',()=>read('src/style.css').replace('FONT_DATA',font)+'\n'+read('src/planner.css')+'\n'+read('src/templates.css')+(desktop?'':'\n'+read('src/web.css')))
 .replace('/*SCRIPTS*/',()=>js.replace(/<\/script/gi,'<\\/script'))+
 '\n<!--\n'+licenses.replaceAll('--','- -')+'\n-->'
fs.mkdirSync('build',{recursive:true})
fs.writeFileSync(desktop?'build/index.html':'build/Gelmark.html',html)
