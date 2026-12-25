'use client'

import { HereDot, useRoomPresence } from '@/lib/presence'
import { useCallback, useMemo, useState } from 'react'
import { partyFetch, TRANSITION_PHASE } from '@/lib/party/constants'
import { usePartyRoomData } from './usePartyRoomData'
import { usePartyLobby } from './usePartyLobby'
import { usePartyRoomActions } from './usePartyRoomActions'
import PartyLobbyForm from './PartyLobbyForm'
import { usePartySfx } from './usePartySfx'
import { playSound } from '@/lib/sound'

type Player = { player_id: string; name: string; score: number }
type Room = { pin: string; host_id: string | null; phase: string; round_index: number; step_index: number }
type Matchup = {
  id: string
  round_index: number
  sort_order: number
  prompt_text: string
  player_a: string
  player_b: string
}
type Answer = { matchup_id: string; player_id: string; body: string }
type Vote = { matchup_id: string; voter_player_id: string; choice: number }
type FinalAns = { player_id: string; body: string }
type FinalVote = { voter_player_id: string; slot: number; target_player_id: string }

export default function QuiplashGame() {
  const notebookLayout = true

  const [room, setRoom] = useState<Room | null>(null)
  const [players, setPlayers] = useState<Player[]>([])
  const [matchups, setMatchups] = useState<Matchup[]>([])
  const [answers, setAnswers] = useState<Answer[]>([])
  const [, setVotes] = useState<Vote[]>([])
  const [finalPrompt, setFinalPrompt] = useState<{ prompt_text: string } | null>(null)
  const [finalAnswers, setFinalAnswers] = useState<FinalAns[]>([])
  const [, setFinalVotes] = useState<FinalVote[]>([])

  const onPayload = useCallback((data: unknown) => {
    if (!data || typeof data !== 'object') return
    const d = data as {
      room?: Room
      players?: Player[]
      quiplash?: {
        matchups: Matchup[]
        answers: Answer[]
        votes: Vote[]
        finalPrompt: { prompt_text: string } | null
        finalAnswers: FinalAns[]
        finalVotes: FinalVote[]
      }
    }
    if (d.room) setRoom(d.room)
    if (d.players) setPlayers(d.players)
    if (d.quiplash) {
      setMatchups(d.quiplash.matchups ?? [])
      setAnswers(d.quiplash.answers ?? [])
      setVotes(d.quiplash.votes ?? [])
      setFinalPrompt(d.quiplash.finalPrompt ?? null)
      setFinalAnswers(d.quiplash.finalAnswers ?? [])
      setFinalVotes(d.quiplash.finalVotes ?? [])
    }
  }, [])

  const {
    pinInput,
    setPinInput,
    nameInput,
    setNameInput,
    playerId,
    hostId,
    error,
    setError,
    loading,
    clientReady,
    createRoom,
    joinRoom,
    loadOnce,
  } = usePartyLobby('quiplash', onPayload)

  const { startGame, playAgain } = usePartyRoomActions(room?.pin, playerId, loadOnce, setError)

  usePartyRoomData(room?.pin ?? (pinInput.length === 4 ? pinInput : null), 'quiplash', onPayload)
  // Marks the players who have the room open right now.
  const here = useRoomPresence(room && playerId ? `presence:party:${room.pin}` : null, playerId ?? '')

  const postQuiplash = async (body: Record<string, unknown>) => {
    if (!room?.pin || !playerId) return
    const res = await partyFetch(`/api/party/quiplash/${room.pin}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...body, playerId }),
    })
    const data = await res.json()
    if (!res.ok) setError(data.error || 'Action failed')
    await loadOnce(room.pin)
  }

  const isHost = !!room?.host_id && [playerId, hostId].includes(room.host_id)
  const phase = room?.phase ?? 'lobby'

  const myMatchups = useMemo(() => {
    if (!playerId) return []
    const r = phase === 'quiplash_1_answer' ? 1 : phase === 'quiplash_2_answer' ? 2 : 0
    if (!r) return []
    return matchups.filter((m) => m.round_index === r && (m.player_a === playerId || m.player_b === playerId))
  }, [matchups, playerId, phase])

  const currentVoteMatchup = useMemo(() => {
    if (!room || (phase !== 'quiplash_1_vote' && phase !== 'quiplash_2_vote')) return null
    const r = phase === 'quiplash_1_vote' ? 1 : 2
    const list = matchups.filter((m) => m.round_index === r).sort((a, b) => a.sort_order - b.sort_order)
    return list[room.step_index ?? 0] ?? null
  }, [room, phase, matchups])

  const nameOf = (id: string) => players.find((p) => p.player_id === id)?.name ?? id.slice(0, 6)

  const sortedPlayers = useMemo(() => [...players].sort((a, b) => (b.score ?? 0) - (a.score ?? 0)), [players])
  usePartySfx(room?.phase, players.length, sortedPlayers[0]?.player_id === playerId, null)

  const cardStyle = {
    backgroundColor: 'var(--ink-paper)',
    borderColor: 'var(--ink-border)',
    color: 'var(--ink-text)',
  } as const

  return (
    <div className={`mx-auto w-full max-w-6xl px-4 ${notebookLayout ? 'py-4 lg:py-6' : 'py-10'}`}>
      <h1 className="mb-2 font-lora text-2xl font-semibold" style={{ color: 'var(--ink-text)' }}>
        Quip Clash
      </h1>
      <p className="mb-6 text-sm" style={{ color: 'var(--ink-muted)' }}>
        Head-to-head prompts, voting, and a final round — inspired by party prompt games. 3–8 players.
      </p>

      {!room && (
        <div className="grid grid-cols-[minmax(0,1fr)] gap-6 lg:grid-cols-[320px_1fr]">
          <PartyLobbyForm
            variant="labeled"
            createLabel="Create room"
            className=""
            nameInput={nameInput}
            setNameInput={setNameInput}
            pinInput={pinInput}
            setPinInput={setPinInput}
            onCreate={createRoom}
            onJoin={joinRoom}
            loading={loading}
            clientReady={clientReady}
            error={error}
          />
        </div>
      )}

      {room && (
        <div className="grid grid-cols-[minmax(0,1fr)] gap-6 lg:grid-cols-[280px_1fr]">
          <aside className="h-fit rounded-lg border p-4 shadow-sm" style={cardStyle}>
            <div className="text-sm" style={{ color: 'var(--ink-muted)' }}>
              PIN
            </div>
            <div className="mb-2 text-2xl font-bold tracking-widest" data-testid="party-room-pin">
              {room.pin}
            </div>
            <div className="mb-4 text-xs" style={{ color: 'var(--ink-muted)' }}>
              Phase: {phase === TRANSITION_PHASE ? 'updating…' : phase}
            </div>
            <div className="mb-4 max-h-64 space-y-2 overflow-y-auto">
              {sortedPlayers.map((p) => (
                <div
                  key={p.player_id}
                  className="flex justify-between rounded border px-2 py-1 text-sm"
                  style={{ borderColor: 'var(--ink-border)' }}
                >
                  <span>
                    {here.has(p.player_id) && <HereDot name={p.name} />}
                    {p.name}
                    {p.player_id === room.host_id ? ' · host' : ''}
                  </span>
                  <span className="font-mono">{p.score ?? 0}</span>
                </div>
              ))}
            </div>
            {phase === 'lobby' && isHost && (
              <button
                type="button"
                data-hotkey="Enter"
                onClick={startGame}
                disabled={players.length < 3 || loading}
                className="mb-2 w-full rounded py-2 text-white disabled:opacity-50"
                style={{ backgroundColor: 'var(--ink-accent)' }}
              >
                Start (need ≥3)
              </button>
            )}
            {(phase === 'quiplash_1_scores' || phase === 'quiplash_2_scores' || phase === 'quiplash_final_scores') &&
              isHost && (
                <button
                  type="button"
                  data-hotkey="Enter"
                  onClick={() => postQuiplash({ action: 'advanceScoreboard' })}
                  className="mb-2 w-full rounded py-2 text-white"
                  style={{ backgroundColor: 'var(--ink-accent)' }}
                >
                  Continue
                </button>
              )}
            {(phase === 'finished' || phase === TRANSITION_PHASE) && isHost && (
              <button
                type="button"
                data-hotkey="Enter"
                onClick={() => void playAgain()}
                className="w-full rounded py-2 text-white"
                style={{ backgroundColor: 'var(--ink-accent)' }}
              >
                Play again
              </button>
            )}
          </aside>

          <main className="space-y-4 rounded-lg border p-4 shadow-sm" style={cardStyle}>
            {error && (
              <div className="text-sm text-red-600" data-testid="party-error">
                {error}
              </div>
            )}

            {(phase === 'quiplash_1_answer' || phase === 'quiplash_2_answer') && playerId && (
              <div className="space-y-4">
                <h2 className="font-semibold">Your prompts</h2>
                {myMatchups.map((m) => {
                  const done = answers.some((a) => a.matchup_id === m.id && a.player_id === playerId)
                  return (
                    <div
                      key={m.id}
                      className="space-y-2 rounded border p-3"
                      style={{ borderColor: 'var(--ink-border)' }}
                    >
                      <p className="text-sm">{m.prompt_text}</p>
                      <p className="text-xs" style={{ color: 'var(--ink-muted)' }}>
                        vs {nameOf(m.player_a === playerId ? m.player_b : m.player_a)}
                      </p>
                      {!done ? (
                        <AnswerForm
                          onSubmit={(body) => postQuiplash({ action: 'submitAnswer', matchupId: m.id, body })}
                        />
                      ) : (
                        <span className="text-xs text-green-700">Submitted</span>
                      )}
                    </div>
                  )
                })}
              </div>
            )}

            {(phase === 'quiplash_1_vote' || phase === 'quiplash_2_vote') && currentVoteMatchup && playerId && (
              <div className="space-y-3">
                <h2 className="font-semibold">Vote</h2>
                <p className="text-sm">{currentVoteMatchup.prompt_text}</p>
                {currentVoteMatchup.player_a === playerId || currentVoteMatchup.player_b === playerId ? (
                  <p className="text-sm" style={{ color: 'var(--ink-muted)' }}>
                    You are in this matchup — wait for votes.
                  </p>
                ) : (
                  <div className="flex flex-col gap-2">
                    {([0, 1] as const).map((idx) => {
                      const pid = idx === 0 ? currentVoteMatchup.player_a : currentVoteMatchup.player_b
                      const ans = answers.find((a) => a.matchup_id === currentVoteMatchup.id && a.player_id === pid)
                      return (
                        <button
                          key={idx}
                          type="button"
                          className="w-full rounded border px-4 py-2 text-left"
                          style={{ borderColor: 'var(--ink-accent)' }}
                          data-hotkey={String(idx + 1)}
                          onClick={() => {
                            playSound('tap')
                            void postQuiplash({ action: 'submitVote', choice: idx })
                          }}
                        >
                          <span className="block text-xs" style={{ color: 'var(--ink-muted)' }}>
                            {nameOf(pid)}
                          </span>
                          {ans?.body ?? '…'}
                        </button>
                      )
                    })}
                  </div>
                )}
              </div>
            )}

            {(phase === 'quiplash_1_scores' || phase === 'quiplash_2_scores') && (
              <p className="text-sm" style={{ color: 'var(--ink-muted)' }}>
                Round scores — host presses Continue.
              </p>
            )}

            {phase === 'quiplash_final_answer' && finalPrompt && playerId && (
              <div className="space-y-2">
                <h2 className="font-semibold">Final round</h2>
                <p>{finalPrompt.prompt_text}</p>
                {finalAnswers.some((a) => a.player_id === playerId) ? (
                  <span className="text-sm text-green-700">Submitted</span>
                ) : (
                  <AnswerForm onSubmit={(body) => postQuiplash({ action: 'submitFinalAnswer', body })} />
                )}
              </div>
            )}

            {phase === 'quiplash_final_vote' && playerId && finalAnswers.length > 0 && (
              <div className="space-y-3">
                <h2 className="font-semibold">Cast 3 votes</h2>
                <p className="text-xs" style={{ color: 'var(--ink-muted)' }}>
                  Pick a player per slot (can repeat).
                </p>
                {[1, 2, 3].map((slot) => (
                  <div key={slot} className="flex flex-wrap items-center gap-1">
                    <span className="w-16 text-sm">Slot {slot}</span>
                    {finalAnswers.map((a) => (
                      <button
                        key={`${slot}-${a.player_id}`}
                        type="button"
                        className="rounded border px-2 py-1 text-xs"
                        style={{ borderColor: 'var(--ink-border)' }}
                        onClick={() => {
                          playSound('tap')
                          void postQuiplash({ action: 'submitFinalVote', slot, targetPlayerId: a.player_id })
                        }}
                      >
                        {nameOf(a.player_id)}
                      </button>
                    ))}
                  </div>
                ))}
              </div>
            )}

            {phase === 'quiplash_final_scores' && <p className="text-sm">Final standings — host Continue to finish.</p>}

            {phase === 'finished' && <p className="font-semibold">Game over — thanks for playing.</p>}
          </main>
        </div>
      )}
    </div>
  )
}

function AnswerForm({ onSubmit }: { onSubmit: (body: string) => void }) {
  const [v, setV] = useState('')
  return (
    <form
      className="flex flex-wrap gap-2"
      onSubmit={(e) => {
        e.preventDefault()
        if (!v.trim()) return
        playSound('place')
        onSubmit(v.trim())
        setV('')
      }}
    >
      <input
        value={v}
        onChange={(e) => setV(e.target.value)}
        maxLength={280}
        className="min-w-[200px] flex-1 rounded border px-2 py-1 text-sm"
        style={{ borderColor: 'var(--ink-border)', backgroundColor: 'var(--ink-bg)', color: 'var(--ink-text)' }}
        placeholder="Your answer"
      />
      <button
        type="submit"
        className="rounded px-3 py-1 text-sm text-white"
        style={{ backgroundColor: 'var(--ink-accent)' }}
      >
        Submit
      </button>
    </form>
  )
}
