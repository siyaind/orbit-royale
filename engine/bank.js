// Local sandbox only. One integer unit represents 1 BAY or 0.001 simulated XLM.
// Never treat this file-backed state as evidence of Stellar network balances.
import {createHash} from 'node:crypto'
import {spots} from './roulette.js'
export const supply = 100_000_000
export const stellarId = address => {
 if (typeof address!=='string'||!/^C[A-Z2-7]{55}$/.test(address)) throw Error('Sign in with a Stellar passkey.')
 return createHash('sha256').update('stellar:'+address).digest('hex').slice(0,32)
}
function vault(state){
 return state.bank??={reserve:9_500_000,promo:2_000_000,claims:[]}
}
export function history(p,type,amount,at=Date.now()){
 const entries=p.history??=[]
 entries.unshift({type,amount,at,balance:p.chips})
 entries.length=Math.min(entries.length,80)
}
// Account balances and solo hands follow the player. Tickets and multiplayer
// pots belong to their venue until settlement, including after a room switch.
function* venues(state){
 yield state.rooms
 for(const lobby of state.lobbies?.values()||[])yield lobby.rooms
}
function pending(players,{derby,roulette,poker}){
 let locked=0
 if(!derby.paid)for(const [id,t] of derby.bets||[]){
   if(players.get(id)?.stellar)locked+=Math.floor(t.stake*t.odds/10)
 }
 if(!roulette.settled)for(const t of roulette.tickets||[]){
   if(players.get(t.id)?.stellar)for(const b of t.bets)locked+=b.amount*spots.get(b.spot).gross
 }
 for(const t of poker.tables||[]){
   if(t.outcome||!t.seats.some(s=>players.get(s.id)?.stellar))continue
   // Human pots are fully escrowed. A bot may contribute up to the table cap.
   for(const s of t.seats)locked+=s.bot?t.cap:s.paid
 }
 return locked
}
function pokerHold(state,id){
 let held=0
 for(const {poker} of venues(state))for(const t of poker.tables||[]){
   if(t.outcome)continue
   const seat=t.seats.find(s=>s.id===id)
   // The effective stack is agreed at deal time. Its uncommitted portion
   // remains in circulation, so restrict withdrawals without reserving twice.
   if(seat)held+=Math.max(0,t.cap-seat.paid)
 }
 return held
}
export function treasury(state){
 const {players}=state
 const {reserve,promo}=vault(state)
 let circulation=0,locked=0
 for(const p of players.values())if(p.stellar){
   if(!Number.isSafeInteger(p.chips)||p.chips<0)throw Error('Invalid BAY balance.')
   circulation+=p.chips
   const {blackjack:b,craps:c}=p.tables
   if(b?.phase==='playing')for(const h of b.hands)locked+=h.stake*2.5
   if(c?.point)locked+=c.bet*2
 }
 for(const rooms of venues(state))locked+=pending(players,rooms)
 const available=Math.min(supply,reserve)-circulation-locked-promo
 if(!Number.isSafeInteger(available)||available<0)throw Error('Insufficient treasury backing.')
 return {reserve:reserve/1000,circulation,locked,promo,available}
}
const gross={slots:60,baccarat:9,derby:4.8,roulette:36,blackjack:2.5,craps:4,poker:1}
export function checkStake(state,game,n){
 // Reserve the largest possible return before an instant draw, even on losses.
 if(treasury(state).available<Math.ceil(n*gross[game])-n)throw Error('Insufficient game bankroll. Try a smaller stake.')
}
export function exchange(state,address,action,now=Date.now()){
 const id=stellarId(address),b=vault(state)
 const p=state.players.get(id)||{id,name:'Player '+id.slice(0,4).toUpperCase(),avatar:0,pos:[0,0,21.5,3.14],
   stellar:true,wallet:address,game:'',chips:0,tables:{},activity:[],left:now,seen:now}
 p.xlmUnits??=0
 const {type,amount}=action
 if(type==='claim'){
   if(p.claimed)throw Error('Welcome chips already claimed.')
   if(b.promo<10000)throw Error('Promotional reserve exhausted.')
   b.claims=b.claims.filter(t=>Math.floor(t/3600000)===Math.floor(now/3600000))
   if(b.claims.length>=10)throw Error('Welcome limit reached. Try again next hour.')
   b.claims.push(now)
   b.promo-=10000
   p.claimed=true
   p.chips+=10000
   history(p,type,10000,now)
 }else if(type==='faucet'){
   if(p.funded)throw Error('This local wallet already received test XLM.')
   p.funded=true
   p.xlmUnits+=10000000
   history(p,type,0,now)
 }else if(type==='buy'||type==='redeem'){
   if(!Number.isSafeInteger(amount)||amount<=0||amount>supply)throw Error('Enter a positive whole BAY amount.')
   const delta=type==='buy'?amount:-amount
   if(delta>p.xlmUnits)throw Error('Not enough local test XLM.')
   if(-delta>p.chips)throw Error('Not enough BAY.')
   if(delta<0&&p.chips+delta<pokerHold(state,id))throw Error('Finish your poker hand before withdrawing the table stack.')
   if(delta>0&&b.reserve+delta>supply)throw Error('BAY supply exhausted.')
   p.xlmUnits-=delta
   b.reserve+=delta
   p.chips+=delta
   history(p,type,delta,now)
 }else if(type!=='status')throw Error('Unknown cashier action.')
 if(type!=='status')state.players.set(id,p)
 return {address,chips:p.chips,xlm:p.xlmUnits/1000,claimed:!!p.claimed,funded:!!p.funded,
   history:structuredClone(p.history||[]),treasury:treasury(state)}
}
