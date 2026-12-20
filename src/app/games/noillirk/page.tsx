import DailyGame from '@/components/daily/DailyGame'

export const metadata = { title: 'Crowdict' }

/** Renders the native Crowdict Classic Crowd game inside the sfjc.dev daily shell. */
export default function Page() {
  return <DailyGame game="noillirk" />
}
