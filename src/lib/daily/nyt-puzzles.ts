import { parse, type Node as HtmlNode } from 'node-html-parser'
import { z } from 'zod'
import type { NytGame } from '@/lib/daily'
import { score } from '@/lib/spelling-bee'

export const NYT_PATH: Record<NytGame, string> = {
  fivefold: 'wordle/v2',
  bee: 'spelling-bee/v1',
  mini: 'crosswords/v6/puzzle/mini',
  connections: 'connections/v2',
}
const word = z.string().regex(/^[a-z]+$/)
const dated = z.object({ print_date: z.string() })

/** Fail closed when an upstream schema or publication date changes. */
export function normalizeNytPuzzle(game: NytGame, value: unknown, day: string) {
  if (game === 'fivefold') {
    const p = dated
      .extend({
        id: z.number(),
        solution: word.length(5),
        days_since_launch: z.number(),
        editor: z.string().optional(),
      })
      .parse(value)
    if (p.print_date !== day) throw Error('NYT returned a different puzzle date')
    return { date: day, answer: p.solution, id: p.id, number: p.days_since_launch, editor: p.editor ?? '' }
  }
  if (game === 'bee') {
    // The feed lists pangrams outside its answers on most days, so both lists make up the accepted words.
    const p = dated
      .extend({
        center_letter: word.length(1),
        outer_letters: z.union([word.length(6), z.array(word.length(1)).length(6)]),
        answers: z.array(word.min(4)).nonempty(),
        pangrams: z.array(word).nonempty(),
      })
      .parse(value)
    // The NYT sometimes publishes a pangram only in the pangrams field.
    const center = p.center_letter,
      outer = [...p.outer_letters],
      letters = new Set([center, ...outer]),
      answers = [...new Set([...p.answers, ...p.pangrams])].sort()
    if (
      p.print_date !== day ||
      letters.size !== 7 ||
      answers.some((w) => !w.includes(center) || [...w].some((l) => !letters.has(l)))
    )
      throw Error('Invalid NYT hive or date')
    const pangrams = answers.filter((w) => new Set(w).size === 7)
    if (pangrams.length !== p.pangrams.length || p.pangrams.some((w) => !pangrams.includes(w)))
      throw Error('Incomplete NYT pangrams')
    return {
      date: day,
      id: center + outer.join(''),
      center,
      outer,
      answers,
      pangrams,
      max: answers.reduce((n, w) => n + score(w), 0),
    }
  }
  if (game === 'connections') {
    const p = dated
      .extend({
        categories: z
          .array(
            z.object({
              title: z.string().min(1),
              cards: z
                .array(
                  z.object({
                    content: z.string().min(1).optional(),
                    image_url: z.string().url().optional(),
                    image_alt_text: z.string().min(1).optional(),
                    position: z.number().int().min(0).max(15),
                  }),
                )
                .length(4),
            }),
          )
          .length(4),
      })
      .parse(value)
    const cards = p.categories.flatMap((c) => c.cards)
    const label = (c: (typeof cards)[number]) => c.content ?? c.image_alt_text ?? ''
    if (
      cards.some(
        (c) =>
          !label(c) ||
          (c.image_url &&
            !/^https:\/\/(?:games-assets\.storage\.googleapis\.com|games-phoenix-assets-prd\.s3\.us-east-1\.amazonaws\.com)\/images\/connections\//.test(
              c.image_url,
            )),
      )
    )
      throw Error('Unsupported Connections tile')
    if (
      p.print_date !== day ||
      new Set(cards.map(label)).size !== 16 ||
      new Set(cards.map((c) => c.position)).size !== 16
    )
      throw Error('Unsupported NYT Connections puzzle or date')
    const id = `nyt-archive-${day}`
    return {
      date: day,
      id,
      slug: id,
      version: 1 as const,
      title: `Connections · ${day}`,
      description: `Original NYT puzzle for ${day}`,
      groups: p.categories.map((c, i) => ({
        category: c.title,
        difficulty: (['yellow', 'green', 'blue', 'purple'] as const)[i]!,
        words: c.cards.map(label) as [string, string, string, string],
      })),
      startingWords: [...cards].sort((a, b) => a.position - b.position).map(label),
      tileImages: Object.fromEntries(
        cards.filter((c) => c.image_url).map((c) => [label(c), { url: c.image_url!, alt: label(c) }]),
      ),
      difficultyKnown: true,
      tags: ['nyt', day],
      authorDisplay: 'The New York Times',
      authorFingerprint: '',
      createdAt: `${day}T00:00:00Z`,
      updatedAt: `${day}T00:00:00Z`,
    }
  }
  return normalizeNytCrossword(value, day)
}

