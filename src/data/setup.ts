/*
 * What's on the monitor at the desk and the phone on the repair bench, in the electronics shop.
 * Add an entry and it shows up; `link` makes its name open in a new tab.
 */

export interface DeskItem {
  /** Grouped by this on the screen: Display, Input, Audio, Computer, Desk & chair… */
  category: string
  name: string
  /** Why this one. */
  note?: string
  link?: string
}

export interface Device {
  name: string
  /** Phone, laptop, console, camera… */
  kind?: string
  /** Since when, e.g. '2024'. */
  since?: string
  /** What I use it for. */
  note?: string
  link?: string
}

/** My desk, piece by piece. */
export const DESK: DeskItem[] = []

/** The electronics I use. */
export const DEVICES: Device[] = []
