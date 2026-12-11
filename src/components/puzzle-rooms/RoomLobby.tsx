'use client'

import Link from 'next/link'
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type ComponentType,
  type ReactNode,
} from 'react'
import { action as button } from '@/components/daily/DayNav'
import { getPlayer, GUEST, PUBLIC_GROUP } from '@/lib/results'
import { HereDot, usePresence, type Peer } from '@/lib/presence'
import { supabase } from '@/lib/supabase'
import { useDeviceName } from '@/lib/use-device-name'
import {
  MINI_TITLE,
  roomPath,
  roomTopic,
  seatTag,
  validRoomId,
  type Room,
  type RoomEdit,
  type RoomGame,
} from '@/lib/puzzle-rooms/types'

/** Where a player is in the grid: a square, and the direction of the word they are on. */
export type Cursor = { cell: number | null; dir: 'Across' | 'Down' }
type Session = { seat: string; seq: number; batch: RoomEdit[]; queued: RoomEdit[] }
export type RoomBoardProps = {
  room: Room
  seat: string
  edit: (edit: RoomEdit) => void
  controls: ReactNode
  /** The other players with this grid open now, and the square and direction each one is on. */
  peers: Peer<Cursor>[]
  /** Reports the square and direction this player is on. */
  onCell: (cell: number, dir: Cursor['dir']) => void
}
type Props = {
  game: RoomGame
  day: string
  id: string
  mini?: boolean
  /** Enters without waiting for a click. */
  auto?: boolean
  board: ComponentType<RoomBoardProps>
  /** Reports the puzzle date and edition of the room once it loads, so the header can show the room's day. */
  onRoom?: (day: string, mini: boolean) => void
}

const keyFor = (id: string) => `puzzle-room:v1:${id}`
const defaultSession = (): Session => ({ seat: crypto.randomUUID(), seq: 0, batch: [], queued: [] })

/** Returns this browser's room ID, which lets the server count its tabs as 1 player. It is used nowhere else. */
function deviceId(): string | undefined {
  try {
    const saved = localStorage.getItem('puzzle-room:device') ?? crypto.randomUUID()
    localStorage.setItem('puzzle-room:device', saved)
    return saved
  } catch {
    return undefined
  }
}

function readSession(id: string): Session | null {
  if (!id) return null
  try {
    return JSON.parse(sessionStorage.getItem(keyFor(id)) ?? 'null') as Session | null
  } catch {
    return null
  }
}

function saveSession(id: string, session: Session) {
  try {
    sessionStorage.setItem(keyFor(id), JSON.stringify(session))
  } catch {
    // The open tab can still play if browser storage is disabled.
  }
}

class RequestError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message)
  }
}

async function request(path: string, body?: object, signal?: AbortSignal): Promise<Room> {
  const response = await fetch(path, {
    cache: 'no-store',
    signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(8_000)]) : AbortSignal.timeout(28_000),
    ...(body && { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }),
  })
  const data = await response.json().catch(() => null)
  if (!response.ok) throw new RequestError(data?.error ?? 'Could not reach the room.', response.status)
  if (!data) throw new RequestError('The room did not respond.', 503)
  return data as Room
}

const roomApi = (id: string) => `/api/puzzle-rooms${id ? `/${id}` : ''}`

function sharedProgress(room: Room, pending: RoomEdit[]): Room {
  if (room.solved || !pending.length) return room
  const entries = { ...room.entries }
  for (const edit of pending) {
    if (edit.value) entries[edit.cell] = edit.value
    else delete entries[edit.cell]
  }
  return { ...room, entries }
}

const noopSubscribe = () => () => {}
export default function RoomLobby(props: Props) {
  const ready = useSyncExternalStore(
    noopSubscribe,
    () => true,
    () => false,
  )
  if (!ready) return <p>Loading room…</p>
  // Each day and edition gets a fresh lobby, so stepping days never reuses an earlier day's join or error.
  return <Lobby key={props.id || `${props.day}:${props.mini}`} {...props} />
}

