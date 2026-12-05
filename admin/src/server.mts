import {alphaEnvironment} from '../../lib/talos-alpha.mjs';
import { readBooks } from '../../public/journeys/talos-journeys.mjs';
import { isSection, roles, validate } from './modules.mjs';

export class RequestError extends Error {
  constructor(public status: number, message: string) { super(message); }
}
type Env = Record<string,string|undefined>;
type Request = { method?: string; headers: Record<string,string|string[]|undefined>; body?:unknown };
type Response = { setHeader(key:string,value:string):void; status(code:number):{json(body:unknown):void} };
const uuid = (value:unknown) => typeof value === 'string' && /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(value);
const object = (value:unknown): Record<string,unknown> => {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new RequestError(400,'Invalid request');
  return value as Record<string,unknown>;
};
const connectedAlpha = (env:Env) => env.VERCEL_ENV==='production' && env.TALOS_ALPHA_CONNECTED==='true';
const requiresMfa = (env:Record<string,string|undefined>) => !connectedAlpha(env) || env.TALOS_REQUIRE_STAFF_MFA === 'true';
function config(env:Env) {
  const url = env.TALOS_SUPABASE_URL;
  const key = env.TALOS_SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key || !/^https:\/\/[a-z0-9-]+\.supabase\.co$/.test(url)) throw new RequestError(503,'Staff backend unavailable');
  if (url === 'https://tmbulcgnmktskzycqfyl.supabase.co' &&
      (!connectedAlpha(env) && (env.VERCEL_ENV !== 'preview' || env.TALOS_ALLOW_CB_ADMIN_PREVIEW !== 'true'))) {
    throw new RequestError(503,'Talos CB staff access must be enabled for this preview');
  }
  return {url,key};
}
export function createBackend(rawEnv:Env, request = fetch) {
  const env = alphaEnvironment(rawEnv);
  async function rpc(name:string, body:object) {
    const {url,key} = config(env);
    const response = await request(url+'/rest/v1/rpc/'+name,{
      method:'POST', headers:{apikey:key, ...(key.startsWith('sb_secret_') ? {} : {Authorization:'Bearer '+key}),'Content-Type':'application/json'},
      body:JSON.stringify(body), signal:AbortSignal.timeout(8000), redirect:'error'
    });
    if (!response.ok) {
      const error = await response.json().catch(() => ({}));
      if (error.code === '42501') throw new RequestError(403,'Staff permission required');
      if (error.code === '40001' || error.code === '23505') throw new RequestError(409,'Record changed. Reload and try again.');
      if (error.code === '22023') throw new RequestError(400,'Invalid operation');
      throw new RequestError(503,'Staff backend unavailable');
    }
    return response.json();
  }
  return {
    async identify(authorization: unknown) {
      const token = typeof authorization === 'string' && /^Bearer ([\w-]+\.[\w-]+\.[\w-]+)$/.exec(authorization)?.[1];
      if (!token || token.length > 8192) throw new RequestError(401,'Staff sign-in required');
      const {url,key} = config(env);
      const response = await request(url+'/auth/v1/user',{
        headers:{apikey:key, Authorization:'Bearer '+token},signal:AbortSignal.timeout(8000),redirect:'error'
      });
      if (response.status === 401 || response.status === 403) throw new RequestError(401,'Staff sign-in required');
      if (!response.ok) throw new RequestError(503,'Staff authentication unavailable');
      const user = await response.json();
      if (!uuid(user.id) || user.is_anonymous) throw new RequestError(401,'Staff sign-in required');
      // Auth verified the exact token before its signed assurance claim is read.
      const encoded = token.split('.')[1].replace(/-/g,'+').replace(/_/g,'/');
      const claims = JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(encoded),x=>x.charCodeAt(0))));
      if (claims.sub !== user.id || claims.role !== 'authenticated' || !['aal1','aal2'].includes(claims.aal) || (requiresMfa(env) && claims.aal !== 'aal2')) throw new RequestError(403,'Staff MFA required');
      return user.id as string;
    },
    firstStaff(actor:string, activate:boolean) { return rpc('talos_first_staff',{actor,activate}); },
    operation(actor:string, op:string, args:object) { if (['playbook_drafts','save_playbook_draft','archive_playbook_draft','publish_draft'].includes(op)) return rpc('talos_staff_draft_workflow',{actor,op,args}); if (['runtime','save_runtime'].includes(op)) return rpc('talos_staff_runtime',{actor,op,args}); if (['aircraft','save_aircraft','playbook_drafts','save_playbook_draft','release_status'].includes(op)) return rpc('talos_staff_release',{actor,op,args}); if (['playbooks','playbook_history','publish_playbook','revoke_playbook'].includes(op)) return rpc('talos_staff_playbooks',{actor,op,args}); return rpc(['handoffs','handoff_status','handoff_attachment'].includes(op) ? 'talos_staff_handoffs' : 'talos_staff_operation',{actor,op,args}); },
    async previewAllowed() { return (await rpc('talos_preview_allowed',{})) === true; }
  };
}
export function createHandler(rawEnv:Env, backend = createBackend(rawEnv)) {
  const env = alphaEnvironment(rawEnv);
  return async (req:Request,res:Response) => {
    res.setHeader('Cache-Control','no-store');
    res.setHeader('X-Content-Type-Options','nosniff');
    if (env.ENABLE_TALOS_ADMIN !== 'true' || (env.VERCEL_ENV === 'production' && !connectedAlpha(env))) return res.status(404).json({error:'Console backend disabled'});
    if (req.method !== 'POST') {
      res.setHeader('Allow','POST');
      return res.status(405).json({error:'POST required'});
    }
    if (String(req.headers['content-type']).split(';')[0].trim().toLowerCase() !== 'application/json') return res.status(415).json({error:'JSON required'});
    try {
      if (Number(req.headers['content-length']) > 16384 || new TextEncoder().encode(JSON.stringify(req.body ?? null)).length > 16384) throw new RequestError(413,'Request too large');
      const input = object(req.body);
      if (input.op === 'auth-config') {
        const {url} = config(env);
        if (!/^sb_publishable_[A-Za-z0-9_-]+$/.test(env.TALOS_SUPABASE_PUBLISHABLE_KEY ?? '')) throw new RequestError(503,'Staff authentication unavailable');
        return res.status(200).json({url,key:env.TALOS_SUPABASE_PUBLISHABLE_KEY,requireMfa:requiresMfa(env)});
      }
      const actor = await backend.identify(req.headers.authorization);
      if (input.op === 'first_staff_status' || input.op === 'create_first_staff') {
        const activate = input.op === 'create_first_staff';
        if (activate && input.confirm !== true) throw new RequestError(400,'Confirm first administrator setup');
        return res.status(200).json(await backend.firstStaff(actor,activate));
      }
      if (input.op === 'bootstrap' || input.op === 'security' || input.op === 'metrics') return res.status(200).json(await backend.operation(actor,input.op,{}));
      if (input.op === 'runtime') {
        const data=await backend.operation(actor,'runtime',{});
        return res.status(200).json({...data,paidCallsAuthorized:env.TALOS_PAID_AUTHORIZED==='true',providerConfigured:!!(env.TALOS_MODEL_KEY&&env.TALOS_ECONOMY_MODEL)});
      }
      if (input.op === 'save_runtime') {
        const controls=object(input.controls), allowed=['assistant_paused','model_selection','playbook_lookup','sales_capture','support_capture'];
        if(typeof input.version!=='string'||!/^[a-f0-9]{32}$/.test(input.version)||typeof input.reason!=='string'||!input.reason.trim()||input.reason.trim().length>400||
          !Number.isSafeInteger(input.capMicros)||Number(input.capMicros)<0||Number(input.capMicros)>100000000||typeof input.modelEnabled!=='boolean'||
          Object.keys(controls).length!==allowed.length||allowed.some(k=>typeof controls[k]!=='boolean')) throw new RequestError(400,'Check the live settings and give a reason for the change');
        if(input.modelEnabled && (env.TALOS_PAID_AUTHORIZED!=='true'||!env.TALOS_MODEL_KEY||!env.TALOS_ECONOMY_MODEL)) throw new RequestError(400,'Provider setup and paid-call authorization are required before enabling model routing');
        return res.status(200).json(await backend.operation(actor,'save_runtime',{version:input.version,reason:input.reason.trim(),capMicros:input.capMicros,modelEnabled:input.modelEnabled,controls}));
      }
      if (input.op === 'release_status') {
        const status = await backend.operation(actor,'release_status',{});
        return res.status(200).json({...status,paidCallsAuthorized:env.TALOS_PAID_AUTHORIZED==='true'});
      }
      if (input.op === 'aircraft') {
        if (input.after != null && (typeof input.after!=='string' || !/^[1-9][0-9]{0,17}$/.test(input.after))) throw new RequestError(400,'Invalid cursor');
        return res.status(200).json(await backend.operation(actor,'aircraft',{after:input.after??null}));
      }
      if (input.op === 'save_aircraft') {
        if (typeof input.id!=='string' || !/^[1-9][0-9]{0,17}$/.test(input.id) || typeof input.version!=='string' || !/^[a-f0-9]{32}$/.test(input.version) ||
            typeof input.name!=='string' || !input.name.trim() || input.name.trim().length>180 || typeof input.approved!=='boolean' || (input.approved && input.reviewed!==true)) throw new RequestError(400,'Review the drone name, source and specifications before approval');
        return res.status(200).json(await backend.operation(actor,'save_aircraft',{id:input.id,version:input.version,name:input.name.trim(),approved:input.approved,reviewed:input.reviewed===true}));
      }
      if (input.op === 'playbook_drafts') {
        if (input.after!=null && !uuid(input.after)) throw new RequestError(400,'Invalid cursor');
        if(input.archived!=null&&typeof input.archived!=='boolean')throw new RequestError(400,'Invalid archive filter');
        return res.status(200).json(await backend.operation(actor,'playbook_drafts',{after:input.after??null,archived:input.archived===true}));
      }
      if (input.op === 'archive_playbook_draft' || input.op === 'publish_draft') {
        if(!uuid(input.id)||!Number.isSafeInteger(input.version)||Number(input.version)<1)throw new RequestError(400,'Invalid draft version');
        if(input.op==='archive_playbook_draft'){
          if(typeof input.archived!=='boolean')throw new RequestError(400,'Invalid archive state');
          return res.status(200).json(await backend.operation(actor,input.op,{id:input.id,version:input.version,archived:input.archived}));
        }
        if(input.reviewed!==true||!Number.isSafeInteger(input.revision)||Number(input.revision)<0)throw new RequestError(400,'Review this procedure before publishing');
        try{readBooks(JSON.stringify([{...object(input.body),id:'reviewed-publication'}]));}catch{throw new RequestError(400,'Invalid public citation, page range or reviewed step');}
        return res.status(200).json(await backend.operation(actor,input.op,{id:input.id,version:input.version,revision:input.revision,reviewed:true,body:input.body}));
      }
      if (input.op === 'save_playbook_draft') {
        if (!uuid(input.id) || !Number.isSafeInteger(input.version) || Number(input.version)<0 || JSON.stringify(input.body??null).length>14000) throw new RequestError(400,'Invalid draft');
        const body=object(input.body);
        const strings=['title','model','firmware','error','url'];
        if (Object.keys(body).some(k=>![...strings,'aliases','steps'].includes(k)) || strings.some(k=>typeof body[k]!=='string'||String(body[k]).length>1000) || !String(body.title).trim() ||
            !Array.isArray(body.aliases) || body.aliases.length>16 || body.aliases.some(v=>typeof v!=='string'||v.length>240) ||
            !Array.isArray(body.steps) || body.steps.length>12 || body.steps.some(v=>{
              if(!v||typeof v!=='object'||Array.isArray(v))return true;
              const step=v as Record<string,unknown>;
              return Object.keys(step).some(k=>!['text','firstPage','lastPage'].includes(k)) || typeof step.text!=='string'||step.text.length>800 ||
                ['firstPage','lastPage'].some(k=>step[k]!=null && (!Number.isInteger(step[k])||Number(step[k])<1||Number(step[k])>99999));
            })) throw new RequestError(400,'Invalid draft fields');
        // Drafts are private to staff and never enter the chatbot publication query.
        return res.status(200).json(await backend.operation(actor,'save_playbook_draft',{id:input.id,version:input.version,body}));
      }
      if (input.op === 'playbooks') {
        if (input.after != null && !uuid(input.after)) throw new RequestError(400,'Invalid cursor');
        return res.status(200).json(await backend.operation(actor,input.op,{after:input.after??null}));
      }
      if (input.op === 'playbook_history' || input.op === 'publish_playbook' || input.op === 'revoke_playbook') {
        if (!uuid(input.id)) throw new RequestError(400,'Invalid playbook ID');
        if (input.op === 'playbook_history') {
          if (input.before != null && (!Number.isSafeInteger(input.before) || Number(input.before)<1)) throw new RequestError(400,'Invalid revision cursor');
          return res.status(200).json(await backend.operation(actor,input.op,{id:input.id,before:input.before??null}));
        }
        if (!Number.isSafeInteger(input.revision) || Number(input.revision)<0) throw new RequestError(400,'Invalid revision');
        if (input.op === 'publish_playbook' && (input.reviewed!==true || !input.body || typeof input.body!=='object')) throw new RequestError(400,'Review the public material before publishing');
        if (input.op==='publish_playbook') {
          try { readBooks(JSON.stringify([{...object(input.body),id:'reviewed-publication'}])); }
          catch { throw new RequestError(400,'Invalid public citation, page range or reviewed step'); }
        }
        return res.status(200).json(await backend.operation(actor,input.op,{id:input.id,revision:input.revision,...(input.op==='publish_playbook'?{body:input.body,reviewed:true}:{})}));
      }
      const handoffId = (value:unknown) => typeof value === 'string' && /^[1-9][0-9]{0,17}$/.test(value);
      if (input.op === 'handoffs') {
        if (input.before != null && !handoffId(input.before)) throw new RequestError(400,'Invalid page cursor');
        return res.status(200).json(await backend.operation(actor,'handoffs',{before:input.before??null}));
      }
      if (input.op === 'handoff_status' || input.op === 'handoff_attachment') {
        if (!handoffId(input.id)) throw new RequestError(400,'Invalid handoff');
        if (input.op === 'handoff_attachment') return res.status(200).json(await backend.operation(actor,input.op,{id:input.id}));
        const statuses = ['queued','in_review','closed'];
        if (!statuses.includes(String(input.status)) || !statuses.includes(String(input.previous))) throw new RequestError(400,'Invalid handoff status');
        return res.status(200).json(await backend.operation(actor,input.op,{id:input.id,status:input.status,previous:input.previous}));
      }
      if (input.op === 'staff') {
        if (!uuid(input.user) || typeof input.active !== 'boolean' || !roles.some(role=>role===input.role)) throw new RequestError(400,'Invalid staff membership');
        return res.status(200).json(await backend.operation(actor,'staff',{user:input.user,active:input.active,role:input.role}));
      }
      if (!isSection(input.section)) throw new RequestError(400,'Unknown module');
      const section = input.section;
      if (input.op === 'list') {
        if (input.before != null && !uuid(input.before)) throw new RequestError(400,'Invalid page cursor');
        return res.status(200).json(await backend.operation(actor,'list',{section,before:input.before??null}));
      }
      if (input.op === 'history') {
        if (!uuid(input.id)) throw new RequestError(400,'Invalid record');
        return res.status(200).json(await backend.operation(actor,'history',{section,id:input.id}));
      }
      if (input.op !== 'save' || (input.id != null && !uuid(input.id)) || !Number.isSafeInteger(input.version) || Number(input.version) < 0) throw new RequestError(400,'Invalid operation');
      let data;
      try { data = validate(section,input.data); } catch (error) { throw new RequestError(400,(error as Error).message); }
      return res.status(200).json(await backend.operation(actor,'save',{section,id:input.id??null,version:input.version,data}));
    } catch (error) {
      const failure = error instanceof RequestError ? error : new RequestError(503,'Staff backend unavailable');
      return res.status(failure.status).json({error:failure.message});
    }
  };
}
