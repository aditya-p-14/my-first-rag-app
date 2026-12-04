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
      if (claims.sub !== user.id || claims.role !== 'authenticated' || claims.aal !== 'aal2') throw new RequestError(403,'Staff MFA required');
      return user.id as string;
    },
    firstStaff(actor:string, activate:boolean) { return rpc('talos_first_staff',{actor,activate}); },
    operation(actor:string, op:string, args:object) { if (['playbooks','playbook_history','publish_playbook','revoke_playbook'].includes(op)) return rpc('talos_staff_playbooks',{actor,op,args}); return rpc(['handoffs','handoff_status','handoff_attachment'].includes(op) ? 'talos_staff_handoffs' : 'talos_staff_operation',{actor,op,args}); },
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
        return res.status(200).json({url,key:env.TALOS_SUPABASE_PUBLISHABLE_KEY});
      }
      const actor = await backend.identify(req.headers.authorization);
      if (input.op === 'first_staff_status' || input.op === 'create_first_staff') {
        const activate = input.op === 'create_first_staff';
        if (activate && input.confirm !== true) throw new RequestError(400,'Confirm first administrator setup');
        return res.status(200).json(await backend.firstStaff(actor,activate));
      }
      if (input.op === 'bootstrap' || input.op === 'security' || input.op === 'metrics') return res.status(200).json(await backend.operation(actor,input.op,{}));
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
