'use client'

/**
 * Live presence for the collaborative puzzles: who else has the same puzzle open right now, what each one is doing,
 * and short notes between them. It rides on Supabase Realtime presence and broadcast, so nothing is stored.
 */

import { useCallback, useEffect, useRef, useState } from 'react'
import { supabase } from '@/lib/supabase'

/** Another open browser on the same puzzle. `key` is 1 browser tab, so a person with 2 tabs shows once per name. */
export type Peer<T> = T & { key: string; name: string }

const COLORS = ['#c2410c', '#0f766e', '#7c3aed', '#be185d', '#1d4ed8', '#4d7c0f']

/**
 * Returns a steady colour for a player's name, so the same person keeps 1 colour across puzzles and visits.
 */
export function peerColor(name: string): string {
  let h = 0
  for (const c of name) h = (h * 31 + c.charCodeAt(0)) >>> 0
  return COLORS[h % COLORS.length]!
}

/**
 * Joins the presence channel `topic` as `me` and keeps `state` published while it changes. Returns the other
 * browsers there and `note`, which sends a short message to them. `onNote` receives the notes they send. A null
 * topic stays offline.
 */
export function usePresence<T extends object, N extends object = never>(
  topic: string | null,
  me: { key: string; name: string },
  state: T,
  onNote?: (note: N & { name: string }) => void,
): { peers: Peer<T>[]; note: (note: N) => void } {
  const [peers, setPeers] = useState<Peer<T>[]>([])
  const channel = useRef<ReturnType<typeof supabase.channel> | null>(null)
  const ready = useRef(false)
  const handler = useRef(onNote)
  const mine = JSON.stringify({ ...state, name: me.name })
  const latest = useRef(mine)
  useEffect(() => {
    handler.current = onNote
    latest.current = mine
  })

  useEffect(() => {
    if (!topic) return
    const ch = supabase.channel(topic, { config: { presence: { key: me.key } } })
    channel.current = ch
    ch.on('presence', { event: 'sync' }, () => {
      const all = ch.presenceState() as Record<string, Peer<T>[]>
      // A key's newest entry is its current state.
      setPeers(
        Object.entries(all)
          .filter(([key, metas]) => key !== me.key && metas.length)
          .map(([key, metas]) => ({ ...metas.at(-1)!, key })),
      )
    })
      .on('broadcast', { event: 'note' }, ({ payload }) => handler.current?.(payload as N & { name: string }))
      .subscribe((status) => {
        ready.current = status === 'SUBSCRIBED'
        if (ready.current) void ch.track(JSON.parse(latest.current))
      })
    // A hidden or closing tab steps out at once, so "here now" never lingers until the connection times out.
    const onVisible = () => {
      if (!ready.current) return
      if (document.hidden) void ch.untrack()
      else void ch.track(JSON.parse(latest.current))
    }
    const onLeave = () => void ch.untrack()
    document.addEventListener('visibilitychange', onVisible)
    window.addEventListener('pagehide', onLeave)
    return () => {
      document.removeEventListener('visibilitychange', onVisible)
      window.removeEventListener('pagehide', onLeave)
      ready.current = false
      channel.current = null
      setPeers([])
      void supabase.removeChannel(ch)
    }
  }, [topic, me.key])

  // Publishes a change shortly after it settles, so moving quickly across a grid sends 1 update, not 1 per square.
  useEffect(() => {
    const timer = setTimeout(() => {
      if (ready.current && !document.hidden) void channel.current?.track(JSON.parse(mine))
    }, 120)
    return () => clearTimeout(timer)
  }, [mine])

  const name = me.name
  const note = useCallback(
    (payload: N) => {
      if (ready.current) void channel.current?.send({ type: 'broadcast', event: 'note', payload: { ...payload, name } })
    },
    [name],
  )
  return { peers, note }
}
