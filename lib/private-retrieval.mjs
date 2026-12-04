// Both tools run as the requesting user. The RPC checks the designated owner in Postgres.
export function createPrivateRetrieval({ projectUrl, publishableKey, fetchImpl = globalThis.fetch }) {
  async function request(path, authorization, init = {}) {
    const response = await fetchImpl(new URL(path, projectUrl), {
      ...init,
      headers: { apikey: publishableKey, Authorization: authorization, 'Content-Type': 'application/json' },
      redirect: 'error',
      cache: 'no-store',
      signal: AbortSignal.timeout(8000)
    })
    if (response.status === 401 || response.status === 403) {
      throw Object.assign(new Error('Access denied'), { status: response.status })
    }
    if (!response.ok) throw new Error('Retrieval service unavailable')
    return response.json()
  }
  return async function retrieve(authorization, question, embedding) {
    const user = await request('/auth/v1/user', authorization)
    if (typeof user?.id !== 'string' || !user.id) {
      throw Object.assign(new Error('Invalid user session'), { status: 401 })
    }
    const payload = { question, match_count: 6 }
    if (embedding !== undefined) payload.query_vec = embedding
    const rows = await request('/rest/v1/rpc/agras_ai_search', authorization, {
      method: 'POST', body: JSON.stringify(payload)
    })
    if (!Array.isArray(rows) || rows.length > payload.match_count || !rows.every(row =>
      row && ['id', 'name', 'loc', 'text'].every(field => typeof row[field] === 'string') &&
      Number.isFinite(row.score)
    )) throw new Error('Invalid retrieval response')
    return rows.map(({ id, name, loc, text, score }) => ({ id, name, loc, text, score }))
  }
}

export function createRetrieveHandler(retrieve) {
  return async function handler(req, res) {
    res.setHeader('Cache-Control', 'private, no-store')
    res.setHeader('Vary', 'Authorization')
    if (req.method !== 'POST') {
      res.setHeader('Allow', 'POST')
      return res.status(405).json({ error: 'Send a POST request.' })
    }
    const token = req.headers.authorization
    if (typeof token !== 'string' || !/^Bearer [A-Za-z0-9._~-]+$/i.test(token)) {
      return res.status(401).json({ error: 'Sign in to the private index.' })
    }
    const mediaType = String(req.headers['content-type'] || '').split(';')[0].trim().toLowerCase()
    if (mediaType !== 'application/json') {
      return res.status(415).json({ error: 'Send application/json.' })
    }
    const maxBytes = 24 * 1024
    if (Number(req.headers['content-length']) > maxBytes) {
      return res.status(413).json({ error: 'Request is too large.' })
    }
    let body
    try {
      body = req.body
      if (Buffer.byteLength(JSON.stringify(body) || '') > maxBytes) {
        return res.status(413).json({ error: 'Request is too large.' })
      }
    } catch {
      return res.status(400).json({ error: 'Invalid JSON.' })
    }
    const question = typeof body?.question === 'string' ? body.question.trim() : ''
    if (!question || question.length > 1000) {
      return res.status(400).json({ error: 'Enter a question of 1 to 1000 characters.' })
    }
    const vector = body.queryEmbedding
    if (vector !== undefined && (!Array.isArray(vector) || vector.length !== 384 ||
      !vector.every(n => Number.isFinite(n) && Math.abs(n) <= 1) || !vector.some(n => n !== 0))) {
      return res.status(400).json({ error: 'Invalid query embedding.' })
    }
    try {
      const passages = await retrieve(token, question, vector)
      return res.status(200).json({ mode: vector ? 'hybrid' : 'keyword', passages })
    } catch (error) {
      if (error.status === 401) return res.status(401).json({ error: 'Sign in to the private index.' })
      if (error.status === 403) return res.status(403).json({ error: 'This account cannot access this index.' })
      const timeout = error.name === 'TimeoutError' || error.name === 'AbortError'
      return res.status(timeout ? 504 : 503).json({ error: 'Private search is temporarily unavailable.' })
    }
  }
}
