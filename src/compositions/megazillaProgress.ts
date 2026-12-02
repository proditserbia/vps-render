/** Native 60 fps timeline. Measured in the supplied Stray Kids AE preview,
 * with screen coordinates mapped back into the animated player plane.
 * Photo: .75543 at 2s, .81850 at 3.8s. Video: .57481 at 6s, .66913 at 12s.
 */
export function megazillaProgress(photo: boolean, frame: number): number {
  return Math.min(.95, Math.max(0, photo
    ? .755425 + (frame - 120) * (.818496 - .755425) / 108
    : .574814 + (frame - 360) * (.669126 - .574814) / 360));
}
