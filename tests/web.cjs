// Run the standalone browser build, without Windows or a simulated desktop bridge.
const assert=require('node:assert/strict')
const fs=require('node:fs')
const {chromium}=require('playwright')
const {unzipSync,strFromU8}=require('fflate')
const fixture=require('./gel.cjs')

;(async()=>{
  const browser=await chromium.launch({channel:'msedge',headless:true})
  const page=await browser.newPage({viewport:{width:1280,height:840},acceptDownloads:true})
  const html=fs.readFileSync('build/Gelmark.html')
  const url=process.argv[2]||'https://gelmark.invalid/gelmark-app/'
  const errors=[],outbound=[]
  page.setDefaultTimeout(15000)
  page.on('pageerror',e=>errors.push(e.message))
  const click=s=>page.locator(s).click()
  async function download(s){
    const [item]=await Promise.all([page.waitForEvent('download'),click(s)])
    return {name:item.suggestedFilename(),data:fs.readFileSync(await item.path())}
  }
  try{
    if(!process.argv[2]){
      await page.context().setOffline(true)
      await page.route(url,r=>r.fulfill({contentType:'text/html',body:html}))
    }
    const response=await page.goto(url,{waitUntil:'load',timeout:35000})
    assert.ok(response.ok())
    assert.equal(await page.locator('.projectLink').getAttribute('href'),'/gelmark')
    await page.route('**/*',r=>{
      const req=r.request()
      if(/^https?:/.test(req.url())&&req.url()!==url&&req.resourceType()!=='document'){
        outbound.push(req.method()+' '+new URL(req.url()).pathname)
        return r.abort()
      }
      return r.fallback()
    })
    for(const width of [390,1280]){
      await page.setViewportSize({width,height:840})
      assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth))
      await page.screenshot({path:'build/web-'+width+'.png'})
    }
    assert.equal(await page.isChecked('#autosaveHome'),false)
    await page.check('#autosaveHome')
    await click('#trySample')
    await page.locator('#export:enabled').waitFor()
    assert.match(await page.locator('#found').innerText(),/24 wells/)
    const id=page.getByLabel('A02 sample ID',{exact:true})
    await id.fill('0042')
    await click('#analyze')
    await click('#skipLadder')
    await page.locator('#noBandLabel').fill('ND')
    await click('#accept')
    await page.locator('#currentWell').waitFor()
    await click('#accept')
    await page.waitForFunction(()=>document.getElementById('draftStatus').textContent==='Saved locally')
    const book=await download('#excel')
    assert.match(book.name,/\.xlsx$/)
    assert.ok(strFromU8(unzipSync(book.data)['xl/worksheets/sheet1.xml']).includes('0042'))
    await click('#export')
    const jpg=await download('#accept')
    assert.match(jpg.name,/\.jpg$/)
    assert.equal(jpg.data.readUInt16BE(0),0xffd8)
    await page.locator('#modal').waitFor({state:'hidden'})
    await page.reload()
    await click('[data-resume="0"]')
    await page.locator('#export:enabled').waitFor()
    assert.equal(await id.inputValue(),'0042')
    const same=await fixture(page)
    await page.locator('#files').setInputFiles([same,same])
    await page.waitForFunction(()=>document.getElementById('total').textContent==='3')
    await click('#export')
    const archive=await download('#accept')
    assert.match(archive.name,/\.zip$/)
    const images=unzipSync(archive.data)
    assert.equal(Object.keys(images).length,3)
    for(const file of Object.values(images))assert.equal(Buffer.from(file).readUInt16BE(0),0xffd8)
    assert.deepEqual(errors,[])
    assert.deepEqual(outbound,[])
    console.log('PASS: web sample, review, local resume, Excel, JPG, ZIP with duplicate filenames, no data requests')
  }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
