import {createHmac,timingSafeEqual} from 'node:crypto'
import {QueueClient} from '@vercel/queue'

export const topic='orbit-stack-settlement'
export const queue=new QueueClient({region:'iad1'})
const mac=(player,id,due,cup=false)=>createHmac('sha256',process.env.ORBIT_OPERATOR.trim())
 .update(JSON.stringify([cup?'orbit-cup-timeout-v1':'orbit-finish-v1',player,id,due])).digest()
export async function schedule(player,id,deadline){
 const due=deadline-100
 const token=mac(player,id,due).toString('hex')
 await queue.send(topic,{player,id,due,token},{
   delaySeconds:Math.max(1,due-Math.floor(Date.now()/1000)),retentionSeconds:1080,
   idempotencyKey:'orbit-'+id+'-'+due
 })
}
export function authentic(job){
 return typeof job?.token==='string'&&/^[0-9a-f]{64}$/.test(job.token)&&
    timingSafeEqual(mac(job.player,job.id,job.due,job.cup===true),Buffer.from(job.token,'hex'))
}

export async function scheduleCup(player,id,deadline){
 const due=deadline+12
 const token=mac(player,id,due,true).toString('hex')
 await queue.send(topic,{player,id,due,token,cup:true},{
   delaySeconds:Math.max(1,due-Math.floor(Date.now()/1000)),retentionSeconds:1080,
   idempotencyKey:'orbit-cup-'+id+'-'+due
 })
}
