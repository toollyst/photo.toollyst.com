import {
  BRUSH_BLENDS,
  type Brush,
  type BrushBlend,
  clamp,
  DUAL_BLENDS,
  type DualBlend,
  normalizeBrush,
  TEXTURE_MODES,
  type TextureMode,
  TIP_MOST,
  type Tip,
} from '@photo/engine';

/*
 * Brushes of a Photoshop file (.abr) as ours: their tips, how they vary,
 * scatter and take a texture, a second tip, color and paint, in Photoshop's
 * own percents. The newer files are read by ag-psd (`AbrFile`); the oldest
 * (before Photoshop 7), and the tips of one it can't read, here. What of a
 * brush has no counterpart is said by name (`left`). Pure.
 */

/** A brush of a file, with the pictures it is made of still its own. */
export type BrushGiven = {
  name: string;
  /** How wide it is made for, in pixels of a picture. */
  size: number;
  /** All but its pictures. */
  brush: Brush;
  tip?: Tip;
  dualTip?: Tip;
  /** Its texture, and how wide one of it is in pixels of a picture. */
  grain?: { picture: Tip; wide: number };
  /** What of it couldn't be brought, by name. */
  left: readonly AbrLeft[];
};

/** What a brush of Photoshop's may have that ours do not. */
export type AbrLeft = 'bristles' | 'texture' | 'smudge' | 'count' | 'control';

type Dynamics = { control: string; steps: number; jitter: number };
type Shape = {
  type: string;
  size: number;
  angle: number;
  roundness?: number;
  hardness?: number;
  spacingOn: boolean;
  spacing: number;
  flipX: boolean;
  flipY: boolean;
  sampledData?: string;
};
/** What of ag-psd's brushes is read. */
export type AbrFile = {
  brushes: {
    name: string;
    shape: Shape;
    shapeDynamics?: {
      sizeDynamics: Dynamics;
      minimumDiameter: number;
      tiltScale: number;
      angleDynamics: Dynamics;
      roundnessDynamics: Dynamics;
      flipX: boolean;
      flipY: boolean;
    };
    scatter?: {
      bothAxes: boolean;
      scatterDynamics: Dynamics;
      countDynamics: Dynamics;
      count: number;
    };
    texture?: {
      id: string;
      invert: boolean;
      scale: number;
      brightness: number;
      contrast: number;
      blendMode: string;
      depth: number;
      depthMinimum: number;
      depthDynamics: Dynamics;
      textureEachTip: boolean;
    };
    dualBrush?: {
      shape: Shape;
      blendMode: string;
      useScatter: boolean;
      spacing: number;
      count: number;
      scatterDynamics: Dynamics;
    };
    colorDynamics?: {
      foregroundBackground: Dynamics;
      hue: number;
      saturation: number;
      brightness: number;
      purity: number;
    };
    transfer?: { flowDynamics: Dynamics; opacityDynamics: Dynamics };
    noise: boolean;
    wetEdges: boolean;
    toolOptions?: {
      type: string;
      flow: number;
      opacity: number;
      mode: string;
      wetness?: number;
      dryness?: number;
      mix?: number;
      autoClean?: boolean;
      sampleAllLayers?: boolean;
    };
  }[];
  samples: {
    id: string;
    bounds: { w: number; h: number };
    alpha: Uint8Array;
  }[];
  patterns: {
    id: string;
    bounds: { w: number; h: number };
    data: Uint8Array;
  }[];
};

const percent = (share: number) => Math.round(share * 10_000) / 100;
const PRESSURE = 'pen pressure';
const TILT = 'pen tilt';

/** A picture's lightness as a texture has it, clear as white. */
function grainOf({ bounds, data }: AbrFile['patterns'][number]): Tip {
  const { w: width, h: height } = bounds;
  const out = new Uint8Array(width * height);
  for (let i = 0; i < out.length; i++) {
    const [r, g, b, a] = data.subarray(i * 4, i * 4 + 4);
    const light = 0.299 * r + 0.587 * g + 0.114 * b;
    out[i] = Math.round(255 + ((light - 255) * a) / 255);
  }
  return { width, height, data: out };
}

