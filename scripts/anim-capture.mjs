/**
 * Captures a game's animations, pop-ups and interaction events in virtual time, frame by frame, for 1 page or for an
 * original and ours side by side. A scenario file lists each side's URL and steps (clicks, typing, waits, captures,
 * expectations). The page runs on Playwright's fake clock and every CSS animation and transition is paused and seeked
 * to the same virtual time, so a 150 ms pop-up shows up in several frames and both sides line up to the millisecond.
 *
 * Output in .publisher-editions/anim/<scenario>/<stamp>/ (or -o dir):
 * - report.md - per mark, each side's animation starts (name, target, duration, delay, easing, iterations), DOM
 *   adds and removes with their text, class changes, console errors and failed expectations. Text only, so Codex
 *   and Antigravity can compare without vision.
 * - timeline-<side>.json - the same events in full, keyframes included.
 * - frames/<mark>/<side>/NNNN.png, plus <mark>.mp4 (sides side by side, slowed) and <mark>-sheet.png (contact sheet).
 *
 * Usage: node scripts/anim-capture.mjs <scenario.json>... [--base http://localhost:3000] [--side ours] [-o dir]
 *          [--slow 4] [--no-video] [--headed]
 * Exits 1 when an `expect` step fails or a page throws.
 *
 * Scenario: { "name", "viewport": "phone"|"desktop"|[w,h], "step": 50, "sides": { "<side>": { "url", "init"?,
 *   "allowWrites"?, "allowPost"? (URL parts whose POSTs only read, like an answer check), "ready"? (selector to wait for in real time before the clock stops), "steps": [...] } } }. "{base}" in a URL is replaced with --base. Steps (1 key each, plus "mark"
 *   on captures): click, tap, hover (Playwright selectors), fill [selector, text], type, press, wait (virtual ms,
 *   no frames), capture (virtual ms with frames, needs "mark"), waitFor (selector, advances the clock up to 10 s),
 *   expect (selector that must be visible), expectGone (selector that must not be visible), eval (script),
 *   reload (true), log (note copied into the timeline), dump (lists visible controls into the report). A side with
 *   "strict": true (ours) fails on page errors. Any step with "optional": true is noted instead of failing when it
 *   cannot run (for example a click the game blocks on purpose). A click with "force": true skips the check that
 *   nothing covers its target (a cookie notice).
 */
import { chromium, devices } from 'playwright'
import { execFileSync } from 'node:child_process'
import { existsSync } from 'node:fs'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import path from 'node:path'

const args = process.argv.slice(2)
const opt = (name, fallback) => {
  const i = args.indexOf(name)
  return i >= 0 ? args.splice(i, 2)[1] : fallback
}
const flag = (name) => {
  const i = args.indexOf(name)
  return i >= 0 ? (args.splice(i, 1), true) : false
}
const base = opt('--base', 'http://localhost:3000')
const onlySide = opt('--side')
const slow = Number(opt('--slow', '4'))
const outArg = opt('-o')
const noVideo = flag('--no-video')
const headed = flag('--headed')
if (!args.length) {
  throw new Error('Usage: node scripts/anim-capture.mjs <scenario.json>... [--base url] [--side name] [-o dir]')
}
const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19)
let scenario
let step
let out

/**
 * Installs the in-page recorder. It logs every new animation with its timing and keyframes, DOM adds and removes,
 * class and visibility changes, and while capturing it pauses all animations and seeks them to the fake clock.
 */
