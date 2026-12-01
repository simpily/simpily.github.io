/*
 * The dialogue box along the bottom of the screen: a line of text types itself out; a click or tap
 * (or Enter / Space) finishes the line if it is still typing, or moves to the next one. Scrolling
 * doesn't: it only nudges the box. When the last line is read, the box fades away.
 */

export interface Line {
  text: string
  /** Who is speaking; left out for your own thoughts. */
  speaker?: string
}

/** On the platform, as the last train pulls away. */
export const OPENING: Line[] = [
  { speaker: 'Brady', text: 'Oh no, I missed the train...' },
  { speaker: 'Brady', text: "Well, it's getting late." },
  { speaker: 'Brady', text: 'Might as well just take a walk...' },
]

/**
 * Lines said along the way, each when the walk first passes its point going forward (not on a jump).
 * Automatic stops wait for them to be read.
 */
export const MOMENTS: { at: number; lines: Line[] }[] = [
  // Up the stairs and out of the station, onto the pavement.
  { at: 0.17, lines: [{ speaker: 'Brady', text: 'The rain is really big…' }] },
  // Looking around at the street.
  { at: 0.179, lines: [{ speaker: 'Brady', text: 'The city really never sleeps' }] },
  // Facing the road again, before setting off.
  { at: 0.2, lines: [{ speaker: 'Brady', text: "Let's take a walk" }] },
  // At the rail as the sun comes up (after its title)...
  { at: 0.945, lines: [{ speaker: 'Brady', text: 'This sunrise is really beautiful' }] },
  // ...and once it's fully up.
  { at: 1, lines: [{ speaker: 'Brady', text: 'And… it’s so quiet up here' }] },
]

/** Characters per second at normal speed. */
const RATE = 34

export class Dialogue {
  /** Whether a conversation is on screen (input goes to it rather than the walk). */
  active = false
  private lines: Line[] = []
  private index = 0
  private shown = 0
  private last = 0
  private frame = 0
  private onDone: (() => void) | undefined
  private nudgeTimer = 0
  private readonly instant = matchMedia('(prefers-reduced-motion: reduce)').matches

  constructor(
    private readonly root: HTMLElement,
    private readonly nameEl: HTMLElement,
    private readonly textEl: HTMLElement,
    private readonly liveEl: HTMLElement,
    /** Playback speed (the clock's 1×, 2×, 3×) also speeds up the typing. */
    private readonly speed: () => number,
  ) {
    root.addEventListener('click', (e) => {
      e.stopPropagation()
      this.advance()
    })
  }

  play(lines: Line[], onDone?: () => void): void {
    if (!lines.length) return
    this.lines = lines
    this.index = 0
    this.onDone = onDone
    this.active = true
    this.root.classList.add('open')
    this.show()
  }

  /** Finish the line being typed, or go on to the next line (or close after the last). */
  advance(): void {
    if (!this.active) return
    const line = this.lines[this.index]!
    if (this.shown < line.text.length) {
      this.shown = line.text.length
      this.render()
      return
    }
    this.index++
    if (this.index < this.lines.length) this.show()
    else this.close()
  }

  /** A little shake: the walk waits until the lines have been clicked through. */
  nudge(): void {
    if (!this.active) return
    this.root.classList.remove('nudge')
    void this.root.offsetWidth // restart the animation
    this.root.classList.add('nudge')
    clearTimeout(this.nudgeTimer)
    this.nudgeTimer = window.setTimeout(() => this.root.classList.remove('nudge'), 450)
  }

  private show(): void {
    const line = this.lines[this.index]!
    this.nameEl.textContent = line.speaker ?? ''
    this.nameEl.hidden = !line.speaker
    // Screen readers get the whole line at once; the typing is only for the eyes.
    this.liveEl.textContent = line.speaker ? `${line.speaker}: ${line.text}` : line.text
    this.shown = this.instant ? line.text.length : 0
    this.last = performance.now()
    this.render()
    cancelAnimationFrame(this.frame)
    this.frame = requestAnimationFrame(this.type)
  }

  private type = (now: number) => {
    const line = this.lines[this.index]
    if (!this.active || !line) return
    const dt = Math.min(0.1, (now - this.last) / 1000)
    this.last = now
    if (this.shown < line.text.length) {
      this.shown = Math.min(line.text.length, this.shown + dt * RATE * this.speed())
      this.render()
      this.frame = requestAnimationFrame(this.type)
    }
  }

  private render(): void {
    const line = this.lines[this.index]!
    this.textEl.textContent = line.text.slice(0, Math.floor(this.shown))
    this.root.classList.toggle('typing', this.shown < line.text.length)
  }

  private close(): void {
    this.active = false
    cancelAnimationFrame(this.frame)
    this.root.classList.remove('open', 'typing')
    this.liveEl.textContent = ''
    this.onDone?.()
  }
}
