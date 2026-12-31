import { FULL_RECT } from '../../core/place/geometry';
import { FULL_PLACEMENT } from '../../core/place/placement';
import { prop } from '../../schema';
import { defineLayer } from '../define';
import { STYLE_PROPS } from '../style';

/**
 * A layer as in Photoshop: a board the steps after it (in its group) draw
 * on, apart from the photo. The worker renders them onto a see-through
 * buffer, draws the layer's style from it (`render/style.ts`) and blends
 * the buffer onto what is below with this layer's opacity, blend mode and
 * mask. Drawing nothing itself, it holds those settings. Its placement
 * moves, scales, turns, slants or bends everything on it as one picture,
 * as Photoshop transforms a smart object: what is on it is drawn again at
 * full size, so nothing is lost. `source` is the part of it that goes into
 * that box (the smart object's own canvas): a label laid out flat in one
 * spot, then pinned to a box's face in perspective.
 */
export const board = defineLayer({
  kind: 'board',
  label: 'Layer',
  description:
    'A layer to put text, shapes, images and effects on. Its opacity, blend mode, mask and style (shadows, glows, stroke, color overlay) apply to everything on it, and its effects touch only its own content.',
  role: 'pixel',
  props: {
    placement: prop.transform({
      label: 'Transform',
      frame: true,
      source: 'source',
      hint: 'Moves, scales, turns, slants or bends everything on this layer as one picture, as a smart object. The whole picture when untouched.',
      default: FULL_PLACEMENT,
    }),
    source: prop.rect({
      label: 'Smart object area',
      free: 'anywhere',
      hint: 'The part of this layer that its transform moves into its box, as a smart object’s own canvas. The whole picture when untouched.',
      default: FULL_RECT,
    }),
    laid: prop.laid({
      label: 'On something in the photo',
      hint: 'The face its art lies on, and where on it. The Mockup tool sets it.',
      default: null,
      visible: (props) => !!props.laid,
    }),
    ...STYLE_PROPS,
  },
});
