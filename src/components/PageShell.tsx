'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { useEffect, useSyncExternalStore } from 'react'
import { DailyHeader } from '@/components/daily/DailyDrawer'
import { HomeLink } from '@/components/HomeLink'
import { LogoHat } from '@/components/season/doodles'
import { YearHat } from '@/components/season/themes'
import { HomeEggs } from '@/components/eggs/HomeEggs'
import { SeasonCountdown, SeasonLayer } from '@/components/season/SeasonLayer'
import NamePrompt from '@/components/NamePrompt'
import { HomeScreenTip } from '@/components/HomeScreenTip'
import { startStateSync } from '@/lib/stateSync'
import { ensureSyncIdentity } from '@/lib/syncIdentity'
import { useSeason, useYearTheme } from '@/lib/season'

type PageShellProps = {
  children: React.ReactNode
}

function isNotesPage(pathname: string): boolean {
  return pathname.includes('/games/notes')
}

function isFullBleed(pathname: string, isChwaziMobile?: boolean): boolean {
  if (isChwaziMobile) return true
  return (
    pathname === '/games/pear-navigator' ||
    pathname.startsWith('/games/poker/lobby/') ||
    pathname.startsWith('/games/poker/table/') ||
    isNotesPage(pathname)
  )
}

function isPearNavigator(pathname: string): boolean {
  return pathname.includes('pear-navigator')
}

function isChwaziPath(pathname: string): boolean {
  return pathname?.includes('/games/chwazi') ?? false
}

