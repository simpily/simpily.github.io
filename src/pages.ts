import { FAVOURITES, OWN_WORKS } from './data/shelf'
import { DESK, DEVICES } from './data/setup'
import { ORDERS, RECIPES, type Recipe } from './data/cafe'
import { GAMES, TROPHIES, type Game } from './data/games'
import { MILESTONES, PROGRAMME, PRS } from './data/training'
import type { Hotspot } from './scenes/interiors'

/*
 * What each hotspot shows, laid out for what it's laid over: a book's two pages (spread), a
 * monitor (screen), a phone (phone), a café's menu board (menu), an index card (card), a game
 * launcher on a curved monitor (launcher), a trophy's plaque (plaque), a whiteboard (timeline) or a
 * spiral training log (log). visit.ts puts the result in the reader's frame and sizes the frame to
 * the thing on screen; everything inside is sized from --ph, the frame's height.
 */

/** One thing in a list: its name (a link if it has one), a line of detail, a note. */
interface Entry {
  name: string
  meta?: string
  note?: string
  link?: string
}

interface Content {
  intro: string
  empty: string
  entries: Entry[]
  /** For the screen: entries grouped under these headings, in order. */
  groups?: string[]
}

const CONTENT: Record<string, Content> = {
  favorites: {
    intro: 'The books I love, and keep coming back to.',
    empty: 'This shelf is still being stocked. Come back soon.',
    entries: FAVOURITES.map((e) => ({ name: e.title, meta: [e.by, e.year].filter(Boolean).join(' · '), note: e.note, link: e.link })),
  },
  own: {
    intro: 'Things I’ve made.',
    empty: 'Nothing here yet. Come back soon.',
    entries: OWN_WORKS.map((e) => ({ name: e.title, meta: [e.by, e.year].filter(Boolean).join(' · '), note: e.note, link: e.link })),
  },
  desk: {
    intro: 'What I work and play at, piece by piece.',
    empty: 'The full list is coming soon.',
    entries: DESK.map((e) => ({ name: e.name, meta: e.category, note: e.note, link: e.link })),
    groups: [...new Set(DESK.map((e) => e.category))],
  },
  devices: {
    intro: 'The electronics I use every day.',
    empty: 'Coming soon.',
    entries: DEVICES.map((e) => ({ name: e.name, meta: [e.kind, e.since && `since ${e.since}`].filter(Boolean).join(' · '), note: e.note, link: e.link })),
  },
  orders: {
    intro: 'What I always end up ordering, and how I take it.',
    empty: 'The board’s still being written up. Come back soon.',
    entries: ORDERS.map((e) => ({ name: e.drink, meta: e.where, note: [e.how, e.note].filter(Boolean).join(' · ') })),
  },
}

const RECIPES_INTRO = 'Things I cook and bake, one to a card.'
const GAMES_INTRO = 'The games I’ve sunk the most hours into, and what I got out of them.'
const TROPHIES_INTRO = 'Tournaments I’ve played in, and how I placed.'
const JOURNEY_INTRO = 'Where training has taken me so far, milestone by milestone.'

function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls?: string, text?: string): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag)
  if (cls) e.className = cls
  if (text !== undefined) e.textContent = text
  return e
}

/** A list item: name (linked if it has a link), then its detail and note. */
function item(e: Entry, prefix: string): HTMLLIElement {
  const li = el('li')
  const name = el(e.link ? 'a' : 'span', `${prefix}-name`, e.name)
  if (e.link && name instanceof HTMLAnchorElement) {
    name.href = e.link
    name.target = '_blank'
    name.rel = 'noopener'
  }
  li.append(name)
  if (e.meta) li.append(el('span', `${prefix}-meta`, e.meta))
  if (e.note) li.append(el('span', `${prefix}-note`, e.note))
  return li
}

/** A book's two pages: what it is on the left, what's in it on the right. */
function spread(spot: Hotspot, c: Content): HTMLElement[] {
  const left = el('div', 'reader-page reader-left')
  const title = el('h2', undefined, spot.label)
  title.id = 'reader-title'
  left.append(title, el('p', 'reader-intro', c.intro))
  const right = el('div', 'reader-page reader-right')
  if (!c.entries.length) right.append(el('p', 'reader-empty', c.empty))
  else {
    const list = el('ol', 'reader-list')
    for (const e of c.entries) list.append(item(e, 'reader-entry'))
    right.append(list)
  }
  return [left, right]
}

