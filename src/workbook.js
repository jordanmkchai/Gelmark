import {saveDocument} from './save-document.js'
import {linkedEntry} from './bench.js'
import {zipSync,strToU8} from 'fflate'
import {groupAt} from './bands.js'
import {name} from './layout.js'

const xml=s=>String(s).replace(/[\x00-\x08\x0b\x0c\x0e-\x1f\ufffe\uffff]/g,'').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;')
const main='http://schemas.openxmlformats.org/spreadsheetml/2006/main'
const rel='http://schemas.openxmlformats.org/officeDocument/2006/relationships'
const packageRel='http://schemas.openxmlformats.org/package/2006/relationships'
const header=['Image','Date','Well','Sample ID','Genotype','Estimated bp','Rule (bp)','Review status','Band edits','Image ID','Gelmark version','Row settings','Edited positions (px)']
function* records(gels){
  const mapped=gels.some(g=>g.rows.some(row=>row.bench))
  const mixed=gels.some(g=>g.rows.some(row=>row.analysis?.ruleGroups?.length))
  const headers=mapped?[...header,'Bench plan','Plan code','Plan date','Plate well','Planned lane','Planned ID','Lane role','Plan check','Gel number']:[...header]
  if(mixed)headers.push('Rule set')
  yield headers
  for(const g of gels)for(const [k,row] of g.rows.entries()){
    const a=row.analysis
    const settings=new Map()
    if(a){
      const ladders=a.ladders.map(l=>({well:name(k,l.i),marks:l.marks.map(m=>[m.d,m.bp])}))
      for(const set of [a,...a.ruleGroups||[]]){
        const {rules,limits,noBandLabel,warning}=set
        settings.set(set,JSON.stringify({rules,limits,noBandLabel,warning,ladders}))
      }
    }
    for(let i=0;i<row.n;i++){
      const [id,label]=row.cells[i],r=row.review?.[i]
      const ref=row.analysis?.ladders.find(l=>l.i===i)
      const auto=label&&row.autoCalls?.[i]===label
      const status=ref?'Ladder':label&&!auto?'Manual':!r?'Not analysed':
        auto?'Approved · '+r.why:r.decision==='blank'?'Left blank · '+r.why:r.label?'Not applied · '+r.why:r.why
      const values=ref?ref.marks.filter(m=>m.bp).map(m=>m.bp):r?.values.map(v=>v==null?'?':+v.toFixed(2))||[]
      const set=a&&groupAt(a,i)
      const fields=[g.name,g.date,name(k,i),id,label,values.join(', '),r?.sizes?.join(' + ')||'',status,a?.edits?.[i]?'Yes':'',
        g.imageId,GELMARK_VERSION,settings.get(set||a)||'',a?.edits?.[i]?.map(m=>m.d).join(', ')||'']
      if(mapped){
        const b=linkedEntry(g,k,i)
        fields.push(...(b?[b.title,b.code,b.date,b.from,b.well,b.id,b.role,b.changed?'Check mapping':b.well===b.actual?'Confirmed':'Moved',String(b.gelNumber||1)]:Array(9).fill('')))
      }
      if(mixed)fields.push(!a||ref?'':set?.title||'Default')
      yield fields
    }
  }
}
export function workbook(gels){
  const files={}
  const add=(file,text)=>files[file]=strToU8('<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'+text)
  const mime='application/vnd.openxmlformats-officedocument.spreadsheetml.'
  add('[Content_Types].xml','<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">'+
    '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>'+
    '<Override PartName="/xl/workbook.xml" ContentType="'+mime+'sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="'+mime+'worksheet+xml"/>'+
    '<Override PartName="/xl/styles.xml" ContentType="'+mime+'styles+xml"/></Types>')
  function relationships(path,items){
    add(path,'<Relationships xmlns="'+packageRel+'">'+items.map(([type,target],i)=>'<Relationship Id="rId'+(i+1)+'" Type="'+rel+'/'+type+'" Target="'+target+'"/>').join('')+'</Relationships>')
  }
  relationships('_rels/.rels',[['officeDocument','xl/workbook.xml']])
  relationships('xl/_rels/workbook.xml.rels',[['worksheet','worksheets/sheet1.xml'],['styles','styles.xml']])
  add('xl/workbook.xml','<workbook xmlns="'+main+'" xmlns:r="'+rel+'"><sheets><sheet name="Annotations" sheetId="1" r:id="rId1"/></sheets></workbook>')
  add('xl/styles.xml','<styleSheet xmlns="'+main+'"><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font></fonts>'+
    '<fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FF263CE1"/><bgColor indexed="64"/></patternFill></fill></fills>'+
    '<borders count="1"><border/></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>'+
    '<cellXfs count="2"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFill="1" applyFont="1"/></cellXfs>'+
    '<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>')
  const widths=[32,15,10,20,20,28,20,36,15,40,18,48,28]
  if(gels.some(g=>g.rows.some(row=>row.bench)))widths.push(32,15,15,14,16,20,14,20,14)
  const cols=widths.map((width,i)=>'<col min="'+(i+1)+'" max="'+(i+1)+'" width="'+width+'" customWidth="1"/>').join('')
  const rows=[]
  for(const record of records(gels)){
    const n=rows.length+1
    if(n>1048576)throw Error('Too many wells for one Excel sheet.')
    // Explicit inline strings preserve leading zeros and formula-like labels.
    const cells=record.map((value,i)=>{
      if(value.length>32767)throw Error('One field exceeds the Excel limit of 32,767 characters.')
      return '<c r="'+String.fromCharCode(65+i)+n+'" s="'+(n===1?1:0)+'" t="inlineStr"><is><t xml:space="preserve">'+xml(value)+'</t></is></c>'
    })
    rows.push('<row r="'+n+'">'+cells.join('')+'</row>')
  }
  add('xl/worksheets/sheet1.xml','<worksheet xmlns="'+main+'"><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>'+
    '<cols>'+cols+'</cols><sheetData>'+rows.join('')+'</sheetData><autoFilter ref="A1:'+String.fromCharCode(64+widths.length)+rows.length+'"/></worksheet>')
  return zipSync(files)
}
export async function saveExcel(gels){
  return saveDocument(workbook(gels))
}
