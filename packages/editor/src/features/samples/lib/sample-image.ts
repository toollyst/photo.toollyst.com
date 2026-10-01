import { canvasToBlob } from '../../../shared/lib/image';

/*
 * The sample photo is drawn in code, so it ships with no image file and is
 * never stored: a sunset over mountains and a lake, with fine grain so
 * sharpening and grain presets have detail to work on.
 */

export const SAMPLE_WIDTH = 1440;
export const SAMPLE_HEIGHT = 1080;

/** Same numbers on every visit, so the sample always looks the same. */
function seeded(seed: number) {
  let state = seed;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** A mountain ridge by midpoint displacement, as points across the width. */
function ridge(random: () => number, base: number, rough: number) {
  const count = 129;
  const points = new Array<number>(count).fill(base);
  let step = count - 1;
  let spread = rough;
  points[0] = base + (random() - 0.5) * rough;
  points[count - 1] = base + (random() - 0.5) * rough;
  while (step > 1) {
    const half = step / 2;
    for (let i = half; i < count; i += step) {
      points[i] =
        (points[i - half] + points[i + half]) / 2 + (random() - 0.5) * spread;
    }
    step = half;
    spread *= 0.55;
  }
  return points;
}

function drawScene(context: CanvasRenderingContext2D) {
  const w = SAMPLE_WIDTH;
  const h = SAMPLE_HEIGHT;
  const horizon = h * 0.64;
  const random = seeded(7);

  const sky = context.createLinearGradient(0, 0, 0, horizon);
  sky.addColorStop(0, '#1f2d5c');
  sky.addColorStop(0.45, '#7a4f8c');
  sky.addColorStop(0.78, '#e8768a');
  sky.addColorStop(1, '#fbbf73');
  context.fillStyle = sky;
  context.fillRect(0, 0, w, horizon);

  const sunX = w * 0.62;
  const sunY = horizon - h * 0.1;
  const glow = context.createRadialGradient(
    sunX,
    sunY,
    0,
    sunX,
    sunY,
    h * 0.45,
  );
  glow.addColorStop(0, 'rgba(255, 236, 170, 0.9)');
  glow.addColorStop(0.2, 'rgba(255, 190, 120, 0.45)');
  glow.addColorStop(1, 'rgba(255, 150, 120, 0)');
  context.fillStyle = glow;
  context.fillRect(0, 0, w, horizon);
  context.fillStyle = '#fff1c4';
  context.beginPath();
  context.arc(sunX, sunY, h * 0.055, 0, Math.PI * 2);
  context.fill();

  for (let i = 0; i < 9; i++) {
    const x = random() * w;
    const y = h * (0.08 + random() * 0.32);
    context.fillStyle = `rgba(255, 214, 220, ${0.12 + random() * 0.16})`;
    context.beginPath();
    context.ellipse(
      x,
      y,
      w * (0.08 + random() * 0.12),
      h * 0.018,
      0,
      0,
      Math.PI * 2,
    );
    context.fill();
  }

  const layers = [
    { base: 0.5, rough: 0.22, color: '#8a5d8f' },
    { base: 0.56, rough: 0.16, color: '#553f74' },
    { base: 0.62, rough: 0.1, color: '#2e2750' },
  ];
  for (const layer of layers) {
    const points = ridge(random, h * layer.base, h * layer.rough);
    context.fillStyle = layer.color;
    context.beginPath();
    context.moveTo(0, horizon);
    points.forEach((y, i) => {
      context.lineTo((i / (points.length - 1)) * w, Math.min(y, horizon));
    });
    context.lineTo(w, horizon);
    context.closePath();
    context.fill();
  }

  // The lake mirrors the sky and mountains, darker and broken by ripples.
  const lakeBottom = h * 0.86;
  context.save();
  context.translate(0, horizon * 2);
  context.scale(1, -1);
  context.globalAlpha = 0.75;
  context.drawImage(context.canvas, 0, 0, w, horizon, 0, 0, w, horizon);
  context.restore();
  const water = context.createLinearGradient(0, horizon, 0, lakeBottom);
  water.addColorStop(0, 'rgba(20, 24, 60, 0.15)');
  water.addColorStop(1, 'rgba(12, 14, 40, 0.7)');
  context.fillStyle = water;
  context.fillRect(0, horizon, w, lakeBottom - horizon);
  for (let i = 0; i < 70; i++) {
    const y = horizon + random() ** 1.6 * (lakeBottom - horizon);
    const x = random() * w;
    context.fillStyle = `rgba(255, 220, 180, ${0.08 + random() * 0.2})`;
    context.fillRect(x, y, w * (0.02 + random() * 0.08), 1.5);
  }

  // Shore and pines in front.
  const shore = ridge(random, h * 0.9, h * 0.06);
  context.fillStyle = '#141327';
  context.beginPath();
  context.moveTo(0, h);
  shore.forEach((y, i) => {
    context.lineTo((i / (shore.length - 1)) * w, y);
  });
  context.lineTo(w, h);
  context.closePath();
  context.fill();
  for (let i = 0; i < 14; i++) {
    const x = (i < 7 ? random() * 0.3 : 0.72 + random() * 0.28) * w;
    const height = h * (0.1 + random() * 0.16);
    const base = h * 0.9 + random() * h * 0.04;
    const width = height * 0.32;
    context.beginPath();
    context.moveTo(x, base - height);
    context.lineTo(x + width / 2, base);
    context.lineTo(x - width / 2, base);
    context.closePath();
    context.fill();
  }

  // Fine grain, like a real camera file.
  const image = context.getImageData(0, 0, w, h);
  const { data } = image;
  for (let i = 0; i < data.length; i += 4) {
    const noise = (random() - 0.5) * 10;
    data[i] += noise;
    data[i + 1] += noise;
    data[i + 2] += noise;
  }
  context.putImageData(image, 0, 0);
}

let sample: Promise<Blob> | null = null;

/** The sample photo as a JPEG. Drawn once per page load. */
export function sampleImage(): Promise<Blob> {
  sample ??= (async () => {
    const canvas = document.createElement('canvas');
    canvas.width = SAMPLE_WIDTH;
    canvas.height = SAMPLE_HEIGHT;
    const context = canvas.getContext('2d', { willReadFrequently: true });
    if (!context) throw new Error('Canvas is not available');
    drawScene(context);
    return canvasToBlob(canvas, 'image/jpeg', 0.9);
  })().catch((error: unknown) => {
    sample = null;
    throw error;
  });
  return sample;
}
