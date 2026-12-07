'use client'
import { useDeviceName } from '@/lib/use-device-name'
import { getDevicePlayer, saveDevicePlayer } from '@/lib/syncIdentity'

import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import { supabase } from '@/lib/supabase'
import { playSound } from '@/lib/sound'
import { useHotkeys } from '@/lib/keyboard'
import { GAME24_MAX_PLAYERS, GAME24_MAX_ROUNDS, GAME24_ROUND_DURATION_MS, validateRoomPin } from '@/lib/game24'
import { Solver24 } from '@/lib/solver24'
import { postSoloRun } from '@/lib/solo-runs'
import { HereDot, useRoomPresence } from '@/lib/presence'

interface Card {
  value: number
  expression: string
  isResult: boolean
  position: number
}

interface GameState {
  numbers: number[]
  cards: Card[]
  selectedCard: number | null
  pendingOperation: string | null
}

interface Room {
  pin: string
  host_id: string | null
  status: 'waiting' | 'active' | 'intermission' | 'finished'
  round_number: number
  current_round_started_at: string | null
  intermission_until: string | null
  max_players: number
}

interface RoundData {
  round_number: number
  numbers: number[]
  started_at: string
}

interface Player {
  player_id: string
  name: string
  score: number
}

const OPERATORS = [
  { op: '+', class: 'plus', symbol: '+' },
  { op: '-', class: 'minus', symbol: '−' },
  { op: '*', class: 'multiply', symbol: '×' },
  { op: '/', class: 'divide', symbol: '÷' },
] as const

const buildCards = (numbers: number[]): Card[] =>
  numbers.map((num, index) => ({
    value: num,
    expression: num.toString(),
    isResult: false,
    position: index,
  }))

const formatSeconds = (seconds: number) => {
  const clamped = Math.max(0, seconds)
  return clamped.toFixed(1).replace(/\.0$/, '')
}

const TOOLBAR = [
  { key: 'reset', keys: 'r', label: 'Start over', d: 'M3 12a9 9 0 1 0 3-6.7M3 4v5h5' },
  { key: 'new', keys: 'n', label: 'New puzzle', d: 'M16 3h5v5M4 20 21 3M21 16v5h-5M15 15l6 6M4 4l5 5' },
  {
    key: 'solution',
    label: 'Show solution',
    d: 'M9 18h6M10 22h4M12 2a7 7 0 0 0-4 12.7c.6.5 1 1.3 1 2.3h6c0-1 .4-1.8 1-2.3A7 7 0 0 0 12 2z',
  },
]

