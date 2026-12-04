"""Build a network-isolated walkthrough with the same renderer, journeys and calculator."""
import base64
import json
import re
from pathlib import Path

root = Path(__file__).resolve().parents[1]
public = root / 'public'
def read(name):
    return (root / name).read_text()

modules = {}
def module(name):
    path = (root / name).resolve()
    if path in modules:
        return modules[path][0]
    source = path.read_text()
    def dependency(match):
        target = (path.parent / match[2]).resolve().relative_to(root)
        return 'const {' + match[1] + '}=' + module(target)
    source = re.sub(r"^import \{([^}]+)\} from '([^']+)'", dependency, source, flags=re.M)
    names = re.findall(r'^export (?:async )?(?:function|const) (\w+)', source, re.M)
    identifier = 'mod' + str(len(modules))
    modules[path] = (identifier, 'const '+identifier+'=(()=>{\n'+source.replace('export ', '')+'\nreturn {'+','.join(names)+'}\n})()')
    return identifier

library = module('public/demo-components.mjs')
journeys = module('lib/talos-journeys.mjs')
calculator = read('public/roi-calculator.html')
math = read('public/talos-calculator.mjs').replace('export ', '')
calculator = re.sub(r'import \{executeCalculator,models,baselines\}[^;]+;', lambda _:math, calculator)
chart = read('public/talos-roi-chart.mjs').split('\n',2)[2]
chart = chart.replace('},location.origin)', "},location.protocol==='file:'?'*':location.origin)")
calculator = calculator.replace('</script><script type="module" src="/talos-roi-chart.mjs"></script>', '\n;(()=>{'+chart+'})()</script>')

assistant = read('public/assistant.mjs')
assistant = re.sub(r"^import \{([^}]+)\} from '\./([^']+)'",lambda m:'const {'+m[1]+'}='+module('public/'+m[2]),assistant,flags=re.M)
adapter = """
let caseState={}
const preview={calculator:CALCULATOR,mount(show){
  const library=document.querySelector('#library')
  const dialog=document.querySelector('#catalog')
  document.querySelector('#library-open').onclick=()=>dialog.showModal()
  document.querySelector('#library-close').onclick=()=>dialog.close()
  dialog.onclick=e=>{if(e.target===dialog){const b=dialog.getBoundingClientRect();if(e.clientX<b.left||e.clientX>b.right||e.clientY<b.top||e.clientY>b.bottom)dialog.close()}}
  for(const [i,[name,desc,prompt]] of LIBRARY.examples.entries()){
    const card=document.createElement('button'),title=document.createElement('strong'),description=document.createElement('span')
    title.textContent=name;description.textContent=desc;card.append(title,description);library.append(card)
    card.onclick=()=>{document.querySelector('#catalog').close();show({prompt,reply:LIBRARY.createExample(i,caseState)})}
  }
},async turn(input){
  const {state,reply}=await JOURNEY.journey(input,caseState)
  caseState=state
  if(input.handoff)reply.content='Demo request recorded in this tab for '+input.handoff.email+(input.handoff.attachment?' with your attachment.':'.')
  return reply
}}
""".replace('CALCULATOR',json.dumps(calculator)).replace('JOURNEY',journeys).replace('LIBRARY',library)
assistant=assistant.replace('const preview=null',adapter+'\n//')
bundle='\n'.join(code for _,code in modules.values())+'\n;{\n'+assistant+'\n}'
page=read('public/assistant.html')
page=re.sub(r'<meta http-equiv="Content-Security-Policy"[^>]+>',"""<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; frame-src 'self' about:; img-src data:; connect-src 'none'; base-uri 'none'; form-action 'none'">""",page)
styles=read('public/assistant.css')
page=page.replace("img-src data:","img-src data: https://talosdrones.com")
page=page.replace('<link rel="stylesheet" href="/assistant.css">','<style>'+styles+'</style>')
glass=read('public/vendor/liquid-glass.css')+'\n/* '+read('public/vendor/LiquidGlass-LICENSE.txt')+' */'
page=page.replace('<link rel="stylesheet" href="/vendor/liquid-glass.css">','<style>'+glass+'</style>')
panel="""<dialog id="catalog" aria-labelledby="library-title" class="glass"><div class="drawer-title"><h2 id="library-title">Component library</h2><button id="library-close" aria-label="Close component library">Close</button></div><div id="library"></div></dialog>"""
page=page.replace('<label class="language">','<button id="library-open" aria-haspopup="dialog">Components <span>12</span></button><label class="language">').replace('</main>',panel+'</main>').replace('TALOS <small>Assistant','TALOS <small>Assistant demo')
asset=base64.b64encode((public/'assets/controller-example.webp').read_bytes()).decode()
bundle=bundle.replace('/assets/controller-example.webp','data:image/webp;base64,'+asset)
page=page.replace('<script type="module" src="/assistant.mjs"></script>','<script type="module">'+bundle.replace('</script','<\\/script')+'</script>')
(public/'assistant-demo.html').write_text(page)
