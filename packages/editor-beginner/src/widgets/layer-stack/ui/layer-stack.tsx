'use client';

import { cn, type Photo, useT } from '@photo/editor';

import { FindBar } from './find-bar';
import { LayerBar } from './layer-bar';
import { LayerList, useListed } from './layer-list';

/**
 * The photo's layers in the column: what is looked for among them, the
 * list, and under it what is set most. A phone has them behind
 * `LayersButton`.
 */
export function LayerStack({
  photo,
  className,
}: {
  photo: Photo;
  className?: string;
}) {
  const t = useT();
  const { rows, asking, finding, picked } = useListed(photo);
  return (
    <nav
      aria-label={t('Layers')}
      className={cn(
        '@container/layers flex max-h-full min-h-0 flex-col overflow-hidden',
        className,
      )}
    >
      {finding ? <FindBar photo={photo} found={rows} /> : null}
      <div className="min-h-11 flex-1 overflow-y-auto p-1.5 scrollbar-thin scrollbar-thumb-border scrollbar-track-transparent">
        {asking && !rows.length ? (
          <p className="px-2 py-3 text-xs text-muted-foreground">
            {t('No layer is like that.')}
          </p>
        ) : null}
        <LayerList photo={photo} size="column" />
      </div>
      <LayerBar photo={photo} picked={picked} />
    </nav>
  );
}
