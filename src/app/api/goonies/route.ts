/**
 * Live votes for the Tahoe Christmas site at /goonies (a static site in its own Vercel project, rewritten in by
 * next.config.mjs), kept in goonies_room and goonies_votes. See votesRoute.
 */

import { votesRoute } from '@/lib/gated-routes'

export const { GET, POST } = votesRoute('goonies', [
  'Amber',
  'Benjy',
  'Caleb',
  'David',
  'Danny',
  'Harry',
  'Heloise',
  'Jay',
  'Jessica',
  'Lara',
  'Miki',
  'Natalia',
  'Sean',
  'Shizhe',
  'Simon',
  'Jon',
])