export default function Game24() {
  const notebookLayout = true
  const solver = useMemo(() => new Solver24(), [])
  const [gameState, setGameState] = useState<GameState>({
    numbers: [],
    cards: [],
    selectedCard: null,
    pendingOperation: null,
  })
  const [message, setMessage] = useState<string | null>(null)
  const [pinInput, setPinInput] = useState('')
  const [nameInput, setNameInput, restoreName] = useDeviceName()
  const [room, setRoom] = useState<Room | null>(null)
  const [players, setPlayers] = useState<Player[]>([])
  const [round, setRound] = useState<RoundData | null>(null)
  const [roundScores, setRoundScores] = useState<Record<string, number>>({})
  const [playerCorrectCounts, setPlayerCorrectCounts] = useState<Record<string, number>>({})
  const [playerId, setPlayerId] = useState<string | null>(null)
  const [hostId, setHostId] = useState<string | null>(null)
  const [offlineScore, setOfflineScore] = useState(0)
  const [hasSubmitted, setHasSubmitted] = useState(false)
  const phase = room ? room.status : 'idle'
  // Marks the players who have the room open right now.
  const here = useRoomPresence(room && playerId ? `presence:game24:${room.pin}` : null, playerId ?? '')
  const [loadingRoom, setLoadingRoom] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [roundRemainingMs, setRoundRemainingMs] = useState(0)
  const [intermissionRemainingMs, setIntermissionRemainingMs] = useState(0)
  const [practiceCards, setPracticeCards] = useState<Card[]>(buildCards([4, 6, 8, 1]))
  const [practiceSelected, setPracticeSelected] = useState<number | null>(null)
  const [practicePendingOp, setPracticePendingOp] = useState<string | null>(null)
  const [practiceNumbers, setPracticeNumbers] = useState<number[]>([4, 6, 8, 1])
  const practiceMessageRef = useRef<NodeJS.Timeout | null>(null)
  // When play on the practice puzzle began (its first card tap): 0 before then, -1 once its solve is posted or its
  // solution is shown, so it counts once.
  const [practiceDealt, setPracticeDealt] = useState(0)

  const pendingAdvanceRef = useRef(false)
  const messageTimeoutRef = useRef<NodeJS.Timeout | null>(null)

  const isHost = hostId && room?.host_id === hostId

  const showTemporaryMessage = useCallback((msg: string, durationMs = 2500) => {
    if (messageTimeoutRef.current) {
      clearTimeout(messageTimeoutRef.current)
    }
    setMessage(msg)
    messageTimeoutRef.current = setTimeout(() => {
      setMessage(null)
      messageTimeoutRef.current = null
    }, durationMs)
  }, [])

  const saveSession = useCallback((data: { pin?: string; playerId?: string; hostId?: string; playerName?: string }) => {
    if (typeof window === 'undefined') return
    if (data.pin) sessionStorage.setItem('game24_pin', data.pin)
    if (data.playerId) sessionStorage.setItem('game24_playerId', data.playerId)
    if (data.hostId !== undefined) sessionStorage.setItem('game24_hostId', data.hostId ?? '')
    if (data.playerName) {
      sessionStorage.setItem('game24_playerName', data.playerName)
      saveDevicePlayer({ name: data.playerName, group: getDevicePlayer()?.group ?? 'public' })
    }
  }, [])

  const loadRoomData = useCallback(async (pin: string, silent = false) => {
    if (!silent) setLoadingRoom(true)
    setError(null)
    try {
      const response = await fetch(`/api/game24/rooms/${pin}`)
      const data = await response.json()
      if (!response.ok) {
        throw new Error(data.error || 'Failed to load room')
      }

      setRoom(data.room)
      setPlayers(data.players || [])
      setRound(data.round || null)
      setRoundScores(data.roundScores || {})
      setPlayerCorrectCounts(data.playerCorrectCounts || {})
      setHostId(data.room.host_id ?? null)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load room')
    } finally {
      if (!silent) setLoadingRoom(false)
    }
  }, [])

  // Resets the board when a new round arrives
  const [prevRound, setPrevRound] = useState(round)
  if (round !== prevRound) {
    setPrevRound(round)
    if (round?.numbers) {
      setGameState({
        numbers: round.numbers,
        cards: buildCards(round.numbers),
        selectedCard: null,
        pendingOperation: null,
      })
      setHasSubmitted(false)
    }
  }

  useEffect(() => {
    if (!pinInput) return

    const roomChannel = supabase
      .channel(`game24:room:${pinInput}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'game24_rooms', filter: `pin=eq.${pinInput}` },
        () => loadRoomData(pinInput),
      )
      .on('broadcast', { event: 'game_started' }, () => loadRoomData(pinInput))
      .on('broadcast', { event: 'player_solved' }, () => loadRoomData(pinInput, true))
      .on('broadcast', { event: 'round_finished' }, () => loadRoomData(pinInput, true))
      .subscribe()

    const playersChannel = supabase
      .channel(`game24:players:${pinInput}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'game24_players', filter: `room_pin=eq.${pinInput}` },
        () => loadRoomData(pinInput),
      )
      .subscribe()

    const roundsChannel = supabase
      .channel(`game24:rounds:${pinInput}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'game24_rounds', filter: `room_pin=eq.${pinInput}` },
        () => loadRoomData(pinInput),
      )
      .subscribe()

    const submissionsChannel = supabase
      .channel(`game24:submissions:${pinInput}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'game24_submissions', filter: `room_pin=eq.${pinInput}` },
        () => loadRoomData(pinInput),
      )
      .subscribe()

    return () => {
      roomChannel.unsubscribe()
      playersChannel.unsubscribe()
      roundsChannel.unsubscribe()
      submissionsChannel.unsubscribe()
    }
  }, [pinInput, loadRoomData])

  // Fallback: poll when waiting (silent to avoid Start Game button blinking)
  useEffect(() => {
    if (!pinInput || !room || room.status !== 'waiting') return
    const interval = setInterval(() => loadRoomData(pinInput, true), 500)
    return () => clearInterval(interval)
    // eslint-disable-next-line react-hooks/exhaustive-deps -- room intentionally omitted to avoid polling when room status changes
  }, [pinInput, room?.status, loadRoomData])

  const advanceRound = useCallback(async () => {
    if (!pinInput) return
    try {
      const response = await fetch('/api/game24/next-round', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ pin: pinInput }),
      })
      const data = await response.json()
      if (!response.ok) {
        throw new Error(data.error || 'Failed to advance round')
      }
      pendingAdvanceRef.current = false
      await loadRoomData(pinInput)
    } catch (err) {
      pendingAdvanceRef.current = false
      showTemporaryMessage(err instanceof Error ? err.message : 'Failed to advance round')
    }
  }, [pinInput, loadRoomData, showTemporaryMessage])

  useEffect(() => {
    const interval = setInterval(() => {
      const startTime = room?.current_round_started_at ?? round?.started_at ?? null

      if (room?.status === 'active' && startTime) {
        const startTs = new Date(startTime).getTime()
        if (!Number.isFinite(startTs)) {
          setRoundRemainingMs(0)
        } else {
          const elapsed = Math.max(0, Date.now() - startTs)
          const remaining = Math.max(0, GAME24_ROUND_DURATION_MS - elapsed)
          setRoundRemainingMs(remaining)
          if (remaining <= 0 && !pendingAdvanceRef.current && elapsed >= GAME24_ROUND_DURATION_MS) {
            pendingAdvanceRef.current = true
            advanceRound()
          }
        }
      } else {
        setRoundRemainingMs(0)
      }

      if (room?.status === 'intermission' && room.intermission_until) {
        const remaining = new Date(room.intermission_until).getTime() - Date.now()
        setIntermissionRemainingMs(Math.max(0, remaining))
        if (remaining <= 0 && !pendingAdvanceRef.current) {
          pendingAdvanceRef.current = true
          advanceRound()
        }
      } else {
        setIntermissionRemainingMs(0)
      }
    }, 100)

    return () => clearInterval(interval)
  }, [room, round, advanceRound])

  useEffect(() => {
    if (room?.status) {
      pendingAdvanceRef.current = false
    }
  }, [room?.status, room?.round_number, room?.current_round_started_at])

  const clearSelections = useCallback(() => {
    setGameState((prev) => ({ ...prev, selectedCard: null, pendingOperation: null }))
  }, [])

  const resetSelections = useCallback(() => {
    playSound('undo')
    if (phase === 'active' && (round?.numbers?.length ?? 0) > 0) {
      setGameState({
        numbers: round!.numbers,
        cards: buildCards(round!.numbers),
        selectedCard: null,
        pendingOperation: null,
      })
    } else {
      setPracticeCards(buildCards(practiceNumbers))
      setPracticeSelected(null)
      setPracticePendingOp(null)
    }
  }, [phase, practiceNumbers, round])

  const selectCard = useCallback((index: number) => {
    playSound('tap')
    setGameState((prev) => {
      if (prev.selectedCard === index && prev.pendingOperation === null) {
        return { ...prev, selectedCard: null }
      }
      if (prev.pendingOperation !== null) {
        return prev
      }
      return { ...prev, selectedCard: index }
    })
  }, [])

  const addOperator = useCallback(
    (op: string) => {
      playSound('tick')
      setGameState((prev) => {
        if (phase !== 'active' || prev.selectedCard === null) return prev
        return { ...prev, pendingOperation: op }
      })
    },
    [phase],
  )

  const submitSolution = useCallback(
    async (expression: string) => {
      if (!room || !playerId || !pinInput || hasSubmitted || phase !== 'active') return
      setHasSubmitted(true)
      const normalizedExpression = expression.replace(/×/g, '*').replace(/÷/g, '/')
      const response = await fetch('/api/game24/submit', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ pin: pinInput, playerId, expression: normalizedExpression }),
      })
      const data = await response.json()
      if (!response.ok) {
        setHasSubmitted(false)
        showTemporaryMessage(data.error || 'Failed to submit')
        return
      }
      showTemporaryMessage(`Submitted! +${data.scoreAwarded ?? 0} pts`, 1500)
      playSound('correct', { step: playerCorrectCounts[playerId] ?? 0 })
      supabase.channel(`game24:room:${pinInput}`).send({ type: 'broadcast', event: 'player_solved', payload: {} })
      if (data.roundFinished) {
        supabase.channel(`game24:room:${pinInput}`).send({ type: 'broadcast', event: 'round_finished', payload: {} })
        await loadRoomData(pinInput, true)
      }
    },
    [room, playerId, pinInput, hasSubmitted, phase, showTemporaryMessage, loadRoomData, playerCorrectCounts],
  )

  const performOperation = useCallback(
    (secondCardIndex: number) => {
      if (phase !== 'active') return
      setGameState((prev) => {
        if (prev.selectedCard === null || prev.pendingOperation === null) return prev

        const firstCard = prev.cards[prev.selectedCard]
        const secondCard = prev.cards[secondCardIndex]

        if (!firstCard || !secondCard) return prev

        try {
          let result: number
          let expression: string

          switch (prev.pendingOperation) {
            case '+':
              result = firstCard.value + secondCard.value
              expression = `(${firstCard.expression} + ${secondCard.expression})`
              break
            case '-':
              result = firstCard.value - secondCard.value
              expression = `(${firstCard.expression} - ${secondCard.expression})`
              break
            case '*':
              result = firstCard.value * secondCard.value
              expression = `(${firstCard.expression} × ${secondCard.expression})`
              break
            case '/':
              if (secondCard.value === 0) {
                showTemporaryMessage('❌ Cannot divide by zero!')
                return { ...prev, selectedCard: null, pendingOperation: null }
              }
              result = firstCard.value / secondCard.value
              expression = `(${firstCard.expression} ÷ ${secondCard.expression})`
              break
            default:
              return prev
          }

          const newCards = prev.cards
            .map((card, i) => {
              if (i === prev.selectedCard) return null
              if (i === secondCardIndex) {
                return {
                  value: result,
                  expression,
                  isResult: true,
                  position: card.position,
                }
              }
              return card
            })
            .filter((card): card is Card => card !== null)

          const resultCardIndex = newCards.findIndex((card) => card.position === secondCard.position)

          if (newCards.length === 1 && Math.abs(newCards[0]!.value - 24) < 0.001) {
            submitSolution(newCards[0]!.expression)
          }

          return {
            ...prev,
            cards: newCards,
            selectedCard: resultCardIndex,
            pendingOperation: null,
          }
        } catch {
          showTemporaryMessage('❌ Invalid operation')
          return { ...prev, selectedCard: null, pendingOperation: null }
        }
      })
    },
    [phase, submitSolution, showTemporaryMessage],
  )

  useEffect(() => {
    if (gameState.pendingOperation !== null && gameState.selectedCard !== null) {
      const handleClick = (event: MouseEvent) => {
        const target = event.target as HTMLElement
        if (target.closest('.game-card') && !target.closest('.game-card.selected')) {
          const cardIndex = gameState.cards.findIndex((_, index) => target.closest(`[data-card-index="${index}"]`))
          if (cardIndex !== -1 && cardIndex !== gameState.selectedCard) {
            playSound(gameState.pendingOperation === '/' && gameState.cards[cardIndex]!.value === 0 ? 'wrong' : 'place')
            performOperation(cardIndex)
          }
        }
      }

      document.addEventListener('click', handleClick)
      return () => document.removeEventListener('click', handleClick)
    }
  }, [gameState.pendingOperation, gameState.selectedCard, gameState.cards, performOperation])

  const createRoom = async () => {
    if (!nameInput.trim()) {
      setError('Name is required')
      return
    }
    setError(null)
    setLoadingRoom(true)
    try {
      const response = await fetch('/api/game24/rooms', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ hostName: nameInput.trim() }),
      })
      const data = await response.json()
      if (!response.ok) {
        throw new Error(data.error || 'Failed to create room')
      }
      setPinInput(data.pin)
      setPlayerId(data.playerId)
      setHostId(data.hostId)
      saveSession({ pin: data.pin, playerId: data.playerId, hostId: data.hostId, playerName: nameInput.trim() })
      await loadRoomData(data.pin)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create room')
    } finally {
      setLoadingRoom(false)
    }
  }

  const joinRoom = async () => {
    if (!nameInput.trim() || !validateRoomPin(pinInput)) {
      setError('Valid name and 4-digit PIN required')
      return
    }
    setError(null)
    setLoadingRoom(true)
    try {
      const response = await fetch(`/api/game24/rooms/${pinInput}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'join', playerName: nameInput.trim() }),
      })
      const data = await response.json()
      if (!response.ok) {
        throw new Error(data.error || 'Failed to join room')
      }
      setPlayerId(data.playerId)
      saveSession({ pin: pinInput, playerId: data.playerId, playerName: nameInput.trim() })
      await loadRoomData(pinInput)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to join room')
    } finally {
      setLoadingRoom(false)
    }
  }

  const startGame = async () => {
    if (!pinInput || !playerId) return
    const response = await fetch(`/api/game24/rooms/${pinInput}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'start', playerId }),
    })
    const data = await response.json()
    if (!response.ok) {
      showTemporaryMessage(data.error || 'Failed to start')
      return
    }
    await loadRoomData(pinInput)
    // Broadcast so other players get instant sync (~50–100ms) without polling
    supabase.channel(`game24:room:${pinInput}`).send({ type: 'broadcast', event: 'game_started', payload: {} })
  }

  const playAgain = async () => {
    if (!pinInput || !playerId) return
    const response = await fetch(`/api/game24/rooms/${pinInput}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'play-again', playerId }),
    })
    const data = await response.json()
    if (!response.ok) {
      showTemporaryMessage(data.error || 'Failed to reset')
      return
    }
    setHostId(data.hostId ?? null)
    setPlayerId(data.playerId ?? playerId)
    saveSession({ hostId: data.hostId ?? null, playerId: data.playerId ?? playerId })
    await loadRoomData(pinInput)
  }

  const leaveRoom = useCallback(async () => {
    if (!pinInput || !playerId) return
    await fetch(`/api/game24/rooms/${pinInput}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'leave', playerId }),
    })
    setRoom(null)
    setPlayers([])
    setRound(null)
    setPinInput('')
    setPlayerId(null)
    setHostId(null)
    saveSession({ pin: '', playerId: '', hostId: '' })
  }, [pinInput, playerId, saveSession])

  const sortedPlayers = useMemo(() => {
    const list = [...players]
    list.sort((a, b) => {
      if (b.score === a.score) return a.name.localeCompare(b.name)
      return (b.score ?? 0) - (a.score ?? 0)
    })
    return list
  }, [players])

  const renderCardAtPosition = useCallback(
    (position: number) => {
      const cardIndex = gameState.cards.findIndex((card) => card.position === position)

      if (cardIndex === -1) {
        return <div key={position} className="game-card empty" style={{ opacity: 0, pointerEvents: 'none' }} />
      }

      const card = gameState.cards[cardIndex]
      if (!card) {
        return <div key={position} className="game-card empty" style={{ opacity: 0, pointerEvents: 'none' }} />
      }

      const isSelected = gameState.selectedCard === cardIndex
      const isResult = card.isResult
      const isPending = gameState.pendingOperation !== null && gameState.selectedCard === cardIndex

      let cardClass = 'game-card'
      if (isSelected) cardClass += ' selected'
      if (isResult) cardClass += ' result'
      if (isPending) cardClass += ' pending'

      return (
        <button
          key={position}
          className={cardClass}
          onClick={() => selectCard(cardIndex)}
          data-card-index={cardIndex}
          disabled={phase !== 'active'}
        >
          <div className="card-content">
            <span className="card-number">{card.value}</span>
            {isResult && <div className="card-expression">{card.expression}</div>}
          </div>
        </button>
      )
    },
    [gameState.cards, gameState.selectedCard, gameState.pendingOperation, selectCard, phase],
  )

  // Practice mode helpers (offline, no timer, hint enabled)
  const generatePractice = useCallback(() => {
    let numbers = [4, 6, 8, 1]
    const maxAttempts = 80
    for (let i = 0; i < maxAttempts; i++) {
      const candidate = Array.from({ length: 4 }, () => Math.floor(Math.random() * 9) + 1)
      if (solver.hasSolution(candidate)) {
        numbers = candidate
        break
      }
    }
    setPracticeDealt(0)
    setPracticeNumbers(numbers)
    setPracticeCards(buildCards(numbers))
    setPracticeSelected(null)
    setPracticePendingOp(null)
  }, [solver])

  // Prefills the saved session and deals a random practice hand once on the client, after hydration
  const hydrated = useSyncExternalStore(
    () => () => {},
    () => true,
    () => false,
  )
  const [restored, setRestored] = useState(false)
  if (hydrated && !restored) {
    setRestored(true)
    const savedPin = sessionStorage.getItem('game24_pin') || ''
    const savedPlayerId = sessionStorage.getItem('game24_playerId') || ''
    const savedHostId = sessionStorage.getItem('game24_hostId') || ''
    const savedName = getDevicePlayer()?.name || sessionStorage.getItem('game24_playerName') || ''

    // Prefill but do NOT auto-rejoin; require explicit join/resume.
    if (savedPin && savedPlayerId) {
      setPinInput(savedPin)
      setPlayerId(savedPlayerId)
      setHostId(savedHostId || null)
    }
    restoreName(savedName)
    generatePractice()
  }

  useEffect(() => {
    return () => {
      if (practiceMessageRef.current) clearTimeout(practiceMessageRef.current)
    }
  }, [])

  // Deals a new practice hand with a sound, for the new-puzzle button, its hotkey and the post-solve deal.
  const dealPractice = useCallback(() => {
    playSound('deal')
    generatePractice()
  }, [generatePractice])

  const performPractice = useCallback(
    (secondIndex: number) => {
      if (practiceSelected === null || practicePendingOp === null) return
      setPracticeCards((prev) => {
        const firstCard = prev[practiceSelected]
        const secondCard = prev[secondIndex]
        if (!firstCard || !secondCard) return prev

        let result: number
        let expression: string

        switch (practicePendingOp) {
          case '+':
            result = firstCard.value + secondCard.value
            expression = `(${firstCard.expression} + ${secondCard.expression})`
            break
          case '-':
            result = firstCard.value - secondCard.value
            expression = `(${firstCard.expression} - ${secondCard.expression})`
            break
          case '*':
            result = firstCard.value * secondCard.value
            expression = `(${firstCard.expression} × ${secondCard.expression})`
            break
          case '/':
            if (secondCard.value === 0) {
              showTemporaryMessage('❌ Cannot divide by zero!')
              setPracticeSelected(null)
              setPracticePendingOp(null)
              return prev
            }
            result = firstCard.value / secondCard.value
            expression = `(${firstCard.expression} ÷ ${secondCard.expression})`
            break
          default:
            return prev
        }

        const updated = prev
          .map((card, i) => {
            if (i === practiceSelected) return null
            if (i === secondIndex) {
              return { value: result, expression, isResult: true, position: card.position }
            }
            return card
          })
          .filter((card): card is Card => card !== null)

        const solved = updated.length === 1 && Math.abs(updated[0]!.value - 24) < 0.001
        if (solved) {
          // A solve without the shown solution counts on the Games leaderboard.
          if (practiceDealt > 0) {
            setPracticeDealt(-1)
            postSoloRun({
              game: '24',
              startedAt: new Date(practiceDealt).toISOString(),
              ms: Date.now() - practiceDealt,
              numbers: practiceNumbers,
              expression: updated[0]!.expression,
            })
          }
          setOfflineScore((prev) => prev + 1)
          practiceMessageRef.current = setTimeout(() => {
            showTemporaryMessage('Solved! New puzzle coming up.', 1800)
            dealPractice()
          }, 100)
        }

        setPracticeSelected(updated.findIndex((c) => c.position === secondCard.position))
        setPracticePendingOp(null)
        return updated
      })
    },
    [practicePendingOp, practiceSelected, practiceNumbers, practiceDealt, dealPractice, showTemporaryMessage],
  )

  const selectPracticeCard = useCallback(
    (index: number) => {
      if (!practiceDealt) setPracticeDealt(Date.now())
      playSound('tap')
      if (practicePendingOp !== null && practiceSelected !== null && index !== practiceSelected) {
        playSound(practicePendingOp === '/' && practiceCards[index]?.value === 0 ? 'wrong' : 'place')
        performPractice(index)
        return
      }
      setPracticeSelected((prev) => (prev === index && practicePendingOp === null ? null : index))
    },
    [practicePendingOp, practiceSelected, practiceDealt, practiceCards, performPractice],
  )

  const addPracticeOp = useCallback(
    (op: string) => {
      if (practiceSelected === null) return
      playSound('tick')
      setPracticePendingOp(op)
    },
    [practiceSelected],
  )

  useEffect(() => {
    return () => {
      if (practiceMessageRef.current) clearTimeout(practiceMessageRef.current)
    }
  }, [])

  const renderPracticeCard = useCallback(
    (position: number) => {
      const cardIndex = practiceCards.findIndex((card) => card.position === position)
      if (cardIndex === -1) {
        return <div key={position} className="game-card empty" style={{ opacity: 0, pointerEvents: 'none' }} />
      }
      const card = practiceCards[cardIndex]
      if (!card) {
        return <div key={position} className="game-card empty" style={{ opacity: 0, pointerEvents: 'none' }} />
      }
      const isSelected = practiceSelected === cardIndex
      const isResult = card.isResult
      const isPending = practicePendingOp !== null && practiceSelected === cardIndex
      let cardClass = 'game-card practice-card'
      if (isSelected) cardClass += ' selected'
      if (isResult) cardClass += ' result'
      if (isPending) cardClass += ' pending'
      return (
        <button
          key={position}
          className={cardClass}
          onClick={() => selectPracticeCard(cardIndex)}
          data-practice-index={cardIndex}
        >
          <div className="card-content">
            <span className="card-number">{card.value}</span>
            {isResult && <div className="card-expression">{card.expression}</div>}
          </div>
        </button>
      )
    },
    [practiceCards, practicePendingOp, practiceSelected, selectPracticeCard],
  )

  const showPracticeSolution = useCallback(() => {
    setPracticeDealt(-1)
    const solution = solver.getSolution(practiceNumbers)
    if (solution) {
      showTemporaryMessage(`Solution: ${solution}`)
    } else {
      showTemporaryMessage('No solution found')
    }
  }, [practiceNumbers, solver, showTemporaryMessage])

  // 1-4 pick the card in that seat, + - * / (or X) pick the operator, Backspace or Escape drops the selection,
  // R starts the puzzle over and N deals a new practice puzzle.
  useHotkeys((k) => {
    const press = (sel: string, n = 0) => {
      const el = document.querySelectorAll<HTMLButtonElement>(sel)[n]
      if (el?.tagName === 'BUTTON' && !el.disabled) el.click()
      return true
    }
    if (/^[1-4]$/.test(k)) return press('.game-board > *', Number(k) - 1)
    const op = { '+': 'plus', '=': 'plus', '-': 'minus', '*': 'multiply', x: 'multiply', '/': 'divide' }[k]
    if (op) return press(`.operator-btn.${op}`)
    if (k === 'r') return (resetSelections(), true)
    if (k === 'n' && phase !== 'active') return (dealPractice(), true)
    if (k === 'Backspace' || k === 'Escape') {
      if (phase === 'active') clearSelections()
      else {
        setPracticeSelected(null)
        setPracticePendingOp(null)
      }
      return true
    }
  })

  // Plays state-change cues once per change: solved practice, last-5s ticks, round start and finish.
  const prevScoreRef = useRef(0)
  const prevRoundKeyRef = useRef('')
  const tickSecs = room?.status === 'active' ? Math.ceil(roundRemainingMs / 1000) : 0
  useEffect(() => {
    if (offlineScore > prevScoreRef.current) playSound('correct', { step: offlineScore - 1 })
    prevScoreRef.current = offlineScore
  }, [offlineScore])
  useEffect(() => {
    if (tickSecs >= 1 && tickSecs <= 5) playSound('tick', { step: 5 - tickSecs })
  }, [tickSecs])
  useEffect(() => {
    const key = room ? `${room.status}:${room.round_number}` : ''
    if (prevRoundKeyRef.current && key !== prevRoundKeyRef.current) {
      if (room?.status === 'active') playSound('deal')
      else if (room?.status === 'finished') playSound('win')
    }
    prevRoundKeyRef.current = key
  }, [room])

  const roundProgressRatio =
    room?.status === 'active' && GAME24_ROUND_DURATION_MS > 0
      ? Math.max(0, Math.min(1, roundRemainingMs / GAME24_ROUND_DURATION_MS))
      : 0

  const displayedScore =
    room && room.status !== 'waiting' ? (players.find((p) => p.player_id === playerId)?.score ?? 0) : offlineScore

  return (
    <div className="flex items-start lg:items-center">
      <div
        className={`mx-auto flex w-full max-w-6xl flex-col gap-6 px-3 sm:px-4 ${notebookLayout ? 'py-4 lg:py-6' : 'py-10 lg:py-14'}`}
      >
        <div className="order-1 grid grid-cols-[minmax(0,1fr)] gap-6 lg:grid-cols-[320px_1fr]">
          <aside
            className="order-2 rounded-lg border p-4 shadow-sm lg:order-1"
            style={{ backgroundColor: 'var(--ink-paper)', borderColor: 'var(--ink-border)', color: 'var(--ink-text)' }}
          >
            {!room && (
              <div className="space-y-4">
                <div>
                  <div className="mb-1 text-sm" style={{ color: 'var(--ink-muted)' }}>
                    Name
                  </div>
                  <input
                    value={nameInput}
                    onChange={(e) => setNameInput(e.target.value)}
                    className="w-full rounded border px-3 py-2 focus:ring-2 focus:ring-[var(--ink-accent)] focus:outline-none"
                    style={{
                      backgroundColor: 'var(--ink-bg)',
                      borderColor: 'var(--ink-border)',
                      color: 'var(--ink-text)',
                    }}
                    placeholder="Enter your name"
                  />
                </div>
                <div className="flex items-end gap-2">
                  <div className="flex-1">
                    <div className="mb-1 text-sm" style={{ color: 'var(--ink-muted)' }}>
                      Room PIN
                    </div>
                    <input
                      value={pinInput}
                      onChange={(e) => setPinInput(e.target.value.replace(/\D/g, '').slice(0, 4))}
                      maxLength={4}
                      className="w-full rounded border px-3 py-2 focus:ring-2 focus:ring-[var(--ink-accent)] focus:outline-none"
                      style={{
                        backgroundColor: 'var(--ink-bg)',
                        borderColor: 'var(--ink-border)',
                        color: 'var(--ink-text)',
                      }}
                      placeholder="1234"
                    />
                  </div>
                  <button
                    onClick={joinRoom}
                    disabled={loadingRoom}
                    className="rounded px-3 py-2 text-white disabled:opacity-50"
                    style={{ backgroundColor: 'var(--ink-accent)' }}
                  >
                    Join
                  </button>
                </div>
                <button
                  onClick={createRoom}
                  disabled={loadingRoom}
                  className="w-full rounded px-3 py-2 text-white disabled:opacity-50"
                  style={{ backgroundColor: 'rgb(22 101 52)' }}
                >
                  Create Room
                </button>
                {error && <div className="text-sm text-red-600">{error}</div>}
              </div>
            )}

            {room && (
              <div className="space-y-4">
                <div>
                  <div className="text-sm" style={{ color: 'var(--ink-muted)' }}>
                    Room PIN
                  </div>
                  <div className="text-3xl font-bold tracking-widest">{room.pin}</div>
                  <div className="mt-1 text-xs" style={{ color: 'var(--ink-muted)' }}>
                    Share the PIN to let others join
                  </div>
                </div>

                <div className="flex items-center justify-between">
                  <div className="text-sm" style={{ color: 'var(--ink-muted)' }}>
                    Status
                  </div>
                  <div className="text-sm font-semibold">
                    {room.status === 'waiting' && 'Waiting'}
                    {room.status === 'active' && `Round ${room.round_number}/${GAME24_MAX_ROUNDS}`}
                    {room.status === 'intermission' && 'Intermission'}
                    {room.status === 'finished' && 'Finished'}
                  </div>
                </div>

                <div>
                  <div className="mb-2 flex items-center justify-between">
                    <div className="text-lg font-semibold">
                      Players ({players.length}/{room.max_players ?? GAME24_MAX_PLAYERS})
                    </div>
                    {isHost && <span className="rounded bg-green-600 px-2 py-1 text-xs">Host</span>}
                  </div>
                  <div className="max-h-64 space-y-2 overflow-y-auto pr-1">
                    {sortedPlayers.map((p) => {
                      const roundScore = roundScores[p.player_id]
                      const showRoundScore = roundScore !== undefined && roundScore > 0 && room.status !== 'waiting'
                      return (
                        <div
                          key={p.player_id}
                          className={`flex items-center justify-between rounded-lg border px-3 py-2 ${
                            p.player_id === room.host_id ? 'border-green-500/50' : ''
                          }`}
                          style={{
                            backgroundColor: 'var(--ink-bg)',
                            borderColor: p.player_id === room.host_id ? undefined : 'var(--ink-border)',
                          }}
                        >
                          <div className="flex items-center gap-2">
                            <div className="truncate font-semibold" style={{ color: 'var(--ink-text)' }}>
                              {here.has(p.player_id) && <HereDot name={p.name} />}
                              {p.name}
                            </div>
                            {p.player_id === room.host_id && (
                              <span className="rounded bg-green-600 px-2 py-0.5 text-xs text-white">Host</span>
                            )}
                          </div>
                          <div
                            className="flex items-center gap-1 font-mono text-sm"
                            style={{ color: 'var(--ink-muted)' }}
                          >
                            <span>{p.score ?? 0}</span>
                            {showRoundScore && <span className="font-semibold text-green-700">+{roundScore}</span>}
                          </div>
                        </div>
                      )
                    })}
                    {players.length === 0 && (
                      <div className="text-sm" style={{ color: 'var(--ink-muted)' }}>
                        No players yet
                      </div>
                    )}
                  </div>
                </div>

                {room.status === 'waiting' && (
                  <button
                    onClick={startGame}
                    disabled={players.length < 1 || loadingRoom}
                    className="w-full rounded py-2 font-semibold text-white disabled:opacity-50"
                    style={{ backgroundColor: 'var(--ink-accent)' }}
                  >
                    {players.length < 1 ? 'Need at least 1 player' : 'Start Game'}
                  </button>
                )}

                {room.status === 'finished' && (
                  <button
                    onClick={playAgain}
                    className="w-full rounded py-2 font-semibold text-white"
                    style={{ backgroundColor: 'var(--ink-accent)' }}
                  >
                    Play Again
                  </button>
                )}

                {room && (
                  <button
                    onClick={() => leaveRoom()}
                    className="w-full rounded border py-2 font-semibold"
                    style={{
                      backgroundColor: 'var(--ink-paper)',
                      borderColor: 'var(--ink-border)',
                      color: 'var(--ink-text)',
                    }}
                  >
                    Leave Room
                  </button>
                )}

                {error && <div className="text-sm text-red-600">{error}</div>}
              </div>
            )}
          </aside>

          <main
            className="relative order-1 overflow-hidden rounded-lg border p-3 shadow-sm sm:p-4 lg:order-2"
            style={{ backgroundColor: 'var(--ink-paper)', borderColor: 'var(--ink-border)', color: 'var(--ink-text)' }}
          >
            <div className="mb-4 flex items-center gap-2">
              <div
                className="flex h-11 items-center gap-2 rounded-lg px-3"
                style={{ backgroundColor: 'var(--ink-bg)' }}
              >
                <span className="text-sm font-semibold" style={{ color: 'var(--ink-muted)' }}>
                  {room && room.status !== 'waiting' ? 'Score' : 'Solved'}
                </span>
                <span className="text-xl font-bold tabular-nums">{displayedScore}</span>
              </div>
              <div className="ml-auto flex gap-2">
                {TOOLBAR.filter((b) => b.key === 'reset' || phase !== 'active').map((b) => (
                  <button
                    key={b.label}
                    onClick={() =>
                      b.key === 'reset' ? resetSelections() : b.key === 'new' ? dealPractice() : showPracticeSolution()
                    }
                    className="flex h-11 w-11 items-center justify-center rounded-lg border hover:opacity-80"
                    style={{
                      backgroundColor: 'var(--ink-bg)',
                      borderColor: 'var(--ink-border)',
                      color: 'var(--ink-text)',
                    }}
                    aria-label={b.label}
                    title={b.label}
                    data-keys={b.keys}
                  >
                    <svg
                      width="22"
                      height="22"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      aria-hidden="true"
                    >
                      <path d={b.d} />
                    </svg>
                  </button>
                ))}
              </div>
            </div>

            {(room?.status === 'active' || room?.status === 'intermission') && (
              <>
                <div className="mb-4 flex items-center justify-between">
                  <div className="text-lg font-semibold">
                    {room?.status === 'active' ? `Round ${room.round_number}/${GAME24_MAX_ROUNDS}` : 'Intermission'}
                  </div>
                  <div className="text-sm" style={{ color: 'var(--ink-muted)' }}>
                    {room?.status === 'intermission'
                      ? `Next round in ${formatSeconds(intermissionRemainingMs / 1000)}s`
                      : ''}
                  </div>
                </div>

                <div
                  className="mb-4 h-2 w-full overflow-hidden rounded-full"
                  style={{ backgroundColor: 'var(--ink-border)' }}
                >
                  <div
                    className="h-full transition-all"
                    style={{
                      width: `${roundProgressRatio * 100}%`,
                      transition: 'width 0.18s linear',
                      backgroundColor: 'var(--ink-accent)',
                    }}
                  />
                </div>
              </>
            )}

            {room?.status === 'intermission' && (
              <div
                className="absolute inset-0 z-10 flex flex-col items-center justify-center gap-4 rounded-lg"
                style={{ backgroundColor: 'rgba(0,0,0,0.6)' }}
              >
                <div className="text-2xl font-bold text-white">Scores</div>
                <div className="w-full max-w-md space-y-2">
                  {sortedPlayers.map((p, idx) => {
                    const roundScore = roundScores[p.player_id]
                    const showRoundScore = roundScore !== undefined && roundScore > 0
                    return (
                      <div
                        key={p.player_id}
                        className="flex items-center justify-between rounded border border-white/10 bg-white/10 px-3 py-2"
                      >
                        <div className="flex items-center gap-2">
                          <span className="w-6 text-right text-sm text-gray-300">{idx + 1}.</span>
                          <span className="font-semibold">{p.name}</span>
                        </div>
                        <span className="flex items-center gap-2 font-mono text-sm">
                          <span>{p.score ?? 0}</span>
                          {showRoundScore && <span className="font-semibold text-green-300">+{roundScore}</span>}
                        </span>
                      </div>
                    )
                  })}
                </div>
                <div className="text-sm text-white/80">Next round auto-starts</div>
              </div>
            )}

            {room?.status === 'finished' && (
              <div
                className="absolute inset-0 z-20 flex flex-col items-center justify-center gap-4 rounded-lg"
                style={{ backgroundColor: 'rgba(0,0,0,0.75)' }}
              >
                <div className="text-3xl font-bold text-white">Final Rankings</div>
                <div className="w-full max-w-md space-y-2">
                  {sortedPlayers.map((p, idx) => {
                    const correct = playerCorrectCounts[p.player_id] ?? 0
                    const total = room?.round_number ?? GAME24_MAX_ROUNDS
                    return (
                      <div
                        key={p.player_id}
                        className="flex items-center justify-between rounded border px-3 py-2"
                        style={{ backgroundColor: 'var(--ink-paper)', borderColor: 'var(--ink-border)' }}
                      >
                        <div className="flex items-center gap-2">
                          <span className="w-6 text-right text-sm" style={{ color: 'var(--ink-muted)' }}>
                            {idx + 1}.
                          </span>
                          <span className="font-semibold" style={{ color: 'var(--ink-text)' }}>
                            {p.name}
                          </span>
                          <span className="text-sm" style={{ color: 'var(--ink-muted)' }}>
                            ({correct}/{total})
                          </span>
                        </div>
                        <span className="font-mono text-sm">{p.score ?? 0}</span>
                      </div>
                    )
                  })}
                </div>
                <button
                  onClick={playAgain}
                  className="rounded px-4 py-2 font-semibold text-white"
                  style={{ backgroundColor: 'var(--ink-accent)' }}
                >
                  Play Again
                </button>
              </div>
            )}

            <div className="mx-auto max-w-xl sm:p-4">
              <div
                onClick={(e) => {
                  const t = e.target as HTMLElement
                  if (t.closest('.game-card') || t.closest('.operator-btn') || t.closest('button') || t.closest('a'))
                    return
                  if (phase === 'active') clearSelections()
                  else if (practiceSelected !== null || practicePendingOp !== null) {
                    setPracticeSelected(null)
                    setPracticePendingOp(null)
                  }
                }}
              >
                {phase === 'active' ? (
                  <>
                    <div className="game-board mb-4">
                      {[0, 1, 2, 3].map((position) => renderCardAtPosition(position))}
                    </div>
                    <div className="mx-auto mb-4 flex max-w-[26rem] justify-between gap-2 px-1 sm:justify-center sm:gap-4">
                      {OPERATORS.map(({ op, class: className, symbol }) => (
                        <button
                          key={op}
                          className={`operator-btn ${className} ${gameState.pendingOperation === op ? 'selected' : ''}`}
                          onClick={() => addOperator(op)}
                          aria-label={`${op} operator`}
                          data-keys={op}
                          disabled={phase !== 'active'}
                        >
                          {symbol}
                        </button>
                      ))}
                    </div>
                    {hasSubmitted && (
                      <div className="text-center text-sm" style={{ color: 'var(--ink-muted)' }}>
                        Submitted. Waiting for the round to end.
                      </div>
                    )}
                  </>
                ) : (
                  <>
                    <div className="game-board mb-4">
                      {[0, 1, 2, 3].map((position) => renderPracticeCard(position))}
                    </div>
                    <div className="mx-auto mb-4 flex max-w-[26rem] justify-between gap-2 px-1 sm:justify-center sm:gap-4">
                      {OPERATORS.map(({ op, class: className, symbol }) => (
                        <button
                          key={op}
                          className={`operator-btn ${className} ${practicePendingOp === op ? 'selected' : ''}`}
                          onClick={() => addPracticeOp(op)}
                          aria-label={`${op} operator`}
                          data-keys={op}
                        >
                          {symbol}
                        </button>
                      ))}
                    </div>
                  </>
                )}
              </div>
            </div>
          </main>
        </div>
      </div>

      {message && (
        <div
          role="status"
          className="pointer-events-none fixed top-4 left-1/2 z-50 w-max max-w-[calc(100vw-2rem)] -translate-x-1/2 rounded-lg border px-4 py-2 text-center text-sm shadow-lg"
          style={{ backgroundColor: 'var(--ink-paper)', borderColor: 'var(--ink-border)', color: 'var(--ink-text)' }}
        >
          {message}
        </div>
      )}
    </div>
  )
}
