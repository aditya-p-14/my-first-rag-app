// Model-neutral chat contract. Mock provider never accesses private evidence.
export function validateChat(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) throw new Error('Invalid request')
  const message = typeof body.message === 'string' ? body.message.trim() : ''
  if (!message || message.length > 2000) throw new Error('Message must be 1–2000 characters')
  const history = body.history ?? []
  if (!Array.isArray(history) || history.length > 12 || !history.every(x => x && ['user','assistant'].includes(x.role) && typeof x.content === 'string' && x.content.length <= 2000)) throw new Error('Invalid history')
  return {message,history:history.map(({role,content})=>({role,content}))}
}
export function classify(message) {
  if (/\b(roi|payback|savings|profitability)\b/i.test(message)) return 'roi'
  if (/\b(error|fault|repair|warning|not working|troubleshoot|disconnected)\b/i.test(message)) return 'support'
  if (/\b(buy|price|quote|purchase|recommend|compare)\b/i.test(message)) return 'sales'
  return 'general'
}
export function calculateROI(input) {
  const keys=['acres','applicationsPerYear','currentCostPerAcre','droneCostPerAcre','annualFixedCosts','upfrontCost']
  if (!input || !keys.every(k=>typeof input[k]==='number' && Number.isFinite(input[k]) && input[k]>=0 && input[k]<=1e9)) throw new Error('Invalid ROI inputs')
  const {acres,applicationsPerYear,currentCostPerAcre,droneCostPerAcre,annualFixedCosts,upfrontCost}=input
  const annualSavings=acres*applicationsPerYear*(currentCostPerAcre-droneCostPerAcre)-annualFixedCosts
  return {annualSavings,paybackYears:annualSavings>0?upfrontCost/annualSavings:null,firstYearNet:annualSavings-upfrontCost}
}
export const mockProvider = {async generate({intent}) {
  const messages={support:'Demo only. Please provide your drone model, exact warning, and when it occurs. No technical diagnosis has been generated.',sales:'Demo only. What acreage, crop and application type are you considering?',roi:'Demo only. Enter your operating cost assumptions in the ROI calculator.',general:'Demo only. I can help route questions about agricultural drones, sales and support once the AI provider is connected.'}
  return {answer:messages[intent],citations:[]}
}}
export async function chat(body,{provider=mockProvider}={}) {
  const input=validateChat(body)
  const intent=classify(input.message)
  const result=await provider.generate({...input,intent})
  if(typeof result?.answer!=='string' || result.answer.length>12000 || !Array.isArray(result.citations)) throw new Error('Invalid provider output')
  return {intent,answer:result.answer,citations:result.citations,mode:provider===mockProvider?'mock':'provider'}
}
