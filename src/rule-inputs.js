// Shared by the row editor and the image-independent template editor.
import {bandRanges} from './bands.js'
const blankRule=()=>({bp:'',label:''})

export function ruleInputs(draft,sized,esc){
  return (sized?'<p>Enter a size in bp or use a plus sign for a pattern that requires both bands, such as <b>200 + 300</b>.</p>'+
    '<div id="rules"></div><button id="another">+ Add rule</button>'+
    '<section id="bandRanges" hidden><div class="ruleTitle"><strong>Accepted ranges (bp)</strong><button class="plain" id="resetRanges">Reset ranges</button></div>'+
    '<div id="rangeRows"></div><p class="fine">Edit a lower limit to move a shared boundary. The higher band includes that value. Set an upper limit separately to leave a gap.</p>'+
    '<label class="warningDistance">Review within <input type="number" min="0" step="any" id="warningBp" value="'+esc(draft.warning)+'"> bp of a limit · 0 turns warnings off</label></section>':'')+
    '<div class="noBandRule"><div class="ruleRow"><label for="noBandLabel">No band detected</label>'+
    '<input id="noBandLabel" aria-describedby="noBandHint" type="text" placeholder="'+(sized?'Optional label':'Enter a label')+'" value="'+esc(draft.noBandLabel)+'">'+
    '<button class="plain" id="clearNoBand" aria-label="Clear no-band label" title="Clear no-band label">×</button></div>'+
    '<p class="fine" id="noBandHint">'+(sized?'Leave empty to skip this rule. ':'')+'For this rule, wells with an ID are preselected. You can select other wells in Review.</p></div>'
}

export function bindRuleInputs(root,draft,sized,esc,error){
  const $=id=>root.querySelector('#'+id)
  if(sized)$('warningBp').oninput=e=>{draft.warning=e.target.value;error('')}
  $('noBandLabel').oninput=e=>{draft.noBandLabel=e.target.value;error('')}
  $('clearNoBand').onclick=()=>{draft.noBandLabel=$('noBandLabel').value='';$('noBandLabel').focus();error('')}
  if(!sized){$('noBandLabel').focus();return}
  $('resetRanges').onclick=()=>{draft.limits={};error('');drawRanges()}
  function drawRanges(){
    const ranges=bandRanges(draft.rules,draft.limits)
    $('bandRanges').hidden=!ranges.length
    const field=(r,key,label)=>'<input type="number" min="1" max="10000000" data-bp="'+r.bp+'" data-limit="'+key+'" aria-label="'+label+' for '+r.bp+' bp" value="'+esc(draft.limits[r.bp]?.[key]??r[key])+'">'
    $('rangeRows').innerHTML=ranges.map(r=>
      '<div class="rangeRow"><b>'+r.bp+' bp</b>'+field(r,'from','Minimum')+'<span></span>'+field(r,'to','Maximum')+'</div>'
    ).join('')
    function endpoints(){
      const current=bandRanges(draft.rules,draft.limits)
      $('rangeRows').querySelectorAll('.rangeRow').forEach((el,i)=>{
        const r=current[i]
        if(draft.limits[r.bp]?.to==null)el.querySelector('[data-limit="to"]').value=r.to||''
        el.querySelector('span').textContent=r.to===current[i+1]?.from?'to <':'through'
      })
    }
    $('rangeRows').oninput=e=>{
      const {bp,limit}=e.target.dataset
      draft.limits[bp]??={}
      draft.limits[bp][limit]=e.target.value
      error('');endpoints()
    }
    endpoints()
  }
  $('another').onclick=()=>{draft.rules.push(blankRule());drawRules();$('rules').lastElementChild.querySelector('input').focus()}
  function drawRules(){
    $('rules').innerHTML='<div class="ruleRow ruleLabels"><span>Required band sizes (bp)</span><span>Genotype</span></div>'+
      draft.rules.map((r,i)=>'<div class="ruleRow"><input type="text" aria-label="Rule '+(i+1)+' bp" placeholder="'+(['200','300','200 + 300'][i]||'Band sizes')+'" value="'+esc(r.bp)+'"><input aria-label="Rule '+(i+1)+' genotype" placeholder="'+(['+/+','Cre'][i]||'Label')+'" value="'+esc(r.label)+'"><button class="plain" aria-label="Remove rule '+(i+1)+'" data-delete="'+i+'">×</button></div>').join('')
    $('rules').querySelectorAll('input').forEach((el,i)=>el.oninput=()=>{
      draft.rules[i>>1][i%2?'label':'bp']=el.value
      error('')
      if(i%2===0)drawRanges()
    })
    $('rules').querySelectorAll('button').forEach(btn=>btn.onclick=()=>{draft.rules.splice(+btn.dataset.delete,1);if(!draft.rules.length)draft.rules.push(blankRule());drawRules()})
    drawRanges()
  }
  drawRules()
}