function recorder() {
  const born = new Map()
  const log = []
  let t0 = Date.now()
  let seeking = false
  const now = () => Date.now() - t0
  const desc = (el) => {
    if (!el || !el.tagName) return el?.nodeName ?? String(el)
    let s = el.tagName.toLowerCase()
    if (el.id) s += '#' + el.id
    const cls = (el.getAttribute('class') ?? '').trim().split(/\s+/).filter(Boolean).slice(0, 3)
    if (cls.length) s += '.' + cls.join('.')
    const testId = el.getAttribute('data-testid')
    if (testId) s += `[data-testid=${testId}]`
    return s
  }
  const text = (el) => (el.innerText ?? el.textContent ?? '').trim().replace(/\s+/g, ' ').slice(0, 80)
  const compact = (frames) =>
    frames.map((f) => {
      const keep = {}
      for (const [k, v] of Object.entries(f))
        if (!['computedOffset', 'composite'].includes(k) && v !== 'auto') keep[k] = v
      return keep
    })

  /** Registers animations that appeared since the last call and, while seeking, holds them at the fake clock. */
  function sync() {
    const t = now()
    for (const a of document.getAnimations()) {
      if (!born.has(a)) {
        const timing = a.effect?.getComputedTiming?.() ?? {}
        born.set(a, seeking ? t : t - (a.currentTime ?? 0))
        log.push({
          t,
          ev: 'anim',
          kind: a.constructor.name,
          name: a.animationName || a.transitionProperty || a.id || '',
          target: desc(a.effect?.target) + (a.effect?.pseudoElement ?? ''),
          duration: timing.duration,
          delay: timing.delay,
          easing: a.effect?.getTiming?.().easing,
          iterations: timing.iterations,
          direction: timing.direction,
          fill: timing.fill,
          keyframes: a.effect?.getKeyframes ? compact(a.effect.getKeyframes()) : [],
        })
      }
      if (seeking) {
        a.pause()
        a.currentTime = Math.max(0, t - born.get(a))
      }
    }
  }

  const observer = new MutationObserver((records) => {
    const t = now()
    for (const r of records) {
      if (r.type === 'childList') {
        for (const n of r.addedNodes) {
          if (n.nodeType === 1 && (text(n) || n.querySelector?.('img,svg,canvas'))) {
            log.push({ t, ev: 'add', target: desc(n), text: text(n) })
          }
        }
        for (const n of r.removedNodes) if (n.nodeType === 1) log.push({ t, ev: 'remove', target: desc(n) })
      } else if (r.attributeName === 'class') {
        const before = new Set((r.oldValue ?? '').split(/\s+/).filter(Boolean))
        const after = new Set((r.target.getAttribute('class') ?? '').split(/\s+/).filter(Boolean))
        const add = [...after].filter((c) => !before.has(c))
        const rm = [...before].filter((c) => !after.has(c))
        if (add.length || rm.length) log.push({ t, ev: 'class', target: desc(r.target), add, rm })
      } else {
        log.push({
          t,
          ev: 'attr',
          target: desc(r.target),
          attr: r.attributeName,
          value: r.target.getAttribute(r.attributeName),
        })
      }
    }
  })
  const watch = () =>
    observer.observe(document.documentElement, {
      subtree: true,
      childList: true,
      attributes: true,
      attributeOldValue: true,
      attributeFilter: ['class', 'hidden', 'open', 'aria-hidden', 'disabled', 'data-state'],
    })
  if (document.documentElement) watch()
  else document.addEventListener('readystatechange', watch, { once: true })
  window.addEventListener('error', (e) => log.push({ t: now(), ev: 'error', text: String(e.message) }))

  window.__animCapture = {
    sync,
    now,
    start() {
      t0 = Date.now()
      log.length = 0
      born.clear()
      for (const a of document.getAnimations()) born.set(a, -(a.currentTime ?? 0))
      seeking = true
      sync()
    },
    note(entry) {
      log.push({ t: now(), ...entry })
    },
    take() {
      sync()
      return log.splice(0)
    },
  }
}

/** Advances the fake clock in frame-sized steps, seeking animations each step and saving frames when asked. */
async function advance(page, ms, frameDir, counter) {
  for (let t = 0; t < ms; t += step) {
    await page.clock.runFor(step)
    await page.evaluate(() => window.__animCapture.sync())
    if (frameDir) {
      await page.screenshot({ path: path.join(frameDir, String(counter.n++).padStart(4, '0') + '.png') })
    }
  }
}

