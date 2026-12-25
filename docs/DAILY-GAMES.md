# Daily games

Native players keep moves on sfjc.dev. Embedded players run on the publisher’s origin and use its own save and submission behavior. Adding or changing a game follows [GAME-PLAYBOOK.md](GAME-PLAYBOOK.md).

## Games at a glance

Daily is the main shelf (`DAILY_IDS`: Connections, Wordle, Mini, Krillion, Anthropeum, Orbs, Worldle, Who's More Famous, Spelling Bee, Crossword). Beta (`BETA_IDS`) is every game still being built. The Beta shelf is opened by the Beta button beside Daily or the drawer's Beta tab, with its own boards at `/leaderboards?shelf=beta`.

| Game (id)            | Source                            | First day  | Score                    | Ranks by                | Shared with the board |
| -------------------- | --------------------------------- | ---------- | ------------------------ | ----------------------- | --------------------- |
| Connections          | NYT, exact date                   | 2023-06-12 | groups of 4              | solve time, then groups | no                    |
| Wordle (`fivefold`)  | NYT, exact date                   | 2021-06-19 | guesses of 6             | fewest guesses          | no                    |
| Mini                 | NYT, exact date                   | 2014-08-21 | solve time               | lowest unassisted time  | no                    |
| Spelling Bee (`bee`) | NYT, exact date                   | 2018-05-06 | points                   | most points             | found words           |
| Crossword            | NYT dated daily since 2026-11-29  | 2026-11-20 | solved, words            | shared solve            | the whole grid        |
| Kabloom              | kabloom.io, local dated export    | 2026-11-01 | rounds of 7 or 8, or m   | most rounds or metres   | no                    |
| Headcount            | headcountgame.com, dated party    | 2026-11-26 | of 100                   | most points             | no                    |
| Chainle              | chainle.io, dated edition         | 2026-08-20 | of 5,000                 | most points             | no                    |
| Orbs                 | dailyorbs.com, dated edition      | 2026-11-26 | of 12 orbs               | most orbs               | no                    |
| Krillion             | the original's same-date prompts  | 2026-07-16 | of 700                   | most points             | no                    |
| Anthropeum           | the original's artifacts, per day | 2026-11-01 | of 100,000               | most points             | no                    |
| Worldle              | worldle.teuteuf.fr, dated edition | 2026-11-28 | guesses to solve         | fewest guesses          | no                    |
| Travle               | travle.earth, dated edition       | 2026-11-28 | extra guesses            | fewest extra guesses    | no                    |
| MapTap               | maptap.gg, dated edition          | 2026-11-28 | weighted points of 1,000 | most points             | no                    |
| Fermi                | fermi.gg, dated edition           | 2026-07-27 | average error factor     | lowest factor           | no                    |
| Daily Roll           | playdailyroll.com, dated category | 2026-11-28 | points                   | most points             | no                    |
| Perceptle            | perceptle.net, date-seeded tests  | 2026-11-29 | average of 100           | most points             | no                    |
| Poople               | poople.io, dated word ladder      | 2026-11-29 | steps to POOP            | fewest steps            | no                    |
| Contexto             | contexto.me, dated word ranks     | 2026-12-01 | guesses to solve         | fewest guesses          | no                    |

The full-size Crossword switches to the NYT daily on November 29 to preserve open rooms on November 28. Also here but off the boards - a daily SET (`/games/set`), and practice rounds from the sfjc.dev Orbs bank (`/games/orbs/archive`).

## How a day works

- 1 calendar for everyone - the Pacific date (`siteDay` in `src/lib/daily.ts`). Originals that reset on Eastern time lag by a few hours.
- A game started before midnight keeps its puzzle and result date. A reload within 1 hour after midnight resumes it (`src/lib/play-day.ts`).
- `?d=YYYY-MM-DD` plays another day. `firstDay(game)` to `MAX_DAY` is the accepted range. Future days are unranked previews, and NYT games have none.
- Each game keeps its first finished result, on the device and on the server. A day already finished under the same name on another device opens on that saved result (`src/lib/daily/saved-run.ts`, `POST /api/results/run`). Spelling Bee is the exception - its score grows as words are found, and found words merge across a player's devices.
- Results save to a device queue first, then sync and retry (`src/lib/results.ts`). A 429 or 5xx stays queued, any other rejection is dropped.

## Code map

| Piece                                         | Where                                                                               |
| --------------------------------------------- | ----------------------------------------------------------------------------------- |
| Game registry (title, url, max, rules, order) | `GAMES` in `src/lib/results.ts`                                                     |
| Dates, playable range, NYT first days         | `src/lib/daily.ts`                                                                  |
| Puzzle for a day                              | `GET /api/daily/[game]` → `dailyPuzzle` in `src/lib/daily/server.ts`                |
| NYT fetch, validation, snapshots              | `src/lib/daily/nyt.ts`, `nyt-puzzles.ts`                                            |
| Krillion and Anthropeum sources               | `src/lib/daily/krillion.ts`, `anthropeum.ts`                                        |
| Orbs bank and archive index                   | `data/orbs/<year>.json`, `public/orbs/categories.json`                              |
| Page shell for 6 games                        | `src/components/daily/DailyGame.tsx` (Spelling Bee has its own, for practice hives) |
| Score check                                   | `POST /api/results` → `VERIFIERS` in `src/lib/daily/verify.ts`                      |
| Boards and stats                              | `/leaderboards` (`src/components/Scores.tsx`), Daily drawer (`DailyDrawer.tsx`)     |

## Puzzle sources

- NYT games load by exact publication date: bundled year archive (`public/puzzle-archives/<game>/<year>.json`), then the `daily_game_content` snapshot, then the NYT's public dated JSON. No login, no rotating list, no other-day fallback. A missing day shows an unavailable message.
- Archive coverage starts 2021-06-19 (Wordle), 2018-05-06 (Bee), 2014-08-21 (Mini), 2023-06-12 (Connections). `public/puzzle-archives/manifest.json` records counts, source URLs, hashes and unavailable days (Bee 2018-06-30 has a conflicting answer list and is left out).
- Wordle accepts the 14,855 words of the NYT client (`public/fivefold/words.json`, refreshed by `scripts/sync-wordle-words.py`).
- Krillion uses the original's same-date prompts and answer review (accepted answers, aliases, rarity scores). A day's review is bundled or fetched from the original on first request, then stored. The original serves a review only while its day is open, through the `renderDailyAnswerRound` server action whose id `src/lib/krillion-original.ts` reads from its scripts, so `/api/cron/krillion` stores each day's review before the reset. Older days come from the original's paid archive (`/api/archive/<dive number>/reveal` with the `x-krillion-unlock` token in `KRILLION_UNLOCK`), whose sheets have no aliases, so aliases and close spellings of aliases do not count on those days.
- Kabloom reads the publisher's `publisher-edition/v1` export for the exact date from `.publisher-editions/kabloom/` (ignored by Git and Vercel, filled by `scripts/publisher-editions.ts refresh|archive kabloom`). A date with no capture shows unavailable, so the game plays only on a machine holding the archive. `/games/kabloom/archive` lists the captured dates before today, from 2026-11-12 (#18, where the publisher's archive starts).
- Anthropeum uses the original's public artifacts and historical polygons, bundled per day in `data/anthropeum`.
- Orbs ranks the publisher's Daily Orbs edition of the date, from 2026-11-26 (`PUBLISHER_ORBS_RANKED_FROM`). The 1 score before that came from the sfjc.dev bank, which is now practice only: `/games/orbs/archive` plays its rounds by category or date, unranked, and `/api/daily/orbs` still serves it. From 2026-12-07 a date without an authored practice edition combines 4 archive rounds on a fixed schedule.
- The server reads the approved Daily Orbs feed by exact date through `/api/orbs/publisher?d=YYYY-MM-DD`. It retains the first full published payload in `daily_game_content` under `publisher-orbs`, including the original date on publisher-designated repeat days. Later reads and the score check reuse that snapshot.
- The publisher’s separate archive starts 2026-04-17. The date picker opens the original edition. `python3 scripts/sync-orbs-publisher.py DIRECTORY` saves the native puzzle records for offline use and resumes by skipping existing snapshots. Chainle’s historical editions can be refreshed with `python3 scripts/sync-chainle.py --archive`.
- The practice bank is `data/orbs/<year>.json`, starting 2026-11-21. After adding a day, regenerate the date-only archive index with `npx tsx scripts/build-orbs-index.ts`. Use `--check` to verify the index after editing the bank.
- `/games/orbs/archive` groups the practice rounds by category through yesterday, and a date can open its full 4-puzzle practice edition. Progress is per date, category and browser. `/games/orbs/local`, the old address of the bank's daily, redirects to `/games/orbs`.
- `/games/archives` browses all 4 NYT games by date and offers each year's puzzles and word lists.
- Contexto reads the dated top-500 word sheet from `.publisher-editions/contexto/`, `publisher-archive/contexto/`, `daily_game_content`, or on demand from `api.contexto.me/machado/en/top/<id>` (refreshed by `scripts/import-contexto.mjs`), and caches guesses past rank 500 per day via `/api/daily/contexto/guess`. `/games/contexto/archive` lists past editions from 2026-12-01.

