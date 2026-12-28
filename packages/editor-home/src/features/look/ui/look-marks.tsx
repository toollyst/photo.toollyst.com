import { COLOR_LABELS } from '@photo/doc';
import { cn, useKeyLabels, useT, type Work } from '@photo/editor';
import { Button } from '@photo/ui/components/button';
import { ButtonGroup } from '@photo/ui/components/button-group';
import { IconButton } from '@photo/ui-fields';
import {
  ChevronsRightIcon,
  FlagIcon,
  FlagOffIcon,
  StarIcon,
} from 'lucide-react';

import { LABELS, STAR_WORDS } from '../../../shared/lib/words';
import { likeLook, useLookLikes } from '../../../shared/model/look';
import {
  LABEL_KEYS,
  LIBRARY_KEYS,
  RATING_KEYS,
} from '../../../shared/model/marks';
import { markLooked } from '../model/act';

const TOUCH = 'pointer-coarse:size-11';

/** What is said of the photo marks are for: its flag, stars and label, one press each. */
export function LookMarks({ work }: { work: Work }) {
  const t = useT();
  const keyOf = useKeyLabels();
  const { flag, rating, label } = work.info;
  const goOn = useLookLikes((s) => s.goOn);
  return (
    <div className="flex min-w-0 flex-wrap items-center justify-center gap-x-4 gap-y-1">
      <ButtonGroup>
        <IconButton
          label={t('Pick')}
          shortcut={keyOf(LIBRARY_KEYS.pick.id)}
          aria-pressed={flag === 'pick'}
          icon={
            <FlagIcon
              className={cn(flag === 'pick' && 'fill-current text-foreground')}
            />
          }
          // The flag it has already comes off.
          onClick={() => markLooked({ flag: flag === 'pick' ? null : 'pick' })}
          className={cn(flag === 'pick' && 'bg-accent', TOUCH)}
        />
        <IconButton
          label={t('Reject')}
          shortcut={keyOf(LIBRARY_KEYS.reject.id)}
          aria-pressed={flag === 'reject'}
          icon={
            <FlagOffIcon
              className={cn(flag === 'reject' && 'text-destructive')}
            />
          }
          onClick={() =>
            markLooked({ flag: flag === 'reject' ? null : 'reject' })
          }
          className={cn(flag === 'reject' && 'bg-accent', TOUCH)}
        />
      </ButtonGroup>
      {/* biome-ignore lint/a11y/useSemanticElements: buttons beside each other, not a form's */}
      <div role="group" aria-label={t('Stars')} className="flex">
        {[1, 2, 3, 4, 5].map((each) => (
          <IconButton
            key={each}
            label={t(STAR_WORDS[each])}
            shortcut={keyOf(RATING_KEYS[each].id)}
            aria-pressed={each === (rating ?? 0)}
            icon={
              <StarIcon
                className={cn(
                  each <= (rating ?? 0) && 'fill-current text-foreground',
                )}
              />
            }
            onClick={() => markLooked({ rating: each === rating ? 0 : each })}
            className={cn('w-7', TOUCH)}
          />
        ))}
      </div>
      {/* biome-ignore lint/a11y/useSemanticElements: buttons beside each other, not a form's */}
      <div role="group" aria-label={t('Label')} className="flex max-md:hidden">
        {COLOR_LABELS.map((each) => {
          const command = LABEL_KEYS.find((key) => key.label === each)?.command;
          return (
            <IconButton
              key={each}
              label={t(LABELS[each].word)}
              shortcut={command && keyOf(command.id)}
              aria-pressed={each === label}
              icon={
                <span
                  className={cn(
                    'size-3 rounded-full',
                    LABELS[each].className,
                    each === label &&
                      'ring-2 ring-foreground ring-offset-2 ring-offset-background',
                  )}
                />
              }
              onClick={() => markLooked({ label: each })}
              className={cn('w-7', TOUCH)}
            />
          );
        })}
      </div>
      <Button
        variant="ghost"
        size="sm"
        aria-pressed={goOn}
        onClick={() => likeLook({ goOn: !goOn })}
        className={cn(
          'gap-1.5 text-xs text-muted-foreground pointer-coarse:h-11 max-lg:hidden',
          goOn && 'bg-accent text-foreground',
        )}
      >
        <ChevronsRightIcon aria-hidden />
        {t('Next once marked')}
      </Button>
    </div>
  );
}