/** Runs 1 side's steps and returns its timeline, failures and the frame count per mark. */
async function runSide(browser, name, side) {
  const vp = scenario.viewport ?? 'phone'
  const context = await browser.newContext(
    vp === 'phone'
      ? { ...devices['iPhone 13'], deviceScaleFactor: 2 }
      : { viewport: Array.isArray(vp) ? { width: vp[0], height: vp[1] } : { width: 1280, height: 860 } },
  )
  const page = await context.newPage()
  const events = []
  const failures = []
  const frames = {}
  const at = async () => await page.evaluate(() => window.__animCapture.take()).catch(() => [])
  let markStart = 0
  // Files events under a mark with times relative to its capture start. Actions before a capture belong to it.
  const keep = async (m) => events.push(...(await at()).map((e) => ({ ...e, mark: m, t: e.t - markStart })))

  // Blocks writes (results, stats, sign-ins) on every host unless the scenario allows them, so no board gets a row.
  let mark = 'load'
  await page.route('**/*', (r) => {
    const req = r.request()
    if (
      side.allowWrites ||
      ['GET', 'HEAD'].includes(req.method()) ||
      (side.allowPost ?? []).some((p) => req.url().includes(p))
    ) {
      return r.continue()
    }
    events.push({ t: null, ev: 'blocked', text: `${req.method()} ${req.url().slice(0, 120)}`, mark })
    return r.abort()
  })
  // Skips the load errors of requests this script aborted, so only the page's own errors remain.
  page.on('console', (m) => {
    if (m.type() === 'error' && !m.text().includes('net::ERR_FAILED')) {
      events.push({ t: null, ev: 'console', text: m.text().slice(0, 200), mark })
    }
  })
  // Fails the run on our own pages. An original's errors (often its blocked trackers) are only listed.
  page.on('pageerror', (e) =>
    side.strict
      ? failures.push('page error: ' + e.message)
      : events.push({ t: null, ev: 'error', text: e.message, mark }),
  )
  await page.addInitScript(recorder)
  if (side.init) await page.addInitScript(side.init)
  await page.clock.install()
  await page.goto(side.url.replace('{base}', base), { waitUntil: 'load', timeout: 45000 })
  await page.evaluate(() => document.fonts.ready)
  await page.waitForTimeout(1500)
  // Waits in real time, before the clock stops, for a page that loads its puzzle slowly (a dev server compiling).
  if (side.ready) await page.locator(side.ready).first().waitFor({ timeout: 90000 })
  // Pauses a little ahead of both clocks: a page can read a later time than Node, and pausing in the past throws.
  await page.clock.pauseAt(new Date(Math.max(Date.now(), await page.evaluate(() => Date.now())) + 100))
  await page.evaluate(() => window.__animCapture.start())

  mark = 'start'
  for (const s of side.steps ?? []) {
    const [kind] = Object.keys(s).filter((k) => k !== 'mark')
    const value = s[kind]
    await page.evaluate((entry) => window.__animCapture.note(entry), { ev: 'step', step: JSON.stringify(s) })
    try {
      if (kind === 'click')
        await page
          .locator(value)
          .first()
          .click({ timeout: s.optional ? 2000 : 8000, force: s.force })
      else if (kind === 'tap') await page.locator(value).first().tap({ timeout: 8000 })
      else if (kind === 'hover') await page.locator(value).first().hover({ timeout: 8000 })
      else if (kind === 'fill') await page.locator(value[0]).first().fill(value[1], { timeout: 8000 })
      else if (kind === 'type') await page.keyboard.type(value)
      else if (kind === 'press') await page.keyboard.press(value)
      else if (kind === 'eval') await page.evaluate(value)
      else if (kind === 'reload') {
        await page.reload({ waitUntil: 'load' })
        await page.clock.runFor(1500)
      } else if (kind === 'log') {
        // Only the step note is recorded.
      } else if (kind === 'dump') {
        const seen = await page.evaluate(() =>
          [...document.querySelectorAll('button,[role=button],a,input,textarea,select,[tabindex]')]
            .filter((el) => el.getClientRects().length)
            .slice(0, 80)
            .map((el) => {
              const id = el.id ? '#' + el.id : ''
              const tid = el.getAttribute('data-testid') ? `[data-testid=${el.getAttribute('data-testid')}]` : ''
              const label = (
                el.innerText ||
                el.getAttribute('aria-label') ||
                el.getAttribute('placeholder') ||
                ''
              ).trim()
              return `${el.tagName.toLowerCase()}${id}${tid} "${label.replace(/\s+/g, ' ').slice(0, 50)}"`
            })
            .join('\n'),
        )
        await page.evaluate((entry) => window.__animCapture.note(entry), { ev: 'dump', text: '\n' + seen })
      } else if (kind === 'wait') await advance(page, value)
      else if (kind === 'waitFor') {
        let waited = 0
        while (!(await page.locator(value).first().isVisible()) && waited < 10000) {
          await advance(page, step)
          waited += step
        }
        if (waited >= 10000) failures.push(`${mark}: ${value} never appeared`)
      } else if (kind === 'capture') {
        mark = s.mark ?? `capture-${Object.keys(frames).length + 1}`
        markStart = await page.evaluate(() => window.__animCapture.now())
        await keep(mark)
        const dir = path.join(out, 'frames', mark, name)
        await mkdir(dir, { recursive: true })
        const counter = { n: 0 }
        await page.screenshot({ path: path.join(dir, '0000.png') })
        counter.n = 1
        await advance(page, value, dir, counter)
        frames[mark] = counter.n
      } else if (kind === 'expect') {
        if (!(await page.locator(value).first().isVisible())) failures.push(`${mark}: expected ${value}`)
      } else if (kind === 'expectGone') {
        if (await page.locator(value).first().isVisible()) failures.push(`${mark}: expected ${value} gone`)
      } else throw new Error('Unknown step ' + JSON.stringify(s))
    } catch (error) {
      if (s.optional) {
        const text = JSON.stringify(s) + ' - ' + error.message.split('\n')[0]
        await page.evaluate((entry) => window.__animCapture.note(entry), { ev: 'skipped', text })
        continue
      }
      failures.push(`${mark}: ${JSON.stringify(s)} failed: ${error.message.split('\n')[0]}`)
    }
    await page.evaluate(() => window.__animCapture.sync()).catch(() => {})
    if (kind === 'capture') await keep(mark)
  }
  await keep(mark)
  await context.close()
  return { events, failures, frames }
}

