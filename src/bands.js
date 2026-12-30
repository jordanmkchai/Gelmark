// Work in pixels measured from each well, before any on-screen labels.
// A lane profile is a trimmed mean of the middle 44% of the lane, with
// flanking pixels used to suppress horizontal background features.
const mid=a=>a.slice().sort((a,b)=>a-b)[Math.floor(a.length/2)]||0
export function profiles(g,k){
  const r=g.rows[k],next=g.rows[k+1],pitch=(r.x2-r.x)/(r.n-1)
  const {data,width:w,height:h}=g.small.getContext('2d').getImageData(0,0,g.w,g.h)
  const slope=(r.y2-r.y)/(r.x2-r.x)
  const value=(x,y)=>{
    const at=4*(Math.max(0,Math.min(h-1,Math.round(y)))*w+Math.max(0,Math.min(w-1,Math.round(x))))
    const v=(data[at]+2*data[at+1]+data[at+2])/4
    return g.light?255-v:v
  }
  return Array.from({length:r.n},(_,i)=>{
    const x=r.x+i*pitch,y=r.y+i*pitch*slope
    const end=next?next.y+(x-next.x)*(next.y2-next.y)/(next.x2-next.x):(g.trim?g.crop.y+g.crop.h:h)
    const bottom=Math.min(h-1,end-(next ? .25 : .06)*pitch)
    const length=Math.max(0,Math.floor(bottom-y))
    const raw=[],centres=[]
    for(let d=0;d<length;d++){
      const cx=x-d*slope
      const at=u=>value(cx+u*pitch,y+d+u*pitch*slope)
      const bins=Array.from({length:11},(_,j)=>at((j-5)*.044)).sort((a,b)=>a-b)
      const center=bins.slice(2,9).reduce((a,b)=>a+b,0)/7
      const edge=(at(-.45)+at(.45)+at(-.42)+at(.42))/4
      raw.push(center-edge*.65);centres.push(center)
    }
    // An unreadable or cut-off lane is not evidence of a missing band.
    const endX=x-length*slope
    const readable=length>=Math.max(10,pitch*.6)&&y>=0&&
      Math.min(x,endX)>=pitch*.22&&Math.max(x,endX)<w-pitch*.22
    return {x,y,length,slope,pitch,readable,bands:peaks(raw,centres,pitch)}
  })
}
function peaks(raw,centres,p){
  if(raw.length<10)return []
  const y=raw.map((v,j)=>(2*v+(raw[j-1]??v)+(raw[j+1]??v))/4)
  const noise=Math.max(1,mid(y.slice(1).map((v,i)=>Math.abs(y[i]-v))))
  const range=Math.max(6,Math.round(Math.min(.52*p,y.length*.17)))
  const threshold=Math.max(5,noise*4)
  const hits=[]
  for(let j=Math.max(3,Math.ceil(Math.min(.34*p,y.length*.13)));j<y.length-3;j++){
    if(y[j]<y[j-1]||y[j]<=y[j+1])continue
    const a=Math.max(0,j-range),b=Math.min(j+range,y.length-1)
    const base=Math.max(Math.min(...y.slice(a,j)),Math.min(...y.slice(j+1,b+1)))
    const prominence=y[j]-base
    const local=centres[j]-Math.max(Math.min(...centres.slice(a,j)),Math.min(...centres.slice(j+1,b+1)))
    if(prominence<threshold||local<threshold*.7)continue
    let left=j,right=j,sum=0,pos=0
    while(left>a&&y[left-1]>base+prominence*.48)left--
    while(right<b&&y[right+1]>base+prominence*.48)right++
    for(let t=left;t<=right;t++){const weight=y[t]-base;sum+=weight;pos+=weight*t}
    const width=right-left+1
    hits.push({d:pos/sum,strength:prominence,width,weak:prominence<Math.max(16,noise*9),
      irregular:width>Math.max(8,p*.44)||width<2})
  }
  const chosen=[]
  for(const band of hits.sort((a,b)=>b.strength-a.strength)){
    if(chosen.every(a=>Math.abs(band.d-a.d)>Math.max(2.5,.57*Math.max(band.width,a.width))))chosen.push(band)
  }
  return chosen.sort((a,b)=>b.d-a.d)
}
export function validateLadder(l){
  const marks=l.marks.filter(m=>m.bp!=='')
  if(marks.length<2)return 'Assign at least two known sizes to each ladder.'
  for(let i=0;i<marks.length;i++){
    const m=marks[i],prev=marks[i-1]
    if(!Number.isInteger(+m.bp)||+m.bp<=0||+m.bp>10000000)return 'Use positive whole numbers for band sizes.'
    if(prev&&(+m.bp<=+prev.bp||prev.d-m.d<1))return 'Sizes must increase from bottom to top, with distinct band positions.'
  }
  return ''
}
function sizesOf(spec){
  return /^\d+(?:\s*[+,]\s*\d+)*$/.test(spec)?spec.split(/[+,]/).map(Number).sort((a,b)=>a-b):[]
}
// Derive one interval per distinct size, shared by single and combined rules.
// Store only user edits so adding a band also updates its neighbours.
export function bandRanges(rows,limits={}){
  const sizes=[...new Set(rows.flatMap(row=>sizesOf(row.bp.trim())))].filter(n=>n>=1&&n<=1e7).sort((a,b)=>a-b)
  return sizes.map((bp,i)=>{
    const gap=i?bp-sizes[i-1]:10
    const from=limits[bp]?.from??(i?bp:Math.max(1,bp-10))
    const next=sizes[i+1]
    const to=limits[bp]?.to??limits[next]?.from??next??Math.min(1e7,bp+gap)
    return {bp,from:+from,to:+to}
  })
}
export function parseRules(rows,limits={},noBandLabel='',warning=2){
  if(warning===''||!Number.isFinite(+warning)||+warning<0||+warning>1e7)throw Error('Enter a warning distance in bp. Use 0 to turn warnings off.')
  const rules=[]
  for(const row of rows){
    const spec=row.bp.trim(),label=row.label.trim()
    if(!spec&&!label)continue
    const sizes=sizesOf(spec)
    if(!label||!sizes.length)throw Error('Enter the required band sizes and a genotype for each rule.')
    if(sizes.some(s=>!Number.isInteger(s)||s<1||s>1e7)||new Set(sizes).size!==sizes.length)throw Error('Enter distinct positive sizes in bp.')
    if(rules.some(rule=>rule.sizes.join()===sizes.join()))throw Error('Each band pattern can have only one genotype.')
    rules.push({sizes,label})
  }
  if(noBandLabel.trim())rules.push({sizes:[],label:noBandLabel.trim()})
  if(!rules.length)throw Error('Enter a band size and genotype or a label for No band detected.')
  const ranges=bandRanges(rows,limits)
  for(const [i,{bp,from,to}] of ranges.entries()){
    if(![from,to].every(n=>Number.isInteger(n)&&n>=1&&n<=1e7))throw Error('Use positive whole numbers for range limits.')
    if(from>bp||to<bp)throw Error('The range for '+bp+' bp must include '+bp+' bp.')
    const prev=ranges[i-1]
    if(prev&&(prev.to>from||prev.bp>=from))throw Error('The '+prev.bp+' and '+bp+' bp ranges overlap. Use the same boundary or leave a gap.')
  }
  return {rules,ranges,warning:+warning}
}
// Linear interpolation of log fragment size between adjacent known bands.
// At the endpoints only sub-pixel rounding is accepted. Never extrapolate.
export function estimate(marks,d){
  const known=marks.filter(m=>m.bp!=='')
  for(const m of known)if(Math.abs(m.d-d)<=.5)return +m.bp
  for(let j=1;j<known.length;j++){
    const lo=known[j-1],hi=known[j]
    if(d>=hi.d&&d<=lo.d)return lo.bp*Math.pow(hi.bp/lo.bp,(lo.d-d)/(lo.d-hi.d))
  }
  return null
}
// Groups share measured ladder positions. Each well has exactly one rule set.
export const groupAt=(draft,i)=>draft.ruleGroups?.find(group=>group.wells.includes(i))
export const rulesAt=(parsed,i)=>parsed.byWell?.get(i)??parsed
export function parseRowRules(draft,count){
  const {ladders,rules,limits,noBandLabel,warning,ruleGroups=[]}=draft
  if(!Array.isArray(ruleGroups)||ruleGroups.length>count||ruleGroups.length&&!ladders.length)
    throw Error('Check the ladder and well groups for this row.')
  const byWell=new Map(),titles=new Set(['default'])
  for(const group of ruleGroups){
    if(!group||typeof group.title!=='string'||!group.title.trim()||group.title.length>60||
      titles.has(group.title.trim().toLowerCase()))throw Error('Give each rule set a distinct name.')
    titles.add(group.title.trim().toLowerCase())
    if(!Array.isArray(group.wells)||!group.wells.length||group.wells.length>count)
      throw Error(group.title+' · Select at least one sample well.')
    let parsed
    try{parsed=parseRules(group.rules,group.limits,group.noBandLabel,group.warning)}
    catch(e){throw Error(group.title+' · '+e.message)}
    for(const i of group.wells){
      if(!Number.isInteger(i)||i<0||i>=count||byWell.has(i)||ladders.some(l=>l.i===i))
        throw Error(group.title+' · Select distinct sample wells within this row, excluding ladders.')
      byWell.set(i,parsed)
    }
  }
  if(byWell.size&&byWell.size+ladders.length===count&&!noBandLabel.trim()&&
    rules.every(r=>!r.bp.trim()&&!r.label.trim()))return {rules:[],ranges:[],warning:0,byWell}
  try{
    const base=parseRules(ladders.length?rules:[],limits,noBandLabel,warning)
    return byWell.size?{...base,byWell}:base
  }catch(e){throw Error((byWell.size?'Default · ':'')+e.message)}
}
export function classify(lanes,ladders,parsed){
  const refs=[...ladders].sort((a,b)=>a.i-b.i)
  return lanes.map(({bands,readable},i)=>{
    const {rules,ranges,warning}=rulesAt(parsed,i)
    const noBand=rules.find(rule=>!rule.sizes.length)
    const stop=(why,values=[])=>({why,values,label:''})
    if(refs.some(l=>l.i===i))return stop('Ladder')
    if(readable===false)return stop('Check alignment')
    if(!bands.length)return {why:'No band',values:[],label:noBand?.label||''}
    if(!refs.length&&noBand)return stop(bands.some(b=>b.weak||b.irregular)?'Faint or broad':'Band detected')
    const left=refs.filter(l=>l.i<i).at(-1)||refs[0]
    const right=refs.find(l=>l.i>i)||refs.at(-1)
    if(!left||!right)return stop('No ladder')
    const values=bands.map(b=>{
      const a=estimate(left.marks,b.d),z=estimate(right.marks,b.d)
      if(a===null||z===null)return null
      if(left===right)return a
      const t=(i-left.i)/(right.i-left.i)
      return Math.exp((1-t)*Math.log(a)+t*Math.log(z))
    })
    if(values.includes(null))return stop('Outside ladder',values)
    if(bands.some(b=>b.irregular))return stop('Check band width',values)
    // At a shared endpoint the higher range wins. Allow only floating-point
    // noise from interpolation, not rounding to the nearest whole bp.
    const hit=values.map(v=>ranges.findLast(r=>v>=r.from-1e-7&&v<=r.to+1e-7))
    const sizes=hit.map(r=>r?.bp)
    const rule=rules.find(r=>r.sizes.length===sizes.length&&r.sizes.every((bp,j)=>bp===sizes[j]))
    if(!rule)return stop('No matching rule',values)
    const faint=bands.some(b=>b.weak)
    const boundary=warning>0&&values.some((v,j)=>Math.min(v-hit[j].from,hit[j].to-v)<=warning+1e-7)
    const why=[faint&&'Faint band',boundary&&'Near cutoff'].filter(Boolean).join(' · ')||'Match'
    return {values,sizes,label:rule.label,why,faint,boundary}
  })
}