/** No larger than a brush gets. */
const isSized = ({ width, height }: Tip) =>
  width > 0 && height > 0 && Math.max(width, height) <= TIP_MOST;

/** What a file's brushes are, as ours. */
export function brushesOfAbr(file: AbrFile): BrushGiven[] {
  const tips = new Map(
    file.samples.map(({ id, bounds, alpha }) => [
      id,
      { width: bounds.w, height: bounds.h, data: alpha } satisfies Tip,
    ]),
  );
  const grains = new Map(file.patterns.map((each) => [each.id, each]));
  /** The tip of a shape, when it is a picture that is there. */
  const tipOf = ({ sampledData }: Shape) => {
    const tip = sampledData === undefined ? undefined : tips.get(sampledData);
    return tip && isSized(tip) ? tip : undefined;
  };
  return file.brushes.map((given, index) => {
    const left = new Set<AbrLeft>();
    const { shape, shapeDynamics, scatter, texture, dualBrush } = given;
    const { colorDynamics, transfer, toolOptions } = given;
    const made: Record<string, unknown> = {
      hardness: percent(shape.hardness ?? 1),
      roundness: percent(shape.roundness ?? 1),
      // Photoshop's go the other way round.
      angle: -shape.angle,
      spacing: shape.spacingOn ? clamp(percent(shape.spacing), 1, 1000) : 25,
      flipX: shape.flipX,
      flipY: shape.flipY,
      noise: given.noise,
      wetEdges: given.wetEdges,
    };
    const tip = tipOf(shape);
    if (shape.type === 'tips' || shape.type === 'dynamic') left.add('bristles');
    /** What a pen or the way it goes says of a value, where ours knows it. */
    const by = ({ control }: Dynamics, known: Record<string, () => void>) => {
      if (known[control]) known[control]();
      else if (control && control !== 'off') left.add('control');
    };
    if (shapeDynamics) {
      const { sizeDynamics, angleDynamics, roundnessDynamics } = shapeDynamics;
      made.sizeJitter = percent(sizeDynamics.jitter);
      made.minSize = percent(shapeDynamics.minimumDiameter);
      made.angleJitter = percent(angleDynamics.jitter);
      made.roundnessJitter = percent(roundnessDynamics.jitter);
      made.flipXJitter = shapeDynamics.flipX;
      made.flipYJitter = shapeDynamics.flipY;
      by(sizeDynamics, {
        [PRESSURE]: () => {
          made.pressureSize = true;
        },
        fade: () => {
          made.fade = sizeDynamics.steps;
        },
        [TILT]: () => {
          made.tilt = clamp(percent(shapeDynamics.tiltScale) / 2, 1, 100);
        },
      });
      const along = () => {
        made.follow = true;
      };
      by(angleDynamics, {
        direction: along,
        'initial direction': along,
        // Turned the way it leans, no longer for it.
        [TILT]: () => {
          made.tilt ??= 1;
        },
      });
      by(roundnessDynamics, { [TILT]: () => {}, [PRESSURE]: () => {} });
    }
    if (scatter) {
      made.scatter = percent(scatter.scatterDynamics.jitter);
      made.scatterBoth = scatter.bothAxes;
      made.count = scatter.count;
      if (scatter.countDynamics.jitter > 0) left.add('count');
    }
    const grain = texture && grains.get(texture.id);
    if (texture && !grain) left.add('texture');
    if (texture && grain) {
      const mode = texture.blendMode.replaceAll(' ', '-');
      Object.assign(made, {
        textureDepth: percent(texture.depth),
        textureMinDepth: percent(texture.depthMinimum),
        textureDepthJitter: percent(texture.depthDynamics.jitter),
        textureInvert: texture.invert,
        textureBrightness: texture.brightness,
        textureContrast: texture.contrast,
        textureEachTip: texture.textureEachTip,
        ...(TEXTURE_MODES.includes(mode as TextureMode)
          ? { textureMode: mode }
          : {}),
      });
    }
    const dualTip = dualBrush && tipOf(dualBrush.shape);
    if (dualBrush) {
      const blend = dualBrush.blendMode.replaceAll(' ', '-');
      Object.assign(made, {
        dual: true,
        dualSize: percent(dualBrush.shape.size / Math.max(1, shape.size)),
        dualSpacing: percent(dualBrush.spacing),
        dualCount: dualBrush.count,
        ...(dualBrush.useScatter
          ? { dualScatter: percent(dualBrush.scatterDynamics.jitter) }
          : {}),
        ...(DUAL_BLENDS.includes(blend as DualBlend)
          ? { dualBlend: blend }
          : {}),
      });
    }
    if (colorDynamics) {
      Object.assign(made, {
        colorJitter: percent(colorDynamics.foregroundBackground.jitter),
        hueJitter: percent(colorDynamics.hue),
        saturationJitter: percent(colorDynamics.saturation),
        brightnessJitter: percent(colorDynamics.brightness),
        purity: percent(colorDynamics.purity),
      });
    }
    if (transfer) {
      made.opacityJitter = percent(transfer.opacityDynamics.jitter);
      made.flowJitter = percent(transfer.flowDynamics.jitter);
      const pressed = {
        [PRESSURE]: () => {
          made.pressureOpacity = true;
        },
      };
      by(transfer.opacityDynamics, pressed);
      by(transfer.flowDynamics, pressed);
    }
    if (toolOptions) {
      made.flow = toolOptions.flow;
      made.opacity = toolOptions.opacity;
      if (BRUSH_BLENDS.includes(toolOptions.mode as BrushBlend)) {
        made.blend = toolOptions.mode;
      }
      if (toolOptions.type === 'mixer brush') {
        Object.assign(made, {
          mixer: true,
          wet: toolOptions.wetness,
          load: toolOptions.dryness,
          mix: toolOptions.mix,
          dirty: toolOptions.autoClean === false,
          sampleAll: toolOptions.sampleAllLayers,
        });
      } else if (toolOptions.type === 'smudge brush') left.add('smudge');
    }
    return {
      name: given.name.trim() || `Brush ${index + 1}`,
      size: Math.max(1, Math.round(shape.size)),
      brush: withoutUsual(normalizeBrush(made) ?? {}),
      ...(tip ? { tip } : {}),
      ...(dualTip ? { dualTip } : {}),
      ...(texture && grain
        ? {
            grain: {
              picture: grainOf(grain),
              wide: Math.max(1, grain.bounds.w * texture.scale),
            },
          }
        : {}),
      left: [...left],
    };
  });
}

