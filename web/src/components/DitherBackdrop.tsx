import { useEffect, useRef } from 'react';
import { bayer } from '../lib/dither';
import { thumbUrl } from '../lib/util';

/**
 * Full-screen backdrop for /player: the playing song's thumbnail as 1-bit
 * ordered dithering. A new song crossfades in; while idle a few dots blink.
 */
const CELL = 6; // CSS px per dot cell
const BG = '#0a0a0a'; // page ink
const DOT = 'rgb(250 250 250 / 0.12)'; // muted: the backdrop must never compete with the video
const FADE_MS = 1400;
const FPS = 24; // plenty for dots; keeps the big screen's CPU calm
const TWINKLE_RATE = 0.00035; // share of cells that start a blink each frame
const TWINKLE_MS = 900;

type Layer = { canvas: HTMLCanvasElement; lit: Uint8Array } | null;

export function DitherBackdrop({ videoId }: { videoId?: string | null }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const show = useRef<(img: HTMLImageElement | null) => void>(() => {});

  // the drawing engine: set up once
  useEffect(() => {
    const canvas = ref.current!;
    const ctx = canvas.getContext('2d')!;
    const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
    let dpr = 1, cellPx = 6, dotPx = 4, cols = 0, rows = 0;
    let img: HTMLImageElement | null = null;
    let prevImg: HTMLImageElement | null = null;
    let cur: Layer = null;
    let prev: Layer = null;
    let fadeStart = -Infinity;
    let tw: { i: number; t: number }[] = [];
    let last = 0;
    let raf = 0;

    function build(source: HTMLImageElement | null): Layer {
      if (!source || !cols || !rows) return null;
      // cover-fit the thumbnail onto the grid, one source pixel per cell
      const small = document.createElement('canvas');
      small.width = cols;
      small.height = rows;
      const s = small.getContext('2d', { willReadFrequently: true })!;
      const iw = source.naturalWidth, ih = source.naturalHeight;
      const ta = cols / rows;
      let sx = 0, sy = 0, sw = iw, sh = ih;
      if (iw / ih > ta) (sw = ih * ta), (sx = (iw - sw) / 2);
      else (sh = iw / ta), (sy = (ih - sh) / 2);
      s.imageSmoothingQuality = 'high';
      s.drawImage(source, sx, sy, sw, sh, 0, 0, cols, rows);
      let d: Uint8ClampedArray;
      try {
        d = s.getImageData(0, 0, cols, rows).data;
      } catch {
        return null; // picture not readable (CORS): no backdrop rather than a broken one
      }
      const lit = new Uint8Array(cols * rows);
      const layer = document.createElement('canvas');
      layer.width = canvas.width;
      layer.height = canvas.height;
      const l = layer.getContext('2d')!;
      l.fillStyle = DOT;
      for (let y = 0; y < rows; y++) {
        for (let x = 0; x < cols; x++) {
          const i = y * cols + x;
          let v = (0.2126 * d[i * 4] + 0.7152 * d[i * 4 + 1] + 0.0722 * d[i * 4 + 2]) / 255;
          v = Math.min(1, Math.max(0, (v - 0.5) * 1.35 + 0.5)) * 0.9; // a bit of contrast, a bit sparser
          if (v > bayer(x, y)) {
            lit[i] = 1;
            l.fillRect(x * cellPx, y * cellPx, dotPx, dotPx);
          }
        }
      }
      return { canvas: layer, lit };
    }

    function resize() {
      dpr = Math.min(2, window.devicePixelRatio || 1);
      cellPx = Math.round(CELL * dpr);
      dotPx = cellPx - Math.max(1, Math.round(1.5 * dpr));
      canvas.width = Math.round(innerWidth * dpr);
      canvas.height = Math.round(innerHeight * dpr);
      cols = Math.ceil(canvas.width / cellPx);
      rows = Math.ceil(canvas.height / cellPx);
      cur = build(img);
      prev = build(prevImg);
      tw = [];
    }

    show.current = (next) => {
      prevImg = img;
      prev = cur;
      img = next;
      cur = build(next);
      fadeStart = still ? -Infinity : performance.now();
    };

    function frame(t: number) {
      raf = requestAnimationFrame(frame);
      if (t - last < 1000 / FPS) return;
      last = t;
      ctx.globalAlpha = 1;
      ctx.fillStyle = BG;
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      const p = Math.min(1, (t - fadeStart) / FADE_MS);
      const e = p * p * (3 - 2 * p); // ease-in-out: it's a change on screen, not an entrance
      if (prev && p < 1) {
        ctx.globalAlpha = 1 - e;
        ctx.drawImage(prev.canvas, 0, 0);
      }
      if (cur) {
        ctx.globalAlpha = e;
        ctx.drawImage(cur.canvas, 0, 0);
      }
      if (still || !cur || p < 1) return;

      // idle: a few dots blink, lit ones go dark, dark ones light up
      const n = cols * rows;
      for (let k = Math.round(n * TWINKLE_RATE); k > 0; k--) tw.push({ i: (Math.random() * n) | 0, t });
      tw = tw.filter((d) => t - d.t < TWINKLE_MS);
      for (const d of tw) {
        const a = Math.sin((Math.PI * (t - d.t)) / TWINKLE_MS);
        const x = (d.i % cols) * cellPx, y = ((d.i / cols) | 0) * cellPx;
        ctx.globalAlpha = a;
        ctx.fillStyle = cur.lit[d.i] ? BG : DOT;
        ctx.fillRect(x, y, dotPx, dotPx);
      }
    }

    let resizeTimer = 0;
    const onResize = () => {
      clearTimeout(resizeTimer);
      resizeTimer = window.setTimeout(resize, 150);
    };
    resize();
    raf = requestAnimationFrame(frame);
    addEventListener('resize', onResize);
    return () => {
      cancelAnimationFrame(raf);
      removeEventListener('resize', onResize);
      clearTimeout(resizeTimer);
    };
  }, []);

  // a new song: load its picture, then crossfade to it (none = fade to empty)
  useEffect(() => {
    if (!videoId) return show.current(null);
    let live = true;
    const img = new Image();
    img.crossOrigin = 'anonymous'; // i.ytimg.com allows it; the canvas must read the pixels
    img.onload = () => live && show.current(img);
    img.onerror = () => live && show.current(null);
    img.src = thumbUrl(videoId);
    return () => {
      live = false;
    };
  }, [videoId]);

  return <canvas ref={ref} aria-hidden className="pointer-events-none fixed inset-0 -z-10 size-full" />;
}
