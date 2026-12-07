/*
 * Tab egg: while the tab is in the background its title reads "your puzzles miss you", and it comes back on return.
 */

/** Swaps the tab title on visibility changes. Returns the cleanup, which restores the title. */
export function startTab(): () => void {
  const MISS = 'your puzzles miss you'
  let saved = document.title
  const onVis = () => {
    if (document.hidden) {
      saved = document.title
      document.title = MISS
    } else if (document.title === MISS) {
      document.title = saved
    }
  }
  document.addEventListener('visibilitychange', onVis)
  return () => {
    document.removeEventListener('visibilitychange', onVis)
    if (document.title === MISS) document.title = saved
  }
}
