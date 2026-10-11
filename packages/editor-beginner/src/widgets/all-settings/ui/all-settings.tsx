'use client';

import {
  freeWhereItWas,
  layerFrame,
  type Photo,
  ToolForm,
  useIsPhone,
  usePhotoStore,
  useT,
} from '@photo/editor';
import { getTool } from '@photo/engine-tools';
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from '@photo/ui/components/sheet';

import { barTarget } from '../../../shared/lib/layer-bars';
import { useBeginner } from '../../../shared/model/beginner';
import { PhoneSheet } from '../../../shared/ui/phone-sheet';

/**
 * Every setting of what is selected, in a drawer from the right: the same
 * form Pro's Properties show (`ToolForm`), each change one edit. On a phone,
 * in a sheet from the bottom.
 */
export function AllSettings({ photo }: { photo: Photo }) {
  const t = useT();
  const open = useBeginner((s) => s.settings);
  const target = barTarget(photo);
  const step = target ?? null;
  const tool = step ? getTool(step.toolId) : undefined;
  const phone = useIsPhone();
  const form =
    step && tool ? (
      <ToolForm
        tool={tool}
        request={step}
        idPrefix={`all-${step.id}`}
        onChange={(values) => {
          const now = usePhotoStore.getState().photos[photo.id];
          if (!now) return;
          usePhotoStore
            .getState()
            .updateStepValues(
              photo.id,
              step.id,
              freeWhereItWas(step, values, layerFrame(now)),
            );
        }}
      />
    ) : null;

  if (phone) {
    return (
      <PhoneSheet
        title={tool ? t(tool.name) : t('All settings')}
        open={open && !!form}
        onOpenChange={(next) => useBeginner.getState().setSettings(next)}
        className="h-[calc(100dvh-6rem)]"
      >
        {form}
      </PhoneSheet>
    );
  }
  return (
    <Sheet
      open={open && !!step && !!tool}
      onOpenChange={(next) => useBeginner.getState().setSettings(next)}
    >
      <SheetContent side="right" className="w-[360px] sm:max-w-[360px]">
        <SheetHeader>
          <SheetTitle>{tool ? t(tool.name) : t('All settings')}</SheetTitle>
          <SheetDescription>
            {t('Every setting, as the Pro editor shows it.')}
          </SheetDescription>
        </SheetHeader>
        <div className="min-h-0 flex-1 overflow-y-auto px-4 pb-6 scrollbar-thin scrollbar-thumb-border scrollbar-track-transparent">
          {form}
        </div>
      </SheetContent>
    </Sheet>
  );
}
