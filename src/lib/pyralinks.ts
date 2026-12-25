/**
 * Core game logic, deterministic shuffling, and replay verification for Pyralinks
 * (both Pyraphemes word pyramids and PyrithmeticPlus math pyramids).
 */

export type PyralinksCategory = 'pyraphemes' | 'pyrithmeticPlus'
export type PyralinksOp = '+' | '-' | '×' | '÷' | '*'

export type PyralinksSwap = [number, number]

export type PyralinksGroupMove = {
  from: number
  to: number
  marked: number[]
}

export type PyralinksMove = PyralinksSwap | PyralinksGroupMove

export const PYRALINKS_DEFAULT_MAX_GUESSES = 4
export const PYRALINKS_EXPERT_STORAGE_KEY = 'pyralinks:v1:expert'
export const PYRALINKS_ADVANCED_SHARE_STORAGE_KEY = 'pyralinks:v1:advancedShare'

export type PyralinksNode = {
  text: string
  clue?: string | undefined
}

export type PyralinksPuzzle = {
  day: string
  category: PyralinksCategory
  nodes: PyralinksNode[]
  operators?: PyralinksOp[] | undefined
  maxGuesses?: number | undefined
}

export const PYRALINKS_ROWS: readonly (readonly number[])[] = [[0], [1, 2], [3, 4, 5, 6], [7, 8, 9, 10, 11, 12, 13, 14]]

/** All 14 [parent, child] edge pairs in the 15-node pyramid, keyed by childIdx (1..14). */
export const PYRALINKS_EDGES: readonly (readonly [number, number])[] = Array.from({ length: 14 }, (_, i) => {
  const child = i + 1
  return [Math.floor((child - 1) / 2), child] as const
})

/** Returns the parent node index in the 15-node binary pyramid for idx >= 1. */
export function parentIndex(idx: number): number {
  return Math.floor((idx - 1) / 2)
}

/** Returns the [left, right] child indices for an internal node idx (0..6). */
export function childIndices(idx: number): [number, number] {
  return [2 * idx + 1, 2 * idx + 2]
}

function hashSeed(seed: string): number {
  let h = 2166136261
  for (let i = 0; i < seed.length; i += 1) {
    h ^= seed.charCodeAt(i)
    h = Math.imul(h, 16777619)
  }
  return h >>> 0
}

