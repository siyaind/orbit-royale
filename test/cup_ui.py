"""Live browser test. Requires a Testnet sponsor, two fresh wallets and a free prize."""
import os
from playwright.sync_api import sync_playwright,expect
if os.getenv('ORBIT_LIVE_TEST')!='1':raise SystemExit('Read CHAMPIONSHIP.md first')
site=os.getenv('SITE','http://localhost:3325')
with sync_playwright() as pw:
 b=pw.chromium.launch(executable_path=os.getenv('CHROMIUM','/usr/bin/chromium'),args=['--enable-unsafe-swiftshader','--disable-dev-shm-usage','--disable-background-timer-throttling'])
 expect.set_options(timeout=110000)
 def view(index):
  t=b.new_page(viewport={'width':880,'height':760},reduced_motion='reduce')
  t.set_default_timeout(120000)
  t.on('pageerror',lambda e:print('error',index,str(e)[:180]))
  def messages(ws):
   def read(v):
    import json
    try:m=json.loads(v)
    except:return
    if m.get('type')=='receipt':print(index,m['action'],m['hash'])
    if m.get('error'):print('warning',index,str(m['error'])[:120])
   ws.on('framereceived',read)
  t.on('websocket',messages)
  t.on('console',lambda m:print(index,m.text[:128]) if m.text.startswith('Cup status ') else None)
  t.add_init_script('''let lastStatus=''
  setInterval(()=>{
    const label=document.querySelector('.jc-status')?.textContent
    if(label&&label!==lastStatus)console.info('Cup status '+label)
    lastStatus=label
  },300)''')
  c=t.context.new_cdp_session(t)
  c.send('WebAuthn.enable')
  c.send('WebAuthn.addVirtualAuthenticator',{'options':{'protocol':'ctap2','transport':'internal','hasResidentKey':True,'hasUserVerification':True,'isUserVerified':True,'automaticPresenceSimulation':True}})
  t.goto(site+'/?play=jockey',wait_until='domcontentloaded')
  return t
 def click(t,key):
  print('click',key,flush=True)
  t.locator('[data-jc="'+key+'"]').first.click()
 pages=[]
 try:
  for i in range(2):
   t=view(i);pages.append(t)
   click(t,'register')
   click(t,'rider')
   expect(t.locator('[data-jc=join]')).to_be_enabled()
  a,beta=pages
  click(a,'limits')
  a.locator('select[name=cap]').select_option('50')
  click(a,'save')
  expect(a.locator('.jc-status')).to_contain_text('Saved')
  click(a,'home')
  click(a,'front')
  click(a,'boost-0')
  click(a,'private')
  click(a,'join')
  url=a.locator('[aria-label="Invite URL"]').input_value()
  room=url.split('race=')[1]
  print('Cup',room)
  beta.locator('input[name=code]').fill(room)
  click(beta,'watch')
  expect(beta.locator('[data-jc=enter]')).to_be_enabled()
  click(beta,'late')
  click(beta,'enter')
  for tab in pages:
   tab.wait_for_selector('.jc-live, .jc-match',timeout=220000)
   if tab.locator('[data-skip]').is_visible():
    try:tab.locator('[data-skip]').click(timeout=5000)
    except Exception:pass
   expect(tab.locator('.jc-match')).to_contain_text('match')
   expect(tab.locator('.jc-rider').first).to_contain_text('+0.1 test XLM')
  expect(beta.locator('.jc-rider').first).to_contain_text('You')
  click(beta,'cash')
  expect(beta.locator('.sc-card')).to_contain_text('0.1 test XLM')
  print('PASS',url)
 finally:
  for tab in pages:
   print(tab.locator('body').inner_text()[-288:])
  b.close()
