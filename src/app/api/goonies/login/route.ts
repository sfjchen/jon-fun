/**
 * Checks the Tahoe Christmas password and, when it matches, sets the cookie that opens /goonies for a year.
 */

import { loginRoute } from '@/lib/gated-routes'

export const POST = loginRoute('goonies')
