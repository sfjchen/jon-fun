/**
 * Review drafts for Jeopardy boards: every candidate question per person and price, with picks, backups and cuts.
 * Shared by the review page and its API, which rebuilds the board's clues from the picks on each save.
 */

import type { JeopardyBoard } from '@/lib/jeopardy-core'
import type { Site } from '@/lib/gated-sites'

export const PRICES = [300, 400, 500] as const

export interface ReviewCard {
  id: string
  q: string
  a: string
  src: string
  price: number
  /** '' is a candidate, 'ok' the approved pick for its price, 'cut' a rejected card. */
  st: '' | 'ok' | 'cut'
}

export interface ReviewPerson {
  name: string
  off?: boolean | undefined
  cards: ReviewCard[]
}

export interface ReviewDoc {
  people: ReviewPerson[]
}

/**
 * Returns the gated site a board belongs to, whose password and API its review page uses.
 */
export const siteOf = (slug: string): Site => (slug.startsWith('sibbos-') ? 'sibbos' : 'goonies')

/**
 * Returns the card on the board for a person's price: the approved card, else the first card not cut.
 */
export function pickFor(p: ReviewPerson, price: number): ReviewCard | undefined {
  const cs = p.cards.filter((c) => c.price == price && c.st != 'cut')
  return cs.find((c) => c.st == 'ok') ?? cs[0]
}

/**
 * Builds the board from the draft: 1 category per person still on the board, 1 clue per price.
 */
export function boardFromDoc(doc: ReviewDoc, id: string, title: string): JeopardyBoard {
  return {
    id,
    version: 1,
    title,
    baseValue: PRICES[0],
    increment: PRICES[1] - PRICES[0],
    categories: doc.people
      .filter((p) => !p.off)
      .map((p) => ({
        title: p.name,
        clues: PRICES.map((pr) => {
          const c = pickFor(p, pr)
          return { question: c?.q ?? '', answer: c?.a ?? '' }
        }),
      })),
  }
}
