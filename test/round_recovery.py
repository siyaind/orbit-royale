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
tab.evaluate("""()=>{
 window.receipts=[]
 window.joins=[]
 window.betRequests=0
 const Socket=window.WebSocket
 window.WebSocket=class extends Socket{
   constructor(...args){super(...args);window.current=this}
   send(v){
     const m=JSON.parse(v)
     if(m.type==='act'&&m.action?.type==='bet')window.betRequests++
     super.send(v)
   }
 }
 window.game=Orbit.wire(m=>{
   if(m.type==='receipt'){receipts.push(m);console.log(m.action,m.id||'',m.hash)}
   if(m.type==='view'){
     if(m.restored){joins.push(m);console.log('restored',m.game,m.pending.join(','))}
     if(m.view.receipt&&!m.locked)window.done=m
   }
   if(m.type==='failure'||m.type==='disconnect')console.error(m.error||'Unexpected disconnect')
 })
}""")
def req(t,**args):
 return tab.evaluate('([t,a])=>game.request(t,a)',[t,args])
def cash(t):
 return req('cash',action={'type':t})
req('connect',register=True)
assert cash('claim')['chips']==10000
assert cash('authorize_play')['session']['remaining']==20
assert req('openStack',stack=1000)['phase']=='playing'
table=req('join',game='derby')
race=table['view']['track']['race']
ticket=req('act',action={'type':'bet','race':race,'horse':1,'stake':500})
assert ticket['locked'] and ticket['chips']==500
for count in (1,2):
 tab.evaluate('current.close()')
 tab.wait_for_function('joins.length>='+str(count),timeout=40000)
 saved=tab.evaluate('joins.at(-1)')
 assert saved['view']['ticket']==ticket['view']['ticket']
 assert saved['view']['track']['race']==race
tab.wait_for_function('!!window.done',timeout=110000)
result=tab.evaluate('window.done')
assert result['view']['receipt']['race']==race
assert result['chips']==500+result['view']['receipt']['paid']
assert tab.evaluate('window.betRequests')==1
assert req('leave')
assert req('settleStack')['phase']=='closed'
assert tab.evaluate("receipts.filter(m=>m.action==='open').length")==1
assert tab.evaluate("receipts.filter(m=>m.action==='close').length")==1
assert cash('status')['chips']==9000+result['chips']
assert cash('revoke')['session'] is None
print('PASS 500 BAY, two mid-race reconnects, one reservation and one settlement')
browser.close()
p.stop()
