import {
  bringPast,
  keepWorksOver,
  type ProjectOver,
  roomToOpen,
  unpackProject,
  usePhotoStore,
} from '../../../entities/photo';
import {
  type AssetLink,
  loadWorks,
  readWorkRecordOf,
  type WorkRecord,
  worksKept,
} from '../../../entities/work';
import { photoSources } from '../../../shared/platform';
import { keepUnlinked, rewriteClosedRecord } from './sync';

/*
 * The kept works that refer to a project file when another project is saved
 * over it (`entities/photo`'s `project-over.ts`): what the file is about to
 * lose they take first, the only one there would be; the rest they find in
 * the file as it is now.
 */

/** What of the file a work refers to stays in it. */
const isStaying = (over: ProjectOver) => {
  const photos = new Set(over.photos.values());
  const assets = new Set(over.assets.values());
  return {
    photo: ({ inProject }: { inProject?: string }) =>
      inProject ? photos.has(inProject) : over.isIts,
    asset: ({ part }: AssetLink) =>
      part.kind === 'project' && assets.has(part.id),
  };
};

/** The works that aren't open and refer to the file. */
async function closedOn({ isOver }: ProjectOver): Promise<string[]> {
  if (!worksKept()) return [];
  const { photos } = usePhotoStore.getState();
  const works = await loadWorks().catch(() => []);
  return works
    .filter(({ id, refs }) => !photos[id] && refs.some(isOver))
    .map(({ id }) => id);
}

const sourceOn = ({ source }: WorkRecord, { isOver }: ProjectOver) =>
  source.kind === 'file' && source.ref && isOver(source.ref) ? source : null;

/** What only the history of an open photo has in the file, not read yet: the window has it from now on. */
async function bringLost(over: ProjectOver) {
  const stays = isStaying(over);
  for (const id of Object.keys(usePhotoStore.getState().photos)) {
    const record =
      worksKept() && (await readWorkRecordOf(id).catch(() => null));
    if (!record) continue;
    const lost = Object.entries(record.linked).filter(
      ([, link]) => over.isOver(link.ref) && !stays.asset(link),
    );
    await bringPast(
      id,
      lost.map(([asset]) => asset),
    );
  }
}

async function worksBeforeOver(over: ProjectOver) {
  const stays = isStaying(over);
  await bringLost(over);
  let read: ReturnType<typeof unpackProject> | null = null;
  const projectAt = async (ref: string) => {
    const file = await photoSources().open(ref);
    if (!(file instanceof File)) throw new Error('The project is not there.');
    return unpackProject(file, ...(await roomToOpen()));
  };
  for (const id of await closedOn(over)) {
    await rewriteClosedRecord(id, async (record) => {
      const source = sourceOn(record, over);
      const isLost = !!source && !stays.photo(source);
      const lost = Object.entries(record.linked).filter(
        ([, link]) => over.isOver(link.ref) && !stays.asset(link),
      );
      const ref = source?.ref ?? lost[0]?.[1].ref;
      if (!ref || (!isLost && !lost.length)) return null;
      read ??= projectAt(ref);
      const project = await read;
      const linked = { ...record.linked };
      const assets = new Map<string, Blob>();
      for (const [asset, { part }] of lost) {
        const blob = part.kind === 'project' && project.assets.get(part.id);
        if (!blob) continue;
        assets.set(asset, blob);
        delete linked[asset];
      }
      const picture =
        isLost &&
        (source.inProject ? project.photos?.[source.inProject] : project)
          ?.source.blob;
      const own = crypto.randomUUID();
      if (picture) assets.set(own, picture);
      return {
        assets,
        record: {
          ...record,
          linked,
          assets: [...record.assets, ...assets.keys()],
          ...(picture
            ? { source: { kind: 'made', asset: own, merged: null } }
            : {}),
        },
      };
    }).catch(() => {
      // Read no longer, or no room: it asks for its file when it opens.
    });
  }
}

async function worksAfterOver(over: ProjectOver, lost: readonly string[]) {
  for (const id of await closedOn(over)) {
    await rewriteClosedRecord(id, async (record) => {
      const stamp = (ref: string) =>
        photoSources()
          .stamp(ref)
          .catch(() => null);
      const source = sourceOn(record, over);
      const now = source?.ref && (await stamp(source.ref));
      const linked = { ...record.linked };
      for (const [asset, link] of Object.entries(linked)) {
        const as = over.isOver(link.ref) && (await stamp(link.ref));
        if (as) linked[asset] = { ...link, ...as };
      }
      return {
        record: {
          ...record,
          linked,
          ...(source && now ? { source: { ...source, ...now } } : {}),
        },
      };
    }).catch(() => {});
  }
  keepUnlinked(lost);
}

/** Keeps the works right as projects are saved over files they refer to. Returns how to stop. */
export function startWorksOver(): () => void {
  keepWorksOver({ before: worksBeforeOver, after: worksAfterOver });
  return () => keepWorksOver(null);
}
