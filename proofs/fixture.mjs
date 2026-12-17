// Public test vectors for the contract host. Never use these openings in play.
import {groth16} from 'snarkjs'
import {writeFileSync} from 'node:fs'
import {plan,submission} from '../engine/jockey.js'
import cup from '../stellar-client/cup.json' with {type:'json'}
const players=[cup.vault,cup.contract.value]
let bytes=''
for(const [i,p] of players.entries()){
 const witness=plan(p,123,i?[18,42,40]:[58,17,25],i)
 witness.salt=String(700+i)
 const raw=await groth16.fullProve(witness,'proofs/ride.wasm','proofs/ride.zkey',null,null,{singleThread:true})
 const x=submission(raw)
 bytes+=x.lock+x.pace.toString(16).padStart(8,'0')+x.proof
}
writeFileSync('cup/src/test.bin',Buffer.from(bytes,'hex'))
process.exit(0)
