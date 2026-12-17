"""Opt-in live check. Uses a disposable passkey, one promotion and sponsored Testnet fees."""
import os, subprocess
from playwright.sync_api import sync_playwright
if os.environ.get('ORBIT_LIVE_TEST') != '1':
    raise SystemExit('Read STELLAR.md, then set ORBIT_LIVE_TEST=1 for a real Testnet run.')
bundle = subprocess.check_output(['node_modules/.bin/esbuild', 'wallet/wire.js','--bundle','--format=iife','--global-name=Orbit'], text=True)
p=sync_playwright().start()
browser=p.chromium.launch(executable_path=os.getenv('CHROMIUM','/usr/bin/chromium'))
tab=browser.new_page()
tab.on('console',lambda msg:print(msg.text,flush=True))
c=tab.context.new_cdp_session(tab)
c.send('WebAuthn.enable')
auth=c.send("WebAuthn.addVirtualAuthenticator",{"options":{"protocol":"ctap2","transport":"internal","hasResidentKey":True,"hasUserVerification":True,"isUserVerified":True,"automaticPresenceSimulation":True}})['authenticatorId']
tab.goto(os.getenv('SITE','http://localhost:3325')+'/api/stellar')
tab.add_script_tag(content=bundle)
# Interrupt the live socket just before approval and lose the HTTP reply
# after the server accepts the signed claim. Track only request counts.
tab.evaluate('''()=>{
 const Socket=window.WebSocket,fetch=window.fetch
 window.WebSocket=class extends Socket {constructor(...args){super(...args);window.current=this}}
 window.counts={prepare:0,confirm:0,status:0}
 window.fetch=async (url,init)=>{
   const step=JSON.parse(init.body).step
   counts[step]++
   const r=await fetch(url,init)
   if(!r.ok)throw Error((await r.json()).error)
   if(step==='prepare')window.current.close()
   if(step==='confirm'){
     const result=await r.json()
     console.log('Confirmed in backend',result.events.at(-1)?.hash)
     throw Error('Simulated lost response')
   }
   return r
 }
}''')
tab.evaluate('''window.game=Orbit.wire(m=>{if(m.type!=='view')console.log(JSON.stringify(m));if(m.type==='view')window.view=m});true''')
def req(t,**args):
 v=tab.evaluate('([t,a])=>game.request(t,a)',[t,args])
 print(t,str(v)[:380],flush=True)
 return v

first=req('connect',register=True)
assert not first['claimed']
tab.evaluate('game.close();window.game=Orbit.wire(m=>console.log(m.type));true')
again=req('connect',register=False)
assert first['player']==again['player']
def cash(t):return req('cash',action={'type':t})
verified=cash('claim')
assert verified['claimed'] and verified['chips']==10000
assert cash('claim')['chips']==10000
assert tab.evaluate('counts.confirm')==1
assert tab.evaluate('counts.status')>=1
assert req('join',game='slots')['chips']==10000
assert req('leave')
print('PASS existing login, dropped socket, lost HTTP response, single claim and restored gameplay connection')
browser.close()
p.stop()