function mulberry32(a: number): () => number {
  return () => {
    let t = (a += 0x6d2b79f5)
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/**
 * Returns a deterministic initial arrangement of indices 0..14 for a given seed,
 * with index 0 (the root) fixed at position 0 and indices 1..14 shuffled.
 */
export function seededShuffleIndices(seed: string): number[] {
  const rng = mulberry32(hashSeed(`pyralinks:${seed}`))
  const rest = Array.from({ length: 14 }, (_, i) => i + 1)
  for (let i = rest.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rng() * (i + 1))
    ;[rest[i], rest[j]] = [rest[j]!, rest[i]!]
  }
  return [0, ...rest]
}

/** Evaluates a binary math operation for PyrithmeticPlus, returning null on invalid division. */
export function evalMathOp(left: number, op: PyralinksOp, right: number): number | null {
  if (!Number.isFinite(left) || !Number.isFinite(right)) return null
  switch (op) {
    case '+':
      return left + right
    case '-':
      return left - right
    case '×':
    case '*':
      return left * right
    case '÷':
      if (right === 0) return null
      return left / right
  }
}

/** Checks whether an arrangement is a valid permutation of 0..14 with root 0 fixed. */
export function isValidArrangement(arrangement: readonly number[]): boolean {
  if (arrangement.length !== 15 || arrangement[0] !== 0) return false
  const seen = new Set(arrangement)
  if (seen.size !== 15) return false
  for (let i = 0; i < 15; i += 1) {
    if (!seen.has(i)) return false
  }
  return true
}

/** Checks whether the link between a parent internal node (0..6) and its two children is satisfied. */
export function isInternalLinkValid(
  puzzle: PyralinksPuzzle,
  arrangement: readonly number[],
  parentIdx: number,
): boolean {
  if (parentIdx < 0 || parentIdx > 6) return false
  const [leftIdx, rightIdx] = childIndices(parentIdx)
  if (puzzle.category === 'pyraphemes') {
    return (
      arrangement[parentIdx] === parentIdx && arrangement[leftIdx] === leftIdx && arrangement[rightIdx] === rightIdx
    )
  }
  const op = puzzle.operators?.[parentIdx]
  if (!op) return false
  const pVal = Number(puzzle.nodes[arrangement[parentIdx]!]?.text)
  const lVal = Number(puzzle.nodes[arrangement[leftIdx]!]?.text)
  const rVal = Number(puzzle.nodes[arrangement[rightIdx]!]?.text)
  const res = evalMathOp(lVal, op, rVal)
  return res !== null && Math.abs(res - pVal) < 1e-9
}

/** Checks whether the entire 15-node pyramid is solved. */
export function isPyralinksSolved(puzzle: PyralinksPuzzle, arrangement: readonly number[]): boolean {
  if (!isValidArrangement(arrangement)) return false
  if (puzzle.category === 'pyraphemes') {
    for (let i = 1; i < 15; i += 1) {
      if (arrangement[i] !== i) return false
    }
    return true
  }
  for (let p = 0; p < 7; p += 1) {
    if (!isInternalLinkValid(puzzle, arrangement, p)) return false
  }
  return true
}

/** Returns the sorted orange-marked edges (1..14) in the connected component containing `startIdx`. */
export function connectedMarkedEdges(startIdx: number, markedEdges: ReadonlySet<number>): number[] {
  const edges = new Set<number>()
  const visited = new Set<number>([startIdx])
  const queue = [startIdx]
  while (queue.length > 0) {
    const cur = queue.shift()!
    if (cur < 7) {
      const [lc, rc] = childIndices(cur)
      if (markedEdges.has(lc)) {
        edges.add(lc)
        if (!visited.has(lc)) {
          visited.add(lc)
          queue.push(lc)
        }
      }
      if (markedEdges.has(rc)) {
        edges.add(rc)
        if (!visited.has(rc)) {
          visited.add(rc)
          queue.push(rc)
        }
      }
    }
    if (cur > 0 && markedEdges.has(cur)) {
      edges.add(cur)
      const par = parentIndex(cur)
      if (!visited.has(par)) {
        visited.add(par)
        queue.push(par)
      }
    }
  }
  return [...edges].sort((a, b) => a - b)
}

/** Replays a sequence of single swaps or linked-group moves from the seeded initial arrangement. */
export function replayPyralinks(
  puzzle: PyralinksPuzzle,
  swaps: readonly PyralinksMove[],
): { arrangement: number[]; solved: boolean; moves: number } {
  let arrangement = seededShuffleIndices(puzzle.day)
  let moves = 0
  for (const move of swaps) {
    if (Array.isArray(move)) {
      const [a, b] = move
      if (!Number.isInteger(a) || !Number.isInteger(b) || a < 1 || a > 14 || b < 1 || b > 14 || a === b) {
        throw new Error(`Invalid Pyralinks swap [${a}, ${b}]`)
      }
      ;[arrangement[a], arrangement[b]] = [arrangement[b]!, arrangement[a]!]
      moves += 1
      continue
    }
    const { from, to, marked } = move
    if (
      !Number.isInteger(from) ||
      !Number.isInteger(to) ||
      from < 1 ||
      from > 14 ||
      to < 1 ||
      to > 14 ||
      from === to ||
      !Array.isArray(marked) ||
      marked.length === 0 ||
      marked.some((e) => !Number.isInteger(e) || e < 1 || e > 14) ||
      new Set(marked).size !== marked.length
    ) {
      throw new Error('Invalid Pyralinks group move')
    }
    const res = computeGroupSwap(arrangement, from, to, new Set(marked), new Set([0]))
    if (!res.ok) {
      throw new Error(`Invalid Pyralinks group move: ${res.reason}`)
    }
    arrangement = res.arrangement
    moves += 1
  }
  return {
    arrangement,
    solved: isPyralinksSolved(puzzle, arrangement),
    moves,
  }
}

/** Checks whether a math operator is commutative (+ or ×). */
export function isCommutativeMathOp(op: PyralinksOp | undefined): boolean {
  return op === '+' || op === '×' || op === '*'
}

/** Builds a canonical key for a math expression, normalizing operand order for commutative operators. */
export function mathExprKey(parentText: string, op: PyralinksOp, leftText: string, rightText: string): string {
  if (isCommutativeMathOp(op)) {
    const [a, b] = leftText <= rightText ? [leftText, rightText] : [rightText, leftText]
    return `${parentText}|${op}|${a}|${b}`
  }
  return `${parentText}|${op}|${leftText}|${rightText}`
}

/** Checks whether a slot's math expression matches a canonical puzzle expression (allowing commutative swaps). */
function mathExpressionMatchesCanonical(
  puzzle: PyralinksPuzzle,
  arrangement: readonly number[],
  slotP: number,
  canonG: number,
): boolean {
  const op = puzzle.operators?.[slotP]
  const canonOp = puzzle.operators?.[canonG]
  if (!op || op !== canonOp) return false
  const [lc, rc] = childIndices(slotP)
  const [cLc, cRc] = childIndices(canonG)
  const pText = puzzle.nodes[arrangement[slotP]!]?.text
  const lText = puzzle.nodes[arrangement[lc]!]?.text
  const rText = puzzle.nodes[arrangement[rc]!]?.text
  const cpText = puzzle.nodes[canonG]?.text
  const clText = puzzle.nodes[cLc]?.text
  const crText = puzzle.nodes[cRc]?.text
  if (!pText || !lText || !rText || pText !== cpText) return false
  if (lText === clText && rText === crText) return true
  return isCommutativeMathOp(op) && lText === crText && rText === clText
}

/** Checks whether a node at `slot` matches the canonical puzzle node for that slot. */
function slotMatchesCanonical(puzzle: PyralinksPuzzle, arrangement: readonly number[], slot: number): boolean {
  const placed = arrangement[slot]
  if (placed === slot) return true
  if (puzzle.category === 'pyrithmeticPlus') {
    return puzzle.nodes[placed!]?.text === puzzle.nodes[slot]?.text
  }
  return false
}

/**
 * Evaluates all 14 parent-child edges and (for Pyrithmetic+) matched canonical expressions 0..6
 * for an explicit guess. Math pyramids grade by whole expressions, allowing commutative child swaps.
 */
export function evaluatePyralinksExpressions(
  puzzle: PyralinksPuzzle,
  arrangement: readonly number[],
): {
  greenEdges: Set<number>
  brokenEdges: Set<number>
  matchedExpressions: Map<number, number>
  solved: boolean
} {
  const greenEdges = new Set<number>()
  const brokenEdges = new Set<number>()
  const matchedExpressions = new Map<number, number>()
  const fullSolved = isPyralinksSolved(puzzle, arrangement)
  if (fullSolved) {
    for (let c = 1; c < 15; c += 1) greenEdges.add(c)
    for (let p = 0; p < 7; p += 1) matchedExpressions.set(p, p)
    return { greenEdges, brokenEdges, matchedExpressions, solved: true }
  }
  if (puzzle.category === 'pyrithmeticPlus') {
    const usedCanon = new Set<number>()
    for (let p = 0; p < 7; p += 1) {
      if (mathExpressionMatchesCanonical(puzzle, arrangement, p, p)) {
        matchedExpressions.set(p, p)
        usedCanon.add(p)
      }
    }
    for (let p = 0; p < 7; p += 1) {
      if (matchedExpressions.has(p)) continue
      for (let g = 0; g < 7; g += 1) {
        if (usedCanon.has(g)) continue
        if (mathExpressionMatchesCanonical(puzzle, arrangement, p, g)) {
          matchedExpressions.set(p, g)
          usedCanon.add(g)
          break
        }
      }
    }
    for (let p = 0; p < 7; p += 1) {
      const [lc, rc] = childIndices(p)
      if (matchedExpressions.has(p)) {
        greenEdges.add(lc)
        greenEdges.add(rc)
      } else {
        brokenEdges.add(lc)
        brokenEdges.add(rc)
      }
    }
    return { greenEdges, brokenEdges, matchedExpressions, solved: false }
  }
  for (let c = 1; c < 15; c += 1) {
    const p = parentIndex(c)
    const isCorrect = slotMatchesCanonical(puzzle, arrangement, p) && slotMatchesCanonical(puzzle, arrangement, c)
    if (isCorrect) greenEdges.add(c)
    else brokenEdges.add(c)
  }
  return { greenEdges, brokenEdges, matchedExpressions, solved: false }
}

/** Evaluates all 14 parent-child edges (keyed by childIdx 1..14) for an explicit guess. */
export function evaluatePyralinksGuess(
  puzzle: PyralinksPuzzle,
  arrangement: readonly number[],
): { greenEdges: Set<number>; brokenEdges: Set<number>; solved: boolean } {
  const { greenEdges, brokenEdges, solved } = evaluatePyralinksExpressions(puzzle, arrangement)
  return { greenEdges, brokenEdges, solved }
}

/** Returns the set of tile indices locked in place (root 0 plus any endpoint of a green edge). */
export function lockedNodesFromEdges(greenEdges: ReadonlySet<number>): Set<number> {
  const locked = new Set<number>([0])
  for (const c of greenEdges) {
    locked.add(parentIndex(c))
    locked.add(c)
  }
  return locked
}

export type PyralinksRejectedPairings = {
  wordEdges: string[]
  mathExprs: string[]
}

/**
 * Computes which edges (1..14) on `arrangement` are currently green given the verified
 * canonical math expressions (0..6) or verified word edges (1..14).
 */
export function greenEdgesForVerified(
  puzzle: PyralinksPuzzle,
  arrangement: readonly number[],
  verifiedEdges: ReadonlySet<number>,
  verifiedExpressions: ReadonlySet<number>,
): Set<number> {
  if (puzzle.category !== 'pyrithmeticPlus') {
    return new Set(verifiedEdges)
  }
  const green = new Set<number>()
  const used = new Set<number>()
  for (let p = 0; p < 7; p += 1) {
    if (verifiedExpressions.has(p) && mathExpressionMatchesCanonical(puzzle, arrangement, p, p)) {
      const [lc, rc] = childIndices(p)
      green.add(lc)
      green.add(rc)
      used.add(p)
    }
  }
  for (let p = 0; p < 7; p += 1) {
    const [lc, rc] = childIndices(p)
    if (green.has(lc)) continue
    for (const g of verifiedExpressions) {
      if (used.has(g)) continue
      if (mathExpressionMatchesCanonical(puzzle, arrangement, p, g)) {
        green.add(lc)
        green.add(rc)
        used.add(g)
        break
      }
    }
  }
  return green
}

/** Records any unverified pairings/expressions from a guess so they reappear as broken if restored later. */
export function recordRejectedPairings(
  puzzle: PyralinksPuzzle,
  arrangement: readonly number[],
  greenEdges: ReadonlySet<number>,
  prev: PyralinksRejectedPairings = { wordEdges: [], mathExprs: [] },
): PyralinksRejectedPairings {
  if (puzzle.category === 'pyrithmeticPlus') {
    const next = new Set(prev.mathExprs)
    for (let p = 0; p < 7; p += 1) {
      const [lc, rc] = childIndices(p)
      if (greenEdges.has(lc) && greenEdges.has(rc)) continue
      const op = puzzle.operators?.[p]
      const pText = puzzle.nodes[arrangement[p]!]?.text
      const lText = puzzle.nodes[arrangement[lc]!]?.text
      const rText = puzzle.nodes[arrangement[rc]!]?.text
      if (op && pText && lText && rText) {
        next.add(mathExprKey(pText, op, lText, rText))
      }
    }
    return { wordEdges: [...prev.wordEdges], mathExprs: [...next] }
  }
  const next = new Set(prev.wordEdges)
  for (let c = 1; c < 15; c += 1) {
    if (greenEdges.has(c)) continue
    const pNode = arrangement[parentIndex(c)]!
    const cNode = arrangement[c]!
    next.add(`${c}:${pNode}:${cNode}`)
  }
  return { wordEdges: [...next], mathExprs: [...prev.mathExprs] }
}

/** Reads the persisted Pyralinks Expert Mode preference across puzzles. */
export function readPyralinksExpertMode(): boolean {
  if (typeof window === 'undefined') return false
  try {
    return window.localStorage.getItem(PYRALINKS_EXPERT_STORAGE_KEY) === '1'
  } catch {
    return false
  }
}

/** Saves the Pyralinks Expert Mode preference for future puzzles and reloads. */
export function writePyralinksExpertMode(enabled: boolean): void {
  if (typeof window === 'undefined') return
  try {
    window.localStorage.setItem(PYRALINKS_EXPERT_STORAGE_KEY, enabled ? '1' : '0')
  } catch {
    // Storage unavailable
  }
}

/** Reads the persisted Pyralinks Advanced Share preference (defaults to true, matching the original). */
export function readPyralinksAdvancedShare(): boolean {
  if (typeof window === 'undefined') return true
  try {
    return window.localStorage.getItem(PYRALINKS_ADVANCED_SHARE_STORAGE_KEY) !== '0'
  } catch {
    return true
  }
}

/** Saves the Pyralinks Advanced Share preference across puzzles and reloads. */
export function writePyralinksAdvancedShare(enabled: boolean): void {
  if (typeof window === 'undefined') return
  try {
    window.localStorage.setItem(PYRALINKS_ADVANCED_SHARE_STORAGE_KEY, enabled ? '1' : '0')
  } catch {
    // Storage unavailable
  }
}

/** Returns currently visible broken edges, hiding them when Expert Mode is enabled. */
export function brokenEdgesForMode(
  puzzle: PyralinksPuzzle,
  arrangement: readonly number[],
  greenEdges: ReadonlySet<number>,
  rejected: PyralinksRejectedPairings,
  expertMode: boolean,
): Set<number> {
  if (expertMode) return new Set<number>()
  return brokenEdgesFromRejected(puzzle, arrangement, greenEdges, rejected)
}

/** Derives currently broken edges on `arrangement` from previously rejected pairings/expressions. */
export function brokenEdgesFromRejected(
  puzzle: PyralinksPuzzle,
  arrangement: readonly number[],
  greenEdges: ReadonlySet<number>,
  rejected: PyralinksRejectedPairings,
): Set<number> {
  const broken = new Set<number>()
  if (puzzle.category === 'pyrithmeticPlus') {
    if (rejected.mathExprs.length === 0) return broken
    const rejectedSet = new Set(rejected.mathExprs)
    for (let p = 0; p < 7; p += 1) {
      const [lc, rc] = childIndices(p)
      if (greenEdges.has(lc) && greenEdges.has(rc)) continue
      const op = puzzle.operators?.[p]
      const pText = puzzle.nodes[arrangement[p]!]?.text
      const lText = puzzle.nodes[arrangement[lc]!]?.text
      const rText = puzzle.nodes[arrangement[rc]!]?.text
      if (op && pText && lText && rText && rejectedSet.has(mathExprKey(pText, op, lText, rText))) {
        broken.add(lc)
        broken.add(rc)
      }
    }
    return broken
  }
  if (rejected.wordEdges.length === 0) return broken
  const rejectedSet = new Set(rejected.wordEdges)
  for (let c = 1; c < 15; c += 1) {
    if (greenEdges.has(c)) continue
    const pNode = arrangement[parentIndex(c)]!
    const cNode = arrangement[c]!
    if (rejectedSet.has(`${c}:${pNode}:${cNode}`) || rejectedSet.has(`${pNode}:${cNode}`)) {
      broken.add(c)
    }
  }
  return broken
}

/**
 * Upgrades legacy pre-4649ab1a word rejection keys (`pNode:cNode`) and saved broken-edge indices
 * to slot-scoped keys (`c:pNode:cNode`) on the restored arrangement so current broken-link markers
 * survive reload without falsely marking fixed pairs later.
 */
export function upgradeLegacyRejectedPairings(
  puzzle: PyralinksPuzzle,
  arrangement: readonly number[],
  greenEdges: ReadonlySet<number>,
  rejected: PyralinksRejectedPairings,
  legacyBroken: readonly number[] = [],
): PyralinksRejectedPairings {
  if (puzzle.category === 'pyrithmeticPlus') {
    return { wordEdges: [...rejected.wordEdges], mathExprs: [...rejected.mathExprs] }
  }
  const next = new Set<string>()
  const legacyTwoPart = new Set<string>()
  for (const key of rejected.wordEdges) {
    if (/^\d+:\d+:\d+$/.test(key)) {
      next.add(key)
    } else if (/^\d+:\d+$/.test(key)) {
      legacyTwoPart.add(key)
    }
  }
  const brokenSet = new Set(legacyBroken)
  if (legacyTwoPart.size > 0 || brokenSet.size > 0) {
    for (let c = 1; c < 15; c += 1) {
      if (greenEdges.has(c)) continue
      const pNode = arrangement[parentIndex(c)]!
      const cNode = arrangement[c]!
      if (legacyTwoPart.has(`${pNode}:${cNode}`) || brokenSet.has(c)) {
        next.add(`${c}:${pNode}:${cNode}`)
      }
    }
  }
  return { wordEdges: [...next], mathExprs: [...rejected.mathExprs] }
}

/**
 * Checks whether all verified green math expressions remain satisfied after `nextArrangement`,
 * allowing commutative child swaps (e.g. 86 = 47 + 39 -> 86 = 39 + 47) and whole non-root
 * green subtree relocations while locking green relationships.
 */
function preservesVerifiedMathExpressions(
  puzzle: PyralinksPuzzle,
  nextArrangement: readonly number[],
  verifiedExpressions: ReadonlySet<number>,
): boolean {
  if (verifiedExpressions.size === 0) return true
  const after = greenEdgesForVerified(puzzle, nextArrangement, new Set(), verifiedExpressions)
  return after.size === verifiedExpressions.size * 2
}

/** Collects green edges in the connected subtree below `rootSlot` (excluding `rootSlot`'s parent edge). */
function greenSubtreeEdgesBelow(rootSlot: number, greenEdges: ReadonlySet<number>): number[] {
  const out: number[] = []
  const queue = [rootSlot]
  while (queue.length > 0) {
    const cur = queue.shift()!
    if (cur >= 7) continue
    const [lc, rc] = childIndices(cur)
    if (greenEdges.has(lc)) {
      out.push(lc)
      queue.push(lc)
    }
    if (greenEdges.has(rc)) {
      out.push(rc)
      queue.push(rc)
    }
  }
  return out
}

/**
 * Computes a swap or linked-group move while respecting Pyralinks's locking rules:
 * word pyramids lock verified endpoints in place, while math pyramids lock verified expressions
 * as relationships (allowing commutative child swaps and whole non-root green subtree moves).
 */
export function attemptPyralinksSwap(
  puzzle: PyralinksPuzzle,
  arrangement: readonly number[],
  fromIdx: number,
  toIdx: number,
  markedEdges: ReadonlySet<number>,
  greenEdges: ReadonlySet<number>,
  verifiedExpressions: ReadonlySet<number>,
): GroupSwapResult & { move?: PyralinksMove } {
  if (fromIdx === toIdx || fromIdx < 1 || fromIdx > 14 || toIdx < 1 || toIdx > 14) {
    return { ok: false, reason: 'Select another unlocked tile to swap.' }
  }
  if (puzzle.category !== 'pyrithmeticPlus') {
    const locked = lockedNodesFromEdges(greenEdges)
    const res = computeGroupSwap(arrangement, fromIdx, toIdx, markedEdges, locked)
    if (!res.ok) return res
    const groupMarked = connectedMarkedEdges(fromIdx, markedEdges)
    const isGroupMove = groupMarked.length > 0 && res.swaps.length > 1
    return {
      ...res,
      move: isGroupMove ? { from: fromIdx, to: toIdx, marked: groupMarked } : res.swaps[0]!,
    }
  }

  const locked = lockedNodesFromEdges(greenEdges)
  if (!locked.has(fromIdx) && !locked.has(toIdx)) {
    const res = computeGroupSwap(arrangement, fromIdx, toIdx, markedEdges, locked)
    if (!res.ok) return res
    const groupMarked = connectedMarkedEdges(fromIdx, markedEdges)
    const isGroupMove = groupMarked.length > 0 && res.swaps.length > 1
    return {
      ...res,
      move: isGroupMove ? { from: fromIdx, to: toIdx, marked: groupMarked } : res.swaps[0]!,
    }
  }

  // Case 1: Swapping two sibling children of a commutative (+ or ×) verified green expression
  const pFrom = parentIndex(fromIdx)
  const pTo = parentIndex(toIdx)
  if (
    pFrom === pTo &&
    greenEdges.has(fromIdx) &&
    greenEdges.has(toIdx) &&
    isCommutativeMathOp(puzzle.operators?.[pFrom])
  ) {
    const combinedMarked = new Set(markedEdges)
    for (const e of greenSubtreeEdgesBelow(fromIdx, greenEdges)) combinedMarked.add(e)
    for (const e of greenSubtreeEdgesBelow(toIdx, greenEdges)) combinedMarked.add(e)
    const res = computeGroupSwap(arrangement, fromIdx, toIdx, combinedMarked, new Set([0]))
    if (res.ok && preservesVerifiedMathExpressions(puzzle, res.arrangement, verifiedExpressions)) {
      const nextGreen = greenEdgesForVerified(puzzle, res.arrangement, new Set(), verifiedExpressions)
      const nextMarked = new Set<number>()
      for (const e of res.markedEdges) {
        if (!nextGreen.has(e)) nextMarked.add(e)
      }
      const groupMarked = connectedMarkedEdges(fromIdx, combinedMarked)
      const isGroupMove = groupMarked.length > 0 && res.swaps.length > 1
      return {
        ...res,
        markedEdges: nextMarked,
        move: isGroupMove ? { from: fromIdx, to: toIdx, marked: groupMarked } : res.swaps[0]!,
      }
    }
  }

  // Case 2: Moving an unanchored non-root green subtree as a whole unit to another compatible slot
  if (!greenEdges.has(fromIdx) && !greenEdges.has(toIdx)) {
    const combinedMarked = new Set(markedEdges)
    for (const e of greenSubtreeEdgesBelow(fromIdx, greenEdges)) combinedMarked.add(e)
    if (combinedMarked.size > markedEdges.size) {
      const res = computeGroupSwap(arrangement, fromIdx, toIdx, combinedMarked, new Set([0]))
      if (res.ok && preservesVerifiedMathExpressions(puzzle, res.arrangement, verifiedExpressions)) {
        const nextGreen = greenEdgesForVerified(puzzle, res.arrangement, new Set(), verifiedExpressions)
        const nextMarked = new Set<number>()
        for (const e of res.markedEdges) {
          if (!nextGreen.has(e)) nextMarked.add(e)
        }
        const groupMarked = connectedMarkedEdges(fromIdx, combinedMarked)
        const isGroupMove = groupMarked.length > 0 && res.swaps.length > 1
        return {
          ...res,
          markedEdges: nextMarked,
          move: isGroupMove ? { from: fromIdx, to: toIdx, marked: groupMarked } : res.swaps[0]!,
        }
      }
    }
  }

  return { ok: false, reason: 'Verified green links stay locked in place.' }
}

/** Returns slots in a pyramid that have no valid swap target given current green locks. */
export function immovableNodesForPuzzle(
  puzzle: PyralinksPuzzle,
  arrangement: readonly number[],
  greenEdges: ReadonlySet<number>,
  verifiedExpressions: ReadonlySet<number>,
): Set<number> {
  if (puzzle.category !== 'pyrithmeticPlus') {
    return lockedNodesFromEdges(greenEdges)
  }
  const locked = new Set<number>([0])
  const baseLocked = lockedNodesFromEdges(greenEdges)
  for (let idx = 1; idx < 15; idx += 1) {
    if (!baseLocked.has(idx)) continue
    let canMove = false
    for (let dst = 1; dst < 15; dst += 1) {
      if (dst === idx) continue
      const probe = attemptPyralinksSwap(puzzle, arrangement, idx, dst, new Set(), greenEdges, verifiedExpressions)
      if (probe.ok) {
        canMove = true
        break
      }
    }
    if (!canMove) locked.add(idx)
  }
  return locked
}

export type GroupSwapResult =
  | {
      ok: true
      arrangement: number[]
      swaps: [number, number][]
      markedEdges: Set<number>
      movedSlots: number[]
    }
  | { ok: false; reason: string }

/**
 * Moves a tile (and any orange-marked connected group it belongs to) from fromIdx to toIdx,
 * decomposing the resulting permutation into elementary [a, b] swaps for replay.
 */
export function computeGroupSwap(
  arrangement: readonly number[],
  fromIdx: number,
  toIdx: number,
  markedEdges: ReadonlySet<number>,
  lockedNodes: ReadonlySet<number>,
): GroupSwapResult {
  if (fromIdx === toIdx || fromIdx < 1 || fromIdx > 14 || toIdx < 1 || toIdx > 14) {
    return { ok: false, reason: 'Select another unlocked tile to swap.' }
  }
  if (lockedNodes.has(fromIdx) || lockedNodes.has(toIdx)) {
    return { ok: false, reason: 'Verified green links stay locked in place.' }
  }

  const slotMap = new Map<number, number>([[fromIdx, toIdx]])
  const queue = [fromIdx]
  while (queue.length > 0) {
    const cur = queue.shift()!
    const mapped = slotMap.get(cur)!
    if (cur < 7) {
      const [lc, rc] = childIndices(cur)
      if (markedEdges.has(lc) && !slotMap.has(lc)) {
        const nextL = 2 * mapped + 1
        if (nextL < 1 || nextL > 14) return { ok: false, reason: 'Linked group does not fit there.' }
        slotMap.set(lc, nextL)
        queue.push(lc)
      }
      if (markedEdges.has(rc) && !slotMap.has(rc)) {
        const nextR = 2 * mapped + 2
        if (nextR < 1 || nextR > 14) return { ok: false, reason: 'Linked group does not fit there.' }
        slotMap.set(rc, nextR)
        queue.push(rc)
      }
    }
    if (cur > 0 && markedEdges.has(cur)) {
      const par = parentIndex(cur)
      if (!slotMap.has(par)) {
        const nextP = parentIndex(mapped)
        if (nextP < 1 || cur % 2 !== mapped % 2) {
          return { ok: false, reason: 'Linked group does not fit there.' }
        }
        slotMap.set(par, nextP)
        queue.push(par)
      }
    }
  }

  const seenTargets = new Set<number>()
  for (const [src, dst] of slotMap) {
    if (lockedNodes.has(src) || lockedNodes.has(dst)) {
      return { ok: false, reason: 'Linked group would hit a locked tile.' }
    }
    if (seenTargets.has(dst)) {
      return { ok: false, reason: 'Linked group does not fit there.' }
    }
    seenTargets.add(dst)
  }

  const sources = [...slotMap.keys()]
  const targets = [...slotMap.values()]
  const vacated = sources.filter((s) => !seenTargets.has(s))
  const displaced = targets.filter((t) => !slotMap.has(t))
  const finalTarget = new Map<number, number>(slotMap)
  for (let i = 0; i < displaced.length; i += 1) {
    finalTarget.set(displaced[i]!, vacated[i]!)
  }

  const affected = [...finalTarget.keys()]
  const curSlotOfOrigin = new Map<number, number>(affected.map((s) => [s, s]))
  const originAtSlot = new Map<number, number>(affected.map((s) => [s, s]))
  const nextArr = [...arrangement]
  const swaps: [number, number][] = []

  for (const orig of affected) {
    const want = finalTarget.get(orig)!
    const cur = curSlotOfOrigin.get(orig)!
    if (cur === want) continue
    const other = originAtSlot.get(want)!
    ;[nextArr[cur], nextArr[want]] = [nextArr[want]!, nextArr[cur]!]
    swaps.push([cur, want])
    originAtSlot.set(want, orig)
    originAtSlot.set(cur, other)
    curSlotOfOrigin.set(orig, want)
    curSlotOfOrigin.set(other, cur)
  }

  const nextMarked = new Set<number>()
  for (const edgeChild of markedEdges) {
    const edgeParent = parentIndex(edgeChild)
    const pMoved = slotMap.get(edgeParent)
    const cMoved = slotMap.get(edgeChild)
    if (pMoved !== undefined && cMoved !== undefined) {
      nextMarked.add(cMoved)
    } else if (!finalTarget.has(edgeParent) && !finalTarget.has(edgeChild)) {
      nextMarked.add(edgeChild)
    }
  }

  return {
    ok: true,
    arrangement: nextArr,
    swaps,
    markedEdges: nextMarked,
    movedSlots: affected,
  }
}

export type PyralinksShareLinkState = 'first' | 'later' | 'wrong'
export type PyralinksShareCellKind = PyralinksShareLinkState | 'root'

export const PYRALINKS_SHARE_COLORS: Record<PyralinksShareCellKind, { fill: string; border: string }> = {
  first: { fill: '#7c3aed', border: '#a855f7' },
  later: { fill: '#16a34a', border: '#22c55e' },
  wrong: { fill: '#dc2626', border: '#ef4444' },
  root: { fill: '#f97316', border: '#ffa500' },
}

export type PyralinksShareInput = {
  category: PyralinksCategory
  day: string
  solved: boolean
  expert?: boolean | undefined
  guesses: number
  maxGuesses: number
  swaps?: number | undefined
  timeText?: string | undefined
  includeTimeAndSwaps?: boolean | undefined
  linkStates: readonly PyralinksShareLinkState[]
}

export type PyralinksShareCell = {
  kind: PyralinksShareCellKind
  label: string
  fill: string
  border: string
}

export type PyralinksShareSpec = {
  category: PyralinksCategory
  categoryLabel: string
  day: string
  formattedDay: string
  solved: boolean
  expert: boolean
  headerText: string
  metricsText: string
  includeTimeAndSwaps: boolean
  rows: PyralinksShareCell[][]
  counts: Record<PyralinksShareLinkState, number>
  url: string
}

const SHARE_DATE_FORMATTER = new Intl.DateTimeFormat('en-US', {
  timeZone: 'UTC',
  weekday: 'short',
  month: 'numeric',
  day: 'numeric',
  year: 'numeric',
})

/** Formats an ISO YYYY-MM-DD puzzle date into the publisher's compact share date (e.g. Fri, 12/11/2026). */
export function formatPyralinksShareDate(day: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(day)
  if (!match) return day
  const year = Number(match[1])
  const month = Number(match[2])
  const dayNum = Number(match[3])
  const date = new Date(Date.UTC(year, month - 1, dayNum))
  if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== dayNum) {
    return day
  }
  return SHARE_DATE_FORMATTER.format(date)
}

