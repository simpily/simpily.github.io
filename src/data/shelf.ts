/*
 * What's in the two books in the bookshop. Add an entry and it's printed on the right-hand page;
 * the page scrolls if the list runs long. `link` makes the title open in a new tab.
 */

export interface ShelfEntry {
  title: string
  /** The author, for a favourite; what it is (a site, a game, a story), for my own. */
  by?: string
  year?: string
  note?: string
  link?: string
}

/** The books I love. */
export const FAVOURITES: ShelfEntry[] = []

/** Things I've made. */
export const OWN_WORKS: ShelfEntry[] = [
  {
    title: 'Night Wander',
    by: 'This site',
    year: '2026',
    note: 'A walk through Hong Kong at night, from the last train to first light.',
  },
]
