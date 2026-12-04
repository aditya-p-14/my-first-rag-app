import { createBackend } from '../lib/talos/server.mjs'
import {chat,validateChat} from '../lib/chat-core.mjs'
// Intentionally disabled unless explicitly enabled. No private retrieval, tools or paid model calls.
export default async function handler(req,res) {
  res.setHeader('Cache-Control','no-store')
  res.setHeader('X-Content-Type-Options','nosniff')
  if(process.env.ENABLE_MOCK_CHAT!=='true') return res.status(404).json({error:'Preview disabled'})
  if(req.method!=='POST'){res.setHeader('Allow','POST');return res.status(405).json({error:'POST required'})}
  if(String(req.headers['content-type']||'').split(';')[0].trim().toLowerCase()!=='application/json') return res.status(415).json({error:'JSON required'})
  try {
    if(Number(req.headers['content-length'])>32768 || Buffer.byteLength(JSON.stringify(req.body)||'')>32768) return res.status(413).json({error:'Request too large'})
    validateChat(req.body)
  } catch {return res.status(400).json({error:'Invalid chat request'})}
  try {
    if (process.env.ENABLE_TALOS_ADMIN === 'true' && process.env.VERCEL_ENV !== 'production'
      && !await createBackend(process.env).previewAllowed()) {
      return res.status(503).json({error:'Preview assistant paused'})
    }
    return res.status(200).json(await chat(req.body))
  }
  catch {return res.status(503).json({error:'Preview unavailable'})}
}
