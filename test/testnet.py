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
tab.evaluate('''window.game=Orbit.wire(m=>{if(m.type!=='view')console.log(JSON.stringify(m));if(m.type==='view')window.view=m});true''')
def req(t,**args):
 v=tab.evaluate('([t,a])=>game.request(t,a)',[t,args])
 print(t,str(v)[:380],flush=True)
 return v
st=req('connect',register=True)
def cash(t,**fields):return req('cash',action={'type':t,**fields})
assert cash('claim')['chips']==10000
redeemed=cash('redeem',amount=1000)
assert redeemed['chips']==9000 and redeemed['xlm']==1
bought=cash('buy',amount=1000)
assert bought['chips']==10000 and bought['xlm']==0
assert cash('authorize_play')['session']['remaining']==20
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
 final=req('cash',action={'type':'status'})
 assert final['chips']==s['chips']
 print('VERIFIED',nowgame,final['chips'])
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
assert cash('revoke')['session'] is None
browser.close()
p.stop()
