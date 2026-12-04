// Observe the calculator's own results so editing fields and switching modes stay local.
import {annualSavings} from './talos-calculator.mjs'
const annualCurrency=new Intl.NumberFormat('en-US',{style:'currency',currency:'USD',maximumFractionDigits:0})
const results=document.getElementById('results'), chart=document.createElement('figure')
results.after(chart)
function draw(){
  chart.replaceChildren()
  const form=document.getElementById('form')
  if(!form.elements.farmland || !form.checkValidity() || !results.children.length)return
  const inputs=Object.fromEntries([...form.elements].filter(e=>e.name).map(e=>[e.name,e.valueAsNumber]))
  const {drone,current}=annualSavings(inputs)
  chart.append(Object.assign(document.createElement('figcaption'),{textContent:'Annual operating costs'}))
  for(const [label,value] of [['Drone',drone],['Current method',current]]){
    const row=document.createElement('p'),meter=document.createElement('meter')
    meter.max=Math.max(current,drone,1);meter.value=value;meter.setAttribute('aria-label',label+' annual cost')
    row.append(label+' '+annualCurrency.format(value)+' ',meter);chart.append(row)
  }
}
new MutationObserver(draw).observe(results,{childList:true})
draw()

if(window.parent!==window){
  const apply=document.createElement('button')
  apply.type='button';apply.textContent='Use these assumptions in chat';chart.after(apply)
  apply.onclick=()=>{
    const form=document.getElementById('form')
    if(!form.reportValidity()||!results.children.length)return
    const mode=document.querySelector('[data-mode][aria-selected=true]').dataset.mode
    const assumptions=Object.fromEntries([...form.querySelectorAll('input,select')].map(el=>[el.name,el.type==='number'?el.valueAsNumber:el.value]))
    window.parent.postMessage({type:'talos.roi.v1',mode,assumptions},location.origin)
  }
}
