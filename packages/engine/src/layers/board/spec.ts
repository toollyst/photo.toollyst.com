import { defineLayer } from '../define';
import { STYLE_PROPS } from '../style';

/**
 * A layer as in Photoshop: a board the steps after it (in its group) draw
 * on, apart from the photo. The worker renders them onto a see-through
 * buffer, draws the layer's style from it (`render/style.ts`) and blends
 * the buffer onto what is below with this layer's opacity, blend mode and
 * mask. Drawing nothing itself, it holds those settings.
 */
export const board = defineLayer({
  kind: 'board',
  label: 'Layer',
  description:
    'A layer to put text, shapes, images and effects on. Its opacity, blend mode, mask and style (shadows, glows, stroke, color overlay) apply to everything on it, and its effects touch only its own content.',
  role: 'pixel',
  props: STYLE_PROPS,
});
