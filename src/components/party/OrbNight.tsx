'use client'

/**
 * Orb Night: group trivia in the Daily Orbs format. Everyone joins by PIN on their own phone and solves the same
 * puzzle at once, and ?tv=PIN is a shared screen with the clock, clues and standings but no seat. ?look=sibbos is the same
 * game inside the Sibbos Christmas page (site/index.html there opens it in a frame): that site's style, its own invite
 * link and, with its password cookie, its own set. That page passes the player's ?name= along.
 */

import { useSearchParams } from 'next/navigation'
import QRCode from 'qrcode'
import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react'
import { partyFetch, PARTY_NAME_MAX_LEN, sessionKeys } from '@/lib/party/constants'
import { ORB_GUESS_MAX, ORB_HEARTS, ORB_ROUNDS, ORB_WIN, type OrbState, type OrbVerdict } from '@/lib/party/orbs'
import { playSound } from '@/lib/sound'
import { usePartyLobby } from './usePartyLobby'
import { usePartyRoomActions } from './usePartyRoomActions'
import { usePartyRoomData } from './usePartyRoomData'
import { usePartySfx } from './usePartySfx'
import './orb-night.css'

type Room = { pin: string; host_id: string | null; phase: string; round_index: number; deadline_at: string | null }
type Data = { room: Room; players: { player_id: string; name: string }[]; orbs: OrbState; skew: number }
type Send = (body: Record<string, unknown>) => Promise<OrbVerdict | null>

const COLORS = ['orange', 'green', 'blue', 'purple'] as const

/** Draws 3 orb slots in a round's color, filled up to n. */
function Orbs({ color, n }: { color: string; n: number }) {
  return (
    <span className="orbs" role="img" aria-label={`${n} of 3 orbs`}>
      {[0, 1, 2].map((i) => (
        <span key={i} className={`orb ${color} ${i < n ? 'on' : ''}`} />
      ))}
    </span>
  )
}

/** Lists the players in rank order with their orbs in each round. */
function Standings({ rows, me, live }: { rows: OrbState['standings']; me: string | null; live: boolean }) {
  return (
    <ol className="standings">
      {rows.map((r) => (
        <li key={r.id} data-testid="orb-standing">
          <span className="muted">
            {1 + rows.filter((o) => o.total > r.total || (o.total === r.total && o.found > r.found)).length}
          </span>
          <span className={`name ${r.id === me ? 'me' : ''}`}>
            {r.name}
            {live && r.done && <span className="muted"> · done</span>}
          </span>
          <b>{r.total}</b>
          <span className="orbs" aria-hidden>
            {COLORS.map((c, round) =>
              [0, 1, 2].map((i) => <span key={c + i} className={`orb ${c} ${i < r.orbs[round]! ? 'on' : ''}`} />),
            )}
          </span>
        </li>
      ))}
    </ol>
  )
}

/** Counts down to the deadline on the server's clock, and reports once a second after it passes. */
function Clock({ deadline, skew, onZero }: { deadline: string; skew: number; onZero: () => void }) {
  const [left, setLeft] = useState<number | null>(null)
  const zero = useRef(onZero)
  useEffect(() => {
    zero.current = onZero
  }, [onZero])
  useEffect(() => {
    const tick = () => {
      const ms = Date.parse(deadline) - (Date.now() + skew)
      setLeft(Math.max(0, Math.ceil(ms / 1000)))
      if (ms <= 0) zero.current()
    }
    tick()
    const id = setInterval(tick, 1000)
    return () => clearInterval(id)
  }, [deadline, skew])
  return (
    <span className={`clock ${left !== null && left <= 10 ? 'low' : ''}`} role="timer" data-testid="orb-clock">
      {left === null ? '' : `${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`}
    </span>
  )
}

