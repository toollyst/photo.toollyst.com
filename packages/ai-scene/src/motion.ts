// How the AI moves, shared: there is one AI, so every picture of it (the
// orb on Home and on the connect screens, the water under its words) reads
// the same clock, voice and spin. Each frame advances it once, whichever
// canvas draws first, so two pictures of the orb never drift apart.

/** A ring spreading across the water where something lands. */
export type Drop = {
  /** Across the screen, 0…1. */
  x: number;
  /** Up from the bottom, 0…1. */
  y: number;
  t0: number;
  amp: number;
};

/** A patch of the orb's shell lifting off like a small solar flare. */
export type Flare = {
  d: [number, number, number];
  t0: number;
  dur: number;
  amp: number;
  k: number;
};

export const motion = {
  /** Seconds of motion so far: the drawings' time. */
  clock: 0,
  spin: 0,
  spinRate: 0.18,
  /** How loud the AI is now: it swells and settles, nothing jumps. */
  voice: { level: 0, target: 0, base: 0.04, until: 0 },
  /** The water's swell, following the voice. */
  ribbon: { amp: 0, ampT: 0, jit: 0, jitT: 0, next: 0 },
  flares: [] as Flare[],
  nextFlare: 0,
  drops: [] as Drop[],
  nextDrop: 0,
  burstUntil: 0,
  last: -1,
};

let busyHolders = 0;

/** The orb turns faster while something holds it busy. Returns the release. */
export function holdBusy(): () => void {
  busyHolders += 1;
  let held = true;
  return () => {
    if (!held) return;
    held = false;
    busyHolders -= 1;
  };
}

export const isBusy = (now: number) =>
  busyHolders > 0 || now < motion.burstUntil;

/** The AI speaks for about `ms`: the water and the orb swell with it. */
export function speak(ms: number) {
  motion.voice.until = Math.max(motion.voice.until, performance.now() + ms);
}

/** A short burst: when it connects. */
export function burst() {
  motion.burstUntil = performance.now() + 700;
  speak(900);
}

/** A ring on the water at `x` (0…1 across) and `y` (0…1 up from the bottom). */
export function ripple(x: number, y: number, amp: number) {
  motion.drops.push({ x, y, t0: performance.now(), amp });
  if (motion.drops.length > 12) motion.drops.shift();
}

function stepVoice(dt: number, now: number) {
  const { voice } = motion;
  voice.target =
    now < voice.until
      ? 0.45 + 0.2 * Math.sin(now * 0.0031) + 0.12 * Math.sin(now * 0.0077 + 1)
      : voice.base;
  voice.level += (voice.target - voice.level) * (1 - Math.exp(-dt * 2.2));
}

function stepRibbon(dt: number, now: number, level: number) {
  const rb = motion.ribbon;
  if (now > rb.next) {
    rb.next = now + (level > 0.15 ? 65 + Math.random() * 60 : 380);
    rb.ampT = level;
    rb.jitT = level > 0.15 ? 0.3 + Math.random() * 0.7 * level : 0;
  }
  rb.amp += (rb.ampT - rb.amp) * (1 - Math.exp(-dt * 10));
  rb.jit += (rb.jitT - rb.jit) * (1 - Math.exp(-dt * 26));
}

function stepFlares(now: number, level: number, busy: boolean) {
  if (now > motion.nextFlare) {
    const loud = level > 0.15;
    motion.nextFlare =
      now +
      (loud
        ? 500 + Math.random() * 400
        : busy
          ? 800 + Math.random() * 400
          : 1600 + Math.random() * 1200);
    const u = Math.random() * 2 - 1;
    const a = Math.random() * Math.PI * 2;
    const r = Math.sqrt(1 - u * u);
    motion.flares.push({
      d: [Math.cos(a) * r, u, Math.sin(a) * r],
      t0: now,
      dur: 2400 + Math.random() * 1600,
      amp: loud ? 0.05 + 0.06 * level : busy ? 0.06 : 0.045,
      k: 10 + Math.random() * 12,
    });
  }
  const { flares } = motion;
  while (
    flares.length &&
    now - (flares[0] as Flare).t0 > (flares[0] as Flare).dur
  ) {
    flares.shift();
  }
}

/** Moves everything on to `now` (a frame's time): once per frame. */
export function advance(now: number) {
  if (now === motion.last) return;
  // A clock that went back (another source of time) moves nothing.
  const dt =
    motion.last < 0
      ? 0
      : Math.max(0, Math.min(0.1, (now - motion.last) / 1000));
  motion.last = now;
  motion.clock += dt;
  stepVoice(dt, now);
  const busy = isBusy(now);
  motion.spinRate +=
    ((busy ? 0.32 : 0.16) - motion.spinRate) * (1 - Math.exp(-dt * 1.5));
  motion.spin += dt * motion.spinRate;
  stepFlares(now, motion.voice.level, busy);
  stepRibbon(dt, now, motion.voice.level);
}

/** While talking, a ring now and then; while quiet, rarely. Never a patter. */
export function stepDrops(now: number, open: number) {
  const { drops } = motion;
  while (drops.length && now - (drops[0] as Drop).t0 > 6000) drops.shift();
  if (open < 0.3 || now < motion.nextDrop) return;
  const loud = motion.voice.level > 0.15;
  motion.nextDrop =
    now + (loud ? 1100 + Math.random() * 900 : 3200 + Math.random() * 2400);
  drops.push({
    x: 0.4 + Math.random() * 0.2,
    y: 0.1 + Math.random() * 0.08,
    t0: now,
    amp: loud ? 0.5 : 0.3,
  });
  if (drops.length > 12) drops.shift();
}
