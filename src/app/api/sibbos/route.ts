/**
 * Live votes for the Sibbos Christmas site at /sibbos (a static site in its own Vercel project, rewritten in by
 * next.config.mjs), kept in sibbos_room and sibbos_votes. The hot seat plays in the same room. See votesRoute.
 */

import { votesRoute } from '@/lib/gated-routes'

export const { GET, POST } = votesRoute(
  'sibbos',
  ['Rebecca', 'Khanh', 'Emily', 'Maddie', 'Cathy', 'Michael', 'Jon', 'Aditri', 'Eddie'],
  true,
)
