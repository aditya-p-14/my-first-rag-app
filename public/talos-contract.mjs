import {destinations,products} from './talos-catalog.mjs'
const str=(x,max)=>typeof x==='string'&&x.length>0&&x.length<=max
const array=(x,max,fn)=>Array.isArray(x)&&x.length<=max&&x.every(fn)
const key=k=>typeof k==='string'&&Object.hasOwn(destinations,k)
const product=id=>products.some(p=>p.id===id)
export const media=Object.freeze({t100:{src:'https://talosdrones.com/cdn/shop/files/SquareT100.png?width=600',alt:'DJI Agras T100 agricultural sprayer'}})
const component={
  product:c=>product(c.id),comparison:c=>array(c.ids,6,product),
  calculator:()=>true,link:c=>key(c.key)&&str(c.label,100),
  checklist:c=>str(c.key,200)&&array(c.items,12,v=>str(v,800)),
  image:c=>Object.hasOwn(media,c.id),
  chart:c=>array(c.points,8,p=>p&&str(p.label,60)&&Number.isFinite(p.value)&&Math.abs(p.value)<=1e15),
  form:c=>['lead','support'].includes(c.kind)
}
export function validReply(r){
  return !!r && r.version===1 && ['sales','support','parts','general','order','roi','escalation','navigation'].includes(r.intent) &&
    str(r.content,12000) && array(r.components,16,c=>c&&Object.hasOwn(component,c.type)&&component[c.type](c)) &&
    array(r.citations,8,c=>c&&key(c.key)&&str(c.label,150)) && array(r.actions,8,a=>str(a,200)) &&
    !!r.state && typeof r.state==='object' && !Array.isArray(r.state)
}
