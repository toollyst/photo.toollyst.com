import { rgbOfHex } from '../../core/color/color-space';
import { type ExtrudeSettings, extrude } from '../../filters/extrude';
import {
  type DiffuseMode,
  diffuse,
  emboss,
  findEdges,
  oilPaint,
  solarize,
  type TileFill,
  tiles,
  traceContour,
  type WindMethod,
  wind,
} from '../../filters/stylize';
import { withPixels } from '../../render/canvas';
import type { LayerRenderer } from '../define';
import type { stylize } from './spec';

export const renderStylize: LayerRenderer<typeof stylize.props> = (
  input,
  props,
  { scale },
) =>
  withPixels(input, (data, width, height) => {
    const picture = { data: Uint8ClampedArray.from(data), width, height };
    switch (props.method) {
      case 'edges':
        return data.set(findEdges(picture));
      case 'solarize':
        return data.set(solarize(picture));
      case 'oil':
        return data.set(oilPaint(picture, props.brush * scale));
      case 'diffuse':
        return data.set(
          diffuse(
            picture,
            props.diffuse as DiffuseMode,
            Math.max(1, scale * 2),
          ),
        );
      case 'wind':
        return data.set(
          wind(
            picture,
            props.wind as WindMethod,
            props.from === 'left' ? 'left' : 'right',
            Math.min(width, height) * 0.02,
          ),
        );
      case 'tiles':
        return data.set(
          tiles(
            picture,
            props.tiles,
            props.offset,
            props.gaps as TileFill,
            rgbOfHex(props.background),
          ),
        );
      case 'extrude':
        return data.set(
          extrude(picture, {
            type: props.extrude as ExtrudeSettings['type'],
            size: props.blockSize * scale,
            depth: props.depth * scale,
            depthBy: props.depthBy as ExtrudeSettings['depthBy'],
            solid: props.solid,
            maskIncomplete: props.maskIncomplete,
          }),
        );
      case 'contour':
        return data.set(
          traceContour(
            picture,
            props.level,
            props.edge === 'upper' ? 'upper' : 'lower',
          ),
        );
      default:
        return data.set(
          emboss(picture, props.angle, props.height * scale, props.amount),
        );
    }
  });
