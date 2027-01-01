import type { ToolContext } from '@photo/director-mcp';
import type { MergeDeps } from '@photo/director-tools';
import {
  collagePhotos,
  mergePhotos,
  shortenMiddle,
  stackAsLayers,
  usePhotoStore,
  useWorksStore,
} from '@photo/editor';
import { toast } from '@photo/ui/components/toast';

/*
 * Photos merged or laid out into new ones for an agent, by the very job
 * the person's windows do; the person is told what is there.
 */

/** Reading the photos is this much of a merge, of 100. */
const READING = 20;

/** Every one of them is a photo there is, open or kept. */
function known(ids: readonly string[]) {
  const { photos } = usePhotoStore.getState();
  const { works } = useWorksStore.getState();
  for (const id of ids) {
    if (photos[id] || works?.some((work) => work.id === id)) continue;
    throw new Error(
      `There is no photo ${id}. list_photos and list_recent name them.`,
    );
  }
}

const tell = (context: ToolContext, what: string, name: string) =>
  toast.add({
    title: `${context.caller.client.name} ${what}`,
    description: `It is ${shortenMiddle(name)}.`,
  });

export const mergePhotosForAgent: MergeDeps['mergePhotos'] = async (
  context,
  photoIds,
  { kind, settings, reference },
) => {
  known(photoIds);
  const { signal } = context;
  const stop = new AbortController();
  signal.addEventListener('abort', () => stop.abort(), { once: true });
  let last = -1;
  const said = (share: number, message: string) => {
    const done = Math.round(share);
    if (done <= last) return;
    last = done;
    context.progress(done, 100, message);
  };
  const { id, name, size, merged, leftOut } = await mergePhotos(
    photoIds,
    { ...(kind ? { kind } : {}), settings, reference },
    {
      signal: stop.signal,
      onRead: (done, total) =>
        said((READING * done) / total, 'Reading the photos…'),
      onFar: ({ message, done = 0, total }) =>
        said(
          total ? READING + ((100 - READING) * done) / total : last,
          message,
        ),
    },
  );
  tell(context, `merged ${merged.of.length} photos`, name);
  return {
    photoId: id,
    name,
    ...size,
    kind: merged.kind,
    reference: merged.reference,
    leftOut: leftOut.map((each) => ({
      photoId: each.id,
      name: each.name,
      why: each.why ?? '',
    })),
  };
};

export const layerPhotosForAgent: MergeDeps['layerPhotos'] = async (
  context,
  photoIds,
) => {
  known(photoIds);
  const { id, name, layerIds, leftOut } = await stackAsLayers(
    photoIds,
    (done, total) => context.progress(done, total),
  );
  tell(context, `put ${layerIds.length} photos on layers`, name);
  const { width, height } = usePhotoStore.getState().photos[id].source;
  return {
    photoId: id,
    name,
    width,
    height,
    stepIds: layerIds,
    leftOut: leftOut.map((each) => ({
      photoId: each.id,
      name: each.name,
      why: each.why ?? '',
    })),
  };
};

export const collagePhotosForAgent: MergeDeps['collagePhotos'] = async (
  context,
  photoIds,
  settings,
) => {
  known(photoIds);
  const { photos, smaller } = await collagePhotos(photoIds, settings, {
    onDone: (done, total) => context.progress(done, total),
  });
  tell(context, 'made a collage', photos[0].name);
  return {
    photos: photos.map(({ id, name, size }) => ({
      photoId: id,
      name,
      ...size,
    })),
    ...(smaller ? { smaller: smaller.note } : {}),
  };
};
