"""Exercise guest sessions on a local server without starting the 3D renderer."""
from playwright.sync_api import sync_playwright
from subprocess import check_output
import os

base = 'http://localhost:'+os.getenv('PORT','3317')+'/health'
bundle = check_output(['node_modules/.bin/esbuild','src/session.js','--bundle','--global-name=OrbitSession',
                      '--platform=browser','--format=iife'],text=True)

def connect(page):
    page.wait_for_load_state()
    page.add_script_tag(content=bundle)
    page.evaluate("""() => {
        window.player = OrbitSession.session({
          online:()=>{}, warn:()=>{}, state:()=>{}, reaction:()=>{}, world:()=>{}
        })
    }""")
    page.wait_for_function('player.online')
    return page.evaluate('player.me.id')

with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path='/usr/bin/chromium')
    context = browser.new_context()
    first = context.new_page()
    first.goto(base)
    ident = connect(first)
    with first.expect_popup() as opened:
        first.evaluate("()=>{window.open('/health','_blank')}")
    second = opened.value
    other = connect(second)
    assert other != ident and first.evaluate('player.online')
    print('Copied sessionStorage kept guests separate')
    second.reload()
    assert connect(second)==other
    print('Reload recovered original guest')
    assert first.evaluate("player.request('lobby',{op:'create'})")
    invite=first.evaluate("player.me.lobby")
    second.goto(base+'#room='+invite)
    second.wait_for_function("player.me?.lobby && !location.hash")
    assert second.evaluate("player.me.lobby")==invite
    assert second.evaluate("player.me.id")==other
    print('Existing tab authenticated its new invitation')
    browser.close()
