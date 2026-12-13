'use client'

import { undoable } from '@/components/UndoBar'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { JeopardyBoard, JeopardyClue } from '@/lib/jeopardy'
import { downloadBoard, getClueValue } from '@/lib/jeopardy'
import type { JeopardyOp } from '@/lib/jeopardy-ops'
import type { Collaborator, Lock, LockKey, SaveStatus } from '@/lib/jeopardy-collab'
import { initialsFrom } from '@/lib/jeopardy-identity'
import { playSound } from '@/lib/sound'

interface JeopardyEditorProps {
  board: JeopardyBoard
  sendOp: (op: JeopardyOp) => void
  onBack?: () => void
  onPlay?: () => void
  saveStatus?: SaveStatus
  updatedAt?: string | null
  lastEditor?: string
  collaborators?: Collaborator[]
  locks?: Record<LockKey, Lock>
  setLock?: (key: LockKey | null) => void
  identityName?: string
  shareUrl?: string
  onChangeName?: () => void
}

const lockKeyForCell = (col: number, row: number): LockKey => `clue:${col}:${row}`

const AUTOSAVE_DELAY_MS = 500

/** Debounce a value: returns the input value `delay`ms after the last update. Pairs with an effect that fires the autosave when the debounced value changes. */
function useDebounced<T>(value: T, delay: number): T {
  const [debounced, setDebounced] = useState(value)
  useEffect(() => {
    const t = setTimeout(() => setDebounced(value), delay)
    return () => clearTimeout(t)
  }, [value, delay])
  return debounced
}

