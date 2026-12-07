/**
 * Access to the Goonies Christmas site at /goonies: a forgiving password check and the cookie token that proves it.
 * The password (GOONIES_PASSWORD) and the key shared with the static site's origin (GOONIES_KEY) live in env vars.
 */

export const GOONIES_COOKIE = 'goonies'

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
 * Tells whether a guess matches the password, allowing 2 typos after normalizing. Fails closed when unset.
 */
export function passOk(guess: string): boolean {
  const pw = norm(process.env.GOONIES_PASSWORD ?? '')
  return pw.length > 0 && edits(norm(guess), pw) <= 2
}

/**
 * Returns the cookie value that marks a browser as let in: a SHA-256 of the shared key, so it changes with the key.
 */
export async function gooniesToken(): Promise<string> {
  const d = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`goonies:${process.env.GOONIES_KEY ?? ''}`))
  return [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, '0')).join('')
}
