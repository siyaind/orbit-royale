"""Opt-in hosted UI test for a disposable, sponsored Testnet passkey."""
import os,json,re
if os.environ.get('ORBIT_LIVE_TEST')!='1':
 raise SystemExit('See STELLAR.md before setting ORBIT_LIVE_TEST=1')
from playwright.sync_api import sync_playwright,expect
with sync_playwright() as pw:
 b=pw.chromium.launch(executable_path=os.getenv('CHROMIUM','/usr/bin/chromium'),args=['--enable-unsafe-swiftshader','--disable-dev-shm-usage'])
 p=b.new_page(viewport={'width':900,'height':640},reduced_motion='reduce')
 p.on('pageerror',lambda e:print('error',str(e)[:170]))
 p.on('console',lambda m:print('console',m.text[:190]) if m.type=='error' else None)
 def ws(w):
  print('ws',w.url)
  w.on('socketerror',lambda e: print('wserr',e))
  def received(f):
   try:m=json.loads(f)
   except:return
   if m.get('type') in ['receipt','pending','failure'] or m.get('error'): print(str(m)[:220])
  w.on('framereceived',received)
 p.on('websocket',ws)
 c=p.context.new_cdp_session(p)
 c.send("WebAuthn.enable")
 c.send("WebAuthn.addVirtualAuthenticator",{"options":{"protocol":"ctap2","transport":"internal","hasResidentKey":True,"hasUserVerification":True,"isUserVerified":True,"automaticPresenceSimulation":True}})
 if os.getenv('ORBIT_DROP_SOCKET'):
  p.add_init_script('''(()=>{
    const Original=window.WebSocket,send=window.fetch
    let stellar
    window.WebSocket=class extends Original{
      constructor(...args){
        super(...args)
        if(new URL(this.url).pathname==='/api/stellar')stellar=this
      }
    }
    window.fetch=async (url,init)=>{
      if(url==='/api/stellar'&&JSON.parse(init.body).step==='prepare'){
        stellar.close()
        window.droppedSocket=true
      }
      return send(url,init)
    }
  })()''')
 p.set_default_timeout(65000)
 expect.set_options(timeout=65000)
 def cash(id):
  p.locator('[data-cash="'+id+'"]').click()
  print('clicked',id,flush=True)
 try:
  p.goto(os.getenv('SITE','http://localhost:3325'))
  p.locator('#cash-dock').click()
  cash('register')
  if os.getenv('ORBIT_DROP_SOCKET'):
   cash('logout')
   cash('login')
  cash('claim')
  expect(p.locator('.sc-balance')).to_contain_text('10,000')
  if os.getenv('ORBIT_DROP_SOCKET'):
   assert p.evaluate('window.droppedSocket')
   expect(p.locator('[data-cash=register]')).to_have_count(0)
   expect(p.locator('.or-receipts')).to_contain_text('claim')
   print('Verified welcome balance after socket closed',flush=True)
  cash('redeem')
  cash('trade')
  expect(p.locator('.sc-balance')).to_contain_text('9,000')
  cash('buy')
  cash('trade')
  expect(p.locator('.sc-balance')).to_contain_text('10,000')
  cash('enable')
  expect(p.locator('.sc-grid > .sc-right')).to_have_count(1)
  expect(p.locator('.or-pick > [data-cash=reserve]')).to_contain_text('1,000 BAY')
  cash('reserve')
  expect(p.locator('.or-total')).to_contain_text('1,000 BAY')
  expect(p.locator('.sc-balance')).to_contain_text('9,000 BAY')
  cash('play')
  p.locator('[data-chip="10"]').first.click()
  p.locator('.ss-spin').click()
  expect(p.locator('.ss-status')).to_contain_text(re.compile('match|Pair|Triple',re.I))
  p.locator('#bay-stack').click()
  cash('verify')
  expect(p.locator('.or-pass')).to_contain_text('Replay matches')
  expect(p.locator('.sc-race')).to_contain_text('Sunset Sevens')
  cash('exchange')
  cash('settle')
  expect(p.locator('.sc-status')).to_contain_text('Settled on Stellar')
  cash('verify')
  expect(p.locator('.or-pass')).to_contain_text('Replay & Stellar settlement match')
  expect(p.locator('.sc-grid > .sc-right .or-pass')).to_have_count(1)
  print('PASS')
 finally:
  print(p.locator('body').inner_text()[-530:])
  if os.getenv('ORBIT_SCREENSHOT'):p.screenshot(path=os.environ['ORBIT_SCREENSHOT'])
  b.close()
