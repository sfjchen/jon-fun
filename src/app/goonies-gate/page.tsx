/**
 * The Tahoe Christmas password screen, shown in place of /goonies until the browser has the Goonies cookie.
 */

import GatePage from '@/components/GatePage'

/**
 * Renders the shared password screen for /goonies.
 */
export default function GooniesGate() {
  return <GatePage site="goonies" first="Tahoe" accent="Christmas" hint="Password - House Members+ groupchat:" />
}
