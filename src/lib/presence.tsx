'use client'

/**
 * Live presence for the shared games: who else has the same puzzle or room open right now, what each one is doing,
 * and short notes between them. It rides on Supabase Realtime presence and broadcast, so nothing is stored.
 */

import { useCallback, useEffect, useRef, useState } from 'react'
import { supabase } from '@/lib/supabase'

/** Another open browser on the same puzzle. `key` is 1 browser tab, so a person with 2 tabs shows once per name. */
export type Peer<T> = T & { key: string; name: string }

const COLORS = ['#c2410c', '#0f766e', '#7c3aed', '#be185d', '#1d4ed8', '#4d7c0f']
/** A player who has not moved or typed for this long steps out of view until they do. */
const IDLE_MS = 60_000
/** Channels still leaving, by topic. Realtime hands back a leaving channel for its topic, so a rejoin waits. */
const leaving = new Map<string, Promise<unknown>>()

/**
 * Returns a steady colour for a player's name, so the same person keeps 1 colour across puzzles and visits.
 */
export function peerColor(name: string): string {
  let h = 0
  for (const c of name) h = (h * 31 + c.charCodeAt(0)) >>> 0
  return COLORS[h % COLORS.length]!
}

/**
 * Returns this browser's presence id, which its tabs share, so a player never sees their own other tab as someone
 * else.
 */
function browserId(): string {
  try {
    const saved = localStorage.getItem('presence:browser') ?? crypto.randomUUID()
    localStorage.setItem('presence:browser', saved)
    return saved
  } catch {
    return crypto.randomUUID()
  }
}

type Meta = { name: string; browser: string }

/**
 * Joins the presence channel `topic` as `me` and keeps `state` published while it changes. Returns the other
 * browsers there, and `note`, which sends a short message to them. `onNote` receives the notes they send. A null
 * topic stays offline. A tab steps out while hidden, and after a minute with no key or tap unless `me.idle` is false.
 * `me.perTab` counts this browser's other tabs as other players, for rooms where each tab joins as its own player.
 */
export function usePresence<T extends object, N extends object = never>(
  topic: string | null,
  me: { key: string; name: string; perTab?: boolean; idle?: boolean },
  state: T,
  onNote?: (note: N & { name: string }) => void,
): { peers: Peer<T>[]; note: (note: N) => void } {
  const [peers, setPeers] = useState<Peer<T>[]>([])
  const channel = useRef<ReturnType<typeof supabase.channel> | null>(null)
  const ready = useRef(false)
  const away = useRef(false)
  const handler = useRef(onNote)
  const mine = JSON.stringify({ ...state, name: me.name })
  const latest = useRef(mine)
  useEffect(() => {
    handler.current = onNote
    latest.current = mine
  })
  const [browser] = useState(browserId)
  const perTab = !!me.perTab
  const idle = me.idle !== false

  useEffect(() => {
    if (!topic) return
    let gone = false
    let timer: ReturnType<typeof setTimeout> | undefined
    const send = () => void channel.current?.track({ ...JSON.parse(latest.current), browser })
    const live = () => ready.current && !document.hidden && !away.current
    // Any key or tap brings an idle player back and restarts their minute.
    const onActive = () => {
      clearTimeout(timer)
      if (idle)
        timer = setTimeout(() => {
          away.current = true
          if (ready.current) void channel.current?.untrack()
        }, IDLE_MS)
      if (!away.current) return
      away.current = false
      if (live()) send()
    }
    // A hidden or closing tab steps out at once, so "here now" never lingers until the connection times out.
    const onVisible = () => {
      if (!ready.current) return
      if (document.hidden) void channel.current?.untrack()
      else {
        away.current = false
        onActive()
        send()
      }
    }
    const onLeave = () => void channel.current?.untrack()
    void (leaving.get(topic) ?? Promise.resolve()).then(() => {
      if (gone) return
      const ch = supabase.channel(topic, { config: { presence: { key: me.key } } })
      channel.current = ch
      ch.on('presence', { event: 'sync' }, () => {
        const state = ch.presenceState() as Record<string, (Peer<T> & Meta)[]>
        setPeers(
          Object.entries(state).flatMap(([key, metas]) => {
            // A key's newest entry is its current state.
            const meta = metas.at(-1)
            return key === me.key || !meta || (!perTab && meta.browser === browser) ? [] : [{ ...meta, key }]
          }),
        )
      })
        .on('broadcast', { event: 'note' }, ({ payload }) => handler.current?.(payload as N & { name: string }))
        .subscribe((status) => {
          ready.current = status === 'SUBSCRIBED'
          if (live()) send()
        })
    })
    onActive()
    document.addEventListener('visibilitychange', onVisible)
    window.addEventListener('pagehide', onLeave)
    window.addEventListener('keydown', onActive)
    window.addEventListener('pointerdown', onActive)
    return () => {
      gone = true
      clearTimeout(timer)
      document.removeEventListener('visibilitychange', onVisible)
      window.removeEventListener('pagehide', onLeave)
      window.removeEventListener('keydown', onActive)
      window.removeEventListener('pointerdown', onActive)
      ready.current = false
      away.current = false
      setPeers([])
      const ch = channel.current
      channel.current = null
      if (!ch) return
      const done = supabase.removeChannel(ch)
      leaving.set(topic, done)
      void done.finally(() => {
        if (leaving.get(topic) === done) leaving.delete(topic)
      })
    }
  }, [topic, me.key, browser, perTab, idle])

  // Publishes a change shortly after it settles, so moving quickly across a grid sends 1 update, not 1 per square.
  useEffect(() => {
    const timer = setTimeout(() => {
      if (ready.current && !document.hidden && !away.current)
        void channel.current?.track({ ...JSON.parse(mine), browser })
    }, 120)
    return () => clearTimeout(timer)
  }, [mine, browser])

  const name = me.name
  const note = useCallback(
    (payload: N) => {
      if (ready.current) void channel.current?.send({ type: 'broadcast', event: 'note', payload: { ...payload, name } })
    },
    [name],
  )
  return { peers, note }
}

/**
 * Lists who else has a game room open right now, by the id each player uses in that room. Rooms with their own
 * player lists mark those players with it. A player waiting on a turn or watching a reveal stays marked.
 */
export function useRoomPresence(topic: string | null, id: string): Set<string> {
  const { peers } = usePresence(topic, { key: id, name: '', perTab: true, idle: false }, {})
  return new Set(peers.map((peer) => peer.key))
}

/** Marks a player who has the game open right now, with a dot in their colour. */
export function HereDot({ name }: { name: string }) {
  return (
    <span
      title={`${name} is here now`}
      aria-label="here now"
      className="mr-1 inline-block size-1.5 shrink-0 rounded-full align-middle"
      style={{ background: peerColor(name) }}
    />
  )
}
