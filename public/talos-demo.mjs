// Browser-only, synthetic support case. No model, account, queue or storage adapter is installed.
import {journey} from './journeys/talos-journeys.mjs'
import {validReply} from './talos-contract.mjs'

const books=[{
  id:'sample-display',model:'T55',firmware:'1.2',error:'sample display warning',
  title:'Synthetic example — sample display',source:'support',
  steps:[
    {text:'For this fictional case, the sample label reads EXAMPLE. Select “Still happening” to try the next step.',firstPage:1,lastPage:2},
    {text:'The fictional review sheet lists the label as EXAMPLE. Select the outcome for this sample case.',firstPage:3}
  ]
}]

export function createDemoChat(){
  let state={}
  return async function turn(input){
    if(input.handoff||input.feedback||input.attachment)throw Error('Staff requests and feedback are unavailable in this demo.')
    if(input.outcome&&(!state.activeStep||input.diagnosticKey!==state.activeStep.key))throw Error('This sample step is no longer active.')
    const context={books,controls:{sales_capture:false,support_capture:false}}
    const next=await journey(input,state,context)
    const {reply}=next
    if(!validReply(reply)||reply.components.some(c=>c.type==='form'))throw Error('Invalid demo response.')
    state=next.state
    return reply
  }
}