/** Holds 1 typed answer and sends it on Enter, keeping focus so the phone keyboard stays up. */
function TypedAnswer({ label, onGuess }: { label: string; onGuess: (guess: string) => Promise<OrbVerdict | null> }) {
  const [text, setText] = useState('')
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const submit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    const guess = text.trim()
    if (!guess || busy) return
    const box = e.currentTarget
    setBusy(true)
    const verdict = await onGuess(guess)
    setBusy(false)
    setNote(verdict === 'wrong' ? `Not ${guess}` : verdict === 'repeat' ? 'Already tried that' : '')
    if (verdict === 'right' || verdict === 'wrong' || verdict === 'repeat') setText('')
    if (verdict === 'wrong' && !matchMedia('(prefers-reduced-motion: reduce)').matches)
      box.animate({ transform: ['none', 'translateX(-6px)', 'translateX(6px)', 'none'] }, 300)
    if (verdict === 'right') {
      const all = [...document.querySelectorAll<HTMLInputElement>('.orb-night .answer input')]
      const at = all.indexOf(box.querySelector('input')!)
      if (all.length > 1) (all[at + 1] ?? all[0])!.focus()
    }
  }
  return (
    <form onSubmit={submit}>
      <div className="answer">
        <input
          aria-label={label}
          value={text}
          onChange={(e) => setText(e.target.value)}
          maxLength={ORB_GUESS_MAX}
          autoComplete="off"
          autoCorrect="off"
          autoCapitalize="none"
          spellCheck={false}
          enterKeyHint="go"
        />
        {/* Keeps focus in the box when tapped, so the phone keyboard stays up. */}
        <button type="submit" onMouseDown={(e) => e.preventDefault()} disabled={!text.trim()}>
          Go
        </button>
      </div>
      {note && (
        <p className="error" role="status">
          {note}
        </p>
      )}
    </form>
  )
}

/** Shows the live puzzle: clues to type, match or sort, or an open list. A null `send` is the TV, which only watches. */
function Board({ orbs, round, send }: { orbs: OrbState; round: number; send: Send | null }) {
  const [picked, setPicked] = useState(0)
  const [busy, setBusy] = useState(false)
  const p = orbs.puzzle!
  const mine = orbs.mine
  const answerOf = (i: number) => mine?.found.find((f) => f.item === i)?.answer
  const open = p.clues.map((_, i) => i).filter((i) => !answerOf(i))
  const at = open.includes(picked) ? picked : (open.find((i) => i > picked) ?? open[0])
  const playing = !!send && !mine?.done
  const used = p.kind === 'match' ? (mine?.found ?? []).map((f) => f.answer) : []

  /** Sends a guess for an item and plays its sound. */
  const guess = async (item: number, text: string) => {
    if (!send) return null
    setBusy(true)
    const verdict = await send({ action: 'guess', round, item, guess: text })
    setBusy(false)
    if (verdict === 'right') playSound('correct')
    if (verdict === 'wrong') playSound('wrong')
    return verdict
  }

  if (p.kind === 'list')
    return (
      <div className="stack">
        {playing && <TypedAnswer label="Your answer" onGuess={(t) => guess(0, t)} />}
        {mine && (
          <p>
            <b>{mine.found.length}</b> of {p.total}
          </p>
        )}
        <ul className="chips">
          {mine?.found.map((f) => (
            <li key={f.item}>{f.answer}</li>
          ))}
        </ul>
      </div>
    )

  return (
    <ul className="clues">
      {p.clues.map((clue, i) => {
        const answer = answerOf(i)
        const misses = mine?.misses.filter((m) => m.item === i).map((m) => m.guess) ?? []
        const side = answer ? <b>{answer}</b> : misses.length > 0 && <span className="wrong">{misses.join(', ')}</span>
        const choose = playing && !answer && p.kind !== 'type'
        return (
          <li key={clue}>
            {choose ? (
              <button type="button" className="clue" aria-expanded={i === at} onClick={() => setPicked(i)}>
                <span>{clue}</span>
                {side}
              </button>
            ) : (
              <div className="clue">
                <span>{clue}</span>
                {side}
              </div>
            )}
            {playing && !answer && p.kind === 'type' && <TypedAnswer label={clue} onGuess={(t) => guess(i, t)} />}
            {choose && i === at && (
              <div className="options">
                {p.options
                  .filter((o) => !used.includes(o))
                  .map((o) => (
                    <button key={o} type="button" disabled={busy || misses.includes(o)} onClick={() => guess(i, o)}>
                      {o}
                    </button>
                  ))}
              </div>
            )}
          </li>
        )
      })}
    </ul>
  )
}

/** Shows every answer with who got it, naming the player when only 1 did. */
function Answers({ orbs }: { orbs: OrbState }) {
  const n = orbs.standings.length
  return (
    <ul className="clues">
      {orbs.answers!.map((a) => (
        <li key={a.clue + a.answer}>
          <div className="clue">
            <span>
              {a.clue && <span>{a.clue} </span>}
              <b>{a.answer}</b>
            </span>
            <span className="muted who">
              {a.by.length === 0 ? 'Nobody' : a.by.length === 1 && n > 1 ? `Only ${a.by[0]}` : `${a.by.length} of ${n}`}
            </span>
          </div>
        </li>
      ))}
    </ul>
  )
}

