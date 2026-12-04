const passages = [
  {id:'DEMO-1', text:'Fictional test note: record the displayed warning and firmware revision for support.'},
  {id:'DEMO-2', text:'Fictional test note: calculate acreage and operating expenses before estimating ROI.'},
  {id:'DEMO-3', text:'Fictional test note: request a quote through the sales team.'},
  {id:'DEMO-4', text:'Fictional test note: attach the exact model identifier to a support request.'},
];
const terms = (text:string) => new Set(text.toLowerCase().match(/[a-z0-9]{3,}/g) ?? []);
export function compare(question:string) {
  const query = terms(question);
  const ranked = passages.map(passage => ({
    ...passage, score:[...terms(passage.text)].filter(word => query.has(word)).length,
  })).filter(passage => passage.score > 0).sort((a,b) => b.score-a.score);
  return [ranked.slice(0,2), ranked.slice(0,4)];
}
