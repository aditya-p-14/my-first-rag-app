export const roles = ['admin', 'technician', 'sales', 'engineering'] as const;
export type Role = typeof roles[number];
type Field = { label: string; type?: 'number' | 'checkbox' | 'textarea' | 'url'; options?: readonly string[]; min?: number; max?: number; required?: boolean };
type Module = { label: string; description: string; fields: Record<string, Field>; read: readonly Role[]; write: readonly Role[] };
const admin = ['admin'] as const;
const all = roles;
const support = ['admin', 'technician'] as const;
const sales = ['admin', 'sales'] as const;
const engineering = ['admin', 'engineering'] as const;
const title = { label: 'Title', required: true };
const choices = (label: string, ...options: string[]) => ({label, options, required: true});
const notes = {label: 'Notes (redacted)', type: 'textarea'} as const;
export const tools = ['Retrieval', 'ROI calculator', 'Drone recommendation', 'Shopify catalog', 'Shopify order lookup', 'Zoho leads', 'Zoho support', 'Website navigation', 'Internet search'] as const;
export const modules = {
  conversations: {label:'Conversations', description:'Triage redacted conversation reviews and assign follow-up. Live chat capture and private evidence traces are unavailable.', read:all, write:all, fields:{
    title, queue:choices('Queue','support','sales','engineering'), model:{label:'Drone model'}, topic:{label:'Topic'}, feedback:{label:'Customer feedback (redacted)'}, assignee:{label:'Assigned staff identifier'}, status:choices('Status','needs review','assigned','flagged','escalated','resolved'), notes
  }},
  knowledge: {label:'Knowledge Base', description:'Inspect the private document index, review extraction records and manage customer-facing playbooks. Administrators can publish or revoke a reviewed playbook with public citations.', read:support, write:support, fields:{
    title, reference:{label:'Opaque document reference',required:true}, version:{label:'Document or firmware revision'}, access:choices('Classification','internal','restricted','public candidate'), status:choices('Review state','pending','changes requested','approved','archived'), notes
  }},
  models: {label:'Advanced model drafts', description:'Save versioned drafts. The assistant does not consume these settings in this MVP.', read:engineering, write:admin, fields:{
    title, routing:choices('Routing','economy','hybrid','quality'), model:{label:'Model identifier'}, fallback:{label:'Fallback identifier'}, temperature:{label:'Temperature',type:'number',min:0,max:1}, passages:{label:'Max passages',type:'number',min:2,max:12}, maxTokens:{label:'Max response tokens',type:'number',min:1,max:12000}, evidence:{label:'Require evidence',type:'checkbox'}, escalation:{label:'Escalate unresolved issues',type:'checkbox'}, prompt:{label:'Prompt draft',type:'textarea'}
  }},
  tools: {label:'Live tool controls', description:'Record individual tool policy drafts. External providers and customer tool dispatch are unavailable.', read:engineering, write:admin, fields:{
    name:choices('Tool',...tools), policy:choices('Policy','disabled','read approved evidence','calculate','read only','verified customer','authorized write','approved links only','restricted external retrieval'), notes
  }},
  costs: {label:'Live costs & budget', description:'Save a monthly plan and forecast usage. Live billing, quota enforcement and spend alerts require provider telemetry and a provider adapter.', read:admin, write:admin, fields:{
    title, budget:{label:'Monthly budget (USD)',type:'number',required:true,min:10,max:250}, volume:{label:'Monthly conversations',type:'number',required:true,min:100,max:10000}, unit:{label:'Estimated USD per conversation',type:'number',required:true,min:0,max:10}
  }},
  evaluation: {label:'Evaluation & playground', description:'Save test cases and run a free comparison against the built-in demo corpus. Semantic search, private retrieval and hosted inference are unavailable.', read:engineering, write:engineering, fields:{
    title, question:{label:'Test question',type:'textarea',required:true}, expected:{label:'Expected citation ID or behavior',required:true}, notes
  }},
  crm: {label:'CRM', description:'Review customer handoffs for your queue and track staff-created CRM records.', read:[...support,'sales'], write:[...support,'sales'], fields:{
    title, queue:choices('Queue','support','sales'), reference:{label:'External reference'}, assignee:{label:'Assigned staff identifier'}, status:choices('Status','new','qualified','in progress','closed'), notes
  }},
  settings: {label:'Settings', description:'Save internal console preferences and operating notes.', read:admin, write:admin, fields:{
    title, timezone:{label:'Reporting timezone'}, notes
  }},
  notifications: {label:'Notifications', description:'In-app alerts and acknowledgements. Email, chat and telemetry-driven delivery are unavailable.', read:all, write:all, fields:{
    title, queue:choices('Recipient','admin','support','sales','engineering'), status:choices('Status','open','acknowledged'), notes
  }},
  emergency: {label:'Pause chatbot', description:'Pauses new mock chat requests on previews where the console is enabled. Owner-only manual search stays available.', read:admin, write:admin, fields:{
    paused:{label:'Pause preview assistant',type:'checkbox'}, reason:{label:'Reason',required:true}
  }},
} satisfies Record<string,Module>;
export type Section = keyof typeof modules;
export type Payload = Record<string,string|number|boolean>;
export type Entry = {id:string; section:Section; data:Payload; version:number; updated_at:string};
export function isSection(value: unknown): value is Section {
  return typeof value === 'string' && Object.hasOwn(modules, value);
}
export function validate(section: Section, value: unknown): Payload {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('Invalid record');
  const fields: Record<string,Field> = modules[section].fields;
  const output: Payload = {};
  const input = value as Record<string,unknown>;
  for (const key of Object.keys(input)) if (!Object.hasOwn(fields,key)) throw new Error('Unknown field');
  for (const [key,field] of Object.entries(fields)) {
    const current = input[key];
    if (field.type === 'checkbox') {
      if (typeof current !== 'boolean') throw new Error(field.label + ' must be true or false');
      output[key] = current;
    } else if (current === undefined || current === '') {
      if (field.required) throw new Error(field.label + ' is required');
    } else if (field.type === 'number') {
      if (typeof current !== 'number' || !Number.isFinite(current) || current < field.min! || current > field.max! ||
          (['passages','maxTokens','volume'].includes(key) && !Number.isInteger(current))) throw new Error('Invalid ' + field.label);
      output[key] = current;
    } else {
      if (typeof current !== 'string' || !current.trim() || current.length > (field.type === 'textarea' ? 4000 : 180) ||
          (field.options && !field.options.includes(current))) throw new Error('Invalid ' + field.label);
      output[key] = current.trim();
    }
  }
  return output;
}
export function forecast({budget,volume,unit}:Payload) {
  const spend = Number(volume) * Number(unit);
  return {spend, remaining:Number(budget)-spend, utilization:100*spend/Number(budget),
    capacity:Number(unit) > 0 ? Math.floor(Number(budget)/Number(unit)) : null};
}
