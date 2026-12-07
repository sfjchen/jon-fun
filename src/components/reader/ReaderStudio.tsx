'use client'

import { undoable } from '@/components/UndoBar'
import { playSound } from '@/lib/sound'
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import { v4 as uuidv4 } from 'uuid'
import Link from 'next/link'
import { useRouter, useSearchParams } from 'next/navigation'
import { analyzeImportDraft, draftToChapterStructurePayload } from '@/lib/reader/chapter-import-analyze'
import {
  createEpubImportDraft,
  createImportDraft,
  mergeChapterIndexRange,
  mergeWithPreviousChapter,
  renameChapter,
  splitChapterAtMidpoint,
} from '@/lib/reader/text-chapters'
import { pdfExtractIngestMeta } from '@/lib/reader/ingest-confidence'
import { extractEpub } from '@/lib/reader/epub-extract'
import { extractPdfText } from '@/lib/reader/pdf-extract'
import { parsePortableLibrary, stringifyPortableLibrary } from '@/lib/reader/library-portable'
import { syncBundledReaderCatalog } from '@/lib/reader/bundled-library-seed'
import {
  deleteReaderPublication,
  getAllReaderPublications,
  getReaderPublication,
  hideReaderPublication,
  showReaderPublication,
  importReaderPublicationsMerge,
  listReaderPublications,
  loadSamplePublications,
  saveReaderPublication,
} from '@/lib/reader/publications'
import { toSummary } from '@/lib/reader/publications-idb'
import { isOwnerDevice, subscribeSyncIdentity } from '@/lib/syncIdentity'
import { loadLastReaderLocation } from '@/lib/reader/settings'
import { registerReaderServiceWorker } from '@/lib/reader/pwa'
import type {
  ReaderImportDraft,
  ReaderPublication,
  ReaderPublicationSummary,
  ReaderSourceType,
} from '@/lib/reader/types'

type ReaderStudioProps = {
  routeBase: string
}

function fileToText(file: File): Promise<string> {
  return file.text()
}

function sourceLabel(sourceType: ReaderSourceType): string {
  switch (sourceType) {
    case 'pdf':
      return 'PDF'
    case 'epub':
      return 'EPUB'
    case 'txt':
      return 'Text file'
    default:
      return 'Paste'
  }
}

/** Import preview: more text than a tiny slice, capped so the studio stays usable. */
const IMPORT_PREVIEW_MAX_PARAS = 14
const IMPORT_PREVIEW_MAX_CHARS = 4200

function selectImportPreviewParagraphs(paragraphs: string[]): { show: string[]; truncated: boolean } {
  const show: string[] = []
  let chars = 0
  for (const p of paragraphs) {
    if (show.length >= IMPORT_PREVIEW_MAX_PARAS) break
    const addLen = p.length + (show.length ? 2 : 0)
    if (show.length >= 4 && chars + addLen > IMPORT_PREVIEW_MAX_CHARS) break
    show.push(p)
    chars += addLen
  }
  return { show, truncated: show.length < paragraphs.length }
}

