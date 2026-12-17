import {sha256} from '@noble/hashes/sha256'
import {bytesToHex,utf8ToBytes} from '@noble/hashes/utils'
export const sectors=['Break','Bend','Sprint']
export const hex=v=>BigInt(v).toString(16).padStart(64,'0')
export function context(player,id){
 const bytes=new Uint8Array(64)
 bytes.set(utf8ToBytes(player))
 new DataView(bytes.buffer).setBigUint64(56,BigInt(id))
 return BigInt('0x'+bytesToHex(sha256(bytes).slice(1))).toString()
}
export const blind=()=>BigInt('0x'+bytesToHex(crypto.getRandomValues(new Uint8Array(30)))).toString()
export function plan(player,id,stamina,sector){
 if(stamina.length!==3||!stamina.every(v=>Number.isInteger(v)&&v>=0)||stamina.reduce((a,b)=>a+b,0)!==100||![0,1,2].includes(sector))throw Error('Allocate exactly 100 stamina and choose one boost.')
 return {context:context(player,id),salt:blind(),stamina,boost:[0,1,2].map(i=>Number(i===sector))}
}
export function submission({publicSignals,proof}){
 const [lock,pace]=publicSignals
 const {pi_a:a,pi_b:b,pi_c:c}=proof
 return {lock:hex(lock),pace:Number(pace),proof:[a[0],a[1],b[0][1],b[0][0],b[1][1],b[1][0],c[0],c[1]].map(hex).join('')}
}
export const legs=pace=>[pace&127,pace>>7&127,pace>>14&127]
export function scores(riders,n=3){
 return riders.map(a=>!a.pace?-1:riders.reduce((points,b)=>{
   if(a===b||!b.pace)return points
   const other=legs(b.pace)
   return legs(a.pace).slice(0,n).reduce((s,p,j)=>s+1+Math.sign(p-other[j]),points)
 },0))
}
export function audit(race,prize=1000000){
 if(race.stage!==2||race.riders.length!==race.seats)return false
 const pts=scores(race.riders),top=Math.max(...pts)
 const share=Math.floor(prize/pts.filter(s=>s===top).length)
 return top>=0&&race.riders.every((r,i)=>r.points===Math.max(0,pts[i])&&Number(r.paid)===(pts[i]===top?share:0))
}