const NYT_ASSET_HOST =
  /^https:\/\/(?:www\.nytimes\.com|static01\.nyt\.com|games-assets\.storage\.googleapis\.com|games-phoenix-assets-prd\.s3\.us-east-1\.amazonaws\.com)\//

const NYT_EXTERNAL_CELLS: Record<string, number[]> = {
  '1995-02-02': [0, 1, 2, 3, 4, 5, 6, 8, 9, 10, 11, 12, 13, 14],
  '2004-11-02': [225, 226, 227, 228, 229, 230, 231, 232, 233, 234, 235, 237, 238, 239],
  '2014-10-30': [
    0, 1, 2, 13, 14, 15, 16, 17, 30, 31, 32, 47, 208, 223, 224, 225, 238, 239, 240, 241, 242, 253, 254, 255,
  ],
  '2015-01-06': [60, 61, 62, 88, 89, 135, 136, 162, 163, 164],
  '2018-02-14': [
    0, 1, 6, 7, 8, 9, 10, 15, 16, 17, 24, 25, 26, 33, 42, 170, 186, 187, 188, 202, 203, 204, 205, 206, 218, 219, 220,
    221, 222, 223, 224, 234, 235, 236, 237, 238, 239, 240, 241, 242, 250, 251, 252, 253, 254, 255, 256, 257, 258, 259,
    260, 266, 267, 268, 269, 270, 271, 272, 273, 274, 275, 276, 277, 278, 282, 283, 284, 285, 286, 287, 288,
  ],
}

/** Escapes HTML special characters in text and attribute values. */
function escapeHtml(text: string): string {
  return text
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;')
}

/** Keeps only safe inline formatting tags and NYT-hosted clue images from NYT HTML snippets. */
export function sanitizeNytMarkup(html: string): string {
  const render = (node: HtmlNode): string => {
    if (node.nodeType === 3) return escapeHtml(node.text)
    if (node.nodeType !== 1) return ''
    const el = node as unknown as {
      tagName?: string
      getAttribute?: (k: string) => string | undefined
      childNodes: HtmlNode[]
    }
    const tag = el.tagName?.toLowerCase() ?? ''
    if (tag === 'script' || tag === 'style') return ''
    if (tag === 'br') return '<br>'
    if (tag === 'img') {
      const src = el.getAttribute?.('src') ?? ''
      if (!NYT_ASSET_HOST.test(src)) return ''
      const alt = el.getAttribute?.('alt') ?? ''
      return `<img src="${escapeHtml(src)}" alt="${escapeHtml(alt)}">`
    }
    const inner = el.childNodes.map(render).join('')
    if (tag === 'i' || tag === 'em') return `<i>${inner}</i>`
    if (tag === 'b' || tag === 'strong') return `<b>${inner}</b>`
    if (tag === 'sub' || tag === 'sup') return `<${tag}>${inner}</${tag}>`
    return inner
  }
  return parse(html).childNodes.map(render).join('')
}

