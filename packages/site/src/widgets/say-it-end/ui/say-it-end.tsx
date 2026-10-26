import type { Translate } from '@photo/editor/i18n';
import { cn } from '@photo/ui/lib/utils';

import { Download } from '../../../shared/ui/download';
import { POP_BUTTON, Say, withPart } from '../../../shared/ui/pop';

/**
 * A samples page's end, on the violet field: "Just say it.", what the app
 * does in a line, and the download to come.
 */
export function SayItEnd({ t, id }: { t: Translate; id: string }) {
  return (
    <section
      aria-labelledby={id}
      className="pop-violet-field border-y-3 border-pop-line text-pop-white"
    >
      <div className="mx-auto grid w-full max-w-310 justify-items-center gap-6 px-8 py-22 text-center max-lg:py-18 max-sm:px-4 max-sm:py-14">
        <h2
          id={id}
          className="pop-display m-0 grid justify-items-center gap-[0.18em] text-(length:--pop-type-5xl) sm:text-(length:--pop-type-7xl) lg:text-(length:--pop-type-end)"
        >
          {withPart(
            t('Just {say}'),
            'say',
            <Say className="-rotate-3 bg-pop-lemon text-pop-ink">
              {t('say it.')}
            </Say>,
          )}
        </h2>
        <p className="m-0 max-w-140 text-lg text-pop-on-violet-soft text-pretty max-sm:text-base">
          {t(
            'Ask an AI in the app, and it builds the same layers you would. The app is almost ready for Mac and Windows.',
          )}
        </p>
        <Download
          t={t}
          size="lg"
          className={cn(
            POP_BUTTON,
            'bg-pop-lemon text-pop-ink shadow-pop-md disabled:opacity-100 max-sm:w-full',
          )}
        />
      </div>
    </section>
  );
}
