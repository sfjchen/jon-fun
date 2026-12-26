/**
 * Review drafts for the Tahoe Jeopardy boards. See reviewRoute.
 */

import { reviewRoute } from '@/lib/jeopardy-review-server'

export const { GET, POST } = reviewRoute('goonies')
