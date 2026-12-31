import { FULL_PLACEMENT } from '../../core/place/placement';
import { prop } from '../../schema';
import { defineLayer } from '../define';
import { symbolsVector } from './vector';

/**
 * Illustrator's symbol set: copies of one layer (the symbol: a hidden layer
 * usually, by id), each its own place, size, turn, see-through and tint,
 * sprayed and pushed about by the Symbol Sprayer and the symbolism tools
 * (doc's `sprayLayerSymbols`, `applySymbolism`). Change the symbol and every
 * copy changes, as an instance does. Its box moves, scales and turns them
 * all. Vectors when the symbol is shapes and paths.
 */
export const symbols = defineLayer({
  kind: 'symbols',
  label: 'Symbol set',
  description:
    'Copies of another layer (the symbol), each placed, sized, turned, faded and tinted on its own, as Illustrator’s symbol sets: change the symbol and every copy changes.',
  role: 'pixel',
  content: true,
  overlay: true,
  vector: symbolsVector,
  props: {
    // Drawn as a scatter brush draws its artwork: by the same lookup.
    brushType: prop.select({
      label: 'Draws',
      default: 'scatter',
      options: [{ value: 'scatter', label: 'Copies' }],
      visible: () => false,
    }),
    brushArt: prop.text({
      label: 'Symbol',
      hint: 'The stepId or layer id of the layer it copies, usually a hidden one.',
      default: '',
      maxLength: 64,
      visible: () => false,
    }),
    instances: prop.symbols({
      label: 'Copies',
      hint: 'Each copy: its middle (x, y: 0–1 of the box), size (% of the box’s shorter side), rotation (degrees), opacity (0–100), and a tint with its amount.',
      default: [],
    }),
    placement: prop.transform({
      label: 'Placement',
      hint: 'The set’s box: the whole picture by default. Moving or scaling it moves and scales every copy.',
      default: FULL_PLACEMENT,
    }),
  },
});
