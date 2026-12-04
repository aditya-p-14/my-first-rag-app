import {modes,presetChanges,calculatorMetrics} from './talos-roi-presentation.mjs'

const byId=id=>document.getElementById(id)
const form=byId('form')
let mode='annual_savings'

function field([key,title,value,options]){
  const label=document.createElement('label')
  label.textContent=title
  const el=document.createElement(options?'select':'input')
  el.name=key
  if(options){
    for(const [id,text] of Object.entries(options))el.add(new Option(text,id))
  }else{
    el.type='number'
    el.min='0'
    el.max='1000000000'
    el.step='any'
    el.required=true
  }
  el.value=value
  label.append(el)
  return label
}

function metric([label,value]){
  const card=document.createElement('div')
  card.className='metric'
  const title=document.createElement('small')
  title.textContent=label
  const text=document.createElement('strong')
  text.textContent=value
  card.append(title,text)
  return card
}

function inputs(){
  return Object.fromEntries([...form.querySelectorAll('input,select')].map(el=>[el.name,el.type==='number'?el.valueAsNumber:el.value]))
}

function render(){
  try{
    if(!form.checkValidity())throw Error('Enter valid nonnegative assumptions.')
    byId('results').replaceChildren(...calculatorMetrics(mode,inputs()).map(metric))
    byId('error').textContent=''
  }catch(error){
    byId('results').replaceChildren()
    byId('error').textContent=error.message
  }
}

function show(next){
  mode=next
  const config=modes[mode]
  byId('title').textContent=config.title
  byId('primary').replaceChildren(...config.primary.map(field))
  byId('assumptions').replaceChildren(...config.advanced.map(field))
  byId('advanced').hidden=!config.advanced.length
  for(const tab of document.querySelectorAll('[data-mode]'))tab.setAttribute('aria-selected',String(tab.dataset.mode===mode))
  render()
}

form.addEventListener('submit',event=>event.preventDefault())
form.addEventListener('input',event=>{
  const updates=presetChanges(mode,event.target.name,inputs())
  for(const [key,value] of Object.entries(updates))form.elements.namedItem(key).value=value
  render()
})
for(const tab of document.querySelectorAll('[data-mode]'))tab.addEventListener('click',()=>show(tab.dataset.mode))
show(mode)