export function PageShell({ children }: PageShellProps) {
  useEffect(() => {
    void ensureSyncIdentity()
    return startStateSync()
  }, [])
  const pathname = usePathname()
  const season = useSeason()
  const yearTheme = useYearTheme()
  const ownDailyHeader = [
    '/games/set',
    '/games/triples',
    '/games/mini',
    '/games/crossword',
    '/games/kabloom',
    '/games/kabloom/archive',
    '/games/famous',
    '/games/fermi',
    '/games/worldle',
    '/games/travle',
    '/games/maptap',
    '/games/daily-roll',
    '/games/perceptle',
    '/games/perceptle/archive',
    '/games/poople',
    '/games/contexto',
    '/games/contexto/archive',
    '/games/headcount',
    '/games/headcount/archive',
    '/games/chainle',
    '/games/chainle/archive',
    '/games/krillion',
    '/games/anthropeum',
    '/games/wordle',
    '/games/orbs',
    '/games/orbs/local',
    '/games/orbs/archive',
    '/games/orbs/archive/play',
    '/games/spelling-bee',
    '/games/statlas',
    '/games/world-warp',
    '/games/pyralinks',
    '/games/wonderhops',
    '/games/noillirk',
    '/games/connections/daily',
    '/leaderboards',
    '/games/daily-log',
  ].includes(pathname ?? '')
  const gameTheme = ['/games/set', '/games/triples'].includes(pathname ?? '')
    ? 'set'
    : pathname?.startsWith('/games/connections')
      ? 'connections'
      : pathname === '/games/mini' || pathname === '/games/crossword'
        ? 'mini'
        : pathname === '/leaderboards'
          ? 'daily'
          : pathname === '/games/spelling-bee'
            ? 'bee'
            : pathname === '/games/krillion'
              ? 'krillion'
              : pathname === '/games/statlas'
                ? 'statlas'
                : pathname === '/games/world-warp'
                  ? 'world-warp'
                  : pathname === '/games/pyralinks'
                    ? 'pyralinks'
                    : pathname === '/games/wonderhops'
                      ? 'wonderhops'
                      : pathname === '/games/noillirk'
                        ? 'noillirk'
                        : pathname === '/games/anthropeum'
                          ? 'anthropeum'
                          : pathname === '/games/wordle'
                            ? 'fivefold'
                            : pathname === '/games/orbs' ||
                                pathname === '/games/orb-night' ||
                                pathname?.startsWith('/games/orbs/')
                              ? 'orbs'
                              : pathname?.startsWith('/games/kabloom')
                                ? 'kabloom'
                                : pathname?.startsWith('/games/famous')
                                  ? 'famous'
                                  : pathname?.startsWith('/games/fermi')
                                    ? 'fermi'
                                    : pathname?.startsWith('/games/headcount')
                                      ? 'headcount'
                                      : pathname?.startsWith('/games/chainle')
                                        ? 'chainle'
                                        : ['/games/worldle', '/games/travle', '/games/maptap'].includes(pathname ?? '')
                                          ? 'geo'
                                          : pathname === '/games/daily-roll'
                                            ? 'daily-roll'
                                            : pathname === '/games/perceptle'
                                              ? 'perceptle'
                                              : pathname === '/games/poople'
                                                ? 'poople'
                                                : pathname?.startsWith('/games/contexto')
                                                  ? 'contexto'
                                                  : undefined
  /** Pages that play or sync under the player's name ask a visitor with none for it. */
  const usesName =
    ownDailyHeader ||
    ['/games/poker', '/games/24', '/games/quip-clash', '/games/fib-it', '/games/enough-about-you'].some((route) =>
      pathname?.startsWith(route),
    )
  const notesPage = isNotesPage(pathname ?? '')
  const isMobile = useSyncExternalStore(
    (cb) => {
      const mq = window.matchMedia('(max-width: 767px)')
      mq.addEventListener('change', cb)
      return () => mq.removeEventListener('change', cb)
    },
    () => window.matchMedia('(max-width: 767px)').matches,
    () => false,
  )
  const chwaziMobile = isChwaziPath(pathname ?? '') && isMobile
  const isNotebook = !chwaziMobile && !notesPage && !gameTheme
  const isHome = pathname === '/'
  const fullBleed = isFullBleed(pathname ?? '', chwaziMobile)
  const pearNav = isPearNavigator(pathname ?? '')
  const homeHref = '/'
  const useBigLogo = isNotebook && !pearNav
  /** Only home shows the sfjc.dev header. Every other page gets the full screen and a small home icon. */
  const gameRoute = !isHome
  const ownHome = (pathname ?? '').startsWith('/games/pear-navigator')

  const notebookTypographyRoot = isNotebook && !pearNav

  useEffect(() => {
    const root = document.documentElement
    if (notebookTypographyRoot) root.classList.add('notebook-theme-root')
    else root.classList.remove('notebook-theme-root')
    return () => root.classList.remove('notebook-theme-root')
  }, [notebookTypographyRoot])

  /**
   * Stops iPhone and iPad Safari from zooming the page in when a field under 16px gets focus (a crossword square, the
   * date picker, the name box) and staying zoomed, which pushes clue bars and banners off screen. iOS still allows
   * pinch zoom with this cap, and Android, which never zooms on focus, keeps the plain viewport. Watches the head,
   * since client navigation puts the original viewport tag back.
   */
  useEffect(() => {
    const ios =
      /iP(hone|ad|od)/.test(navigator.userAgent) ||
      (navigator.userAgent.includes('Mac') && navigator.maxTouchPoints > 1)
    if (!ios) return
    const cap = () => {
      const meta = document.querySelector<HTMLMetaElement>('meta[name=viewport]')
      if (meta && !meta.content.includes('maximum-scale')) meta.content += ', maximum-scale=1'
    }
    cap()
    const watch = new MutationObserver(cap)
    watch.observe(document.head, { childList: true, subtree: true, attributes: true, attributeFilter: ['content'] })
    return () => watch.disconnect()
  }, [])

  useEffect(() => {
    if (!fullBleed) return
    const prev = { html: document.documentElement.style.overflow, body: document.body.style.overflow }
    document.documentElement.style.overflow = 'hidden'
    document.body.style.overflow = 'hidden'
    return () => {
      document.documentElement.style.overflow = prev.html
      document.body.style.overflow = prev.body
    }
  }, [fullBleed])

  /** Line-paper shell on notebook routes except home (plain cream grid on `/`). Pear-navigator keeps its own full-bleed shell. */
  const outerLinePaper = isNotebook && !pearNav && !isHome
  const useCompactHeader = fullBleed && !useBigLogo
  const headerPadding = useCompactHeader ? 'px-3 py-2' : 'px-4 pt-5 pb-3 md:py-4'
  const logoSize = useBigLogo
    ? 'text-[2rem] sm:text-5xl md:text-6xl lg:text-7xl'
    : useCompactHeader
      ? 'text-2xl sm:text-3xl'
      : 'text-3xl md:text-4xl'
  /** Tighter horizontal gutters on phone so e-reader text column uses more width. */
  const readerReadCompact = (pathname ?? '').startsWith('/games/e-reader/read')
  const mainPadX = readerReadCompact ? 'px-2 sm:px-4' : 'px-4'

  if (notesPage) {
    return (
      <div className="flex h-dvh flex-col overflow-hidden" style={{ backgroundColor: 'var(--uv-bg-base, #ffffff)' }}>
        <main className="flex min-h-0 flex-1 flex-col">{children}</main>
        <HomeScreenTip />
      </div>
    )
  }

  return (
    <div
      data-theme={isNotebook ? 'notebook' : undefined}
      data-game-theme={gameTheme}
      className={`overflow-x-hidden ${fullBleed ? 'h-dynamic flex flex-col overflow-y-hidden' : 'min-h-screen'} ${outerLinePaper ? 'notebook-line-paper' : ''}`}
      style={
        outerLinePaper ? { color: 'var(--ink-text)' } : { backgroundColor: 'var(--ink-bg)', color: 'var(--ink-text)' }
      }
    >
      {/* iOS Safari softly blurs whatever sits under its status bar, page text included, unless a full-width fixed bar
          is at the top, whose color it fills the status bar with instead. This strip is that bar on phones. */}
      {!fullBleed && (
        <div aria-hidden className="pointer-events-none fixed inset-x-0 top-0 z-10 h-2 bg-[var(--ink-bg)] md:hidden" />
      )}
      {/* Full-bleed pages float the home icon over their canvas; others get it in its own row so it never covers page controls. */}
      {gameRoute &&
        !ownHome &&
        !ownDailyHeader &&
        (fullBleed ? (
          <HomeLink
            variant={chwaziMobile ? 'dark' : 'default'}
            className={`fixed top-[max(0.75rem,env(safe-area-inset-top))] left-2 z-50 ${chwaziMobile ? '' : 'rounded-full bg-[var(--ink-bg)]/85'}`}
          />
        ) : (
          <div
            data-home-row
            className="mx-auto flex w-full max-w-6xl flex-none justify-start px-2 pt-[max(0.75rem,env(safe-area-inset-top))] md:px-4 md:pt-3"
          >
            <HomeLink />
          </div>
        ))}
      <header
        className={`flex-none ${gameRoute ? 'hidden' : ''} ${headerPadding} ${!isHome && !outerLinePaper ? 'border-b' : ''} ${outerLinePaper ? `flex h-[90px] flex-col justify-center bg-[var(--ink-paper)]` : ''}`}
        style={{ borderColor: 'var(--ink-border)' }}
      >
        <div className={`mx-auto flex w-full items-center justify-between ${isHome ? 'max-w-3xl' : 'max-w-6xl'}`}>
          <div className={isHome ? 'hidden flex-1 sm:block' : 'flex-1'}>
            {isHome && isNotebook && <SeasonCountdown />}
          </div>
          <Link
            href={homeHref}
            data-sfjc-logo={isHome || undefined}
            className={`relative shrink-0 rounded font-lora font-semibold hover:opacity-80 focus-visible:ring-2 focus-visible:ring-[var(--ink-accent)] focus-visible:ring-offset-2 focus-visible:outline-none ${logoSize}`}
            style={{ color: 'var(--ink-text)' }}
          >
            {isHome && season && <LogoHat phase={season.phase} />}
            {isHome && isNotebook && yearTheme && <YearHat id={yearTheme.id} />}
            sfjc.dev
          </Link>
          <div className="flex flex-1 justify-end">{isHome && <DailyHeader />}</div>
        </div>
      </header>
      <main
        className={
          fullBleed
            ? 'flex min-h-0 w-full max-w-none flex-1 flex-col px-0'
            : gameTheme
              ? 'game-page-main mx-auto w-full max-w-none px-4 pt-[max(0.75rem,env(safe-area-inset-top))] pb-8 md:pt-1'
              : `${isHome ? 'relative' : ''} mx-auto max-w-6xl ${mainPadX} ${
                  isHome && outerLinePaper
                    ? 'pt-[30px] pb-8'
                    : isHome
                      ? 'py-8'
                      : isNotebook && outerLinePaper
                        ? gameRoute
                          ? 'pt-3 pb-6 md:pt-0 md:pb-8'
                          : 'pt-[30px] pb-8'
                        : 'py-6'
                } ${isNotebook ? 'min-h-[calc(100vh-6rem)]' : ''}`
        }
      >
        {usesName && <NamePrompt />}
        <HomeScreenTip />
        {isHome && isNotebook && <SeasonLayer />}
        {isHome && <HomeEggs />}
        {children}
      </main>
    </div>
  )
}
