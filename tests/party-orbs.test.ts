/** Checks Orb Night's judging and that every puzzle set can be played as written. */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { ORB_SETS, setsFor } from '../src/lib/party/orb-sets'
import { EMPTY_RUN, judgeOrb, ORB_ROUNDS, orbGoals, orbsOf, orbView, runOver, type OrbRun } from '../src/lib/party/orbs'

const puzzles = ORB_SETS.flatMap((s) => s.puzzles)
const byTitle = (title: string) => puzzles.find((p) => p.title === title)!

test('every set has 4 colors, reachable goals and answers that judge as right for their own item only', () => {
  for (const set of ORB_SETS) {
    assert.equal(set.puzzles.length, ORB_ROUNDS)
    assert.equal(new Set(set.puzzles.map((p) => p.color)).size, ORB_ROUNDS)
  }
  for (const p of puzzles) {
    assert.ok(orbGoals(p)[2]! <= p.items.length, p.title)
    if (p.kind === 'match') assert.equal(new Set(p.items.map((i) => i.answer)).size, p.items.length, p.title)
    let run: OrbRun = EMPTY_RUN
    p.items.forEach(({ answer, alts }, item) => {
      for (const guess of p.kind === 'match' || p.kind === 'sort' ? [answer] : [answer, ...(alts ?? [])]) {
        const { verdict, run: one } = judgeOrb(p, EMPTY_RUN, { item, guess })
        assert.equal(verdict, 'right', `${p.title}: ${guess}`)
        assert.deepEqual(one.found, [item], `${p.title}: ${guess}`)
      }
      run = judgeOrb(p, run, { item, guess: answer }).run
    })
    assert.equal(orbsOf(p, run), 3, p.title)
    assert.ok(runOver(p, run))
  }
})

test('only a Sibbos room gets the family set, and a failed read never swaps it for another', async () => {
  const real = globalThis.fetch
  const down = async () => new Response('', { status: 404 })
  globalThis.fetch = down
  await assert.rejects(setsFor({ site: 'sibbos' }))
  globalThis.fetch = async () => Response.json([{ name: 'Family', puzzles: [] }])
  assert.equal((await setsFor({})).length, ORB_SETS.length)
  assert.equal((await setsFor({ site: 'sibbos' })).at(-1)!.name, 'Family')
  globalThis.fetch = down
  assert.equal((await setsFor({ site: 'sibbos' })).at(-1)!.name, 'Family')
  globalThis.fetch = real
})

test('3 misses end a puzzle and keep its orbs, and a repeated guess is free', () => {
  const p = byTitle('Hidden Roots')
  let run: OrbRun = EMPTY_RUN
  for (const item of [0, 1, 2]) run = judgeOrb(p, run, { item, guess: p.items[item]!.answer }).run
  run = judgeOrb(p, run, { item: 3, guess: 'ski' }).run
  assert.equal(judgeOrb(p, run, { item: 3, guess: ' SKI ' }).verdict, 'repeat')
  for (const guess of ['luge', 'sled']) run = judgeOrb(p, run, { item: 3, guess }).run
  assert.ok(runOver(p, run))
  assert.equal(judgeOrb(p, run, { item: 3, guess: 'slalom' }).verdict, 'over')
  assert.equal(orbsOf(p, run), 1)
})

test('typos pass, short words must be exact, and a list never costs a heart', () => {
  const roots = byTitle('Hidden Roots')
  assert.equal(judgeOrb(roots, EMPTY_RUN, { item: 7, guess: 'ardvark' }).verdict, 'right')
  assert.equal(judgeOrb(byTitle('There and Back'), EMPTY_RUN, { item: 1, guess: 'post' }).verdict, 'wrong')
  const list = byTitle('South America')
  let run: OrbRun = EMPTY_RUN
  for (const guess of ['Spain', 'Mexico', 'Cuba', 'Belize']) run = judgeOrb(list, run, { item: 0, guess }).run
  assert.deepEqual(run, EMPTY_RUN)
  run = judgeOrb(list, run, { item: 0, guess: 'columbia' }).run
  assert.equal(judgeOrb(list, run, { item: 0, guess: 'Colombia' }).verdict, 'repeat')
  assert.equal(
    judgeOrb(byTitle('Germany’s Neighbors'), EMPTY_RUN, { item: 0, guess: 'the netherlands' }).verdict,
    'right',
  )
})

test('the view sent during a round holds no answers', () => {
  for (const p of puzzles) {
    const view = JSON.stringify(orbView(p))
    if (p.kind === 'type' || p.kind === 'list')
      for (const { answer } of p.items) assert.ok(!view.includes(`"${answer}"`), `${p.title}: ${answer}`)
  }
})
