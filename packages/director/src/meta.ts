// The `_meta` keys under which a tool's result carries something for the
// window besides what the model reads. They are the contract between the
// providers that write them (@photo/director-providers) and the clients
// that read them (the proposal bar, later the AI panel), so they live here,
// where both sides already look. Only the keys: what each carries is the
// provider's type, and a reader takes it as `unknown`.

/** The `_meta` key under which a write tool's result carries its edit. */
export const EDIT_META = 'photo/edit';

/** The `_meta` key of every tool result that says how the call went. */
export const OUTCOME_META = 'photo/outcome';

/** The `_meta` key of a listed tool: the scope a caller needs for it. */
export const SCOPE_META = 'photo/scope';

/** The `_meta` key of a listed tool: whether a strict provider can take its schema. */
export const STRICT_META = 'photo/strict';

/**
 * The `_meta` key of a call a script makes (the `run` tool): the run it
 * belongs to, so the window can take a run's edits as one.
 */
export const RUN_META = 'photo/run';
