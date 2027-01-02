import {
  type Between,
  type ColorStop,
  colorAt,
  type FormValues,
  type GradientStop,
  gradientLine,
  gradientStops,
  lineToEdge,
} from '@photo/engine';
import { withinRange } from '../prop-range';
import {
  colorFromPsd,
  colorToPsd,
  type PsdGradient,
  type PsdInterpolation,
} from './psd';

/*
 * A Photoshop gradient and ours, both ways: its colors, how much of each
 * shows and how it goes from one to the next (Photoshop's interpolation
 * method and smoothness are our `Between`), and where it is laid over what
 * it fills (its angle, scale and offset are our middle, reach and ends).
 * Pure.
 */

const round = (n: number, places = 2) =>
  Math.round(n * 10 ** places) / 10 ** places;
const within = (n: number) => Math.min(1, Math.max(0, n));

/** Each of Photoshop's methods with no smoothness, and with all of it. */
const METHODS: Record<PsdInterpolation, readonly [Between, Between]> = {
  classic: ['plain', 'eased'],
  perceptual: ['even', 'even-eased'],
  linear: ['light', 'light-eased'],
  smooth: ['smooth', 'smooth'],
};

/** A gradient's colors as a layer keeps them: its ends, and the colors between. */
export type GradientColors = {
  from: string;
  to: string;
  stops: ColorStop[];
  between: Between;
};

/** A stop of one thing (a color, or how much shows), and where half way to it from the one before is (0–1). */
type Stop<T> = { at: number; half: number; value: T };

/** Where `at` falls: between which two of `stops`, and how far on by their midpoint. */
function betweenStops<T>(stops: readonly Stop<T>[], at: number) {
  const after = stops.findIndex((stop) => stop.at > at);
  if (after <= 0) {
    const only = after ? stops[stops.length - 1] : stops[0];
    return { from: only, to: only, share: 0 };
  }
  const [from, to] = [stops[after - 1], stops[after]];
  const share = (at - from.at) / (to.at - from.at);
  const half = Math.min(0.99, Math.max(0.01, to.half));
  return {
    from,
    to,
    share:
      share < half
        ? (share / half) * 0.5
        : 0.5 + ((share - half) / (1 - half)) * 0.5,
  };
}

const ordered = <T>(
  stops: readonly { location: number; midpoint: number }[] | undefined,
  value: (index: number) => T,
): Stop<T>[] =>
  (stops ?? [])
    .map((stop, i) => ({
      at: within(stop.location),
      half: stop.midpoint,
      value: value(i),
    }))
    .sort((a, b) => a.at - b.at);

const byte = (alpha: number) =>
  Math.round(within(alpha) * 255)
    .toString(16)
    .padStart(2, '0');
/** A color, and how much of it shows. */
const seen = (color: string, alpha: number) =>
  byte(alpha) === 'ff'
    ? color.slice(0, 7)
    : `${color.slice(0, 7)}${byte(alpha)}`;

/** So many colors between two are worked out where no way of mixing says what the file does. */
const STEPS = 16;

/**
 * A file's gradient as ours. The colors and how much shows are stops of
 * one list here: where the file's two lists don't meet, half way isn't in
 * the middle, or it is only partly smooth, the colors it goes through are
 * worked out and mixed plainly.
 */
