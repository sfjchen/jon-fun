import DailyGame from '@/components/daily/DailyGame'

export const metadata = { title: 'Noillirk' }

/** Renders the native Noillirk (Classic Daily) game inside the sfjc.dev daily shell. */
export default function Page() {
  return <DailyGame game="noillirk" />
}
