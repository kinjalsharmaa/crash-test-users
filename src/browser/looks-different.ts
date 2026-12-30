// Did the page change in a way a person could see?
// A visible browser shifts colours by a tiny amount between two pictures of the same page,
// so comparing the files exactly would call that a change.
import { PNG } from 'pngjs';

const visibleShift = 16; // out of 255: smaller colour shifts are ignored
const enoughPixels = 10;

export function looksDifferent(before: Buffer, after: Buffer): boolean {
  if (before.equals(after)) return false;
  const a = PNG.sync.read(before), b = PNG.sync.read(after);
  if (a.width !== b.width || a.height !== b.height) return true;
  let changed = 0;
  for (let i = 0; i < a.data.length; i += 4) {
    const shift = Math.max(Math.abs(a.data[i]! - b.data[i]!), Math.abs(a.data[i + 1]! - b.data[i + 1]!), Math.abs(a.data[i + 2]! - b.data[i + 2]!));
    if (shift > visibleShift && ++changed >= enoughPixels) return true;
  }
  return false;
}
