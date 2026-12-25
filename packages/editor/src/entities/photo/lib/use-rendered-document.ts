import { jobsOf, type PhotoDocument, stepRefs } from '@photo/doc';
import {
  type OutputReport,
  type RunHandlers,
  renderEngine,
  type StepProgress,
} from '@photo/engine';
import { useEffect, useState } from 'react';

import { answersKnown } from '../model/answers';
import { usePhotoStore } from '../model/store';
import { fileOf } from './render-steps';

/** How a document is being drawn: what it is doing, and how far a long layer is. */
export type Drawing = { message?: string; progress?: StepProgress };

/** A smaller picture's side at most: about the screen's. */
const SHOWN_SIDE = 2048;

/**
 * Draws a document on `source` for the screen, apart from the photo it is
 * for, whose layers' work it shares (a model's tiles). A large photo's
 * smaller copy comes first, and again as a long layer goes on, then the
 * file at full size. It waits for no export, nor does one wait for it.
 * Returns what ends it: what is not done of it then stops.
 */
function drawApart(
  id: string,
  source: Blob,
  document: PhotoDocument,
  {
    photoId,
    picture,
    doing,
  }: {
    /** The photo it is for: what models answered for its layers holds here too. */
    photoId: string;
    /** A picture of it, `done` the last. */
    picture: (blob: Blob, done: boolean) => void;
    doing: (now: Drawing) => void;
  },
): () => void {
  let ended = false;
  let done = false;
  let taking = false;
  let more = false;
  const last = document.steps.at(-1)?.id;

  /** The smaller copy as the worker has it, one at a time and the latest at the end. */
  const take = async () => {
    if (taking) {
      more = true;
      return;
    }
    taking = true;
    do {
      more = false;
      const frame = last
        ? await renderEngine
            .frame(id, last, { maxSide: SHOWN_SIDE, preview: true })
            .catch(() => null)
        : null;
      if (!frame) break;
      const canvas = new OffscreenCanvas(frame.width, frame.height);
      canvas.getContext('bitmaprenderer')?.transferFromImageBitmap(frame);
      const blob = await canvas
        .convertToBlob({ type: 'image/webp', quality: 0.9 })
        .catch(() => null);
      if (ended || done) return;
      if (blob) picture(blob, false);
    } while (more);
    taking = false;
  };

  const run = async () => {
    for (const ref of stepRefs(document.steps)) {
      await usePhotoStore.getState().computePhoto(ref);
      if (ended) return;
    }
    void renderEngine.open(id, source);
    let made: OutputReport | null = null;
    let message: string | undefined;
    const known = answersKnown(photoId, document);
    const heard: RunHandlers = {
      onStep: () => {},
      onPreview: ({ stepId }) => {
        if (stepId === last && !ended) void take();
      },
      onStatus: (said) => {
        message = said;
        if (!ended) doing({ message });
      },
      onProgress: (progress) => {
        if (!ended) doing({ message, progress });
      },
      onOutput: (report) => {
        made = report;
      },
    };
    const result = await renderEngine.run(id, jobsOf(document), heard, {
      known,
    });
    if (ended || result === 'stale') return;
    done = true;
    picture(fileOf(made, source), true);
  };
  // A step that fails is drawn without; nothing to show differently here.
  run().catch(() => {});
  return () => {
    ended = true;
    renderEngine.close(id);
  };
}

let runs = 0;

/**
 * A document drawn on the photo's source apart from the photo itself (an
 * agent's proposal), as an object URL; null
 * while there is none. The last picture stays until the next one is ready,
 * so changes never flash blank. `rendering` is true while it is behind, and
 * `doing` then says what it is doing.
 */
export function useRenderedDocument(
  photoId: string,
  document: PhotoDocument | null | undefined,
  kind: string,
): { url: string | null; rendering: boolean; doing: Drawing | null } {
  const source = usePhotoStore((s) => s.photos[photoId]?.source.blob);
  const [shown, setShown] = useState<{ url: string; of: unknown } | null>(null);
  const [doing, setDoing] = useState<Drawing | null>(null);

  useEffect(() => {
    if (!document || !source) {
      setShown(null);
      return;
    }
    runs += 1;
    const end = drawApart(`render:${kind}:${runs}`, source, document, {
      photoId,
      picture: (blob, done) => {
        setShown({
          url: URL.createObjectURL(blob),
          of: done ? document : null,
        });
        if (done) setDoing(null);
      },
      doing: setDoing,
    });
    return () => {
      end();
      setDoing(null);
    };
  }, [document, source, kind, photoId]);

  // Let go of a picture once another replaces it, or it goes away.
  const url = shown?.url ?? null;
  useEffect(
    () => () => {
      if (url) URL.revokeObjectURL(url);
    },
    [url],
  );

  return { url, rendering: !!document && shown?.of !== document, doing };
}
