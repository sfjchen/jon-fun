/*
 * Daily Riddle archive: every past day's riddle, filterable by tag and difficulty.
 */
import { RiddleArchive } from '@/components/riddle/RiddleGame'

export const metadata = { title: 'Riddle Archive' }

/**
 * Renders the riddle archive.
 */
export default function RiddleArchivePage() {
  return <RiddleArchive />
}