const SHARE_GLYPH: Record<PyralinksShareCellKind, string> = {
  first: '🟪',
  later: '🟩',
  wrong: '🟥',
  root: '▪️',
}

/**
 * Classifies each of the 14 canonical pyramid links (edges 1..14) as solved on the first guess,
 * solved on a later guess, or still wrong when guesses ran out.
 */
export function pyralinksLinkStates(
  guessEdges: readonly (readonly number[])[],
  solved: boolean,
  guesses = guessEdges.length,
  fallbackGreen?: ReadonlySet<number>,
): PyralinksShareLinkState[] {
  const firstGreen = new Set<number>(
    guessEdges.length > 0 ? guessEdges[0]! : solved && guesses === 1 ? Array.from({ length: 14 }, (_, i) => i + 1) : [],
  )
  const finalGreen = new Set<number>(
    solved
      ? Array.from({ length: 14 }, (_, i) => i + 1)
      : guessEdges.length > 0
        ? guessEdges[guessEdges.length - 1]!
        : (fallbackGreen ?? []),
  )
  return Array.from({ length: 14 }, (_, i) => {
    const edge = i + 1
    if (firstGreen.has(edge)) return 'first'
    if (finalGreen.has(edge)) return 'later'
    return 'wrong'
  })
}

/**
 * Classifies each of the 7 Pyrithmetic+ expressions (internal nodes 0..6, each needing both
 * child links green together) as solved on the first guess, a later guess, or still wrong.
 */
