import { type FaceGroup, groupFaces, type PeopleIndex } from '@photo/doc';
import { useEffect, useMemo, useState } from 'react';

/** How long it goes on before the window has its turn, ms. */
const TURN_MS = 8;

const rest = () =>
  new Promise<void>((resolve) => {
    const { port1, port2 } = new MessageChannel();
    port1.onmessage = () => {
      port1.close();
      resolve();
    };
    port2.postMessage(null);
  });

/**
 * The faces no one has named yet, in groups that look alike, worked out a
 * little at a time. Those named or left out meanwhile are gone at once,
 * whatever is still being worked out. Null until the first are there.
 */
export function useFaceGroups(index: PeopleIndex | null): FaceGroup[] | null {
  const [groups, setGroups] = useState<FaceGroup[] | null>(null);
  useEffect(() => {
    if (!index) return;
    let isOn = true;
    const work = groupFaces(index);
    void (async () => {
      let since = performance.now();
      let step = work.next();
      while (!step.done) {
        if (performance.now() - since > TURN_MS) {
          await rest();
          if (!isOn) return;
          since = performance.now();
        }
        step = work.next();
      }
      if (isOn) setGroups(step.value);
    })();
    return () => {
      isOn = false;
    };
  }, [index]);
  return useMemo(() => {
    if (!groups || !index) return groups;
    const free = new Set(
      Object.entries(index.faces).flatMap(([work, faces]) =>
        faces.flatMap((face) => (face.person ? [] : [`${work}\n${face.id}`])),
      ),
    );
    return groups.flatMap((group) => {
      const faces = group.faces.filter((each) =>
        free.has(`${each.work}\n${each.face}`),
      );
      if (faces.length === group.faces.length) return [group];
      return faces.length ? [{ ...group, faces }] : [];
    });
  }, [groups, index]);
}
