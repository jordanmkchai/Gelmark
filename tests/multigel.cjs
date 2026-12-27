// Synthetic samples only. Exercise the real offline builds in separate profiles.
const fs=require('node:fs'),assert=require('node:assert/strict')
const {chromium}=require('playwright')
const {zipSync,unzipSync,strToU8,strFromU8}=require('fflate')
const {PDFDocument}=require('pdf-lib')
const id=n=>String(n).padStart(3,'0')
const ids=Array.from({length:96},(_,i)=>id(i+1))
const csv=text=>({name:'IDs.csv',mimeType:'text/csv',buffer:Buffer.from(text)})
function workbook(){
  const ns='xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"'
  const wrap=text=>strToU8('<?xml version="1.0" encoding="UTF-8"?>'+text)
  const files={
    'xl/workbook.xml':wrap('<workbook '+ns+' xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="Notes" r:id="rId1"/><sheet name="IDs" r:id="rId2"/></sheets></workbook>'),
    'xl/_rels/workbook.xml.rels':wrap('<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Target="/xl/worksheets/sheet1.xml"/><Relationship Id="rId2" Target="worksheets/sheet2.xml"/></Relationships>'),
    'xl/sharedStrings.xml':wrap('<sst '+ns+'><si><t>Sample ID</t></si><si><r><t>00</t></r><r><t>2</t></r></si></sst>'),
    'xl/styles.xml':wrap('<styleSheet '+ns+'><numFmts><numFmt numFmtId="165" formatCode="000"/></numFmts><cellXfs><xf numFmtId="0"/><xf numFmtId="165"/></cellXfs></styleSheet>'),
    'xl/worksheets/sheet1.xml':wrap('<worksheet '+ns+'><sheetData><row r="1"><c r="A1" t="inlineStr"><is><t>Notes</t></is></c></row><row r="2"><c r="A2"><f>2+2</f><v>4</v></c></row></sheetData></worksheet>'),
    'xl/worksheets/sheet2.xml':wrap('<worksheet '+ns+'><sheetData><row r="1"><c r="A1" t="inlineStr"><is><t>Plate well</t></is></c><c r="C1" t="s"><v>0</v></c></row>'+
      ids.map((v,i)=>{
        const n=i+2,w=String.fromCharCode(65+Math.floor(i/12))+(i%12+1)
        return '<row r="'+n+'"><c r="A'+n+'" t="inlineStr"><is><t>'+w+'</t></is></c><c r="C'+n+'" '+(i===1?'t="s"><v>1':'s="1"><v>'+(i+1))+'</v></c></row>'
      }).join('')+'</sheetData></worksheet>')
  }
  return {name:'experiment.xlsx',mimeType:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',buffer:Buffer.from(zipSync(files))}
}
async function fixture26(page){
  const png=await page.evaluate(()=>{
    const c=document.createElement('canvas');c.width=1000;c.height=360
    const ctx=c.getContext('2d')
    ctx.fillStyle='#222';ctx.fillRect(0,0,c.width,c.height)
    for(let i=0;i<26;i++){
      const x=50+i*36,y=60
      ctx.fillStyle='#080808';ctx.fillRect(x-11,y-3,22,6)
      ctx.fillStyle='#171717';ctx.fillRect(x-8,y-1,16,2)
      ctx.fillStyle='#383838';ctx.fillRect(x-10,y+4,20,1)
      for(const d of i===0||i===25?[40,70,110,150,180,230]:[i%2?70:110]){
        ctx.fillStyle='#aaa';ctx.fillRect(x-10,y+d,20,4)
      }
    }
    return c.toDataURL().split(',')[1]
  })
  return {name:'photo.png',buffer:Buffer.from(png,'base64'),mimeType:'image/png'}
}
;(async()=>{
  const browser=await chromium.launch({channel:'msedge',headless:true})
  try{
    for(const desktop of [false,true]){
      const page=await browser.newPage({viewport:{width:1350,height:900},acceptDownloads:true})
      const url='https://gelmark.invalid/',errors=[],requests=[]
      const html=fs.readFileSync('build/'+(desktop?'index':'Gelmark')+'.html')
      const q=s=>page.locator(s),click=s=>q(s).click(),field=s=>page.getByLabel(s,{exact:true})
      const fill=async(s,v)=>{await q(s).fill(v);await q(s).blur()}
      const choose=(s,v)=>q(s).selectOption(v)
      const load=async f=>{
        await q('#sampleSheet').setInputFiles(f)
        await q('#importApply').waitFor()
      }
      const download=async s=>{
        const [file]=await Promise.all([page.waitForEvent('download'),click(s)])
        return fs.readFileSync(await file.path())
      }
      const lane=async w=>q('[data-slot="'+w+'"] output').innerText()
      const tab=n=>click('[data-gel="'+(n-1)+'"]')
      page.setDefaultTimeout(11000)
      page.on('pageerror',e=>errors.push(e.message))
      await page.context().setOffline(true)
      await page.route('**/*',route=>{
        if(route.request().url()===url)return route.fulfill({body:html,contentType:'text/html'})
        if(/^https?:/.test(route.request().url()))requests.push(route.request().url())
        return route.abort()
      })
      await page.addInitScript(desktop=>{
        window.print=()=>window.printed=true
        window.showSaveFilePicker=undefined
        if(!desktop)return
        const bridge=window.chrome.webview=new EventTarget()
        const emit=data=>bridge.dispatchEvent(new MessageEvent('message',{data}))
        bridge.postMessage=m=>{
          if(m.startsWith('xlsx:')){window.book=m.slice(5);emit({type:'excel',saved:true})}
          if(m.startsWith('pdf:')){window.pdf=m.slice(13);emit({type:'pdf',saved:true})}
          if(m.startsWith('project:start:')){window.chunks=[];emit({type:'project',status:'ready'})}
          if(m.startsWith('project:data:')){window.chunks.push(m.slice(13));emit({type:'project',status:'ready'})}
          if(m==='project:finish'){window.complete=true;emit({type:'project',status:'saved'})}
        }
      },desktop)
      try{
        await page.goto(url)
        const photo=await fixture26(page)
        await click('#openBench')
        await fill('#planTitle','96 samples · 4 gels')
        await fill('#gelRows','1')
        await fill('#gelLanes','26')
        await field('Role A01').selectOption('ladder')
        await field('Role A26').selectOption('ladder')
        await click('#fitSeries')
        assert.equal(await q('#gelCount').inputValue(),'4')
        // Invalid and duplicate plate addresses must leave the map alone.
        for(const raw of ['Well,Sample ID\nA1,AA\nA01,BB','Well,ID\nA13,AA','ID\n'+ids.join('\n')+'\n097']){
          await load(csv(raw))
          assert.ok(await q('#importApply').isDisabled())
          await click('#importBack')
          assert.equal(await field('Plate A01').inputValue(),'')
        }
        await load(csv('\uFEFFWell,Sample ID,Comments\r\nA1,"x,y","line1\nline2"\r\nB03,"00""7",two\r\nA2,"x,y",three'))
        assert.match(await q('#importSummary').innerText(),/repeated/)
        await click('#importApply')
        assert.equal(await field('Plate A01').inputValue(),'x,y')
        assert.equal(await field('Plate B03').inputValue(),'00"7')
        await click('#approveRepeats')
        assert.match(await q('#repeatNotice').innerText(),/Intentional/)
        if(desktop){
          await load(workbook())
          assert.ok(await q('#importApply').isDisabled())
          assert.match(await q('#importSummary').innerText(),/Formula/)
          await choose('#importSheet','1')
          assert.equal(await q('#importId').inputValue(),'2')
          assert.equal(await q('#importWell').inputValue(),'0')
        }else await load(csv('Sample ID;Comments\r\n'+ids.map(i=>i+';sample').join('\r\n')))
        assert.equal(await q('#importPreview tbody tr').count(),96)
        assert.ok(await q('#importApply').isDisabled())
        await q('#importReplace').check()
        await click('#importApply')
        assert.equal(await field('Plate A01').inputValue(),'001')
        assert.equal(await field('Plate A02').inputValue(),'002')
        assert.equal(await field('Plate H12').inputValue(),'096')
        assert.match(await q('#benchSummary').innerText(),/96 \/ 96/)
        await click('.platePanel summary')
        for(let i=1;i<=4;i++){
          await tab(i)
          assert.equal(await lane('A01'),'Ladder')
          assert.equal(await lane('A02'),id(1+24*(i-1)))
          assert.equal(await lane('A25'),id(24*i))
          assert.equal(await lane('A26'),'Ladder')
        }
        await q('#allRoles').uncheck()
        await field('Role A25').selectOption('positive')
        assert.match(await q('#benchSummary').innerText(),/1 unassigned/)
        await tab(1)
        assert.equal(await lane('A25'),'024')
        await tab(4)
        await field('Role A25').selectOption('sample')
        await click('[data-assign="A02"]')
        await choose('#chosenSource','A01')
        await click('#copySource')
        assert.match(await q('#repeatNotice').innerText(),/001/)
        assert.match(await q('#benchSummary').innerText(),/1 unassigned/)
        assert.equal(await lane('A03'),'074')
        page.once('dialog',d=>d.accept())
        await click('#resetSources')
        await click('[data-assign="A02"]')
        await choose('#chosenSource','A01')
        await click('#swapSource')
        assert.equal(await lane('A02'),'001')
        await tab(1)
        assert.equal(await lane('A02'),'073')
        assert.equal(await lane('A03'),'002')
        await click('[data-assign="A02"]')
        await choose('#chosenSource','A01')
        await click('#swapSource')
        assert.equal(await lane('A02'),'001')
        await click('#planSave')
        const code=await q('#planPicker').inputValue()
        assert.equal(code.length,8)
        if(!desktop){
          const planOnly=await download('#planProject')
          assert.equal(planOnly.readUInt32BE(8),2)
          const snapshot=JSON.parse(planOnly.subarray(48,48+planOnly.readUInt32BE(12)))
          assert.equal(snapshot.gels.length,0)
          assert.equal(snapshot.plans[0].extraGels.length,3)
          fs.writeFileSync('build/Example-96.gelmark',planOnly)
        }
        await click('#planPrint')
        assert.equal(await q('.benchPage').count(),5)
        assert.equal(await q('.benchPage rect').count(),200)
        const pages=await q('.benchPage').allTextContents()
        for(let n=1;n<=4;n++)assert.ok(pages[n].includes('Gel '+n+' of 4')&&pages[n].includes(code)&&pages[n].includes(id(24*n)))
        let pdf
        if(desktop){
          await click('#planPdf')
          await page.waitForFunction(()=>window.pdf)
          pdf=Buffer.from(await page.evaluate(()=>window.pdf),'base64')
        }else pdf=await download('#planPdf')
        assert.equal((await PDFDocument.load(pdf)).getPageCount(),5)
        fs.writeFileSync('build/multi-'+(desktop?'windows':'web')+'.pdf',pdf)
        for(const width of [360,390,768,1350]){
          await page.setViewportSize({width,height:900})
          assert.ok(await q('#modal').evaluate(el=>el.scrollWidth<=el.clientWidth))
          assert.ok(await q('#buttons').evaluate(el=>el.scrollWidth<=el.clientWidth))
          if(!desktop&&width===390)await page.screenshot({path:'build/multi-mobile.png'})
        }
        const [picker]=await Promise.all([page.waitForEvent('filechooser'),click('#planUpload')])
        const series=[3,1,4,2]
        await picker.setFiles(series.map((n,i)=>({...photo,name:i?'run-gel-'+n+'.png':'unlabelled.png'})))
        for(const [i,n] of series.entries()){
          await page.waitForFunction(name=>document.getElementById('modal').open&&document.getElementById('imageName')?.textContent===name,i?'run-gel-'+n+'.png':'unlabelled.png')
          assert.equal(await field('A02 sample ID').inputValue(),'')
          if(!i){
            assert.ok(await q('#accept').isDisabled())
            await choose('#matchGel','3')
          }else assert.ok(await q('#matchGel option[value="3"]').isDisabled())
          assert.equal(await q('#matchGel').inputValue(),String(n))
          assert.match(await q('[data-pos="1"]').innerText(),new RegExp(id((n-1)*24+1)))
          await click('#accept')
        }
        await q('#modal').waitFor({state:'hidden'})
        assert.equal(await field('A25 sample ID').inputValue(),'048')
        const exportBook=async()=>{
          let b
          if(desktop){
            await click('#excel')
            await page.waitForFunction(()=>window.book)
            b=Buffer.from(await page.evaluate(()=>window.book),'base64')
          }else b=await download('#excel')
          fs.writeFileSync('build/multi-results.xlsx',b)
          return strFromU8(unzipSync(b)['xl/worksheets/sheet1.xml'])
        }
        const sheet=await exportBook()
        assert.ok(sheet.includes('Gel number'))
        const rows=sheet.split('<row r="').slice(2)
        assert.equal(rows.length,104)
        for(const [i,row] of rows.entries()){
          const n=series[Math.floor(i/26)],lane=i%26
          assert.ok(row.includes('r="V'+(i+2)+'"'))
          assert.ok(row.includes('>'+n+'</t></is></c></row>'))
          assert.ok(row.includes('>'+code+'</t>'))
          if(lane>0&&lane<25)assert.ok(row.includes('>'+id(24*(n-1)+lane)+'</t>'))
        }
        let project
        if(desktop){
          await click('#saveProject')
          await page.waitForFunction(()=>window.complete)
          project=Buffer.concat((await page.evaluate(()=>window.chunks)).map(c=>Buffer.from(c,'base64')))
        }else project=await download('#saveProject')
        const data=JSON.parse(project.subarray(48,48+project.readUInt32BE(12)))
        assert.equal(data.plans.length,1)
        assert.deepEqual(data.gels.map(g=>g.gelNumber),series)
        await page.reload()
        await click('[data-plan="0"]')
        await tab(3)
        assert.equal(await lane('A02'),'049')
        await click('#close')
        // Use a fresh origin so a missing plan in the file cannot be masked by the saved copy.
        const clean='https://second.invalid/'
        await page.route(clean,route=>route.fulfill({body:html,contentType:'text/html'}))
        await page.goto(clean)
        await q('#projectFile').setInputFiles({name:'experiment.gelmark',buffer:project,mimeType:'application/octet-stream'})
        await q('#export:enabled').waitFor()
        if(desktop)await page.evaluate(()=>window.book=null)
        assert.equal(await exportBook()===sheet,true)
        await click('[data-index="0"]')
        await click('#matchBench')
        assert.equal(await q('#matchGel').inputValue(),'3')
        await click('#cancel')
        await page.reload()
        await click('#openBench')
        await fill('#planTitle','Grid test')
        const grid=[' ,1,2,3,4,5,6,7,8,9,10,11,12',...Array.from({length:8},(_,i)=>String.fromCharCode(65+i)+','+ids.slice(12*i,12*i+12).join(','))].join('\n')
        await load(csv(grid))
        assert.equal(await q('#importOrder').inputValue(),'grid')
        await click('#importApply')
        assert.equal(await field('Plate H12').inputValue(),'096')
        await q('#planMode').selectOption('gel')
        await fill('#gelCount','2')
        await field('Role A01').selectOption('ladder')
        await load(csv('Sample ID\n'+ids.slice(0,46).join('\n')))
        assert.equal(await q('#importPreview tbody tr').count(),46)
        await click('#importApply')
        assert.equal(await field('Gel A02').inputValue(),'001')
        await tab(2)
        assert.equal(await field('Gel A02').inputValue(),'024')
        await load(csv('Sample ID\nOne\n\nThree'))
        await q('#importReplace').check()
        await click('#importApply')
        await tab(1)
        assert.equal(await field('Gel A03').inputValue(),'')
        assert.equal(await field('Gel A04').inputValue(),'Three')
        assert.deepEqual(requests,[])
        assert.deepEqual(errors,[])
        console.log('PASS',desktop?'Windows UI':'Web','96 IDs, 4 gels × 26 lanes, repeats, swaps, imports, 5 pages, 4 images matched out of order, Excel and portable project')
      }catch(e){
        console.error((await q('body').innerText()).slice(-430),errors)
        await page.screenshot({path:'build/multi-error.png'})
        throw e
      }finally{await page.close()}
    }
  }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
