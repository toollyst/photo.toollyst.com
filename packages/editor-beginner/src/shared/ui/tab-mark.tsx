import type { TabAlign } from '@photo/engine';

const MARKS: Readonly<Record<TabAlign, string>> = {
  left: 'M-1 -7H1V-1H7V1H-1Z',
  right: 'M-1 -7H1V1H-7V-1H-1Z',
  center: 'M-1 -7H1V-1H6V1H-6V-1H-1Z',
  decimal: 'M-1 -7H1V-1H6V1H-6V-1H-1ZM3 -6H5.5V-3.5H3Z',
};

/** The mark of a kind of tab stop: where the letters stand from it. */
export const TabMark = ({
  align,
  className,
}: {
  align: TabAlign;
  className?: string;
}) => (
  <svg viewBox="-9 -9 18 12" aria-hidden="true" className={className}>
    <path d={MARKS[align]} fill="currentColor" />
  </svg>
);
