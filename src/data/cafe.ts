/*
 * What's on the menu board and the recipe cards in the café. Add an entry and it shows up.
 * With more than one recipe, the card gets arrows to page through them.
 */

export interface Order {
  /** The drink (or the bake): "Flat white". */
  drink: string
  /** Where it's best: a café, a city. */
  where?: string
  /** How I take it: "oat milk, extra shot". */
  how?: string
  note?: string
}

export interface Recipe {
  title: string
  /** "2", "a crowd". */
  serves?: string
  /** "20 min". */
  time?: string
  ingredients: string[]
  steps: string[]
  note?: string
}

/** My usual orders, written up on the menu board. */
export const ORDERS: Order[] = []

/** My recipes, one to a card. */
export const RECIPES: Recipe[] = []