/** Reads the shared Mini and full-size publisher grid format and checks its publication date. */
export function normalizeNytCrossword(value: unknown, day: string) {
  const p = z
    .object({
      publicationDate: z.string(),
      id: z.number(),
      title: z.string().optional(),
      constructors: z.array(z.string()).optional(),
      editor: z.string().optional(),
      copyright: z.string().optional(),
      assets: z.array(z.object({ uri: z.string().optional() })).optional(),
      notes: z
        .array(
          z.object({
            text: z.string().optional(),
            spoiler: z.boolean().optional(),
            platforms: z.object({ web: z.boolean().optional() }).optional(),
          }),
        )
        .optional(),
      relatedContent: z.object({ url: z.string().optional() }).optional(),
      body: z
        .array(
          z.object({
            dimensions: z.object({ width: z.number().int().min(1).max(25), height: z.number().int().min(1).max(25) }),
            overlays: z
              .object({
                beforeStart: z.number().int().positive().optional(),
                afterSolve: z.number().int().positive().optional(),
              })
              .optional(),
            cells: z.array(
              z.object({
                answer: z.string().optional(),
                type: z.number().int().optional(),
                moreAnswers: z.object({ valid: z.array(z.string()).optional() }).optional(),
              }),
            ),
            clues: z
              .array(
                z.object({
                  label: z.union([z.string(), z.number()]),
                  direction: z.enum(['Across', 'Down']),
                  cells: z.array(z.number().int().nonnegative()).nonempty(),
                  relatives: z.array(z.number().int().nonnegative()).optional(),
                  text: z.array(z.object({ plain: z.string(), formatted: z.string().optional() })),
                }),
              )
              .nonempty(),
          }),
        )
        .nonempty(),
    })
    .parse(value)
  const b = p.body[0]!,
    { width, height } = b.dimensions,
    cells = b.cells.map((c) => c.answer || null),
    alternatives = Object.fromEntries(
      b.cells.flatMap((c, i) => (c.moreAnswers?.valid?.length ? [[i, c.moreAnswers.valid]] : [])),
    )
  if (
    p.publicationDate !== day ||
    cells.length !== width * height ||
    b.clues.some((c) => c.cells.some((i) => !cells[i]))
  )
    throw Error('Invalid NYT crossword grid or date')
  const circles = b.cells.flatMap((c, i) => (c.type === 2 && cells[i] ? [i] : []))
  const shades = b.cells.flatMap((c, i) => (c.type === 3 && cells[i] ? [i] : []))
  const extraExternal = new Set(NYT_EXTERNAL_CELLS[day] ?? [])
  const external = b.cells.flatMap((c, i) => (!cells[i] && (c.type === 4 || extraExternal.has(i)) ? [i] : []))
  const notes = (p.notes ?? [])
    .filter((n) => n.text?.trim() && n.platforms?.web !== false)
    .map((n) => ({ text: sanitizeNytMarkup(n.text!.trim()), ...(n.spoiler ? { spoiler: true } : {}) }))
  const assetUri = (index?: number) => {
    const uri = index ? p.assets?.[index - 1]?.uri : undefined
    return uri && NYT_ASSET_HOST.test(uri) ? uri : undefined
  }
  const beforeStart = assetUri(b.overlays?.beforeStart)
  const afterSolve = assetUri(b.overlays?.afterSolve)
  const overlays =
    beforeStart || afterSolve ? { ...(beforeStart && { beforeStart }), ...(afterSolve && { afterSolve }) } : undefined
  const relatedUrl =
    p.relatedContent?.url && NYT_ASSET_HOST.test(p.relatedContent.url) ? p.relatedContent.url : undefined
  const themeTitle = p.title?.trim() || undefined
  return {
    date: day,
    id: p.id,
    ...(themeTitle && { themeTitle }),
    constructors: p.constructors ?? [],
    editor: p.editor ?? '',
    copyright: p.copyright ?? '',
    ...(relatedUrl && { relatedUrl }),
    width,
    height,
    cells,
    ...(Object.keys(alternatives).length ? { alternatives } : {}),
    ...(circles.length ? { circles } : {}),
    ...(shades.length ? { shades } : {}),
    ...(external.length ? { external } : {}),
    ...(notes.length ? { notes } : {}),
    ...(overlays && { overlays }),
    clues: b.clues.map((c) => {
      const plain = c.text.map((t) => t.plain.replace(/^\[aria-label\]\s*/, '')).join('')
      const formatted = c.text.some((t) => t.formatted)
        ? c.text
            .map((t) =>
              t.formatted ? sanitizeNytMarkup(t.formatted.replace(/^.+?(?=<img)/, '')) : escapeHtml(t.plain),
            )
            .join('')
        : undefined
      const relatives = (c.relatives ?? [])
        .map((i) => b.clues[i])
        .filter((rel): rel is NonNullable<typeof rel> => Boolean(rel))
        .map((rel) => `${rel.label} ${rel.direction}`)
      return {
        number: String(c.label),
        direction: c.direction,
        text: plain,
        ...(formatted && formatted !== escapeHtml(plain) ? { formatted } : {}),
        ...(relatives.length ? { relatives } : {}),
        cells: c.cells,
        answer: c.cells.map((i) => cells[i]).join(''),
      }
    }),
  }
}
