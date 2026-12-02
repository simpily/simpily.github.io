import type { SignDesign, SignStyle } from './textures'

// The shops along Jardine's Bazaar. The five with a `section` are the placeholders that will
// hold the site's sections; the rest dress the alley and cannot be opened.

export type ShopKind =
  | 'cafe'
  | 'books'
  | 'noodle'
  | 'arcade'
  | 'electronics'
  | 'netcafe'
  | 'fitness'
  | 'grocery'
  | 'dessert'

export interface Shop {
  id: string
  kind: ShopKind
  /** How its signs look (see textures.ts): neon tubes, a lightbox, or gold on lacquer. */
  look: SignStyle
  /** A sign designed for this one shop, in place of the look (see textures.ts). */
  design?: SignDesign
  /** Lightbox colours (0 red, 1 white, 2 yellow, 3 blue, 4 green) or lacquer board colour. */
  palette?: number
  ground?: 'red' | 'black' | 'green'
  /** What's sold, as it would be written on the fascia board. */
  tagline: string
  /** Sign text, Chinese then English. */
  sign: string
  signEn: string
  color: string
  /** The section this shop will hold, shown on its placeholder panel. Absent: not clickable. */
  section?: string
  /** Which side of the alley, walking in: -1 left, 1 right. */
  side: -1 | 1
  /** Distance along the alley from its mouth, in metres. */
  at: number
}

export const SHOPS: Shop[] = [
  { id: 'fill-1', kind: 'grocery', look: 'lightbox', palette: 0, tagline: '時令生果 · 批發零售', sign: '生果', signEn: 'FRUIT', color: '#ffb347', side: 1, at: 10 },
  { id: 'shop-1', kind: 'books', look: 'lacquer', design: 'books', ground: 'green', tagline: '中英書籍 · 文具 · 二手書', sign: '書店', signEn: 'BOOKS', color: '#ffcf8a', section: 'My favorite books and my own works', side: -1, at: 14 },
  { id: 'fill-2', kind: 'dessert', look: 'neon', tagline: '傳統糖水 · 港式甜品', sign: '糖水', signEn: 'DESSERTS', color: '#ff9ecf', side: 1, at: 23 },
  { id: 'shop-3', kind: 'electronics', look: 'lightbox', palette: 1, tagline: '電腦 · 手機 · 即日維修', sign: '電器', signEn: 'ELECTRONICS', color: '#7cff8f', section: 'My desk and electronics setup', side: 1, at: 29 },
  { id: 'shop-2', kind: 'cafe', look: 'neon', design: 'cafe', tagline: 'Espresso bar · Fresh bakes · Open late', sign: '咖啡', signEn: 'CAFÉ', color: '#ffc98f', section: 'My favorite orders and recipes', side: -1, at: 44 },
  { id: 'fill-3', kind: 'noodle', look: 'lacquer', ground: 'red', tagline: '燒鵝 · 叉燒 · 油雞', sign: '燒味', signEn: 'ROAST MEAT', color: '#ffcf3d', side: -1, at: 37 },
  { id: 'shop-4', kind: 'netcafe', look: 'neon', design: 'netcafe', tagline: '24小時營業 · 電競', sign: '網吧', signEn: 'NET CAFÉ', color: '#ff2b3a', section: 'A compilation of my gaming achievements', side: 1, at: 52 },
  { id: 'fill-4', kind: 'grocery', look: 'lightbox', palette: 2, tagline: '日用雜貨 · 香燭', sign: '雜貨', signEn: 'SUNDRIES', color: '#7fd1ff', side: -1, at: 59 },
  { id: 'shop-5', kind: 'fitness', look: 'lightbox', design: 'gym', tagline: '健身 · 拳擊 · 私人教練', sign: '健身', signEn: '24/7 FITNESS', color: '#c8ff3d', section: 'Training journey', side: -1, at: 74 },
  { id: 'fill-5', kind: 'dessert', look: 'lacquer', ground: 'black', tagline: '廿四味 · 五花茶 · 龜苓膏', sign: '涼茶', signEn: 'HERBAL TEA', color: '#3dffb0', side: 1, at: 66 },
]

/** The clickable ones, in walking order. */
export const SECTION_SHOPS = SHOPS.filter((s) => s.section)
