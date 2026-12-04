// Fictional preview state. Production replies are authorized by /api/core.
export const examples=[
 ['Text response','Formatted answers','How do you calculate sprayed acres?'],
 ['Product card','Drone specifications and availability','Show me the T100.'],
 ['Comparison table','Compare aircraft specifications','Compare the T50 and T100.'],
 ['ROI calculator','Edit assumptions and calculate savings','Estimate annual savings for my farm.'],
 ['Diagnostic checklist','Record checks and outcomes','Walk me through a support intake.'],
 ['Citation card','Inspect the source of a claim','Where does the T50 tank specification come from?'],
 ['Technical image','Inspect a controller illustration','Show me an example of a controller warning.'],
 ['Charts','Compare annual operating costs','Show the cost comparison for my farm.'],
 ['Lead form','Request a sales follow-up','Prepare a sales follow-up for my farm.'],
 ['Support handoff','Send a case for review','Prepare a technician handoff.'],
 ['Navigation card','Open a relevant Talos page','Where can I browse Talos sprayers?'],
 ['File upload','Attach a screenshot or PDF','Attach a file to a support request.']
]
export function createExample(index,state){
  const values=state.requirements||{},acres=Number(String(values.acreage||2000).replaceAll(',','')),passes=Number(values.passes)||4
  const steps=['Record the aircraft model shown on the controller.','Record the exact warning text for the technician.']
  const checklist=i=>({type:'checklist',key:'intake-'+i,items:[steps[i]]})
  const bodies=[
    ['Annual sprayed acres equal **farm acres × applications per year**. Treating 2,000 acres four times gives 8,000 sprayed acres.'],
    ['The T100 has a 100 L spray tank.',{type:'product',id:'T100'}],
    ['Compare the published spray tank capacities.',{type:'comparison',ids:['T100','T50']}],
    ['Change any assumption to update your estimate.',{type:'calculator'}],
    ['Prepare the details a technician needs.',checklist(0)],
    ['Talos lists the T50 spray tank at **40 liters**. Open the reference below to check the specification.'],
    ['Illustration of a generic controller warning screen. Select the image to enlarge it.',{type:'image',id:'controller'}],
    ['At '+(acres*passes).toLocaleString()+' sprayed acres, these example costs use $6.50 versus $3.00 per acre.',{type:'chart',points:[{label:'Current operation',value:acres*passes*6.5},{label:'Drone operation',value:acres*passes*3}]}],
    ['Choose where sales should follow up about your package.',{type:'form',kind:'lead'}],
    ['Send your current case details to the local demo queue.',{type:'form',kind:'support'}],
    ['Explore the Talos agricultural sprayer catalog.',{type:'link',key:'drones',label:'Explore Talos products'}],
    ['Choose a file, then confirm the handoff to include it.',{type:'upload'}]
  ]
  const [content,...components]=bodies[index]
  state.offered=components.filter(c=>c.type==='form').map(c=>c.kind)
  return {version:1,intent:index===3?'roi':'general',content,components,citations:index===5?[{key:'T50',label:'Talos Drones · DJI Agras T50 · Description'}]:[],actions:[],state:{requirements:values}}
}
