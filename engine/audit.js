import {execFile} from 'node:child_process'
import {promisify} from 'node:util'
import {existsSync} from 'node:fs'
import {resolve} from 'node:path'
const run=promisify(execFile)
const games=['derby','slots','poker','blackjack','roulette','craps','baccarat']
const limits=[5,60,2,3,36,5,10]
// History may contain interleaved delayed payments and zero-return wagers.
// Normalize gross credits by game for a balance reconstruction only.
export function trace({chips,xlm,history}){
 if(!history.length||history.length>=80)throw Error('Replay requires a wallet with 1–79 activity records.')
 const rows=[],bets=[]
 let total=0
 for(const {amount,type,balance} of [...history].reverse()){
   if(!Number.isSafeInteger(amount)||balance!==(total+=amount)||balance<0)throw Error('Inconsistent wallet history.')
   if(type==='claim'||type==='faucet')rows.push([type])
   else if(type==='redeem'||type==='buy')rows.push([type,Math.abs(amount)])
   else {
     const game=games.indexOf(type)
     if(game<0)throw Error('Unsupported table in history.')
     if(amount<0){
       const bet=['bet',game,-amount,0]
       bets.push(bet);rows.push(bet)
     }else{
       let rest=amount
       for(const b of bets)if(b[1]===game){
         const credit=Math.min(rest,b[2]*limits[game]-b[3])
         b[3]+=credit;rest-=credit
       }
       if(rest)throw Error('Credits exceed recorded wager limits.')
     }
   }
 }
 if(chips!==total||!Number.isSafeInteger(chips)||!Number.isSafeInteger(Math.round(xlm*1000)))throw Error('Inconsistent balance.')
 rows.push(['end',chips,Math.round(xlm*1000)])
 return rows.map(r=>r.join(' ')).join(';')
}
let busy=false
export async function audit(state){
 const data=trace(state)
 if(busy)throw Error('Soroban is checking a wallet. Retry shortly.')
 busy=true
 try{
   const cwd=resolve('stellar'),home=cwd+'/.cargo-home'
   const env={...process.env,BAY_TRACE:data}
   if(existsSync(home+'/bin/cargo'))Object.assign(env,{CARGO_HOME:home,RUSTUP_HOME:cwd+'/.rustup',PATH:home+'/bin:'+env.PATH})
   const {stdout}=await run('cargo',['test','--locked','--offline','--lib','replay::cashier_trace','--','--exact'],{cwd,env,timeout:90000})
   if(!stdout.includes('1 passed'))throw Error()
   return {checked:state.history.length,chips:state.chips,xlm:state.xlm}
 }catch{throw Error('Replay unavailable or balances did not match. Run npm run test:soroban locally to check the Rust host.')}
 finally{busy=false}
}
