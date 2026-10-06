import { useT } from '../../../shared/i18n';

/** What the two ends of a Quick slider do, e.g. "Cooler" and "Warmer". */
export function KnobEnds({ ends }: { ends: readonly [string, string] }) {
  const t = useT();
  return (
    <span
      aria-hidden="true"
      className="-mt-0.5 flex justify-between gap-3 text-[11px] whitespace-nowrap text-muted-foreground"
    >
      <span>{t(ends[0], undefined, 'slider-end')}</span>
      <span>{t(ends[1], undefined, 'slider-end')}</span>
    </span>
  );
}
