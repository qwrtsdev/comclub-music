// Ordered (Bayer 8x8) dithering: every pixel is either ink or light, the
// pattern of dots carries the tone. It is the visual texture of ComClub Music.
const BAYER8 = [
  0, 32, 8, 40, 2, 34, 10, 42, 48, 16, 56, 24, 50, 18, 58, 26, 12, 44, 4, 36, 14, 46, 6, 38, 60, 28, 52, 20, 62, 30, 54, 22,
  3, 35, 11, 43, 1, 33, 9, 41, 51, 19, 59, 27, 49, 17, 57, 25, 15, 47, 7, 39, 13, 45, 5, 37, 63, 31, 55, 23, 61, 29, 53, 21,
];
export const bayer = (x: number, y: number) => (BAYER8[(y & 7) * 8 + (x & 7)] + 0.5) / 64;

/**
 * Builds the skeleton texture once: a soft band of light (an oklch lightness
 * ramp) turned into 1-bit dots. index.css sweeps it across loading surfaces.
 */
export function installDitherPatterns() {
  const make = (rgb: string, strength: number) => {
    const w = 96;
    const h = 8;
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    const ctx = c.getContext('2d')!;
    ctx.fillStyle = rgb;
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const t = Math.max(0, 1 - Math.abs(x - w / 2) / (w * 0.4)); // 0 at the edges, 1 in the middle
        if (t * t * strength > bayer(x, y)) ctx.fillRect(x, y, 1, 1);
      }
    }
    return `url(${c.toDataURL()})`;
  };
  const root = document.documentElement.style;
  root.setProperty('--dither-sweep', make('rgba(250,250,250,0.10)', 0.9));
  root.setProperty('--dither-sweep-ink', make('rgba(10,10,10,0.12)', 0.9));
}
