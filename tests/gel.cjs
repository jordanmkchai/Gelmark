const example=require('../src/example.cjs')
module.exports=async function gel(page,angle=0,light=false){
  const image=await page.evaluateHandle(example,{angle,light})
  const png=await image.evaluate(c=>c.toDataURL().split(',')[1])
  await image.dispose()
  return {name:'test-'+angle+'.png',buffer:Buffer.from(png,'base64'),mimeType:'image/png'}
}
