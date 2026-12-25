import { type By, type LiveEdge, lineOfEdge } from '@photo/editor';
import {
  type Affine,
  type Area,
  onScreen,
  renderEngine,
  type SelectionMask,
  type SelectionSurface,
} from '@photo/engine';

import { type Over, OverPicture } from './over-picture';

export type EdgeWanted = {
  /** The selection it is round. */
  area: Area;
  /** Its mask; or its edge as a hand has it now, worked out for each view. */
  from: SelectionMask | LiveEdge;
  /** How far the selection was pushed since the mask was made. */
  by: By;
  /** Or how it was moved, sized and turned since. */
  map?: Affine;
  /** Whether it is of what is selected now, not of what was until its own is drawn. */
  current: boolean;
};

const isLive = (from: EdgeWanted['from']): from is LiveEdge => 'shown' in from;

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
        draw: async (on, { from, map }, view, ratio, rested) => {
          if (!isLive(from)) {
            return surface.show(on, from, map ? { ...view, map } : view, ratio);
          }
          const line = await lineOfEdge(from, view, rested);
          if (!line) return false;
          const { mask, rough } = line;
          const drawing = surface.show(on, mask, onScreen(view, mask), ratio);
          renderEngine.selections.letGo(mask);
          const drawn = await drawing;
          return drawn && rough ? 'rough' : drawn;
        },
        late: ({ from, map }) => isLive(from) || !!map,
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
        name: isLive(wanted.from)
          ? wanted.from.name
          : `${wanted.from.id} ${wanted.map?.join(' ') ?? ''}`,
        size: isLive(wanted.from) ? wanted.from.size : wanted.from,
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
