// CI fixture. Serve the real widget and Vercel handler against a disposable PostgreSQL database.
import {randomUUID} from 'node:crypto'
import http from 'node:http'
import path from 'node:path'
import {readFile} from 'node:fs/promises'
import {spawn} from 'node:child_process'
import {createRequire} from 'node:module'
import assert from 'node:assert/strict'
import {createCoreHandler} from '../lib/talos-service.mjs'
if(process.env.TALOS_TEST_DATABASE!=='fixture')throw Error('Disposable fixture database required')
const {chromium}=createRequire(process.env.PLAYWRIGHT_REQUIRE_BASE)('playwright-core')
function rpc(op,args){
  return new Promise((resolve,reject)=>{
    const p=spawn('psql',['-XAtq','-v','ON_ERROR_STOP=1','-v','op='+op,'-v','data='+JSON.stringify(args)])
    let out='',err='';p.stdout.on('data',d=>out+=d);p.stderr.on('data',d=>err+=d)
    p.on('error',reject);p.on('close',c=>{if(c)reject(Error(err));else{try{resolve(JSON.parse(out))}catch(e){reject(e)}}})
    p.stdin.end("select public.talos_core_rpc(:'op',:'data'::jsonb);")
  })
}
let turns=0
const handler=createCoreHandler({env:{TALOS_SESSION_SECRET:'fixture-not-a-production-key-0123456789',TALOS_CORE_ENABLED:'true'},rpc,user:async()=>null})
const root=path.resolve('public')
const server=http.createServer(async(req,res)=>{
  try{
    if(req.url==='/shop-fixture'){
      res.setHeader('Content-Type','text/html');res.end('<!doctype html><title>Shop fixture</title><iframe title="Talos assistant" src="http://127.0.0.1:'+server.address().port+'/assistant.html"></iframe>');return
    }
    if(req.url==='/api/core'){
      let data='';for await(const bytes of req)data+=bytes
      req.body=JSON.parse(data);if(req.body.message)turns++
      res.status=n=>{res.statusCode=n;return res};res.json=x=>{res.setHeader('Content-Type','application/json');res.end(JSON.stringify(x))}
      await handler(req,res);return
    }
    const filename=path.resolve(root,'.'+new URL(req.url,'http://localhost').pathname)
    if(!filename.startsWith(root+path.sep))throw Error()
    const types={'.html':'text/html','.mjs':'text/javascript','.css':'text/css'}
    res.setHeader('Content-Type',types[path.extname(filename)]||'text/plain');res.end(await readFile(filename))
  }catch{res.statusCode=404;res.end()}
})
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve))
let browser,page
try{
  const ledgerKeys=['left','right'].map(sid=>({sid,principal:sid,network:'race-fixture',rid:randomUUID(),fingerprint:'race'}))
  await rpc('config',{cap:100,enabled:true})
  await Promise.all(ledgerKeys.map(k=>rpc('begin',k)))
  const reservations=await Promise.all(ledgerKeys.map(k=>rpc('reserve',{...k,amount:60})))
  assert.equal(reservations.filter(x=>x.ok).length,1)
  await Promise.all(ledgerKeys.map(k=>rpc('finish',{...k,reply:{},state:{},metrics:{},charge:0})))
  await rpc('config',{cap:25000000,enabled:false})
  browser=await chromium.launch({executablePath:process.env.CHROME_BIN||'/usr/bin/google-chrome',args:['--no-sandbox']})
  page=await browser.newPage({viewport:{width:375,height:812}})
  const errors=[];page.on('pageerror',e=>errors.push(e.message))
  await page.goto('http://127.0.0.1:'+server.address().port+'/assistant.html')
  await page.getByRole('button',{name:'Compare sprayers',exact:true}).click()
  await page.getByRole('cell',{name:'100 L'}).waitFor()
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true)
  async function send(message){await page.locator('#message').fill(message);await page.locator('#send').click()}
  await send('Estimate ROI')
  await page.getByText(/Enter your assumptions to compare annual savings/).waitFor()
  const calc=page.frameLocator('iframe').last()
  const acres=calc.locator('[name=farmland]');await acres.fill('800');await calc.getByText('Annual operating costs',{exact:true}).waitFor()
  assert.equal(turns,2)
  await calc.getByRole('button',{name:'Use these assumptions in chat'}).click()
  await page.getByText(/Your assumptions give estimated annual operating savings/).waitFor()
  await send('I need a human technician')
  await page.locator('input[type=email]').fill('fixture@example.org');await page.locator('input[type=checkbox]').check()
  await page.getByRole('button',{name:'Submit request'}).click()
  await page.getByText(/Your request is in the Talos review queue/).waitFor()
  await page.reload();await page.getByText(/Your request is in the Talos review queue/).waitFor()
  await page.setViewportSize({width:1100,height:800});assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true)
  const embedded=await browser.newPage()
  await embedded.goto('http://localhost:'+server.address().port+'/shop-fixture')
  const widget=embedded.frameLocator('iframe').first()
  await widget.getByRole('button',{name:'Compare sprayers',exact:true}).click()
  await widget.getByRole('cell',{name:'40 L'}).waitFor()
  const demo=await browser.newPage()
  await demo.goto('http://127.0.0.1:'+server.address().port+'/assistant-demo.html')
  await demo.getByText(/8,000 sprayed acres/).waitFor()
  await demo.getByText('Calculate potential savings',{exact:true}).click()
  await demo.getByLabel('Acres',{exact:true}).fill('1000')
  await demo.getByText('$14,000 / year',{exact:true}).waitFor()
  const pick=async name=>{await demo.getByRole('button',{name:'Components 12'}).click();await demo.locator('#library button').filter({has:demo.getByText(name,{exact:true})}).click()}
  assert.equal(await demo.locator('#library button').count(),12)
  for(const name of ['Text response','Product card','Comparison table','ROI calculator','Citation card','Navigation card'])await pick(name)
  await pick('Diagnostic checklist')
  await demo.getByRole('button',{name:'Mark complete'}).click()
  await demo.getByText('1 of 2 recorded').waitFor()
  await pick('Charts');await demo.getByRole('button',{name:'Show percentage'}).click()
  await demo.getByText(/68.4% of total/).waitFor()
  await pick('Technical image');await demo.getByRole('button',{name:'Enlarge image'}).click()
  await demo.getByRole('dialog').getByRole('button',{name:'Close'}).click()
  await pick('Lead form');await pick('File upload')
  await demo.locator('.upload-card input').setInputFiles({name:'fixture.pdf',mimeType:'application/pdf',buffer:Buffer.from('%PDF-1.4 example')})
  await pick('Support handoff')
  const handoff=demo.locator('.request').last()
  await handoff.getByText(/Selected attachment: fixture.pdf/).waitFor()
  await handoff.getByRole('checkbox').check();await handoff.getByRole('button',{name:'Submit request'}).click()
  await demo.getByText(/Demo request recorded in this tab.*with your attachment/).waitFor()
  const dashboard=await browser.newPage({viewport:{width:1280,height:820}})
  const adminRequests=[]
  dashboard.on('request',r=>{if(r.url().includes('/api/core-admin'))adminRequests.push(r.url())})
  dashboard.on('pageerror',e=>errors.push(e.message))
  await dashboard.goto('http://127.0.0.1:'+server.address().port+'/admin.html?demo=1')
  await dashboard.getByRole('heading',{name:'Conversation activity'}).waitFor()
  await dashboard.getByRole('button',{name:'View costs'}).click()
  await dashboard.getByLabel('Projected model calls').fill('2000')
  assert.match(await dashboard.locator('output').innerText(),/36.00/)
  await dashboard.getByRole('button',{name:'Conversations',exact:true}).click()
  await dashboard.getByRole('searchbox').fill('zzzz')
  await dashboard.getByText('No matching turns.').waitFor()
  await dashboard.setViewportSize({width:375,height:812})
  assert.equal(await dashboard.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true)
  assert.deepEqual(adminRequests,[])
  assert.deepEqual(errors,[]);console.log('Desktop/mobile widget, calculator, streaming, consent, SQL persistence and reload passed.')
}catch(error){
  if(page)console.error('Fixture turns:',turns,'Widget state:',await page.locator('main').innerText().catch(()=>''),'Frames:',page.frames().map(f=>f.url()))
  throw error
}finally{await browser?.close();await new Promise(resolve=>server.close(resolve))}
