/* eslint-disable @next/next/no-img-element -- Keep publisher-hosted clues at their original URLs. */
/**
 * Renders the publisher's clue text: its inline marks, its media markers, and the markers that follow a round's
 * answers (a slot per answer, rows of slots, counts of what is left, parts shown once an answer is found).
 */
import type { CSSProperties, ReactNode } from 'react'

/** The answers a text's markers follow: every answer's name, the names found, and whether the rest are shown. */
export type HintAnswers = { names: string[]; found: string[]; all?: boolean | undefined }

const origin = 'https://dailyorbs.com'
const iconPaths: Record<string, string> = {
  animal: 'animals',
  sport: 'sports',
  invention: 'inventions',
  exchange: 'exchange',
  disease: 'disease',
  celestial: 'celestial',
  logo: 'logos/brand-marks',
  flag: 'flags',
}

/** The layout and type properties a marker's own style may set. Nothing here loads a resource or leaves the flow. */
const STYLES = new Set(
  (
    'display width minWidth maxWidth height minHeight maxHeight margin marginTop marginRight marginBottom marginLeft ' +
    'marginInline marginBlock padding paddingTop paddingRight paddingBottom paddingLeft float border borderRadius ' +
    'verticalAlign boxShadow background aspectRatio objectFit objectPosition boxSizing filter opacity fontSize ' +
    'fontWeight color whiteSpace lineHeight columnGap rowGap gap flexWrap textAlign'
  ).split(' '),
)

/**
 * Reads a marker's `a:b;c:d` style into the properties the original applies to it, dropping any other property and
 * any value with a quote, a function that could load a resource, or a negative margin.
 */
