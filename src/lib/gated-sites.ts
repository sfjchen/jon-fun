/**
 * Access to the password-gated family and friend sites: /goonies (Tahoe Christmas) and /sibbos (Sibbos Christmas).
 * Each has a forgiving password check and a cookie token that proves it. Each site's password (<SITE>_PASSWORD) and
 * the key shared with its static origin (<SITE>_KEY) live in env vars.
 */

export const SITES = ['goonies', 'sibbos'] as const
export type Site = (typeof SITES)[number]

/**
 * Lowercases a guess and drops everything but letters, so spacing, capitals and punctuation never matter.
 */
const norm = (s: string) => s.toLowerCase().replace(/[^a-z]/g, '')

/**
 * Counts the single-letter edits that turn a into b (Levenshtein distance).
 */
function edits(a: string, b: string): number {
  let row = Array.from({ length: b.length + 1 }, (_, j) => j)
  for (const [i, ca] of [...a].entries()) {
    const next = [i + 1]
    for (const [j, cb] of [...b].entries())
      next.push(Math.min((row[j + 1] ?? 0) + 1, (next[j] ?? 0) + 1, (row[j] ?? 0) + (ca == cb ? 0 : 1)))
    row = next
  }
  return row[b.length] ?? 0
}

/**
 * Returns a site's env var, e.g. env('sibbos', 'KEY') reads SIBBOS_KEY.
 */
export const env = (site: Site, k: 'PASSWORD' | 'KEY') => process.env[`${site.toUpperCase()}_${k}`] ?? ''

/**
 * Tells whether a guess matches the site's password, allowing 2 typos after normalizing. Fails closed when unset.
 */
export function passOk(site: Site, guess: string): boolean {
  const pw = norm(env(site, 'PASSWORD'))
  return pw.length > 0 && edits(norm(guess), pw) <= 2
}

/**
 * Returns the cookie value that marks a browser as let in: a SHA-256 of the site's key, so it changes with the key.
 * The cookie is named after the site.
 */
export async function siteToken(site: Site): Promise<string> {
  const d = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`${site}:${env(site, 'KEY')}`))
  return [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, '0')).join('')
}

/**
 * Tells whether a request's browser has been let into a site, by its cookie.
 */
export const letIn = async (req: { cookies: { get(name: string): { value: string } | undefined } }, site: Site) =>
  req.cookies.get(site)?.value === (await siteToken(site))
