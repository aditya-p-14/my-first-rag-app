"""Build a network-isolated walkthrough with the same renderer, journeys and calculator."""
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
let caseState={},turnCount=0
const preview={calculator:CALCULATOR,async turn(input){
  const {state,reply}=await JOURNEY.journey(input,caseState)
  caseState=state;turnCount++
  document.querySelector('#turns').textContent=turnCount
  document.querySelector('#intent').textContent=reply.intent
  document.querySelector('#tools').textContent=state.tools.join(', ').replaceAll('_',' ')||'None this turn'
  if(input.handoff){
    reply.content='Your sample handoff is ready to review in the staff panel.'
    const row=document.createElement('p')
    row.textContent=(input.handoff.kind==='support'?'Technician review':'Sales follow-up')+' · '+input.handoff.email
    document.querySelector('#empty-case')?.remove();document.querySelector('#handoffs').append(row)
  }
  return reply
}}
""".replace('CALCULATOR',json.dumps(calculator)).replace('JOURNEY',journeys)
assistant=assistant.replace('const preview=null',adapter+'\n//')
bundle='\n'.join(code for _,code in modules.values())+'\n;{\n'+assistant+'\n}'
page=read('public/assistant.html')
page=re.sub(r'<meta http-equiv="Content-Security-Policy"[^>]+>',"""<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; frame-src 'self' about:; img-src data:; connect-src 'none'; base-uri 'none'; form-action 'none'">""",page)
styles=read('public/assistant.css')+"""
body{background:#f4f4f7}.showroom{display:grid;grid-template-columns:minmax(0,740px) minmax(245px,300px);max-width:1120px;margin:auto;gap:18px;padding:20px}.showroom main{width:100%;height:calc(100dvh - 40px);border:1px solid #d9d9e2;border-radius:15px;overflow:hidden}.staff{align-self:start;background:#fff;border:1px solid #d9d9e2;border-radius:14px;padding:20px}.staff h2{font-size:20px;letter-spacing:-.05em;margin:6px 0 14px}.staff h3{font-size:14px;margin:20px 0 6px}.staff small,.staff dt{color:#64646f;font-size:12px}.staff dl{border-block:1px solid #dedee6;padding:12px 0;margin:12px 0}.staff dd{margin:2px 0 10px;font-size:14px;text-transform:capitalize}.staff button{margin:4px 0}.staff p{font-size:14px}.demo-label{font-size:12px;color:#5542c3;font-weight:600}.staff section p{padding:8px;background:#f4f3fb;border-radius:6px}
@media(max-width:750px){.showroom{display:flex;flex-direction:column;padding:0;gap:10px}.showroom main{height:88dvh;border-radius:0}.staff{width:100%;border-radius:0}}
"""
page=page.replace('<link rel="stylesheet" href="/assistant.css">','<style>'+styles+'</style>').replace('<body><main>','<body><div class="showroom"><main>')
panel="""<aside class="staff"><span class="demo-label">Local demo</span><h2>Staff view</h2><p>Follow the customer conversation as it routes through Talos.</p><dl><dt>Conversation turns</dt><dd id="turns">0</dd><dt>Current intent</dt><dd id="intent"></dd><dt>Tools used</dt><dd id="tools"></dd></dl><section id="handoffs"><h3>Handoff queue</h3><small id="empty-case">No requests yet.</small></section><h3>Try another workflow</h3><button data-prompt="I need a human technician">Request technician review</button><button data-prompt="Compare sprayers">Compare sprayers again</button><p><small>Sample session only. Handoffs stay in this tab.</small></p></aside></div>"""
page=page.replace('<script type="module" src="/assistant.mjs"></script>',panel+'<script type="module">'+bundle.replace('</script','<\\/script')+'</script>')
(public/'assistant-demo.html').write_text(page)
