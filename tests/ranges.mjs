import assert from 'node:assert/strict'
import {classify,parseRules} from '../src/bands.js'

const patterns=[{bp:'300',label:'Cre'},{bp:'200',label:'+'},{bp:'300 + 200',label:'Both'}]
const defaults=parseRules(patterns,{},'ND')
const ladder={i:0,marks:[{d:250,bp:100},{d:50,bp:800}]}
// Invert the fixture's scale to test fractional estimates between markers.
const band=bp=>({d:250-200*Math.log(bp/100)/Math.log(8)})
function call(sizes,settings=defaults,flags={}){
  const bands=sizes.map(band)
  if(bands.length)Object.assign(bands[0],flags)
  return classify([{bands:[]},{bands}],[ladder],settings)[1]
}
for(const [bp,label] of [
  [189.99,''],[190,'+'],[199,'+'],[200,'+'],[255,'+'],[299.99,'+'],
  [300,'Cre'],[350,'Cre'],[400,'Cre'],[400.01,'']
])assert.equal(call([bp]).label,label,String(bp))

assert.equal(call([215,310]).label,'Both')
assert.equal(call([299.84]).boundary,true)
assert.equal(call([300]).boundary,true)
assert.equal(call([302.01]).boundary,false)
assert.equal(call([300],parseRules(patterns,{},'',0)).boundary,false)
assert.equal(call([295],parseRules(patterns,{},'',5)).boundary,true)
assert.throws(()=>parseRules(patterns,{},'',-1),/warning distance/)
assert.equal(call([215,250]).label,'')
assert.equal(call([215,310,350]).label,'')
assert.equal(call([]).label,'ND')
const faint=call([218,325],defaults,{weak:true})
assert.equal(faint.label,'Both')
assert.equal(faint.faint,true)
assert.equal(call([180],defaults,{weak:true}).label,'')
assert.equal(call([250],defaults,{irregular:true,weak:true}).label,'')
assert.equal(call([850],defaults,{weak:true}).why,'Outside ladder')
assert.equal(classify([{bands:[],readable:false}],[],defaults)[0].label,'')
assert.equal(classify([{bands:[{weak:true}]}],[],parseRules([],{},'ND'))[0].label,'')

const shifted=parseRules(patterns,{200:{from:175},300:{from:295,to:380}})
assert.equal(call([175,295],shifted).label,'Both')
assert.equal(call([294.99],shifted).label,'+')
assert.equal(call([381],shifted).label,'')
const gap=parseRules(patterns,{200:{to:250}})
assert.equal(call([250],gap).label,'+')
assert.equal(call([275],gap).label,'')
const uneven=parseRules([...patterns,{bp:'450',label:'Third'}])
assert.equal(call([449],uneven).label,'Cre')
assert.equal(call([600],uneven).label,'Third')
assert.equal(call([601],uneven).label,'')
const single=parseRules([{bp:'200',label:'Single'}])
assert.equal(call([210],single).label,'Single')
assert.equal(call([211],single).label,'')
assert.throws(()=>parseRules(patterns,{200:{to:305}}),/overlap/)
assert.throws(()=>parseRules(patterns,{300:{from:305}}),/include/)
assert.throws(()=>parseRules(patterns,{300:{to:''}}),/positive/)
assert.throws(()=>parseRules([...patterns,{bp:'200,300',label:'Duplicate'}]),/only one/)
console.log('PASS: range boundaries, overrides, combined rules and faint matches')
