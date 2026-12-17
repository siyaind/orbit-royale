/* Runs locally. Private witnesses never leave the worker's browser. */
importScripts('/proofs/snarkjs.min.js')
onmessage=async({data:{name,input}})=>{
 try{
  if(!['ride','notes'].includes(name))throw Error()
  const base='/proofs/'+name
  const vk=await fetch(base+'.json').then(r=>r.json())
  const result=await snarkjs.groth16.fullProve(input,base+'.wasm',base+'.zkey',undefined,undefined,{singleThread:true})
  if(!await snarkjs.groth16.verify(vk,result.publicSignals,result.proof))throw Error()
  postMessage(result)
 }catch{postMessage({error:'Proof generation failed. Check your numbers and retry.'})}
}
