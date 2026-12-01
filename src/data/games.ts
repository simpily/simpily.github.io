/*
 * What's on the VIP pod's screen (my achievements) and the plaque that comes out with the trophy.
 * Add an entry and it shows up.
 */

export interface Game {
  title: string
  /** "PC", "Switch", "PS5". */
  platform?: string
  /** Hours played. */
  hours?: number
  /** How much of it is done, 0 to 100 (drawn as a bar). */
  completion?: number
  /** "Diamond II", "Top 500". */
  rank?: string
  /** Achievements to show off: "All endings", "No-hit run". */
  badges?: string[]
  note?: string
  /** Cover art, e.g. "img/games/hollow.jpg" (in public/img/). Without one, the tile gets the
   *  title's initials on a colour of its own. */
  cover?: string
  link?: string
}

export interface Trophy {
  /** The tournament or event. */
  event: string
  /** "1st place", "Top 8", "MVP". */
  result: string
  /** "2024", "Mar 2025". */
  date?: string
  note?: string
  link?: string
}

/** My games, in the order they're listed on the screen. */
export const GAMES: Game[] = []

/** Titles and placings, engraved on the plaque. */
export const TROPHIES: Trophy[] = []
