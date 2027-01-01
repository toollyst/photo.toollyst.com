import { markInks, NotKept } from '@photo/doc';
import {
  type Photo,
  type SpotProof,
  type StagePicture,
  spotProof,
} from '@photo/editor';
import { renderEngine } from '@photo/engine';
import { create } from 'zustand';

/*
 * The plates of a photo with inks of its own, while its print is seen: made
 * in the engine once for the photo as it is, shown and measured from there
 * however it is looked at, and let go of when the photo changes or the
 * print is no longer seen.
 */

/** What of a photo its plates are made of. */
type Of = Pick<Photo, 'id' | 'steps' | 'groups' | 'library'> & {
  color: NonNullable<Photo['layout']>['color'];
  ppi?: number;
};
const ofPhoto = ({ id, steps, groups, library, layout }: Photo): Of => ({
  id,
  steps,
  groups,
  library,
  color: layout?.color,
  ppi: layout?.ppi,
});
const isSame = (a: Of, b: Of) =>
  (Object.keys(a) as (keyof Of)[]).every((key) => a[key] === b[key]);

type State = {
  made: { of: Of; proof: SpotProof } | null;
  /** The plates as they are looked at. */
  shown: { proof: string; picture: StagePicture } | null;
};

export const useSpotPrint = create<State>(() => ({ made: null, shown: null }));

/** The names of the inks a photo is printed with besides the press's own. */
export const spotInksOf = (photo: Photo): string[] =>
  (markInks(photo)?.inks ?? []).flatMap(({ name, black }) =>
    black ? [] : [name],
  );

/** Whether the plates of the photo have to be told apart. */
export const hasSpots = (photo: Photo) => markInks(photo) !== null;

/** The photo's plates, when they are made of it as it is. */
export function spotProofOf(
  photo: Photo,
  { made }: Pick<State, 'made'> = useSpotPrint.getState(),
): SpotProof | null {
  return made && isSame(made.of, ofPhoto(photo)) ? made.proof : null;
}

const leave = (state: State) => {
  if (state.made) renderEngine.leaveProof(state.made.proof.key);
};

const LONGEST_WAIT_MS = 1600;

/** Makes them, those before staying until they are; nothing when `signal` ends it. */
export async function makeSpotPrint(photo: Photo, signal: AbortSignal) {
  if (spotProofOf(photo)) return;
  let proof: SpotProof | null = null;
  for (let wait = 50; !signal.aborted && !proof; wait *= 2) {
    try {
      proof = await spotProof(photo, { keptOnly: true, signal });
      if (!proof) return;
    } catch (error) {
      // Calculated meanwhile: again once it is, unless it never can be.
      if (error instanceof NotKept || wait > LONGEST_WAIT_MS) return;
      await new Promise((next) => setTimeout(next, wait));
    }
  }
  if (!proof) return;
  if (signal.aborted) {
    renderEngine.leaveProof(proof.key);
    return;
  }
  const was = useSpotPrint.getState();
  useSpotPrint.setState({ made: { of: ofPhoto(photo), proof } });
  leave(was);
}

/** Lets go of a picture's pixels, once nothing draws from them any more. */
const LET_GO_MS = 1000;
let letGo = () => {};

/** Shows them as `asked`. */
export async function showSpotPrint(
  proof: SpotProof,
  asked: Parameters<typeof renderEngine.showProof>[1],
  signal: AbortSignal,
) {
  const bitmap = await renderEngine
    .showProof(proof.key, asked)
    .catch(() => null);
  if (!bitmap) return;
  if (signal.aborted) {
    bitmap.close();
    return;
  }
  setTimeout(letGo, LET_GO_MS);
  letGo = () => bitmap.close();
  const version = `${proof.key} ${JSON.stringify(asked)}`;
  useSpotPrint.setState({
    shown: {
      proof: proof.key,
      picture: {
        key: 'spot print',
        version,
        at: async () => ({ bitmap, kept: true }),
      },
    },
  });
}

/** Lets go of them. */
export function endSpotPrint() {
  const was = useSpotPrint.getState();
  if (!was.made && !was.shown) return;
  useSpotPrint.setState({ made: null, shown: null });
  setTimeout(letGo, LET_GO_MS);
  letGo = () => {};
  leave(was);
}
