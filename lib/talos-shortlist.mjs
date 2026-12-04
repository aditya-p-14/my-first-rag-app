import {models} from '../public/talos-calculator.mjs'
import {accessories} from '../public/talos-catalog.mjs'

const numeric = '(?:\\d{1,3}(?:,\\d{3})+|\\d+)(?:\\.\\d+)?'
const count = value => Number(String(value).replaceAll(',', ''))
const dailyTarget = new RegExp('('+numeric+')\\s*acres?\\s*(?:/\\s*day|per day|a day|daily)', 'i')
const windowDays = new RegExp('(?:within|over|in)\\s+('+numeric+')\\s*(?:spray\\s*)?days?\\s*(?:per|each|for each)\\s*(?:pass|application)', 'i')
const seasonDays = new RegExp('('+numeric+')\\s*(?:spray|spraying|operating)\\s*days?\\s*(?:per year|per season|a year|annually|each season)', 'i')
const fieldAcres = new RegExp('('+numeric+')\\s*acres?\\b(?!\\s*(?:/|per day|a day|daily))', 'i')
const money = /(?:(?:at least|starting at|from|over|above|around|roughly|approximately|up to|under|maximum|max|hasta|desde|más de)\s+)?\$\s*[\d,]+(?:\.\d+)?\s*k?(?:\s*(?:[-–]|\bto\b|\band\b)\s*\$?\s*[\d,]+(?:\.\d+)?\s*k?)?\s*\+?/i

export function collectSalesNumbers(text, values) {
  const acres = text.match(fieldAcres)
  if (acres) values.acreage = acres[1]
  const passes = text.match(/\b(\d+)\s*(?:passes|applications|times per year)/i)
  if (passes) values.passes = passes[1]
  const budget = text.match(money)
  if (budget) values.budget = budget[0].trim()
  if (dailyTarget.test(text) || windowDays.test(text) || seasonDays.test(text) || /(?:minimum|at least|min)\s*[\d.]+\s*(?:l\b|lit)/i.test(text)) {
    values.operation = [values.operation, text].filter(Boolean).join('; ').slice(-500)
  }
}

function budgetCeiling(value) {
  // An unqualified dollar value is the customer's planning budget. A floor or
  // approximate offer cannot establish a ceiling for comparing reference prices.
  if (!value || /(?:at least|from|over|above|starting|around|roughly|approx|más de|desde)|\+/i.test(value)) return null
  const matched = String(value).trim().match(/^(?:up to |under |maximum |max |hasta )?\$?\s*([\d,]+(?:\.\d+)?)\s*(k)?(?:\s*(?:[-–]|\bto\b|\band\b)\s*\$?\s*([\d,]+(?:\.\d+)?)\s*(k)?)?$/i)
  if (!matched) return null
  return count(matched[3] || matched[1]) * ((matched[3] ? matched[4] : matched[2]) ? 1000 : 1)
}

// Rates in the public ROI calculator are planning assumptions for a single
// aircraft. They do not establish field performance or bundle affordability.
export function shortlist(rows, values, preference, locale='en') {
  const es = locale === 'es'
  const format = n => n.toLocaleString(es ? 'es-US' : 'en-US', {maximumFractionDigits:2})
  const sentences = []
  const rawAcres = String(values.acreage || '').trim()
  const rawPasses = String(values.passes || '').trim()
  const acreage = /^\d[\d,.]*$/.test(rawAcres) ? count(rawAcres) : 0
  const passes = /^\d+$/.test(rawPasses) ? count(rawPasses) : 0
  const workload = acreage * passes
  if (Number.isSafeInteger(passes) && Number.isFinite(workload) && workload > 0) {
    sentences.push(es ? `Con ${format(acreage)} acres y ${format(passes)} aplicaciones, tratarías ${format(workload)} acres al año.` : `At ${format(acreage)} acres × ${format(passes)} passes, you would treat ${format(workload)} acres per year.`)
  }
  const operation = values.operation || ''
  const target = [...operation.matchAll(new RegExp(dailyTarget, 'ig'))].at(-1)
  const days = [...operation.matchAll(new RegExp(windowDays, 'ig'))].at(-1)
  const season = [...operation.matchAll(new RegExp(seasonDays, 'ig'))].at(-1)
  const bySeason = season && count(season[1]) > 0 ? workload / count(season[1]) : 0
  const byWindow = days && count(days[1]) > 0 ? acreage / count(days[1]) : 0
  let usedRates = false
  const daily = Math.max(target ? count(target[1]) : 0, byWindow, bySeason)
  const minTank = operation.match(/(?:at least|minimum|min)\s*(\d+(?:\.\d+)?)\s*(?:l\b|lit(?:er|re))/i)
  const orchard = /almond|walnut|orchard/i.test(values.crop)
  let options = rows.filter(p => (!preference || p.id === preference) && (!minTank || p.tank >= Number(minTank[1])))
  if (orchard && !preference) options = options.filter(p => accessories[p.id]?.includes('orchard'))
  if (daily && Number.isFinite(daily)) {
    const rates = options.filter(p => models[p.id]).map(p => p.id+' '+format(models[p.id].daily))
    if (rates.length) {
      usedRates = true
      sentences.push(es ? `Tu meta es ${format(daily)} acres/día. El calculador supone ${rates.join(', ')} acres/día por aeronave. Confirma el rendimiento en tu campo.` : `Your target is ${format(daily)} acres/day. The calculator assumes ${rates.join(', ')} acres/day per aircraft. Confirm actual throughput for your fields and refill setup.`)
      options = options.filter(p => models[p.id]?.daily >= daily)
    }
  }
  if (options.length) {
    sentences.push(es ? `Opciones para cotizar: ${options.map(p=>p.id).join(', ')}.` : `Shortlist for a quote: ${options.map(p=>p.id).join(', ')}.`)
    if (orchard && options.some(p => accessories[p.id]?.includes('orchard'))) {
      sentences.push(es ? 'Talos publica un kit de nebulización opcional para el T100.' : 'Talos lists an optional orchard mist kit for the T100.')
    }
  } else {
    sentences.push(es ? 'No encontramos una sola aeronave del catálogo que cumpla los criterios comprobados. Ventas puede revisar otras configuraciones o una flota.' : 'No single catalog aircraft meets the criteria we could check. Sales can check other configurations or a fleet.')
  }
  const ceiling = budgetCeiling(values.budget)
  const reference = options.find(p => p.referenceMsrp)
  if (reference && ceiling !== null) {
    const below = ceiling < reference.referenceMsrp
    sentences.push(es ? `El presupuesto de $${format(ceiling)} queda ${below?'por debajo del':'al menos al nivel del'} precio de referencia del T50 de $${format(reference.referenceMsrp)} con control y kit de enfriamiento.` : `Your $${format(ceiling)} budget is ${below?'below':'at or above'} the T50 reference MSRP of $${format(reference.referenceMsrp)} with controller and cooling kit.`)
  }
  sentences.push(es ? 'Faltan precios comparables de paquetes listos para volar. Solicita una cotización con baterías y cargadores para confirmar el presupuesto.' : 'Comparable ready-to-fly package prices are unavailable. Request a quote including batteries and chargers to confirm budget fit.')
  return {options, usedRates, content:sentences.join(' ')}
}