/** What a brush is when nothing is said of it: left out, it says less. */
const USUAL: Partial<Record<keyof Brush, unknown>> = {
  hardness: 100,
  roundness: 100,
  angle: 0,
  opacity: 100,
  flow: 100,
  count: 1,
  textureBrightness: 0,
  textureContrast: 0,
};

const withoutUsual = (brush: Brush): Brush =>
  Object.fromEntries(
    Object.entries(brush).filter(
      ([key, value]) =>
        value !== (USUAL[key as keyof Brush] ?? undefined) &&
        !(
          value === 0 &&
          /Jitter$|^scatter$|^fade$|^minSize$|^purity$|MinDepth$/.test(key)
        ),
    ),
  );

/** Reads a file's numbers, the highest byte first, from where it is on. */
class Reader {
  at = 0;
  private readonly view: DataView;

  constructor(readonly bytes: Uint8Array) {
    this.view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  }

  int16() {
    this.at += 2;
    return this.view.getInt16(this.at - 2);
  }

  int32() {
    this.at += 4;
    return this.view.getInt32(this.at - 4);
  }

  byte() {
    this.at += 1;
    return this.view.getUint8(this.at - 1);
  }

  text(length: number) {
    this.at += length;
    return String.fromCharCode(
      ...this.bytes.subarray(this.at - length, this.at),
    );
  }

  /** A picture's gray, a byte a pixel: as it is, or its rows packed. */
  gray(width: number, height: number, depth: number, packed: boolean) {
    const deep = depth === 16 ? 2 : 1;
    const long = width * deep;
    const rows = new Uint8Array(long * height);
    if (packed) {
      // How long each row is, then the rows.
      this.at += 2 * height;
      for (let y = 0; y < height; y++) this.row(rows, y * long, long);
    } else {
      rows.set(this.bytes.subarray(this.at, this.at + rows.length));
      this.at += rows.length;
    }
    return deep === 1 ? rows : rows.filter((_, i) => i % 2 === 0);
  }

