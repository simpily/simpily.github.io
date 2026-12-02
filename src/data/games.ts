/*
 * What's on the VIP pod's screen (my clips) and the plaque that comes out with the trophy.
 * Add an entry and it shows up.
 */

export interface Clip {
  title: string
  /** The game it's from: "Valorant", "Elden Ring". */
  game?: string
  /** How long it runs: "0:42". */
  length?: string
  /** "Mar 2025". */
  date?: string
  /** A still for the tile, e.g. "img/clips/ace.jpg" (in public/img/). Without one, the tile gets
   *  the game's initials on a colour of its own. */
  thumb?: string
  /** Where it plays: a video file ("video/ace.mp4", in public/) or a link (YouTube, Twitch). */
  link?: string
  note?: string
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

/** My clips, newest first: the order they're laid out on the screen. */
export const CLIPS: Clip[] = []

/** Titles and placings, engraved on the plaque. */
export const TROPHIES: Trophy[] = []
