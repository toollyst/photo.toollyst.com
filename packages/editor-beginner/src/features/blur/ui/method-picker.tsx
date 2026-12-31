'use client';

import type { Step } from '@photo/doc';
import { useT } from '@photo/editor';
import { layerVariants } from '@photo/engine-tools';

import { METHOD_GROUPS, methodOf } from '../../../shared/model/stage/blur';
import { BarChip } from '../../../shared/ui/glass';
import { pickMethod } from '../model/methods';

const LABELS = new Map(
  layerVariants('blur').map(({ value, label }) => [value, label]),
);

/** Every way to blur, under what it is for. */
export function MethodPicker({
  photoId,
  step,
}: {
  photoId: string;
  step: Step;
}) {
  const t = useT();
  const now = methodOf(step);
  return (
    <div className="grid grid-cols-1 gap-1.5">
      {METHOD_GROUPS.map(({ id, name, methods }) => (
        <fieldset
          key={id}
          className="m-0 min-w-0 border-0 p-0"
          aria-label={t(name, undefined, 'blur')}
        >
          <p
            aria-hidden="true"
            className="m-0 text-2xs leading-4 whitespace-nowrap text-faint"
          >
            {t(name, undefined, 'blur')}
          </p>
          <div className="-mx-1.5 flex flex-wrap gap-0.5">
            {methods.map((method) => (
              <BarChip
                key={method}
                data-method={method}
                pressed={now === method}
                onClick={() => pickMethod(photoId, step, method)}
                className="h-7 px-1.5"
              >
                {t(LABELS.get(method) ?? method, undefined, 'blur')}
              </BarChip>
            ))}
          </div>
        </fieldset>
      ))}
    </div>
  );
}
