import type { PropsOf } from '../../schema';
import type { SplitSettings } from '../define';
import type { split } from './spec';

/** The grid the output is cut into (both engines). */
export const splitOf = (props: PropsOf<typeof split.props>): SplitSettings => ({
  columns: Math.round(props.columns),
  rows: Math.round(props.rows),
});
