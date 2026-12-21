import { test, expect } from '@playwright/test'

test('Vidle component', async ({ page }) => {
  const infoLog: string[] = []
  const errorLog: string[] = []

  // Listen for all console events
  page.on('console', (msg) => {
    if (msg.type() === 'info') {
      infoLog.push(msg.text())
    }
    if (msg.type() === 'error') {
      errorLog.push(msg.text())
    }
  })
  await page.goto('/')
  const vidleDiv = page.locator('div.v-idle')
  await expect(vidleDiv).toBeVisible()
  const text = await vidleDiv.innerText()
  expect(text).toBe('00:05')
  // first reminder should be fired after 2 seconds
  await page.waitForTimeout(2000)
  expect(infoLog).toContain('remind_log')
  expect(infoLog.length).toBe(1)
  await page.waitForTimeout(3000)
  // second reminder should be fired after 4 seconds
  // and here 5 seconds passed, so infoLog should
  // contain exactly two items
  expect(infoLog.length).toBe(2)
  expect(errorLog).toContain('idle_log')
})

test('Simulate synchronization', async ({ browser }) => {
  const context = await browser.newContext()
  // open the first tab
  const firstTab = await context.newPage()
  await firstTab.goto('/')
  await firstTab.waitForTimeout(2000)
  const firstTabVidleDiv = firstTab.locator('div.v-idle')
  const firstTabText = await firstTabVidleDiv.innerText()
  expect(firstTabText).toBe('00:03')

  // open the second tab
  const secondTab = await context.newPage()
  await secondTab.goto('/')
  const secondTabVidleDiv = secondTab.locator('div.v-idle')
  const secondTabText = await secondTabVidleDiv.innerText()
  expect(secondTabText).toBe('00:05')

  // perform a mousedown action in the second tab
  await secondTab.mouse.move(100, 100)
  await secondTab.mouse.down()

  // wait two seconds until value higher than 00:03
  // will be visible
  await firstTab.waitForSelector('div.v-idle:text("00:04")', {
    timeout: 2000,
  })

  // Close the tabs if not needed anymore
  await firstTab.close()
  await secondTab.close()
})

test('Idle after page was suspended', async ({ page }) => {
  // Browsers do not execute timers when the page is suspended
  // (locked phone, background tab). Simulate it by skipping
  // interval callbacks while the real time is still passing.
  await page.addInitScript(() => {
    const originalSetInterval = window.setInterval.bind(window)
    Object.assign(window, {
      suspended: false,
      setInterval: (handler: () => void, timeout?: number) =>
        originalSetInterval(() => {
          if (!(window as unknown as { suspended: boolean }).suspended) {
            handler()
          }
        }, timeout),
    })
  })

  const errorLog: string[] = []
  page.on('console', (msg) => {
    if (msg.type() === 'error') {
      errorLog.push(msg.text())
    }
  })
  await page.goto('/')
  const vidleDiv = page.locator('div.v-idle')
  await expect(vidleDiv).toHaveText('00:05')
  await page.waitForTimeout(2000)

  // suspend the page for longer than the remaining time
  await page.evaluate(() => Object.assign(window, { suspended: true }))
  await page.waitForTimeout(6000)
  expect(errorLog).not.toContain('idle_log')

  // idle should be emitted right after the page is resumed
  await page.evaluate(() => Object.assign(window, { suspended: false }))
  await expect.poll(() => errorLog, { timeout: 3000 }).toContain('idle_log')
  await expect(vidleDiv).toHaveText('00:00')
  await page.waitForTimeout(2000)
  expect(errorLog.filter((log) => log === 'idle_log').length).toBe(1)
})
