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
tab.add_script_tag(content=subprocess.check_output(['node_modules/.bin/esbuild','engine/fair.js','--bundle','--format=iife','--global-name=Proof'],text=True))
tab.evaluate('''window.verify=Proof.verify;window.game=Orbit.wire(m=>{if(m.type==='receipt')console.log(m.action,m.hash);if(m.type==='view')window.view=m});true''')
def req(t,**args):
 v=tab.evaluate('([t,a])=>game.request(t,a)',[t,args])
 print(t,v.get('phase',v.get('chips','')) if isinstance(v,dict) else '',flush=True)
 return v
st=req('connect',register=True)
def cash(t,**fields):return req('cash',action={'type':t,**fields})
assert cash('claim')['chips']==10000
redeemed=cash('redeem',amount=1000)
assert redeemed['chips']==9000 and redeemed['xlm']==1
bought=cash('buy',amount=1000)
assert bought['chips']==10000 and bought['xlm']==0
assert cash('authorize_play')['session']['remaining']==20
stack=req('openStack',stack=5000)
assert stack['phase']=='playing'
print('Stack',stack['id'],stack['openHash'],'scheduled',stack['scheduled'])
def choose(game):
 global nowgame
 nowgame=game
 tab.evaluate('window.view=null')
 return req('join',game=game)['view']
def act(**a):
 v=req('act',action=a)
 return v
def waitfor(expr):
 tab.wait_for_function('window.view && ('+expr+')',timeout=150000)
 return tab.evaluate('window.view')
def done(s):
 assert not s['locked']
 assert s['proof']['game']==nowgame
 assert s['proof']['receipt']['final']==s['chips']
 print('ROUND',nowgame,s['chips'],flush=True)
 req('leave')
for g in os.getenv('GAMES','slots baccarat blackjack craps poker roulette derby').split():
 v=choose(g)
 if g=='slots':out=act(type='spin',rev=0,stake=10)
 if g=='baccarat':out=act(type='deal',rev=0,side='player',stake=10)
 if g=='blackjack':
  out=act(type='deal',rev=0,bet=10)
  if out['locked']:out=act(type='stand',rev=out['view']['rev'])
 if g=='craps':
  out=act(type='roll',rev=0,line='pass',bet=10)
  while out['locked']:out=act(type='roll',rev=out['view']['rev'])
 if g=='poker':
  out=act(type='bot')
  while out['locked']:
   if not out['view'].get('options'):
    out=waitfor('view.view.phase==="done" || (view.view.options && view.view.rev>='+str(out['view']['rev'])+')')
    if not out['locked']:break
   h=out['view']
   out=act(type='call' if h['options']['due'] else 'check',rev=h['rev'],hand=h['hand'])
 if g=='roulette':
  out=act(type='bet',round=v['round'],spot='red',amount=10)
  out=waitfor('view.view.phase==="result" && !view.locked')
 if g=='derby':
  out=act(type='bet',race=v['track']['race'],horse=1,stake=10)
  out=waitfor('view.view.receipt && !view.locked')
 done(out)
 if g=='slots':
  tab.evaluate('game.close(); window.game=Orbit.wire(m=>{if(m.type==="view")window.view=m});true')
  assert req('connect',register=False)['chips']==5000
  resumed=req('stack')
  assert resumed['id']==stack['id'] and resumed['chips']==out['chips']
  print('PASS reconnect after slots')
evidence=req('proof')
def verify(e):
 return tab.evaluate('e=>verify(e.book,e.record)',e)
before=verify(evidence)
assert before['balance']==out['chips']
assert cash('status')['chips']==5000
closed=req('settleStack')
assert closed['phase']=='closed'
evidence=req('proof')
assert verify(evidence)==before
assert cash('status')['chips']==5000+before['balance']
assert cash('revoke')['session'] is None
print('PASS',before,'tx',closed['closeHash'],flush=True)
if os.environ.get('PROOF_PATH'):
 import json
 with open(os.environ['PROOF_PATH'],'w') as f:json.dump(evidence,f)
browser.close()
p.stop()