/** Shows the join link as a QR code with a copy button. From the Sibbos page the link opens the game there. */
function Invite({ pin, sibbos }: { pin: string; sibbos: boolean }) {
  const [qr, setQr] = useState('')
  const [copied, setCopied] = useState(false)
  const url = `${window.location.origin}${sibbos ? '/sibbos/index.html#orbs=' : '/games/orb-night?pin='}${pin}`
  useEffect(() => {
    QRCode.toDataURL(url, { margin: 1, width: 360 })
      .then(setQr)
      .catch(() => setQr(''))
  }, [url])
  return (
    <div className="row">
      {/* eslint-disable-next-line @next/next/no-img-element -- a generated data URL */}
      {qr && <img src={qr} alt={`QR code to join room ${pin}`} width={180} height={180} />}
      <div className="stack">
        <div>
          <p className="muted">PIN</p>
          <p className="pin" data-testid="party-room-pin">
            {pin}
          </p>
        </div>
        <button
          type="button"
          onClick={() =>
            navigator.clipboard
              .writeText(url)
              .then(() => setCopied(true))
              .catch(() => {})
          }
        >
          {copied ? 'Copied' : 'Copy join link'}
        </button>
      </div>
    </div>
  )
}

/** Runs the page: join form, lobby, round, answers and final standings. */
export default function OrbNight() {
  const [data, setData] = useState<Data | null>(null)
  const [tv, setTv] = useState<string | null>(null)
  const sibbos = useSearchParams().get('look') === 'sibbos'
  const base = `orb-night sticky-page ${sibbos ? 'sibbos' : ''}`

  const onPayload = useCallback((raw: unknown) => {
    const d = raw as Omit<Data, 'skew'> | null
    if (d?.room && d.orbs) setData({ ...d, skew: d.orbs.now - Date.now() })
  }, [])
  const lobby = usePartyLobby('orbs', onPayload, sibbos ? 'sibbos' : undefined)
  const { playerId, setPlayerId, clientReady, pinInput, setPinInput, setNameInput, error, setError, loadOnce } = lobby

  /* Reads the invite: ?pin= fills the join form and ?tv= opens the shared screen. */
  useEffect(() => {
    if (!clientReady) return
    const q = new URLSearchParams(window.location.search)
    const pin = q.get('pin')
    const screen = q.get('tv')
    const name = q.get('name')?.slice(0, PARTY_NAME_MAX_LEN)
    const id = setTimeout(() => {
      if (name) setNameInput(name)
      if (screen && /^\d{4}$/.test(screen)) setTv(screen)
      else if (pin && /^\d{4}$/.test(pin) && sessionStorage.getItem(sessionKeys('orbs').pin) !== pin) {
        /* An invite to another room beats the seat this tab still holds in an old one. */
        Object.values(sessionKeys('orbs')).forEach((k) => sessionStorage.removeItem(k))
        setPlayerId(null)
        setPinInput(pin)
      }
    })
    return () => clearTimeout(id)
  }, [clientReady, setNameInput, setPinInput, setPlayerId])

  const room = data?.room
  const { startGame, playAgain } = usePartyRoomActions(room?.pin, playerId, loadOnce, setError)
  usePartyRoomData(tv ?? (playerId && pinInput.length === 4 ? pinInput : null), 'orbs', onPayload)

  const seated = !!data && data.players.some((p) => p.player_id === playerId)
  const orbs = data?.orbs
  const phase = room?.phase
  const leader = orbs?.standings[0]
  usePartySfx(tv || seated ? phase : undefined, data?.players.length ?? 0, leader?.id === playerId, null)

  /* Starts each new screen at the top with old errors gone. */
  useEffect(() => {
    window.scrollTo(0, 0)
    setError(null)
  }, [phase, room?.round_index, setError])

  /* Keeps the room in the address, so a refresh returns here and not to an older invite. */
  const seatPin = seated && !tv ? room?.pin : undefined
  useEffect(() => {
    if (seatPin) window.history.replaceState(null, '', `?${sibbos ? 'look=sibbos&' : ''}pin=${seatPin}`)
  }, [seatPin, sibbos])

  /** Sends an action, then reloads the room, and returns the verdict when it was a guess. */
  const send: Send = async (body) => {
    if (!room) return null
    try {
      const res = await partyFetch(`/api/party/orbs/${room.pin}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...body, playerId, seat: sessionStorage.getItem(sessionKeys('orbs').seat) ?? '' }),
      })
      const out = (await res.json()) as { verdict?: OrbVerdict; error?: string }
      /* A verdict returns before the reload, so a typed answer can move focus while its box is still on the page. */
      if (out.verdict) void loadOnce(room.pin)
      else await loadOnce(room.pin)
      if (!res.ok) setError(out.error ?? 'That did not go through')
      return out.verdict ?? null
    } catch {
      setError('No connection, try again')
      return null
    }
  }

  /** Frees a seat: the host removes someone from the lobby, or a player leaves and returns to the join form. */
  const leave = async (id: string) => {
    if (!room) return
    await partyFetch(`/api/party/rooms/${room.pin}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'leave', playerId: id }),
    }).catch(() => setError('No connection, try again'))
    if (id !== playerId) return void loadOnce(room.pin)
    Object.values(sessionKeys('orbs')).forEach((k) => sessionStorage.removeItem(k))
    window.location.assign(`/games/orb-night${sibbos ? '?look=sibbos' : ''}`)
  }

  if (!room || !orbs || !(tv || seated))
    return (
      <main className={base}>
        <h1>Orb Night</h1>
        <div className="hero" aria-hidden>
          {COLORS.map((c) => (
            <span key={c} className={`orb on ${c}`} />
          ))}
        </div>
        {tv ? (
          <p>Opening room {tv}…</p>
        ) : (
          <aside className="stack" style={{ maxWidth: 460, margin: '0 auto' }}>
            <p>4 puzzles, 3 orbs each, 3 hearts a puzzle. Everyone plays at once, most orbs wins.</p>
            <input
              placeholder="Your name"
              aria-label="Your name"
              value={lobby.nameInput}
              onChange={(e) => lobby.setNameInput(e.target.value)}
              maxLength={PARTY_NAME_MAX_LEN}
            />
            <form
              className="answer"
              onSubmit={(e) => {
                e.preventDefault()
                void lobby.joinRoom()
              }}
            >
              <input
                placeholder="PIN"
                aria-label="PIN"
                inputMode="numeric"
                value={pinInput}
                onChange={(e) => setPinInput(e.target.value.replace(/\D/g, '').slice(0, 4))}
              />
              <button type="submit" className="main" disabled={!clientReady || lobby.loading}>
                Join
              </button>
            </form>
            <button type="button" onClick={lobby.createRoom} disabled={!clientReady || lobby.loading}>
              Create a room
            </button>
            {error && (
              <p className="error" role="alert" data-testid="party-error">
                {error}
              </p>
            )}
          </aside>
        )}
      </main>
    )

  const host = !tv && room.host_id === playerId
  const hostName = data.players.find((p) => p.player_id === room.host_id)?.name ?? 'the host'
  const live = phase === 'orbs_answer'
  const p = orbs.puzzle
  const winners = orbs.standings.filter((s) => s.total === leader?.total && s.found === leader?.found)

  return (
    <main className={`${base} ${tv ? 'tv' : ''} ${phase === 'finished' ? '' : (p?.color ?? '')}`} data-phase={phase}>
      {phase === 'lobby' && (
        <div className="columns">
          <section className="stack">
            <h1>Orb Night</h1>
            <Invite pin={room.pin} sibbos={sibbos} />
            {host ? (
              <div className="stack">
                <div className="row" role="group" aria-label="Puzzle set">
                  {orbs.sets.map((name, i) => (
                    <button
                      key={name}
                      type="button"
                      className={i === orbs.set ? 'main' : ''}
                      aria-pressed={i === orbs.set}
                      onClick={() => send({ action: 'set', set: i })}
                    >
                      {name}
                    </button>
                  ))}
                </div>
                <button type="button" className="main" onClick={startGame}>
                  Start with {data.players.length} {data.players.length === 1 ? 'player' : 'players'}
                </button>
                <p className="muted">
                  {sibbos ? (
                    <>
                      Big screen: on the TV, open Orb trivia on the Play tab, type <b>{room.pin}</b> and tap Show on the
                      TV.
                    </>
                  ) : (
                    <>
                      Big screen: open <b>{`${window.location.host}/games/orb-night?tv=${room.pin}`}</b> on a TV or
                      laptop.
                    </>
                  )}
                </p>
              </div>
            ) : (
              <p>
                {orbs.sets[orbs.set]}. {hostName} starts the game.
              </p>
            )}
          </section>
          <section>
            <h2>{data.players.length} in the room</h2>
            <ul className="chips">
              {data.players.map((pl) => (
                <li key={pl.player_id}>
                  {pl.name}
                  {host && pl.player_id !== playerId && (
                    <button
                      type="button"
                      aria-label={`Remove ${pl.name}`}
                      onClick={() => leave(pl.player_id)}
                      style={{ marginLeft: 8, padding: '0 14px' }}
                    >
                      ×
                    </button>
                  )}
                </li>
              ))}
            </ul>
          </section>
        </div>
      )}

      {p && live && (
        <>
          <div className="bar">
            {orbs.mine ? <Orbs color={p.color} n={orbs.mine.orbs} /> : <b>Room {room.pin}</b>}
            {orbs.mine && p.kind !== 'list' && (
              <span
                className="hearts"
                role="img"
                aria-label={`${ORB_HEARTS - orbs.mine.misses.length} hearts left`}
                data-testid="orb-hearts"
              >
                {[0, 1, 2].map((i) => (
                  <svg key={i} viewBox="0 0 24 24" className={i < ORB_HEARTS - orbs.mine!.misses.length ? '' : 'lost'}>
                    <path d="M12 20.5C5 15 2.5 11.500 2.500 8.200A4.900 4.900 0 0 1 12 6.300a4.900 4.900 0 0 1 9.500 1.900c0 3.300-2.500 6.800-9.500 12.300z" />
                  </svg>
                ))}
              </span>
            )}
            {room.deadline_at && (
              <Clock
                deadline={room.deadline_at}
                skew={data.skew}
                onZero={() => void send({ action: 'expire', round: room.round_index })}
              />
            )}
          </div>
          <div className="columns">
            <section className="stack">
              <div>
                <p className="muted">
                  Puzzle {room.round_index} of {ORB_ROUNDS}
                </p>
                <h1>{p.title}</h1>
                <p>
                  {p.note} <span className="muted">Orbs at {p.goals.join(', ')}.</span>
                </p>
              </div>
              {orbs.mine?.done && (
                <p role="status">
                  <b>{orbs.mine.orbs} of 3 orbs.</b> Answers show when everyone is done.
                </p>
              )}
              <Board key={room.round_index} orbs={orbs} round={room.round_index} send={tv ? null : send} />
              {!tv && (
                <div className="row">
                  {!orbs.mine?.done && (
                    <button type="button" onClick={() => send({ action: 'quit', round: room.round_index })}>
                      I’m done
                    </button>
                  )}
                  {host && (
                    <button type="button" onClick={() => send({ action: 'end', round: room.round_index })}>
                      End round for all
                    </button>
                  )}
                </div>
              )}
            </section>
            <section>
              <h2>Standings</h2>
              <Standings rows={orbs.standings} me={playerId} live />
            </section>
          </div>
        </>
      )}

      {p && phase === 'orbs_scores' && (
        <div className="columns">
          <section className="stack">
            <div>
              <p className="muted">
                Puzzle {room.round_index} of {ORB_ROUNDS} answers
              </p>
              <h1>{p.title}</h1>
            </div>
            <Answers orbs={orbs} />
          </section>
          <section className="stack">
            <h2>Standings</h2>
            <Standings rows={orbs.standings} me={playerId} live={false} />
            {host ? (
              <button
                type="button"
                className="main"
                onClick={() => send({ action: 'advance', round: room.round_index })}
              >
                {room.round_index < ORB_ROUNDS ? 'Next puzzle' : 'See who won'}
              </button>
            ) : (
              <p className="muted">{hostName} starts the next part.</p>
            )}
          </section>
        </div>
      )}

      {phase === 'finished' && leader && (
        <div className="stack" style={{ maxWidth: 620, margin: '0 auto' }}>
          <h1>
            {winners.map((w) => w.name).join(' and ')} {winners.length > 1 ? 'win' : 'wins'} with {leader.total}{' '}
            {leader.total === 1 ? 'orb' : 'orbs'}
          </h1>
          <p>
            {orbs.standings.filter((s) => s.total >= ORB_WIN).length} of {orbs.standings.length} reached {ORB_WIN} orbs,
            a win in the daily game.
          </p>
          <Standings rows={orbs.standings} me={playerId} live={false} />
          {host ? (
            <button type="button" className="main" onClick={playAgain}>
              Play the next set
            </button>
          ) : (
            <p className="muted">{hostName} can start the next set.</p>
          )}
        </div>
      )}

      {error && (
        <p className="error" role="alert" data-testid="party-error">
          {error}
        </p>
      )}
      {!tv && !live && (
        <p style={{ marginTop: 28 }}>
          <button type="button" onClick={() => leave(playerId!)}>
            Leave room
          </button>
        </p>
      )}
    </main>
  )
}