export function pyralinksExpressionStates(
  guessEdges: readonly (readonly number[])[],
  solved: boolean,
  guesses = guessEdges.length,
  fallbackGreen?: ReadonlySet<number>,
): PyralinksShareLinkState[] {
  const edges = pyralinksLinkStates(guessEdges, solved, guesses, fallbackGreen)
  return Array.from({ length: 7 }, (_, p) => {
    const [lc, rc] = childIndices(p)
    const left = edges[lc - 1] ?? 'wrong'
    const right = edges[rc - 1] ?? 'wrong'
    if (left === 'first' && right === 'first') return 'first'
    if (left !== 'wrong' && right !== 'wrong') return 'later'
    return 'wrong'
  })
}

/**
 * Classifies each of the 7 canonical Pyrithmetic+ expressions (0..6) directly from per-guess
 * canonical expression indices when available.
 */
export function pyralinksCanonicalExpressionStates(
  guessExpressions: readonly (readonly number[])[],
  solved: boolean,
  guesses = guessExpressions.length,
  fallbackVerified?: ReadonlySet<number>,
): PyralinksShareLinkState[] {
  const all7 = [0, 1, 2, 3, 4, 5, 6]
  const firstExprs = new Set<number>(
    guessExpressions.length > 0 ? guessExpressions[0]! : solved && guesses === 1 ? all7 : [],
  )
  const finalExprs = new Set<number>(
    solved
      ? all7
      : guessExpressions.length > 0
        ? guessExpressions[guessExpressions.length - 1]!
        : (fallbackVerified ?? []),
  )
  return all7.map((expr) => {
    if (firstExprs.has(expr)) return 'first'
    if (finalExprs.has(expr)) return 'later'
    return 'wrong'
  })
}

