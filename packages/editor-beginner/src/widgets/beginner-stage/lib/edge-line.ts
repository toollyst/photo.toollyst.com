import type { By } from '@photo/editor';
import {
  type Area,
  renderEngine,
  type SelectionMask,
  type SelectionSurface,
} from '@photo/engine';

import { type Over, OverPicture } from './over-picture';

export type EdgeWanted = {
  /** The selection its mask was made of. */
  area: Area;
  mask: SelectionMask;
  /** How far the selection was pushed since the mask was made. */
  by: By;
  /** Whether it is of what is selected now, not of what was until its own is drawn. */
  current: boolean;
};

/** The line round a selection on the stage, over the picture (`OverPicture`), as a worker draws and moves it. */
export class EdgeLine {
  private surface: SelectionSurface | null = null;
  private readonly over: OverPicture<Over & EdgeWanted>;

  /** `shown` hears each selection the line is round, once it shows. */
  constructor(box: HTMLElement, shown: (area: Area) => void) {
    this.over = new OverPicture(box, (canvases) => {
      const surface = renderEngine.selections.surface(canvases);
      this.surface = surface;
      return {
        draw: (on, { mask }, view, ratio) =>
          surface.show(on, mask, view, ratio),
        shown: ({ area }) => shown(area),
        say: (state) => {
          box.dataset.selectionEdge = state;
        },
      };
    });
  }

  /** What the line is round now, null for nothing; `on`: whether it shows. */
  want(wanted: EdgeWanted | null, on: boolean) {
    this.over.want(
      wanted && {
        ...wanted,
        name: `${wanted.mask.id}`,
        size: wanted.mask,
      },
      on,
    );
  }

  /** The picture moved, or is moving. */
  look() {
    this.over.look();
  }

  march(on: boolean) {
    this.surface?.march(on);
  }

  close() {
    this.over.close();
    this.surface?.close();
  }
}
