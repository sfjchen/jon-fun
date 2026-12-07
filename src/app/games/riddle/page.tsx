/*
 * Daily Riddle page: 1 riddle a day in Pacific time, with hints and the answer.
 */
import { Suspense } from 'react'
import { RiddleToday } from '@/components/riddle/RiddleGame'

export const metadata = { title: 'Daily Riddle' }

/**
 * Renders today's riddle, or a past day's from ?day=.
 */
export default function RiddlePage() {
  return (
    <Suspense>
      <RiddleToday />
    </Suspense>
  )
}
