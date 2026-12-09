/**
 * Core game logic, deterministic shuffling, and replay verification for Pyralinks
 * (both Pyraphemes word pyramids and PyrithmeticPlus math pyramids).
 */

export type PyralinksCategory = 'pyraphemes' | 'pyrithmeticPlus'
export type PyralinksOp = '+' | '-' | '×' | '÷' | '*'

export const PYRALINKS_DEFAULT_MAX_GUESSES = 4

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

/** Returns the guess budget for a Pyralinks puzzle (defaults to 4 when unspecified). */
export function pyralinksMaxGuesses(puzzle: Pick<PyralinksPuzzle, 'maxGuesses'>): number {
  return typeof puzzle.maxGuesses === 'number' && puzzle.maxGuesses >= 1
    ? puzzle.maxGuesses
    : PYRALINKS_DEFAULT_MAX_GUESSES
}

export type PyralinksGuessSummary = {
  green: number
  broken: number
  solved: boolean
  edges: ('green' | 'broken')[]
}

export type PyralinksMoves = {
  swaps: [number, number][]
  guesses: number[]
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

/** Replays a sequence of [a, b] swaps from the seeded initial arrangement. */
export function replayPyralinks(
  puzzle: PyralinksPuzzle,
  swaps: readonly [number, number][],
): { arrangement: number[]; solved: boolean; moves: number } {
  const arrangement = seededShuffleIndices(puzzle.day)
  let moves = 0
  for (const [a, b] of swaps) {
    if (!Number.isInteger(a) || !Number.isInteger(b) || a < 1 || a > 14 || b < 1 || b > 14 || a === b) {
      throw new Error(`Invalid Pyralinks swap [${a}, ${b}]`)
    }
    ;[arrangement[a], arrangement[b]] = [arrangement[b]!, arrangement[a]!]
    moves += 1
  }
  return {
    arrangement,
    solved: isPyralinksSolved(puzzle, arrangement),
    moves,
  }
}

export type PyralinksAttemptReplay = {
  arrangement: number[]
  solved: boolean
  exhausted: boolean
  moves: number
  guessesUsed: number
  maxGuesses: number
  guessHistory: PyralinksGuessSummary[]
  greenEdges: Set<number>
  brokenEdges: Set<number>
}

/**
 * Replays a full Pyralinks attempt with swap sequence and guess checkpoints,
 * enforcing locked green links and the puzzle's guess budget.
 */
export function replayPyralinksAttempt(
  puzzle: PyralinksPuzzle,
  moves: PyralinksMoves,
  options?: { allowTrailingSwaps?: boolean },
): PyralinksAttemptReplay | string {
  const maxGuesses = pyralinksMaxGuesses(puzzle)
  const allowTrailingSwaps = options?.allowTrailingSwaps ?? false
  const { swaps, guesses } = moves
  if (!Array.isArray(guesses) || guesses.length === 0) {
    return 'At least 1 submitted guess is required'
  }
  if (guesses.length > maxGuesses) {
    return `Exceeded guess limit (${maxGuesses})`
  }

  const arrangement = seededShuffleIndices(puzzle.day)
  const lockedEdges = new Set<number>()
  let brokenEdges = new Set<number>()
  const guessHistory: PyralinksGuessSummary[] = []
  let cursor = 0
  let solved = false

  for (let g = 0; g < guesses.length; g += 1) {
    const checkpoint = guesses[g]!
    if (!Number.isInteger(checkpoint) || checkpoint < cursor || checkpoint > swaps.length) {
      return `Invalid guess swap checkpoint at guess ${g + 1}`
    }
    const lockedNodes = lockedNodesFromEdges(lockedEdges)
    for (let s = cursor; s < checkpoint; s += 1) {
      const [a, b] = swaps[s]!
      if (!Number.isInteger(a) || !Number.isInteger(b) || a < 1 || a > 14 || b < 1 || b > 14 || a === b) {
        return `Invalid Pyralinks swap [${a}, ${b}]`
      }
      if (lockedNodes.has(a) || lockedNodes.has(b)) {
        return `Swap [${a}, ${b}] touches a locked green link`
      }
      ;[arrangement[a], arrangement[b]] = [arrangement[b]!, arrangement[a]!]
    }
    cursor = checkpoint

    const evalRes = evaluatePyralinksGuess(puzzle, arrangement)
    for (const c of evalRes.greenEdges) lockedEdges.add(c)

    const edges: ('green' | 'broken')[] = []
    for (let c = 1; c < 15; c += 1) {
      edges.push(lockedEdges.has(c) ? 'green' : 'broken')
    }
    const green = lockedEdges.size
    const broken = 14 - green
    guessHistory.push({ green, broken, solved: evalRes.solved, edges })

    if (evalRes.solved) {
      if (g !== guesses.length - 1 || (!allowTrailingSwaps && cursor !== swaps.length)) {
        return 'Cannot continue after solving the pyramid'
      }
      brokenEdges = new Set()
      solved = true
      break
    }

    const nextBroken = new Set<number>()
    for (let c = 1; c < 15; c += 1) {
      if (!lockedEdges.has(c)) nextBroken.add(c)
    }
    brokenEdges = nextBroken
  }

  if (allowTrailingSwaps && !solved && cursor < swaps.length) {
    const lockedNodes = lockedNodesFromEdges(lockedEdges)
    for (let s = cursor; s < swaps.length; s += 1) {
      const [a, b] = swaps[s]!
      if (!Number.isInteger(a) || !Number.isInteger(b) || a < 1 || a > 14 || b < 1 || b > 14 || a === b) {
        return `Invalid Pyralinks swap [${a}, ${b}]`
      }
      if (lockedNodes.has(a) || lockedNodes.has(b)) {
        return `Swap [${a}, ${b}] touches a locked green link`
      }
      ;[arrangement[a], arrangement[b]] = [arrangement[b]!, arrangement[a]!]
    }
    cursor = swaps.length
  }

  if (!allowTrailingSwaps && cursor !== swaps.length) {
    return 'Swaps recorded after the final guess'
  }

  const guessesUsed = guessHistory.length
  const exhausted = !solved && guessesUsed >= maxGuesses

  return {
    arrangement,
    solved,
    exhausted,
    moves: swaps.length,
    guessesUsed,
    maxGuesses,
    guessHistory,
    greenEdges: lockedEdges,
    brokenEdges,
  }
}

function formatClock(seconds: number): string {
  const s = Math.max(0, Math.round(seconds))
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
}

/** Formats a spoiler-free, color-coded Pyralinks share summary with optional swaps and solve time. */
export function pyralinksShareText(opts: {
  category: PyralinksCategory
  day: string
  guessesUsed: number
  maxGuesses: number
  failed: boolean
  swapsCount: number
  seconds: number
  guessHistory: readonly Pick<PyralinksGuessSummary, 'green' | 'edges'>[]
  includeDetails?: boolean
}): string {
  const label = opts.category === 'pyraphemes' ? 'Pyraphemes' : 'Pyrithmetic+'
  const includeDetails = opts.includeDetails ?? true
  const headerStats = includeDetails
    ? `Guesses: ${opts.failed ? 'X' : opts.guessesUsed}/${opts.maxGuesses} · Swaps: ${opts.swapsCount} · Time: ${formatClock(opts.seconds)}`
    : `Guesses: ${opts.failed ? 'X' : opts.guessesUsed}/${opts.maxGuesses}`
  const historyLines = opts.guessHistory.map((g, idx) => {
    const blocks =
      g.edges && g.edges.length === 14
        ? g.edges.map((e) => (e === 'green' ? '🟩' : '🟥')).join('')
        : '🟩'.repeat(g.green) + '🟥'.repeat(Math.max(0, 14 - g.green))
    return `G${idx + 1}: ${blocks} (${g.green}/14)`
  })
  return [
    `Pyralinks (${label}) ${opts.day}`,
    headerStats,
    ...historyLines,
    `https://sfjc.dev/games/pyralinks?d=${opts.day}`,
  ].join('\n')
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

/** Evaluates all 14 parent-child edges (keyed by childIdx 1..14) for an explicit guess. */
export function evaluatePyralinksGuess(
  puzzle: PyralinksPuzzle,
  arrangement: readonly number[],
): { greenEdges: Set<number>; brokenEdges: Set<number>; solved: boolean } {
  const greenEdges = new Set<number>()
  const brokenEdges = new Set<number>()
  const fullSolved = isPyralinksSolved(puzzle, arrangement)
  if (fullSolved) {
    for (let c = 1; c < 15; c += 1) greenEdges.add(c)
    return { greenEdges, brokenEdges, solved: true }
  }
  for (let c = 1; c < 15; c += 1) {
    const p = parentIndex(c)
    const isCorrect = slotMatchesCanonical(puzzle, arrangement, p) && slotMatchesCanonical(puzzle, arrangement, c)
    if (isCorrect) greenEdges.add(c)
    else brokenEdges.add(c)
  }
  return { greenEdges, brokenEdges, solved: false }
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
