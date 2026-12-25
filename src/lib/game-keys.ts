/**
 * Lists every daily game's keyboard shortcuts, as shown in its "How to play" panel. A game cannot be added without
 * a row here, and the playbook (`docs/GAME-PLAYBOOK.md`) sets which key does what, so games stay alike.
 */

import type { GameId } from '@/lib/results'

/** One shortcut: the keys as printed, separated by spaces, and what they do. */
export type KeyRow = [keys: string, does: string]

/** Quick jump, which every page answers to. */
export const JUMP_KEY: KeyRow = ['Ctrl/⌘ K', 'Jump to any game or page']

/** The keys of the shared daily header (`DayNav`), listed after the game's own. */
export const SHARED_KEYS: KeyRow[] = [
  ['?', 'How to play and keys (outside a text square)'],
  ['Shift+← →', 'Previous or next day'],
  ['← → T', 'Previous day, next day, today (after clicking the date)'],
  ['Shift+H', 'Home'],
  JUMP_KEY,
]

/** The squares, clues and entries of a crossword grid, shared by the Mini and the full-size crossword. */
const GRID_KEYS: KeyRow[] = [
  ['A-Z', 'Fill the square'],
  ['← ↑ → ↓', 'Move to the next open square, and the word turns to follow'],
  ['Space', 'Switch Across and Down (or tap the selected square)'],
  ['Tab Enter ]', 'Next clue'],
  ['Shift+Tab [', 'Previous clue'],
  ['Home End', 'Start or end of the word'],
  ['⌫', 'Erase and step back'],
  ['Del', 'Erase in place'],
  ['Esc', 'Rebus (several letters in 1 square), and Esc again to close it'],
]

export const GAME_KEYS: Record<GameId, KeyRow[]> = {
  connections: [
    ['1234 QWER ASDF ZXCV', 'Pick the tile in that spot'],
    ['← ↑ → ↓', 'Walk the tiles'],
    ['Enter', 'Submit 4 tiles'],
    ['Space', 'Shuffle'],
    ['⌫ Esc', 'Deselect all'],
    ['S', 'Share the result'],
  ],
  fivefold: [
    ['A-Z', 'Type a letter'],
    ['Enter', 'Submit the guess'],
    ['⌫', 'Erase'],
    ['S', 'Copy the result'],
  ],
  mini: [
    ...GRID_KEYS,
    ['Shift+Esc', 'Pause'],
    ['Alt+S Alt+W Alt+P', 'Check the square, word or puzzle'],
    ['Alt+Shift+S W P', 'Reveal the square, word or puzzle'],
    ['S', 'Copy the result, once solved'],
  ],
  bee: [
    ['A-Z', 'Type a letter'],
    ['Enter', 'Submit the word'],
    ['⌫', 'Erase'],
    ['Space', 'Shuffle'],
    ['S', 'Copy the result, in Stats'],
  ],
  crossword: GRID_KEYS,
  kabloom: [
    ['Enter Space', 'Start the climb'],
    ['Enter', 'Send the answer, or send a suggestion again to confirm it'],
    ['Esc', 'Clear the answer'],
    ['S', 'Copy the result'],
  ],
  famous: [
    ['1 ←', 'Pick the left topic'],
    ['2 →', 'Pick the right topic'],
    ['Enter Space', 'Next comparison'],
    ['S', 'Copy the result'],
  ],
  fermi: [
    ['0-9', 'Type an estimate'],
    ['Enter', 'Lock in the estimate, then go to the next question'],
    ['S', 'Copy the result'],
  ],
  worldle: [
    ['A-Z', 'Type a country or territory'],
    ['↑ ↓', 'Move through the suggestions'],
    ['Enter', 'Guess the highlighted one'],
    ['S', 'Copy the result'],
  ],
  travle: [
    ['A-Z', 'Type a country'],
    ['↑ ↓', 'Move through the suggestions'],
    ['Enter', 'Guess the highlighted one'],
    ['S', 'Copy the result'],
  ],
  maptap: [
    ['Tab', 'Move between the map and the buttons'],
    ['Enter', 'Lock in the pin, then go to the next place'],
    ['S', 'Copy the result'],
  ],
  'daily-roll': [
    ['Enter Space', 'Start the roll'],
    ['A-Z', 'Type an answer'],
    ['Enter', 'Add the answer'],
    ['S', 'Copy the result'],
  ],
  poople: [
    ['A-Z', 'Type a word'],
    ['Enter', 'Add the word'],
    ['Backspace', 'Delete a letter'],
    ['S', 'Copy the result'],
  ],
  contexto: [
    ['Enter Space', 'Start from the daily card'],
    ['A-Z', 'Type a word'],
    ['Enter', 'Guess the word'],
    ['Esc', 'Close a dialog or menu'],
    ['S', 'Copy the result'],
  ],
  'world-warp': [
    ['1-4', 'Pick a statistic'],
    ['Enter', 'Next round'],
    ['+ - 0', 'Zoom in, out or reset'],
    ['C', 'Compare with real geography'],
    ['S', 'Copy the result'],
  ],
  pyralinks: [
    ['Drag / Click', 'Swap two tiles (or move a marked group)'],
    ['Tap link', 'Mark or unmark an orange link'],
    ['Enter', 'Submit guess'],
    ['Z', 'Undo last swap'],
    ['S', 'Copy the result'],
  ],
  perceptle: [
    ['0-9 Enter', 'Type the dot count and lock it in'],
    ['Space', 'Tap the beat'],
    ['Enter Space', 'Next test'],
    ['S', 'Copy the result'],
  ],
  statlas: [
    ['Drag ← ↑ → ↓', 'Rotate the 3D globe'],
    ['Scroll + -', 'Zoom in or out'],
    ['H', 'Toggle columns flat or raised'],
    ['B', 'Toggle country borders'],
    ['N', 'Reset North up'],
    ['S', 'Copy the result'],
  ],
  headcount: [
    ['Tab', 'Move between controls'],
    ['← → ↑ ↓', 'Adjust a slider or choose an option'],
    ['Enter Space', 'Activate the focused button'],
    ['S', 'Copy the result'],
  ],
  chainle: [
    ['Enter', 'Submit the word'],
    ['S', 'Copy the result'],
  ],
  orbs: [
    ['1 2 3 4', 'Open that puzzle'],
    ['← ↑ → ↓', 'Walk the tiles'],
    ['Enter', 'Pick the focused tile, check a typed answer'],
    ['Esc', 'Back to the puzzles'],
    ['S', 'Copy the result'],
  ],
  noillirk: [
    ['Enter', 'Start / submit / next'],
    ['S', 'Copy the result'],
  ],
  krillion: [
    ['Enter Space', 'Start the dive, next prompt'],
    ['Enter', 'Submit the answer'],
    ['S', 'Copy the result'],
    ['N', 'Open Noillirk from the result'],
    ['← →', 'Page through the answer review'],
  ],
  anthropeum: [
    ['Enter Space', 'Start, lock in the guess, next artifact'],
    ['F', 'Expand the photo'],
    ['N', 'Next photo'],
    ['← → Z', 'In the expanded photo: step photos, zoom'],
    ['H', 'Hints'],
    ['+ - 0', 'Map: zoom in, zoom out, reset'],
    ['S', 'Share the result'],
  ],
  wonderhops: [
    ['Enter', 'Submit the answer for the current hop'],
    ['S', 'Copy the result'],
  ],
}
