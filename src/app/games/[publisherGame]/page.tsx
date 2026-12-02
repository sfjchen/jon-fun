/**
 * Hosts the original publisher player on a dedicated sfjc.dev route.
 * Unknown games retain the standard missing-page response.
 */
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { COLLECTION_PLAYERS, TOP_LEVEL_PLAY } from '@/lib/publisher-collection'

type Props = { params: Promise<{ publisherGame: string }> }
export const dynamicParams = false

/** Lists the publisher game routes at build time. */
export function generateStaticParams() {
  return COLLECTION_PLAYERS.map(({ id }) => ({ publisherGame: id }))
}

/** Labels each page with the publisher's title. */
export async function generateMetadata({ params }: Props) {
  const { publisherGame } = await params
  return { title: COLLECTION_PLAYERS.find((game) => game.id === publisherGame)?.title }
}

/** Opens the publisher's interface with access to its full-screen version and the shared result log. */
export default async function Page({ params }: Props) {
  const { publisherGame } = await params
  const game = COLLECTION_PLAYERS.find((game) => game.id === publisherGame)
  if (!game) notFound()
  if (game.id === 'bandle') {
    return (
      <div className="relative left-1/2 -mb-6 w-screen -translate-x-1/2 md:-mb-8">
        <h1 className="sr-only">{game.title}</h1>
        <iframe
          title={game.title + ' daily game'}
          src={game.site}
          allow="fullscreen; clipboard-write; autoplay"
          className="block h-[calc(100dvh-2.75rem)] w-full border-0 md:h-[calc(100dvh-3.25rem)]"
        />
      </div>
    )
  }
  const host = new URL(game.site).host
  return (
    <main className="mx-auto max-w-3xl space-y-4">
      <header className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="font-lora text-2xl font-bold">{game.title}</h1>
        <Link className="text-sm underline" href="/games/daily-collection">
          Daily games
        </Link>
      </header>
      {!TOP_LEVEL_PLAY.has('/games/' + game.id) && (
        <iframe
          title={game.title + ' daily game'}
          src={game.site}
          allow="fullscreen; clipboard-write; autoplay"
          className="h-[80dvh] min-h-96 w-full rounded-xl border border-[var(--ink-border)]"
        />
      )}
      <a
        className="inline-block rounded-xl bg-[var(--ink-accent)] px-4 py-3 font-semibold text-white"
        href={game.site}
        target="_blank"
        rel="noreferrer"
      >
        Play today’s {game.title} on {host} ↗
      </a>
      <p className="text-sm text-[var(--ink-muted)]">
        {game.title} keeps its own score, so it does not rank on sfjc.dev boards. To keep a result here, paste its share
        text under Log result in{' '}
        <Link className="underline" href="/games/daily-collection">
          Daily games
        </Link>
        .
      </p>
    </main>
  )
}
