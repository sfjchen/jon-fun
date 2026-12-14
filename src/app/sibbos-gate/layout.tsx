/**
 * Names the Sibbos Christmas password screen in the browser tab and keeps it out of search results.
 */

import type { Metadata } from 'next'

export const metadata: Metadata = { title: 'Sibbos Christmas', robots: { index: false, follow: false } }

/**
 * Renders the password screen as is.
 */
export default function SibbosGateLayout({ children }: { children: React.ReactNode }) {
  return children
}
