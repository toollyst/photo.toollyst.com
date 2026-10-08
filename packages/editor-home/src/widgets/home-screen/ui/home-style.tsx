/*
 * Home's scrolling (design 01 → 01b), in CSS only: the scroller names its
 * timeline (`--home-scroll`); as it scrolls, the intro's words and buttons
 * fade away (`home-fade`), what stays behind them dims (`home-dim`, for the
 * hero's orb), and each card rises into place as it comes into view
 * (`home-card`). The hero registered in `home-hero` uses the same classes.
 * Without scroll-driven animations the intro simply scrolls away.
 */
const CSS = `
.home-scroll { scroll-timeline: --home-scroll block; }
@keyframes home-fade { to { opacity: 0; visibility: hidden; } }
@keyframes home-dim { to { opacity: 0.6; } }
@keyframes home-rise { from { opacity: 0.4; translate: 0 24px; } }
@supports (animation-timeline: scroll()) {
  .home-intro { position: sticky; }
  .home-fade {
    animation: home-fade linear both;
    animation-timeline: --home-scroll;
    animation-range: 0 220px;
  }
  .home-dim {
    animation: home-dim linear both;
    animation-timeline: --home-scroll;
    animation-range: 0 480px;
  }
  @media (prefers-reduced-motion: no-preference) {
    .home-card {
      animation: home-rise linear both;
      animation-timeline: view();
      animation-range: entry 0% entry 100%;
    }
  }
}
`;

/** Home's stylesheet, put in the document's head once (React's <style>). */
export function HomeStyle() {
  return (
    <style href="photo-editor-home" precedence="default">
      {CSS}
    </style>
  );
}
