import { chromium } from 'playwright'
import { PDFDocument } from 'pdf-lib'
import { createServer } from 'vite'
import assert from 'node:assert/strict'

const server = await createServer({
  envDir: false,
  configFile: false,
  define: { 'import.meta.env.LOCAL_AI': 'false' },
  server: { host: '127.0.0.1', port: 0 },
})
await server.listen()
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH })
try {
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 } })
  const p = await context.newPage()
  const errors = []
  p.on('pageerror', (e) => errors.push(e.message))
  p.setDefaultTimeout(15000)
  await p.goto(server.resolvedUrls.local[0])
  const button = (name) => p.getByRole('button', { name, exact: true })
  const switchTo = async (role) => {
    await button('Account menu').click()
    await p.locator('.menu button').filter({ hasText: role }).click()
    await p.waitForSelector('.hero')
  }
  await p.waitForSelector('.card')
  assert.equal(await p.locator('.card').count(), 3)
  assert.equal(await p.locator('.removeBook').count(), 0)
  await button('List view').click()
  await p.getByLabel('Search books').fill('Austen')
  assert.equal(await p.locator('.card').count(), 1)
  await p.getByLabel('Search books').fill('')
  await button('Grid view').click()
  await switchTo('teacher')
  await button('Add books').click()
  const files = []
  for (const name of ['Geography', 'Astronomy', 'Physics']) {
    const doc = await PDFDocument.create()
    for (let n = 1; n <= 200; n++) {
      const page = doc.addPage()
      page.drawText(
        name +
          ' lesson ' +
          n +
          (name === 'Astronomy' && n === 175
            ? ' Jupiter has a Great Red Spot. JovianTestMarker.'
            : ''),
        { size: 13 },
      )
    }
    files.push({
      name: name + '.pdf',
      mimeType: 'application/pdf',
      buffer: Buffer.from(await doc.save()),
    })
  }
  await p.getByLabel('Choose PDFs').setInputFiles(files)
  const started = Date.now()
  await button('Upload to library').click()
  await p.waitForSelector('.modal', { state: 'detached', timeout: 60000 })
  assert.equal(await p.locator('.card').count(), 6)
  console.log('Uploaded and extracted 3 × 200 PDF pages in', Date.now() - started, 'ms (local)')
  await switchTo('student')
  await p.getByLabel('Ask your books').fill('Jupiter red spot')
  await button('Ask question').click()
  await p.waitForSelector('canvas[width="1550"]')
  assert.equal(await p.getByLabel('Page number').inputValue(), '175')
  assert.match(await p.locator('.answer').innerText(), /Jupiter/)
  await button('Bookmark page').click()
  await button('Next page').click()
  await button('Bookmarks').click()
  await p.locator('.entry').first().click()
  assert.equal(await p.getByLabel('Page number').inputValue(), '175')
  await button('History').click()
  await p.locator('.entry').first().click()
  await p.waitForSelector('.answer')
  await switchTo('teacher')
  await button('Class activity').click()
  await p.waitForSelector('.activity details')
  assert.match(await p.locator('.activity').innerText(), /Jupiter red spot/)
  assert.match(await p.locator('.activity').innerText(), /Astronomy/)
  await button('Library').click()
  const remove = button('Remove book: Astronomy')
  await remove.click()
  await button('Cancel').click()
  await p.waitForSelector('dialog', { state: 'detached' })
  assert.equal(await p.locator('.card').count(), 6)
  await button('List view').click()
  const scope = p.getByLabel('Choose a book')
  await scope.selectOption({ label: 'Astronomy' })
  const staleTab = await context.newPage()
  await staleTab.goto(server.resolvedUrls.local[0])
  const staleCard = staleTab.getByRole('button', { name: 'Read Astronomy' })
  await staleCard.waitFor()
  await remove.click()
  await button('Remove book').click()
  await p.waitForSelector('dialog', { state: 'detached' })
  assert.equal(await scope.inputValue(), '')
  assert.equal(await p.locator('.card').count(), 5)
  await staleCard.click()
  await staleTab.getByText(/This book is no longer available/).waitFor({ timeout: 5000 })
  await staleTab.close()
  await switchTo('student')
  assert.equal(await button('Read Astronomy').count(), 0)
  assert.equal(await p.locator('.removedBooks').count(), 0)
  await button('Bookmarks').click()
  assert.equal(await p.locator('.entry').count(), 0)
  await button('History').click()
  await p.locator('.entry').first().click()
  assert.ok(await p.locator('.citation').first().isDisabled())
  await button('Close').click()
  await button('Library').click()
  await p.getByLabel('Ask your books').fill('JovianTestMarker')
  await button('Ask question').click()
  await p.getByText(/No matching passage/).waitFor()
  await button('Close').click()
  await switchTo('teacher')
  await p.setViewportSize({ width: 360, height: 780 })
  await p.locator('.removedBooks summary').click()
  await button('Restore book: Astronomy').click()
  await button('Restore book').click()
  await p.waitForSelector('dialog', { state: 'detached' })
  assert.equal(await p.locator('.card').count(), 6)
  await switchTo('student')
  await button('Bookmarks').click()
  await p.locator('.entry').first().click()
  assert.equal(await p.getByLabel('Page number').inputValue(), '175')
  await switchTo('teacher')
  console.log('Removal, search exclusion, retained history and bookmark restoration passed')
  for (const tab of ['Class activity', 'Library', 'Bookmarks', 'History']) {
    await button(tab).click()
    assert.ok(
      await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
      tab + ' overflowed',
    )
  }
  await button('Account menu').click()
  await button('Sign out').click()
  await button('Enter demo').click()
  await p.waitForSelector('.hero')
  assert.deepEqual(errors, [])
  console.log('Page citation, bookmark, history, teacher review, mobile layout and sign-in passed')
} finally {
  await browser.close()
  await server.close()
}
