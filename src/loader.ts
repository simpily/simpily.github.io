/*
 * The loading screen. Its title (夜遊 / Night Wander) opens with the same animation as the
 * sections' titles. Building the city blocks the page for a moment, so the title is given time to
 * open fully before that starts (boot.ts), and closes again once everything is ready.
 */

const loader = document.querySelector<HTMLElement>('[data-ui="loader"]')
const title = document.querySelector<HTMLElement>('[data-ui="loader-title"]')

/** How long the title takes to open (brackets out, then the name in) and to close. */
const OPEN_MS = 1700
const CLOSE_MS = 800
const FADE_MS = 900

const wait = (ms: number) => new Promise<void>((r) => setTimeout(r, ms))
const nextFrame = () => new Promise<void>((r) => requestAnimationFrame(() => r()))

/** Opens the title; resolves once it has fully opened and been on screen a moment. */
export async function openLoader(): Promise<void> {
  if (!loader || !title) return
  // Two frames, so the closed state is painted before the opening starts.
  await nextFrame()
  await nextFrame()
  title.classList.add('show')
  await wait(OPEN_MS + 500)
}

/**
 * Everything's ready: shows "Click to enter" and resolves on the visitor's click, tap or key. (That
 * first gesture is what lets the browser play sound, so the night can start with it.)
 */
export function waitForEnter(): Promise<void> {
  const enter = document.querySelector<HTMLButtonElement>('[data-ui="loader-enter"]')
  if (!loader || !enter) return Promise.resolve()
  loader.classList.add('ready')
  enter.tabIndex = 0
  enter.focus({ preventScroll: true })
  return new Promise((resolve) => {
    const go = (e: Event) => {
      if (e instanceof KeyboardEvent && ['Shift', 'Control', 'Alt', 'Meta', 'Tab'].includes(e.key)) return
      e.preventDefault()
      e.stopImmediatePropagation() // the key that enters shouldn't also step the walk on
      loader.removeEventListener('pointerdown', go)
      removeEventListener('keydown', go, { capture: true })
      enter.tabIndex = -1
      loader.classList.remove('ready')
      resolve()
    }
    loader.addEventListener('pointerdown', go)
    addEventListener('keydown', go, { capture: true })
  })
}

/** Closes the title (and lets "Loading..." go); resolves once it has closed. */
export async function closeTitle(): Promise<void> {
  if (!loader || !title) return
  loader.classList.add('closing')
  title.classList.remove('show')
  await wait(CLOSE_MS)
}

/** Fades the loading screen away, uncovering the city. */
export async function fadeLoader(): Promise<void> {
  if (!loader) return
  loader.classList.add('gone')
  await wait(FADE_MS)
  loader.hidden = true
}
