/** Use the exact Sequence.from frame for cover selection on both sides of a flip.
 * Do not reconstruct it from milliseconds: floating-point rounding of half frames
 * can differ (247 / 60 * 30 versus 247000 / 60 * 30 / 1000).
 */
export function mediaClockMs(frame: number, fps: number, sequenceStartFrame = 0): number {
  return ((frame + sequenceStartFrame) / fps) * 1000;
}
