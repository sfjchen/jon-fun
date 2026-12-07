/** Checks the sound engine against a fake AudioContext: lazy creation, safe envelopes, voice cap, toggle. */

import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createEngine, type Cue } from '../src/lib/sound'

/** Builds a fake AudioContext that records ramp targets and started/stopped sources. */
function fake() {
  const log = { ramps: [] as number[], started: 0, stopped: 0, resumed: 0, created: 0, buffers: 0 }
  const param = () => ({
    value: 0,
    setValueAtTime() {},
    linearRampToValueAtTime() {},
    exponentialRampToValueAtTime(v: number) { log.ramps.push(v) },
  })
  const node = () => ({ connect() {}, disconnect() {}, gain: param(), frequency: param(), Q: param(),
    threshold: param(), knee: param(), ratio: param(), attack: param(), release: param(), type: '',
    buffer: null as unknown, onended: null as unknown,
    start() { log.started++ }, stop() { log.stopped++ } })
  const ctx = {
    currentTime: 0, state: 'suspended', sampleRate: 8000, destination: {},
    resume() { log.resumed++; return Promise.resolve() },
    createGain: node, createOscillator: node, createBiquadFilter: node, createBufferSource: node,
    createDynamicsCompressor: node,
    createBuffer: () => { log.buffers++; return { getChannelData: () => new Float32Array(12000) } },
  }
  return { ctx, log, make: () => { log.created++; return ctx as never } }
}

const CUES: Cue[] = ['tap', 'place', 'flip', 'type', 'erase', 'undo', 'correct', 'wrong', 'found', 'combo',
  'win', 'lose', 'tick', 'deal', 'chip', 'pop', 'scratch', 'bell', 'firework', 'whoosh', 'chime']

test('no context before first play, then every cue schedules sounds with positive ramp targets', () => {
  const f = fake()
  const e = createEngine(f.make)
  assert.equal(f.log.created, 0)
  CUES.forEach((c, i) => { f.ctx.currentTime = i; e.play(c) })
  assert.equal(f.log.created, 1)
  assert.ok(f.log.started > CUES.length)
  assert.ok(f.log.ramps.every(r => r > 0))
  assert.equal(f.log.buffers, 1)
  assert.ok(f.log.resumed > 0)
})

test('off makes play silent and creates nothing; same cue is rate limited', () => {
  const f = fake()
  const e = createEngine(f.make)
  e.setOn(false)
  e.play('tap')
  assert.equal(f.log.created, 0)
  e.setOn(true)
  e.play('tap')
  const n = f.log.started
  e.play('tap')
  assert.equal(f.log.started, n)
})

test('voice cap steals the oldest voice', () => {
  const f = fake()
  const e = createEngine(f.make)
  CUES.forEach((c, i) => { f.ctx.currentTime = i; e.play(c) })
  assert.ok(f.log.stopped > 0)
})

test('volume clamps to 0-1', () => {
  const e = createEngine(() => null)
  e.setVol(3)
  assert.equal(e.getVol(), 1)
  e.setVol(-1)
  assert.equal(e.getVol(), 0)
})
