// Did the page change in a way a person could see?
// A visible browser shifts colours by a tiny amount between two pictures of the same page,
// so comparing the files exactly would call that a change.
import { PNG } from 'pngjs';

const visibleShift = 16; // out of 255: smaller colour shifts are ignored
const enoughPixels = 10;

/** How much of the page changed: 0 = nothing, 1 = everything. */
export function shareChanged(before: Buffer, after: Buffer): number {
  if (before.equals(after)) return 0;
  const a = PNG.sync.read(before), b = PNG.sync.read(after);
  if (a.width !== b.width || a.height !== b.height) return 1;
  let changed = 0;
  for (let i = 0; i < a.data.length; i += 4) {
    const shift = Math.max(Math.abs(a.data[i]! - b.data[i]!), Math.abs(a.data[i + 1]! - b.data[i + 1]!), Math.abs(a.data[i + 2]! - b.data[i + 2]!));
    if (shift > visibleShift) changed++;
  }
  return changed < enoughPixels ? 0 : changed / (a.width * a.height);
}
export const looksDifferent = (before: Buffer, after: Buffer) => shareChanged(before, after) > 0;