function exportPublicationAsTxt(pub: ReaderPublication) {
  const body = pub.chapters
    .map((c) => {
      const head = `# ${c.title}`
      const paras = c.paragraphs.join('\n\n')
      return `${head}\n\n${paras}`
    })
    .join('\n\n\n')
  const blob = new Blob([body], { type: 'text/plain;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  const safe =
    pub.title
      .replace(/[<>:"/\\|?*]/g, '')
      .trim()
      .slice(0, 80) || 'book'
  a.download = `${safe}.txt`
  a.click()
  URL.revokeObjectURL(url)
}

function formatUpdatedAt(iso: string): string {
  return new Date(iso).toLocaleString([], {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  })
}

export function ReaderStudio({ routeBase }: ReaderStudioProps) {
  const router = useRouter()
  /** E2E (End-to-End): `?e2eUpload=1` opens file mode without relying on click timing (Playwright). */
  const e2eUpload = useSearchParams().get('e2eUpload') === '1'
  const [library, setLibrary] = useState<ReaderPublicationSummary[]>([])
  const [samples, setSamples] = useState<ReaderPublicationSummary[]>([])
  const [importMode, setImportMode] = useState<'paste' | 'file'>(e2eUpload ? 'file' : 'paste')
  const [title, setTitle] = useState('')
  const [pasteText, setPasteText] = useState('')
  const [selectedFile, setSelectedFile] = useState<File | null>(null)
  const [draft, setDraft] = useState<ReaderImportDraft | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [detectHint, setDetectHint] = useState('')
  const [catalogBanner, setCatalogBanner] = useState('')
  const [catalogBusy, setCatalogBusy] = useState(false)
  const [aiMerges, setAiMerges] = useState<{ startIndex: number; endIndex: number; reason: string; kind: 'llm' }[]>([])
  const [aiSplitChapters, setAiSplitChapters] = useState<{ chapterIndex: number; reason: string; kind: 'llm' }[]>([])
  const [aiFormatNotes, setAiFormatNotes] = useState<string[]>([])
  const [aiNotes, setAiNotes] = useState<string[]>([])
  const [aiBusy, setAiBusy] = useState(false)
  const [aiError, setAiError] = useState('')
  const [lastLocation, setLastLocation] = useState<{ bookId: string; chapterId: string } | null>(null)
  const [aiDraft, setAiDraft] = useState(draft)
  /* Browsers using the owner key delete books for everyone. Other devices only remove them locally. */
  const isOwner = useSyncExternalStore(subscribeSyncIdentity, isOwnerDevice, () => false)
  const libraryImportInputRef = useRef<HTMLInputElement>(null)

  const loadLibrary = useCallback(
    () =>
      listReaderPublications().then((summaries) => {
        setLibrary(summaries)
        setLastLocation(loadLastReaderLocation())
      }),
    [],
  )

  useEffect(() => {
    void registerReaderServiceWorker()
    void loadLibrary()
    void loadSamplePublications().then((pubs) => setSamples(pubs.map(toSummary)))
  }, [loadLibrary])

  const parseImport = useCallback(async () => {
    setBusy(true)
    setError('')
    setDetectHint('')

    try {
      if (importMode === 'paste') {
        if (!pasteText.trim()) throw new Error('Paste some text first.')
        const nextDraft = createImportDraft({
          rawText: pasteText,
          sourceType: 'paste',
          title,
        })
        if (!nextDraft.chapters.length) {
          throw new Error('No chapters detected. Add headings like "Chapter 1" or paste more text.')
        }
        setDraft(nextDraft)
        setDetectHint(
          `Detected ${nextDraft.chapters.length} chapter(s). Your pasted text is unchanged — scroll down to review the preview.`,
        )
        return
      }

      if (!selectedFile) throw new Error('Choose a .txt, .md, .pdf, or .epub file first.')

      const isPdf = selectedFile.type === 'application/pdf' || /\.pdf$/i.test(selectedFile.name)
      if (isPdf) {
        const extracted = await extractPdfText(selectedFile)
        const pdfMeta =
          extracted.extractMeta != null
            ? pdfExtractIngestMeta(
                extracted.extractMeta.pageCount,
                extracted.extractMeta.totalChars,
                extracted.extractMeta.scannedLikely,
              )
            : undefined
        const nextDraft = createImportDraft({
          rawText: extracted.text,
          sourceType: 'pdf',
          title,
          originalFileName: selectedFile.name,
          notes: extracted.notes,
          ...(pdfMeta ? { ingestMeta: pdfMeta } : {}),
        })
        if (!nextDraft.chapters.length) throw new Error('No chapters detected in this PDF.')
        setDraft(nextDraft)
        setDetectHint(`Detected ${nextDraft.chapters.length} chapter(s). Scroll down to review the preview.`)
        return
      }

      const isEpub =
        /\.epub$/i.test(selectedFile.name) ||
        selectedFile.type === 'application/epub+zip' ||
        selectedFile.type === 'application/x-epub+zip'
      if (isEpub) {
        const extracted = await extractEpub(selectedFile)
        if (!extracted.chapters.length) throw new Error('No chapters found in this EPUB spine.')
        setDraft(
          createEpubImportDraft({
            packageTitle: extracted.packageTitle,
            spineChapters: extracted.chapters,
            title,
            originalFileName: selectedFile.name,
            notes: extracted.notes,
          }),
        )
        setDetectHint(`Detected ${extracted.chapters.length} chapter(s). Scroll down to review the preview.`)
        return
      }

      const text = await fileToText(selectedFile)
      const nextDraft = createImportDraft({
        rawText: text,
        sourceType: 'txt',
        title,
        originalFileName: selectedFile.name,
      })
      if (!nextDraft.chapters.length) throw new Error('No chapters detected in this file.')
      setDraft(nextDraft)
      setDetectHint(`Detected ${nextDraft.chapters.length} chapter(s). Scroll down to review the preview.`)
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Could not import this file.')
    } finally {
      setBusy(false)
    }
  }, [importMode, pasteText, selectedFile, title])

  const exportPortableLibrary = useCallback(async () => {
    setError('')
    try {
      const pubs = await getAllReaderPublications()
      if (!pubs.length) {
        setError('Library is empty — save a book first.')
        return
      }
      const blob = new Blob([stringifyPortableLibrary(pubs)], { type: 'application/json;charset=utf-8' })
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = `reader-library-${new Date().toISOString().slice(0, 10)}.json`
      a.click()
      URL.revokeObjectURL(url)
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Could not export library.')
    }
  }, [])

  const onPickPortableLibrary = useCallback(
    async (event: React.ChangeEvent<HTMLInputElement>) => {
      const file = event.target.files?.[0]
      event.target.value = ''
      if (!file) return
      setError('')
      try {
        const text = await file.text()
        const pubs = parsePortableLibrary(text)
        await importReaderPublicationsMerge(pubs)
        await loadLibrary()
      } catch (caught) {
        setError(caught instanceof Error ? caught.message : 'Could not import library file.')
      }
    },
    [loadLibrary],
  )

  const loadSiteCatalog = useCallback(async () => {
    setCatalogBusy(true)
    setError('')
    setCatalogBanner('')
    try {
      const result = await syncBundledReaderCatalog(true)
      if (result.kind === 'error') {
        setError(result.message)
        return
      }
      await loadLibrary()
      if (result.kind === 'merged') {
        setCatalogBanner(
          result.count > 0
            ? `Site catalog: merged ${result.count} book(s) for this device.`
            : 'Site catalog loaded but contained no books.',
        )
        return
      }
      if (result.kind === 'empty') {
        setCatalogBanner(
          'Site catalog file exists but has zero books — edit public/reader/library-curated.json (see public/reader/README.txt).',
        )
        return
      }
      if (result.kind === 'skipped' && result.reason === 'unavailable') {
        setError('Site catalog not reachable (missing public/reader/library-curated.json on this deployment).')
      }
    } finally {
      setCatalogBusy(false)
    }
  }, [loadLibrary])

  const saveDraft = useCallback(async () => {
    if (!draft || draft.chapters.length === 0) {
      setError('Import something with at least one chapter first.')
      return
    }

    const now = new Date().toISOString()
    const publication: ReaderPublication = {
      id: uuidv4(),
      title: draft.title.trim() || 'Untitled reader import',
      sourceType: draft.sourceType,
      chapters: draft.chapters.map((chapter, order) => ({ ...chapter, order })),
      createdAt: now,
      updatedAt: now,
      ...(draft.originalFileName != null && draft.originalFileName !== ''
        ? { originalFileName: draft.originalFileName }
        : {}),
      ...(draft.importNotes?.length ? { importNotes: draft.importNotes } : {}),
      ...(draft.ingestMeta ? { ingestMeta: draft.ingestMeta } : {}),
    }

    await saveReaderPublication(publication)
    await loadLibrary()
    playSound('deal')
    setDraft(null)
    setPasteText('')
    setSelectedFile(null)
    setTitle('')
    router.push(`${routeBase}/read/${publication.id}/${publication.chapters[0]?.id ?? ''}`)
  }, [draft, loadLibrary, routeBase, router])

  const chapterAnalysis = useMemo(() => (draft ? analyzeImportDraft(draft) : null), [draft])

  /* Clears AI suggestions during render whenever the draft changes, so they never describe a stale draft. */
  if (aiDraft !== draft) {
    setAiDraft(draft)
    setAiMerges([])
    setAiSplitChapters([])
    setAiFormatNotes([])
    setAiNotes([])
    setAiError('')
  }

  const applyMergeRangeToDraft = useCallback((startIndex: number, endIndex: number) => {
    setDraft((cur) => {
      if (!cur) return cur
      const chapters = mergeChapterIndexRange(cur.chapters, startIndex, endIndex)
      return { ...cur, chapters }
    })
  }, [])

  const applyAiSplitAtMidpoint = useCallback((chapterIndex: number) => {
    setDraft((cur) => {
      if (!cur) return cur
      const ch = cur.chapters[chapterIndex]
      if (!ch || ch.paragraphs.length < 2) return cur
      return { ...cur, chapters: splitChapterAtMidpoint(cur.chapters, ch.id) }
    })
    setAiSplitChapters([])
    setAiMerges([])
    setAiNotes((n) => [...n, 'Re-run “AI merge hints” after splits — chapter indices shift.'])
  }, [])

  const fetchAiChapterHints = useCallback(async () => {
    if (!draft) return
    setAiBusy(true)
    setAiError('')
    try {
      const res = await fetch('/api/reader/suggest-chapter-structure', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(draftToChapterStructurePayload(draft)),
      })
      const data = (await res.json()) as {
        error?: string
        disabled?: boolean
        merges?: { startIndex: number; endIndex: number; reason: string; kind: 'llm' }[]
        splitChapters?: { chapterIndex: number; reason: string; kind: 'llm' }[]
        notes?: string[]
        formatNotes?: string[]
      }
      if (!res.ok) {
        setAiError(data.error ?? 'AI request failed.')
        return
      }
      setAiMerges(data.merges ?? [])
      setAiSplitChapters(data.splitChapters ?? [])
      setAiFormatNotes(data.formatNotes ?? [])
      setAiNotes(data.notes ?? [])
    } catch (caught) {
      setAiError(caught instanceof Error ? caught.message : 'AI request failed.')
    } finally {
      setAiBusy(false)
    }
  }, [draft])

  const libraryCards = useMemo(
    () =>
      library.map((item) => {
        const resumable = lastLocation?.bookId === item.id
        return {
          ...item,
          resumable,
          resumeHref: `${routeBase}/read/${item.id}/${resumable ? lastLocation.chapterId : item.firstChapterId}`,
        }
      }),
    [lastLocation, library, routeBase],
  )

  return (
    <section className="space-y-6">
      <div
        className="rounded-3xl border p-3 sm:p-5 md:p-6"
        style={{ backgroundColor: 'var(--ink-paper)', borderColor: 'var(--ink-border)' }}
      >
        <div className="mb-4">
          <h1 className="font-lora text-3xl font-semibold sm:text-4xl" style={{ color: 'var(--ink-text)' }}>
            Web E-Reader
          </h1>
          <p className="mt-2 text-sm" style={{ color: 'var(--ink-muted)' }}>
            Open a sample below, or paste text or upload a .txt, .md, PDF or EPUB to add your own.
          </p>
        </div>

        {samples.length ? (
          <div className="mb-6" data-testid="reader-sample-shelf">
            <h2 className="mb-3 font-lora text-2xl font-semibold" style={{ color: 'var(--ink-text)' }}>
              Sample shelf
            </h2>
            <div className="grid gap-2 sm:gap-3 md:grid-cols-3">
              {samples.map((item) => (
                <div
                  key={item.id}
                  className="flex flex-col justify-between gap-3 rounded-2xl border p-4"
                  style={{ borderColor: 'var(--ink-border)', backgroundColor: 'var(--ink-bg)' }}
                >
                  <div>
                    <h3 className="text-lg font-semibold" style={{ color: 'var(--ink-text)' }}>
                      {item.title}
                    </h3>
                    <p className="text-sm" style={{ color: 'var(--ink-muted)' }}>
                      {item.chapterCount} chapters · {item.totalWords.toLocaleString()} words
                    </p>
                  </div>
                  <Link
                    href={
                      `${routeBase}/read/${item.id}/` +
                      (lastLocation?.bookId === item.id ? lastLocation.chapterId : item.firstChapterId)
                    }
                    className="self-start rounded-full px-4 py-2 text-sm font-semibold text-white"
                    style={{ backgroundColor: 'var(--ink-accent)' }}
                  >
                    {lastLocation?.bookId === item.id ? 'Resume' : 'Read'}
                  </Link>
                </div>
              ))}
            </div>
          </div>
        ) : null}

        <div className="grid gap-6 xl:grid-cols-[1.1fr_0.9fr]">
          <div className="space-y-4">
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => setImportMode('paste')}
                className="rounded-full border px-4 py-2 text-sm font-medium"
                style={{
                  borderColor: importMode === 'paste' ? 'var(--ink-accent)' : 'var(--ink-border)',
                  backgroundColor: importMode === 'paste' ? 'rgba(128,0,32,0.08)' : 'var(--ink-bg)',
                  color: 'var(--ink-text)',
                }}
              >
                Paste text
              </button>
              <button
                type="button"
                onClick={() => setImportMode('file')}
                className="rounded-full border px-4 py-2 text-sm font-medium"
                style={{
                  borderColor: importMode === 'file' ? 'var(--ink-accent)' : 'var(--ink-border)',
                  backgroundColor: importMode === 'file' ? 'rgba(128,0,32,0.08)' : 'var(--ink-bg)',
                  color: 'var(--ink-text)',
                }}
              >
                Upload file
              </button>
            </div>

            <label className="block">
              <span className="mb-2 block text-sm font-medium" style={{ color: 'var(--ink-text)' }}>
                Book title
              </span>
              <input
                value={title}
                onChange={(event) => setTitle(event.target.value)}
                placeholder="Optional. Leave blank to use the file name or an auto title."
                className="w-full rounded-2xl border px-4 py-3 text-sm outline-none"
                style={{ borderColor: 'var(--ink-border)', backgroundColor: 'var(--ink-bg)', color: 'var(--ink-text)' }}
              />
            </label>

            {importMode === 'paste' ? (
              <label className="block">
                <span className="mb-2 block text-sm font-medium" style={{ color: 'var(--ink-text)' }}>
                  Paste plain text
                </span>
                <textarea
                  value={pasteText}
                  onChange={(event) => setPasteText(event.target.value)}
                  placeholder="Paste a whole book, several chapters, or a long article. Chapter headings like 'Chapter 12' are detected automatically."
                  className="min-h-[180px] w-full rounded-3xl border px-4 py-4 text-sm outline-none sm:min-h-[320px]"
                  style={{
                    borderColor: 'var(--ink-border)',
                    backgroundColor: 'var(--ink-bg)',
                    color: 'var(--ink-text)',
                  }}
                />
              </label>
            ) : (
              <label className="block">
                <span className="mb-2 block text-sm font-medium" style={{ color: 'var(--ink-text)' }}>
                  Choose a `.txt`, `.md`, `.pdf`, or `.epub` file
                </span>
                <input
                  type="file"
                  data-testid="reader-file-input"
                  accept=".txt,.md,.pdf,.epub,text/plain,application/pdf,application/epub+zip"
                  onChange={(event) => setSelectedFile(event.target.files?.[0] ?? null)}
                  className="w-full rounded-2xl border px-4 py-3 text-sm"
                  style={{
                    borderColor: 'var(--ink-border)',
                    backgroundColor: 'var(--ink-bg)',
                    color: 'var(--ink-text)',
                  }}
                />
                {selectedFile ? (
                  <p className="mt-2 text-sm" style={{ color: 'var(--ink-muted)' }}>
                    Selected: {selectedFile.name}
                  </p>
                ) : null}
              </label>
            )}

            {error ? (
              <div
                className="rounded-2xl border px-4 py-3 text-sm"
                style={{ borderColor: '#f5b3b3', backgroundColor: '#fff2f2', color: '#7f1d1d' }}
              >
                {error}
              </div>
            ) : null}

            {detectHint ? (
              <div
                className="rounded-2xl border px-4 py-3 text-sm"
                style={{
                  borderColor: 'var(--ink-border)',
                  backgroundColor: 'var(--ink-bg)',
                  color: 'var(--ink-muted)',
                }}
                role="status"
              >
                {detectHint}
              </div>
            ) : null}

            <div className="flex flex-wrap gap-3">
              <button
                type="button"
                data-testid="reader-detect-chapters"
                onClick={() => void parseImport()}
                disabled={busy}
                className="rounded-2xl px-5 py-3 text-sm font-semibold text-white disabled:opacity-60"
                style={{ backgroundColor: 'var(--ink-accent)' }}
              >
                {busy ? 'Importing…' : 'Detect chapters'}
              </button>
              {draft ? (
                <button
                  type="button"
                  onClick={() => setDraft(null)}
                  className="rounded-2xl border px-5 py-3 text-sm font-semibold"
                  style={{ borderColor: 'var(--ink-border)', color: 'var(--ink-text)' }}
                >
                  Clear preview
                </button>
              ) : null}
            </div>
          </div>

          <div
            className="order-first rounded-3xl border p-3 sm:p-5 xl:order-none"
            style={{ borderColor: 'var(--ink-border)', backgroundColor: 'var(--ink-bg)' }}
          >
            <h2 className="mb-3 font-lora text-2xl font-semibold" style={{ color: 'var(--ink-text)' }}>
              Library
            </h2>
            {catalogBanner ? (
              <p
                className="mb-3 rounded-2xl border px-3 py-2 text-sm"
                style={{
                  borderColor: 'var(--ink-border)',
                  backgroundColor: 'var(--ink-paper)',
                  color: 'var(--ink-muted)',
                }}
              >
                {catalogBanner}
              </p>
            ) : null}
            <div className="mb-4 flex flex-wrap gap-2">
              <button
                type="button"
                data-testid="reader-export-library-json"
                onClick={() => void exportPortableLibrary()}
                className="rounded-full border px-4 py-2 text-sm font-semibold"
                style={{ borderColor: 'var(--ink-border)', color: 'var(--ink-text)' }}
              >
                Export library (.json)
              </button>
              <button
                type="button"
                data-testid="reader-import-library-json"
                onClick={() => libraryImportInputRef.current?.click()}
                className="rounded-full border px-4 py-2 text-sm font-semibold"
                style={{ borderColor: 'var(--ink-border)', color: 'var(--ink-text)' }}
              >
                Import library (.json)
              </button>
              <button
                type="button"
                data-testid="reader-load-site-catalog"
                disabled={catalogBusy}
                onClick={() => void loadSiteCatalog()}
                className="rounded-full border px-4 py-2 text-sm font-semibold disabled:opacity-50"
                style={{ borderColor: 'var(--ink-border)', color: 'var(--ink-text)' }}
              >
                {catalogBusy ? 'Loading catalog…' : 'Load site catalog'}
              </button>
              <input
                ref={libraryImportInputRef}
                type="file"
                accept="application/json,.json"
                className="hidden"
                onChange={(e) => void onPickPortableLibrary(e)}
              />
            </div>
            {libraryCards.length === 0 ? (
              <p className="text-sm" style={{ color: 'var(--ink-muted)' }}>
                No saved books yet. Paste or upload one to add it here.
              </p>
            ) : (
              <div className="space-y-3">
                {libraryCards.map((item) => (
                  <div
                    key={item.id}
                    className="rounded-2xl border p-4"
                    style={{ borderColor: 'var(--ink-border)', backgroundColor: 'var(--ink-paper)' }}
                  >
                    <div className="mb-2 flex items-start justify-between gap-3">
                      <div>
                        <h3 className="text-lg font-semibold" style={{ color: 'var(--ink-text)' }}>
                          {item.title}
                        </h3>
                        <p className="text-sm" style={{ color: 'var(--ink-muted)' }}>
                          {item.chapterCount} chapters · {item.totalWords.toLocaleString()} words ·{' '}
                          {sourceLabel(item.sourceType)}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          // The book leaves this view at once; the owner's shared delete waits for the undo window.
                          hideReaderPublication(item.id)
                          void loadLibrary()
                          undoable(isOwner ? `Deleted "${item.title}" for everyone` : `Removed "${item.title}"`, {
                            commit: () =>
                              isOwner &&
                              void deleteReaderPublication(item.id).then(() => {
                                showReaderPublication(item.id)
                                return loadLibrary()
                              }),
                            undo: () => {
                              showReaderPublication(item.id)
                              void loadLibrary()
                            },
                          })
                        }}
                        className="rounded-full border px-3 py-1 text-xs font-semibold"
                        style={{ borderColor: 'var(--ink-border)', color: 'var(--ink-muted)' }}
                      >
                        {isOwner ? 'Delete' : 'Remove'}
                      </button>
                    </div>
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <p className="text-xs" style={{ color: 'var(--ink-muted)' }}>
                        Updated {formatUpdatedAt(item.updatedAt)}
                      </p>
                      <div className="flex flex-wrap gap-2">
                        <button
                          type="button"
                          onClick={() =>
                            void getReaderPublication(item.id).then((pub) => {
                              if (pub) exportPublicationAsTxt(pub)
                            })
                          }
                          className="rounded-full border px-4 py-2 text-sm font-medium"
                          style={{ borderColor: 'var(--ink-border)', color: 'var(--ink-text)' }}
                        >
                          Export .txt
                        </button>
                        {item.resumable ? (
                          <Link
                            href={`${routeBase}/read/${item.id}/${item.firstChapterId}`}
                            className="rounded-full border px-4 py-2 text-sm font-medium"
                            style={{ borderColor: 'var(--ink-border)', color: 'var(--ink-text)' }}
                          >
                            Open from start
                          </Link>
                        ) : null}
                        <Link
                          href={item.resumeHref}
                          className="rounded-full px-4 py-2 text-sm font-semibold text-white"
                          style={{ backgroundColor: 'var(--ink-accent)' }}
                        >
                          {item.resumable ? 'Resume' : 'Read'}
                        </Link>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      {draft ? (
        <div
          className="rounded-3xl border p-3 sm:p-5 md:p-6"
          data-testid="reader-import-preview"
          style={{ backgroundColor: 'var(--ink-paper)', borderColor: 'var(--ink-border)' }}
        >
          <div className="mb-4 flex flex-col gap-3 md:flex-row md:items-end md:justify-between">
            <div>
              <p className="text-sm font-semibold" style={{ color: 'var(--ink-accent)' }}>
                Imported preview
              </p>
              <h2 className="font-lora text-2xl font-semibold" style={{ color: 'var(--ink-text)' }}>
                {draft.title}
              </h2>
              <p className="mt-1 text-sm" data-testid="reader-chapter-summary" style={{ color: 'var(--ink-muted)' }}>
                {draft.chapters.length} detected chapters · {sourceLabel(draft.sourceType)}
                {draft.originalFileName ? ` · ${draft.originalFileName}` : ''}
              </p>
            </div>
            <button
              type="button"
              data-testid="reader-save-open"
              onClick={() => void saveDraft()}
              className="rounded-2xl px-5 py-3 text-sm font-semibold text-white"
              style={{ backgroundColor: 'var(--ink-accent)' }}
            >
              Save to library and open reader
            </button>
          </div>

          {draft.importNotes.length > 0 ? (
            <div
              className="mb-4 rounded-2xl border px-4 py-3 text-sm"
              style={{ borderColor: 'var(--ink-border)', backgroundColor: 'var(--ink-bg)', color: 'var(--ink-muted)' }}
            >
              <p className="mb-2 font-semibold" style={{ color: 'var(--ink-text)' }}>
                Import notes
              </p>
              <ul className="list-disc pl-5">
                {draft.importNotes.map((note) => (
                  <li key={note}>{note}</li>
                ))}
              </ul>
            </div>
          ) : null}

          {chapterAnalysis ? (
            <div
              className="mb-4 rounded-2xl border px-4 py-3 text-sm"
              style={{ borderColor: 'var(--ink-border)', backgroundColor: 'var(--ink-bg)', color: 'var(--ink-muted)' }}
              data-testid="reader-chapter-structure-hints"
            >
              <p className="mb-2 font-semibold" style={{ color: 'var(--ink-text)' }}>
                Chapter structure (automatic checks)
              </p>
              <p className="mb-3 text-xs">
                Heuristics run locally (no API). Optional AI uses short excerpts only — default provider is{' '}
                <strong style={{ color: 'var(--ink-text)' }}>Google Gemini</strong> when{' '}
                <code className="rounded bg-black/5 px-1">GEMINI_API_KEY</code> or{' '}
                <code className="rounded bg-black/5 px-1">GOOGLE_GENERATIVE_AI_API_KEY</code> is set (model{' '}
                <code className="rounded bg-black/5 px-1">READER_CHAPTER_GEMINI_MODEL</code>, default{' '}
                <code className="rounded bg-black/5 px-1">gemini-3.8-flash</code>), otherwise{' '}
                <strong style={{ color: 'var(--ink-text)' }}>OpenRouter</strong> via{' '}
                <code className="rounded bg-black/5 px-1">READER_CHAPTER_LLM_KEY</code> or{' '}
                <code className="rounded bg-black/5 px-1">OPENROUTER_API_KEY</code>. Override with{' '}
                <code className="rounded bg-black/5 px-1">READER_CHAPTER_LLM_PROVIDER=google</code> or{' '}
                <code className="rounded bg-black/5 px-1">openrouter</code>. Hints can include merges, midpoint splits,
                and excerpt-only formatting notes. Apply one merge or split at a time (indices update after each edit).
              </p>
              <p className="mb-2 text-xs">
                {chapterAnalysis.stats.chapterCount} chapters · {chapterAnalysis.stats.totalWords.toLocaleString()}{' '}
                words · median {chapterAnalysis.stats.medianChapterWords.toLocaleString()} words/chapter ·{' '}
                {(chapterAnalysis.stats.shortChapterFraction * 100).toFixed(0)}% under{' '}
                {chapterAnalysis.tinyWordThreshold}w
              </p>

              {chapterAnalysis.duplicateTitleGroups.length > 0 ? (
                <div className="mb-3">
                  <p className="mb-1 font-medium" style={{ color: 'var(--ink-text)' }}>
                    Duplicate chapter titles
                  </p>
                  <ul className="list-disc pl-5 text-xs">
                    {chapterAnalysis.duplicateTitleGroups.map((g) => (
                      <li key={g.normalized}>
                        “{g.normalized}” — chapters {g.indices.map((i) => i + 1).join(', ')}
                      </li>
                    ))}
                  </ul>
                </div>
              ) : null}

              {chapterAnalysis.splitHints.length > 0 ? (
                <div className="mb-3">
                  <p className="mb-1 font-medium" style={{ color: 'var(--ink-text)' }}>
                    Possible stuck-together chapters
                  </p>
                  <ul className="list-disc pl-5 text-xs">
                    {chapterAnalysis.splitHints.map((h) => (
                      <li key={`${h.chapterIndex}-${h.title}`}>
                        Ch. {h.chapterIndex + 1} ({h.title}): {h.reason}
                      </li>
                    ))}
                  </ul>
                </div>
              ) : null}

              {chapterAnalysis.heuristicMerges.length > 0 ? (
                <div className="mb-3">
                  <p className="mb-1 font-medium" style={{ color: 'var(--ink-text)' }}>
                    Suggested merges (local)
                  </p>
                  <ul className="space-y-2">
                    {chapterAnalysis.heuristicMerges.map((s) => (
                      <li
                        key={`${s.startIndex}-${s.endIndex}`}
                        className="flex flex-wrap items-start justify-between gap-2 text-xs"
                      >
                        <span>
                          Ch. {s.startIndex + 1}–{s.endIndex + 1}: {s.reason}
                        </span>
                        <button
                          type="button"
                          data-testid={`reader-apply-merge-${s.startIndex}-${s.endIndex}`}
                          className="shrink-0 rounded-full border px-3 py-1 text-xs font-semibold"
                          style={{ borderColor: 'var(--ink-border)', color: 'var(--ink-text)' }}
                          onClick={() => applyMergeRangeToDraft(s.startIndex, s.endIndex)}
                        >
                          Merge
                        </button>
                      </li>
                    ))}
                  </ul>
                </div>
              ) : null}

              <div className="mb-2 flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  data-testid="reader-ai-chapter-hints"
                  disabled={aiBusy}
                  onClick={() => void fetchAiChapterHints()}
                  className="rounded-full border px-3 py-2 text-xs font-semibold disabled:opacity-50"
                  style={{ borderColor: 'var(--ink-border)', color: 'var(--ink-text)' }}
                >
                  {aiBusy ? 'Asking model…' : 'AI structure hints (merges / splits)'}
                </button>
              </div>
              {aiError ? (
                <p className="mb-2 text-xs" style={{ color: '#7f1d1d' }}>
                  {aiError}
                </p>
              ) : null}
              {aiNotes.length > 0 ? (
                <ul className="mb-2 list-disc pl-5 text-xs">
                  {aiNotes.map((n, i) => (
                    <li key={`${i}-${n.slice(0, 48)}`}>{n}</li>
                  ))}
                </ul>
              ) : null}
              {aiFormatNotes.length > 0 ? (
                <div
                  className="mb-2 rounded-xl border px-3 py-2 text-xs"
                  style={{ borderColor: 'var(--ink-border)', color: 'var(--ink-muted)' }}
                >
                  <p className="mb-1 font-medium" style={{ color: 'var(--ink-text)' }}>
                    Formatting (excerpt-only, advisory)
                  </p>
                  <ul className="list-disc pl-5">
                    {aiFormatNotes.map((n, i) => (
                      <li key={`${i}-${n.slice(0, 48)}`}>{n}</li>
                    ))}
                  </ul>
                </div>
              ) : null}
              {aiMerges.length > 0 ? (
                <div>
                  <p className="mb-1 font-medium" style={{ color: 'var(--ink-text)' }}>
                    AI suggested merges
                  </p>
                  <ul className="space-y-2">
                    {aiMerges.map((s) => (
                      <li
                        key={`ai-${s.startIndex}-${s.endIndex}`}
                        className="flex flex-wrap items-start justify-between gap-2 text-xs"
                      >
                        <span>
                          Ch. {s.startIndex + 1}–{s.endIndex + 1}: {s.reason}
                        </span>
                        <button
                          type="button"
                          className="shrink-0 rounded-full border px-3 py-1 text-xs font-semibold"
                          style={{ borderColor: 'var(--ink-border)', color: 'var(--ink-text)' }}
                          onClick={() => applyMergeRangeToDraft(s.startIndex, s.endIndex)}
                        >
                          Merge
                        </button>
                      </li>
                    ))}
                  </ul>
                </div>
              ) : null}
              {aiSplitChapters.length > 0 ? (
                <div className="mb-2">
                  <p className="mb-1 font-medium" style={{ color: 'var(--ink-text)' }}>
                    AI suggested splits
                  </p>
                  <p className="mb-2 text-xs" style={{ color: 'var(--ink-muted)' }}>
                    Uses midpoint word split as a first pass — refine titles after.
                  </p>
                  <ul className="space-y-2">
                    {aiSplitChapters.map((s) => (
                      <li
                        key={`ai-split-${s.chapterIndex}`}
                        className="flex flex-wrap items-start justify-between gap-2 text-xs"
                      >
                        <span>
                          Ch. {s.chapterIndex + 1}: {s.reason}
                        </span>
                        <button
                          type="button"
                          data-testid={`reader-ai-split-${s.chapterIndex}`}
                          className="shrink-0 rounded-full border px-3 py-1 text-xs font-semibold"
                          style={{ borderColor: 'var(--ink-border)', color: 'var(--ink-text)' }}
                          onClick={() => applyAiSplitAtMidpoint(s.chapterIndex)}
                        >
                          Split at midpoint
                        </button>
                      </li>
                    ))}
                  </ul>
                </div>
              ) : null}
            </div>
          ) : null}

          <div className="space-y-4">
            {draft.chapters.map((chapter, index) => {
              const preview = selectImportPreviewParagraphs(chapter.paragraphs)
              return (
                <div
                  key={chapter.id}
                  className="rounded-2xl border p-4"
                  style={{ borderColor: 'var(--ink-border)', backgroundColor: 'var(--ink-bg)' }}
                >
                  <div className="mb-3 flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
                    <div className="flex-1">
                      <label className="block">
                        <span
                          className="mb-1 block text-xs font-semibold tracking-[0.18em] uppercase"
                          style={{ color: 'var(--ink-muted)' }}
                        >
                          Chapter {index + 1}
                        </span>
                        <input
                          value={chapter.title}
                          onChange={(event) =>
                            setDraft((current) =>
                              current
                                ? {
                                    ...current,
                                    chapters: renameChapter(current.chapters, chapter.id, event.target.value),
                                  }
                                : current,
                            )
                          }
                          className="w-full rounded-xl border px-3 py-2 text-sm outline-none"
                          style={{
                            borderColor: 'var(--ink-border)',
                            backgroundColor: 'var(--ink-paper)',
                            color: 'var(--ink-text)',
                          }}
                        />
                      </label>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        data-testid="reader-merge-up"
                        disabled={index === 0}
                        onClick={() =>
                          setDraft((current) =>
                            current
                              ? { ...current, chapters: mergeWithPreviousChapter(current.chapters, chapter.id) }
                              : current,
                          )
                        }
                        className="rounded-full border px-3 py-2 text-xs font-semibold disabled:opacity-40"
                        style={{ borderColor: 'var(--ink-border)', color: 'var(--ink-text)' }}
                      >
                        Merge up
                      </button>
                      <button
                        type="button"
                        data-testid="reader-split-chapter"
                        disabled={chapter.paragraphs.length < 2}
                        onClick={() =>
                          setDraft((current) =>
                            current
                              ? { ...current, chapters: splitChapterAtMidpoint(current.chapters, chapter.id) }
                              : current,
                          )
                        }
                        className="rounded-full border px-3 py-2 text-xs font-semibold disabled:opacity-40"
                        style={{ borderColor: 'var(--ink-border)', color: 'var(--ink-text)' }}
                      >
                        Split in half
                      </button>
                    </div>
                  </div>

                  <div className="mb-3 flex flex-wrap gap-3 text-xs" style={{ color: 'var(--ink-muted)' }}>
                    <span>{chapter.wordCount.toLocaleString()} words</span>
                    <span>{chapter.paragraphs.length} paragraphs</span>
                  </div>

                  <div
                    className="reader-import-preview-prose max-h-[min(28rem,55vh)] overflow-y-auto rounded-2xl border px-4 py-4 text-[15px] leading-[1.75]"
                    style={{
                      borderColor: 'var(--ink-border)',
                      backgroundColor: 'var(--ink-paper)',
                      color: 'var(--ink-text)',
                    }}
                  >
                    {preview.show.map((paragraph, pi) => (
                      <p key={`${chapter.id}-pv-${pi}-${paragraph.slice(0, 24)}`}>{paragraph}</p>
                    ))}
                    {preview.truncated ? (
                      <p className="mb-0 text-sm italic" style={{ color: 'var(--ink-muted)' }}>
                        Preview only — open the reader after saving to see the full chapter.
                      </p>
                    ) : null}
                  </div>
                </div>
              )
            })}
          </div>
        </div>
      ) : null}
    </section>
  )
}
