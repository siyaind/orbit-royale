"""Opt-in Testnet protocol run. Creates disposable passkey wallets, spends test fees and one sponsored prize."""
from playwright.sync_api import sync_playwright
import os, subprocess, secrets
if os.getenv('ORBIT_LIVE_TEST')!='1':raise SystemExit('See CHAMPIONSHIP.md for limits.')
site=os.getenv('SITE','http://localhost:3382')
n=int(os.getenv('RIDERS','2'))
assert n in [2,4]
room=str(secrets.randbits(48) or 1)
def bundle(path,name):
 return subprocess.check_output(['node_modules/.bin/esbuild',path,'--bundle','--format=iife','--global-name='+name,'--log-level=error'],text=True)
code='\n'.join([bundle('wallet/wire.js','Orbit'),bundle('engine/jockey.js','J'),bundle('src/prover.js','Z')])
with sync_playwright() as p:
 browser=p.chromium.launch(executable_path=os.getenv('CHROMIUM','/usr/bin/chromium'))
 def new():
  t=browser.new_page()
  t.on('console',lambda m: print(m.text[:190]) if m.text.startswith(('receipt','proof','error')) else None)
  c=t.context.new_cdp_session(t)
  c.send('WebAuthn.enable')
  c.send('WebAuthn.addVirtualAuthenticator',{'options':{'protocol':'ctap2','transport':'internal','hasResidentKey':True,'hasUserVerification':True,'isUserVerified':True,'automaticPresenceSimulation':True}})
  t.goto(site+'/api/stellar')
  t.add_script_tag(content=code)
  t.evaluate('''()=>{
    window.game=Orbit.wire(m=>{if(m.type==="receipt")console.log("receipt",m.action,m.hash)})
    window.champ=m=>game.request("championship",m)
  }''')
  return t
 def cup(t,op,**a):
  return t.evaluate('a=>champ(a)',dict(op=op,**a))
 viewers=[new() for _ in range(n)]
 print('ROOM',room,site,n,flush=True)
 print('POOL',cup(viewers[0],'reserves')['cup'])
 for i,t in enumerate(viewers):
  t.evaluate('async()=>{window.selfId=(await game.request("connect",{register:true})).player}')
  grant=t.evaluate('()=>game.request("cash",{action:{type:"authorize_play",limit:500}})')
  assert int(grant['session']['budget'])==500
  t.evaluate('''async ([i,id])=>{
    const input=J.plan(selfId,id,[[60,20,20],[12,44,44],[22,55,23],[26,18,56]][i],i%3)
    window.ride=J.submission(await Z.prove("ride",input))
    console.log("proof",ride.lock)
  }''',[i,room])
  if i==0:
   t.evaluate('''async()=>{await Z.prove("notes",{value:[10000,250,9750],blind:[J.blind(),J.blind(),J.blind()]})}''')
   print('Private notes demo passed')
 for i,t in enumerate(viewers):
  cup(t,'enter',id=room,seats=n,listed=False,lock=t.evaluate('ride.lock'))
  assert cup(t,'seat')==room
  race=cup(t,'race',id=room)
  assert len(race['riders'])==i+1 and all(x['pace']==0 for x in race['riders'])
 assert race['stage']==1
 for i,t in enumerate(viewers):
  data=t.evaluate('ride')
  if i==0:
   try:cup(t,'reveal',id=room,proof=data['proof'],pace=data['pace']+1)
   except Exception as err:
    print('Rejected tamper',str(err)[:130])
    assert 'Stellar rejected' in str(err)
   else:raise AssertionError('accepted invalid result')
  cup(t,'reveal',id=room,**data)
 for t in viewers:
  r=cup(t,'race',id=room)
  assert r['stage']==2 and t.evaluate('r=>J.audit(r)',r)
  assert cup(t,'seat')=='0'
  wallet=t.evaluate('()=>game.request("cash",{action:{type:"status"}})')
  mine=next(x for x in r['riders'] if x['player']==wallet['player'])
  assert wallet['xlm']==int(mine['paid'])/10000000 and wallet['chips']==0
  print('RESULT',mine['points'],mine['paid'],wallet['xlm'])
 assert sum(int(row['paid']) for row in r['riders']) in [999999,1000000]
 print('PASS',room)
 browser.close()