  /** One row of PackBits. */
  private row(out: Uint8Array, from: number, long: number) {
    let at = from;
    const end = from + long;
    while (at < end) {
      const n = this.byte();
      if (n < 128) {
        const some = Math.min(n + 1, end - at);
        out.set(this.bytes.subarray(this.at, this.at + some), at);
        this.at += n + 1;
        at += some;
      } else if (n > 128) {
        const some = Math.min(257 - n, end - at);
        out.fill(this.byte(), at, at + some);
        at += some;
      }
    }
  }
}

/** A tip of a file and how wide it is. */
function sampledTip(reader: Reader): Tip | null {
  const top = reader.int32();
  const left = reader.int32();
  const height = reader.int32() - top;
  const width = reader.int32() - left;
  const depth = reader.int16();
  const packed = reader.byte() === 1;
  const tip = { width, height, data: new Uint8Array() };
  if (!isSized(tip) || (depth !== 8 && depth !== 16)) return null;
  return { ...tip, data: reader.gray(width, height, depth, packed) };
}

/** The brushes of the oldest files, round tips and pictures; null for one that isn't. */
export function oldAbr(bytes: Uint8Array): BrushGiven[] | null {
  const reader = new Reader(bytes);
  const version = reader.int16();
  if (version !== 1 && version !== 2) return null;
  const count = reader.int16();
  const out: BrushGiven[] = [];
  for (let i = 0; i < count && reader.at + 6 <= bytes.length; i++) {
    const kind = reader.int16();
    const next = reader.int32() + reader.at;
    reader.at += 4;
    const spacing = clamp(reader.int16(), 1, 1000);
    const name = `Brush ${out.length + 1}`;
    if (kind === 1) {
      const size = Math.max(1, reader.int16());
      const brush = {
        spacing,
        roundness: reader.int16(),
        angle: -reader.int16(),
        hardness: reader.int16(),
      };
      out.push({
        name,
        size,
        brush: withoutUsual(normalizeBrush(brush) ?? {}),
        left: [],
      });
    } else if (kind === 2) {
      let own = '';
      if (version === 2) {
        const length = reader.int32();
        const text = reader.text(length * 2);
        for (let k = 1; k < text.length; k += 2) {
          own += String.fromCharCode(
            text.charCodeAt(k - 1) * 256 + text.charCodeAt(k),
          );
        }
      }
      // Whether it is smoothed, and its box again in smaller numbers.
      reader.at += 1 + 8;
      const tip = sampledTip(reader);
      if (tip) {
        out.push({
          name: own.replaceAll('\0', '').trim() || name,
          size: Math.max(tip.width, tip.height),
          brush: { spacing },
          tip,
          left: [],
        });
      }
    }
    reader.at = next;
  }
  return out;
}

/** The pictures alone of a newer file whose brushes can't be told: each a brush. */
export function tipsOfAbr(bytes: Uint8Array): BrushGiven[] {
  const reader = new Reader(bytes);
  reader.at = 2;
  const minor = reader.int16();
  const out: BrushGiven[] = [];
  while (reader.at + 12 <= bytes.length) {
    if (reader.text(4) !== '8BIM') break;
    const kind = reader.text(4);
    const end = reader.int32() + reader.at;
    while (kind === 'samp' && reader.at + 4 < end) {
      const long = Math.ceil(reader.int32() / 4) * 4;
      const next = reader.at + long;
      reader.at += 1 + reader.bytes[reader.at];
      reader.at += minor === 1 ? 10 : 264;
      const tip = sampledTip(reader);
      if (tip) {
        out.push({
          name: `Brush ${out.length + 1}`,
          size: Math.max(tip.width, tip.height),
          brush: { spacing: 25 },
          tip,
          left: [],
        });
      }
      reader.at = next;
    }
    reader.at = end;
  }
  return out;
}
