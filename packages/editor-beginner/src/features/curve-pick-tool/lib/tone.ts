import { tablesBefore } from '@photo/editor';
import { type CurveChannel, lumaOf } from '@photo/engine';

import type { Rgb } from '../../../shared/lib/mean-color';
import {
  type CurveValues,
  rangesTable,
} from '../../../shared/model/stage/curve-view';

/**
 * Where a color of the picture that comes into the curve stands on a
 * channel's points, 0–1: its own level there, or for all of them how bright
 * it is, as the histogram has it; each after what the engine does to it
 * before those points, so the place pressed is the one that moves.
 */
export function toneOn(
  values: CurveValues,
  channel: CurveChannel,
  [red, green, blue]: Rgb,
): number {
  const tables = tablesBefore(
    values.curve,
    channel,
    rangesTable(values),
    values.free,
  );
  const colors = {
    red: tables.red[red],
    green: tables.green[green],
    blue: tables.blue[blue],
  };
  return (
    (channel === 'rgb'
      ? lumaOf(colors.red, colors.green, colors.blue)
      : colors[channel]) / 255
  );
}