export default function JeopardyEditor({
  board,
  sendOp,
  onBack,
  onPlay,
  saveStatus = 'idle',
  updatedAt,
  lastEditor,
  collaborators = [],
  locks = {},
  setLock,
  identityName,
  shareUrl,
  onChangeName,
}: JeopardyEditorProps) {
  const [dragCol, setDragCol] = useState<number | null>(null)
  const [modal, setModal] = useState<{ colIndex: number; rowIndex: number } | null>(null)
  const [focused, setFocused] = useState<{ colIndex: number; rowIndex: number }>({ colIndex: 0, rowIndex: 0 })
  const [shareToast, setShareToast] = useState<string | null>(null)
  const [, forceLabelTick] = useState(0)
  // Refresh "Saved Nm ago" label every 30s so it stays current without DB churn.
  useEffect(() => {
    const id = setInterval(() => forceLabelTick((n) => (n + 1) % 1_000_000), 30_000)
    return () => clearInterval(id)
  }, [])

  // Local mirror values for inputs the user may be actively typing into.
  // We keep them controlled-locally so remote updates don't clobber the caret.
  const [titleDraft, setTitleDraft] = useState(board.title)
  const titleFocusedRef = useRef(false)
  useEffect(() => {
    if (!titleFocusedRef.current) setTitleDraft(board.title)
  }, [board.title])

  /** Debounced autosave for board title — flushes 500ms after last keystroke so a closed tab doesn't lose the edit. */
  const debouncedTitle = useDebounced(titleDraft, AUTOSAVE_DELAY_MS)
  useEffect(() => {
    if (debouncedTitle !== board.title) sendOp({ kind: 'setBoardTitle', title: debouncedTitle })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [debouncedTitle])

  const [catDrafts, setCatDrafts] = useState<string[]>(() => board.categories.map((c) => c.title))
  const catFocusedRef = useRef<Set<number>>(new Set())
  /** The column whose title box has focus: its header stops being draggable while it does, since Safari drops and
   * stalls keystrokes in a text box inside a draggable, unselectable element. */
  const [editCol, setEditCol] = useState<number | null>(null)
  useEffect(() => {
    setCatDrafts((prev) => {
      const next = board.categories.map((c, i) =>
        catFocusedRef.current.has(i) && prev[i] !== undefined ? prev[i]! : c.title,
      )
      return next
    })
  }, [board.categories])

  /** Debounced autosave for each category title. Joined to a single string so the effect deps are stable. */
  const catDraftsKey = catDrafts.join('\u0000')
  const debouncedCatDraftsKey = useDebounced(catDraftsKey, AUTOSAVE_DELAY_MS)
  useEffect(() => {
    const drafts = debouncedCatDraftsKey.split('\u0000')
    drafts.forEach((v, i) => {
      const current = board.categories[i]?.title
      if (current !== undefined && v !== current) sendOp({ kind: 'setCategoryTitle', col: i, title: v })
    })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [debouncedCatDraftsKey])

  const rowsCount = useMemo(() => board.categories[0]?.clues.length ?? 5, [board])

  const openCell = useCallback(
    (colIndex: number, rowIndex: number) => {
      if (modal) return // already editing a cell — guard against losing unsaved work
      const key = lockKeyForCell(colIndex, rowIndex)
      if (locks[key]) return // someone else editing — block open
      setFocused({ colIndex, rowIndex })
      setModal({ colIndex, rowIndex })
      setLock?.(key)
    },
    [modal, locks, setLock],
  )

  // Keyboard navigation (no inputs/textareas).
  useEffect(() => {
    if (modal) return
    function onKeyDown(e: KeyboardEvent) {
      const target = e.target as HTMLElement | null
      if (target && (target.closest('input') || target.closest('textarea'))) return
      if (e.key === 'ArrowLeft') {
        e.preventDefault()
        setFocused((p) => ({ colIndex: Math.max(0, p.colIndex - 1), rowIndex: p.rowIndex }))
      } else if (e.key === 'ArrowRight') {
        e.preventDefault()
        setFocused((p) => ({ colIndex: Math.min(board.categories.length - 1, p.colIndex + 1), rowIndex: p.rowIndex }))
      } else if (e.key === 'ArrowUp') {
        e.preventDefault()
        setFocused((p) => ({ colIndex: p.colIndex, rowIndex: Math.max(0, p.rowIndex - 1) }))
      } else if (e.key === 'ArrowDown') {
        e.preventDefault()
        setFocused((p) => ({ colIndex: p.colIndex, rowIndex: Math.min(rowsCount - 1, p.rowIndex + 1) }))
      } else if (e.key === 'Tab') {
        e.preventDefault()
        const cols = board.categories.length
        if (e.shiftKey) {
          /** Reverse: up within column, wrap to bottom of previous column. */
          setFocused((p) => {
            const prevRow = p.rowIndex > 0 ? p.rowIndex - 1 : rowsCount - 1
            const prevCol = p.rowIndex > 0 ? p.colIndex : (p.colIndex - 1 + cols) % cols
            return { colIndex: prevCol, rowIndex: prevRow }
          })
        } else {
          setFocused((p) => {
            const nextRow = p.rowIndex < rowsCount - 1 ? p.rowIndex + 1 : 0
            const nextCol = p.rowIndex < rowsCount - 1 ? p.colIndex : (p.colIndex + 1) % cols
            return { colIndex: nextCol, rowIndex: nextRow }
          })
        }
      } else if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault()
        openCell(focused.colIndex, focused.rowIndex)
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [board.categories.length, rowsCount, focused, modal, openCell])

  const reorderColumns = useCallback(
    (from: number, to: number) => {
      if (from === to || from < 0 || to < 0) return
      sendOp({ kind: 'reorderCols', from, to })
    },
    [sendOp],
  )

  const closeCell = useCallback(() => {
    setModal(null)
    setLock?.(null)
  }, [setLock])

  const saveCell = useCallback(
    (colIndex: number, rowIndex: number, clue: JeopardyClue) => {
      sendOp({ kind: 'setClue', col: colIndex, row: rowIndex, question: clue.question, answer: clue.answer })
      playSound('correct')
      closeCell()
    },
    [sendOp, closeCell],
  )

  const handleShare = useCallback(async () => {
    const url = shareUrl || (typeof window !== 'undefined' ? window.location.href : '')
    if (!url) return
    try {
      if (navigator?.clipboard?.writeText) {
        await navigator.clipboard.writeText(url)
        setShareToast('Link copied — share with friends')
      } else {
        setShareToast(url)
      }
    } catch {
      setShareToast(url)
    }
    setTimeout(() => setShareToast(null), 2400)
  }, [shareUrl])

  // Ticks the clock that the relative "Saved Xm ago" label reads.
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 30_000)
    return () => clearInterval(t)
  }, [])

  const savedLabel = useMemo(() => {
    if (saveStatus === 'saving') return 'Saving…'
    if (saveStatus === 'error') return 'Save error'
    if (saveStatus === 'offline') return 'Offline'
    if (saveStatus === 'saved') return 'Saved'
    if (updatedAt) {
      const t = new Date(updatedAt).getTime()
      const diff = now - t
      if (diff < 60_000) return 'Saved just now'
      if (diff < 3_600_000) return `Saved ${Math.round(diff / 60_000)}m ago`
      return `Saved ${new Date(updatedAt).toLocaleString()}`
    }
    return ''
  }, [saveStatus, updatedAt, now])

  return (
    <div className="flex flex-col p-4">
      {shareToast && (
        <div
          className="fixed top-4 left-1/2 z-50 -translate-x-1/2 transform rounded-lg px-4 py-2 text-white shadow-lg"
          style={{ backgroundColor: 'rgb(22 101 52)' }}
        >
          {shareToast}
        </div>
      )}

      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          {onBack && (
            <button
              onClick={onBack}
              className="rounded-lg border px-4 py-2 hover:opacity-90"
              style={{
                backgroundColor: 'var(--ink-paper)',
                borderColor: 'var(--ink-border)',
                color: 'var(--ink-text)',
              }}
            >
              ← Back
            </button>
          )}
          <div className="text-xs sm:text-sm" style={{ color: 'var(--ink-muted)' }}>
            <span aria-live="polite">{savedLabel}</span>
            {lastEditor ? <span className="ml-2 hidden sm:inline">· last by {lastEditor}</span> : null}
          </div>
        </div>

        <div className="flex items-center gap-2">
          <CollaboratorChips collaborators={collaborators} selfName={identityName} onRenameSelf={onChangeName} />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex overflow-hidden rounded-lg border" style={{ borderColor: 'var(--ink-border)' }}>
            <button
              onClick={() => {
                sendOp({ kind: 'addRow' })
                playSound('place')
              }}
              className="px-3 py-2 hover:opacity-90"
              style={{ backgroundColor: 'var(--ink-paper)', color: 'var(--ink-text)' }}
              title="Add row"
            >
              + Row
            </button>
            <button
              onClick={() => {
                if (rowsCount <= 1) return
                // The shared removal waits for the undo window, since it deletes clues for everyone.
                undoable('Removing the bottom row for everyone', {
                  commit: () => {
                    sendOp({ kind: 'removeRow' })
                  },
                  undo: () => {},
                })
              }}
              className="border-l px-3 py-2 hover:opacity-90"
              style={{
                backgroundColor: 'var(--ink-paper)',
                borderColor: 'var(--ink-border)',
                color: 'var(--ink-text)',
              }}
              title="Remove bottom row"
            >
              − Row
            </button>
          </div>
          <div className="inline-flex overflow-hidden rounded-lg border" style={{ borderColor: 'var(--ink-border)' }}>
            <button
              onClick={() => {
                sendOp({ kind: 'addCol' })
                playSound('place')
              }}
              className="px-3 py-2 hover:opacity-90"
              style={{ backgroundColor: 'var(--ink-paper)', color: 'var(--ink-text)' }}
              title="Add category column"
            >
              + Col
            </button>
            <button
              onClick={() => {
                if (board.categories.length <= 1) return
                undoable('Removing the last category for everyone', {
                  commit: () => {
                    sendOp({ kind: 'removeCol' })
                  },
                  undo: () => {},
                })
              }}
              className="border-l px-3 py-2 hover:opacity-90"
              style={{
                backgroundColor: 'var(--ink-paper)',
                borderColor: 'var(--ink-border)',
                color: 'var(--ink-text)',
              }}
              title="Remove last category"
            >
              − Col
            </button>
          </div>
          <button
            onClick={() => downloadBoard(board)}
            className="rounded-lg border px-3 py-2 hover:opacity-90"
            style={{ backgroundColor: 'var(--ink-paper)', borderColor: 'var(--ink-border)', color: 'var(--ink-text)' }}
            title="Download JSON backup"
          >
            ⬇ JSON
          </button>
          <button
            onClick={handleShare}
            className="rounded-lg border px-3 py-2 hover:opacity-90"
            style={{ backgroundColor: 'var(--ink-paper)', borderColor: 'var(--ink-border)', color: 'var(--ink-text)' }}
            title="Copy shareable link"
          >
            🔗 Share
          </button>
          {onPlay && (
            <button
              onClick={() => {
                playSound('whoosh')
                onPlay()
              }}
              className="rounded-lg px-4 py-2 text-white hover:opacity-90"
              style={{ backgroundColor: 'rgb(22 101 52)' }}
            >
              Play ▶
            </button>
          )}
        </div>
      </div>

      <div className="mx-auto w-full max-w-6xl">
        <input
          value={titleDraft}
          maxLength={120}
          onFocus={() => {
            titleFocusedRef.current = true
          }}
          onBlur={() => {
            titleFocusedRef.current = false
            if (titleDraft !== board.title) sendOp({ kind: 'setBoardTitle', title: titleDraft })
          }}
          onChange={(e) => setTitleDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') (e.currentTarget as HTMLInputElement).blur()
          }}
          className="mb-6 w-full border-b bg-transparent pb-2 text-center text-2xl font-bold wrap-anywhere outline-none sm:text-3xl md:text-4xl"
          style={{ borderColor: 'var(--ink-border)', color: 'var(--ink-text)' }}
        />

        <div className="smooth-scroll-x">
          <div style={{ minWidth: `${board.categories.length * 90}px` }}>
            <div className="grid" style={{ gridTemplateColumns: `repeat(${board.categories.length}, minmax(0, 1fr))` }}>
              {board.categories.map((cat, colIndex) => (
                <div
                  key={colIndex}
                  className="rounded-t-lg border px-2 py-2 text-center text-xs font-semibold tracking-wide uppercase sm:text-sm md:text-lg"
                  style={{
                    borderColor: 'var(--ink-border)',
                    backgroundColor: 'var(--ink-paper)',
                    color: 'var(--ink-text)',
                  }}
                  draggable={editCol !== colIndex}
                  onDragStart={(e) => {
                    // Carries no text, so a drop on a header's title box can't paste the dragged title into it.
                    e.dataTransfer.clearData()
                    e.dataTransfer.setData('application/x-jeopardy-col', String(colIndex))
                    e.dataTransfer.effectAllowed = 'move'
                    setDragCol(colIndex)
                  }}
                  onDragEnd={() => setDragCol(null)}
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={(e) => {
                    // Stops the browser's own drop, which typed the dragged text into the title box under it.
                    e.preventDefault()
                    if (dragCol !== null) reorderColumns(dragCol, colIndex)
                    setDragCol(null)
                  }}
                >
                  <input
                    value={catDrafts[colIndex] ?? cat.title}
                    maxLength={80}
                    onFocus={() => {
                      catFocusedRef.current.add(colIndex)
                      setEditCol(colIndex)
                    }}
                    onBlur={() => {
                      catFocusedRef.current.delete(colIndex)
                      setEditCol((c) => (c === colIndex ? null : c))
                      const v = catDrafts[colIndex] ?? cat.title
                      if (v !== cat.title) sendOp({ kind: 'setCategoryTitle', col: colIndex, title: v })
                    }}
                    onChange={(e) =>
                      setCatDrafts((prev) => {
                        const next = [...prev]
                        next[colIndex] = e.target.value
                        return next
                      })
                    }
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') (e.currentTarget as HTMLInputElement).blur()
                    }}
                    className="w-full bg-transparent text-center wrap-anywhere outline-none"
                    style={{ color: 'var(--ink-text)' }}
                  />
                </div>
              ))}
            </div>

            <div className="grid" style={{ gridTemplateColumns: `repeat(${board.categories.length}, minmax(0, 1fr))` }}>
              {board.categories.map((cat, colIndex) => (
                <div
                  key={colIndex}
                  className="grid"
                  style={{ gridTemplateRows: `repeat(${rowsCount}, minmax(0, 1fr))` }}
                >
                  {Array.from({ length: rowsCount }, (_, rowIndex) => {
                    const value = getClueValue(board, rowIndex)
                    const clue = cat.clues[rowIndex]
                    const isFocused = focused.colIndex === colIndex && focused.rowIndex === rowIndex
                    const lock = locks[lockKeyForCell(colIndex, rowIndex)]
                    const filled = !!(clue?.question?.trim() || clue?.answer?.trim())
                    return (
                      <button
                        key={rowIndex}
                        onClick={() => openCell(colIndex, rowIndex)}
                        disabled={!!lock}
                        className="relative flex h-20 items-center justify-center rounded-b-lg border text-2xl font-extrabold select-none disabled:cursor-not-allowed sm:h-24 md:h-28 md:text-3xl lg:h-32"
                        style={{
                          borderColor: lock ? lock.color : 'var(--ink-border)',
                          backgroundColor: isFocused && !lock ? 'var(--ink-accent)' : 'var(--ink-paper)',
                          color: isFocused && !lock ? 'white' : 'var(--ink-text)',
                          boxShadow: lock ? `inset 0 0 0 2px ${lock.color}` : undefined,
                          opacity: lock ? 0.7 : 1,
                        }}
                        title={lock ? `${lock.name} is editing` : undefined}
                      >
                        {lock ? (
                          <span className="flex flex-col items-center gap-1">
                            <Avatar color={lock.color} name={lock.name} small />
                            <span className="text-xs font-normal" style={{ color: 'var(--ink-muted)' }}>
                              editing
                            </span>
                          </span>
                        ) : filled ? (
                          <span
                            className="px-2 text-xs sm:text-sm"
                            style={{ color: isFocused ? 'rgba(255,255,255,0.85)' : 'var(--ink-muted)' }}
                          >
                            Edit · ${value}
                          </span>
                        ) : (
                          <span>${value}</span>
                        )}
                      </button>
                    )
                  })}
                </div>
              ))}
            </div>
          </div>
        </div>

        <div className="mt-6 text-center text-sm" style={{ color: 'var(--ink-muted)' }}>
          Drag headers to reorder · Arrows navigate · Tab / Shift+Tab cycle · Space/Return open · Esc close ·
          Cmd/Ctrl+Enter save
        </div>
      </div>

      {modal && (
        <CellModal
          key={`${modal.colIndex}:${modal.rowIndex}`}
          value={getClueValue(board, modal.rowIndex)}
          categoryTitle={board.categories[modal.colIndex]?.title ?? ''}
          clue={board.categories[modal.colIndex]?.clues[modal.rowIndex] ?? { question: '', answer: '' }}
          onClose={closeCell}
          onSave={(clue) => saveCell(modal.colIndex, modal.rowIndex, clue)}
          onAutosave={(clue) =>
            sendOp({
              kind: 'setClue',
              col: modal.colIndex,
              row: modal.rowIndex,
              question: clue.question,
              answer: clue.answer,
            })
          }
        />
      )}
    </div>
  )
}