/** Formats 1 event as a short report line. */
function line(e) {
  const t = e.t === null || e.t === undefined || Number.isNaN(e.t) ? '    -' : String(Math.round(e.t)).padStart(5)
  if (e.ev === 'anim') {
    const it = e.iterations === Infinity ? '∞' : e.iterations
    return (
      `${t} anim ${e.kind.replace('CSS', '')} ${e.name || '(script)'} on ${e.target} ${Math.round(e.duration)}ms` +
      `${e.delay ? ' +' + e.delay + 'ms delay' : ''} ${e.easing ?? ''}${it !== 1 ? ' x' + it : ''}`
    )
  }
  if (e.ev === 'add') return `${t} add ${e.target}${e.text ? ' "' + e.text + '"' : ''}`
  if (e.ev === 'remove') return `${t} remove ${e.target}`
  if (e.ev === 'class')
    return `${t} class ${e.target} ${e.add.map((c) => '+' + c).join(' ')} ${e.rm.map((c) => '-' + c).join(' ')}`
  if (e.ev === 'attr') return `${t} ${e.attr}=${e.value} on ${e.target}`
  if (e.ev === 'step') return `${t} STEP ${e.step}`
  if (e.ev === 'dump') return `${t} DUMP${e.text}`
  return `${t} ${e.ev} ${e.text ?? ''}`
}

