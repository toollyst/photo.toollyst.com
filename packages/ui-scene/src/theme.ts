import type { Rgb, ScenePalette } from './palette';

// The AI's colours in the theme now: the design tokens on <html>, read as
// numbers for the canvases. Read again when the theme changes: the class on
// <html> (light or dark, however the app sets it) or the system's scheme.

const HUES = ['--orb-1', '--orb-2', '--orb-3', '--orb-4'] as const;
const MARKS = ['--mark-1', '--mark-2', '--mark-3', '--mark-4'] as const;
/** What a missing token draws as: a quiet grey, never a guess at a colour. */
const GREY: Rgb = [128, 128, 128];

let current: ScenePalette | null = null;
let key = '';
let probe: CanvasRenderingContext2D | null = null;
const listeners = new Set<() => void>();
let watching = false;

/** Any CSS colour as sRGB numbers: painted on one pixel and read back. */
function colorOf(style: CSSStyleDeclaration, name: string): Rgb {
  const value = style.getPropertyValue(name).trim();
  if (!value) return GREY;
  probe ??= document
    .createElement('canvas')
    .getContext('2d', { willReadFrequently: true });
  if (!probe) return GREY;
  probe.clearRect(0, 0, 1, 1);
  probe.fillStyle = `rgb(${GREY.join(',')})`;
  probe.fillStyle = value;
  probe.fillRect(0, 0, 1, 1);
  const [r = 0, g = 0, b = 0] = probe.getImageData(0, 0, 1, 1).data;
  return [r, g, b];
}

function read(): ScenePalette {
  if (typeof document === 'undefined') {
    return {
      hues: [GREY, GREY, GREY, GREY],
      marks: [GREY, GREY, GREY, GREY],
      asleep: GREY,
      face: GREY,
      quiet: GREY,
      glow: true,
      water: 1,
    };
  }
  const style = getComputedStyle(document.documentElement);
  const strength = Number.parseFloat(
    style.getPropertyValue('--water-strength'),
  );
  const four = (names: readonly string[]) =>
    names.map((name) => colorOf(style, name)) as unknown as [
      Rgb,
      Rgb,
      Rgb,
      Rgb,
    ];
  return {
    hues: four(HUES),
    marks: four(MARKS),
    asleep: colorOf(style, '--orb-asleep'),
    face: colorOf(style, '--orb-face'),
    quiet: colorOf(style, '--water-quiet'),
    glow: style.getPropertyValue('--orb-blend').trim() !== 'source-over',
    water: Number.isFinite(strength) ? Math.max(0, Math.min(2, strength)) : 1,
  };
}

/** Reads the tokens again; tells the drawings when what they say changed. */
function refresh() {
  const next = read();
  const nextKey = JSON.stringify(next);
  if (nextKey === key) return;
  current = next;
  key = nextKey;
  for (const listener of listeners) listener();
}

function watch() {
  if (watching || typeof window === 'undefined') return;
  watching = true;
  // The editor writes the room it leaves in the page's style as well, and
  // reading the colors again works its whole style out: only another theme does.
  const themeOf = ({ className, dataset, style }: HTMLElement) =>
    [className, dataset.theme, style.colorScheme].join('|');
  let theme = themeOf(document.documentElement);
  new MutationObserver(() => {
    const now = themeOf(document.documentElement);
    if (now === theme) return;
    theme = now;
    refresh();
  }).observe(document.documentElement, {
    attributes: true,
    attributeFilter: ['class', 'style', 'data-theme'],
  });
  window
    .matchMedia?.('(prefers-color-scheme: dark)')
    .addEventListener('change', refresh);
}

/** The AI's colours in the theme now. */
export function scenePalette(): ScenePalette {
  watch();
  if (!current) {
    current = read();
    key = JSON.stringify(current);
  }
  return current;
}

/** Calls `listener` whenever the theme changes the AI's colours. */
export function onSceneTheme(listener: () => void): () => void {
  watch();
  listeners.add(listener);
  return () => listeners.delete(listener);
}
