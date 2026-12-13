/**
 * Extracts publisher script, stylesheet, CSS rule-block, JS rule-token and data-shape signatures for daily
 * parity watching, and validates captured publisher-edition/v1 files against their schemas.
 */

import { readdirSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { publisherGame, validatePublisherEdition } from './publisher-editions/formats'

export const WATCH_GAMES: Record<string, string> = {
  worldle: 'https://worldle.teuteuf.fr/',
  travle: 'https://travle.earth/',
  maptap: 'https://maptap.gg/',
  fermi: 'https://fermi.gg/',
  'daily-roll': 'https://playdailyroll.com/',
  plain: 'https://playplain.app/',
  famous: 'https://whosmorefamous.com/',
  perceptle: 'https://perceptle.net/',
  poople: 'https://poople.io/',
  kabloom: 'https://kabloom.io/play/daily',
  orbs: 'https://dailyorbs.com/',
  headcount: 'https://headcountgame.com/',
  chainle: 'https://chainle.io/',
  crowdict: 'https://crowdict.com/',
  anthropeum: 'https://anthropeum.com/',
}

export type GameWatchEntry = {
  scripts: string[]
  stylesheets: string[]
  cssRules: Record<string, string[]>
  scriptTokens: Record<string, string[]>
  dataShape?: string[] | undefined
}

export type WatchSnapshot = {
  day: string
  games: Record<string, GameWatchEntry>
  probes: Record<string, string>
}

export type WatchDiff = {
  scope: string
  kind: 'scripts' | 'stylesheets' | 'css-rules' | 'script-tokens' | 'data-shape' | 'probe'
  file?: string | undefined
  added: string[]
  removed: string[]
}

/** Normalizes a relative or absolute asset URL against the publisher page URL, dropping query cache-busters. */
function normalizeAssetUrl(raw: string, baseUrl: string): string | null {
  const trimmed = raw.trim()
  if (!trimmed || trimmed.startsWith('data:')) return null
  try {
    const resolved = new URL(trimmed, baseUrl)
    return resolved.origin === new URL(baseUrl).origin ? resolved.pathname : resolved.href
  } catch {
    return null
  }
}

/** Extracts sorted unique script and stylesheet URLs from a publisher HTML document. */
export function extractAssets(html: string, baseUrl: string): { scripts: string[]; stylesheets: string[] } {
  const scripts = new Set<string>()
  const stylesheets = new Set<string>()

  for (const match of html.matchAll(/<script\b[^>]*\bsrc=["']([^"']+)["'][^>]*>/gi)) {
    const url = normalizeAssetUrl(match[1]!, baseUrl)
    if (url && /\.m?js$/i.test(url)) scripts.add(url)
  }
  for (const match of html.matchAll(/<link\b([^>]+)>/gi)) {
    const attrs = match[1]!
    const href = attrs.match(/\bhref=["']([^"']+)["']/i)?.[1]
    if (!href) continue
    const url = normalizeAssetUrl(href, baseUrl)
    if (!url) continue
    if (/\brel=["'][^"']*stylesheet/i.test(attrs) || /\.css$/i.test(url)) stylesheets.add(url)
    else if (/\.m?js$/i.test(url)) scripts.add(url)
  }
  for (const match of html.matchAll(
    /(\/(?:assets|_next\/static|_app\/immutable|static)\/[^"'?\s<>]+\.(?:m?js|css))/g,
  )) {
    const url = normalizeAssetUrl(match[1]!, baseUrl)
    if (!url) continue
    if (url.endsWith('.css')) stylesheets.add(url)
    else scripts.add(url)
  }

  return { scripts: [...scripts].sort(), stylesheets: [...stylesheets].sort() }
}

/**
 * Lists the puzzle ids that dailyorbs.com's stylesheet styles and the site's Orbs stylesheet does not. Each new
 * publisher puzzle ships its own phone layout rules, and a puzzle without its rules overflows a phone screen.
 */
export function missingOrbsPuzzleCss(upstream: string, ours: string): string[] {
  const ids = (css: string) => new Set([...css.matchAll(/data-puzzle-id=['"]?([\w-]+)/g)].map((m) => m[1]!))
  const have = ids(ours)
  return [...ids(upstream)].filter((id) => !have.has(id)).sort()
}

/** Extracts sorted unique top-level CSS rule/at-rule headers (selectors, @keyframes, @media) from a stylesheet. */
export function extractCssRuleNames(css: string): string[] {
  const cleaned = css.replace(/\/\*[\s\S]*?\*\//g, '')
  const rules = new Set<string>()
  let depth = 0
  let buf = ''
  for (let i = 0; i < cleaned.length; i++) {
    const ch = cleaned[i]!
    if (ch === '{') {
      if (depth === 0) {
        const header = buf.replace(/\s+/g, ' ').trim()
        if (header) rules.add(header.slice(0, 120))
      }
      depth++
      buf = ''
    } else if (ch === '}') {
      depth = Math.max(0, depth - 1)
      buf = ''
    } else if (depth === 0) {
      if (ch === ';') buf = ''
      else buf += ch
    }
  }
  return [...rules].sort()
}

/**
 * Extracts rule-level tokens from a publisher JS bundle: ALL_CAPS constants, API paths, and scoring/share/tier
 * property names so script updates pinpoint which rule or endpoint changed.
 */
export function extractScriptTokens(js: string): string[] {
  const tokens = new Set<string>()
  for (const m of js.matchAll(/\b([A-Z][A-Z0-9_]{3,})\s*[:=]/g)) tokens.add(m[1]!)
  for (const m of js.matchAll(/["'`](\/api\/[a-zA-Z0-9/_-]+)["'`]/g)) tokens.add(m[1]!)
  for (const m of js.matchAll(
    /\b(dialed|close|warm|cold|miss|streak|shareText|currentStreak|golden|bonus|roundTime|maxGuesses)\b/gi,
  )) {
    tokens.add(m[1]!.toLowerCase())
  }
  return [...tokens].sort()
}

/** Computes a sorted list of structural JSON paths (e.g. `payload.rounds[].prompt`) for data-shape diffing. */
export function describeDataShape(value: unknown, prefix = ''): string[] {
  const paths = new Set<string>()
  function walk(node: unknown, cur: string) {
    if (Array.isArray(node)) {
      const arrPath = `${cur}[]`
      paths.add(arrPath)
      for (const item of node.slice(0, 5)) walk(item, arrPath)
      return
    }
    if (node && typeof node === 'object') {
      const entries = Object.entries(node as Record<string, unknown>)
      if (entries.length === 0 && cur) paths.add(cur)
      for (const [k, v] of entries) walk(v, cur ? `${cur}.${k}` : k)
      return
    }
    if (cur) paths.add(`${cur}:${node === null ? 'null' : typeof node}`)
  }
  walk(value, prefix)
  return [...paths].sort()
}

function diffLists(prev: readonly string[], next: readonly string[]): { added: string[]; removed: string[] } {
  const prevSet = new Set(prev)
  const nextSet = new Set(next)
  return {
    added: next.filter((x) => !prevSet.has(x)),
    removed: prev.filter((x) => !nextSet.has(x)),
  }
}

/** Compares two daily WatchSnapshots and returns every script, stylesheet, rule-block, data-shape and probe diff. */
export function diffWatchSnapshots(prev: WatchSnapshot, next: WatchSnapshot): WatchDiff[] {
  const diffs: WatchDiff[] = []

  for (const [game, cur] of Object.entries(next.games)) {
    const old = prev.games[game]
    if (!old) continue

    const sDiff = diffLists(old.scripts, cur.scripts)
    if (sDiff.added.length || sDiff.removed.length) {
      diffs.push({ scope: game, kind: 'scripts', ...sDiff })
    }
    const cDiff = diffLists(old.stylesheets, cur.stylesheets)
    if (cDiff.added.length || cDiff.removed.length) {
      diffs.push({ scope: game, kind: 'stylesheets', ...cDiff })
    }

    const oldCssUnion = Object.values(old.cssRules).flat()
    const curCssUnion = Object.values(cur.cssRules).flat()
    const cssDiff = diffLists(oldCssUnion, curCssUnion)
    if (cssDiff.added.length || cssDiff.removed.length) {
      diffs.push({ scope: game, kind: 'css-rules', file: cur.stylesheets.join(', '), ...cssDiff })
    }

    const oldTokUnion = Object.values(old.scriptTokens).flat()
    const curTokUnion = Object.values(cur.scriptTokens).flat()
    const tokDiff = diffLists(oldTokUnion, curTokUnion)
    if (tokDiff.added.length || tokDiff.removed.length) {
      diffs.push({ scope: game, kind: 'script-tokens', file: cur.scripts.join(', '), ...tokDiff })
    }

    if (old.dataShape && cur.dataShape) {
      const dDiff = diffLists(old.dataShape, cur.dataShape)
      if (dDiff.added.length || dDiff.removed.length) {
        diffs.push({ scope: game, kind: 'data-shape', ...dDiff })
      }
    }
  }

  for (const [key, val] of Object.entries(next.probes)) {
    const oldVal = prev.probes[key]
    if (oldVal !== undefined && oldVal !== val) {
      diffs.push({ scope: key, kind: 'probe', added: [val], removed: [oldVal] })
    }
  }

  return diffs
}

/** Validates every `<game>/<YYYY-MM-DD>.json` file under `rootDir` against `validatePublisherEdition`. */
export function validateCapturedDirectory(rootDir: string): {
  checked: number
  failures: Array<{ file: string; error: string }>
} {
  let checked = 0
  const failures: Array<{ file: string; error: string }> = []
  let entries: string[]
  try {
    entries = readdirSync(rootDir)
  } catch {
    return { checked: 0, failures: [] }
  }
  for (const dirName of entries.sort()) {
    const parsedGame = publisherGame.safeParse(dirName)
    if (!parsedGame.success) continue
    const gameDir = path.join(rootDir, dirName)
    let files: string[]
    try {
      files = readdirSync(gameDir).filter((f) => /^\d{4}-\d{2}-\d{2}\.json$/.test(f))
    } catch {
      continue
    }
    for (const file of files.sort()) {
      const fullPath = path.join(gameDir, file)
      const day = file.slice(0, 10)
      checked++
      try {
        const raw = JSON.parse(readFileSync(fullPath, 'utf8')) as unknown
        validatePublisherEdition(parsedGame.data, day, raw)
      } catch (err) {
        failures.push({
          file: `${dirName}/${file}`,
          error: err instanceof Error ? err.message : String(err),
        })
      }
    }
  }
  return { checked, failures }
}
