import { PNG } from 'pngjs';
import { expect, it } from 'vitest';
import { looksDifferent } from '../src/browser/looks-different.ts';

const picture = (shade: number, dots = 0, dotShade = 0) => {
  const png = new PNG({ width: 40, height: 40 });
  for (let i = 0; i < png.data.length; i += 4) { png.data.fill(i / 4 < dots ? dotShade : shade, i, i + 3); png.data[i + 3] = 255; }
  return PNG.sync.write(png);
};
it('ignores colour shifts nobody can see, even across the whole page', () => expect(looksDifferent(picture(200), picture(202))).toBe(false));
it('ignores a few stray pixels', () => expect(looksDifferent(picture(200), picture(200, 5))).toBe(false));
it('notices a small real change, such as 0 becoming 1', () => expect(looksDifferent(picture(200), picture(200, 30))).toBe(true));
it('treats the same picture as no change', () => expect(looksDifferent(picture(200), picture(200))).toBe(false));
