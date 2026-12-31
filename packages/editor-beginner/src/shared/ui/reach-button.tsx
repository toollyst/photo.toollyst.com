'use client';

import { useT } from '@photo/editor';
import { IconButton } from '@photo/ui-fields';
import { ScanEyeIcon } from 'lucide-react';
import { useEffect } from 'react';
import type { LayerValues } from '../model/layer-values';
import { useColorView } from '../model/stage/color-view';

/**
 * Shows on the photo where the color looked at reaches, all else gray. On
 * for what it stands beside: it goes off with that, folded away, another
 * layer's or another photo's.
 */
export function ReachButton({
  of: { photoId, laid },
  tool,
}: {
  of: Pick<LayerValues, 'photoId' | 'laid'>;
  tool: string;
}) {
  const t = useT();
  const on = useColorView(
    ({ reach }) =>
      reach?.photoId === photoId && reach.tool === tool && reach.step === laid,
  );
  // biome-ignore lint/correctness/useExhaustiveDependencies: off with what it was on for
  useEffect(
    () => () => {
      if (useColorView.getState().reach?.tool === tool) {
        useColorView.setState({ reach: null });
      }
    },
    [photoId, tool, laid],
  );
  return (
    <IconButton
      label={t('Show where it reaches')}
      icon={<ScanEyeIcon />}
      aria-pressed={on}
      onClick={() =>
        useColorView.setState({
          reach: on ? null : { photoId, tool, step: laid },
        })
      }
      className="shrink-0 aria-pressed:bg-brand/10 aria-pressed:text-brand pointer-coarse:size-11"
    />
  );
}
