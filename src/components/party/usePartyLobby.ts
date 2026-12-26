'use client'

import { useCallback, useState, useSyncExternalStore } from 'react'
import { useDeviceName } from '@/lib/use-device-name'
import { getDevicePlayer, saveDevicePlayer } from '@/lib/syncIdentity'
import { partyFetch, partyRoomUrl, sessionKeys } from '@/lib/party/constants'
import type { PartyGameKind } from '@/lib/party/types'
import { playSound } from '@/lib/sound'

type SessionPatch = { pin?: string; playerId?: string; hostId?: string | null; playerName?: string; seat?: string }

function fetchError(e: unknown, fallback: string): string {
  if (e instanceof DOMException && e.name === 'AbortError') return 'Request timed out'
  return e instanceof Error ? e.message : fallback
}

/**
 * Shared create/join lobby state + sessionStorage for Quip Clash, Fib It, Enough About You, Orb Night. look names the
 * site whose page the game is open in, if any.
 */
export function usePartyLobby(gameKind: PartyGameKind, onPayload: (data: unknown) => void, look?: string) {
  const keys = sessionKeys(gameKind)

  const [pinInput, setPinInput] = useState('')
  const [nameInput, setNameInput, restoreName] = useDeviceName()
  const [playerId, setPlayerId] = useState<string | null>(null)
  const [hostId, setHostId] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)
  /* Reads the saved session on the client; null on the server and during hydration. */
  const saved = useSyncExternalStore(
    () => () => {},
    () =>
      JSON.stringify(
        [keys.pin, keys.playerId, keys.hostId, keys.playerName].map((k) => sessionStorage.getItem(k) || ''),
      ),
    () => null,
  )
  const clientReady = saved !== null
  const [restored, setRestored] = useState(false)
  if (saved !== null && !restored) {
    setRestored(true)
    const [p, pid, hid, n] = JSON.parse(saved) as string[]
    if (p && pid) {
      setPinInput(p)
      setPlayerId(pid)
      setHostId(hid || null)
      restoreName(n || '')
    }
  }

  const saveSession = useCallback(
    (d: SessionPatch) => {
      if (typeof window === 'undefined') return
      if (d.pin !== undefined) sessionStorage.setItem(keys.pin, d.pin)
      if (d.playerId !== undefined) sessionStorage.setItem(keys.playerId, d.playerId)
      if (d.hostId !== undefined) sessionStorage.setItem(keys.hostId, d.hostId ?? '')
      if (d.seat !== undefined) sessionStorage.setItem(keys.seat, d.seat)
      if (d.playerName !== undefined) {
        sessionStorage.setItem(keys.playerName, d.playerName)
        saveDevicePlayer({ name: d.playerName, group: getDevicePlayer()?.group ?? 'public' })
      }
    },
    [keys.hostId, keys.pin, keys.playerId, keys.playerName, keys.seat],
  )

  const loadOnce = useCallback(
    async (p: string) => {
      setLoading(true)
      setError(null)
      try {
        const res = await partyFetch(partyRoomUrl(p, gameKind))
        const data = await res.json()
        if (!res.ok) throw new Error(data.error || 'Load failed')
        onPayload(data)
      } catch (e) {
        setError(fetchError(e, 'Load failed'))
      } finally {
        setLoading(false)
      }
    },
    [gameKind, onPayload],
  )

  const createRoom = useCallback(async () => {
    if (!nameInput.trim()) {
      setError('Name required')
      return
    }
    setLoading(true)
    setError(null)
    try {
      const res = await partyFetch('/api/party/rooms', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ hostName: nameInput.trim(), gameKind, look }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || 'Create failed')
      setPinInput(data.pin)
      setPlayerId(data.playerId)
      setHostId(data.hostId)
      saveSession({
        pin: data.pin,
        playerId: data.playerId,
        hostId: data.hostId,
        playerName: nameInput.trim(),
        seat: data.seat,
      })
      playSound('bell')
      await loadOnce(data.pin)
    } catch (e) {
      setError(fetchError(e, 'Create failed'))
    } finally {
      setLoading(false)
    }
  }, [gameKind, loadOnce, look, nameInput, saveSession])

  const joinRoom = useCallback(async () => {
    if (!nameInput.trim() || pinInput.length !== 4) {
      setError('Name and 4-digit PIN required')
      return
    }
    setLoading(true)
    setError(null)
    try {
      const res = await partyFetch(`/api/party/rooms/${pinInput}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'join', playerName: nameInput.trim() }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || 'Join failed')
      setPlayerId(data.playerId)
      if (data.hostId) setHostId(data.hostId)
      saveSession({
        pin: pinInput,
        playerId: data.playerId,
        hostId: data.hostId,
        playerName: nameInput.trim(),
        seat: data.seat,
      })
      playSound('chime')
      await loadOnce(pinInput)
    } catch (e) {
      setError(fetchError(e, 'Join failed'))
    } finally {
      setLoading(false)
    }
  }, [loadOnce, nameInput, pinInput, saveSession])

  return {
    pinInput,
    setPinInput,
    nameInput,
    setNameInput,
    playerId,
    setPlayerId,
    hostId,
    setHostId,
    error,
    setError,
    loading,
    clientReady,
    createRoom,
    joinRoom,
    loadOnce,
    saveSession,
  }
}
