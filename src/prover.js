export function prove(name,input){
 return new Promise((resolve,reject)=>{
   const w=new Worker('/proofs/worker.js')
   const timer=setTimeout(()=>finish({error:'Proof timed out. Try again.'}),75000)
   function finish(data){
     clearTimeout(timer)
     w.terminate()
     if(data.error)reject(Error(data.error))
     else resolve(data)
   }
   w.onmessage=e=>finish(e.data)
   w.onerror=()=>finish({error:'Could not load the local proof engine.'})
   w.postMessage({name,input})
 })
}