function CollaboratorChips({
  collaborators,
  selfName,
  onRenameSelf,
}: {
  collaborators: Collaborator[]
  selfName?: string | undefined
  onRenameSelf?: (() => void) | undefined
}) {
  if (!collaborators.length) return null
  const sorted = [...collaborators].sort((a, b) => a.online_at.localeCompare(b.online_at))
  return (
    <div className="flex items-center -space-x-2">
      {sorted.slice(0, 6).map((c) => {
        const isSelf = c.name === selfName
        const baseStyle = { width: 28, height: 28, backgroundColor: c.color, borderColor: 'var(--ink-paper)' } as const
        const tooltip = `${c.name}${isSelf ? ' (you) · click to rename' : ''}`
        const initials = initialsFrom(c.name)
        if (isSelf && onRenameSelf) {
          return (
            <button
              key={c.id}
              onClick={onRenameSelf}
              className="flex cursor-pointer items-center justify-center rounded-full border-2 text-xs font-bold text-white transition-transform hover:scale-110"
              style={baseStyle}
              title={tooltip}
            >
              {initials}
            </button>
          )
        }
        return (
          <div
            key={c.id}
            className="flex items-center justify-center rounded-full border-2 text-xs font-bold text-white"
            style={baseStyle}
            title={tooltip}
          >
            {initials}
          </div>
        )
      })}
      {sorted.length > 6 && (
        <div className="ml-3 text-xs" style={{ color: 'var(--ink-muted)' }}>
          +{sorted.length - 6}
        </div>
      )}
    </div>
  )
}

