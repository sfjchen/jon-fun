/**
 * Checks the Sibbos Christmas password and, when it matches, sets the cookie that opens /sibbos for a year.
 */

import { loginRoute } from '@/lib/gated-routes'

export const POST = loginRoute('sibbos')
