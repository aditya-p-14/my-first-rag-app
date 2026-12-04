// Each listing explicitly identifies the supported aircraft. Keep the SKU and
// model together so a similar part name on another aircraft cannot establish fit.
const parts = [
  {model:'T60X', sku:'YPC.JPG.CS000030', key:'t60xTank60', name:'60 L spray tank', es:'tanque de pulverización de 60 L', aliases:['60l spray tank','spray tank 60l','60l tank','tank 60l','tanque 60l','tanque pulverización 60l']},
  {model:'T60X', sku:'YPC.JPG.CS000028', key:'t60xTank50', name:'50 L spray tank', es:'tanque de pulverización de 50 L', aliases:['50l spray tank','spray tank 50l','50l tank','tank 50l','tanque 50l','tanque pulverización 50l']},
  {model:'T60X', sku:'YPC.JPG.ZS005227', key:'t60xTankFilter', name:'spray tank filter', es:'filtro del tanque de pulverización', aliases:['spray tank filter','tank filter','filtro tanque','filtro tanque pulverización']},
  {model:'T100', sku:null, key:'T100', name:'optional orchard mist sprinkler kit', es:'kit opcional de nebulización para huertos', aliases:['orchard mist sprinkler kit','orchard mist kit','mist sprinkler kit','orchard mist','kit nebulización huertos']}
]
const modelPattern = /\bt[ -]?(\d{2,3}[xp]?)\b/gi
const skuPattern = /\b[A-Z0-9]+(?:\.[A-Z0-9]+){2,}\b/gi
const filler = new Set(('i am looking for would like need want can you show me find tell confirm does will fit fits is this the a an my our your on with what which do have sell buy replacement compatible accessory accessories spare talos dji agras drone sprayer aircraft part parts number sku please get optional compatible list listed stock and price link to where order de del un una el la para con mi necesito busco es repuesto puedo comprar').split(' '))

function partWords(text) {
  return text.toLowerCase().replace(modelPattern,' ').replace(skuPattern,' ')
    .replace(/(\d+)\s*(?:liters?|litres?|litros?|l)\b/g,'$1l')
    .match(/[\p{L}\p{N}]+/gu)?.filter(word => !filler.has(word)).join(' ') || ''
}

export function compatibleParts(model, text) {
  const mentioned = new Set([...text.matchAll(modelPattern)].map(match => 'T'+match[1].toUpperCase()))
  if (mentioned.size > 1) return []
  const skus = [...new Set((text.match(skuPattern) || []).map(s => s.toUpperCase()))]
  if (skus.length > 1) return []
  const words = partWords(text)
  const aircraft = [...mentioned][0] || model
  return parts.filter(p => {
    if (aircraft && p.model !== aircraft) return false
    if (skus.length) return p.sku === skus[0] && (!words || p.aliases.includes(words))
    return Boolean(aircraft) && p.aliases.includes(words)
  })
}

export function tankChoice(model, text) {
  return model==='T60X' && /^(?:spray tank|tank|tanque|tanque pulverización)$/.test(partWords(text))
}
