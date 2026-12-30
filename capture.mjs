import { createRequire } from 'node:module'
import { mkdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'

const runtime = join(process.env.HOME, '.local/share/omgithub-playwright')
const runtimeScripts = process.env.RUNTIME_DIR || '/home/runner/work/_temp/omgithub-runtime'
const require = createRequire(join(runtime, 'package.json'))
const { chromium } = require('playwright')
const captures = require(join(runtimeScripts, 'scripts/wip-screenshots.cjs'))
captures.instrument({ chromium })
const config = JSON.parse(readFileSync(join(runtime, process.platform === 'darwin' ? 'metal.json' : 'linux.json'), 'utf8'))
if (process.platform === 'linux') process.env.DISPLAY ||= ':' + readFileSync(join(runtime, 'display'), 'utf8').trim()

const url = process.env.CAPTURE_URL
const output = process.env.CAPTURE_DIR
if (!url || !output) throw new Error('Set CAPTURE_URL and CAPTURE_DIR.')
mkdirSync(output, { recursive: true })
const transientStatuses = new Set([408, 429, 500, 502, 503, 504])
let browser
let exitCode = 0
const note = (code, message) => {
  console.error(message)
  if (code > exitCode) exitCode = code
}

try {
  try {
    browser = await chromium.launch({ ...config.browser.launchOptions, timeout: 30000 })
  } catch (error) {
    note(75, `Temporary browser launch failure: ${error.message}`)
  }

  if (browser) {
    let targetOrigin
    try { targetOrigin = new URL(url).origin } catch {
      note(1, `Invalid CAPTURE_URL: ${url}`)
    }

    if (targetOrigin) for (const [name, width, height] of [['desktop', 1440, 900], ['mobile', 390, 844]]) {
      let page
      try {
        page = await browser.newPage({ viewport: { width, height } })
        page.setDefaultTimeout(30000)
        const failures = []
        page.on('pageerror', error => {
          failures.push(error.message)
          console.error(`${name} page error: ${error.stack || error.message}`)
        })
        page.on('response', response => {
          if (response.status() >= 400 && new URL(response.url()).origin === targetOrigin) {
            failures.push(`HTTP ${response.status()}: ${response.url()}`)
          }
        })

        let response
        try {
          response = await page.goto(url, { waitUntil: 'load', timeout: 45000 })
        } catch (error) {
          note(75, `Temporary navigation failure (${name}): ${error.message}`)
          continue
        }
        if (!response?.ok()) {
          const status = response?.status()
          note(!response || transientStatuses.has(status) ? 75 : 1, `Preview returned HTTP ${status ?? 'no response'} (${name}).`)
          continue
        }

        await page.locator('body').waitFor({ state: 'visible' })
        await page.evaluate(() => document.fonts.ready)
        await page.waitForTimeout(1000)
        const filename = join(output, `final-${name}.png`)
        try {
          await page.screenshot({ path: filename, timeout: 30000 })
          if (statSync(filename).size === 0) note(1, `Empty screenshot (${name}).`)
        } catch (error) {
          note(error.name === 'TimeoutError' || !browser.isConnected() ? 75 : 1, `Screenshot failed (${name}): ${error.message}`)
        }
        if (failures.length) note(1, `Rendering failures (${name}): ${failures.join('; ')}`)
      } catch (error) {
        note(1, `Capture/rendering failure (${name}): ${error.stack || error.message}`)
      } finally {
        await page?.close().catch(error => note(75, `Could not close capture page: ${error.message}`))
      }
    }
  }
} finally {
  await browser?.close().catch(error => note(75, `Could not close capture browser: ${error.message}`))
}

process.exitCode = exitCode
