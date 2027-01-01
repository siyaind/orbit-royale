from playwright.sync_api import sync_playwright
import os, sys
with sync_playwright() as pw:
 b=pw.chromium.launch(executable_path=os.getenv('CHROMIUM_PATH') or ('/usr/bin/chromium' if os.path.exists('/usr/bin/chromium') else None),args=['--no-sandbox'])
 p=b.new_page()
 c=p.context.new_cdp_session(p)
 c.send("WebAuthn.enable")
 c.send("WebAuthn.addVirtualAuthenticator",{"options":{"protocol":"ctap2","transport":"internal","hasResidentKey":True,"hasUserVerification":True,"isUserVerified":True,"automaticPresenceSimulation":True}})
 p.goto('http://localhost:'+sys.argv[1])
 address=p.evaluate("wallet.register()")
 assert address.startswith("C")
 p.evaluate("""window.run=async(url,approval,amount=10)=> (await fetch(url,{method:'POST',body:JSON.stringify({token:wallet.token(),approval,action:{type:'sell',amount}})})).text()""")
 assert p.evaluate("run('/play')")=='rejected'
 p.evaluate("wallet.enablePlay()")
 for _ in range(20): assert p.evaluate("run('/play')")==address
 assert p.evaluate("run('/play')")=='rejected'
 p.evaluate("async()=>window.a=await wallet.approve({amount:10,type:'sell'})")
 assert p.evaluate("run('/sell',a,11)")=='rejected'
 p.evaluate("async()=>window.a=await wallet.approve({amount:10,type:'sell'})")
 assert p.evaluate("run('/sell',a)")==address
 assert p.evaluate("run('/sell',a)")=='rejected'
 p.evaluate("wallet.logout()")
 assert p.evaluate("wallet.login()")==address
 assert p.evaluate("run('/play')")=='rejected'
 p.set_default_timeout(8000)
 p.evaluate("window.desk=wallet.mount();desk.open()")
 def click(action):p.locator('[data-cash="'+action+'"]').first.click()
 def history():
  p.locator('[data-cash="trade"]').wait_for()
  click('history')
  p.get_by_text('purchase',exact=False).first.wait_for()
 def signed_out():
  p.locator('[data-cash="login"]').wait_for()
  assert not p.evaluate('wallet.token()')
  click('history')
  assert 'purchase' not in p.locator('dialog').inner_text()
  click('exchange')
 history()
 click('logout')
 signed_out()
 click('login')
 history()
 # Simulate token revocation on the server without a page reload.
 p.evaluate('''fetch('/api/wallet/logout',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({token:wallet.token()})}).then(()=>desk.open())''')
 signed_out()
 click('login')
 history()
 # Expired local token also clears the history pane.
 p.evaluate('''const original=Date.now;window.restore=()=>Date.now=original;Date.now=()=>original()+13*3600000;wallet.token()''')
 signed_out()
 p.evaluate('window.restore()')
 click('login')
 history()
 b.close()