export function gradientFromPsd(
  file: PsdGradient,
  method: PsdInterpolation = 'classic',
  reverse = false,
): GradientColors {
  const colors = ordered(file.colorStops, (i) =>
    colorFromPsd(file.colorStops?.[i].color),
  );
  const shows = ordered(
    file.opacityStops,
    (i) => file.opacityStops?.[i].opacity ?? 1,
  );
  if (!colors.length) {
    // A noise gradient: what it would run from and to.
    colors.push({ at: 0, half: 0.5, value: '#000000' });
    colors.push({ at: 1, half: 0.5, value: '#ffffff' });
  }
  if (!shows.length) shows.push({ at: 0, half: 0.5, value: 1 });
  const smoothness = within(file.smoothness ?? 1);
  const [flat, eased] = METHODS[method];
  const even =
    smoothness > 0.995 ? eased : smoothness < 0.005 ? flat : undefined;

  const places = (stops: readonly Stop<unknown>[]) =>
    stops.map(({ at }) => at).join();
  const changes = <T>(stops: readonly Stop<T>[]) =>
    stops.some(({ value }) => value !== stops[0].value);
  // A list that says one thing all along can take the other's places.
  const own: readonly Stop<unknown>[] =
    changes(colors) || !changes(shows) ? colors : shows;
  const meets =
    (own === shows || !changes(shows) || places(shows) === places(colors)) &&
    [colors, shows].every(
      (stops: readonly Stop<unknown>[]) =>
        !changes(stops) ||
        stops.every(({ half }, i) => !i || Math.abs(half - 0.5) < 0.005),
    );
  let stops: GradientStop[];
  let between: Between = 'plain';
  if (meets && even) {
    between = even;
    stops = own.map(({ at }, i) => ({
      at,
      color: seen(
        (own === colors ? colors[i] : colors[0]).value,
        (changes(shows) ? shows[i] : shows[0]).value,
      ),
    }));
  } else {
    const mixed = gradientStops(
      colors[0].value,
      colors.map(({ at, value }) => ({ at: at * 100, color: value })),
      colors[colors.length - 1].value,
      flat,
    );
    const ease = (t: number) =>
      method === 'smooth'
        ? t
        : t + (smoothness / 2) * (t * t * (3 - 2 * t) - t);
    // A hair before a place, where the color changes there at once.
    const at = (place: number, side = 0): GradientStop => {
      const on = within(place + side * 1e-6);
      const color = betweenStops(colors, on);
      const alpha = betweenStops(shows, on);
      return {
        at: place,
        color: seen(
          colorAt(
            mixed,
            color.from.at + (color.to.at - color.from.at) * ease(color.share),
          ),
          alpha.from.value +
            (alpha.to.value - alpha.from.value) * ease(alpha.share),
        ),
      };
    };
    const all = [...colors, ...shows].map((stop) => stop.at);
    const known = [...new Set([0, ...all, 1])].sort((a, b) => a - b);
    stops = known.flatMap((place, i) => {
      const next = known[i + 1];
      const here = [at(place, -1), at(place, 1)];
      return [
        ...(here[0].color === here[1].color ? [here[1]] : here),
        ...(next === undefined
          ? []
          : Array.from({ length: STEPS - 1 }, (_, k) =>
              at(place + ((next - place) * (k + 1)) / STEPS),
            )),
      ];
    });
  }
  if (reverse) {
    stops = stops.map((stop) => ({ ...stop, at: 1 - stop.at })).reverse();
  }
  const first = stops[0];
  const last = stops[stops.length - 1];
  return {
    from: first.color,
    to: last.color,
    stops: stops
      .filter((stop) => !(stop === first && !stop.at))
      .filter((stop) => !(stop === last && stop.at >= 1))
      .map(({ at, color }) => ({ at: round(at * 100), color })),
    between,
  };
}

/**
 * Our gradient (its colors 0–1 along it) as a file keeps it: a see-through
 * color is the opacity there, its color the nearest that shows.
 */
export function gradientToPsd(
  stops: readonly { at: number; color: string }[],
  between = 'plain',
) {
  const shows = (from: number, step: number) => {
    for (let i = from; i >= 0 && i < stops.length; i += step) {
      if (stops[i].color !== 'transparent') return stops[i].color;
    }
    return null;
  };
  const found = (
    Object.entries(METHODS) as [PsdInterpolation, readonly Between[]][]
  ).find(([, ways]) => ways.includes(between as Between));
  const [interpolationMethod, ways] = found ?? ['classic', METHODS.classic];
  return {
    interpolationMethod,
    gradient: {
      name: 'Custom',
      type: 'solid' as const,
      smoothness: ways[1] === between ? 1 : 0,
      colorStops: stops.map((stop, i) => ({
        color: colorToPsd(
          (stop.color !== 'transparent'
            ? stop.color
            : (shows(i, -1) ?? shows(i, 1) ?? '#000000')
          ).slice(0, 7),
        ),
        location: stop.at,
        midpoint: 0.5,
      })),
      opacityStops: stops.map(({ at, color }) => ({
        opacity:
          color === 'transparent'
            ? 0
            : color.length === 9
              ? Number.parseInt(color.slice(7), 16) / 255
              : 1,
        location: at,
        midpoint: 0.5,
      })),
    },
  };
}

/** Where a file lays a gradient over what it fills. */
export type PsdLay = {
  style?: string;
  /** Degrees, counterclockwise. */
  angle?: number;
  /** 1 as long as the box lets it be. */
  scale?: number;
  /** Its middle moved, in shares of the box. */
  offset?: { x: number; y: number };
};

type Box = { x: number; y: number; width: number; height: number };

/** Our fill styles by the file's. */
const STYLES: Record<string, string> = {
  linear: 'gradient',
  radial: 'radial',
  reflected: 'reflected',
  angle: 'angle',
  diamond: 'diamond',
};

/** Its middle nearer its end than this (px), Photoshop's whole pixels show in a gradient. */
const SHOWS_PIXELS = 256;
/** And nearer than this, that they turn it. */
const TURNED_BY_PIXELS = 8;

/**
 * Where a file's gradient runs over `box` (pixels), as the fill of a shape
 * or a path that fills `on` says it. Its line goes through the box's middle to where the
 * box ends. Photoshop puts its middle and ends on whole pixels and takes a
 * pixel's color at its corner, which shows in a small one (not with `wholePixels` off).
 */
