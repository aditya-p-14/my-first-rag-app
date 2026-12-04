import { projectUrl, publishableKey } from '../public/cloud-config.mjs'
import { createPrivateRetrieval, createRetrieveHandler } from '../lib/private-retrieval.mjs'

import { runTool } from '../lib/talos-tools.mjs'

const retrieve = createPrivateRetrieval({ projectUrl, publishableKey })
export default createRetrieveHandler((authorization, question, vector) =>
  runTool('hybrid_retrieval', { question, vector }, { retrieve, authorization }))
