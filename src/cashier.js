import * as wallet from '../wallet/client.js'
import {createElement, Wallet, X, ShieldCheck, Fingerprint, LogOut, Copy, Coins, ArrowRight, Landmark, History, Droplets} from 'lucide'

const icon=i=>createElement(i).outerHTML
const fmt=n=>Number(n??0).toLocaleString('en-US',{maximumFractionDigits:7})
const esc=s=>String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;')
const button=(id,label,style='',disabled=false)=>`<button type="button" data-cash="${id}" class="${style}" ${disabled?'disabled':''}>${label}</button>`
const line=(title,value)=>`<div class="sc-line"><span>${title}</span><strong>${value}</strong></div>`
const tabs={exchange:[Wallet,'Cashier'],vault:[Landmark,'Treasury'],history:[History,'History']}
export function cashier({openGame,toast,refresh}){
 const dialog=document.createElement('dialog')
 dialog.id='stellar-cashier'
 dialog.setAttribute('aria-label','Orbit Royale cashier')
 document.body.append(dialog)
 const find=s=>dialog.querySelector(s)
 let snapshot=null, epoch=0, state=null, busy=false, tab='exchange', side='buy', amount='1000', message='', error=false
 const token=()=>wallet.token()
 const canPlay=()=>Boolean(token()&&wallet.canPlay())
 const close=()=>dialog.close()
 const notify=(text,isError=false)=>{
   message=text;error=isError
   const status=find('.sc-status')
   if(status){status.textContent=text;status.classList.toggle('is-error',error)}
 }
 wallet.onSessionEnd(()=>{
   epoch++
   state=null
   tab='exchange';side='buy';amount='1000'
   notify('You are signed out. Use your passkey to reconnect.')
   render()
   refresh()
 })
 function verifies(t){
   if(!t||![t.circulation,t.locked,t.promo,t.available].every(x=>Number.isSafeInteger(x)&&x>=0&&x<=100000000))return false
   const reserve=Math.round(t.reserve*1000)
   return Number.isSafeInteger(reserve)&&reserve>=0&&reserve/1000===t.reserve&&
     t.available===Math.min(100000000,reserve)-t.circulation-t.locked-t.promo
 }
 const capture=t=>{snapshot={source:'local-simulation',timestamp:new Date().toISOString(),treasury:t}}
 async function loadVault(){
   const id=++epoch
   try{
     const response=await fetch('/treasury',{cache:'no-store'})
     if(!response.ok)throw Error()
     const t=await response.json()
     if(id!==epoch)return
     capture(t)
     if(tab==='vault')render()
   }catch{
     if(id!==epoch)return
     snapshot=null
     if(tab==='vault'){render();notify('Treasury unavailable. Refresh to retry.',true)}
   }
 }
 function vault(){
   const t=snapshot?.treasury
   if(!t)return '<p>Checking local reserves…</p>'+button('reloadVault','Refresh')
   if(!verifies(t))return '<p class="is-error">Backing check failed. These figures do not reconcile.</p>'+button('reloadVault','Refresh')

   const obligations=t.circulation+t.locked
   const cover=obligations?t.reserve*100000/obligations:null
   return `<h3>Proof Center</h3><small>Local reserve coverage</small>
    <div class="sc-ratio ${cover!==null&&cover<100?'is-error':''}">${cover===null?'No liabilities':fmt(Math.floor(cover*100)/100)+'%'}</div>
    ${line('XLM reserve',fmt(t.reserve)+' XLM')}
    ${line('Circulating chips',fmt(t.circulation)+' BAY')}
    ${line('Reserved game payouts',fmt(t.locked)+' BAY')}
    ${line('Promotion budget',fmt(t.promo)+' BAY')}
    ${line('Free bankroll',fmt(t.available)+' BAY')}
    <small>Coverage compares XLM backing against circulation and game payouts. Free bankroll subtracts promotions too.</small>
    <div class="sc-check">${icon(ShieldCheck)} Backing arithmetic verified</div>
    <small>Unsigned local snapshot · ${new Date(snapshot.timestamp).toLocaleTimeString()} · No onchain proof</small>
    <div class="sc-sizes">${button('reloadVault','Refresh')}${button('save','Download')}${button('verify','Check file')}</div>
    <input type="file" data-read accept=".json,application/json" hidden>`
 }
 function history(){
   if(!token()||!state||state.address!==wallet.address())return '<h3>Account activity</h3><p>Sign in to view your local receipts.</p>'+button('exchange','Go to cashier','sc-teal')
   return '<h3>Account activity</h3>'+(state?.history?.length?button('audit','Replay balance in Soroban','sc-teal')+'<small>Local Rust contract · Simulated approvals and grouped game returns. Checks balances only.</small>':'')+(state?.history?.length?`<div class="sc-ledger">${state.history.map(h=>`<div class="sc-line"><span>${esc(h.type)}<small>${esc(new Date(h.at).toLocaleString())}</small></span><strong>${fmt(h.type==='faucet'?10000:h.amount)} ${h.type==='faucet'?'XLM':'BAY'}<small>${fmt(h.balance)} BAY left</small></strong></div>`).join('')}</div>`:'<p>Your local receipts will appear here after your first transaction.</p>')
 }
 function exchange(){
   const buy=side==='buy'
   return `<div class="sc-tabs">${button('buy','Buy BAY',buy?'chosen':'')}${button('redeem','Cash out',!buy?'chosen':'')}</div>
     <label for="bay-amount">${buy?'Chips to buy':'Chips to redeem'}</label>
     <div class="sc-input"><input id="bay-amount" type="text" inputmode="numeric" maxlength="9" autocomplete="off" value="${amount}"><strong>BAY</strong></div>
     <div class="sc-sizes">${[1000,5000,10000].map(n=>button(n,fmt(n))).join('')}${button('max','Max')}</div>
     ${line(buy?'You pay':'You receive','<span id="sc-quote"></span>')}
     <small>1 XLM = 1,000 BAY · No exchange fee</small>
     ${button('trade',icon(Fingerprint)+(buy?'Confirm purchase':'Confirm cash out'),'sc-gold')}
     ${state.funded?'<small>Local faucet claimed · 10,000 XLM</small>':button('faucet',icon(Droplets)+'Get 10,000 local XLM once','sc-link')}`
 }
 function quote(){
   if(!find('#sc-quote'))return
   const n=Number(amount),buy=side==='buy'
   const lack=buy?n>Math.round(state.xlm*1000):n>state.chips
   find('#sc-quote').textContent=fmt(n/1000)+' XLM'
   const b=find('[data-cash=trade]')
   b.disabled=busy||n<1||n>100000000||lack
   b.innerHTML=lack?(buy?'Insufficient XLM':'Insufficient BAY'):icon(Fingerprint)+(buy?'Confirm purchase':'Confirm cash out')
 }
 function render(){
   if(!dialog.open)return
   const addr=wallet.address(),signed=Boolean(addr&&token()),ready=signed&&state?.address===addr
   dialog.innerHTML=`<div class="sc-head"><div><b>Stellar · Local simulation</b><h2>Casino cashier</h2></div>${button('close',icon(X),'sc-close')}</div>
   <div class="sc-grid"><div class="sc-left">
    <div class="sc-card"><span>${icon(Coins)} BAY chips</span>
    <div class="sc-balance">${ready?fmt(state.chips):'—'}</div>
    <span>${icon(Wallet)} ${ready?fmt(state.xlm):'—'} local XLM</span>
    ${signed?button('copy',esc(addr.slice(0,8))+'…'+esc(addr.slice(-6))+' '+icon(Copy),'sc-address'):'<small>Passkey wallet</small>'}</div>
    ${ready?(!state.claimed?button('claim',icon(Coins)+'Claim 10,000 BAY','sc-gold'):'')+
       (canPlay()?button('play','Play Slots '+icon(ArrowRight),'sc-teal'):button('enable',icon(ShieldCheck)+'Enable gameplay','sc-teal'))+
       '<small>'+(canPlay()?'Gameplay enabled for up to 20 actions or 30 minutes.':'Approve up to 20 actions or 30 minutes of play with one passkey check.')+' Exchanges always require a passkey.</small>':''}
    ${signed?button('logout',icon(LogOut)+'Sign out','sc-link'):''}
   </div><div class="sc-right">
    <div class="sc-nav">${Object.entries(tabs).map(([key,[i,name]])=>button(key,icon(i)+name,key===tab?'chosen':'')).join('')}</div>
    ${tab==='vault'?vault():tab==='history'?history():ready?exchange():signed?
     '<h3>Local wallet</h3>'+button('reload','Refresh balance','sc-teal'):
     `<h3>Welcome to the vault</h3><p>Create a passkey, then claim 10,000 BAY to play across all seven games.</p>
      ${button('register',icon(Fingerprint)+'Create passkey wallet','sc-gold')}
      ${button('login','Use existing passkey','sc-teal')}
      <small>Use the same local site and passkey to return. No seed phrase required.</small>`}
   </div></div>
   <div class="sc-status" role="status" aria-live="polite"></div>
   <footer>Simulated balances only · No monetary value · No network transfers</footer>`
   find('.sc-close').setAttribute('aria-label','Close cashier')
   quote()
   notify(message,error)
   for(const b of dialog.querySelectorAll('button,input'))if(busy&&b.dataset.cash!=='close')b.disabled=true
 }
 function update(value){
   if(busy||!value||!value.treasury||value.address&&value.address!==wallet.address())return
   if(state&&JSON.stringify(state)===JSON.stringify(value))return
   epoch++;capture(value.treasury);state=value
   if(!busy&&!dialog.contains(document.activeElement))render()
 }
 async function request(action){
   const id=++epoch,session=token()
   const approval=action.type==='status'?undefined:await wallet.approve(action)
   const res=await fetch('/cashier',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({token:session,action,approval})})
   const result=await res.json()
   if(!session||session!==token()||id!==epoch)throw Error('Session changed. Sign in to check your balance.')
   if(!res.ok||result.error){
     if(result.error==='Sign in again with your passkey')await wallet.logout()
     throw Error(result.error||'Cashier unavailable.')
   }
   capture(result.treasury);state=result
 }
 async function run(id){
   if(busy)return
   busy=true
   notify(id==='reload'?'Checking balances…':id==='logout'?'Signing out…':'Waiting for passkey approval…')
   render()
   try{
     if(id==='audit'){
       notify('Replaying in the local Soroban host…')
       const session=token()
       const res=await fetch('/audit',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({token:session})})
       const r=await res.json()
       if(session!==token())return
       if(!res.ok)throw Error(r.error)
       notify('Soroban replay matched '+r.checked+' entries · '+fmt(r.chips)+' BAY · '+fmt(r.xlm)+' local XLM')
     }else if(id==='logout'){
       await wallet.logout();notify('Signed out.')
     }else if(id==='register'||id==='login'||id==='reload'){
       if(id!=='reload'){await wallet[id]();refresh()}else await wallet.refresh()
       await request({type:'status'});notify(id==='reload'?'':'Wallet connected.')
     }else if(id==='enable'){
       await wallet.enablePlay();notify('Gameplay enabled. Choose any game in the resort.')
     }else{
       const n=Number(amount)
       const action=id==='trade'?{type:side,amount:n}:{type:id}
       await request(action)
       notify(id==='claim'?'Welcome bonus claimed.':id==='faucet'?'Local XLM credited.':side==='buy'?fmt(n)+' BAY purchased.':fmt(n/1000)+' local XLM received.')
     }
   }catch(e){notify(e.name==='NotAllowedError'?'Passkey request cancelled.':e.message||'Please try again.',true)}
   finally{busy=false;render()}
 }
 function open(){
   if(!dialog.open)dialog.showModal()
   if(busy)return
   tab='exchange';notify('');render()
   if(token())run('reload');else loadVault()
 }
 dialog.addEventListener('change',async e=>{
   if(!e.target.matches('[data-read]'))return
   const file=e.target.files?.[0]
   e.target.value=''
   if(!file)return
   try{
     if(file.size>8192)throw Error()
     const obj=JSON.parse(await file.text())
     if(obj.source!=='local-simulation'||!verifies(obj.treasury))throw Error()
     notify('File arithmetic checks out. Authenticity and freshness are unverified.')
   }catch{notify('Invalid local snapshot or inconsistent backing.',true)}
 })
 dialog.addEventListener('input',e=>{
   if(e.target.id==='bay-amount'){amount=e.target.value=/^\d*$/.test(e.target.value)?e.target.value:'';quote()}
 })
 dialog.addEventListener('keydown',e=>e.stopPropagation())
 dialog.addEventListener('click',async e=>{
   const id=e.target.closest('button')?.dataset.cash
   if(!id)return
   if(id==='close')return close()
   if(busy)return
   notify('')
   if(id==='save'){
     const a=document.createElement('a')
     a.href=URL.createObjectURL(new Blob([JSON.stringify(snapshot,null,2)],{type:'application/json'}))
     a.download='orbit-royale-local-treasury.json';a.click()
     setTimeout(()=>URL.revokeObjectURL(a.href),2000)
     return
   }
   if(id==='verify')return find('[data-read]').click()
   if(id==='reloadVault')return loadVault()
   if(Object.hasOwn(tabs,id)){tab=id;if(tab==='vault')loadVault()}
   else if(id==='buy'||id==='redeem')side=id
   else if(id==='play'){close();openGame('slots');return}
   else if(id==='copy'){
     try{await navigator.clipboard.writeText(wallet.address());notify('Local wallet address copied.')}
     catch{notify(wallet.address())}
     return
   }else if(id==='max'||/^\d+$/.test(id))amount=id==='max'?String(Math.min(100000000,side==='buy'?Math.round(state.xlm*1000):state.chips)):id
   else return run(id)
   render()
 })
 async function status(){if(!token())return null;await request({type:'status'});return state}
 return {open,close,update,canPlay,token,status}
}
