// The movement figure (docs/MEGADEMO_PLAN.md section 1): how much of the picture changes from one 25th of a second to
// the next. As measured on the reference: 160 x 120 greys, a dot changed when its grey differs by more than 24;
// "still" is under 0.1% of the dots. verify.mjs and the mock-up film both use this.
"use strict";

export const RATE = 25;
const DIFFERS = 24, STILL = 0.1;

// from a 640 x 480 RGB picture: the greys of the whole frame, or of the 512 x 384 picture area only
export function greys(rgb, area = false) {
  const [x0, y0, step] = area ? [64, 48, 16 / 5] : [0, 0, 4], w = 160, h = 120, out = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    let sum = 0, n = 0;
    for (let v = Math.floor(y0 + y * step); v < Math.floor(y0 + (y + 1) * step); v++) for (let u = Math.floor(x0 + x * step); u < Math.floor(x0 + (x + 1) * step); u++, n++) {
      const at = 3 * (640 * v + u); sum += 0.299 * rgb[at] + 0.587 * rgb[at + 1] + 0.114 * rgb[at + 2];
    }
    out[y * w + x] = sum / n;
  }
  return out;
}

export function meter() {
  let last = null, total = 0, n = 0, still = 0, run = 0, longest = 0;
  return {
    add(grey) {
      if (last) {
        let changed = 0;
        for (let i = 0; i < grey.length; i++) if (Math.abs(grey[i] - last[i]) > DIFFERS) changed++;
        const pct = 100 * changed / grey.length;
        total += pct; n++;
        if (pct < STILL) { still++; longest = Math.max(longest, ++run); } else run = 0;
      }
      last = grey;
    },
    result: () => ({ mean: n ? total / n : 0, still: n ? 100 * still / n : 0, longest: longest / RATE }),
  };
}
export const movement = (m) => 'movement ' + m.mean.toFixed(1) + '%, still ' + m.still.toFixed(0) + '% of the time, longest ' + m.longest.toFixed(2) + ' s';
