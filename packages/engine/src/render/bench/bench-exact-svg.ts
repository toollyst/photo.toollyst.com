import { svgFilterFloats } from '../../filters/svg-filter';

/*
 * The SVG filter worked out on the CPU in floats (`filters/svg-filter.ts`,
 * the graph and each primitive as the 8-bit engine runs them, unrounded):
 * what the GPU's passes must give (`bench.ts`'s `exact-layers`), every
 * primitive at least once, in linear light and in sRGB. Not a discrete
 * transfer: a step a float's rounding may cross either way, a pixel a whole
 * step apart. Slow; for checks only.
 */

type Props = Record<string, unknown>;

/** `source` (straight RGBA floats) through the layer's filter, straight again. */
function svgFilter(
  props: Props,
  source: Float32Array,
  width: number,
  height: number,
  _other: unknown,
  scale: number,
): Float32Array {
  const data = new Float32Array(source.length);
  for (let i = 0; i < data.length; i += 4) {
    const a = source[i + 3];
    for (let c = 0; c < 3; c++) data[i + c] = source[i + c] * a;
    data[i + 3] = a;
  }
  const out =
    svgFilterFloats(data, width, height, String(props.filter), {
      scale: Number(props.unit) * scale,
      originX: Number(props.originX),
      originY: Number(props.originY),
    }) ?? data;
  const straight = new Float32Array(out.length);
  for (let i = 0; i < out.length; i += 4) {
    const a = out[i + 3];
    straight[i + 3] = a;
    if (a <= 0) continue;
    for (let c = 0; c < 3; c++) straight[i + c] = out[i + c] / a;
  }
  return straight;
}

/** Filters at 2 px a user unit, so their sizes are as an SVG file's. */
const small = (filter: string) => ({ filter, unit: 2, originX: 0, originY: 0 });

export const SVG_PICTURES: Record<
  string,
  { cases: Props[]; picture: typeof svgFilter }
> = {
  'svg-filter': {
    cases: [
      // The bench's: rippled by fractal noise, its origin far out.
      {},
      {
        filter:
          '<feTurbulence type="turbulence" baseFrequency="0.03 0.08" numOctaves="5" seed="9" result="t"/><feDisplacementMap in="SourceGraphic" in2="t" scale="20" xChannelSelector="A" yChannelSelector="B"/>',
      },
      small(
        '<feTurbulence type="fractalNoise" baseFrequency="0.04" numOctaves="3" stitchTiles="stitch"/>',
      ),
      small(
        '<feGaussianBlur stdDeviation="3 1" result="b"/><feOffset in="b" dx="4" dy="-3" result="o"/><feComposite in="SourceGraphic" in2="o" operator="arithmetic" k1="0.5" k2="0.7" k3="0.4" k4="0.05"/>',
      ),
      small(
        '<feFlood flood-color="#3070c0" flood-opacity="0.6" result="f"/><feBlend in="SourceGraphic" in2="f" mode="soft-light" result="s"/><feComposite in="s" in2="SourceAlpha" operator="atop"/>',
      ),
      small(
        '<feOffset dx="6" result="o"/><feMerge><feMergeNode in="o"/><feMergeNode in="SourceGraphic"/></feMerge><feColorMatrix type="hueRotate" values="70"/>',
      ),
      small(
        '<feColorMatrix values="0.9 0.2 0 0 0.05 0.1 0.8 0.1 0 0 0 0.3 0.6 0 0.1 0 0 0 1 0" result="m"/><feComponentTransfer in="m"><feFuncR type="table" tableValues="0 0.5 1 0.2"/><feFuncG type="linear" slope="-0.6" intercept="0.9"/><feFuncB type="gamma" amplitude="1.2" exponent="0.6" offset="0.05"/><feFuncA type="linear" slope="0.8" intercept="0.1"/></feComponentTransfer>',
      ),
      small(
        '<feMorphology operator="dilate" radius="3 1" result="d"/><feMorphology in="d" operator="erode" radius="1.5"/>',
      ),
      small(
        '<feConvolveMatrix order="3" kernelMatrix="0 -1 0 -1 5 -1 0 -1 0" result="c"/><feConvolveMatrix in="c" order="3 2" kernelMatrix="1 2 1 0 1 0" divisor="3" bias="0.1" edgeMode="wrap" preserveAlpha="true"/>',
      ),
      small(
        '<feColorMatrix type="luminanceToAlpha" result="h"/><feGaussianBlur in="h" stdDeviation="2" result="hb"/><feDiffuseLighting in="hb" surfaceScale="4" diffuseConstant="1.2" lighting-color="#ffe0c0"><feDistantLight azimuth="45" elevation="35"/></feDiffuseLighting>',
      ),
      small(
        '<feColorMatrix type="luminanceToAlpha" result="h"/><feSpecularLighting in="h" surfaceScale="3" specularConstant="0.9" specularExponent="12"><fePointLight x="120" y="60" z="80"/></feSpecularLighting><feComposite in2="SourceGraphic" operator="arithmetic" k2="1" k3="1"/>',
      ),
      small(
        '<feColorMatrix type="luminanceToAlpha" result="h"/><feDiffuseLighting in="h" surfaceScale="2"><feSpotLight x="60" y="30" z="90" pointsAtX="200" pointsAtY="120" pointsAtZ="0" specularExponent="3" limitingConeAngle="40"/></feDiffuseLighting>',
      ),
      small(
        '<filter color-interpolation-filters="sRGB"><feDropShadow dx="3" dy="4" stdDeviation="2.5" flood-color="#102030" flood-opacity="0.7" result="s"/><feColorMatrix in="s" type="saturate" values="1.8"/><feTile/></filter>',
      ),
    ],
    picture: svgFilter,
  },
};
