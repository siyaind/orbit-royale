"""Two independent guests in one Chromium profile on a disposable local server."""
from playwright.sync_api import sync_playwright, expect
import os, re
from pathlib import Path

base = "http://localhost:" + os.getenv("PORT", "3317")
screens = os.getenv("QA_DIR")
expect.set_options(timeout=30000)

def snap(page, name):
    if screens:
        page.screenshot(path=str(Path(screens) / (name + '.png')))

def op(page, name):
    return page.locator("#orbit-lobby [data-op=" + name + "]:visible")

def click(page, selector):
    page.locator(selector).click()

with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path='/usr/bin/chromium',
        args=['--enable-unsafe-swiftshader', '--disable-dev-shm-usage'])
    context = browser.new_context(viewport={'width':1136, 'height':705}, reduced_motion='reduce',
        permissions=['clipboard-read','clipboard-write'])
    errors = []
    def page(url):
        p = context.new_page()
        p.set_default_timeout(45000)
        p.on('pageerror', lambda e: errors.append(str(e)))
        p.goto(url)
        expect(p.locator('#loading')).to_have_class(re.compile('loaded'), timeout=60000)
        return p
    try:
        a = page(base)
        expect(a.locator('#online')).to_contain_text('online')
        a.keyboard.press('l')
        op(a,'create').click()
        expect(a.locator('#orbit-room-title')).to_have_text('Private room')
        op(a,'share').click()
        expect(a.locator('.ol-error')).to_contain_text('copied')
        url = a.evaluate('navigator.clipboard.readText()')
        assert re.fullmatch(re.escape(base)+r'/#room=[A-F0-9]{24}',url)
        b = page(url)
        expect(b.locator('#online')).to_contain_text('Private · 2 online')
        print('Private room visible in both tabs')
        assert '#' not in b.url
        expect(a.locator('#orbit-lobby li')).to_have_count(2)
        print('Private invite and isolated guest identities OK')
        snap(a,'Orbit-Royale-Lobby')
        op(a,'meet').click()
        expect(a.locator('#reactions')).to_be_visible()
        assert a.locator('#reactions select').input_value()
        a.keyboard.press('Escape')
        expect(b.locator('#emotes')).to_have_class(re.compile('rx-live'))
        click(b,'#emotes')
        b.locator('#reactions select').select_option(index=1)
        snap(b,'Orbit-Royale-Plaza')
        click(b,'[data-emoji="1"]')
        expect(a.locator('.rx-reply')).to_contain_text('→ you')
        expect(a.locator('.rx-reply')).to_be_visible()
        click(a,'.rx-reply')
        assert a.locator('#reactions select').input_value()
        click(a,'[data-emoji="7"]')
        expect(b.locator('.rx-reply')).to_contain_text('🎉')
        print('Nearby directed reaction and reply OK')
        click(b,'#online')
        click(a,'#games')
        click(a,'[data-play=poker]')
        click(a,'[data-pk=join]')
        op(b,'follow').click()
        expect(b.locator('[data-pk=join]')).to_contain_text('Join')
        click(b,'[data-pk=join]')
        for p in [a,b]:
            expect(p.locator('.pk-lobby')).not_to_be_visible()
            expect(p.locator('#table-emotes')).to_have_class(re.compile('rx-live'))
        click(a,'#table-emotes')
        click(a,'[data-emoji="8"]')
        expect(b.locator('.rx-reply')).to_contain_text('🍀')
        snap(b,'Orbit-Royale-Poker')
        print('Follow, play, and seated reactions OK')
        for p in [a,b]:
            p.on('dialog',lambda d:d.accept())
            click(p,'#exit-play')
        click(a,'#online')
        op(a,'rotate').click()
        op(a,'rotate').click()
        expect(a.locator('.ol-error')).to_contain_text('replaced')
        new_code=a.locator('#orbit-lobby code').inner_text()
        click(b,'#online')
        op(b,'leave').click()
        expect(b.locator('#orbit-room-title')).to_have_text('Public plaza')
        b.locator('#ol-invite').fill(url)
        op(b,'join').click()
        expect(b.locator('.ol-error')).to_contain_text('replaced')
        b.locator('#ol-invite').fill(new_code)
        op(b,'join').click()
        expect(a.locator('#orbit-lobby li')).to_have_count(2)
        b.set_viewport_size({'width':375,'height':740})
        expect(b.locator('#orbit-room-title')).to_have_text('Private room')
        assert b.locator('#orbit-lobby').evaluate('(d)=>d.scrollWidth<=d.clientWidth')
        snap(b,'Orbit-Royale-Mobile')
        print('Link replacement, stale invite refusal and mobile join OK')
        b.close()
        c = page(url)
        expect(c.locator('#orbit-expired')).to_be_visible()
        click(c,'#orbit-expired button')
        expect(c.locator('#online')).to_contain_text('Friends · 1 online')
        print('Stale URL blocked, explicit return to public OK')
        c.goto(base+'/#room='+new_code.replace(' ',''))
        expect(c.locator('#online')).to_contain_text('Private · 2 online')
        print('Pasting invitation in existing tab OK')
        assert not errors, errors
    finally:
        print('Page errors', errors)
        browser.close()
