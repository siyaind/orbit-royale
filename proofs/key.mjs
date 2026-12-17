import {writeFileSync} from 'node:fs'
import vk from './ride.json' with {type:'json'}
const g1=p=>p.slice(0,2)
const g2=p=>[p[0][1],p[0][0],p[1][1],p[1][0]]
if(vk.nPublic!==3||vk.IC.length!==4||vk.curve!=='bn128')throw Error('Unexpected verification key')
const words=[...g1(vk.vk_alpha_1),...g2(vk.vk_beta_2),...g2(vk.vk_gamma_2),...g2(vk.vk_delta_2),...vk.IC.flatMap(g1)]
writeFileSync('cup/src/ride.vk',Buffer.from(words.map(v=>BigInt(v).toString(16).padStart(64,'0')).join(''),'hex'))
