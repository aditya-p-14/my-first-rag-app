import {modules,roles,forecast,type Entry,type Section,type Role,type Payload} from './modules.mjs';
import {compare} from './playground.mjs';

const content = document.querySelector<HTMLElement>('#content')!;
const nav = document.querySelector<HTMLElement>('#nav')!;
const sessionBar = document.querySelector<HTMLElement>('#session')!;
const message = document.querySelector<HTMLElement>('#message')!;
const demo = new URLSearchParams(location.search).get('demo') === '1';
let session: {role:Role; user:string} | undefined;
let key = '';
let auth: {url:string; key:string} | undefined;
let view = 'overview';
let generation = 0;
let signInAttempt = 0;
let expiry: ReturnType<typeof setTimeout> | undefined;
const currentRole = () => demo ? 'admin' : session?.role;
const routes = ['overview', ...Object.keys(modules).filter(s => !['settings','notifications','emergency'].includes(s)),
  'analytics','security','settings','notifications','emergency'];
const label = (route:string) => route in modules ? modules[route as Section].label : route[0].toUpperCase()+route.slice(1);
function node<K extends keyof HTMLElementTagNameMap>(tag:K, text = '', className = '') {
  const element = document.createElement(tag);
  element.textContent = text;
  if (className) element.className = className;
  return element;
}
function button(text:string, action:()=>void|Promise<void>) {
  const element = node('button',text);
  element.type = 'button';
  element.addEventListener('click', async () => {
    element.disabled = true;
    try { await action(); } catch (error) { showError(error); }
    finally { element.disabled = false; }
  });
  return element;
}
function showError(error:unknown) { message.textContent = (error as Error).message || 'Request failed'; }
async function api(op:string, args:object = {}) {
  const response = await fetch('/api/talos-admin',{method:'POST',headers:{
    'Content-Type':'application/json', ...(key ? {Authorization:'Bearer '+key} : {})
  },body:JSON.stringify({op,...args}),cache:'no-store',redirect:'error'});
  const result = await response.json();
  if (response.status === 401 && session) reset('Session expired. Sign in again.');
  if (!response.ok) throw Object.assign(new Error(result.error ?? 'Console request failed'),{status:response.status});
  return result;
}
async function authRequest(path:string, body?:object, token?:string) {
  if (!auth) throw new Error('Staff authentication unavailable');
  const response = await fetch(auth.url+'/auth/v1/'+path,{
    method:body ? 'POST' : 'GET', headers:{apikey:auth.key,'Content-Type':'application/json',...(token ? {Authorization:'Bearer '+token} : {})},
    ...(body ? {body:JSON.stringify(body)} : {}), cache:'no-store',redirect:'error'
  });
  if (!response.ok) throw new Error('Authentication failed. Check your credentials or authenticator code.');
  if (response.status === 204) return;
  return response.json();
}
function reset(text = '') {
  clearTimeout(expiry);
  signInAttempt++;
  session = undefined;
  key = '';
  view = 'overview';
  void draw();
  message.textContent = text;
}
function formHandler(form:HTMLFormElement, action:()=>Promise<void>) {
  const submit = node('button','Save');
  submit.type = 'submit';
  form.append(submit);
  form.addEventListener('submit',async event=>{
    event.preventDefault();
    submit.disabled = true;
    message.textContent = '';
    try { await action(); } catch (error) { showError(error); }
    finally { submit.disabled = false; }
  });
  return submit;
}
function input(labelText:string, type = 'text') {
  const wrapper = node('label',labelText);
  const control = node('input');
  control.type = type;
  control.required = true;
  wrapper.append(control);
  return {wrapper,control};
}
function privateIndexPanel() {
  const panel = node('details');
  panel.append(node('summary','Private document index'));
  panel.addEventListener('toggle', () => {
    if (!panel.open || panel.querySelector('iframe')) return;
    const frame = node('iframe','','knowledge-frame');
    frame.title = 'Private document inventory and retrieval';
    frame.src = './private-knowledge.html';
    panel.append(frame);
  });
  return panel;
}
function mockLogin() {
  content.append(node('h1','Mock staff sign-in'),
    node('p','Use the sample credentials to open the demo console. This sign-in uses fictional data.'));
  const form = node('form','','login');
  const email = input('Mock email','email');
  const password = input('Mock password','password');
  email.control.autocomplete = 'off';
  password.control.autocomplete = 'off';
  form.append(email.wrapper,password.wrapper);
  formHandler(form,async ()=>{
    if (Date.now() >= Date.UTC(2026,11,5,17)) throw new Error('The temporary mock sign-in has expired. You can still open the demo.');
    if (email.control.value.trim().toLowerCase() !== 'demo@talos.example' ||
        password.control.value !== 'TalosDemo26!') throw new Error('Check the sample email and password.');
    location.replace('?demo=1');
  }).textContent = 'Sign in to demo';
  const demoLink = node('a','Open management demo');
  demoLink.href = '?demo=1';
  content.append(form,demoLink);
}
function login() {
  content.append(node('h1','Management'),node('p','Use your Talos staff account and authenticator app.'));
  const demoLink = node('a','Open management demo');
  demoLink.href = '?mock=1';
  demoLink.textContent = 'Try mock staff sign-in';
  content.append(demoLink,privateIndexPanel());
  const form = node('form','','login');
  const email = input('Work email','email');
  const password = input('Password','password');
  email.control.autocomplete = 'username';
  password.control.autocomplete = 'current-password';
  form.append(email.wrapper,password.wrapper);
  formHandler(form,async ()=>{
    const attempt = ++signInAttempt;
    auth = await api('auth-config');
    const {access_token:token,user} = await authRequest('token?grant_type=password',{email:email.control.value,password:password.control.value});
    password.control.value = '';
    const factor = user.factors?.find((item:{status:string;factor_type:string})=>item.status==='verified'&&item.factor_type==='totp');
    if (attempt !== signInAttempt) return;
    function showVerification(factorId:string, previousForm:HTMLFormElement, secret?:string) {
      const factorPath = 'factors/'+encodeURIComponent(factorId);
      const formMfa = node('form','','login');
      if (secret) {
        formMfa.append(node('p','In your authenticator app, add a time-based account named Talos Management using this setup key.'),
          node('pre',secret));
      }
      const code = input('Authenticator code');
      code.control.inputMode = 'numeric';
      code.control.autocomplete = 'one-time-code';
      code.control.pattern = '[0-9]{6}';
      formMfa.append(code.wrapper,button('Back',()=>reset()));
      formHandler(formMfa,async ()=>{
        const challenge = await authRequest(factorPath+'/challenge',{},token);
        const verified = await authRequest(factorPath+'/verify',{challenge_id:challenge.id,code:code.control.value},token);
        code.control.value = '';
        if (attempt !== signInAttempt) return;
        key = verified.access_token;
        expiry = setTimeout(()=>reset('Session expired. Sign in again.'),Math.min(verified.expires_in || 900,900)*1000);
        async function enterConsole() {
          const staff = await api('bootstrap');
          if (attempt !== signInAttempt) return;
          session = staff;
          await draw();
        }
        try {
          try { await enterConsole(); return; }
          catch (error) { if ((error as {status?:number}).status !== 403) throw error; }
          const eligible = await api('first_staff_status');
          if (attempt !== signInAttempt) return;
          if (eligible !== true) throw new Error('Your account does not have staff access. Ask a Talos administrator to add you.');
          const firstStaff = node('form','','login');
          firstStaff.append(node('h2','Create your staff account'),
            node('p','This gives your Talos CB account administrator access to the management console.'),
            button('Cancel',()=>reset()));
          formHandler(firstStaff,async ()=>{
            await api('create_first_staff',{confirm:true});
            if (attempt === signInAttempt) await enterConsole();
          }).textContent = 'Create first staff admin';
          formMfa.replaceWith(firstStaff);
        } catch (error) {
          clearTimeout(expiry);
          key = '';
          throw error;
        }
      }).textContent = 'Verify';
      previousForm.replaceWith(formMfa);
      code.control.focus();
    }
    if (factor) {
      showVerification(factor.id,form);
      return;
    }
    const setup = node('form','','login');
    setup.append(node('p','Set up an authenticator to finish signing in.'),button('Back',()=>reset()));
    formHandler(setup,async ()=>{
      const enrolled = await authRequest('factors',{factor_type:'totp'},token);
      if (attempt !== signInAttempt) return;
      if (typeof enrolled?.id !== 'string' || typeof enrolled?.totp?.secret !== 'string') {
        throw new Error('Authenticator setup failed. Sign in again to retry.');
      }
      showVerification(enrolled.id,setup,enrolled.totp.secret);
    }).textContent = 'Set up authenticator';
    form.replaceWith(setup);
  }).textContent = 'Continue';
  const link = node('a','Explore demo data');
  link.href = '?demo=1';
  content.append(form,link);
}
const fixtures: Partial<Record<Section,Payload[]>> = {
  conversations:[{title:'DEMO-1042 · Review a warning',queue:'support',model:'T55',topic:'Warnings',status:'needs review',notes:'Fictional example. Confirm firmware version and ask whether other warnings appeared.'}],
  knowledge:[{title:'Fictional OCR table',reference:'DEMO-DOC',version:'Example revision',access:'internal',status:'pending',notes:'Confirm that the extracted values match the source.'}],
  costs:[{title:'Sample monthly plan',budget:50,volume:2000,unit:0.004}],
  crm:[{title:'Fictional farm inquiry',queue:'sales',status:'qualified',reference:'DEMO-CRM'}],
  evaluation:[{title:'Example ROI citation',question:'How do I estimate ROI?',expected:'DEMO-2'}],
  notifications:[{title:'Review fictional handoff',queue:'support',status:'open'}],
  emergency:[{paused:true,reason:'Demo example'}]
};
function cards(rows:{section:string;status:string;total:number}[]) {
  const grid = node('div','','grid');
  for (const row of rows) {
    const panel = node('article','','panel');
    panel.append(node('h2',label(row.section)),node('p',String(row.total),'metric'),node('p',row.status));
    grid.append(panel);
  }
  if (rows.length) content.append(grid);
  else content.append(node('p','No operational records are available for your role.'));
}
function definitions(data:Payload) {
  const list = node('dl');
  for (const [key,value] of Object.entries(data)) list.append(node('dt',key),node('dd',String(value)));
  return list;
}
function playground() {
  const panel = node('section','','panel');
  const question = input('Test question');
  question.control.maxLength = 500;
  const results = node('div');
  panel.append(node('h2','Keyword retrieval comparison'),node('p','The comparison uses fictional passages and shows the top 2 and top 4 matches.'),question.wrapper,
    button('Compare',()=>{
      if (!question.control.reportValidity()) return;
      results.replaceChildren(...compare(question.control.value).map((group,index)=>{
        const detail = node('div');
        detail.append(node('h2',index===0?'Top 2':'Top 4'));
        if (!group.length) detail.append(node('p','No demo passages matched.'));
        for (const passage of group) detail.append(node('p',passage.id+' · '+passage.text));
        return detail;
      }));
    }),results);
  return panel;
}
type Field = {label:string;type?:string;required?:boolean;options?:readonly string[];min?:number;max?:number};
function editor(section:Section, record?:Entry) {
  const form = node('form');
  form.append(node('h2',record ? 'Edit record' : 'Add record'));
  const fields: Record<string,Field> = modules[section].fields;
  const controls = Object.entries(fields).map(([name,field])=>{
    const wrapper = node('label',field.label);
    const control = field.options ? node('select') : field.type === 'textarea' ? node('textarea') : node('input');
    if (control instanceof HTMLSelectElement) {
      const allowed = name === 'queue' && currentRole() !== 'admin'
        ? field.options!.filter(option=>option===(currentRole()==='technician'?'support':currentRole()))
        : field.options!;
      for (const option of allowed) control.append(node('option',option));
    }
    if (control instanceof HTMLInputElement) {
      control.type = field.type ?? 'text';
      if (field.type === 'number') {
        control.min = String(field.min);
        control.max = String(field.max);
        control.step = ['passages','maxTokens','volume'].includes(name) ? '1' : 'any';
      }
      control.checked = record?.data[name] === true;
      control.maxLength = 180;
    }
    if (control instanceof HTMLTextAreaElement) control.maxLength = 4000;
    if (record?.data[name] !== undefined) control.value = String(record.data[name]);
    if (record && name === 'queue') control.disabled = true;
    control.required = field.required ?? false;
    wrapper.append(control);
    form.append(wrapper);
    return {name,control,type:field.type};
  });
  formHandler(form,async ()=>{
    const data = Object.fromEntries(controls.map(({name,control,type})=>[name,
      type==='checkbox' ? (control as HTMLInputElement).checked : type==='number'&&control.value!=='' ? Number(control.value) : control.value]));
    if (section==='emergency' && !window.confirm(data.paused?'Pause the preview assistant?':'Resume the preview assistant?')) return;
    await api('save',{section,id:record?.id,version:record?.version??0,data});
    await draw();
    message.textContent = 'Saved.';
  });
  return form;
}
function recordPanel(section:Section, record:Entry) {
  const panel = node('details');
  panel.append(node('summary',String(record.data.title ?? record.data.name ?? 'Assistant state')),definitions(record.data));
  if (section === 'costs') {
    const plan = forecast(record.data);
    const band = [100,80,50].find(level=>plan.utilization>=level);
    panel.append(node('p',`Estimated spend $${plan.spend.toFixed(2)} · remaining $${plan.remaining.toFixed(2)} · ${plan.utilization.toFixed(1)}% of budget`),
      node('p',`Estimated capacity: ${plan.capacity ?? 'zero unit cost'}${band ? ' · forecast exceeds '+band+'% threshold' : ''}`));
  }
  if (demo) return panel;
  if (section === 'notifications') {
    if (record.data.status === 'open') panel.append(button('Acknowledge',async ()=>{
      await api('save',{section,id:record.id,version:record.version,data:{...record.data,status:'acknowledged'}});
      await draw();
    }));
  } else if ((modules[section].write as readonly Role[]).includes(currentRole()!)) {
    panel.append(editor(section,record));
  }
  if (section === 'models') {
    const history = node('div');
    panel.append(button('Load version history',async ()=>{
      const versions:Entry[] = await api('history',{section,id:record.id});
      history.replaceChildren();
      for (const revision of versions) {
        const item = node('details');
        item.append(node('summary','Version '+revision.version),definitions(revision.data));
        if (currentRole()==='admin' && revision.version!==record.version) item.append(button('Restore as a new draft',async ()=>{
          await api('save',{section,id:record.id,version:record.version,data:revision.data});
          await draw();
        }));
        history.append(item);
      }
    }),history);
  }
  return panel;
}
async function security(active:()=>boolean) {
  if (demo) { content.append(node('p','Demo data only. Staff membership and audit history require a staff session.')); return; }
  const result = await api('security');
  if (!active()) return;
  const form = node('form');
  const user = input('Existing Supabase user ID');
  const role = node('select');
  for (const name of roles) role.append(node('option',name));
  const roleLabel = node('label','Role'); roleLabel.append(role);
  const enabled = input('Active','checkbox'); enabled.control.required = false; enabled.control.checked = true;
  form.append(node('h2','Manage staff access'),user.wrapper,roleLabel,enabled.wrapper);
  formHandler(form,async ()=>{
    await api('staff',{user:user.control.value,role:role.value,active:enabled.control.checked});
    await draw();
  });
  content.append(form,node('h2','Staff membership'),node('pre',JSON.stringify(result.staff,null,2)),
    node('h2','Recent audit activity'),node('pre',JSON.stringify(result.audit,null,2)));
}
type Handoff = {id:string; created:string; kind:'lead'|'support'; email:string; status:string; summary:Record<string,unknown>; delivery:string; has_attachment:boolean};
async function customerHandoffs(active:()=>boolean) {
  const panel = node('section');
  panel.append(node('h2','Customer handoffs'));
  const list = node('div');
  let before:string|undefined;
  async function more() {
    const rows:Handoff[] = await api('handoffs',{before});
    if (!active()) return;
    if (!before && !rows.length) list.append(node('p','No customer handoffs in your queue.'));
    for (const row of rows) {
      const item = node('details');
      const heading = node('summary',row.email+' · '+(row.kind==='lead'?'Sales lead':'Support request')+' · '+row.status);
      item.append(heading,node('p',new Date(row.created).toLocaleString()),node('pre',JSON.stringify(row.summary,null,2)),node('p','Zoho delivery · '+row.delivery.replaceAll('_',' ')));
      const change = node('select');
      for (const status of ['queued','in_review','closed']) {
        const option = node('option',status.replace('_',' ')); option.value=status; change.append(option);
      }
      change.value = row.status;
      const label = node('label','Review status'); label.append(change);
      item.append(label,button('Save status',async ()=>{
        await api('handoff_status',{id:row.id,status:change.value,previous:row.status});
        if (active()) await draw();
      }));
      if (row.has_attachment) item.append(button('Download customer attachment',async ()=>{
        const file = await api('handoff_attachment',{id:row.id});
        if (!active()) return;
        const extensions:Record<string,string> = {'image/png':'png','image/jpeg':'jpg','application/pdf':'pdf'};
        if (!Object.hasOwn(extensions,file.type)) throw new Error('Unsupported attachment');
        const bytes = Uint8Array.from(atob(file.data),c=>c.charCodeAt(0));
        const url = URL.createObjectURL(new Blob([bytes],{type:'application/octet-stream'}));
        const link = node('a'); link.href=url; link.download='handoff-'+row.id+'.'+extensions[file.type]; link.click();
        setTimeout(()=>URL.revokeObjectURL(url),1000);
      }));
      list.append(item);
    }
    before = rows.at(-1)?.id;
    next.hidden = rows.length < 50;
  }
  const next = button('Load more handoffs',more); next.hidden=true;
  panel.append(list,next);
  content.append(panel);
  await more();
}
type PublicStep = {text:string; firstPage:number; lastPage:number};
type PublicBook = {model:string; firmware:string; error:string; title:string; url:string; aliases?:string[]; steps:PublicStep[]};
type Publication = {id:string; revision:number; enabled:boolean; body:PublicBook};