/** Runs 1 scenario file and returns its failure count. */
async function captureFile(file) {
  scenario = JSON.parse(await readFile(file, 'utf8'))
  step = scenario.step ?? 50
  out =
    outArg && args.length === 1
      ? outArg
      : path.join(outArg ?? '.publisher-editions/anim', scenario.name ?? path.basename(file, '.json'), stamp)
  const sides = Object.entries(scenario.sides).filter(([name]) => !onlySide || name === onlySide)
  if (!sides.length) {
    console.log(`${file}: no side named ${onlySide}, skipped`)
    return 0
  }
  await mkdir(out, { recursive: true })
  const browser = await chromium.launch({ headless: !headed })
  const results = {}
  for (const [name, side] of sides) {
    results[name] = await runSide(browser, name, side)
    await writeFile(path.join(out, `timeline-${name}.json`), JSON.stringify(results[name], null, 1))
  }
  await browser.close()

  const marks = [...new Set(Object.values(results).flatMap((r) => r.events.map((e) => e.mark)))]
  let report =
    `# ${scenario.name ?? file}\n\nVirtual step ${step} ms. Times are virtual ms from the start of each mark's capture,\n` +
    'and a mark also holds the actions just before it. Animations started by a script show as (script).\n'
  for (const mark of marks) {
    report += `\n## ${mark}\n`
    for (const [name, r] of Object.entries(results)) {
      const ev = r.events.filter((e) => e.mark === mark)
      const anims = ev.filter((e) => e.ev === 'anim')
      const end = Math.max(
        0,
        ...anims.filter((a) => a.iterations !== Infinity).map((a) => a.t + a.delay + a.duration * a.iterations),
      )
      report += `\n### ${name} - ${anims.length} animations, last ends at ${Math.round(end)} ms\n\n\`\`\`\n`
      report += ev.map(line).join('\n') + '\n```\n'
    }
  }
  // Flags what usually means a broken animation: errors, endless loops started by play, and very long animations.
  let checks = ''
  for (const [name, r] of Object.entries(results)) {
    const anims = r.events.filter((e) => e.ev === 'anim' && e.mark !== 'start')
    const endless = [
      ...new Set(anims.filter((a) => a.iterations === Infinity).map((a) => `${a.name || '(script)'} on ${a.target}`)),
    ]
    const long = [
      ...new Set(
        anims
          .filter((a) => a.iterations !== Infinity && a.delay + a.duration * a.iterations > 3000)
          .map((a) => `${a.name || '(script)'} on ${a.target} ${Math.round(a.delay + a.duration * a.iterations)}ms`),
      ),
    ]
    const errs = r.events.filter((e) => e.ev === 'console' || e.ev === 'error').map((e) => `${e.mark}: ${e.text}`)
    checks +=
      `\n### ${name}\n\n- Errors: ${errs.length ? errs.slice(0, 10).join(' | ') : 'none'}\n` +
      `- Endless animations started after load: ${endless.length ? endless.join(', ') : 'none'}\n` +
      `- Animations over 3 s: ${long.length ? long.join(', ') : 'none'}\n`
  }
  const failures = Object.entries(results).flatMap(([name, r]) => r.failures.map((f) => `${name} - ${f}`))
  report += `\n## Checks\n${checks}`
  report += `\n## Failures\n\n${failures.length ? failures.map((f) => '- ' + f).join('\n') : 'None'}\n`
  await writeFile(path.join(out, 'report.md'), report)

  if (!noVideo) {
    const names = Object.keys(results)
    for (const mark of Object.keys(results[names[0]].frames)) {
      const dirs = names.map((n) => path.join(out, 'frames', mark, n)).filter((d) => existsSync(d))
      const inputs = dirs.flatMap((d) => ['-framerate', String(1000 / step / slow), '-i', path.join(d, '%04d.png')])
      const join = dirs.length > 1 ? `hstack=inputs=${dirs.length},` : ''
      const label = dirs.length > 1 ? names.join(' | ') : names[0]
      try {
        execFileSync('ffmpeg', [
          '-y',
          '-loglevel',
          'error',
          ...inputs,
          '-filter_complex',
          `${join}scale=-2:'min(ih,1400)',pad=ceil(iw/2)*2:ceil(ih/2)*2`,
          '-pix_fmt',
          'yuv420p',
          path.join(out, mark + '.mp4'),
        ])
        const count = results[names[0]].frames[mark]
        const every = Math.max(1, Math.ceil(count / 24))
        execFileSync('ffmpeg', [
          '-y',
          '-loglevel',
          'error',
          ...inputs,
          '-filter_complex',
          `${join}select='not(mod(n\\,${every}))',scale=-2:360,tile=6x4:padding=4`,
          '-frames:v',
          '1',
          path.join(out, mark + '-sheet.png'),
        ])
      } catch (error) {
        console.error(`ffmpeg failed for ${mark} (${label}): ${error.message.split('\n')[0]}`)
      }
    }
  }
  console.log(`${out}/report.md`)
  for (const f of failures) console.log('FAIL ' + f)
  return failures.length
}

let failed = 0
for (const file of args) failed += await captureFile(file)
process.exit(failed ? 1 : 0)
