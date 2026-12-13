/**
 * Renders sanitized inline NYT clue and note markup (`i`, `b`, `sub`, `sup`, `br`, and trusted NYT `img` tags)
 * as safe React elements without `dangerouslySetInnerHTML`.
 */

import { Fragment, type ReactNode } from 'react'

const ENTITIES: Record<string, string> = {
  '&amp;': '&',
  '&lt;': '<',
  '&gt;': '>',
  '&quot;': '"',
  '&#39;': "'",
}

const NYT_IMG_SRC =
  /^https:\/\/(?:www\.nytimes\.com|static01\.nyt\.com|games-assets\.storage\.googleapis\.com|games-phoenix-assets-prd\.s3\.us-east-1\.amazonaws\.com)\//

/** Decodes basic HTML entities emitted by `sanitizeNytMarkup`. */
function decodeEntities(text: string): string {
  return text.replace(/&(amp|lt|gt|quot|#39);/g, (m) => ENTITIES[m] ?? m)
}

/** Parses sanitized inline NYT markup into React nodes. */
function renderTokens(html: string): ReactNode[] {
  const token = /<(\/?)(i|b|sub|sup|br|img)(?:\s+src="([^"]*)"\s+alt="([^"]*)")?>/g
  const stack: { tag: string; children: ReactNode[] }[] = [{ tag: 'root', children: [] }]
  let last = 0
  let key = 0

  const pushText = (raw: string) => {
    if (raw) stack.at(-1)!.children.push(decodeEntities(raw))
  }

  for (const match of html.matchAll(token)) {
    const idx = match.index ?? 0
    pushText(html.slice(last, idx))
    last = idx + match[0].length
    const [, closing, tag, src, alt] = match
    if (tag === 'br') {
      stack.at(-1)!.children.push(<br key={key++} />)
    } else if (tag === 'img' && !closing) {
      const url = decodeEntities(src ?? '')
      if (NYT_IMG_SRC.test(url)) {
        stack
          .at(-1)!
          .children.push(
            <img
              key={key++}
              src={url}
              alt={decodeEntities(alt ?? '')}
              className="my-0.5 inline-block max-h-11 w-auto align-middle"
            />,
          )
      }
    } else if (!closing && tag) {
      stack.push({ tag, children: [] })
    } else if (closing && stack.length > 1 && stack.at(-1)!.tag === tag) {
      const top = stack.pop()!
      const el =
        top.tag === 'i' ? (
          <em key={key++}>{top.children}</em>
        ) : top.tag === 'b' ? (
          <strong key={key++}>{top.children}</strong>
        ) : top.tag === 'sub' ? (
          <sub key={key++}>{top.children}</sub>
        ) : (
          <sup key={key++}>{top.children}</sup>
        )
      stack.at(-1)!.children.push(el)
    }
  }
  pushText(html.slice(last))
  while (stack.length > 1) {
    const top = stack.pop()!
    stack.at(-1)!.children.push(<Fragment key={key++}>{top.children}</Fragment>)
  }
  return stack[0]!.children
}

/** Renders formatted NYT clue/note markup when present, falling back to plain text. */
export default function NytMarkup({ html, fallback }: { html?: string | undefined; fallback: string }) {
  if (!html) return <>{fallback}</>
  return <>{renderTokens(html)}</>
}