function describeShareState(kind: PyralinksShareLinkState): string {
  return kind === 'first' ? 'first guess' : kind === 'later' ? 'later guess' : 'wrong'
}

/** Builds the spoiler-free canonical share specification shared by the end card, PNG image, and text export. */
export function buildPyralinksShareSpec(input: PyralinksShareInput): PyralinksShareSpec {
  const categoryLabel = input.category === 'pyraphemes' ? 'Pyraphemes' : 'Pyrithmetic+'
  const shareTitle = categoryLabel.replace('+', ' Plus')
  const formattedDay = formatPyralinksShareDate(input.day)
  const expert = Boolean(input.solved && input.expert)
  const statusMark = input.solved ? '✅' : '❌'
  const expertMark = expert ? ' 🏅' : ''
  const headerText = `${shareTitle} - ${formattedDay} ${statusMark}${expertMark}`
  const includeTimeAndSwaps =
    input.includeTimeAndSwaps !== false && input.timeText !== undefined && input.swaps !== undefined
  const metricsText = includeTimeAndSwaps
    ? `🎯 ${input.guesses} 🔀 ${input.swaps} 🕓 ${input.timeText}`
    : `🎯 ${input.guesses}`

  const counts: Record<PyralinksShareLinkState, number> = { first: 0, later: 0, wrong: 0 }
  let rows: PyralinksShareCell[][]

  if (input.category === 'pyrithmeticPlus') {
    const exprStates: PyralinksShareLinkState[] =
      input.linkStates.length === 7
        ? [...input.linkStates]
        : Array.from({ length: 7 }, (_, p) => {
            const [lc, rc] = childIndices(p)
            const left = input.linkStates[lc - 1] ?? 'wrong'
            const right = input.linkStates[rc - 1] ?? 'wrong'
            if (left === 'first' && right === 'first') return 'first'
            if (left !== 'wrong' && right !== 'wrong') return 'later'
            return 'wrong'
          })
    for (const st of exprStates) counts[st] += 1
    rows = [[0], [1, 2], [3, 4, 5, 6]].map((group) =>
      group.map((expr) => {
        const kind = exprStates[expr] ?? 'wrong'
        const colors = PYRALINKS_SHARE_COLORS[kind]
        return {
          kind,
          label: `Expression ${expr + 1}: ${describeShareState(kind)}`,
          fill: colors.fill,
          border: colors.border,
        }
      }),
    )
  } else {
    const linkStates = Array.from({ length: 14 }, (_, i) => input.linkStates[i] ?? 'wrong')
    for (const st of linkStates) counts[st] += 1
    rows = [
      [{ kind: 'root', label: 'Root link', ...PYRALINKS_SHARE_COLORS.root }],
      ...[
        [1, 2],
        [3, 4, 5, 6],
        [7, 8, 9, 10, 11, 12, 13, 14],
      ].map((group) =>
        group.map((edge) => {
          const kind = linkStates[edge - 1] ?? 'wrong'
          const colors = PYRALINKS_SHARE_COLORS[kind]
          return {
            kind,
            label: `Link ${edge}: ${describeShareState(kind)}`,
            fill: colors.fill,
            border: colors.border,
          }
        }),
      ),
    ]
  }

  return {
    category: input.category,
    categoryLabel,
    day: input.day,
    formattedDay,
    solved: input.solved,
    expert,
    headerText,
    metricsText,
    includeTimeAndSwaps,
    rows,
    counts,
    url: `https://sfjc.dev/games/pyralinks?d=${input.day}`,
  }
}

