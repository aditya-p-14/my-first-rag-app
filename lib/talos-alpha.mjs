import {createHmac} from 'node:crypto'
import {projectUrl} from '../public/cloud-config.mjs'

export function alphaEnvironment(env){
  const serviceKey = env.SUPABASE_SECRET_KEY || env.SUPABASE_SERVICE_ROLE_KEY
  if (env.VERCEL_ENV !== 'production' || env.SUPABASE_URL !== projectUrl ||
      !serviceKey || !env.SUPABASE_PUBLISHABLE_KEY || env.TALOS_ALPHA_ENABLED === 'false') return env

  return {
    ...env,
    TALOS_ALPHA_CONNECTED:'true',
    TALOS_SUPABASE_URL:projectUrl,
    TALOS_SUPABASE_PUBLISHABLE_KEY:env.SUPABASE_PUBLISHABLE_KEY,
    TALOS_SUPABASE_SERVICE_ROLE_KEY:serviceKey,
    TALOS_SERVICE_KEY:serviceKey,
    TALOS_SESSION_SECRET:env.TALOS_SESSION_SECRET || createHmac('sha256',serviceKey)
      .update('talos-alpha-conversation-session-v1').digest('hex'),
    TALOS_CORE_ENABLED:env.TALOS_CORE_ENABLED || 'true',
    ENABLE_TALOS_ADMIN:env.ENABLE_TALOS_ADMIN || 'true'
  }
}
