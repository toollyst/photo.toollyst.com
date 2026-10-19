import { boardBar } from '../../../features/board-bar';
import { effectBar } from '../../../features/effect-bar';
import { paintBar } from '../../../features/paint-bar';
import { photoBar } from '../../../features/photo-bar';
import { shapeBar } from '../../../features/shape-bar';
import { textBar } from '../../../features/text-bar';
import {
  type LayerBarDefinition,
  layerBars,
  registerLayerBars,
} from '../../../shared/lib/layer-bars';

/**
 * The Beginner editor's bars, the first that takes the selection shown: the
 * photo's, text, shapes, paint and a layer, then any other layer. A distribution
 * that adds its own registers them with these (`registerLayerBars`).
 */
export const BEGINNER_BARS: readonly LayerBarDefinition[] = [
  photoBar,
  textBar,
  shapeBar,
  paintBar,
  boardBar,
  effectBar,
];

// These bars, unless the distribution registered its own first; one that
// registers later (with these or not) replaces them.
if (!layerBars().length) registerLayerBars([...BEGINNER_BARS]);
