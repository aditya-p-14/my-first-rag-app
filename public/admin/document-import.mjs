
const el=id=>document.getElementById(id)
const samples=[
 {name:'Example note · T40 intake',loc:'Section 1',text:'For a T40 pump error support ticket, record the exact controller message, the pump number, and when the message appeared. This sample illustrates how the search displays a cited passage.'},
 {name:'Example note · Controller maps',loc:'Section 1',text:'For a controller map download ticket, record the map region, available storage and the percentage where the download stopped. Attach the error message to the ticket.'}
]
const clean = text => text.normalize('NFKC').replace(/[\u0000-\u001f\u007f-\u009f\s]+/gu,' ').trim()
const stop = new Set(('a an the and or for from on under of with how why what when my this that does do is are to it i can should says '+
 'me you its as than at we have has had getting get reports report displays saying showing shows gives please keep keeps check first').split(' '))
const generic = new Set('error errors problem problems guide troubleshooting fault issue issues drone drones aircraft agras dji series controller message warning exception abnormal abnormality'.split(' '))
const isModel=t=>/^t\d+[a-z]*$/.test(t)
function terms(text){
 const normalized=clean(text).toLowerCase()
  .replace(/\bt[- ](\d{2,3}p?)\b/g,'t$1')
  .replace(/\b(?:spraying|sprays)\b/g,'spray')
  .replace(/\b(?:batteries)\b/g,'battery')
  .replace(/\b(?:charging|charged)\b/g,'charge')
 return (normalized.match(/[\p{L}\p{N}]+/gu)||[]).filter(t=>!stop.has(t))
}
function prepare(doc){
 const titleWords=terms(doc.name.replace(/\.[^.]+$/,''))
 const title=new Set(titleWords)
 const models=titleWords.filter(isModel)
 return doc.chunks.map(chunk=>{
  const words=terms(chunk.text),freq=new Map()
  for(const w of words)freq.set(w,(freq.get(w)||0)+1)
  return {...chunk,name:doc.name,id:doc.id,title,titlePhrase:titleWords.join(' '),models,
   freq,length:words.length,phrase:words.join(' ')}
 })
}
function search(passages,input){
 let words=terms(input)
 // Translate a reported delivery discrepancy into the terminology of the spray manuals.
 const wording=clean(input).toLowerCase()
 const sprayComplaint=/\b(spray(?:s|ed|ing)?|application rate|flow rate)\b/.test(wording)
 const quantityMismatch=/\b(less|more|too (?:little|much|low|high)|lower|higher|inaccurate|under[- ]?appl\w*|over[- ]?appl\w*|not reach\w*|below|above)\b/.test(wording)
 if(sprayComplaint && quantityMismatch){
  const filler=new Set(['less','more','set','too','little','much','than','below','above','putting','out'])
  words=[...words.filter(t=>!filler.has(t)),'inaccurate','spray','rate']
 }
 const query=[...new Set(words)]
 if(!query.length||!passages.length)return []
 const requested=query.filter(isModel)
 const topic=query.filter(t=>!isModel(t)&&!generic.has(t))
 const modelOnly=requested.length===query.length
 if(!topic.length&&!modelOnly)return []
 const avg=passages.reduce((sum,p)=>sum+p.length,0)/passages.length||1
 const weights=new Map(query.map(t=>{
  const df=passages.filter(p=>p.freq.has(t)||p.title.has(t)).length
  return [t,Math.log(1+(passages.length-df+0.5)/(df+0.5))]
 }))
 const total=topic.reduce((sum,t)=>sum+weights.get(t),0)
 const pairs=words.slice(1).map((w,i)=>' '+words[i]+' '+w+' ')
 const byPage=new Map()
 for(const p of passages){
  const modelMatch=requested.some(t=>p.models.includes(t)||p.freq.has(t))
  if(requested.length&&p.models.length&&!modelMatch)continue
  const matched=topic.filter(t=>p.freq.has(t)||p.title.has(t))
  const coverage=total?matched.reduce((sum,t)=>sum+weights.get(t),0)/total:0
  if(modelOnly?!modelMatch:(!matched.length||coverage<0.42))continue
  let score=0
  for(const t of query){
   const tf=p.freq.get(t)||0
   const bm25=tf*2.2/(tf+1.2*(0.25+0.75*p.length/avg))
   score+=weights.get(t)*(bm25+(p.title.has(t)?2:0))*(generic.has(t)||isModel(t)?0.2:1)
  }
  const title=' '+p.titlePhrase+' ',body=' '+p.phrase+' '
  for(const pair of pairs){
   if(title.includes(pair))score+=3
   if(body.includes(pair))score+=1
  }
  if(requested.length&&modelMatch)score*=1.15
  if(!modelOnly)score*=coverage
  const key=JSON.stringify([p.id,p.loc])
  if(score>(byPage.get(key)?.score||0))byPage.set(key,{p,score})
 }
 const ranked=[...byPage.values()].sort((a,b)=>b.score-a.score)
 return ranked.filter(hit=>hit.score>=ranked[0].score*0.48)
}
function chunks(loc,text){
 const tidy=clean(text)
 if(!tidy)return []
 const words=tidy.split(' '),result=[]
 for(let start=0;start<words.length;start+=120){
  result.push({loc,text:words.slice(start,start+150).join(' ')})
  if(start+150>=words.length)break
 }
 return result
}
const extractorVersion=3
// Chrome print headers contain a timestamp or a URL plus page number.
function isPrintMargin(line, y, height){
 if(y>height*0.09 && y<height*0.91)return false
 return /(?:https?:\/\/|\b\d{1,2}\/\d{1,2}\/\d{2,4},?\s+\d{1,2}:\d{2}|^\s*\d+\s*\/\s*\d+\s*$)/i.test(line)
}
function pdfLines(items,view){
 const lines=[]
 let row
 for(const item of items){
  if(!item.str || !item.transform)continue
  const [x,y]=view.convertToViewportPoint(item.transform[4],item.transform[5])
  const size=Math.max(1,Math.hypot(item.transform[2],item.transform[3]))
  const width=Math.abs(item.width)
  if(!row || Math.abs(y-row.y)>size*0.42 || x<row.lastX-size){
   row={y,lastX:x,end:x,text:''}
   lines.push(row)
  }
  const gap=x-row.end
  // PDF.js can split a word into multiple text runs at a font change.
  // Preserve literal spaces and insert one only for a visible word gap.
  if(row.text && gap>size*0.15 && !/\s$/.test(row.text))row.text+=' '
  row.text+=item.str.replace(/[\u0000-\u001f]/g,' ')
  row.lastX=x
  row.end=x+width
 }
 return lines.map(r=>({y:r.y,text:clean(r.text)})).filter(r=>r.text&&!isPrintMargin(r.text,r.y,view.height))
}
function fragmented(text){
 const words=text.match(/[A-Za-z]+/g)||[]
 if(words.length<9)return false
 const fragments=words.filter(w=>w.length===1&&!/^[aAiI]$/.test(w)).length
 return fragments>=3 && fragments/words.length>0.12
}
function headingOnlyImage(lines,filename){
 const normalize=value=>clean(value).toLowerCase().replace(/[^\p{L}\p{N}]/gu,'')
 const native=normalize(lines.map(line=>line.text).join(' '))
 return native.length>0 && native===normalize(filename.replace(/\.pdf$/i,''))
}
async function reviewImagePage(page,filename,number,nativeText,draft){
 const dialog=document.createElement('dialog')
 dialog.style.cssText='width:min(900px,95vw);max-height:90vh;overflow:auto'
 const heading=document.createElement('h2')
 heading.textContent=filename+' · Page '+number
 const caption=document.createElement('label')
 caption.textContent='Check the text against the page image. Keep table rows together and remove unreadable values.'
 const field=document.createElement('textarea')
 field.style.cssText='width:100%;min-height:8em'
 field.value=draft||nativeText
 caption.append(field)
 const canvas=document.createElement('canvas')
 canvas.style.cssText='display:block;max-width:100%;height:auto'
 const view=page.getViewport({scale:2})
 canvas.width=Math.ceil(view.width)
 canvas.height=Math.ceil(view.height)
 const save=document.createElement('button'),skip=document.createElement('button')
 save.textContent='Use checked text'
 skip.textContent='Keep original text and flag for review'
 dialog.append(heading,caption,save,skip,canvas)
 document.body.append(dialog)
 try{
  await page.render({canvasContext:canvas.getContext('2d'),viewport:view}).promise
  return await new Promise(resolve=>{
   const cancel=()=>resolve({text:nativeText,review:true})
   skip.onclick=cancel
   dialog.oncancel=cancel
   save.onclick=()=>{
    const checked=clean(field.value)
    if(!checked || checked===nativeText){cancel();return}
    resolve({text:checked,review:false})
   }
   dialog.showModal()
  })
 }finally{dialog.remove();canvas.width=canvas.height=0}
}
let ocrWorker
async function recognizePage(page,nativeText){
 if(!ocrWorker){
  const module=await import('https://cdn.jsdelivr.net/npm/tesseract.js@5.1.1/dist/tesseract.esm.min.js')
  ocrWorker=await (module.default||module).createWorker('eng')
 }
 const view=page.getViewport({scale:2})
 const canvas=document.createElement('canvas')
 canvas.width=Math.ceil(view.width)
 canvas.height=Math.ceil(view.height)
 try{
  await page.render({canvasContext:canvas.getContext('2d'),viewport:view}).promise
  function read(data){
   const lines=(data.lines||[]).filter(l=>!isPrintMargin(l.text,(l.bbox.y0+l.bbox.y1)/2,view.height))
   return clean(lines.map(l=>l.text).join(' '))
  }
  let text=read((await ocrWorker.recognize(canvas)).data)
  if(text && !fragmented(text))return {text,review:false}
  await ocrWorker.setParameters({tessedit_pageseg_mode:'6'})
  let retry
  try{retry=read((await ocrWorker.recognize(canvas)).data)}
  finally{await ocrWorker.setParameters({tessedit_pageseg_mode:'3'})}
  if(retry && !fragmented(retry))return {text:retry,review:false}
  return {text:nativeText||text||retry,review:true}
 }finally{canvas.width=canvas.height=0}
}
let pdfLibrary
async function parse(file,bytes){
 if(/\.(md|txt)$/i.test(file.name))return chunks('Document',new TextDecoder().decode(bytes))
 if(!/\.pdf$/i.test(file.name))throw Error('Unsupported file type')
 pdfLibrary??=await import('https://cdn.jsdelivr.net/npm/pdfjs-dist@4.10.38/build/pdf.min.mjs')
 pdfLibrary.GlobalWorkerOptions.workerSrc='https://cdn.jsdelivr.net/npm/pdfjs-dist@4.10.38/build/pdf.worker.min.mjs'
 const pdf=await pdfLibrary.getDocument({data:bytes,isEvalSupported:false}).promise
 const pages=[]
 try{
  for(let i=1;i<=pdf.numPages;i++){
   const page=await pdf.getPage(i)
   const content=await page.getTextContent()
   const lines=pdfLines(content.items,page.getViewport({scale:1}))
   let text=lines.map(l=>l.text).join(' ')
   let review=false
   let imageHeading=false
   if(headingOnlyImage(lines,file.name)){
    const ops=await page.getOperatorList()
    imageHeading=ops.fnArray.some(op=>op===pdfLibrary.OPS.paintImageXObject || op===pdfLibrary.OPS.paintInlineImageXObject || op===pdfLibrary.OPS.paintImageXObjectRepeat)
   }
   if(imageHeading){
    let draft=''
    try{draft=(await recognizePage(page,text)).text}catch(error){console.warn('Image text recognition failed.',error)}
    const checked=await reviewImagePage(page,file.name,i,text,draft)
    text=checked.text
    review=checked.review
   }else if(!text || lines.some(l=>fragmented(l.text)) || fragmented(text)){
    const result=await recognizePage(page,text)
    text=result.text
    review=result.review
   }
   pages.push({number:i,text,review})
   page.cleanup()
  }
 }finally{await pdf.destroy()}
 const reviewPages=pages.filter(p=>p.review).map(p=>p.number)
 const whole=pages.map(p=>p.text).join(' ')
 if(!whole.trim())throw Error('No readable text after OCR')
 if(pages.length>1 && pages.length<=3 && whole.split(/\s+/).length<=850){
  return [{loc:'Pages 1–'+pages.length,text:whole,reviewPages}]
 }
 const parts=pages.flatMap(p=>chunks('Page '+p.number,p.text))
 for(const part of parts)part.reviewPages=reviewPages
 return parts
}
function request(req){
 return new Promise((resolve,reject)=>{
  req.onsuccess=()=>resolve(req.result)
  req.onerror=()=>reject(req.error)
 })
}
function save(db,doc){
 return new Promise((resolve,reject)=>{
  const tx=db.transaction('documents','readwrite')
  tx.oncomplete=()=>resolve()
  tx.onabort=()=>reject(tx.error||Error('Save interrupted'))
  tx.objectStore('documents').put(doc)
 })
}
let db
const known=new Map(), versions=new Map(), passages=[]
function register(doc){
 if(known.has(doc.id)){
  for(let i=passages.length-1;i>=0;i--)if(passages[i].id===doc.id)passages.splice(i,1)
 }
 versions.set(doc.id,doc.extractorVersion||1)
 known.set(doc.id,doc.name)
 for(const p of prepare(doc))passages.push(p)
}
const input=el('docs'),status=el('status')
const folder=el('folder')
folder.disabled=input.disabled=true
async function restore(){
 try{
  const open=indexedDB.open('agras-support-index',1)
  open.onupgradeneeded=()=>open.result.createObjectStore('documents',{keyPath:'id'})
  db=await request(open)
  const docs=await request(db.transaction('documents').objectStore('documents').getAll())
  docs.forEach(register)
  status.textContent=known.size?known.size+' saved documents ready.':'Choose files to save your index. Example notes are ready to search.'
  const legacy=docs.filter(d=>d.extractorVersion!==extractorVersion).length
  if(legacy)status.textContent+=' Select original files to upgrade '+legacy+' older extracts.'
  folder.disabled=input.disabled=false
 }catch{status.textContent='Browser storage is unavailable. Allow site storage to save documents.'}
}
restore()
input.onchange=folder.onchange=async event=>{
 const source=event.target
 const files=Array.from(source.files).filter(file=>/\.(pdf|md|txt)$/i.test(file.name))
 if(!files.length){status.textContent='No supported files selected.';return}
 folder.disabled=input.disabled=true
 el('entries').replaceChildren()
 let added=0,duplicates=0,failed=0,review=0
 function detail(text){
  const li=document.createElement('li')
  li.textContent=text
  el('entries').append(li)
 }
 try{
  for(const [i,file] of files.entries()){
   status.textContent='Reading '+(i+1)+' of '+files.length+' · '+file.name
   try{
    const bytes=await file.arrayBuffer()
    const digest=await crypto.subtle.digest('SHA-256',bytes)
    const id=Array.from(new Uint8Array(digest),b=>b.toString(16).padStart(2,'0')).join('')
    if(versions.get(id)===extractorVersion){duplicates++;detail(file.name+' matches '+known.get(id));continue}
    const parts=await parse(file,bytes)
    if(!parts.length)throw Error('No readable text. Scanned pages may need OCR.')
    const doc={id,name:file.name,chunks:parts,extractorVersion}
    await save(db,doc)
    register(doc)
    added++
    if(parts[0]?.reviewPages?.length){
     review++
     detail(file.name+' — check original page(s) '+parts[0].reviewPages.join(', '))
    }
   }catch(error){failed++;detail(file.name+' — '+error.message)}
  }
 }finally{
  if(ocrWorker){await ocrWorker.terminate();ocrWorker=null}
  folder.disabled=input.disabled=false
  source.value=''
  el('report').hidden=!duplicates&&!failed&&!review
  status.textContent=files.length+' selected · '+added+' added · '+duplicates+' duplicate · '+failed+' failed · '+review+' need page review. '+known.size+' saved on this device.'
 }
}
const examples=samples.flatMap((p,i)=>prepare({id:String(i),name:p.name,chunks:[p]}))
import {cloudIndex} from '../cloud.mjs'
import {compare} from '../evaluation.mjs'
let hybrid
el('compare').onclick=async()=>{
 const button=el('compare'),out=el('cloud').querySelector('output')
 button.disabled=true
 try{
  if(!passages.length)throw Error('Open this in the browser with the saved corpus.')
  const results=await compare(q=>search(passages,q),hybrid)
  const hits=key=>results.filter(r=>r[key]).length
  const extra=key=>results.reduce((total,row)=>total+(row[key]??0),0)
  out.textContent='Correct first result or abstention out of '+results.length+' · keyword '+hits('baseline')+' · hybrid '+hits('hybrid')+'. Unnecessary secondary results across the radar and USB checks · keyword '+extra('baselineUnneeded')+' · hybrid '+extra('hybridUnneeded')+'.'
  const url=URL.createObjectURL(new Blob([JSON.stringify(results,null,2)],{type:'application/json'}))
  const a=document.createElement('a');a.href=url;a.download='agras-retrieval-comparison.json';a.click()
  setTimeout(()=>URL.revokeObjectURL(url),1000)
 }catch(e){out.textContent=e.message}finally{button.disabled=false}
}
const initializing=cloudIndex({search,prepare,docs:async()=>{
 if(!db)throw Error('Local document index is unavailable.')
 return request(db.transaction('documents').objectStore('documents').getAll())
}}).then(fn=>{hybrid=fn}).catch(error=>{status.textContent='Cloud connection unavailable. '+error.message})
let submission=0
el('form').onsubmit=async event=>{
 event.preventDefault()
 const ticket=++submission
 const question=el('q').value
 const result=el('results')
 result.textContent='Searching…'
 let hits
 try{
  await initializing
  hits=await hybrid?.(question)
 }catch(error){
  if(ticket===submission)result.textContent='Cloud search failed. '+error.message
  return
 }
 if(ticket!==submission)return
 if(!hits)hits=search(passages.length?passages:examples,question)
 const dest=el('results')
 dest.replaceChildren()
 if(!hits.length)dest.textContent='No matching passage. Try the exact model or error code.'
 if(!hits.length)return
 const count=document.createElement('small')
 const more=document.createElement('button')
 more.type='button'
 dest.append(count,more)
 let shown=0
 function showNext(){
  const next=Math.min(shown+5,hits.length)
  for(const {p} of hits.slice(shown,next)){
  const article=document.createElement('article')
  for(const [tag,value] of [['h2',p.name],['small',p.loc+(p.reviewPages?.length?' · Check original page(s) '+p.reviewPages.join(', '):'')],['p',p.text]]){
   const node=document.createElement(tag)
   node.textContent=value
   article.append(node)
  }
   dest.insertBefore(article,more)
  }
  shown=next
  count.textContent='Showing '+shown+' of '+hits.length+' matching passages'
  more.hidden=shown===hits.length
  more.textContent='Show '+Math.min(5,hits.length-shown)+' more'
 }
 more.onclick=showNext
 showNext()
}
