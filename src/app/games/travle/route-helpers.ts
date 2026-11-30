/**
 * Client-side route helpers for the Travle player: computes shortest paths for hints and end-of-game summaries,
 * tracks which guessed countries are connected to the start country, and formats country initials for hint 3.
 */

import type { TravleRoute } from '@/lib/travle'

type PieceGraph = {
  adj: Map<string, string[]>
  pieces: Map<string, string[]>
  disjoint: Set<string>
}

/** Returns the 3-letter country code of a graph piece (for example `AGO#2` -> `AGO`). */
function pieceCode(node: string): string {
  return node.split('#')[0]!
}

/** Builds the piece adjacency graph for a Travle route, excluding avoided countries. */
function buildPieceGraph(puzzle: TravleRoute): PieceGraph {
  const vals = new Set(Object.values(puzzle.adjacency).flat())
  const adj = new Map<string, string[]>()
  for (const [k, v] of Object.entries(puzzle.adjacency)) {
    if (!vals.has(k)) continue
    adj.set(k, [...v])
  }
  const pieces = new Map<string, string[]>()
  for (const p of new Set([...adj.keys(), ...vals])) {
    const code = pieceCode(p)
    pieces.set(code, [...(pieces.get(code) ?? []), p])
  }
  const disjoint = new Set<string>()
  for (const [code, ps] of pieces) {
    if (ps.filter((p) => adj.get(p)?.length).length > 1) disjoint.add(code)
  }
  for (const code of puzzle.avoid ?? []) {
    for (const p of pieces.get(code) ?? []) {
      for (const n of adj.get(p) ?? []) {
        adj.set(
          n,
          (adj.get(n) ?? []).filter((x) => x !== p),
        )
      }
      adj.delete(p)
    }
  }
  return { adj, pieces, disjoint }
}

/**
 * Finds the shortest country path from `start` to `target` treating `free` countries as zero-cost steps,
 * returning both the full country-code path and the unguessed intermediate countries still needed.
 */
export function travleShortestPath(
  puzzle: TravleRoute,
  guessedCodes: readonly string[],
): { path: string[]; needed: string[] } {
  const g = buildPieceGraph(puzzle)
  const free = new Set([puzzle.start, puzzle.target, ...guessedCodes])
  const key = (p: string, k: string[]) => JSON.stringify([p, k])
  const parent = new Map<string, [string, string[]]>()
  const seen = new Set<string>()
  const queue: [string, string[], string[]][] = (g.pieces.get(puzzle.start) ?? []).map((p) => [p, [], []])
  let hit: [string, string[]] | undefined

  while (queue.length > 0) {
    const [m, i, used] = queue.shift()!
    const w: [string, string[]] = [m, i]
    if (seen.has(key(m, i))) continue
    seen.add(key(m, i))
    const code = pieceCode(m)
    if (code === puzzle.target) {
      hit = w
      break
    }
    const nextUsed = [...used]
    const k = [...i]
    if (g.disjoint.has(code)) {
      if (used.includes(m)) continue
      nextUsed.push(m)
      if (!k.includes(code)) k.push(code)
    }
    for (const o of g.adj.get(m) ?? []) {
      if (nextUsed.includes(o) || seen.has(key(o, k))) continue
      if (!parent.has(key(o, k))) parent.set(key(o, k), w)
      const entry: [string, string[], string[]] = [o, k, nextUsed]
      if (free.has(pieceCode(o)) || k.includes(pieceCode(o))) queue.unshift(entry)
      else queue.push(entry)
    }
  }

  const rawPath: string[] = []
  for (let u = hit; u; u = parent.get(key(u[0], u[1]))) rawPath.push(u[0])
  rawPath.reverse()
  const path: string[] = []
  for (const node of rawPath) {
    const code = pieceCode(node)
    if (!path.includes(code)) path.push(code)
  }
  const needed = path.filter((code) => !free.has(code))
  return { path, needed }
}

/**
 * Computes which guessed country codes are currently reachable from `start` through `{ start, ...guessedCodes }`,
 * matching travle.earth's `visuallyConnected` highlighting.
 */
export function travleConnectedToStart(puzzle: TravleRoute, guessedCodes: readonly string[]): Set<string> {
  const g = buildPieceGraph(puzzle)
  const allowed = new Set([puzzle.start, ...guessedCodes])
  const visitedPieces = new Set<string>()
  const connected = new Set<string>()
  const queue = [...(g.pieces.get(puzzle.start) ?? [])]

  while (queue.length > 0) {
    const node = queue.shift()!
    if (visitedPieces.has(node)) continue
    visitedPieces.add(node)
    const code = pieceCode(node)
    if (code !== puzzle.start) connected.add(code)
    for (const next of g.adj.get(node) ?? []) {
      if (!visitedPieces.has(next) && allowed.has(pieceCode(next))) queue.push(next)
    }
  }
  return connected
}

/** Formats a country name as initials with ellipses (for example `Costa Rica` -> `C… R…`) for hint 3. */
export function travleCountryInitials(name: string): string {
  return name
    .split(' ')
    .map((word) =>
      word
        .split('-')
        .map((part) => (part ? `${part[0]}…` : ''))
        .join('-'),
    )
    .join(' ')
}
