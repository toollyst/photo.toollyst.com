import type { LayerRenderer } from '../define';
import type { audio } from './spec';

/** The sound is mixed when the video is saved; the picture passes through. */
export const renderAudio: LayerRenderer<typeof audio.props> = (input) => input;
