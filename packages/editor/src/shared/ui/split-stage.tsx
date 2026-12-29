'use client';

import { Spinner } from '@photo/ui/components/spinner';
import type { ReactNode } from 'react';

import { useT } from '../i18n';
import { useDelayed } from '../lib/hooks/use-delayed';

/** Where the left of the dialog shows what will be, as large as there is room. */
export function Stage({
  width,
  height,
  isBusy,
  failed,
  children,
}: {
  width: number;
  height: number;
  isBusy: boolean;
  failed: string | null;
  children: ReactNode;
}) {
  const t = useT();
  const isSlow = useDelayed(isBusy);
  return (
    <div
      data-pages-stage
      aria-busy={isBusy}
      className="[container-type:size] relative min-h-0 flex-1 overflow-hidden rounded-lg bg-muted p-4 max-sm:p-2"
    >
      <div className="[container-type:size] grid size-full place-items-center">
        <div
          className="relative shadow-md"
          style={{
            aspectRatio: `${width} / ${height}`,
            width: `min(100cqw, 100cqh * ${width / height})`,
          }}
        >
          {children}
        </div>
      </div>
      {failed ? (
        <p
          role="alert"
          className="absolute inset-0 m-0 grid place-items-center bg-muted p-6 text-center text-xs text-muted-foreground [overflow-wrap:anywhere]"
        >
          {t(failed)}
        </p>
      ) : null}
      {isSlow ? (
        <Spinner className="absolute top-2 right-2 size-4 rounded-full bg-black/50 p-0.5 text-white" />
      ) : null}
    </div>
  );
}
