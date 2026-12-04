const messages = {
  disabled: ['Live chat is turned off for this deployment.', 'El chat en vivo está desactivado en este entorno.'],
  route: ['This deployment could not find the chat API.', 'Este entorno no pudo encontrar la API de chat.'],
  database: ['Live chat could not reach its conversation database.', 'El chat no pudo acceder a su base de datos de conversaciones.'],
  configuration: ['Live chat setup is incomplete on this deployment.', 'La configuración del chat en vivo está incompleta en este entorno.'],
  limited: ['Usage limit reached. Please try again later.', 'Se alcanzó el límite de uso. Inténtalo más tarde.'],
  pending: ['This conversation has another request in progress. Try again shortly.', 'Hay otra solicitud en curso en esta conversación. Inténtalo en un momento.'],
  unavailable: ['Live chat could not complete this request.', 'El chat en vivo no pudo completar esta solicitud.']
}

export async function chatErrorMessage(response, locale = 'en') {
  let key = 'unavailable'
  let reason
  if (response.headers.get('content-type')?.includes('application/json')) {
    try { reason = (await response.json())?.error } catch { /* Incomplete server response. */ }
  }
  if (response.status === 404) key = reason === 'Preview disabled' ? 'disabled' : 'route'
  if (response.status === 429) key = 'limited'
  if (response.status === 409 && reason === 'Conversation unavailable or already processing') key = 'pending'
  if (response.status === 503 && reason === 'Platform database unavailable') key = 'database'
  if (response.status === 503 && reason === 'Platform configuration unavailable') key = 'configuration'
  return messages[key][locale === 'es' ? 1 : 0]
}