function playbookForm(active:()=>boolean,row?:Publication) {
  const form=node('form');
  const fields={} as Record<'model'|'firmware'|'error'|'title'|'url',HTMLInputElement>;
  for (const [key,title] of Object.entries({model:'Aircraft model',firmware:'Firmware version or all',error:'Warning text',title:'Public source title',url:'Public citation URL'})) {
    const field=input(title,key==='url'?'url':'text'); const name=key as keyof typeof fields;
    fields[name]=field.control; field.control.value=row?.body[name]??'';form.append(field.wrapper);
  }
  const aliasesLabel=node('label','Reviewed alternate warnings or error codes (one per line, optional)');
  const aliases=node('textarea');aliases.value=row?.body.aliases?.join('\n')??'';aliasesLabel.append(aliases);form.append(aliasesLabel);
  const list=node('div');
  const steps=new Map<HTMLElement,{text:HTMLTextAreaElement; first:HTMLInputElement; last:HTMLInputElement}>();
  function addStep(step?:PublicStep) {
    if (steps.size>=12) return;
    const group=node('fieldset');
    const label=node('label','Customer-facing step'); const text=node('textarea');
    text.required=true; text.maxLength=800; text.value=step?.text??''; label.append(text);
    const first=input('First source page','number'),last=input('Last source page','number');
    for(const page of [first.control,last.control]) {page.min='1';page.max='99999';page.step='1';}
    first.control.value=step?String(step.firstPage):'';last.control.value=step?String(step.lastPage):'';
    group.append(label,first.wrapper,last.wrapper,button('Remove step',()=>{steps.delete(group);group.remove();}));
    list.append(group);steps.set(group,{text,first:first.control,last:last.control});
  }
  if (row) for(const step of row.body.steps) addStep(step);else addStep();
  const reviewed=input('I reviewed the wording, public citation and page range for every step.','checkbox');
  form.append(list,button('Add step',()=>addStep()),reviewed.wrapper);
  formHandler(form,async()=>{
    if(!steps.size) throw new Error('At least one reviewed step is required.');
    const body={...Object.fromEntries(Object.entries(fields).map(([k,v])=>[k,v.value.trim()])),
      aliases:aliases.value.split('\n').map(s=>s.trim()).filter(Boolean),
      steps:Array.from(steps.values(),s=>({text:s.text.value.trim(),firstPage:s.first.valueAsNumber,lastPage:s.last.valueAsNumber}))};
    await api('publish_playbook',{id:row?.id??crypto.randomUUID(),revision:row?.revision??0,body,reviewed:reviewed.control.checked});
    if(active()) await draw();
  }).textContent=row?'Publish revision':'Publish playbook';
  return form;
}

