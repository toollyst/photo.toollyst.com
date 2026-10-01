'use client';

import { outputOf, usePhotoStore } from '../../../entities/photo';
import { HistoryStatus } from '../../../features/photo-history';
import {
  formatBytes,
  formatDimensions,
  formatImageType,
} from '../../../shared/lib/format';

export function StatusBar() {
  const photo = usePhotoStore((s) =>
    s.activeId ? s.photos[s.activeId] : undefined,
  );
  const results = usePhotoStore((s) =>
    s.activeId ? s.results[s.activeId] : undefined,
  );
  const computing = usePhotoStore((s) =>
    s.activeId ? (s.computing[s.activeId] ?? false) : false,
  );
  const output = photo ? outputOf(photo, results) : null;

  return (
    <footer className="flex h-7 shrink-0 items-center gap-1 overflow-hidden border-t bg-sidebar px-1 text-[11.5px] text-muted-foreground">
      <HistoryStatus />
      <span className="flex-1" />
      {output ? (
        <span className="px-2 font-mono whitespace-nowrap max-lg:hidden">
          {computing ? 'recalculating · ' : ''}output{' '}
          {formatDimensions(output.width, output.height)} ·{' '}
          {formatImageType(output.type)} · {formatBytes(output.size)}
        </span>
      ) : null}
    </footer>
  );
}
