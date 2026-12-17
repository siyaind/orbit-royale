import {verify,hash,chainLink,simulate,proofResult} from '../engine/fair.js'
import contract from '../stellar-client/hybrid.json' with {type:'json'}
import {runners} from './derby-ticket.js'
export const gameLabels={derby:'Royal Derby',roulette:'Roulette',craps:'Craps',slots:'Sunset Sevens',poker:'Poker',blackjack:'Blackjack',baccarat:'Baccarat'}
const money=n=>Number(n).toLocaleString('en-US')
const rounds=n=>n+(n===1?' round':' rounds')
const short=x=>x.slice(0,8)+'…'+x.slice(-6)
const signed=x=>x>0?'+'+money(x):money(x)
const link=(id,title)=>/^[0-9a-f]{64}$/.test(id)?'<a class="or-link" target="_blank" rel="noopener noreferrer" href="https://stellar.expert/explorer/testnet/tx/'+id+'">'+title+' ↗</a>':''
export function checkRound(v,stack){
 const r=v.proof
 if(!r)return
 if(!stack||stack.id!==v.hybrid.id||stack.root!==v.hybrid.root||chainLink(stack.salt)!==stack.client||
   !Number.isInteger(r.number)||r.number<1||r.number>64||chainLink(r.seed,r.number)!==stack.root||
   r.game!==v.game||r.number!==v.hybrid.total)throw Error('Round commitment mismatch')
 const replay=simulate(stack,r)
 if(!replay.done||hash(proofResult(replay))!==hash(r.receipt)||hash(v.view)!==hash(replay.view)||v.chips!==replay.chips)throw Error('Round playback mismatch')
}
export function clockText(stack){
 const s=Math.max(0,stack.deadline-Math.floor(Date.now()/1000))
 return Math.floor(s/60)+':'+String(s%60).padStart(2,'0')
}
export function stackPanel(stack,btn){
 const live=stack.phase==='playing'
 const colors={playing:'In play',closed:'Settled',expired:'Expired',closing:'Confirming',reserved:'Reserved',refunded:'Refunded',opening:'Opening'}
 const locked=stack.game
 return '<div class="or-stack"><div class="sc-line"><b>'+colors[stack.phase]+' · #'+(stack.id||'…')+'</b>'+
   (live?'<time>'+clockText(stack)+'</time>':'')+'</div>'+
   '<div class="or-total">'+money(stack.phase==='refunded'?stack.stack:stack.chips)+' BAY</div>'+
   '<small>'+money(stack.stack)+' BAY reserved · '+rounds(stack.total)+' complete</small>'+
   (locked?btn('resume','Resume '+gameLabels[locked],'sc-gold'):'')+
   (live?'<small>New rounds stop at 3 min left. '+(stack.scheduled?'Auto-settlement scheduled at 1:40 left.':'Settle manually before time runs out.')+' After expiry only the original stake can be recovered.</small>':'')+
   (!locked&&['playing','reserved','closing'].includes(stack.phase)?btn('settle','Settle '+money(stack.chips)+' BAY','sc-teal'):'')+
   (stack.salt?btn('verify','Verify rounds & receipts'):'')+
   '<div class="or-links">'+link(stack.openHash,'Reserve')+link(stack.closeHash,'Settlement')+'</div></div>'
}
function outcome({game,receipt:{result:v}}){
 switch(game){
   case 'derby':return 'Pick '+runners[v.ticket.horse]+' · Winner '+runners[v.result[0]]
   case 'roulette':return 'Number '+v.history[0]
   case 'slots':return 'Reels '+v.last.symbols.map(x=>x+1).join(' / ')+' · '+v.last.multiplier+'×'
   case 'blackjack':return 'You '+v.hands.map(h=>h.score).join(' & ')+' · Dealer '+v.dealer.score
   case 'poker':return 'Winner · '+v.outcome.winner
   case 'craps':return 'Dice '+v.last.dice.join(' + ')+' · '+v.last.outcome
   case 'baccarat':return 'Player '+v.last.left+' · Banker '+v.last.right
 }
}
export function proofPanel(evidence,btn){
 const {book,record,session}=evidence
 const {digest,balance}=verify(book,record)
 return '<h3>Fair play receipts</h3><strong class="or-pass">'+(record.digest?'Replay & Stellar settlement match':'Replay matches · settlement pending')+'</strong>'+
   '<small>Session #'+book.id+' · '+rounds(book.rounds.length)+' · '+money(balance)+' BAY</small>'+
   '<div class="sc-ledger">'+[...book.rounds].reverse().map(r=>
     '<div class="sc-race"><b>#'+r.number+' · '+gameLabels[r.game]+' · '+signed(r.receipt.final-r.initial)+' BAY</b>'+
     '<small>'+outcome(r)+'</small><small>'+money(r.receipt.stake)+' bet · '+money(r.receipt.paid)+' returned</small></div>').join('')+'</div>'+
   '<small>Hash chain '+short(book.root)+'<br>Receipt '+short(digest)+'</small>'+
   '<div class="or-links">'+link(session.openHash,'Reserve')+link(session.closeHash,'Settlement')+'</div>'+
   '<small>Download includes your wallet address, moves, cards and revealed seeds. Keep it private.</small>'+
   btn('download','Download proof')+btn('exchange','Back to cashier')
}
export function downloadProof(evidence){
 const payload={contract:contract.contract.value,...evidence}
 const a=document.createElement('a')
 a.download='orbit-session-'+evidence.book.id+'.json'
 a.href=URL.createObjectURL(new Blob([JSON.stringify(payload,null,2)],{type:'application/json'}))
 a.click()
 setTimeout(()=>URL.revokeObjectURL(a.href),1000)
}
