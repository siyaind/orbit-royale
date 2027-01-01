import { test, expect } from '@playwright/test'

const app = new URL(process.env.ORBIT_ARENA_URL || 'http://localhost:3317/arena.html')
test.use({ screenshot: 'off', trace: 'off', video: 'off' })

test('link two devices and sync a profile, lesson, daily challenge and progress reset', async ({
  browser,
}) => {
  test.skip(
    !['localhost', '127.0.0.1', '[::1]'].includes(app.hostname),
    'Create test profiles only on loopback',
  )
  test.setTimeout(90_000)
  const profile = (page, key) => page.locator('[data-profile=' + key + ']').click()
  const learn = (page, key) => page.locator('[data-academy=' + key + ']').click()
  const fits = async (page) =>
    expect(await page.locator('#pop').evaluate((el) => el.scrollWidth <= el.clientWidth + 1)).toBe(true)
  const openProfile = async (page) => {
    await page.goto(new URL('#friends', app).href)
    await page.locator('[data-friend=profile]').click()
  }
  // Each browser.newPage creates an isolated context with its own local storage.
  const mobile = await browser.newPage({ viewport: { width: 375, height: 784 } })
  const desktop = await browser.newPage({ viewport: { width: 1240, height: 784 } })
  const pages = [mobile, desktop]
  let errors = 0
  try {
    await Promise.all(
      pages.map(async (page) => {
        page.on('pageerror', () => errors++)
        await page.route('**/*', (route) => {
          const url = new URL(route.request().url())
          if (url.origin !== app.origin || /^\/(market|rpc|friendbot|leaders)(\/|$)/.test(url.pathname))
            return route.abort()
          return route.continue()
        })
        await openProfile(page)
        await fits(page)
      }),
    )
    await mobile.fill('#profile-name', 'Mira 1')
    await profile(mobile, 'create')
    await profile(mobile, 'reveal')
    // Avoid putting a private code in a fill step, assertion, screenshot or trace.
    const code = await mobile.locator('#profile-code').inputValue()
    await profile(mobile, 'reveal')
    await fits(mobile)
    await desktop.locator('#profile-link').evaluate((input, value) => {
      input.value = value
    }, code)
    await profile(desktop, 'link')
    await expect(desktop.locator('#profile-name')).toHaveValue('Mira 1')
    await desktop.fill('#profile-name', 'Linked 2')
    await profile(desktop, 'rename')
    await expect(desktop.locator('#profile-status')).toContainText('updated')
    await profile(mobile, 'sync')
    await expect(mobile.locator('#profile-name')).toHaveValue('Linked 2')

    await mobile.goto(new URL('#academy', app).href)
    await learn(mobile, 'pre1000')
    await learn(mobile, 'next')
    await learn(mobile, 'post1000')
    await learn(mobile, 'daily')
    await learn(mobile, 'out')
    await learn(mobile, 'progress')
    await expect(mobile.locator('#academy-summary')).toContainText('One profile')
    await expect(mobile.locator('#academy')).not.toContainText('Waiting to sync')
    await fits(mobile)
    await profile(desktop, 'sync')
    await expect(desktop.locator('#profile-lessons')).toHaveText('1')
    await desktop.goto(new URL('#academy', app).href)
    await expect(desktop.locator('#academy')).toContainText('Lesson complete')
    await learn(desktop, 'progress')
    await expect(desktop.locator('#academy-summary')).toContainText('Before Incorrect · After Correct')
    await learn(desktop, 'daily')
    await expect(desktop.locator('[data-academy=out]')).toHaveCount(0)
    await learn(desktop, 'progress')
    await learn(desktop, 'reset')
    await learn(desktop, 'erase')
    await expect(desktop.locator('#academy')).toContainText('Which short gets liquidated?')
    await openProfile(mobile)
    await profile(mobile, 'sync')
    await expect(mobile.locator('#profile-lessons')).toHaveText('0')
    await profile(mobile, 'disconnect')
    await expect(mobile.locator('[data-profile=create]')).toBeVisible()
    expect(errors).toBe(0)
  } finally {
    await Promise.all(pages.map((page) => page.close()))
  }
})
