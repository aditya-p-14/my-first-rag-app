import { projectUrl, publishableKey } from '../public/cloud-config.mjs'
import { createPrivateRetrieval, createRetrieveHandler } from '../lib/private-retrieval.mjs'

export default createRetrieveHandler(createPrivateRetrieval({ projectUrl, publishableKey }))
