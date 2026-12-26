/**
 * Review draft for the Sibbos Jeopardy board. See reviewRoute.
 */

import { reviewRoute } from '@/lib/jeopardy-review-server'

export const { GET, POST } = reviewRoute('sibbos')
