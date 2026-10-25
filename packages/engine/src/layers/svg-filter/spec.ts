import { prop } from '../../schema';
import { defineLayer } from '../define';

/** Illustrator's AI_Turbulence: the edges rippled by fractal noise. */
export const DEFAULT_SVG_FILTER =
  '<filter>\n  <feTurbulence type="fractalNoise" baseFrequency="0.05" numOctaves="2" result="noise"/>\n  <feDisplacementMap in="SourceGraphic" in2="noise" scale="12" xChannelSelector="R" yChannelSelector="G"/>\n</filter>';

/**
 * An SVG filter on what is under it (on a layer, that layer's content):
 * Illustrator's Effect › SVG Filters, and an SVG file's filters that no
 * other layer says. Its lengths are the filter's user units, `unit`
 * pixels each.
 */
export const svgFilter = defineLayer({
  kind: 'svg-filter',
  label: 'SVG filter',
  description:
    'An SVG filter on what is below, or on the layer it is on: blur, offset, flood, composite, blend, merge, color matrix, transfer, morphology, convolution, turbulence, displacement, lighting and drop shadow, as Illustrator’s SVG Filters.',
  role: 'pixel',
  props: {
    filter: prop.text({
      label: 'Filter',
      hint: 'SVG filter markup: a <filter> with its primitives (feGaussianBlur, feTurbulence, feDisplacementMap, feDiffuseLighting …), or the primitives alone.',
      default: DEFAULT_SVG_FILTER,
      multiline: true,
      maxLength: Number.POSITIVE_INFINITY,
    }),
    unit: prop.number({
      label: 'Unit',
      hint: 'Pixels of the photo in one of the filter’s units: its blur, offsets, frequencies and lights grow with it.',
      default: 1,
      min: 0.01,
      max: 100,
      step: 0.01,
      unit: 'px',
    }),
    originX: prop.number({
      label: 'Origin X',
      hint: 'The filter’s user space at the photo’s left edge, in its units: where its lights and noise are.',
      default: 0,
      min: -100000,
      max: 100000,
      step: 1,
    }),
    originY: prop.number({
      label: 'Origin Y',
      hint: 'The filter’s user space at the photo’s top edge, in its units.',
      default: 0,
      min: -100000,
      max: 100000,
      step: 1,
    }),
  },
});
