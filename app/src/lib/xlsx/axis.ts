/**
 * The smallest of 1, 2, 5, 10, 20, 50 … that `fits` accepts: a round step
 * for an axis or a band.
 */
function roundStep(fits: (step: number) => boolean): number {
  for (let power = 1; ; power *= 10)
    for (const step of [1, 2, 5].map((each) => each * power))
      if (fits(step)) return step;
}

/**
 * A whole step for an axis of counts, so no tick reads 0.5 of a Member: the
 * smallest of 1, 2, 5, 10, 20, 50 … that keeps it to ten steps.
 */
export function countStep(largest: number): number {
  return roundStep((step) => largest <= step * 10);
}

/**
 * The width of the bands a spread of whole numbers from 0 to `largest` is
 * counted in: the smallest of 1, 2, 5, 10, 20, 50 … that needs at most ten
 * bands, the first starting at 0.
 */
export function bandWidth(largest: number): number {
  return roundStep((step) => Math.floor(Math.max(0, largest) / step) + 1 <= 10);
}