/** A monitor: a window on a dark desktop, its title bar, and the list grouped under headings. */
function screen(spot: Hotspot, c: Content): HTMLElement[] {
  const desk = el('div', 'screen-desktop')
  const win = el('div', 'screen-window')
  const bar = el('div', 'screen-bar')
  const dots = el('span', 'screen-dots')
  dots.setAttribute('aria-hidden', 'true')
  dots.append(el('i'), el('i'), el('i'))
  bar.append(dots, el('span', 'screen-bar-title', spot.label.toLowerCase()))
  const body = el('div', 'screen-body')
  const title = el('h2', undefined, spot.label)
  title.id = 'reader-title'
  body.append(title, el('p', 'screen-intro', c.intro))
  if (!c.entries.length) body.append(el('p', 'screen-empty', c.empty))
  else {
    for (const g of c.groups ?? ['']) {
      const inGroup = c.entries.filter((e) => !g || e.meta === g)
      if (!inGroup.length) continue
      if (g) body.append(el('h3', 'screen-group', g))
      const list = el('ul', 'screen-list')
      for (const e of inGroup) list.append(item({ ...e, meta: g ? undefined : e.meta }, 'screen-entry'))
      body.append(list)
    }
  }
  win.append(bar, body)
  desk.append(win)
  return [desk]
}

/** A phone: a status bar, the app's title, and a card for each thing. */
function phone(spot: Hotspot, c: Content): HTMLElement[] {
  const ui = el('div', 'phone-ui')
  const status = el('div', 'phone-status')
  status.setAttribute('aria-hidden', 'true')
  status.append(el('span', undefined, '00:47'), el('span', 'phone-battery'))
  const title = el('h2', undefined, spot.label)
  title.id = 'reader-title'
  const head = el('div', 'phone-head')
  head.append(title, el('p', 'phone-intro', c.intro))
  const body = el('div', 'phone-body')
  if (!c.entries.length) body.append(el('p', 'phone-empty', c.empty))
  else {
    const list = el('ul', 'phone-list')
    for (const e of c.entries) list.append(item(e, 'phone-entry'))
    body.append(list)
  }
  ui.append(status, head, body)
  return [ui]
}

/** A menu board: the title chalked up top, then each drink with where it's from across from it,
 *  and how I take it under. */
function menu(spot: Hotspot, c: Content): HTMLElement[] {
  const board = el('div', 'menu-board')
  const title = el('h2', undefined, spot.label)
  title.id = 'reader-title'
  board.append(title, el('p', 'menu-intro', c.intro))
  const body = el('div', 'menu-body')
  if (!c.entries.length) body.append(el('p', 'menu-empty', c.empty))
  else {
    const list = el('ul', 'menu-list')
    for (const e of c.entries) {
      const li = el('li')
      const line = el('div', 'menu-line')
      line.append(el('span', 'menu-name', e.name), el('span', 'menu-dots'))
      if (e.meta) line.append(el('span', 'menu-where', e.meta))
      li.append(line)
      if (e.note) li.append(el('span', 'menu-how', e.note))
      list.append(li)
    }
    body.append(list)
  }
  board.append(body)
  return [board]
}

/** One recipe written on the card: its title on the top line, then what goes in and how. */
function recipe(rec: Recipe): { title: HTMLElement; rest: HTMLElement[] } {
  const title = el('h2', undefined, rec.title)
  title.id = 'reader-title'
  const rest: HTMLElement[] = []
  const meta = [rec.serves && `Serves ${rec.serves}`, rec.time].filter(Boolean).join(' · ')
  if (meta) rest.push(el('p', 'card-meta', meta))
  if (rec.ingredients.length) {
    rest.push(el('h3', 'card-head', 'You’ll need'))
    const list = el('ul', 'card-ingredients')
    for (const i of rec.ingredients) list.append(el('li', undefined, i))
    rest.push(list)
  }
  if (rec.steps.length) {
    rest.push(el('h3', 'card-head', 'Method'))
    const list = el('ol', 'card-steps')
    for (const s of rec.steps) list.append(el('li', undefined, s))
    rest.push(list)
  }
  if (rec.note) rest.push(el('p', 'card-note', rec.note))
  return { title, rest }
}

/** An index card: the title above its red line, the recipe ruled below, and arrows along the foot
 *  to turn to the next one. */
