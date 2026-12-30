// Preconfigure a combined template before loading a synthetic gel.
const assert=require('node:assert/strict'),fs=require('node:fs')
const {chromium}=require('playwright')
const fixture=require('./gel.cjs')
;(async()=>{
  const browser=await chromium.launch({channel:'msedge',headless:true})
  try{
    for(const desktop of [false,true]){
      const page=await browser.newPage({viewport:{width:1280,height:830},acceptDownloads:true})
      const errors=[]
      page.on('pageerror',e=>{errors.push(e.message);console.error(e.message)})
      page.setDefaultTimeout(10000)
      const url='https://gelmark.invalid/'
      await page.context().setOffline(true)
      await page.route(url,r=>r.fulfill({body:fs.readFileSync(desktop?'build/index.html':'build/Gelmark.html'),contentType:'text/html'}))
      await page.addInitScript(desktop=>{
        window.showSaveFilePicker=undefined
        if(!desktop)return
        const bridge=window.chrome.webview=new EventTarget()
        bridge.postMessage=msg=>{
          const send=status=>bridge.dispatchEvent(new MessageEvent('message',{data:{type:'project',status}}))
          if(msg.startsWith('project:start:')){window.blocks=[];send('ready')}
          if(msg.startsWith('project:data:')){window.blocks.push(msg.slice(13));send('ready')}
          if(msg==='project:finish')send('saved')
        }
      },desktop)
      const q=s=>page.locator(s),click=s=>q(s).click(),field=s=>page.getByLabel(s,{exact:true})
      const shot=async name=>{if(!desktop)await page.screenshot({path:'build/quick-'+name+'.png'})}
      await page.goto(url)
      await shot('home')
      await click('#openTemplates')
      await q('#templateName').fill('Reference 100')
      await q('#templateSpacing').selectOption('100')
      await q('#templateCount').fill('1')
      await click('#storeTemplate')
      assert.match(await q('#libraryMessage').innerText(),/number of bands/)
      await q('#templateCount').fill('6')
      assert.match(await q('#sizePreview').innerText(),/100, 200, 300, 400, 500, 600 bp/)
      await field('Rule 1 bp').fill('200')
      await field('Rule 1 genotype').fill('Alpha')
      await field('Rule 2 bp').fill('300')
      await field('Rule 2 genotype').fill('Beta')
      await field('Minimum for 300 bp').fill('295')
      await q('.libraryBody').evaluate(el=>el.scrollTop=0)
      await shot('setup')
      let file
      if(desktop){
        await click('#templateProject')
        await page.waitForFunction(()=>window.blocks?.length&&!document.querySelector('.libraryDialog').inert)
        file=Buffer.concat((await page.evaluate(()=>window.blocks)).map(t=>Buffer.from(t,'base64')))
      }else{
        const [download]=await Promise.all([page.waitForEvent('download'),click('#templateProject')])
        file=fs.readFileSync(await download.path())
      }
      const meta=JSON.parse(file.subarray(48,48+file.readUInt32BE(12)))
      assert.equal(meta.templates.length,1)
      assert.deepEqual(meta.templates[0].ladder,{sizes:[100,200,300,400,500,600],step:100})
      assert.equal(+meta.templates[0].ruleset.limits[300].from,295)
      assert.equal(meta.gels.length,0)
      assert.equal(await page.evaluate(()=>localStorage.length),0)
      await click('#libraryDone')
      const photo=await fixture(page)
      const upload=async()=>{await q('#files').setInputFiles(photo);await q('#export:enabled').waitFor()}
      await upload()
      await q('#gelCombined').selectOption({label:'Reference 100'})
      await q('#lanePicker').waitFor()
      await click('[data-ref="0"]')
      assert.equal(await field('Band 6 size').inputValue(),'600')
      assert.equal(await q('#stepSize').inputValue(),'100')
      await click('#genotypeNow')
      assert.match(await q('#analysisError').innerText(),/confirm/)
      assert.equal(await q('#currentWell').count(),0)
      await q('#verified').check()
      await click('[data-ref="11"]')
      await click('#genotypeNow')
      assert.match(await q('#analysisError').innerText(),/A12.*confirm/)
      await q('#verified').check()
      await shot('confirm')
      await click('#genotypeNow')
      await q('#currentWell').waitFor()
      assert.equal(await q('#wellRules').count(),0)
      assert.equal(await q('[data-result="1"] td strong').textContent(),'Alpha')
      assert.equal(await q('[data-result="2"] td strong').textContent(),'Beta')
      assert.equal(await field('Apply A07').isChecked(),false)
      await click('#previousStep')
      assert.equal(await field('Minimum for 300 bp').inputValue(),'295')
      await click('#accept')
      await click('#accept')
      assert.equal(await field('A02 genotype').inputValue(),'Alpha')
      await page.reload()
      await upload()
      assert.equal(await q('#gelCombined option').count(),2)
      async function openFile(){
        const [picker]=await Promise.all([page.waitForEvent('filechooser'),q('#gelCombined').selectOption('file')])
        await picker.setFiles({name:'Saved.gelmark',buffer:file,mimeType:'application/octet-stream'})
      }
      await openFile()
      await q('#lanePicker').waitFor()
      await click('[data-ref="1"]')
      assert.match(await q('#analysisError').innerText(),/Template has 6 bands/)
      await click('#genotypeNow')
      assert.equal(await q('#currentWell').count(),0)
      await click('#unmark')
      await click('[data-ref="0"]')
      await q('#verified').check()
      await click('#accept')
      assert.equal(await field('Rule 1 genotype').inputValue(),'Alpha')
      await click('#accept')
      await click('#accept')
      await openFile()
      await page.waitForFunction(()=>!document.getElementById('workspace').inert)
      assert.equal(await q('#modal').isVisible(),false)
      assert.equal(await field('A02 genotype').inputValue(),'Alpha')
      assert.deepEqual(errors,[])
      console.log('PASS '+(desktop?'Windows UI':'Web')+' · pre-upload setup, file reuse, direct review, ladder verification, bad counts, faint flags and saved results')
      await page.close()
    }
  }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
