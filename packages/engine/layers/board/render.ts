import type { LayerRenderer } from '../define';
import type { board } from './spec';

/** Draws nothing: the worker blends the board's content with its settings. */
export const renderBoard: LayerRenderer<typeof board.props> = (input) => input;
