const fs=require('node:fs'),assert=require('node:assert/strict')
const {chromium}=require('playwright'), gel=require('./gel.cjs')
;(async()=>{
  const html=fs.readFileSync('build/index.html')
  assert.ok(fs.readFileSync('Gelmark-2.3.exe').includes(html))
  assert.doesNotMatch(html.toString(),/\.pptx|PowerPoint/i)
  const browser=await chromium.launch({channel:'msedge',headless:true})
  const page=await browser.newPage({viewport:{width:1350,height:910}})
  const errors=[]
  page.on('pageerror',e=>{errors.push(e);console.error(e)})
  page.on('console',m=>{if(m.type()==='warning')console.log(m.text())})
  page.setDefaultTimeout(9000)
  const click=x=>page.locator(x).click()
  try {
    await page.context().setOffline(true)
    await page.route('https://gelmark.invalid/**',route=>route.fulfill({contentType:'text/html',body:html}))
    await page.addInitScript(()=>{
      window.files=[]
      const bridge=window.chrome.webview=new EventTarget()
      bridge.postMessage=msg=>{
        if(msg.startsWith('jpg:')){
          const req=JSON.parse(msg.slice(4))
          if(!window.cancelSave)window.files.push(req)
          bridge.dispatchEvent(new MessageEvent('message',{data:{type:'save',saved:!window.cancelSave}}))
        }else if(msg.startsWith('xlsx:')){
          window.xlsx=msg.slice(5)
          bridge.dispatchEvent(new MessageEvent('message',{data:{type:'excel',saved:true}}))
        }else if(['dirty','clean'].includes(msg))window.state=msg
      }
    })
    await page.goto('https://gelmark.invalid/index.html')
    await page.check('#autosaveHome')
    const load=async file=>{
      await page.locator('#files').setInputFiles([file])
      await page.waitForSelector('#export:enabled',{timeout:25000})
    }
    await page.screenshot({path:'build/start.png'})
    await load(await gel(page))
    await page.locator('[aria-label="A02 sample ID"]').fill('305')
    await page.locator('[aria-label="A02 genotype"]').fill('+/+')
    await page.locator('[aria-label="A05 sample ID"]').fill('306')
    await click('#analyze');await click('#skipLadder')
    await page.locator('#noBandLabel').fill('ND')
    await click('#accept');await click('#accept')
    assert.equal(await page.locator('[aria-label="A05 genotype"]').inputValue(),'ND')
    // A previously accepted empty lane must never approve a new label.
    await click('#reviewRow')
    await page.locator('[data-pick="10"]').check()
    await click('#accept')
    await click('#reviewRow')
    assert.ok(await page.locator('[data-pick="10"]').isChecked())
    await click('#previousStep')
    await page.locator('#noBandLabel').fill('NEW')
    await click('#accept')
    assert.equal(await page.locator('[data-pick="10"]').isChecked(),false)
    await click('#cancel')
    await require('./review.cjs')(page)
    await require('./workbench.cjs')(page)
    await click('#date');await page.locator('#dateInput').fill('2026-12-23');await click('#accept')
    await click('#export')
    await page.screenshot({path:'build/preview.png'})
    await page.evaluate(()=>window.cancelSave=true)
    await click('#accept')
    await page.waitForSelector('#accept:enabled')
    assert.equal(await page.evaluate(()=>window.state),'dirty')
    await page.evaluate(()=>window.cancelSave=false)
    await click('#accept')
    await page.waitForSelector('#modal',{state:'hidden'})
    assert.equal(await page.evaluate(()=>window.state),'clean')
    await load(await gel(page,7,true))
    await require('./workbench.cjs').checkLight(page)
    await click('#export');await click('#prev');await click('#next');await click('#accept')
    await page.waitForSelector('#modal',{state:'hidden'})
    const files=await page.evaluate(()=>window.files)
    assert.deepEqual(files.map(f=>[f.index,f.count]),[[0,1],[0,2],[1,2]])
    assert.equal(files[0].data,files[1].data)
    for(const f of files){
      const bytes=Buffer.from(f.data,'base64')
      assert.equal(bytes.readUInt16BE(),0xffd8)
      assert.deepEqual([...bytes.subarray(13,18)],[1,0,144,0,144])
      assert.ok(f.name.endsWith(' - annotated.jpg'))
      fs.writeFileSync('build/'+f.index+'.jpg',bytes)
    }
    await require('./workspace.cjs')(page,load)
    assert.deepEqual(errors,[])
    console.log('PASS: offline Windows UI, labels, no-band, date, cancel, single and batch JPGs, 144 dpi')
  }catch(e){
    console.error(await page.locator('body').innerText().then(t=>t.slice(-700)))
    await page.screenshot({path:'build/error.png'})
    throw e
  }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
