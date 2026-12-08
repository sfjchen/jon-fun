/**
 * Core game logic, deterministic shuffling, and replay verification for Pyralinks
 * (both Pyraphemes word pyramids and PyrithmeticPlus math pyramids).
 */

export type PyralinksCategory = 'pyraphemes' | 'pyrithmeticPlus'
export type PyralinksOp = '+' | '-' | '×' | '÷' | '*'

export type PyralinksNode = {
  text: string
  clue?: string | undefined
}

export type PyralinksPuzzle = {
  day: string
  category: PyralinksCategory
  nodes: PyralinksNode[]
  operators?: PyralinksOp[] | undefined
}

export const PYRALINKS_ROWS: readonly (readonly number[])[] = [
  [0],
  [1, 2],
  [3, 4, 5, 6],
  [7, 8, 9, 10, 11, 12, 13, 14],
]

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
      arrangement[parentIdx] === parentIdx &&
      arrangement[leftIdx] === leftIdx &&
      arrangement[rightIdx] === rightIdx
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
    if (
      !Number.isInteger(a) ||
      !Number.isInteger(b) ||
      a < 1 ||
      a > 14 ||
      b < 1 ||
      b > 14 ||
      a === b
    ) {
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