## Cron (`vercel.json`)

- `/api/cron/daily` runs at 07, 08, 09, 10 and 11 UTC. Hobby crons fire anywhere inside their hour and are not retried, so the runs overlap: 07 and 08 cover Pacific midnight in both offsets, the rest recover late feeds. The handler skips unless the Pacific hour is 0-3, fetches all registered puzzles and the publisher’s Daily Orbs edition for the day, and saves the previous day's Anthropeum player statistics.
- `/api/cron/krillion` runs in each hour from 00 to 04 UTC and saves the original's player curve for its open day on every run, as does `/api/cron/daily`. The last run before the original's Eastern reset (04:00 or 05:00 UTC) leaves the saved curve. A day with no saved curve gets the paid archive's curve on first request.
- `/api/poker/cleanup` removes rooms idle for 24 hours (poker, 24, party, Triples).
- Every cron route needs `CRON_SECRET` and rejects all calls when it is unset (`src/lib/api-guards.ts`).
- Requests also fetch on demand, so a late feed recovers without waiting for the next run.

## Rules and ranking

- Mini - active solve time, rounded to the nearest second, paused when you pause or leave. Clearing editable cells keeps the timer. Published alternate cell answers count once the player commits the rebus. First unassisted time ranks, lower wins. Autocheck ranks. Check and Reveal mark the solve as assisted. Runs finished before 2026-11-24 did not record which help was used, so a finished assisted one counts as an Autocheck solve and is sent once from the device that holds it (`sendAutocheckedMinis`).
- Connections - 4 groups, 4 mistakes, one-away hint, no repeat guesses. Solved puzzles rank by time. Unsolved ones rank below by groups found and never win the day. Mistakes do not break ties.
- Wordle - 6 tries, the original's marks and hard mode. The switch is a saved preference for every later puzzle, and a game picks it up only before its first guess. No clock. Ranked by guesses, a loss counts as 7 in averages, hard-mode results show `*`.
- Spelling Bee - the day's exact answer list, center letter required, 4–19 letters, original points and rank thresholds. Found words are shared across the board (see Collaborative games).
- Krillion - 7 prompts, each with a 3-second preview and a 25-second answer clock. Leaving the page (hidden tab, closed browser) pauses the clock and a reload resumes it, so a reload never grants a new clock. Wrong answers can be retried, and the draft is judged once at expiry. Answers are judged on the device from the prompt's answer key, with the server as fallback, by rules fitted to 3,499 recorded verdicts of the original's checker from 2 days (`judgeWith` in `src/lib/krillion.ts`, 95% agreement pooled). `scripts/krillion-probes.mts` records a fixed mix of verdicts each day and scores every day, weighting recent days more, and `scripts/originals-watch.mts` snapshots the other originals' builds and Chainle's points, both run on Mondays and Thursdays by a cloud routine that keeps its data in the private repo `sfjc-probe-data`. Only an answer's own name scores at once. An alias, a plural or a close spelling replaces the typed text as `"typed" → "answer"` and scores when sent again or when the clock runs out. Close means min(3, length / 4) edits in total, with words under 5 letters exact, 5 to 7 letters 1 edit (2 when the first 2 letters match, from 6), 8 to 11 letters 2 and 12 or more 3, and whole-text comparison when the word count differs. A deep cut (85 points) is never a close match for 1 typed word under 11 letters, as the original stopped doing between 2026-11-27 and 2026-11-29, and its plurals still count. Matching ignores accents, case, apostrophes, punctuation and a leading "a", "an" or "the". Results save the matched answer names, so a later rule change never rejudges a typo. Rarity scores are 10, 15, 30, 60, 85 or 100, maximum 700. No AI judging.
- Kabloom - 7 rounds, or 8 from 2026-12-09 (#45), each a reading clock then the edition's answer clock (25 seconds), on wall time so a reload resumes the same deadline. After a clear the next round starts only on Next question, and Give up ends the climb once 6 answer seconds have run, as on kabloom.io. Wrong answers can be retried, each answer clears at most 1 round, and an early pick can leave a later round unsolvable. Matching follows the original (accents, case, punctuation, leading "the", "II" or "2"), and a close misspelling, part of a name or a surname comes back as a suggestion that counts when sent again. A prompt's clue words and a first name many people share never count. The climb ends at the summit or on the first expired clock, and ranks by rounds cleared. A day with `metres` on its publisher day (#46, 2026-12-10) scores height out of 1,000 m instead: an expired clock or Give up earns 0 m and the climb goes on, round i of n is worth `1000 / n * (0.8 + 0.4 * i / (n - 1))` (i from 0), a right answer in the first 2 answer seconds earns all of it, and later ones fall evenly to `1 - speed` of it (`metres.speed`, 0.5 by default) at the end of the clock. Its result has `stats.max` 1000 and `stats.n` rounds right. The day ranks by metres, and averages, bests and trends across days count its rounds.
- Anthropeum - 10 artifacts, a map pin and a 250-year period each (125-year steps, 3000 BCE to 1750 CE). Up to 5,000 points for place (distance to the nearest polygon edge) and 5,000 for time, 100,000 overall. 3 free hints per game. The result saves when the player advances from the final artifact reveal. The results page shows the original's score histogram and estimated placement.
- Chainle - 5 rounds, 1 word each, up to 1,000 points a round. From the 2026-11-30 edition (`CHAINLE_SPACE_FROM`) a guess scores by chainle.io's own formula, read from its page script: each clue's reach is the guess's closeness to it over the best answer's, raised to 0.7, and the points are 1,000 times the harmonic mean of the reaches, with the weakest of 3 clues lifted, taking the best of the word's other forms and spellings. A word outside the original's guess list, or too close to a clue, is refused and can be replaced. `/api/chainle/score` judges on the server from `data/chainle-space` (the original's public word lists and ConceptNet Numberbatch 19.08 vectors, CC BY-SA 4.0, rebuilt by `scripts/build-chainle-space.mts`), so scoring never calls the original. It matched all 49 scores and refusals recorded from the original on 2026-11-29 (`tests/fixtures/chainle-original-scores.json`). Results send after the final reveal. Earlier editions keep their published points only, as they were ranked.
- Orbs - the publisher's 4 puzzles open on separate screens: matching, sorting, written clues, open answers and long lists. A round has 3 lives, and a long list none. Each round earns up to 3 orbs at the publisher's thresholds. A round's orbs are final (`orbsScored`) when the lives run out, at 3 orbs, or when it is over, and the day counts as in the original (`orbsDayCounts`, the original's `ls` outcome): won at the 6th orb, which plays Victory, or done below 6 once all 4 have ended or run out of lives. Rounds still open after a win keep adding orbs, and `/api/results` keeps the higher replayed score, up to 12. Like the original, a round that is not over then goes on for fun: a miss costs no life, an answer found after the lives ran out does not score, and at 3 orbs the moves that complete the round are kept. It ends when every answer is found or on Show answers, which gives up any round at any time (`[]`). From 2026-11-30 and on unranked archive days a round plays by the original's rules (`original` on the playable puzzle): a sorted item has 1 try and a miss closes it, a wrong or neutral pair cannot be picked again, and the last pair is matched with the one before it. From 2026-11-30 (`PUBLISHER_ORBS_MATCHING_FROM`) a written answer is judged in the original's order, in `findOrbsAnswer`: a name or spelling of the puzzle's pool that equals the guess (lowercase, no periods or flag emoji, letters only for a dictionary), nothing when the guess is another pool name, the `contains` spellings, then the single closest open answer at a similarity of 0.8 or more (1 minus edits over the longer length, a swap of 2 neighbors is 1 edit), which dictionary and domain pools skip. A pool is the context's built-in list (countries, cities, films and 14 more in `data/orbs/pools.json`, copied from the original's page script on 2026-11-29) with the context's additions and removals, or the puzzle's own answers. A listed non-answer and a repeated miss are free. A clue with several answers scores each of them, and one with a blank per answer takes each answer only in its own blank (`[clue id, guess, blank]`). A 100-character limit applies before a puzzle's or clue's `inputMask` edits the guess (allowed characters, case, length) and its pattern refuses a guess for free, leaving it in the input. An open puzzle's `progressList` shows above the input as paragraphs and tables whose markers follow the answers found: a slot per answer (`{{ans:}}`), rows of slots (`{{progress-row:}}`), counts of what is left (`{{remaining:}}`) and route arrows (`{{geo-route:}}`). The player lays a round out like the original: every clue with its own input (in the hint's blanks where it has them), the guesses made under each with the publisher's line for a miss, counts per group and per category, the publisher's note on each pair, item and clue once answered, its instructions above the round and its closing note below. A guess is also played on leaving its input unless the puzzle sets `disableBlurSubmit`. Markers keep the publisher's own layout styles through an allowlist (`styleOf`). The rounds of 2026-11-26 to 2026-11-29 keep the rules they were played with: spelling-only matching, a clue closed on its first answer, no mask, and misses on a sorted item or a repeated pair each costing a life.
- Worldle and Travle - Worldle finishes on a correct territory or 6 guesses. Its bonus rounds add share marks after the main result. Travle finishes when the guessed countries connect the endpoints or the guess limit runs out. Its limit allows 4–8 extra guesses depending on the shortest route. Every additional guess lowers a winning board score, and a loss scores 0.
- MapTap - 5 locked pins finish the day, including a total of 0. Rounds count 1, 1, 2, 3 and 3 times. Country and land-continent floors and the floor cap use the dated scoring config, with 25, 10 and 80 as defaults for older sheets. The last pin saves the result. The board uses nonnegative scores and scores region-only targets as points.
- Daily Roll and Perceptle - Daily Roll starts its 30-second clock after the countdown, adds 7 seconds every 3 answers and scores 10 points times the current multiplier. Timeout, confirmed Give up or a Whiteout ends the run. Perceptle saves after the fifth reveal and ranks by the rounded mean of its 5 test scores out of 100.
- Poople - finishes at the first `POOP` and ranks by dictionary-valid one-letter steps.
- Contexto - finishes when the secret word is entered or the player gives up, including before a guess. Only accepted typed guesses count toward its ranking. Hints have their own counter and a surrender ranks last.
- SET (`/games/set`) - a generated daily board of 12 cards with exactly 6 sets, not the original's board. Not on the leaderboard. `/games/triples` is the full 81-card game with PIN rooms, where each seat holds a private credential and claims use version checks.
- Within a shelf every game counts the same toward overall wins, streaks and drawer progress, and all show at once in its drawer and score grids. Daily and Beta are counted apart, and nudges count Daily games only.
- Crossword - the full-size daily counts as solved for every player in a room once its grid is correct. The result carries the room and the player's seat, and the server checks both against the day's puzzle and adds the player's word count, so boards show `Solved · 12`. Mini-edition rooms do not count.
- Boards - 1 page: the day's score grid (its game icons filter to 1 game), standings by wins, and Your stats. Equal results share a rank. Rows stored under an older `SCORING_VERSION`, or with a source date that differs from their day, stay off the current boards.

## Verified scores

- Every result sends its moves (`stats.moves`). `/api/results` replays them against the day's puzzle and stores its own score, so a hand-made score cannot be posted.
- Wordle - guesses, word list, hard mode. Bee - found words. Connections - guesses and give-up. Anthropeum - pins and periods. Krillion - each round's accepted answer, judged again. Kabloom - each round's answer ID (null for a round missed on a metres day), its round, single use and answer-clock time. Mini - the solved grid. Orbs - each round's scoring and completion moves, replayed against the publisher's answers, lives and orb thresholds. Contexto - each guessed or hinted word's distance and whether the player gave up.
- Solve times (Mini, Connections) and Krillion's round clock cannot be replayed and stay as sent. Mini and Connections times under a floor no person can reach (0.15 s per Mini cell, 1 s per Connections guess) are rejected.
- Checked moves are kept in a `moves` column that score reads never return, so boards never reveal answers. Only `/api/results/run` reads it, to rebuild a player's finished game. Results saved before 2026-11-21 have no moves and show their score only, until the device that played them opens the day again.

## Players

- Games share the device ID of Daily Log and Notes ([SYNC.md](SYNC.md)). The name is stored locally and on the server, and comes back with the device cookie if local storage is cleared.
- A device playing as `Jon` is an admin of its board: Standings shows rename and remove beside each name (`POST /api/sync/players`, which checks the device's saved name from the sync cookie). A rename moves results and nudge subscriptions, and the renamed player's devices adopt the new name on their next visit (`sync_devices.player_was`). A remove deletes the player's results on that board.
- Friend nudges are web push (`src/lib/push.ts`, `/api/push/*`, handler in `public/e-reader-sw.js`). A subscription is 1 browser filed under a board name, and a nudge goes to every subscription under the friend's name, so all their devices get it. A browser that turns nudges on gets 1 confirming notification. iPhones need the site on the Home Screen. A desktop browser must be running (no tab needed), and a closed one gets the nudge when it next starts, within 12 hours.
- A visitor with no name sees a prompt for one at the top of every page that plays or syncs under it (`NamePrompt`, placed by `PageShell`). It never blocks the page, and "Not now" hides it for the visit. Without a name, collaborative games work as a guest and every other result waits on the device until a name is set.
- Names are unique per board regardless of case, backed by a unique index on the lowercased name. Editing a name does not rewrite earlier results.

## Scripts and tests

- `python3 scripts/sync-nyt-archives.py --through YYYY-MM-DD` resumes the archive download. `--verify-existing` rechecks saved days.
- `npx tsx scripts/capture-krillion-review.ts` saves the current Krillion review to the database, `--file` into `data/krillion/review`.
- `npx tsx scripts/verify-nyt-daily.ts [day]` checks that all 4 NYT games return that exact day.
- `npm test` runs `tests/*.test.ts` (NYT validation, original mechanics, ranking, SET). `e2e/daily-games.spec.ts` plays each game through to score delivery.
- `scripts/build-basemap.py` rebuilds the Anthropeum map tiles in `public/maps/basemap`.

## Collaborative games

Collaborative games are shared with everyone on a player's board, with no room to create or invite to send. They are `COLLAB_IDS`, last on their shelf: the drawer shows them in a "Together" segment and score grids put them past a rule under a "Together" head. The drawer shows completion marks for the other games, except Krillion and Anthropeum, which show their score.

- Spelling Bee - a player's daily found list is the whole board's, and a visitor with no name shares the public
  board's list (their words are saved under the hidden name `Guest`, which never shows on a board): `/api/spelling-bee/words` merges every
  player's saved words for the day and the page pulls them on load and every 15 seconds. A player's result is saved
  once they add a word of their own, and then carries the shared list.
- Crossword - `/games/crossword` opens the board's 1 shared grid for the day (a room whose id is derived from the
  board code, game, day and edition). Every visitor lands in it, and one with no name yet sits in as a guest. The roster
  counts each player's words: a word goes to the first player to fill its last open square, right or wrong.
  The header's day picker opens the shared grid for any past day, **Change puzzle** leads to the edition switch, and
  **Play together** on
  the Mini opens the board's shared Mini grid.

Both show who is playing now (see `docs/GAME-PLAYBOOK.md`, Collaborative games): the crossword draws each other
player's square, word and name in their colour, and Spelling Bee lists them over the hive with their latest word.

The Daily drawer's Played grid shows each player's own share in these 2 columns: the Spelling Bee words they were
first on the board to send (`stats.own`, counted by `/api/results`), and the crossword words they filled, read live
from the shared grid (`GET /api/puzzle-rooms?group=&day=`) until the solve saves it in their result.

Each room keeps a snapshot of its puzzle and saves shared progress in Supabase. The same tab can resume the room
after a reload, including edits waiting to sync. An invite link opens the same room for someone on another board.
A browser that rejoins from new tabs counts as 1 of the
100 players and keeps its 3 newest seats. The daily cron deletes rooms left untouched for 30 days.

New full-size collaborative days use the dated NYT daily crossword feed starting November 29, 2026.
The server validates the publication date, clues and cells, and stores the first edition for each day.
Existing rooms through November 28 keep their original grids. Switch to Mini opens the dated NYT Mini.

An authorized provider can be configured with the server-only `CROSSWORD_DAILY_FEED_URL`, an
optional `CROSSWORD_DAILY_FEED_TOKEN` bearer token, and `CROSSWORD_DAILY_FEED_FIRST_DAY` for its
earliest date. The request includes a `date=YYYY-MM-DD` query parameter. The response is a JSON
object with `date`, `title`, `credit`, `width`, `height`, `cells`, and `clues`, plus an optional
HTTPS `creditUrl`. List solution cells in row-major order with `null` for blocks. Each clue has a
string `number`, an `Across` or `Down` `direction`, plain `text`, and zero-based `cells`. The daily
cron syncs the configured feed, and saves the first validated response for each date in
`daily_game_content`.

Headcount opens at `/games/headcount`, in the shared daily theme with 1 card per room. `/games/headcount/archive` lists past parties by month with this device's completion marks and a Random pick. The local archive starts with party 37 on 2026-11-26. The daily cron reads the public party feed and stores the first snapshot matching the requested party date. Five guesses replay against that snapshot for a score out of 100, sent after the final reveal. Split and pie use percentage error, ranking and underdog allow two-point crowd ties, and the typical answer uses the ratio to the published median. Publisher guestbook submissions and live publisher standings are separate from the sfjc.dev board.

## Game list status

Aditri's daily games list (2026-11-26). Done means playable here with a ranked score.

| Game              | Original                      | Status                                                                                                     |
| ----------------- | ----------------------------- | ---------------------------------------------------------------------------------------------------------- |
| Krillion          | krillion.io                   | Done                                                                                                       |
| Wordle            | nytimes.com/games/wordle      | Done                                                                                                       |
| Connections       | nytimes.com/games/connections | Done                                                                                                       |
| Chainle           | chainle.io                    | Done, with archive                                                                                         |
| Daily Orbs        | dailyorbs.com                 | Done, ranked as Orbs                                                                                       |
| Headcount         | headcountgame.com             | Done                                                                                                       |
| Noillirk          | noillirk.com (Crowdict)       | Native player on the Beta shelf                                                                            |
| Who's More Famous | whosmorefamous.com            | 5 comparisons per dated sheet, 7 from 2026-12-05. One point per correct pick, sent after the final reveal. |
| Kabloom           | kabloom.io                    | Native player with dated publisher archive                                                                 |
| Plain             | playplain.app                 | Official player opens separately; manual result log                                                        |
| Daily Roll        | playdailyroll.com             | Native player on the Beta shelf                                                                            |
| Contexto          | contexto.me                   | Native player on the Beta shelf, with archive                                                              |
| Bandle            | bandle.app                    | Publisher player on sfjc.dev; manual result log                                                            |
| Dartle, Kegillion | dartle.net, kegillion.io      | Not wanted                                                                                                 |

For every current and future publisher game, use its original name, exact dated edition, accepted answers, rules, scoring, controls, art, animation and share format on sfjc.dev. Add site sync, history and friend stats around that edition. A missing edition stays unavailable. Keep historical scores under their original game IDs.