async function publications(active:()=>boolean) {
  content.append(node('h2','Customer playbooks'));
  if (currentRole()==='admin') {
    const add=node('details'); add.append(node('summary','Publish a playbook'),playbookForm(active));content.append(add);
  }
  const list=node('div');let after:string|undefined;
  async function more() {
    const rows:Publication[]=await api('playbooks',{after});
    if(!active()) return;
    if(!after&&!rows.length) list.append(node('p','No customer playbooks yet.'));
    for(const row of rows) {
      const item=node('details');
      item.append(node('summary',row.body.model+' · '+row.body.error+' · v'+row.revision+' · '+(row.enabled?'published':'revoked')),
        node('pre',JSON.stringify(row.body,null,2)));
      if(currentRole()==='admin'){
        const edit=node('details');edit.append(node('summary','Review and publish a revision'),playbookForm(active,row));item.append(edit);
        if(row.enabled) item.append(button('Revoke publication',async()=>{
          await api('revoke_playbook',{id:row.id,revision:row.revision});if(active()) await draw();
        }));
      }
      const history=node('div');let before:number|undefined;
      const loadHistory=button('Load revision history',async()=>{
        const revisions=await api('playbook_history',{id:row.id,before});if(!active())return;
        for(const v of revisions) history.append(node('pre',JSON.stringify(v,null,2)));
        before=revisions.at(-1)?.revision;loadHistory.hidden=revisions.length<25;
      });
      item.append(loadHistory,history);list.append(item);
    }
    after=rows.at(-1)?.id;next.hidden=rows.length<25;
  }
  const next=button('Load more playbooks',more);next.hidden=true;content.append(list,next);await more();
}
async function sectionPage(section:Section,active:()=>boolean) {
  const spec = modules[section];
  content.append(node('p',spec.description));
  if (section==='knowledge' && !demo) {
    content.append(privateIndexPanel());
    await publications(active);
    if (!active()) return;
  }
  if (section==='crm' && !demo) { await customerHandoffs(active); if (!active()) return; }
  if (section==='evaluation') content.append(playground());
  const records = node('div');
  const search = input('Filter loaded records');
  search.control.required = false;
  search.control.type = 'search';
  const recordsLoaded:Entry[] = [];
  const render = () => {
    const query = search.control.value.toLowerCase().trim();
    const filtered = recordsLoaded.filter(record=>JSON.stringify(record).toLowerCase().includes(query));
    records.replaceChildren(...filtered.map(record=>recordPanel(section,record)));
    if (!filtered.length) records.append(node('p','No matching records.'));
  };
  search.control.addEventListener('input',render);
  const getPage = async () => {
    const before = recordsLoaded.at(-1)?.id;
    const rows:Entry[] = demo ? (fixtures[section]??[]).map((data,index)=>({id:String(index),section,data,version:1,updated_at:''}))
      : await api('list',{section,before});
    if (!active()) return;
    recordsLoaded.push(...rows);
    showMore.hidden = demo || rows.length < 50;
    render();
  };
  const showMore = button('Load more',getPage);
  showMore.hidden = true;
  await getPage();
  if (!active()) return;
  const canWrite = (spec.write as readonly Role[]).includes(currentRole()!);
  if (!demo && canWrite && (section!=='emergency' || !recordsLoaded.length) && (section!=='notifications' || currentRole()==='admin')) {
    const add = node('details');
    add.append(node('summary',section==='emergency'?'Set initial emergency state':'Add a record'),editor(section));
    content.append(add);
  }
  if (section!=='emergency') content.append(search.wrapper);
  content.append(records,showMore);
}
async function draw() {
  const id = ++generation;
  const active = () => id === generation;
  message.textContent = '';
  content.replaceChildren();
  nav.replaceChildren();
  sessionBar.replaceChildren();
  const role = currentRole();
  if (!role) {
    if (new URLSearchParams(location.search).get('mock') === '1') mockLogin();
    else login();
    return;
  }
  if (demo) {
    const staff = node('a','Staff sign-in'); staff.href = './';
    sessionBar.append(staff);
  } else {
    sessionBar.append(node('span',role+'  '),button('Sign out',async ()=>{
      const token = key;
      reset();
      try { await authRequest('logout?scope=local',{},token); }
      catch { message.textContent = 'Signed out of this browser. Server sign-out could not be confirmed.'; }
    }));
  }
  for (const route of routes) {
    if (route==='security'&&role!=='admin') continue;
    if (route in modules && !(modules[route as Section].read as readonly Role[]).includes(role)) continue;
    const item = button(label(route),async ()=>{ view=route; await draw(); });
    if (route===view) item.setAttribute('aria-current','page');
    nav.append(item);
  }
  if (demo) content.append(node('p','Demo data · Fictional records and read-only controls','pill'));
  content.append(node('h1',label(view)));
  if (view==='overview'||view==='analytics') {
    content.append(node('p',view==='overview'
      ? 'Operational status for the records your role can access. External service health telemetry is unavailable.'
      : 'Counts from operational records. Revenue, labor savings and customer traffic telemetry are unavailable.'));
    const rows = demo
      ? [{section:'conversations',status:'needs review',total:1},{section:'knowledge',status:'pending',total:1},{section:'crm',status:'qualified',total:1},{section:'notifications',status:'open',total:1}]
      : await api('metrics');
    if (active()) cards(rows);
  } else if (view==='security') await security(active);
  else await sectionPage(view as Section,active);
}
void draw().catch(showError);
