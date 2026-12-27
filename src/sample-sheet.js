// Copyright (c) 2026 Jordan Chai
// Read local sample sheets only. No workbook scripts, formulas or external links.
import {unzipSync} from 'fflate'

const MB=1024*1024,maxRows=10000,maxCols=256,maxCells=150000
function requireValue(ok,reason){
  if(!ok)throw Error(reason)
}
function decode(bytes){
  const encoding=bytes[0]===255&&bytes[1]===254?'utf-16le':bytes[0]===254&&bytes[1]===255?'utf-16be':'utf-8'
  try{return new TextDecoder(encoding,{fatal:true}).decode(bytes)}
  catch{throw Error('Use a UTF-8 CSV or save a copy in .xlsx format.')}
}
function table(rows){
  while(rows.length&&!rows.at(-1)?.some(x=>x!==undefined&&x!==''))rows.pop()
  const width=rows.reduce((n,row)=>Math.max(n,row?.length||0),0)
  requireValue(rows.length&&width,'No sample rows found in this sheet.')
  return {rows,width}
}
function delimited(raw,delimiter){
  const rows=[]
  let row=[],value='',quoted=false,closed=false,total=0
  raw=raw.replace(/\r\n?/g,'\n')
  for(let i=0;i<=raw.length;i++){
    const c=i===raw.length?'\n':raw[i]
    if(quoted){
      if(c!=='"')value+=c
      else if(raw[i+1]==='"'){value+='"';i++}
      else{quoted=false;closed=true}
    }else if(c===delimiter||c==='\n'){
      requireValue(row.length<maxCols&&++total<=maxCells&&rows.length<=maxRows,'Too many spreadsheet cells. Import a smaller table.')
      row.push(value.trim());value='';closed=false
      if(c==='\n'){rows.push(row);row=[]}
    }else if(c==='"'&&!value&&!closed)quoted=true
    else if(!closed)value+=c
    else requireValue(/\s/.test(c),'Unexpected characters after a closing quote on row '+(rows.length+1)+'.')
  }
  requireValue(!quoted,'Unclosed quote in the delimited file.')
  return table(rows)
}
function separator(s){
  let quoted=false
  for(let i=0;i<s.length;i++){
    if(s[i]==='"')quoted=!quoted
    if(quoted)continue
    if(s[i]==='\n'||s[i]==='\r')break
    if([',','\t',';'].includes(s[i]))return s[i]
  }
  return ','
}
const elements=(root,name)=>Array.from(root.getElementsByTagNameNS('*',name))
const first=(root,name)=>root.getElementsByTagNameNS('*',name)[0]
const richText=node=>elements(node,'t').filter(t=>t.parentNode.localName!=='rPh').map(t=>t.textContent).join('').trim()
function xlsx(bytes){
  // Extract only bounded spreadsheet XML. Never follow an external relationship.
  let size=0,count=0
  const files=unzipSync(bytes,{filter:e=>{
    if(!/^xl\/(?:workbook\.xml|_rels\/workbook\.xml\.rels|sharedStrings\.xml|styles\.xml|worksheets\/[^/]+\.xml)$/.test(e.name))return false
    size+=e.originalSize
    requireValue(++count<=128&&size<=24*MB&&e.originalSize<=12*MB,'Workbook too large. Export just the sample list as CSV.')
    return true
  }})
  function xml(path){
    const data=files[path]
    requireValue(data&&data.length<=12*MB,'Missing worksheet data. Save a copy as .xlsx or CSV.')
    const body=decode(data)
    requireValue(!/<!DOCTYPE|<!ENTITY/i.test(body),'Unsupported workbook XML.')
    const doc=new DOMParser().parseFromString(body,'application/xml')
    requireValue(!first(doc,'parsererror'),'Could not read this workbook. Try exporting it as CSV.')
    return doc
  }
  const rels=new Map()
  for(const r of elements(xml('xl/_rels/workbook.xml.rels'),'Relationship')){
    if(r.getAttribute('TargetMode')==='External')continue
    const path=r.getAttribute('Target')||''
    const key=path.startsWith('/')?path.slice(1):'xl/'+path.replace(/^\.\//,'')
    if(/^xl\/worksheets\/[^/]+\.xml$/.test(key)&&files[key])rels.set(r.getAttribute('Id'),key)
  }
  const strings=files['xl/sharedStrings.xml']?elements(xml('xl/sharedStrings.xml'),'si').map(richText):[]
  const formats=new Map([[1,'0'],[49,'@']]),styles=[]
  if(files['xl/styles.xml']){
    const root=xml('xl/styles.xml')
    for(const f of elements(root,'numFmt'))formats.set(+f.getAttribute('numFmtId'),f.getAttribute('formatCode')||'')
    for(const style of first(root,'cellXfs')?.children||[])styles.push(+style.getAttribute('numFmtId'))
  }
  // Return errors as cells so irrelevant calculated columns don't block ID imports.
  function readCell(c){
    const kind=c.getAttribute('t')||'n',value=first(c,'v')?.textContent??''
    if(first(c,'f'))return {problem:'Formula cell. Paste values as text before importing.'}
    if(kind==='inlineStr')return richText(c)
    if(kind==='s')return strings[+value]??{problem:'Missing shared text.'}
    if(kind==='str')return value.trim()
    if(kind==='e'||kind==='b'||kind==='d')return {problem:'Use plain text rather than error, date or Boolean cells.'}
    if(!value)return ''
    const formatId=styles[+c.getAttribute('s')]||0
    const mask=formats.get(formatId)
    if(mask&&/^0{1,96}$/.test(mask)&&/^\d+$/.test(value))return value.padStart(mask.length,'0')
    if(formatId&&mask!=='@'&&mask!=='General')return {problem:'Formatted number or date. Convert to text to preserve the displayed ID.'}
    if(!/^-?\d+(\.\d+)?$/.test(value)||value.replace(/\D/g,'').length>15)return {problem:'Convert this ID to text in Excel to preserve its digits.'}
    return value
  }
  function readSheet(path){
    const doc=xml(path),rows=[]
    let total=0
    for(const r of elements(doc,'row')){
      const n=r.hasAttribute('r')?Number(r.getAttribute('r')):rows.length+1
      requireValue(Number.isInteger(n)&&n>0&&n<=maxRows&&!rows[n-1],'Unsupported row numbering. Import a smaller worksheet.')
      const row=rows[n-1]=[]
      for(const c of elements(r,'c')){
        const address=c.getAttribute('r')
        let col=row.length
        if(address){
          const match=/^([A-Z]+)(\d+)$/.exec(address)
          requireValue(match&&+match[2]===n,'Invalid cell address.')
          col=[...match[1]].reduce((i,s)=>i*26+s.charCodeAt(0)-64,0)-1
        }
        const value=readCell(c)
        if(value==='')continue
        requireValue(++total<=maxCells&&col<maxCols&&row[col]===undefined,'Too many cells or repeated cell addresses. Import a smaller table.')
        row[col]=value
      }
    }
    return table(Array.from(rows,row=>row||[]))
  }
  const sheets=[]
  for(const item of elements(xml('xl/workbook.xml'),'sheet')){
    const id=Array.from(item.attributes).find(a=>a.localName==='id')?.value
    if(!rels.has(id)||['hidden','veryHidden'].includes(item.getAttribute('state')))continue
    sheets.push({title:item.getAttribute('name')||'Sheet '+(sheets.length+1),read:()=>readSheet(rels.get(id))})
  }
  requireValue(sheets.length,'No readable worksheets. Save as .xlsx or CSV.')
  return sheets
}

export function columnName(n){
  let result=''
  do{result=String.fromCharCode(65+n%26)+result;n=Math.floor(n/26)-1}while(n>=0)
  return result
}
export async function sampleSheets(file){
  requireValue(file.size&&file.size<=8*MB,'Choose a nonempty file up to 8 MB.')
  const bytes=new Uint8Array(await file.arrayBuffer())
  if(/\.xlsx$/i.test(file.name))return xlsx(bytes)
  requireValue(/\.(csv|tsv)$/i.test(file.name),'Choose an .xlsx, .csv or .tsv file. Save older .xls files as .xlsx first.')
  const raw=decode(bytes)
  const delimiter=/\.tsv$/i.test(file.name)?'\t':separator(raw)
  return [{title:file.name,read:()=>delimited(raw,delimiter)}]
}
