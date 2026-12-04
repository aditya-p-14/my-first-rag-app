// Existing owner email sign-ins return to the origin. Keep their callback
// on the same origin and deliver it to the private index instead of chat.
const hash = new URLSearchParams(location.hash.slice(1))
const query = new URLSearchParams(location.search)
const privateCallback = hash.has('access_token') || hash.has('error_code') || query.has('code')
location.replace(privateCallback
  ? '/admin/document-workbench.html' + location.search + location.hash
  : '/assistant.html' + location.search)