/** Formats the spoiler-free Pyralinks clipboard share picture (edges for word, expressions for math). */
export function formatPyralinksShare(input: PyralinksShareInput): string {
  const spec = buildPyralinksShareSpec(input)
  if (spec.category === 'pyrithmeticPlus') {
    const rows = [
      `⠀⠀⠀${SHARE_GLYPH[spec.rows[0]![0]!.kind]}`,
      `⠀${SHARE_GLYPH[spec.rows[1]![0]!.kind]}⠀⠀${SHARE_GLYPH[spec.rows[1]![1]!.kind]}`,
      spec.rows[2]!.map((cell) => SHARE_GLYPH[cell.kind]).join(''),
    ]
    return [spec.headerText, spec.metricsText, '', ...rows, '', spec.url].join('\n')
  }
  const rows = [
    `⠀⠀⠀⠀⠀⠀⠀${SHARE_GLYPH.root}`,
    `⠀⠀⠀${SHARE_GLYPH[spec.rows[1]![0]!.kind]}⠀⠀⠀⠀⠀⠀${SHARE_GLYPH[spec.rows[1]![1]!.kind]}`,
    `⠀${spec.rows[2]!.map((cell) => SHARE_GLYPH[cell.kind]).join('⠀⠀')}`,
    spec.rows[3]!.map((cell) => SHARE_GLYPH[cell.kind]).join(''),
  ]
  return [spec.headerText, spec.metricsText, ...rows, '', spec.url].join('\n')
}
