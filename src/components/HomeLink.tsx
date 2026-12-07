'use client'

/*
 * Standard sfjc.dev home control: a house icon link to the home page that plays a whoosh when pressed.
 */
import Link from 'next/link'
import { playSound } from '@/lib/sound'

type HomeLinkProps = {
  /** Header accent (default), Notes workspace, or dark overlay (Chwazi). */
  variant?: 'default' | 'notes' | 'dark'
  className?: string
  'data-testid'?: string
}

function HomeDoodleIcon({ className }: { className?: string }) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden
    >
      <path d="M4 11.5 12 4.5l8 7" />
      <path d="M6.5 11.5V19h11V11.5" />
    </svg>
  )
}

const variantClass: Record<NonNullable<HomeLinkProps['variant']>, string> = {
  // A round outlined button the size of its tap area, so the icon fills what a press reaches.
  default:
    'h-10 w-10 justify-center rounded-full border border-[color-mix(in_srgb,var(--ink-text)_22%,transparent)] hover:bg-[var(--ink-border)]/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ink-accent)] focus-visible:ring-offset-2 text-[var(--ink-accent)]',
  notes:
    'p-0.5 hover:opacity-80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--uv-accent)] focus-visible:ring-offset-1 rounded text-[var(--uv-text-secondary)] hover:text-[var(--uv-accent)]',
  dark: 'text-white/90 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/50 focus-visible:ring-offset-2 focus-visible:ring-offset-[#05070f] rounded min-h-11 min-w-11 items-center justify-center p-2',
}

/** Standard sfjc.dev home control: house icon only. Header: top-right via PageShell. */
export function HomeLink({ variant = 'default', className = '', 'data-testid': testId }: HomeLinkProps) {
  const iconSize = variant === 'dark' ? 'h-6 w-6' : variant === 'notes' ? 'h-4.5 w-4.5' : 'h-6 w-6'

  return (
    <Link
      href="/"
      aria-label="Home"
      onClick={() => playSound('whoosh')}
      title="Shift+H"
      data-testid={testId ?? 'home-link'}
      className={`inline-flex shrink-0 items-center ${variantClass[variant]} ${className}`}
    >
      <HomeDoodleIcon className={`${iconSize} shrink-0`} />
    </Link>
  )
}