function Avatar({ color, name, small }: { color: string; name: string; small?: boolean }) {
  const size = small ? 20 : 28
  return (
    <span
      className="inline-flex items-center justify-center rounded-full font-bold text-white"
      style={{ width: size, height: size, backgroundColor: color, fontSize: small ? 10 : 12 }}
    >
      {initialsFrom(name)}
    </span>
  )
}

function CellModal({
  value,
  categoryTitle,
  clue,
  onClose,
  onSave,
  onAutosave,
}: {
  value: number
  categoryTitle: string
  clue: JeopardyClue
  onClose: () => void
  onSave: (clue: JeopardyClue) => void
  onAutosave: (clue: JeopardyClue) => void
}) {
  const initialQ = clue?.question ?? ''
  const initialA = clue?.answer ?? ''
  const [q, setQ] = useState(initialQ)
  const [a, setA] = useState(initialA)
  const qRef = useRef<HTMLTextAreaElement>(null)
  const qaRef = useRef<{ q: string; a: string }>({ q, a })
  /** Track what's already been persisted so we don't re-fire autosave for echoes from the server. */
  const lastSavedRef = useRef<{ q: string; a: string }>({ q: initialQ, a: initialA })

  useEffect(() => {
    qaRef.current = { q, a }
  }, [q, a])

  useEffect(() => {
    qRef.current?.focus()
    const el = qRef.current
    if (el) {
      const len = el.value.length
      el.setSelectionRange(len, len)
    }
  }, [])

  /** Debounced autosave: 500ms after last keystroke, push the current Q/A to the server. */
  const debouncedQ = useDebounced(q, AUTOSAVE_DELAY_MS)
  const debouncedA = useDebounced(a, AUTOSAVE_DELAY_MS)
  useEffect(() => {
    if (debouncedQ === lastSavedRef.current.q && debouncedA === lastSavedRef.current.a) return
    lastSavedRef.current = { q: debouncedQ, a: debouncedA }
    onAutosave({ question: debouncedQ, answer: debouncedA })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [debouncedQ, debouncedA])

  /** Flush any unsaved local edits when the modal unmounts (tab close, Esc, or Save). */
  useEffect(() => {
    return () => {
      const { q: qLatest, a: aLatest } = qaRef.current
      if (qLatest === lastSavedRef.current.q && aLatest === lastSavedRef.current.a) return
      onAutosave({ question: qLatest, answer: aLatest })
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        e.preventDefault()
        onClose()
      }
      if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
        e.preventDefault()
        const { q: qLatest, a: aLatest } = qaRef.current
        onSave({ question: qLatest, answer: aLatest })
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose, onSave])

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
      <div
        className="w-full max-w-3xl rounded-lg border shadow-lg"
        style={{ backgroundColor: 'var(--ink-paper)', borderColor: 'var(--ink-border)' }}
      >
        <div className="flex items-center justify-between border-b p-4" style={{ borderColor: 'var(--ink-border)' }}>
          <div className="truncate font-semibold" style={{ color: 'var(--ink-text)' }}>
            {categoryTitle || 'Clue'} • ${value}
          </div>
          <button
            onClick={onClose}
            className="rounded-lg px-3 py-1 hover:opacity-90"
            style={{ backgroundColor: 'var(--ink-bg)', borderColor: 'var(--ink-border)', color: 'var(--ink-text)' }}
          >
            ESC
          </button>
        </div>

        <div className="grid grid-cols-1 gap-4 p-4 md:grid-cols-2">
          <div>
            <label className="text-sm" style={{ color: 'var(--ink-muted)' }}>
              Question Prompt
            </label>
            <textarea
              ref={qRef}
              value={q}
              onChange={(e) => setQ(e.target.value)}
              className="mt-1 h-40 w-full rounded-lg border p-3 outline-none focus:ring-2 focus:ring-(--ink-accent)"
              style={{ backgroundColor: 'var(--ink-bg)', borderColor: 'var(--ink-border)', color: 'var(--ink-text)' }}
            />
          </div>
          <div>
            <label className="text-sm" style={{ color: 'var(--ink-muted)' }}>
              Correct Response
            </label>
            <textarea
              value={a}
              onChange={(e) => setA(e.target.value)}
              className="mt-1 h-40 w-full rounded-lg border p-3 outline-none focus:ring-2 focus:ring-(--ink-accent)"
              style={{ backgroundColor: 'var(--ink-bg)', borderColor: 'var(--ink-border)', color: 'var(--ink-text)' }}
            />
          </div>
        </div>

        <div
          className="flex items-center justify-between gap-2 border-t p-4"
          style={{ borderColor: 'var(--ink-border)' }}
        >
          <span className="text-xs" style={{ color: 'var(--ink-muted)' }}>
            Autosaves as you type · Esc to close · Cmd/Ctrl+Enter to save &amp; close
          </span>
          <button
            onClick={() => onSave({ question: q, answer: a })}
            className="rounded-lg px-4 py-2 text-white hover:opacity-90"
            style={{ backgroundColor: 'rgb(22 101 52)' }}
          >
            Save &amp; close
          </button>
        </div>
      </div>
    </div>
  )
}
