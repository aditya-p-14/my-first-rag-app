// Observe the calculator's own results so editing fields and switching modes stay local.
import {annualSavings} from './talos-calculator.mjs'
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
    row.append(label+' $'+value.toLocaleString()+' ',meter);chart.append(row)
  }
}
new MutationObserver(draw).observe(results,{childList:true})
draw()
