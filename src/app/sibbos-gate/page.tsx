/**
 * The Sibbos Christmas password screen, shown in place of /sibbos until the browser has the Sibbos cookie.
 */

import GatePage from '@/components/GatePage'

/**
 * Renders the shared password screen for /sibbos.
 */
export default function SibbosGate() {
  return (
    <GatePage
      site="sibbos"
      first="Sibbos"
      accent="Christmas"
      hint="Password - siblings groupchat name, first 3 words:"
    />
  )
}
