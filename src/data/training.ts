/*
 * What's on the gym's journey board and in the training log on the plyo box. Add an entry and it
 * shows up.
 */

export interface Milestone {
  /** "Mar 2023", "2024". Listed in the order given, so put them oldest first. */
  date: string
  title: string
  note?: string
  /** A photo, e.g. "img/training/first-meet.jpg" (in public/img/). */
  photo?: string
}

export interface PR {
  /** "Squat", "Bench", "Deadlift", "5 km". */
  lift: string
  /** "140 kg", "22:40". */
  weight: string
  date?: string
}

export interface Day {
  /** "Mon", "Day 1". */
  day: string
  /** "Push", "Legs", "Rest". */
  focus: string
  /** "Squat 5×5", "Pull-ups 3×8". */
  lifts: string[]
}

/** The training journey, oldest first. */
export const MILESTONES: Milestone[] = []

/** Personal records, one per lift. */
export const PRS: PR[] = []

/** The programme I'm running now, day by day. */
export const PROGRAMME: Day[] = []