function card(spot: Hotspot): HTMLElement[] {
  const paper = el('div', 'card-paper')
  const top = el('div', 'card-top')
  const body = el('div', 'card-body')
  paper.append(top, body)
  if (!RECIPES.length) {
    const title = el('h2', undefined, spot.label)
    title.id = 'reader-title'
    top.append(title)
    body.append(el('p', 'card-meta', RECIPES_INTRO), el('p', 'card-empty', 'No recipes pinned up yet. Come back soon.'))
    return [paper]
  }
  let at = 0
  const count = el('span', 'card-count')
  const show = () => {
    const { title, rest } = recipe(RECIPES[at]!)
    top.replaceChildren(title)
    body.replaceChildren(...rest)
    body.scrollTop = 0
    count.textContent = `${at + 1} / ${RECIPES.length}`
  }
  if (RECIPES.length > 1) {
    const nav = el('nav', 'card-nav')
    nav.setAttribute('aria-label', 'Recipes')
    const turn = (label: string, text: string, by: number) => {
      const b = el('button', 'card-turn', text)
      b.type = 'button'
      b.setAttribute('aria-label', label)
      b.addEventListener('click', () => {
        at = (at + RECIPES.length + by) % RECIPES.length
        show()
      })
      return b
    }
    nav.append(turn('Previous recipe', '‹', -1), count, turn('Next recipe', '›', 1))
    paper.append(nav)
  }
  show()
  return [paper]
}

/** A link if there's somewhere to go, else plain text. */
function named(tag: 'span' | 'h3', cls: string, text: string, link?: string): HTMLElement {
  if (!link) return el(tag, cls, text)
  const a = el('a', cls, text)
  a.href = link
  a.target = '_blank'
  a.rel = 'noopener'
  return a
}

/** A game with no cover art: its initials, on a colour of its own that stays the same. */
function coverTile(g: Game): HTMLElement {
  const tile = el('div', 'launch-cover')
  tile.setAttribute('aria-hidden', 'true')
  if (g.cover) {
    const img = el('img')
    img.src = g.cover
    img.alt = ''
    img.loading = 'lazy'
    tile.append(img)
    return tile
  }
  const hue = [...g.title].reduce((h, c) => (h * 31 + c.charCodeAt(0)) % 360, 17)
  tile.style.setProperty('--hue', String(hue))
  tile.textContent = g.title
    .split(/\s+/)
    .filter((w) => /\w/.test(w))
    .slice(0, 2)
    .map((w) => w[0]!.toUpperCase())
    .join('')
  return tile
}

/** One game in the library: its cover, name and details, how far through it I am, and its badges. */
function gameRow(g: Game): HTMLLIElement {
  const li = el('li', 'launch-game')
  const info = el('div', 'launch-info')
  info.append(named('h3', 'launch-name', g.title, g.link))
  const meta = [g.platform, g.hours !== undefined && `${g.hours.toLocaleString('en')} h played`, g.rank].filter(Boolean).join(' · ')
  if (meta) info.append(el('p', 'launch-meta', meta))
  if (g.completion !== undefined) {
    const pct = Math.round(Math.min(100, Math.max(0, g.completion)))
    const bar = el('div', 'launch-progress')
    const track = el('span', 'launch-track')
    track.setAttribute('aria-hidden', 'true')
    const fill = el('span', 'launch-fill')
    fill.style.width = `${pct}%`
    if (pct >= 100) bar.classList.add('launch-done')
    track.append(fill)
    bar.append(track, el('span', 'launch-pct', pct >= 100 ? '100% complete' : `${pct}% complete`))
    info.append(bar)
  }
  if (g.badges?.length) {
    const badges = el('ul', 'launch-badges')
    badges.setAttribute('aria-label', 'Achievements')
    for (const b of g.badges) badges.append(el('li', undefined, b))
    info.append(badges)
  }
  if (g.note) info.append(el('p', 'launch-note', g.note))
  li.append(coverTile(g), info)
  return li
}

/** A game launcher, dark, on its achievements tab: a summary across the top, then each game. */
function launcher(spot: Hotspot): HTMLElement[] {
  const app = el('div', 'launch-app')
  const bar = el('div', 'launch-bar')
  bar.setAttribute('aria-hidden', 'true')
  bar.append(el('span', 'launch-mark'), el('span', 'launch-tab', 'Library'), el('span', 'launch-tab launch-on', 'Achievements'), el('span', 'launch-tab', 'Friends'), el('span', 'launch-online', 'Online'))
  const head = el('div', 'launch-head')
  const title = el('h2', undefined, spot.label)
  title.id = 'reader-title'
  const words = el('div', 'launch-words')
  words.append(title, el('p', 'launch-intro', GAMES_INTRO))
  head.append(words)
  const body = el('div', 'launch-body')
  if (!GAMES.length) body.append(el('p', 'launch-empty', 'Still unlocking these. Come back soon.'))
  else {
    const hours = GAMES.reduce((n, g) => n + (g.hours ?? 0), 0)
    const done = GAMES.filter((g) => (g.completion ?? 0) >= 100).length
    const stats = el('dl', 'launch-stats')
    const stat = (value: string, label: string) => {
      const d = el('div')
      d.append(el('dt', undefined, label), el('dd', undefined, value))
      stats.append(d)
    }
    stat(String(GAMES.length), GAMES.length === 1 ? 'Game' : 'Games')
    if (hours) stat(hours.toLocaleString('en'), 'Hours')
    if (GAMES.some((g) => g.completion !== undefined)) stat(String(done), 'Completed')
    head.append(stats)
    const list = el('ul', 'launch-list')
    for (const g of GAMES) list.append(gameRow(g))
    body.append(list)
  }
  app.append(bar, head, body)
  return [app]
}

