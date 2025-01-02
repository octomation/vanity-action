// Renders scripts/thumb.html to public/thumb.png with headless Chrome: a page
// of 1800×945 CSS pixels at a scale of 4/3, 2400×1260, the picture the
// changelog takes (octomation/changelog-action) and the site's og:image.
// playwright-core is not a dependency of the site: point PLAYWRIGHT_CORE at an
// installed copy, or run it where `playwright-core` resolves.
import { fileURLToPath } from 'node:url'

const core = await import(process.env.PLAYWRIGHT_CORE || 'playwright-core')
const { chromium } = core.default ?? core
const browser = await chromium.launch({ headless: true, channel: process.env.PLAYWRIGHT_CHANNEL || undefined })
const page = await browser.newPage({ viewport: { width: 1800, height: 945 }, deviceScaleFactor: 4 / 3, colorScheme: 'dark' })
await page.goto(new URL('thumb.html', import.meta.url).href)
await page.waitForLoadState('networkidle')
await page.screenshot({ path: fileURLToPath(new URL('../public/thumb.png', import.meta.url)) })
const box = await page.locator('.version').boundingBox()
console.log('version label:', JSON.stringify(box))
await browser.close()