export function layFromPsd(
  lay: PsdLay,
  box: Box,
  wholePixels = true,
  on: Box = box,
): FormValues {
  const style = STYLES[lay.style ?? 'linear'] ?? 'gradient';
  const asked = (-(lay.angle ?? 90) * Math.PI) / 180;
  const scale = lay.scale ?? 1;
  const long = lineToEdge(box.width, box.height, asked);
  const [dx, dy] = [Math.cos(asked) * long, Math.sin(asked) * long];
  const x = box.x + box.width * (0.5 + (lay.offset?.x ?? 0));
  const y = box.y + box.height * (0.5 + (lay.offset?.y ?? 0));
  let middle = { x, y };
  let from = { x: x - dx * scale, y: y - dy * scale };
  let to = { x: x + dx * scale, y: y + dy * scale };
  if (wholePixels && long * scale < SHOWS_PIXELS) {
    const whole = (px: number, py: number) => ({
      x: Math.floor(px + 1e-3),
      y: Math.floor(py + 1e-3),
    });
    const on = whole(x, y);
    const across = Math.trunc(dx * scale + Math.sign(dx) * 1e-3);
    const down = Math.trunc(dy * scale + Math.sign(dy) * 1e-3);
    const ends =
      scale === 1
        ? [whole(x - dx, y - dy), whole(x + dx, y + dy)]
        : [
            { x: on.x - across, y: on.y - down },
            { x: on.x + across, y: on.y + down },
          ];
    if (ends[1].x !== on.x || ends[1].y !== on.y) {
      const corner = (at: { x: number; y: number }) => ({
        x: at.x + 0.5,
        y: at.y + 0.5,
      });
      [middle, from, to] = [on, ...ends].map(corner);
    }
  }
  const radians =
    wholePixels && long * scale < TURNED_BY_PIXELS
      ? Math.atan2(to.y - middle.y, to.x - middle.x)
      : asked;
  const angle = ((((radians * 180) / Math.PI) % 360) + 360) % 360;
  if (style === 'gradient') {
    const line = gradientLine(on.width, on.height, angle);
    const reach = Math.hypot(line.x2, line.y2) || 1;
    const along = (at: { x: number; y: number }) =>
      (at.x - on.x - on.width / 2) * Math.cos(radians) +
      (at.y - on.y - on.height / 2) * Math.sin(radians);
    const share = (at: { x: number; y: number }) =>
      round((along(at) / reach + 1) * 50, 3);
    return {
      fillStyle: style,
      fillAngle: round(angle),
      fillFrom: withinRange('shape', 'fillFrom', share(from)),
      fillTo: withinRange('shape', 'fillTo', share(to)),
    };
  }
  const reach =
    Math.hypot(to.x - middle.x, to.y - middle.y) /
    (Math.max(on.width, on.height) / 2);
  const place = (key: string, at: number) =>
    withinRange('shape', key, round(at * 100, 3));
  return {
    fillStyle: style,
    fillAngle: round(angle),
    fillCenterX: place('fillCenterX', (middle.x - on.x) / on.width),
    fillCenterY: place('fillCenterY', (middle.y - on.y) / on.height),
    fillRadius: place('fillRadius', reach),
    ...(style === 'radial' && { fillRound: true }),
  };
}

/** The same back to the file, for a shape's or path's fill over a `width` × `height` box; null for one Photoshop can't lay. */
export function layToPsd(
  v: Record<string, unknown>,
  width: number,
  height: number,
): PsdLay | null {
  const style = Object.entries(STYLES).find(([, ours]) => ours === v.fillStyle);
  if (!style) return null;
  const num = (key: string, fallback: number) => Number(v[key] ?? fallback);
  const degrees = style[0] === 'radial' ? 0 : num('fillAngle', 90);
  const radians = (degrees * Math.PI) / 180;
  const edge = lineToEdge(width, height, radians);
  const angle = (360 - degrees) % 360;
  const lay = (x: number, y: number, long: number): PsdLay => ({
    style: style[0],
    angle,
    scale: round(long / edge, 4),
    offset: { x: round(x / width, 5), y: round(y / height, 5) },
  });
  if (style[0] === 'linear') {
    const { x1, y1, x2, y2 } = gradientLine(
      width,
      height,
      degrees,
      num('fillFrom', 0) / 100,
      num('fillTo', 100) / 100,
    );
    if (num('fillFrom', 0) >= num('fillTo', 100)) return null;
    return lay((x1 + x2) / 2, (y1 + y2) / 2, Math.hypot(x2 - x1, y2 - y1) / 2);
  }
  // Photoshop's radial is a circle, its first color in its middle.
  if (
    style[0] === 'radial' &&
    ((v.fillRound !== true && Math.abs(width - height) > 0.5) ||
      num('fillFocusX', 0) ||
      num('fillFocusY', 0))
  ) {
    return null;
  }
  return lay(
    (num('fillCenterX', 50) / 100 - 0.5) * width,
    (num('fillCenterY', 50) / 100 - 0.5) * height,
    (num('fillRadius', 100) / 100) * (Math.max(width, height) / 2),
  );
}
