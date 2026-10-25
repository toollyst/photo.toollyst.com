import { appConfig } from '../../../shared/config/app';
import { msg } from '../../../shared/i18n';

export type FeedbackKind = 'idea' | 'bug' | 'other';

/** In English: the dialog says them in the reader's language, the email as they are. */
export const FEEDBACK_KINDS: {
  id: FeedbackKind;
  label: string;
  placeholder: string;
}[] = [
  {
    id: 'idea',
    label: msg('Feature idea'),
    placeholder: msg('What would make Toollyst Photo better for you?'),
  },
  {
    id: 'bug',
    label: msg('Bug'),
    placeholder: msg('What happened, and what did you expect instead?'),
  },
  { id: 'other', label: msg('Other'), placeholder: msg('Your message') },
];

/** Some mail apps drop mailto links longer than about 2,000 characters. */
const MAX_URL_LENGTH = 1900;

/** Browser details that help reproduce a bug. Never includes photos or file names. */
export function collectDiagnostics(
  extra: Record<string, string> = {},
): [string, string][] {
  return [
    ['Page', window.location.pathname],
    ['Browser', navigator.userAgent],
    ['Language', navigator.language],
    [
      'Window',
      `${window.innerWidth}×${window.innerHeight} @${window.devicePixelRatio}x`,
    ],
    ...Object.entries(extra),
  ];
}

export function feedbackText(
  message: string,
  diagnostics: [string, string][] | null,
): string {
  const details = diagnostics?.length
    ? `\n\n---\n${diagnostics.map(([key, value]) => `${key}: ${value}`).join('\n')}`
    : '';
  return `${message.trim()}${details}`;
}

function feedbackSubject(kind: FeedbackKind, message: string): string {
  const label = FEEDBACK_KINDS.find((k) => k.id === kind)?.label ?? 'Feedback';
  const firstLine = message.trim().split('\n')[0] ?? '';
  const summary =
    firstLine.length > 60 ? `${firstLine.slice(0, 57)}…` : firstLine;
  return `[${appConfig.name}] ${label}${summary ? `: ${summary}` : ''}`;
}

/** The mailto link for a message as it is, its subject from `message`. */
function mailtoFor(
  kind: FeedbackKind,
  message: string,
  diagnostics: [string, string][] | null,
): (text: string) => string {
  const subject = encodeURIComponent(feedbackSubject(kind, message));
  return (text) =>
    `mailto:${appConfig.contactEmail}?subject=${subject}&body=${encodeURIComponent(feedbackText(text, diagnostics))}`;
}

/**
 * Whether the whole message fits in an email link. When it doesn't, the
 * link holds only its start, and the dialog says so (RT-175).
 */
export const feedbackFits = (
  kind: FeedbackKind,
  message: string,
  diagnostics: [string, string][] | null,
) =>
  mailtoFor(kind, message, diagnostics)(message.trim()).length <=
  MAX_URL_LENGTH;

/** Builds the mailto link, trimming the message if the link would be too long. */
export function feedbackMailto(
  kind: FeedbackKind,
  message: string,
  diagnostics: [string, string][] | null,
): string {
  const build = mailtoFor(kind, message, diagnostics);
  let text = message.trim();
  let url = build(text);
  while (url.length > MAX_URL_LENGTH && text.length > 0) {
    text = `${text.slice(0, Math.floor(text.length * 0.8))}…`;
    url = build(text);
  }
  return url;
}
