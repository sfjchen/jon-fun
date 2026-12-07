'use client'

import { useState, useEffect, useCallback, useRef, useSyncExternalStore, type ChangeEvent } from 'react'
import { usePathname } from 'next/navigation'
import PlayerName from '@/components/PlayerName'
import { playSound } from '@/lib/sound'
import { HomeLink } from '@/components/HomeLink'
import {
  loadEntries,
  saveEntry,
  conflictTexts,
  getEntryByDate,
  getTodayDate,
  getCounts,
  exportAsText,
  exportAsCsv,
  exportAsJson,
  importMergedCsv,
  syncWithServer,
  parseLocalDate,
  capitalizeFirst,
  isEntryTextDirty,
  type DailyLearnEntry,
} from '@/lib/dailyLearn'
import { dailyLearnSubmitHint, isModEnter, useModKeyLabel } from '@/lib/keyboard'
import SyncSettings from '@/components/SyncSettings'

type View = 'log' | 'analytics' | 'export' | 'sync'

export default function DailyLearnManager() {
  const pathname = usePathname()
  const isDailyLog = pathname?.includes('daily-log')
  const [view, setView] = useState<View>('log')
  const [entries, setEntries] = useState<DailyLearnEntry[]>([])
  const [todayText, setTodayText] = useState('')
  const [saved, setSaved] = useState(false)
  const [editingDate, setEditingDate] = useState<string | null>(null)
  const [editingText, setEditingText] = useState('')
  const [calYear, setCalYear] = useState(() => new Date().getFullYear())
  const [calMonth, setCalMonth] = useState(() => new Date().getMonth())
  const [syncing, setSyncing] = useState(false)
  const [saving, setSaving] = useState(false)
  const [syncFailed, setSyncFailed] = useState(false)
  const csvImportRef = useRef<HTMLInputElement>(null)
  const [importStatus, setImportStatus] = useState<string | null>(null)
  const [remoteTodayHint, setRemoteTodayHint] = useState<string | null>(null)
  const todayDirtyRef = useRef(false)
  const todayTextRef = useRef('')
  const syncInFlightRef = useRef(false)
  const pendingSyncRef = useRef(false)
  const modKey = useModKeyLabel()

  const refresh = useCallback(() => {
    setEntries(loadEntries())
  }, [])

  useEffect(() => {
    todayTextRef.current = todayText
  }, [todayText])

  const applySyncResult = useCallback((r: { entries: DailyLearnEntry[]; pushOk: boolean }) => {
    setEntries(r.entries)
    setSyncFailed(!r.pushOk)
    const today = getTodayDate()
    const serverToday = r.entries.find((e) => e.date === today)
    const serverText = serverToday?.text ?? ''
    if (todayDirtyRef.current) {
      if (serverText && isEntryTextDirty(todayTextRef.current, serverToday)) {
        setRemoteTodayHint(serverText)
      } else {
        setRemoteTodayHint(null)
      }
      return
    }
    setTodayText(serverText)
    setRemoteTodayHint(null)
  }, [])

  const runBackgroundSync = useCallback(async () => {
    if (syncInFlightRef.current) {
      pendingSyncRef.current = true
      return
    }
    syncInFlightRef.current = true
    setSyncing(true)
    try {
      const r = await syncWithServer()
      applySyncResult(r)
    } finally {
      setSyncing(false)
      syncInFlightRef.current = false
      if (pendingSyncRef.current) {
        pendingSyncRef.current = false
        void runBackgroundSync()
      }
    }
  }, [applySyncResult])

  /* Reads today's date on the client; null on the server and during hydration. */
  const today = useSyncExternalStore(
    () => () => {},
    getTodayDate,
    () => null,
  )
  const [loaded, setLoaded] = useState(false)
  if (today !== null && !loaded) {
    setLoaded(true)
    setTodayText(getEntryByDate(today)?.text ?? '')
    refresh()
  }

  // Initial sync on load: push localStorage to Supabase, merge with server. Runs for all users so local-only data is backed up.
  useEffect(() => {
    void runBackgroundSync()
  }, [runBackgroundSync])

  // Poll when visible (60s), refetch on tab visible / window focus — calendar + history always refresh; today only if not dirty.
  useEffect(() => {
    const VISIBLE_POLL_MS = 60_000
    const HIDDEN_POLL_MS = 3_600_000
    let id: ReturnType<typeof setInterval> | null = null
    const schedule = () => {
      if (id) clearInterval(id)
      const ms = document.visibilityState === 'visible' ? VISIBLE_POLL_MS : HIDDEN_POLL_MS
      id = setInterval(() => void runBackgroundSync(), ms)
    }
    const onVisible = () => {
      if (document.visibilityState !== 'visible') return
      void runBackgroundSync()
    }
    const onVisibilityChange = () => {
      if (document.visibilityState === 'visible') onVisible()
      schedule()
    }
    document.addEventListener('visibilitychange', onVisibilityChange)
    window.addEventListener('focus', onVisible)
    schedule()
    return () => {
      document.removeEventListener('visibilitychange', onVisibilityChange)
      window.removeEventListener('focus', onVisible)
      if (id) clearInterval(id)
    }
  }, [runBackgroundSync])

  const applyRemoteToday = useCallback(() => {
    if (!remoteTodayHint) return
    setTodayText(remoteTodayHint)
    todayDirtyRef.current = false
    setRemoteTodayHint(null)
  }, [remoteTodayHint])

  useEffect(() => {
    if (!editingDate) return
    const onEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault()
        setEditingDate(null)
        setEditingText('')
      }
    }
    document.addEventListener('keydown', onEsc)
    return () => document.removeEventListener('keydown', onEsc)
  }, [editingDate])

  const handleSubmit = useCallback(async () => {
    const date = getTodayDate()
    setSaving(true)
    setSyncFailed(false)
    const ok = await saveEntry({ date, text: todayText.trim() })
    setSaving(false)
    setSaved(ok)
    setSyncFailed(!ok)
    playSound(ok ? 'correct' : 'wrong')
    if (ok) {
      todayDirtyRef.current = false
      setRemoteTodayHint(null)
    }
    refresh()
    if (ok) setTimeout(() => setSaved(false), 2000)
  }, [todayText, refresh])

  const handleSaveEdit = useCallback(async () => {
    if (!editingDate) return
    setSaving(true)
    setSyncFailed(false)
    const ok = await saveEntry({ date: editingDate, text: editingText.trim() })
    setSaving(false)
    playSound(ok ? 'correct' : 'wrong')
    if (ok) {
      setEditingDate(null)
      setEditingText('')
    } else setSyncFailed(true)
    refresh()
  }, [editingDate, editingText, refresh])

  /** Settles a day's conflict by saving the chosen text, which replaces the entry on every device. */
  const settle = useCallback(
    async (date: string, text: string) => {
      setSyncFailed(!(await saveEntry({ date, text })))
      refresh()
    },
    [refresh],
  )
  const pick = 'shrink-0 underline hover:opacity-80'

  const handleCopy = useCallback(() => {
    navigator.clipboard.writeText(exportAsText())
  }, [])
  const handleDownload = useCallback(() => {
    const blob = new Blob([exportAsJson()], { type: 'application/json' })
    const a = document.createElement('a')
    a.href = URL.createObjectURL(blob)
    a.download = 'daily-learn-entries.json'
    a.click()
    URL.revokeObjectURL(a.href)
  }, [])

  const handleDownloadCsv = useCallback(() => {
    const blob = new Blob([exportAsCsv()], { type: 'text/csv;charset=utf-8' })
    const a = document.createElement('a')
    a.href = URL.createObjectURL(blob)
    a.download = 'daily-learn-entries.csv'
    a.click()
    URL.revokeObjectURL(a.href)
  }, [])

  const handleCsvImportChange = useCallback(
    async (e: ChangeEvent<HTMLInputElement>) => {
      const file = e.target.files?.[0]
      e.target.value = ''
      setImportStatus(null)
      if (!file) return
      try {
        const text = await file.text()
        const r = await importMergedCsv(text)
        refresh()
        setSyncFailed(!r.pushOk)
        if (!r.success) {
          setImportStatus(r.parseError ?? 'Import failed')
          return
        }
        const syncHint = r.pushOk ? '' : ' Cloud sync failed — saved locally; will retry.'
        setImportStatus(`Imported ${r.rowsFromFile} row(s); ${r.mergedTotal} entries after merge.${syncHint}`)
      } catch {
        setImportStatus('Could not read file')
      }
    },
    [refresh],
  )

  const counts = getCounts()
  const calendarDates = new Set(entries.map((e) => e.date))

  /** Outer padding only; page background comes from `PageShell` (card routes = solid ink-bg). */
  const shellPadClass = isDailyLog ? 'rounded-lg p-4' : ''
  const layout = (title: string, children: React.ReactNode) => (
    <div className={`mx-auto max-w-5xl ${shellPadClass}`}>
      {syncFailedBanner}
      <div className="mb-2 flex items-center gap-2">
        <HomeLink className="h-10 w-10 justify-center" />
        <h1 className="font-lora text-3xl font-semibold sm:text-4xl" style={{ color: 'var(--ink-text)' }}>
          {title}
        </h1>
      </div>
      <div className="mb-4">
        <PlayerName />
      </div>
      {children}
    </div>
  )

  const year = calYear
  const month = calMonth
  const first = new Date(year, month, 1)
  const last = new Date(year, month + 1, 0)
  const startPad = first.getDay()
  const daysInMonth = last.getDate()
  const calendarCells: (number | null)[] = []
  for (let i = 0; i < startPad; i++) calendarCells.push(null)
  for (let d = 1; d <= daysInMonth; d++) calendarCells.push(d)
  const dateStr = (d: number) => `${year}-${String(month + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`

  const editModal = editingDate && (
    <div
      className="fixed inset-0 z-[100] flex items-center justify-center bg-black/60 p-4"
      role="dialog"
      aria-modal="true"
      onClick={() => {
        setEditingDate(null)
        setEditingText('')
      }}
    >
      <div
        className="relative z-[101] w-full max-w-lg rounded-lg border p-6 shadow-lg"
        style={{ backgroundColor: 'var(--ink-paper)', borderColor: 'var(--ink-border)' }}
        onClick={(e) => e.stopPropagation()}
      >
        <h3 className="mb-2 font-lora text-xl font-bold" style={{ color: 'var(--ink-text)' }}>
          Edit {parseLocalDate(editingDate).toLocaleDateString()}
        </h3>
        <textarea
          value={editingText}
          onChange={(e) => setEditingText(e.target.value)}
          onKeyDown={(e) => {
            if (isModEnter(e)) {
              e.preventDefault()
              handleSaveEdit()
            }
            if (e.key === 'Escape') {
              e.preventDefault()
              setEditingDate(null)
              setEditingText('')
            }
          }}
          className="min-h-[100px] w-full rounded-lg border px-4 py-3 focus:ring-2 focus:ring-[var(--ink-accent)] focus:outline-none"
          style={{ backgroundColor: 'var(--ink-bg)', borderColor: 'var(--ink-border)', color: 'var(--ink-text)' }}
          autoFocus
        />
        <p className="mt-2 text-xs" style={{ color: 'var(--ink-muted)' }} data-testid="daily-learn-edit-shortcut-hint">
          {dailyLearnSubmitHint(modKey)}
        </p>
        <div className="mt-4 flex gap-2">
          <button
            onClick={handleSaveEdit}
            disabled={saving}
            className="rounded-lg px-4 py-2 text-white hover:opacity-90 disabled:opacity-60"
            style={{ backgroundColor: 'var(--ink-accent)' }}
          >
            {saving ? 'Saving…' : 'Save'}
          </button>
          <button
            onClick={() => {
              setEditingDate(null)
              setEditingText('')
            }}
            className="rounded-lg border px-4 py-2 hover:opacity-90"
            style={{ backgroundColor: 'var(--ink-paper)', borderColor: 'var(--ink-border)', color: 'var(--ink-text)' }}
          >
            Cancel
          </button>
        </div>
      </div>
    </div>
  )

  const syncFailedBanner = syncFailed && (
    <div className="mb-6 rounded-lg border-2 border-amber-500 bg-amber-50 p-4 font-medium text-amber-800" role="alert">
      Sync failed – saved locally. Will retry automatically. Check your connection.
    </div>
  )

  if (view === 'log') {
    return (
      <div className={`mx-auto max-w-5xl ${shellPadClass}`}>
        {syncFailedBanner}
        <div className="mb-1 flex items-center gap-2">
          <HomeLink className="h-10 w-10 justify-center" />
          <h1 className="mr-auto font-lora text-2xl font-semibold sm:text-4xl" style={{ color: 'var(--ink-text)' }}>
            1 Sentence Everyday
          </h1>
          {syncing && (
            <span className="text-sm" style={{ color: 'var(--ink-muted)' }}>
              Syncing…
            </span>
          )}
        </div>
        <div className="mb-3">
          <PlayerName />
        </div>
        {entries.length === 0 && (
          <div
            className="mb-4 rounded-lg border p-4"
            style={{ backgroundColor: 'var(--ink-paper)', borderColor: 'var(--ink-border)' }}
          >
            <p className="text-sm" style={{ color: 'var(--ink-muted)' }}>
              Write one sentence about today below. Have a sync key?{' '}
              <button
                type="button"
                onClick={() => setView('sync')}
                className="underline"
                style={{ color: 'var(--ink-accent)' }}
              >
                Sync
              </button>
            </p>
          </div>
        )}
        {/* Calendar */}
        <div
          className="mb-4 rounded-lg border p-4 shadow-sm"
          style={{ backgroundColor: 'var(--ink-paper)', borderColor: 'var(--ink-border)' }}
        >
          <div className="mb-3 flex items-center justify-between">
            <button
              type="button"
              onClick={() => {
                if (month === 0) {
                  setCalMonth(11)
                  setCalYear((y) => y - 1)
                } else setCalMonth((m) => m - 1)
              }}
              className="flex min-h-11 min-w-11 items-center justify-center px-4 py-2 hover:opacity-80"
              style={{ color: 'var(--ink-text)' }}
            >
              ←
            </button>
            <h2 className="font-lora text-2xl font-bold" style={{ color: 'var(--ink-text)' }}>
              {new Date(year, month).toLocaleDateString(undefined, { month: 'long', year: 'numeric' })}
            </h2>
            <button
              type="button"
              onClick={() => {
                if (month === 11) {
                  setCalMonth(0)
                  setCalYear((y) => y + 1)
                } else setCalMonth((m) => m + 1)
              }}
              className="flex min-h-11 min-w-11 items-center justify-center px-4 py-2 hover:opacity-80"
              style={{ color: 'var(--ink-text)' }}
            >
              →
            </button>
          </div>
          <div className="grid grid-cols-7 gap-1 text-center">
            {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((d) => (
              <div key={d} className="py-1 text-sm font-medium" style={{ color: 'var(--ink-muted)' }}>
                {d}
              </div>
            ))}
            {calendarCells.map((d, i) => {
              if (d === null) return <div key={`e-${i}`} />
              const ds = dateStr(d)
              const hasEntry = calendarDates.has(ds)
              const entry = getEntryByDate(ds)
              return (
                <button
                  key={ds}
                  type="button"
                  onClick={() => {
                    setEditingDate(ds)
                    setEditingText(entry?.text ?? '')
                  }}
                  className="cursor-pointer rounded py-2 transition-colors hover:ring-2 hover:ring-[var(--ink-accent)]"
                  style={
                    hasEntry ? { backgroundColor: 'var(--ink-accent)', color: 'white' } : { color: 'var(--ink-muted)' }
                  }
                  title={hasEntry ? `${ds}: ${capitalizeFirst(entry?.text ?? '')}` : `Add entry for ${ds}`}
                >
                  {d}
                </button>
              )
            })}
          </div>
        </div>

        {/* Today's prompt */}
        <div
          className="mb-4 rounded-lg border p-4 shadow-sm"
          style={{ backgroundColor: 'var(--ink-paper)', borderColor: 'var(--ink-border)' }}
        >
          <p className="mb-3" style={{ color: 'var(--ink-muted)' }}>
            Today:{' '}
            {today
              ? parseLocalDate(today).toLocaleDateString(undefined, {
                  weekday: 'long',
                  year: 'numeric',
                  month: 'long',
                  day: 'numeric',
                })
              : '…'}{' '}
            (Resets 5am local)
          </p>
          <textarea
            value={todayText}
            onChange={(e) => {
              todayDirtyRef.current = true
              setRemoteTodayHint(null)
              setTodayText(e.target.value)
            }}
            onKeyDown={(e) => {
              if (isModEnter(e)) {
                e.preventDefault()
                handleSubmit()
              }
              if (e.key === 'Escape') {
                e.preventDefault()
                ;(e.target as HTMLTextAreaElement).blur()
              }
            }}
            placeholder="One sentence (or more) about what you learned today"
            className="min-h-[120px] w-full rounded-lg border px-4 py-3 focus:ring-2 focus:ring-[var(--ink-accent)] focus:outline-none"
            style={{ backgroundColor: 'var(--ink-bg)', borderColor: 'var(--ink-border)', color: 'var(--ink-text)' }}
            aria-label="Today's entry"
          />
          <p
            className="mt-2 text-xs"
            style={{ color: 'var(--ink-muted)' }}
            data-testid="daily-learn-submit-shortcut-hint"
          >
            {dailyLearnSubmitHint(modKey)}
          </p>
          {remoteTodayHint && (
            <button
              type="button"
              data-testid="daily-learn-remote-today-hint"
              onClick={applyRemoteToday}
              className="mt-2 text-left text-sm underline hover:opacity-80"
              style={{ color: 'var(--ink-accent)' }}
            >
              Newer entry on another device — tap to load
            </button>
          )}
          <div className="mt-3 flex items-center gap-4">
            <button
              onClick={handleSubmit}
              disabled={saving}
              className="rounded-lg px-6 py-2 text-white transition-colors hover:opacity-90 disabled:opacity-60"
              style={{ backgroundColor: 'var(--ink-accent)' }}
            >
              {saving ? 'Saving…' : 'Submit'}
            </button>
            {saved && <span className="text-green-600">Saved</span>}
            {syncFailed && <span className="text-amber-600">Sync failed – saved locally, will retry</span>}
          </div>
        </div>

        {/* History */}
        <div
          className="mb-4 rounded-lg border p-4 shadow-sm"
          style={{ backgroundColor: 'var(--ink-paper)', borderColor: 'var(--ink-border)' }}
        >
          <h2 className="mb-3 font-lora text-2xl font-bold" style={{ color: 'var(--ink-text)' }}>
            History
          </h2>
          {entries.length === 0 ? (
            <p style={{ color: 'var(--ink-muted)' }}>No entries yet.</p>
          ) : (
            <div className="space-y-2">
              {entries.map((e) => (
                <div
                  key={e.date}
                  className="rounded-lg border p-3"
                  style={{ backgroundColor: 'var(--ink-bg)', borderColor: 'var(--ink-border)' }}
                >
                  <div className="flex items-center justify-between">
                    <div className="font-semibold" style={{ color: 'var(--ink-text)' }}>
                      {parseLocalDate(e.date).toLocaleDateString()}
                    </div>
                    <button
                      onClick={() => {
                        setEditingDate(e.date)
                        setEditingText(e.text)
                      }}
                      className="-my-2 -mr-2 min-h-10 px-2 text-sm hover:opacity-80"
                      style={{ color: 'var(--ink-accent)' }}
                    >
                      Edit
                    </button>
                  </div>
                  <div className="mt-1 whitespace-pre-wrap" style={{ color: 'var(--ink-muted)' }}>
                    {capitalizeFirst(e.text)}
                  </div>
                  {e.conflict && (
                    <div
                      className="mt-2 rounded border border-amber-600/50 p-2 text-sm"
                      data-testid="daily-learn-conflict"
                    >
                      <p className="font-semibold text-amber-700">
                        Conflict · the synced account had a different entry for this day
                      </p>
                      {conflictTexts(e).map((other) => (
                        <div key={other} className="mt-1 flex items-start justify-between gap-2">
                          <span style={{ color: 'var(--ink-text)' }}>{other}</span>
                          <button className={pick} onClick={() => void settle(e.date, other)}>
                            Use this
                          </button>
                        </div>
                      ))}
                      <div className="mt-2 flex gap-3">
                        <button className={pick} onClick={() => void settle(e.date, e.text)}>
                          Keep the one shown
                        </button>
                        <button
                          className={pick}
                          onClick={() => void settle(e.date, [e.text, ...conflictTexts(e)].join('\n'))}
                        >
                          Keep both
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>

        {editModal}

        <nav className="flex flex-wrap gap-2" aria-label="Daily log sections">
          {(['analytics', 'export', 'sync'] as const).map((v) => (
            <button
              key={v}
              onClick={() => {
                setView(v)
              }}
              className="rounded-lg border px-4 py-2 capitalize transition-colors hover:opacity-90"
              style={{
                backgroundColor: 'var(--ink-paper)',
                borderColor: 'var(--ink-border)',
                color: 'var(--ink-text)',
              }}
            >
              {v}
            </button>
          ))}
        </nav>
      </div>
    )
  }

  if (view === 'analytics') {
    return layout(
      'Analytics',
      <>
        <div
          className="mb-4 rounded-lg border p-4 shadow-sm"
          style={{ backgroundColor: 'var(--ink-paper)', borderColor: 'var(--ink-border)' }}
        >
          <h2 className="mb-3 font-lora text-2xl font-bold" style={{ color: 'var(--ink-text)' }}>
            Counts
          </h2>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div
              className="rounded-lg border p-3"
              style={{ backgroundColor: 'var(--ink-bg)', borderColor: 'var(--ink-border)' }}
            >
              <div className="text-3xl font-bold" style={{ color: 'var(--ink-text)' }}>
                {counts.total}
              </div>
              <div style={{ color: 'var(--ink-muted)' }}>Total entries</div>
            </div>
            <div
              className="rounded-lg border p-3"
              style={{ backgroundColor: 'var(--ink-bg)', borderColor: 'var(--ink-border)' }}
            >
              <div className="text-3xl font-bold" style={{ color: 'var(--ink-text)' }}>
                {counts.thisWeek}
              </div>
              <div style={{ color: 'var(--ink-muted)' }}>This week</div>
            </div>
            <div
              className="rounded-lg border p-3"
              style={{ backgroundColor: 'var(--ink-bg)', borderColor: 'var(--ink-border)' }}
            >
              <div className="text-3xl font-bold" style={{ color: 'var(--ink-text)' }}>
                {counts.thisMonth}
              </div>
              <div style={{ color: 'var(--ink-muted)' }}>This month</div>
            </div>
          </div>
        </div>
        <button
          onClick={() => setView('log')}
          className="rounded-lg border px-4 py-2 hover:opacity-90"
          style={{ backgroundColor: 'var(--ink-paper)', borderColor: 'var(--ink-border)', color: 'var(--ink-text)' }}
        >
          ← Log
        </button>
      </>,
    )
  }

  if (view === 'sync') {
    return layout(
      'Sync',
      <>
        <div
          className="mb-4 rounded-lg border p-4 shadow-sm"
          style={{ backgroundColor: 'var(--ink-paper)', borderColor: 'var(--ink-border)' }}
        >
          <h2 className="mb-3 font-lora text-2xl font-bold" style={{ color: 'var(--ink-text)' }}>
            Sync Across Devices
          </h2>
          <SyncSettings
            testIdPrefix="daily-learn"
            onSync={async () => {
              const r = await syncWithServer()
              applySyncResult(r)
              return r.pushOk
                ? { ok: true, message: `Synced ${r.entries.length} entries` }
                : { ok: false, message: 'Sync failed – saved locally, will retry' }
            }}
          />
        </div>
        <button
          onClick={() => setView('log')}
          className="rounded-lg border px-4 py-2 hover:opacity-90"
          style={{ backgroundColor: 'var(--ink-paper)', borderColor: 'var(--ink-border)', color: 'var(--ink-text)' }}
        >
          ← Log
        </button>
      </>,
    )
  }

  return layout(
    'Export',
    <>
      <div
        className="mb-4 rounded-lg border p-4 shadow-sm"
        style={{ backgroundColor: 'var(--ink-paper)', borderColor: 'var(--ink-border)' }}
      >
        <h2 className="mb-3 font-lora text-2xl font-bold" style={{ color: 'var(--ink-text)' }}>
          Export
        </h2>
        <p className="mb-3" style={{ color: 'var(--ink-muted)' }}>
          Copy as text to paste into ChatGPT or other tools, or download JSON / CSV (comma-safe quoting). Import CSV
          merges by date — newer{' '}
          <code className="rounded px-1 text-xs" style={{ backgroundColor: 'var(--ink-bg)', color: 'var(--ink-text)' }}>
            updatedAt
          </code>{' '}
          wins when the same day appears locally and in the file.
        </p>
        <input
          ref={csvImportRef}
          type="file"
          accept=".csv,text/csv"
          className="sr-only"
          data-testid="daily-learn-csv-import"
          aria-label="Import daily log CSV file"
          onChange={handleCsvImportChange}
        />
        <div className="flex flex-wrap gap-3">
          <button
            onClick={handleCopy}
            className="rounded-lg px-6 py-2 text-white hover:opacity-90"
            style={{ backgroundColor: 'var(--ink-accent)' }}
          >
            Copy as text
          </button>
          <button
            onClick={handleDownloadCsv}
            className="rounded-lg border px-6 py-2 hover:opacity-90"
            style={{ backgroundColor: 'var(--ink-paper)', borderColor: 'var(--ink-border)', color: 'var(--ink-text)' }}
          >
            Download CSV
          </button>
          <button
            type="button"
            onClick={() => csvImportRef.current?.click()}
            className="rounded-lg border px-6 py-2 hover:opacity-90"
            style={{ backgroundColor: 'var(--ink-paper)', borderColor: 'var(--ink-border)', color: 'var(--ink-text)' }}
          >
            Import CSV (merge)
          </button>
          <button
            onClick={handleDownload}
            className="rounded-lg border px-6 py-2 hover:opacity-90"
            style={{ backgroundColor: 'var(--ink-paper)', borderColor: 'var(--ink-border)', color: 'var(--ink-text)' }}
          >
            Download JSON
          </button>
        </div>
        {importStatus && (
          <p
            role="status"
            aria-live="polite"
            className={`mt-4 text-sm ${
              importStatus.startsWith('Imported')
                ? importStatus.includes('Cloud sync failed')
                  ? 'text-amber-700'
                  : 'text-green-700'
                : 'text-red-600'
            }`}
          >
            {importStatus}
          </p>
        )}
      </div>
      <button
        onClick={() => setView('log')}
        className="rounded-lg border px-4 py-2 hover:opacity-90"
        style={{ backgroundColor: 'var(--ink-paper)', borderColor: 'var(--ink-border)', color: 'var(--ink-text)' }}
      >
        ← Log
      </button>
    </>,
  )
}
