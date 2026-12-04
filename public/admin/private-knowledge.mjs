import { projectUrl, publishableKey } from '../cloud-config.mjs'
import { bindEvidenceTest } from '../evidence-test.mjs'

const refresh = document.querySelector('#refresh')
const more = document.querySelector('#more')
const status = document.querySelector('#inventory-status')
const documents = document.querySelector('#documents')
const showSearch = bindEvidenceTest({
  auth: { getSession: () => client.auth.getSession() }
})
let client, cursor, generation = 0

async function load(reset) {
  const current = ++generation
  refresh.disabled = more.disabled = true
  if (reset) {
    cursor = null
    more.hidden = true
    documents.replaceChildren()
    showSearch(false)
  }
  status.textContent = 'Loading private documents…'
  try {
    if (!client) {
      const { createClient } = await import('https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.49.8/+esm')
      client = createClient(projectUrl, publishableKey, { auth: { detectSessionInUrl: false } })
      client.auth.onAuthStateChange(event => {
        if (event === 'SIGNED_OUT') setTimeout(() => void load(true), 0)
      })
    }
    const { data, error } = await client.auth.getSession()
    if (current !== generation) return
    if (error || !data.session) {
      status.textContent = 'Sign in to the private index, then refresh documents.'
      return
    }
    const result = await client.rpc('agras_private_inventory', { after_document: cursor })
    if (current !== generation) return
    if (result.error) {
      if (result.error.code === '42501') {
        documents.replaceChildren()
        more.hidden = true
        showSearch(false)
        status.textContent = 'Only the corpus owner can view this index.'
        return
      }
      throw result.error
    }
    for (const row of result.data) {
      const item = document.createElement('li')
      const title = document.createElement('strong')
      title.textContent = row.document_title
      const indexed = row.passage_count === 0 ? 'No indexed passages'
        : `${row.embedded_passages} of ${row.passage_count} passages embedded`
      item.append(title, ` · ${indexed}`)
      documents.append(item)
    }
    cursor = result.data.at(-1)?.document_id ?? cursor
    more.hidden = result.data.length < 25
    status.textContent = documents.childElementCount
      ? `${documents.childElementCount} documents loaded.` : 'No indexed documents.'
    showSearch(true)
  } catch {
    status.textContent = 'Inventory unavailable. Check that the private index migration is deployed and try again.'
  } finally {
    if (current === generation) refresh.disabled = more.disabled = false
  }
}

refresh.addEventListener('click', () => void load(true))
more.addEventListener('click', () => void load(false))
void load(true)
