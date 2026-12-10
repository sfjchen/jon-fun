/*
 * Keeps sparse git tags of the commit sfjc.dev ran on, so any past version can be rebuilt after Vercel drops its
 * old deployments (production deployments are kept 7 days). Each finished Pacific day gets the tag `live/YYYY-MM-DD`
 * on the newest main commit that Vercel deployed by the end of that day (its "Vercel" commit status is success).
 * Only finished days are tagged, so a tag never moves. Runs daily on the owner's Mac (~/dev/scripts/sfjc-live-snapshots
 * under launchd), not in Actions: GITHUB_TOKEN gets a 403 for a tag on a commit whose .github/workflows differ from
 * main's, and no workflow permission lifts that. Tags are then thinned: every day for 30 days, Sundays for
 * 6 months and the 1st of each month for good.
 *
 * Usage: node scripts/live-snapshots.mjs [--backfill YYYY-MM-DD] [--dry-run]
 * Needs GITHUB_TOKEN (or `gh auth token`) with the repo and workflow scopes, and GITHUB_REPOSITORY (default sfjchen/jon-fun).
 * Restore a snapshot: git checkout live/<day> && vercel deploy --prod (builds it fresh with today's env vars and
 * today's database, so check migrations made since that day).
 */
import { execSync } from 'node:child_process'

const repo = process.env.GITHUB_REPOSITORY || 'sfjchen/jon-fun'
const token = process.env.GITHUB_TOKEN || execSync('gh auth token').toString().trim()
const args = process.argv.slice(2)
const dry = args.includes('--dry-run')
const from = args.includes('--backfill') ? args[args.indexOf('--backfill') + 1] : null
const DAY = 86400000

/**
 * Calls the GitHub REST API for this repo and returns the parsed body, or null for a 404 or an empty reply. A server
 * error is retried twice.
 */
async function gh(path, init = {}, tries = 3) {
  const r = await fetch(`https://api.github.com/repos/${repo}${path}`, {
    ...init,
    headers: { Authorization: `Bearer ${token}`, Accept: 'application/vnd.github+json', ...init.headers },
  })
  if (r.status >= 500 && tries > 1) {
    await new Promise((ok) => setTimeout(ok, 2000))
    return gh(path, init, tries - 1)
  }
  if (r.status === 404) return null
  if (!r.ok) throw Error(`${init.method || 'GET'} ${path}: ${r.status} ${await r.text()}`)
  return r.status === 204 ? null : r.json()
}

/**
 * Returns the Pacific calendar day of a moment as YYYY-MM-DD.
 */
const pacificDay = (ms) => new Date(ms).toLocaleDateString('en-CA', { timeZone: 'America/Los_Angeles' })

/**
 * Returns the end of a Pacific day as an ISO time, found by stepping an hour at a time past UTC midnight, so it
 * holds across daylight saving changes.
 */
function endOfDay(day) {
  let t = Date.parse(`${day}T00:00:00Z`)
  while (pacificDay(t) <= day) t += 3600000
  return new Date(t - 1000).toISOString()
}

/**
 * Finds the newest main commit whose Vercel deploy succeeded by `until`, checking up to 30 commits back. A commit with
 * no status was never deployed, unless none of the 30 has one: those are from before GitHub kept Vercel's statuses, and
 * there the newest commit counts as deployed.
 */
async function liveCommit(until) {
  const commits = (await gh(`/commits?sha=main&per_page=30&until=${until}`)) || []
  let tracked = false
  for (const c of commits) {
    const all = (await gh(`/commits/${c.sha}/statuses?per_page=100`)) || []
    const vercel = all.filter((s) => s.context === 'Vercel')
    tracked ||= vercel.length > 0
    if (vercel.some((s) => s.state === 'success' && Date.parse(s.created_at) <= Date.parse(until))) return c.sha
  }
  return tracked ? null : (commits[0]?.sha ?? null)
}

/**
 * Tells whether a day's tag stays: all days in the last 30, Sundays in the last 183 and every 1st of a month.
 */
function keep(day, today) {
  const age = (Date.parse(today) - Date.parse(day)) / DAY
  const d = new Date(`${day}T12:00:00Z`)
  return age <= 30 || (age <= 183 && d.getUTCDay() === 0) || d.getUTCDate() === 1
}

const today = pacificDay(Date.now())
const last = pacificDay(Date.parse(`${today}T12:00:00Z`) - DAY)
const days = []
// Without --backfill the last 14 finished days are checked, so days the Mac was off fill themselves in.
for (
  let d = from || pacificDay(Date.parse(`${last}T12:00:00Z`) - 13 * DAY);
  d <= last;
  d = pacificDay(Date.parse(`${d}T12:00:00Z`) + DAY)
)
  if (keep(d, today)) days.push(d)
for (const day of days) {
  if (await gh(`/git/ref/tags/live/${day}`)) continue
  const sha = await liveCommit(endOfDay(day))
  if (!sha) {
    console.log(`${day}: no Vercel-deployed commit found`)
    continue
  }
  console.log(`${day}: live/${day} -> ${sha.slice(0, 7)}`)
  if (!dry) await gh('/git/refs', { method: 'POST', body: JSON.stringify({ ref: `refs/tags/live/${day}`, sha }) })
}
const tags = (await gh('/git/matching-refs/tags/live/?per_page=100')) || []
for (const t of tags) {
  const day = t.ref.slice('refs/tags/live/'.length)
  if (keep(day, today)) continue
  console.log(`${day}: pruned`)
  if (!dry) await gh(`/git/refs/tags/live/${day}`, { method: 'DELETE' })
}
