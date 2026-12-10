/**
 * Captures Kabloom climbs from the publisher's own player. With no argument it saves the edition the free daily player
 * shows. With `archive` it also saves every earlier day the player's bundle ships (its archive page lists #18 on, with
 * each day's theme), skipping days already saved, and never a day after the site's Pacific day (the publisher's day
 * starts at New York midnight, 3 hours earlier). Publisher module exports are
 * build-specific, so a changed bundle requires review before accepting new data.
 */
import { chromium } from 'playwright'
import { siteDay } from '../src/lib/daily.ts'
import { readPublisherEdition, savePublisherEdition } from '../src/lib/publisher-editions/local.ts'

const mode = process.argv[2]
if (mode && mode !== 'archive') throw new Error('Expected no argument or archive')

const url = 'https://kabloom.io/play/daily'
const browser = await chromium.launch()
try {
  const page = await browser.newPage({ timezoneId: 'America/New_York' })
  await page.route('**/*', (route) => (route.request().method() === 'GET' ? route.continue() : route.abort()))
  // Reads each past day's theme from the publisher's public archive list, the days its archive offers.
  const themes = {}
  if (mode === 'archive') {
    await page.goto('https://kabloom.io/archive', { waitUntil: 'domcontentloaded' })
    await page
      .getByText(/^#\d+ · /)
      .first()
      .waitFor()
    for (const [, n, theme] of (await page.innerText('body')).matchAll(/^#(\d+) · \w+, \w+ \d+ (.+)$/gm))
      themes[n] = theme.trim()
  }
  await page.goto(url, { waitUntil: 'domcontentloaded' })
  // A metres day's start button reads "Start the climb".
  await page
    .getByRole('button', { name: /^(Wake the volcano|Start the climb)$/i })
    .first()
    .waitFor()
  const editions = await page.evaluate(
    async ({ mode, themes }) => {
      const dictionaryUrl = performance
        .getEntriesByType('resource')
        .map((entry) => entry.name)
        .find((url) => /^https:\/\/kabloom\.io\/assets\/refused-[\w-]+\.js$/.test(url))
      if (!dictionaryUrl) throw new Error('Publisher dictionary build needs review')
      // Export names change with every publisher build, so each function is found by its own source.
      const exports = Object.values(await import(dictionaryUrl)).filter((value) => typeof value === 'function')
      const find = (test) => {
        const hits = exports.filter((fn) => test(String(fn)))
        if (hits.length !== 1) throw new Error('Publisher dictionary API changed')
        return hits[0]
      }
      const dictionary = {
        load: find((src) => src.includes('??fetch(') && src.includes('Promise.all')),
        deck: find((src) => src.includes('unknown deck')),
        canonical: find((src) =>
          /^function \w+\(\w+,\w+\)\{return \w+\?\w+\(\w+\)\.key\.get\(\w+\.id\)\?\?\w+\.id/.test(src),
        ),
        equivalents: find(
          (src) =>
            /^function \w+\(\w+,\w+\)\{let \w+=\w+\(\w+\),\w+=\w+\.key\.get/.test(src) && src.includes('.members.get('),
        ),
      }
      await dictionary.load(undefined, ['film', 'music', 'game', 'tv'])
      const deck = dictionary.deck({ deck: 'anything' })
      let day
      for (const button of document.querySelectorAll('button')) {
        const key = Object.keys(button).find((key) => key.startsWith('__reactFiber'))
        for (let fiber = button[key]; fiber; fiber = fiber.return) {
          if (fiber.memoizedProps?.mode === 'daily' && fiber.memoizedProps.day?.questions) {
            day = fiber.memoizedProps.day
            break
          }
        }
        if (day) break
      }
      if (!day || !Number.isSafeInteger(day.n)) throw new Error('Missing rendered edition ID')
      const dateOf = (n) => new Date(Date.UTC(2026, 9, 26 + n - 1)).toISOString().slice(0, 10)
      const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York' }).format(new Date())
      if (today !== dateOf(day.n)) throw new Error('Edition ID does not match the current publisher day')
      const themeLabel = [...document.querySelectorAll('*')].find(
        (el) => el.children.length === 0 && el.textContent.trim().toLowerCase() === "today's theme",
      )
      const days = [{ day, category: themeLabel?.nextElementSibling?.textContent?.trim() || day.start }]
      if (mode === 'archive') {
        // The archive list ships in the game-pages chunk as 1 JSON.parse template literal of every day.
        const chunkUrl = performance
          .getEntriesByType('resource')
          .map((entry) => entry.name)
          .find((url) => /^https:\/\/kabloom\.io\/assets\/gamePages-[\w-]+\.js$/.test(url))
        if (!chunkUrl) throw new Error('Publisher archive chunk needs review')
        const source = await fetch(chunkUrl).then((r) => r.text())
        const start = source.indexOf('JSON.parse(`[{"n":')
        const end = source.indexOf('`)', start)
        if (start < 0 || end < 0) throw new Error('Publisher archive list changed')
        const list = JSON.parse(source.slice(start + 12, end).replace(/\\([\\`$])/g, '$1'))
        for (const past of list)
          if (past.n < day.n && themes[past.n] && past.questions?.length)
            days.push({ day: past, category: themes[past.n] })
      }
      return Promise.all(days.map((entry) => build(entry.day, entry.category)))
      /** Builds 1 day's edition with the answers the publisher accepted after release, from /api/adds. */
      async function build(day, category) {
        const date = dateOf(day.n)
        const adds = await fetch(`/api/adds?daily=${day.n}`)
          .then((r) => (r.ok ? r.json() : {}))
          .then(
            (r) => r.adds ?? {},
            () => ({}),
          )
        const answerMap = new Map()
        // The player's answer clock is the publisher's own per-question seconds, which must agree within 1 day.
        const seconds = new Set(day.questions.map((question) => question.seconds))
        const [answerSeconds] = seconds
        if (seconds.size !== 1 || !Number.isInteger(answerSeconds) || answerSeconds <= 0)
          throw new Error(`Kabloom #${day.n} has question clocks ${[...seconds].join(', ')}, expected 1 shared value`)
        const rounds = day.questions.map((question, i) => {
          const accepted = new Set()
          const added = adds[question.qid ?? `${day.n}:${i + 1}`]
          for (const id of new Set([...question.accept, ...(Array.isArray(added) ? added : [])])) {
            const item = deck.byId[id]
            if (!item) {
              if (id.startsWith('new:')) {
                const label = id.slice(4).replace(/-/g, ' ')
                if (!answerMap.has(id)) answerMap.set(id, { id, label, aliases: [] })
                accepted.add(id)
              }
              continue
            }
            const canonical = dictionary.canonical(deck, item) || id
            const previous = answerMap.get(canonical)
            const names = new Set(previous?.aliases)
            for (const equivalent of dictionary.equivalents(deck, item)) {
              names.add(equivalent.name)
              for (const alias of equivalent.aliases ?? []) names.add(alias)
            }
            const label = deck.byId[canonical]?.name ?? item.name
            names.delete(label)
            answerMap.set(canonical, { id: canonical, label, aliases: [...names] })
            accepted.add(canonical)
          }
          return { prompt: question.text, accepted: [...accepted], publisherQuestion: question }
        })
        return {
          format: 'publisher-edition/v1',
          game: 'kabloom',
          sourceDate: date,
          editionId: day.n,
          sourceUrl: location.href,
          payload: {
            category,
            readingMs: 2000,
            answerMs: answerSeconds * 1000,
            rounds,
            answers: [...answerMap.values()],
            publisherDay: day,
          },
        }
      }
    },
    { mode, themes },
  )
  for (const [i, edition] of editions.entries()) {
    // Between New York and Pacific midnight the publisher already serves the site's tomorrow, which stays unsaved.
    if (edition.sourceDate > siteDay()) {
      console.log('Kabloom', edition.sourceDate, 'is after the site day, not saved')
      continue
    }
    // Days already archived stay as saved (in archive mode today's too), since the publisher may since have added
    // answers to them.
    if (
      (i || mode) &&
      (await readPublisherEdition('kabloom', edition.sourceDate).then(
        () => true,
        () => false,
      ))
    )
      continue
    await savePublisherEdition('kabloom', edition.sourceDate, edition)
    console.log('Archived Kabloom', edition.editionId, edition.sourceDate, edition.payload.answers.length, 'answers')
  }
} finally {
  await browser.close()
}