function Lobby({ game, id, day, mini, auto, board: Board, onRoom }: Props) {
  const [name] = useDeviceName()
  const [session, setSession] = useState(() => readSession(id))
  const [room, setRoom] = useState<Room | null>(null)
  const [status, setStatus] = useState<'connecting' | 'live' | 'polling'>('connecting')
  const [error, setError] = useState('')
  const [writeError, setWriteError] = useState('')
  const [missing, setMissing] = useState(false)
  const [joining, setJoining] = useState(false)
  const [copied, setCopied] = useState(false)
  const [pending, setPending] = useState<RoomEdit[]>(() => (session ? [...session.batch, ...session.queued] : []))
  const attempt = useRef<{ day: string; session: Session } | null>(null)
  const live = useRef(true)
  useEffect(() => {
    live.current = true
    return () => {
      live.current = false
    }
  }, [])
  const version = useRef(-1)
  const wake = useRef<(() => void) | null>(null)
  const lookup = validRoomId(id)
  // Shows who else has this grid open and where they are. It starts once this browser has a seat in the room.
  const [cursor, setCursor] = useState<Cursor>({ cell: null, dir: 'Across' })
  const onCell = useCallback((cell: number, dir: Cursor['dir']) => setCursor({ cell, dir }), [])
  // A guest shows to the others under their room label (Guest1, Guest2), found by a hash of their seat.
  const [tag, setTag] = useState('')
  const seat = session?.seat
  useEffect(() => {
    if (seat) void seatTag(seat).then(setTag)
  }, [seat])
  const { peers } = usePresence(
    room && session ? `presence:${roomTopic(room.id)}` : null,
    { key: session?.seat ?? '', name: name.trim() || room?.guests?.[tag] || GUEST },
    cursor,
  )

  const accept = (next: Room) => {
    if (next.version <= version.current) return
    version.current = next.version
    setRoom(next)
  }
  const roomDay = room?.puzzle.board.date
  const roomMini = room?.puzzle.board.title === MINI_TITLE
  useEffect(() => {
    if (roomDay) onRoom?.(roomDay, roomMini)
  }, [roomDay, roomMini, onRoom])

  // Broadcasts signal a committed revision. The room API is the authority for the board and score.
  useEffect(() => {
    if (!lookup) return
    const controller = new AbortController()
    let reading = false
    let refreshAgain = false
    let live = false
    let lastRead = 0
    const refresh = async () => {
      if (reading) {
        refreshAgain = true
        return
      }
      reading = true
      lastRead = Date.now()
      try {
        const next = await request(roomApi(id), undefined, controller.signal)
        if (controller.signal.aborted) return
        accept(next)
        setError('')
      } catch (cause) {
        if (controller.signal.aborted) return
        if (cause instanceof RequestError && cause.status === 404) {
          setError(cause.message)
          setMissing(true)
        } else if (version.current < 0) {
          setError('Could not load the room. Reconnecting…')
        }
      } finally {
        reading = false
        if (refreshAgain && !controller.signal.aborted) {
          refreshAgain = false
          void refresh()
        }
      }
    }
    void refresh()
    const channel = supabase
      .channel(roomTopic(id))
      .on('broadcast', { event: 'sync' }, ({ payload }) => {
        if (!Number.isInteger(payload?.version) || payload.version <= version.current) return
        void refresh()
      })
      .subscribe((state) => {
        if (controller.signal.aborted) return
        live = state === 'SUBSCRIBED'
        setStatus(live ? 'live' : 'polling')
        if (live) void refresh()
      })
    const poll = window.setInterval(() => {
      if (Date.now() - lastRead >= (live ? 10_000 : 2_000)) void refresh()
    }, 1000)
    const reconnect = () => {
      if (!document.hidden) void refresh()
    }
    window.addEventListener('online', reconnect)
    document.addEventListener('visibilitychange', reconnect)
    return () => {
      controller.abort()
      clearInterval(poll)
      window.removeEventListener('online', reconnect)
      document.removeEventListener('visibilitychange', reconnect)
      void supabase.removeChannel(channel)
    }
  }, [game, id, lookup])

  // One in-flight batch per seat. A retried batch keeps its sequence number, so a lost
  // response cannot cause an old edit to overwrite a teammate's newer change.
  useEffect(() => {
    if (!session || !lookup) return
    const controller = new AbortController()
    let timer: ReturnType<typeof setTimeout> | undefined
    let sending = false
    let failures = 0
    const send = async () => {
      if (sending || controller.signal.aborted || (!session.queued.length && !session.batch.length)) return
      sending = true
      if (!session.batch.length) {
        session.batch = session.queued.splice(0, 32)
        session.seq += 1
        saveSession(id, session)
      }
      let delay = 30
      try {
        const next = await request(
          roomApi(id),
          {
            action: 'edit',
            seat: session.seat,
            seq: session.seq,
            edits: session.batch,
          },
          controller.signal,
        )
        if (controller.signal.aborted) return
        accept(next)
        session.batch = []
        failures = 0
        setWriteError('')
      } catch (cause) {
        if (controller.signal.aborted) return
        if (cause instanceof RequestError && cause.status < 500 && cause.status !== 429) {
          session.batch = []
          setWriteError(cause.message)
        } else {
          failures += 1
          delay = Math.min(8000, 350 * 2 ** (failures - 1))
          setWriteError('Reconnecting. Your edits are queued.')
        }
      } finally {
        if (!controller.signal.aborted) {
          sending = false
          saveSession(id, session)
          setPending([...session.batch, ...session.queued])
          schedule(delay)
        }
      }
    }
    function schedule(delay = 30) {
      if (!sending && (session?.batch.length || session?.queued.length)) {
        clearTimeout(timer)
        timer = setTimeout(() => void send(), delay)
      }
    }
    const online = () => schedule(0)
    wake.current = () => {
      if (!failures) schedule()
    }
    window.addEventListener('online', online)
    schedule()
    return () => {
      controller.abort()
      clearTimeout(timer)
      window.removeEventListener('online', online)
      wake.current = null
    }
  }, [id, lookup, session])

  function edit(next: RoomEdit) {
    if (!session || room?.solved) return
    session.queued.push(next)
    saveSession(id, session)
    setPending([...session.batch, ...session.queued])
    wake.current?.()
  }

  async function enter() {
    if (joining) return
    const from = window.location.search
    setJoining(true)
    setError('')
    try {
      if (!attempt.current || attempt.current.day !== day) {
        attempt.current = { day, session: defaultSession() }
      }
      const draft = attempt.current
      const seat = draft.session.seat
      const device = deviceId()
      // Anyone can solve along: a visitor with no name yet sits in as a guest.
      const player = { name: name.trim() || 'Guest', game, seat, device }
      const next = id
        ? await request(roomApi(id), { action: 'join', ...player })
        : await request(roomApi(''), { ...player, day, mini, group: getPlayer()?.group ?? PUBLIC_GROUP })
      // A lobby left for another day mid-join drops the reply, so its URL change cannot undo the newer pick.
      if (!live.current || window.location.search !== from) return
      saveSession(next.id, draft.session)
      accept(next)
      setSession(draft.session)
      if (!id) window.history.replaceState(null, '', `${roomPath[game]}?room=${next.id}`)
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not enter the room.')
    } finally {
      setJoining(false)
    }
  }

  // Every visitor lands straight in the shared grid, like any other daily game, and so does an invite link. Leaving
  // it for the date and edition picker carries ?pick, which holds this back.
  const opened = useRef(false)
  useEffect(() => {
    if (!auto || session || opened.current) return
    opened.current = true
    void enter()
  })
  // A guest who adds a name mid-game shows under it from then on.
  const seatName = useRef('')
  useEffect(() => {
    const next = name.trim()
    if (!session || !room || !next || seatName.current === next) return
    const first = !seatName.current
    seatName.current = next
    if (!first || !room.players.some((player) => player.name === next))
      void request(roomApi(room.id), { action: 'join', name: next, game, seat: session.seat }).then(accept, () => {})
  })
  const back = `${roomPath[game]}?pick=1`
  if ((!lookup && id) || missing)
    return (
      <div className="space-y-3">
        <p role="alert">{error || 'Invalid room link.'}</p>
        <Link className={button} href={back} prefetch={false}>
          Back to Crossword
        </Link>
      </div>
    )

  if (!id || !session || !room)
    return (
      <div className="space-y-4">
        {lookup && !room ? (
          <p role={error ? 'alert' : 'status'}>{error || 'Loading room…'}</p>
        ) : (
          <form
            className="flex flex-wrap items-center gap-3"
            onSubmit={(event) => {
              event.preventDefault()
              void enter()
            }}
          >
            {room && (
              <p className="w-full text-sm text-[var(--ink-muted)]">
                {room.players.map((player) => player.name).join(' · ')} ·{' '}
                <time dateTime={room.puzzle.board.date}>{room.puzzle.board.date}</time> puzzle
                {room.solved && ' · solved'}
              </p>
            )}
            <button
              className="min-h-10 rounded-md bg-[var(--ink-text)] px-4 text-sm font-semibold text-[var(--ink-bg)] disabled:opacity-50"
              disabled={joining || (!day && !id)}
              type="submit"
            >
              {joining ? 'Connecting…' : id ? 'Join shared grid' : 'Open shared grid'}
            </button>
            {error && (
              <p role="alert" className="w-full text-sm text-red-700">
                {error}
              </p>
            )}
          </form>
        )}
      </div>
    )

  const here = new Set(peers.map((peer) => peer.name))
  // Players who have the grid open but no word yet still show, so everyone here is on the roster. Players with no
  // name already show by their Guest1, Guest2 label.
  const roster = [
    ...room.players,
    ...[...here]
      .filter((who) => who !== GUEST && !room.players.some((player) => player.name === who))
      .map((who) => ({ name: who, words: 0 })),
  ]
  const controls = (
    <div className="mb-4 flex flex-wrap items-center gap-x-3 gap-y-2 border-b border-[var(--ink-border)] pb-3 text-sm">
      <span className="font-semibold">Shared grid</span>
      <span role="status" className="text-xs text-[var(--ink-muted)]">
        {status === 'live' ? 'Live' : status === 'polling' ? 'Syncing by refresh' : 'Connecting…'}
        {pending.length > 0 && ' · Saving…'}
      </span>
      <div className="ml-auto flex flex-wrap gap-1">
        <button
          className={button}
          type="button"
          onClick={async () => {
            const url = new URL(`${roomPath[game]}?room=${room.id}`, window.location.origin)
            try {
              await navigator.clipboard.writeText(url.href)
              setCopied(true)
              setTimeout(() => setCopied(false), 2000)
            } catch {
              window.prompt('Copy this invite link', url.href)
            }
          }}
        >
          {copied ? 'Invite copied' : 'Copy invite'}
        </button>
        <Link className={button} href={back} prefetch={false}>
          Change puzzle
        </Link>
      </div>
      <p className="w-full break-words text-[var(--ink-muted)]">
        Words filled:{' '}
        {roster.map((player, i) => (
          <span key={i} className="whitespace-nowrap">
            {i > 0 && ' · '}
            {here.has(player.name) && <HereDot name={player.name} />}
            {player.name} {player.words}
          </span>
        ))}
      </p>
      {writeError && (
        <p role="alert" className="w-full text-red-700">
          {writeError}
        </p>
      )}
    </div>
  )
  return (
    <Board
      room={sharedProgress(room, pending)}
      seat={session.seat}
      edit={edit}
      controls={controls}
      peers={peers}
      onCell={onCell}
    />
  )
}
