/** Defaults for `/` Coming Soon tile + modal; API falls back when DB row missing. */
export type HomeComingSoonCopy = {
  headline: string
  intro: string
  bullets: string[]
}

export const HOME_COMING_SOON_DEFAULTS: HomeComingSoonCopy = {
  headline: 'Coming Soon',
  intro: 'Planned',
  bullets: [
    'Notes: meeting shorthand w/ AI lookups in a side panel, plus live transcription that tells speakers apart',
    'Quip Clash: answer prompts head-to-head and vote for the funnier one',
    'Fib It: bluff-the-truth trivia where your fake answers fool friends',
    'Enough About You: bluff about each other, then spot the truth in the final round',
    'Mental Obstacle Course: 6-round brain benchmark with a radar chart',
    '5 Can Sorting: swap cans and deduce the hidden order',
    'Small, repeatable local-first drills: typing speed, Zetamac-style arithmetic, and logic puzzles',
    'AI Language Tutor: practice conversations that adapt to your level and drill your weak spots',
    'AI Singing Coach: sing along and get pitch and timing feedback',
    'Swipe Keyboard: swipe typing with text prediction that learns how you write',
    'Personal RAG: ask questions across your own notes, files and reading',
    'Strategy Bot: a turn-based strategy AI trained on replays',
    'Private SQL Logs: research on learning from enterprise query and SQL logs and datasets under privacy constraints',
    'Field Nomenclature: synthesize consistent field names and definitions across a domain\'s datasets',
    'AI Microdrama Studio: tools for producers of short vertical drama series',
    'Gift Studio: turn a shared photo album into a gift site, with a montage, flipbook, cards and games made from it',
  ],
}