/** A trophy's plaque: black, framed in gold, each placing engraved under the title. */
function plaque(spot: Hotspot): HTMLElement[] {
  const face = el('div', 'plaque-face')
  const title = el('h2', undefined, spot.label)
  title.id = 'reader-title'
  face.append(el('p', 'plaque-kicker', 'Hall of fame'), title, el('p', 'plaque-intro', TROPHIES_INTRO))
  const body = el('div', 'plaque-body')
  if (!TROPHIES.length) body.append(el('p', 'plaque-empty', 'Nothing engraved yet. Come back soon.'))
  else {
    const list = el('ol', 'plaque-list')
    for (const t of TROPHIES) {
      const li = el('li')
      li.append(el('span', 'plaque-result', t.result), named('span', 'plaque-event', t.event, t.link))
      if (t.date) li.append(el('span', 'plaque-date', t.date))
      if (t.note) li.append(el('span', 'plaque-note', t.note))
      list.append(li)
    }
    body.append(list)
  }
  face.append(body)
  return [face]
}

/** A whiteboard: the title in marker, then each milestone down a line, its date to the left. */
function timeline(spot: Hotspot): HTMLElement[] {
  const board = el('div', 'tl-board')
  const title = el('h2', undefined, spot.label)
  title.id = 'reader-title'
  board.append(title, el('p', 'tl-intro', JOURNEY_INTRO))
  const body = el('div', 'tl-body')
  if (!MILESTONES.length) body.append(el('p', 'tl-empty', 'The first milestones are still to be drawn in. Come back soon.'))
  else {
    const list = el('ol', 'tl-list')
    for (const m of MILESTONES) {
      const li = el('li')
      li.append(el('span', 'tl-date', m.date), el('h3', 'tl-title', m.title))
      if (m.note) li.append(el('p', 'tl-note', m.note))
      if (m.photo) {
        const img = el('img', 'tl-photo')
        img.src = m.photo
        img.alt = m.title
        img.loading = 'lazy'
        li.append(img)
      }
      list.append(li)
    }
    body.append(list)
  }
  board.append(body)
  return [board]
}

/** A spiral training log, open: personal records on the left, the programme on the right. */
function log(spot: Hotspot): HTMLElement[] {
  const left = el('div', 'log-page log-left')
  const title = el('h2', undefined, spot.label)
  title.id = 'reader-title'
  left.append(el('p', 'log-kicker', 'Training log'), title, el('h3', 'log-head', 'Personal records'))
  if (!PRS.length) left.append(el('p', 'log-empty', 'Nothing logged yet. Come back soon.'))
  else {
    const table = el('table', 'log-prs')
    const rows = el('tbody')
    for (const p of PRS) {
      const tr = el('tr')
      tr.append(el('th', undefined, p.lift), el('td', 'log-weight', p.weight), el('td', 'log-date', p.date ?? ''))
      rows.append(tr)
    }
    table.append(rows)
    left.append(table)
  }
  const right = el('div', 'log-page log-right')
  right.append(el('h3', 'log-head', 'The programme'))
  if (!PROGRAMME.length) right.append(el('p', 'log-empty', 'Still being written up. Come back soon.'))
  for (const d of PROGRAMME) {
    const day = el('section', 'log-day')
    const head = el('h4')
    head.append(el('span', 'log-dayname', d.day), el('span', 'log-focus', d.focus))
    day.append(head)
    if (d.lifts.length) {
      const list = el('ul')
      for (const l of d.lifts) list.append(el('li', undefined, l))
      day.append(list)
    }
    right.append(day)
  }
  return [left, right]
}

export function buildPage(spot: Hotspot): HTMLElement[] {
  const c = CONTENT[spot.id] ?? { intro: '', empty: 'Coming soon.', entries: [] }
  if (spot.page === 'screen') return screen(spot, c)
  if (spot.page === 'phone') return phone(spot, c)
  if (spot.page === 'menu') return menu(spot, c)
  if (spot.page === 'card') return card(spot)
  if (spot.page === 'launcher') return launcher(spot)
  if (spot.page === 'plaque') return plaque(spot)
  if (spot.page === 'timeline') return timeline(spot)
  if (spot.page === 'log') return log(spot)
  return spread(spot, c)
}
