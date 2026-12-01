/**
 * Things happening in the scenes that sound listens for: a car passing your window on the bridge
 * (`car-pass`, detail { pan, gain, quick }), an airliner coming over (`plane`, detail { duration }).
 */
export const events = new EventTarget()

export interface CarPass {
  /** -1 left to 1 right. */
  pan: number
  gain: number
  /** A closing speed (oncoming traffic) rather than a slow overtake. */
  quick: boolean
}
