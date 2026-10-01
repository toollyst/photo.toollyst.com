import { applyLut, decodeLut } from '../../core/lut';
import { createCanvas } from '../../render/canvas';
import type { LayerRenderer } from '../define';
import type { lut } from './spec';

// Decoding is quick, but a slider drag re-renders often with the same table.
const decoded = new Map<string, Uint8Array>();

function tableOf(data: string) {
  const known = decoded.get(data);
  if (known) return known;
  const bytes = decodeLut(data);
  if (!bytes) return null;
  if (decoded.size >= 4) decoded.delete(decoded.keys().next().value ?? '');
  decoded.set(data, bytes);
  return bytes;
}

export const renderLut: LayerRenderer<typeof lut.props> = (input, props) => {
  const [canvas, context] = createCanvas(input.width, input.height);
  context.drawImage(input, 0, 0);
  const table = props.lut.data ? tableOf(props.lut.data) : null;
  if (!table) return canvas;
  const image = context.getImageData(0, 0, canvas.width, canvas.height);
  applyLut(image.data, table);
  context.putImageData(image, 0, 0);
  return canvas;
};