function styleOf(text: string | undefined): CSSProperties | undefined {
  const style: Record<string, string> = {}
  for (const rule of (text ?? '').split(';')) {
    const at = rule.indexOf(':')
    const name = rule
      .slice(0, at)
      .trim()
      .replace(/-([a-z])/g, (_, letter: string) => letter.toUpperCase())
    const value = rule.slice(at + 1).trim()
    // A value is plain CSS words and numbers, with only the functions the publisher uses, and no pull outside its box.
    const plain = (name.startsWith('margin') ? /^[\w\s.%]+$/ : /^[\w\s.,%#()/+*-]+$/).test(value)
    const calls = [...value.matchAll(/([\w-]+)\(/g)].every(([, call]) =>
      ['calc', 'clamp', 'min', 'max', 'rgb', 'rgba', 'var', 'invert'].includes(call!),
    )
    if (at > 0 && STYLES.has(name) && plain && calls) style[name] = value
  }
  return Object.keys(style).length ? style : undefined
}

/**
 * Resolves a publisher media path to its URL on the publisher's site, and nothing for any other host.
 */
function mediaUrl(path: string | undefined) {
  if (!path) return
  try {
    const url = new URL(path, origin)
    if (url.origin === origin && !url.username && !url.password) return url.href
  } catch {}
}

function Detail({ kind, parts }: { kind: string; parts: string[] }) {
  const [mode, code, cx, cy, zoom, angle, slot, ratio, x = '0', y = '0', w = '640', h = '480'] = parts
  if (!code || !/^[a-z0-9-]+$/.test(code)) return null
  const [left, top, width, height, centerX, centerY, scale, rotation] = [
    Number(x),
    Number(y),
    Number(w),
    Number(h),
    Number(cx),
    Number(cy),
    Number(zoom),
    Number(angle),
  ]
  if (
    ![left, top, width, height, centerX, centerY, scale, rotation].every(Number.isFinite) ||
    scale <= 0 ||
    width <= 0 ||
    height <= 0
  )
    return null

  const path =
    kind === 'coat-detail'
      ? '/coat-details/arms-' + code.replace(/^coat-/, '') + '.svg'
      : code.startsWith('commons-')
        ? '/flag-details/flags/' + code.slice(8) + '.svg'
        : '/flags/' + code + '.svg'
  const aspect = ratio === '3:2' ? 1.5 : ratio === '2:3' ? 2 / 3 : 1
  const cropWidth = width / scale
  const cropHeight = cropWidth / aspect
  const isClue = mode !== 'reveal'
  const viewBox = isClue
    ? [centerX - cropWidth / 2, centerY - cropHeight / 2, cropWidth, cropHeight]
    : [left, top, width, height]
  return (
    <svg
      className="mx-auto block w-36 max-w-full rounded bg-white"
      viewBox={viewBox.join(' ')}
      role="img"
      aria-label={(kind === 'coat-detail' ? 'Coat of arms detail ' : 'Flag detail ') + (slot ?? '')}
    >
      <image
        href={mediaUrl(path)}
        x={left}
        y={top}
        width={width}
        height={height}
        transform={isClue ? 'rotate(' + -rotation + ' ' + centerX + ' ' + centerY + ')' : undefined}
      />
    </svg>
  )
}

/**
 * Draws the arrow of a route between 2 points `lat,lon`, bent the way its great circle leaves the first and reaches
 * the second, with the route's label beside it.
 */
function Route({ parts }: { parts: string[] }) {
  const [from, to] = parts.slice(0, 2).map((part) => {
    const [lat = NaN, lon = NaN, ...rest] = part.split(',').map(Number)
    return !rest.length && Math.abs(lat) <= 90 && Math.abs(lon) <= 180 ? { lat, lon } : undefined
  })
  if (!from || !to || (from.lat === to.lat && from.lon === to.lon)) return null
  const rad = (deg: number) => (deg * Math.PI) / 180
  const bearing = (a: { lat: number; lon: number }, b: { lat: number; lon: number }) => {
    const turn = rad(b.lon - a.lon)
    const north =
      Math.cos(rad(a.lat)) * Math.sin(rad(b.lat)) - Math.sin(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.cos(turn)
    return ((Math.atan2(Math.sin(turn) * Math.cos(rad(b.lat)), north) * 180) / Math.PI + 360) % 360
  }
  const [out, back] = [bearing(from, to), (bearing(to, from) + 180) % 360]
  const heading = (deg: number) => ({ x: Math.sin(rad(deg)), y: -Math.cos(rad(deg)) })
  const [o, b] = [heading(out), heading(back)]
  const length = Math.hypot(o.x + b.x, o.y + b.y)
  const along = length > 0.001 ? { x: (o.x + b.x) / length, y: (o.y + b.y) / length } : o
  const start = { x: 22 - along.x * 15, y: 22 - along.y * 15 }
  const end = { x: 22 + along.x * 15, y: 22 + along.y * 15 }
  const at = (...values: number[]) => values.map((value) => Number(value.toFixed(1))).join(' ')
  const curve = at(start.x + o.x * 13, start.y + o.y * 13, end.x - b.x * 13, end.y - b.y * 13, end.x, end.y)
  const head = 'M -5 -4 L 5 0 L -5 4 L -2 0 Z'
  return (
    <span
      role="img"
      aria-label={'Route from ' + parts[0] + ' to ' + parts[1] + (parts[2] ? ', ' + parts[2] : '')}
      className="inline-flex items-center gap-0.5 align-middle text-[var(--ink-muted)]"
    >
      <svg viewBox="0 0 44 44" aria-hidden="true" className="block h-8 w-8 overflow-visible">
        <path d={'M ' + at(start.x, start.y) + ' C ' + curve} fill="none" stroke="currentColor" strokeWidth="1.8" />
        <path d={head} transform={`translate(${at(start.x, start.y)}) rotate(${at(out + 90)})`} fill="currentColor" />
        <path d={head} transform={`translate(${at(end.x, end.y)}) rotate(${at(back - 90)})`} fill="currentColor" />
      </svg>
      {parts[2] && <span className="text-sm font-semibold tabular-nums">{parts[2]}</span>}
    </span>
  )
}

/** The line an answer not yet found stands on. */
const line = 'border-b border-[var(--ink-border)] text-[var(--ink-muted)]'

/**
 * Tells how far an answer has come: found, shown at the round's end, or open. A marker names the answer by its slug,
 * the name in lowercase with a hyphen for each run of other characters.
 */
function slotState(slug: string, answers: HintAnswers | undefined) {
  const name = answers?.names.findLast(
    (entry) =>
      entry
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-|-$/g, '') === slug,
  )
  const state = name === undefined ? 'open' : answers!.found.includes(name) ? 'found' : answers!.all ? 'shown' : 'open'
  return { name, state } as const
}

/**
 * Renders 1 `{{kind:data}}` marker: media, a blank, or a part that follows the round's answers.
 */
function marker(token: string, answers?: HintAnswers): ReactNode {
  if (token === 'row-break') return <br />
  if (token === 'input') return <span aria-label="blank">____</span>
  const prefix = token.indexOf(':')
  const kind = prefix < 0 ? token : token.slice(0, prefix)
  const data = prefix < 0 ? '' : token.slice(prefix + 1).replace(/\\([\\_*~|[\]])/g, '$1')
  const parts = data.split('|')
  const [first, second, third, fourth] = parts
  const decoded = parts.map((part) => {
    try {
      return decodeURIComponent(part)
    } catch {
      return part
    }
  })

  if (kind === 'dim') {
    const styled = data.lastIndexOf('|style:')
    return (
      <span className="font-normal text-[var(--ink-muted)]" style={styleOf(styled < 0 ? '' : data.slice(styled + 7))}>
        {styled < 0 ? data : data.slice(0, styled)}
      </span>
    )
  }
  if (kind === 'star') return <span className="text-[var(--ink-muted)]">{'*'.repeat(parseInt(data, 10) || 1)}</span>
  if (kind === 'clear') return <span aria-hidden="true" className="clear-both block h-0" />
  if (kind === 'footnote') return <span className="clear-both block text-sm opacity-60">{data}</span>
  // 2 species, the relative they are measured against, and the ages of the 2 common ancestors.
  if (kind === 'ancestry-tree' && decoded.length === 5 && decoded.every((part) => part.trim())) {
    const [subject, relative, outgroup, recent, older] = decoded
    return (
      <span
        role="img"
        aria-label={
          `${subject} and ${relative} share a common ancestor about ${recent} million years ago. Their common ` +
          `ancestor with ${outgroup} is about ${older} million years ago.`
        }
        className="my-2 block w-full max-w-md text-start text-[var(--ink-muted)]"
      >
        <span className="block text-sm">Common ancestors · millions of years ago</span>
        <span
          aria-hidden="true"
          className="grid grid-cols-[minmax(0,1fr)_fit-content(40%)] grid-rows-[repeat(3,2.75em)] gap-x-2"
        >
          <span className="relative row-span-3 min-w-0">
            <svg viewBox="0 0 240 132" preserveAspectRatio="none" className="block h-full w-full overflow-visible">
              <path
                d="M8 77 H40 M40 44 V110 H240 M40 44 H140 M140 22 V66 M140 22 H240 M140 66 H240"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                vectorEffect="non-scaling-stroke"
              />
            </svg>
            <span className="absolute bottom-0 left-[16.7%] -translate-x-1/2 text-sm">{older}</span>
            <span className="absolute top-[59%] left-[58.3%] -translate-x-1/2 text-sm font-bold">{recent}</span>
          </span>
          {[subject, relative, outgroup].map((name, index) => (
            <span key={index} className={'col-start-2 self-center ' + (index ? '' : 'font-bold')}>
              {name}
            </span>
          ))}
        </span>
        <span className="block text-sm">Estimated dates; branch lengths are not to scale.</span>
      </span>
    )
  }
  // An answer's slot: its name (or the marker's own text) once found, the marker's placeholder on a line before.
  if (kind === 'ans') {
    const { name, state } = slotState(first ?? '', answers)
    const text = state === 'open' ? (name === undefined ? '' : (third ?? '')) : (second ?? name!)
    const tone = { found: 'font-semibold', shown: 'text-[var(--ink-muted)]', open: line + ' min-w-16 text-sm' }[state]
    return (
      <span className={'inline-block ' + tone} data-slot={state}>
        {text.includes('\t') ? marker('tabstop:' + text.replace('\t', '~')) : text || '\u00a0'}
      </span>
    )
  }
  // 2 parts set in columns, the first 3rem wide.
  if (kind === 'tabstop' && data.includes('~'))
    return (
      <span className="inline-grid grid-cols-[3rem_auto]">
        <span>{data.slice(0, data.indexOf('~'))}</span>
        <span>{data.slice(data.indexOf('~') + 1)}</span>
      </span>
    )
  // A row of answers `slug~flag~label~width`, each an empty line of its width until found.
  if (kind === 'progress-row')
    return (
      <span className="inline-flex flex-wrap items-baseline gap-x-9 gap-y-2" style={styleOf(first)}>
        {(second ?? '').split(';').map((entry, index) => {
          const [slug = '', flag, label, width] = entry.split('~')
          const { state } = slotState(slug, answers)
          return (
            <span
              key={index}
              data-slot={state}
              className={
                'inline-flex items-center gap-1 whitespace-nowrap ' +
                (state === 'open' ? line : state === 'shown' ? 'text-[var(--ink-muted)]' : '')
              }
              style={state === 'open' && /^[\d.]+(rem|em|ch|px)$/.test(width ?? '') ? { minWidth: width } : undefined}
            >
              {state !== 'open' && flag && marker('flag:' + flag)}
              <span className={state === 'open' ? 'invisible' : ''}>{label}</span>
            </span>
          )
        })}
      </span>
    )
  if (kind === 'geo-route') return <Route parts={parts} />
  if (kind === 'blank')
    return (
      <span
        aria-hidden="true"
        className="inline-block h-[1em] border-b border-[var(--ink-border)]"
        style={{ width: /^\d+(\.\d+)?(ch|em|rem|px)$/.test(data) ? data : '5em' }}
      />
    )
  if (kind === 'flag-detail' || kind === 'coat-detail') return <Detail kind={kind} parts={parts} />
  if (kind === 'swatch' && first && /^#?[0-9a-f]{6}$/i.test(first ?? '')) {
    const hex = '#' + first.replace(/^#/, '')
    const size = parts.includes('category')
      ? 'h-4 w-6'
      : parts.includes('reveal-leading')
        ? 'h-[52px] w-[42px]'
        : 'h-9 w-9'
    return (
      <span className="inline-flex items-center gap-1.5 align-middle">
        <span role="img" aria-label={hex} className={'block rounded border ' + size} style={{ background: hex }} />
        {!parts.includes('no-label') && hex.toUpperCase()}
      </span>
    )
  }
  // A picture `src|alt|style|mode|caption`: `monochrome` paints its shape in the text color.
  if (kind === 'img' || kind === 'picture') {
    const src = mediaUrl(kind === 'picture' ? second : first)
    const alt = (kind === 'picture' ? third : second) ?? 'Picture clue'
    const style = styleOf(kind === 'picture' ? fourth : third)
    if (!src) return alt
    if (kind === 'img' && fourth === 'monochrome') {
      const mask = `url("${src}") center / contain no-repeat`
      return (
        <span
          role="img"
          aria-label={alt}
          className="inline-block max-w-full align-middle"
          style={{ ...style, backgroundColor: 'currentColor', WebkitMask: mask, mask }}
        />
      )
    }
    const inline = String(style?.display ?? '').includes('inline')
    const picture = (
      <img
        src={src}
        alt={alt}
        className={
          'max-w-full ' +
          (style ? (inline ? 'align-middle' : '') : 'mx-auto my-1 block max-h-44 rounded object-contain') +
          (fourth === 'desktop-float-left' ? ' sm:float-left sm:mr-3' : '')
        }
        style={style}
      />
    )
    return kind === 'img' && decoded[4] ? (
      <span
        className="block text-center"
        style={{ width: style?.width, maxWidth: style?.maxWidth, margin: style?.margin }}
      >
        {picture}
        <span className="block text-sm">{decoded[4]}</span>
      </span>
    ) : (
      picture
    )
  }
  if (kind === 'video') {
    return (
      <video
        aria-label={decoded[3] || 'Silent looping video clue'}
        className="mx-auto block aspect-square w-44 max-w-full rounded object-cover"
        style={styleOf(parts[4])}
        autoPlay
        muted
        loop
        playsInline
        poster={mediaUrl(third)}
      >
        <source src={mediaUrl(first)} type="video/webm" />
        <source src={mediaUrl(second)} type="video/mp4" />
      </video>
    )
  }
  const dir = iconPaths[kind]
  if (dir && /^[a-z0-9-]+$/i.test(first ?? '')) {
    const ext = kind === 'flag' && /^us-[a-z]{2}$/.test(first ?? '') ? 'png' : 'svg'
    return (
      <img
        src={mediaUrl('/' + dir + '/' + first + '.' + ext)}
        alt={kind === 'logo' ? 'Brand mark' : ''}
        className={
          kind === 'logo' ? 'mx-auto block h-24 max-w-full' : 'inline-block h-5 w-6 object-contain align-middle'
        }
        style={kind === 'logo' ? styleOf(second) : undefined}
      />
    )
  }
  if (kind === 'orb') return '●'
  return token
}

/** The inline marks of a text: a marker, a link whose text and address may hold brackets, bold, emphasis, strike,
 * and an address written out.
 */
const inlineToken = new RegExp(
  '(' +
    [
      /\{\{[^{}]+\}\}/,
      /\[(?:[^[\]\n]|\[[^[\]\n]*\])+\]\((?:https?:\/\/|\/|marker:)(?:[^()\s]|\([^()\s]*\))+\)/,
      /\*\*[^*\n]+\*\*/,
      /\*[^*\n]+\*/,
      /~~[^~\n]+~~/,
      /https?:\/\/[^\s()<>]+[^\s()<>.,;:!?]/,
    ]
      .map((mark) => mark.source)
      .join('|') +
    ')',
  'g',
)

/**
 * Resolves the parts of a text that the original resolves before it renders: `{{?a&!b,c}}then{{:}}else{{/}}` keeps 1
 * side by the answers found, and `{{remaining:a,b|noun}}` counts the listed answers still open, with the comma before
 * it, or vanishes when none is.
 */
export function orbsHintText(text: string, answers: HintAnswers) {
  return text
    .replace(/(,\s*)?\{\{remaining:([^}|]+)(?:\|([^}]*))?\}\}/g, (_, comma = '', slugs: string, noun?: string) => {
      const left = slugs.split(',').filter((slug) => {
        const { name, state } = slotState(slug.trim(), answers)
        return name !== undefined && state === 'open'
      }).length
      const unit = noun?.trim() ? noun.trim() + (left === 1 ? ' ' : 's ') : ''
      return left ? comma + left + ' ' + unit + 'remaining' : ''
    })
    .replace(
      /\{\{\?([a-z0-9,!&-]+)\}\}([\s\S]*?)(?:\{\{:\}\}([\s\S]*?))?\{\{\/\}\}/g,
      (_, test: string, then: string, other = '') =>
        test
          .split(',')
          .some((terms) =>
            terms
              .split('&')
              .every((term) => term.startsWith('!') === (slotState(term.replace('!', ''), answers).state === 'open')),
          )
          ? then
          : other,
    )
}

/**
 * Renders publisher clues as text and known media, with no embedded HTML. A marker's own style applies through
 * `styleOf`.
 * `block` lays the text out as paragraphs, lists and tables. `answers` makes the markers follow a round's answers.
 */
export default function PublisherOrbsText({
  text,
  answers,
  block,
}: {
  text: string
  answers?: HintAnswers | undefined
  block?: boolean
}) {
  const shown = answers ? orbsHintText(text, answers) : text
  if (block)
    return (
      <div className="space-y-2">
        {shown.split(/\n\s*\n/).map((part, index) => {
          const lines = part.trim().split('\n')
          const from = lines.findIndex((line) => line.trim().startsWith('|'))
          // A row's cells split on its pipes, apart from an escaped pipe and those inside a marker.
          const [head = [], rule = [], ...rows] = (from < 0 ? [] : lines.slice(from)).map((line) =>
            line
              .replace(/\{\{[^{}]*\}\}/g, (token) => token.replace(/\\?\|/g, '\0'))
              .replaceAll('\\|', '\0')
              .trim()
              .replace(/^\||\|$/g, '')
              .split('|')
              .map((cell) => cell.replaceAll('\0', '|').trim()),
          )
          const table = rule.length > 0 && rule.every((cell) => /^:?-+:?$/.test(cell))
          const cell = (value: string, column: number, Tag: 'th' | 'td') => (
            <Tag
              key={column}
              className={
                (Tag === 'th' ? 'border-b border-[var(--ink-border)] pb-1 font-semibold ' : 'py-1 align-baseline ') +
                (column === head.length - 1 ? '' : 'pr-3 ' + (blank ? '' : 'w-[1%] whitespace-nowrap tabular-nums'))
              }
              style={{
                textAlign: /^:.*:$/.test(rule[column] ?? '')
                  ? 'center'
                  : rule[column]?.endsWith(':')
                    ? 'right'
                    : 'left',
              }}
            >
              <PublisherOrbsText text={value} answers={answers} />
            </Tag>
          )
          const prose = table ? lines.slice(0, from) : lines
          // 4 columns without headings share the width.
          const blank = head.length === 4 && head.every((value) => !value)
          return (
            <div key={index} className="space-y-2">
              {prose.length > 0 &&
                (prose.every((line) => /^[-*] /.test(line.trim())) ? (
                  <ul className="list-disc space-y-1 pl-5">
                    {prose.map((line, at) => (
                      <li key={at}>
                        <PublisherOrbsText text={line.trim().slice(2)} answers={answers} />
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p>
                    <PublisherOrbsText text={prose.join('\n')} answers={answers} />
                  </p>
                ))}
              {table && (
                <table className={'w-full border-collapse ' + (blank ? 'table-fixed' : '')}>
                  {head.some(Boolean) && (
                    <thead>
                      <tr>{head.map((value, column) => cell(value, column, 'th'))}</tr>
                    </thead>
                  )}
                  <tbody>
                    {rows.map((row, at) => (
                      <tr key={at}>{row.map((value, column) => cell(value, column, 'td'))}</tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          )
        })}
      </div>
    )
  return (
    <span className="whitespace-pre-line">
      {shown.split(inlineToken).map((part, index) => {
        if (part.startsWith('{{') && part.endsWith('}}'))
          return <span key={index}>{marker(part.slice(2, -2), answers)}</span>
        if (part.startsWith('**') && part.endsWith('**'))
          return (
            <strong key={index}>
              <PublisherOrbsText text={part.slice(2, -2)} answers={answers} />
            </strong>
          )
        // The original sets emphasis as a quieter aside, not in italics.
        if (part.startsWith('*') && part.endsWith('*'))
          return (
            <span key={index} className="font-normal text-[var(--ink-muted)]">
              <PublisherOrbsText text={part.slice(1, -1)} answers={answers} />
            </span>
          )
        if (part.startsWith('~~') && part.endsWith('~~'))
          return (
            <s key={index}>
              <PublisherOrbsText text={part.slice(2, -2)} answers={answers} />
            </s>
          )
        // A link opens in a new tab, and a path of the publisher's site on that site. Its address may hold brackets,
        // and an address written out is its own link.
        const link = /^https?:\/\/\S+$/.test(part)
          ? [part, part, part]
          : part.match(/^\[(.+)\]\(((?:https?:\/\/|\/|marker:)\S+)\)$/)
        // A link to `marker:kind:data` is that marker with the link's text beside it.
        if (link && link[2]!.startsWith('marker:'))
          return (
            <span key={index}>
              {marker(decodeURIComponent(link[2]!.slice(7)), answers)}
              {link[1]}
            </span>
          )
        if (link)
          return (
            <a
              key={index}
              className="underline"
              href={link[2]!.startsWith('/') ? origin + link[2] : link[2]}
              target="_blank"
              rel="noopener noreferrer"
            >
              {link[1]!.replace(/\{\{[^{}]*\}\}/g, '')}
            </a>
          )
        return part.replace(/\\([\\_*~|[\]])/g, '$1')
      })}
    </span>
  )
}
