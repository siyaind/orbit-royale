import {derbyClock} from './derby-clock.js'
import {runners,netReturn} from './derby-ticket.js'
import {wire} from '../wallet/wire.js'
import {createElement,Fingerprint,Wallet,X,ExternalLink} from 'lucide'
import config from '../stellar-client/testnet.json' with {type:'json'}
const icon=i=>createElement(i).outerHTML
const money=v=>Number(v).toLocaleString('en-US',{maximumFractionDigits:7})
const short=v=>v.slice(0,6)+'…'+v.slice(-5)
const link=(type,id,text)=>'<a class="or-link" target="_blank" rel="noopener noreferrer" href="https://stellar.expert/explorer/testnet/'+type+'/'+id+'">'+text+icon(ExternalLink)+'</a>'
const btn=(id,text,style='')=>'<button data-cash="'+id+'" class="'+style+'">'+text+'</button>'
export function testnet({toast,refresh,openGame,onView,onChange,onLost}){
 const dialog=document.createElement('dialog')
 dialog.id='stellar-cashier'
 dialog.setAttribute('aria-label','Orbit Royale Testnet cashier')
 document.body.append(dialog)
 let socket,state=null,expired=false,busy=false,locked=false,active='',history=[],pending=[],skew=0,side='redeem',amount=1000
 const $=s=>dialog.querySelector(s)
 const playable=()=>!expired&&state?.session?.remaining>0&&Number(state.session.budget)>0&&Number(state.session.expires)*1000>Date.now()
 function notify(msg){
   if(dialog.open)$('.sc-status').textContent=msg
   else toast(msg)
 }
 // Keep a small device-local record of the game server's calls. These are
 // labels only. The amounts and transaction links always come from Stellar.
 let races=null,lastRecord='',playback
 function recordKey(){return 'orbit-derby-'+config.vault.value+'-'+state.player}
 function records(){
   try{
     const list=JSON.parse(localStorage.getItem(recordKey()))
     if(Array.isArray(list))return list.filter(r=>r&&Number.isInteger(r.horse)&&runners[r.horse]).slice(0,12)
   }catch{}
   return []
 }
 function record(t){
   if(!t?.id||!state)return
   const {id,horse,winner,stake,odds}=t
   const mark=[state.player,id,horse,winner].join('/')
   if(mark===lastRecord)return
   lastRecord=mark
   const list=records().filter(r=>r.id!==id)
   try{localStorage.setItem(recordKey(),JSON.stringify([{id,horse,winner,stake,odds},...list].slice(0,12)))}catch{}
 }
 function derbyList(){
   const local=records()
   return '<h3>Derby history</h3><small>Up to 12 tickets from the last 5,000 ledgers. Returns include your stake. Horse details are saved on this device.</small>'+
     '<div class="sc-ledger">'+(races.length?races.map(r=>{
       const t=local.find(t=>t.id===r.id&&t.stake===r.stake)
       const finished=Number.isInteger(t?.winner)&&runners[t.winner]
       const note=t?'<small>On this device · Picked '+runners[t.horse]+(finished?' · Winner '+runners[t.winner]:'')+'</small>':''
       const mismatch=finished&&r.paid!=null&&r.paid!==(t.horse===t.winner?Math.floor(t.stake*t.odds/10):0)
       return '<div class="sc-race"><b>Ticket #'+r.id+' · '+money(r.stake)+' BAY bet</b>'+note+
         '<div>'+(r.paid==null?'Return unavailable':netReturn(r))+'</div>'+
         (mismatch?'<small class="is-error">Return differs from the saved race. Keep these transaction links for review.</small>':'')+
         '<div class="sc-tabs">'+link('tx',r.wager,'Wager')+(r.settlement?link('tx',r.settlement,'Settlement'):'')+'</div></div>'
     }).join(''):'<p>No recent Derby tickets found.</p>')+'</div>'+btn('exchange','Back to exchange')
 }
 let verified=[],recoveryNote='',check=0,recheck
 function renderRecovery(){
   const panel=$('.or-recovery')
   if(!panel)return
   panel.innerHTML=(recoveryNote?'<small>'+recoveryNote+'</small>':'')+verified.map(b=>
     b.seconds?'<small>Ticket #'+b.id+' · '+money(b.stake)+' BAY pending. Refund available in about '+Math.ceil(b.seconds/60)+' min if still unsettled.</small>':
       btn('refund-'+b.id,'Refund '+money(b.stake)+' BAY · #'+b.id)).join('')
   for(const b of panel.querySelectorAll('button'))b.disabled=busy||expired
 }
 async function reconcile(){
   const revision=++check
   clearTimeout(recheck)
   verified=[];recoveryNote=''
   if(!state||expired||!pending.length||active){renderRecovery();return}
   const ids=[...new Set(pending)]
   recoveryNote='Checking outstanding wagers on Stellar…';renderRecovery()
   try{
     const open=[]
     for(let i=0;i<ids.length;i+=8){
       open.push(...await socket.request('recoveries',{ids:ids.slice(i,i+8)}))
       if(check!==revision||active)return
     }
     pending=pending.filter(id=>!ids.includes(id)||open.some(b=>b.id===id))
     save()
     verified=open
     recoveryNote=open.length?'Only an unsettled stake can be refunded after 15 minutes.':''
     const waits=open.filter(b=>b.seconds>0).map(b=>b.seconds)
     if(waits.length&&dialog.open)recheck=setTimeout(reconcile,Math.min(...waits,60)*1000+500)
   }catch{
     if(check!==revision)return
     recoveryNote='Could not verify outstanding wagers. Refresh balances to retry.'
   }
   renderRecovery()
 }
 dialog.addEventListener('close',()=>{clearTimeout(recheck);check++;verified=[];recoveryNote=''})
 function render(){
   const account=state?.player,t=state?.treasury
   const welcome=!state?btn('login',icon(Fingerprint)+' Use existing passkey','sc-gold')+btn('register','Create passkey wallet','sc-teal'):
     expired?btn('login',icon(Fingerprint)+' Reconnect with passkey','sc-gold')+btn('logout','Disconnect'):
     (!state.claimed?btn('claim','Claim 10,000 BAY','sc-gold'):'')+
     (!state.claimed&&!state.chips?'':playable()?btn('blackjack','Play Blackjack','sc-gold')+btn('play','Play Sunset Sevens','sc-teal')+btn('revoke','End gameplay session'):
      btn('enable','Enable Testnet play','sc-teal'))+btn('status','Refresh balances')+btn('history',races?'Refresh Derby history':'Derby history')+btn('logout','Disconnect')
   const info=!state?'<h3>One wallet, seven games</h3><p>Already have a wallet? Use your original passkey to check your balance. New players can create a wallet and claim 10,000 BAY once. Orbit Royale covers network fees.</p><small>Practice mode supports friend rooms. Testnet uses individual tables and Sol as your poker opponent. All results are generated by the game server. Public ledger entries have no cash value.</small>':
    races?derbyList():'<h3>Exchange</h3><div class="sc-tabs">'+btn('redeem','BAY → XLM',side==='redeem'?'chosen':'')+btn('buy','XLM → BAY',side==='buy'?'chosen':'')+'</div><label class="sc-input"><input aria-label="BAY amount" type="number" step="1" min="1" max="10000000" value="'+amount+'"> BAY</label>'+btn('trade','','sc-teal')+
    '<small>1 test XLM = 1,000 BAY · No exchange fee</small><div class="sc-line">Vault reserves<strong>'+money(Number(t.reserve_stroops)/1e7)+' XLM</strong></div><div class="sc-line">Vault-wide pending returns<strong>'+money(t.liabilities)+' BAY</strong></div>'
   dialog.innerHTML='<div class="sc-head"><div><b>Orbit Royale · Stellar Testnet</b><h2>BAY Cashier</h2></div>'+btn('close',icon(X),'sc-close')+'</div><div class="sc-grid"><div class="sc-left"><div class="sc-card"><span>'+icon(Wallet)+' '+(account?'Onchain balance':'Welcome bonus')+'</span><div class="sc-balance">'+money(state?.chips??10000)+' BAY</div>'+(account?'<span>'+money(state.xlm)+' test XLM</span>'+link('contract',account,short(account)):'<small>Once per smart account</small>')+'</div>'+welcome+'<small>'+(playable()?state.session.remaining+' wagers left · '+money(state.session.budget)+' BAY allowance':'Gameplay approval allows up to 20 wagers and 10,000 BAY over 30 minutes. Cashier transfers require a new passkey signature.')+'</small></div><div class="sc-right">'+info+link('contract',config.vault.value,'View vault on Stellar')+'<div class="or-recovery"></div><div class="or-receipts"></div></div></div><div class="sc-status" role="status"></div>'
   $('.sc-close').setAttribute('aria-label','Close cashier')
   for(const b of dialog.querySelectorAll('button'))b.disabled=busy&&b.dataset.cash!=='close'
   if(state&&!races){
     const input=$('input')
     const update=()=>{
       amount=Number(input.value)
       const b=$('[data-cash=trade]')
       b.textContent=(side==='redeem'?'Receive ':'Spend ')+money(amount/1000)+' test XLM'
       b.disabled=expired||busy||!Number.isSafeInteger(amount)||amount<=0||amount>(side==='redeem'?state.chips:Math.round(state.xlm*1000))
     }
     input.oninput=update;update()
     renderRecovery()
     $('.or-receipts').innerHTML=history.slice(0,16).map(m=>link('tx',m.hash,(m.game||'')+' '+m.action+' · '+short(m.hash))).join('')
   }
 }
 function save(){
   if(!state)return
   try{localStorage.setItem('orbit-pending-'+state.player,JSON.stringify(pending))}catch{}
 }
 function apply(v){
   if(v.game==='derby'){
     playback??=derbyClock()
     playback.update(v)
     const {ticket,receipt}=v.view
     record(ticket?.paid==null&&ticket?ticket:receipt)
   }
   locked=v.locked
   skew=v.now-Date.now()
   if(state)state.chips=v.chips
   onChange(state);onView(v)
 }
 function connect(){
   const current=wire(m=>{
     if(current!==socket)return
     if(m.type==='restoring')return notify('Reconnecting to your table…')
     if(m.type==='view'){
       if(m.game!==active)return
       if(m.reconciled?.length){
         pending=pending.filter(id=>!m.reconciled.includes(id))
         save()
       }
       apply(m)
       if(m.restored&&m.locked)notify('Back at your table. Your ticket is still active.')
       return
     }
     if(m.type==='failure'){
       if(m.roundClosed){
         locked=false;active='';onLost();onChange(state)
         render();dialog.showModal();reconcile()
         notify(m.error+' Check your receipts before placing another wager.')
       }else notify(m.error)
       return
     }
     if(m.type==='disconnect'){
       // The gameplay socket can expire while the device displays a passkey prompt.
       // The cashier has a separate connection and keeps the last verified state.
       if(active){
         locked=false;active='';onLost();onChange(state)
         render();dialog.showModal();reconcile()
         notify('Game disconnected. Refresh balances and check any pending wagers.')
       }
       return
     }
     if(m.type==='checking')notify('Checking whether Stellar received your claim…')
     if(m.type==='pending')notify('Confirming '+m.action+' on Stellar…')
     if(m.type==='receipt'){
        history.unshift(m)
        if(m.action==='wager'){
          pending.push(m.id)
          if(state?.session){state.session.remaining--;state.session.budget-=m.stake}
        }
        if(['refund','settle'].includes(m.action))pending=pending.filter(id=>id!==m.id)
        save()
        notify('Stellar confirmed '+m.action+' · ledger '+m.ledger)
     }
   })
   socket=current
 }
 async function run(id){
   if(id==='close')return dialog.close()
   if(busy)return
   if(active)return notify('Leave your game before using the cashier.')
   if(id==='exchange'){races=null;render();return}
   if(id!=='history')races=null
   if(id==='logout'){
     check++;clearTimeout(recheck);verified=[];recoveryNote='';socket?.close();socket=null;state=null;expired=false;history=[];pending=[];onChange(null);render();return
   }
   if(id==='play'||id==='blackjack'){dialog.close();openGame(id==='play'?'slots':id);return}
   if(['buy','redeem'].includes(id)){side=id;render();return}
   busy=true;render()
   try{
     if(id==='history'){
       notify('Reading Derby transactions from Stellar…')
       races=await socket.request('cash',{action:{type:'history'}})
       busy=false;render()
       $('.sc-right').scrollIntoView({block:'nearest'})
       return
     }
     const register=id==='register'
     if(register||id==='login'){
       socket?.close();history=[];pending=[];connect()
       notify(register?'Approve your passkey, then wait for deployment…':'Confirm your passkey…')
       state=await socket.request('connect',{register})
       expired=false
       try{pending=JSON.parse(localStorage.getItem('orbit-pending-'+state.player)||'[]').filter(x=>typeof x==='string'&&/^[1-9][0-9]{0,19}$/.test(x)&&BigInt(x)<2n**64n)}catch{pending=[]}
     }else{
       notify(id==='status'?'Reading Stellar balances…':'Preparing your Stellar transaction…')
       if(id.startsWith('refund-')){
         if(!verified.some(b=>b.id===id.slice(7)&&!b.seconds))throw Error('Check the wager again before requesting a refund.')
         state=await socket.request('refund',{id:id.slice(7)})
       }else state=await socket.request('cash',{action:{type:id==='trade'?side:id==='enable'?'authorize_play':id,amount}})
     }
     onChange(state);busy=false;render();reconcile()
     notify(id==='claim'&&state.claimed?'Welcome claim verified. Your balance is '+money(state.chips)+' BAY.':playable()?'Session ready. All seven games use this BAY balance.':state.claimed?'Balances verified on Stellar Testnet.':'Wallet ready. Claim your welcome stack.')
   }catch(e){
     busy=false
     if(state&&e.message?.includes('Session expired'))expired=true
     render()
     if(id.startsWith('refund-'))reconcile()
     if(e.name==='NotAllowedError'||e.name==='AbortError')notify('Approval cancelled or timed out. Try again with your original passkey.')
     else if(id==='claim'&&e instanceof TypeError)notify('Could not confirm your claim. Refresh balances before retrying.')
     else notify(e.message)
   }
 }
 dialog.onclick=e=>{const id=e.target.closest('button')?.dataset.cash;if(id)run(id)}
 return {
   open(){render();dialog.showModal();reconcile()},
   canPlay:playable,now:()=>active==='derby'&&playback?playback.now():Date.now()+skew,
   get state(){return state},get locked(){return locked},get busy(){return busy},
   async enter(game){
     races=null;playback=null;active=game
     try{apply(await socket.request('join',{game}));return true}
     catch(e){active='';toast(e.message);return false}
   },
   async action(action){
     try{toast('Stellar Testnet · processing…');apply(await socket.request('act',{action}));return true}
     catch(e){toast(e.message);return false}
   },
   leave(){if(!active)return;active='';locked=false;socket?.request('leave').catch(e=>toast(e.message))}
 }
}
